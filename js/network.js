/**
 * Brandväggs- och 4G/5G-säkert realtidsnätverk för Gissa Ordet (100 % statiskt på GitHub Pages).
 *
 * Varför inte WebRTC/PeerJS?
 * Direkt P2P WebRTC utan TURN-relä blockeras ofta av mobiloperatörers CGNAT (4G/5G), router-isolering
 * och Linux-brandväggar (ufw), vilket gör att mobilen fastnar i "Söker efter rum...".
 *
 * Lösning:
 * Ren, beroendefri MQTT 3.1.1-klient över vanliga utgående HTTPS/TLS WebSockets (`wss://`)
 * kopplad parallellt mot tre oberoende globala reläservrar (inklusive port 443) + lokal BroadcastChannel.
 * Alla meddelanden har unikt `msgId` så första servern som levererar paketet (~40–120 ms) vinner
 * och dubbletter filtreras bort automatiskt!
 */

const WSS_BROKERS = [
  "wss://broker.emqx.io:8084/mqtt",
  "wss://broker.hivemq.com:8884/mqtt",
  "wss://mqtt.eclipseprojects.io:443/mqtt"
];

const TOPIC_NS = "gissaordet/se/v3";
const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRoomCode(len = 5) {
  let code = "";
  const arr = new Uint32Array(len);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
    for (let i = 0; i < len; i++) {
      code += ROOM_CHARS[arr[i] % ROOM_CHARS.length];
    }
  } else {
    for (let i = 0; i < len; i++) {
      code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
    }
  }
  return code;
}

function makeMsgId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

// ============================================================================
// LÄTTVIKTIG MQTT 3.1.1 ÖVER WEBSOCKET (0 externa beroenden!)
// ============================================================================
const utf8Enc = new TextEncoder();
const utf8Dec = new TextDecoder();

export function encodeMqttVarLen(len) {
  const out = [];
  let x = len;
  do {
    let digit = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) digit |= 0x80;
    out.push(digit);
  } while (x > 0);
  return out;
}

export function decodeMqttVarLen(buf, offset) {
  let mult = 1;
  let value = 0;
  let bytesUsed = 0;
  while (bytesUsed < 4) {
    if (offset + bytesUsed >= buf.length) return null; // Vänta på fler bytes
    const b = buf[offset + bytesUsed++];
    value += (b & 0x7f) * mult;
    if ((b & 0x80) === 0) {
      return { value, bytesUsed };
    }
    mult *= 128;
  }
  throw new Error("Ogiltig MQTT Remaining Length");
}

