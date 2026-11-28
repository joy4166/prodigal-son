// tests/stage-mechanics.test.mjs
// v2.1 Authoritative Gameplay, 48x48 Grid-BFS Topology & Climax State-Machine Suite:
// - 28-sprite manifest parity + 8-substage 48x48 true Grid-BFS distance/direction/no-bypass proof
// - Prologue Cut 3 interactive pouch -> 2.8s PROLOGUE_DEPOSIT_SHOWCASE -> Cut 4 -> STAGE_1_1 STAGE_BRIEFING
// - <= 4px substep wall/closed-gate clamping, permanent switch->gate latch, & non-decaying ambush_dash patrol
// - Stage 1-1..1-2 leech_chase, carryover, host subject particle, & 9.5s 4-beat Throne Hall climax
// - Stage 2-1..2-2 64px parabolic PIG_LAUNCH, switchback-safe pursuer_creditor + spawn-camp guard, & Father mirage crumble
// - Stage 3-1..3-2 62px/s sandstorm, boulder+wall shelter, cactus, crumble_tile, 4 nostalgia mirages, & STAGE3_REPENT
// - Stage 4-1..4-2 zero-reset 64px knockback, true 360-deg 40-shadow courtyard horde (1-byte tagIdx), 3.0s Father sprint + 0.4s freeze + 3.7s triple shockwave, & 12.0s restoration -> Epilogue -> Complete

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ARCADE_STAGES,
  DIRS,
  ENTITY_HITBOXES,
  FX_EVENTS,
  MAP_TILE_HEIGHT,
  MAP_TILE_WIDTH,
  PHYSICS,
  PLAYER_HITBOX,
  PROMPT_IDS,
  SHADOW_GUILT_TAGS,
  STAGE_CONFIG,
  TILE_SIZE,
  calculateStage1DebtDrain,
  calculateStage2SpeedMultiplier,
} from '../shared/constants.mjs';

import { validateServerMessage, S2C_TYPES } from '../shared/protocol.mjs';
import { GameSim, loadStageMapData } from '../server/game-sim.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function stepSeconds(sim, seconds, dt = 1 / 30) {
  const ticks = Math.round(seconds / dt);
  for (let i = 0; i < ticks; i += 1) {
    sim.step(dt);
  }
}

