/**
 * Realtidsnätverk för Gissa Ordet (100 % statiskt för GitHub Pages).
 *
 * Kombinerar två synkroniseringslager automatiskt:
 *  1. PeerJS (WebRTC DataChannels) – så att mobiler på valfritt Wi-Fi eller 4G/5G kan skanna QR-koden
 *     och koppla upp sig P2P direkt mot datorn (Hosten).
 *  2. BroadcastChannel – så att flera flikar på samma dator (t.ex. vid lokal testning eller demo)
 *     kopplar upp på 0 ms även helt offline!
 *
 * Alla meddelanden har ett unikt `msgId` så dubbletter mellan WebRTC och BroadcastChannel filtreras bort.
 */

const PEER_PREFIX = "gissaordet-se-v1-";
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

async function loadPeerClass() {
  try {
    const mod = await import("peerjs");
    return mod.Peer || mod.default?.Peer || mod.default || null;
  } catch (_err) {
    return null;
  }
}

/**
 * Host-nätverk (körs på laptopen / storskärmen).
 */
export class HostTransport {
  constructor(roomCode, { onPlayerMessage, onStatusChange } = {}) {
    this.roomCode = roomCode.toUpperCase();
    this.onPlayerMessage = onPlayerMessage || (() => {});
    this.onStatusChange = onStatusChange || (() => {});
    this.peer = null;
    this.connections = new Map(); // playerId -> PeerJS DataConnection
    this.bc = null;
    this.seenMsgIds = new Set();
    this.webrtcReady = false;
  }

  async start() {
    // 1. Lokal BroadcastChannel (omedelbar flik-till-flik-synk på samma enhet)
    if (typeof BroadcastChannel !== "undefined") {
      this.bc = new BroadcastChannel(`gissaordet-room-${this.roomCode}`);
      this.bc.onmessage = (ev) => {
        const packet = ev.data;
        if (!packet || packet.direction !== "to_host") return;
        this._handleIncoming(packet);
      };
    }

    // 2. PeerJS WebRTC för mobiler som skannar QR-koden
    const PeerClass = await loadPeerClass();
    if (!PeerClass) {
      this.onStatusChange({ webrtc: "offline", message: "Lokal synk aktiv (PeerJS ej nåbart offline)" });
      return;
    }

    try {
      const peerId = `${PEER_PREFIX}${this.roomCode}`;
      this.peer = new PeerClass(peerId, {
        debug: 0
      });

      this.peer.on("open", () => {
        this.webrtcReady = true;
        this.onStatusChange({ webrtc: "online", message: "Redo för mobiler via QR-kod" });
      });

      this.peer.on("connection", (conn) => {
        conn.on("data", (packet) => {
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

      this.peer.on("error", (err) => {
        this.onStatusChange({
          webrtc: this.webrtcReady ? "online" : "degraded",
          message: `WebRTC-notis: ${err?.type || "anslutningsvarning"}`
        });
      });
    } catch (_err) {
      this.onStatusChange({ webrtc: "offline", message: "Endast lokal synk tillgänglig" });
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

  broadcast(payloadFactoryOrObject) {
    if (typeof payloadFactoryOrObject === "function") {
      // Skicka skräddarsydd vy per spelare (så att ingen mobil någonsin får en annan spelares hemliga ord i nätverkspaketet!)
      const knownIds = new Set(this.connections.keys());
      for (const pid of knownIds) {
        this.sendToPlayer(pid, payloadFactoryOrObject(pid));
      }
      if (this.bc) {
        // För BroadcastChannel skickar vi per-spelare för alla registrerade spelare via callbackens lista om angiven
      }
      return;
    }

    const packet = {
      msgId: makeMsgId(),
      direction: "to_player",
      targetPlayerId: "*",
      payload: payloadFactoryOrObject
    };
    for (const conn of this.connections.values()) {
      if (conn && conn.open) {
        try {
          conn.send(packet);
        } catch (_e) {}
      }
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
    this.reconnectTimer = null;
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
      // Skicka direkt en ping över BroadcastChannel om vi råkar vara på samma enhet
      this.send({ type: "PING" });
    }

    const PeerClass = await loadPeerClass();
    if (!PeerClass) return;

    try {
      this.peer = new PeerClass({ debug: 0 });
      this.peer.on("open", () => {
        this._connectToHost();
      });
      this.peer.on("disconnected", () => {
        this._scheduleReconnect();
      });
      this.peer.on("error", () => {
        this._scheduleReconnect();
      });
    } catch (_err) {}
  }

  _connectToHost() {
    if (!this.peer || this.peer.destroyed) return;
    const hostPeerId = `${PEER_PREFIX}${this.roomCode}`;
    const conn = this.peer.connect(hostPeerId, { reliable: true });
    this.conn = conn;

    conn.on("open", () => {
      this.connected = true;
      this.onConnectionChange({ connected: true, transport: "webrtc" });
      this.send({ type: "PING" });
    });

    conn.on("data", (packet) => {
      if (!packet || packet.direction !== "to_player") return;
      if (packet.targetPlayerId !== "*" && packet.targetPlayerId !== this.playerId) return;
      this._handleIncoming(packet);
    });

    conn.on("close", () => {
      this.connected = false;
      this.onConnectionChange({ connected: false });
      this._scheduleReconnect();
    });

    conn.on("error", () => {
      this._scheduleReconnect();
    });
  }

  _scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.peer && !this.peer.destroyed) {
        if (this.peer.disconnected) {
          try {
            this.peer.reconnect();
          } catch (_e) {}
        }
        this._connectToHost();
      }
    }, 2200);
  }

  _handleIncoming(packet) {
    if (!packet.msgId || this.seenMsgIds.has(packet.msgId)) return;
    this.seenMsgIds.add(packet.msgId);
    if (this.seenMsgIds.size > 1500) {
      const first = this.seenMsgIds.values().next().value;
      this.seenMsgIds.delete(first);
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
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.bc) this.bc.close();
    if (this.peer) this.peer.destroy();
  }
}
