// server/room-manager.mjs
// Manages up to 80 concurrent cooperative/solo rooms, single 30Hz master simulation loop,
// 20Hz single-stringify broadcast, 8-substage role rotation, hostSlot auto-migration,
// full-phase reconnect hydration (including STAGE_BRIEFING, PROLOGUE_DEPOSIT_SHOWCASE,
// STAGE2_MIRAGE_CLIMAX, REPENTANCE_PROMPT, COMPLETE), and room GC.

import crypto from 'node:crypto';
import {
  ARCADE_STAGES,
  DIRS,
  PLAYER_LIMITS,
  ROOM_LIMITS,
  SNAPSHOT_RATE,
  TICK_RATE,
  getAssignedDirections,
  getAssignedDirectionsBySlot,
  getEffectiveDirections,
  normalizeStageId,
} from '../shared/constants.mjs';
import {
  C2S_TYPES,
  ERROR_CODES,
  ROOM_CODE_ALPHABET,
  S2C_TYPES,
  buildErrorMessage,
  encodeMessage,
  parseClientMessage,
} from '../shared/protocol.mjs';
import { GameSim } from './game-sim.mjs';

const WS_OPEN = 1;

function randomId(bytes = 12) {
  return crypto.randomBytes(bytes).toString('hex');
}

export class RoomManager {
  constructor() {
    /** @type {Map<string, object>} */
    this.rooms = new Map();
    /** @type {Map<object, object>} ws -> clientContext */
    this.clients = new Map();

    this.tickIntervalMs = 1000 / TICK_RATE;
    this.snapshotIntervalMs = 1000 / SNAPSHOT_RATE;
    this.tickIntervalNs = BigInt(Math.round(1_000_000_000 / TICK_RATE));
    this.snapshotIntervalNs = BigInt(Math.round(1_000_000_000 / SNAPSHOT_RATE));
    this.gcIntervalNs = 10_000_000_000n;

    this.nextSimTickNs = 0n;
    this.nextSnapshotNs = 0n;
    this.nextGcNs = 0n;
    this.lastSimTickNs = 0n;
    this.driftSamplesMs = [];
    this.maxDriftSamples = 300; // 10s rolling window at 30Hz

    this.loopHandle = null;
  }

  start() {
    if (this.loopHandle) return;
    const nowNs = process.hrtime.bigint();
    this.lastSimTickNs = nowNs;
    this.nextSimTickNs = nowNs + this.tickIntervalNs;
    this.nextSnapshotNs = nowNs + this.snapshotIntervalNs;
    this.nextGcNs = nowNs + this.gcIntervalNs;

    // High-precision 5ms scheduler avoids Windows 15.6ms timer quantization drift across 60 rooms / 200 clients
    this.loopHandle = setInterval(() => this.onSchedulerPulse(), 5);
    if (typeof this.loopHandle.unref === 'function') {
      this.loopHandle.unref();
    }
  }

  stop() {
    if (this.loopHandle) {
      clearInterval(this.loopHandle);
      this.loopHandle = null;
    }
  }

