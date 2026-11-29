// server/game-sim.mjs
// Authoritative v3.1 30Hz 2D game simulation across 8 winding 48x48 sub-stages:
// - Shared read-only STAGE_MAP_CACHE (zero per-room map duplication for 200P scalability)
// - <= 4px substep collision clamping against solid tiles AND closed gate_door / timed_gate AABBs
// - Live slotInputs bitmasks, opposing-input Tug-of-War jitter, & pure PLAYING activePlayTimeMs
// - All 12 cooperative gimmicks: patrol, trap_ambush (S1/S2/S4), chase_ai, switch_plate -> gate_door,
//   crumble_tile, timed_switch + timed_gate (7.5s, anti-trap latched), slippery_zone (wall-stop rule),
//   current_stream (44 px/s), vision_cone + hay_shelter (curtain/hay), rolling_barrel (104 px/s),
//   sand_whirlwind (1.2s condense -> active -> 0.9s airborne-immune airlift), and
//   Stage 4 guilt_burden + guilt_echo + memory_lantern (rising-edge kneel recovery & 1.0s post-kneel immunity)
// - Stage 4-2 3-Act Redemption Climax: 96 packed hordeShadows -> 56px GRACE_PATH_CLEAVE -> DAWN_EMBRACE -> 12.0s Restoration

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ARCADE_STAGES,
  DEFAULT_ROLE_SEED,
  DIRS,
  ENTITY_HITBOXES,
  FX_EVENTS,
  MAP_PIXEL_HEIGHT,
  MAP_PIXEL_WIDTH,
  MAP_TILE_HEIGHT,
  MAP_TILE_WIDTH,
  PHYSICS,
  PLAYER_HITBOX,
  PROMPT_IDS,
  SHADOW_GUILT_TAGS,
  STAGE_BRIEFINGS,
  STAGE_CONFIG,
  STAGE_META,
  TILE_SIZE,
  WIND_VECTORS_8,
  aabbOverlap,
  calculateStage1DebtDrain,
  calculateStage2SpeedMultiplier,
  calculateStage4GuiltSpeedMultiplier,
  createMulberry32,
  didRoleChangeForStage,
  encodeDirsBitmask,
  getWorldAABB,
  normalizePromptId,
  normalizeStageId,
  withSubjectParticle,
} from '../shared/constants.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MAPS_DIR = path.resolve(__dirname, '..', 'public', 'assets', 'maps');

/** @type {Map<string, object>} Shared read-only map JSON cache across all rooms */
const STAGE_MAP_CACHE = new Map();

function freezeMapData(map) {
  if (map.layers) {
    if (Array.isArray(map.layers.ground)) Object.freeze(map.layers.ground);
    if (Array.isArray(map.layers.props)) Object.freeze(map.layers.props);
    if (Array.isArray(map.layers.collision)) Object.freeze(map.layers.collision);
    Object.freeze(map.layers);
  }
  if (Array.isArray(map.placements)) {
    map.placements.forEach((p) => Object.freeze(p));
    Object.freeze(map.placements);
  }
  if (Array.isArray(map.waypoints)) {
    map.waypoints.forEach((w) => Object.freeze(w));
    Object.freeze(map.waypoints);
  }
  if (Array.isArray(map.zones)) {
    map.zones.forEach((z) => Object.freeze(z));
    Object.freeze(map.zones);
  }
  if (Array.isArray(map.whirlwindDropZones)) {
    map.whirlwindDropZones.forEach((dz) => Object.freeze(dz));
    Object.freeze(map.whirlwindDropZones);
  }
  if (map.spawn) Object.freeze(map.spawn);
  if (map.midCheckpoint) Object.freeze(map.midCheckpoint);
  if (map.midCheckpoint2) Object.freeze(map.midCheckpoint2);
  if (map.goal) Object.freeze(map.goal);
  return Object.freeze(map);
}

export function loadStageMapData(rawStageId) {
  const stageId = normalizeStageId(rawStageId) || 'STAGE_1_1';
  if (STAGE_MAP_CACHE.has(stageId)) {
    return STAGE_MAP_CACHE.get(stageId);
  }
  const mapStem = STAGE_META[stageId]?.mapId || 'stage1_1';
  const filePath = path.join(MAPS_DIR, `${mapStem}.json`);
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = freezeMapData(JSON.parse(raw));
    STAGE_MAP_CACHE.set(stageId, parsed);
    return parsed;
  } catch {
    const size = MAP_TILE_WIDTH * MAP_TILE_HEIGHT;
    const fallback = freezeMapData({
      id: stageId,
      title: STAGE_META[stageId]?.title || stageId,
      width: MAP_TILE_WIDTH,
      height: MAP_TILE_HEIGHT,
      tileSize: TILE_SIZE,
      layers: {
        ground: new Array(size).fill(1),
        props: new Array(size).fill(0),
        collision: new Array(size).fill(0),
      },
      spawn: { x: 384, y: 672 },
      midCheckpoint: { x: 384, y: 384 },
      midCheckpoint2: { x: 384, y: 240 },
      goal: { x: 384, y: 112, radius: 36 },
      goalY: 112,
      waypoints: [
        { x: 384, y: 672, kind: 'spawn' },
        { x: 384, y: 384, kind: 'checkpoint' },
        { x: 384, y: 240, kind: 'checkpoint' },
        { x: 384, y: 112, kind: 'goal' },
      ],
      zones: [],
      whirlwindDropZones: [],
      placements: [],
    });
    return fallback;
  }
}

const PROLOGUE_STEPS = Object.freeze([
  Object.freeze({ cutIndex: 0, promptId: PROMPT_IDS.PROLOGUE_CUT_0 }),
  Object.freeze({ cutIndex: 1, promptId: PROMPT_IDS.PROLOGUE_CUT_1 }),
  Object.freeze({ cutIndex: 2, promptId: PROMPT_IDS.PROLOGUE_ACCEPT }),
  Object.freeze({ cutIndex: 3, promptId: PROMPT_IDS.PROLOGUE_CUT_3 }),
]);

const EPILOGUE_STEPS = Object.freeze([
  Object.freeze({ cutIndex: 0, promptId: PROMPT_IDS.EPILOGUE_CUT_0 }),
  Object.freeze({ cutIndex: 1, promptId: PROMPT_IDS.EPILOGUE_CUT_1 }),
  Object.freeze({ cutIndex: 2, promptId: PROMPT_IDS.EPILOGUE_CUT_2 }),
  Object.freeze({ cutIndex: 3, promptId: PROMPT_IDS.EPILOGUE_COMPLETE }),
]);

// NARRATIVE_SCRIPT.md v4.0 §4 stage opening, switch, carob, mirage & shadow lines (<= 2 lines, <= 24 chars/line)
const STAGE_START_LINES = Object.freeze({
  STAGE_1_1: Object.freeze({
    eventKey: 's1_1_start',
    speaker: 'PRODIGAL',
    durationMs: 2200,
    text: '돈도 많고 잔소리도 없어!\n이 거리가 다 내 세상이야!',
  }),
  STAGE_1_2: Object.freeze({
    eventKey: 's1_2_start',
    speaker: 'PRODIGAL',
    durationMs: 2200,
    text: '저 북쪽 황금 왕좌에 앉으면\n모두가 나를 부러워하겠지!',
  }),
  STAGE_2_1: Object.freeze({
    eventKey: 's2_1_start',
    speaker: 'PRODIGAL',
    durationMs: 2200,
    text: '배가 고파 걸음이 무거워…\n길 위 열매를 먹으며 가자!',
  }),
  STAGE_2_2: Object.freeze({
    eventKey: 's2_2_start',
    speaker: 'PRODIGAL',
    durationMs: 2200,
    text: '저 언덕 끝에 집이 보여!\n열매를 챙기며 올라가자!',
  }),
  STAGE_3_1: Object.freeze({
    eventKey: 's3_1_start',
    speaker: 'PRODIGAL',
    durationMs: 2200,
    text: '광야 바람이 불어와!\n길 가운데로 힘을 모으자!',
  }),
  STAGE_3_2: Object.freeze({
    eventKey: 's3_2_start',
    speaker: 'PRODIGAL',
    durationMs: 2200,
    text: '가짜 신기루에 속지 말고\n회개의 언덕까지 올라가자!',
  }),
  STAGE_4_1: Object.freeze({
    eventKey: 's4_1_start',
    speaker: 'PRODIGAL',
    durationMs: 2200,
    text: '죄책감에 앞이 어두워져…\n길가의 등불을 켜며 가자!',
  }),
  STAGE_4_2: Object.freeze({
    eventKey: 's4_2_start',
    speaker: 'PRODIGAL',
    durationMs: 2200,
    text: '저기 아버지 집 등불이 보여!\n조금만 더 힘을 모아 줘!',
  }),
});

const SWITCH_OPEN_LINES = Object.freeze({
  1: Object.freeze({
    eventKey: 's1_switch_open',
    speaker: 'PRODIGAL',
    durationMs: 1600,
    text: '문이 열렸어! 함께 나가자!',
  }),
  2: Object.freeze({
    eventKey: 's2_switch_open',
    speaker: 'PRODIGAL',
    durationMs: 1600,
    text: '돼지우리 문이 열렸어!',
  }),
  3: Object.freeze({
    eventKey: 's3_switch_open',
    speaker: 'PRODIGAL',
    durationMs: 1600,
    text: '사막 돌문이 열렸어!',
  }),
  4: Object.freeze({
    eventKey: 's4_switch_open',
    speaker: 'PRODIGAL',
    durationMs: 1600,
    text: '고향 언덕 문이 열렸어!',
  }),
});

const CAROB_LINES = Object.freeze([
  Object.freeze({
    eventKey: 's2_carob_1',
    text: '돼지가 먹는 쥐엄열매라도\n먹어야 달릴 수 있어!',
    durationMs: 1700,
  }),
  Object.freeze({
    eventKey: 's2_carob_2',
    text: '떫고 쓰지만 기운이 조금 나!',
    durationMs: 1700,
  }),
  Object.freeze({
    eventKey: 's2_carob_3',
    text: '아버지 집엔 먹을 게 많은데\n난 여기서 굶고 있구나…',
    durationMs: 2000,
  }),
]);

const MIRAGE_LINES = Object.freeze({
  mirage_room: Object.freeze({
    eventKey: 's3_mirage_room',
    text: '따뜻했던 내 방 침대다…\n앗, 모래로 사라졌어!',
    durationMs: 2000,
  }),
  mirage_food: Object.freeze({
    eventKey: 's3_mirage_food',
    text: '맛있는 집밥 냄새…!\n이것도 사막의 신기루였구나.',
    durationMs: 2000,
  }),
  mirage_smile: Object.freeze({
    eventKey: 's3_mirage_smile',
    text: '그리운 가족의 미소…\n환영 말고 진짜 집으로 가자!',
    durationMs: 2000,
  }),
  mirage_house: Object.freeze({
    eventKey: 's3_mirage_house',
    text: '아버지 집 외에는\n참된 쉼터가 없구나!',
    durationMs: 2000,
  }),
});

const SHADOW_LINES = Object.freeze([
  Object.freeze({
    eventKey: 's4_shadow_1',
    text: '네가 감히 어떤 얼굴로\n집에 돌아가려 해?',
    durationMs: 1800,
  }),
  Object.freeze({
    eventKey: 's4_shadow_2',
    text: '아버지 재산을 다 날린\n부끄러운 죄인 주제에!',
    durationMs: 1800,
  }),
  Object.freeze({
    eventKey: 's4_shadow_3',
    text: '분명 문전박대당해\n쫓겨나고 말걸!',
    durationMs: 1800,
  }),
  Object.freeze({
    eventKey: 's4_shadow_4',
    text: '그 더러운 진흙 냄새는\n절대 안 지워져!',
    durationMs: 1800,
  }),
]);

const MIRAGE_TYPES = new Set(['mirage_house', 'mirage_room', 'mirage_food', 'mirage_smile']);
const NON_DIRECTIONAL_PROPS = new Set([
  'wine_table',
  'luxury_chest',
  'throne',
  'carob_pod',
  'cactus',
  'mirage_house',
  'mirage_room',
  'mirage_food',
  'mirage_smile',
  'banquet_table',
  'switch_plate',
  'gate_door',
  'crumble_tile',
  'trap_ambush',
  'timed_switch',
  'timed_gate',
  'slippery_puddle',
  'hay_shelter',
  'rolling_barrel',
  'sand_whirlwind',
  'guilt_echo',
  'memory_lantern',
]);
const TUMBLE_FACINGS = ['down', 'left', 'up', 'right'];

function getChapterNumber(stageId) {
  if (stageId.startsWith('STAGE_1')) return 1;
  if (stageId.startsWith('STAGE_2')) return 2;
  if (stageId.startsWith('STAGE_3')) return 3;
  if (stageId.startsWith('STAGE_4')) return 4;
  return 0;
}

function unitVectorAway(fromX, fromY, hazardX, hazardY, fallbackDx = 0, fallbackDy = 1) {
  const dx = fromX - hazardX;
  const dy = fromY - hazardY;
  const len = Math.hypot(dx, dy);
  if (len > 0.001) {
    return { x: dx / len, y: dy / len };
  }
  const fLen = Math.hypot(fallbackDx, fallbackDy) || 1;
  return { x: fallbackDx / fLen, y: fallbackDy / fLen };
}

function facingUnitVector(facing) {
  if (facing === 'up') return { x: 0, y: -1 };
  if (facing === 'left') return { x: -1, y: 0 };
  if (facing === 'right') return { x: 1, y: 0 };
  return { x: 0, y: 1 };
}

function countBits4(mask) {
  let m = mask & 15;
  let c = 0;
  while (m) {
    c += m & 1;
    m >>= 1;
  }
  return c;
}

export class GameSim {
  constructor(opts = {}) {
    const {
      roomCode = 'SIM0',
      teamName = '',
      roleSeed = DEFAULT_ROLE_SEED,
      playerCount = 1,
      initialStage,
      stage,
      windSeed = 20261128,
      skipBriefing = false,
      getConnectedSlots,
      getPlayerNicknames,
      getHostNickname,
      getTeamName,
      onEvent,
    } = opts;

    this.roomCode = roomCode;
    this.teamName = teamName || '';
    this.roleSeed = Number.isFinite(Number(roleSeed)) ? (Number(roleSeed) >>> 0) : DEFAULT_ROLE_SEED;
    this.playerCount = Math.max(1, Number(playerCount) || 1);
    this.windSeed = Number.isFinite(Number(windSeed)) ? Number(windSeed) : 20261128;
    this.skipBriefing = Boolean(skipBriefing);
    this.rng = createMulberry32(this.windSeed);

    const defaultSlots = Array.from({ length: this.playerCount }, (_, i) => i);
    this.getConnectedSlots = getConnectedSlots || (() => defaultSlots);
    this.getPlayerNicknames =
      getPlayerNicknames || (() => defaultSlots.map((i) => `순례자${i + 1}`));
    this.getHostNickname =
      getHostNickname || (() => this.getPlayerNicknames()[0] || '방장');
    this.getTeamName =
      getTeamName || (() => this.teamName || this.getHostNickname());
    this.onEvent = onEvent || (() => {});

    this.tickCount = 0;
    this.startedAtMs = Date.now();
    this.elapsedSec = 0;
    this.stageElapsedSec = 0;

    // Official leaderboard & completion telemetry
    this.activePlayTimeMs = 0;      // strictly PLAYING ticks across STAGE_1_1..STAGE_4_2!
    this.totalHazardHits = 0;
    this.stagesClearedSet = new Set();
    this.totalTemptations = 0;
    this.carobsEaten = 0;
    this.shadowHits = 0;

    // Active input union + per-slot bitmasks + rising-edge tap counter
    this.activeDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };
    this.slotInputs = new Array(this.playerCount).fill(0);
    this._prevSlotInputs = new Array(this.playerCount).fill(0);
    this._prevCombinedMask = 0;
    this.pendingRisingEdgeTaps = 0;

    // Cooldowns for Tug-of-War & zone cues
    this.tugFxCooldownSec = 0;
    this.tugNarrativeCooldownSec = 0;
    this.slipFxCooldownSec = 0;
    this.slipNarrativeCooldownSec = 0;
    this.streamNarrativeCooldownSec = 0;

    // Stage & sub-phase state
    this.stage = 'PROLOGUE';
    this.phase = 'STAGE_BRIEFING';
    this.phaseTimerSec = 0;
    this.climaxBeat = 0;
    this.mapData = null;
    this.beyondTimedGateMasks = new Map();

    // Comic / Prompt state
    this.comicStepIndex = 0;
    this.activePromptId = null;
    this.confirmedSlots = new Set();
    this.lastPromptNarrative = null;

    // World & checkpoint state
    this.spawn = { x: 384, y: 672 };
    this.midCheckpoint = { x: 384, y: 384 };
    this.midCheckpoint2 = { x: 384, y: 240 };
    this.activeCheckpoint = { ...this.spawn };
    this.midCheckpointReached = false;
    this.midCheckpoint2Reached = false;
    this.goal = { x: 384, y: 112, radius: 36 };
    this.goalY = 112;

    this.prodigal = {
      x: 384,
      y: 672,
      z: 0,
      vx: 0,
      vy: 0,
      facing: 'down',
      anim: 'idle',
      spriteKey: 'prodigal_rich',
      invuln: 0,
      stunned: false,
      staggerSec: 0,
      sliding: false,
      hidden: false,
      tugOfWar: { x: false, y: false },
    };

    this.slipDir = { x: 0, y: 0 };
    this.wasInSlippery = false;

    this.stats = {
      wealth: 0,
      temptationHits: 0,
      hazardHits: 0,
      activePlayTimeMs: 0,
    };

    // Forced-displacement substep controllers
    this.pigLaunchState = null;
    this.shadowSlideState = null;
    this.whirlwindLiftState = null;

    // Stage 1 trackers
    this.temptressHitCount = 0;
    this.leechHitCount = 0;
    this.wealthHalfWarned = false;
    this.wealthLowWarned = false;
    this.climaxElapsedSec = 0;
    this.climaxDrainTimer = 0;

    // Stage 2 trackers
    this.stageRetries = 0;
    this.hungerLowWarned = false;
    this.starvationTimer = 0;
    this.carobLineIdx = 0;
    this.breadcrumbs = [];
    this.pursuerAnchor = { x: 384, y: 672 };
    this.stage2PromptSent = false;

    // Stage 3 trackers
    this.windCycleElapsed = 0;
    this.currentWindIndex = 0;
    this.nextWindIndex = 1;
    this.windWarnSent = false;
    this.mirageSlowSec = 0;

    // Stage 4 trackers
    this.shadowLineIdx = 0;
    this.guiltKneelSec = 0;
    this.guiltImmuneSec = 0;
    this.encircleElapsedSec = 0;
    this.despairSent = false;
    this.hordeWavesSpawned = { wave2: false, wave3: false };
    this.hordeList = []; // 96 climax shadows packed into hordeShadows stride-4 int array
    this.gracePath = null;
    this.dawnWaveProgress = undefined;
    this.fatherRescueElapsedSec = 0;
    this.fatherSprintOrigin = { x: 384, y: 122 };
    this.fatherImpactSent = false;
    this.dawnEmbraceSent = false;
    this.shockwaves = [];
    this.restoreStepFlags = { confess: false, robe: false, feast: false };

    this.entities = [];
    this.delayedNarratives = [];

