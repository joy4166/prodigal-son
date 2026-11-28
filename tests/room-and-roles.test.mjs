// tests/room-and-roles.test.mjs
// v2.1 Authoritative Unit & WebSocket Integration Suite:
// - 48x48 (768x768) dimensions, 11 STAGES, 8 ARCADE_STAGES, STAGE_ALIASES, 25 ENTITY_HITBOXES
// - Korean subject particle helper (withSubjectParticle), Stage 1/2 math, 1-byte SHADOW_GUILT_TAGS
// - 8-substage role rotation matrices (1P, 2P, 3P, 4P) & disconnect fallback delegation
// - Protocol C2S/S2C v2.1 validation (null-prompt PROLOGUE_DEPOSIT_SHOWCASE, tagIdx guard, briefing)
// - Live HTTP/WS room lifecycle, host migration, STAGE_BRIEFING, direction masking, & ordered reconnect hydration

import assert from 'node:assert/strict';
import test from 'node:test';
import { WebSocket } from 'ws';

import {
  ARCADE_STAGES,
  DIRS,
  ENTITY_HITBOXES,
  GAME_HEIGHT,
  GAME_WIDTH,
  MAP_PIXEL_HEIGHT,
  MAP_PIXEL_WIDTH,
  MAP_TILE_HEIGHT,
  MAP_TILE_WIDTH,
  PHYSICS,
  PLAYER_HITBOX,
  PROMPT_IDS,
  ROOM_STATES,
  SHADOW_GUILT_TAGS,
  SIM_PHASES,
  SNAPSHOT_RATE,
  STAGES,
  STAGE_ALIASES,
  STAGE_CONFIG,
  TICK_RATE,
  TILE_SIZE,
  aabbOverlap,
  calculateStage1DebtDrain,
  calculateStage2SpeedMultiplier,
  getAssignedDirections,
  getEffectiveDirections,
  getRoleDirections,
  getWorldAABB,
  normalizeStageId,
  withSubjectParticle,
} from '../shared/constants.mjs';

import {
  C2S_TYPES,
  ERROR_CODES,
  S2C_TYPES,
  parseClientMessage,
  sanitizeNickname,
  validateClientMessage,
  validateServerMessage,
} from '../shared/protocol.mjs';

import { createGameServer } from '../server/index.mjs';

// ---------------------------------------------------------------------------
// Helpers for deterministic WebSocket integration tests
// ---------------------------------------------------------------------------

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
// 1. Shared Constants, Hitboxes, Korean Particle Helper & Stage Formulas
// ---------------------------------------------------------------------------

test('v2.1 48x48 dimensions, 11 stages, aliases, 25 hitboxes, and MAX_SUBSTEP_PX match MASTER_PLAN v2.1', () => {
  assert.equal(GAME_WIDTH, 320);
  assert.equal(GAME_HEIGHT, 288);
  assert.equal(TILE_SIZE, 16);
  assert.equal(MAP_TILE_WIDTH, 48);
  assert.equal(MAP_TILE_HEIGHT, 48);
  assert.equal(MAP_PIXEL_WIDTH, 768);
  assert.equal(MAP_PIXEL_HEIGHT, 768);
  assert.equal(TICK_RATE, 30);
  assert.equal(SNAPSHOT_RATE, 20);
  assert.equal(PHYSICS.MAX_SUBSTEP_PX, 4);

  assert.deepEqual(STAGES, [
    'PROLOGUE',
    'STAGE_1_1',
    'STAGE_1_2',
    'STAGE_2_1',
    'STAGE_2_2',
    'STAGE_3_1',
    'STAGE_3_2',
    'STAGE_4_1',
    'STAGE_4_2',
    'EPILOGUE',
    'COMPLETE',
  ]);
  assert.equal(ARCADE_STAGES.length, 8);
  assert.deepEqual(STAGE_ALIASES, {
    STAGE_1: 'STAGE_1_1',
    STAGE_2: 'STAGE_2_1',
    STAGE_3: 'STAGE_3_1',
    STAGE_4: 'STAGE_4_1',
  });
  assert.equal(normalizeStageId('stage_2'), 'STAGE_2_1');
  assert.equal(normalizeStageId('STAGE_4_2'), 'STAGE_4_2');
  assert.equal(normalizeStageId('INVALID'), null);

  assert.deepEqual(ROOM_STATES, ['LOBBY', 'PLAYING', 'COMPLETE']);
  for (const requiredPhase of [
    'STAGE_BRIEFING',
    'PROLOGUE_DEPOSIT_SHOWCASE',
    'PLAYING',
    'BANKRUPTCY_CLIMAX',
    'STAGE2_MIRAGE_CLIMAX',
    'REPENTANCE_PROMPT',
    'ENCIRCLEMENT_STUN',
    'FATHER_RESCUE',
    'RESTORATION_CUTSCENE',
  ]) {
    assert.ok(SIM_PHASES.includes(requiredPhase), `Missing phase ${requiredPhase}`);
  }

  assert.equal(SHADOW_GUILT_TAGS.length, 8);
  assert.deepEqual(PLAYER_HITBOX, { offsetX: -6, offsetY: -8, width: 12, height: 10 });
  assert.equal(Object.keys(ENTITY_HITBOXES).length, 25);
  assert.deepEqual(ENTITY_HITBOXES.gate_door, { offsetX: -16, offsetY: -14, width: 32, height: 16 });
  assert.deepEqual(ENTITY_HITBOXES.trap_ambush, { offsetX: -8, offsetY: -8, width: 16, height: 16 });

  const boxA = getWorldAABB(384, 500, PLAYER_HITBOX);
  assert.deepEqual(boxA, { left: 378, right: 390, top: 492, bottom: 502 });
  assert.equal(aabbOverlap(boxA, getWorldAABB(389, 500, ENTITY_HITBOXES.temptress)), true);
  assert.equal(aabbOverlap(boxA, getWorldAABB(420, 500, ENTITY_HITBOXES.temptress)), false);
});