  getHealthMetrics() {
    let connectedClients = 0;
    for (const ws of this.clients.keys()) {
      if (ws.readyState === WS_OPEN) connectedClients += 1;
    }

    let tickDriftP99Ms = 0;
    if (this.driftSamplesMs.length > 0) {
      const sorted = [...this.driftSamplesMs].sort((a, b) => a - b);
      const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99));
      tickDriftP99Ms = Math.round(sorted[idx] * 100) / 100;
    }

    return {
      activeRooms: this.rooms.size,
      connectedClients,
      tickDriftP99Ms,
    };
  }

  registerSocket(ws) {
    this.clients.set(ws, {
      ws,
      roomCode: null,
      playerId: null,
      windowStartMs: Date.now(),
      msgCountInWindow: 0,
      warnedInWindow: false,
    });
  }

  handleSocketClose(ws) {
    const ctx = this.clients.get(ws);
    if (!ctx) return;
    this.clients.delete(ws);

    if (!ctx.roomCode) return;
    const room = this.rooms.get(ctx.roomCode);
    if (!room) return;

    const player = room.players.find((p) => p.playerId === ctx.playerId);
    if (!player || player.ws !== ws) {
      // Stale socket closed after reconnect took over
      return;
    }

    player.ws = null;
    player.connected = false;
    player.disconnectedAt = Date.now();
    player.inputDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };

    const connectedSlots = this.getConnectedSlots(room);
    if (connectedSlots.length === 0) {
      room.allDisconnectedAt = Date.now();
    } else if (room.hostSlot === player.slotIndex) {
      // Automatic hostSlot migration to lowest connected slotIndex
      room.hostSlot = Math.min(...connectedSlots);
    }

    this.syncRoomInputs(room);
    if (room.sim) {
      room.sim.onConnectionsChanged();
    }
    this.broadcastRoster(room);
  }

  handleRawMessage(ws, rawData) {
    const ctx = this.clients.get(ws);
    if (!ctx) return;

    // Per-socket rate limit protection
    const now = Date.now();
    if (now - ctx.windowStartMs >= 1000) {
      ctx.windowStartMs = now;
      ctx.msgCountInWindow = 0;
      ctx.warnedInWindow = false;
    }
    ctx.msgCountInWindow += 1;

    if (ctx.msgCountInWindow > ROOM_LIMITS.RATE_LIMIT_CLOSE_PER_SEC) {
      try {
        ws.close(1008, 'Rate limit exceeded');
      } catch {
        // ignore close error
      }
      return;
    }
    if (ctx.msgCountInWindow > ROOM_LIMITS.RATE_LIMIT_WARN_PER_SEC) {
      if (!ctx.warnedInWindow) {
        ctx.warnedInWindow = true;
        this.sendJson(
          ws,
          buildErrorMessage(
            ERROR_CODES.RATE_LIMITED,
            '입력 전송 빈도가 너무 높습니다. 잠시 후 다시 시도해 주세요.'
          )
        );
      }
      return;
    }

    const parsed = parseClientMessage(rawData);
    if (!parsed.ok) {
      this.sendJson(ws, buildErrorMessage(parsed.code, parsed.error));
      return;
    }

    const msg = parsed.value;
    switch (msg.type) {
      case C2S_TYPES.PING:
        this.sendJson(ws, {
          type: S2C_TYPES.PONG,
          clientTs: msg.clientTs,
          serverTs: now,
        });
        break;
      case C2S_TYPES.CREATE_ROOM:
        this.handleCreateRoom(ws, ctx, msg);
        break;
      case C2S_TYPES.JOIN_ROOM:
        this.handleJoinRoom(ws, ctx, msg);
        break;
      case C2S_TYPES.LEAVE_ROOM:
        this.handleLeaveRoom(ws, ctx);
        break;
      case C2S_TYPES.START_GAME:
        this.handleStartGame(ws, ctx, msg);
        break;
      case C2S_TYPES.INPUT_STATE:
        this.handleInputState(ws, ctx, msg);
        break;
      case C2S_TYPES.SYNC_CONFIRM:
        this.handleSyncConfirm(ws, ctx, msg);
        break;
      default:
        break;
    }
  }

  generateRoomCode() {
    for (let attempt = 0; attempt < 256; attempt += 1) {
      let code = '';
      for (let i = 0; i < ROOM_LIMITS.ROOM_CODE_LENGTH; i += 1) {
        const idx = crypto.randomInt(0, ROOM_CODE_ALPHABET.length);
        code += ROOM_CODE_ALPHABET[idx];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Unable to allocate unique room code');
  }

  handleCreateRoom(ws, ctx, msg) {
    if (ctx.roomCode) {
      this.handleLeaveRoom(ws, ctx);
    }

    if (this.rooms.size >= ROOM_LIMITS.MAX_ROOMS) {
      this.collectGarbage(Date.now());
    }
    if (this.rooms.size >= ROOM_LIMITS.MAX_ROOMS) {
      this.sendJson(
        ws,
        buildErrorMessage(
          ERROR_CODES.ROOM_FULL,
          '현재 수련회 서버의 최대 방 개수(80개)가 모두 사용 중입니다.'
        )
      );
      return;
    }

    const roomCode = this.generateRoomCode();
    const now = Date.now();
    const playerId = randomId(8);
    const reconnectToken = randomId(16);

    const hostPlayer = {
      playerId,
      slotIndex: 0,
      nickname: msg.nickname,
      reconnectToken,
      connected: true,
      left: false,
      disconnectedAt: null,
      ws,
      lastSeq: 0,
      inputDirs: { UP: false, DOWN: false, LEFT: false, RIGHT: false },
    };

    const room = {
      roomCode,
      roomState: 'LOBBY',
      solo: Boolean(msg.solo),
      hostSlot: 0,
      stage: 'PROLOGUE',
      debugStage: msg.debugStage ? normalizeStageId(msg.debugStage) : undefined,
      skipBriefing: Boolean(msg.skipBriefing),
      windSeed: msg.windSeed,
      createdAt: now,
      completedAt: null,
      allDisconnectedAt: null,
      players: [hostPlayer],
      sim: null,
    };

    this.rooms.set(roomCode, room);
    ctx.roomCode = roomCode;
    ctx.playerId = playerId;

    this.sendRoomJoined(ws, room, hostPlayer);
    this.broadcastRoster(room);
  }

  handleJoinRoom(ws, ctx, msg) {
    const room = this.rooms.get(msg.roomCode);
    if (!room) {
      this.sendJson(
        ws,
        buildErrorMessage(
          ERROR_CODES.ROOM_NOT_FOUND,
          `방 코드 [${msg.roomCode}]를 찾을 수 없습니다.`
        )
      );
      return;
    }

    // 1. Check valid reconnectToken FIRST (exempt from ALREADY_STARTED)
    if (msg.reconnectToken) {
      const existing = room.players.find(
        (p) => !p.left && p.reconnectToken && p.reconnectToken === msg.reconnectToken
      );
      if (existing) {
        if (ctx.roomCode && (ctx.roomCode !== room.roomCode || ctx.playerId !== existing.playerId)) {
          this.handleLeaveRoom(ws, ctx);
        }
        if (existing.ws && existing.ws !== ws) {
          const oldWs = existing.ws;
          const oldCtx = this.clients.get(oldWs);
          if (oldCtx) {
            oldCtx.roomCode = null;
            oldCtx.playerId = null;
          }
          existing.ws = null;
          try {
            oldWs.close(1000, 'Replaced by reconnected session');
          } catch {
            // ignore
          }
        }

        const hadConnectedBefore = this.getConnectedSlots(room).length > 0;
        existing.ws = ws;
        existing.connected = true;
        existing.disconnectedAt = null;
        existing.inputDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };
        room.allDisconnectedAt = null;

        if (!hadConnectedBefore) {
          room.hostSlot = existing.slotIndex;
        }

        ctx.roomCode = room.roomCode;
        ctx.playerId = existing.playerId;

        this.syncRoomInputs(room);

        // Ordered mid-game state hydration across ALL v2.1 phases (MASTER_PLAN.md v2.1 §5.1):
        // room_joined MUST be message #1 on the reconnecting socket before any roster/prompt broadcast.
        this.sendRoomJoined(ws, room, existing);
        this.broadcastRoster(room);
        if (room.sim) {
          room.reconnectingWs = ws;
          try {
            room.sim.onConnectionsChanged();
          } finally {
            room.reconnectingWs = null;
          }
        }
        this.hydrateReconnectedClient(ws, room);
        return;
      }
    }

    // 2. New join without valid matching reconnectToken
    if (ctx.roomCode && ctx.roomCode !== room.roomCode) {
      this.handleLeaveRoom(ws, ctx);
    }

    if (room.roomState !== 'LOBBY') {
      this.sendJson(
        ws,
        buildErrorMessage(
          ERROR_CODES.ALREADY_STARTED,
          '이미 여정이 시작된 방에는 새로 참가할 수 없습니다.'
        )
      );
      return;
    }

    const maxPlayers = room.solo ? 1 : PLAYER_LIMITS.MAX_PLAYERS;
    if (room.players.length >= maxPlayers) {
      this.sendJson(
        ws,
        buildErrorMessage(
          ERROR_CODES.ROOM_FULL,
          room.solo
            ? '1인 솔로 프리뷰 방에는 추가 입장할 수 없습니다.'
            : '방 정원(최대 4명)이 모두 찼습니다.'
        )
      );
      return;
    }

    const slotIndex = room.players.length;
    const playerId = randomId(8);
    const reconnectToken = randomId(16);

    const hadConnected = this.getConnectedSlots(room).length > 0;
    const newPlayer = {
      playerId,
      slotIndex,
      nickname: msg.nickname,
      reconnectToken,
      connected: true,
      left: false,
      disconnectedAt: null,
      ws,
      lastSeq: 0,
      inputDirs: { UP: false, DOWN: false, LEFT: false, RIGHT: false },
    };

    room.players.push(newPlayer);
    room.allDisconnectedAt = null;
    if (!hadConnected) {
      room.hostSlot = slotIndex;
    }

    ctx.roomCode = room.roomCode;
    ctx.playerId = playerId;

    this.sendRoomJoined(ws, room, newPlayer);
    this.broadcastRoster(room);
  }

  handleLeaveRoom(ws, ctx) {
    if (!ctx.roomCode) return;
    const room = this.rooms.get(ctx.roomCode);
    const leavingPlayerId = ctx.playerId;
    ctx.roomCode = null;
    ctx.playerId = null;

    if (!room) return;
    const idx = room.players.findIndex((p) => p.playerId === leavingPlayerId);
    if (idx === -1) return;

    const player = room.players[idx];
    player.ws = null;
    player.connected = false;
    player.inputDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };

    if (room.roomState === 'LOBBY') {
      room.players.splice(idx, 1);
      if (room.players.length === 0) {
        this.rooms.delete(room.roomCode);
        return;
      }
      room.players.forEach((p, newSlot) => {
        p.slotIndex = newSlot;
      });
      const connectedSlots = this.getConnectedSlots(room);
      room.hostSlot = connectedSlots.length > 0 ? Math.min(...connectedSlots) : 0;
      if (connectedSlots.length === 0) {
        room.allDisconnectedAt = Date.now();
      }
      this.broadcastRoster(room);
      return;
    }

    // In PLAYING or COMPLETE: permanently retire slot & invalidate token
    player.left = true;
    player.reconnectToken = null;
    player.disconnectedAt = Date.now();

    const connectedSlots = this.getConnectedSlots(room);
    if (connectedSlots.length === 0) {
      room.allDisconnectedAt = Date.now();
      if (room.roomState === 'COMPLETE' || room.players.every((p) => p.left)) {
        this.rooms.delete(room.roomCode);
        return;
      }
    } else if (room.hostSlot === player.slotIndex) {
      room.hostSlot = Math.min(...connectedSlots);
    }

    this.syncRoomInputs(room);
    if (room.sim) {
      room.sim.onConnectionsChanged();
    }
    this.broadcastRoster(room);
  }

  getHostNickname(room) {
    const host =
      room.players.find((p) => p.slotIndex === room.hostSlot && !p.left) ||
      room.players.find((p) => !p.left) ||
      room.players[0];
    return host?.nickname || '방장';
  }

  handleStartGame(ws, ctx, msg) {
    const room = ctx.roomCode ? this.rooms.get(ctx.roomCode) : null;
    if (!room) {
      this.sendJson(ws, buildErrorMessage(ERROR_CODES.ROOM_NOT_FOUND, '소속된 방이 없습니다.'));
      return;
    }

    const caller = room.players.find((p) => p.playerId === ctx.playerId);
    if (!caller || caller.slotIndex !== room.hostSlot) {
      this.sendJson(
        ws,
        buildErrorMessage(ERROR_CODES.NOT_HOST, '방장만 게임을 시작할 수 있습니다.')
      );
      return;
    }

    if (room.roomState !== 'LOBBY') {
      this.sendJson(
        ws,
        buildErrorMessage(ERROR_CODES.ALREADY_STARTED, '이미 게임이 시작되었습니다.')
      );
      return;
    }

    const activePlayers = room.players.filter(
      (p) => p.connected && !p.left && p.ws && p.ws.readyState === WS_OPEN
    );
    const minRequired = room.solo ? 1 : PLAYER_LIMITS.MIN_COOP_PLAYERS;
    if (activePlayers.length < minRequired) {
      this.sendJson(
        ws,
        buildErrorMessage(
          ERROR_CODES.MIN_PLAYERS,
          '협동 모드를 시작하려면 최소 2명 이상의 참가자가 필요합니다.'
        )
      );
      return;
    }

    // Prune disconnected lobby ghosts and compact slotIndex 0..n-1 before starting
    if (activePlayers.length !== room.players.length) {
      room.players = activePlayers;
      room.players.forEach((p, idx) => {
        p.slotIndex = idx;
      });
    }
    const updatedCaller = room.players.find((p) => p.playerId === ctx.playerId);
    room.hostSlot = updatedCaller ? updatedCaller.slotIndex : 0;

    const rawInitialStage = msg.debugStage || room.debugStage || 'PROLOGUE';
    const initialStage = normalizeStageId(rawInitialStage) || 'PROLOGUE';
    const windSeed = msg.windSeed ?? room.windSeed ?? 20261128;
    const skipBriefing = Boolean(msg.skipBriefing ?? room.skipBriefing);

    room.stage = initialStage;
    room.roomState = initialStage === 'COMPLETE' ? 'COMPLETE' : 'PLAYING';
    if (room.roomState === 'COMPLETE') {
      room.completedAt = Date.now();
    }

    room.sim = new GameSim({
      roomCode: room.roomCode,
      playerCount: room.players.length,
      initialStage,
      windSeed,
      skipBriefing,
      getConnectedSlots: () => this.getConnectedSlots(room),
      getPlayerNicknames: () => room.players.map((p) => p.nickname),
      getHostNickname: () => this.getHostNickname(room),
      onEvent: (evt) => this.handleSimEvent(room, evt),
    });

    room.stage = room.sim.stage;
    this.broadcastRoster(room);
    this.emitStageEntryMessages(room);
  }

  handleInputState(ws, ctx, msg) {
    const room = ctx.roomCode ? this.rooms.get(ctx.roomCode) : null;
    if (!room || room.roomState !== 'PLAYING' || !room.sim) return;

    const player = room.players.find((p) => p.playerId === ctx.playerId);
    if (!player || !player.connected) return;

    player.lastSeq = msg.seq;
    for (const dir of DIRS) {
      player.inputDirs[dir] = Boolean(msg.dirs[dir]);
    }
    this.syncRoomInputs(room);
  }

  handleSyncConfirm(ws, ctx, msg) {
    const room = ctx.roomCode ? this.rooms.get(ctx.roomCode) : null;
    if (!room || room.roomState !== 'PLAYING' || !room.sim) return;

    const player = room.players.find((p) => p.playerId === ctx.playerId);
    if (!player || !player.connected) return;

    room.sim.handleSyncConfirm(player.slotIndex, msg.promptId);
  }

  getConnectedSlots(room) {
    const slots = [];
    for (const p of room.players) {
      if (p.connected && !p.left && p.ws && p.ws.readyState === WS_OPEN) {
        slots.push(p.slotIndex);
      }
    }
    return slots.sort((a, b) => a - b);
  }

  computeRoomDirections(room) {
    const count = Math.max(1, room.players.length);
    const stageId = room.stage || 'STAGE_1_1';
    const connectedSlots = this.getConnectedSlots(room);
    const cacheKey = `${count}:${stageId}:${connectedSlots.join(',')}`;

    if (room.cachedDirections && room.cachedDirections.key === cacheKey) {
      return room.cachedDirections;
    }

    const assignedBySlot = getAssignedDirectionsBySlot(count, stageId);
    const effectiveBySlot = getEffectiveDirections(count, stageId, connectedSlots);
    room.cachedDirections = { key: cacheKey, assignedBySlot, effectiveBySlot };
    return room.cachedDirections;
  }

  syncRoomInputs(room) {
    if (!room.sim) return;
    const { effectiveBySlot } = this.computeRoomDirections(room);
    const combined = { UP: false, DOWN: false, LEFT: false, RIGHT: false };

    for (const p of room.players) {
      if (!p.connected || p.left) continue;
      const allowed = effectiveBySlot[p.slotIndex] || [];
      for (const dir of allowed) {
        if (p.inputDirs[dir]) {
          combined[dir] = true;
        }
      }
    }
    room.sim.setActiveDirs(combined);
  }

  handleSimEvent(room, evt) {
    if (evt.type === 'stage_changed') {
      room.stage = evt.stage;
      if (evt.stage === 'COMPLETE') {
        room.roomState = 'COMPLETE';
        room.completedAt = Date.now();
      }
      // Clear held keys on stage transition so rotated roles start clean
      for (const p of room.players) {
        p.inputDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };
      }
      this.syncRoomInputs(room);
      this.broadcastRoster(room);
      this.emitStageEntryMessages(room);
      return;
    }

    if (evt.type === 'briefing_progress') {
      if (ARCADE_STAGES.includes(room.stage)) {
        const { assignedBySlot, effectiveBySlot } = this.computeRoomDirections(room);
        this.broadcastRoom(
          room,
          S2C_TYPES.STAGE_INIT,
          room.sim.getStageInitPayload(assignedBySlot, effectiveBySlot)
        );
      }
      return;
    }

    if (evt.type === 'briefing_completed') {
      if (ARCADE_STAGES.includes(room.stage)) {
        const { assignedBySlot, effectiveBySlot } = this.computeRoomDirections(room);
        this.broadcastRoom(
          room,
          S2C_TYPES.STAGE_INIT,
          room.sim.getStageInitPayload(assignedBySlot, effectiveBySlot)
        );
        this.broadcastRoom(room, S2C_TYPES.STATE_SNAPSHOT, room.sim.getSnapshotPayload());
      }
      return;
    }

    if (evt.type === 'comic_state') {
      this.broadcastRoom(room, S2C_TYPES.COMIC_STATE, evt.payload);
      return;
    }

    if (evt.type === 'narrative_event') {
      this.broadcastRoom(room, S2C_TYPES.NARRATIVE_EVENT, evt.payload);
      return;
    }

    if (evt.type === 'fx_event') {
      this.broadcastRoom(room, S2C_TYPES.FX_EVENT, evt.payload);
      return;
    }

    if (evt.type === 'game_complete') {
      room.stage = 'COMPLETE';
      room.roomState = 'COMPLETE';
      room.completedAt = Date.now();
      this.broadcastRoster(room);
      this.broadcastRoom(room, S2C_TYPES.GAME_COMPLETE, evt.payload);
    }
  }

  emitStageEntryMessages(room) {
    if (!room.sim) return;
    if (room.stage === 'PROLOGUE' || room.stage === 'EPILOGUE') {
      this.broadcastRoom(room, S2C_TYPES.COMIC_STATE, room.sim.getComicStatePayload());
      return;
    }
    if (ARCADE_STAGES.includes(room.stage)) {
      const { assignedBySlot, effectiveBySlot } = this.computeRoomDirections(room);
      this.broadcastRoom(
        room,
        S2C_TYPES.STAGE_INIT,
        room.sim.getStageInitPayload(assignedBySlot, effectiveBySlot)
      );
      this.broadcastRoom(room, S2C_TYPES.STATE_SNAPSHOT, room.sim.getSnapshotPayload());
      return;
    }
    if (room.stage === 'COMPLETE') {
      this.broadcastRoom(room, S2C_TYPES.GAME_COMPLETE, room.sim.getGameCompletePayload());
    }
  }

  hydrateReconnectedClient(ws, room) {
    if (!room.sim || room.roomState === 'LOBBY') return;

    if (room.stage === 'PROLOGUE' || room.stage === 'EPILOGUE') {
      this.sendJson(ws, {
        type: S2C_TYPES.COMIC_STATE,
        ...room.sim.getComicStatePayload(),
      });
      return;
    }

    if (ARCADE_STAGES.includes(room.stage)) {
      const { assignedBySlot, effectiveBySlot } = this.computeRoomDirections(room);
      this.sendJson(ws, {
        type: S2C_TYPES.STAGE_INIT,
        ...room.sim.getStageInitPayload(assignedBySlot, effectiveBySlot),
      });
      this.sendJson(ws, {
        type: S2C_TYPES.STATE_SNAPSHOT,
        ...room.sim.getSnapshotPayload(),
      });
      if (room.sim.lastPromptNarrative && room.sim.activePromptId) {
        this.sendJson(ws, {
          type: S2C_TYPES.NARRATIVE_EVENT,
          ...room.sim.lastPromptNarrative,
          confirmedSlots: room.sim.getConfirmedSlotsArray(),
          requiredCount: room.sim.getRequiredConfirmCount(),
        });
      }
      return;
    }

    if (room.stage === 'COMPLETE' || room.roomState === 'COMPLETE') {
      this.sendJson(ws, {
        type: S2C_TYPES.GAME_COMPLETE,
        ...room.sim.getGameCompletePayload(),
      });
    }
  }

  buildRosterPlayers(room) {
    const { assignedBySlot, effectiveBySlot } = this.computeRoomDirections(room);
    return room.players.map((p) => ({
      playerId: p.playerId,
      slotIndex: p.slotIndex,
      nickname: p.nickname,
      connected: Boolean(p.connected && !p.left),
      assignedDirs:
        assignedBySlot[p.slotIndex] ||
        getAssignedDirections(room.players.length, room.stage, p.slotIndex),
      effectiveDirs: effectiveBySlot[p.slotIndex] || [],
    }));
  }

  sendRoomJoined(ws, room, player) {
    this.sendJson(ws, {
      type: S2C_TYPES.ROOM_JOINED,
      roomCode: room.roomCode,
      roomState: room.roomState,
      playerId: player.playerId,
      slotIndex: player.slotIndex,
      hostSlot: room.hostSlot,
      reconnectToken: player.reconnectToken,
      solo: room.solo,
      stage: room.stage,
      players: this.buildRosterPlayers(room),
    });
  }

  broadcastRoster(room) {
    this.broadcastRoom(room, S2C_TYPES.ROOM_ROSTER, {
      roomCode: room.roomCode,
      roomState: room.roomState,
      hostSlot: room.hostSlot,
      solo: room.solo,
      stage: room.stage,
      players: this.buildRosterPlayers(room),
    });
  }

  broadcastRoom(room, type, payload) {
    const serialized = encodeMessage(type, payload);
    for (const p of room.players) {
      if (room.reconnectingWs && p.ws === room.reconnectingWs) {
        continue;
      }
      if (
        p.connected &&
        p.ws &&
        p.ws.readyState === WS_OPEN &&
        p.ws.bufferedAmount < ROOM_LIMITS.MAX_BUFFERED_BYTES
      ) {
        p.ws.send(serialized);
      }
    }
  }

  sendJson(ws, obj) {
    if (ws && ws.readyState === WS_OPEN && ws.bufferedAmount < ROOM_LIMITS.MAX_BUFFERED_BYTES) {
      ws.send(JSON.stringify(obj));
    }
  }

  onSchedulerPulse() {
    const nowNs = process.hrtime.bigint();

    if (nowNs >= this.nextSimTickNs) {
      const actualElapsedMs = Number(nowNs - this.lastSimTickNs) / 1_000_000;
      const driftMs = Math.max(0, Number(nowNs - this.nextSimTickNs) / 1_000_000);
      this.lastSimTickNs = nowNs;

      this.nextSimTickNs += this.tickIntervalNs;
      if (nowNs - this.nextSimTickNs > this.tickIntervalNs) {
        this.nextSimTickNs = nowNs + this.tickIntervalNs;
      }

      this.driftSamplesMs.push(driftMs);
      if (this.driftSamplesMs.length > this.maxDriftSamples) {
        this.driftSamplesMs.shift();
      }

      const dtSec = Math.min(0.1, actualElapsedMs / 1000);
      for (const room of this.rooms.values()) {
        if (room.roomState === 'PLAYING' && room.sim) {
          room.sim.step(dtSec);
        }
      }
    }

    if (nowNs >= this.nextSnapshotNs) {
      this.nextSnapshotNs += this.snapshotIntervalNs;
      if (nowNs - this.nextSnapshotNs > this.snapshotIntervalNs) {
        this.nextSnapshotNs = nowNs + this.snapshotIntervalNs;
      }

      for (const room of this.rooms.values()) {
        if (room.roomState === 'PLAYING' && room.sim && ARCADE_STAGES.includes(room.stage)) {
          // Single JSON.stringify per room for 200P scalability
          const payload = room.sim.getSnapshotPayload();
          this.broadcastRoom(room, S2C_TYPES.STATE_SNAPSHOT, payload);
        }
      }
    }

    if (nowNs >= this.nextGcNs) {
      this.nextGcNs = nowNs + this.gcIntervalNs;
      this.collectGarbage(Date.now());
    }
  }

  collectGarbage(nowMs) {
    for (const [code, room] of this.rooms.entries()) {
      if (
        room.allDisconnectedAt !== null &&
        nowMs - room.allDisconnectedAt >= ROOM_LIMITS.RECONNECT_GRACE_MS
      ) {
        this.rooms.delete(code);
        continue;
      }
      if (
        room.roomState === 'LOBBY' &&
        nowMs - room.createdAt >= ROOM_LIMITS.LOBBY_IDLE_TTL_MS
      ) {
        this.closeRoomSockets(room, 'Lobby idle timeout');
        this.rooms.delete(code);
        continue;
      }
      if (
        room.roomState === 'COMPLETE' &&
        room.completedAt !== null &&
        nowMs - room.completedAt >= ROOM_LIMITS.COMPLETE_TTL_MS
      ) {
        this.closeRoomSockets(room, 'Completed room expired');
        this.rooms.delete(code);
      }
    }
  }

  closeRoomSockets(room, reason) {
    for (const p of room.players) {
      if (p.ws && p.ws.readyState === WS_OPEN) {
        try {
          p.ws.close(1000, reason);
        } catch {
          // ignore
        }
      }
    }
  }
}
