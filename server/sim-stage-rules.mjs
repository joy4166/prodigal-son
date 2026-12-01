// server/sim-stage-rules.mjs
// Extracted Chapter 1..4 stage rules, delayed Stage 1 bill bombs, Stage 3 wind & repeated cactus pushback,
// Stage 4 guilt accumulation, and objective progress stall tracking (noProgressSec).
// Imports ONLY ../shared/constants.mjs (zero circular imports).

import {
  ENTITY_HITBOXES,
  FX_EVENTS,
  MAP_TILE_HEIGHT,
  MAP_TILE_WIDTH,
  PHYSICS,
  PLAYER_HITBOX,
  STAGE_CONFIG,
  TILE_SIZE,
  WIND_VECTORS_8,
  aabbOverlap,
  calculateStage1BillBomb,
  calculateStage1DebtDrain,
  calculateStage2SpeedMultiplier,
  calculateStage4GuiltSpeedMultiplier,
  getWorldAABB,
} from '../shared/constants.mjs';

const LUXURY_BAIT_TYPES = new Set([
  'luxury_chest',
  'wine_table',
  'feast_cart',
  'party_dancer',
  'temptress',
]);

const MIRAGE_TYPES = new Set(['mirage_house', 'mirage_room', 'mirage_food', 'mirage_smile']);

const LUXURY_PICKUP_LINES = Object.freeze([
  Object.freeze({
    eventKey: 's1_luxury_1',
    speaker: 'PRODIGAL',
    text: '황금 보너스! 기분 최고야!\n발걸음이 훨씬 빨라졌어!',
  }),
  Object.freeze({
    eventKey: 's1_luxury_2',
    speaker: 'TEMPTRESS',
    text: '오늘 밤 주인공은 당신이에요!\n더 신나게 즐겨 보세요!',
  }),
  Object.freeze({
    eventKey: 's1_luxury_3',
    speaker: 'PRODIGAL',
    text: '화려한 잔치와 보너스 천국!\n지금이 인생 최고의 순간이야!',
  }),
]);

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

function maybeScheduleWealthWarnings(sim) {
  if (!sim.wealthHalfWarned && sim.stats.wealth <= 50_000_000 && sim.stats.wealth > 15_000_000) {
    sim.wealthHalfWarned = true;
    sim.scheduleNarrative(
      1.1,
      's1_wealth_half',
      'PRODIGAL',
      '지갑이 절반이나 줄었네…\n그래도 아직 괜찮을 거야!',
      2000,
      () => ({ x: sim.prodigal.x, y: sim.prodigal.y })
    );
  } else if (!sim.wealthLowWarned && sim.stats.wealth <= 15_000_000) {
    sim.wealthLowWarned = true;
    sim.scheduleNarrative(
      1.1,
      's1_wealth_low',
      'PRODIGAL',
      '돈이 바닥나고 있어!\n멈춰야 하는데 발이 안 서!',
      2000,
      () => ({ x: sim.prodigal.x, y: sim.prodigal.y })
    );
  }
}

export function detonatePendingBillBombs(sim, { forceAll = false, dt = 0 } = {}) {
  if (!Array.isArray(sim.pendingBillBombs)) {
    sim.pendingBillBombs = [];
  }
  let detonated = 0;

  for (let i = sim.pendingBillBombs.length - 1; i >= 0; i -= 1) {
    const bomb = sim.pendingBillBombs[i];
    if (!forceAll) {
      bomb.remainingSec -= dt;
    }
    if (forceAll || bomb.remainingSec <= 0) {
      sim.pendingBillBombs.splice(i, 1);
      const amount = Math.max(0, Math.round(Number(bomb.amount) || 0));
      sim.stats.wealth = (sim.stats.wealth || 0) - amount;
      detonated += 1;

      sim.emitFx(FX_EVENTS.BILL_BOMB, {
        amount,
        wealth: sim.stats.wealth,
        addictionStacks: Math.max(0, Math.trunc(sim.addictionStacks || 0)),
        forced: Boolean(forceAll),
        x: sim.prodigal.x,
        y: sim.prodigal.y,
      });

      if (!forceAll) {
        sim.emitNarrative(
          's1_bill_bomb',
          'PRODIGAL',
          '으악! 외상 청구서 폭탄이야!\n돈이 한꺼번에 빠져나갔어!',
          1800,
          { x: sim.prodigal.x, y: sim.prodigal.y }
        );
      }
      maybeScheduleWealthWarnings(sim);
    }
  }

  sim.stats.addictionStacks = Math.max(0, Math.trunc(sim.addictionStacks || 0));
  sim.stats.pendingBillBombs = sim.pendingBillBombs.length;
  return detonated;
}