test('withSubjectParticle handles Korean batchim, 2-syllable names, honorifics, and English fallbacks', () => {
  assert.equal(withSubjectParticle('요한'), '요한이가');
  assert.equal(withSubjectParticle('민준'), '민준이가');
  assert.equal(withSubjectParticle('마리아'), '마리아가');
  assert.equal(withSubjectParticle('순례자'), '순례자가');
  assert.equal(withSubjectParticle('방장님'), '방장님이');
  assert.equal(withSubjectParticle('목사님'), '목사님이');
  assert.equal(withSubjectParticle('다니엘'), '다니엘이');
  assert.equal(withSubjectParticle('찬'), '찬이');
  assert.equal(withSubjectParticle('Anna'), 'Anna가');
  assert.equal(withSubjectParticle('Paul'), 'Paul이');
  assert.equal(withSubjectParticle(''), '방장님이'.replace('님', ''));
});

test('Stage 1 exponential debt formula & Stage 2 hunger speed curve match v2.1 spec', () => {
  let wealth = STAGE_CONFIG.INITIAL_WEALTH;
  assert.equal(wealth, 100_000_000);

  const expectedDrains = [4_500_000, 6_975_000, 10_811_250, 16_757_438, 25_974_028, 40_259_744];
  for (let hits = 0; hits < expectedDrains.length; hits += 1) {
    const drain = calculateStage1DebtDrain(hits);
    assert.equal(drain, expectedDrains[hits], `Mismatch at hit=${hits}`);
    wealth = Math.max(0, wealth - drain);
  }
  assert.equal(wealth, 0);

  assert.equal(calculateStage2SpeedMultiplier(100), 1.0);
  assert.ok(Math.abs(calculateStage2SpeedMultiplier(50) - 0.69) < 1e-9);
  assert.equal(calculateStage2SpeedMultiplier(0), 0.38);
});

// ---------------------------------------------------------------------------
// 2. 8-Step Role Assignment Matrices (1P, 2P, 3P, 4P) & Disconnect Delegation
// ---------------------------------------------------------------------------