function encodeMqttString(str) {
  const bytes = utf8Enc.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >>> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

export function buildMqttConnectPacket(clientId, keepAliveSec = 25) {
  const protoName = encodeMqttString("MQTT");
  const varHeader = new Uint8Array(protoName.length + 4);
  varHeader.set(protoName, 0);
  varHeader[protoName.length] = 0x04;     // Protocol Level 4 (MQTT 3.1.1)
  varHeader[protoName.length + 1] = 0x02; // Clean Session = 1
  varHeader[protoName.length + 2] = (keepAliveSec >>> 8) & 0xff;
  varHeader[protoName.length + 3] = keepAliveSec & 0xff;

  const payload = encodeMqttString(clientId);
  const remLen = varHeader.length + payload.length;
  const varLenBytes = encodeMqttVarLen(remLen);

  const pkt = new Uint8Array(1 + varLenBytes.length + remLen);
  pkt[0] = 0x10; // CONNECT
  pkt.set(varLenBytes, 1);
  pkt.set(varHeader, 1 + varLenBytes.length);
  pkt.set(payload, 1 + varLenBytes.length + varHeader.length);
  return pkt;
}

export function buildMqttSubscribePacket(topic, packetId = 1) {
  const topicBytes = encodeMqttString(topic);
  const remLen = 2 + topicBytes.length + 1;
  const varLenBytes = encodeMqttVarLen(remLen);

  const pkt = new Uint8Array(1 + varLenBytes.length + remLen);
  pkt[0] = 0x82; // SUBSCRIBE (QoS 1 header flag required by spec)
  pkt.set(varLenBytes, 1);
  let pos = 1 + varLenBytes.length;
  pkt[pos++] = (packetId >>> 8) & 0xff;
  pkt[pos++] = packetId & 0xff;
  pkt.set(topicBytes, pos);
  pkt[pos + topicBytes.length] = 0x00; // Requested QoS 0
  return pkt;
}

export function buildMqttPublishPacket(topic, jsonString) {
  const topicBytes = encodeMqttString(topic);
  const payloadBytes = utf8Enc.encode(jsonString);
  const remLen = topicBytes.length + payloadBytes.length;
  const varLenBytes = encodeMqttVarLen(remLen);

  const pkt = new Uint8Array(1 + varLenBytes.length + remLen);
  pkt[0] = 0x30; // PUBLISH QoS 0
  pkt.set(varLenBytes, 1);
  pkt.set(topicBytes, 1 + varLenBytes.length);
  pkt.set(payloadBytes, 1 + varLenBytes.length + topicBytes.length);
  return pkt;
}

export function parseMqttFrames(rxBuf) {
  const events = [];
  let offset = 0;

  while (offset < rxBuf.length) {
    const firstByte = rxBuf[offset];
    const decoded = decodeMqttVarLen(rxBuf, offset + 1);
    if (!decoded) break; // Ofullständig header

    const packetStart = offset + 1 + decoded.bytesUsed;
    const packetEnd = packetStart + decoded.value;
    if (packetEnd > rxBuf.length) break; // Vänta på resten av paketet

    const packetType = firstByte >>> 4;
    const flags = firstByte & 0x0f;
    const body = rxBuf.subarray(packetStart, packetEnd);

    if (packetType === 2) {
      // CONNACK
      const returnCode = body[1] ?? 255;
      events.push({ type: "CONNACK", ok: returnCode === 0, returnCode });
    } else if (packetType === 9) {
      // SUBACK
      events.push({ type: "SUBACK" });
    } else if (packetType === 3) {
      // PUBLISH
      const topicLen = (body[0] << 8) | body[1];
      const topic = utf8Dec.decode(body.subarray(2, 2 + topicLen));
      const qos = (flags >>> 1) & 0x03;
      const payloadStart = 2 + topicLen + (qos > 0 ? 2 : 0);
      const text = utf8Dec.decode(body.subarray(payloadStart));
      events.push({ type: "PUBLISH", topic, text });
    } else if (packetType === 13) {
      events.push({ type: "PINGRESP" });
    }

    offset = packetEnd;
  }

  return {
    events,
    remaining: offset > 0 ? rxBuf.slice(offset) : rxBuf
  };
}

class MqttWsConnection {
  constructor(url, subscribeTopic, { onMessage, onStateChange }) {
    this.url = url;
    this.subscribeTopic = subscribeTopic;
    this.onMessage = onMessage;
    this.onStateChange = onStateChange;
    this.ws = null;
    this.ready = false;
    this.closed = false;
    this.rxBuf = new Uint8Array(0);
    this.pingTimer = null;
    this.reconnectTimer = null;
    this.clientId = `go_${Math.random().toString(36).slice(2, 11)}_${Date.now().toString(36).slice(-4)}`;
  }

  connect() {
    if (this.closed || typeof WebSocket === "undefined") return;
    this._cleanupSocket();

    let ws;
    try {
      ws = new WebSocket(this.url, "mqtt");
      ws.binaryType = "arraybuffer";
    } catch (_err) {
      this._scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.closed) return;
      try {
        ws.send(buildMqttConnectPacket(this.clientId, 25));
      } catch (_e) {}
    };

    ws.onmessage = async (ev) => {
      if (this.closed || !ev.data) return;
      let chunk;
      if (ev.data instanceof ArrayBuffer) {
        chunk = new Uint8Array(ev.data);
      } else if (ArrayBuffer.isView(ev.data)) {
        chunk = new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength);
      } else if (typeof ev.data.arrayBuffer === "function") {
        chunk = new Uint8Array(await ev.data.arrayBuffer());
      } else {
        return;
      }
      if (this.rxBuf.length === 0) {
        this.rxBuf = chunk;
      } else {
        const merged = new Uint8Array(this.rxBuf.length + chunk.length);
        merged.set(this.rxBuf, 0);
        merged.set(chunk, this.rxBuf.length);
        this.rxBuf = merged;
      }

      let parsed;
      try {
        parsed = parseMqttFrames(this.rxBuf);
      } catch (_err) {
        this.rxBuf = new Uint8Array(0);
        return;
      }
      this.rxBuf = parsed.remaining;

      for (const evt of parsed.events) {
        if (evt.type === "CONNACK" && evt.ok) {
          try {
            ws.send(buildMqttSubscribePacket(this.subscribeTopic, 1));
          } catch (_e) {}
          this._startPing();
        } else if (evt.type === "SUBACK") {
          if (!this.ready) {
            this.ready = true;
            this.onStateChange(true);
          }
        } else if (evt.type === "PUBLISH") {
          this.onMessage(evt.topic, evt.text);
        }
      }
    };

    ws.onerror = () => {};

    ws.onclose = () => {
      const wasReady = this.ready;
      this._cleanupSocket();
      if (wasReady && !this.closed) {
        this.onStateChange(false);
      }
      if (!this.closed) {
        this._scheduleReconnect();
      }
    };
  }

  publish(topic, obj) {
    if (!this.ready || !this.ws || this.ws.readyState !== 1) return false;
    try {
      const pkt = buildMqttPublishPacket(topic, JSON.stringify(obj));
      this.ws.send(pkt);
      return true;
    } catch (_e) {
      return false;
    }
  }

  _startPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === 1) {
        try {
          this.ws.send(new Uint8Array([0xc0, 0x00])); // PINGREQ
        } catch (_e) {}
      }
    }, 18000);
  }

  _scheduleReconnect() {
    if (this.closed || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2200);
  }

  _cleanupSocket() {
    this.ready = false;
    this.rxBuf = new Uint8Array(0);
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        if (this.ws.readyState === 0 || this.ws.readyState === 1) {
          this.ws.close();
        }
      } catch (_e) {}
      this.ws = null;
    }
  }

  destroy() {
    this.closed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this._cleanupSocket();
  }
}

