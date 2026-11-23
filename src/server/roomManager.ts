import crypto from 'node:crypto';
import { ALL_DIRECTIONS } from '../shared/controls';
import { CUTSCENES, getNextTransitionAfterCutscene } from '../shared/cutscenes';
import { STAGES } from '../shared/maps/stages';
import {
  CUTSCENE_FALLBACK_MS,
  OFFLINE_DELEGATE_MS,
  ROOM_MAX_PLAYERS,
  ROOM_MIN_PLAYERS,
  type CompletionStats,
  type Direction,
  type KeyAssignmentMap,
  type PlayerInputState,
  type PlayerSummary,
  type RoomSnapshot,
  type SimEvent,
} from '../shared/types';
import {
  createSimulation,
  enterStage,
  refreshEffectiveAssignments,
  stepSimulation,
  type SimulationState,
} from './simulation';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PLAYER_COLORS = ['#38BDF8', '#F472B6', '#FACC15', '#4ADE80'] as const;
const ROOM_TTL_MS = 30 * 60 * 1000;

export interface RoomPlayer {
  id: string;
  nickname: string;
  color: string;
  sessionToken: string;
  online: boolean;
  disconnectedAtMs: number | null;
}

export interface Room {
  code: string;
  hostId: string;
  players: RoomPlayer[];
  inputs: Record<string, PlayerInputState>;
  sim: SimulationState;
  effectiveAssignments: KeyAssignmentMap;
  cutEnteredAtMs: number;
  completionStats: CompletionStats | null;
  lastActiveAtMs: number;
}