test('1P, 2P alternating, 3P 8-step Dual-Key, and 4P clockwise role matrices cover all 4 directions across all 8 sub-stages', () => {
  assert.equal(getRoleDirections, getAssignedDirections);

  // 1P Solo: all 4 directions in every sub-stage
  for (const st of ARCADE_STAGES) {
    assert.deepEqual(getAssignedDirections(1, st, 0), ['UP', 'DOWN', 'LEFT', 'RIGHT']);
  }

  // 2P Coop: swaps between even (0,2,4,6) and odd (1,3,5,7) sub-stages
  ARCADE_STAGES.forEach((st, idx) => {
    if (idx % 2 === 0) {
      assert.deepEqual(getAssignedDirections(2, st, 0), ['UP', 'DOWN']);
      assert.deepEqual(getAssignedDirections(2, st, 1), ['LEFT', 'RIGHT']);
    } else {
      assert.deepEqual(getAssignedDirections(2, st, 0), ['LEFT', 'RIGHT']);
      assert.deepEqual(getAssignedDirections(2, st, 1), ['UP', 'DOWN']);
    }
  });

  // 3P Coop: every sub-stage covers all 4 directions, and each slot gets Dual-Key >= 2 times across 8 stages
  const dualKeyCounts = [0, 0, 0];
  for (const st of ARCADE_STAGES) {
    const bySlot = getAssignedDirections(3, st);
    const union = new Set([...bySlot[0], ...bySlot[1], ...bySlot[2]]);
    assert.equal(union.size, 4, `3P union in ${st} must cover all 4 DIRS`);
    for (let s = 0; s < 3; s += 1) {
      if (bySlot[s].length === 2) dualKeyCounts[s] += 1;
    }
  }
  for (let s = 0; s < 3; s += 1) {
    assert.ok(dualKeyCounts[s] >= 2, `3P slot ${s} should receive Dual-Key at least twice across 8 stages`);
  }

  // 4P Coop: 1 direction per player, every player rotates through all 4 directions twice across 8 sub-stages
  for (let slot = 0; slot < 4; slot += 1) {
    const countsByDir = { UP: 0, DOWN: 0, LEFT: 0, RIGHT: 0 };
    for (const st of ARCADE_STAGES) {
      const dirs = getAssignedDirections(4, st, slot);
      assert.equal(dirs.length, 1);
      countsByDir[dirs[0]] += 1;
    }
    assert.deepEqual(countsByDir, { UP: 2, DOWN: 2, LEFT: 2, RIGHT: 2 });
  }
});

test('getEffectiveDirections delegates disconnected slots without losing any direction across all 8 sub-stages', () => {
  for (const playerCount of [2, 3, 4]) {
    for (const st of ARCADE_STAGES) {
      const subsets =
        playerCount === 2
          ? [[0], [1]]
          : playerCount === 3
            ? [[0, 1], [0, 2], [1, 2], [1]]
            : [[0, 1, 2], [0, 2, 3], [1, 3], [2]];

      for (const connected of subsets) {
        const eff = getEffectiveDirections(playerCount, st, connected);
        const union = new Set();
        for (const s of connected) {
          for (const d of eff[s]) union.add(d);
        }
        assert.equal(
          union.size,
          4,
          `Missing direction for ${playerCount}P ${st} connected=${JSON.stringify(connected)}`
        );
        for (let s = 0; s < playerCount; s += 1) {
          if (!connected.includes(s)) {
            assert.deepEqual(eff[s], []);
          }
        }
      }
    }
  }
});

// ---------------------------------------------------------------------------
// 3. Protocol Sanitizers & v2.1 S2C/C2S Validators
// ---------------------------------------------------------------------------

test('Protocol sanitizers and v2.1 C2S/S2C validators enforce null-prompt showcase & 1-byte tagIdx rules', () => {
  assert.equal(sanitizeNickname('  <script>요한</script>  ', 0), 'script요한/scr');
  assert.equal(sanitizeNickname('   ', 2), '순례자3');

  assert.equal(parseClientMessage('not-json').ok, false);
  assert.equal(parseClientMessage('x'.repeat(5000)).ok, false);
  assert.equal(validateClientMessage({ type: 'unknown_cmd' }).ok, false);
  assert.equal(validateClientMessage({ type: C2S_TYPES.JOIN_ROOM, roomCode: 'AB' }).ok, false);
  assert.equal(
    validateClientMessage({ type: C2S_TYPES.SYNC_CONFIRM, promptId: 'hacked_prompt' }).ok,
    false
  );

  // Alias support: stage_briefing_accept -> stage_briefing_confirm, debugStage STAGE_1 -> STAGE_1_1
  const validBriefConfirm = validateClientMessage({
    type: C2S_TYPES.SYNC_CONFIRM,
    promptId: 'stage_briefing_accept',
  });
  assert.equal(validBriefConfirm.ok, true);
  assert.equal(validBriefConfirm.value.promptId, PROMPT_IDS.STAGE_BRIEFING_CONFIRM);

  const validStartAlias = validateClientMessage({
    type: C2S_TYPES.START_GAME,
    debugStage: 'STAGE_3',
  });
  assert.equal(validStartAlias.ok, true);
  assert.equal(validStartAlias.value.debugStage, 'STAGE_3_1');

  // S2C comic_state: PROLOGUE_DEPOSIT_SHOWCASE allows promptId: null, promptActive: false
  assert.equal(
    validateServerMessage({
      type: S2C_TYPES.COMIC_STATE,
      sequence: 'PROLOGUE',
      cutIndex: 2,
      phase: 'PROLOGUE_DEPOSIT_SHOWCASE',
      promptId: null,
      promptActive: false,
      showcaseTimerMs: 2800,
      wealth: 100_000_000,
      confirmedSlots: [],
      requiredCount: 2,
    }).ok,
    true
  );

  // S2C state_snapshot: 1-byte tagIdx (0..7) valid; raw guiltTag string rejected!
  const baseSnap = {
    type: S2C_TYPES.STATE_SNAPSHOT,
    tick: 10,
    stage: 'STAGE_4_2',
    phase: 'ENCIRCLEMENT_STUN',
    prodigal: { x: 384, y: 240, z: 0 },
    waypoint: null,
    activeDirs: { UP: false, DOWN: false, LEFT: false, RIGHT: false },
    entities: [{ id: 'h1', type: 'accuser_shadow', x: 380, y: 220, tagIdx: 3 }],
  };
  assert.equal(validateServerMessage(baseSnap).ok, true);
  assert.equal(
    validateServerMessage({
      ...baseSnap,
      entities: [{ id: 'h1', type: 'accuser_shadow', x: 380, y: 220, guiltTag: '더러운 죄인!' }],
    }).ok,
    false
  );
});