export function stepStage3Wind(sim, dt) {
  const period = STAGE_CONFIG.STAGE_3.SANDSTORM_PERIOD_SEC;
  const warnLead = STAGE_CONFIG.STAGE_3.SANDSTORM_WARN_SEC;

  sim.windCycleElapsed += dt;
  const remaining = period - sim.windCycleElapsed;

  if (remaining <= warnLead && remaining > 0) {
    sim.stats.windWarnDir = WIND_VECTORS_8[sim.nextWindIndex].id;
    sim.stats.windWarnSec = Math.round(remaining * 10) / 10;
    if (!sim.windWarnSent) {
      sim.windWarnSent = true;
      sim.emitNarrative(
        's3_wind_warn',
        'PRODIGAL',
        '바람 방향이 바뀐다!\n가시벽에 안 닿게 잡아 줘!',
        1200,
        { x: sim.prodigal.x, y: sim.prodigal.y }
      );
    }
  } else if (sim.windCycleElapsed >= period) {
    sim.windCycleElapsed -= period;
    sim.currentWindIndex = sim.nextWindIndex;
    sim.nextWindIndex = sim.pickNextWindIndex(sim.currentWindIndex);
    sim.windWarnSent = false;
    sim.stats.windDir = WIND_VECTORS_8[sim.currentWindIndex].id;
    sim.stats.windWarnDir = null;
    sim.stats.windWarnSec = 0;
  } else {
    sim.stats.windWarnDir = null;
    sim.stats.windWarnSec = 0;
  }
}

export function addStage4Guilt(sim, amount) {
  sim.stats.guilt = Math.min(
    STAGE_CONFIG.STAGE_4.MAX_GUILT,
    Math.max(0, (sim.stats.guilt || 0) + amount)
  );
  sim.stats.speedMul =
    Math.round(calculateStage4GuiltSpeedMultiplier(sim.stats.guilt) * 100) / 100;

  if (sim.stats.guilt >= STAGE_CONFIG.STAGE_4.MAX_GUILT && sim.guiltKneelSec <= 0) {
    sim.guiltKneelSec = STAGE_CONFIG.STAGE_4.GUILT_KNEEL_SEC;
    sim.pendingRisingEdgeTaps = 0;
    sim.prodigal.stunned = true;
    sim.prodigal.kneeling = true;
    sim.prodigal.vx = 0;
    sim.prodigal.vy = 0;
    sim.prodigal.anim = 'kneel';
    sim.emitFx(FX_EVENTS.GUILT_OVERWHELM, { x: sim.prodigal.x, y: sim.prodigal.y });
    sim.emitNarrative(
      's4_guilt_kneel',
      'PRODIGAL',
      '죄책감에 주저앉았어!\n화살표를 연타해 일으켜 줘!',
      1700,
      { x: sim.prodigal.x, y: sim.prodigal.y }
    );
  }
}

export function resetObjectiveProgressTracker(sim) {
  sim.noProgressSec = 0;
  sim._lastObjectiveKey = null;
  sim._bestObjectiveDistPx = Infinity;
  sim._bestGoalTiles = Infinity;
  if (sim.stats) {
    sim.stats.noProgressSec = 0;
  }
}

