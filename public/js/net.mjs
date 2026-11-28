// public/js/net.mjs
// v3.1 Client WebSocket transport, sessionStorage reconnect hydration, RTT ping,
// teamName/roleSeed room creation, and isolated subscribe_dashboard support.

import { C2S_TYPES, S2C_TYPES, normalizeRoomCode } from '/shared/protocol.mjs';

const STORAGE_KEY = 'rotp_reconnect_session_v1';

export class GameNet {
  constructor() {
    this.ws = null;
    this.listeners = new Map();
    this.connected = false;
    this.rttMs = null;
    this.pingTimer = null;
    this.reconnectTimer = null;
    this.reconnectAttempt = 0;
    this.intentionalLeave = false;
    this.dashboardMode = false;
    this.pendingQueue = [];
  }

  on(type, handler) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type).add(handler);
    return () => this.listeners.get(type)?.delete(handler);
  }

  emit(type, payload) {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[GameNet] Listener error on ${type}:`, err);
      }
    }
  }

  loadStoredSession() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.roomCode && parsed.reconnectToken) {
        return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return null;
  }

  saveStoredSession({ roomCode, reconnectToken, nickname, teamName }) {
    try {
      if (!roomCode || !reconnectToken) return;
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          roomCode,
          reconnectToken,
          nickname: nickname || '',
          teamName: teamName || '',
          savedAt: Date.now(),
        })
      );
    } catch {
      // ignore storage errors
    }
  }

  clearStoredSession() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }

  getWsUrl() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}`;
  }

  connect({ onOpen } = {}) {
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      if (this.ws.readyState === WebSocket.OPEN && onOpen) onOpen();
      return;
    }

    clearTimeout(this.reconnectTimer);
    const ws = new WebSocket(this.getWsUrl());
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this.connected = true;
      this.reconnectAttempt = 0;
      this.startHeartbeat();
      this.emit('connection_state', { connected: true });

      while (this.pendingQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
        ws.send(this.pendingQueue.shift());
      }
      if (onOpen) onOpen();
    });

    ws.addEventListener('message', (ev) => {
      if (this.ws !== ws) return;
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === S2C_TYPES.PONG) {
        this.rttMs = Math.max(0, Date.now() - msg.clientTs);
        this.emit('rtt', { rttMs: this.rttMs });
        return;
      }

      if (msg.type === S2C_TYPES.ROOM_JOINED) {
        this.intentionalLeave = false;
        this.saveStoredSession({
          roomCode: msg.roomCode,
          reconnectToken: msg.reconnectToken,
          nickname: msg.players?.find((p) => p.slotIndex === msg.slotIndex)?.nickname || '',
          teamName: msg.teamName || '',
        });
      }

      this.emit(msg.type, msg);
    });

    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.connected = false;
      this.stopHeartbeat();
      this.emit('connection_state', { connected: false });

      if (this.dashboardMode) {
        const delay = Math.min(3000, 500 * Math.pow(1.6, this.reconnectAttempt));
        this.reconnectAttempt += 1;
        this.reconnectTimer = setTimeout(() => {
          this.connect({
            onOpen: () => {
              this.subscribeDashboard(true);
              this.emit('dashboard_reconnected', {});
            },
          });
        }, delay);
        return;
      }

      const stored = this.loadStoredSession();
      if (!this.intentionalLeave && stored) {
        const delay = Math.min(3000, 400 * Math.pow(1.8, this.reconnectAttempt));
        this.reconnectAttempt += 1;
        this.reconnectTimer = setTimeout(() => {
          this.connect({
            onOpen: () => {
              this.send(C2S_TYPES.JOIN_ROOM, {
                roomCode: stored.roomCode,
                nickname: stored.nickname || '순례자',
                reconnectToken: stored.reconnectToken,
              });
            },
          });
        }, delay);
      }
    });

    ws.addEventListener('error', () => {
      // Handled by close listener
    });
  }

  startHeartbeat() {
    this.stopHeartbeat();
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: C2S_TYPES.PING, clientTs: Date.now() }));
      }
    }, 5000);
  }

  stopHeartbeat() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  send(type, payload = {}) {
    const serialized = JSON.stringify({ type, ...payload });
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(serialized);
      return;
    }
    this.pendingQueue.push(serialized);
    this.connect();
  }

  subscribeDashboard(subscribe = true) {
    this.send(C2S_TYPES.SUBSCRIBE_DASHBOARD, { subscribe: Boolean(subscribe) });
  }

  createRoom({ nickname, teamName, roleSeed, solo = false, debugStage, windSeed, skipBriefing }) {
    this.intentionalLeave = false;
    this.clearStoredSession();
    const payload = { nickname, solo: Boolean(solo) };
    if (teamName) payload.teamName = teamName;
    if (roleSeed !== undefined && roleSeed !== null && Number.isFinite(Number(roleSeed))) {
      payload.roleSeed = Number(roleSeed) >>> 0;
    }
    if (debugStage) payload.debugStage = debugStage;
    if (windSeed !== undefined && windSeed !== null) payload.windSeed = Number(windSeed);
    if (skipBriefing) payload.skipBriefing = true;
    this.send(C2S_TYPES.CREATE_ROOM, payload);
  }

  joinRoom({ roomCode, nickname, reconnectToken }) {
    this.intentionalLeave = false;
    const normalized = normalizeRoomCode(roomCode);
    const payload = { roomCode: normalized, nickname };
    if (reconnectToken) payload.reconnectToken = reconnectToken;
    this.send(C2S_TYPES.JOIN_ROOM, payload);
  }

  startGame({ debugStage, windSeed, skipBriefing, roleSeed } = {}) {
    const payload = {};
    if (debugStage) payload.debugStage = debugStage;
    if (windSeed !== undefined && windSeed !== null) payload.windSeed = Number(windSeed);
    if (skipBriefing !== undefined) payload.skipBriefing = Boolean(skipBriefing);
    if (roleSeed !== undefined && roleSeed !== null && Number.isFinite(Number(roleSeed))) {
      payload.roleSeed = Number(roleSeed) >>> 0;
    }
    this.send(C2S_TYPES.START_GAME, payload);
  }

  sendInputState(seq, dirs) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: C2S_TYPES.INPUT_STATE,
        seq,
        dirs,
      })
    );
  }

  sendSyncConfirm(promptId) {
    this.send(C2S_TYPES.SYNC_CONFIRM, { promptId });
  }

  leaveRoom() {
    this.intentionalLeave = true;
    clearTimeout(this.reconnectTimer);
    this.clearStoredSession();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: C2S_TYPES.LEAVE_ROOM }));
    }
  }
}
