/**
 * Realtidsnätverk för Gissa Ordet (100 % statiskt för GitHub Pages).
 *
 * Använder:
 *  1. PeerJS (WebRTC DataChannels med JSON-serialisering & publika STUN-servrar) – så att iPhone/Android
 *     på Wi-Fi eller 4G/5G kan skanna QR-koden och koppla upp sig direkt mot datorn.
 *  2. BroadcastChannel – så att flera flikar på samma enhet synkar på 0 ms.
 */

const PEER_PREFIX = "gissaordet-se-v2-";
const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const PEER_OPTIONS = {
  debug: 0,
  config: {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun2.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" }
    ]
  }
};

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

async function loadPeerClass() {
  if (typeof globalThis !== "undefined" && globalThis.Peer) {
    return globalThis.Peer;
  }
  if (typeof document !== "undefined") {
    // Om fallback-skriptet fortfarande laddas, vänta kort eller ladda jsDelivr
    const loaded = await new Promise((resolve) => {
      let checks = 0;
      const timer = setInterval(() => {
        checks++;
        if (globalThis.Peer) {
          clearInterval(timer);
          resolve(globalThis.Peer);
        } else if (checks >= 12) {
          clearInterval(timer);
          resolve(null);
        }
      }, 150);
    });
    if (loaded) return loaded;
  }
  return null;
}

/**
 * Host-nätverk (körs på laptopen / storskärmen).
 */
export class HostTransport {
  constructor(roomCode, { onPlayerMessage, onStatusChange, onRoomCodeRotated } = {}) {
    this.roomCode = roomCode.toUpperCase();
    this.onPlayerMessage = onPlayerMessage || (() => {});
    this.onStatusChange = onStatusChange || (() => {});
    this.onRoomCodeRotated = onRoomCodeRotated || (() => {});
    this.peer = null;
    this.connections = new Map();
    this.bc = null;
    this.seenMsgIds = new Set();
    this.webrtcReady = false;
    this.rotateAttempts = 0;
  }

  _bindBroadcastChannel() {
    if (this.bc) {
      try {
        this.bc.close();
      } catch (_e) {}
    }
    if (typeof BroadcastChannel !== "undefined") {
      this.bc = new BroadcastChannel(`gissaordet-room-${this.roomCode}`);
      this.bc.onmessage = (ev) => {
        const packet = ev.data;
        if (!packet || packet.direction !== "to_host") return;
        this._handleIncoming(packet);
      };
    }
  }

  async start() {
    this._bindBroadcastChannel();

    const PeerClass = await loadPeerClass();
    if (!PeerClass) {
      this.onStatusChange({
        webrtc: "offline",
        message: "Endast lokal fliksynk (PeerJS blockerades av nätverket)"
      });
      return;
    }

    this._openHostPeer(PeerClass);
  }

  _openHostPeer(PeerClass) {
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch (_e) {}
    }

    const peerId = `${PEER_PREFIX}${this.roomCode}`;
    try {
      this.peer = new PeerClass(peerId, PEER_OPTIONS);

      this.peer.on("open", () => {
        this.webrtcReady = true;
        this.onStatusChange({
          webrtc: "online",
          message: `Rum ${this.roomCode} online för mobiler`
        });
      });

      this.peer.on("connection", (conn) => {
        conn.on("open", () => {
          // Skicka direkt en ping-bekräftelse när kanalen öppnas
          try {
            conn.send({
              msgId: makeMsgId(),
              direction: "to_player",
              targetPlayerId: "*",
              payload: { type: "CHANNEL_OPEN", roomCode: this.roomCode }
            });
          } catch (_e) {}
        });

        conn.on("data", (raw) => {
          const packet = typeof raw === "string" ? safeJsonParse(raw) : raw;
          if (!packet || packet.direction !== "to_host") return;
          if (packet.playerId) {
            this.connections.set(packet.playerId, conn);
          }
          this._handleIncoming(packet);
        });

        conn.on("close", () => {
          for (const [pid, c] of this.connections.entries()) {
            if (c === conn) this.connections.delete(pid);
          }
        });
      });

      this.peer.on("disconnected", () => {
        if (this.peer && !this.peer.destroyed) {
          try {
            this.peer.reconnect();
          } catch (_e) {}
        }
      });

      this.peer.on("error", (err) => {
        // Om rumskoden fortfarande är låst på PeerServer efter siduppdatering -> byt rumskod direkt!
        if (err?.type === "unavailable-id" && this.rotateAttempts < 4) {
          this.rotateAttempts++;
          this.roomCode = generateRoomCode(5);
          this._bindBroadcastChannel();
          this.onRoomCodeRotated(this.roomCode);
          this._openHostPeer(PeerClass);
          return;
        }
        this.onStatusChange({
          webrtc: this.webrtcReady ? "online" : "degraded",
          message: this.webrtcReady
            ? `Rum ${this.roomCode} online`
            : `WebRTC: ${err?.type || "ansluter..."}`
        });
      });
    } catch (_err) {
      this.onStatusChange({ webrtc: "offline", message: "Lokal fliksynk aktiv" });
    }
  }

  _handleIncoming(packet) {
    if (!packet.msgId || this.seenMsgIds.has(packet.msgId)) return;
    this.seenMsgIds.add(packet.msgId);
    if (this.seenMsgIds.size > 1500) {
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
    const conn = this.connections.get(playerId);
    if (conn && conn.open) {
      try {
        conn.send(packet);
      } catch (_e) {}
    }
    if (this.bc) {
      try {
        this.bc.postMessage(packet);
      } catch (_e) {}
    }
  }

  destroy() {
    if (this.bc) this.bc.close();
    if (this.peer) this.peer.destroy();
  }
}