export function updateObjectiveProgressTracker(sim, dt) {
  if (sim.phase !== 'PLAYING') {
    sim.noProgressSec = 0;
    return;
  }
  const wp = typeof sim.computeActiveWaypoint === 'function' ? sim.computeActiveWaypoint() : null;
  if (!wp) {
    sim.noProgressSec = 0;
    return;
  }

  const key = `${wp.kind}:${wp.x},${wp.y}`;
  const dist = Math.hypot(sim.prodigal.x - wp.x, sim.prodigal.y - wp.y);

  let goalTiles = -1;
  if (wp.kind === 'goal' && sim.goalDistMap && sim.mapData) {
    const w = sim.mapData.width || MAP_TILE_WIDTH;
    const h = sim.mapData.height || MAP_TILE_HEIGHT;
    const ptx = Math.max(0, Math.min(w - 1, Math.floor(sim.prodigal.x / TILE_SIZE)));
    const pty = Math.max(0, Math.min(h - 1, Math.floor(sim.prodigal.y / TILE_SIZE)));
    goalTiles = sim.goalDistMap[pty * w + ptx] ?? -1;
  }

  if (key !== sim._lastObjectiveKey) {
    sim._lastObjectiveKey = key;
    sim.noProgressSec = 0;
    sim._bestObjectiveDistPx = dist;
    sim._bestGoalTiles = goalTiles >= 0 ? goalTiles : Infinity;
  } else if (dist <= sim._bestObjectiveDistPx - 8) {
    sim.noProgressSec = 0;
    sim._bestObjectiveDistPx = dist;
    if (goalTiles >= 0 && goalTiles < sim._bestGoalTiles) {
      sim._bestGoalTiles = goalTiles;
    }
  } else if (wp.kind === 'goal' && goalTiles >= 0 && goalTiles < sim._bestGoalTiles) {
    sim.noProgressSec = 0;
    sim._bestGoalTiles = goalTiles;
    sim._bestObjectiveDistPx = Math.min(sim._bestObjectiveDistPx, dist);
  } else {
    sim.noProgressSec = (sim.noProgressSec || 0) + dt;
  }

  if (sim.stats) {
    sim.stats.noProgressSec = Math.round(Math.max(0, sim.noProgressSec) * 100) / 100;
  }
}