// ---------------------------------------------------------------------------
// 4. Live Server HTTP + WebSocket Integration Tests
// ---------------------------------------------------------------------------

test('HTTP /healthz, ETag caching, STAGE_BRIEFING sync, direction masking, and strictly ordered mid-prompt reconnect hydration', async (t) => {
  const srv = createGameServer({ port: 0, host: '127.0.0.1' });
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
  });

  // 1) /healthz & Static ETag 304 check
  const healthRes = await fetch(`http://127.0.0.1:${port}/healthz`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(typeof health.tickDriftP99Ms, 'number');

  const cssRes = await fetch(`http://127.0.0.1:${port}/css/style.css`);
  assert.equal(cssRes.status, 200);
  const etag = cssRes.headers.get('etag');
  assert.ok(etag);
  const css304 = await fetch(`http://127.0.0.1:${port}/css/style.css`, {
    headers: { 'If-None-Match': etag },
  });
  assert.equal(css304.status, 304);

  // 2) Create Coop Room, test MIN_PLAYERS & NOT_HOST guards, then Host Migration
  const c1 = await openClient();
  c1.send(C2S_TYPES.CREATE_ROOM, { nickname: '요한', solo: false });
  const joined1 = await c1.waitFor(S2C_TYPES.ROOM_JOINED);
  const roomCode = joined1.roomCode;

  c1.send(C2S_TYPES.START_GAME, {});
  assert.equal((await c1.waitFor(S2C_TYPES.ERROR)).code, ERROR_CODES.MIN_PLAYERS);

  const c2 = await openClient();
  c2.send(C2S_TYPES.JOIN_ROOM, { roomCode, nickname: '베드로' });
  const joined2 = await c2.waitFor(S2C_TYPES.ROOM_JOINED);
  assert.equal(joined2.slotIndex, 1);

  c2.send(C2S_TYPES.START_GAME, {});
  assert.equal((await c2.waitFor(S2C_TYPES.ERROR)).code, ERROR_CODES.NOT_HOST);

  // Host (c1, slot 0) disconnects -> hostSlot migrates to slot 1 (c2)
  await c1.close();
  const migratedRoster = await c2.waitFor(
    (m) => m.type === S2C_TYPES.ROOM_ROSTER && m.hostSlot === 1
  );
  assert.equal(migratedRoster.hostSlot, 1);

  // c1 reconnects before start
  const c1Re = await openClient();
  c1Re.send(C2S_TYPES.JOIN_ROOM, {
    roomCode,
    nickname: '요한',
    reconnectToken: joined1.reconnectToken,
  });
  await c1Re.waitFor(S2C_TYPES.ROOM_JOINED);

  // Host (c2) starts game with debugStage alias STAGE_1 -> enters STAGE_1_1 in STAGE_BRIEFING!
  c2.inbox.length = 0;
  c1Re.inbox.length = 0;
  c2.send(C2S_TYPES.START_GAME, { debugStage: 'STAGE_1', windSeed: 77 });
  const stageInit = await c2.waitFor(S2C_TYPES.STAGE_INIT);
  assert.equal(stageInit.stage, 'STAGE_1_1');
  assert.equal(stageInit.phase, 'STAGE_BRIEFING');
  assert.ok(stageInit.briefing.objective.length > 0);

  // 3) Mid-prompt reconnect hydration order check (MASTER_PLAN.md v2.1 §5.1):
  // Drop c2 while STAGE_BRIEFING prompt is active, then reconnect c2 and verify ROOM_JOINED is message #1!
  const c2Token = joined2.reconnectToken;
  await c2.close();
  await c1Re.waitFor(
    (m) => m.type === S2C_TYPES.ROOM_ROSTER && m.players.filter((p) => p.connected).length === 1
  );

  const c2Re = await openClient();
  c2Re.send(C2S_TYPES.JOIN_ROOM, {
    roomCode,
    nickname: '베드로',
    reconnectToken: c2Token,
  });
  const reJoined = await c2Re.waitFor(S2C_TYPES.ROOM_JOINED);
  assert.equal(reJoined.roomState, 'PLAYING');
  assert.equal(reJoined.stage, 'STAGE_1_1');
  assert.equal(
    c2Re.rawLog[0]?.type,
    S2C_TYPES.ROOM_JOINED,
    `Reconnecting client MUST receive room_joined first before any prompt/stage broadcast, got: ${c2Re.rawLog.map((m) => m.type).join(' -> ')}`
  );
  const reBriefInit = await c2Re.waitFor(S2C_TYPES.STAGE_INIT);
  assert.equal(reBriefInit.phase, 'STAGE_BRIEFING');

  // 4) Both players confirm STAGE_BRIEFING -> enters PLAYING
  c1Re.send(C2S_TYPES.SYNC_CONFIRM, { promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM });
  c2Re.send(C2S_TYPES.SYNC_CONFIRM, { promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM });
  await c1Re.waitFor((m) => m.type === S2C_TYPES.STAGE_INIT && m.phase === 'PLAYING');

  // 5) Authoritative direction masking in 2P STAGE_1_1: Slot 0 owns UP/DOWN only
  c1Re.send(C2S_TYPES.INPUT_STATE, {
    seq: 1,
    dirs: { UP: true, DOWN: false, LEFT: true, RIGHT: true },
  });
  const snapMasked = await c1Re.waitFor(
    (m) => m.type === S2C_TYPES.STATE_SNAPSHOT && m.activeDirs.UP === true
  );
  assert.equal(snapMasked.activeDirs.UP, true);
  assert.equal(snapMasked.activeDirs.LEFT, false);
  assert.equal(snapMasked.activeDirs.RIGHT, false);

  // Stranger trying to join started room without reconnectToken -> ALREADY_STARTED
  const stranger = await openClient();
  stranger.send(C2S_TYPES.JOIN_ROOM, { roomCode, nickname: '침입자' });
  assert.equal((await stranger.waitFor(S2C_TYPES.ERROR)).code, ERROR_CODES.ALREADY_STARTED);
});

