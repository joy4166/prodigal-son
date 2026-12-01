// server/sim-climax.mjs
// Extracted climax state machines for:
// - Stage 1-2: 4-beat Golden Throne Bankruptcy Climax (forced pre-Throne bill-bomb detonation)
// - Stage 2-2: Waving Father + Mirage House Crumble Climax -> Repentance Prompt
// - Stage 3-2: Repentance Ridge Prompt
// - Stage 4-2: SELF_COLLAPSE (beats 1 & 2) -> ENCIRCLEMENT_STUN (96 shadows, 3 waves)
//              -> FATHER_RESCUE (GRACE_PATH_CLEAVE + DAWN_EMBRACE) -> RESTORATION_CUTSCENE
// Imports ONLY ../shared/constants.mjs (zero circular imports).

import {
  FX_EVENTS,
  PROMPT_IDS,
  SHADOW_GUILT_TAGS,
  STAGE_CONFIG,
  calculateStage4GuiltSpeedMultiplier,
  withSubjectParticle,
} from '../shared/constants.mjs';

const TUMBLE_FACINGS = ['down', 'left', 'up', 'right'];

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

// ---------------------------------------------------------------------------
// Stage 1-2 9.5s 4-Beat Golden Throne Bankruptcy Climax
// ---------------------------------------------------------------------------

export function startStage1BankruptcyClimax(sim) {
  sim.delayedNarratives = [];
  if (typeof sim.detonatePendingBillBombs === 'function') {
    sim.detonatePendingBillBombs({ forceAll: true });
  }
  sim.pendingBillBombs = [];
  if (sim.stats) {
    sim.stats.pendingBillBombs = 0;
  }
  sim.luxurySpeedBoostSec = 0;

  sim.phase = 'BANKRUPTCY_CLIMAX';
  sim.climaxBeat = 1;
  sim.climaxElapsedSec = 0;
  sim.climaxDrainTimer = 0;
  sim.prodigal.vx = 0;
  sim.prodigal.vy = 0;
  sim.prodigal.invuln = 0;
  sim.prodigal.staggerSec = 0;
  sim.prodigal.sliding = false;
  sim.prodigal.hidden = false;
  sim.prodigal.anim = 'idle';
  sim.prodigal.facing = 'down';

  const hallCenterX = 384;
  const hallCenterY = Math.min(134, Math.max(114, sim.prodigal.y));
  const crowdTypes = [
    'false_friend', 'party_dancer', 'temptress', 'false_friend',
    'party_dancer', 'temptress', 'false_friend', 'party_dancer',
  ];
  crowdTypes.forEach((type, i) => {
    const angle = (Math.PI * 2 * i) / crowdTypes.length;
    let sx = hallCenterX + Math.cos(angle) * 38;
    let sy = hallCenterY + Math.sin(angle) * 20;
    if (!sim.canEntityOccupy(sx, sy, type)) {
      sx = hallCenterX + Math.cos(angle) * 28;
      sy = hallCenterY + Math.sin(angle) * 14;
    }
    sim.entities.push({
      id: `climax_crowd_${i}`,
      type,
      behavior: 'climax_crowd',
      angle,
      x: sx,
      y: sy,
      targetX: sim.prodigal.x + Math.cos(angle) * 24,
      targetY: hallCenterY + Math.sin(angle) * 16,
      facing: Math.cos(angle) > 0 ? 'left' : 'right',
      anim: 'walk',
      hidden: false,
    });
  });

  const rawTeam = String(sim.getTeamName() || sim.getHostNickname() || '방장').trim();
  const cheerSubject = withSubjectParticle(rawTeam.slice(0, 10));
  sim.emitNarrative(
    's1_climax_cheer',
    'FALSE_FRIEND',
    `오늘도 ${cheerSubject} 쏜다!!\n끝까지 마시고 부어라!!`,
    2600,
    { x: sim.prodigal.x, y: sim.prodigal.y - 16 }
  );
}