export function stepStage1Rules(sim, dt, playerBox) {
  detonatePendingBillBombs(sim, { forceAll: false, dt });

  const stage1Hazards = new Set([
    ...LUXURY_BAIT_TYPES,
    'false_friend',
    'bouncer_guard',
  ]);

  if (!sim.triggeredFunnelStations) {
    sim.triggeredFunnelStations = new Set();
  }

  for (const ent of sim.entities) {
    if (ent.hidden || !stage1Hazards.has(ent.type)) continue;

    const isFunnelStation = Boolean(ent.funnel);
    const funnelKey = ent.funnelStation || ent.id;
    if (isFunnelStation && sim.triggeredFunnelStations.has(funnelKey)) continue;

    if (!isFunnelStation) {
      if (ent.type === 'luxury_chest' && ent.state === 'opened') continue;
      if (LUXURY_BAIT_TYPES.has(ent.type) && (ent.luxuryCooldownSec || 0) > 0) continue;
    }
    if (ent.type === 'false_friend' && (ent.leechCooldownSec || 0) > 0) continue;
    if (ent.type === 'bouncer_guard' && sim.prodigal.hidden) continue;

    const hb = ENTITY_HITBOXES[ent.type];
    if (!hb) continue;
    const entBox = getWorldAABB(ent.x, ent.y, hb);
    if (!aabbOverlap(playerBox, entBox)) continue;

    // Funnel stations in STAGE_1_2 charge once per station even if invuln > 0 from adjacent hazards.
    if (!isFunnelStation && sim.prodigal.invuln > 0) continue;

    if (LUXURY_BAIT_TYPES.has(ent.type)) {
      if (isFunnelStation) {
        sim.triggeredFunnelStations.add(funnelKey);
      } else if (ent.type === 'luxury_chest') {
        ent.state = 'opened';
        ent.anim = 'opened';
      } else {
        ent.luxuryCooldownSec = 1.8;
      }

      sim.prodigal.invuln = PHYSICS.IFRAME_SEC;
      sim.addictionStacks = (sim.addictionStacks || 0) + 1;
      for (const ff of sim.entities) {
        if (ff.type === 'false_friend' || ff.behavior === 'leech_chase') {
          if (!Number.isFinite(ff.baseSpeed)) {
            ff.baseSpeed = Number(ff.speed ?? STAGE_CONFIG.STAGE_1.LEECH_CHASE_SPEED);
          }
          ff.speed =
            ff.baseSpeed + sim.addictionStacks * STAGE_CONFIG.STAGE_1.LEECH_SPEED_PER_STACK;
        }
      }
      sim.luxurySpeedBoostSec = STAGE_CONFIG.STAGE_1.LUXURY_SPEED_BOOST_SEC;
      sim.stats.speedMul = STAGE_CONFIG.STAGE_1.LUXURY_SPEED_MULT;
      sim.stats.temptationHits += 1;
      sim.totalTemptations += 1;
      if (ent.hitCountedForAlert) {
        ent.hitCountedForAlert = false;
      } else {
        sim.totalHazardHits += 1;
      }

      const bombAmount = calculateStage1BillBomb(sim.addictionStacks);
      sim.pendingBillBombs.push({
        remainingSec: STAGE_CONFIG.STAGE_1.BILL_BOMB_DELAY_SEC,
        amount: bombAmount,
      });

      sim.emitFx(FX_EVENTS.LUXURY_PICKUP, {
        itemType: ent.type,
        addictionStacks: sim.addictionStacks,
        boostSec: STAGE_CONFIG.STAGE_1.LUXURY_SPEED_BOOST_SEC,
        pendingBillBombs: sim.pendingBillBombs.length,
        funnel: isFunnelStation,
        funnelStation: ent.funnelStation || null,
        x: ent.x,
        y: ent.y,
      });

      const line = LUXURY_PICKUP_LINES[(sim.addictionStacks - 1) % LUXURY_PICKUP_LINES.length];
      sim.emitNarrative(line.eventKey, line.speaker, line.text, 1600, {
        x: ent.x,
        y: ent.y,
      });
      break;
    }

    const drain = calculateStage1DebtDrain(sim.stats.temptationHits);
    sim.stats.wealth -= drain;
    sim.stats.temptationHits += 1;
    sim.totalTemptations += 1;
    if (ent.hitCountedForAlert) {
      ent.hitCountedForAlert = false;
    } else {
      sim.totalHazardHits += 1;
    }
    sim.prodigal.invuln = PHYSICS.IFRAME_SEC;

    if (ent.type === 'bouncer_guard') {
      const away = unitVectorAway(sim.prodigal.x, sim.prodigal.y, ent.x, ent.y);
      sim.moveProdigalSubstepped(away.x * 36, away.y * 36);
      ent.alertedSec = 0;
      sim.emitFx(FX_EVENTS.DEBT_HIT, { amount: drain, wealth: sim.stats.wealth, x: ent.x, y: ent.y });
    } else if (ent.type === 'false_friend') {
      ent.leechCooldownSec = STAGE_CONFIG.STAGE_1.LEECH_COOLDOWN_SEC;
      sim.leechHitCount += 1;
      const odd = sim.leechHitCount % 2 === 1;
      sim.emitFx(FX_EVENTS.COIN_LEECH, { amount: drain, wealth: sim.stats.wealth, x: ent.x, y: ent.y });
      sim.emitNarrative(
        odd ? 's1_leech_1' : 's1_leech_2',
        'FALSE_FRIEND',
        odd
          ? '역시 통 큰 내 친구!\n오늘 술값은 네가 내는 거지?'
          : '우와, 지갑 두둑한 것 봐!\n오늘 파티 비용도 부탁해~!',
        1900,
        { x: ent.x, y: ent.y }
      );
    }

    maybeScheduleWealthWarnings(sim);
    break;
  }

  sim.stats.addictionStacks = Math.max(0, Math.trunc(sim.addictionStacks || 0));
  sim.stats.pendingBillBombs = sim.pendingBillBombs.length;

  if (sim.stage === 'STAGE_1_1') {
    if (Math.hypot(sim.prodigal.x - sim.goal.x, sim.prodigal.y - sim.goal.y) <= sim.goal.radius) {
      detonatePendingBillBombs(sim, { forceAll: true });
      sim.stagesClearedSet.add('STAGE_1_1');
      sim.enterStage('STAGE_1_2');
    }
    return;
  }

  const throne = sim.entities.find((e) => e.type === 'throne');
  const distThrone = throne
    ? Math.hypot(sim.prodigal.x - throne.x, sim.prodigal.y - throne.y)
    : Infinity;
  const distGoal = Math.hypot(sim.prodigal.x - sim.goal.x, sim.prodigal.y - sim.goal.y);

  if (
    sim.prodigal.y <= 140 &&
    (distThrone <= STAGE_CONFIG.STAGE_1.CLIMAX_TRIGGER_DIST || distGoal <= 24)
  ) {
    sim.stagesClearedSet.add('STAGE_1_2');
    sim.startStage1BankruptcyClimax();
  }
}