test('Lobby ghost disconnect pruning & Prologue disconnect auto-advance without soft-lock', async (t) => {
  const srv = createGameServer({ port: 0, host: '127.0.0.1' });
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
  });

  const p1 = await openClient();
  const p2 = await openClient();
  const p3 = await openClient();

  p1.send(C2S_TYPES.CREATE_ROOM, { nickname: '일번' });
  const { roomCode } = await p1.waitFor(S2C_TYPES.ROOM_JOINED);
  p2.send(C2S_TYPES.JOIN_ROOM, { roomCode, nickname: '이번' });
  await p2.waitFor(S2C_TYPES.ROOM_JOINED);
  p3.send(C2S_TYPES.JOIN_ROOM, { roomCode, nickname: '삼번' });
  await p3.waitFor(S2C_TYPES.ROOM_JOINED);

  p1.send(C2S_TYPES.START_GAME, {});
  const comic0 = await p1.waitFor(S2C_TYPES.COMIC_STATE);
  assert.equal(comic0.promptId, PROMPT_IDS.PROLOGUE_CUT_0);
  assert.equal(comic0.requiredCount, 3);

  // P1 & P2 confirm (2/3), then P3 disconnects -> immediately advances to Cut 1!
  p1.send(C2S_TYPES.SYNC_CONFIRM, { promptId: PROMPT_IDS.PROLOGUE_CUT_0 });
  p2.send(C2S_TYPES.SYNC_CONFIRM, { promptId: PROMPT_IDS.PROLOGUE_CUT_0 });
  await p1.waitFor(
    (m) => m.type === S2C_TYPES.COMIC_STATE && m.confirmedSlots.length === 2
  );

  await p3.close();
  const comic1 = await p1.waitFor(
    (m) => m.type === S2C_TYPES.COMIC_STATE && m.promptId === PROMPT_IDS.PROLOGUE_CUT_1
  );
  assert.equal(comic1.cutIndex, 1);
  assert.equal(comic1.requiredCount, 2);
});
