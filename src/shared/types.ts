export const ROOM_MIN_PLAYERS = 2;
export const ROOM_MAX_PLAYERS = 4;
export const TICK_HZ = 30;
export const MAP_SIZE_PX = 320;
export const TILE_SIZE_PX = 16;
export const GRID_TILES = 20;

export const KEY_INTRO_MS = 2500;
export const ROTATION_INTERVAL_MS = 10_000;
export const ROTATION_WARN_MS = 2000;
export const OFFLINE_DELEGATE_MS = 10_000;
export const CUTSCENE_FALLBACK_MS = 8000;

export const INITIAL_GOLD = 1_000_000;
export const STAGE2_START_HUNGER = 65;
export const STAGE2_MAX_HUNGER = 65;
export const SAND_COLLAPSE_MS = 700;
export const FATHER_RESCUE_PROGRESS = 0.35;

export type Direction = 'up' | 'down' | 'left' | 'right';
export type WorldNumber = 1 | 2 | 3 | 4;

export type SubStageId =
  | '1-1' | '1-2' | '1-3' | '1-4'
  | '2-1' | '2-2' | '2-3' | '2-4'
  | '3-1' | '3-2' | '3-3' | '3-4'
  | '4-1' | '4-2' | '4-3' | '4-4';

export type CutsceneId =
  | 'prologue'
  | 'intermission_1'
  | 'intermission_2'
  | 'intermission_3'
  | 'epilogue';

export type GamePhase =
  | 'lobby'
  | 'cutscene'
  | 'key_intro'
  | 'playing'
  | 'bankrupting'
  | 'father_rescue'
  | 'completed';

export type ObstacleKind =
  | 'cup'
  | 'dancer'
  | 'luxury'
  | 'feast'
  | 'fake_friend'
  | 'bill'
  | 'pig'
  | 'debtor'
  | 'rock'
  | 'shame_shadow';

export type KeyAssignmentMap = Record<Direction, string>;
export type PlayerInputState = Partial<Record<Direction, boolean>>;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RuntimeObstacle {
  id: string;
  kind: ObstacleKind;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  label?: string;
  variant?: 'default' | 'alt';
}

export type SimEvent =
  | { type: 'gold_lost'; amount: number; x: number; y: number }
  | { type: 'bankrupt_blackout' }
  | { type: 'spawn_reset'; reason: 'obstacle' | 'starved' | 'sand_fall' }
  | { type: 'carob_eaten'; podId: string; x: number; y: number }
  | { type: 'monologue'; text: string }
  | { type: 'gate_opened' }
  | { type: 'stage_cleared'; stageId: SubStageId }
  | { type: 'father_rescue_started' };

export interface PlayerSummary {
  id: string;
  nickname: string;
  color: string;
  online: boolean;
}

export interface CompletionStats {
  elapsedMs: number;
  resetCount: number;
  teamNames: string[];
}

export interface RoomSnapshot {
  code: string;
  hostId: string;
  players: PlayerSummary[];
  phase: GamePhase;
  world: WorldNumber;
  stageId: SubStageId;
  cutsceneId: CutsceneId;
  cutIndex: number;
  cutsceneElapsedMs: number;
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
  visionRadius: number | null;
  windActive: boolean;
  windVx: number;
  windVy: number;
  fatherX: number | null;
  fatherY: number | null;
  monologueText: string | null;
  keyIntroRemainingMs: number;
  assignments: KeyAssignmentMap;
  fixedByPlayer: Record<string, Direction[]>;
  bonusDirection: Direction | null;
  rotationRemainingMs: number;
  rotationWarn: boolean;
  resetCount: number;
  elapsedMs: number;
  completionStats: CompletionStats | null;
}

export type ClientMessage =
  | { type: 'CREATE_ROOM'; nickname: string }
  | { type: 'JOIN_ROOM'; code: string; nickname: string; sessionToken?: string }
  | { type: 'START_GAME' }
  | { type: 'INPUT_CHANGE'; dir: Direction; pressed: boolean }
  | { type: 'ADVANCE_CUTSCENE'; expectedCutIndex: number }
  | { type: 'RESTART_TO_LOBBY' };

export type ServerMessage =
  | { type: 'JOINED'; playerId: string; sessionToken: string; snapshot: RoomSnapshot }
  | { type: 'STATE'; snapshot: RoomSnapshot; events: SimEvent[] }
  | { type: 'ERROR'; code: string; message: string };