export function stepStage2Rules(sim, dt, playerBox) {
  for (const ent of sim.entities) {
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

    if (ent.type === 'carob_pod' && sim.prodigal.z <= 0) {
      ent.hidden = true;
      ent.respawnTimer = STAGE_CONFIG.STAGE_2.CAROB_RESPAWN_SEC;
      sim.stats.hunger = Math.min(
        STAGE_CONFIG.STAGE_2.MAX_HUNGER,
        sim.stats.hunger + STAGE_CONFIG.STAGE_2.CAROB_RESTORE
      );
      sim.stats.speedMul =
        Math.round(calculateStage2SpeedMultiplier(sim.stats.hunger) * 100) / 100;
      sim.carobsEaten += 1;

      const line = CAROB_LINES[sim.carobLineIdx % CAROB_LINES.length];
      sim.carobLineIdx += 1;
      sim.emitFx(FX_EVENTS.CAROB_EAT, { x: ent.x, y: ent.y, hunger: sim.stats.hunger });
      sim.emitNarrative(line.eventKey, 'PRODIGAL', line.text, line.durationMs, {
        x: sim.prodigal.x,
        y: sim.prodigal.y,
      });
    } else if (
      ent.type === 'pig' &&
      sim.prodigal.z <= 0 &&
      sim.prodigal.invuln <= 0 &&
      !sim.pigLaunchState
    ) {
      const dir = unitVectorAway(sim.prodigal.x, sim.prodigal.y, ent.x, ent.y);
      sim.pigLaunchState = {
        elapsedSec: 0,
        durationSec: STAGE_CONFIG.STAGE_2.PIG_LAUNCH_DURATION_SEC,
        dirX: dir.x,
        dirY: dir.y,
        totalDistPx: STAGE_CONFIG.STAGE_2.PIG_LAUNCH_DIST_PX,
        movedDistPx: 0,
      };
      sim.stats.hunger = Math.max(
        0,
        sim.stats.hunger - STAGE_CONFIG.STAGE_2.PIG_LAUNCH_HUNGER_PENALTY
      );
      sim.stats.speedMul =
        Math.round(calculateStage2SpeedMultiplier(sim.stats.hunger) * 100) / 100;
      sim.prodigal.stunned = true;
      sim.prodigal.sliding = false;
      sim.prodigal.invuln = STAGE_CONFIG.STAGE_2.PIG_LAUNCH_DURATION_SEC + PHYSICS.IFRAME_SEC;
      sim.totalHazardHits += 1;

      for (const pc of sim.entities) {
        if (pc.type === 'pursuer_creditor') {
          pc.pauseSec = STAGE_CONFIG.STAGE_2.PURSUER_PIG_HIT_PAUSE_SEC;
        }
      }

      sim.emitFx(FX_EVENTS.PIG_LAUNCH, {
        x: sim.prodigal.x,
        y: sim.prodigal.y,
        dirX: dir.x,
        dirY: dir.y,
      });
      sim.emitNarrative(
        's2_pig_launch',
        'PRODIGAL',
        '으악! 돼지한테 받혔어!\n얼른 열매를 먹자!',
        1600,
        { x: sim.prodigal.x, y: sim.prodigal.y }
      );
      break;
    } else if (
      (ent.type === 'creditor' || ent.type === 'pursuer_creditor') &&
      !sim.prodigal.hidden &&
      sim.prodigal.z <= 0 &&
      sim.prodigal.invuln <= 0
    ) {
      if (ent.hitCountedForAlert) {
        ent.hitCountedForAlert = false;
      } else {
        sim.totalHazardHits += 1;
      }
      ent.alertedSec = 0;
      sim.resetToCheckpoint('caught');
      return;
    }
  }

  if (sim.stats.hunger <= 0) {
    sim.starvationTimer += dt;
    if (sim.starvationTimer >= STAGE_CONFIG.STAGE_2.STARVATION_GRACE_SEC) {
      sim.totalHazardHits += 1;
      sim.resetToCheckpoint('starved');
      return;
    }
  } else {
    sim.starvationTimer = 0;
  }

  if (sim.stage === 'STAGE_2_1') {
    if (Math.hypot(sim.prodigal.x - sim.goal.x, sim.prodigal.y - sim.goal.y) <= sim.goal.radius) {
      sim.stagesClearedSet.add('STAGE_2_1');
      sim.enterStage('STAGE_2_2');
    }
    return;
  }

  const fatherWave = sim.entities.find((e) => e.type === 'father' && !e.hidden);
  const distFather = fatherWave
    ? Math.hypot(sim.prodigal.x - fatherWave.x, sim.prodigal.y - fatherWave.y)
    : Infinity;
  const distGoal = Math.hypot(sim.prodigal.x - sim.goal.x, sim.prodigal.y - sim.goal.y);
  const shouldTriggerMirage = fatherWave
    ? distFather <= STAGE_CONFIG.STAGE_2.MIRAGE_FATHER_TRIGGER_DIST
    : distGoal <= 18;

  if (shouldTriggerMirage) {
    sim.startStage2MirageClimax();
  }
}