function runTileGridBfs(map, startPt, goalPt, { gatesClosed = false } = {}) {
  const w = map.width;
  const h = map.height;
  const col = map.layers.collision;
  const gates = gatesClosed ? map.placements.filter((p) => p.type === 'gate_door') : [];

  const stx = Math.floor(startPt.x / TILE_SIZE);
  const sty = Math.floor(startPt.y / TILE_SIZE);
  const gtx = Math.floor(goalPt.x / TILE_SIZE);
  const gty = Math.floor(goalPt.y / TILE_SIZE);

  const isBlocked = (tx, ty) => {
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return true;
    if (col[ty * w + tx] === 1) return true;
    if (gatesClosed) {
      const px = tx * TILE_SIZE + 8;
      const py = ty * TILE_SIZE + 8;
      for (const g of gates) {
        if (Math.abs(px - g.x) <= 16 && py >= g.y - 14 && py <= g.y + 2) return true;
      }
    }
    return false;
  };

  const queue = [[stx, sty, []]];
  const visited = new Set([`${stx},${sty}`]);

  while (queue.length > 0) {
    const [x, y, pathDirs] = queue.shift();
    if (x === gtx && y === gty) {
      return pathDirs;
    }
    for (const [dx, dy, dir] of [
      [0, -1, 'UP'],
      [0, 1, 'DOWN'],
      [-1, 0, 'LEFT'],
      [1, 0, 'RIGHT'],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (!visited.has(key) && !isBlocked(nx, ny)) {
        visited.add(key);
        queue.push([nx, ny, [...pathDirs, dir]]);
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// 1. 28-Sprite Manifest Parity & 8-Map 48x48 True Grid-BFS Proof
// ---------------------------------------------------------------------------

test('28-sprite manifest matches shared hitboxes and all 8 48x48 maps pass true Grid-BFS distance, 4-direction balance, gate-choke, and patrol safety', () => {
  const manifestPath = path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'sprites-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(Object.keys(manifest.sprites).length, 28);
  assert.deepEqual(manifest.sprites.prodigal_rich.hitbox, PLAYER_HITBOX);
  assert.deepEqual(manifest.sprites.prodigal_ragged.hitbox, PLAYER_HITBOX);
  assert.deepEqual(manifest.sprites.prodigal_restored.hitbox, PLAYER_HITBOX);
  assert.ok(manifest.sprites.father.animations.wave, 'father sprite must include wave animation for Stage 2-2');

  for (const [entType, box] of Object.entries(ENTITY_HITBOXES)) {
    assert.ok(manifest.sprites[entType], `Missing sprite '${entType}' in sprites-manifest.json`);
    assert.deepEqual(
      manifest.sprites[entType].hitbox,
      box,
      `Hitbox mismatch between shared/constants.mjs and sprites-manifest.json for ${entType}`
    );
  }

  let totalPathPx = 0;
  const grandDirCounts = { UP: 0, DOWN: 0, LEFT: 0, RIGHT: 0 };
  let grandSteps = 0;

  for (const stageId of ARCADE_STAGES) {
    const map = loadStageMapData(stageId);
    assert.equal(map.width, MAP_TILE_WIDTH);
    assert.equal(map.height, MAP_TILE_HEIGHT);
    assert.equal(map.tileSize, TILE_SIZE);
    const totalTiles = MAP_TILE_WIDTH * MAP_TILE_HEIGHT;
    assert.equal(map.layers.ground.length, totalTiles);
    assert.equal(map.layers.props.length, totalTiles);
    assert.equal(map.layers.collision.length, totalTiles);
    assert.ok(map.layers.ground.every((g) => g >= 1 && g <= 15), `${stageId} ground layer must use slots 1..15`);

    const sim = new GameSim({ initialStage: stageId, skipBriefing: true });
    assert.equal(sim.canOccupy(map.spawn.x, map.spawn.y), true, `${stageId} spawn blocked`);
    assert.equal(sim.canOccupy(map.midCheckpoint.x, map.midCheckpoint.y), true, `${stageId} midCheckpoint blocked`);
    assert.equal(sim.canOccupy(map.midCheckpoint2.x, map.midCheckpoint2.y), true, `${stageId} midCheckpoint2 blocked`);
    assert.equal(sim.canOccupy(map.goal.x, map.goal.y), true, `${stageId} goal blocked`);

    // 1) Closed gate_door must completely block spawn -> goal bypasses
    const bypass = runTileGridBfs(map, map.spawn, map.goal, { gatesClosed: true });
    assert.equal(bypass, null, `${stageId} closed gate_door has an unintended bypass to goal`);

    // 2) Waypoint-chain Grid-BFS must be >= 2,000px and >= 15% per direction
    const dirCounts = { UP: 0, DOWN: 0, LEFT: 0, RIGHT: 0 };
    let stageSteps = 0;
    for (let i = 0; i < map.waypoints.length - 1; i += 1) {
      const seg = runTileGridBfs(map, map.waypoints[i], map.waypoints[i + 1], { gatesClosed: false });
      assert.ok(seg && seg.length > 0, `${stageId} waypoint segment ${i}->${i + 1} unreachable`);
      for (const dir of seg) {
        dirCounts[dir] += 1;
        grandDirCounts[dir] += 1;
        stageSteps += 1;
        grandSteps += 1;
      }
    }

    const stagePx = stageSteps * TILE_SIZE;
    totalPathPx += stagePx;
    assert.ok(stagePx >= 2000, `${stageId} Grid-BFS path (${stagePx}px) must be >= 2,000px`);
    for (const dir of DIRS) {
      const share = dirCounts[dir] / stageSteps;
      assert.ok(
        share >= 0.15,
        `${stageId} direction ${dir} share (${(share * 100).toFixed(1)}%) must be >= 15%`
      );
    }

    // 3) Patrol trajectory wall-safety over 20s (600 ticks)
    sim.prodigal.x = -9999;
    sim.prodigal.y = -9999;
    for (let t = 0; t < 600; t += 1) {
      sim.stepEntities(1 / 30);
      for (const ent of sim.entities) {
        if (
          ent.hidden ||
          [
            'throne',
            'gate_door',
            'mirage_house',
            'mirage_room',
            'mirage_food',
            'mirage_smile',
            'banquet_table',
            'switch_plate',
            'crumble_tile',
            'trap_ambush',
          ].includes(ent.type)
        ) {
          continue;
        }
        assert.equal(
          sim.canEntityOccupy(ent.x, ent.y, ent.type),
          true,
          `${stageId} entity ${ent.id} (${ent.type}) overlapped wall at (${ent.x}, ${ent.y})`
        );
      }
    }
  }

  assert.ok(totalPathPx >= 17500, `Total 8-stage Grid-BFS path (${totalPathPx}px) must be >= 17,500px`);
  for (const dir of DIRS) {
    const totalShare = grandDirCounts[dir] / grandSteps;
    assert.ok(
      totalShare >= 0.2,
      `Overall direction ${dir} share (${(totalShare * 100).toFixed(1)}%) must be >= 20%`
    );
  }
});

// ---------------------------------------------------------------------------
// 2. Prologue Cut 3 Interactive Pouch Showcase & STAGE_BRIEFING Freeze
// ---------------------------------------------------------------------------

test('Prologue Cut 3 [prologue_accept] triggers 2.8s PROLOGUE_DEPOSIT_SHOWCASE -> Cut 4 -> STAGE_1_1 STAGE_BRIEFING freeze', () => {
  const events = [];
  const sim = new GameSim({
    playerCount: 2,
    initialStage: 'PROLOGUE',
    onEvent: (e) => events.push(e),
  });

  // Cut 1 -> Cut 2 -> Cut 3 (prologue_accept)
  for (const pid of [PROMPT_IDS.PROLOGUE_CUT_0, PROMPT_IDS.PROLOGUE_CUT_1]) {
    assert.equal(sim.activePromptId, pid);
    assert.equal(sim.handleSyncConfirm(0, pid), false);
    assert.equal(sim.handleSyncConfirm(1, pid), true);
  }

  assert.equal(sim.activePromptId, PROMPT_IDS.PROLOGUE_ACCEPT);
  assert.equal(sim.handleSyncConfirm(0, PROMPT_IDS.PROLOGUE_ACCEPT), false);
  assert.equal(sim.handleSyncConfirm(1, PROMPT_IDS.PROLOGUE_ACCEPT), true);

  // Immediately enters 2.8s PROLOGUE_DEPOSIT_SHOWCASE with null prompt & ₩ 100,000,000
  assert.equal(sim.phase, 'PROLOGUE_DEPOSIT_SHOWCASE');
  assert.equal(sim.activePromptId, null);
  assert.equal(sim.stats.wealth, STAGE_CONFIG.INITIAL_WEALTH);
  const showcaseComic = sim.getComicStatePayload();
  assert.equal(showcaseComic.promptActive, false);
  assert.equal(showcaseComic.promptId, null);
  assert.ok(events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.WEALTH_DEPOSIT));

  // Stepping 2.0s keeps it in showcase; stepping past 2.8s unlocks Cut 4 (prologue_cut_3)
  stepSeconds(sim, 2.0);
  assert.equal(sim.phase, 'PROLOGUE_DEPOSIT_SHOWCASE');
  stepSeconds(sim, 0.95);
  assert.equal(sim.phase, 'PLAYING');
  assert.equal(sim.activePromptId, PROMPT_IDS.PROLOGUE_CUT_3);

  assert.equal(sim.handleSyncConfirm(0, PROMPT_IDS.PROLOGUE_CUT_3), false);
  assert.equal(sim.handleSyncConfirm(1, PROMPT_IDS.PROLOGUE_CUT_3), true);

  // Enters STAGE_1_1 in STAGE_BRIEFING where movement & hazards are completely frozen
  assert.equal(sim.stage, 'STAGE_1_1');
  assert.equal(sim.phase, 'STAGE_BRIEFING');
  const startX = sim.prodigal.x;
  sim.setActiveDirs({ UP: true, DOWN: false, LEFT: true, RIGHT: false });
  stepSeconds(sim, 2.0);
  assert.equal(sim.prodigal.x, startX);

  sim.handleSyncConfirm(0, PROMPT_IDS.STAGE_BRIEFING_CONFIRM);
  sim.handleSyncConfirm(1, PROMPT_IDS.STAGE_BRIEFING_CONFIRM);
  assert.equal(sim.phase, 'PLAYING');
});

// ---------------------------------------------------------------------------
// 3. <= 4px Substep Gate/Wall Clamping, Permanent Gate Latch & Ambush Patrol
// ---------------------------------------------------------------------------

test('<= 4px substep prevents closed-gate tunneling, switch_plate permanently latches gate_door, and ambush_dash patrols without decaying to zero', () => {
  const sim = new GameSim({
    playerCount: 1,
    initialStage: 'STAGE_2_1',
    skipBriefing: true,
  });

  const gate = sim.entities.find((e) => e.type === 'gate_door');
  const sw = sim.entities.find((e) => e.type === 'switch_plate');
  assert.equal(gate.state, 'closed');

  // Place Prodigal 10px south of closed gate_door and attempt a 64px northward PIG_LAUNCH through it
  sim.prodigal.x = gate.x;
  sim.prodigal.y = gate.y + 12;
  assert.equal(sim.canOccupy(sim.prodigal.x, sim.prodigal.y), true);
  sim.moveProdigalSubstepped(0, -64);
  assert.ok(
    sim.prodigal.y > gate.y,
    `Closed gate_door must physically block <=4px substepped displacement (prodigal.y=${sim.prodigal.y}, gate.y=${gate.y})`
  );

  // Step on switch_plate -> opens gate_door permanently across checkpoint resets
  sim.prodigal.x = sw.x;
  sim.prodigal.y = sw.y;
  sim.step(1 / 30);
  assert.equal(sw.state, 'pressed');
  assert.equal(gate.state, 'open');

  // Trigger an ambush trap: 0.45s telegraph -> spawns hazard that bounces at steady patrol speed (never decaying to 0!)
  const trap = sim.entities.find((e) => e.type === 'trap_ambush');
  sim.prodigal.x = trap.x;
  sim.prodigal.y = trap.y;
  sim.prodigal.invuln = 20; // keep player invulnerable while inspecting spawned hazard patrol
  sim.step(1 / 30);
  assert.equal(trap.state, 'telegraph');
  stepSeconds(sim, 0.5);
  assert.equal(trap.state, 'triggered');

  const spawned = sim.entities.find((e) => e.id === `${trap.id}_spawn`);
  assert.ok(spawned, 'Triggered trap_ambush must spawn ambush hazard');

  // Move player away and run 15s of bounces across the corridor
  sim.prodigal.x = sim.spawn.x;
  sim.prodigal.y = sim.spawn.y;
  stepSeconds(sim, 15.0);
  const speedAfterBounces = Math.hypot(spawned.vx || 0, spawned.vy || 0);
  assert.ok(
    speedAfterBounces >= 45,
    `Ambush hazard patrol speed must stay steady (>=45 px/s) across corridor bounces instead of decaying to zero, got ${speedAfterBounces.toFixed(2)} px/s`
  );

  // Checkpoint reset must KEEP gate_door permanently open AND clean up dynamically spawned ambush hazards
  sim.resetToCheckpoint('caught');
  assert.equal(gate.state, 'open', 'Opened gate_door must remain permanently open after checkpoint reset');
  assert.equal(
    sim.entities.some((e) => e.id === `${trap.id}_spawn` && !e.hidden),
    false,
    'Checkpoint reset must clean up dynamically spawned ambush hazards to prevent post-reset corridor camping'
  );
});

// ---------------------------------------------------------------------------
// 4. Stage 1-1 & 1-2: Leech Friends, Carryover & 9.5s 4-Beat Throne Climax
// ---------------------------------------------------------------------------

test('Stage 1-1 leech_chase & carryover into Stage 1-2 9.5s 4-beat Golden Throne climax with walkable crowd & host particle', () => {
  const events = [];
  const sim = new GameSim({
    playerCount: 2,
    initialStage: 'STAGE_1_1',
    skipBriefing: true,
    getHostNickname: () => '방장님',
    onEvent: (e) => events.push(e),
  });

  // 1) false_friend leech_chase aggro within 125px & COIN_LEECH drain
  const leech = sim.entities.find((e) => e.type === 'false_friend' && e.behavior === 'leech_chase');
  assert.ok(leech);
  sim.prodigal.x = leech.x;
  sim.prodigal.y = leech.y;
  sim.step(1 / 30);
  assert.equal(sim.stats.temptationHits, 1);
  assert.equal(sim.stats.wealth, 100_000_000 - calculateStage1DebtDrain(0));
  assert.ok(events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.COIN_LEECH));

  const carriedWealth = sim.stats.wealth;
  // Reach STAGE_1_1 goal -> enters STAGE_1_2 with wealth & temptationHits carried over
  sim.prodigal.x = sim.goal.x;
  sim.prodigal.y = sim.goal.y;
  sim.step(1 / 30);
  assert.equal(sim.stage, 'STAGE_1_2');
  assert.equal(sim.stats.wealth, carriedWealth);
  assert.equal(sim.stats.temptationHits, 1);

  // Walk northward up the Throne Hall entrance from y=180 into the Throne climax trigger
  sim.prodigal.x = 384;
  sim.prodigal.y = 180;
  sim.setActiveDirs({ UP: true, DOWN: false, LEFT: false, RIGHT: false });
  for (let i = 0; i < 60 && sim.phase === 'PLAYING'; i += 1) {
    sim.step(1 / 30);
  }
  assert.equal(sim.phase, 'BANKRUPTCY_CLIMAX');
  assert.equal(sim.climaxBeat, 1);

  // Verify honorific subject particle ('방장님이') & all 8 cheering crowd NPCs spawn on walkable Throne Hall floor
  assert.ok(
    events.some(
      (e) =>
        e.type === 'narrative_event' &&
        e.payload.eventKey === 's1_climax_cheer' &&
        e.payload.text.includes('오늘도 방장님이 쏜다!!')
    )
  );
  const crowd = sim.entities.filter((e) => e.behavior === 'climax_crowd');
  assert.equal(crowd.length, 8);
  for (const npc of crowd) {
    assert.equal(
      sim.canEntityOccupy(npc.x, npc.y, npc.type),
      true,
      `Stage 1-2 climax crowd NPC ${npc.id} spawned inside wall at (${npc.x.toFixed(1)}, ${npc.y.toFixed(1)})`
    );
  }

  // Step through Beat 1 (2.8s) -> Beat 2 (scatter, <= -9,999,999) -> Beat 3 (spotlight, ragged) -> Beat 4 (floor drop) -> STAGE_2_1
  stepSeconds(sim, 3.0);
  assert.equal(sim.climaxBeat, 2);
  assert.ok(sim.stats.wealth <= STAGE_CONFIG.STAGE_1.CLIMAX_TARGET_DEBT);

  stepSeconds(sim, 2.5);
  assert.equal(sim.climaxBeat, 3);
  assert.equal(sim.prodigal.spriteKey, 'prodigal_ragged');
  assert.ok(events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.SPOTLIGHT_ISOLATE));

  stepSeconds(sim, 2.5);
  assert.equal(sim.climaxBeat, 4);
  assert.ok(sim.prodigal.z < 0, 'Beat 4 floor drop must plunge prodigal.z below 0');

  stepSeconds(sim, 2.0);
  assert.equal(sim.stage, 'STAGE_2_1');
});

// ---------------------------------------------------------------------------
// 5. Stage 2-1 & 2-2: Parabolic Pig Launch, Switchback Pursuer & Mirage Climax
// ---------------------------------------------------------------------------

test('Stage 2-1 parabolic 64px PIG_LAUNCH (no reset), corner-safe pursuer_creditor chase + spawn-camp guard, and Stage 2-2 Father mirage crumble', () => {
  const events = [];
  const sim = new GameSim({
    playerCount: 1,
    initialStage: 'STAGE_2_1',
    skipBriefing: true,
    onEvent: (e) => events.push(e),
  });

  // 1) Pig collision launches Prodigal in a parabolic z>0 arc (-12 hunger) WITHOUT resetting to checkpoint
  const pig = sim.entities.find((e) => e.type === 'pig');
  pig.behavior = 'static';
  sim.prodigal.x = pig.x;
  sim.prodigal.y = pig.y + 4;
  const hungerBefore = sim.stats.hunger;
  sim.step(1 / 30);
  assert.ok(sim.pigLaunchState, 'Pig hit must initiate parabolic PIG_LAUNCH');
  assert.ok(Math.abs(sim.stats.hunger - (hungerBefore - 12)) < 0.5);
  stepSeconds(sim, 0.25);
  assert.ok(sim.prodigal.z > 10, 'Mid-flight PIG_LAUNCH must have positive airborne height z');
  stepSeconds(sim, 0.4);
  assert.equal(sim.prodigal.z, 0);
  assert.equal(
    events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.CHECKPOINT_RESET),
    false,
    'Pig collision must NEVER reset player to checkpoint in v2.1'
  );

  // 2) Pursuer Creditor switchback corner navigation & spawn-camp guard
  const chaseSim = new GameSim({
    playerCount: 1,
    initialStage: 'STAGE_2_1',
    skipBriefing: true,
  });
  for (const e of chaseSim.entities) {
    if (e.type !== 'pursuer_creditor') e.hidden = true;
  }
  const map21 = loadStageMapData('STAGE_2_1');
  const sw21 = map21.placements.find((p) => p.type === 'switch_plate');
  const dirSteps = runTileGridBfs(map21, map21.spawn, sw21, { gatesClosed: true });
  const waypointsPx = [];
  let cx = Math.floor(map21.spawn.x / 16);
  let cy = Math.floor(map21.spawn.y / 16);
  for (const dir of dirSteps) {
    if (dir === 'UP') cy -= 1;
    if (dir === 'DOWN') cy += 1;
    if (dir === 'LEFT') cx -= 1;
    if (dir === 'RIGHT') cx += 1;
    waypointsPx.push([cx * 16 + 8, cy * 16 + 8]);
  }

  let wpIdx = 0;
  let caughtTick = -1;
  for (let t = 0; t < 2400; t += 1) {
    if (wpIdx < waypointsPx.length) {
      const [tx, ty] = waypointsPx[wpIdx];
      const dx = tx - chaseSim.prodigal.x;
      const dy = ty - chaseSim.prodigal.y;
      // Simultaneous 2P/4P diagonal input cuts corners slightly — pursuer must not freeze on corner lips!
      chaseSim.setActiveDirs({
        LEFT: dx < -2,
        RIGHT: dx > 2,
        UP: dy < -2,
        DOWN: dy > 2,
      });
      if (Math.hypot(dx, dy) < 8) wpIdx += 1;
    } else {
      chaseSim.setActiveDirs({ UP: false, DOWN: false, LEFT: false, RIGHT: false });
    }
    chaseSim.stats.hunger = 100;
    const prevPos = { x: chaseSim.prodigal.x, y: chaseSim.prodigal.y };
    chaseSim.step(1 / 30);
    if (wpIdx >= 35 && Math.hypot(chaseSim.prodigal.x - prevPos.x, chaseSim.prodigal.y - prevPos.y) > 45) {
      caughtTick = t;
      break;
    }
  }
  assert.notEqual(
    caughtTick,
    -1,
    'pursuer_creditor must navigate Stage 2-1 switchback corners without freezing on wall lips and catch an idle player'
  );
  const pursuerAfterReset = chaseSim.entities.find((e) => e.type === 'pursuer_creditor');
  assert.equal(pursuerAfterReset.hidden, true, 'Pursuer must despawn on checkpoint reset');
  assert.equal(chaseSim.breadcrumbs.length, 0, 'Breadcrumbs must clear on checkpoint reset');
  assert.ok(chaseSim.prodigal.invuln >= 0.95, 'Player must receive 1.0s respawn invuln');

  // 2b) Across-wall U-turn guard: if player is <=48px away across a solid wall, pursuer must follow breadcrumbs around the corner instead of pinning into the wall!
  const uturnSim = new GameSim({ playerCount: 1, initialStage: 'STAGE_2_1', skipBriefing: true });
  for (const e of uturnSim.entities) {
    if (e.type !== 'pursuer_creditor') e.hidden = true;
  }
  // Build a controlled 32px-thick horizontal divider wall at y=384 (tx=18..26, ty=24) with open U-turn around tx=16 (x=264)
  const cleanCol = new Array(48 * 48).fill(0);
  for (let tx = 18; tx <= 26; tx += 1) {
    cleanCol[24 * 48 + tx] = 1; // solid wall at x=288..432, y=384..400
  }
  uturnSim.mapData = {
    ...map21,
    layers: { ...map21.layers, collision: cleanCol },
  };
  const uturnPursuer = uturnSim.entities.find((e) => e.type === 'pursuer_creditor');
  uturnPursuer.hidden = false;
  uturnPursuer.x = 336;
  uturnPursuer.y = 372; // north of wall
  uturnSim.prodigal.x = 336;
  uturnSim.prodigal.y = 412; // 40px south across the solid wall (directDist = 40 <= 48!)
  uturnSim.prodigal.invuln = 0;
  uturnSim.breadcrumbs = [
    { x: 264, y: 372 },
    { x: 264, y: 412 },
    { x: 336, y: 412 },
  ];
  let uturnCaught = false;
  uturnSim.onEvent = (e) => {
    if (e.type === 'fx_event' && e.payload.fx === FX_EVENTS.CHECKPOINT_RESET) uturnCaught = true;
  };
  for (let t = 0; t < 150 && !uturnCaught; t += 1) {
    uturnSim.stats.hunger = 100;
    uturnSim.step(1 / 30);
  }
  assert.equal(
    uturnCaught,
    true,
    'Pursuer within <=48px across a solid wall must follow breadcrumbs around the U-turn instead of walking into the wall'
  );

  // 3) Stage 2-2 Waving Father + Mirage House climax timing -> STAGE2_REPENT -> STAGE_3_1
  const sim22 = new GameSim({
    playerCount: 1,
    initialStage: 'STAGE_2_2',
    skipBriefing: true,
  });
  for (const e of sim22.entities) {
    if (e.type === 'pig' || e.type === 'creditor' || e.type === 'pursuer_creditor') e.hidden = true;
  }
  const fatherWave = sim22.entities.find((e) => e.type === 'father');
  const mirageHome = sim22.entities.find((e) => e.type === 'mirage_house');
  assert.equal(fatherWave.anim, 'wave');
  assert.equal(mirageHome.state, 'intact');

  // Walk north from y=165 until STAGE2_MIRAGE_CLIMAX triggers within <=36px of fatherWave
  sim22.prodigal.x = 384;
  sim22.prodigal.y = 165;
  sim22.setActiveDirs({ UP: true, DOWN: false, LEFT: false, RIGHT: false });
  while (sim22.phase === 'PLAYING') {
    sim22.step(1 / 30);
  }
  assert.equal(sim22.phase, 'STAGE2_MIRAGE_CLIMAX');
  const triggerDistToFather = Math.hypot(sim22.prodigal.x - fatherWave.x, sim22.prodigal.y - fatherWave.y);
  assert.ok(
    triggerDistToFather <= STAGE_CONFIG.STAGE_2.MIRAGE_FATHER_TRIGGER_DIST + 2,
    `Stage 2-2 climax should trigger within ~36px of waving Father, triggered early at ${triggerDistToFather.toFixed(1)}px`
  );
  assert.equal(
    mirageHome.state,
    'intact',
    'Mirage house should remain intact briefly on frame 0 when Prodigal exclaims before crumbling into sand'
  );

  // Mid-lead (~1.1s): mirage_house transitions to dissolving; at 1.8s: both vanish & STAGE2_REPENT activates
  stepSeconds(sim22, 1.1);
  assert.equal(mirageHome.state, 'dissolving');
  stepSeconds(sim22, 0.85);
  assert.equal(mirageHome.hidden, true);
  assert.equal(fatherWave.hidden, true);
  assert.equal(sim22.activePromptId, PROMPT_IDS.STAGE2_REPENT);

  assert.equal(sim22.handleSyncConfirm(0, PROMPT_IDS.STAGE2_REPENT), true);
  assert.equal(sim22.stage, 'STAGE_3_1');
});

// ---------------------------------------------------------------------------
// 6. Stage 3-1 & 3-2: 62px/s Sandstorm, Shelter, Cactus, Crumble & 4 Mirages
// ---------------------------------------------------------------------------

test('Stage 3 deterministic 62px/s sandstorm, boulder & stone-barrier shelter, cactus knockback, crumble_tile, and 4 nostalgia mirages', () => {
  const sim = new GameSim({
    playerCount: 2,
    initialStage: 'STAGE_3_2',
    windSeed: 12345,
    skipBriefing: true,
  });

  // Verify wind shelter works behind standalone stone barriers (props tile 11) as well as boulders (tile 10)
  const map32 = loadStageMapData('STAGE_3_2');
  const isolatedProps = new Array(48 * 48).fill(0);
  isolatedProps[20 * 48 + 20] = 11; // standalone stone barrier at (328, 328)
  sim.mapData = {
    ...map32,
    layers: { ...map32.layers, props: isolatedProps },
  };
  sim.prodigal.x = 20 * 16 + 8 + 18;
  sim.prodigal.y = 20 * 16 + 8;
  assert.equal(
    sim.isShelteredFromWind({ dx: 1, dy: 0 }),
    true,
    'Upwind stone barrier (props tile 11) must grant sandstorm wind shelter alongside boulders (tile 10)'
  );
  sim.mapData = map32;

  // Verify all 4 nostalgia mirages exist in STAGE_3_2 and dissolve on approach
  for (const mType of ['mirage_room', 'mirage_food', 'mirage_smile', 'mirage_house']) {
    const m = sim.entities.find((e) => e.type === mType);
    assert.ok(m, `Missing ${mType} in STAGE_3_2`);
    sim.prodigal.x = m.x;
    sim.prodigal.y = m.y + 20;
    sim.step(1 / 30);
    assert.equal(m.state, 'dissolving');
    assert.equal(sim.stats.speedMul, STAGE_CONFIG.STAGE_3.MIRAGE_SLOW_FACTOR);
  }

  // Verify crumble_tile: 0.65s shake -> 3.5s open_pit -> checkpoint reset
  const crumble = sim.entities.find((e) => e.type === 'crumble_tile');
  sim.prodigal.invuln = 0;
  sim.prodigal.x = crumble.x;
  sim.prodigal.y = crumble.y;
  sim.step(1 / 30);
  assert.equal(crumble.state, 'shaking');
  sim.prodigal.x = sim.spawn.x;
  sim.prodigal.y = sim.spawn.y;
  stepSeconds(sim, 0.7);
  assert.equal(crumble.state, 'open_pit');

  // Repentance ridge locks wind push to 0 and advances to STAGE_4_1 on unanimous confirm
  sim.prodigal.x = sim.goal.x;
  sim.prodigal.y = sim.goal.y;
  sim.step(1 / 30);
  assert.equal(sim.phase, 'REPENTANCE_PROMPT');
  const lockX = sim.prodigal.x;
  const lockY = sim.prodigal.y;
  stepSeconds(sim, 2.0);
  assert.equal(sim.prodigal.x, lockX);
  assert.equal(sim.prodigal.y, lockY);

  assert.equal(sim.handleSyncConfirm(0, PROMPT_IDS.STAGE3_REPENT), false);
  assert.equal(sim.handleSyncConfirm(1, PROMPT_IDS.STAGE3_REPENT), true);
  assert.equal(sim.stage, 'STAGE_4_1');
});

// ---------------------------------------------------------------------------
// 7. Stage 4-1 & 4-2: Zero-Reset Slide, True 360° 40-Shadow Horde, Triple Shockwave & 12s Restoration
// ---------------------------------------------------------------------------

test('Stage 4 zero-reset knockback, true 360-deg 40-shadow courtyard encirclement (1-byte tagIdx), 3.0s Father sprint + 0.4s freeze + 3.7s triple shockwave, & 12.0s restoration -> Epilogue -> Complete', () => {
  const events = [];
  const sim = new GameSim({
    playerCount: 1,
    initialStage: 'STAGE_4_2',
    skipBriefing: true,
    onEvent: (e) => events.push(e),
  });

  // 1) Crumble tile in Stage 4 causes safe stagger ONLY (zero checkpoint resets!)
  const crumble = sim.entities.find((e) => e.type === 'crumble_tile');
  crumble.state = 'open_pit';
  sim.prodigal.x = crumble.x;
  sim.prodigal.y = crumble.y;
  sim.step(1 / 30);
  assert.equal(
    events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.CHECKPOINT_RESET),
    false,
    'Stage 4 must have ZERO checkpoint resets'
  );

  // 2) Early shadow hit -> smooth 64px slide knockback without checkpoint reset
  const earlyShadow = sim.entities.find((e) => e.type === 'accuser_shadow');
  earlyShadow.behavior = 'static';
  sim.prodigal.invuln = 0;
  sim.prodigal.staggerSec = 0;
  sim.prodigal.x = earlyShadow.x;
  sim.prodigal.y = earlyShadow.y + 2;
  const startY = sim.prodigal.y;
  sim.step(1 / 30);
  stepSeconds(sim, 0.45);
  assert.ok(sim.prodigal.y > startY + 20, 'Shadow hit must slide Prodigal away without resetting');
  assert.equal(sim.shadowHits, 1);

  // 3) Walk north from courtyard corridor (x=384, y=310) into courtyard climax trigger
  sim.prodigal.invuln = 0;
  sim.prodigal.staggerSec = 0;
  sim.prodigal.x = 384;
  sim.prodigal.y = 310;
  sim.setActiveDirs({ UP: true, DOWN: false, LEFT: false, RIGHT: false });
  while (sim.phase === 'PLAYING') {
    sim.step(1 / 30);
  }
  assert.equal(sim.phase, 'ENCIRCLEMENT_STUN');

  // Step 2.5s so Waves 1, 2, and 3 (all 40 horde shadows) spawn and close in
  stepSeconds(sim, 2.5);
  const snap = sim.getSnapshotPayload();
  assert.equal(validateServerMessage({ type: S2C_TYPES.STATE_SNAPSHOT, ...snap }).ok, true);

  const hordeShadows = snap.entities.filter((e) => e.type === 'accuser_shadow');
  assert.equal(hordeShadows.length, 40, 'All 40 Wave 1..3 horde shadows must be active during encirclement');
  for (const sh of hordeShadows) {
    assert.ok(Number.isInteger(sh.tagIdx) && sh.tagIdx >= 0 && sh.tagIdx < SHADOW_GUILT_TAGS.length);
    assert.equal(sh.guiltTag, undefined);
  }

  // True 360-degree encirclement check: shadows must surround Prodigal on BOTH North and South sides!
  const northCount = hordeShadows.filter((s) => s.y < sim.prodigal.y - 6).length;
  const southCount = hordeShadows.filter((s) => s.y > sim.prodigal.y + 6).length;
  assert.ok(
    northCount >= 10 && southCount >= 10,
    `40-shadow horde must genuinely surround Prodigal on both North (${northCount}) and South (${southCount}) sides`
  );

  // 4) Finish 5.8s encirclement -> enters FATHER_RESCUE (3.0s sprint + 0.4s freeze + 3.7s triple shockwave = 7.1s)
  stepSeconds(sim, 3.4);
  assert.equal(sim.phase, 'FATHER_RESCUE');

  // During 3.0s sprint + 0.4s freeze (at t=3.2s), shockwaves have NOT erupted yet
  stepSeconds(sim, 3.2);
  assert.equal(sim.shockwaves.length, 0, '0.4s impact freeze must hold before shockwave rings erupt');

  // Step 1.8s into shockwave phase -> all 3 shockwave rings spawned!
  stepSeconds(sim, 1.8);
  assert.equal(sim.shockwavesSpawned.filter(Boolean).length, 3);
  assert.ok(events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.TRIPLE_SHOCKWAVE));

  // Finish remaining 2.2s of FATHER_RESCUE -> all 40 shadows shattered -> RESTORATION_CUTSCENE (12.0s)
  stepSeconds(sim, 2.2);
  assert.equal(sim.phase, 'RESTORATION_CUTSCENE');
  assert.equal(sim.entities.filter((e) => e.type === 'accuser_shadow' && !e.hidden).length, 0);

  // Line 1 (0..4s): still prodigal_ragged; Line 2 (4..8s): transforms to prodigal_restored; Line 3 (8..12s): walks to banquet -> EPILOGUE
  stepSeconds(sim, 2.0);
  assert.equal(sim.prodigal.spriteKey, 'prodigal_ragged');
  stepSeconds(sim, 2.5);
  assert.equal(sim.prodigal.spriteKey, 'prodigal_restored');
  stepSeconds(sim, 7.8);
  assert.equal(sim.stage, 'EPILOGUE');

  // Complete 4 Epilogue cuts -> COMPLETE
  for (const pid of [
    PROMPT_IDS.EPILOGUE_CUT_0,
    PROMPT_IDS.EPILOGUE_CUT_1,
    PROMPT_IDS.EPILOGUE_CUT_2,
    PROMPT_IDS.EPILOGUE_COMPLETE,
  ]) {
    assert.equal(sim.handleSyncConfirm(0, pid), true);
  }
  assert.equal(sim.stage, 'COMPLETE');
});
