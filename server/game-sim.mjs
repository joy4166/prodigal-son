// server/game-sim.mjs
// Authoritative 30Hz game simulation & stage/cutscene state machine.
// Supports PROLOGUE -> STAGE_1..4 -> EPILOGUE -> COMPLETE, ROLE_INTRO grace,
// deterministic windSeed, Stage 1-4 core stats/movement, and sync_confirm prompts.

import {
  ARCADE_STAGES,
  DIRS,
  DIR_META,
  ENTITY_HITBOXES,
  GAME_WIDTH,
  MAP_PIXEL_HEIGHT,
  MAP_PIXEL_WIDTH,
  PHYSICS,
  PLAYER_HITBOX,
  PROMPT_IDS,
  STAGE_CONFIG,
  STAGE_META,
  WIND_VECTORS_8,
  aabbOverlap,
  calculateStage1DebtDrain,
  calculateStage2SpeedMultiplier,
  getWorldAABB,
} from '../shared/constants.mjs';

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
   * @param {object} opts
   * @param {string} opts.roomCode
   * @param {number} opts.playerCount
   * @param {string} [opts.initialStage='PROLOGUE']
   * @param {number} [opts.windSeed=20261128]
   * @param {() => number[]} opts.getConnectedSlots
   * @param {() => string[]} opts.getPlayerNicknames
   * @param {(event: object) => void} opts.onEvent
   */
  constructor({
    roomCode,
    playerCount,
    initialStage = 'PROLOGUE',
    windSeed = 20261128,
    getConnectedSlots,
    getPlayerNicknames,
    onEvent,
  }) {
    this.roomCode = roomCode;
    this.playerCount = playerCount;
    this.windSeed = Number.isFinite(Number(windSeed)) ? Number(windSeed) : 20261128;
    this.rng = createMulberry32(this.windSeed);
    this.getConnectedSlots = getConnectedSlots || (() => [0]);
    this.getPlayerNicknames = getPlayerNicknames || (() => []);
    this.onEvent = onEvent || (() => {});

    this.tickCount = 0;
    this.startedAtMs = Date.now();
    this.elapsedSec = 0;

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

    // Comic / Prompt state
    this.comicStepIndex = 0;
    this.activePromptId = null;
    this.confirmedSlots = new Set();

    // Arcade entity / player state
    this.spawn = { x: GAME_WIDTH / 2, y: 912 };
    this.midCheckpoint = { x: GAME_WIDTH / 2, y: 480 };
    this.activeCheckpoint = { ...this.spawn };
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
      wealth: STAGE_CONFIG.INITIAL_WEALTH,
      temptationHits: 0,
      hunger: STAGE_CONFIG.STAGE_2.INITIAL_HUNGER,
      speedMul: 1,
      windDir: WIND_VECTORS_8[0].id,
      windWarnDir: null,
      windWarnSec: 0,
    };

    // Stage-specific timers
    this.throneDrainTimer = 0;
    this.bankruptOutroTimer = 0;
    this.starvationTimer = 0;
    this.windCycleElapsed = 0;
    this.currentWindIndex = 0;
    this.nextWindIndex = 1;
    this.windWarnSent = false;
    this.mirageSlowSec = 0;
    this.shockwave = null;
    this.entities = [];
    this.lastPromptNarrative = null;

    this.enterStage(initialStage, { initial: true });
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

  enterStage(nextStage, { initial = false } = {}) {
    this.stage = nextStage;
    this.confirmedSlots.clear();
    this.activePromptId = null;
    this.lastPromptNarrative = null;
    this.shockwave = null;
    this.entities = [];

    if (nextStage === 'PROLOGUE') {
      this.phase = 'ROLE_INTRO';
      this.comicStepIndex = 0;
      this.activePromptId = PROLOGUE_STEPS[0].promptId;
      this.stats.wealth = 0;
      if (!initial) this.emitComicState();
      return;
    }

    if (nextStage === 'EPILOGUE') {
      this.phase = 'ROLE_INTRO';
      this.comicStepIndex = 0;
      this.activePromptId = EPILOGUE_STEPS[0].promptId;
      if (!initial) this.emitComicState();
      return;
    }

    if (nextStage === 'COMPLETE') {
      this.phase = 'PLAYING';
      if (!initial) this.emitGameComplete();
      return;
    }

    // STAGE_1 .. STAGE_4
    this.phase = 'ROLE_INTRO';
    this.phaseTimerSec = PHYSICS.ROLE_INTRO_SEC;
    this.spawn = { x: 160, y: 912 };
    this.midCheckpoint = { x: 160, y: 480 };
    this.activeCheckpoint = { ...this.spawn };
    this.goalY = 96;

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

    if (nextStage === 'STAGE_1') {
      this.stats = {
        wealth: STAGE_CONFIG.INITIAL_WEALTH,
        temptationHits: 0,
      };
      this.throneDrainTimer = 0;
      this.bankruptOutroTimer = 0;
      this.entities = [
        { id: 'throne_1', type: 'throne', x: 160, y: 96, state: 'idle' },
        { id: 'chest_1', type: 'luxury_chest', x: 216, y: 740, state: 'closed' },
        { id: 'friend_1', type: 'false_friend', x: 112, y: 660, facing: 'down', minX: 72, maxX: 248, speed: 42, dir: 1 },
        { id: 'temptress_1', type: 'temptress', x: 196, y: 520, facing: 'down', minX: 72, maxX: 248, speed: 46, dir: -1 },
      ];
    } else if (nextStage === 'STAGE_2') {
      this.stats = {
        hunger: STAGE_CONFIG.STAGE_2.INITIAL_HUNGER,
        speedMul: 1.0,
      };
      this.starvationTimer = 0;
      this.entities = [
        { id: 'carob_1', type: 'carob_pod', x: 160, y: 760, state: 'idle', respawnTimer: 0 },
        { id: 'carob_2', type: 'carob_pod', x: 112, y: 560, state: 'idle', respawnTimer: 0 },
        { id: 'pig_1', type: 'pig', x: 160, y: 650, facing: 'right', minX: 64, maxX: 256, speed: 52, dir: 1 },
        { id: 'creditor_1', type: 'creditor', x: 190, y: 380, facing: 'left', minX: 72, maxX: 248, speed: 48, dir: -1 },
      ];
    } else if (nextStage === 'STAGE_3') {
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
      };
      this.entities = [
        { id: 'mirage_1', type: 'mirage_house', x: 96, y: 680, state: 'intact' },
        { id: 'mirage_2', type: 'mirage_house', x: 224, y: 420, state: 'intact' },
      ];
    } else if (nextStage === 'STAGE_4') {
      this.stats = {
        speedMul: 1.0,
      };
      this.entities = [
        { id: 'banquet_1', type: 'banquet_table', x: 160, y: 72, state: 'idle' },
        { id: 'shadow_1', type: 'accuser_shadow', x: 120, y: 740, facing: 'down', minX: 64, maxX: 256, speed: 44, dir: 1 },
        { id: 'shadow_2', type: 'accuser_shadow', x: 200, y: 500, facing: 'down', minX: 64, maxX: 256, speed: 56, dir: -1 },
      ];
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
      if (ent.state) item.state = ent.state;
      visibleEntities.push(item);
    }

    const snap = {
      tick: this.tickCount,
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

  /**
   * 협동 확인 프롬프트 처리 (만화 컷, 유산 수락, Stage 3 회개, 에필로그 완료)
   */
  handleSyncConfirm(slotIndex, promptId) {
    if (!this.activePromptId || promptId !== this.activePromptId) {
      return false;
    }
    this.confirmedSlots.add(slotIndex);
    return this.evaluatePromptProgress({ broadcastUpdate: true });
  }

  /**
   * 플레이어 연결 해제 등으로 requiredCount 변동 시 소프트락 방지 재평가
   */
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

    // Threshold reached! Advance!
    const completedPrompt = this.activePromptId;
    this.confirmedSlots.clear();

    if (this.stage === 'PROLOGUE') {
      if (this.comicStepIndex < PROLOGUE_STEPS.length - 1) {
        this.comicStepIndex += 1;
        this.activePromptId = PROLOGUE_STEPS[this.comicStepIndex].promptId;
        this.emitComicState();
      } else if (completedPrompt === PROMPT_IDS.PROLOGUE_ACCEPT) {
        this.activePromptId = null;
        this.onEvent({
          type: 'narrative_event',
          payload: {
            eventKey: 'prologue_wealth_granted',
            speaker: 'SYSTEM',
            text: '유산 ₩ 100,000,000 수령!\n이제 내 마음대로 살아볼 시간이야!',
            durationMs: 2600,
          },
        });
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
      this.onEvent({
        type: 'narrative_event',
        payload: {
          eventKey: 's3_repent_done',
          speaker: 'NARRATOR',
          text: '진심 어린 고백과 함께 폭풍이 멎고,\n저 멀리 고향 언덕이 모습을 드러냅니다!',
          durationMs: 2600,
        },
      });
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

  emitNarrative(eventKey, speaker, text, durationMs = 2200) {
    this.onEvent({
      type: 'narrative_event',
      payload: { eventKey, speaker, text, durationMs },
    });
  }

  /**
   * 30Hz 시뮬레이션 틱 업데이트
   */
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

    // 1. ROLE_INTRO 유예 구간 (2.0초: 위험/허기/풍압 일시 정지, 방향 표시만 반응)
    if (this.phase === 'ROLE_INTRO') {
      this.updateFacingFromInput();
      this.prodigal.vx = 0;
      this.prodigal.vy = 0;
      this.phaseTimerSec -= dt;
      if (this.phaseTimerSec <= 0) {
        this.phase = 'PLAYING';
        const line = STAGE_START_LINES[this.stage];
        if (line) {
          this.emitNarrative(line.eventKey, line.speaker, line.text, line.durationMs);
        }
      }
      return;
    }

    // 2. Stage-specific special sub-phases
    if (this.stage === 'STAGE_1' && this.phase === 'BANKRUPTCY_CLIMAX') {
      this.stepStage1Climax(dt);
      return;
    }

    if (this.stage === 'STAGE_3' && this.phase === 'REPENTANCE_PROMPT') {
      // Wind lock & position clamp <= 112 (MASTER_PLAN.md §4.4)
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

    // 3. Normal PLAYING movement & stage mechanics
    let speedMul = 1.0;
    if (this.stage === 'STAGE_2') {
      this.stats.hunger = Math.max(
        0,
        this.stats.hunger - STAGE_CONFIG.STAGE_2.HUNGER_DRAIN_PER_SEC * dt
      );
      speedMul = calculateStage2SpeedMultiplier(this.stats.hunger);
      this.stats.speedMul = Math.round(speedMul * 100) / 100;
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

    // Stage 3 Sandstorm external push
    if (this.stage === 'STAGE_3') {
      this.stepStage3Wind(dt);
      const wind = WIND_VECTORS_8[this.currentWindIndex];
      vx += wind.dx * STAGE_CONFIG.STAGE_3.SANDSTORM_PUSH_SPEED;
      vy += wind.dy * STAGE_CONFIG.STAGE_3.SANDSTORM_PUSH_SPEED;
    }

    this.prodigal.vx = vx;
    this.prodigal.vy = vy;
    this.prodigal.x = Math.max(20, Math.min(MAP_PIXEL_WIDTH - 20, this.prodigal.x + vx * dt));
    this.prodigal.y = Math.max(32, Math.min(MAP_PIXEL_HEIGHT - 16, this.prodigal.y + vy * dt));

    if (this.prodigal.y <= this.midCheckpoint.y) {
      this.activeCheckpoint = { ...this.midCheckpoint };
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
        }
        continue;
      }
      if (ent.hidden) continue;

      if (typeof ent.minX === 'number' && typeof ent.maxX === 'number' && ent.speed) {
        ent.x += ent.dir * ent.speed * dt;
        if (ent.x <= ent.minX) {
          ent.x = ent.minX;
          ent.dir = 1;
          ent.facing = 'right';
        } else if (ent.x >= ent.maxX) {
          ent.x = ent.maxX;
          ent.dir = -1;
          ent.facing = 'left';
        }
      }
    }
  }

  stepStageRules(dt) {
    const playerBox = getWorldAABB(this.prodigal.x, this.prodigal.y, PLAYER_HITBOX);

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
          this.stats.wealth = Math.max(0, this.stats.wealth - drain);
          this.stats.temptationHits += 1;
          this.totalTemptations += 1;
          this.prodigal.invuln = PHYSICS.IFRAME_SEC;

          if (ent.type === 'luxury_chest') {
            this.emitNarrative(
              's1_chest_trap',
              'PRODIGAL',
              '반짝이는 보물인 줄 알았는데…\n감당 못 할 사치 청구서였어!',
              2400
            );
          } else {
            this.emitNarrative(
              's1_friend_1',
              'FALSE_FRIEND',
              '역시 통 큰 내 친구!\n오늘 연회 비용도 네가 다 내는 거지?',
              2200
            );
          }
          break;
        }
      }

      if (this.stats.wealth <= 0) {
        this.phase = 'BANKRUPTCY_CLIMAX';
        this.bankruptOutroTimer = STAGE_CONFIG.STAGE_1.BANKRUPTCY_OUTRO_SEC;
        this.emitNarrative(
          's1_bankrupt_1',
          'FALSE_FRIEND',
          '빈털터리가 됐다고? 우린 이제 남이야!\n돈 떨어진 녀석은 당장 꺼져!',
          2400
        );
        return;
      }

      if (this.prodigal.y <= STAGE_CONFIG.STAGE_1.THRONE_TRAP_Y) {
        this.phase = 'BANKRUPTCY_CLIMAX';
        this.prodigal.y = Math.max(this.prodigal.y, STAGE_CONFIG.STAGE_1.THRONE_BLOCK_Y);
        this.throneDrainTimer = 0;
        this.bankruptOutroTimer = 0;
        this.emitNarrative(
          's1_throne_trap',
          'PRODIGAL',
          '드디어 황금 왕좌 코앞이야!\n…잠깐, 왜 다들 길을 막아서는 거지?!',
          2200
        );
      }
      return;
    }

    if (this.stage === 'STAGE_2') {
      for (const ent of this.entities) {
        if (ent.hidden) continue;
        const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES[ent.type]);
        if (!aabbOverlap(playerBox, entBox)) continue;

        if (ent.type === 'carob_pod') {
          ent.hidden = true;
          ent.respawnTimer = STAGE_CONFIG.STAGE_2.CAROB_RESPAWN_SEC;
          this.stats.hunger = Math.min(
            STAGE_CONFIG.STAGE_2.MAX_HUNGER,
            this.stats.hunger + STAGE_CONFIG.STAGE_2.CAROB_RESTORE
          );
          this.carobsEaten += 1;
          this.emitNarrative(
            's2_carob_1',
            'PRODIGAL',
            '돼지가 먹는 쥐엄나무 열매라도\n삼켜야 겨우 버틸 수 있어…',
            2200
          );
        } else if ((ent.type === 'pig' || ent.type === 'creditor') && this.prodigal.invuln <= 0) {
          this.resetStage2Checkpoint(ent.type);
          return;
        }
      }

      if (this.stats.hunger <= 0) {
        this.starvationTimer += dt;
        if (this.starvationTimer >= STAGE_CONFIG.STAGE_2.STARVATION_GRACE_SEC) {
          this.resetStage2Checkpoint('starved');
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
          2800
        );
        this.enterStage('STAGE_3');
      }
      return;
    }

    if (this.stage === 'STAGE_3') {
      for (const ent of this.entities) {
        if (ent.hidden || ent.type !== 'mirage_house' || ent.state === 'dissolving') continue;
        const dist = Math.hypot(this.prodigal.x - ent.x, this.prodigal.y - ent.y);
        if (dist <= STAGE_CONFIG.STAGE_3.MIRAGE_DISSOLVE_RADIUS) {
          ent.state = 'dissolving';
          ent.hidden = true;
          this.mirageSlowSec = STAGE_CONFIG.STAGE_3.MIRAGE_SLOW_SEC;
          this.emitNarrative(
            's3_mirage_1',
            'PRODIGAL',
            '저기 따뜻한 불빛이 보여! 쉬어가자…\n앗, 만지자마자 모래로 흩어졌어!',
            2400
          );
        }
      }

      if (this.prodigal.y <= STAGE_CONFIG.STAGE_3.REPENTANCE_ZONE_Y) {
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
      return;
    }

    if (this.stage === 'STAGE_4') {
      for (const ent of this.entities) {
        if (ent.hidden || ent.type !== 'accuser_shadow') continue;
        const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.accuser_shadow);
        if (aabbOverlap(playerBox, entBox) && this.prodigal.invuln <= 0) {
          this.shadowHits += 1;
          this.prodigal.y = Math.min(
            MAP_PIXEL_HEIGHT - 16,
            this.prodigal.y + STAGE_CONFIG.STAGE_4.KNOCKBACK_PX
          );
          this.prodigal.staggerSec = STAGE_CONFIG.STAGE_4.STAGGER_SEC;
          this.prodigal.invuln = PHYSICS.IFRAME_SEC;
          this.emitNarrative(
            's4_shadow_1',
            'ACCUSER',
            '네가 감히 어떤 얼굴로\n그 대문을 넘으려 해?',
            2000
          );
          break;
        }
      }

      if (this.prodigal.y <= STAGE_CONFIG.STAGE_4.ENCIRCLEMENT_TRIGGER_Y) {
        this.startStage4Encirclement();
      }
    }
  }

  resetStage2Checkpoint(reason) {
    this.prodigal.x = this.activeCheckpoint.x;
    this.prodigal.y = this.activeCheckpoint.y;
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.invuln = STAGE_CONFIG.STAGE_2.RESPAWN_INVULN_SEC;
    this.stats.hunger = Math.max(this.stats.hunger, STAGE_CONFIG.STAGE_2.RESPAWN_HUNGER_FLOOR);
    this.starvationTimer = 0;

    if (reason === 'pig') {
      this.emitNarrative('s2_hit_pig', 'PRODIGAL', '으악! 진흙탕에 나뒹굴었어…\n돼지보다 못한 신세라니!', 2200);
    } else if (reason === 'creditor') {
      this.emitNarrative('s2_hit_creditor', 'CREDITOR', '빚도 못 갚은 주제에 어딜 빠져나가!\n다시 우리 구석으로 돌아가!', 2200);
    } else {
      this.emitNarrative('s2_starved', 'PRODIGAL', '기력이 다해 쓰러지고 말았어…\n다시 힘을 내서 일어나야 해!', 2200);
    }
  }

  stepStage1Climax(dt) {
    this.prodigal.vx = 0;
    this.prodigal.vy = 0;
    this.prodigal.anim = 'idle';
    this.prodigal.y = Math.max(this.prodigal.y, STAGE_CONFIG.STAGE_1.THRONE_BLOCK_Y);

    if (this.stats.wealth > 0) {
      this.throneDrainTimer += dt;
      if (this.throneDrainTimer >= STAGE_CONFIG.STAGE_1.THRONE_DRAIN_INTERVAL_SEC) {
        this.throneDrainTimer -= STAGE_CONFIG.STAGE_1.THRONE_DRAIN_INTERVAL_SEC;
        const drain = calculateStage1DebtDrain(this.stats.temptationHits);
        this.stats.wealth = Math.max(0, this.stats.wealth - drain);
        this.stats.temptationHits += 1;
        this.totalTemptations += 1;
        if (this.stats.wealth === 0) {
          this.bankruptOutroTimer = STAGE_CONFIG.STAGE_1.BANKRUPTCY_OUTRO_SEC;
          this.emitNarrative(
            's1_bankrupt_1',
            'FALSE_FRIEND',
            '빈털터리가 됐다고? 우린 이제 남이야!\n돈 떨어진 녀석은 당장 꺼져!',
            2400
          );
        }
      }
      return;
    }

    this.bankruptOutroTimer -= dt;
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
          '⚠ 모래폭풍 방향이 바뀝니다!\n반대 방향으로 함께 버티세요!',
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

    // Spawn 10 encircling accuser shadows
    const ringRadius = 32;
    for (let i = 0; i < 10; i += 1) {
      const angle = (Math.PI * 2 * i) / 10;
      this.entities.push({
        id: `encircle_${i}`,
        type: 'accuser_shadow',
        x: this.prodigal.x + Math.cos(angle) * ringRadius,
        y: this.prodigal.y + Math.sin(angle) * ringRadius,
        facing: 'down',
      });
    }

    this.emitNarrative(
      's4_encircled_1',
      'ACCUSER',
      '어딜 가! 네 죄값을 치르기 전엔\n절대 한 발짝도 못 들어가!',
      1100
    );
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
          1100
        );
      }
      if (this.phaseTimerSec <= 0) {
        this.phase = 'FATHER_RESCUE';
        this.entities.push({
          id: 'father_rescue',
          type: 'father',
          x: 160,
          y: 88,
          facing: 'down',
        });
        this.emitNarrative(
          's4_father_run',
          'FATHER',
          '내 아들아!! 내 사랑하는 아들아!!\n아직 거리가 먼데도 내가 너를 보았단다!',
          2000
        );
      }
      return;
    }

    if (this.phase === 'FATHER_RESCUE') {
      const father = this.entities.find((e) => e.id === 'father_rescue');
      if (father && !this.shockwave) {
        const dx = this.prodigal.x - father.x;
        const dy = this.prodigal.y - father.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 14) {
          father.x = this.prodigal.x;
          father.y = this.prodigal.y - 10;
          this.shockwave = { x: this.prodigal.x, y: this.prodigal.y, r: 4 };
          this.emitNarrative(
            's4_shockwave',
            'NARRATOR',
            '아버지가 맨발로 달려와 목을 안고 입 맞추자\n모든 정죄의 어둠이 빛처럼 사라집니다!',
            2200
          );
        } else {
          const stepPx = STAGE_CONFIG.STAGE_4.FATHER_RUN_SPEED * dt;
          father.x += (dx / dist) * stepPx;
          father.y += (dy / dist) * stepPx;
        }
      } else if (this.shockwave) {
        this.shockwave.r += 380 * dt;
        for (const ent of this.entities) {
          if (ent.type === 'accuser_shadow' && !ent.hidden) {
            const d = Math.hypot(ent.x - this.shockwave.x, ent.y - this.shockwave.y);
            if (d <= this.shockwave.r) {
              ent.hidden = true;
            }
          }
        }
        if (this.shockwave.r >= STAGE_CONFIG.STAGE_4.SHOCKWAVE_MAX_RADIUS) {
          this.shockwave = null;
          this.prodigal.stunned = false;
          this.prodigal.spriteKey = 'prodigal_restored';
          this.phase = 'RESTORATION_CUTSCENE';
          this.phaseTimerSec = STAGE_CONFIG.STAGE_4.RESTORATION_OUTRO_SEC;
          this.emitNarrative(
            's4_restore_robe',
            'FATHER',
            '그만하거라! 제일 좋은 옷을 입히고\n손에 가락지를, 발에 새 신을 신기라!',
            2200
          );
        }
      }
      return;
    }

    if (this.phase === 'RESTORATION_CUTSCENE') {
      const prev = this.phaseTimerSec;
      this.phaseTimerSec -= dt;
      // Walk together toward the gate
      if (this.prodigal.y > 96) {
        this.prodigal.y = Math.max(96, this.prodigal.y - 42 * dt);
        this.prodigal.facing = 'up';
        this.prodigal.anim = 'walk';
        const father = this.entities.find((e) => e.id === 'father_rescue');
        if (father) {
          father.y = Math.max(88, father.y - 42 * dt);
          father.facing = 'up';
        }
      } else {
        this.prodigal.anim = 'idle';
      }

      if (prev > 1.4 && this.phaseTimerSec <= 1.4) {
        this.emitNarrative(
          's4_restore_feast',
          'FATHER',
          '살진 송아지를 잡으라! 내 아들은\n죽었다가 다시 살아났고 잃었다가 얻었노라!',
          2000
        );
      }

      if (this.phaseTimerSec <= 0) {
        this.enterStage('EPILOGUE');
      }
    }
  }
}