function applyWalkablePushbackTowardCheckpoint(sim, totalPushPx) {
  const cp = sim.activeCheckpoint || sim.spawn;
  if (!cp) return false;
  const subSteps = 4;
  const stepLen = totalPushPx / subSteps;
  let moved = false;
  for (let s = 0; s < subSteps; s += 1) {
    const distToCp = Math.hypot(cp.x - sim.prodigal.x, cp.y - sim.prodigal.y);
    if (distToCp <= 12) break;
    let stepTarget = null;
    if (sim.hasLineOfSight(sim.prodigal.x, sim.prodigal.y, cp.x, cp.y)) {
      stepTarget = cp;
    } else {
      stepTarget = sim.computeNextWalkableTileCenter(sim.prodigal.x, sim.prodigal.y, cp.x, cp.y);
    }
    if (!stepTarget) break;
    const pdx = stepTarget.x - sim.prodigal.x;
    const pdy = stepTarget.y - sim.prodigal.y;
    const plen = Math.hypot(pdx, pdy);
    if (plen <= 0.001) break;
    const moveLen = Math.min(stepLen, distToCp);
    sim.moveProdigalSubstepped((pdx / plen) * moveLen, (pdy / plen) * moveLen);
    moved = true;
  }
  return moved;
}

export function stepStage3Rules(sim, _dt, playerBox) {
  // Airborne immunity: while z > 0 (WHIRLWIND_TELEPORT), ignore ALL ground hazards & mirages!
  if (sim.prodigal.z <= 0 && !sim.whirlwindLiftState) {
    for (const ent of sim.entities) {
      if (ent.hidden) continue;

      if (MIRAGE_TYPES.has(ent.type) && ent.state !== 'dissolving') {
        const dist = Math.hypot(sim.prodigal.x - ent.x, sim.prodigal.y - ent.y);
        if (dist <= STAGE_CONFIG.STAGE_3.MIRAGE_DISSOLVE_RADIUS) {
          ent.state = 'dissolving';
          ent.anim = 'dissolving';
          ent.dissolveTimer = 0.65;
          sim.mirageSlowSec = STAGE_CONFIG.STAGE_3.MIRAGE_SLOW_SEC;
          sim.stats.speedMul = STAGE_CONFIG.STAGE_3.MIRAGE_SLOW_FACTOR;

          const mLine = MIRAGE_LINES[ent.type] || MIRAGE_LINES.mirage_house;
          sim.emitFx(FX_EVENTS.MIRAGE_FADE, { id: ent.id, x: ent.x, y: ent.y });
          sim.emitNarrative(mLine.eventKey, 'PRODIGAL', mLine.text, mLine.durationMs, {
            x: sim.prodigal.x,
            y: sim.prodigal.y,
          });
        }
        continue;
      }

      if (ent.type === 'sand_whirlwind' && ent.state === 'active' && sim.prodigal.invuln <= 0) {
        const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.sand_whirlwind);
        if (aabbOverlap(playerBox, entBox)) {
          const dropTarget = sim.pickSafeWhirlwindDropZone();
          const fromX = sim.prodigal.x;
          const fromY = sim.prodigal.y;
          sim.whirlwindLiftState = {
            elapsedSec: 0,
            durationSec: STAGE_CONFIG.STAGE_3.WHIRLWIND_TELEPORT_SEC,
            startX: fromX,
            startY: fromY,
            targetX: dropTarget.x,
            targetY: dropTarget.y,
          };
          sim.prodigal.stunned = true;
          sim.prodigal.sliding = false;
          sim.prodigal.z = 1;
          sim.totalHazardHits += 1;

          sim.emitFx(FX_EVENTS.WHIRLWIND_TELEPORT, {
            id: ent.id,
            fromX,
            fromY,
            toX: dropTarget.x,
            toY: dropTarget.y,
          });
          sim.emitNarrative(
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

      if (ent.type === 'cactus' && sim.prodigal.invuln <= 0) {
        const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.cactus);
        if (aabbOverlap(playerBox, entBox)) {
          const now = sim.stageElapsedSec;
          const windowSec = STAGE_CONFIG.STAGE_3.CACTUS_REPEAT_HIT_WINDOW_SEC;
          const prevHits = Array.isArray(sim.cactusHitTimestamps) ? sim.cactusHitTimestamps : [];
          sim.cactusHitTimestamps = prevHits.filter((t) => now - t <= windowSec);
          sim.cactusHitTimestamps.push(now);

          const isRepeatHit =
            sim.cactusHitTimestamps.length >= STAGE_CONFIG.STAGE_3.CACTUS_REPEAT_HIT_THRESHOLD;

          const dir = unitVectorAway(sim.prodigal.x, sim.prodigal.y, ent.x, ent.y);
          if (isRepeatHit) {
            sim.cactusHitTimestamps = [];
            const pushed = applyWalkablePushbackTowardCheckpoint(
              sim,
              STAGE_CONFIG.STAGE_3.CACTUS_REPEAT_PUSHBACK_PX
            );
            if (!pushed) {
              const rkb = STAGE_CONFIG.STAGE_3.CACTUS_REPEAT_PUSHBACK_PX;
              sim.moveProdigalSubstepped(dir.x * rkb, dir.y * rkb);
            }
          } else {
            const kb = STAGE_CONFIG.STAGE_3.CACTUS_KNOCKBACK_PX;
            sim.moveProdigalSubstepped(dir.x * kb, dir.y * kb);
          }

          sim.prodigal.staggerSec = STAGE_CONFIG.STAGE_3.CACTUS_STAGGER_SEC;
          sim.prodigal.invuln = PHYSICS.IFRAME_SEC;
          sim.prodigal.sliding = false;
          sim.totalHazardHits += 1;

          sim.emitFx(FX_EVENTS.THORN_STUN, {
            x: ent.x,
            y: ent.y,
            repeatPushback: isRepeatHit,
            staggerSec: STAGE_CONFIG.STAGE_3.CACTUS_STAGGER_SEC,
          });
          sim.emitNarrative(
            isRepeatHit ? 's3_cactus_repeat' : 's3_cactus_hit',
            'PRODIGAL',
            isRepeatHit
              ? '가시벽에 계속 부딪혀\n뒤로 크게 밀려났어!'
              : '아야! 가시벽에 찔렸어!\n바람을 보며 가운데로 가자!',
            1500,
            { x: sim.prodigal.x, y: sim.prodigal.y }
          );
          break;
        }
      } else if (ent.type === 'dust_devil' && sim.prodigal.invuln <= 0) {
        const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.dust_devil);
        if (aabbOverlap(playerBox, entBox)) {
          const dir = unitVectorAway(sim.prodigal.x, sim.prodigal.y, ent.x, ent.y);
          const kb = STAGE_CONFIG.STAGE_3.CACTUS_KNOCKBACK_PX;
          sim.moveProdigalSubstepped(dir.x * kb, dir.y * kb);
          sim.prodigal.staggerSec = STAGE_CONFIG.STAGE_3.CACTUS_STAGGER_SEC;
          sim.prodigal.invuln = PHYSICS.IFRAME_SEC;
          sim.prodigal.sliding = false;
          sim.totalHazardHits += 1;

          sim.emitFx(FX_EVENTS.CACTUS_BOUNCE, { x: ent.x, y: ent.y });
          sim.emitNarrative(
            's3_dust_hit',
            'PRODIGAL',
            '앗! 모래 돌개바람에 휩쓸렸어!\n길 한가운데로 가자!',
            1500,
            { x: sim.prodigal.x, y: sim.prodigal.y }
          );
          break;
        }
      }
    }
  }

  if (sim.prodigal.z > 0 || sim.whirlwindLiftState) return;

  if (sim.stage === 'STAGE_3_1') {
    if (Math.hypot(sim.prodigal.x - sim.goal.x, sim.prodigal.y - sim.goal.y) <= sim.goal.radius) {
      sim.stagesClearedSet.add('STAGE_3_1');
      sim.enterStage('STAGE_3_2');
    }
    return;
  }

  if (
    Math.hypot(sim.prodigal.x - sim.goal.x, sim.prodigal.y - sim.goal.y) <=
    STAGE_CONFIG.STAGE_3.REPENTANCE_TRIGGER_DIST
  ) {
    sim.enterStage3RepentancePrompt();
  }
}

