// tests/room-and-roles.test.mjs
// v4.1 Authoritative Unit, Fisher-Yates Schedule, Leaderboard & WebSocket Integration Suite:
// - 48x48 dimensions, 34 ENTITY_HITBOXES (zero memory_lantern), DIR_BIT bitmasks, SPLIT_PAD_ORDER adaptive tablet thumb pads
// - Digit-aware Korean subject particle (0..9 + Hangul + honorifics), Stage 1-4 v4.1 curves & bill bombs
// - Seeded mulberry32 Fisher-Yates computeStageRoleSchedule (1-1 == 1-2, strict per-slot derangement on 2-1/3-1/4-1)
// - v4.1 STATE_SNAPSHOT & FX_EVENT protocol validation + negative boundary rejections
// - Windows-serialized LeaderboardStore ({ filePath }), anti-cheat eligibility, GET /api/leaderboard, & subscribe_dashboard
// - Live HTTP/WS room lifecycle, Lobby previewDirsBySlot == STAGE_1_1 parity, transient Wi-Fi blip vs solo-abandonment,
//   slotInputs masking, opposing-input tugOfWar, & ordered mid-prompt reconnect hydration

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { WebSocket } from 'ws';

import {
  ARCADE_STAGES,
  DIRS,
  DIR_BIT,
  ENTITY_HITBOXES,
  FX_EVENTS,
  GAME_HEIGHT,
  GAME_WIDTH,
  MAP_PIXEL_HEIGHT,
  MAP_PIXEL_WIDTH,
  MAP_REQUIREMENTS_V4,
  MAP_TILE_HEIGHT,
  MAP_TILE_WIDTH,
  OBJECTIVE_HINT_STALL_SEC,
  PHYSICS,
  PLAYER_HITBOX,
  PROMPT_IDS,
  ROOM_STATES,
  SHADOW_GUILT_TAGS,
  SIM_PHASES,
  SNAPSHOT_RATE,
  SPLIT_PAD_ORDER,
  STAGES,
  STAGE_ALIASES,
  STAGE_BRIEFINGS,
  STAGE_CONFIG,
  TICK_RATE,
  TILE_SIZE,
  VALID_FX_EVENTS,
  aabbOverlap,
  calculateStage1BillBomb,
  calculateStage1DebtDrain,
  calculateStage2SpeedMultiplier,
  calculateStage4GuiltSpeedMultiplier,
  computeSplitPadAssignment,
  computeStageRoleSchedule,
  decodeDirsBitmask,
  didRoleChangeForStage,
  encodeDirsBitmask,
  getAssignedDirections,
  getEffectiveDirections,
  getRoleDirections,
  getWorldAABB,
  isSameRoleAssignment,
  isStrictPerSlotDerangement,
  normalizeStageId,
  withSubjectParticle,
} from '../shared/constants.mjs';

import {
  C2S_TYPES,
  ERROR_CODES,
  S2C_TYPES,
  parseClientMessage,
  sanitizeNickname,
  sanitizeTeamName,
  validateClientMessage,
  validateServerMessage,
} from '../shared/protocol.mjs';

import { LeaderboardStore, isEligibleForLeaderboard } from '../server/leaderboard.mjs';
import { createGameServer } from '../server/index.mjs';

function makeTempLeaderboardPath(prefix = 'wbh-lb') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
  return {
    dir,
    filePath: path.join(dir, 'leaderboard.json'),
    cleanup() {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

function createTestClient(port) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    const rawLog = [];
    const waiters = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString('utf8'));
      rawLog.push(msg);
      const check = validateServerMessage(msg);
      assert.equal(check.ok, true, `Invalid S2C schema for ${msg.type}: ${check.error}`);

      const waiterIdx = waiters.findIndex((w) => w.predicate(msg));
      if (waiterIdx !== -1) {
        const [w] = waiters.splice(waiterIdx, 1);
        clearTimeout(w.timer);
        w.resolve(msg);
      } else {
        inbox.push(msg);
      }
    });

    const api = {
      ws,
      inbox,
      rawLog,
      send(type, payload = {}) {
        ws.send(JSON.stringify({ type, ...payload }));
      },
      waitFor(typeOrPredicate, timeoutMs = 4000) {
        const predicate =
          typeof typeOrPredicate === 'function'
            ? typeOrPredicate
            : (m) => m.type === typeOrPredicate;

        const existingIdx = inbox.findIndex(predicate);
        if (existingIdx !== -1) {
          const [found] = inbox.splice(existingIdx, 1);
          return Promise.resolve(found);
        }

        return new Promise((res, rej) => {
          const timer = setTimeout(() => {
            const idx = waiters.findIndex((w) => w.resolve === res);
            if (idx !== -1) waiters.splice(idx, 1);
            rej(new Error(`Timed out waiting for WS message (${typeOrPredicate})`));
          }, timeoutMs);
          waiters.push({ predicate, resolve: res, timer });
        });
      },
      close() {
        return new Promise((res) => {
          if (ws.readyState === WebSocket.CLOSED) {
            res();
            return;
          }
          ws.once('close', () => res());
          ws.close();
        });
      },
    };

    ws.once('open', () => resolve(api));
    ws.once('error', reject);
  });
}

// ---------------------------------------------------------------------------
// 1. Shared Constants, 34 Hitboxes, v4.1 FX/Phases, DIR_BIT, Split Pad & Briefings
// ---------------------------------------------------------------------------

