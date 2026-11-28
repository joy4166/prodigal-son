// server/game-sim.mjs
// Authoritative v2.1 30Hz 2D game simulation across 8 winding 48x48 sub-stages:
// - Shared read-only STAGE_MAP_CACHE (zero per-room map duplication for 200P scalability)
// - <= 4px substep collision clamping against solid tiles AND closed gate_door AABBs
// - STAGE_BRIEFING pre-stage sync, PROLOGUE Cut 3 2.8s deposit showcase, permanent gate latch,
//   crumble_tile, trap_ambush (0.45s '!' telegraph), 2 mid-checkpoints, dynamic objective waypoint
// - Stage 1-1..4-2 bespoke AI (leech_chase, pursuer_creditor breadcrumbs, stalk_shadow) & climaxes

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ARCADE_STAGES,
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
      placements: [],
    });
    return fallback;
  }
}

// NARRATIVE_SCRIPT.md v2.1 §1 & §4.1 comic cut steps
const PROLOGUE_STEPS = Object.freeze([
  Object.freeze({ cutIndex: 0, promptId: PROMPT_IDS.PROLOGUE_CUT_0 }),
  Object.freeze({ cutIndex: 1, promptId: PROMPT_IDS.PROLOGUE_CUT_1 }),
  Object.freeze({ cutIndex: 2, promptId: PROMPT_IDS.PROLOGUE_ACCEPT }), // Cut 3 interactive pouch -> 2.8s showcase
  Object.freeze({ cutIndex: 3, promptId: PROMPT_IDS.PROLOGUE_CUT_3 }),  // Cut 4 depart
]);

const EPILOGUE_STEPS = Object.freeze([
  Object.freeze({ cutIndex: 0, promptId: PROMPT_IDS.EPILOGUE_CUT_0 }),
  Object.freeze({ cutIndex: 1, promptId: PROMPT_IDS.EPILOGUE_CUT_1 }),
  Object.freeze({ cutIndex: 2, promptId: PROMPT_IDS.EPILOGUE_CUT_2 }),
  Object.freeze({ cutIndex: 3, promptId: PROMPT_IDS.EPILOGUE_COMPLETE }), // Cut 4 -> [ 엔딩으로 ]
]);

// NARRATIVE_SCRIPT.md v2.1 §3.1–3.4 opening lines emitted right after STAGE_BRIEFING confirm
const STAGE_START_LINES = Object.freeze({
  STAGE_1_1: Object.freeze({
    eventKey: 's1_1_start',
    speaker: 'PRODIGAL',
    durationMs: 2600,
    text: '돈도 많고 간섭하는 이도 없어!\n이 화려한 거리가 전부 내 세상이야!',
  }),
  STAGE_1_2: Object.freeze({
    eventKey: 's1_2_start',
    speaker: 'PRODIGAL',
    durationMs: 2600,
    text: '저 대신전 끝 황금 왕좌에 앉으면\n모두가 나를 우러러보겠지!',
  }),
  STAGE_2_1: Object.freeze({
    eventKey: 's2_1_start',
    speaker: 'PRODIGAL',
    durationMs: 2500,
    text: '배가 너무 고파 걸음조차 무거워…\n쥐엄나무 열매라도 먹으며 버텨야 해!',
  }),
  STAGE_2_2: Object.freeze({
    eventKey: 's2_2_start',
    speaker: 'PRODIGAL',
    durationMs: 2500,
    text: '저 언덕 너머에 뭔가 보이는 것 같아!\n빚쟁이에게 잡히기 전에 빠져나가자!',
  }),
  STAGE_3_1: Object.freeze({
    eventKey: 's3_1_start',
    speaker: 'PRODIGAL',
    durationMs: 2600,
    text: '집으로 가는 광야에 폭풍이 거세다!\n바위 그늘을 삼아 함께 버텨내자!',
  }),
  STAGE_3_2: Object.freeze({
    eventKey: 's3_2_start',
    speaker: 'PRODIGAL',
    durationMs: 2600,
    text: '그리운 환영들이 자꾸 발길을 잡네…\n속지 말고 저 회개의 언덕까지 가자!',
  }),
  STAGE_4_1: Object.freeze({
    eventKey: 's4_1_start',
    speaker: 'PRODIGAL',
    durationMs: 2600,
    text: '집이 가까워질수록 정죄가 거세져…\n밀려나도 다시 일어나 앞으로 걷자!',
  }),
  STAGE_4_2: Object.freeze({
    eventKey: 's4_2_start',
    speaker: 'PRODIGAL',
    durationMs: 2600,
    text: '저기 언덕 끝에 아버지 집 등불이 보여!\n조금만 더 힘을 모아 나아가자!',
  }),
});

const SWITCH_OPEN_LINES = Object.freeze({
  1: Object.freeze({
    eventKey: 's1_switch_open',
    speaker: 'SYSTEM',
    durationMs: 1800,
    text: '[성문 개방] 화려한 연회장 통로가\n활짝 열렸습니다!',
  }),
  2: Object.freeze({
    eventKey: 's2_switch_open',
    speaker: 'SYSTEM',
    durationMs: 1800,
    text: '[성문 개방] 돼지우리 나무 빗장이\n풀렸습니다!',
  }),
  3: Object.freeze({
    eventKey: 's3_switch_open',
    speaker: 'SYSTEM',
    durationMs: 1800,
    text: '[성문 개방] 고대 사막 석문이\n열렸습니다!',
  }),
  4: Object.freeze({
    eventKey: 's4_switch_open',
    speaker: 'SYSTEM',
    durationMs: 1800,
    text: '[성문 개방] 고향 언덕 돌문이\n열렸습니다!',
  }),
});

const CAROB_LINES = Object.freeze([
  Object.freeze({
    eventKey: 's2_carob_1',
    text: '돼지가 먹는 쥐엄나무 열매라도\n삼켜야 겨우 달릴 수 있어…',
    durationMs: 2000,
  }),
  Object.freeze({
    eventKey: 's2_carob_2',
    text: '입안이 떫고 쓰지만…\n지금 내겐 이것밖에 없구나.',
    durationMs: 2000,
  }),
  Object.freeze({
    eventKey: 's2_carob_3',
    text: '아버지 집 품꾼들은 양식이 풍족한데\n나는 여기서 주려 죽는구나…',
    durationMs: 2300,
  }),
]);

const MIRAGE_LINES = Object.freeze({
  mirage_room: Object.freeze({
    eventKey: 's3_mirage_room',
    text: '아… 따뜻했던 내 방 침대다…\n앗, 손을 뻗자 모래로 사라졌어!',
    durationMs: 2400,
  }),
  mirage_food: Object.freeze({
    eventKey: 's3_mirage_food',
    text: '김이 모락모락 나는 집밥 냄새…!\n이것도 사막이 만든 신기루였구나.',
    durationMs: 2400,
  }),
  mirage_smile: Object.freeze({
    eventKey: 's3_mirage_smile',
    text: '나를 보고 웃어주던 그리운 얼굴…\n환영이 아니라 진짜 집으로 가야 해!',
    durationMs: 2400,
  }),
  mirage_house: Object.freeze({
    eventKey: 's3_mirage_house',
    text: '잠시 쉬어갈 오아시스인 줄 알았는데…\n아버지 집 외엔 참된 쉼터가 없구나!',
    durationMs: 2400,
  }),
});

const SHADOW_LINES = Object.freeze([
  Object.freeze({
    eventKey: 's4_shadow_1',
    text: '네가 감히 어떤 얼굴로\n그 대문을 넘으려 해?',
    durationMs: 2000,
  }),
  Object.freeze({
    eventKey: 's4_shadow_2',
    text: '아버지 가슴에 대못을 박고\n살림을 다 날린 죄인 주제에!',
    durationMs: 2000,
  }),
  Object.freeze({
    eventKey: 's4_shadow_3',
    text: '품꾼은커녕 문전박대당해\n돌에 맞아 쫓겨날 거야!',
    durationMs: 2000,
  }),
  Object.freeze({
    eventKey: 's4_shadow_4',
    text: '넌 이미 끝났어.\n그 더러운 진흙 냄새는 안 지워져!',
    durationMs: 2000,
  }),
]);

const MIRAGE_TYPES = new Set(['mirage_house', 'mirage_room', 'mirage_food', 'mirage_smile']);
const TUMBLE_FACINGS = ['up', 'right', 'down', 'left'];