export function normalizeNickname(raw: string): string {
  const cleaned = raw.trim().slice(0, 12);
  if (!cleaned) {
    throw new Error('INVALID_NICKNAME');
  }
  return cleaned;
}

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 32; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        const idx = Math.floor(Math.max(0, Math.min(0.999999, this.rng())) * ROOM_CODE_CHARS.length);
        code += ROOM_CODE_CHARS[idx];
      }
      if (!this.rooms.has(code)) return code;
    }
    let fallback = '';
    do {
      fallback = crypto.randomBytes(2).toString('hex').toUpperCase();
    } while (this.rooms.has(fallback));
    return fallback;
  }

  private getRoomOrThrow(code: string): Room {
    const normalized = code.trim().toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    return room;
  }

  createRoom(nickname: string, nowMs = Date.now()): { room: Room; player: RoomPlayer } {
    const cleanName = normalizeNickname(nickname);
    const code = this.generateCode();
    const host: RoomPlayer = {
      id: `p_${crypto.randomUUID().slice(0, 8)}`,
      nickname: cleanName,
      color: PLAYER_COLORS[0],
      sessionToken: crypto.randomUUID(),
      online: true,
      disconnectedAtMs: null,
    };

    // Placeholder 2-id simulation until game starts with actual 2..4 playerIds
    const sim = createSimulation([host.id, `${host.id}_pending`], nowMs, this.rng);
    sim.phase = 'lobby';

    const room: Room = {
      code,
      hostId: host.id,
      players: [host],
      inputs: { [host.id]: {} },
      sim,
      effectiveAssignments: { ...sim.effectiveAssignments },
      cutEnteredAtMs: nowMs,
      completionStats: null,
      lastActiveAtMs: nowMs,
    };
    this.rooms.set(code, room);
    return { room, player: host };
  }

  joinRoom(
    code: string,
    nickname: string,
    sessionToken?: string,
    nowMs = Date.now(),
  ): { room: Room; player: RoomPlayer } {
    const room = this.getRoomOrThrow(code);
    room.lastActiveAtMs = nowMs;

    if (sessionToken) {
      const existing = room.players.find((p) => p.sessionToken === sessionToken);
      if (existing) {
        existing.online = true;
        existing.disconnectedAtMs = null;
        this.syncDelegation(room, nowMs);
        return { room, player: existing };
      }
    }

    if (room.players.length >= ROOM_MAX_PLAYERS) {
      throw new Error('ROOM_FULL');
    }
    if (room.sim.phase !== 'lobby') {
      throw new Error('GAME_ALREADY_STARTED');
    }

    const cleanName = normalizeNickname(nickname);
    const player: RoomPlayer = {
      id: `p_${crypto.randomUUID().slice(0, 8)}`,
      nickname: cleanName,
      color: PLAYER_COLORS[room.players.length % PLAYER_COLORS.length],
      sessionToken: crypto.randomUUID(),
      online: true,
      disconnectedAtMs: null,
    };
    room.players.push(player);
    room.inputs[player.id] = {};
    return { room, player };
  }

  handleDisconnect(code: string, playerId: string, nowMs = Date.now()): void {
    const room = this.rooms.get(code.trim().toUpperCase());
    if (!room) return;
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return;

    // Immediately release all held direction keys so character stops moving
    room.inputs[playerId] = {};
    player.online = false;
    player.disconnectedAtMs = nowMs;
  }

  handleInput(code: string, playerId: string, dir: Direction, pressed: boolean): void {
    if (!(ALL_DIRECTIONS as readonly string[]).includes(dir) || typeof pressed !== 'boolean') {
      return;
    }
    const room = this.rooms.get(code.trim().toUpperCase());
    if (!room) return;
    if (!room.inputs[playerId]) {
      room.inputs[playerId] = {};
    }
    room.inputs[playerId][dir] = pressed;
    room.lastActiveAtMs = Date.now();
  }

  startGame(code: string, playerId: string, nowMs = Date.now()): void {
    const room = this.getRoomOrThrow(code);
    if (playerId !== room.hostId) throw new Error('HOST_ONLY');
    const onlinePlayers = room.players.filter((p) => p.online);
    if (onlinePlayers.length < ROOM_MIN_PLAYERS) {
      throw new Error('NEED_MIN_PLAYERS');
    }

    const ids = room.players.map((p) => p.id);
    const sim = createSimulation(ids, nowMs, this.rng);
    sim.phase = 'cutscene';
    sim.cutsceneId = 'prologue';
    sim.cutIndex = 0;
    room.sim = sim;
    room.completionStats = null;
    room.cutEnteredAtMs = nowMs;
    room.lastActiveAtMs = nowMs;
    for (const id of ids) {
      room.inputs[id] = {};
    }
    this.syncDelegation(room, nowMs);
  }

  restartToLobby(code: string, playerId: string, nowMs = Date.now()): void {
    const room = this.getRoomOrThrow(code);
    if (playerId !== room.hostId && room.sim.phase !== 'completed') {
      throw new Error('HOST_ONLY');
    }
    const ids = room.players.map((p) => p.id);
    const sim = createSimulation(ids.length >= 2 ? ids : [room.hostId, `${room.hostId}_pending`], nowMs, this.rng);
    sim.phase = 'lobby';
    room.sim = sim;
    room.completionStats = null;
    room.effectiveAssignments = { ...sim.effectiveAssignments };
    room.lastActiveAtMs = nowMs;
    for (const p of room.players) {
      room.inputs[p.id] = {};
    }
  }

  advanceCutscene(
    code: string,
    playerId: string,
    expectedCutIndex: number,
    nowMs = Date.now(),
  ): void {
    const room = this.getRoomOrThrow(code);
    if (room.sim.phase !== 'cutscene') return;

    // Duplicate / stale tap protection (Review Focus #1)
    if (expectedCutIndex !== room.sim.cutIndex) return;

    const host = room.players.find((p) => p.id === room.hostId);
    const hostOffline = !host || !host.online;
    const elapsedOnCut = nowMs - room.cutEnteredAtMs;
    if (playerId !== room.hostId && !hostOffline && elapsedOnCut < CUTSCENE_FALLBACK_MS) {
      throw new Error('HOST_ONLY');
    }

    room.lastActiveAtMs = nowMs;
    const def = CUTSCENES[room.sim.cutsceneId];
    if (room.sim.cutIndex + 1 < def.panels.length) {
      room.sim.cutIndex += 1;
      room.cutEnteredAtMs = nowMs;
      return;
    }

    const next = getNextTransitionAfterCutscene(room.sim.cutsceneId);
    if (next.type === 'stage') {
      const ids = room.players.map((p) => p.id);
      enterStage(room.sim, next.stageId, ids, nowMs);
      for (const id of ids) room.inputs[id] = {};
      this.syncDelegation(room, nowMs);
    } else {
      room.sim.phase = 'completed';
      room.completionStats = {
        elapsedMs: room.sim.elapsedMs,
        resetCount: room.sim.resetCount,
        teamNames: room.players.map((p) => p.nickname),
      };
    }
  }

  private syncDelegation(room: Room, nowMs: number): void {
    const disconnectedIds: string[] = [];
    for (const p of room.players) {
      if (!p.online && p.disconnectedAtMs !== null && nowMs - p.disconnectedAtMs >= OFFLINE_DELEGATE_MS) {
        disconnectedIds.push(p.id);
      }
    }
    room.sim.disconnectedIds = disconnectedIds;
    refreshEffectiveAssignments(room.sim);
    room.effectiveAssignments = { ...room.sim.effectiveAssignments };
  }

  tickAll(nowMs: number, dtMs: number): Map<string, SimEvent[]> {
    const eventsByRoom = new Map<string, SimEvent[]>();
    for (const [code, room] of this.rooms.entries()) {
      const anyOnline = room.players.some((p) => p.online);
      if (!anyOnline && nowMs - room.lastActiveAtMs > ROOM_TTL_MS) {
        this.rooms.delete(code);
        continue;
      }
      if (anyOnline) {
        room.lastActiveAtMs = nowMs;
      }

      if (room.sim.phase === 'lobby' || room.sim.phase === 'completed') {
        continue;
      }

      this.syncDelegation(room, nowMs);
      const prevPhase = room.sim.phase;
      const prevWorld = room.sim.world;
      const events = stepSimulation(room.sim, room.inputs, dtMs);
      room.effectiveAssignments = { ...room.sim.effectiveAssignments };

      if ((prevPhase === 'playing' && room.sim.phase !== 'playing') || prevWorld !== room.sim.world) {
        for (const p of room.players) {
          room.inputs[p.id] = {};
        }
      }
      if (prevPhase !== 'cutscene' && room.sim.phase === 'cutscene') {
        room.cutEnteredAtMs = nowMs;
      }
      if (events.length > 0) {
        eventsByRoom.set(code, events);
      }
    }
    return eventsByRoom;
  }

  getRoom(code: string): Room | undefined {
    return this.rooms.get(code.trim().toUpperCase());
  }

  getSnapshot(code: string, nowMs = Date.now()): RoomSnapshot {
    const room = this.getRoomOrThrow(code);
    const stage = STAGES[room.sim.stageId];
    const players: PlayerSummary[] = room.players.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      color: p.color,
      online: p.online,
    }));

    return {
      code: room.code,
      hostId: room.hostId,
      players,
      phase: room.sim.phase,
      world: room.sim.world,
      stageId: room.sim.stageId,
      cutsceneId: room.sim.cutsceneId,
      cutIndex: room.sim.cutIndex,
      cutsceneElapsedMs: room.sim.phase === 'cutscene' ? Math.max(0, nowMs - room.cutEnteredAtMs) : 0,
      playerX: room.sim.playerX,
      playerY: room.sim.playerY,
      facing: room.sim.facing,
      isJittering: room.sim.isJittering,
      conflictAxes: [...room.sim.conflictAxes],
      gold: room.sim.gold,
      hunger: room.sim.hunger,
      collectedPodIds: [...room.sim.collectedPodIds],
      gateOpen: room.sim.gateOpen,
      obstacles: room.sim.obstacles.map((o) => ({ ...o })),
      sandTileTimers: { ...room.sim.sandTileTimers },
      collapsedTiles: [...room.sim.collapsedTiles],
      visionRadius: stage.visionRadius,
      windActive: room.sim.windActive,
      windVx: room.sim.windVx,
      windVy: room.sim.windVy,
      fatherX: room.sim.fatherX,
      fatherY: room.sim.fatherY,
      monologueText: room.sim.monologueText,
      keyIntroRemainingMs: room.sim.keyIntroRemainingMs,
      assignments: { ...room.effectiveAssignments },
      fixedByPlayer: { ...room.sim.fixedByPlayer },
      bonusDirection: room.sim.bonusDirection,
      rotationRemainingMs: room.sim.rotationRemainingMs,
      rotationWarn: room.sim.rotationWarn,
      resetCount: room.sim.resetCount,
      elapsedMs: room.sim.elapsedMs,
      completionStats: room.completionStats,
    };
  }
}