test('v4.1 constants, 34 entity hitboxes, DIR_BIT masks, adaptive tablet split pad, and Narrative purity match spec', () => {
  assert.equal(GAME_WIDTH, 320);
  assert.equal(GAME_HEIGHT, 288);
  assert.equal(TILE_SIZE, 16);
  assert.equal(MAP_TILE_WIDTH, 48);
  assert.equal(MAP_TILE_HEIGHT, 48);
  assert.equal(MAP_PIXEL_WIDTH, 768);
  assert.equal(MAP_PIXEL_HEIGHT, 768);
  assert.equal(TICK_RATE, 30);
  assert.equal(SNAPSHOT_RATE, 20);
  assert.equal(OBJECTIVE_HINT_STALL_SEC, 12);
  assert.equal(PHYSICS.MAX_SUBSTEP_PX, 4);
  assert.equal(PHYSICS.TUG_OF_WAR_JITTER_PX, 2.5);
  assert.equal(PHYSICS.GAMEPAD_DEADZONE, 0.35);

  assert.equal(STAGES.length, 11);
  assert.equal(ARCADE_STAGES.length, 8);
  assert.deepEqual(STAGE_ALIASES, {
    STAGE_1: 'STAGE_1_1',
    STAGE_2: 'STAGE_2_1',
    STAGE_3: 'STAGE_3_1',
    STAGE_4: 'STAGE_4_1',
  });
  assert.equal(normalizeStageId('stage_3'), 'STAGE_3_1');
  assert.deepEqual(ROOM_STATES, ['LOBBY', 'PLAYING', 'COMPLETE']);
  assert.equal(SHADOW_GUILT_TAGS.length, 8);

  // R5 SIM_PHASES: SELF_COLLAPSE immediately precedes ENCIRCLEMENT_STUN
  assert.ok(SIM_PHASES.includes('SELF_COLLAPSE'));
  assert.equal(
    SIM_PHASES.indexOf('SELF_COLLAPSE') + 1,
    SIM_PHASES.indexOf('ENCIRCLEMENT_STUN'),
    'SELF_COLLAPSE must immediately precede ENCIRCLEMENT_STUN'
  );

  // R1/R2/R3/R5 FX_EVENTS & VALID_FX_EVENTS
  assert.equal('LANTERN_PURIFY' in FX_EVENTS, false);
  assert.equal('LANTERN_CLEANSE' in FX_EVENTS, false);
  assert.equal(VALID_FX_EVENTS.includes('LANTERN_PURIFY'), false);
  assert.equal(VALID_FX_EVENTS.includes('LANTERN_CLEANSE'), false);
  assert.equal(FX_EVENTS.LUXURY_PICKUP, 'LUXURY_PICKUP');
  assert.equal(FX_EVENTS.BILL_BOMB, 'BILL_BOMB');
  assert.equal(FX_EVENTS.THORN_STUN, 'THORN_STUN');
  assert.equal(FX_EVENTS.SELF_COLLAPSE, 'SELF_COLLAPSE');
  for (const fx of [
    FX_EVENTS.LUXURY_PICKUP,
    FX_EVENTS.BILL_BOMB,
    FX_EVENTS.THORN_STUN,
    FX_EVENTS.SELF_COLLAPSE,
  ]) {
    assert.equal(VALID_FX_EVENTS.includes(fx), true, `${fx} must be in VALID_FX_EVENTS`);
  }

  // R3 MAP_REQUIREMENTS_V4
  assert.equal(MAP_REQUIREMENTS_V4.STAGE2_MAIN_PATH_CAROBS, 0);
  assert.equal('STAGE2_MIN_MAIN_PATH_CAROBS' in MAP_REQUIREMENTS_V4, false);

  // 34 world entity hitboxes (zero memory_lantern)
  assert.deepEqual(PLAYER_HITBOX, { offsetX: -6, offsetY: -8, width: 12, height: 10 });
  assert.equal(Object.keys(ENTITY_HITBOXES).length, 34);
  assert.equal('memory_lantern' in ENTITY_HITBOXES, false);
  assert.deepEqual(ENTITY_HITBOXES.timed_gate, { offsetX: -16, offsetY: -14, width: 32, height: 16 });
  assert.deepEqual(ENTITY_HITBOXES.hay_shelter, { offsetX: -14, offsetY: -12, width: 28, height: 16 });
  assert.deepEqual(ENTITY_HITBOXES.sand_whirlwind, { offsetX: -10, offsetY: -10, width: 20, height: 16 });
  assert.deepEqual(ENTITY_HITBOXES.guilt_echo, { offsetX: -8, offsetY: -9, width: 16, height: 12 });

  // DIR_BIT round-trip encoding/decoding (0..15)
  assert.deepEqual(DIR_BIT, { UP: 1, DOWN: 2, LEFT: 4, RIGHT: 8 });
  for (let mask = 0; mask <= 15; mask += 1) {
    assert.equal(encodeDirsBitmask(decodeDirsBitmask(mask)), mask);
  }

  // Adaptive Tablet Portrait (768x1024) Split Thumb Pad across all 6 Fisher-Yates 2-key pairs + 1/3/4-key
  assert.deepEqual(SPLIT_PAD_ORDER, ['LEFT', 'UP', 'DOWN', 'RIGHT']);
  const allTwoKeyPairs = [
    ['LEFT', 'UP'],
    ['LEFT', 'DOWN'],
    ['LEFT', 'RIGHT'],
    ['UP', 'DOWN'],
    ['UP', 'RIGHT'],
    ['DOWN', 'RIGHT'],
  ];
  for (const pair of allTwoKeyPairs) {
    const split = computeSplitPadAssignment(pair);
    assert.equal(split.left.length, 1, `Left thumb pad must get 1 key for ${pair}`);
    assert.equal(split.right.length, 1, `Right thumb pad must get 1 key for ${pair}`);
    assert.deepEqual(new Set([...split.left, ...split.right]), new Set(pair));
  }
  assert.deepEqual(computeSplitPadAssignment(['UP', 'DOWN', 'LEFT', 'RIGHT']), {
    left: ['LEFT', 'UP'],
    right: ['DOWN', 'RIGHT'],
  });
  assert.deepEqual(computeSplitPadAssignment(['UP']), { left: ['UP'], right: ['UP'] });
  assert.equal(computeSplitPadAssignment(['LEFT', 'UP', 'RIGHT']).left.length, 2);
  assert.equal(computeSplitPadAssignment(['LEFT', 'UP', 'RIGHT']).right.length, 1);

  // Stage briefings single-line <= 18 chars & zero U+26A0 / 등불 / 발자국 check (v4.1 kid-first readability)
  for (const st of ARCADE_STAGES) {
    const b = STAGE_BRIEFINGS[st];
    assert.ok(!b.objective.includes('\n') && !b.warning.includes('\n'), `${st} briefing must be 1 line`);
    assert.ok(!b.objective.includes('\u26A0') && !b.warning.includes('\u26A0'));
    assert.ok(!b.objective.includes('등불') && !b.warning.includes('등불'), `${st} must not mention 등불`);
    assert.ok(!b.objective.includes('발자국') && !b.warning.includes('발자국'), `${st} must not mention 발자국`);
    assert.ok([...b.objective].length <= 18, `${st} objective exceeds 18 chars: "${b.objective}"`);
    assert.ok([...b.warning].length <= 18, `${st} warning exceeds 18 chars: "${b.warning}"`);
  }
  assert.ok(STAGE_BRIEFINGS.STAGE_1_1.objective.includes('보너스'));
  assert.ok(STAGE_BRIEFINGS.STAGE_1_2.objective.includes('왕좌'));

  const boxA = getWorldAABB(384, 500, PLAYER_HITBOX);
  assert.equal(aabbOverlap(boxA, getWorldAABB(389, 500, ENTITY_HITBOXES.temptress)), true);
  assert.equal(aabbOverlap(boxA, getWorldAABB(420, 500, ENTITY_HITBOXES.temptress)), false);
});

