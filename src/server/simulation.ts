import {
  assignDirectionsForWorld,
  delegateDisconnectedDirections,
  resolveMovementInput,
  rotateBonusDirection,
} from '../shared/controls';
import { getNextTransitionAfterStage, STAGES } from '../shared/maps/stages';
import type { ObstacleBlueprint, StageMapDefinition } from '../shared/maps/types';
import {
  INITIAL_GOLD,
  KEY_INTRO_MS,
  MAP_SIZE_PX,
  ROTATION_INTERVAL_MS,
  ROTATION_WARN_MS,
  SAND_COLLAPSE_MS,
  STAGE2_MAX_HUNGER,
  STAGE2_START_HUNGER,
  TILE_SIZE_PX,
  type CutsceneId,
  type Direction,
  type GamePhase,
  type KeyAssignmentMap,
  type PlayerInputState,
  type Rect,
  type RuntimeObstacle,
  type SimEvent,
  type SubStageId,
  type WorldNumber,
} from '../shared/types';

const PLAYER_HALF = 5;
const PLAYER_SPEED = 96; // px/sec
const HUNGER_DRAIN_PER_SEC = 3.8;
const CAROB_HEAL_AMOUNT = 14;
const BANKRUPT_DURATION_MS = 3200;
const FATHER_RESCUE_DURATION_MS = 2800;