export function stepStage4Rules(sim, dt, playerBox) {
  // guilt_echo & accuser_shadow hits (guarded by invuln, guiltImmuneSec, & guiltKneelSec)
  const guiltProtected =
    sim.prodigal.invuln > 0 || sim.guiltImmuneSec > 0 || sim.guiltKneelSec > 0;

  if (!guiltProtected) {
    for (const ent of sim.entities) {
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
          sim.totalHazardHits += 1;
          sim.prodigal.invuln = PHYSICS.IFRAME_SEC;
          addStage4Guilt(sim, STAGE_CONFIG.STAGE_4.GUILT_PER_HIT);

          sim.emitFx(FX_EVENTS.GUILT_ECHO_HIT, {
            id: ent.id,
            variant: ent.variant,
            x: ent.x,
            y: ent.y,
            guilt: sim.stats.guilt,
          });
          sim.emitNarrative(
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

      if (ent.type === 'accuser_shadow' && !sim.shadowSlideState) {
        const entBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES.accuser_shadow);
        if (aabbOverlap(playerBox, entBox)) {
          sim.shadowHits += 1;
          sim.totalHazardHits += 1;
          const dir = unitVectorAway(sim.prodigal.x, sim.prodigal.y, ent.x, ent.y, 0, 1);
          sim.shadowSlideState = {
            elapsedSec: 0,
            durationSec: STAGE_CONFIG.STAGE_4.SHADOW_SLIDE_SEC,
            dirX: dir.x,
            dirY: dir.y,
            totalDistPx: STAGE_CONFIG.STAGE_4.SHADOW_KNOCKBACK_PX,
            movedDistPx: 0,
          };
          sim.stepShadowSlide(Math.min(dt, 1 / 60));
          sim.prodigal.staggerSec = STAGE_CONFIG.STAGE_4.SHADOW_SLIDE_SEC;
          sim.prodigal.invuln = STAGE_CONFIG.STAGE_4.SHADOW_INVULN_SEC;
          ent.hitCooldownSec = 1.0;

          addStage4Guilt(sim, STAGE_CONFIG.STAGE_4.GUILT_PER_HIT);

          const line = SHADOW_LINES[sim.shadowLineIdx % SHADOW_LINES.length];
          sim.shadowLineIdx += 1;
          sim.emitFx(FX_EVENTS.SHADOW_HIT, {
            x: ent.x,
            y: ent.y,
            tagIdx: ent.tagIdx,
            guilt: sim.stats.guilt,
          });
          sim.emitNarrative(line.eventKey, 'ACCUSER', line.text, line.durationMs, {
            x: ent.x,
            y: ent.y,
          });
          break;
        }
      }
    }
  }

  if (sim.stage === 'STAGE_4_1') {
    if (Math.hypot(sim.prodigal.x - sim.goal.x, sim.prodigal.y - sim.goal.y) <= sim.goal.radius) {
      sim.stagesClearedSet.add('STAGE_4_1');
      sim.enterStage('STAGE_4_2');
    }
    return;
  }

  const distGoal = Math.hypot(sim.prodigal.x - sim.goal.x, sim.prodigal.y - sim.goal.y);
  if (
    sim.prodigal.y <= 260 &&
    Math.abs(sim.prodigal.x - sim.goal.x) <= 88 &&
    (distGoal <= 48 ||
      (sim.prodigal.y <= 248 && distGoal <= STAGE_CONFIG.STAGE_4.CLIMAX_TRIGGER_DIST))
  ) {
    sim.stagesClearedSet.add('STAGE_4_2');
    sim.startStage4SelfCollapse();
  }
}

export function stepStageRules(sim, dt) {
  const playerBox = getWorldAABB(sim.prodigal.x, sim.prodigal.y, PLAYER_HITBOX);
  const chapter = getChapterNumber(sim.stage);

  if (chapter === 1) {
    stepStage1Rules(sim, dt, playerBox);
  } else if (chapter === 2) {
    stepStage2Rules(sim, dt, playerBox);
  } else if (chapter === 3) {
    stepStage3Rules(sim, dt, playerBox);
  } else if (chapter === 4) {
    stepStage4Rules(sim, dt, playerBox);
  }
}