test('withSubjectParticle handles Korean batchim, honorifics (님/장/팀), digits 0..9, and English fallbacks', () => {
  assert.equal(withSubjectParticle('요한'), '요한이가');
  assert.equal(withSubjectParticle('마리아'), '마리아가');
  assert.equal(withSubjectParticle('방장님'), '방장님이');
  assert.equal(withSubjectParticle('은혜팀'), '은혜팀이');
  assert.equal(withSubjectParticle('다윗팀'), '다윗팀이');
  // Arabic digits 0..9 Korean pronunciation batchim
  assert.equal(withSubjectParticle('청년0'), '청년0이');
  assert.equal(withSubjectParticle('청년1'), '청년1이');
  assert.equal(withSubjectParticle('은혜2'), '은혜2가');
  assert.equal(withSubjectParticle('고등3'), '고등3이');
  assert.equal(withSubjectParticle('사랑4'), '사랑4가');
  assert.equal(withSubjectParticle('믿음5'), '믿음5가');
  assert.equal(withSubjectParticle('소망6'), '소망6이');
  assert.equal(withSubjectParticle('행복7'), '행복7이');
  assert.equal(withSubjectParticle('기쁨8'), '기쁨8이');
  assert.equal(withSubjectParticle('찬양9'), '찬양9가');
  assert.equal(withSubjectParticle('302'), '302가');
  assert.equal(withSubjectParticle('108'), '108이');
  assert.equal(withSubjectParticle('Anna'), 'Anna가');
  assert.equal(withSubjectParticle('Paul'), 'Paul이');
  assert.equal(withSubjectParticle(''), '방장이');
});

test('Stage 1 debt/bill-bombs, Stage 2 hunger/pursuer/mercy, Stage 3 wind/thorns, and Stage 4 collapse curves match v4.1 spec', () => {
  assert.equal(STAGE_CONFIG.INITIAL_WEALTH, 100_000_000);
  assert.equal(calculateStage1DebtDrain(0), 4_500_000);
  assert.equal(STAGE_CONFIG.STAGE_1.LUXURY_SPEED_BOOST_SEC, 2.4);
  assert.equal(STAGE_CONFIG.STAGE_1.LUXURY_SPEED_MULT, 1.28);
  assert.equal(STAGE_CONFIG.STAGE_1.BILL_BOMB_DELAY_SEC, 2.2);
  assert.equal(STAGE_CONFIG.STAGE_1.BILL_BOMB_BASE_AMOUNT, 8_500_000);
  assert.equal(STAGE_CONFIG.STAGE_1.BILL_BOMB_ADDICTION_MULT, 1.52);
  assert.equal(STAGE_CONFIG.STAGE_1.LEECH_SPEED_PER_STACK, 6);
  assert.equal(STAGE_CONFIG.STAGE_1.LEECH_AGGRO_PER_STACK, 10);
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((s) => calculateStage1BillBomb(s)),
    [8_500_000, 8_500_000, 12_920_000, 19_638_400, 29_850_368]
  );

  assert.equal(STAGE_CONFIG.STAGE_2.PURSUER_SPEED, 74);
  assert.equal(STAGE_CONFIG.STAGE_2.PURSUER_SPAWN_DELAY_SEC, 1.7);
  assert.equal(STAGE_CONFIG.STAGE_2.HUNGER_DRAIN_PER_SEC, 4.5);
  assert.equal(STAGE_CONFIG.STAGE_2.MERCY_START_RETRY, 2);
  assert.equal(STAGE_CONFIG.STAGE_2.MERCY_DISABLE_PURSUER_RETRIES, 3);
  assert.equal(calculateStage2SpeedMultiplier(100), 1.0);
  assert.equal(calculateStage2SpeedMultiplier(0), 0.72);

  assert.equal(STAGE_CONFIG.STAGE_3.SANDSTORM_PUSH_SPEED, 55);
  assert.equal(STAGE_CONFIG.STAGE_3.CACTUS_STAGGER_SEC, 0.8);
  assert.equal(STAGE_CONFIG.STAGE_3.CACTUS_REPEAT_HIT_THRESHOLD, 3);
  assert.equal(STAGE_CONFIG.STAGE_3.CACTUS_REPEAT_PUSHBACK_PX, 76);

  assert.equal('LANTERN_CLEANSE_AMOUNT' in STAGE_CONFIG.STAGE_4, false);
  assert.equal('LANTERN_REPEL_RADIUS_PX' in STAGE_CONFIG.STAGE_4, false);
  assert.equal('LANTERN_SAFE_AURA_PX' in STAGE_CONFIG.STAGE_4, false);
  assert.equal(STAGE_CONFIG.STAGE_4.SELF_COLLAPSE_BEAT1_SEC, 1.8);
  assert.equal(STAGE_CONFIG.STAGE_4.SELF_COLLAPSE_BEAT2_SEC, 2.0);
  assert.equal(STAGE_CONFIG.STAGE_4.SELF_COLLAPSE_TOTAL_SEC, 3.8);
  assert.equal(STAGE_CONFIG.STAGE_4.SELF_COLLAPSE_SHAKE_MS, 650);

  assert.equal(calculateStage4GuiltSpeedMultiplier(0), 1.0);
  assert.ok(Math.abs(calculateStage4GuiltSpeedMultiplier(50) - 0.875) < 1e-9);
  assert.equal(calculateStage4GuiltSpeedMultiplier(100), 0.75);
});

// ---------------------------------------------------------------------------
// 2. Seeded Mulberry32 Fisher-Yates Role Schedule & Sorted-Set Anti-Repeat
// ---------------------------------------------------------------------------

