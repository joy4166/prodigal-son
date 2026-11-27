// server/game-sim.mjs
// Authoritative 30Hz game simulation, Stage 1-4 map collision & entity behaviors,
// full Luke 15 narrative event progression, and cooperative sync prompts.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ARCADE_STAGES,
  DIRS,
  ENTITY_HITBOXES,
  FX_EVENTS,
  GAME_WIDTH,
  MAP_PIXEL_HEIGHT,
  MAP_PIXEL_WIDTH,
  MAP_TILE_HEIGHT,
  MAP_TILE_WIDTH,
  PHYSICS,
  PLAYER_HITBOX,
  PROMPT_IDS,
  STAGE_CONFIG,
  STAGE_META,
  TILE_SIZE,
  WIND_VECTORS_8,
  aabbOverlap,
  calculateStage1DebtDrain,
  calculateStage2SpeedMultiplier,
  getWorldAABB,
} from '../shared/constants.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MAPS_DIR = path.resolve(__dirname, '..', 'public', 'assets', 'maps');

/** @type {Map<string, object>} Cached stage map JSONs so 60 concurrent rooms do zero disk I/O */
const STAGE_MAP_CACHE = new Map();

export function loadStageMapData(stageId) {
  if (STAGE_MAP_CACHE.has(stageId)) {
    return STAGE_MAP_CACHE.get(stageId);
  }
  const mapNum = STAGE_META[stageId]?.mapId || 'stage1';
  const filePath = path.join(MAPS_DIR, `${mapNum}.json`);
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    STAGE_MAP_CACHE.set(stageId, parsed);
    return parsed;
  } catch {
    const fallback = {
      id: stageId,
      title: STAGE_META[stageId]?.title || stageId,
      width: MAP_TILE_WIDTH,
      height: MAP_TILE_HEIGHT,
      tileSize: TILE_SIZE,
      layers: {
        ground: new Array(MAP_TILE_WIDTH * MAP_TILE_HEIGHT).fill(1),
        props: new Array(MAP_TILE_WIDTH * MAP_TILE_HEIGHT).fill(0),
        collision: new Array(MAP_TILE_WIDTH * MAP_TILE_HEIGHT).fill(0),
      },
      spawn: { x: 160, y: 912 },
      midCheckpoint: { x: 160, y: 480 },
      goalY: 96,
      placements: [],
    };
    return fallback;
  }
}

const PROLOGUE_STEPS = Object.freeze([
  { cutIndex: 0, promptId: PROMPT_IDS.PROLOGUE_CUT_0 },
  { cutIndex: 1, promptId: PROMPT_IDS.PROLOGUE_CUT_1 },
  { cutIndex: 2, promptId: PROMPT_IDS.PROLOGUE_CUT_2 },
  { cutIndex: 3, promptId: PROMPT_IDS.PROLOGUE_CUT_3 },
  { cutIndex: 3, promptId: PROMPT_IDS.PROLOGUE_ACCEPT },
]);

const EPILOGUE_STEPS = Object.freeze([
  { cutIndex: 0, promptId: PROMPT_IDS.EPILOGUE_CUT_0 },
  { cutIndex: 1, promptId: PROMPT_IDS.EPILOGUE_CUT_1 },
  { cutIndex: 2, promptId: PROMPT_IDS.EPILOGUE_CUT_2 },
  { cutIndex: 3, promptId: PROMPT_IDS.EPILOGUE_CUT_3 },
  { cutIndex: 3, promptId: PROMPT_IDS.EPILOGUE_COMPLETE },
]);

// Canonical Korean lines matching docs/NARRATIVE_SCRIPT.md v1.1 1-to-1
const STAGE_START_LINES = Object.freeze({
  STAGE_1: {
    eventKey: 's1_start',
    speaker: 'PRODIGAL',
    durationMs: 2800,
    text: '돈도 많고 자유도 얻었어!\n저 북쪽 황금 왕좌가 내 자리야!',
  },
  STAGE_2: {
    eventKey: 's2_start',
    speaker: 'PRODIGAL',
    durationMs: 2800,
    text: '배가 너무 고파 걸음조차 무거워…\n돼지 치는 일이라도 해야 살 수 있어.',
  },
  STAGE_3: {
    eventKey: 's3_start',
    speaker: 'PRODIGAL',
    durationMs: 2800,
    text: '집으로 가는 광야에 폭풍이 분다!\n서로의 방향을 믿고 함께 버텨야 해!',
  },
  STAGE_4: {
    eventKey: 's4_start',
    speaker: 'PRODIGAL',
    durationMs: 2800,
    text: '집이 가까워질수록 발걸음이 떨려…\n아버지가 과연 나를 받아주실까?',
  },
});

const CAROB_LINES = Object.freeze([
  {
    eventKey: 's2_carob_1',
    text: '돼지가 먹는 쥐엄나무 열매라도\n삼켜야 겨우 버틸 수 있어…',
    durationMs: 2200,
  },
  {
    eventKey: 's2_carob_2',
    text: '입안이 떫고 쓰지만…\n지금 내겐 이것밖에 없구나.',
    durationMs: 2200,
  },
  {
    eventKey: 's2_carob_3',
    text: '아버지 집 품꾼들은 양식이 풍족한데\n나는 여기서 주려 죽는구나…',
    durationMs: 2500,
  },
]);

const SHADOW_LINES = Object.freeze([
  {
    eventKey: 's4_shadow_1',
    text: '네가 감히 어떤 얼굴로\n그 대문을 넘으려 해?',
    durationMs: 2000,
  },
  {
    eventKey: 's4_shadow_2',
    text: '아버지 가슴에 못을 박고\n살림을 다 날린 죄인 주제에!',
    durationMs: 2000,
  },
  {
    eventKey: 's4_shadow_3',
    text: '품꾼은커녕 문전박대당해\n돌에 맞아 쫓겨날 거야!',
    durationMs: 2000,
  },
  {
    eventKey: 's4_shadow_4',
    text: '넌 이미 끝났어.\n그 더러운 진흙 냄새는 안 지워져!',
    durationMs: 2000,
  },
]);