    const rawStartStage = initialStage || stage || 'PROLOGUE';
    const canonicalStart = normalizeStageId(rawStartStage) || 'PROLOGUE';
    this.enterStage(canonicalStart, { initial: true });
  }

  getStagesClearedCount() {
    return this.stagesClearedSet.size;
  }

  getRequiredConfirmCount() {
    const connected = this.getConnectedSlots();
    return Math.max(1, connected.length);
  }

  getConfirmedSlotsArray() {
    const connectedSet = new Set(this.getConnectedSlots());
    return [...this.confirmedSlots].filter((s) => connectedSet.has(s)).sort((a, b) => a - b);
  }

  setActiveInputs(dirs, slotInputs = undefined) {
    for (const d of DIRS) {
      this.activeDirs[d] = Boolean(dirs?.[d]);
    }

    if (Array.isArray(slotInputs)) {
      const normalized = new Array(this.playerCount).fill(0);
      for (let s = 0; s < this.playerCount; s += 1) {
        const nextMask = (Number(slotInputs[s]) | 0) & 15;
        const prevMask = this._prevSlotInputs[s] || 0;
        const rising = nextMask & ~prevMask;
        if (rising !== 0 && this.guiltKneelSec > 0) {
          this.pendingRisingEdgeTaps += countBits4(rising);
        }
        normalized[s] = nextMask;
        this._prevSlotInputs[s] = nextMask;
      }
      this.slotInputs = normalized;
      this._prevCombinedMask = encodeDirsBitmask(this.activeDirs);
    } else {
      const nextCombined = encodeDirsBitmask(this.activeDirs);
      const rising = nextCombined & ~this._prevCombinedMask;
      if (rising !== 0 && this.guiltKneelSec > 0) {
        this.pendingRisingEdgeTaps += countBits4(rising);
      }
      this._prevCombinedMask = nextCombined;
      if (this.playerCount === 1) {
        this.slotInputs[0] = nextCombined;
        this._prevSlotInputs[0] = nextCombined;
      }
    }
  }

  setActiveDirs(dirs) {
    this.setActiveInputs(dirs, undefined);
  }

  pickNextWindIndex(excludeIndex) {
    const offset = 1 + Math.floor(this.rng() * (WIND_VECTORS_8.length - 1));
    return (excludeIndex + offset) % WIND_VECTORS_8.length;
  }

  instantiatePlacements(placements = []) {
    let shadowAutoTag = 0;
    let whirlwindAutoIdx = 0;
    const chapter = getChapterNumber(this.stage);

    return placements.map((p, idx) => {
      const ent = {
        id: p.id || `ent_${idx}`,
        type: p.type,
        behavior: p.behavior || 'static',
        x: Number(p.x),
        y: Number(p.y),
        originX: Number(p.x),
        originY: Number(p.y),
        facing: p.facing || 'down',
        anim: p.anim || 'idle',
        state: p.state,
        variant: p.variant,
        hidden: false,
      };

      if (p.type === 'luxury_chest') {
        ent.state = p.state || 'closed';
        ent.anim = ent.state;
      } else if (MIRAGE_TYPES.has(p.type)) {
        ent.state = p.state || 'intact';
        ent.anim = ent.state;
      } else if (p.type === 'switch_plate') {
        ent.state = p.state || 'unpressed';
        ent.anim = ent.state;
        ent.targetGateId = p.targetGateId || p.gateId || 'gate_1';
      } else if (p.type === 'gate_door') {
        ent.state = p.state || 'closed';
        ent.anim = ent.state;
      } else if (p.type === 'timed_switch') {
        ent.state = p.state || 'unpressed';
        ent.anim = ent.state;
        ent.openSec = Number(p.openSec ?? STAGE_CONFIG.GIMMICKS.TIMED_GATE_OPEN_SEC);
        ent.targetGateId = p.targetGateId || p.gateId || 'timed_gate_1';
      } else if (p.type === 'timed_gate') {
        ent.state = p.state || 'closed';
        ent.anim = ent.state;
        ent._lastObservedState = ent.state;
        ent.openSec = Number(p.openSec ?? STAGE_CONFIG.GIMMICKS.TIMED_GATE_OPEN_SEC);
        ent.timerSec = ent.state === 'open' ? ent.openSec : 0;
        ent.timerRatio = ent.state === 'open' ? 100 : 0;
        ent.latched = false;
      } else if (p.type === 'slippery_puddle') {
        ent.variant = p.variant || (chapter === 1 ? 'wine' : 'mud');
        ent.state = ent.variant;
        ent.anim = ent.variant;
      } else if (p.type === 'current_tile') {
        ent.state = p.state || p.facing || 'down';
        ent.anim = ent.state;
      } else if (p.type === 'hay_shelter') {
        ent.variant = p.variant || (chapter === 1 ? 'curtain' : 'hay');
        ent.state = ent.variant === 'curtain' ? 'curtain_idle' : 'hay_idle';
        ent.anim = ent.state;
      } else if (p.type === 'bouncer_guard') {
        ent.hasVisionCone = p.hasVisionCone !== false;
        ent.visionRange = Number(p.visionRange ?? STAGE_CONFIG.GIMMICKS.VISION_CONE_RANGE_PX);
        ent.visionHalfAngleDeg = Number(
          p.visionHalfAngleDeg ?? STAGE_CONFIG.GIMMICKS.VISION_CONE_HALF_ANGLE_DEG
        );
        ent.alertedSec = 0;
        ent.alertCooldownSec = 0;
      } else if (p.type === 'creditor') {
        ent.hasVisionCone = Boolean(p.hasVisionCone);
        if (ent.hasVisionCone) {
          ent.visionRange = Number(p.visionRange ?? STAGE_CONFIG.GIMMICKS.VISION_CONE_RANGE_PX);
          ent.visionHalfAngleDeg = Number(
            p.visionHalfAngleDeg ?? STAGE_CONFIG.GIMMICKS.VISION_CONE_HALF_ANGLE_DEG
          );
          ent.alertedSec = 0;
          ent.alertCooldownSec = 0;
        }
      } else if (p.type === 'rolling_barrel') {
        ent.variant = p.variant || (chapter === 1 ? 'cask' : 'boulder');
        ent.anim = p.anim || (ent.variant === 'cask' ? 'roll_cask' : 'roll_boulder');
        ent.state = ent.anim;
        ent.startX = Number(p.startX ?? p.x);
        ent.startY = Number(p.startY ?? p.minY ?? p.y);
        ent.endX = Number(p.endX ?? p.x);
        ent.endY = Number(p.endY ?? p.maxY ?? p.y + 192);
        const rdx = ent.endX - ent.startX;
        const rdy = ent.endY - ent.startY;
        const rLen = Math.hypot(rdx, rdy) || 1;
        ent.rollDirX = p.dirX !== undefined ? Number(p.dirX) : rdx / rLen;
        ent.rollDirY = p.dirY !== undefined ? Number(p.dirY) : rdy / rLen;
        ent.routeLenPx = rLen;
        ent.traveledPx = 0;
        ent.speed = Number(p.speed ?? STAGE_CONFIG.GIMMICKS.BARREL_SPEED);
        ent.spawnIntervalSec = Number(
          p.spawnIntervalSec ?? STAGE_CONFIG.GIMMICKS.BARREL_SPAWN_INTERVAL_SEC
        );
        ent.respawnWaitSec = 0;
        ent.x = ent.startX;
        ent.y = ent.startY;
        ent.behavior = 'barrel_spawner';
      } else if (p.type === 'sand_whirlwind') {
        const staggerOffsetSec = (whirlwindAutoIdx % 3) * 1.1;
        whirlwindAutoIdx += 1;
        ent.state = 'condensing';
        ent.anim = 'condensing';
        ent._lastCycleState = 'condensing';
        ent.cycleTimerSec = STAGE_CONFIG.STAGE_3.WHIRLWIND_CONDENSE_SEC + staggerOffsetSec;
        ent.speed = Number(p.speed ?? STAGE_CONFIG.STAGE_3.WHIRLWIND_DRIFT_SPEED);
      } else if (p.type === 'guilt_echo') {
        ent.variant = p.variant || (String(p.id || '').includes('squander') ? 'squander' : 'demand');
        ent.state = ent.variant === 'squander' ? 'squander_idle' : 'demand_idle';
        ent.anim = ent.state;
        ent.dissolveTimer = 0;
      } else if (p.type === 'memory_lantern') {
        ent.state = p.state || 'unlit';
        ent.anim = ent.state;
      } else if (p.type === 'crumble_tile') {
        ent.state = p.state || 'intact';
        ent.anim = ent.state;
        ent.timerSec = 0;
      } else if (p.type === 'trap_ambush') {
        ent.state = p.state || 'armed';
        ent.anim = ent.state;
        ent.timerSec = 0;
        ent.spawnType = p.spawnType || p.ambushSpawnType || 'pig';
        ent.ambushVx = Number(p.vx ?? 0);
        ent.ambushVy = Number(p.vy ?? 135);
        ent.triggerRadius = Number(p.triggerRadius ?? STAGE_CONFIG.GIMMICKS.AMBUSH_TRIGGER_RADIUS);
      } else if (p.type === 'dust_devil') {
        ent.state = 'spin';
        ent.anim = 'spin';
      } else if (p.type === 'feast_cart') {
        ent.state = p.state || 'idle';
        ent.anim = ent.state;
      } else if (p.type === 'carob_pod' || p.type === 'throne' || p.type === 'banquet_table') {
        ent.state = p.state || 'idle';
        ent.anim = 'idle';
      } else if (p.type === 'accuser_shadow') {
        ent.tagIdx = Number.isInteger(p.tagIdx)
          ? ((p.tagIdx % SHADOW_GUILT_TAGS.length) + SHADOW_GUILT_TAGS.length) % SHADOW_GUILT_TAGS.length
          : shadowAutoTag % SHADOW_GUILT_TAGS.length;
        shadowAutoTag += 1;
      } else if (p.type === 'pursuer_creditor') {
        ent.hidden = true;
        ent.spawnDelaySec = Number(p.spawnDelaySec ?? STAGE_CONFIG.STAGE_2.PURSUER_SPAWN_DELAY_SEC);
        ent.spawnTimerSec = ent.spawnDelaySec;
        ent.speed = Number(p.speed ?? STAGE_CONFIG.STAGE_2.PURSUER_SPEED);
        ent.pauseSec = 0;
      }

      if (ent.behavior === 'patrol_x') {
        ent.minX = Number(p.minX ?? p.x - 48);
        ent.maxX = Number(p.maxX ?? p.x + 48);
        ent.speed = Number(p.speed ?? (p.type === 'sand_whirlwind' ? 38 : 52));
        ent.dirX = idx % 2 === 0 ? 1 : -1;
        ent.facing = ent.dirX > 0 ? 'right' : 'left';
        if (
          ent.type !== 'dust_devil' &&
          ent.type !== 'feast_cart' &&
          ent.type !== 'sand_whirlwind' &&
          ent.type !== 'guilt_echo'
        ) {
          ent.anim = 'walk';
        }
      } else if (ent.behavior === 'patrol_y') {
        ent.minY = Number(p.minY ?? p.y - 48);
        ent.maxY = Number(p.maxY ?? p.y + 48);
        ent.speed = Number(p.speed ?? (p.type === 'sand_whirlwind' ? 38 : 52));
        ent.dirY = idx % 2 === 0 ? 1 : -1;
        ent.facing = ent.dirY > 0 ? 'down' : 'up';
        if (
          ent.type !== 'dust_devil' &&
          ent.type !== 'feast_cart' &&
          ent.type !== 'sand_whirlwind' &&
          ent.type !== 'guilt_echo'
        ) {
          ent.anim = 'walk';
        }
      } else if (ent.behavior === 'wander_box') {
        ent.minX = Number(p.minX ?? p.x - 48);
        ent.maxX = Number(p.maxX ?? p.x + 48);
        ent.minY = Number(p.minY ?? p.y - 24);
        ent.maxY = Number(p.maxY ?? p.y + 24);
        ent.speed = Number(p.speed ?? 50);
        ent.vx = ent.speed * 0.85;
        ent.vy = ent.speed * 0.52;
        ent.facing = 'right';
        ent.anim = 'walk';
      } else if (ent.behavior === 'orbit') {
        ent.centerX = Number(p.centerX ?? p.x);
        ent.centerY = Number(p.centerY ?? p.y);
        ent.radius = Number(p.radius ?? 40);
        ent.angularSpeed = Number(p.angularSpeed ?? 1.8);
        ent.orbitPhase = Number(p.phase ?? 0);
        ent.x = ent.centerX + Math.cos(ent.orbitPhase) * ent.radius;
        ent.y = ent.centerY + Math.sin(ent.orbitPhase) * ent.radius;
        ent.anim = 'walk';
      } else if (ent.behavior === 'leech_chase') {
        ent.speed = Number(p.speed ?? STAGE_CONFIG.STAGE_1.LEECH_CHASE_SPEED);
        ent.leechCooldownSec = 0;
      } else if (ent.behavior === 'stalk_shadow') {
        ent.speed = Number(p.speed ?? STAGE_CONFIG.STAGE_4.SHADOW_STALK_SPEED);
        ent.hitCooldownSec = 0;
      }

      return ent;
    });
  }

  precomputeTimedGateMasks() {
    this.beyondTimedGateMasks.clear();
    if (!this.mapData?.layers?.collision) return;
    const w = this.mapData.width;
    const h = this.mapData.height;
    const col = this.mapData.layers.collision;
    const sx = Math.max(0, Math.min(w - 1, Math.floor(this.spawn.x / TILE_SIZE)));
    const sy = Math.max(0, Math.min(h - 1, Math.floor(this.spawn.y / TILE_SIZE)));
    const startIdx = sy * w + sx;

    for (const tg of this.entities) {
      if (tg.type !== 'timed_gate') continue;
      const visited = new Uint8Array(w * h);
      const queue = [startIdx];
      visited[startIdx] = 1;
      let head = 0;

      while (head < queue.length) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = Math.floor(cur / w);
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const nIdx = ny * w + nx;
          if (visited[nIdx] || col[nIdx] === 1) continue;
          const px = nx * TILE_SIZE + 8;
          const py = ny * TILE_SIZE + 8;
          if (Math.abs(px - tg.x) <= 16 && py >= tg.y - 14 && py <= tg.y + 4) {
            continue;
          }
          visited[nIdx] = 1;
          queue.push(nIdx);
        }
      }
      this.beyondTimedGateMasks.set(tg.id, visited);
    }
  }

  precomputeGoalDistMap() {
    this.goalDistMap = null;
    if (!this.mapData?.layers?.collision) return;
    const w = this.mapData.width;
    const h = this.mapData.height;
    const col = this.mapData.layers.collision;
    const gx = Math.max(0, Math.min(w - 1, Math.floor(this.goal.x / TILE_SIZE)));
    const gy = Math.max(0, Math.min(h - 1, Math.floor(this.goal.y / TILE_SIZE)));
    const dist = new Int16Array(w * h).fill(-1);
    const gIdx = gy * w + gx;
    dist[gIdx] = 0;
    const queue = [gIdx];
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      const cx = cur % w;
      const cy = Math.floor(cur / w);
      const nextD = dist[cur] + 1;
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nIdx = ny * w + nx;
        if (dist[nIdx] !== -1 || col[nIdx] === 1) continue;
        dist[nIdx] = nextD;
        queue.push(nIdx);
      }
    }
    this.goalDistMap = dist;
  }

  computeReachableMaskFrom(originX, originY) {
    if (!this.mapData?.layers?.collision) return null;
    const w = this.mapData.width;
    const h = this.mapData.height;
    const col = this.mapData.layers.collision;
    const sx = Math.max(0, Math.min(w - 1, Math.floor(originX / TILE_SIZE)));
    const sy = Math.max(0, Math.min(h - 1, Math.floor(originY / TILE_SIZE)));
    const startIdx = sy * w + sx;

    const closedGates = this.entities.filter(
      (e) =>
        !e.hidden &&
        ((e.type === 'gate_door' && e.state === 'closed') ||
          (e.type === 'timed_gate' && (e.state === 'closed' || (!e.latched && e.timerSec < 1.5))))
    );

    const visited = new Uint8Array(w * h);
    const queue = [startIdx];
    visited[startIdx] = 1;
    let head = 0;

    while (head < queue.length) {
      const cur = queue[head++];
      const cx = cur % w;
      const cy = Math.floor(cur / w);
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nIdx = ny * w + nx;
        if (visited[nIdx] || col[nIdx] === 1) continue;
        const px = nx * TILE_SIZE + 8;
        const py = ny * TILE_SIZE + 8;
        let gateBlocked = false;
        for (const g of closedGates) {
          if (Math.abs(px - g.x) <= 16 && py >= g.y - 14 && py <= g.y + 4) {
            gateBlocked = true;
            break;
          }
        }
        if (gateBlocked) continue;
        visited[nIdx] = 1;
        queue.push(nIdx);
      }
    }
    return visited;
  }

  enterStage(rawNextStage, { initial = false } = {}) {
    const nextStage = normalizeStageId(rawNextStage) || 'PROLOGUE';
    const previousStage = this.stage;
    this.stage = nextStage;
    this.stageElapsedSec = 0;
    this.stageRetries = 0;
    this.climaxBeat = 0;
    this.confirmedSlots.clear();
    this.activePromptId = null;
    this.lastPromptNarrative = null;
    this.pigLaunchState = null;
    this.shadowSlideState = null;
    this.whirlwindLiftState = null;
    this.slipDir = { x: 0, y: 0 };
    this.wasInSlippery = false;
    this.hordeList = [];
    this.gracePath = null;
    this.dawnWaveProgress = undefined;
    this.shockwaves = [];
    this.delayedNarratives = [];
    this.entities = [];
    this.midCheckpointReached = false;
    this.midCheckpoint2Reached = false;

    if (nextStage === 'PROLOGUE') {
      this.phase = 'PLAYING';
      this.phaseTimerSec = 0;
      this.mapData = null;
      this.comicStepIndex = 0;
      this.activePromptId = PROLOGUE_STEPS[0].promptId;
      this.stats = {
        wealth: 0,
        temptationHits: 0,
        hazardHits: this.totalHazardHits,
        activePlayTimeMs: Math.round(this.activePlayTimeMs),
      };
      if (!initial) this.emitComicState();
      return;
    }

    if (nextStage === 'EPILOGUE') {
      this.phase = 'PLAYING';
      this.phaseTimerSec = 0;
      this.mapData = null;
      this.comicStepIndex = 0;
      this.activePromptId = EPILOGUE_STEPS[0].promptId;
      if (!initial) this.emitComicState();
      return;
    }

    if (nextStage === 'COMPLETE') {
      this.phase = 'PLAYING';
      this.phaseTimerSec = 0;
      this.mapData = null;
      if (!initial) this.emitGameComplete();
      return;
    }

    const map = loadStageMapData(nextStage);
    this.mapData = map;

    this.spawn = { x: map.spawn?.x ?? 384, y: map.spawn?.y ?? 672 };
    this.midCheckpoint = { x: map.midCheckpoint?.x ?? 384, y: map.midCheckpoint?.y ?? 384 };
    this.midCheckpoint2 = {
      x: map.midCheckpoint2?.x ?? this.midCheckpoint.x,
      y: map.midCheckpoint2?.y ?? this.midCheckpoint.y,
    };
    this.activeCheckpoint = { ...this.spawn };
    this.goal = {
      x: map.goal?.x ?? 384,
      y: map.goal?.y ?? map.goalY ?? 112,
      radius: map.goal?.radius ?? 36,
    };
    this.goalY = this.goal.y;

    const chapter = getChapterNumber(nextStage);

    this.prodigal = {
      x: this.spawn.x,
      y: this.spawn.y,
      z: 0,
      vx: 0,
      vy: 0,
      facing: 'down',
      anim: 'idle',
      spriteKey: chapter === 1 ? 'prodigal_rich' : 'prodigal_ragged',
      invuln: 0,
      stunned: false,
      staggerSec: 0,
      sliding: false,
      hidden: false,
      tugOfWar: { x: false, y: false },
    };

    this.entities = this.instantiatePlacements(map.placements);
    this.precomputeTimedGateMasks();
    this.precomputeGoalDistMap();

    if (chapter === 1) {
      const carryFromStage1_1 = nextStage === 'STAGE_1_2' && previousStage === 'STAGE_1_1';
      this.stats = {
        wealth: carryFromStage1_1 ? this.stats.wealth : STAGE_CONFIG.INITIAL_WEALTH,
        temptationHits: carryFromStage1_1 ? (this.stats.temptationHits || 0) : 0,
        hazardHits: this.totalHazardHits,
        activePlayTimeMs: Math.round(this.activePlayTimeMs),
      };
      if (!carryFromStage1_1) {
        this.temptressHitCount = 0;
        this.leechHitCount = 0;
        this.wealthHalfWarned = false;
        this.wealthLowWarned = false;
      }
      this.climaxElapsedSec = 0;
      this.climaxDrainTimer = 0;
    } else if (chapter === 2) {
      this.stats = {
        hunger: STAGE_CONFIG.STAGE_2.INITIAL_HUNGER,
        speedMul: 1.0,
        hazardHits: this.totalHazardHits,
        activePlayTimeMs: Math.round(this.activePlayTimeMs),
      };
      this.hungerLowWarned = false;
      this.starvationTimer = 0;
      this.carobLineIdx = 0;
      this.breadcrumbs = [];
      this.pursuerAnchor = { ...this.spawn };
      this.stage2PromptSent = false;
    } else if (chapter === 3) {
      this.rng = createMulberry32(this.windSeed + (nextStage === 'STAGE_3_2' ? 302 : 0));
      this.currentWindIndex = Math.floor(this.rng() * WIND_VECTORS_8.length);
      this.nextWindIndex = this.pickNextWindIndex(this.currentWindIndex);
      this.windCycleElapsed = 0;
      this.windWarnSent = false;
      this.mirageSlowSec = 0;
      this.stats = {
        speedMul: 1.0,
        windDir: WIND_VECTORS_8[this.currentWindIndex].id,
        windWarnDir: null,
        windWarnSec: 0,
        inShelter: false,
        hazardHits: this.totalHazardHits,
        activePlayTimeMs: Math.round(this.activePlayTimeMs),
      };
    } else if (chapter === 4) {
      this.shadowLineIdx = 0;
      this.guiltKneelSec = 0;
      this.guiltImmuneSec = 0;
      this.pendingRisingEdgeTaps = 0;
      this.encircleElapsedSec = 0;
      this.despairSent = false;
      this.hordeWavesSpawned = { wave2: false, wave3: false };
      this.hordeList = [];
      this.gracePath = null;
      this.dawnWaveProgress = undefined;
      this.fatherRescueElapsedSec = 0;
      this.fatherImpactSent = false;
      this.dawnEmbraceSent = false;
      this.restoreStepFlags = { confess: false, robe: false, feast: false };
      this.stats = {
        guilt: STAGE_CONFIG.STAGE_4.INITIAL_GUILT,
        speedMul: 1.0,
        hazardHits: this.totalHazardHits,
        activePlayTimeMs: Math.round(this.activePlayTimeMs),
      };
    }

    if (this.skipBriefing) {
      this.phase = 'PLAYING';
      this.activePromptId = null;
      if (!initial) {
        this.onEvent({ type: 'stage_changed', stage: nextStage });
      }
      this.emitStageOpeningLine();
    } else {
      this.phase = 'STAGE_BRIEFING';
      this.activePromptId = PROMPT_IDS.STAGE_BRIEFING_CONFIRM;
      if (!initial) {
        this.onEvent({ type: 'stage_changed', stage: nextStage });
      }
    }
  }

  emitStageOpeningLine() {
    const line = STAGE_START_LINES[this.stage];
    if (line) {
      this.emitNarrative(line.eventKey, line.speaker, line.text, line.durationMs, {
        x: this.prodigal.x,
        y: this.prodigal.y,
      });
    }
  }

  getComicStatePayload() {
    if (this.stage === 'PROLOGUE' && this.phase === 'PROLOGUE_DEPOSIT_SHOWCASE') {
      return {
        sequence: 'PROLOGUE',
        cutIndex: 2,
        phase: 'PROLOGUE_DEPOSIT_SHOWCASE',
        promptId: null,
        promptActive: false,
        showcaseTimerMs: Math.max(0, Math.round(this.phaseTimerSec * 1000)),
        wealth: this.stats.wealth ?? STAGE_CONFIG.INITIAL_WEALTH,
        confirmedSlots: [],
        requiredCount: this.getRequiredConfirmCount(),
      };
    }

    const steps = this.stage === 'PROLOGUE' ? PROLOGUE_STEPS : EPILOGUE_STEPS;
    const step = steps[Math.min(this.comicStepIndex, steps.length - 1)];
    return {
      sequence: this.stage,
      cutIndex: step.cutIndex,
      phase: 'PLAYING',
      promptId: step.promptId,
      promptActive: true,
      wealth: this.stats.wealth ?? 0,
      confirmedSlots: this.getConfirmedSlotsArray(),
      requiredCount: this.getRequiredConfirmCount(),
    };
  }

  emitComicState() {
    this.onEvent({
      type: 'comic_state',
      payload: this.getComicStatePayload(),
    });
  }

  emitFx(fx, extra = {}) {
    this.onEvent({
      type: 'fx_event',
      payload: { fx, stage: this.stage, ...extra },
    });
  }

  scheduleNarrative(delaySec, eventKey, speaker, text, durationMs = 2200, getExtra = null) {
    this.delayedNarratives.push({
      remainingSec: delaySec,
      eventKey,
      speaker,
      text,
      durationMs,
      getExtra,
    });
  }

  flushDelayedNarratives(dt) {
    if (this.delayedNarratives.length === 0) return;
    for (let i = 0; i < this.delayedNarratives.length; i += 1) {
      const item = this.delayedNarratives[i];
      item.remainingSec -= dt;
      if (item.remainingSec <= 0) {
        this.delayedNarratives.splice(i, 1);
        i -= 1;
        const extra = typeof item.getExtra === 'function' ? item.getExtra() : {};
        this.emitNarrative(item.eventKey, item.speaker, item.text, item.durationMs, extra);
      }
    }
  }

  emitNarrative(eventKey, speaker, text, durationMs = 2200, extra = {}) {
    this.onEvent({
      type: 'narrative_event',
      payload: {
        eventKey,
        speaker,
        text,
        durationMs,
        ...extra,
      },
    });
  }

  getGameCompletePayload() {
    const durationSec = Math.max(1, Math.round((Date.now() - this.startedAtMs) / 1000));
    return {
      summary: {
        roomCode: this.roomCode,
        teamName: this.getTeamName(),
        durationSec,
        activePlayTimeMs: Math.max(1, Math.round(this.activePlayTimeMs)),
        totalHazardHits: this.totalHazardHits,
        stagesCleared: this.stagesClearedSet.size,
        totalTemptations: this.totalTemptations,
        carobsEaten: this.carobsEaten,
        shadowHits: this.shadowHits,
        playerNicknames: this.getPlayerNicknames(),
      },
    };
  }

  emitGameComplete() {
    this.onEvent({
      type: 'game_complete',
      payload: this.getGameCompletePayload(),
    });
  }

  getStageInitPayload(assignedDirsBySlot = {}, effectiveDirsBySlot = {}) {
    const meta = STAGE_META[this.stage] || STAGE_META.STAGE_1_1;
    const briefingSrc = STAGE_BRIEFINGS[this.stage] || STAGE_BRIEFINGS.STAGE_1_1;
    return {
      stage: this.stage,
      phase: this.phase,
      teamName: this.getTeamName(),
      roleSeed: this.roleSeed,
      roleChangedThisStage: didRoleChangeForStage(this.stage, this.playerCount),
      stageRetries: this.stageRetries,
      stageTitle: meta.title,
      mapId: meta.mapId || 'stage1_1',
      briefing: {
        objective: briefingSrc.objective,
        warning: briefingSrc.warning,
        promptId: briefingSrc.promptId,
      },
      assignedDirsBySlot,
      effectiveDirsBySlot,
      confirmedSlots: this.getConfirmedSlotsArray(),
      requiredCount: this.getRequiredConfirmCount(),
      initialStats: { ...this.stats, stageRetries: this.stageRetries },
    };
  }

  computeActiveWaypoint() {
    if (this.phase !== 'PLAYING' || !this.mapData) return null;

    // 1) Always guide to an unpressed switch_plate / timed_switch first while its gate is closed
    for (const ent of this.entities) {
      if (ent.hidden) continue;
      if (ent.type === 'switch_plate' && ent.state !== 'pressed') {
        const gate = this.entities.find((g) => g.type === 'gate_door' && g.id === ent.targetGateId);
        if (!gate || gate.state === 'closed') {
          return { x: Math.round(ent.x), y: Math.round(ent.y), kind: 'switch' };
        }
      } else if (ent.type === 'timed_switch') {
        const tg = this.entities.find((g) => g.type === 'timed_gate' && g.id === ent.targetGateId);
        if (tg && tg.state === 'closed' && !tg.latched) {
          return { x: Math.round(ent.x), y: Math.round(ent.y), kind: 'switch' };
        }
      }
    }

    // 2) Next guide through unreached forward checkpoints (using true walkable corridor BFS distance to goal), then goal
    const waypoints = this.mapData.waypoints || [];
    const w = this.mapData.width || MAP_TILE_WIDTH;
    const h = this.mapData.height || MAP_TILE_HEIGHT;
    const ptx = Math.max(0, Math.min(w - 1, Math.floor(this.prodigal.x / TILE_SIZE)));
    const pty = Math.max(0, Math.min(h - 1, Math.floor(this.prodigal.y / TILE_SIZE)));
    const playerGoalTiles = this.goalDistMap ? this.goalDistMap[pty * w + ptx] : -1;
    const distPlayerToGoal = Math.hypot(
      this.prodigal.x - this.goal.x,
      this.prodigal.y - this.goal.y
    );
    let checkpointOrdinal = 0;

    for (const wp of waypoints) {
      if (wp.kind !== 'checkpoint') continue;
      checkpointOrdinal += 1;
      const isCp1 =
        Math.hypot(wp.x - this.midCheckpoint.x, wp.y - this.midCheckpoint.y) <= 16 ||
        checkpointOrdinal === 1;
      const reached = isCp1 ? this.midCheckpointReached : this.midCheckpoint2Reached;
      if (!reached) {
        const wtx = Math.max(0, Math.min(w - 1, Math.floor(wp.x / TILE_SIZE)));
        const wty = Math.max(0, Math.min(h - 1, Math.floor(wp.y / TILE_SIZE)));
        const wpGoalTiles = this.goalDistMap ? this.goalDistMap[wty * w + wtx] : -1;
        const isForwardAlongRoad =
          playerGoalTiles >= 0 && wpGoalTiles >= 0
            ? playerGoalTiles > wpGoalTiles + 2
            : distPlayerToGoal > Math.hypot(wp.x - this.goal.x, wp.y - this.goal.y) + 24;
        if (isForwardAlongRoad) {
          return { x: Math.round(wp.x), y: Math.round(wp.y), kind: 'checkpoint' };
        }
      }
    }

    return { x: Math.round(this.goal.x), y: Math.round(this.goal.y), kind: 'goal' };
  }

  getSnapshot() {
    return this.getSnapshotPayload();
  }

  getSnapshotPayload() {
    const visibleEntities = [];
    for (const ent of this.entities) {
      if (ent.hidden) continue;
      const item = {
        id: ent.id,
        type: ent.type,
        x: Math.round(ent.x * 10) / 10,
        y: Math.round(ent.y * 10) / 10,
      };
      if (ent.facing && !NON_DIRECTIONAL_PROPS.has(ent.type)) item.facing = ent.facing;
      if (ent.anim && ent.anim !== ent.state) item.anim = ent.anim;
      if (ent.state) item.state = ent.state;
      else if (ent.anim) item.anim = ent.anim;
      if (ent.variant) item.variant = ent.variant;
      if (ent.type === 'timed_gate') {
        item.timerRatio = ent.timerRatio ?? 0;
        if (ent.latched) item.latched = true;
      }
      if (ent.hasVisionCone) {
        item.hasVisionCone = true;
        item.alerted = ent.alertedSec > 0 ? 1 : 0;
      }
      if (ent.type === 'accuser_shadow' && Number.isInteger(ent.tagIdx)) {
        item.tagIdx = ent.tagIdx;
      }
      visibleEntities.push(item);
    }

    const waypoint = this.computeActiveWaypoint();
    const prodigalSnap = {
      x: Math.round(this.prodigal.x * 10) / 10,
      y: Math.round(this.prodigal.y * 10) / 10,
      vx: Math.round(this.prodigal.vx * 10) / 10,
      vy: Math.round(this.prodigal.vy * 10) / 10,
      facing: this.prodigal.facing,
      anim: this.prodigal.anim,
      spriteKey: this.prodigal.spriteKey,
      invuln: this.prodigal.invuln > 0,
      stunned: Boolean(this.prodigal.stunned),
      sliding: Boolean(this.prodigal.sliding),
      hidden: Boolean(this.prodigal.hidden),
      tugOfWar: {
        x: Boolean(this.prodigal.tugOfWar?.x),
        y: Boolean(this.prodigal.tugOfWar?.y),
      },
    };
    if (this.prodigal.z > 0 || this.prodigal.z < 0) {
      prodigalSnap.z = Math.round(this.prodigal.z * 10) / 10;
    }
    if (this.guiltKneelSec > 0) {
      prodigalSnap.guiltKneelMs = Math.max(0, Math.round(this.guiltKneelSec * 1000));
    }

    this.stats.hazardHits = this.totalHazardHits;
    this.stats.activePlayTimeMs = Math.round(this.activePlayTimeMs);
    this.stats.stageRetries = this.stageRetries;

    const snap = {
      tick: this.tickCount,
      serverTs: Date.now(),
      stage: this.stage,
      phase: this.phase,
      stageRetries: this.stageRetries,
      roleChangedThisStage: didRoleChangeForStage(this.stage, this.playerCount),
      prodigal: prodigalSnap,
      waypoint,
      objectiveWaypoint: waypoint,
      activeDirs: { ...this.activeDirs },
      slotInputs: [...this.slotInputs],
      stats: { ...this.stats },
      entities: visibleEntities,
    };

    if (this.hordeList.length > 0) {
      const flat = new Array(this.hordeList.length * 4);
      for (let i = 0; i < this.hordeList.length; i += 1) {
        const hs = this.hordeList[i];
        const base = i * 4;
        flat[base] = Math.round(hs.x);
        flat[base + 1] = Math.round(hs.y);
        flat[base + 2] = hs.tagIdx;
        flat[base + 3] = hs.stateCode;
      }
      snap.hordeShadows = flat;
    }

    if (this.gracePath) {
      snap.gracePath = { ...this.gracePath };
    }

    if (this.dawnWaveProgress !== undefined) {
      snap.dawnWaveProgress = Math.round(this.dawnWaveProgress * 1000) / 1000;
    }

    if (this.climaxBeat > 0) {
      snap.climaxBeat = this.climaxBeat;
    }

    if (this.shockwaves.length > 0) {
      snap.shockwaves = this.shockwaves.map((sw) => ({
        x: Math.round(sw.x),
        y: Math.round(sw.y),
        r: Math.round(sw.r * 10) / 10,
      }));
      snap.shockwave = snap.shockwaves[0];
    }

    if (this.activePromptId) {
      snap.promptId = this.activePromptId;
      snap.confirmedSlots = this.getConfirmedSlotsArray();
      snap.requiredCount = this.getRequiredConfirmCount();
    }

    return snap;
  }

  // -------------------------------------------------------------------------
  // Synchronized Prompts
  // -------------------------------------------------------------------------

  handleSyncConfirm(slotIndex, rawPromptId) {
    const promptId = normalizePromptId(rawPromptId);
    if (!this.activePromptId || !promptId || promptId !== this.activePromptId) {
      return false;
    }
    this.confirmedSlots.add(slotIndex);
    return this.evaluatePromptProgress({ broadcastUpdate: true });
  }

  onConnectionsChanged() {
    if (!this.activePromptId) return;
    this.evaluatePromptProgress({ broadcastUpdate: true });
  }

  evaluatePromptProgress({ broadcastUpdate = false } = {}) {
    if (!this.activePromptId) return false;

    const confirmed = this.getConfirmedSlotsArray();
    const required = this.getRequiredConfirmCount();

    if (confirmed.length < required) {
      if (broadcastUpdate) {
        if (this.stage === 'PROLOGUE' || this.stage === 'EPILOGUE') {
          this.emitComicState();
        } else if (this.phase === 'STAGE_BRIEFING') {
          this.onEvent({ type: 'briefing_progress' });
        } else if (this.activePromptId === PROMPT_IDS.STAGE2_REPENT) {
          this.emitStage2RepentPrompt();
        } else if (this.activePromptId === PROMPT_IDS.STAGE3_REPENT) {
          this.emitStage3RepentPrompt();
        }
      }
      return false;
    }

    const completedPrompt = this.activePromptId;
    this.confirmedSlots.clear();

    if (this.phase === 'STAGE_BRIEFING' && completedPrompt === PROMPT_IDS.STAGE_BRIEFING_CONFIRM) {
      this.activePromptId = null;
      this.phase = 'PLAYING';
      this.onEvent({ type: 'briefing_completed' });
      this.emitStageOpeningLine();
      return true;
    }

    if (this.stage === 'PROLOGUE') {
      if (completedPrompt === PROMPT_IDS.PROLOGUE_ACCEPT) {
        this.activePromptId = null;
        this.phase = 'PROLOGUE_DEPOSIT_SHOWCASE';
        this.phaseTimerSec = STAGE_CONFIG.PROLOGUE_DEPOSIT_SHOWCASE_SEC;
        this.stats.wealth = STAGE_CONFIG.INITIAL_WEALTH;
        this.emitFx(FX_EVENTS.WEALTH_DEPOSIT, { amount: STAGE_CONFIG.INITIAL_WEALTH });
        this.emitNarrative(
          'prologue_wealth_granted',
          'SYSTEM',
          '아버지의 사랑이 담긴 ₩ 100,000,000!\n이제 내 마음대로 살아볼 시간이야!',
          2800
        );
        this.emitComicState();
        return true;
      }

      if (completedPrompt === PROMPT_IDS.PROLOGUE_CUT_3) {
        this.activePromptId = null;
        this.enterStage('STAGE_1_1');
        return true;
      }

      if (this.comicStepIndex < PROLOGUE_STEPS.length - 1) {
        this.comicStepIndex += 1;
        this.activePromptId = PROLOGUE_STEPS[this.comicStepIndex].promptId;
        this.emitComicState();
      }
      return true;
    }

    if (this.stage === 'EPILOGUE') {
      if (completedPrompt === PROMPT_IDS.EPILOGUE_COMPLETE) {
        this.activePromptId = null;
        this.enterStage('COMPLETE');
        return true;
      }

      if (this.comicStepIndex < EPILOGUE_STEPS.length - 1) {
        this.comicStepIndex += 1;
        this.activePromptId = EPILOGUE_STEPS[this.comicStepIndex].promptId;
        this.emitComicState();
      }
      return true;
    }

    if (this.stage === 'STAGE_2_2' && completedPrompt === PROMPT_IDS.STAGE2_REPENT) {
      this.activePromptId = null;
      this.lastPromptNarrative = null;
      this.stagesClearedSet.add('STAGE_2_2');
      this.enterStage('STAGE_3_1');
      return true;
    }

    if (this.stage === 'STAGE_3_2' && completedPrompt === PROMPT_IDS.STAGE3_REPENT) {
      this.activePromptId = null;
      this.lastPromptNarrative = null;
      this.stagesClearedSet.add('STAGE_3_2');
      this.emitNarrative(
        's3_repent_done',
        'NARRATOR',
        '진심 어린 회개와 함께 바람이 멎고\n고향 골짜기가 열립니다!',
        2400
      );
      this.enterStage('STAGE_4_1');
      return true;
    }

    return false;
  }

  emitStage2RepentPrompt() {
    const payload = {
      eventKey: 's2_mirage_repent',
      speaker: 'PRODIGAL',
      text: '배가 고파 헛것을 보았구나…\n일어나 아버지께 돌아가자.',
      durationMs: 0,
      promptId: PROMPT_IDS.STAGE2_REPENT,
      confirmedSlots: this.getConfirmedSlotsArray(),
      requiredCount: this.getRequiredConfirmCount(),
    };
    this.lastPromptNarrative = payload;
    this.onEvent({ type: 'narrative_event', payload });
  }

  emitStage3RepentPrompt() {
    const payload = {
      eventKey: 's3_repent_prompt',
      speaker: 'PRODIGAL',
      text: '하늘과 아버지께 죄를 지어\n아들이라 불릴 자격이 없습니다…',
      durationMs: 0,
      promptId: PROMPT_IDS.STAGE3_REPENT,
      confirmedSlots: this.getConfirmedSlotsArray(),
      requiredCount: this.getRequiredConfirmCount(),
    };
    this.lastPromptNarrative = payload;
    this.onEvent({ type: 'narrative_event', payload });
  }

  // -------------------------------------------------------------------------
  // <= 4px Substep Collision & Solid Gate-Door / Timed-Gate Blocking
  // -------------------------------------------------------------------------

  boxHitsTilePredicate(x, y, hitbox, predicate) {
    if (!this.mapData?.layers) return false;
    const box = getWorldAABB(x, y, hitbox);
    const w = this.mapData.width;
    const h = this.mapData.height;
    const tx0 = Math.max(0, Math.floor(box.left / TILE_SIZE));
    const tx1 = Math.min(w - 1, Math.floor((box.right - 0.001) / TILE_SIZE));
    const ty0 = Math.max(0, Math.floor(box.top / TILE_SIZE));
    const ty1 = Math.min(h - 1, Math.floor((box.bottom - 0.001) / TILE_SIZE));

    for (let ty = ty0; ty <= ty1; ty += 1) {
      for (let tx = tx0; tx <= tx1; tx += 1) {
        if (predicate(tx, ty, ty * w + tx)) return true;
      }
    }
    return false;
  }

  hitsClosedGateOrThrone(x, y, hitbox = PLAYER_HITBOX) {
    const pBox = getWorldAABB(x, y, hitbox);
    for (const ent of this.entities) {
      if (ent.hidden) continue;
      if ((ent.type === 'gate_door' || ent.type === 'timed_gate') && ent.state === 'closed') {
        const gBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES[ent.type]);
        if (aabbOverlap(pBox, gBox)) return true;
      }
      if (ent.type === 'throne') {
        const tBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.throne);
        if (aabbOverlap(pBox, tBox)) return true;
      }
    }
    return false;
  }

  canOccupy(x, y, hitbox = PLAYER_HITBOX) {
    if (x < 16 || x > MAP_PIXEL_WIDTH - 16 || y < 20 || y > MAP_PIXEL_HEIGHT - 12) {
      return false;
    }
    const collision = this.mapData?.layers?.collision;
    if (collision && this.boxHitsTilePredicate(x, y, hitbox, (_tx, _ty, idx) => collision[idx] === 1)) {
      return false;
    }
    if (this.hitsClosedGateOrThrone(x, y, hitbox)) {
      return false;
    }
    return true;
  }

  canEntityOccupy(x, y, type) {
    const hb = ENTITY_HITBOXES[type] || PLAYER_HITBOX;
    return this.canOccupy(x, y, hb);
  }

  hasLineOfSight(x0, y0, x1, y1, hitbox = PLAYER_HITBOX) {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    if (dist <= 2) return true;
    const steps = Math.max(1, Math.ceil(dist / PHYSICS.MAX_SUBSTEP_PX));
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      if (!this.canOccupy(px, py, hitbox)) return false;
    }
    return true;
  }

  computeNextWalkableTileCenter(fromX, fromY, toX, toY) {
    if (!this.mapData?.layers?.collision) return null;
    const w = this.mapData.width;
    const h = this.mapData.height;
    const col = this.mapData.layers.collision;
    const sx = Math.max(0, Math.min(w - 1, Math.floor(fromX / TILE_SIZE)));
    const sy = Math.max(0, Math.min(h - 1, Math.floor(fromY / TILE_SIZE)));
    const gx = Math.max(0, Math.min(w - 1, Math.floor(toX / TILE_SIZE)));
    const gy = Math.max(0, Math.min(h - 1, Math.floor(toY / TILE_SIZE)));
    if (sx === gx && sy === gy) return { x: toX, y: toY };

    const closedGates = this.entities.filter(
      (e) => !e.hidden && (e.type === 'gate_door' || e.type === 'timed_gate') && e.state === 'closed'
    );
    const isTileBlocked = (tx, ty) => {
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) return true;
      if (col[ty * w + tx] === 1) return true;
      const px = tx * TILE_SIZE + 8;
      const py = ty * TILE_SIZE + 8;
      for (const g of closedGates) {
        if (Math.abs(px - g.x) <= 16 && py >= g.y - 14 && py <= g.y + 2) return true;
      }
      return false;
    };

    const startIdx = sy * w + sx;
    const goalIdx = gy * w + gx;
    const prev = new Int32Array(w * h).fill(-1);
    const visited = new Uint8Array(w * h);
    const queue = [startIdx];
    visited[startIdx] = 1;
    let head = 0;

    while (head < queue.length) {
      const cur = queue[head++];
      if (cur === goalIdx) break;
      const cx = cur % w;
      const cy = Math.floor(cur / w);
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nIdx = ny * w + nx;
        if (!visited[nIdx] && !isTileBlocked(nx, ny)) {
          visited[nIdx] = 1;
          prev[nIdx] = cur;
          queue.push(nIdx);
        }
      }
    }

    if (!visited[goalIdx]) return null;
    const chain = [];
    let cur = goalIdx;
    while (cur !== -1 && cur !== startIdx) {
      chain.push(cur);
      cur = prev[cur];
    }
    chain.reverse();
    const stepIdx =
      chain.length > 1 &&
      Math.hypot((chain[0] % w) * TILE_SIZE + 8 - fromX, Math.floor(chain[0] / w) * TILE_SIZE + 8 - fromY) < 6
        ? chain[1]
        : chain[0];
    return {
      x: (stepIdx % w) * TILE_SIZE + 8,
      y: Math.floor(stepIdx / w) * TILE_SIZE + 8,
    };
  }

  moveProdigalSubstepped(totalDx, totalDy) {
    const totalDist = Math.hypot(totalDx, totalDy);
    if (totalDist <= 0) {
      return { blockedX: false, blockedY: false };
    }

    const steps = Math.max(1, Math.ceil(totalDist / PHYSICS.MAX_SUBSTEP_PX));
    const stepDx = totalDx / steps;
    const stepDy = totalDy / steps;
    let blockedX = false;
    let blockedY = false;

    for (let i = 0; i < steps; i += 1) {
      if (!blockedX && stepDx !== 0) {
        const nextX = this.prodigal.x + stepDx;
        if (this.canOccupy(nextX, this.prodigal.y)) {
          this.prodigal.x = nextX;
        } else {
          let nudgedX = false;
          if (totalDy === 0) {
            for (let d = 1; d <= 6 && !nudgedX; d += 1) {
              for (const sign of [-1, 1]) {
                if (this.canOccupy(nextX, this.prodigal.y + sign * d)) {
                  this.prodigal.x = nextX;
                  this.prodigal.y += sign * Math.min(d, Math.max(0.8, Math.abs(stepDx)));
                  nudgedX = true;
                  break;
                }
              }
            }
          }
          if (!nudgedX) {
            blockedX = true;
            this.prodigal.vx = 0;
          }
        }
      }

      if (!blockedY && stepDy !== 0) {
        const nextY = this.prodigal.y + stepDy;
        if (this.canOccupy(this.prodigal.x, nextY)) {
          this.prodigal.y = nextY;
        } else {
          let nudgedY = false;
          if (totalDx === 0) {
            for (let d = 1; d <= 6 && !nudgedY; d += 1) {
              for (const sign of [-1, 1]) {
                if (this.canOccupy(this.prodigal.x + sign * d, nextY)) {
                  this.prodigal.y = nextY;
                  this.prodigal.x += sign * Math.min(d, Math.max(0.8, Math.abs(stepDy)));
                  nudgedY = true;
                  break;
                }
              }
            }
          }
          if (!nudgedY) {
            blockedY = true;
            this.prodigal.vy = 0;
          }
        }
      }

      if (blockedX && blockedY) break;
    }

    return { blockedX, blockedY };
  }

  moveProdigalWithCollision(dx, dy) {
    return this.moveProdigalSubstepped(dx, dy);
  }

  moveEntityWithSlide(ent, dx, dy) {
    const hb = ENTITY_HITBOXES[ent.type] || PLAYER_HITBOX;
    const totalDist = Math.hypot(dx, dy);
    if (totalDist <= 0) return false;
    const steps = Math.max(1, Math.ceil(totalDist / PHYSICS.MAX_SUBSTEP_PX));
    const sx = dx / steps;
    const sy = dy / steps;
    let hitWall = false;
    for (let i = 0; i < steps; i += 1) {
      if (sx !== 0) {
        if (this.canOccupy(ent.x + sx, ent.y, hb)) ent.x += sx;
        else hitWall = true;
      }
      if (sy !== 0) {
        if (this.canOccupy(ent.x, ent.y + sy, hb)) ent.y += sy;
        else hitWall = true;
      }
    }
    return hitWall;
  }

  isShelteredFromWind(wind) {
    if (!this.mapData?.layers?.props) return false;
    const props = this.mapData.layers.props;
    for (const checkDist of [14, 22]) {
      const upwindX = this.prodigal.x - wind.dx * checkDist;
      const upwindY = this.prodigal.y - wind.dy * checkDist;
      const hit = this.boxHitsTilePredicate(upwindX, upwindY, PLAYER_HITBOX, (_tx, _ty, idx) => {
        const p = props[idx];
        return p === 8 || p === 9 || p === 10 || p === 11 || p === 14 || p === 15;
      });
      if (hit) return true;
    }
    return false;
  }

  getZoneAt(x, y, kind) {
    const zones = this.mapData?.zones;
    if (Array.isArray(zones)) {
      for (const z of zones) {
        if (
          z.kind === kind &&
          x >= z.x &&
          x <= z.x + z.width &&
          y >= z.y &&
          y <= z.y + z.height
        ) {
          return z;
        }
      }
    }

    // Also support standalone slippery_puddle / current_tile placements in synthetic unit tests
    if (kind === 'slippery_zone') {
      const pBox = getWorldAABB(x, y, PLAYER_HITBOX);
      for (const ent of this.entities) {
        if (!ent.hidden && ent.type === 'slippery_puddle') {
          if (aabbOverlap(pBox, getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.slippery_puddle))) {
            return { id: ent.id, kind: 'slippery_zone', theme: ent.variant || 'wine' };
          }
        }
      }
    } else if (kind === 'current_stream') {
      const pBox = getWorldAABB(x, y, PLAYER_HITBOX);
      for (const ent of this.entities) {
        if (!ent.hidden && ent.type === 'current_tile') {
          if (aabbOverlap(pBox, getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.current_tile))) {
            const fv = facingUnitVector(ent.state || ent.facing || 'down');
            return {
              id: ent.id,
              kind: 'current_stream',
              dirX: fv.x,
              dirY: fv.y,
              speed: STAGE_CONFIG.GIMMICKS.CURRENT_PUSH_SPEED,
            };
          }
        }
      }
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // 30Hz Simulation Step
  // -------------------------------------------------------------------------

  step(dt) {
    this.tickCount += 1;
    this.elapsedSec += dt;

    if (this.stage === 'PROLOGUE' && this.phase === 'PROLOGUE_DEPOSIT_SHOWCASE') {
      this.phaseTimerSec -= dt;
      if (this.phaseTimerSec <= 0) {
        this.phase = 'PLAYING';
        this.comicStepIndex = 3;
        this.activePromptId = PROLOGUE_STEPS[3].promptId;
        this.confirmedSlots.clear();
        this.emitComicState();
      }
      return;
    }

    if (!ARCADE_STAGES.includes(this.stage)) {
      return;
    }

    if (this.phase === 'STAGE_BRIEFING') {
      this.prodigal.vx = 0;
      this.prodigal.vy = 0;
      this.prodigal.anim = 'idle';
      this.prodigal.tugOfWar = { x: false, y: false };
      return;
    }

    if (this.prodigal.invuln > 0) {
      this.prodigal.invuln = Math.max(0, this.prodigal.invuln - dt);
    }
    if (this.prodigal.staggerSec > 0) {
      this.prodigal.staggerSec = Math.max(0, this.prodigal.staggerSec - dt);
    }
    if (this.guiltImmuneSec > 0) {
      this.guiltImmuneSec = Math.max(0, this.guiltImmuneSec - dt);
    }
    if (this.tugFxCooldownSec > 0) this.tugFxCooldownSec = Math.max(0, this.tugFxCooldownSec - dt);
    if (this.tugNarrativeCooldownSec > 0) {
      this.tugNarrativeCooldownSec = Math.max(0, this.tugNarrativeCooldownSec - dt);
    }
    if (this.slipFxCooldownSec > 0) this.slipFxCooldownSec = Math.max(0, this.slipFxCooldownSec - dt);
    if (this.slipNarrativeCooldownSec > 0) {
      this.slipNarrativeCooldownSec = Math.max(0, this.slipNarrativeCooldownSec - dt);
    }
    if (this.streamNarrativeCooldownSec > 0) {
      this.streamNarrativeCooldownSec = Math.max(0, this.streamNarrativeCooldownSec - dt);
    }

    this.stageElapsedSec += dt;
    this.flushDelayedNarratives(dt);

    // Stage-specific Climax Sub-Phases (excluded from activePlayTimeMs!)
    if (this.stage === 'STAGE_1_2' && this.phase === 'BANKRUPTCY_CLIMAX') {
      this.prodigal.tugOfWar = { x: false, y: false };
      this.stepStage1Climax(dt);
      return;
    }

    if (this.stage === 'STAGE_2_2' && this.phase === 'STAGE2_MIRAGE_CLIMAX') {
      this.prodigal.tugOfWar = { x: false, y: false };
      this.stepStage2MirageClimax(dt);
      return;
    }

    if (
      this.stage === 'STAGE_3_2' &&
      this.phase === 'PLAYING' &&
      this.prodigal.z <= 0 &&
      !this.whirlwindLiftState &&
      Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y) <=
        STAGE_CONFIG.STAGE_3.REPENTANCE_TRIGGER_DIST
    ) {
      this.enterStage3RepentancePrompt();
      return;
    }

    if (this.stage === 'STAGE_3_2' && this.phase === 'REPENTANCE_PROMPT') {
      this.prodigal.vx = 0;
      this.prodigal.vy = 0;
      this.prodigal.anim = 'idle';
      this.prodigal.tugOfWar = { x: false, y: false };
      return;
    }

    if (this.stage === 'STAGE_4_2' && this.phase !== 'PLAYING') {
      this.prodigal.tugOfWar = { x: false, y: false };
      this.stepStage4Climax(dt);
      return;
    }

    // Pure PLAYING activePlayTimeMs accumulation (MASTER_PLAN.md v3.1 §2.2 & §6.2)
    if (this.phase === 'PLAYING') {
      this.activePlayTimeMs += dt * 1000;
    }

    // Stage 4 Guilt Kneel (1.5s, reduced -0.18s per rising-edge tap, +1.0s post-kneel immunity)
    if (this.guiltKneelSec > 0) {
      if (this.pendingRisingEdgeTaps > 0) {
        this.guiltKneelSec -=
          this.pendingRisingEdgeTaps * STAGE_CONFIG.STAGE_4.GUILT_TAP_REDUCE_SEC;
        this.pendingRisingEdgeTaps = 0;
      }
      this.guiltKneelSec -= dt;
      this.prodigal.vx = 0;
      this.prodigal.vy = 0;
      this.prodigal.anim = 'idle';
      this.prodigal.stunned = true;
      if (this.guiltKneelSec <= 0) {
        this.guiltKneelSec = 0;
        this.prodigal.stunned = false;
        this.stats.guilt = STAGE_CONFIG.STAGE_4.GUILT_POST_KNEEL_RESET;
        this.guiltImmuneSec = STAGE_CONFIG.STAGE_4.GUILT_POST_KNEEL_IMMUNE_SEC;
      }
    } else {
      this.pendingRisingEdgeTaps = 0;
    }

    // Forced-displacement arcs / slides / airlifts
    if (this.whirlwindLiftState) {
      this.stepWhirlwindLift(dt);
    }
    if (this.pigLaunchState) {
      this.stepPigLaunch(dt);
    }
    if (this.shadowSlideState) {
      this.stepShadowSlide(dt);
    }

    const chapter = getChapterNumber(this.stage);
    let speedMul = 1.0;

    if (chapter === 2) {
      const effectiveDrain = Math.max(
        1.4,
        STAGE_CONFIG.STAGE_2.HUNGER_DRAIN_PER_SEC -
          this.stageRetries * (STAGE_CONFIG.STAGE_2.MERCY_DRAIN_STEP || 0)
      );
      this.stats.hunger = Math.max(0, this.stats.hunger - effectiveDrain * dt);
      speedMul = calculateStage2SpeedMultiplier(this.stats.hunger);
      this.stats.speedMul = Math.round(speedMul * 100) / 100;

      if (!this.hungerLowWarned && this.stats.hunger <= 30) {
        this.hungerLowWarned = true;
        this.emitNarrative(
          's2_hunger_low',
          'PRODIGAL',
          '배가 많이 고파!\n길 위의 열매를 먹어 줘!',
          1800,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }
    } else if (chapter === 3) {
      if (this.mirageSlowSec > 0) {
        this.mirageSlowSec = Math.max(0, this.mirageSlowSec - dt);
        speedMul = STAGE_CONFIG.STAGE_3.MIRAGE_SLOW_FACTOR;
      }
      this.stats.speedMul = Math.round(speedMul * 100) / 100;
    } else if (chapter === 4) {
      speedMul = calculateStage4GuiltSpeedMultiplier(this.stats.guilt);
      this.stats.speedMul = Math.round(speedMul * 100) / 100;
    }

    // Opposing-Input Tug-of-War detection (MASTER_PLAN.md v3.1 §3.3)
    const inputLocked =
      this.prodigal.stunned ||
      this.prodigal.staggerSec > 0 ||
      this.guiltKneelSec > 0 ||
      Boolean(this.pigLaunchState) ||
      Boolean(this.shadowSlideState) ||
      Boolean(this.whirlwindLiftState);

    const tugX = !inputLocked && Boolean(this.activeDirs.LEFT && this.activeDirs.RIGHT);
    const tugY = !inputLocked && Boolean(this.activeDirs.UP && this.activeDirs.DOWN);
    this.prodigal.tugOfWar = { x: tugX, y: tugY };

    if (tugX || tugY) {
      if (this.tugFxCooldownSec <= 0) {
        this.tugFxCooldownSec = 1.2;
        this.emitFx(FX_EVENTS.TUG_OF_WAR, {
          x: this.prodigal.x,
          y: this.prodigal.y,
          axisX: tugX,
          axisY: tugY,
        });
      }
      if (this.tugNarrativeCooldownSec <= 0) {
        this.tugNarrativeCooldownSec = 4.5;
        this.emitNarrative(
          'tug_of_war',
          'PRODIGAL',
          '반대 방향을 같이 누르고 있어!\n마음을 맞춰 한쪽으로 가자!',
          1400,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }
    }

    let ix = tugX ? 0 : (this.activeDirs.RIGHT ? 1 : 0) - (this.activeDirs.LEFT ? 1 : 0);
    let iy = tugY ? 0 : (this.activeDirs.DOWN ? 1 : 0) - (this.activeDirs.UP ? 1 : 0);

    if (inputLocked) {
      ix = 0;
      iy = 0;
    }

    const rawInputX = ix;
    const rawInputY = iy;
    if (ix !== 0 && iy !== 0) {
      ix *= PHYSICS.DIAGONAL_FACTOR;
      iy *= PHYSICS.DIAGONAL_FACTOR;
    }

    const moveSpeed = PHYSICS.BASE_SPEED * speedMul;
    let vx = ix * moveSpeed;
    let vy = iy * moveSpeed;

    // Gimmick #7: slippery_zone with strict Wall-Stop Rule (MASTER_PLAN.md v3.1 §4 #7)
    const slipZone =
      !this.whirlwindLiftState && !this.pigLaunchState && this.prodigal.z <= 0
        ? this.getZoneAt(this.prodigal.x, this.prodigal.y, 'slippery_zone')
        : null;

    if (!slipZone || inputLocked) {
      this.prodigal.sliding = false;
      this.wasInSlippery = false;
      this.slipDir = { x: 0, y: 0 };
      this.slipAnchorDir = { x: 0, y: 0 };
    } else {
      let slipInputX = rawInputX;
      let slipInputY = rawInputY;
      if (
        slipInputX !== 0 &&
        !this.canOccupy(this.prodigal.x + slipInputX * PHYSICS.MAX_SUBSTEP_PX, this.prodigal.y)
      ) {
        slipInputX = 0;
      }
      if (
        slipInputY !== 0 &&
        !this.canOccupy(this.prodigal.x, this.prodigal.y + slipInputY * PHYSICS.MAX_SUBSTEP_PX)
      ) {
        slipInputY = 0;
      }

      const wasAlreadySliding = this.prodigal.sliding;
      if (!this.prodigal.sliding) {
        const pLen = Math.hypot(slipInputX, slipInputY);
        if (pLen > 0.001) {
          const probeDx = slipInputX / pLen;
          const probeDy = slipInputY / pLen;
          const canStart = this.canOccupy(
            this.prodigal.x + probeDx * PHYSICS.MAX_SUBSTEP_PX,
            this.prodigal.y + probeDy * PHYSICS.MAX_SUBSTEP_PX
          );
          if (canStart) {
            this.prodigal.sliding = true;
            this.slipDir = { x: probeDx, y: probeDy };
            this.slipAnchorDir = { x: probeDx, y: probeDy };
            if (this.slipFxCooldownSec <= 0) {
              this.slipFxCooldownSec = 1.2;
              this.emitFx(FX_EVENTS.SLIP_SLIDE, {
                x: this.prodigal.x,
                y: this.prodigal.y,
                theme: slipZone.theme || (chapter === 1 ? 'wine' : 'mud'),
              });
            }
            if (this.slipNarrativeCooldownSec <= 0) {
              this.slipNarrativeCooldownSec = 5.0;
              this.emitNarrative(
                chapter === 1 ? 's1_slip_wine' : 's2_slip_mud',
                'PRODIGAL',
                chapter === 1
                  ? '앗, 미끄러운 카펫이야!\n길목에서 옆으로 꺾어 줘!'
                  : '으악, 미끄러운 진흙탕이야!\n발이 미끄러지니 조심해!',
                1700,
                { x: this.prodigal.x, y: this.prodigal.y }
              );
            }
          } else {
            vx = 0;
            vy = 0;
          }
        } else {
          vx = 0;
          vy = 0;
        }
      }

      if (this.prodigal.sliding) {
        if (wasAlreadySliding && (slipInputX !== 0 || slipInputY !== 0)) {
          const anchor = this.slipAnchorDir || this.slipDir;
          let steerX = slipInputX;
          let steerY = slipInputY;
          if (steerX * anchor.x < -0.05) steerX = 0;
          if (steerY * anchor.y < -0.05) steerY = 0;
          const sLen = Math.hypot(steerX, steerY);
          if (sLen > 0.001) {
            steerX /= sLen;
            steerY /= sLen;
            const blend = STAGE_CONFIG.GIMMICKS.SLIP_STEER_BLEND;
            const bx = this.slipDir.x * (1 - blend) + steerX * blend;
            const by = this.slipDir.y * (1 - blend) + steerY * blend;
            const bLen = Math.hypot(bx, by);
            if (bLen > 0.001) {
              this.slipDir = { x: bx / bLen, y: by / bLen };
            }
          }
        }
        vx = this.slipDir.x * STAGE_CONFIG.GIMMICKS.SLIP_GLIDE_SPEED;
        vy = this.slipDir.y * STAGE_CONFIG.GIMMICKS.SLIP_GLIDE_SPEED;
      }
      this.wasInSlippery = true;
    }

    // Gimmick #8: current_stream (44 px/s conveyor — ignored while airborne z > 0)
    if (!this.whirlwindLiftState && this.prodigal.z <= 0) {
      const streamZone = this.getZoneAt(this.prodigal.x, this.prodigal.y, 'current_stream');
      if (streamZone) {
        const pushSpeed = Number(streamZone.speed ?? STAGE_CONFIG.GIMMICKS.CURRENT_PUSH_SPEED);
        vx += Number(streamZone.dirX || 0) * pushSpeed;
        vy += Number(streamZone.dirY || 0) * pushSpeed;
        if (this.streamNarrativeCooldownSec <= 0) {
          this.streamNarrativeCooldownSec = 5.0;
          this.emitNarrative(
            chapter === 2 ? 's2_current_push' : 's3_current_drift',
            'PRODIGAL',
            chapter === 2
              ? '물살에 발이 밀리고 있어!\n힘을 모아 가로질러 가자!'
              : '흐르는 모래에 발이 밀려!\n힘을 모아 건너가자!',
            1700,
            { x: this.prodigal.x, y: this.prodigal.y }
          );
        }
      }
    }

    if (!this.pigLaunchState && !this.whirlwindLiftState) {
      this.updateFacingFromInput();
      this.prodigal.anim = ix !== 0 || iy !== 0 || this.prodigal.sliding ? 'walk' : 'idle';
    }

    // Stage 3 gentle 35 px/s wind push (ignored while airborne or invuln)
    if (chapter === 3) {
      this.stepStage3Wind(dt);
      const wind = WIND_VECTORS_8[this.currentWindIndex];
      const sheltered = this.isShelteredFromWind(wind);
      this.stats.inShelter = sheltered;
      const pushFactor =
        this.prodigal.invuln > 0 || this.prodigal.z > 0 || this.whirlwindLiftState
          ? 0
          : sheltered
            ? 0.2
            : 1.0;
      vx += wind.dx * STAGE_CONFIG.STAGE_3.SANDSTORM_PUSH_SPEED * pushFactor;
      vy += wind.dy * STAGE_CONFIG.STAGE_3.SANDSTORM_PUSH_SPEED * pushFactor;
    }

    if (!this.whirlwindLiftState) {
      this.prodigal.vx = vx;
      this.prodigal.vy = vy;
      if (vx !== 0 || vy !== 0) {
        const prevX = this.prodigal.x;
        const prevY = this.prodigal.y;
        const { blockedX, blockedY } = this.moveProdigalSubstepped(vx * dt, vy * dt);

        if (this.prodigal.sliding) {
          if (blockedX && !blockedY && Math.abs(this.slipDir.y) > 0.25) {
            this.slipDir = { x: 0, y: Math.sign(this.slipDir.y) };
          } else if (blockedY && !blockedX && Math.abs(this.slipDir.x) > 0.25) {
            this.slipDir = { x: Math.sign(this.slipDir.x), y: 0 };
          }
          const expectedDist = Math.hypot(vx * dt, vy * dt);
          const actualDist = Math.hypot(this.prodigal.x - prevX, this.prodigal.y - prevY);
          const hitPrimaryWall = actualDist < Math.max(0.08, expectedDist * 0.2);
          const stillOnSlip = Boolean(
            this.getZoneAt(this.prodigal.x, this.prodigal.y, 'slippery_zone')
          );
          if (hitPrimaryWall || !stillOnSlip) {
            this.prodigal.sliding = false;
            this.slipDir = { x: 0, y: 0 };
            this.slipAnchorDir = { x: 0, y: 0 };
            if (hitPrimaryWall) {
              this.prodigal.vx = 0;
              this.prodigal.vy = 0;
            }
          }
        }
      }
    }

    if (chapter === 2) {
      this.recordBreadcrumb();
    }

    this.checkCheckpoints();
    this.updateHayShelters();
    this.stepEntities(dt);

    const resetOccurred = this.stepCommonTrapsAndSwitches(dt);
    if (resetOccurred) return;

    this.stepStageRules(dt);
  }

  updateFacingFromInput() {
    if (this.activeDirs.UP && !this.activeDirs.DOWN) this.prodigal.facing = 'up';
    else if (this.activeDirs.DOWN && !this.activeDirs.UP) this.prodigal.facing = 'down';
    else if (this.activeDirs.LEFT && !this.activeDirs.RIGHT) this.prodigal.facing = 'left';
    else if (this.activeDirs.RIGHT && !this.activeDirs.LEFT) this.prodigal.facing = 'right';
  }

  updateHayShelters() {
    const pBox = getWorldAABB(this.prodigal.x, this.prodigal.y, PLAYER_HITBOX);
    let hiding = false;
    for (const ent of this.entities) {
      if (ent.hidden || ent.type !== 'hay_shelter') continue;
      const sBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.hay_shelter);
      const inside = this.prodigal.z <= 0 && aabbOverlap(pBox, sBox);
      if (inside) hiding = true;
      const nextState =
        ent.variant === 'curtain'
          ? inside
            ? 'curtain_occupied'
            : 'curtain_idle'
          : inside
            ? 'hay_occupied'
            : 'hay_idle';
      ent.state = nextState;
      ent.anim = nextState;
    }
    this.prodigal.hidden = hiding;
  }

  recordBreadcrumb() {
    const last = this.breadcrumbs[this.breadcrumbs.length - 1];
    if (!last || Math.hypot(this.prodigal.x - last.x, this.prodigal.y - last.y) >= 10) {
      this.breadcrumbs.push({ x: this.prodigal.x, y: this.prodigal.y });
      const maxCrumbs = Math.ceil(STAGE_CONFIG.STAGE_2.PURSUER_LEASH_CAP_PX / 10);
      while (this.breadcrumbs.length > maxCrumbs) {
        this.breadcrumbs.shift();
      }
    }
  }

  checkCheckpoints() {
    if (this.prodigal.z > 0) return;

    if (
      !this.midCheckpointReached &&
      Math.hypot(this.prodigal.x - this.midCheckpoint.x, this.prodigal.y - this.midCheckpoint.y) <= 56
    ) {
      this.midCheckpointReached = true;
      this.activeCheckpoint = { ...this.midCheckpoint };
      this.emitNarrative(
        'checkpoint_1',
        'PRODIGAL',
        '첫 번째 이정표 통과!\n발자국을 따라 계속 가자!',
        1700,
        { x: this.prodigal.x, y: this.prodigal.y }
      );
    }

    if (
      !this.midCheckpoint2Reached &&
      Math.hypot(this.prodigal.x - this.midCheckpoint2.x, this.prodigal.y - this.midCheckpoint2.y) <= 56
    ) {
      this.midCheckpointReached = true;
      this.midCheckpoint2Reached = true;
      this.activeCheckpoint = { ...this.midCheckpoint2 };
      this.emitNarrative(
        'checkpoint_2',
        'PRODIGAL',
        '두 번째 이정표 통과!\n출구가 바로 앞이야!',
        1700,
        { x: this.prodigal.x, y: this.prodigal.y }
      );
    }
  }

  stepPigLaunch(dt) {
    const st = this.pigLaunchState;
    if (!st) return;
    st.elapsedSec = Math.min(st.durationSec, st.elapsedSec + dt);
    const u = st.elapsedSec / st.durationSec;
    const targetDist = u * st.totalDistPx;
    const stepDist = targetDist - st.movedDistPx;
    st.movedDistPx = targetDist;

    if (stepDist > 0) {
      this.moveProdigalSubstepped(st.dirX * stepDist, st.dirY * stepDist);
    }

    this.prodigal.z = Math.round(4 * u * (1 - u) * 22 * 10) / 10;
    this.prodigal.facing = TUMBLE_FACINGS[Math.floor(u * 8) % 4];
    this.prodigal.anim = 'walk';

    if (st.elapsedSec >= st.durationSec) {
      this.pigLaunchState = null;
      this.prodigal.z = 0;
      this.prodigal.stunned = false;
      this.prodigal.facing = 'down';
    }
  }

  stepWhirlwindLift(dt) {
    const st = this.whirlwindLiftState;
    if (!st) return;
    st.elapsedSec = Math.min(st.durationSec, st.elapsedSec + dt);
    const u = st.elapsedSec / st.durationSec;
    const smooth = u * u * (3 - 2 * u);

    this.prodigal.x = st.startX + (st.targetX - st.startX) * smooth;
    this.prodigal.y = st.startY + (st.targetY - st.startY) * smooth;
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.z = Math.max(
      0.5,
      Math.round(Math.sin(u * Math.PI) * STAGE_CONFIG.STAGE_3.WHIRLWIND_PEAK_Z_PX * 10) / 10
    );
    this.prodigal.facing = TUMBLE_FACINGS[Math.floor(st.elapsedSec * 16) % 4];
    this.prodigal.anim = 'walk';

    if (st.elapsedSec >= st.durationSec) {
      this.prodigal.x = st.targetX;
      this.prodigal.y = st.targetY;
      this.prodigal.z = 0;
      this.prodigal.stunned = false;
      this.prodigal.facing = 'down';
      this.prodigal.invuln = STAGE_CONFIG.STAGE_3.WHIRLWIND_LAND_INVULN_SEC;
      this.whirlwindLiftState = null;
    }
  }

  stepShadowSlide(dt) {
    const st = this.shadowSlideState;
    if (!st) return;
    st.elapsedSec = Math.min(st.durationSec, st.elapsedSec + dt);
    const u = st.elapsedSec / st.durationSec;
    const ease = 1 - Math.pow(1 - u, 2);
    const targetDist = ease * st.totalDistPx;
    const stepDist = targetDist - st.movedDistPx;
    st.movedDistPx = targetDist;

    if (stepDist > 0) {
      this.moveProdigalSubstepped(st.dirX * stepDist, st.dirY * stepDist);
    }

    if (st.elapsedSec >= st.durationSec) {
      this.shadowSlideState = null;
    }
  }

  pickSafeWhirlwindDropZone() {
    const dropZones = this.mapData?.whirlwindDropZones || [];
    const reachable = this.computeReachableMaskFrom(this.prodigal.x, this.prodigal.y);
    const w = this.mapData?.width || MAP_TILE_WIDTH;
    const h = this.mapData?.height || MAP_TILE_HEIGHT;

    const unlocked = [];
    for (const dz of dropZones) {
      if (dz.sectorGateId) {
        const g = this.entities.find((e) => e.id === dz.sectorGateId);
        if (!g || g.state !== 'open') continue;
        if (g.type === 'timed_gate' && !g.latched && g.timerSec < 2.0) continue;
      }
      if (!this.canOccupy(dz.x, dz.y)) continue;
      if (reachable) {
        const tx = Math.max(0, Math.min(w - 1, Math.floor(dz.x / TILE_SIZE)));
        const ty = Math.max(0, Math.min(h - 1, Math.floor(dz.y / TILE_SIZE)));
        if (reachable[ty * w + tx] !== 1) continue;
      }
      unlocked.push(dz);
    }

    const farEnough = unlocked.filter(
      (dz) => Math.hypot(dz.x - this.prodigal.x, dz.y - this.prodigal.y) >= 112
    );
    if (farEnough.length > 0) {
      const idx = Math.floor(this.rng() * farEnough.length);
      return { x: farEnough[idx].x, y: farEnough[idx].y };
    }
    if (unlocked.length > 0) {
      unlocked.sort(
        (a, b) =>
          Math.hypot(b.x - this.prodigal.x, b.y - this.prodigal.y) -
          Math.hypot(a.x - this.prodigal.x, a.y - this.prodigal.y)
      );
      return { x: unlocked[0].x, y: unlocked[0].y };
    }
    return { x: this.activeCheckpoint.x, y: this.activeCheckpoint.y };
  }

  findPursuerSafeSpawn() {
    const anchor = this.pursuerAnchor || this.activeCheckpoint;
    if (Math.hypot(this.prodigal.x - anchor.x, this.prodigal.y - anchor.y) >= 34) {
      return { x: anchor.x, y: anchor.y };
    }
    const candidates = [
      [-48, 0], [48, 0], [0, -48], [0, 48],
      [-32, 0], [32, 0], [0, -32], [0, 32],
    ];
    for (const [ox, oy] of candidates) {
      const cx = anchor.x + ox;
      const cy = anchor.y + oy;
      if (this.canEntityOccupy(cx, cy, 'pursuer_creditor')) {
        return { x: cx, y: cy };
      }
    }
    return { x: anchor.x, y: anchor.y };
  }

  spawnAmbushHazard(trap) {
    if (getChapterNumber(this.stage) === 3) return; // Stage 3 strictly forbids trap_ambush!
    const type = trap.spawnType || 'pig';
    const hazard = {
      id: `${trap.id}_spawn`,
      type,
      isAmbushSpawn: true,
      patrolScaled: false,
      behavior: 'ambush_dash',
      x: trap.x,
      y: trap.y,
      vx: trap.ambushVx,
      vy: trap.ambushVy,
      traveledPx: 0,
      maxDashPx: type === 'accuser_shadow' ? 96 : 240,
      facing: Math.abs(trap.ambushVx) >= Math.abs(trap.ambushVy)
        ? (trap.ambushVx >= 0 ? 'right' : 'left')
        : (trap.ambushVy >= 0 ? 'down' : 'up'),
      anim: type === 'feast_cart' ? 'roll' : 'walk',
      state: type === 'feast_cart' ? 'roll' : undefined,
      hidden: false,
    };

    if (type === 'accuser_shadow') {
      const shadowCount = this.entities.filter((e) => e.type === 'accuser_shadow').length;
      hazard.tagIdx = shadowCount % SHADOW_GUILT_TAGS.length;
      hazard.speed = STAGE_CONFIG.STAGE_4.SHADOW_STALK_SPEED;
      hazard.hitCooldownSec = 0;
    }

    this.entities.push(hazard);

    if (type === 'feast_cart') {
      this.emitNarrative(
        's1_ambush_cart',
        'FALSE_FRIEND',
        '비켜라! 만찬 수레 나가신다!\n부딪히면 값 다 물어내야 해!',
        1800,
        { x: trap.x, y: trap.y }
      );
    } else if (type === 'pig') {
      this.emitNarrative(
        's2_ambush_pig',
        'PRODIGAL',
        '깜짝이야!\n짚더미에서 돼지가 튀어나왔어!',
        1800,
        { x: trap.x, y: trap.y }
      );
    } else if (type === 'accuser_shadow') {
      this.emitNarrative(
        's4_ambush_shadow',
        'ACCUSER',
        '어둠 속에서\n네 죄가 기다리고 있었다!',
        1800,
        { x: trap.x, y: trap.y }
      );
    }
  }

  stepEntities(dt) {
    const newSpawns = [];
    const chapter = getChapterNumber(this.stage);
    const litLanterns =
      chapter === 4
        ? this.entities.filter((e) => e.type === 'memory_lantern' && e.state === 'lit' && !e.hidden)
        : [];

    for (const ent of this.entities) {
      // 1) Carob respawn
      if (ent.type === 'carob_pod' && ent.hidden) {
        ent.respawnTimer -= dt;
        if (ent.respawnTimer <= 0) {
          ent.hidden = false;
          const pBox = getWorldAABB(this.prodigal.x, this.prodigal.y, PLAYER_HITBOX);
          const eBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.carob_pod);
          ent.requireExit = aabbOverlap(pBox, eBox);
        }
        continue;
      }

      // 2) Pursuer Creditor spawn grace timer (with v4.0 stageRetries mercy disable)
      if (ent.type === 'pursuer_creditor' && ent.hidden) {
        if (ent.mercyDisabled) {
          continue;
        }
        ent.spawnTimerSec -= dt;
        if (ent.spawnTimerSec <= 0) {
          const pt = this.findPursuerSafeSpawn();
          ent.x = pt.x;
          ent.y = pt.y;
          ent.hidden = false;
          ent.anim = 'walk';
          this.emitNarrative(
            's2_pursuer_spawn',
            'CREDITOR',
            '거기 서라!\n빚 갚기 전엔 못 간다!',
            2000,
            { x: ent.x, y: ent.y }
          );
        }
        continue;
      }

      // 3) Rolling Barrel periodic spawner
      if (ent.type === 'rolling_barrel') {
        if (ent.hidden) {
          ent.respawnWaitSec -= dt;
          if (ent.respawnWaitSec <= 0) {
            ent.hidden = false;
            ent.x = ent.startX;
            ent.y = ent.startY;
            ent.traveledPx = 0;
          }
          continue;
        }
        const stepPx = ent.speed * dt;
        const hitWall = this.moveEntityWithSlide(
          ent,
          ent.rollDirX * stepPx,
          ent.rollDirY * stepPx
        );
        ent.traveledPx += stepPx;
        if (hitWall || ent.traveledPx >= ent.routeLenPx) {
          ent.hidden = true;
          const travelSec = ent.routeLenPx / Math.max(1, ent.speed);
          ent.respawnWaitSec = Math.max(0.35, ent.spawnIntervalSec - travelSec);
        }
        continue;
      }

      // 4) Sand Whirlwind lifecycle (1.2s condensing -> 4.5s active -> 0.8s fading -> 1.5s hidden cooldown)
      if (ent.type === 'sand_whirlwind') {
        if (ent.hidden) {
          ent.cycleTimerSec -= dt;
          if (ent.cycleTimerSec <= 0) {
            ent.hidden = false;
            ent.state = 'condensing';
            ent.anim = 'condensing';
            ent._lastCycleState = 'condensing';
            ent.cycleTimerSec = STAGE_CONFIG.STAGE_3.WHIRLWIND_CONDENSE_SEC;
          }
          continue;
        }

        if (ent.state !== ent._lastCycleState) {
          ent._lastCycleState = ent.state;
          if (!Number.isFinite(ent.cycleTimerSec) || ent.cycleTimerSec <= 0) {
            ent.cycleTimerSec =
              ent.state === 'active'
                ? STAGE_CONFIG.STAGE_3.WHIRLWIND_ACTIVE_SEC
                : ent.state === 'fading'
                  ? STAGE_CONFIG.STAGE_3.WHIRLWIND_FADE_SEC
                  : STAGE_CONFIG.STAGE_3.WHIRLWIND_CONDENSE_SEC;
          }
        }

        ent.cycleTimerSec -= dt;
        if (ent.state === 'condensing') {
          ent.anim = 'condensing';
          if (ent.cycleTimerSec <= 0) {
            ent.state = 'active';
            ent.anim = 'active';
            ent._lastCycleState = 'active';
            ent.cycleTimerSec = STAGE_CONFIG.STAGE_3.WHIRLWIND_ACTIVE_SEC;
          }
          continue;
        }
        if (ent.state === 'fading') {
          ent.anim = 'fading';
          if (ent.cycleTimerSec <= 0) {
            ent.hidden = true;
            ent.cycleTimerSec = STAGE_CONFIG.STAGE_3.WHIRLWIND_COOLDOWN_SEC;
          }
          continue;
        }
        if (ent.state === 'active' && ent.cycleTimerSec <= 0) {
          ent.state = 'fading';
          ent.anim = 'fading';
          ent._lastCycleState = 'fading';
          ent.cycleTimerSec = STAGE_CONFIG.STAGE_3.WHIRLWIND_FADE_SEC;
          continue;
        }
        ent.anim = 'active';
      }

      // 5) Dissolving mirages & guilt_echoes
      if (MIRAGE_TYPES.has(ent.type) && ent.state === 'dissolving' && !ent.hidden) {
        ent.dissolveTimer -= dt;
        if (ent.dissolveTimer <= 0) ent.hidden = true;
        continue;
      }
      if (
        ent.type === 'guilt_echo' &&
        (ent.state === 'demand_dissolve' || ent.state === 'squander_dissolve') &&
        !ent.hidden
      ) {
        ent.dissolveTimer -= dt;
        if (ent.dissolveTimer <= 0) ent.hidden = true;
        continue;
      }

      if (ent.hidden) continue;

      // 6) Crumble tile state machine
      if (ent.type === 'crumble_tile') {
        if (ent.state === 'shaking') {
          ent.timerSec -= dt;
          if (ent.timerSec <= 0) {
            ent.state = 'open_pit';
            ent.anim = 'open_pit';
            ent.timerSec = STAGE_CONFIG.GIMMICKS.CRUMBLE_PIT_SEC;
          }
        } else if (ent.state === 'open_pit') {
          ent.timerSec -= dt;
          if (ent.timerSec <= 0) {
            ent.state = 'intact';
            ent.anim = 'intact';
          }
        }
        continue;
      }

      // 7) Ambush trap state machine (Stage 1, 2, 4 only)
      if (ent.type === 'trap_ambush') {
        if (chapter === 3) continue;
        if (ent.state === 'armed') {
          const d = Math.hypot(this.prodigal.x - ent.x, this.prodigal.y - ent.y);
          if (this.prodigal.z <= 0 && d <= ent.triggerRadius) {
            ent.state = 'telegraph';
            ent.anim = 'telegraph';
            ent.timerSec = STAGE_CONFIG.GIMMICKS.AMBUSH_TELEGRAPH_SEC;
            this.emitFx(FX_EVENTS.TRAP_ALERT, { id: ent.id, x: ent.x, y: ent.y });
          }
        } else if (ent.state === 'telegraph') {
          ent.timerSec -= dt;
          if (ent.timerSec <= 0) {
            ent.state = 'triggered';
            ent.anim = 'triggered';
            newSpawns.push(ent);
          }
        }
        continue;
      }

      // 8) Vision-cone detection & alert sprint (bouncer_guard & torch creditor)
      if (ent.hasVisionCone) {
        if (ent.alertCooldownSec > 0) {
          ent.alertCooldownSec = Math.max(0, ent.alertCooldownSec - dt);
        }
        if (ent.alertedSec > 0) {
          if (this.prodigal.hidden) {
            ent.alertedSec = 0;
            ent.hitCountedForAlert = false;
          } else {
            ent.alertedSec = Math.max(0, ent.alertedSec - dt);
            if (ent.alertedSec <= 0) {
              ent.hitCountedForAlert = false;
            }
            const dx = this.prodigal.x - ent.x;
            const dy = this.prodigal.y - ent.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 2) {
              const stepPx = STAGE_CONFIG.GIMMICKS.VISION_ALERT_SPRINT_SPEED * dt;
              this.moveEntityWithSlide(ent, (dx / dist) * stepPx, (dy / dist) * stepPx);
              ent.facing =
                Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'down' : 'up');
              ent.anim = 'walk';
            }
            continue;
          }
        } else if (
          !this.prodigal.hidden &&
          this.prodigal.z <= 0 &&
          this.prodigal.invuln <= 0 &&
          ent.alertCooldownSec <= 0
        ) {
          const dx = this.prodigal.x - ent.x;
          const dy = this.prodigal.y - ent.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 1 && dist <= ent.visionRange) {
            const fv = facingUnitVector(ent.facing);
            const cosHalf = Math.cos((ent.visionHalfAngleDeg * Math.PI) / 180);
            const dot = (dx * fv.x + dy * fv.y) / dist;
            if (
              dot >= cosHalf &&
              this.hasLineOfSight(ent.x, ent.y, this.prodigal.x, this.prodigal.y, ENTITY_HITBOXES[ent.type])
            ) {
              ent.alertedSec = 2.2;
              ent.alertCooldownSec = STAGE_CONFIG.GIMMICKS.VISION_ALERT_COOLDOWN_SEC;
              ent.hitCountedForAlert = true;
              this.totalHazardHits += 1;
              this.emitFx(FX_EVENTS.STEALTH_ALERT, { id: ent.id, x: ent.x, y: ent.y });
              this.emitNarrative(
                chapter === 1 ? 's1_stealth_alert' : 's2_stealth_alert',
                'CREDITOR',
                chapter === 1
                  ? '거기 수상한 놈 멈춰라!\n경비 불빛에 딱 걸렸어!'
                  : '횃불에 다 보인다!\n건초더미 밖으로 나왔구나!',
                2000,
                { x: ent.x, y: ent.y }
              );
            }
          }
        }
      }

      // 9) Movement behaviors
      if (ent.behavior === 'patrol_x') {
        ent.x += ent.dirX * ent.speed * dt;
        if (ent.x <= ent.minX) {
          ent.x = ent.minX;
          ent.dirX = 1;
          ent.facing = 'right';
        } else if (ent.x >= ent.maxX) {
          ent.x = ent.maxX;
          ent.dirX = -1;
          ent.facing = 'left';
        }
      } else if (ent.behavior === 'patrol_y') {
        ent.y += ent.dirY * ent.speed * dt;
        if (ent.y <= ent.minY) {
          ent.y = ent.minY;
          ent.dirY = 1;
          ent.facing = 'down';
        } else if (ent.y >= ent.maxY) {
          ent.y = ent.maxY;
          ent.dirY = -1;
          ent.facing = 'up';
        }
      } else if (ent.behavior === 'wander_box') {
        ent.x += ent.vx * dt;
        ent.y += ent.vy * dt;
        if (ent.x <= ent.minX) {
          ent.x = ent.minX;
          ent.vx = Math.abs(ent.vx);
        } else if (ent.x >= ent.maxX) {
          ent.x = ent.maxX;
          ent.vx = -Math.abs(ent.vx);
        }
        if (ent.y <= ent.minY) {
          ent.y = ent.minY;
          ent.vy = Math.abs(ent.vy);
        } else if (ent.y >= ent.maxY) {
          ent.y = ent.maxY;
          ent.vy = -Math.abs(ent.vy);
        }
        ent.facing = Math.abs(ent.vx) >= Math.abs(ent.vy)
          ? (ent.vx >= 0 ? 'right' : 'left')
          : (ent.vy >= 0 ? 'down' : 'up');
      } else if (ent.behavior === 'orbit') {
        const angle = ent.orbitPhase + this.stageElapsedSec * ent.angularSpeed;
        const prevX = ent.x;
        ent.x = ent.centerX + Math.cos(angle) * ent.radius;
        ent.y = ent.centerY + Math.sin(angle) * ent.radius;
        ent.facing = ent.x >= prevX ? 'right' : 'left';
      } else if (ent.behavior === 'leech_chase') {
        if (ent.leechCooldownSec > 0) {
          ent.leechCooldownSec = Math.max(0, ent.leechCooldownSec - dt);
          ent.anim = 'idle';
          continue;
        }
        const dx = this.prodigal.x - ent.x;
        const dy = this.prodigal.y - ent.y;
        const dist = Math.hypot(dx, dy);
        if (!this.prodigal.hidden && dist > 2 && dist <= STAGE_CONFIG.STAGE_1.LEECH_AGGRO_RADIUS) {
          const stepPx = ent.speed * dt;
          this.moveEntityWithSlide(ent, (dx / dist) * stepPx, (dy / dist) * stepPx);
          ent.facing = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'down' : 'up');
          ent.anim = 'walk';
        } else {
          ent.anim = 'idle';
        }
      } else if (ent.behavior === 'pursuer_chase') {
        if (ent.pauseSec > 0) {
          ent.pauseSec = Math.max(0, ent.pauseSec - dt);
          ent.anim = 'idle';
          continue;
        }
        if (this.prodigal.hidden) {
          ent.anim = 'idle';
          continue;
        }

        const hb = ENTITY_HITBOXES.pursuer_creditor;
        while (
          this.breadcrumbs.length > 0 &&
          Math.hypot(this.breadcrumbs[0].x - ent.x, this.breadcrumbs[0].y - ent.y) <= 15
        ) {
          this.breadcrumbs.shift();
        }
        const directDist = Math.hypot(this.prodigal.x - ent.x, this.prodigal.y - ent.y);
        if (directDist > STAGE_CONFIG.STAGE_2.PURSUER_LEASH_CAP_PX && this.breadcrumbs.length > 4) {
          this.breadcrumbs = this.breadcrumbs.slice(-4);
        }
        const canSeePlayer =
          directDist <= 48 &&
          this.hasLineOfSight(ent.x, ent.y, this.prodigal.x, this.prodigal.y, hb);
        const goalTarget =
          canSeePlayer || this.breadcrumbs.length === 0
            ? this.prodigal
            : this.breadcrumbs[0];

        let steerTarget = goalTarget;
        if (
          !canSeePlayer &&
          (!this.hasLineOfSight(ent.x, ent.y, goalTarget.x, goalTarget.y, hb) ||
            (ent.stuckSec || 0) >= 0.1)
        ) {
          const bfsStep = this.computeNextWalkableTileCenter(
            ent.x,
            ent.y,
            goalTarget.x,
            goalTarget.y
          );
          if (bfsStep) steerTarget = bfsStep;
        }

        const dx = steerTarget.x - ent.x;
        const dy = steerTarget.y - ent.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1) {
          const prevX = ent.x;
          const prevY = ent.y;
          const stepPx = ent.speed * dt;
          this.moveEntityWithSlide(ent, (dx / dist) * stepPx, (dy / dist) * stepPx);
          const moved = Math.hypot(ent.x - prevX, ent.y - prevY);
          if (moved < stepPx * 0.35) {
            const tileCx = Math.floor(ent.x / TILE_SIZE) * TILE_SIZE + 8;
            const tileCy = Math.floor(ent.y / TILE_SIZE) * TILE_SIZE + 8;
            if (Math.abs(dx) < Math.abs(dy)) {
              this.moveEntityWithSlide(ent, Math.sign(tileCx - ent.x || 1) * stepPx, 0);
            } else {
              this.moveEntityWithSlide(ent, 0, Math.sign(tileCy - ent.y || 1) * stepPx);
            }
            ent.stuckSec = (ent.stuckSec || 0) + dt;
            if (ent.stuckSec >= 0.3 && this.breadcrumbs.length > 1) {
              this.breadcrumbs.shift();
              ent.stuckSec = 0;
            }
          } else {
            ent.stuckSec = 0;
          }
          ent.facing = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'down' : 'up');
          ent.anim = 'walk';
        }
      } else if (ent.behavior === 'stalk_shadow') {
        if (ent.hitCooldownSec > 0) {
          ent.hitCooldownSec = Math.max(0, ent.hitCooldownSec - dt);
          ent.anim = 'idle';
          continue;
        }
        const dx = this.prodigal.x - ent.x;
        const dy = this.prodigal.y - ent.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 2 && dist <= STAGE_CONFIG.STAGE_4.SHADOW_STALK_RADIUS) {
          const stepPx = ent.speed * dt;
          this.moveEntityWithSlide(ent, (dx / dist) * stepPx, (dy / dist) * stepPx);
          ent.facing = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'down' : 'up');
          ent.anim = 'walk';
        } else {
          ent.anim = 'idle';
        }
      } else if (ent.behavior === 'ambush_dash') {
        const dx = ent.vx * dt;
        const dy = ent.vy * dt;
        const hitWall = this.moveEntityWithSlide(ent, dx, dy);
        ent.traveledPx += Math.hypot(dx, dy);
        if (hitWall || ent.traveledPx >= ent.maxDashPx) {
          if (ent.type === 'accuser_shadow') {
            ent.behavior = 'stalk_shadow';
          } else {
            if (!ent.patrolScaled) {
              ent.vx = -ent.vx * 0.45;
              ent.vy = -ent.vy * 0.45;
              ent.patrolScaled = true;
            } else {
              ent.vx = -ent.vx;
              ent.vy = -ent.vy;
            }
            ent.traveledPx = 0;
            ent.maxDashPx = 96;
            ent.facing = Math.abs(ent.vx) >= Math.abs(ent.vy)
              ? (ent.vx >= 0 ? 'right' : 'left')
              : (ent.vy >= 0 ? 'down' : 'up');
          }
        }
      }

      // Lit memory_lantern 36px safe aura keeps accuser_shadows out
      if (ent.type === 'accuser_shadow' && litLanterns.length > 0) {
        for (const lan of litLanterns) {
          const dLan = Math.hypot(ent.x - lan.x, ent.y - lan.y);
          if (dLan < STAGE_CONFIG.STAGE_4.LANTERN_SAFE_AURA_PX) {
            const away = unitVectorAway(ent.x, ent.y, lan.x, lan.y, 0, 1);
            const push = STAGE_CONFIG.STAGE_4.LANTERN_SAFE_AURA_PX - dLan + 2;
            this.moveEntityWithSlide(ent, away.x * push, away.y * push);
          }
        }
      }
    }

    for (const trap of newSpawns) {
      this.spawnAmbushHazard(trap);
    }
  }

  // -------------------------------------------------------------------------
  // Common Switches, Timed Gates, Rolling Barrels & Crumble Tiles
  // -------------------------------------------------------------------------

  isBeyondTimedGate(gate) {
    const mask = this.beyondTimedGateMasks.get(gate.id);
    if (!mask || !this.mapData) {
      return this.prodigal.y <= gate.y - 24;
    }
    const w = this.mapData.width;
    const h = this.mapData.height;
    const tx = Math.max(0, Math.min(w - 1, Math.floor(this.prodigal.x / TILE_SIZE)));
    const ty = Math.max(0, Math.min(h - 1, Math.floor(this.prodigal.y / TILE_SIZE)));
    return mask[ty * w + tx] === 0;
  }

  stepCommonTrapsAndSwitches(dt) {
    const playerBox = getWorldAABB(this.prodigal.x, this.prodigal.y, PLAYER_HITBOX);
    const chapter = getChapterNumber(this.stage);
    const w = this.mapData?.width || MAP_TILE_WIDTH;
    const h = this.mapData?.height || MAP_TILE_HEIGHT;

    for (const ent of this.entities) {
      if (ent.hidden) continue;

      // Permanent switch_plate -> gate_door
      if (ent.type === 'switch_plate' && ent.state === 'unpressed' && this.prodigal.z <= 2) {
        const swBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.switch_plate);
        if (aabbOverlap(playerBox, swBox)) {
          ent.state = 'pressed';
          ent.anim = 'pressed';
          const gate = this.entities.find(
            (g) => g.type === 'gate_door' && g.id === ent.targetGateId
          );
          if (gate) {
            gate.state = 'open';
            gate.anim = 'open';
          }
          this.emitFx(FX_EVENTS.SWITCH_OPEN, {
            switchId: ent.id,
            gateId: gate?.id,
            x: gate?.x ?? ent.x,
            y: gate?.y ?? ent.y,
          });
          const swLine = SWITCH_OPEN_LINES[chapter];
          if (swLine) {
            this.emitNarrative(swLine.eventKey, swLine.speaker, swLine.text, swLine.durationMs, {
              x: ent.x,
              y: ent.y,
            });
          }
        }
        continue;
      }

      // Gimmick #6: timed_switch -> timed_gate (7.5s open, anti-trap safe)
      if (ent.type === 'timed_switch' && this.prodigal.z <= 2) {
        const swBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.timed_switch);
        if (aabbOverlap(playerBox, swBox)) {
          const gate = this.entities.find(
            (g) => g.type === 'timed_gate' && g.id === ent.targetGateId
          );
          if (gate && !gate.latched) {
            const wasClosed = gate.state === 'closed';
            const shouldRefresh = wasClosed || gate.timerSec < gate.openSec - 0.5;
            if (shouldRefresh) {
              ent.state = 'ticking';
              ent.anim = 'ticking';
              gate.state = 'open';
              gate.anim = 'open';
              gate._lastObservedState = 'open';
              gate.timerSec = gate.openSec;
              gate.timerRatio = 100;
              if (wasClosed) {
                this.emitFx(FX_EVENTS.TIMED_SWITCH_OPEN, {
                  switchId: ent.id,
                  gateId: gate.id,
                  openSec: gate.openSec,
                  x: gate.x,
                  y: gate.y,
                });
                this.emitNarrative(
                  'timed_switch_open',
                  'SYSTEM',
                  '7.5초 동안 문이 열립니다!\n닫히기 전에 통과하세요!',
                  2000,
                  { x: ent.x, y: ent.y }
                );
              }
            }
          }
        }
        continue;
      }

      if (ent.type === 'timed_gate') {
        if (ent.state !== 'open') {
          ent._lastObservedState = ent.state;
          continue;
        }
        if (ent.latched) {
          ent._lastObservedState = 'open';
          continue;
        }
        if (ent._lastObservedState !== 'open') {
          ent._lastObservedState = 'open';
          if (ent.timerSec <= 0) {
            ent.timerSec = ent.openSec;
            ent.timerRatio = 100;
          }
        }
        const gBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.timed_gate);
        const overlappingDoorway = aabbOverlap(playerBox, gBox);
        const beyond = !overlappingDoorway && this.isBeyondTimedGate(ent);
        const distFromGate = Math.hypot(this.prodigal.x - ent.x, this.prodigal.y - ent.y);
        if (beyond && distFromGate >= 24) {
          ent.latched = true;
          ent.timerSec = ent.openSec;
          ent.timerRatio = 100;
          continue;
        }

        ent.timerSec -= dt;
        ent.timerRatio = Math.max(0, Math.min(100, Math.round((ent.timerSec / ent.openSec) * 100)));

        if (ent.timerSec <= 0) {
          if (beyond) {
            ent.latched = true;
            ent.timerSec = ent.openSec;
            ent.timerRatio = 100;
            continue;
          }

          ent.state = 'closed';
          ent.anim = 'closed';
          ent._lastObservedState = 'closed';
          ent.timerSec = 0;
          ent.timerRatio = 0;

          if (overlappingDoorway || !this.canOccupy(this.prodigal.x, this.prodigal.y)) {
            // Push player cleanly outside closing gate to approach side (zero wedging!)
            const mask = this.beyondTimedGateMasks.get(ent.id);
            const offsets = [
              [0, 18], [0, -18], [0, 24], [0, -24], [0, 32], [0, -32],
              [18, 0], [-18, 0], [24, 0], [-24, 0], [18, 18], [-18, 18], [18, -18], [-18, -18],
            ];
            let pushed = false;
            for (const requireApproach of [true, false]) {
              for (const [ox, oy] of offsets) {
                for (const baseX of [this.prodigal.x, ent.x]) {
                  const candX = baseX + ox;
                  const candY = ent.y + oy;
                  const tx = Math.max(0, Math.min(w - 1, Math.floor(candX / TILE_SIZE)));
                  const ty = Math.max(0, Math.min(h - 1, Math.floor(candY / TILE_SIZE)));
                  const onApproachSide = !mask || mask[ty * w + tx] === 1;
                  if (requireApproach && !onApproachSide) continue;
                  if (this.canOccupy(candX, candY)) {
                    this.prodigal.x = candX;
                    this.prodigal.y = candY;
                    pushed = true;
                    break;
                  }
                }
                if (pushed) break;
              }
              if (pushed) break;
            }
          }

          for (const sw of this.entities) {
            if (sw.type === 'timed_switch' && sw.targetGateId === ent.id) {
              sw.state = 'unpressed';
              sw.anim = 'unpressed';
            }
          }
          this.emitFx(FX_EVENTS.TIMED_GATE_CLOSE, { gateId: ent.id, x: ent.x, y: ent.y });
          this.emitNarrative(
            'timed_gate_close',
            'SYSTEM',
            '시간이 다해 문이 닫혔어!\n스위치를 다시 밟아 여세요!',
            1600,
            { x: ent.x, y: ent.y }
          );
        }
        continue;
      }

      // Gimmick #10: rolling_barrel collision (ignored while airborne z > 0)
      if (ent.type === 'rolling_barrel' && this.prodigal.z <= 0 && this.prodigal.invuln <= 0) {
        const bBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.rolling_barrel);
        if (aabbOverlap(playerBox, bBox)) {
          const away = unitVectorAway(this.prodigal.x, this.prodigal.y, ent.x, ent.y, 1, 0);
          this.moveProdigalSubstepped(
            away.x * STAGE_CONFIG.GIMMICKS.BARREL_KNOCKBACK_PX,
            away.y * STAGE_CONFIG.GIMMICKS.BARREL_KNOCKBACK_PX
          );
          this.prodigal.staggerSec = STAGE_CONFIG.GIMMICKS.BARREL_STAGGER_SEC;
          this.prodigal.invuln = PHYSICS.IFRAME_SEC;
          this.prodigal.sliding = false;
          this.totalHazardHits += 1;

          if (chapter === 1) {
            const drain = calculateStage1DebtDrain(this.stats.temptationHits);
            this.stats.wealth -= drain;
            this.stats.temptationHits += 1;
            this.totalTemptations += 1;
          }

          this.emitFx(FX_EVENTS.BARREL_HIT, { x: ent.x, y: ent.y, variant: ent.variant });
          this.emitNarrative(
            chapter === 1 ? 's1_barrel_hit' : 's3_boulder_hit',
            'PRODIGAL',
            chapter === 1
              ? '으악! 포도주 통에 치였어!\n통로 옆으로 피하자!'
              : '으악! 바위에 부딪혔어!\n옆길로 숨어서 가자!',
            1800,
            { x: this.prodigal.x, y: this.prodigal.y }
          );
          continue;
        }
      }

      // Crumble tile (ignored while airborne z > 0)
      if (ent.type === 'crumble_tile' && this.prodigal.z <= 0) {
        const cBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.crumble_tile);
        if (!aabbOverlap(playerBox, cBox)) continue;

        if (ent.state === 'intact') {
          ent.state = 'shaking';
          ent.anim = 'shaking';
          ent.timerSec = STAGE_CONFIG.GIMMICKS.CRUMBLE_SHAKE_SEC;
        } else if (ent.state === 'open_pit' && this.prodigal.invuln <= 0) {
          this.totalHazardHits += 1;
          if (chapter === 4) {
            ent.state = 'intact';
            ent.anim = 'intact';
            ent.timerSec = 0;
            this.prodigal.staggerSec = 0.45;
            this.prodigal.invuln = PHYSICS.IFRAME_SEC;
            this.emitNarrative(
              's4_crumble_stagger',
              'PRODIGAL',
              '돌다리가 부서져 휘청거렸어!\n다시 발을 딛고 나아가자!',
              1800,
              { x: this.prodigal.x, y: this.prodigal.y }
            );
          } else {
            this.resetToCheckpoint('crumble');
            return true;
          }
        }
      }
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // Chapter 1..4 Specific Rules & Climaxes
  // -------------------------------------------------------------------------

  addStage4Guilt(amount) {
    this.stats.guilt = Math.min(
      STAGE_CONFIG.STAGE_4.MAX_GUILT,
      Math.max(0, (this.stats.guilt || 0) + amount)
    );
    this.stats.speedMul =
      Math.round(calculateStage4GuiltSpeedMultiplier(this.stats.guilt) * 100) / 100;

    if (this.stats.guilt >= STAGE_CONFIG.STAGE_4.MAX_GUILT && this.guiltKneelSec <= 0) {
      this.guiltKneelSec = STAGE_CONFIG.STAGE_4.GUILT_KNEEL_SEC;
      this.pendingRisingEdgeTaps = 0;
      this.prodigal.stunned = true;
      this.prodigal.vx = 0;
      this.prodigal.vy = 0;
      this.prodigal.anim = 'idle';
      this.emitFx(FX_EVENTS.GUILT_OVERWHELM, { x: this.prodigal.x, y: this.prodigal.y });
      this.emitNarrative(
        's4_guilt_kneel',
        'PRODIGAL',
        '죄책감에 주저앉았어!\n화살표를 연타해 일으켜 줘!',
        1700,
        { x: this.prodigal.x, y: this.prodigal.y }
      );
    }
  }

  stepStageRules(dt) {
    const playerBox = getWorldAABB(this.prodigal.x, this.prodigal.y, PLAYER_HITBOX);
    const chapter = getChapterNumber(this.stage);

    // -----------------------------------------------------------------------
    // CHAPTER 1 (STAGE_1_1 & STAGE_1_2)
    // -----------------------------------------------------------------------
    if (chapter === 1) {
      const stage1Hazards = new Set([
        'false_friend',
        'temptress',
        'party_dancer',
        'wine_table',
        'feast_cart',
        'luxury_chest',
        'bouncer_guard',
      ]);

      for (const ent of this.entities) {
        if (ent.hidden || !stage1Hazards.has(ent.type)) continue;
        if (ent.type === 'luxury_chest' && ent.state === 'opened') continue;
        if (ent.type === 'false_friend' && (ent.leechCooldownSec || 0) > 0) continue;
        if (ent.type === 'bouncer_guard' && this.prodigal.hidden) continue;

        const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES[ent.type]);
        if (aabbOverlap(playerBox, entBox) && this.prodigal.invuln <= 0) {
          const drain = calculateStage1DebtDrain(this.stats.temptationHits);
          this.stats.wealth -= drain;
          this.stats.temptationHits += 1;
          this.totalTemptations += 1;
          if (ent.hitCountedForAlert) {
            ent.hitCountedForAlert = false;
          } else {
            this.totalHazardHits += 1;
          }
          this.prodigal.invuln = PHYSICS.IFRAME_SEC;

          if (ent.type === 'bouncer_guard') {
            const away = unitVectorAway(this.prodigal.x, this.prodigal.y, ent.x, ent.y);
            this.moveProdigalSubstepped(away.x * 36, away.y * 36);
            ent.alertedSec = 0;
            this.emitFx(FX_EVENTS.DEBT_HIT, { amount: drain, wealth: this.stats.wealth, x: ent.x, y: ent.y });
          } else if (ent.type === 'luxury_chest') {
            ent.state = 'opened';
            ent.anim = 'opened';
            this.emitFx(FX_EVENTS.DEBT_HIT, { amount: drain, wealth: this.stats.wealth, x: ent.x, y: ent.y });
            this.emitNarrative(
              's1_chest_trap',
              'PRODIGAL',
              '보물상자인 줄 알았는데\n어마어마한 청구서였어!',
              1800,
              { x: this.prodigal.x, y: this.prodigal.y }
            );
          } else if (ent.type === 'false_friend') {
            ent.leechCooldownSec = STAGE_CONFIG.STAGE_1.LEECH_COOLDOWN_SEC;
            this.leechHitCount += 1;
            const odd = this.leechHitCount % 2 === 1;
            this.emitFx(FX_EVENTS.COIN_LEECH, { amount: drain, wealth: this.stats.wealth, x: ent.x, y: ent.y });
            this.emitNarrative(
              odd ? 's1_leech_1' : 's1_leech_2',
              'FALSE_FRIEND',
              odd
                ? '역시 통 큰 내 친구!\n오늘 술값은 네가 내는 거지?'
                : '우와, 지갑 두둑한 것 봐!\n오늘 파티 비용도 부탁해~!',
              1900,
              { x: ent.x, y: ent.y }
            );
          } else if (ent.type === 'wine_table' || ent.type === 'feast_cart') {
            this.emitFx(FX_EVENTS.DEBT_HIT, { amount: drain, wealth: this.stats.wealth, x: ent.x, y: ent.y });
            this.emitNarrative(
              's1_table_hit',
              'PRODIGAL',
              '최고급 포도주와 만찬이다!\n잠깐, 계산서가 왜 이래?!',
              1800,
              { x: this.prodigal.x, y: this.prodigal.y }
            );
          } else {
            this.temptressHitCount += 1;
            const odd = this.temptressHitCount % 2 === 1;
            this.emitFx(FX_EVENTS.DEBT_HIT, { amount: drain, wealth: this.stats.wealth, x: ent.x, y: ent.y });
            this.emitNarrative(
              odd ? 's1_temptress_1' : 's1_temptress_2',
              'TEMPTRESS',
              odd
                ? '오늘 밤 주인공은 당신이에요!\n신나게 쓰고 즐겨 봐요!'
                : '아끼면 뭐 해요?\n지금 마음껏 누려야죠!',
              1900,
              { x: ent.x, y: ent.y }
            );
          }

          if (!this.wealthHalfWarned && this.stats.wealth <= 50_000_000 && this.stats.wealth > 15_000_000) {
            this.wealthHalfWarned = true;
            this.scheduleNarrative(
              1.1,
              's1_wealth_half',
              'PRODIGAL',
              '지갑이 절반이나 줄었네…\n그래도 아직 괜찮을 거야!',
              2000,
              () => ({ x: this.prodigal.x, y: this.prodigal.y })
            );
          } else if (!this.wealthLowWarned && this.stats.wealth <= 15_000_000) {
            this.wealthLowWarned = true;
            this.scheduleNarrative(
              1.1,
              's1_wealth_low',
              'PRODIGAL',
              '돈이 바닥나고 있어!\n멈춰야 하는데 발이 안 서!',
              2000,
              () => ({ x: this.prodigal.x, y: this.prodigal.y })
            );
          }
          break;
        }
      }

      if (this.stage === 'STAGE_1_1') {
        if (Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y) <= this.goal.radius) {
          this.stagesClearedSet.add('STAGE_1_1');
          this.enterStage('STAGE_1_2');
        }
        return;
      }

      const throne = this.entities.find((e) => e.type === 'throne');
      const distThrone = throne
        ? Math.hypot(this.prodigal.x - throne.x, this.prodigal.y - throne.y)
        : Infinity;
      const distGoal = Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y);

      if (
        this.prodigal.y <= 140 &&
        (distThrone <= STAGE_CONFIG.STAGE_1.CLIMAX_TRIGGER_DIST || distGoal <= 24)
      ) {
        this.stagesClearedSet.add('STAGE_1_2');
        this.startStage1BankruptcyClimax();
      }
      return;
    }

    // -----------------------------------------------------------------------
    // CHAPTER 2 (STAGE_2_1 & STAGE_2_2)
    // -----------------------------------------------------------------------
    if (chapter === 2) {
      for (const ent of this.entities) {
        if (ent.hidden) continue;
        const hb = ENTITY_HITBOXES[ent.type];
        if (!hb) continue;

        const entBox = getWorldAABB(ent.x, ent.y, hb);
        const overlaps = aabbOverlap(playerBox, entBox);

        if (ent.type === 'carob_pod' && ent.requireExit) {
          if (!overlaps) ent.requireExit = false;
          continue;
        }
        if (!overlaps) continue;

        if (ent.type === 'carob_pod' && this.prodigal.z <= 0) {
          ent.hidden = true;
          ent.respawnTimer = STAGE_CONFIG.STAGE_2.CAROB_RESPAWN_SEC;
          this.stats.hunger = Math.min(
            STAGE_CONFIG.STAGE_2.MAX_HUNGER,
            this.stats.hunger + STAGE_CONFIG.STAGE_2.CAROB_RESTORE
          );
          this.stats.speedMul =
            Math.round(calculateStage2SpeedMultiplier(this.stats.hunger) * 100) / 100;
          this.carobsEaten += 1;

          const line = CAROB_LINES[this.carobLineIdx % CAROB_LINES.length];
          this.carobLineIdx += 1;
          this.emitFx(FX_EVENTS.CAROB_EAT, { x: ent.x, y: ent.y, hunger: this.stats.hunger });
          this.emitNarrative(line.eventKey, 'PRODIGAL', line.text, line.durationMs, {
            x: this.prodigal.x,
            y: this.prodigal.y,
          });
        } else if (ent.type === 'pig' && this.prodigal.z <= 0 && this.prodigal.invuln <= 0 && !this.pigLaunchState) {
          const dir = unitVectorAway(this.prodigal.x, this.prodigal.y, ent.x, ent.y);
          this.pigLaunchState = {
            elapsedSec: 0,
            durationSec: STAGE_CONFIG.STAGE_2.PIG_LAUNCH_DURATION_SEC,
            dirX: dir.x,
            dirY: dir.y,
            totalDistPx: STAGE_CONFIG.STAGE_2.PIG_LAUNCH_DIST_PX,
            movedDistPx: 0,
          };
          this.stats.hunger = Math.max(
            0,
            this.stats.hunger - STAGE_CONFIG.STAGE_2.PIG_LAUNCH_HUNGER_PENALTY
          );
          this.stats.speedMul =
            Math.round(calculateStage2SpeedMultiplier(this.stats.hunger) * 100) / 100;
          this.prodigal.stunned = true;
          this.prodigal.sliding = false;
          this.prodigal.invuln = STAGE_CONFIG.STAGE_2.PIG_LAUNCH_DURATION_SEC + PHYSICS.IFRAME_SEC;
          this.totalHazardHits += 1;

          // Pause pursuer_creditors for 0.85s so pig launch never combo-chains into unfair catch
          for (const pc of this.entities) {
            if (pc.type === 'pursuer_creditor') {
              pc.pauseSec = STAGE_CONFIG.STAGE_2.PURSUER_PIG_HIT_PAUSE_SEC;
            }
          }

          this.emitFx(FX_EVENTS.PIG_LAUNCH, {
            x: this.prodigal.x,
            y: this.prodigal.y,
            dirX: dir.x,
            dirY: dir.y,
          });
          this.emitNarrative(
            's2_pig_launch',
            'PRODIGAL',
            '으악! 돼지한테 받혔어!\n얼른 열매를 먹자!',
            1600,
            { x: this.prodigal.x, y: this.prodigal.y }
          );
          break;
        } else if (
          (ent.type === 'creditor' || ent.type === 'pursuer_creditor') &&
          !this.prodigal.hidden &&
          this.prodigal.z <= 0 &&
          this.prodigal.invuln <= 0
        ) {
          if (ent.hitCountedForAlert) {
            ent.hitCountedForAlert = false;
          } else {
            this.totalHazardHits += 1;
          }
          ent.alertedSec = 0;
          this.resetToCheckpoint('caught');
          return;
        }
      }

      if (this.stats.hunger <= 0) {
        this.starvationTimer += dt;
        if (this.starvationTimer >= STAGE_CONFIG.STAGE_2.STARVATION_GRACE_SEC) {
          this.totalHazardHits += 1;
          this.resetToCheckpoint('starved');
          return;
        }
      } else {
        this.starvationTimer = 0;
      }

      if (this.stage === 'STAGE_2_1') {
        if (Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y) <= this.goal.radius) {
          this.stagesClearedSet.add('STAGE_2_1');
          this.enterStage('STAGE_2_2');
        }
        return;
      }

      const fatherWave = this.entities.find((e) => e.type === 'father' && !e.hidden);
      const distFather = fatherWave
        ? Math.hypot(this.prodigal.x - fatherWave.x, this.prodigal.y - fatherWave.y)
        : Infinity;
      const distGoal = Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y);
      const shouldTriggerMirage = fatherWave
        ? distFather <= STAGE_CONFIG.STAGE_2.MIRAGE_FATHER_TRIGGER_DIST
        : distGoal <= 18;

      if (shouldTriggerMirage) {
        this.startStage2MirageClimax();
      }
      return;
    }

    // -----------------------------------------------------------------------
    // CHAPTER 3 (STAGE_3_1 & STAGE_3_2)
    // -----------------------------------------------------------------------
    if (chapter === 3) {
      // Airborne immunity: while z > 0 (WHIRLWIND_TELEPORT), ignore ALL ground hazards & mirages!
      if (this.prodigal.z <= 0 && !this.whirlwindLiftState) {
        for (const ent of this.entities) {
          if (ent.hidden) continue;

          if (MIRAGE_TYPES.has(ent.type) && ent.state !== 'dissolving') {
            const dist = Math.hypot(this.prodigal.x - ent.x, this.prodigal.y - ent.y);
            if (dist <= STAGE_CONFIG.STAGE_3.MIRAGE_DISSOLVE_RADIUS) {
              ent.state = 'dissolving';
              ent.anim = 'dissolving';
              ent.dissolveTimer = 0.65;
              this.mirageSlowSec = STAGE_CONFIG.STAGE_3.MIRAGE_SLOW_SEC;
              this.stats.speedMul = STAGE_CONFIG.STAGE_3.MIRAGE_SLOW_FACTOR;

              const mLine = MIRAGE_LINES[ent.type] || MIRAGE_LINES.mirage_house;
              this.emitFx(FX_EVENTS.MIRAGE_FADE, { id: ent.id, x: ent.x, y: ent.y });
              this.emitNarrative(mLine.eventKey, 'PRODIGAL', mLine.text, mLine.durationMs, {
                x: this.prodigal.x,
                y: this.prodigal.y,
              });
            }
            continue;
          }

          if (ent.type === 'sand_whirlwind' && ent.state === 'active' && this.prodigal.invuln <= 0) {
            const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.sand_whirlwind);
            if (aabbOverlap(playerBox, entBox)) {
              const dropTarget = this.pickSafeWhirlwindDropZone();
              const fromX = this.prodigal.x;
              const fromY = this.prodigal.y;
              this.whirlwindLiftState = {
                elapsedSec: 0,
                durationSec: STAGE_CONFIG.STAGE_3.WHIRLWIND_TELEPORT_SEC,
                startX: fromX,
                startY: fromY,
                targetX: dropTarget.x,
                targetY: dropTarget.y,
              };
              this.prodigal.stunned = true;
              this.prodigal.sliding = false;
              this.prodigal.z = 1;
              this.totalHazardHits += 1;

              this.emitFx(FX_EVENTS.WHIRLWIND_TELEPORT, {
                id: ent.id,
                fromX,
                fromY,
                toX: dropTarget.x,
                toY: dropTarget.y,
              });
              this.emitNarrative(
                's3_whirlwind_lift',
                'PRODIGAL',
                '으아아악! 모래 회오리에\n휩쓸려 날아갔다!!',
                2200,
                { x: fromX, y: fromY }
              );
              break;
            }
            continue;
          }

          if ((ent.type === 'cactus' || ent.type === 'dust_devil') && this.prodigal.invuln <= 0) {
            const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES[ent.type]);
            if (aabbOverlap(playerBox, entBox)) {
              const dir = unitVectorAway(this.prodigal.x, this.prodigal.y, ent.x, ent.y);
              const kb = STAGE_CONFIG.STAGE_3.CACTUS_KNOCKBACK_PX;
              this.moveProdigalSubstepped(dir.x * kb, dir.y * kb);
              this.prodigal.staggerSec = STAGE_CONFIG.STAGE_3.CACTUS_STAGGER_SEC;
              this.prodigal.invuln = PHYSICS.IFRAME_SEC;
              this.totalHazardHits += 1;

              this.emitFx(FX_EVENTS.CACTUS_BOUNCE, { x: ent.x, y: ent.y });
              this.emitNarrative(
                's3_cactus_hit',
                'PRODIGAL',
                '아야! 가시에 찔렸어!\n길 한가운데로 가자!',
                1500,
                { x: this.prodigal.x, y: this.prodigal.y }
              );
              break;
            }
          }
        }
      }

      if (this.prodigal.z > 0 || this.whirlwindLiftState) return;

      if (this.stage === 'STAGE_3_1') {
        if (Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y) <= this.goal.radius) {
          this.stagesClearedSet.add('STAGE_3_1');
          this.enterStage('STAGE_3_2');
        }
        return;
      }

      if (
        Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y) <=
        STAGE_CONFIG.STAGE_3.REPENTANCE_TRIGGER_DIST
      ) {
        this.enterStage3RepentancePrompt();
      }
      return;
    }

    // -----------------------------------------------------------------------
    // CHAPTER 4 (STAGE_4_1 & STAGE_4_2)
    // -----------------------------------------------------------------------
    if (chapter === 4) {
      // 1) memory_lantern purification (-50 guilt & 104px shadow repel)
      for (const ent of this.entities) {
        if (ent.hidden || ent.type !== 'memory_lantern' || ent.state !== 'unlit') continue;
        const lBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.memory_lantern);
        if (aabbOverlap(playerBox, lBox)) {
          ent.state = 'lit';
          ent.anim = 'lit';
          this.stats.guilt = Math.max(
            0,
            (this.stats.guilt || 0) - STAGE_CONFIG.STAGE_4.LANTERN_CLEANSE_AMOUNT
          );
          this.stats.speedMul =
            Math.round(calculateStage4GuiltSpeedMultiplier(this.stats.guilt) * 100) / 100;
          if (this.guiltKneelSec > 0) {
            this.guiltKneelSec = 0;
            this.prodigal.stunned = false;
          }

          // Repel nearby accuser_shadows outside 104px radius
          for (const sh of this.entities) {
            if (sh.hidden || sh.type !== 'accuser_shadow') continue;
            const d = Math.hypot(sh.x - ent.x, sh.y - ent.y);
            if (d < STAGE_CONFIG.STAGE_4.LANTERN_REPEL_RADIUS_PX) {
              const away = unitVectorAway(sh.x, sh.y, ent.x, ent.y, 0, 1);
              const push = STAGE_CONFIG.STAGE_4.LANTERN_REPEL_RADIUS_PX - d;
              this.moveEntityWithSlide(sh, away.x * push, away.y * push);
              sh.hitCooldownSec = 1.5;
            }
          }

          this.emitFx(FX_EVENTS.LANTERN_PURIFY, {
            id: ent.id,
            x: ent.x,
            y: ent.y,
            guilt: this.stats.guilt,
          });
          this.emitNarrative(
            's4_lantern_lit',
            'PRODIGAL',
            '아버지가 켜 두신 사랑의 등불!\n어두운 마음이 환하게 씻겨!',
            2100,
            { x: ent.x, y: ent.y }
          );
        }
      }

      // 2) guilt_echo & accuser_shadow hits (guarded by invuln, guiltImmuneSec, & guiltKneelSec)
      const guiltProtected =
        this.prodigal.invuln > 0 || this.guiltImmuneSec > 0 || this.guiltKneelSec > 0;

      if (!guiltProtected) {
        for (const ent of this.entities) {
          if (ent.hidden) continue;

          if (
            ent.type === 'guilt_echo' &&
            ent.state !== 'demand_dissolve' &&
            ent.state !== 'squander_dissolve'
          ) {
            const eBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.guilt_echo);
            if (aabbOverlap(playerBox, eBox)) {
              ent.state = ent.variant === 'squander' ? 'squander_dissolve' : 'demand_dissolve';
              ent.anim = ent.state;
              ent.dissolveTimer = 0.65;
              this.totalHazardHits += 1;
              this.prodigal.invuln = PHYSICS.IFRAME_SEC;
              this.addStage4Guilt(STAGE_CONFIG.STAGE_4.GUILT_PER_HIT);

              this.emitFx(FX_EVENTS.GUILT_ECHO_HIT, {
                id: ent.id,
                variant: ent.variant,
                x: ent.x,
                y: ent.y,
                guilt: this.stats.guilt,
              });
              this.emitNarrative(
                ent.variant === 'squander' ? 's4_guilt_echo_2' : 's4_guilt_echo_1',
                'ACCUSER',
                ent.variant === 'squander'
                  ? '흥청망청 돈을 뿌리던\n그 밤을 잊었느냐!'
                  : '유산을 당장 내놓으라던\n네 목소리를 기억하느냐!',
                2000,
                { x: ent.x, y: ent.y }
              );
              break;
            }
          }

          if (ent.type === 'accuser_shadow' && !this.shadowSlideState) {
            const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.accuser_shadow);
            if (aabbOverlap(playerBox, entBox)) {
              this.shadowHits += 1;
              this.totalHazardHits += 1;
              const dir = unitVectorAway(this.prodigal.x, this.prodigal.y, ent.x, ent.y, 0, 1);
              this.shadowSlideState = {
                elapsedSec: 0,
                durationSec: STAGE_CONFIG.STAGE_4.SHADOW_SLIDE_SEC,
                dirX: dir.x,
                dirY: dir.y,
                totalDistPx: STAGE_CONFIG.STAGE_4.SHADOW_KNOCKBACK_PX,
                movedDistPx: 0,
              };
              this.stepShadowSlide(Math.min(dt, 1 / 60));
              this.prodigal.staggerSec = STAGE_CONFIG.STAGE_4.SHADOW_SLIDE_SEC;
              this.prodigal.invuln = STAGE_CONFIG.STAGE_4.SHADOW_INVULN_SEC;
              ent.hitCooldownSec = 1.0;

              this.addStage4Guilt(STAGE_CONFIG.STAGE_4.GUILT_PER_HIT);

              const line = SHADOW_LINES[this.shadowLineIdx % SHADOW_LINES.length];
              this.shadowLineIdx += 1;
              this.emitFx(FX_EVENTS.SHADOW_HIT, {
                x: ent.x,
                y: ent.y,
                tagIdx: ent.tagIdx,
                guilt: this.stats.guilt,
              });
              this.emitNarrative(line.eventKey, 'ACCUSER', line.text, line.durationMs, {
                x: ent.x,
                y: ent.y,
              });
              break;
            }
          }
        }
      }

      if (this.stage === 'STAGE_4_1') {
        if (Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y) <= this.goal.radius) {
          this.stagesClearedSet.add('STAGE_4_1');
          this.enterStage('STAGE_4_2');
        }
        return;
      }

      const distGoal = Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y);
      if (
        this.prodigal.y <= 260 &&
        Math.abs(this.prodigal.x - this.goal.x) <= 88 &&
        (distGoal <= 48 ||
          (this.prodigal.y <= 248 && distGoal <= STAGE_CONFIG.STAGE_4.CLIMAX_TRIGGER_DIST))
      ) {
        this.stagesClearedSet.add('STAGE_4_2');
        this.startStage4Encirclement();
      }
    }
  }

  // -------------------------------------------------------------------------
  // Checkpoint Reset
  // -------------------------------------------------------------------------

  resetToCheckpoint(reason) {
    const chapter = getChapterNumber(this.stage);
    this.stageRetries += 1;

    this.pigLaunchState = null;
    this.shadowSlideState = null;
    this.whirlwindLiftState = null;
    this.prodigal.x = this.activeCheckpoint.x;
    this.prodigal.y = this.activeCheckpoint.y;
    this.prodigal.z = 0;
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.stunned = false;
    this.prodigal.staggerSec = 0;
    this.prodigal.sliding = false;
    this.prodigal.hidden = false;
    this.prodigal.anim = 'idle';
    this.prodigal.invuln =
      chapter === 2
        ? STAGE_CONFIG.STAGE_2.RESPAWN_INVULN_SEC
        : PHYSICS.RESPAWN_INVULN_SEC;
    this.slipDir = { x: 0, y: 0 };
    this.wasInSlippery = false;
    this.mirageSlowSec = 0;

    this.entities = this.entities.filter((e) => !e.isAmbushSpawn);

    for (const ent of this.entities) {
      if (ent.type === 'crumble_tile') {
        ent.state = 'intact';
        ent.anim = 'intact';
        ent.timerSec = 0;
      } else if (ent.type === 'trap_ambush' && ent.state === 'telegraph') {
        ent.state = 'armed';
        ent.anim = 'armed';
        ent.timerSec = 0;
      } else if (ent.hasVisionCone) {
        ent.alertedSec = 0;
      }
    }

    if (chapter === 2) {
      this.stats.hunger = STAGE_CONFIG.STAGE_2.MAX_HUNGER;
      this.stats.speedMul = 1.0;
      this.stats.stageRetries = this.stageRetries;
      this.starvationTimer = 0;
      this.hungerLowWarned = false;
      this.breadcrumbs = [];
      this.pursuerAnchor = { ...this.activeCheckpoint };

      const disablePursuer =
        this.stageRetries >= STAGE_CONFIG.STAGE_2.MERCY_DISABLE_PURSUER_RETRIES;
      const mercySpeed = Math.max(
        26,
        STAGE_CONFIG.STAGE_2.PURSUER_SPEED -
          this.stageRetries * STAGE_CONFIG.STAGE_2.MERCY_PURSUER_SPEED_STEP
      );
      const mercyDelaySec =
        STAGE_CONFIG.STAGE_2.PURSUER_SPAWN_DELAY_SEC +
        this.stageRetries * STAGE_CONFIG.STAGE_2.MERCY_PURSUER_DELAY_STEP_SEC;

      for (const ent of this.entities) {
        if (ent.type === 'carob_pod') {
          ent.hidden = false;
          ent.respawnTimer = 0;
          ent.requireExit = false;
        } else if (ent.type === 'pursuer_creditor') {
          ent.hidden = true;
          ent.x = this.activeCheckpoint.x;
          ent.y = this.activeCheckpoint.y;
          if (disablePursuer) {
            ent.mercyDisabled = true;
            ent.pauseSec = Infinity;
            ent.spawnTimerSec = Infinity;
          } else {
            ent.mercyDisabled = false;
            ent.speed = mercySpeed;
            ent.spawnTimerSec = mercyDelaySec;
            ent.pauseSec = 0;
          }
        }
      }
    } else if (chapter === 3) {
      this.stats.speedMul = 1.0;
    }

    this.emitFx(FX_EVENTS.CHECKPOINT_RESET, {
      reason,
      stageRetries: this.stageRetries,
      x: this.prodigal.x,
      y: this.prodigal.y,
    });

    if (reason === 'crumble') {
      if (chapter === 1) {
        this.emitNarrative(
          's1_crumble_fall',
          'PRODIGAL',
          '앗! 발판이 무너졌어!\n이정표에서 다시 가자!',
          1900,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      } else if (chapter === 2) {
        this.emitNarrative(
          's2_crumble_fall',
          'PRODIGAL',
          '진흙 구덩이에 빠졌어!\n다시 기운 내서 가자!',
          1900,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      } else {
        this.emitNarrative(
          's3_crumble_fall',
          'PRODIGAL',
          '발밑 다리가 무너졌어!\n멈추지 말고 건너가자!',
          1900,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }
    } else if (reason === 'caught') {
      this.emitNarrative(
        's2_caught_reset',
        'CREDITOR',
        '잡았다! 다시 이정표부터 가라!',
        1900,
        { x: this.prodigal.x, y: this.prodigal.y }
      );
    } else if (reason === 'starved') {
      this.emitNarrative(
        's2_starved_reset',
        'PRODIGAL',
        '배가 고파 주저앉았어…\n기운을 채워 다시 가자!',
        1900,
        { x: this.prodigal.x, y: this.prodigal.y }
      );
    }
  }

  // -------------------------------------------------------------------------
  // Stage 1-2 9.5s 4-Beat Golden Throne Bankruptcy Climax
  // -------------------------------------------------------------------------

  startStage1BankruptcyClimax() {
    this.delayedNarratives = [];
    this.phase = 'BANKRUPTCY_CLIMAX';
    this.climaxBeat = 1;
    this.climaxElapsedSec = 0;
    this.climaxDrainTimer = 0;
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.sliding = false;
    this.prodigal.hidden = false;
    this.prodigal.anim = 'idle';
    this.prodigal.facing = 'down';

    const hallCenterX = 384;
    const hallCenterY = Math.min(134, Math.max(114, this.prodigal.y));
    const crowdTypes = [
      'false_friend', 'party_dancer', 'temptress', 'false_friend',
      'party_dancer', 'temptress', 'false_friend', 'party_dancer',
    ];
    crowdTypes.forEach((type, i) => {
      const angle = (Math.PI * 2 * i) / crowdTypes.length;
      let sx = hallCenterX + Math.cos(angle) * 38;
      let sy = hallCenterY + Math.sin(angle) * 20;
      if (!this.canEntityOccupy(sx, sy, type)) {
        sx = hallCenterX + Math.cos(angle) * 28;
        sy = hallCenterY + Math.sin(angle) * 14;
      }
      this.entities.push({
        id: `climax_crowd_${i}`,
        type,
        behavior: 'climax_crowd',
        angle,
        x: sx,
        y: sy,
        targetX: this.prodigal.x + Math.cos(angle) * 24,
        targetY: hallCenterY + Math.sin(angle) * 16,
        facing: Math.cos(angle) > 0 ? 'left' : 'right',
        anim: 'walk',
        hidden: false,
      });
    });

    const rawTeam = String(this.getTeamName() || this.getHostNickname() || '방장').trim();
    const cheerSubject = withSubjectParticle(rawTeam.slice(0, 10));
    this.emitNarrative(
      's1_climax_cheer',
      'FALSE_FRIEND',
      `오늘도 ${cheerSubject} 쏜다!!\n끝까지 마시고 부어라!!`,
      2600,
      { x: this.prodigal.x, y: this.prodigal.y - 16 }
    );
  }

  stepStage1Climax(dt) {
    const b1End = STAGE_CONFIG.STAGE_1.CLIMAX_BEAT1_CHEER_SEC;
    const b2End = b1End + STAGE_CONFIG.STAGE_1.CLIMAX_BEAT2_SCATTER_SEC;
    const b3End = b2End + STAGE_CONFIG.STAGE_1.CLIMAX_BEAT3_SPOTLIGHT_SEC;
    const b4End = b3End + STAGE_CONFIG.STAGE_1.CLIMAX_BEAT4_DROP_SEC;

    this.climaxElapsedSec += dt;
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;

    if (this.climaxElapsedSec < b1End) {
      this.climaxBeat = 1;
      for (const ent of this.entities) {
        if (ent.behavior === 'climax_crowd' && !ent.hidden) {
          ent.x += (ent.targetX - ent.x) * Math.min(1, 4.5 * dt);
          ent.y += (ent.targetY - ent.y) * Math.min(1, 4.5 * dt);
        }
      }

      this.climaxDrainTimer += dt;
      if (this.climaxDrainTimer >= 0.28) {
        this.climaxDrainTimer -= 0.28;
        const targetDebt = STAGE_CONFIG.STAGE_1.CLIMAX_TARGET_DEBT;
        const stepDrain = Math.max(14_000_000, Math.round(Math.abs(this.stats.wealth - targetDebt) * 0.36));
        this.stats.wealth = Math.min(this.stats.wealth - stepDrain, this.stats.wealth);
        if (this.climaxElapsedSec >= b1End - 0.35 && this.stats.wealth > targetDebt) {
          this.stats.wealth = targetDebt;
        }
        this.stats.temptationHits += 1;
        this.totalTemptations += 1;
        this.emitFx(FX_EVENTS.COIN_LEECH, {
          amount: stepDrain,
          wealth: this.stats.wealth,
          x: this.prodigal.x,
          y: this.prodigal.y - 10,
        });
      }
      return;
    }

    if (this.climaxElapsedSec < b2End) {
      if (this.climaxBeat < 2) {
        this.climaxBeat = 2;
        this.stats.wealth = Math.min(this.stats.wealth, STAGE_CONFIG.STAGE_1.CLIMAX_TARGET_DEBT);
        this.emitFx(FX_EVENTS.BANKRUPT, { wealth: this.stats.wealth });
        this.emitNarrative(
          's1_climax_betray',
          'FALSE_FRIEND',
          '뭐야, 빈털터리잖아?\n돈 없으면 당장 꺼져!',
          2300,
          { x: this.prodigal.x, y: this.prodigal.y - 16 }
        );
      }

      for (const ent of this.entities) {
        if (ent.hidden) continue;
        if (
          ent.type === 'false_friend' ||
          ent.type === 'party_dancer' ||
          ent.type === 'temptress' ||
          ent.type === 'bouncer_guard'
        ) {
          const dir = unitVectorAway(ent.x, ent.y, this.prodigal.x, this.prodigal.y, 1, 0);
          ent.x += dir.x * 185 * dt;
          ent.y += dir.y * 185 * dt;
          ent.facing = Math.abs(dir.x) >= Math.abs(dir.y) ? (dir.x >= 0 ? 'right' : 'left') : (dir.y >= 0 ? 'down' : 'up');
          ent.anim = 'walk';
          if (Math.hypot(ent.x - this.prodigal.x, ent.y - this.prodigal.y) > 220) {
            ent.hidden = true;
          }
        }
      }
      return;
    }

    if (this.climaxElapsedSec < b3End) {
      if (this.climaxBeat < 3) {
        this.climaxBeat = 3;
        for (const ent of this.entities) {
          if (
            ent.type !== 'throne' &&
            ent.type !== 'gate_door' &&
            ent.type !== 'timed_gate' &&
            ent.type !== 'switch_plate' &&
            ent.type !== 'timed_switch'
          ) {
            ent.hidden = true;
          }
        }
        this.prodigal.spriteKey = 'prodigal_ragged';
        this.prodigal.facing = 'down';
        this.prodigal.anim = 'idle';
        this.emitFx(FX_EVENTS.SPOTLIGHT_ISOLATE, { x: this.prodigal.x, y: this.prodigal.y });
        this.emitNarrative(
          's1_climax_alone',
          'PRODIGAL',
          '다 날렸는데 큰 흉년마저 왔어…\n아무도 날 도와주지 않는구나.',
          2500,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }
      return;
    }

    if (this.climaxElapsedSec < b4End) {
      if (this.climaxBeat < 4) {
        this.climaxBeat = 4;
        this.emitFx(FX_EVENTS.FLOOR_DROP, { x: this.prodigal.x, y: this.prodigal.y });
        this.emitNarrative(
          's1_climax_drop',
          'NARRATOR',
          '화려했던 거짓 무대가 무너지며\n진흙탕 돼지우리로 떨어집니다…',
          1600,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }
      const dropProgress = (this.climaxElapsedSec - b3End) / STAGE_CONFIG.STAGE_1.CLIMAX_BEAT4_DROP_SEC;
      this.prodigal.z = -Math.round(dropProgress * dropProgress * 120 * 10) / 10;
      this.prodigal.facing = TUMBLE_FACINGS[Math.floor(dropProgress * 10) % 4];
      return;
    }

    this.prodigal.z = 0;
    this.climaxBeat = 0;
    this.enterStage('STAGE_2_1');
  }

  // -------------------------------------------------------------------------
  // Stage 2-2 Waving Father + Mirage House Crumble Climax
  // -------------------------------------------------------------------------

  startStage2MirageClimax() {
    this.phase = 'STAGE2_MIRAGE_CLIMAX';
    this.phaseTimerSec = STAGE_CONFIG.STAGE_2.MIRAGE_CRUMBLE_LEAD_SEC;
    this.mirageDissolveStarted = false;
    this.stage2PromptSent = false;
    this.pigLaunchState = null;
    this.prodigal.z = 0;
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.sliding = false;
    this.prodigal.hidden = false;
    this.prodigal.stunned = false;
    this.prodigal.facing = 'up';
    this.prodigal.anim = 'idle';

    for (const ent of this.entities) {
      if (ent.type === 'pursuer_creditor' || ent.type === 'pig' || ent.type === 'creditor') {
        ent.hidden = true;
      } else if (ent.type === 'mirage_house') {
        ent.state = 'intact';
        ent.anim = 'intact';
      }
    }

    this.emitNarrative(
      's2_mirage_joy',
      'PRODIGAL',
      '아버지?! 저기 집 앞에서\n손을 흔들고 계셔!!',
      1800,
      { x: this.prodigal.x, y: this.prodigal.y }
    );
  }

  stepStage2MirageClimax(dt) {
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.anim = 'idle';

    if (!this.stage2PromptSent) {
      this.phaseTimerSec -= dt;
      if (!this.mirageDissolveStarted && this.phaseTimerSec <= 1.0) {
        this.mirageDissolveStarted = true;
        for (const ent of this.entities) {
          if (ent.type === 'mirage_house') {
            ent.state = 'dissolving';
            ent.anim = 'dissolving';
          }
        }
        this.emitFx(FX_EVENTS.MIRAGE_FADE, { x: 384, y: 88 });
      }
      if (this.phaseTimerSec <= 0) {
        this.stage2PromptSent = true;
        for (const ent of this.entities) {
          if (ent.type === 'mirage_house' || ent.type === 'father') {
            ent.hidden = true;
          }
        }
        this.prodigal.facing = 'down';
        this.emitFx(FX_EVENTS.MIRAGE_FADE, { x: 384, y: 100 });
        this.activePromptId = PROMPT_IDS.STAGE2_REPENT;
        this.confirmedSlots.clear();
        this.emitStage2RepentPrompt();
      }
    }
  }

  // -------------------------------------------------------------------------
  // Stage 3 Gentle Wind & Repentance Ridge
  // -------------------------------------------------------------------------

  stepStage3Wind(dt) {
    const period = STAGE_CONFIG.STAGE_3.SANDSTORM_PERIOD_SEC;
    const warnLead = STAGE_CONFIG.STAGE_3.SANDSTORM_WARN_SEC;

    this.windCycleElapsed += dt;
    const remaining = period - this.windCycleElapsed;

    if (remaining <= warnLead && remaining > 0) {
      this.stats.windWarnDir = WIND_VECTORS_8[this.nextWindIndex].id;
      this.stats.windWarnSec = Math.round(remaining * 10) / 10;
      if (!this.windWarnSent) {
        this.windWarnSent = true;
        this.emitNarrative(
          's3_wind_warn',
          'PRODIGAL',
          '바람 방향이 바뀐다!\n가시벽에 안 닿게 잡아 줘!',
          1200,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }
    } else if (this.windCycleElapsed >= period) {
      this.windCycleElapsed -= period;
      this.currentWindIndex = this.nextWindIndex;
      this.nextWindIndex = this.pickNextWindIndex(this.currentWindIndex);
      this.windWarnSent = false;
      this.stats.windDir = WIND_VECTORS_8[this.currentWindIndex].id;
      this.stats.windWarnDir = null;
      this.stats.windWarnSec = 0;
    } else {
      this.stats.windWarnDir = null;
      this.stats.windWarnSec = 0;
    }
  }

  enterStage3RepentancePrompt() {
    this.phase = 'REPENTANCE_PROMPT';
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.anim = 'idle';
    this.prodigal.facing = 'up';
    this.stats.windWarnDir = null;
    this.stats.windWarnSec = 0;
    this.activePromptId = PROMPT_IDS.STAGE3_REPENT;
    this.confirmedSlots.clear();
    this.emitStage3RepentPrompt();
  }

  // -------------------------------------------------------------------------
  // Stage 4-2 3-Act Redemption Climax (96 hordeShadows -> GRACE_PATH_CLEAVE -> DAWN_EMBRACE)
  // -------------------------------------------------------------------------

  spawnHordeBatch(startIdx, count, startRadiusX, startRadiusY, targetRadiusX, targetRadiusY) {
    const cx = this.prodigal.x;
    const cy = this.prodigal.y;
    for (let i = 0; i < count; i += 1) {
      const globalIdx = startIdx + i;
      const ringLayer = i % 3;
      const angle = (Math.PI * 2 * i) / count + startIdx * 0.19 + ringLayer * 0.08;
      const rx = targetRadiusX + ringLayer * 14;
      const ry = targetRadiusY + ringLayer * 12;
      const tx = Math.max(232, Math.min(536, cx + Math.cos(angle) * rx));
      const ty = Math.max(118, Math.min(358, cy + Math.sin(angle) * ry));
      this.hordeList.push({
        id: globalIdx,
        x: cx + Math.cos(angle) * startRadiusX,
        y: cy + Math.sin(angle) * startRadiusY,
        targetX: tx,
        targetY: ty,
        jitterSeed: globalIdx * 1.37,
        tagIdx: globalIdx % SHADOW_GUILT_TAGS.length,
        stateCode: 0,
      });
    }
  }

  startStage4Encirclement() {
    this.shadowSlideState = null;
    this.guiltKneelSec = 0;
    this.phase = 'ENCIRCLEMENT_STUN';
    this.encircleElapsedSec = 0;
    this.despairSent = false;
    this.hordeWavesSpawned = { wave2: false, wave3: false };
    this.hordeList = [];
    this.gracePath = null;
    this.dawnWaveProgress = undefined;
    this.prodigal.stunned = true;
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.anim = 'idle';
    this.prodigal.facing = 'down';
    this.stats.guilt = STAGE_CONFIG.STAGE_4.MAX_GUILT;

    // Hide off-screen corridor props/hazards during courtyard climax so all 96 climax shadows
    // travel compactly (< 2.0 KB total frame) alongside father & banquet_table!
    for (const ent of this.entities) {
      if (ent.type !== 'father' && ent.type !== 'banquet_table') {
        ent.hidden = true;
      }
    }

    const totalHorde = STAGE_CONFIG.STAGE_4.CLIMAX_HORDE_TOTAL; // 96
    const wave1 = Math.floor(totalHorde / 3); // 32
    this.spawnHordeBatch(0, wave1, 96, 82, 24, 20);

    this.emitNarrative(
      's4_horde_swarm',
      'ACCUSER',
      '사방이 다 네 죄악이다!\n절대 저 대문은 못 넘어!',
      3000,
      { x: this.prodigal.x, y: this.prodigal.y - 24 }
    );
  }

  getOrSpawnFatherEntity() {
    let father = this.entities.find((e) => e.type === 'father' && !e.hidden);
    if (!father) {
      father = {
        id: 'father_waiting',
        type: 'father',
        behavior: 'static',
        x: 384,
        y: 122,
        facing: 'down',
        anim: 'idle',
        hidden: false,
      };
      this.entities.push(father);
    }
    return father;
  }

  stepStage4Climax(dt) {
    const totalHorde = STAGE_CONFIG.STAGE_4.CLIMAX_HORDE_TOTAL; // 96
    const wave1 = Math.floor(totalHorde / 3); // 32
    const wave2 = Math.floor((totalHorde - wave1) / 2); // 32
    const wave3 = totalHorde - wave1 - wave2; // 32

    // 1. ENCIRCLEMENT_STUN: 3.2s 96-shadow blackout build + 2.6s despair hold (5.8s total)
    if (this.phase === 'ENCIRCLEMENT_STUN') {
      const swarmSec = STAGE_CONFIG.STAGE_4.HORDE_SWARM_BUILD_SEC;
      const totalStunSec = swarmSec + STAGE_CONFIG.STAGE_4.DESPAIR_HOLD_SEC;
      this.encircleElapsedSec += dt;

      if (!this.hordeWavesSpawned.wave2 && this.encircleElapsedSec >= 0.85) {
        this.hordeWavesSpawned.wave2 = true;
        this.spawnHordeBatch(wave1, wave2, 138, 114, 58, 48);
      }
      if (!this.hordeWavesSpawned.wave3 && this.encircleElapsedSec >= 1.70) {
        this.hordeWavesSpawned.wave3 = true;
        this.spawnHordeBatch(wave1 + wave2, wave3, 174, 144, 98, 82);
      }

      for (const hs of this.hordeList) {
        const jx = Math.sin(this.elapsedSec * 9 + hs.jitterSeed) * 1.6;
        const jy = Math.cos(this.elapsedSec * 8 + hs.jitterSeed) * 1.4;
        hs.x += (hs.targetX + jx - hs.x) * Math.min(1, 5.2 * dt);
        hs.y += (hs.targetY + jy - hs.y) * Math.min(1, 5.2 * dt);
      }

      if (!this.despairSent && this.encircleElapsedSec >= swarmSec) {
        this.despairSent = true;
        this.emitNarrative(
          's4_despair_hold',
          'PRODIGAL',
          '맞아… 내 힘으로는\n도저히 들어갈 수 없어…',
          2600,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }

      if (this.encircleElapsedSec >= totalStunSec) {
        this.phase = 'FATHER_RESCUE';
        this.fatherRescueElapsedSec = 0;
        this.fatherImpactSent = false;
        this.dawnEmbraceSent = false;
        this.dawnWaveProgress = undefined;
        this.shockwaves = [];

        const father = this.getOrSpawnFatherEntity();
        this.fatherSprintOrigin = { x: father.x, y: father.y };
        father.facing = 'down';
        father.anim = 'walk';

        this.gracePath = {
          topX: Math.round(father.x),
          topY: Math.round(father.y),
          bottomX: Math.round(this.prodigal.x),
          bottomY: Math.round(father.y + 8),
          width: STAGE_CONFIG.STAGE_4.GRACE_PATH_WIDTH_PX,
          progress: 0.05,
        };

        this.emitFx(FX_EVENTS.GATE_LIGHT_BURST, { x: father.x, y: father.y });
        this.emitFx(FX_EVENTS.GRACE_PATH_CLEAVE, {
          topX: father.x,
          topY: father.y,
          bottomX: this.prodigal.x,
          bottomY: this.prodigal.y + 8,
          width: STAGE_CONFIG.STAGE_4.GRACE_PATH_WIDTH_PX,
        });
        this.emitNarrative(
          's4_father_sprint',
          'FATHER',
          '내 아들아! 사랑하는 내 아들아!\n멀리서도 내가 너를 알아보았단다!',
          3000,
          { x: father.x, y: father.y }
        );
      }
      return;
    }

    // 2. FATHER_RESCUE: 3.0s GRACE_PATH_CLEAVE + barefoot sprint -> 0.4s freeze -> 3.7s DAWN_EMBRACE
    if (this.phase === 'FATHER_RESCUE') {
      const sprintSec = STAGE_CONFIG.STAGE_4.FATHER_SPRINT_SEC;
      const freezeEnd = sprintSec + STAGE_CONFIG.STAGE_4.IMPACT_FREEZE_SEC;
      const totalRescueSec = freezeEnd + STAGE_CONFIG.STAGE_4.DAWN_EMBRACE_SEC;

      this.fatherRescueElapsedSec += dt;
      const father = this.getOrSpawnFatherEntity();
      const embraceX = this.prodigal.x - 12;
      const embraceY = this.prodigal.y - 1;
      const pathWidth = STAGE_CONFIG.STAGE_4.GRACE_PATH_WIDTH_PX;
      const halfClear = pathWidth * 0.5 + 8;

      if (this.fatherRescueElapsedSec < sprintSec) {
        const u = Math.min(1, this.fatherRescueElapsedSec / sprintSec);
        const cleaveU = Math.min(1, this.fatherRescueElapsedSec / 0.65);
        const beamBottomY =
          this.fatherSprintOrigin.y + (this.prodigal.y + 8 - this.fatherSprintOrigin.y) * cleaveU;

        this.gracePath = {
          topX: Math.round(this.fatherSprintOrigin.x),
          topY: Math.round(this.fatherSprintOrigin.y),
          bottomX: Math.round(this.prodigal.x),
          bottomY: Math.round(beamBottomY),
          width: pathWidth,
          progress: Math.round(cleaveU * 100) / 100,
        };

        father.x = this.fatherSprintOrigin.x + (embraceX - this.fatherSprintOrigin.x) * u;
        father.y = this.fatherSprintOrigin.y + (embraceY - this.fatherSprintOrigin.y) * u;
        const dx = embraceX - this.fatherSprintOrigin.x;
        const dy = embraceY - this.fatherSprintOrigin.y;
        father.facing = Math.abs(dy) >= Math.abs(dx) ? (dy >= 0 ? 'down' : 'up') : (dx >= 0 ? 'right' : 'left');
        father.anim = 'walk';

        // Part the 96 shadows cleanly left & right outside the 56px vertical Golden Path!
        const centerPathX = (this.fatherSprintOrigin.x + this.prodigal.x) * 0.5;
        for (const hs of this.hordeList) {
          if (hs.y <= beamBottomY + 14 && Math.abs(hs.x - centerPathX) < halfClear) {
            const side = hs.x < centerPathX || (hs.x === centerPathX && hs.id % 2 === 0) ? -1 : 1;
            const targetPartX = centerPathX + side * (halfClear + (hs.id % 18));
            hs.x += (targetPartX - hs.x) * Math.min(1, 11 * dt);
            hs.targetX = targetPartX;
            hs.stateCode = 1;
          }
        }
        return;
      }

      // Embrace contact at t = 3.0s
      father.x = embraceX;
      father.y = embraceY;
      father.facing = 'right';
      father.anim = 'idle';
      this.prodigal.facing = 'left';
      this.prodigal.anim = 'idle';
      this.stats.guilt = 0;

      if (!this.fatherImpactSent) {
        this.fatherImpactSent = true;
        this.emitFx(FX_EVENTS.FATHER_RESCUE, { x: this.prodigal.x, y: this.prodigal.y });
        this.emitNarrative(
          's4_dawn_embrace',
          'NARRATOR',
          '아버지의 붉은 겉옷이 아들을 안자\n새벽빛이 모든 어둠을 녹입니다!',
          3700,
          { x: this.prodigal.x, y: this.prodigal.y - 12 }
        );
      }

      if (this.fatherRescueElapsedSec < freezeEnd) {
        this.dawnWaveProgress = 0;
        return;
      }

      // 3.7s Bottom-to-Top Sunrise Wave (DAWN_EMBRACE) sublimating all remaining shadows
      const dawnElapsed = this.fatherRescueElapsedSec - freezeEnd;
      const dawnProgress = Math.max(
        0,
        Math.min(1, dawnElapsed / STAGE_CONFIG.STAGE_4.DAWN_EMBRACE_SEC)
      );
      this.dawnWaveProgress = dawnProgress;

      if (!this.dawnEmbraceSent) {
        this.dawnEmbraceSent = true;
        this.emitFx(FX_EVENTS.DAWN_EMBRACE, { x: this.prodigal.x, y: this.prodigal.y });
      }

      const sweepStartY = this.prodigal.y + 150;
      const sweepEndY = Math.min(80, this.prodigal.y - 180);
      const waveWorldY = sweepStartY + (sweepEndY - sweepStartY) * dawnProgress;

      for (let i = this.hordeList.length - 1; i >= 0; i -= 1) {
        const hs = this.hordeList[i];
        if (hs.y >= waveWorldY + 14) {
          this.hordeList.splice(i, 1);
        } else if (hs.y >= waveWorldY - 12) {
          hs.stateCode = 2;
        }
      }

      if (this.fatherRescueElapsedSec >= totalRescueSec) {
        this.hordeList = [];
        this.gracePath = null;
        this.dawnWaveProgress = 1;
        this.prodigal.stunned = false;
        this.phase = 'RESTORATION_CUTSCENE';
        this.phaseTimerSec = STAGE_CONFIG.STAGE_4.RESTORATION_OUTRO_SEC;
        this.restoreStepFlags = { confess: false, robe: false, feast: false };
      }
      return;
    }

    // 3. RESTORATION_CUTSCENE (4.0s x 3 lines = 12.0s) -> EPILOGUE
    if (this.phase === 'RESTORATION_CUTSCENE') {
      this.phaseTimerSec -= dt;
      const lineSec = STAGE_CONFIG.STAGE_4.RESTORATION_LINE_SEC;
      const total = STAGE_CONFIG.STAGE_4.RESTORATION_OUTRO_SEC;
      const elapsed = total - this.phaseTimerSec;
      const father = this.getOrSpawnFatherEntity();

      if (!this.restoreStepFlags.confess) {
        this.restoreStepFlags.confess = true;
        this.dawnWaveProgress = undefined;
        this.emitNarrative(
          's4_son_confess',
          'PRODIGAL',
          '아버지… 제가 죄를 지어\n더는 아들이라 불릴 자격이 없습니다…',
          4000,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }

      if (!this.restoreStepFlags.robe && elapsed >= lineSec) {
        this.restoreStepFlags.robe = true;
        this.prodigal.spriteKey = 'prodigal_restored';
        this.prodigal.facing = 'down';
        father.x = this.prodigal.x - 14;
        father.y = this.prodigal.y - 1;
        father.facing = 'right';
        father.anim = 'idle';
        this.emitFx(FX_EVENTS.RESTORE_ROBE, { x: this.prodigal.x, y: this.prodigal.y });
        this.emitNarrative(
          's4_restore_robe',
          'FATHER',
          '그만하거라! 제일 좋은 옷을 입히고\n손에 가락지를, 발에 신을 신기라!',
          4000,
          { x: father.x, y: father.y }
        );
      }

      if (elapsed >= lineSec * 2) {
        if (!this.restoreStepFlags.feast) {
          this.restoreStepFlags.feast = true;
          this.emitNarrative(
            's4_restore_feast',
            'FATHER',
            '이 내 아들은 죽었다가 살아났고\n내가 잃었다가 다시 얻었노라!',
            4000,
            { x: father.x, y: father.y }
          );
        }

        const banquet = this.entities.find((e) => e.type === 'banquet_table');
        const targetCenterX = banquet ? banquet.x : 384;
        const targetSonX = targetCenterX + 8;
        const targetSonY = (banquet ? banquet.y : 68) + 22;

        const dxGate = targetSonX - this.prodigal.x;
        if (Math.abs(dxGate) > 1.2) {
          const stepX = Math.sign(dxGate) * Math.min(Math.abs(dxGate), 64 * dt);
          this.prodigal.x += stepX;
        } else {
          this.prodigal.x = targetSonX;
        }
        father.x = this.prodigal.x - 16;

        if (this.prodigal.y > targetSonY) {
          this.prodigal.y = Math.max(targetSonY, this.prodigal.y - 54 * dt);
          father.y = this.prodigal.y;
          this.prodigal.facing = 'up';
          this.prodigal.anim = 'walk';
          father.facing = 'up';
          father.anim = 'walk';
        } else {
          this.prodigal.facing = 'down';
          this.prodigal.anim = 'idle';
          father.facing = 'down';
          father.anim = 'idle';
        }
      }

      if (this.phaseTimerSec <= 0) {
        this.enterStage('EPILOGUE');
      }
    }
  }
}