test('computeStageRoleSchedule enforces deterministic Fisher-Yates variety, sorted-set anti-repeat, and full 4-dir union', () => {
  assert.equal(getRoleDirections, getAssignedDirections);

  // Order-insensitive sorted-set equality check
  assert.equal(
    isSameRoleAssignment(
      { 0: ['UP', 'RIGHT'], 1: ['DOWN', 'LEFT'] },
      { 0: ['RIGHT', 'UP'], 1: ['LEFT', 'DOWN'] },
      2
    ),
    true
  );

  // Determinism for identical roleSeed
  assert.deepEqual(computeStageRoleSchedule(3, 987654), computeStageRoleSchedule(3, 987654));

  // Statistical coverage & zero consecutive repeats across 120 seeds for 2P, 3P, 4P
  const seen2PSubsets = new Set();
  const seen3PDualSlots = new Set();
  const seen4PPermutations = new Set();

  for (let seed = 1001; seed <= 1120; seed += 1) {
    // 1P Solo
    const s1 = computeStageRoleSchedule(1, seed);
    assert.equal(s1.length, 8);
    assert.deepEqual(s1[0][0], ['UP', 'DOWN', 'LEFT', 'RIGHT']);

    // 2P Coop: all 6 2-dir subsets appear, union=4, same within chapters (0==1, 2==3, 4==5, 6==7), 0 chapter repeats
    const s2 = computeStageRoleSchedule(2, seed);
    seen2PSubsets.add(s2[0][0].slice().sort().join(','));
    for (let i = 0; i < 8; i += 1) {
      assert.equal(s2[i][0].length, 2);
      assert.equal(s2[i][1].length, 2);
      assert.equal(new Set([...s2[i][0], ...s2[i][1]]).size, 4);
      if (i % 2 === 1) {
        assert.equal(isSameRoleAssignment(s2[i - 1], s2[i], 2), true, `2P within-chapter mismatch at seed=${seed} idx=${i}`);
      } else if (i > 0) {
        assert.equal(isStrictPerSlotDerangement(s2[i - 1], s2[i], 2), true, `2P chapter derangement failed at seed=${seed} idx=${i}`);
      }
    }

    // 3P Coop: random dual-key slot (0, 1, 2 all appear), union=4, same within chapters, 0 chapter repeats
    const s3 = computeStageRoleSchedule(3, seed);
    for (let s = 0; s < 3; s += 1) {
      if (s3[0][s].length === 2) seen3PDualSlots.add(s);
    }
    for (let i = 0; i < 8; i += 1) {
      const lengths = [s3[i][0].length, s3[i][1].length, s3[i][2].length].sort();
      assert.deepEqual(lengths, [1, 1, 2]);
      assert.equal(new Set([...s3[i][0], ...s3[i][1], ...s3[i][2]]).size, 4);
      if (i % 2 === 1) {
        assert.equal(isSameRoleAssignment(s3[i - 1], s3[i], 3), true, `3P within-chapter mismatch at seed=${seed} idx=${i}`);
      } else if (i > 0) {
        assert.equal(isStrictPerSlotDerangement(s3[i - 1], s3[i], 3), true, `3P chapter derangement failed at seed=${seed} idx=${i}`);
      }
    }

    // 4P Coop: 1 dir/slot, >12 distinct permutations across seeds, same within chapters, 0 chapter repeats
    const s4 = computeStageRoleSchedule(4, seed);
    seen4PPermutations.add(`${s4[0][0][0]}-${s4[0][1][0]}-${s4[0][2][0]}-${s4[0][3][0]}`);
    for (let i = 0; i < 8; i += 1) {
      assert.equal(new Set([s4[i][0][0], s4[i][1][0], s4[i][2][0], s4[i][3][0]]).size, 4);
      if (i % 2 === 1) {
        assert.equal(isSameRoleAssignment(s4[i - 1], s4[i], 4), true, `4P within-chapter mismatch at seed=${seed} idx=${i}`);
      } else if (i > 0) {
        assert.equal(isStrictPerSlotDerangement(s4[i - 1], s4[i], 4), true, `4P chapter derangement failed at seed=${seed} idx=${i}`);
      }
    }
  }

  assert.equal(didRoleChangeForStage('STAGE_1_1', 3), false);
  assert.equal(didRoleChangeForStage('STAGE_1_2', 3), false);
  assert.equal(didRoleChangeForStage('STAGE_2_1', 3), true);
  assert.equal(didRoleChangeForStage('STAGE_2_2', 3), false);
  assert.equal(didRoleChangeForStage('STAGE_3_1', 3), true);
  assert.equal(didRoleChangeForStage('STAGE_4_1', 3), true);
  assert.equal(didRoleChangeForStage('STAGE_2_1', 1), false);

  assert.equal(seen2PSubsets.size, 6, '2P Fisher-Yates must generate all 6 possible 2-direction subsets');
  assert.deepEqual([...seen3PDualSlots].sort(), [0, 1, 2], '3P Fisher-Yates must assign dual-key across all 3 slots');
  assert.ok(seen4PPermutations.size >= 18, `4P Fisher-Yates must sample diverse permutations, got ${seen4PPermutations.size}`);

  // Disconnect delegation preserves all 4 directions for arbitrary roleSeed
  for (const playerCount of [2, 3, 4]) {
    for (const st of ARCADE_STAGES) {
      const eff = getEffectiveDirections(playerCount, st, [0], 20261129);
      assert.equal(new Set(eff[0]).size, 4);
    }
  }
});

// ---------------------------------------------------------------------------
// 3. Protocol v4.1 Validators & Windows-Serialized LeaderboardStore
// ---------------------------------------------------------------------------