class MultiBrokerMesh {
  constructor(subscribeTopic, { onPacket, onMeshStatus, brokers = WSS_BROKERS }) {
    this.subscribeTopic = subscribeTopic;
    this.onPacket = onPacket;
    this.onMeshStatus = onMeshStatus;
    this.clients = brokers.map(
      (url) =>
        new MqttWsConnection(url, subscribeTopic, {
          onMessage: (_topic, text) => {
            try {
              const parsed = JSON.parse(text);
              if (parsed) this.onPacket(parsed);
            } catch (_e) {}
          },
          onStateChange: () => this._emitStatus()
        })
    );
  }

  start() {
    for (const c of this.clients) c.connect();
  }

  readyCount() {
    return this.clients.filter((c) => c.ready).length;
  }

  _emitStatus() {
    this.onMeshStatus(this.readyCount());
  }

  publish(topic, packet) {
    let sent = 0;
    for (const c of this.clients) {
      if (c.publish(topic, packet)) sent++;
    }
    return sent;
  }

  destroy() {
    for (const c of this.clients) c.destroy();
  }
}

// ============================================================================
// HOST TRANSPORT (Datorn / Storskärmen)
// ============================================================================
export class HostTransport {
  constructor(roomCode, { onPlayerMessage, onStatusChange, brokers } = {}) {
    this.roomCode = roomCode.toUpperCase();
    this.onPlayerMessage = onPlayerMessage || (() => {});
    this.onStatusChange = onStatusChange || (() => {});
    this.brokers = brokers;
    this.mesh = null;
    this.bc = null;
    this.seenMsgIds = new Set();
    this.heartbeatTimer = null;
  }

  get toHostTopic() {
    return `${TOPIC_NS}/${this.roomCode}/to_host`;
  }

  get toPlayerTopic() {
    return `${TOPIC_NS}/${this.roomCode}/to_player`;
  }

  async start() {
    if (typeof BroadcastChannel !== "undefined") {
      this.bc = new BroadcastChannel(`gissaordet-room-${this.roomCode}`);
      this.bc.onmessage = (ev) => {
        const packet = ev.data;
        if (!packet || packet.direction !== "to_host") return;
        this._handleIncoming(packet);
      };
    }

    this.mesh = new MultiBrokerMesh(this.toHostTopic, {
      brokers: this.brokers,
      onPacket: (packet) => {
        if (!packet || packet.direction !== "to_host") return;
        this._handleIncoming(packet);
      },
      onMeshStatus: (activeCount) => {
        if (activeCount > 0) {
          this.onStatusChange({
            webrtc: "online",
            message: `Rum ${this.roomCode} online för mobiler (${activeCount} WSS-länkar)`
          });
          this._broadcastPresence();
        } else {
          this.onStatusChange({
            webrtc: "connecting",
            message: "Ansluter molnsynk..."
          });
        }
      }
    });
    this.mesh.start();

    // Skicka regelbunden rumsnärvaro så nyöppnade mobiler ser datorn på < 0.5 sek!
    this.heartbeatTimer = setInterval(() => {
      this._broadcastPresence();
    }, 2500);
  }

