// tests/room-and-roles.test.mjs
// Phase 1 Authoritative Unit & WebSocket Integration Suite:
// - Shared constants, hitboxes, Stage 1/2 math, 1P/2P/3P/4P role matrices, fallback delegation
// - Protocol C2S/S2C validation & sanitization
// - Live HTTP/WS room lifecycle, host migration, reconnect hydration, direction masking, sync prompts

import assert from 'node:assert/strict';
import test from 'node:test';
import { WebSocket } from 'ws';

import {
  DIRS,
  ENTITY_HITBOXES,
  GAME_HEIGHT,
  GAME_WIDTH,
  PHYSICS,
  PLAYER_HITBOX,
  PROMPT_IDS,
  ROOM_STATES,
  SIM_PHASES,
  SNAPSHOT_RATE,
  STAGES,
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
    const waiters = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString('utf8'));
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
      send(type, payload = {}) {
        ws.send(JSON.stringify({ type, ...payload }));
      },
      waitFor(typeOrPredicate, timeoutMs = 3000) {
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
// 1. Shared Constants, Hitboxes & Stage Formulas
// ---------------------------------------------------------------------------

test('Core dimensions, stages, phases, and feet-anchored hitboxes match MASTER_PLAN v1.1', () => {
  assert.equal(GAME_WIDTH, 320);
  assert.equal(GAME_HEIGHT, 288);
  assert.equal(TILE_SIZE, 16);
  assert.equal(TICK_RATE, 30);
  assert.equal(SNAPSHOT_RATE, 20);

  assert.deepEqual(STAGES, [
    'PROLOGUE',
    'STAGE_1',
    'STAGE_2',
    'STAGE_3',
    'STAGE_4',
    'EPILOGUE',
    'COMPLETE',
  ]);
  assert.deepEqual(ROOM_STATES, ['LOBBY', 'PLAYING', 'COMPLETE']);
  assert.ok(SIM_PHASES.includes('ROLE_INTRO'));
  assert.ok(SIM_PHASES.includes('REPENTANCE_PROMPT'));
  assert.ok(SIM_PHASES.includes('ENCIRCLEMENT_STUN'));

  assert.deepEqual(PLAYER_HITBOX, { offsetX: -6, offsetY: -8, width: 12, height: 10 });
  assert.equal(Object.keys(ENTITY_HITBOXES).length, 12);
  assert.deepEqual(ENTITY_HITBOXES.pig, { offsetX: -8, offsetY: -10, width: 16, height: 10 });

  const boxA = getWorldAABB(160, 500, PLAYER_HITBOX);
  assert.deepEqual(boxA, { left: 154, right: 166, top: 492, bottom: 502 });
  const boxOverlap = getWorldAABB(165, 500, ENTITY_HITBOXES.temptress);
  const boxFar = getWorldAABB(200, 500, ENTITY_HITBOXES.temptress);
  assert.equal(aabbOverlap(boxA, boxOverlap), true);
  assert.equal(aabbOverlap(boxA, boxFar), false);
});

test('Stage 1 exponential debt formula & Stage 2 hunger speed curve match spec', () => {
  let wealth = STAGE_CONFIG.INITIAL_WEALTH;
  assert.equal(wealth, 100_000_000);

  const expectedDrains = [4_500_000, 6_975_000, 10_811_250, 16_757_438, 25_974_028, 40_259_744];
  for (let hits = 0; hits < expectedDrains.length; hits += 1) {
    const drain = calculateStage1DebtDrain(hits);
    assert.equal(drain, expectedDrains[hits], `Mismatch at hit=${hits}`);
    wealth = Math.max(0, wealth - drain);
  }
  assert.equal(wealth, 0, '6th temptation hit must bankrupt initial 100,000,000 wealth');

  assert.equal(calculateStage2SpeedMultiplier(100), 1.0);
  assert.ok(Math.abs(calculateStage2SpeedMultiplier(50) - 0.69) < 1e-9);
  assert.equal(calculateStage2SpeedMultiplier(0), 0.38);
});

// ---------------------------------------------------------------------------
// 2. Role Assignment Matrices (1P, 2P, 3P Rotating, 4P Clockwise) & Delegation
// ---------------------------------------------------------------------------

test('1P, 2P, 3P rotating Dual-Key, and 4P clockwise role matrices cover all 4 directions', () => {
  const arcadeStages = ['STAGE_1', 'STAGE_2', 'STAGE_3', 'STAGE_4'];
  assert.equal(getRoleDirections, getAssignedDirections);

  // 1P Solo: all 4 directions in every stage
  for (const st of arcadeStages) {
    assert.deepEqual(getAssignedDirections(1, st, 0), ['UP', 'DOWN', 'LEFT', 'RIGHT']);
  }

  // 2P Coop: orthogonal split swaps between odd and even stages
  assert.deepEqual(getAssignedDirections(2, 'STAGE_1', 0), ['UP', 'DOWN']);
  assert.deepEqual(getAssignedDirections(2, 'STAGE_1', 1), ['LEFT', 'RIGHT']);
  assert.deepEqual(getAssignedDirections(2, 'STAGE_2', 0), ['LEFT', 'RIGHT']);
  assert.deepEqual(getAssignedDirections(2, 'STAGE_2', 1), ['UP', 'DOWN']);

  // 3P Coop: Dual-Key slot rotates 0 -> 1 -> 2 -> 0 and union is always all 4 DIRS
  const expectedDualSlots = { STAGE_1: 0, STAGE_2: 1, STAGE_3: 2, STAGE_4: 0 };
  for (const st of arcadeStages) {
    const bySlot = getAssignedDirections(3, st);
    const union = new Set([...bySlot[0], ...bySlot[1], ...bySlot[2]]);
    assert.equal(union.size, 4, `3P union in ${st} must cover all 4 DIRS`);
    assert.equal(bySlot[expectedDualSlots[st]].length, 2, `Dual-key slot mismatch in ${st}`);
  }

  // 4P Coop: 1 direction per player, every player gets all 4 distinct directions across Stages 1..4
  for (let slot = 0; slot < 4; slot += 1) {
    const seenAcrossStages = new Set();
    for (const st of arcadeStages) {
      const dirs = getAssignedDirections(4, st, slot);
      assert.equal(dirs.length, 1);
      seenAcrossStages.add(dirs[0]);
    }
    assert.equal(seenAcrossStages.size, 4, `4P slot ${slot} must rotate through all 4 directions`);
  }
});

test('getEffectiveDirections delegates disconnected slots without ever losing any direction', () => {
  for (const playerCount of [2, 3, 4]) {
    for (const st of ['STAGE_1', 'STAGE_2', 'STAGE_3', 'STAGE_4']) {
      // Test single disconnect and multiple disconnects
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
// 3. Protocol Sanitizers & Validators
// ---------------------------------------------------------------------------

test('Protocol sanitizers and C2S validators reject malformed payloads and strip XSS', () => {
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

  const validJoin = validateClientMessage({
    type: C2S_TYPES.JOIN_ROOM,
    roomCode: ' k7m2 ',
    nickname: '베드로',
  });
  assert.equal(validJoin.ok, true);
  assert.equal(validJoin.value.roomCode, 'K7M2');
});

// ---------------------------------------------------------------------------
// 4. Live Server HTTP + WebSocket Integration Tests
// ---------------------------------------------------------------------------

test('HTTP /healthz, ETag caching, room guards, host migration, direction masking, and mid-game reconnect', async (t) => {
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
  assert.ok(health.rssMB > 0);

  const cssRes = await fetch(`http://127.0.0.1:${port}/css/style.css`);
  assert.equal(cssRes.status, 200);
  const etag = cssRes.headers.get('etag');
  assert.ok(etag);
  const css304 = await fetch(`http://127.0.0.1:${port}/css/style.css`, {
    headers: { 'If-None-Match': etag },
  });
  assert.equal(css304.status, 304);

  // 2) Create 3P Coop Room, test MIN_PLAYERS & NOT_HOST guards, then Host Migration
  const c1 = await openClient();
  c1.send(C2S_TYPES.CREATE_ROOM, { nickname: '요한', solo: false });
  const joined1 = await c1.waitFor(S2C_TYPES.ROOM_JOINED);
  const roomCode = joined1.roomCode;
  assert.equal(joined1.roomState, 'LOBBY');
  assert.equal(joined1.slotIndex, 0);

  // 1P trying to start coop room -> MIN_PLAYERS
  c1.send(C2S_TYPES.START_GAME, {});
  const minErr = await c1.waitFor(S2C_TYPES.ERROR);
  assert.equal(minErr.code, ERROR_CODES.MIN_PLAYERS);

  const c2 = await openClient();
  c2.send(C2S_TYPES.JOIN_ROOM, { roomCode, nickname: '베드로' });
  const joined2 = await c2.waitFor(S2C_TYPES.ROOM_JOINED);
  assert.equal(joined2.slotIndex, 1);

  // Non-host trying to start -> NOT_HOST
  c2.send(C2S_TYPES.START_GAME, {});
  const hostErr = await c2.waitFor(S2C_TYPES.ERROR);
  assert.equal(hostErr.code, ERROR_CODES.NOT_HOST);

  // Host (c1, slot 0) disconnects -> hostSlot migrates to slot 1 (c2)!
  await c1.close();
  const migratedRoster = await c2.waitFor(
    (m) => m.type === S2C_TYPES.ROOM_ROSTER && m.hostSlot === 1
  );
  assert.equal(migratedRoster.hostSlot, 1);

  // c1 reconnects with reconnectToken before start
  const c1Re = await openClient();
  c1Re.send(C2S_TYPES.JOIN_ROOM, {
    roomCode,
    nickname: '요한',
    reconnectToken: joined1.reconnectToken,
  });
  await c1Re.waitFor(S2C_TYPES.ROOM_JOINED);

  // Current host (c2, slot 1) starts game directly into STAGE_1
  c2.inbox.length = 0;
  c1Re.inbox.length = 0;
  c2.send(C2S_TYPES.START_GAME, { debugStage: 'STAGE_1', windSeed: 77 });
  const stageInit = await c2.waitFor(S2C_TYPES.STAGE_INIT);
  assert.equal(stageInit.stage, 'STAGE_1');
  assert.equal(stageInit.phase, 'ROLE_INTRO');

  // Stranger trying to join started room without reconnectToken -> ALREADY_STARTED
  const stranger = await openClient();
  stranger.send(C2S_TYPES.JOIN_ROOM, { roomCode, nickname: '침입자' });
  const startedErr = await stranger.waitFor(S2C_TYPES.ERROR);
  assert.equal(startedErr.code, ERROR_CODES.ALREADY_STARTED);

  // 3) Authoritative direction masking: in 2P STAGE_1, Slot 0 owns UP/DOWN only (LEFT/RIGHT masked out)
  c1Re.send(C2S_TYPES.INPUT_STATE, {
    seq: 1,
    dirs: { UP: true, DOWN: false, LEFT: true, RIGHT: true },
  });
  const snapMasked = await c1Re.waitFor(
    (m) => m.type === S2C_TYPES.STATE_SNAPSHOT && m.activeDirs.UP === true
  );
  assert.equal(snapMasked.activeDirs.UP, true);
  assert.equal(snapMasked.activeDirs.LEFT, false, 'Slot 0 unauthorized LEFT must be masked out');
  assert.equal(snapMasked.activeDirs.RIGHT, false, 'Slot 0 unauthorized RIGHT must be masked out');

  // 4) Mid-game disconnect delegates LEFT/RIGHT to Slot 0, and reconnect hydrates state cleanly
  const c2Token = joined2.reconnectToken;
  await c2.close();
  const delegatedRoster = await c1Re.waitFor(
    (m) =>
      m.type === S2C_TYPES.ROOM_ROSTER &&
      m.players.find((p) => p.slotIndex === 0)?.effectiveDirs.length === 4
  );
  assert.equal(delegatedRoster.players[0].effectiveDirs.length, 4);

  const c2Re = await openClient();
  c2Re.send(C2S_TYPES.JOIN_ROOM, {
    roomCode,
    nickname: '베드로',
    reconnectToken: c2Token,
  });
  const reJoined = await c2Re.waitFor(S2C_TYPES.ROOM_JOINED);
  assert.equal(reJoined.roomState, 'PLAYING');
  assert.equal(reJoined.slotIndex, 1);
  const reStageInit = await c2Re.waitFor(S2C_TYPES.STAGE_INIT);
  assert.equal(reStageInit.stage, 'STAGE_1');
  const reSnap = await c2Re.waitFor(S2C_TYPES.STATE_SNAPSHOT);
  assert.equal(reSnap.stage, 'STAGE_1');
});

test('Lobby ghost disconnect edge case & Prologue disconnect auto-advance without soft-lock', async (t) => {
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

  // P1 & P2 confirm (2/3), then P3 drops connection -> must immediately advance to Cut 1!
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

test('Starting game after a lobby socket disconnect prunes ghost slots into clean contiguous N-player roles', async (t) => {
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
  const p2Ghost = await openClient();
  const p3 = await openClient();

  p1.send(C2S_TYPES.CREATE_ROOM, { nickname: '방장' });
  const { roomCode } = await p1.waitFor(S2C_TYPES.ROOM_JOINED);
  p2Ghost.send(C2S_TYPES.JOIN_ROOM, { roomCode, nickname: '이탈자' });
  await p2Ghost.waitFor(S2C_TYPES.ROOM_JOINED);
  p3.send(C2S_TYPES.JOIN_ROOM, { roomCode, nickname: '동행자' });
  await p3.waitFor(S2C_TYPES.ROOM_JOINED);

  // Middle player closes browser tab in LOBBY without sending leave_room
  await p2Ghost.close();
  await p1.waitFor(
    (m) => m.type === S2C_TYPES.ROOM_ROSTER && m.players.filter((p) => p.connected).length === 2
  );

  p1.inbox.length = 0;
  p3.inbox.length = 0;
  p1.send(C2S_TYPES.START_GAME, { debugStage: 'STAGE_1' });

  const rosterStarted = await p3.waitFor(
    (m) => m.type === S2C_TYPES.ROOM_ROSTER && m.roomState === 'PLAYING'
  );
  const initStarted = await p3.waitFor(S2C_TYPES.STAGE_INIT);

  assert.equal(
    rosterStarted.players.length,
    2,
    'Disconnected lobby ghost should be pruned on start_game so 2 remaining players get clean 2P roles'
  );
  assert.deepEqual(initStarted.assignedDirsBySlot[0], ['UP', 'DOWN']);
  assert.deepEqual(initStarted.assignedDirsBySlot[1], ['LEFT', 'RIGHT']);
});