/**
 * Klient-nätverk (körs i varje spelares mobil efter QR-skanning).
 */
export class PlayerTransport {
  constructor(roomCode, playerId, { onHostMessage, onConnectionChange } = {}) {
    this.roomCode = roomCode.toUpperCase();
    this.playerId = playerId;
    this.onHostMessage = onHostMessage || (() => {});
    this.onConnectionChange = onConnectionChange || (() => {});
    this.peer = null;
    this.conn = null;
    this.bc = null;
    this.seenMsgIds = new Set();
    this.connected = false;
    this.retryInterval = null;
  }

  async start() {
    if (typeof BroadcastChannel !== "undefined") {
      this.bc = new BroadcastChannel(`gissaordet-room-${this.roomCode}`);
      this.bc.onmessage = (ev) => {
        const packet = ev.data;
        if (!packet || packet.direction !== "to_player") return;
        if (packet.targetPlayerId !== "*" && packet.targetPlayerId !== this.playerId) return;
        if (!this.connected) {
          this.connected = true;
          this.onConnectionChange({ connected: true, transport: "local" });
        }
        this._handleIncoming(packet);
      };
      this.send({ type: "PING" });
    }

    const PeerClass = await loadPeerClass();
    if (!PeerClass) {
      this.onConnectionChange({
        connected: this.connected,
        error: "Kunde inte ladda PeerJS i mobilens webbläsare."
      });
      return;
    }

    try {
      this.peer = new PeerClass(PEER_OPTIONS);
      this.peer.on("open", () => {
        this._connectToHost();
      });

      this.peer.on("disconnected", () => {
        if (this.peer && !this.peer.destroyed) {
          try {
            this.peer.reconnect();
          } catch (_e) {}
        }
      });

      this.peer.on("error", (err) => {
        if (!this.connected) {
          this.onConnectionChange({
            connected: false,
            error:
              err?.type === "peer-unavailable"
                ? `Hittar ingen aktiv dator med rumskod ${this.roomCode} – kontrollera att storskärmen är upplåst och öppen på datorn!`
                : null
          });
        }
      });

      // Automatisk återanslutningsloop var 3.5 sekund tills kontakt med datorn är upprättad
      this.retryInterval = setInterval(() => {
        if (!this.connected) {
          if (this.bc) this.send({ type: "PING" });
          if (this.peer && !this.peer.destroyed) {
            if (this.peer.disconnected) {
              try {
                this.peer.reconnect();
              } catch (_e) {}
            } else if (!this.conn || !this.conn.open) {
              this._connectToHost();
            }
          }
        }
      }, 3500);
    } catch (_err) {}
  }

  retryNow() {
    this.send({ type: "PING" });
    this._connectToHost();
  }

  _connectToHost() {
    if (!this.peer || this.peer.destroyed || !this.peer.open) return;
    if (this.conn && this.conn.open) {
      this.send({ type: "PING" });
      return;
    }
    if (this.conn) {
      try {
        this.conn.close();
      } catch (_e) {}
    }

    const hostPeerId = `${PEER_PREFIX}${this.roomCode}`;
    const conn = this.peer.connect(hostPeerId, {
      reliable: true,
      serialization: "json"
    });
    this.conn = conn;

    conn.on("open", () => {
      this.connected = true;
      this.onConnectionChange({ connected: true, transport: "webrtc", error: null });
      this.send({ type: "PING" });
    });

    conn.on("data", (raw) => {
      const packet = typeof raw === "string" ? safeJsonParse(raw) : raw;
      if (!packet || packet.direction !== "to_player") return;
      if (packet.targetPlayerId !== "*" && packet.targetPlayerId !== this.playerId) return;
      if (!this.connected) {
        this.connected = true;
        this.onConnectionChange({ connected: true, transport: "webrtc", error: null });
      }
      this._handleIncoming(packet);
    });

    conn.on("close", () => {
      this.connected = false;
      this.onConnectionChange({ connected: false });
    });
  }

  _handleIncoming(packet) {
    if (!packet.msgId || this.seenMsgIds.has(packet.msgId)) return;
    this.seenMsgIds.add(packet.msgId);
    if (this.seenMsgIds.size > 1500) {
      const first = this.seenMsgIds.values().next().value;
      this.seenMsgIds.delete(first);
    }
    if (packet.payload?.type === "CHANNEL_OPEN") {
      this.send({ type: "PING" });
      return;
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
    if (this.conn && this.conn.open) {
      try {
        this.conn.send(packet);
      } catch (_e) {}
    }
    if (this.bc) {
      try {
        this.bc.postMessage(packet);
      } catch (_e) {}
    }
  }

  destroy() {
    if (this.retryInterval) clearInterval(this.retryInterval);
    if (this.bc) this.bc.close();
    if (this.peer) this.peer.destroy();
  }
}

function safeJsonParse(str) {
  try {
    return JSON.parse(str);
  } catch (_e) {
    return null;
  }
}