function createMulberry32(seed) {
  let t = (Number(seed) >>> 0) || 0x6d2b79f5;
  return function nextRandom() {
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

export class GameSim {
  /**
   * @param {object} [opts]
   * @param {string} [opts.roomCode='SIM0']
   * @param {number} [opts.playerCount=1]
   * @param {string} [opts.initialStage='PROLOGUE']
   * @param {string} [opts.stage]
   * @param {number} [opts.windSeed=20261128]
   * @param {boolean} [opts.skipBriefing=false]
   * @param {() => number[]} [opts.getConnectedSlots]
   * @param {() => string[]} [opts.getPlayerNicknames]
   * @param {() => string} [opts.getHostNickname]
   * @param {(event: object) => void} [opts.onEvent]
   */
  constructor(opts = {}) {
    const {
      roomCode = 'SIM0',
      playerCount = 1,
      initialStage,
      stage,
      windSeed = 20261128,
      skipBriefing = false,
      getConnectedSlots,
      getPlayerNicknames,
      getHostNickname,
      onEvent,
    } = opts;

    this.roomCode = roomCode;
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
    this.onEvent = onEvent || (() => {});

    this.tickCount = 0;
    this.startedAtMs = Date.now();
    this.elapsedSec = 0;
    this.stageElapsedSec = 0;

    // Journey telemetry for game_complete
    this.totalTemptations = 0;
    this.carobsEaten = 0;
    this.shadowHits = 0;

    // Active input union across connected players
    this.activeDirs = { UP: false, DOWN: false, LEFT: false, RIGHT: false };

    // Stage & sub-phase state
    this.stage = 'PROLOGUE';
    this.phase = 'STAGE_BRIEFING';
    this.phaseTimerSec = 0;
    this.climaxBeat = 0;
    this.mapData = null;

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
    };

    this.stats = {
      wealth: 0,
      temptationHits: 0,
    };

    // Forced-displacement substep controllers
    this.pigLaunchState = null;
    this.shadowSlideState = null;

    // Stage 1 trackers
    this.temptressHitCount = 0;
    this.leechHitCount = 0;
    this.wealthHalfWarned = false;
    this.wealthLowWarned = false;
    this.climaxElapsedSec = 0;
    this.climaxDrainTimer = 0;

    // Stage 2 trackers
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
    this.encircleElapsedSec = 0;
    this.despairSent = false;
    this.hordeWavesSpawned = { wave2: false, wave3: false };
    this.fatherRescueElapsedSec = 0;
    this.fatherSprintOrigin = { x: 384, y: 108 };
    this.fatherImpactSent = false;
    this.tripleShockSent = false;
    this.shockwaves = [];
    this.shockwavesSpawned = [false, false, false];
    this.restoreStepFlags = { confess: false, robe: false, feast: false };

    this.entities = [];
    this.delayedNarratives = [];

    const rawStartStage = initialStage || stage || 'PROLOGUE';
    const canonicalStart = normalizeStageId(rawStartStage) || 'PROLOGUE';
    this.enterStage(canonicalStart, { initial: true });
  }

  getRequiredConfirmCount() {
    const connected = this.getConnectedSlots();
    return Math.max(1, connected.length);
  }

  getConfirmedSlotsArray() {
    const connectedSet = new Set(this.getConnectedSlots());
    return [...this.confirmedSlots].filter((s) => connectedSet.has(s)).sort((a, b) => a - b);
  }

  setActiveDirs(dirs) {
    for (const d of DIRS) {
      this.activeDirs[d] = Boolean(dirs[d]);
    }
  }

  pickNextWindIndex(excludeIndex) {
    const offset = 1 + Math.floor(this.rng() * (WIND_VECTORS_8.length - 1));
    return (excludeIndex + offset) % WIND_VECTORS_8.length;
  }

  instantiatePlacements(placements = []) {
    let shadowAutoTag = 0;
    return placements.map((p, idx) => {
      const ent = {
        id: p.id || `ent_${idx}`,
        type: p.type,
        behavior: p.behavior || 'static',
        x: Number(p.x),
        y: Number(p.y),
        originX: Number(p.x),
        originY: Number(p.y),
        facing: 'down',
        anim: p.anim || 'idle',
        state: p.state,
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
        ent.triggerRadius = Number(p.triggerRadius ?? STAGE_CONFIG.TRAPS.AMBUSH_TRIGGER_RADIUS);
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
      }

      if (ent.behavior === 'patrol_x') {
        ent.minX = Number(p.minX ?? p.x - 48);
        ent.maxX = Number(p.maxX ?? p.x + 48);
        ent.speed = Number(p.speed ?? 52);
        ent.dirX = idx % 2 === 0 ? 1 : -1;
        ent.facing = ent.dirX > 0 ? 'right' : 'left';
        if (ent.type !== 'dust_devil' && ent.type !== 'feast_cart') ent.anim = 'walk';
      } else if (ent.behavior === 'patrol_y') {
        ent.minY = Number(p.minY ?? p.y - 48);
        ent.maxY = Number(p.maxY ?? p.y + 48);
        ent.speed = Number(p.speed ?? 52);
        ent.dirY = idx % 2 === 0 ? 1 : -1;
        ent.facing = ent.dirY > 0 ? 'down' : 'up';
        if (ent.type !== 'dust_devil' && ent.type !== 'feast_cart') ent.anim = 'walk';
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

  enterStage(rawNextStage, { initial = false } = {}) {
    const nextStage = normalizeStageId(rawNextStage) || 'PROLOGUE';
    const previousStage = this.stage;
    this.stage = nextStage;
    this.stageElapsedSec = 0;
    this.climaxBeat = 0;
    this.confirmedSlots.clear();
    this.activePromptId = null;
    this.lastPromptNarrative = null;
    this.pigLaunchState = null;
    this.shadowSlideState = null;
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
      this.stats = { wealth: 0, temptationHits: 0 };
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

    // Load shared read-only 48x48 map JSON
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
    };

    this.entities = this.instantiatePlacements(map.placements);

    if (chapter === 1) {
      const carryFromStage1_1 = nextStage === 'STAGE_1_2' && previousStage === 'STAGE_1_1';
      this.stats = {
        wealth: carryFromStage1_1 ? this.stats.wealth : STAGE_CONFIG.INITIAL_WEALTH,
        temptationHits: carryFromStage1_1 ? (this.stats.temptationHits || 0) : 0,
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
      };
      this.hungerLowWarned = false;
      this.starvationTimer = 0;
      this.carobLineIdx = 0;
      this.breadcrumbs = [];
      this.pursuerAnchor = { ...this.spawn };
      this.stage2PromptSent = false;
    } else if (chapter === 3) {
      // Deterministic PRNG reset per stage entry so Stage 3 wind tests are 100% reproducible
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
      };
    } else if (chapter === 4) {
      this.shadowLineIdx = 0;
      this.encircleElapsedSec = 0;
      this.despairSent = false;
      this.hordeWavesSpawned = { wave2: false, wave3: false };
      this.fatherRescueElapsedSec = 0;
      this.fatherImpactSent = false;
      this.tripleShockSent = false;
      this.shockwaves = [];
      this.shockwavesSpawned = [false, false, false];
      this.restoreStepFlags = { confess: false, robe: false, feast: false };
      this.stats = {
        speedMul: 1.0,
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
        durationSec,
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
      initialStats: { ...this.stats },
    };
  }

  computeActiveWaypoint() {
    if (this.phase !== 'PLAYING' || !this.mapData) return null;

    const waypoints = this.mapData.waypoints || [];
    let checkpointOrdinal = 0;

    for (const wp of waypoints) {
      if (wp.kind === 'spawn') continue;

      if (wp.kind === 'switch') {
        const sw = this.entities.find(
          (e) => e.type === 'switch_plate' && (!wp.targetId || e.id === wp.targetId)
        );
        if (sw && sw.state !== 'pressed') {
          return { x: Math.round(sw.x), y: Math.round(sw.y), kind: 'switch' };
        }
        continue;
      }

      if (wp.kind === 'checkpoint') {
        checkpointOrdinal += 1;
        const isCp1 =
          Math.hypot(wp.x - this.midCheckpoint.x, wp.y - this.midCheckpoint.y) <= 16 ||
          checkpointOrdinal === 1;
        const reached = isCp1 ? this.midCheckpointReached : this.midCheckpoint2Reached;
        if (!reached) {
          return { x: Math.round(wp.x), y: Math.round(wp.y), kind: 'checkpoint' };
        }
        continue;
      }

      if (wp.kind === 'goal') {
        return { x: Math.round(this.goal.x), y: Math.round(this.goal.y), kind: 'goal' };
      }
    }

    return { x: Math.round(this.goal.x), y: Math.round(this.goal.y), kind: 'goal' };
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
      if (ent.facing) item.facing = ent.facing;
      if (ent.anim) item.anim = ent.anim;
      if (ent.state) item.state = ent.state;
      if (ent.type === 'accuser_shadow' && Number.isInteger(ent.tagIdx)) {
        item.tagIdx = ent.tagIdx; // 1-byte integer index (0..7) ONLY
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
    };
    if (this.prodigal.z > 0 || this.prodigal.z < 0) {
      prodigalSnap.z = Math.round(this.prodigal.z * 10) / 10;
    }

    const snap = {
      tick: this.tickCount,
      serverTs: Date.now(),
      stage: this.stage,
      phase: this.phase,
      prodigal: prodigalSnap,
      waypoint,
      objectiveWaypoint: waypoint,
      activeDirs: { ...this.activeDirs },
      stats: { ...this.stats },
      entities: visibleEntities,
    };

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
  // Synchronized Prompts (Prologue, Stage Briefing, Stage 2/3 Repent, Epilogue)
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

    // 1. STAGE_BRIEFING -> PLAYING
    if (this.phase === 'STAGE_BRIEFING' && completedPrompt === PROMPT_IDS.STAGE_BRIEFING_CONFIRM) {
      this.activePromptId = null;
      this.phase = 'PLAYING';
      this.onEvent({ type: 'briefing_completed' });
      this.emitStageOpeningLine();
      return true;
    }

    // 2. PROLOGUE (Cut 1 -> Cut 2 -> Cut 3 [prologue_accept -> 2.8s showcase] -> Cut 4 -> STAGE_1_1)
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
          '아버지의 평생이 담긴 ₩ 100,000,000…\n이제 내 마음대로 살아볼 시간이야!',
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

    // 3. EPILOGUE (Cut 1..3 -> Cut 4 [epilogue_complete] -> COMPLETE)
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

    // 4. STAGE 2-2 Mirage Repentance -> STAGE_3_1
    if (this.stage === 'STAGE_2_2' && completedPrompt === PROMPT_IDS.STAGE2_REPENT) {
      this.activePromptId = null;
      this.lastPromptNarrative = null;
      this.enterStage('STAGE_3_1');
      return true;
    }

    // 5. STAGE 3-2 Repentance Ridge -> STAGE_4_1
    if (this.stage === 'STAGE_3_2' && completedPrompt === PROMPT_IDS.STAGE3_REPENT) {
      this.activePromptId = null;
      this.lastPromptNarrative = null;
      this.emitNarrative(
        's3_repent_done',
        'NARRATOR',
        '진심 어린 고백과 함께 폭풍이 멎고,\n저 멀리 고향 골짜기가 열립니다!',
        2600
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
      text: '배가 너무 고파 헛것을 보았구나…\n일어나 아버지께로 돌아가 죄를 고하자.',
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
      text: '하늘과 아버지께 죄를 지었사오니\n더는 아들이라 불릴 자격이 없습니다…',
      durationMs: 0,
      promptId: PROMPT_IDS.STAGE3_REPENT,
      confirmedSlots: this.getConfirmedSlotsArray(),
      requiredCount: this.getRequiredConfirmCount(),
    };
    this.lastPromptNarrative = payload;
    this.onEvent({ type: 'narrative_event', payload });
  }

  // -------------------------------------------------------------------------
  // <= 4px Substep Collision & Solid Gate-Door Blocking (MASTER_PLAN.md §3.2)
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
      if (ent.type === 'gate_door' && ent.state === 'closed') {
        const gBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.gate_door);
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

    const closedGates = this.entities.filter((e) => !e.hidden && e.type === 'gate_door' && e.state === 'closed');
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

  /**
   * Moves Prodigal in <= 4px substeps with axis-separated wall & closed-gate clamping.
   */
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
          blockedX = true;
          this.prodigal.vx = 0;
        }
      }

      if (!blockedY && stepDy !== 0) {
        const nextY = this.prodigal.y + stepDy;
        if (this.canOccupy(this.prodigal.x, nextY)) {
          this.prodigal.y = nextY;
        } else {
          blockedY = true;
          this.prodigal.vy = 0;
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

  // -------------------------------------------------------------------------
  // 30Hz Simulation Step
  // -------------------------------------------------------------------------

  step(dt) {
    this.tickCount += 1;
    this.elapsedSec += dt;

    // Prologue Cut 3 2.8s Deposit Showcase auto-timer -> advances to Cut 4
    if (this.stage === 'PROLOGUE' && this.phase === 'PROLOGUE_DEPOSIT_SHOWCASE') {
      this.phaseTimerSec -= dt;
      if (this.phaseTimerSec <= 0) {
        this.phase = 'PLAYING';
        this.comicStepIndex = 3; // Cut 4: prologue_cut_3
        this.activePromptId = PROLOGUE_STEPS[3].promptId;
        this.confirmedSlots.clear();
        this.emitComicState();
      }
      return;
    }

    if (!ARCADE_STAGES.includes(this.stage)) {
      return;
    }

    // 1. STAGE_BRIEFING freezes all movement, hazards, hunger, wind, and pursuer timers
    if (this.phase === 'STAGE_BRIEFING') {
      this.prodigal.vx = 0;
      this.prodigal.vy = 0;
      this.prodigal.anim = 'idle';
      return;
    }

    if (this.prodigal.invuln > 0) {
      this.prodigal.invuln = Math.max(0, this.prodigal.invuln - dt);
    }
    if (this.prodigal.staggerSec > 0) {
      this.prodigal.staggerSec = Math.max(0, this.prodigal.staggerSec - dt);
    }

    this.stageElapsedSec += dt;
    this.flushDelayedNarratives(dt);

    // 2. Stage-specific Climax Sub-Phases
    if (this.stage === 'STAGE_1_2' && this.phase === 'BANKRUPTCY_CLIMAX') {
      this.stepStage1Climax(dt);
      return;
    }

    if (this.stage === 'STAGE_2_2' && this.phase === 'STAGE2_MIRAGE_CLIMAX') {
      this.stepStage2MirageClimax(dt);
      return;
    }

    if (
      this.stage === 'STAGE_3_2' &&
      this.phase === 'PLAYING' &&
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
      return;
    }

    if (this.stage === 'STAGE_4_2' && this.phase !== 'PLAYING') {
      this.stepStage4Climax(dt);
      return;
    }

    // 3. Forced-displacement arcs/slides (PIG_LAUNCH & Stage 4 SHADOW_KNOCKBACK)
    if (this.pigLaunchState) {
      this.stepPigLaunch(dt);
    }
    if (this.shadowSlideState) {
      this.stepShadowSlide(dt);
    }

    // 4. Normal PLAYING movement, hunger/wind modifiers, & <= 4px substep collision
    const chapter = getChapterNumber(this.stage);
    let speedMul = 1.0;

    if (chapter === 2) {
      this.stats.hunger = Math.max(
        0,
        this.stats.hunger - STAGE_CONFIG.STAGE_2.HUNGER_DRAIN_PER_SEC * dt
      );
      speedMul = calculateStage2SpeedMultiplier(this.stats.hunger);
      this.stats.speedMul = Math.round(speedMul * 100) / 100;

      if (!this.hungerLowWarned && this.stats.hunger <= 25) {
        this.hungerLowWarned = true;
        this.emitNarrative(
          's2_hunger_low',
          'PRODIGAL',
          '다리에 힘이 풀려 발이 안 떨어져…\n추심원이 바로 등 뒤까지 왔어!',
          2000,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }
    } else if (chapter === 3) {
      if (this.mirageSlowSec > 0) {
        this.mirageSlowSec = Math.max(0, this.mirageSlowSec - dt);
        speedMul = STAGE_CONFIG.STAGE_3.MIRAGE_SLOW_FACTOR;
      }
      this.stats.speedMul = Math.round(speedMul * 100) / 100;
    }

    let ix = (this.activeDirs.RIGHT ? 1 : 0) - (this.activeDirs.LEFT ? 1 : 0);
    let iy = (this.activeDirs.DOWN ? 1 : 0) - (this.activeDirs.UP ? 1 : 0);

    if (this.prodigal.stunned || this.prodigal.staggerSec > 0 || this.pigLaunchState || this.shadowSlideState) {
      ix = 0;
      iy = 0;
    }

    if (ix !== 0 && iy !== 0) {
      ix *= PHYSICS.DIAGONAL_FACTOR;
      iy *= PHYSICS.DIAGONAL_FACTOR;
    }

    const moveSpeed = PHYSICS.BASE_SPEED * speedMul;
    let vx = ix * moveSpeed;
    let vy = iy * moveSpeed;

    if (!this.pigLaunchState) {
      this.updateFacingFromInput();
      this.prodigal.anim = ix !== 0 || iy !== 0 ? 'walk' : 'idle';
    }

    // Stage 3 Sandstorm push (62 px/s; 0 during invuln, 0.2x behind canyon rock shelter)
    if (chapter === 3) {
      this.stepStage3Wind(dt);
      const wind = WIND_VECTORS_8[this.currentWindIndex];
      const sheltered = this.isShelteredFromWind(wind);
      this.stats.inShelter = sheltered;
      const pushFactor = this.prodigal.invuln > 0 ? 0 : sheltered ? 0.2 : 1.0;
      vx += wind.dx * STAGE_CONFIG.STAGE_3.SANDSTORM_PUSH_SPEED * pushFactor;
      vy += wind.dy * STAGE_CONFIG.STAGE_3.SANDSTORM_PUSH_SPEED * pushFactor;
    }

    this.prodigal.vx = vx;
    this.prodigal.vy = vy;
    if (vx !== 0 || vy !== 0) {
      this.moveProdigalSubstepped(vx * dt, vy * dt);
    }

    // Record Stage 2 breadcrumbs as player moves
    if (chapter === 2) {
      this.recordBreadcrumb();
    }

    // Check 2D proximity to midCheckpoint & midCheckpoint2
    this.checkCheckpoints();

    // Step entities & common puzzles/traps (switch_plate, crumble_tile, trap_ambush)
    this.stepEntities(dt);
    const resetOccurred = this.stepCommonTrapsAndSwitches();
    if (resetOccurred) return;

    this.stepStageRules(dt);
  }

  updateFacingFromInput() {
    if (this.activeDirs.UP && !this.activeDirs.DOWN) this.prodigal.facing = 'up';
    else if (this.activeDirs.DOWN && !this.activeDirs.UP) this.prodigal.facing = 'down';
    else if (this.activeDirs.LEFT && !this.activeDirs.RIGHT) this.prodigal.facing = 'left';
    else if (this.activeDirs.RIGHT && !this.activeDirs.LEFT) this.prodigal.facing = 'right';
  }

  recordBreadcrumb() {
    const last = this.breadcrumbs[this.breadcrumbs.length - 1];
    if (!last || Math.hypot(this.prodigal.x - last.x, this.prodigal.y - last.y) >= 10) {
      this.breadcrumbs.push({ x: this.prodigal.x, y: this.prodigal.y });
      if (this.breadcrumbs.length > 300) {
        this.breadcrumbs.shift();
      }
    }
  }

  checkCheckpoints() {
    if (
      !this.midCheckpointReached &&
      Math.hypot(this.prodigal.x - this.midCheckpoint.x, this.prodigal.y - this.midCheckpoint.y) <= 44
    ) {
      this.midCheckpointReached = true;
      this.activeCheckpoint = { ...this.midCheckpoint };
      this.emitNarrative(
        'checkpoint_1',
        'PRODIGAL',
        '첫 번째 이정표에 닿았어!\n잠깐 숨을 고르고 계속 가자!',
        2000,
        { x: this.prodigal.x, y: this.prodigal.y }
      );
    }

    if (
      !this.midCheckpoint2Reached &&
      Math.hypot(this.prodigal.x - this.midCheckpoint2.x, this.prodigal.y - this.midCheckpoint2.y) <= 44
    ) {
      this.midCheckpointReached = true;
      this.midCheckpoint2Reached = true;
      this.activeCheckpoint = { ...this.midCheckpoint2 };
      this.emitNarrative(
        'checkpoint_2',
        'PRODIGAL',
        '두 번째 이정표야! 출구가 머지않았어!\n끝까지 호흡을 맞추자!',
        2000,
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

    // Parabolic height arc (peaks at +22px mid-flight) + tumble spin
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
      anim: type === 'dust_devil' ? 'spin' : type === 'feast_cart' ? 'roll' : 'walk',
      state: type === 'dust_devil' ? 'spin' : type === 'feast_cart' ? 'roll' : undefined,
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
        '비켜라~! 최고급 만찬 수레 나가신다!\n부딪히면 값 다 물어내야 해!',
        1800,
        { x: trap.x, y: trap.y }
      );
    } else if (type === 'pig') {
      this.emitNarrative(
        's2_ambush_pig',
        'PRODIGAL',
        '깜짝이야! 짚더미에서 돼지가 튀어나왔어!',
        1800,
        { x: trap.x, y: trap.y }
      );
    } else if (type === 'dust_devil') {
      this.emitNarrative(
        's3_ambush_dust',
        'PRODIGAL',
        '모래 언덕 뒤에서 회오리바람이 덮친다!',
        1800,
        { x: trap.x, y: trap.y }
      );
    } else if (type === 'accuser_shadow') {
      this.emitNarrative(
        's4_ambush_shadow',
        'ACCUSER',
        '어둠 속에서 네 죄가 기다리고 있었다!',
        1800,
        { x: trap.x, y: trap.y }
      );
    }
  }

  stepEntities(dt) {
    const newSpawns = [];

    for (const ent of this.entities) {
      // 1) Carob respawn timer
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

      // 2) Pursuer Creditor 2.5s spawn / respawn grace timer
      if (ent.type === 'pursuer_creditor' && ent.hidden) {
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
            '거기 서라!\n빚 갚기 전엔 절대 못 간다!',
            2400,
            { x: ent.x, y: ent.y }
          );
        }
        continue;
      }

      // 3) Dissolving mirages
      if (MIRAGE_TYPES.has(ent.type) && ent.state === 'dissolving' && !ent.hidden) {
        ent.dissolveTimer -= dt;
        if (ent.dissolveTimer <= 0) {
          ent.hidden = true;
        }
        continue;
      }

      if (ent.hidden) continue;

      // 4) Crumble tile state machine (0.65s shaking -> 3.5s open_pit -> intact)
      if (ent.type === 'crumble_tile') {
        if (ent.state === 'shaking') {
          ent.timerSec -= dt;
          if (ent.timerSec <= 0) {
            ent.state = 'open_pit';
            ent.anim = 'open_pit';
            ent.timerSec = STAGE_CONFIG.TRAPS.CRUMBLE_PIT_SEC;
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

      // 5) Ambush trap state machine (armed -> 0.45s '!' telegraph -> triggered)
      if (ent.type === 'trap_ambush') {
        if (ent.state === 'armed') {
          const d = Math.hypot(this.prodigal.x - ent.x, this.prodigal.y - ent.y);
          if (d <= ent.triggerRadius) {
            ent.state = 'telegraph';
            ent.anim = 'telegraph';
            ent.timerSec = STAGE_CONFIG.TRAPS.AMBUSH_TELEGRAPH_SEC;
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

      // 6) Movement behaviors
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
        if (dist > 2 && dist <= STAGE_CONFIG.STAGE_1.LEECH_AGGRO_RADIUS) {
          const stepPx = ent.speed * dt;
          this.moveEntityWithSlide(ent, (dx / dist) * stepPx, (dy / dist) * stepPx);
          ent.facing = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'down' : 'up');
          ent.anim = 'walk';
        } else {
          ent.anim = 'idle';
        }
      } else if (ent.behavior === 'pursuer_chase') {
        const hb = ENTITY_HITBOXES.pursuer_creditor;
        while (
          this.breadcrumbs.length > 0 &&
          Math.hypot(this.breadcrumbs[0].x - ent.x, this.breadcrumbs[0].y - ent.y) <= 15
        ) {
          this.breadcrumbs.shift();
        }
        const directDist = Math.hypot(this.prodigal.x - ent.x, this.prodigal.y - ent.y);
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
            // Corner-lip orthogonal nudge toward current tile center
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
    }

    for (const trap of newSpawns) {
      this.spawnAmbushHazard(trap);
    }
  }

  /**
   * Handles switch_plate permanent gate latch & crumble_tile pit interactions across all 8 substages.
   * @returns {boolean} true if a checkpoint reset occurred on this tick
   */
  stepCommonTrapsAndSwitches() {
    const playerBox = getWorldAABB(this.prodigal.x, this.prodigal.y, PLAYER_HITBOX);
    const chapter = getChapterNumber(this.stage);

    for (const ent of this.entities) {
      if (ent.hidden) continue;

      if (ent.type === 'switch_plate' && ent.state === 'unpressed') {
        const swBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.switch_plate);
        if (aabbOverlap(playerBox, swBox)) {
          ent.state = 'pressed';
          ent.anim = 'pressed';
          const gate = this.entities.find(
            (g) => g.type === 'gate_door' && g.id === ent.targetGateId
          );
          if (gate) {
            gate.state = 'open';
            gate.anim = 'open'; // Permanent gate latch across checkpoint resets!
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

      if (ent.type === 'crumble_tile' && this.prodigal.z <= 2) {
        const cBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.crumble_tile);
        if (!aabbOverlap(playerBox, cBox)) continue;

        if (ent.state === 'intact') {
          ent.state = 'shaking';
          ent.anim = 'shaking';
          ent.timerSec = STAGE_CONFIG.TRAPS.CRUMBLE_SHAKE_SEC;
        } else if (ent.state === 'open_pit' && this.prodigal.invuln <= 0) {
          if (chapter === 4) {
            // Stage 4: ZERO checkpoint resets! Safe stagger + restore bridge tile
            ent.state = 'intact';
            ent.anim = 'intact';
            ent.timerSec = 0;
            this.prodigal.staggerSec = 0.45;
            this.prodigal.invuln = PHYSICS.IFRAME_SEC;
            this.emitNarrative(
              's4_crumble_stagger',
              'PRODIGAL',
              '돌다리가 부서져 휘청거렸어!\n포기하지 말고 다시 발을 딛자!',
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

  stepStageRules(dt) {
    const playerBox = getWorldAABB(this.prodigal.x, this.prodigal.y, PLAYER_HITBOX);
    const chapter = getChapterNumber(this.stage);

    // -----------------------------------------------------------------------
    // CHAPTER 1 (STAGE_1_1 & STAGE_1_2): Leech Friends, Debt Traps & Throne Climax
    // -----------------------------------------------------------------------
    if (chapter === 1) {
      const stage1Hazards = new Set([
        'false_friend',
        'temptress',
        'party_dancer',
        'wine_table',
        'feast_cart',
        'luxury_chest',
      ]);

      for (const ent of this.entities) {
        if (ent.hidden || !stage1Hazards.has(ent.type)) continue;
        if (ent.type === 'luxury_chest' && ent.state === 'opened') continue;
        if (ent.type === 'false_friend' && (ent.leechCooldownSec || 0) > 0) continue;

        const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES[ent.type]);
        if (aabbOverlap(playerBox, entBox) && this.prodigal.invuln <= 0) {
          const drain = calculateStage1DebtDrain(this.stats.temptationHits);
          this.stats.wealth -= drain;
          this.stats.temptationHits += 1;
          this.totalTemptations += 1;
          this.prodigal.invuln = PHYSICS.IFRAME_SEC;

          if (ent.type === 'luxury_chest') {
            ent.state = 'opened';
            ent.anim = 'opened';
            this.emitFx(FX_EVENTS.DEBT_HIT, { amount: drain, wealth: this.stats.wealth, x: ent.x, y: ent.y });
            this.emitNarrative(
              's1_chest_trap',
              'PRODIGAL',
              '반짝이는 보물인 줄 알았는데…\n감당 못 할 사치 청구서였어!',
              2200,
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
                ? '고마워~! 역시 통 큰 내 친구!\n오늘 술값은 네가 내는 거지?'
                : '우와, 지갑 두둑한 것 좀 봐!\n이 정도 연회비는 껌이지?',
              2200,
              { x: ent.x, y: ent.y }
            );
          } else if (ent.type === 'wine_table' || ent.type === 'feast_cart') {
            this.emitFx(FX_EVENTS.DEBT_HIT, { amount: drain, wealth: this.stats.wealth, x: ent.x, y: ent.y });
            this.emitNarrative(
              's1_table_hit',
              'PRODIGAL',
              '최고급 포도주와 만찬이라니…!\n잠깐, 계산서가 왜 이리 비싸?!',
              2000,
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
                ? '오늘 밤 주인공은 당신이에요!\n화려한 연회를 그냥 지나치실 건가요?'
                : '아끼면 뭐 해요?\n젊음과 즐거움은 지금 누려야죠!',
              2200,
              { x: ent.x, y: ent.y }
            );
          }

          if (!this.wealthHalfWarned && this.stats.wealth <= 50_000_000 && this.stats.wealth > 15_000_000) {
            this.wealthHalfWarned = true;
            this.scheduleNarrative(
              1.1,
              's1_wealth_half',
              'PRODIGAL',
              '어라… 지갑이 왜 이렇게 가벼워졌지?\n그래도 아직은 괜찮을 거야!',
              2400,
              () => ({ x: this.prodigal.x, y: this.prodigal.y })
            );
          } else if (!this.wealthLowWarned && this.stats.wealth <= 15_000_000) {
            this.wealthLowWarned = true;
            this.scheduleNarrative(
              1.1,
              's1_wealth_low',
              'PRODIGAL',
              '빚이 눈덩이처럼 불어나고 있어!\n손이 떨려서 멈출 수가 없어…!',
              2400,
              () => ({ x: this.prodigal.x, y: this.prodigal.y })
            );
          }
          break;
        }
      }

      if (this.stage === 'STAGE_1_1') {
        if (Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y) <= this.goal.radius) {
          this.enterStage('STAGE_1_2');
        }
        return;
      }

      // STAGE_1_2 Golden Throne Climax trigger (inside open Throne Hall y <= 140)
      const throne = this.entities.find((e) => e.type === 'throne');
      const distThrone = throne
        ? Math.hypot(this.prodigal.x - throne.x, this.prodigal.y - throne.y)
        : Infinity;
      const distGoal = Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y);

      if (
        this.prodigal.y <= 140 &&
        (distThrone <= STAGE_CONFIG.STAGE_1.CLIMAX_TRIGGER_DIST || distGoal <= 24)
      ) {
        this.startStage1BankruptcyClimax();
      }
      return;
    }

    // -----------------------------------------------------------------------
    // CHAPTER 2 (STAGE_2_1 & STAGE_2_2): Parabolic Pig Launch, Pursuer & Mirage Climax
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

        if (ent.type === 'carob_pod') {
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
        } else if (ent.type === 'pig' && this.prodigal.invuln <= 0 && !this.pigLaunchState) {
          // 64px parabolic PIG_LAUNCH — NO checkpoint reset!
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
          this.prodigal.invuln = STAGE_CONFIG.STAGE_2.PIG_LAUNCH_DURATION_SEC + PHYSICS.IFRAME_SEC;

          this.emitFx(FX_EVENTS.PIG_LAUNCH, {
            x: this.prodigal.x,
            y: this.prodigal.y,
            dirX: dir.x,
            dirY: dir.y,
          });
          this.emitNarrative(
            's2_pig_launch',
            'PRODIGAL',
            '으악!! 돼지한테 받혀 날아갔어!\n진흙탕에 굴러 배가 더 고파졌어…!',
            1800,
            { x: this.prodigal.x, y: this.prodigal.y }
          );
          break;
        } else if (
          (ent.type === 'creditor' || ent.type === 'pursuer_creditor') &&
          this.prodigal.invuln <= 0
        ) {
          this.resetToCheckpoint('caught');
          return;
        }
      }

      if (this.stats.hunger <= 0) {
        this.starvationTimer += dt;
        if (this.starvationTimer >= STAGE_CONFIG.STAGE_2.STARVATION_GRACE_SEC) {
          this.resetToCheckpoint('starved');
          return;
        }
      } else {
        this.starvationTimer = 0;
      }

      if (this.stage === 'STAGE_2_1') {
        if (Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y) <= this.goal.radius) {
          this.enterStage('STAGE_2_2');
        }
        return;
      }

      // STAGE_2_2 Mirage Father + House crumble climax (within <= 36px of waving Father)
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
    // CHAPTER 3 (STAGE_3_1 & STAGE_3_2): Cactus, Dust Devils, 4 Mirages & Ridge
    // -----------------------------------------------------------------------
    if (chapter === 3) {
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

        if ((ent.type === 'cactus' || ent.type === 'dust_devil') && this.prodigal.invuln <= 0) {
          const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES[ent.type]);
          if (aabbOverlap(playerBox, entBox)) {
            const dir = unitVectorAway(this.prodigal.x, this.prodigal.y, ent.x, ent.y);
            const kb =
              ent.type === 'cactus'
                ? STAGE_CONFIG.STAGE_3.CACTUS_KNOCKBACK_PX
                : 30;
            this.moveProdigalSubstepped(dir.x * kb, dir.y * kb);
            this.prodigal.staggerSec = STAGE_CONFIG.STAGE_3.CACTUS_STAGGER_SEC;
            this.prodigal.invuln = PHYSICS.IFRAME_SEC;

            if (ent.type === 'cactus') {
              this.emitFx(FX_EVENTS.THORN_PRICK, { x: ent.x, y: ent.y });
              this.emitNarrative(
                's3_cactus_hit',
                'PRODIGAL',
                '아야! 강풍에 밀려 가시에 찔렸어!\n바람 반대쪽으로 더 힘을 모아줘!',
                1800,
                { x: this.prodigal.x, y: this.prodigal.y }
              );
            } else {
              this.emitFx(FX_EVENTS.THORN_PRICK, { x: ent.x, y: ent.y });
            }
            break;
          }
        }
      }

      if (this.stage === 'STAGE_3_1') {
        if (Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y) <= this.goal.radius) {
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
    // CHAPTER 4 (STAGE_4_1 & STAGE_4_2): Zero-Reset 64px Slide, 40-Shadow Horde & Father
    // -----------------------------------------------------------------------
    if (chapter === 4) {
      for (const ent of this.entities) {
        if (ent.hidden || ent.type !== 'accuser_shadow') continue;
        const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.accuser_shadow);
        if (aabbOverlap(playerBox, entBox) && this.prodigal.invuln <= 0 && !this.shadowSlideState) {
          this.shadowHits += 1;
          const dir = unitVectorAway(this.prodigal.x, this.prodigal.y, ent.x, ent.y, 0, 1);
          this.shadowSlideState = {
            elapsedSec: 0,
            durationSec: STAGE_CONFIG.STAGE_4.SHADOW_SLIDE_SEC,
            dirX: dir.x,
            dirY: dir.y,
            totalDistPx: STAGE_CONFIG.STAGE_4.SHADOW_KNOCKBACK_PX,
            movedDistPx: 0,
          };
          // Immediate initial substep so displacement starts on contact frame
          this.stepShadowSlide(Math.min(dt, 1 / 60));
          this.prodigal.staggerSec = STAGE_CONFIG.STAGE_4.SHADOW_SLIDE_SEC;
          this.prodigal.invuln = STAGE_CONFIG.STAGE_4.SHADOW_INVULN_SEC;
          ent.hitCooldownSec = 1.0;

          const line = SHADOW_LINES[this.shadowLineIdx % SHADOW_LINES.length];
          this.shadowLineIdx += 1;
          this.emitFx(FX_EVENTS.SHADOW_HIT, { x: ent.x, y: ent.y, tagIdx: ent.tagIdx });
          this.emitNarrative(line.eventKey, 'ACCUSER', line.text, line.durationMs, {
            x: ent.x,
            y: ent.y,
          });
          break;
        }
      }

      if (this.stage === 'STAGE_4_1') {
        if (Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y) <= this.goal.radius) {
          this.enterStage('STAGE_4_2');
        }
        return;
      }

      // STAGE_4_2 40-shadow courtyard encirclement trigger (once inside open courtyard y <= 252 / distGoal <= 44)
      const distGoal = Math.hypot(this.prodigal.x - this.goal.x, this.prodigal.y - this.goal.y);
      if (this.prodigal.y <= 252 && distGoal <= 44) {
        this.startStage4Encirclement();
      }
    }
  }

  // -------------------------------------------------------------------------
  // Checkpoint Reset (Permanent Gate Latch + Pursuer Spawn-Camp Guard)
  // -------------------------------------------------------------------------

  resetToCheckpoint(reason) {
    this.pigLaunchState = null;
    this.shadowSlideState = null;
    this.prodigal.x = this.activeCheckpoint.x;
    this.prodigal.y = this.activeCheckpoint.y;
    this.prodigal.z = 0;
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.stunned = false;
    this.prodigal.staggerSec = 0;
    this.prodigal.anim = 'idle';
    this.prodigal.invuln = PHYSICS.RESPAWN_INVULN_SEC;
    this.mirageSlowSec = 0;

    // Clean up dynamically spawned ambush hazards so they never camp corridors post-reset
    this.entities = this.entities.filter((e) => !e.isAmbushSpawn);

    // Restore crumble_tiles & mid-telegraph ambush traps (NOTE: switch_plate & gate_door NEVER reset!)
    for (const ent of this.entities) {
      if (ent.type === 'crumble_tile') {
        ent.state = 'intact';
        ent.anim = 'intact';
        ent.timerSec = 0;
      } else if (ent.type === 'trap_ambush' && ent.state === 'telegraph') {
        ent.state = 'armed';
        ent.anim = 'armed';
        ent.timerSec = 0;
      }
    }

    const chapter = getChapterNumber(this.stage);
    if (chapter === 2) {
      this.stats.hunger = STAGE_CONFIG.STAGE_2.INITIAL_HUNGER;
      this.stats.speedMul = 1.0;
      this.starvationTimer = 0;
      this.hungerLowWarned = false;
      // Pursuer Spawn-Camp Guard (MASTER_PLAN.md §3.2): clear breadcrumbs & despawn for 2.5s
      this.breadcrumbs = [];
      this.pursuerAnchor = { ...this.activeCheckpoint };
      for (const ent of this.entities) {
        if (ent.type === 'pursuer_creditor') {
          ent.hidden = true;
          ent.x = this.activeCheckpoint.x;
          ent.y = this.activeCheckpoint.y;
          ent.spawnTimerSec = STAGE_CONFIG.STAGE_2.PURSUER_SPAWN_DELAY_SEC;
        }
      }
    } else if (chapter === 3) {
      this.stats.speedMul = 1.0;
    }

    this.emitFx(FX_EVENTS.CHECKPOINT_RESET, {
      reason,
      x: this.prodigal.x,
      y: this.prodigal.y,
    });

    if (reason === 'crumble') {
      if (chapter === 1) {
        this.emitNarrative(
          's1_crumble_fall',
          'PRODIGAL',
          '앗! 낡은 대리석 발판이 무너졌어!\n이정표에서 다시 걸어가자!',
          2000,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      } else if (chapter === 2) {
        this.emitNarrative(
          's2_crumble_fall',
          'PRODIGAL',
          '진흙 구덩이에 빠졌어…!\n흔들리는 널빤지는 빨리 건너자!',
          2000,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      } else {
        this.emitNarrative(
          's3_crumble_fall',
          'PRODIGAL',
          '발밑 사암 절벽이 무너졌어!\n흔들리는 발판은 멈추지 말고 건너자!',
          2000,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }
    } else if (reason === 'caught') {
      this.emitNarrative(
        's2_caught_reset',
        'CREDITOR',
        '잡았다 이놈! 어딜 도망가려 해!\n다시 돼지우리 구석으로 들어가!',
        2200,
        { x: this.prodigal.x, y: this.prodigal.y }
      );
    } else if (reason === 'starved') {
      this.emitNarrative(
        's2_starved_reset',
        'PRODIGAL',
        '배고픔에 기력이 다해 쓰러졌어…\n열매를 챙겨 먹으며 다시 뛰자!',
        2200,
        { x: this.prodigal.x, y: this.prodigal.y }
      );
    }
  }

  // -------------------------------------------------------------------------
  // Stage 1-2 9.5s 4-Beat Golden Throne Bankruptcy Climax (MASTER_PLAN.md §4.2)
  // -------------------------------------------------------------------------

  startStage1BankruptcyClimax() {
    this.delayedNarratives = [];
    this.phase = 'BANKRUPTCY_CLIMAX';
    this.climaxBeat = 1;
    this.climaxElapsedSec = 0;
    this.climaxDrainTimer = 0;
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.anim = 'idle';
    this.prodigal.facing = 'down';

    // Spawn cheering feast crowd on walkable Throne Hall tiles around Prodigal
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

    const hostSubject = withSubjectParticle(this.getHostNickname());
    this.emitNarrative(
      's1_climax_cheer',
      'FALSE_FRIEND',
      `오늘도 ${hostSubject} 쏜다!!\n마시자~! 끝까지 부어라!!`,
      2600,
      { x: this.prodigal.x, y: this.prodigal.y - 16 }
    );
  }

  stepStage1Climax(dt) {
    const b1End = STAGE_CONFIG.STAGE_1.CLIMAX_BEAT1_CHEER_SEC; // 2.8s
    const b2End = b1End + STAGE_CONFIG.STAGE_1.CLIMAX_BEAT2_SCATTER_SEC; // 5.2s
    const b3End = b2End + STAGE_CONFIG.STAGE_1.CLIMAX_BEAT3_SPOTLIGHT_SEC; // 7.8s
    const b4End = b3End + STAGE_CONFIG.STAGE_1.CLIMAX_BEAT4_DROP_SEC; // 9.5s

    this.climaxElapsedSec += dt;
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;

    // Beat 1 (0.0 ~ 2.8s): Crowd cheers & drains wealth past -₩ 9,999,999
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

    // Beat 2 (2.8 ~ 5.2s): Cold betrayal & all NPCs scatter off-screen
    if (this.climaxElapsedSec < b2End) {
      if (this.climaxBeat < 2) {
        this.climaxBeat = 2;
        this.stats.wealth = Math.min(this.stats.wealth, STAGE_CONFIG.STAGE_1.CLIMAX_TARGET_DEBT);
        this.emitFx(FX_EVENTS.BANKRUPT, { wealth: this.stats.wealth });
        this.emitNarrative(
          's1_climax_betray',
          'FALSE_FRIEND',
          '뭐야? 빈털터리잖아?\n돈 없으면 당장 꺼져!',
          2300,
          { x: this.prodigal.x, y: this.prodigal.y - 16 }
        );
      }

      for (const ent of this.entities) {
        if (ent.hidden) continue;
        if (
          ent.type === 'false_friend' ||
          ent.type === 'party_dancer' ||
          ent.type === 'temptress'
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

    // Beat 3 (5.2 ~ 7.8s): Lights out -> isolated ragged Prodigal under solo circular spotlight
    if (this.climaxElapsedSec < b3End) {
      if (this.climaxBeat < 3) {
        this.climaxBeat = 3;
        for (const ent of this.entities) {
          if (ent.type !== 'throne' && ent.type !== 'gate_door' && ent.type !== 'switch_plate') {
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
          '다 탕진했는데 큰 흉년마저 들었어…\n아무도 내게 주는 자가 없구나.',
          2500,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }
      return;
    }

    // Beat 4 (7.8 ~ 9.5s): Floor collapses beneath ragged Prodigal -> falls into STAGE_2_1
    if (this.climaxElapsedSec < b4End) {
      if (this.climaxBeat < 4) {
        this.climaxBeat = 4;
        this.emitFx(FX_EVENTS.FLOOR_DROP, { x: this.prodigal.x, y: this.prodigal.y });
        this.emitNarrative(
          's1_climax_drop',
          'NARRATOR',
          '화려했던 거짓 바닥이 무너져 내리며\n가장 낮은 진흙탕으로 추락합니다…',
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
  // Stage 2-2 Waving Father + Mirage House Crumble Climax -> STAGE2_REPENT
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
    this.prodigal.stunned = false;
    this.prodigal.facing = 'up';
    this.prodigal.anim = 'idle';

    for (const ent of this.entities) {
      if (ent.type === 'pursuer_creditor' || ent.type === 'pig' || ent.type === 'creditor') {
        ent.hidden = true;
      } else if (ent.type === 'mirage_house') {
        // Keep intact initially (~0.8s) so player clearly sees the waving Father & house during s2_mirage_joy!
        ent.state = 'intact';
        ent.anim = 'intact';
      }
    }

    this.emitNarrative(
      's2_mirage_joy',
      'PRODIGAL',
      '아버지…?! 저기 집 앞에서\n아버지가 손을 흔들고 계셔!!',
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
  // Stage 3 Sandstorm & Repentance Ridge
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
          'SYSTEM',
          '[주의] 모래폭풍 방향이 바뀝니다!\n반대 방향으로 함께 버티세요!',
          1200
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
  // Stage 4-2 40-Shadow Horde, Barefoot Father Rescue & 12.0s Restoration
  // -------------------------------------------------------------------------

  spawnHordeWave(startIdx, count, startRadius, targetRadius) {
    const cx = this.prodigal.x;
    const cy = this.prodigal.y;
    for (let i = 0; i < count; i += 1) {
      const globalIdx = startIdx + i;
      const angle = (Math.PI * 2 * i) / count + (startIdx * 0.21);
      const tx = Math.max(316, Math.min(452, cx + Math.cos(angle) * targetRadius));
      const ty = Math.max(132, Math.min(300, cy + Math.sin(angle) * (targetRadius * 0.86)));
      this.entities.push({
        id: `horde_${globalIdx}`,
        type: 'accuser_shadow',
        behavior: 'horde_swarm',
        x: cx + Math.cos(angle) * startRadius,
        y: cy + Math.sin(angle) * startRadius,
        targetX: tx,
        targetY: ty,
        jitterSeed: globalIdx * 1.37,
        tagIdx: globalIdx % SHADOW_GUILT_TAGS.length,
        facing: Math.sin(angle) < 0 ? 'down' : 'up',
        anim: 'walk',
        hidden: false,
      });
    }
  }

  startStage4Encirclement() {
    this.shadowSlideState = null;
    this.phase = 'ENCIRCLEMENT_STUN';
    this.encircleElapsedSec = 0;
    this.despairSent = false;
    this.hordeWavesSpawned = { wave2: false, wave3: false };
    this.prodigal.stunned = true;
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.anim = 'idle';
    this.prodigal.facing = 'down';

    // Hide earlier valley shadows so the 40-shadow 3-wave courtyard horde is exact & clean
    for (const ent of this.entities) {
      if (ent.type === 'accuser_shadow') {
        ent.hidden = true;
      }
    }

    // Wave 1 (10 inner-ring shadows closing in immediately)
    this.spawnHordeWave(0, STAGE_CONFIG.STAGE_4.WAVE1_RING_COUNT, 78, 28);

    this.emitNarrative(
      's4_horde_swarm',
      'ACCUSER',
      '어딜 도망가! 사방이 네 죄악이다!\n절대 저 문턱은 한 발짝도 못 넘어!',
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
        y: 108,
        facing: 'down',
        anim: 'idle',
        hidden: false,
      };
      this.entities.push(father);
    }
    return father;
  }

  stepStage4Climax(dt) {
    // 1. ENCIRCLEMENT_STUN: 3.2s Wave 1..3 40-shadow swarm build + 2.6s despair hold (5.8s total)
    if (this.phase === 'ENCIRCLEMENT_STUN') {
      const swarmSec = STAGE_CONFIG.STAGE_4.HORDE_SWARM_BUILD_SEC; // 3.2s
      const totalStunSec = swarmSec + STAGE_CONFIG.STAGE_4.DESPAIR_HOLD_SEC; // 5.8s
      this.encircleElapsedSec += dt;

      const extraTotal = STAGE_CONFIG.STAGE_4.HORDE_EXTRA_COUNT; // 30
      const wave2Count = Math.floor(extraTotal / 2); // 15
      const wave3Count = extraTotal - wave2Count;    // 15

      if (!this.hordeWavesSpawned.wave2 && this.encircleElapsedSec >= 0.85) {
        this.hordeWavesSpawned.wave2 = true;
        this.spawnHordeWave(STAGE_CONFIG.STAGE_4.WAVE1_RING_COUNT, wave2Count, 112, 46);
      }
      if (!this.hordeWavesSpawned.wave3 && this.encircleElapsedSec >= 1.70) {
        this.hordeWavesSpawned.wave3 = true;
        this.spawnHordeWave(
          STAGE_CONFIG.STAGE_4.WAVE1_RING_COUNT + wave2Count,
          wave3Count,
          136,
          64
        );
      }

      // Writhing inward swarm motion across all 40 shadows
      for (const ent of this.entities) {
        if (ent.behavior === 'horde_swarm' && !ent.hidden) {
          const jx = Math.sin(this.elapsedSec * 9 + ent.jitterSeed) * 1.6;
          const jy = Math.cos(this.elapsedSec * 8 + ent.jitterSeed) * 1.4;
          ent.x += (ent.targetX + jx - ent.x) * Math.min(1, 5.2 * dt);
          ent.y += (ent.targetY + jy - ent.y) * Math.min(1, 5.2 * dt);
        }
      }

      if (!this.despairSent && this.encircleElapsedSec >= swarmSec) {
        this.despairSent = true;
        this.emitNarrative(
          's4_despair_hold',
          'PRODIGAL',
          '맞아… 난 아들이라 불릴 자격이 없어.\n내 힘으론 도저히 들어갈 수 없어…',
          2600,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }

      if (this.encircleElapsedSec >= totalStunSec) {
        this.phase = 'FATHER_RESCUE';
        this.fatherRescueElapsedSec = 0;
        this.fatherImpactSent = false;
        this.tripleShockSent = false;
        this.shockwaves = [];
        this.shockwavesSpawned = [false, false, false];

        const father = this.getOrSpawnFatherEntity();
        this.fatherSprintOrigin = { x: father.x, y: father.y };
        father.facing = 'down';
        father.anim = 'walk';

        this.emitFx(FX_EVENTS.GATE_LIGHT_BURST, { x: father.x, y: father.y });
        this.emitNarrative(
          's4_father_sprint',
          'FATHER',
          '내 아들아!! 내 사랑하는 아들아!!\n아직 거리가 먼데도 내가 너를 보았단다!',
          3000,
          { x: father.x, y: father.y }
        );
      }
      return;
    }

    // 2. FATHER_RESCUE: 3.0s barefoot sprint + 0.4s impact freeze + 3.7s triple shockwave (7.1s total)
    if (this.phase === 'FATHER_RESCUE') {
      const sprintSec = STAGE_CONFIG.STAGE_4.FATHER_SPRINT_SEC;         // 3.0s
      const freezeEnd = sprintSec + STAGE_CONFIG.STAGE_4.IMPACT_FREEZE_SEC; // 3.4s
      const totalRescueSec = freezeEnd + STAGE_CONFIG.STAGE_4.TRIPLE_SHOCKWAVE_SEC; // 7.1s

      this.fatherRescueElapsedSec += dt;
      const father = this.getOrSpawnFatherEntity();
      const embraceX = this.prodigal.x - 12;
      const embraceY = this.prodigal.y - 1;

      if (this.fatherRescueElapsedSec < sprintSec) {
        const u = Math.min(1, this.fatherRescueElapsedSec / sprintSec);
        father.x = this.fatherSprintOrigin.x + (embraceX - this.fatherSprintOrigin.x) * u;
        father.y = this.fatherSprintOrigin.y + (embraceY - this.fatherSprintOrigin.y) * u;
        const dx = embraceX - this.fatherSprintOrigin.x;
        const dy = embraceY - this.fatherSprintOrigin.y;
        father.facing = Math.abs(dy) >= Math.abs(dx) ? (dy >= 0 ? 'down' : 'up') : (dx >= 0 ? 'right' : 'left');
        father.anim = 'walk';
        return;
      }

      // Snap to side-by-side embrace at t = 3.0s
      father.x = embraceX;
      father.y = embraceY;
      father.facing = 'right';
      father.anim = 'idle';
      this.prodigal.facing = 'left';
      this.prodigal.anim = 'idle';

      if (!this.fatherImpactSent) {
        this.fatherImpactSent = true;
        this.emitFx(FX_EVENTS.FATHER_RESCUE, { x: this.prodigal.x, y: this.prodigal.y });
        this.emitNarrative(
          's4_shockwave',
          'NARRATOR',
          '아버지가 맨발로 달려와 목을 안고 입 맞추자\n수많은 정죄의 어둠이 빛으로 흩어집니다!',
          3700,
          { x: this.prodigal.x, y: this.prodigal.y - 12 }
        );
      }

      // 0.4s impact freeze before shockwave rings erupt
      if (this.fatherRescueElapsedSec < freezeEnd) {
        return;
      }

      // 3.7s Triple Golden Shockwave (rings at +0.0s, +0.75s, +1.50s) disintegrating all 40 shadows radially
      const shockElapsed = this.fatherRescueElapsedSec - freezeEnd;
      if (!this.tripleShockSent) {
        this.tripleShockSent = true;
        this.emitFx(FX_EVENTS.TRIPLE_SHOCKWAVE, { x: this.prodigal.x, y: this.prodigal.y });
      }

      const ringTriggers = [0, 0.75, 1.50];
      ringTriggers.forEach((triggerAt, idx) => {
        if (!this.shockwavesSpawned[idx] && shockElapsed >= triggerAt) {
          this.shockwavesSpawned[idx] = true;
          this.shockwaves.push({ x: this.prodigal.x, y: this.prodigal.y, r: 6 });
        }
      });

      let leadingRadius = 0;
      for (const sw of this.shockwaves) {
        sw.r += 115 * dt;
        if (sw.r > leadingRadius) leadingRadius = sw.r;
      }
      this.shockwaves = this.shockwaves.filter((sw) => sw.r <= 280);

      for (const ent of this.entities) {
        if (ent.type === 'accuser_shadow' && !ent.hidden) {
          const d = Math.hypot(ent.x - this.prodigal.x, ent.y - this.prodigal.y);
          if (d <= leadingRadius) {
            ent.hidden = true;
          }
        }
      }

      if (this.fatherRescueElapsedSec >= totalRescueSec) {
        for (const ent of this.entities) {
          if (ent.type === 'accuser_shadow') ent.hidden = true;
        }
        this.shockwaves = [];
        this.prodigal.stunned = false;
        this.phase = 'RESTORATION_CUTSCENE';
        this.phaseTimerSec = STAGE_CONFIG.STAGE_4.RESTORATION_OUTRO_SEC; // 12.0s (4.0s x 3 lines)
        this.restoreStepFlags = { confess: false, robe: false, feast: false };
      }
      return;
    }

    // 3. RESTORATION_CUTSCENE: 4.0s x 3 lines = 12.0s unhurried pacing -> EPILOGUE
    if (this.phase === 'RESTORATION_CUTSCENE') {
      this.phaseTimerSec -= dt;
      const lineSec = STAGE_CONFIG.STAGE_4.RESTORATION_LINE_SEC; // 4.0s
      const total = STAGE_CONFIG.STAGE_4.RESTORATION_OUTRO_SEC;  // 12.0s
      const elapsed = total - this.phaseTimerSec;
      const father = this.getOrSpawnFatherEntity();

      // Line 1 (0.0s ~ 4.0s): Son's confession
      if (!this.restoreStepFlags.confess) {
        this.restoreStepFlags.confess = true;
        this.emitNarrative(
          's4_son_confess',
          'PRODIGAL',
          '아버지…! 제가 하늘과 아버지께 죄를 지어\n더는 아들이라 불릴 자격이 없습니다…',
          4000,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }

      // Line 2 (4.0s ~ 8.0s): Best robe, ring & sandals restoration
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
          '그만하거라! 제일 좋은 옷을 내어다 입히고\n손에 가락지를, 발에 새 신을 신기라!',
          4000,
          { x: father.x, y: father.y }
        );
      }

      // Line 3 (8.0s ~ 12.0s): Walk side-by-side through courtyard gateway to Banquet Table (384, 68)
      if (elapsed >= lineSec * 2) {
        if (!this.restoreStepFlags.feast) {
          this.restoreStepFlags.feast = true;
          this.emitNarrative(
            's4_restore_feast',
            'FATHER',
            '살진 송아지를 잡으라! 이 내 아들은\n죽었다가 살아났고 잃었다가 다시 얻었노라!',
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