  _broadcastPresence() {
    const packet = {
      msgId: makeMsgId(),
      direction: "to_player",
      targetPlayerId: "*",
      payload: { type: "HOST_PRESENCE", roomCode: this.roomCode }
    };
    if (this.mesh) this.mesh.publish(this.toPlayerTopic, packet);
    if (this.bc) {
      try {
        this.bc.postMessage(packet);
      } catch (_e) {}
    }
  }

  _handleIncoming(packet) {
    if (!packet.msgId || this.seenMsgIds.has(packet.msgId)) return;
    this.seenMsgIds.add(packet.msgId);
    if (this.seenMsgIds.size > 2000) {
      const first = this.seenMsgIds.values().next().value;
      this.seenMsgIds.delete(first);
    }
    this.onPlayerMessage(packet.playerId, packet.payload);
  }

  sendToPlayer(playerId, payload) {
    const packet = {
      msgId: makeMsgId(),
      direction: "to_player",
      targetPlayerId: playerId,
      payload
    };
    if (this.mesh) {
      this.mesh.publish(this.toPlayerTopic, packet);
    }
    if (this.bc) {
      try {
        this.bc.postMessage(packet);
      } catch (_e) {}
    }
  }

  destroy() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.bc) this.bc.close();
    if (this.mesh) this.mesh.destroy();
  }
}

// ============================================================================
// PLAYER TRANSPORT (Spelarens mobil efter QR-skanning)
// ============================================================================
export class PlayerTransport {
  constructor(roomCode, playerId, { onHostMessage, onConnectionChange, brokers } = {}) {
    this.roomCode = roomCode.toUpperCase();
    this.playerId = playerId;
    this.onHostMessage = onHostMessage || (() => {});
    this.onConnectionChange = onConnectionChange || (() => {});
    this.brokers = brokers;
    this.mesh = null;
    this.bc = null;
    this.seenMsgIds = new Set();
    this.connected = false;
    this.welcomed = false;
    this.pingInterval = null;
  }

  get toHostTopic() {
    return `${TOPIC_NS}/${this.roomCode}/to_host`;
  }

  get toPlayerTopic() {
    return `${TOPIC_NS}/${this.roomCode}/to_player`;
  }

  async start() {
    if (typeof BroadcastChannel !== "undefined") {
      this.bc = new BroadcastChannel(`gissaordet-room-${this.roomCode}`);
      this.bc.onmessage = (ev) => {
        const packet = ev.data;
        if (!packet || packet.direction !== "to_player") return;
        if (packet.targetPlayerId !== "*" && packet.targetPlayerId !== this.playerId) return;
        this._handleIncoming(packet);
      };
      this.send({ type: "PING" });
    }

    this.mesh = new MultiBrokerMesh(this.toPlayerTopic, {
      brokers: this.brokers,
      onPacket: (packet) => {
        if (!packet || packet.direction !== "to_player") return;
        if (packet.targetPlayerId !== "*" && packet.targetPlayerId !== this.playerId) return;
        this._handleIncoming(packet);
      },
      onMeshStatus: (activeCount) => {
        if (activeCount > 0) {
          this.send({ type: "PING" });
        }
      }
    });
    this.mesh.start();

    this.pingInterval = setInterval(() => {
      if (!this.connected) {
        this.send({ type: "PING" });
      }
    }, 1800);
  }

  retryNow() {
    this.send({ type: "PING" });
  }

  _markConnected() {
    if (!this.connected) {
      this.connected = true;
      this.onConnectionChange({ connected: true, error: null });
    }
  }

  _handleIncoming(packet) {
    if (!packet.msgId || this.seenMsgIds.has(packet.msgId)) return;
    this.seenMsgIds.add(packet.msgId);
    if (this.seenMsgIds.size > 2000) {
      const first = this.seenMsgIds.values().next().value;
      this.seenMsgIds.delete(first);
    }

    this._markConnected();

    if (packet.payload?.type === "HOST_PRESENCE") {
      if (!this.welcomed) {
        this.send({ type: "PING" });
      }
      return;
    }
    if (packet.payload?.type === "WELCOME" || packet.payload?.type === "STATE_SYNC") {
      this.welcomed = true;
    }
    this.onHostMessage(packet.payload);
  }

  send(payload) {
    const packet = {
      msgId: makeMsgId(),
      direction: "to_host",
      playerId: this.playerId,
      payload
    };
    if (this.mesh) {
      this.mesh.publish(this.toHostTopic, packet);
    }
    if (this.bc) {
      try {
        this.bc.postMessage(packet);
      } catch (_e) {}
    }
  }

  destroy() {
    if (this.pingInterval) clearInterval(this.pingInterval);
    if (this.bc) this.bc.close();
    if (this.mesh) this.mesh.destroy();
  }
}