test('Protocol v4.1 sanitizers/validators and isolated LeaderboardStore enforce anti-cheat & concurrent atomic writes', async (t) => {
  assert.equal(sanitizeNickname('  <script>요한</script>  ', 0), 'script요한/scr');
  assert.equal(sanitizeTeamName('  <b>은혜청년1팀</b>  ', '요한'), 'b은혜청년1팀/b');
  assert.equal(sanitizeTeamName('   ', '다니엘'), '다니엘 팀');
  assert.equal(sanitizeTeamName('가나다라마바사아자차카타파하거너더러머버', '요한').length, 16);

  const subMsg = parseClientMessage(JSON.stringify({ type: C2S_TYPES.SUBSCRIBE_DASHBOARD }));
  assert.equal(subMsg.ok, true);
  assert.equal(subMsg.value.subscribe, true);

  // S2C state_snapshot v3.1 legacy compatibility + v4.1 SELF_COLLAPSE / stats / FX_EVENT validation
  const snapV3 = {
    type: S2C_TYPES.STATE_SNAPSHOT,
    tick: 42,
    stage: 'STAGE_4_2',
    phase: 'FATHER_RESCUE',
    prodigal: {
      x: 384,
      y: 240,
      z: 0,
      sliding: false,
      hidden: false,
      tugOfWar: { x: true, y: false },
    },
    slotInputs: [1, 2],
    waypoint: { x: 384, y: 208, kind: 'goal' },
    activeDirs: { UP: true, DOWN: true, LEFT: false, RIGHT: false },
    entities: [{ id: 'f1', type: 'father', x: 384, y: 180 }],
    hordeShadows: [320, 210, 0, 1, 440, 230, 7, 1],
    gracePath: { topX: 384, topY: 122, bottomX: 384, bottomY: 248, width: 56, progress: 1 },
    dawnWaveProgress: 0.45,
  };
  assert.equal(validateServerMessage(snapV3).ok, true);
  assert.equal(
    validateServerMessage({ ...snapV3, hordeShadows: [320, 210, 99, 1] }).ok,
    false,
    'Out-of-range hordeShadows tagIdx must fail validation'
  );

  // v4.1 STATE_SNAPSHOT with SELF_COLLAPSE, prodigal.kneeling, screenShakeMs, climaxBeat, and stats
  const snapV4 = {
    ...snapV3,
    phase: 'SELF_COLLAPSE',
    prodigal: {
      ...snapV3.prodigal,
      kneeling: true,
      guiltKneelMs: 1800,
    },
    screenShakeMs: 650,
    climaxBeat: 1,
    stats: {
      noProgressSec: 12.5,
      addictionStacks: 3,
      pendingBillBombs: 2,
      selfCollapse: true,
      screenShakeMs: 650,
      climaxBeat: 1,
    },
  };
  assert.equal(validateServerMessage(snapV4).ok, true);

  // Negative boundary rejections for v4.1 STATE_SNAPSHOT fields
  assert.equal(validateServerMessage({ ...snapV4, stats: { ...snapV4.stats, pendingBillBombs: 1.5 } }).ok, false);
  assert.equal(validateServerMessage({ ...snapV4, stats: { ...snapV4.stats, pendingBillBombs: -1 } }).ok, false);
  assert.equal(validateServerMessage({ ...snapV4, stats: { ...snapV4.stats, addictionStacks: 1.5 } }).ok, false);
  assert.equal(validateServerMessage({ ...snapV4, stats: { ...snapV4.stats, addictionStacks: -1 } }).ok, false);
  assert.equal(validateServerMessage({ ...snapV4, stats: { ...snapV4.stats, noProgressSec: -0.1 } }).ok, false);
  assert.equal(validateServerMessage({ ...snapV4, stats: { ...snapV4.stats, noProgressSec: Number.NaN } }).ok, false);
  assert.equal(validateServerMessage({ ...snapV4, stats: { ...snapV4.stats, selfCollapse: 'true' } }).ok, false);
  assert.equal(validateServerMessage({ ...snapV4, stats: { ...snapV4.stats, screenShakeMs: -1 } }).ok, false);
  assert.equal(validateServerMessage({ ...snapV4, stats: { ...snapV4.stats, climaxBeat: 5 } }).ok, false);
  assert.equal(validateServerMessage({ ...snapV4, stats: { ...snapV4.stats, climaxBeat: -1 } }).ok, false);
  assert.equal(validateServerMessage({ ...snapV4, prodigal: { ...snapV4.prodigal, kneeling: 'yes' } }).ok, false);
  assert.equal(validateServerMessage({ ...snapV4, prodigal: { ...snapV4.prodigal, guiltKneelMs: -10 } }).ok, false);

  // v4.1 FX_EVENT schema validation
  for (const fx of [
    FX_EVENTS.LUXURY_PICKUP,
    FX_EVENTS.BILL_BOMB,
    FX_EVENTS.THORN_STUN,
    FX_EVENTS.SELF_COLLAPSE,
  ]) {
    assert.equal(validateServerMessage({ type: S2C_TYPES.FX_EVENT, fx }).ok, true);
  }
  assert.equal(validateServerMessage({ type: S2C_TYPES.FX_EVENT, fx: 'LANTERN_PURIFY' }).ok, false);
  assert.equal(validateServerMessage({ type: S2C_TYPES.FX_EVENT, fx: 'LANTERN_CLEANSE' }).ok, false);

  // Isolated temp-file LeaderboardStore
  const tmp = makeTempLeaderboardPath('wbh-unit-lb');
  t.after(() => tmp.cleanup());

  const store = new LeaderboardStore({ filePath: tmp.filePath });

  // Reject solo, debugStage, skipBriefing, <8 stagesCleared, and solo-abandoned 2P runs
  assert.equal(
    isEligibleForLeaderboard({
      solo: true,
      initialPlayerCount: 1,
      minConnectedPlayersAcrossStages: 1,
      stagesCleared: 8,
    }),
    false
  );
  assert.equal(
    isEligibleForLeaderboard({
      solo: false,
      initialPlayerCount: 2,
      minConnectedPlayersAcrossStages: 2,
      usedDebugStage: true,
      stagesCleared: 8,
    }),
    false
  );
  assert.equal(
    isEligibleForLeaderboard({
      solo: false,
      initialPlayerCount: 2,
      minConnectedPlayersAcrossStages: 2,
      usedSkipBriefing: true,
      stagesCleared: 8,
    }),
    false
  );
  assert.equal(
    isEligibleForLeaderboard({
      solo: false,
      initialPlayerCount: 2,
      minConnectedPlayersAcrossStages: 1,
      stagesCleared: 8,
    }),
    false
  );

  // Fire 14 concurrent official coop completions to stress Windows NTFS serialized write queue & Top-10 cap
  const concurrentWrites = [];
  for (let i = 1; i <= 14; i += 1) {
    concurrentWrites.push(
      store.recordRun({
        roomCode: `RM${String(i).padStart(2, '0')}`,
        teamName: `청년${i}팀`,
        solo: false,
        initialPlayerCount: 3,
        playerCount: 3,
        minConnectedPlayersAcrossStages: 3,
        usedDebugStage: false,
        usedSkipBriefing: false,
        stagesCleared: 8,
        playerNicknames: ['요한', '베드로', '마리아'],
        activePlayTimeMs: 420_000 + (15 - i) * 5_000,
        totalHazardHits: i % 5,
        completedAt: new Date(Date.UTC(2026, 10, 29, 0, 0, i)).toISOString(),
      })
    );
  }
  await Promise.all(concurrentWrites);
  await store.flush();

  const reloaded = new LeaderboardStore({ filePath: tmp.filePath });
  const payload = reloaded.getPayload();
  assert.equal(
    validateServerMessage({ type: S2C_TYPES.LEADERBOARD_UPDATE, ...payload }).ok,
    true
  );
  assert.equal(payload.totalClears, 14);
  assert.equal(payload.fastest.length, 10);
  assert.equal(payload.leastHits.length, 10);
  // Fastest #1 has lowest activePlayTimeMs (i=14 -> 425,000ms)
  assert.equal(payload.fastest[0].teamName, '청년14팀');
  assert.equal(payload.fastest[0].activePlayTimeMs, 425_000);
  // LeastHits #1 has 0 hits, tie-broken by smaller activePlayTimeMs (i=10 -> 0 hits, 445,000ms vs i=5 -> 0 hits, 470,000ms)
  assert.equal(payload.leastHits[0].totalHazardHits, 0);
  assert.equal(payload.leastHits[0].teamName, '청년10팀');
});

// ---------------------------------------------------------------------------
// 4. Live HTTP + WebSocket Integration: Dashboard, Preview Parity, Tug-of-War & Wi-Fi Reconnect
// ---------------------------------------------------------------------------