export interface SimulationState {
  phase: GamePhase;
  world: WorldNumber;
  stageId: SubStageId;
  cutsceneId: CutsceneId;
  cutIndex: number;
  playerX: number;
  playerY: number;
  facing: Direction;
  isJittering: boolean;
  conflictAxes: ('vertical' | 'horizontal')[];
  gold: number;
  hunger: number;
  collectedPodIds: string[];
  gateOpen: boolean;
  obstacles: RuntimeObstacle[];
  sandTileTimers: Record<string, number>;
  collapsedTiles: string[];
  windActive: boolean;
  windVx: number;
  windVy: number;
  windClockMs: number;
  fatherX: number | null;
  fatherY: number | null;
  sequenceTimerMs: number;
  keyIntroRemainingMs: number;
  resetCount: number;
  startedAtMs: number;
  elapsedMs: number;
  assignments: KeyAssignmentMap;
  effectiveAssignments: KeyAssignmentMap;
  fixedByPlayer: Record<string, Direction[]>;
  bonusDirection: Direction | null;
  rotationRemainingMs: number;
  rotationWarn: boolean;
  monologueText: string | null;
  monologueTimerMs: number;
  hungryMonologueCooldownMs: number;
  playerIds: string[];
  disconnectedIds: string[];
  patrolMeta: Record<string, ObstacleBlueprint>;
  monologueCursor: number;
  rng: () => number;
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function playerRect(x: number, y: number): Rect {
  return { x: x - PLAYER_HALF, y: y - PLAYER_HALF, w: PLAYER_HALF * 2, h: PLAYER_HALF * 2 };
}

function obstacleRect(obs: RuntimeObstacle): Rect {
  return { x: obs.x - obs.w / 2, y: obs.y - obs.h / 2, w: obs.w, h: obs.h };
}

function cloneObstacles(blueprints: ObstacleBlueprint[]): {
  obstacles: RuntimeObstacle[];
  patrolMeta: Record<string, ObstacleBlueprint>;
} {
  const patrolMeta: Record<string, ObstacleBlueprint> = {};
  const obstacles = blueprints.map((bp) => {
    patrolMeta[bp.id] = bp;
    return {
      id: bp.id,
      kind: bp.kind,
      x: bp.x,
      y: bp.y,
      w: bp.w,
      h: bp.h,
      vx: bp.vx,
      vy: bp.vy,
      label: bp.label,
      variant: 'default' as const,
    };
  });
  return { obstacles, patrolMeta };
}

export function createSimulation(
  playerIds: string[],
  nowMs = 0,
  rng: () => number = Math.random,
): SimulationState {
  const initialAssign = assignDirectionsForWorld(playerIds, undefined, rng);
  const firstStage = STAGES['1-1'];
  const { obstacles, patrolMeta } = cloneObstacles(firstStage.obstacles);

  return {
    phase: 'lobby',
    world: 1,
    stageId: '1-1',
    cutsceneId: 'prologue',
    cutIndex: 0,
    playerX: firstStage.spawn.x,
    playerY: firstStage.spawn.y,
    facing: 'up',
    isJittering: false,
    conflictAxes: [],
    gold: INITIAL_GOLD,
    hunger: STAGE2_START_HUNGER,
    collectedPodIds: [],
    gateOpen: true,
    obstacles,
    sandTileTimers: {},
    collapsedTiles: [],
    windActive: false,
    windVx: 0,
    windVy: 0,
    windClockMs: 0,
    fatherX: null,
    fatherY: null,
    sequenceTimerMs: 0,
    keyIntroRemainingMs: 0,
    resetCount: 0,
    startedAtMs: nowMs,
    elapsedMs: 0,
    assignments: initialAssign.assignments,
    effectiveAssignments: { ...initialAssign.assignments },
    fixedByPlayer: initialAssign.fixedByPlayer,
    bonusDirection: initialAssign.bonusDirection,
    rotationRemainingMs: ROTATION_INTERVAL_MS,
    rotationWarn: false,
    monologueText: null,
    monologueTimerMs: 0,
    hungryMonologueCooldownMs: 0,
    playerIds: [...playerIds],
    disconnectedIds: [],
    patrolMeta,
    monologueCursor: 0,
    rng,
  };
}

export function refreshEffectiveAssignments(sim: SimulationState): void {
  const onlineIds = sim.playerIds.filter((id) => !sim.disconnectedIds.includes(id));
  sim.effectiveAssignments = delegateDisconnectedDirections(
    sim.assignments,
    onlineIds,
    sim.disconnectedIds,
  );
}

export function enterStage(
  sim: SimulationState,
  stageId: SubStageId,
  playerIds: string[],
  _nowMs: number,
): SimEvent[] {
  const stage: StageMapDefinition = STAGES[stageId];
  const worldChanged = sim.world !== stage.world || sim.phase === 'lobby' || sim.phase === 'cutscene';
  sim.playerIds = [...playerIds];
  sim.stageId = stageId;
  sim.world = stage.world;
  sim.playerX = stage.spawn.x;
  sim.playerY = stage.spawn.y;
  sim.facing = 'up';
  sim.isJittering = false;
  sim.conflictAxes = [];
  sim.collectedPodIds = [];
  sim.gateOpen = stage.id !== '2-1' && stage.id !== '2-2';
  sim.sandTileTimers = {};
  sim.collapsedTiles = [];
  sim.windActive = false;
  sim.windVx = stage.windPattern?.vx ?? 0;
  sim.windVy = stage.windPattern?.vy ?? 0;
  sim.windClockMs = 0;
  sim.fatherX = null;
  sim.fatherY = null;
  sim.sequenceTimerMs = 0;
  sim.monologueText = null;
  sim.monologueTimerMs = 0;
  sim.hungryMonologueCooldownMs = 1500;

  if (stage.world === 2) {
    sim.hunger = STAGE2_START_HUNGER;
  }

  const cloned = cloneObstacles(stage.obstacles);
  sim.obstacles = cloned.obstacles;
  sim.patrolMeta = cloned.patrolMeta;

  if (worldChanged) {
    const next = assignDirectionsForWorld(playerIds, sim.assignments, sim.rng);
    sim.assignments = next.assignments;
    sim.fixedByPlayer = next.fixedByPlayer;
    sim.bonusDirection = next.bonusDirection;
    sim.rotationRemainingMs = ROTATION_INTERVAL_MS;
    sim.rotationWarn = false;
    refreshEffectiveAssignments(sim);
    sim.keyIntroRemainingMs = KEY_INTRO_MS;
    sim.phase = 'key_intro';
  } else {
    sim.keyIntroRemainingMs = 0;
    sim.phase = 'playing';
  }

  return [];
}

function moveWithWalls(sim: SimulationState, stage: StageMapDefinition, dx: number, dy: number): void {
  if (dx !== 0) {
    const nextX = Math.max(PLAYER_HALF, Math.min(MAP_SIZE_PX - PLAYER_HALF, sim.playerX + dx));
    const rectX = playerRect(nextX, sim.playerY);
    if (!stage.walls.some((w) => rectsOverlap(rectX, w))) {
      sim.playerX = nextX;
    }
  }
  if (dy !== 0) {
    const nextY = Math.max(PLAYER_HALF, Math.min(MAP_SIZE_PX - PLAYER_HALF, sim.playerY + dy));
    const rectY = playerRect(sim.playerX, nextY);
    if (!stage.walls.some((w) => rectsOverlap(rectY, w))) {
      sim.playerY = nextY;
    }
  }
}

function updateObstacles(sim: SimulationState, dtSec: number): void {
  for (const obs of sim.obstacles) {
    const meta = sim.patrolMeta[obs.id];
    obs.x += obs.vx * dtSec;
    obs.y += obs.vy * dtSec;
    if (meta?.patrolMinX !== undefined && obs.x <= meta.patrolMinX) {
      obs.x = meta.patrolMinX;
      obs.vx = Math.abs(obs.vx);
    } else if (meta?.patrolMaxX !== undefined && obs.x >= meta.patrolMaxX) {
      obs.x = meta.patrolMaxX;
      obs.vx = -Math.abs(obs.vx);
    }
    if (meta?.patrolMinY !== undefined && obs.y <= meta.patrolMinY) {
      obs.y = meta.patrolMinY;
      obs.vy = Math.abs(obs.vy);
    } else if (meta?.patrolMaxY !== undefined && obs.y >= meta.patrolMaxY) {
      obs.y = meta.patrolMaxY;
      obs.vy = -Math.abs(obs.vy);
    }
  }
}

function triggerBankruptcy(sim: SimulationState, events: SimEvent[]): void {
  sim.phase = 'bankrupting';
  sim.sequenceTimerMs = BANKRUPT_DURATION_MS;
  sim.isJittering = false;
  sim.conflictAxes = [];
  for (const obs of sim.obstacles) {
    if (obs.kind === 'fake_friend' || obs.kind === 'dancer') {
      obs.variant = 'alt';
    }
  }
  events.push({ type: 'bankrupt_blackout' });
}

function emitMonologue(sim: SimulationState, pool: string[], events: SimEvent[]): void {
  if (pool.length === 0) return;
  const text = pool[sim.monologueCursor % pool.length];
  sim.monologueCursor++;
  sim.monologueText = text;
  sim.monologueTimerMs = 2600;
  events.push({ type: 'monologue', text });
}

function resetToSpawn(
  sim: SimulationState,
  stage: StageMapDefinition,
  reason: 'obstacle' | 'starved' | 'sand_fall',
  events: SimEvent[],
): void {
  sim.playerX = stage.spawn.x;
  sim.playerY = stage.spawn.y;
  sim.resetCount++;
  sim.isJittering = false;
  sim.conflictAxes = [];
  if (stage.world === 2) {
    sim.hunger = STAGE2_START_HUNGER;
    sim.collectedPodIds = [];
    sim.gateOpen = stage.id !== '2-1' && stage.id !== '2-2';
  }
  if (stage.world === 3) {
    sim.sandTileTimers = {};
    sim.collapsedTiles = [];
  }
  events.push({ type: 'spawn_reset', reason });
}

export function stepSimulation(
  sim: SimulationState,
  inputsByPlayer: Record<string, PlayerInputState>,
  dtMs: number,
): SimEvent[] {
  const events: SimEvent[] = [];
  if (sim.phase === 'lobby' || sim.phase === 'completed' || sim.phase === 'cutscene') {
    return events;
  }

  sim.elapsedMs += dtMs;
  if (sim.monologueTimerMs > 0) {
    sim.monologueTimerMs = Math.max(0, sim.monologueTimerMs - dtMs);
    if (sim.monologueTimerMs === 0) sim.monologueText = null;
  }

  if (sim.phase === 'key_intro') {
    sim.keyIntroRemainingMs = Math.max(0, sim.keyIntroRemainingMs - dtMs);
    if (sim.keyIntroRemainingMs === 0) {
      sim.phase = 'playing';
    } else {
      return events;
    }
  }

  if (sim.phase === 'bankrupting') {
    sim.sequenceTimerMs -= dtMs;
    const ratio = Math.max(0, sim.sequenceTimerMs / BANKRUPT_DURATION_MS);
    sim.gold = Math.max(0, Math.floor(sim.gold * ratio));
    for (const obs of sim.obstacles) {
      if (obs.kind === 'fake_friend' || obs.kind === 'bill') {
        obs.x += (sim.playerX - obs.x) * Math.min(1, (dtMs / 1000) * 1.4);
        obs.y += (sim.playerY - obs.y) * Math.min(1, (dtMs / 1000) * 1.4);
      }
    }
    if (sim.sequenceTimerMs <= 0) {
      sim.gold = 0;
      sim.phase = 'cutscene';
      sim.cutsceneId = 'intermission_1';
      sim.cutIndex = 0;
    }
    return events;
  }

  if (sim.phase === 'father_rescue') {
    sim.sequenceTimerMs -= dtMs;
    if (sim.fatherX !== null && sim.fatherY !== null) {
      const dx = sim.playerX - sim.fatherX;
      const dy = sim.playerY - sim.fatherY;
      const dist = Math.hypot(dx, dy);
      if (dist > 4) {
        const step = Math.min(dist, 140 * (dtMs / 1000));
        sim.fatherX += (dx / dist) * step;
        sim.fatherY += (dy / dist) * step;
      }
      sim.obstacles = sim.obstacles.filter(
        (obs) => Math.hypot(obs.x - sim.fatherX!, obs.y - sim.fatherY!) > 28,
      );
    }
    if (sim.sequenceTimerMs <= 0) {
      sim.obstacles = [];
      sim.phase = 'cutscene';
      sim.cutsceneId = 'epilogue';
      sim.cutIndex = 0;
    }
    return events;
  }

  if (sim.phase !== 'playing') {
    return events;
  }

  const stage = STAGES[sim.stageId];
  const dtSec = dtMs / 1000;

  if (sim.bonusDirection && sim.playerIds.length === 3) {
    sim.rotationRemainingMs -= dtMs;
    sim.rotationWarn = sim.rotationRemainingMs <= ROTATION_WARN_MS;
    if (sim.rotationRemainingMs <= 0) {
      const rotated = rotateBonusDirection(sim.playerIds, sim.assignments, sim.bonusDirection, sim.rng);
      sim.assignments = rotated.assignments;
      sim.rotationRemainingMs = ROTATION_INTERVAL_MS;
      sim.rotationWarn = false;
      refreshEffectiveAssignments(sim);
    }
  }

  const move = resolveMovementInput(sim.effectiveAssignments, inputsByPlayer);
  sim.isJittering = move.isJittering;
  sim.conflictAxes = move.conflictAxes;

  if (Math.abs(move.vx) > Math.abs(move.vy)) {
    sim.facing = move.vx > 0 ? 'right' : 'left';
  } else if (Math.abs(move.vy) > 0) {
    sim.facing = move.vy > 0 ? 'down' : 'up';
  }

  moveWithWalls(sim, stage, move.vx * PLAYER_SPEED * dtSec, move.vy * PLAYER_SPEED * dtSec);
  updateObstacles(sim, dtSec);

  const pRect = playerRect(sim.playerX, sim.playerY);

  if (stage.world === 1) {
    if (stage.redCarpetTriggerY !== null && sim.playerY <= stage.redCarpetTriggerY) {
      triggerBankruptcy(sim, events);
      return events;
    }
    for (const obs of sim.obstacles) {
      if (rectsOverlap(pRect, obstacleRect(obs))) {
        const lost = Math.min(sim.gold, stage.goldPenalty);
        sim.gold -= lost;
        events.push({ type: 'gold_lost', amount: lost, x: sim.playerX, y: sim.playerY });
        if (sim.gold <= 0) {
          sim.gold = 0;
          triggerBankruptcy(sim, events);
          return events;
        }
        resetToSpawn(sim, stage, 'obstacle', events);
        return events;
      }
    }
  }

  if (stage.world === 2) {
    sim.hunger = Math.max(0, sim.hunger - dtSec * HUNGER_DRAIN_PER_SEC);
    sim.hungryMonologueCooldownMs = Math.max(0, sim.hungryMonologueCooldownMs - dtMs);

    for (const pod of stage.carobPods) {
      if (sim.collectedPodIds.includes(pod.id)) continue;
      if (Math.hypot(sim.playerX - pod.x, sim.playerY - pod.y) <= 13) {
        sim.collectedPodIds.push(pod.id);
        sim.hunger = Math.min(STAGE2_MAX_HUNGER, sim.hunger + CAROB_HEAL_AMOUNT);
        events.push({ type: 'carob_eaten', podId: pod.id, x: pod.x, y: pod.y });
        emitMonologue(sim, stage.monologues.carob, events);
        if (sim.collectedPodIds.length >= stage.carobPods.length && !sim.gateOpen) {
          sim.gateOpen = true;
          events.push({ type: 'gate_opened' });
        }
      }
    }

    if (sim.hunger > 0 && sim.hunger <= 36 && sim.hungryMonologueCooldownMs <= 0) {
      emitMonologue(sim, stage.monologues.hungry, events);
      sim.hungryMonologueCooldownMs = 5200;
    }

    if (sim.hunger <= 0) {
      resetToSpawn(sim, stage, 'starved', events);
      return events;
    }

    for (const obs of sim.obstacles) {
      if (rectsOverlap(pRect, obstacleRect(obs))) {
        emitMonologue(sim, stage.monologues.chase, events);
        resetToSpawn(sim, stage, 'obstacle', events);
        return events;
      }
    }
  }

  if (stage.world === 3) {
    if (stage.windPattern) {
      sim.windClockMs += dtMs;
      const inCycle = sim.windClockMs % stage.windPattern.cycleMs;
      sim.windActive = inCycle < stage.windPattern.activeMs;
      sim.windVx = stage.windPattern.vx;
      sim.windVy = stage.windPattern.vy;
      if (sim.windActive) {
        moveWithWalls(sim, stage, stage.windPattern.vx * dtSec, stage.windPattern.vy * dtSec);
      }
    } else {
      sim.windActive = false;
    }

    const col = Math.floor(sim.playerX / TILE_SIZE_PX);
    const row = Math.floor(sim.playerY / TILE_SIZE_PX);
    const currentKey = `${col},${row}`;

    if (sim.collapsedTiles.includes(currentKey)) {
      resetToSpawn(sim, stage, 'sand_fall', events);
      return events;
    }

    const isSandTile = stage.sandTiles.some((t) => t.col === col && t.row === row);
    if (isSandTile && sim.sandTileTimers[currentKey] === undefined) {
      sim.sandTileTimers[currentKey] = 0;
    }

    for (const key of Object.keys(sim.sandTileTimers)) {
      if (key === currentKey) continue;
      sim.sandTileTimers[key] += dtMs;
      if (sim.sandTileTimers[key] >= SAND_COLLAPSE_MS) {
        delete sim.sandTileTimers[key];
        if (!sim.collapsedTiles.includes(key)) {
          sim.collapsedTiles.push(key);
        }
      }
    }

    const updatedRect = playerRect(sim.playerX, sim.playerY);
    for (const obs of sim.obstacles) {
      if (rectsOverlap(updatedRect, obstacleRect(obs))) {
        resetToSpawn(sim, stage, 'obstacle', events);
        return events;
      }
    }
  }

  if (stage.world === 4) {
    if (stage.fatherRescueTriggerProgress !== null && stage.exitRect) {
      const targetY = stage.exitRect.y + stage.exitRect.h / 2;
      const denom = stage.spawn.y - targetY;
      const progress = denom > 0 ? (stage.spawn.y - sim.playerY) / denom : 0;
      if (progress >= stage.fatherRescueTriggerProgress) {
        sim.phase = 'father_rescue';
        sim.fatherX = stage.exitRect.x + stage.exitRect.w / 2;
        sim.fatherY = targetY;
        sim.sequenceTimerMs = FATHER_RESCUE_DURATION_MS;
        sim.isJittering = false;
        sim.conflictAxes = [];
        events.push({ type: 'father_rescue_started' });
        return events;
      }
    }

    for (const obs of sim.obstacles) {
      if (rectsOverlap(pRect, obstacleRect(obs))) {
        resetToSpawn(sim, stage, 'obstacle', events);
        return events;
      }
    }
  }

  if (sim.gateOpen && stage.exitRect && rectsOverlap(pRect, stage.exitRect)) {
    events.push({ type: 'stage_cleared', stageId: stage.id });
    const next = getNextTransitionAfterStage(stage.id);
    if (next.type === 'stage') {
      enterStage(sim, next.stageId, sim.playerIds, 0);
    } else {
      sim.phase = 'cutscene';
      sim.cutsceneId = next.cutsceneId;
      sim.cutIndex = 0;
    }
  }

  return events;
}