export function stepStage1Climax(sim, dt) {
  const b1End = STAGE_CONFIG.STAGE_1.CLIMAX_BEAT1_CHEER_SEC;
  const b2End = b1End + STAGE_CONFIG.STAGE_1.CLIMAX_BEAT2_SCATTER_SEC;
  const b3End = b2End + STAGE_CONFIG.STAGE_1.CLIMAX_BEAT3_SPOTLIGHT_SEC;
  const b4End = b3End + STAGE_CONFIG.STAGE_1.CLIMAX_BEAT4_DROP_SEC;

  sim.climaxElapsedSec += dt;
  sim.prodigal.vx = 0;
  sim.prodigal.vy = 0;

  if (sim.climaxElapsedSec < b1End) {
    sim.climaxBeat = 1;
    for (const ent of sim.entities) {
      if (ent.behavior === 'climax_crowd' && !ent.hidden) {
        ent.x += (ent.targetX - ent.x) * Math.min(1, 4.5 * dt);
        ent.y += (ent.targetY - ent.y) * Math.min(1, 4.5 * dt);
      }
    }

    sim.climaxDrainTimer += dt;
    if (sim.climaxDrainTimer >= 0.28) {
      sim.climaxDrainTimer -= 0.28;
      const targetDebt = STAGE_CONFIG.STAGE_1.CLIMAX_TARGET_DEBT;
      const stepDrain = Math.max(
        14_000_000,
        Math.round(Math.abs(sim.stats.wealth - targetDebt) * 0.36)
      );
      sim.stats.wealth = Math.min(sim.stats.wealth - stepDrain, sim.stats.wealth);
      if (sim.climaxElapsedSec >= b1End - 0.35 && sim.stats.wealth > targetDebt) {
        sim.stats.wealth = targetDebt;
      }
      sim.stats.temptationHits += 1;
      sim.totalTemptations += 1;
      sim.emitFx(FX_EVENTS.COIN_LEECH, {
        amount: stepDrain,
        wealth: sim.stats.wealth,
        x: sim.prodigal.x,
        y: sim.prodigal.y - 10,
      });
    }
    return;
  }

  if (sim.climaxElapsedSec < b2End) {
    if (sim.climaxBeat < 2) {
      sim.climaxBeat = 2;
      sim.stats.wealth = Math.min(sim.stats.wealth, STAGE_CONFIG.STAGE_1.CLIMAX_TARGET_DEBT);
      sim.emitFx(FX_EVENTS.BANKRUPT, { wealth: sim.stats.wealth });
      sim.emitNarrative(
        's1_climax_betray',
        'FALSE_FRIEND',
        '뭐야, 빈털터리잖아?\n돈 없으면 당장 꺼져!',
        2300,
        { x: sim.prodigal.x, y: sim.prodigal.y - 16 }
      );
    }

    for (const ent of sim.entities) {
      if (ent.hidden) continue;
      if (
        ent.type === 'false_friend' ||
        ent.type === 'party_dancer' ||
        ent.type === 'temptress' ||
        ent.type === 'bouncer_guard'
      ) {
        const dir = unitVectorAway(ent.x, ent.y, sim.prodigal.x, sim.prodigal.y, 1, 0);
        ent.x += dir.x * 185 * dt;
        ent.y += dir.y * 185 * dt;
        ent.facing =
          Math.abs(dir.x) >= Math.abs(dir.y)
            ? (dir.x >= 0 ? 'right' : 'left')
            : (dir.y >= 0 ? 'down' : 'up');
        ent.anim = 'walk';
        if (Math.hypot(ent.x - sim.prodigal.x, ent.y - sim.prodigal.y) > 220) {
          ent.hidden = true;
        }
      }
    }
    return;
  }

  if (sim.climaxElapsedSec < b3End) {
    if (sim.climaxBeat < 3) {
      sim.climaxBeat = 3;
      for (const ent of sim.entities) {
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
      sim.prodigal.spriteKey = 'prodigal_ragged';
      sim.prodigal.facing = 'down';
      sim.prodigal.anim = 'idle';
      sim.emitFx(FX_EVENTS.SPOTLIGHT_ISOLATE, { x: sim.prodigal.x, y: sim.prodigal.y });
      sim.emitNarrative(
        's1_climax_alone',
        'PRODIGAL',
        '다 날렸는데 큰 흉년마저 왔어…\n아무도 날 도와주지 않는구나.',
        2500,
        { x: sim.prodigal.x, y: sim.prodigal.y }
      );
    }
    return;
  }

  if (sim.climaxElapsedSec < b4End) {
    if (sim.climaxBeat < 4) {
      sim.climaxBeat = 4;
      sim.emitFx(FX_EVENTS.FLOOR_DROP, { x: sim.prodigal.x, y: sim.prodigal.y });
      sim.emitNarrative(
        's1_climax_drop',
        'NARRATOR',
        '화려했던 거짓 무대가 무너지며\n진흙탕 돼지우리로 떨어집니다…',
        1600,
        { x: sim.prodigal.x, y: sim.prodigal.y }
      );
    }
    const dropProgress =
      (sim.climaxElapsedSec - b3End) / STAGE_CONFIG.STAGE_1.CLIMAX_BEAT4_DROP_SEC;
    sim.prodigal.z = -Math.round(dropProgress * dropProgress * 120 * 10) / 10;
    sim.prodigal.facing = TUMBLE_FACINGS[Math.floor(dropProgress * 10) % 4];
    return;
  }

  sim.prodigal.z = 0;
  sim.climaxBeat = 0;
  sim.enterStage('STAGE_2_1');
}

// ---------------------------------------------------------------------------
// Stage 2-2 Waving Father + Mirage House Crumble Climax
// ---------------------------------------------------------------------------

export function startStage2MirageClimax(sim) {
  sim.phase = 'STAGE2_MIRAGE_CLIMAX';
  sim.phaseTimerSec = STAGE_CONFIG.STAGE_2.MIRAGE_CRUMBLE_LEAD_SEC;
  sim.mirageDissolveStarted = false;
  sim.stage2PromptSent = false;
  sim.pigLaunchState = null;
  sim.prodigal.z = 0;
  sim.prodigal.vx = 0;
  sim.prodigal.vy = 0;
  sim.prodigal.invuln = 0;
  sim.prodigal.staggerSec = 0;
  sim.prodigal.sliding = false;
  sim.prodigal.hidden = false;
  sim.prodigal.stunned = false;
  sim.prodigal.facing = 'up';
  sim.prodigal.anim = 'idle';

  for (const ent of sim.entities) {
    if (ent.type === 'pursuer_creditor' || ent.type === 'pig' || ent.type === 'creditor') {
      ent.hidden = true;
    } else if (ent.type === 'mirage_house') {
      ent.state = 'intact';
      ent.anim = 'intact';
    }
  }

  sim.emitNarrative(
    's2_mirage_joy',
    'PRODIGAL',
    '아버지?! 저기 집 앞에서\n손을 흔들고 계셔!!',
    1800,
    { x: sim.prodigal.x, y: sim.prodigal.y }
  );
}

export function stepStage2MirageClimax(sim, dt) {
  sim.prodigal.vx = 0;
  sim.prodigal.vy = 0;
  sim.prodigal.anim = 'idle';

  if (!sim.stage2PromptSent) {
    sim.phaseTimerSec -= dt;
    if (!sim.mirageDissolveStarted && sim.phaseTimerSec <= 1.0) {
      sim.mirageDissolveStarted = true;
      for (const ent of sim.entities) {
        if (ent.type === 'mirage_house') {
          ent.state = 'dissolving';
          ent.anim = 'dissolving';
        }
      }
      sim.emitFx(FX_EVENTS.MIRAGE_FADE, { x: 384, y: 88 });
    }
    if (sim.phaseTimerSec <= 0) {
      sim.stage2PromptSent = true;
      for (const ent of sim.entities) {
        if (ent.type === 'mirage_house' || ent.type === 'father') {
          ent.hidden = true;
        }
      }
      sim.prodigal.facing = 'down';
      sim.emitFx(FX_EVENTS.MIRAGE_FADE, { x: 384, y: 100 });
      sim.activePromptId = PROMPT_IDS.STAGE2_REPENT;
      sim.confirmedSlots.clear();
      sim.emitStage2RepentPrompt();
    }
  }
}

// ---------------------------------------------------------------------------
// Stage 3-2 Repentance Ridge
// ---------------------------------------------------------------------------

export function enterStage3RepentancePrompt(sim) {
  sim.phase = 'REPENTANCE_PROMPT';
  sim.prodigal.vx = 0;
  sim.prodigal.vy = 0;
  sim.prodigal.invuln = 0;
  sim.prodigal.staggerSec = 0;
  sim.prodigal.stunned = false;
  sim.prodigal.anim = 'idle';
  sim.prodigal.facing = 'up';
  sim.stats.windWarnDir = null;
  sim.stats.windWarnSec = 0;
  sim.activePromptId = PROMPT_IDS.STAGE3_REPENT;
  sim.confirmedSlots.clear();
  sim.emitStage3RepentPrompt();
}

// ---------------------------------------------------------------------------
// Stage 4-2 Self-Collapse -> 96-Shadow Encirclement -> Father Rescue -> Restoration
// ---------------------------------------------------------------------------

export function spawnHordeBatch(
  sim,
  startIdx,
  count,
  startRadiusX,
  startRadiusY,
  targetRadiusX,
  targetRadiusY
) {
  const cx = sim.prodigal.x;
  const cy = sim.prodigal.y;
  for (let i = 0; i < count; i += 1) {
    const globalIdx = startIdx + i;
    const ringLayer = i % 3;
    const angle = (Math.PI * 2 * i) / count + startIdx * 0.19 + ringLayer * 0.08;
    const rx = targetRadiusX + ringLayer * 14;
    const ry = targetRadiusY + ringLayer * 12;
    const tx = Math.max(232, Math.min(536, cx + Math.cos(angle) * rx));
    const ty = Math.max(118, Math.min(358, cy + Math.sin(angle) * ry));
    sim.hordeList.push({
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

export function getOrSpawnFatherEntity(sim) {
  let father = sim.entities.find((e) => e.type === 'father' && !e.hidden);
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
    sim.entities.push(father);
  }
  return father;
}

export function startStage4SelfCollapse(sim) {
  sim.shadowSlideState = null;
  sim.guiltKneelSec = 0;
  sim.phase = 'SELF_COLLAPSE';
  sim.climaxBeat = 1;
  sim.selfCollapseElapsedSec = 0;
  sim.selfCollapseBeat2Sent = false;
  sim.screenShakeMs = STAGE_CONFIG.STAGE_4.SELF_COLLAPSE_SHAKE_MS;

  sim.hordeList = [];
  sim.gracePath = null;
  sim.dawnWaveProgress = undefined;

  sim.prodigal.stunned = true;
  sim.prodigal.kneeling = true;
  sim.prodigal.vx = 0;
  sim.prodigal.vy = 0;
  sim.prodigal.invuln = 0;
  sim.prodigal.staggerSec = 0;
  sim.prodigal.sliding = false;
  sim.prodigal.anim = 'kneel';
  sim.prodigal.facing = 'down';

  sim.stats.guilt = STAGE_CONFIG.STAGE_4.MAX_GUILT;
  sim.stats.speedMul =
    Math.round(calculateStage4GuiltSpeedMultiplier(STAGE_CONFIG.STAGE_4.MAX_GUILT) * 100) / 100;

  for (const ent of sim.entities) {
    if (ent.type !== 'father' && ent.type !== 'banquet_table') {
      ent.hidden = true;
    }
  }

  sim.emitFx(FX_EVENTS.SELF_COLLAPSE, {
    x: sim.prodigal.x,
    y: sim.prodigal.y,
    shakeMs: sim.screenShakeMs,
    beat: 1,
  });
  sim.emitNarrative(
    's4_self_collapse_1',
    'PRODIGAL',
    '죄책감에 다리가 풀려\n더는 한 걸음도 못 가겠어…',
    1800,
    { x: sim.prodigal.x, y: sim.prodigal.y }
  );
}

export function startStage4Encirclement(sim) {
  sim.shadowSlideState = null;
  sim.guiltKneelSec = 0;
  sim.phase = 'ENCIRCLEMENT_STUN';
  sim.climaxBeat = 3;
  sim.encircleElapsedSec = 0;
  sim.despairSent = false;
  sim.hordeWavesSpawned = { wave2: false, wave3: false };
  sim.hordeList = [];
  sim.gracePath = null;
  sim.dawnWaveProgress = undefined;
  sim.prodigal.stunned = true;
  sim.prodigal.kneeling = true;
  sim.prodigal.invuln = 0;
  sim.prodigal.staggerSec = 0;
  sim.prodigal.vx = 0;
  sim.prodigal.vy = 0;
  sim.prodigal.anim = 'kneel';
  sim.prodigal.facing = 'down';
  sim.stats.guilt = STAGE_CONFIG.STAGE_4.MAX_GUILT;

  // Hide off-screen corridor props/hazards during courtyard climax so all 96 climax shadows
  // travel compactly (< 2.0 KB total frame) alongside father & banquet_table!
  for (const ent of sim.entities) {
    if (ent.type !== 'father' && ent.type !== 'banquet_table') {
      ent.hidden = true;
    }
  }

  const totalHorde = STAGE_CONFIG.STAGE_4.CLIMAX_HORDE_TOTAL; // 96
  const wave1 = Math.floor(totalHorde / 3); // 32
  spawnHordeBatch(sim, 0, wave1, 96, 82, 24, 20);

  sim.emitNarrative(
    's4_horde_swarm',
    'ACCUSER',
    '사방이 다 네 죄악이다!\n절대 저 대문은 못 넘어!',
    3000,
    { x: sim.prodigal.x, y: sim.prodigal.y - 24 }
  );
}

export function stepStage4Climax(sim, dt) {
  // 0. SELF_COLLAPSE: Beat 1 (1.8s) -> Beat 2 (2.0s) -> ENCIRCLEMENT_STUN
  if (sim.phase === 'SELF_COLLAPSE') {
    sim.selfCollapseElapsedSec += dt;
    sim.prodigal.vx = 0;
    sim.prodigal.vy = 0;
    sim.prodigal.stunned = true;
    sim.prodigal.kneeling = true;
    sim.prodigal.anim = 'kneel';

    if (
      !sim.selfCollapseBeat2Sent &&
      sim.selfCollapseElapsedSec >= STAGE_CONFIG.STAGE_4.SELF_COLLAPSE_BEAT1_SEC
    ) {
      sim.selfCollapseBeat2Sent = true;
      sim.climaxBeat = 2;
      sim.screenShakeMs = Math.max(sim.screenShakeMs || 0, 350);
      sim.emitNarrative(
        's4_self_collapse_2',
        'PRODIGAL',
        '맞아… 내 힘으로는 도저히\n저 문턱을 넘을 수 없어…',
        2000,
        { x: sim.prodigal.x, y: sim.prodigal.y }
      );
    }

    if (sim.selfCollapseElapsedSec >= STAGE_CONFIG.STAGE_4.SELF_COLLAPSE_TOTAL_SEC) {
      startStage4Encirclement(sim);
    }
    return;
  }

  const totalHorde = STAGE_CONFIG.STAGE_4.CLIMAX_HORDE_TOTAL; // 96
  const wave1 = Math.floor(totalHorde / 3); // 32
  const wave2 = Math.floor((totalHorde - wave1) / 2); // 32
  const wave3 = totalHorde - wave1 - wave2; // 32

  // 1. ENCIRCLEMENT_STUN: 3.2s 96-shadow blackout build + 2.6s despair hold (5.8s total)
  if (sim.phase === 'ENCIRCLEMENT_STUN') {
    sim.climaxBeat = 3;
    sim.prodigal.kneeling = true;
    sim.prodigal.anim = 'kneel';
    const swarmSec = STAGE_CONFIG.STAGE_4.HORDE_SWARM_BUILD_SEC;
    const totalStunSec = swarmSec + STAGE_CONFIG.STAGE_4.DESPAIR_HOLD_SEC;
    sim.encircleElapsedSec += dt;

    if (!sim.hordeWavesSpawned.wave2 && sim.encircleElapsedSec >= 0.85) {
      sim.hordeWavesSpawned.wave2 = true;
      spawnHordeBatch(sim, wave1, wave2, 138, 114, 58, 48);
    }
    if (!sim.hordeWavesSpawned.wave3 && sim.encircleElapsedSec >= 1.7) {
      sim.hordeWavesSpawned.wave3 = true;
      spawnHordeBatch(sim, wave1 + wave2, wave3, 174, 144, 98, 82);
    }

    for (const hs of sim.hordeList) {
      const jx = Math.sin(sim.elapsedSec * 9 + hs.jitterSeed) * 1.6;
      const jy = Math.cos(sim.elapsedSec * 8 + hs.jitterSeed) * 1.4;
      hs.x += (hs.targetX + jx - hs.x) * Math.min(1, 5.2 * dt);
      hs.y += (hs.targetY + jy - hs.y) * Math.min(1, 5.2 * dt);
    }

    if (!sim.despairSent && sim.encircleElapsedSec >= swarmSec) {
      sim.despairSent = true;
      sim.emitNarrative(
        's4_despair_hold',
        'PRODIGAL',
        '어둠이 온 사방을 덮었어…\n이제 정말 끝인가 봐…',
        2600,
        { x: sim.prodigal.x, y: sim.prodigal.y }
      );
    }

    if (sim.encircleElapsedSec >= totalStunSec) {
      sim.phase = 'FATHER_RESCUE';
      sim.climaxBeat = 4;
      sim.fatherRescueElapsedSec = 0;
      sim.fatherImpactSent = false;
      sim.dawnEmbraceSent = false;
      sim.dawnWaveProgress = undefined;
      sim.shockwaves = [];

      const father = getOrSpawnFatherEntity(sim);
      sim.fatherSprintOrigin = { x: father.x, y: father.y };
      father.facing = 'down';
      father.anim = 'walk';

      sim.gracePath = {
        topX: Math.round(father.x),
        topY: Math.round(father.y),
        bottomX: Math.round(sim.prodigal.x),
        bottomY: Math.round(father.y + 8),
        width: STAGE_CONFIG.STAGE_4.GRACE_PATH_WIDTH_PX,
        progress: 0.05,
      };

      sim.emitFx(FX_EVENTS.GATE_LIGHT_BURST, { x: father.x, y: father.y });
      sim.emitFx(FX_EVENTS.GRACE_PATH_CLEAVE, {
        topX: father.x,
        topY: father.y,
        bottomX: sim.prodigal.x,
        bottomY: sim.prodigal.y + 8,
        width: STAGE_CONFIG.STAGE_4.GRACE_PATH_WIDTH_PX,
      });
      sim.emitNarrative(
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
  if (sim.phase === 'FATHER_RESCUE') {
    sim.climaxBeat = 4;
    const sprintSec = STAGE_CONFIG.STAGE_4.FATHER_SPRINT_SEC;
    const freezeEnd = sprintSec + STAGE_CONFIG.STAGE_4.IMPACT_FREEZE_SEC;
    const totalRescueSec = freezeEnd + STAGE_CONFIG.STAGE_4.DAWN_EMBRACE_SEC;

    sim.fatherRescueElapsedSec += dt;
    const father = getOrSpawnFatherEntity(sim);
    const embraceX = sim.prodigal.x - 12;
    const embraceY = sim.prodigal.y - 1;
    const pathWidth = STAGE_CONFIG.STAGE_4.GRACE_PATH_WIDTH_PX;
    const halfClear = pathWidth * 0.5 + 8;

    if (sim.fatherRescueElapsedSec < sprintSec) {
      const u = Math.min(1, sim.fatherRescueElapsedSec / sprintSec);
      const cleaveU = Math.min(1, sim.fatherRescueElapsedSec / 0.65);
      const beamBottomY =
        sim.fatherSprintOrigin.y + (sim.prodigal.y + 8 - sim.fatherSprintOrigin.y) * cleaveU;

      sim.gracePath = {
        topX: Math.round(sim.fatherSprintOrigin.x),
        topY: Math.round(sim.fatherSprintOrigin.y),
        bottomX: Math.round(sim.prodigal.x),
        bottomY: Math.round(beamBottomY),
        width: pathWidth,
        progress: Math.round(cleaveU * 100) / 100,
      };

      father.x = sim.fatherSprintOrigin.x + (embraceX - sim.fatherSprintOrigin.x) * u;
      father.y = sim.fatherSprintOrigin.y + (embraceY - sim.fatherSprintOrigin.y) * u;
      const dx = embraceX - sim.fatherSprintOrigin.x;
      const dy = embraceY - sim.fatherSprintOrigin.y;
      father.facing =
        Math.abs(dy) >= Math.abs(dx) ? (dy >= 0 ? 'down' : 'up') : (dx >= 0 ? 'right' : 'left');
      father.anim = 'walk';

      // Part the 96 shadows cleanly left & right outside the 56px vertical Golden Path!
      const centerPathX = (sim.fatherSprintOrigin.x + sim.prodigal.x) * 0.5;
      for (const hs of sim.hordeList) {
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
    sim.prodigal.kneeling = false;
    sim.prodigal.facing = 'left';
    sim.prodigal.anim = 'idle';
    sim.stats.guilt = 0;

    if (!sim.fatherImpactSent) {
      sim.fatherImpactSent = true;
      sim.emitFx(FX_EVENTS.FATHER_RESCUE, { x: sim.prodigal.x, y: sim.prodigal.y });
      sim.emitNarrative(
        's4_dawn_embrace',
        'NARRATOR',
        '아버지의 붉은 겉옷이 아들을 안자\n새벽빛이 모든 어둠을 녹입니다!',
        3700,
        { x: sim.prodigal.x, y: sim.prodigal.y - 12 }
      );
    }

    if (sim.fatherRescueElapsedSec < freezeEnd) {
      sim.dawnWaveProgress = 0;
      return;
    }

    // 3.7s Bottom-to-Top Sunrise Wave (DAWN_EMBRACE) sublimating all remaining shadows
    const dawnElapsed = sim.fatherRescueElapsedSec - freezeEnd;
    const dawnProgress = Math.max(
      0,
      Math.min(1, dawnElapsed / STAGE_CONFIG.STAGE_4.DAWN_EMBRACE_SEC)
    );
    sim.dawnWaveProgress = dawnProgress;

    if (!sim.dawnEmbraceSent) {
      sim.dawnEmbraceSent = true;
      sim.emitFx(FX_EVENTS.DAWN_EMBRACE, { x: sim.prodigal.x, y: sim.prodigal.y });
    }

    const sweepStartY = sim.prodigal.y + 150;
    const sweepEndY = Math.min(80, sim.prodigal.y - 180);
    const waveWorldY = sweepStartY + (sweepEndY - sweepStartY) * dawnProgress;

    for (let i = sim.hordeList.length - 1; i >= 0; i -= 1) {
      const hs = sim.hordeList[i];
      if (hs.y >= waveWorldY + 14) {
        sim.hordeList.splice(i, 1);
      } else if (hs.y >= waveWorldY - 12) {
        hs.stateCode = 2;
      }
    }

    if (sim.fatherRescueElapsedSec >= totalRescueSec) {
      sim.hordeList = [];
      sim.gracePath = null;
      sim.dawnWaveProgress = 1;
      sim.prodigal.stunned = false;
      sim.prodigal.kneeling = false;
      sim.climaxBeat = 0;
      sim.phase = 'RESTORATION_CUTSCENE';
      sim.phaseTimerSec = STAGE_CONFIG.STAGE_4.RESTORATION_OUTRO_SEC;
      sim.restoreStepFlags = { confess: false, robe: false, feast: false };
    }
    return;
  }

  // 3. RESTORATION_CUTSCENE (4.0s x 3 lines = 12.0s) -> EPILOGUE
  if (sim.phase === 'RESTORATION_CUTSCENE') {
    sim.climaxBeat = 0;
    sim.prodigal.kneeling = false;
    sim.phaseTimerSec -= dt;
    const lineSec = STAGE_CONFIG.STAGE_4.RESTORATION_LINE_SEC;
    const total = STAGE_CONFIG.STAGE_4.RESTORATION_OUTRO_SEC;
    const elapsed = total - sim.phaseTimerSec;
    const father = getOrSpawnFatherEntity(sim);

    if (!sim.restoreStepFlags.confess) {
      sim.restoreStepFlags.confess = true;
      sim.dawnWaveProgress = undefined;
      sim.emitNarrative(
        's4_son_confess',
        'PRODIGAL',
        '아버지… 제가 죄를 지어\n더는 아들이라 불릴 자격이 없습니다…',
        4000,
        { x: sim.prodigal.x, y: sim.prodigal.y }
      );
    }

    if (!sim.restoreStepFlags.robe && elapsed >= lineSec) {
      sim.restoreStepFlags.robe = true;
      sim.prodigal.spriteKey = 'prodigal_restored';
      sim.prodigal.facing = 'down';
      father.x = sim.prodigal.x - 14;
      father.y = sim.prodigal.y - 1;
      father.facing = 'right';
      father.anim = 'idle';
      sim.emitFx(FX_EVENTS.RESTORE_ROBE, { x: sim.prodigal.x, y: sim.prodigal.y });
      sim.emitNarrative(
        's4_restore_robe',
        'FATHER',
        '그만하거라! 제일 좋은 옷을 입히고\n손에 가락지를, 발에 신을 신기라!',
        4000,
        { x: father.x, y: father.y }
      );
    }

    if (elapsed >= lineSec * 2) {
      if (!sim.restoreStepFlags.feast) {
        sim.restoreStepFlags.feast = true;
        sim.emitNarrative(
          's4_restore_feast',
          'FATHER',
          '이 내 아들은 죽었다가 살아났고\n내가 잃었다가 다시 얻었노라!',
          4000,
          { x: father.x, y: father.y }
        );
      }

      const banquet = sim.entities.find((e) => e.type === 'banquet_table');
      const targetCenterX = banquet ? banquet.x : 384;
      const targetSonX = targetCenterX + 8;
      const targetSonY = (banquet ? banquet.y : 68) + 22;

      const dxGate = targetSonX - sim.prodigal.x;
      if (Math.abs(dxGate) > 1.2) {
        const stepX = Math.sign(dxGate) * Math.min(Math.abs(dxGate), 64 * dt);
        sim.prodigal.x += stepX;
      } else {
        sim.prodigal.x = targetSonX;
      }
      father.x = sim.prodigal.x - 16;

      if (sim.prodigal.y > targetSonY) {
        sim.prodigal.y = Math.max(targetSonY, sim.prodigal.y - 54 * dt);
        father.y = sim.prodigal.y;
        sim.prodigal.facing = 'up';
        sim.prodigal.anim = 'walk';
        father.facing = 'up';
        father.anim = 'walk';
      } else {
        sim.prodigal.facing = 'down';
        sim.prodigal.anim = 'idle';
        father.facing = 'down';
        father.anim = 'idle';
      }
    }

    if (sim.phaseTimerSec <= 0) {
      sim.enterStage('EPILOGUE');
    }
  }
}