test('Live server: /api/leaderboard, isolated subscribe_dashboard, Lobby preview==STAGE_1_1 parity, slotInputs/tugOfWar, and Wi-Fi blip leaderboard resilience', async (t) => {
  const tmp = makeTempLeaderboardPath('wbh-ws-lb');
  const srv = createGameServer({ port: 0, host: '127.0.0.1', leaderboardPath: tmp.filePath });
  const port = await srv.listen(0, '127.0.0.1');
  const clients = [];
  const openClient = async () => {
    const c = await createTestClient(port);
    clients.push(c);
    return c;
  };

  t.after(async () => {
    await Promise.all(clients.map((c) => c.close()));
    await srv.close();
    tmp.cleanup();
  });

  // 1) Dashboard subscriber does NOT inflate connectedClients or activeRooms
  const dash = await openClient();
  dash.send(C2S_TYPES.SUBSCRIBE_DASHBOARD, { subscribe: true });
  const initLb = await dash.waitFor(S2C_TYPES.LEADERBOARD_UPDATE);
  assert.equal(initLb.totalClears, 0);

  const health0 = await (await fetch(`http://127.0.0.1:${port}/healthz`)).json();
  assert.equal(health0.activeRooms, 0);
  assert.equal(health0.connectedClients, 0);
  assert.equal(health0.dashboardSubscribers, 1);

  const apiLb0 = await (await fetch(`http://127.0.0.1:${port}/api/leaderboard`)).json();
  assert.equal(apiLb0.totalClears, 0);

  // 2) Create 2P Coop Room with fixed roleSeed & teamName -> verify 1-of-2P Lobby assignedDirs & 2-of-2P STAGE_1_1 100% match
  const c1 = await openClient();
  c1.send(C2S_TYPES.CREATE_ROOM, {
    nickname: '요한',
    teamName: '은혜2',
    solo: false,
    roleSeed: 424242,
  });
  const joined1 = await c1.waitFor(S2C_TYPES.ROOM_JOINED);
  const roomCode = joined1.roomCode;
  assert.equal(joined1.teamName, '은혜2');
  assert.equal(joined1.roleSeed, 424242);
  // Even while waiting for P2 (1/2 in Lobby), Slot 0's roster assignedDirs must match previewDirsBySlot[0] (never 4 solo dirs!)
  assert.deepEqual(
    joined1.players[0].assignedDirs,
    joined1.previewDirsBySlot[0],
    'Lobby 1-of-2P host assignedDirs must match previewDirsBySlot[0]'
  );

  const c2 = await openClient();
  c2.send(C2S_TYPES.JOIN_ROOM, { roomCode, nickname: '베드로' });
  const joined2 = await c2.waitFor(S2C_TYPES.ROOM_JOINED);
  const lobbyPreview = joined2.previewDirsBySlot;

  // Start at STAGE_1_1 (debugStage) to test preview parity, slotInputs bitmask, tugOfWar, & mid-prompt reconnect order
  c1.inbox.length = 0;
  c2.inbox.length = 0;
  c1.send(C2S_TYPES.START_GAME, { debugStage: 'STAGE_1_1', windSeed: 77 });
  const stageInit = await c1.waitFor(S2C_TYPES.STAGE_INIT);
  assert.equal(stageInit.phase, 'STAGE_BRIEFING');
  assert.deepEqual(stageInit.assignedDirsBySlot, lobbyPreview, 'Lobby previewDirsBySlot must match STAGE_1_1 100%');

  // Mid-prompt reconnect hydration order check (room_joined MUST be message #1)
  await c2.close();
  await c1.waitFor(
    (m) => m.type === S2C_TYPES.ROOM_ROSTER && m.players.filter((p) => p.connected).length === 1
  );
  const c2Re = await openClient();
  c2Re.send(C2S_TYPES.JOIN_ROOM, {
    roomCode,
    nickname: '베드로',
    reconnectToken: joined2.reconnectToken,
  });
  await c2Re.waitFor(S2C_TYPES.ROOM_JOINED);
  assert.equal(c2Re.rawLog[0]?.type, S2C_TYPES.ROOM_JOINED);

  // Confirm STAGE_BRIEFING -> PLAYING
  c1.send(C2S_TYPES.SYNC_CONFIRM, { promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM });
  c2Re.send(C2S_TYPES.SYNC_CONFIRM, { promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM });
  await c1.waitFor((m) => m.type === S2C_TYPES.STAGE_INIT && m.phase === 'PLAYING');

  // Press opposing keys across c1 & c2Re to trigger tugOfWar + non-zero slotInputs bitmask
  c1.send(C2S_TYPES.INPUT_STATE, { seq: 1, dirs: { UP: true, DOWN: true, LEFT: true, RIGHT: true } });
  c2Re.send(C2S_TYPES.INPUT_STATE, { seq: 1, dirs: { UP: true, DOWN: true, LEFT: true, RIGHT: true } });
  const tugSnap = await c1.waitFor(
    (m) =>
      m.type === S2C_TYPES.STATE_SNAPSHOT &&
      (m.prodigal.tugOfWar.x === true || m.prodigal.tugOfWar.y === true)
  );
  assert.equal(tugSnap.slotInputs.length, 2);
  assert.ok(tugSnap.slotInputs[0] > 0 && tugSnap.slotInputs[1] > 0);
  assert.equal(tugSnap.slotInputs[0] & tugSnap.slotInputs[1], 0, 'Disjoint 2P slotInputs bitmasks must not overlap');

  // 3) Legitimate 2P full-clear eligibility AFTER a transient mid-stage Wi-Fi reconnect blip,
  //    AND verify game_complete arrives BEFORE leaderboard_update on finishing room sockets!
  const r1 = await openClient();
  const r2 = await openClient();
  r1.send(C2S_TYPES.CREATE_ROOM, { nickname: '다윗', teamName: '청년1', solo: false });
  const rJoined1 = await r1.waitFor(S2C_TYPES.ROOM_JOINED);
  r2.send(C2S_TYPES.JOIN_ROOM, { roomCode: rJoined1.roomCode, nickname: '요나단' });
  const rJoined2 = await r2.waitFor(S2C_TYPES.ROOM_JOINED);

  r1.send(C2S_TYPES.START_GAME, {});
  await r1.waitFor(S2C_TYPES.COMIC_STATE);

  // Simulate transient 100ms Wi-Fi drop & immediate reconnect on r2 mid-stage (both still present for all stage clears!)
  await r2.close();
  const r2Re = await openClient();
  r2Re.send(C2S_TYPES.JOIN_ROOM, {
    roomCode: rJoined1.roomCode,
    nickname: '요나단',
    reconnectToken: rJoined2.reconnectToken,
  });
  await r2Re.waitFor(S2C_TYPES.ROOM_JOINED);

  // Fast-forward authoritative room.sim through all 8 stages cleared -> EPILOGUE Cut 4 confirm
  const liveRoom = srv.roomManager.rooms.get(rJoined1.roomCode);
  for (const st of ARCADE_STAGES) liveRoom.sim.stagesClearedSet.add(st);
  liveRoom.sim.activePlayTimeMs = 612_340;
  liveRoom.sim.totalHazardHits = 4;
  liveRoom.sim.enterStage('EPILOGUE');
  liveRoom.stage = 'EPILOGUE';
  liveRoom.sim.comicStepIndex = 3;
  liveRoom.sim.activePromptId = PROMPT_IDS.EPILOGUE_COMPLETE;

  r1.rawLog.length = 0;
  r1.send(C2S_TYPES.SYNC_CONFIRM, { promptId: PROMPT_IDS.EPILOGUE_COMPLETE });
  r2Re.send(C2S_TYPES.SYNC_CONFIRM, { promptId: PROMPT_IDS.EPILOGUE_COMPLETE });

  const completeMsg = await r1.waitFor(S2C_TYPES.GAME_COMPLETE);
  assert.equal(
    completeMsg.summary.eligibleForLeaderboard,
    true,
    'Transient mid-stage Wi-Fi reconnect must NOT disqualify a 2P team that cleared all 8 stages together'
  );
  assert.equal(completeMsg.summary.fastestRank, 1);
  assert.equal(completeMsg.summary.leastHitsRank, 1);

  const dashUpdate = await dash.waitFor(
    (m) => m.type === S2C_TYPES.LEADERBOARD_UPDATE && m.totalClears === 1
  );
  assert.equal(dashUpdate.fastest[0].teamName, '청년1');
  assert.equal(dashUpdate.fastest[0].activePlayTimeMs, 612_340);

  const idxComplete = r1.rawLog.findIndex((m) => m.type === S2C_TYPES.GAME_COMPLETE);
  const idxLbOnRoom = r1.rawLog.findIndex((m) => m.type === S2C_TYPES.LEADERBOARD_UPDATE);
  if (idxLbOnRoom !== -1) {
    assert.ok(
      idxComplete < idxLbOnRoom,
      `game_complete (#${idxComplete}) MUST arrive before leaderboard_update (#${idxLbOnRoom}) on finishing room sockets`
    );
  }
});