function createMulberry32(seed) {
  let t = (Number(seed) >>> 0) || 0x6d2b79f5;
  return function nextRandom() {
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class GameSim {
  /**
   * @param {object} [opts]
   * @param {string} [opts.roomCode='SIM0']
   * @param {number} [opts.playerCount=1]
   * @param {string} [opts.initialStage='PROLOGUE']
   * @param {string} [opts.stage]
   * @param {number} [opts.windSeed=20261128]
   * @param {() => number[]} [opts.getConnectedSlots]
   * @param {() => string[]} [opts.getPlayerNicknames]
   * @param {(event: object) => void} [opts.onEvent]
   */
  constructor(opts = {}) {
    const {
      roomCode = 'SIM0',
      playerCount = 1,
      initialStage,
      stage,
      windSeed = 20261128,
      getConnectedSlots,
      getPlayerNicknames,
      onEvent,
    } = opts;

    this.roomCode = roomCode;
    this.playerCount = Math.max(1, Number(playerCount) || 1);
    this.windSeed = Number.isFinite(Number(windSeed)) ? Number(windSeed) : 20261128;
    this.rng = createMulberry32(this.windSeed);

    const defaultSlots = Array.from({ length: this.playerCount }, (_, i) => i);
    this.getConnectedSlots = getConnectedSlots || (() => defaultSlots);
    this.getPlayerNicknames =
      getPlayerNicknames || (() => defaultSlots.map((i) => `순례자${i + 1}`));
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
    this.phase = 'ROLE_INTRO';
    this.phaseTimerSec = 0;
    this.mapData = null;

    // Comic / Prompt state
    this.comicStepIndex = 0;
    this.activePromptId = null;
    this.confirmedSlots = new Set();
    this.lastPromptNarrative = null;

    // World & checkpoint state
    this.spawn = { x: GAME_WIDTH / 2, y: 912 };
    this.midCheckpoint = { x: GAME_WIDTH / 2, y: 480 };
    this.activeCheckpoint = { ...this.spawn };
    this.midCheckpointReached = false;
    this.goalY = 96;

    this.prodigal = {
      x: 160,
      y: 912,
      vx: 0,
      vy: 0,
      facing: 'up',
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

    // Stage-specific narrative / gimmick trackers
    this.temptressHitCount = 0;
    this.friendHitCount = 0;
    this.wealthHalfWarned = false;
    this.wealthLowWarned = false;
    this.throneDrainSent = false;
    this.bankruptStage2Sent = false;
    this.throneDrainTimer = 0;
    this.bankruptOutroTimer = 0;

    this.hungerMidWarned = false;
    this.hungerLowWarned = false;
    this.starvationTimer = 0;
    this.carobLineIdx = 0;

    this.windCycleElapsed = 0;
    this.currentWindIndex = 0;
    this.nextWindIndex = 1;
    this.windWarnSent = false;
    this.mirageSlowSec = 0;
    this.mirageHitCount = 0;

    this.shadowLineIdx = 0;
    this.embraceHoldSec = 0;
    this.restoreStepFlags = { confess: false, robe: false, feast: false };
    this.shockwave = null;
    this.entities = [];
    this.delayedNarratives = [];

    const targetStartStage = initialStage || stage || 'PROLOGUE';
    this.enterStage(targetStartStage, { initial: true });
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
        anim: 'idle',
        state: undefined,
        hidden: false,
      };

      if (p.type === 'luxury_chest') ent.state = 'closed';
      else if (p.type === 'mirage_house') ent.state = 'intact';
      else if (p.type === 'carob_pod' || p.type === 'throne' || p.type === 'banquet_table') {
        ent.state = 'idle';
      }

      if (ent.behavior === 'patrol_x') {
        ent.minX = Number(p.minX ?? p.x - 48);
        ent.maxX = Number(p.maxX ?? p.x + 48);
        ent.speed = Number(p.speed ?? 46);
        ent.dirX = idx % 2 === 0 ? 1 : -1;
        ent.facing = ent.dirX > 0 ? 'right' : 'left';
        ent.anim = 'walk';
      } else if (ent.behavior === 'patrol_y') {
        ent.minY = Number(p.minY ?? p.y - 48);
        ent.maxY = Number(p.maxY ?? p.y + 48);
        ent.speed = Number(p.speed ?? 46);
        ent.dirY = idx % 2 === 0 ? 1 : -1;
        ent.facing = ent.dirY > 0 ? 'down' : 'up';
        ent.anim = 'walk';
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
      }

      return ent;
    });
  }

  enterStage(nextStage, { initial = false } = {}) {
    this.stage = nextStage;
    this.stageElapsedSec = 0;
    this.confirmedSlots.clear();
    this.activePromptId = null;
    this.lastPromptNarrative = null;
    this.shockwave = null;
    this.embraceHoldSec = 0;
    this.delayedNarratives = [];
    this.entities = [];
    this.midCheckpointReached = false;

    if (nextStage === 'PROLOGUE') {
      this.phase = 'ROLE_INTRO';
      this.mapData = null;
      this.comicStepIndex = 0;
      this.activePromptId = PROLOGUE_STEPS[0].promptId;
      this.stats = { wealth: 0, temptationHits: 0 };
      if (!initial) this.emitComicState();
      return;
    }

    if (nextStage === 'EPILOGUE') {
      this.phase = 'ROLE_INTRO';
      this.mapData = null;
      this.comicStepIndex = 0;
      this.activePromptId = EPILOGUE_STEPS[0].promptId;
      if (!initial) this.emitComicState();
      return;
    }

    if (nextStage === 'COMPLETE') {
      this.phase = 'PLAYING';
      this.mapData = null;
      if (!initial) this.emitGameComplete();
      return;
    }

    // Load authoritative Stage 1..4 map JSON & placements
    const map = loadStageMapData(nextStage);
    this.mapData = map;
    this.phase = 'ROLE_INTRO';
    this.phaseTimerSec = PHYSICS.ROLE_INTRO_SEC;

    this.spawn = { x: map.spawn?.x ?? 160, y: map.spawn?.y ?? 912 };
    this.midCheckpoint = { x: map.midCheckpoint?.x ?? 160, y: map.midCheckpoint?.y ?? 480 };
    this.activeCheckpoint = { ...this.spawn };
    this.goalY = map.goalY ?? 96;

    this.prodigal = {
      x: this.spawn.x,
      y: this.spawn.y,
      vx: 0,
      vy: 0,
      facing: 'up',
      anim: 'idle',
      spriteKey: nextStage === 'STAGE_1' ? 'prodigal_rich' : 'prodigal_ragged',
      invuln: 0,
      stunned: false,
      staggerSec: 0,
    };

    this.entities = this.instantiatePlacements(map.placements);

    if (nextStage === 'STAGE_1') {
      this.stats = {
        wealth: STAGE_CONFIG.INITIAL_WEALTH,
        temptationHits: 0,
      };
      this.temptressHitCount = 0;
      this.friendHitCount = 0;
      this.wealthHalfWarned = false;
      this.wealthLowWarned = false;
      this.throneDrainSent = false;
      this.bankruptStage2Sent = false;
      this.throneDrainTimer = 0;
      this.bankruptOutroTimer = 0;
    } else if (nextStage === 'STAGE_2') {
      this.stats = {
        hunger: STAGE_CONFIG.STAGE_2.INITIAL_HUNGER,
        speedMul: 1.0,
      };
      this.hungerMidWarned = false;
      this.hungerLowWarned = false;
      this.starvationTimer = 0;
      this.carobLineIdx = 0;
    } else if (nextStage === 'STAGE_3') {
      // Deterministic PRNG reset per stage entry when windSeed provided so Stage 3 wind tests are 100% reproducible
      this.rng = createMulberry32(this.windSeed);
      this.currentWindIndex = Math.floor(this.rng() * WIND_VECTORS_8.length);
      this.nextWindIndex = this.pickNextWindIndex(this.currentWindIndex);
      this.windCycleElapsed = 0;
      this.windWarnSent = false;
      this.mirageSlowSec = 0;
      this.mirageHitCount = 0;
      this.stats = {
        speedMul: 1.0,
        windDir: WIND_VECTORS_8[this.currentWindIndex].id,
        windWarnDir: null,
        windWarnSec: 0,
        inShelter: false,
      };
    } else if (nextStage === 'STAGE_4') {
      this.shadowLineIdx = 0;
      this.restoreStepFlags = { confess: false, robe: false, feast: false };
      this.stats = {
        speedMul: 1.0,
      };
    }

    if (!initial) {
      this.onEvent({ type: 'stage_changed', stage: nextStage });
    }
  }

  getComicStatePayload() {
    const steps = this.stage === 'PROLOGUE' ? PROLOGUE_STEPS : EPILOGUE_STEPS;
    const step = steps[Math.min(this.comicStepIndex, steps.length - 1)];
    return {
      sequence: this.stage,
      cutIndex: step.cutIndex,
      promptId: step.promptId,
      promptActive: true,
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

  getStageInitPayload(assignedDirsBySlot, effectiveDirsBySlot) {
    const meta = STAGE_META[this.stage] || STAGE_META.STAGE_1;
    return {
      stage: this.stage,
      phase: this.phase,
      stageTitle: meta.title,
      mapId: meta.mapId || 'stage1',
      assignedDirsBySlot,
      effectiveDirsBySlot,
      initialStats: { ...this.stats },
    };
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
      visibleEntities.push(item);
    }

    const snap = {
      tick: this.tickCount,
      serverTs: Date.now(),
      stage: this.stage,
      phase: this.phase,
      prodigal: {
        x: Math.round(this.prodigal.x * 10) / 10,
        y: Math.round(this.prodigal.y * 10) / 10,
        vx: Math.round(this.prodigal.vx * 10) / 10,
        vy: Math.round(this.prodigal.vy * 10) / 10,
        facing: this.prodigal.facing,
        anim: this.prodigal.anim,
        spriteKey: this.prodigal.spriteKey,
        invuln: this.prodigal.invuln > 0,
        stunned: Boolean(this.prodigal.stunned),
      },
      activeDirs: { ...this.activeDirs },
      stats: { ...this.stats },
      entities: visibleEntities,
    };

    if (this.shockwave) {
      snap.shockwave = {
        x: Math.round(this.shockwave.x),
        y: Math.round(this.shockwave.y),
        r: Math.round(this.shockwave.r * 10) / 10,
      };
    }

    return snap;
  }

  handleSyncConfirm(slotIndex, promptId) {
    if (!this.activePromptId || promptId !== this.activePromptId) {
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
        } else if (this.stage === 'STAGE_3' && this.activePromptId === PROMPT_IDS.STAGE3_REPENT) {
          this.emitStage3RepentPrompt();
        }
      }
      return false;
    }

    const completedPrompt = this.activePromptId;
    this.confirmedSlots.clear();

    if (this.stage === 'PROLOGUE') {
      if (this.comicStepIndex < PROLOGUE_STEPS.length - 1) {
        this.comicStepIndex += 1;
        this.activePromptId = PROLOGUE_STEPS[this.comicStepIndex].promptId;
        this.emitComicState();
      } else if (completedPrompt === PROMPT_IDS.PROLOGUE_ACCEPT) {
        this.activePromptId = null;
        this.stats.wealth = STAGE_CONFIG.INITIAL_WEALTH;
        this.emitFx(FX_EVENTS.WEALTH_DEPOSIT, { amount: STAGE_CONFIG.INITIAL_WEALTH });
        this.emitNarrative(
          'prologue_wealth_granted',
          'SYSTEM',
          '유산 ₩ 100,000,000 수령!\n이제 내 마음대로 살아볼 시간이야!',
          2600
        );
        this.enterStage('STAGE_1');
      }
      return true;
    }

    if (this.stage === 'EPILOGUE') {
      if (this.comicStepIndex < EPILOGUE_STEPS.length - 1) {
        this.comicStepIndex += 1;
        this.activePromptId = EPILOGUE_STEPS[this.comicStepIndex].promptId;
        this.emitComicState();
      } else if (completedPrompt === PROMPT_IDS.EPILOGUE_COMPLETE) {
        this.activePromptId = null;
        this.enterStage('COMPLETE');
      }
      return true;
    }

    if (this.stage === 'STAGE_3' && completedPrompt === PROMPT_IDS.STAGE3_REPENT) {
      this.activePromptId = null;
      this.lastPromptNarrative = null;
      this.emitNarrative(
        's3_repent_done',
        'NARRATOR',
        '진심 어린 고백과 함께 폭풍이 멎고,\n저 멀리 고향 언덕이 모습을 드러냅니다!',
        2600
      );
      this.enterStage('STAGE_4');
      return true;
    }

    return false;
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
  // Tile Collision & Hazard Helpers
  // -------------------------------------------------------------------------

  boxHitsTilePredicate(x, y, predicate) {
    if (!this.mapData?.layers) return false;
    const box = getWorldAABB(x, y, PLAYER_HITBOX);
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

  canOccupy(x, y) {
    if (x < 16 || x > MAP_PIXEL_WIDTH - 16 || y < 24 || y > MAP_PIXEL_HEIGHT - 12) {
      return false;
    }
    const collision = this.mapData?.layers?.collision;
    if (!collision) return true;
    return !this.boxHitsTilePredicate(x, y, (_tx, _ty, idx) => collision[idx] === 1);
  }

  touchesStage3Quicksand(x, y) {
    if (this.stage !== 'STAGE_3' || !this.mapData?.layers?.props) return false;
    const props = this.mapData.layers.props;
    return this.boxHitsTilePredicate(x, y, (_tx, _ty, idx) => props[idx] === 11);
  }

  isShelteredFromWind(wind) {
    if (!this.mapData?.layers?.collision) return false;
    // Check 16px upwind of player for a windbreak boulder/outcrop (prop 8, 9, 10)
    const upwindX = this.prodigal.x - wind.dx * 16;
    const upwindY = this.prodigal.y - wind.dy * 16;
    const props = this.mapData.layers.props;
    return this.boxHitsTilePredicate(upwindX, upwindY, (_tx, _ty, idx) => {
      const p = props[idx];
      return p === 8 || p === 9 || p === 10;
    });
  }

  moveProdigalWithCollision(dx, dy) {
    let nextX = this.prodigal.x + dx;
    let nextY = this.prodigal.y + dy;

    // Check Stage 3 quicksand pit BEFORE wall rejection (since quicksand tiles also carry solid=1)
    if (this.prodigal.invuln <= 0 && this.touchesStage3Quicksand(nextX, nextY)) {
      this.resetToCheckpoint('quicksand');
      return;
    }

    if (this.canOccupy(nextX, this.prodigal.y)) {
      this.prodigal.x = nextX;
    } else {
      this.prodigal.vx = 0;
    }

    if (this.canOccupy(this.prodigal.x, nextY)) {
      this.prodigal.y = nextY;
    } else {
      this.prodigal.vy = 0;
    }
  }

  // -------------------------------------------------------------------------
  // 30Hz Simulation Step
  // -------------------------------------------------------------------------

  step(dt) {
    this.tickCount += 1;
    this.elapsedSec += dt;

    if (!ARCADE_STAGES.includes(this.stage)) {
      return;
    }

    if (this.prodigal.invuln > 0) {
      this.prodigal.invuln = Math.max(0, this.prodigal.invuln - dt);
    }
    if (this.prodigal.staggerSec > 0) {
      this.prodigal.staggerSec = Math.max(0, this.prodigal.staggerSec - dt);
    }

    // 1. ROLE_INTRO 2.0s grace period (hazards, hunger drain, and wind push paused)
    if (this.phase === 'ROLE_INTRO') {
      this.updateFacingFromInput();
      this.prodigal.vx = 0;
      this.prodigal.vy = 0;
      this.prodigal.anim = 'idle';
      this.phaseTimerSec -= dt;
      if (this.phaseTimerSec <= 0) {
        this.phase = 'PLAYING';
        const line = STAGE_START_LINES[this.stage];
        if (line) {
          this.emitNarrative(line.eventKey, line.speaker, line.text, line.durationMs, {
            x: this.prodigal.x,
            y: this.prodigal.y,
          });
        }
      }
      return;
    }

    this.stageElapsedSec += dt;
    this.flushDelayedNarratives(dt);

    // 2. Stage-specific Climax Sub-Phases
    if (this.stage === 'STAGE_1' && this.phase === 'BANKRUPTCY_CLIMAX') {
      this.stepStage1Climax(dt);
      return;
    }

    if (this.stage === 'STAGE_3' && this.phase === 'PLAYING' && this.prodigal.y <= STAGE_CONFIG.STAGE_3.REPENTANCE_ZONE_Y) {
      this.enterStage3RepentancePrompt();
      return;
    }

    if (this.stage === 'STAGE_3' && this.phase === 'REPENTANCE_PROMPT') {
      this.prodigal.vx = 0;
      this.prodigal.vy = 0;
      this.prodigal.anim = 'idle';
      this.prodigal.y = Math.min(this.prodigal.y, STAGE_CONFIG.STAGE_3.REPENTANCE_ZONE_Y);
      return;
    }

    if (this.stage === 'STAGE_4' && this.phase !== 'PLAYING') {
      this.stepStage4Climax(dt);
      return;
    }

    // 3. Normal PLAYING movement, hunger/wind modifiers, & collision
    let speedMul = 1.0;

    if (this.stage === 'STAGE_2') {
      this.stats.hunger = Math.max(
        0,
        this.stats.hunger - STAGE_CONFIG.STAGE_2.HUNGER_DRAIN_PER_SEC * dt
      );
      speedMul = calculateStage2SpeedMultiplier(this.stats.hunger);
      this.stats.speedMul = Math.round(speedMul * 100) / 100;

      if (!this.hungerMidWarned && this.stats.hunger <= 45) {
        this.hungerMidWarned = true;
        this.emitNarrative(
          's2_hunger_mid',
          'PRODIGAL',
          '눈앞이 아찔해…\n다리에 힘이 풀려 발이 안 떨어져.',
          2200,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      } else if (!this.hungerLowWarned && this.stats.hunger <= 18) {
        this.hungerLowWarned = true;
        this.emitNarrative(
          's2_hunger_low',
          'PRODIGAL',
          '이대로 굶어 쓰러지는 걸까…\n제발 먹을 것 좀…!',
          2200,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }
    } else if (this.stage === 'STAGE_3') {
      if (this.mirageSlowSec > 0) {
        this.mirageSlowSec = Math.max(0, this.mirageSlowSec - dt);
        speedMul = STAGE_CONFIG.STAGE_3.MIRAGE_SLOW_FACTOR;
      }
      this.stats.speedMul = Math.round(speedMul * 100) / 100;
    }

    let ix = (this.activeDirs.RIGHT ? 1 : 0) - (this.activeDirs.LEFT ? 1 : 0);
    let iy = (this.activeDirs.DOWN ? 1 : 0) - (this.activeDirs.UP ? 1 : 0);

    if (this.prodigal.stunned || this.prodigal.staggerSec > 0) {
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

    this.updateFacingFromInput();
    this.prodigal.anim = ix !== 0 || iy !== 0 ? 'walk' : 'idle';

    // Stage 3 Sandstorm push (paused during post-respawn invuln grace & attenuated behind canyon rock windbreaks)
    if (this.stage === 'STAGE_3') {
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
    this.moveProdigalWithCollision(vx * dt, vy * dt);

    // Mid-checkpoint activation & stage-specific checkpoint lines
    if (!this.midCheckpointReached && this.prodigal.y <= this.midCheckpoint.y) {
      this.midCheckpointReached = true;
      this.activeCheckpoint = { ...this.midCheckpoint };
      if (this.stage === 'STAGE_2') {
        this.emitNarrative(
          's2_checkpoint',
          'PRODIGAL',
          '잠깐 숨을 고르자…\n이 진흙탕에 영원히 주저앉을 순 없어!',
          2400,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      } else if (this.stage === 'STAGE_3') {
        this.emitNarrative(
          's3_checkpoint',
          'PRODIGAL',
          '헛된 신기루에 더는 속지 않아.\n오직 아버지의 집만 바라보고 걷자!',
          2400,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      } else if (this.stage === 'STAGE_4') {
        this.emitNarrative(
          's4_checkpoint',
          'PRODIGAL',
          '귀를 막고 앞으로 가자…!\n언덕 너머 아버지 집 등불이 보여!',
          2400,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }
    }

    this.stepEntities(dt);
    this.stepStageRules(dt);
  }

  updateFacingFromInput() {
    if (this.activeDirs.UP && !this.activeDirs.DOWN) this.prodigal.facing = 'up';
    else if (this.activeDirs.DOWN && !this.activeDirs.UP) this.prodigal.facing = 'down';
    else if (this.activeDirs.LEFT && !this.activeDirs.RIGHT) this.prodigal.facing = 'left';
    else if (this.activeDirs.RIGHT && !this.activeDirs.LEFT) this.prodigal.facing = 'right';
  }

  stepEntities(dt) {
    for (const ent of this.entities) {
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

      if (ent.type === 'mirage_house' && ent.state === 'dissolving' && !ent.hidden) {
        ent.dissolveTimer -= dt;
        if (ent.dissolveTimer <= 0) {
          ent.hidden = true;
        }
        continue;
      }

      if (ent.hidden) continue;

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
      }
    }
  }

  stepStageRules(dt) {
    const playerBox = getWorldAABB(this.prodigal.x, this.prodigal.y, PLAYER_HITBOX);

    // -----------------------------------------------------------------------
    // STAGE 1: Extravagant Street, Exponential Debt & Golden Throne Climax
    // -----------------------------------------------------------------------
    if (this.stage === 'STAGE_1') {
      for (const ent of this.entities) {
        if (ent.hidden) continue;
        if (ent.type !== 'temptress' && ent.type !== 'false_friend' && ent.type !== 'luxury_chest') {
          continue;
        }
        if (ent.type === 'luxury_chest' && ent.state === 'opened') continue;

        const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES[ent.type]);
        if (aabbOverlap(playerBox, entBox) && this.prodigal.invuln <= 0) {
          if (ent.type === 'luxury_chest') {
            ent.state = 'opened';
          }

          const drain = calculateStage1DebtDrain(this.stats.temptationHits);
          // Deduct straight into flashing red debt (NO checkpoint death in Stage 1!)
          this.stats.wealth -= drain;
          this.stats.temptationHits += 1;
          this.totalTemptations += 1;
          this.prodigal.invuln = PHYSICS.IFRAME_SEC;

          this.emitFx(FX_EVENTS.DEBT_HIT, {
            amount: drain,
            wealth: this.stats.wealth,
            x: ent.x,
            y: ent.y,
          });

          if (ent.type === 'luxury_chest') {
            this.emitNarrative(
              's1_chest_trap',
              'PRODIGAL',
              '반짝이는 보물인 줄 알았는데…\n감당 못 할 사치 청구서였어!',
              2400,
              { x: this.prodigal.x, y: this.prodigal.y }
            );
          } else if (ent.type === 'temptress') {
            this.temptressHitCount += 1;
            const odd = this.temptressHitCount % 2 === 1;
            this.emitNarrative(
              odd ? 's1_temptress_1' : 's1_temptress_2',
              'TEMPTRESS',
              odd
                ? '오늘 밤 주인공은 당신이에요!\n화려한 연회를 그냥 지나치실 건가요?'
                : '아끼면 뭐 해요?\n젊음과 즐거움은 지금 누려야죠!',
              2200,
              { x: ent.x, y: ent.y }
            );
          } else {
            this.friendHitCount += 1;
            const odd = this.friendHitCount % 2 === 1;
            this.emitNarrative(
              odd ? 's1_friend_1' : 's1_friend_2',
              'FALSE_FRIEND',
              odd
                ? '역시 통 큰 내 친구!\n오늘 연회 비용도 네가 다 내는 거지?'
                : '네 곁엔 언제나 우리가 있어!\n자, 한 번 더 크게 쓰자고!',
              2200,
              { x: ent.x, y: ent.y }
            );
          }

          if (!this.wealthHalfWarned && this.stats.wealth <= 50_000_000 && this.stats.wealth > 20_000_000) {
            this.wealthHalfWarned = true;
            this.scheduleNarrative(
              1.1,
              's1_wealth_half',
              'PRODIGAL',
              '어라… 지갑이 왜 이렇게 가벼워졌지?\n그래도 아직은 괜찮을 거야!',
              2400,
              () => ({ x: this.prodigal.x, y: this.prodigal.y })
            );
          } else if (!this.wealthLowWarned && this.stats.wealth <= 20_000_000) {
            this.wealthLowWarned = true;
            this.scheduleNarrative(
              1.1,
              's1_wealth_low',
              'PRODIGAL',
              '청구서가 눈덩이처럼 불어나고 있어!\n손이 떨려서 멈출 수가 없어…!',
              2400,
              () => ({ x: this.prodigal.x, y: this.prodigal.y })
            );
          }
          break;
        }
      }

      // Unreachable Golden Throne trap at y <= 176 (or extreme runaway debt) triggers BANKRUPTCY_CLIMAX
      if (
        this.prodigal.y <= STAGE_CONFIG.STAGE_1.THRONE_TRAP_Y ||
        this.stats.wealth <= STAGE_CONFIG.STAGE_1.MAX_CLIMAX_DEBT
      ) {
        this.startStage1BankruptcyClimax();
      }
      return;
    }

    // -----------------------------------------------------------------------
    // STAGE 2: Pigpen Famine, Hunger Curve, Carob Pods & Checkpoint Reset
    // -----------------------------------------------------------------------
    if (this.stage === 'STAGE_2') {
      for (const ent of this.entities) {
        if (ent.hidden) continue;
        const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES[ent.type]);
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
          this.carobsEaten += 1;

          const line = CAROB_LINES[this.carobLineIdx % CAROB_LINES.length];
          this.carobLineIdx += 1;
          this.emitFx(FX_EVENTS.CAROB_EAT, { x: ent.x, y: ent.y, hunger: this.stats.hunger });
          this.emitNarrative(line.eventKey, 'PRODIGAL', line.text, line.durationMs, {
            x: this.prodigal.x,
            y: this.prodigal.y,
          });
        } else if ((ent.type === 'pig' || ent.type === 'creditor') && this.prodigal.invuln <= 0) {
          this.resetToCheckpoint(ent.type);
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

      if (this.prodigal.y <= this.goalY) {
        this.emitNarrative(
          's2_clear',
          'PRODIGAL',
          '내가 일어나 아버지께로 가리라!\n품꾼의 하나로 써 달라고 빌어보자!',
          2800,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
        this.enterStage('STAGE_3');
      }
      return;
    }

    // -----------------------------------------------------------------------
    // STAGE 3: Wilderness Sandstorm, Dissolving Mirages & Repentance Ridge
    // -----------------------------------------------------------------------
    if (this.stage === 'STAGE_3') {
      for (const ent of this.entities) {
        if (ent.hidden || ent.type !== 'mirage_house' || ent.state === 'dissolving') continue;
        const dist = Math.hypot(this.prodigal.x - ent.x, this.prodigal.y - ent.y);
        if (dist <= STAGE_CONFIG.STAGE_3.MIRAGE_DISSOLVE_RADIUS) {
          ent.state = 'dissolving';
          ent.dissolveTimer = 0.65;
          this.mirageSlowSec = STAGE_CONFIG.STAGE_3.MIRAGE_SLOW_SEC;
          this.stats.speedMul = STAGE_CONFIG.STAGE_3.MIRAGE_SLOW_FACTOR;
          this.mirageHitCount += 1;
          const odd = this.mirageHitCount % 2 === 1;

          this.emitFx(FX_EVENTS.MIRAGE_FADE, { id: ent.id, x: ent.x, y: ent.y });
          this.emitNarrative(
            odd ? 's3_mirage_1' : 's3_mirage_2',
            'PRODIGAL',
            odd
              ? '저기 따뜻한 불빛이 보여! 쉬어가자…\n앗, 만지자마자 모래로 흩어졌어!'
              : '또 가짜 신기루였어…\n아버지 집 외엔 참된 쉼터가 없구나!',
            2400,
            { x: this.prodigal.x, y: this.prodigal.y }
          );
        }
      }

      if (this.prodigal.y <= STAGE_CONFIG.STAGE_3.REPENTANCE_ZONE_Y) {
        this.enterStage3RepentancePrompt();
      }
      return;
    }

    // -----------------------------------------------------------------------
    // STAGE 4: Accuser Shadows -> Encirclement -> Barefoot Father's Rescue
    // -----------------------------------------------------------------------
    if (this.stage === 'STAGE_4') {
      for (const ent of this.entities) {
        if (ent.hidden || ent.type !== 'accuser_shadow') continue;
        const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.accuser_shadow);
        if (aabbOverlap(playerBox, entBox) && this.prodigal.invuln <= 0) {
          this.shadowHits += 1;
          this.moveProdigalWithCollision(0, STAGE_CONFIG.STAGE_4.KNOCKBACK_PX);
          this.prodigal.staggerSec = STAGE_CONFIG.STAGE_4.STAGGER_SEC;
          this.prodigal.invuln = PHYSICS.IFRAME_SEC;

          const line = SHADOW_LINES[this.shadowLineIdx % SHADOW_LINES.length];
          this.shadowLineIdx += 1;
          this.emitFx(FX_EVENTS.SHADOW_HIT, { x: ent.x, y: ent.y });
          this.emitNarrative(line.eventKey, 'ACCUSER', line.text, line.durationMs, {
            x: ent.x,
            y: ent.y,
          });
          break;
        }
      }

      if (this.prodigal.y <= STAGE_CONFIG.STAGE_4.ENCIRCLEMENT_TRIGGER_Y) {
        this.startStage4Encirclement();
      }
    }
  }

  enterStage3RepentancePrompt() {
    this.phase = 'REPENTANCE_PROMPT';
    this.prodigal.y = Math.min(this.prodigal.y, STAGE_CONFIG.STAGE_3.REPENTANCE_ZONE_Y);
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.anim = 'idle';
    this.stats.windWarnDir = null;
    this.stats.windWarnSec = 0;
    this.activePromptId = PROMPT_IDS.STAGE3_REPENT;
    this.confirmedSlots.clear();
    this.emitStage3RepentPrompt();
  }

  resetToCheckpoint(reason) {
    this.prodigal.x = this.activeCheckpoint.x;
    this.prodigal.y = this.activeCheckpoint.y;
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.anim = 'idle';
    this.prodigal.invuln = STAGE_CONFIG.STAGE_2.RESPAWN_INVULN_SEC;
    this.mirageSlowSec = 0;

    if (this.stage === 'STAGE_2') {
      this.stats.hunger = STAGE_CONFIG.STAGE_2.INITIAL_HUNGER; // Full 100 restore per Phase 4 spec
      this.stats.speedMul = 1.0;
      this.starvationTimer = 0;
      this.hungerMidWarned = false;
      this.hungerLowWarned = false;
    } else if (this.stage === 'STAGE_3') {
      this.stats.speedMul = 1.0;
    }

    this.emitFx(FX_EVENTS.CHECKPOINT_RESET, {
      reason,
      x: this.prodigal.x,
      y: this.prodigal.y,
    });

    if (reason === 'pig') {
      this.emitNarrative(
        's2_hit_pig',
        'PRODIGAL',
        '으악! 진흙탕에 나뒹굴었어…\n돼지보다 못한 신세라니!',
        2200,
        { x: this.prodigal.x, y: this.prodigal.y }
      );
    } else if (reason === 'creditor') {
      this.emitNarrative(
        's2_hit_creditor',
        'CREDITOR',
        '빚도 못 갚은 주제에 어딜 빠져나가!\n다시 우리 구석으로 돌아가!',
        2200,
        { x: this.prodigal.x, y: this.prodigal.y }
      );
    } else if (reason === 'quicksand') {
      this.emitNarrative(
        's3_quicksand',
        'PRODIGAL',
        '모래 수렁에 발이 빠졌어!\n바위 그늘과 돌길을 따라 다시 걷자!',
        2200,
        { x: this.prodigal.x, y: this.prodigal.y }
      );
    } else {
      this.emitNarrative(
        's2_starved',
        'PRODIGAL',
        '기력이 다해 쓰러지고 말았어…\n다시 힘을 내서 일어나야 해!',
        2200,
        { x: this.prodigal.x, y: this.prodigal.y }
      );
    }
  }

  startStage1BankruptcyClimax() {
    this.delayedNarratives = [];
    this.phase = 'BANKRUPTCY_CLIMAX';
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.anim = 'idle';
    this.prodigal.y = Math.max(this.prodigal.y, STAGE_CONFIG.STAGE_1.THRONE_BLOCK_Y + 8);
    this.throneDrainTimer = 0;
    this.bankruptOutroTimer = 0;
    this.throneDrainSent = false;
    this.bankruptStage2Sent = false;

    // Spawn creditors guarding the row-8 velvet barrier right in front of the unreachable Throne
    this.entities.push(
      { id: 'climax_cred_1', type: 'creditor', behavior: 'static', x: 132, y: 148, facing: 'down', anim: 'idle' },
      { id: 'climax_cred_2', type: 'creditor', behavior: 'static', x: 188, y: 148, facing: 'down', anim: 'idle' }
    );

    this.emitNarrative(
      's1_throne_trap',
      'PRODIGAL',
      '드디어 황금 왕좌 코앞이야!\n…잠깐, 왜 다들 길을 막아서는 거지?!',
      2000,
      { x: this.prodigal.x, y: this.prodigal.y }
    );
  }

  stepStage1Climax(dt) {
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.anim = 'idle';
    this.prodigal.y = Math.max(this.prodigal.y, STAGE_CONFIG.STAGE_1.THRONE_BLOCK_Y + 8);

    const targetFloor = STAGE_CONFIG.STAGE_1.MAX_CLIMAX_DEBT;

    if (this.stats.wealth > targetFloor) {
      this.throneDrainTimer += dt;
      if (this.throneDrainTimer >= STAGE_CONFIG.STAGE_1.THRONE_DRAIN_INTERVAL_SEC) {
        this.throneDrainTimer -= STAGE_CONFIG.STAGE_1.THRONE_DRAIN_INTERVAL_SEC;

        if (!this.throneDrainSent) {
          this.throneDrainSent = true;
          this.emitNarrative(
            's1_throne_drain',
            'CREDITOR',
            '왕좌 입장료와 밀린 연회비 청구다!\n남은 동전 한 닢까지 다 내놔!',
            2000,
            { x: 160, y: 148 }
          );
        }

        // Exponential cascade skyrocketing past -₩ 9,999,999,999 within ~1.5s
        const expDrain = calculateStage1DebtDrain(this.stats.temptationHits);
        const cascadeJump = Math.max(expDrain, Math.abs(this.stats.wealth) * 3.8 + 45_000_000);
        this.stats.wealth = Math.max(targetFloor, Math.round(this.stats.wealth - cascadeJump));
        this.stats.temptationHits += 1;
        this.totalTemptations += 1;

        this.emitFx(FX_EVENTS.DEBT_HIT, {
          amount: Math.round(cascadeJump),
          wealth: this.stats.wealth,
          x: this.prodigal.x,
          y: this.prodigal.y - 12,
        });

        if (this.stats.wealth <= targetFloor) {
          this.stats.wealth = targetFloor;
          this.prodigal.spriteKey = 'prodigal_ragged';
          this.bankruptOutroTimer = STAGE_CONFIG.STAGE_1.BANKRUPTCY_OUTRO_SEC;
          this.emitFx(FX_EVENTS.BANKRUPT, { wealth: this.stats.wealth });
          this.emitNarrative(
            's1_bankrupt_1',
            'FALSE_FRIEND',
            '빈털터리가 됐다고? 우린 이제 남이야!\n돈 떨어진 녀석은 당장 꺼져!',
            1600,
            { x: 188, y: 148 }
          );
        }
      }
      return;
    }

    const prevOutro = this.bankruptOutroTimer;
    this.bankruptOutroTimer -= dt;
    if (
      !this.bankruptStage2Sent &&
      prevOutro > STAGE_CONFIG.STAGE_1.BANKRUPTCY_OUTRO_SEC * 0.5 &&
      this.bankruptOutroTimer <= STAGE_CONFIG.STAGE_1.BANKRUPTCY_OUTRO_SEC * 0.5
    ) {
      this.bankruptStage2Sent = true;
      this.emitNarrative(
        's1_bankrupt_2',
        'PRODIGAL',
        '다 탕진했는데 큰 흉년마저 들었어…\n아무도 내게 주는 자가 없구나.',
        1600,
        { x: this.prodigal.x, y: this.prodigal.y }
      );
    }

    if (this.bankruptOutroTimer <= 0) {
      this.enterStage('STAGE_2');
    }
  }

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

  startStage4Encirclement() {
    this.phase = 'ENCIRCLEMENT_STUN';
    this.phaseTimerSec = STAGE_CONFIG.STAGE_4.ENCIRCLEMENT_STUN_SEC;
    this.prodigal.stunned = true;
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.anim = 'idle';

    // Spawn 10 encircling accuser shadows around the prodigal
    const ringRadius = 30;
    for (let i = 0; i < 10; i += 1) {
      const angle = (Math.PI * 2 * i) / 10;
      this.entities.push({
        id: `encircle_${i}`,
        type: 'accuser_shadow',
        behavior: 'static',
        x: this.prodigal.x + Math.cos(angle) * ringRadius,
        y: this.prodigal.y + Math.sin(angle) * ringRadius,
        facing: Math.sin(angle) < 0 ? 'down' : 'up',
        anim: 'walk',
      });
    }

    this.emitNarrative(
      's4_encircled_1',
      'ACCUSER',
      '어딜 가! 네 죄값을 치르기 전엔\n절대 한 발짝도 못 들어가!',
      1100,
      { x: this.prodigal.x, y: this.prodigal.y - 24 }
    );
  }

  getOrSpawnFatherEntity() {
    let father = this.entities.find((e) => e.type === 'father' && !e.hidden);
    if (!father) {
      father = {
        id: 'father_gate',
        type: 'father',
        behavior: 'static',
        x: 160,
        y: 88,
        facing: 'down',
        anim: 'idle',
      };
      this.entities.push(father);
    }
    return father;
  }

  stepStage4Climax(dt) {
    if (this.phase === 'ENCIRCLEMENT_STUN') {
      const prev = this.phaseTimerSec;
      this.phaseTimerSec -= dt;

      if (prev > 1.1 && this.phaseTimerSec <= 1.1) {
        this.emitNarrative(
          's4_encircled_2',
          'PRODIGAL',
          '맞아… 난 자격이 없어.\n내 힘으론 도저히 들어갈 수 없어…',
          1100,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }

      if (this.phaseTimerSec <= 0) {
        this.phase = 'FATHER_RESCUE';
        const father = this.getOrSpawnFatherEntity();
        father.facing = 'down';
        father.anim = 'walk';
        this.emitNarrative(
          's4_father_run',
          'FATHER',
          '내 아들아!! 내 사랑하는 아들아!!\n아직 거리가 먼데도 내가 너를 보았단다!',
          2000,
          { x: father.x, y: father.y }
        );
      }
      return;
    }

    if (this.phase === 'FATHER_RESCUE') {
      const father = this.getOrSpawnFatherEntity();
      if (!this.shockwave && this.embraceHoldSec <= 0) {
        const targetFatherX = this.prodigal.x - 12;
        const targetFatherY = this.prodigal.y - 1;
        const dx = targetFatherX - father.x;
        const dy = targetFatherY - father.y;
        const dist = Math.hypot(dx, dy);

        if (dist <= 12) {
          // Side-by-side embrace so both barefoot Father and Prodigal silhouettes read clearly!
          father.x = targetFatherX;
          father.y = targetFatherY;
          father.facing = 'right';
          father.anim = 'idle';
          this.prodigal.facing = 'left';
          this.shockwave = { x: this.prodigal.x, y: this.prodigal.y, r: 6 };
          this.embraceHoldSec = STAGE_CONFIG.STAGE_4.EMBRACE_HOLD_SEC ?? 1.75;

          this.emitFx(FX_EVENTS.FATHER_RESCUE, {
            x: this.prodigal.x,
            y: this.prodigal.y,
          });
          this.emitNarrative(
            's4_shockwave',
            'NARRATOR',
            '아버지가 맨발로 달려와 목을 안고 입 맞추자\n모든 정죄의 어둠이 빛처럼 사라집니다!',
            2200,
            { x: this.prodigal.x, y: this.prodigal.y - 12 }
          );
        } else {
          const stepPx = STAGE_CONFIG.STAGE_4.FATHER_RUN_SPEED * dt;
          father.x += (dx / dist) * stepPx;
          father.y += (dy / dist) * stepPx;
          father.facing = Math.abs(dy) >= Math.abs(dx) ? (dy >= 0 ? 'down' : 'up') : (dx >= 0 ? 'right' : 'left');
          father.anim = 'walk';
        }
      } else {
        if (this.shockwave) {
          this.shockwave.r += 300 * dt;
          for (const ent of this.entities) {
            if (ent.type === 'accuser_shadow' && !ent.hidden) {
              const d = Math.hypot(ent.x - this.shockwave.x, ent.y - this.shockwave.y);
              if (d <= this.shockwave.r) {
                ent.hidden = true;
              }
            }
          }
          if (this.shockwave.r >= STAGE_CONFIG.STAGE_4.SHOCKWAVE_MAX_RADIUS) {
            for (const ent of this.entities) {
              if (ent.type === 'accuser_shadow') ent.hidden = true;
            }
            this.shockwave = null;
          }
        }

        this.embraceHoldSec -= dt;
        if (this.embraceHoldSec <= 0) {
          for (const ent of this.entities) {
            if (ent.type === 'accuser_shadow') ent.hidden = true;
          }
          this.shockwave = null;
          this.prodigal.stunned = false;
          this.phase = 'RESTORATION_CUTSCENE';
          this.phaseTimerSec = STAGE_CONFIG.STAGE_4.RESTORATION_OUTRO_SEC;
          this.restoreStepFlags = { confess: false, robe: false, feast: false };
        }
      }
      return;
    }

    if (this.phase === 'RESTORATION_CUTSCENE') {
      this.phaseTimerSec -= dt;
      const total = STAGE_CONFIG.STAGE_4.RESTORATION_OUTRO_SEC;
      const elapsed = total - this.phaseTimerSec;
      const father = this.getOrSpawnFatherEntity();

      // Beat 1 (t >= 0.25s, after full 2.0s display of s4_shockwave): Son's broken confession
      if (!this.restoreStepFlags.confess && elapsed >= 0.25) {
        this.restoreStepFlags.confess = true;
        this.emitNarrative(
          's4_son_confess',
          'PRODIGAL',
          '아버지…! 제가 죄를 지어\n더는 아들이라 불릴 자격이—',
          1550,
          { x: this.prodigal.x, y: this.prodigal.y }
        );
      }

      // Beat 2 (t >= 1.8s): Father interrupts confession & clothes son in best robe/ring/sandals (front-facing!)
      if (!this.restoreStepFlags.robe && elapsed >= 1.8) {
        this.restoreStepFlags.robe = true;
        this.prodigal.spriteKey = 'prodigal_restored';
        this.prodigal.facing = 'down';
        father.x = this.prodigal.x - 13;
        father.y = this.prodigal.y - 1;
        father.facing = 'right';
        father.anim = 'idle';
        this.emitFx(FX_EVENTS.RESTORE_ROBE, { x: this.prodigal.x, y: this.prodigal.y });
        this.emitNarrative(
          's4_restore_robe',
          'FATHER',
          '그만하거라! 제일 좋은 옷을 입히고\n손에 가락지를, 발에 새 신을 신기라!',
          1900,
          { x: father.x, y: father.y }
        );
      }

      // Beat 3 (t >= 3.7s): Father & restored Son walk side-by-side through the open gate to the Banquet Table
      if (elapsed >= 3.7) {
        if (!this.restoreStepFlags.feast) {
          this.restoreStepFlags.feast = true;
          this.emitNarrative(
            's4_restore_feast',
            'FATHER',
            '살진 송아지를 잡으라! 내 아들은\n죽었다가 다시 살아났고 잃었다가 얻었노라!',
            1900,
            { x: father.x, y: father.y }
          );
        }

        // Smoothly steer side-by-side (Father at x=152, Son at x=166) toward Banquet Table (y=84)
        const dxGate = 166 - this.prodigal.x;
        if (Math.abs(dxGate) > 1.5) {
          const stepX = Math.sign(dxGate) * Math.min(Math.abs(dxGate), 68 * dt);
          this.prodigal.x += stepX;
          father.x = this.prodigal.x - 13;
        } else {
          this.prodigal.x = 166;
          father.x = 152;
        }

        if (this.prodigal.y > 84) {
          this.prodigal.y = Math.max(84, this.prodigal.y - 78 * dt);
          father.y = this.prodigal.y - 1;
          this.prodigal.facing = 'up';
          this.prodigal.anim = 'walk';
          father.facing = 'up';
          father.anim = 'walk';
        } else {
          this.prodigal.anim = 'idle';
          father.anim = 'idle';
        }
      }

      if (this.phaseTimerSec <= 0) {
        this.enterStage('EPILOGUE');
      }
    }
  }
}