test('Lobby ghost disconnect pruning & solo-abandonment anti-cheat guard', async (t) => {
  const tmp = makeTempLeaderboardPath('wbh-abandon-lb');
  const srv = createGameServer({ port: 0, host: '127.0.0.1', leaderboardPath: tmp.filePath });
  const port = await srv.listen(0, '127.0.0.1');
  const clients = [];
  const openClient = async () => {
    const c = await createTestClient(port);
    clients.push(c);
    return c;
  };

  t.after(async () => {
    await Promise.all(clients.map((c) => c.close()));
    await srv.close();
    tmp.cleanup();
  });

  const p1 = await openClient();
  const p2 = await openClient();
  p1.send(C2S_TYPES.CREATE_ROOM, { nickname: '일번', teamName: '편법팀' });
  const { roomCode } = await p1.waitFor(S2C_TYPES.ROOM_JOINED);
  p2.send(C2S_TYPES.JOIN_ROOM, { roomCode, nickname: '이번' });
  await p2.waitFor(S2C_TYPES.ROOM_JOINED);

  p1.send(C2S_TYPES.START_GAME, {});
  await p1.waitFor(S2C_TYPES.COMIC_STATE);

  // P2 abandons room permanently -> P1 clears stages alone -> MUST be disqualified!
  await p2.close();
  const liveRoom = srv.roomManager.rooms.get(roomCode);
  for (const st of ARCADE_STAGES) liveRoom.sim.stagesClearedSet.add(st);
  liveRoom.sim.activePlayTimeMs = 300_000;
  liveRoom.sim.enterStage('STAGE_1_1'); // stage transition while solo!
  liveRoom.sim.enterStage('EPILOGUE');
  liveRoom.sim.comicStepIndex = 3;
  liveRoom.sim.activePromptId = PROMPT_IDS.EPILOGUE_COMPLETE;

  p1.send(C2S_TYPES.SYNC_CONFIRM, { promptId: PROMPT_IDS.EPILOGUE_COMPLETE });
  const comp = await p1.waitFor(S2C_TYPES.GAME_COMPLETE);
  assert.equal(comp.summary.eligibleForLeaderboard, false);
});

test('Tier-5 hardening: malformed HTTP 400 survival, STAGE_4_2->EPILOGUE solo-abandonment guard, and showcase/climax reconnect hydration', async (t) => {
  const tmp = makeTempLeaderboardPath('wbh-t5-lb');
  const srv = createGameServer({ port: 0, host: '127.0.0.1', leaderboardPath: tmp.filePath });
  const port = await srv.listen(0, '127.0.0.1');
  const clients = [];
  const openClient = async () => {
    const c = await createTestClient(port);
    clients.push(c);
    return c;
  };

  t.after(async () => {
    await Promise.all(clients.map((c) => c.close()));
    await srv.close();
    tmp.cleanup();
  });

  // 1) Malformed percent-encoded URL must return HTTP 400 and keep server alive
  const badRes = await new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port, path: '/%E0%A4%A' }, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
  });
  assert.equal(badRes.status, 400);

  const healthAfterBad = await (await fetch(`http://127.0.0.1:${port}/healthz`)).json();
  assert.equal(healthAfterBad.ok, true);

  // 2) Reconnect hydration during PROLOGUE_DEPOSIT_SHOWCASE & ENCIRCLEMENT_STUN (96 shadows)
  const h1 = await openClient();
  const h2 = await openClient();
  h1.send(C2S_TYPES.CREATE_ROOM, { nickname: '하이드1', teamName: '복구테스트' });
  const hJoin1 = await h1.waitFor(S2C_TYPES.ROOM_JOINED);
  h2.send(C2S_TYPES.JOIN_ROOM, { roomCode: hJoin1.roomCode, nickname: '하이드2' });
  const hJoin2 = await h2.waitFor(S2C_TYPES.ROOM_JOINED);

  h1.send(C2S_TYPES.START_GAME, {});
  await h1.waitFor(
    (m) => m.type === S2C_TYPES.COMIC_STATE && m.promptId === PROMPT_IDS.PROLOGUE_CUT_0
  );
  for (const [pid, nextPid] of [
    [PROMPT_IDS.PROLOGUE_CUT_0, PROMPT_IDS.PROLOGUE_CUT_1],
    [PROMPT_IDS.PROLOGUE_CUT_1, PROMPT_IDS.PROLOGUE_ACCEPT],
  ]) {
    h1.send(C2S_TYPES.SYNC_CONFIRM, { promptId: pid });
    h2.send(C2S_TYPES.SYNC_CONFIRM, { promptId: pid });
    await h1.waitFor((m) => m.type === S2C_TYPES.COMIC_STATE && m.promptId === nextPid);
  }
  h1.send(C2S_TYPES.SYNC_CONFIRM, { promptId: PROMPT_IDS.PROLOGUE_ACCEPT });
  h2.send(C2S_TYPES.SYNC_CONFIRM, { promptId: PROMPT_IDS.PROLOGUE_ACCEPT });
  await h1.waitFor(
    (m) => m.type === S2C_TYPES.COMIC_STATE && m.phase === 'PROLOGUE_DEPOSIT_SHOWCASE'
  );

  await h2.close();
  const h2Show = await openClient();
  h2Show.send(C2S_TYPES.JOIN_ROOM, {
    roomCode: hJoin1.roomCode,
    nickname: '하이드2',
    reconnectToken: hJoin2.reconnectToken,
  });
  await h2Show.waitFor(S2C_TYPES.ROOM_JOINED);
  assert.equal(h2Show.rawLog[0]?.type, S2C_TYPES.ROOM_JOINED);
  const showComic = await h2Show.waitFor(
    (m) => m.type === S2C_TYPES.COMIC_STATE && m.phase === 'PROLOGUE_DEPOSIT_SHOWCASE'
  );
  assert.equal(showComic.cutIndex, 2);
  assert.ok(showComic.showcaseTimerMs > 0);

  // Fast-forward into STAGE_4_2 ENCIRCLEMENT_STUN (96 shadows) and verify reconnect hydration
  const hRoom = srv.roomManager.rooms.get(hJoin1.roomCode);
  hRoom.sim.enterStage('STAGE_4_2');
  hRoom.sim.handleSyncConfirm(0, PROMPT_IDS.STAGE_BRIEFING_CONFIRM);
  hRoom.sim.handleSyncConfirm(1, PROMPT_IDS.STAGE_BRIEFING_CONFIRM);
  hRoom.sim.startStage4Encirclement();
  for (let i = 0; i < 65; i += 1) {
    hRoom.sim.step(1 / 30);
  }
  assert.equal(hRoom.sim.phase, 'ENCIRCLEMENT_STUN');
  assert.equal(hRoom.sim.hordeList.length, 96);

  await h2Show.close();
  const h2Enc = await openClient();
  h2Enc.send(C2S_TYPES.JOIN_ROOM, {
    roomCode: hJoin1.roomCode,
    nickname: '하이드2',
    reconnectToken: hJoin2.reconnectToken,
  });
  await h2Enc.waitFor(S2C_TYPES.ROOM_JOINED);
  assert.equal(h2Enc.rawLog[0]?.type, S2C_TYPES.ROOM_JOINED);
  const encInit = await h2Enc.waitFor((m) => m.type === S2C_TYPES.STAGE_INIT);
  assert.equal(encInit.phase, 'ENCIRCLEMENT_STUN');
  const encSnap = await h2Enc.waitFor(
    (m) => m.type === S2C_TYPES.STATE_SNAPSHOT && m.phase === 'ENCIRCLEMENT_STUN'
  );
  assert.equal(encSnap.hordeShadows.length, 96 * 4);

  // 3) STAGE_4_2 -> EPILOGUE solo-abandonment + rejoin before COMPLETE MUST reject leaderboard eligibility
  const a1 = await openClient();
  const a2 = await openClient();
  a1.send(C2S_TYPES.CREATE_ROOM, { nickname: '탈주1', teamName: '막판탈주팀' });
  const aJoin1 = await a1.waitFor(S2C_TYPES.ROOM_JOINED);
  a2.send(C2S_TYPES.JOIN_ROOM, { roomCode: aJoin1.roomCode, nickname: '탈주2' });
  const aJoin2 = await a2.waitFor(S2C_TYPES.ROOM_JOINED);

  a1.send(C2S_TYPES.START_GAME, {});
  await a1.waitFor(S2C_TYPES.COMIC_STATE);

  const aRoom = srv.roomManager.rooms.get(aJoin1.roomCode);
  for (const st of ARCADE_STAGES) {
    if (st !== 'STAGE_4_2') aRoom.sim.stagesClearedSet.add(st);
  }
  aRoom.sim.activePlayTimeMs = 240_000;
  aRoom.sim.enterStage('STAGE_4_2');
  await a1.waitFor((m) => m.type === S2C_TYPES.STAGE_INIT && m.stage === 'STAGE_4_2');
  a1.send(C2S_TYPES.SYNC_CONFIRM, { promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM });
  a2.send(C2S_TYPES.SYNC_CONFIRM, { promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM });
  await a1.waitFor((m) => m.type === S2C_TYPES.STAGE_INIT && m.phase === 'PLAYING');

  // Drop P2 during STAGE_4_2
  await a2.close();
  await a1.waitFor(
    (m) => m.type === S2C_TYPES.ROOM_ROSTER && m.players.filter((p) => p.connected).length === 1
  );

  // P1 solo-clears STAGE_4_2 climax all the way into EPILOGUE
  aRoom.sim.prodigal.x = aRoom.sim.goal.x;
  aRoom.sim.prodigal.y = Math.min(240, aRoom.sim.goal.y + 32);
  for (let i = 0; i < 1200 && aRoom.sim.stage === 'STAGE_4_2'; i += 1) {
    aRoom.sim.step(1 / 30);
  }
  assert.equal(aRoom.sim.stage, 'EPILOGUE');
  assert.equal(aRoom.stage, 'EPILOGUE');

  // P2 reconnects during EPILOGUE before EPILOGUE_COMPLETE
  const a2Re = await openClient();
  a2Re.send(C2S_TYPES.JOIN_ROOM, {
    roomCode: aJoin1.roomCode,
    nickname: '탈주2',
    reconnectToken: aJoin2.reconnectToken,
  });
  await a2Re.waitFor(S2C_TYPES.ROOM_JOINED);
  await a2Re.waitFor((m) => m.type === S2C_TYPES.COMIC_STATE && m.sequence === 'EPILOGUE');

  for (const [pid, nextPid] of [
    [PROMPT_IDS.EPILOGUE_CUT_0, PROMPT_IDS.EPILOGUE_CUT_1],
    [PROMPT_IDS.EPILOGUE_CUT_1, PROMPT_IDS.EPILOGUE_CUT_2],
    [PROMPT_IDS.EPILOGUE_CUT_2, PROMPT_IDS.EPILOGUE_COMPLETE],
    [PROMPT_IDS.EPILOGUE_COMPLETE, null],
  ]) {
    a1.send(C2S_TYPES.SYNC_CONFIRM, { promptId: pid });
    a2Re.send(C2S_TYPES.SYNC_CONFIRM, { promptId: pid });
    if (nextPid) {
      await a1.waitFor((m) => m.type === S2C_TYPES.COMIC_STATE && m.promptId === nextPid);
    }
  }

  const soloClearComp = await a1.waitFor(S2C_TYPES.GAME_COMPLETE);
  assert.equal(
    soloClearComp.summary.eligibleForLeaderboard,
    false,
    'Solo-clearing STAGE_4_2 into EPILOGUE before P2 rejoins must fail leaderboard eligibility'
  );
});
