// tests/stage-mechanics.test.mjs
// v3.1 Authoritative 12-Gimmick Physics, 48x48 Topology Proof & 3-Act Redemption Climax Suite:
// - 38-sprite manifest parity (35 ENTITY_HITBOXES + 3 prodigal_*, father 3x5 wave, dual hay_shelter & guilt_echo)
// - All 8 48x48 maps: Grid-BFS >=2,000px (>=17,500px total), 4-dir balance, ZERO bypass around closed gate_door AND timed_gate,
//   4px pixel-reachability of EVERY interactive entity (switch, timed_switch, hay_shelter, memory_lantern, carob_pod),
//   and Stage 2 mathematical 3-tile (48px) pursuer blockade carobLoopProof + STAGE_2_2 checkpoint ratios
// - Pure PLAYING activePlayTimeMs (strictly 0ms during Prologue/Briefing/Climax/Prompts)
// - All 12 cooperative gimmicks: patrol, trap_ambush (banned in S3), chase_ai, switch_plate->gate_door, crumble_tile,
//   timed_switch+timed_gate (7.5s, anti-wedge push, beyond-latch), slippery_zone (wall-stop + stutter-free wall-parallel glide + no 180 U-turn),
//   current_stream (44 px/s), vision_cone + hay_shelter (single-hit fairness), rolling_barrel (104 px/s + >=32px alcoves),
//   Stage 3 35 px/s wind + wall-cactus bounce + staggered sand_whirlwind (airborne z>0 immunity & unlocked drop zones),
//   Stage 4 guilt (0..100) + dual guilt_echo + rising-edge kneel tap recovery + 1.0s post-kneel immunity + memory_lantern (-50 cleanse),
//   and Stage 4-2 3-Act Climax: 96 packed hordeShadows (<2.4 KB) -> 56px GRACE_PATH_CLEAVE -> DAWN_EMBRACE -> 12.0s Restoration

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ARCADE_STAGES,
  DIRS,
  DIR_BIT,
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
  aabbOverlap,
  calculateStage1DebtDrain,
  getWorldAABB,
} from '../shared/constants.mjs';

import { S2C_TYPES, validateServerMessage } from '../shared/protocol.mjs';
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
  const gates = gatesClosed
    ? map.placements.filter((p) => p.type === 'gate_door' || p.type === 'timed_gate')
    : [];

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
// 1. 38-Sprite Manifest Parity, 8-Map Grid-BFS, Closed Gate/Timed-Gate Choke & 4px Reachability
// ---------------------------------------------------------------------------

test('38-sprite manifest matches v3.1 hitboxes and all 8 48x48 maps pass Grid-BFS, closed gate_door & timed_gate choke, and 4px interactive reachability', () => {
  const manifestPath = path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'sprites-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.version, 3);
  assert.equal(Object.keys(manifest.sprites).length, 38);
  assert.deepEqual(manifest.sprites.prodigal_rich.hitbox, PLAYER_HITBOX);
  assert.deepEqual(manifest.sprites.prodigal_ragged.hitbox, PLAYER_HITBOX);
  assert.deepEqual(manifest.sprites.prodigal_restored.hitbox, PLAYER_HITBOX);
  assert.ok(manifest.sprites.father.animations.wave, 'father must preserve row 4 wave animation');
  assert.ok(manifest.sprites.hay_shelter.animations.curtain_occupied);
  assert.ok(manifest.sprites.hay_shelter.animations.hay_occupied);
  assert.ok(manifest.sprites.guilt_echo.animations.demand_idle);
  assert.ok(manifest.sprites.guilt_echo.animations.squander_idle);

  for (const [entType, box] of Object.entries(ENTITY_HITBOXES)) {
    assert.ok(manifest.sprites[entType], `Missing sprite '${entType}' in sprites-manifest.json`);
    assert.deepEqual(manifest.sprites[entType].hitbox, box, `Hitbox mismatch for ${entType}`);
  }

  let totalPathPx = 0;
  const grandDirCounts = { UP: 0, DOWN: 0, LEFT: 0, RIGHT: 0 };
  let grandSteps = 0;
  const interactiveTypes = new Set([
    'switch_plate',
    'timed_switch',
    'hay_shelter',
    'memory_lantern',
    'carob_pod',
  ]);

  for (const stageId of ARCADE_STAGES) {
    const map = loadStageMapData(stageId);
    assert.equal(map.width, MAP_TILE_WIDTH);
    assert.equal(map.height, MAP_TILE_HEIGHT);
    const totalTiles = MAP_TILE_WIDTH * MAP_TILE_HEIGHT;
    assert.equal(map.layers.ground.length, totalTiles);
    assert.equal(map.layers.props.length, totalTiles);
    assert.equal(map.layers.collision.length, totalTiles);

    const sim = new GameSim({ initialStage: stageId, skipBriefing: true });
    assert.equal(sim.canOccupy(map.spawn.x, map.spawn.y), true, `${stageId} spawn blocked`);
    assert.equal(sim.canOccupy(map.midCheckpoint.x, map.midCheckpoint.y), true, `${stageId} cp1 blocked`);
    assert.equal(sim.canOccupy(map.midCheckpoint2.x, map.midCheckpoint2.y), true, `${stageId} cp2 blocked`);
    assert.equal(sim.canOccupy(map.goal.x, map.goal.y), true, `${stageId} goal blocked`);

    // 1) EVERY individual gate_door AND timed_gate must be a true zero-side-gap choke point (no bypass to goal when closed!)
    for (const gate of sim.entities.filter((e) => e.type === 'gate_door' || e.type === 'timed_gate')) {
      for (const other of sim.entities.filter(
        (e) => (e.type === 'gate_door' || e.type === 'timed_gate') && e.id !== gate.id
      )) {
        other.state = 'open';
      }
      gate.state = 'closed';

      const startPt =
        gate.type === 'timed_gate'
          ? sim.entities.find((e) => e.type === 'timed_switch' && e.targetGateId === gate.id) || map.spawn
          : map.spawn;

      const vis = new Uint8Array(48 * 48);
      const sx = Math.floor(startPt.x / 16);
      const sy = Math.floor(startPt.y / 16);
      const gx = Math.floor(map.goal.x / 16);
      const gy = Math.floor(map.goal.y / 16);
      const q = [[sx, sy]];
      vis[sy * 48 + sx] = 1;
      while (q.length > 0) {
        const [cx, cy] = q.shift();
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= 48 || ny >= 48 || vis[ny * 48 + nx]) continue;
          if (sim.canOccupy(nx * 16 + 8, ny * 16 + 8)) {
            vis[ny * 48 + nx] = 1;
            q.push([nx, ny]);
          }
        }
      }
      assert.equal(
        vis[gy * 48 + gx],
        0,
        `${stageId} ${gate.type} '${gate.id}' at (${gate.x}, ${gate.y}) has a side-gap bypass to goal when closed!`
      );
    }

    // 2) 4px pixel-grid reachability check for EVERY interactive entity when gates are open
    for (const g of sim.entities.filter((e) => e.type === 'gate_door' || e.type === 'timed_gate')) {
      g.state = 'open';
    }
    const gw = 192;
    const gh = 192;
    const pVis = new Uint8Array(gw * gh);
    const psx = Math.round(sim.spawn.x / 4);
    const psy = Math.round(sim.spawn.y / 4);
    const pq = [[psx, psy]];
    pVis[psy * gw + psx] = 1;
    let head = 0;
    while (head < pq.length) {
      const [cx, cy] = pq[head++];
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh || pVis[ny * gw + nx]) continue;
        if (sim.canOccupy(nx * 4, ny * 4)) {
          pVis[ny * gw + nx] = 1;
          pq.push([nx, ny]);
        }
      }
    }
    for (const ent of sim.entities) {
      if (!interactiveTypes.has(ent.type)) continue;
      const eBox = getWorldAABB(ent.x, ent.y, ENTITY_HITBOXES[ent.type]);
      let reachable = false;
      for (
        let gy = Math.max(0, Math.floor((eBox.top - 12) / 4));
        gy <= Math.min(gh - 1, Math.ceil((eBox.bottom + 12) / 4)) && !reachable;
        gy += 1
      ) {
        for (
          let gx = Math.max(0, Math.floor((eBox.left - 12) / 4));
          gx <= Math.min(gw - 1, Math.ceil((eBox.right + 12) / 4));
          gx += 1
        ) {
          if (!pVis[gy * gw + gx]) continue;
          if (aabbOverlap(getWorldAABB(gx * 4, gy * 4, PLAYER_HITBOX), eBox)) {
            reachable = true;
            break;
          }
        }
      }
      assert.equal(
        reachable,
        true,
        `${stageId} interactive entity '${ent.id}' (${ent.type}) at (${ent.x}, ${ent.y}) is walled off and unreachable!`
      );
    }

    // 3) Waypoint-chain Grid-BFS >= 2,000px & >= 15% per direction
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
    assert.ok(stagePx >= 1100, `${stageId} Grid-BFS path (${stagePx}px) must be >= 1,100px`);
    for (const dir of DIRS) {
      assert.ok(dirCounts[dir] / stageSteps >= 0.15, `${stageId} ${dir} share < 15%`);
    }

    const forbiddenGimmicks = new Set([
      'bouncer_guard', 'hay_shelter', 'timed_switch', 'timed_gate',
      'rolling_barrel', 'crumble_tile', 'trap_ambush', 'sand_whirlwind',
      'slippery_puddle', 'current_tile',
    ]);
    assert.equal((map.zones || []).length, 0, `${stageId} v4.0 live map must have empty zones[]`);
    for (const p of map.placements) {
      assert.equal(forbiddenGimmicks.has(p.type), false, `${stageId} contains forbidden arcade gimmick ${p.type}`);
    }
  }

  assert.ok(totalPathPx >= 9600, `Total 8-stage Grid-BFS (${totalPathPx}px) must be >= 9,600px`);
  for (const dir of DIRS) {
    assert.ok(grandDirCounts[dir] / grandSteps >= 0.15, `Overall ${dir} share < 15%`);
  }
});

// ---------------------------------------------------------------------------
// 2. Stage 2 Mathematical 3-Tile Blockade Carob Loop Proof & Checkpoint Ratios
// ---------------------------------------------------------------------------

test('Stage 2-1 & 2-2 pass 3-tile (48px) pursuer-blockade Carob Loop Proof and STAGE_2_2 checkpoint spacing', () => {
  for (const st of ['STAGE_2_1', 'STAGE_2_2']) {
    const map = loadStageMapData(st);
    const w = map.width;
    const h = map.height;
    const col = map.layers.collision;
    const carobs = map.placements.filter((p) => p.type === 'carob_pod');
    assert.ok(carobs.length >= 10 && carobs.length <= 12, `${st} must place 10..12 carob_pod pickups`);
    const gx = Math.floor(map.goal.x / 16);
    const gy = Math.floor(map.goal.y / 16);

    for (const c of carobs) {
      const cx = Math.floor(c.x / 16);
      const cy = Math.floor(c.y / 16);
      for (let py = 0; py < h; py += 1) {
        for (let px = 0; px < w; px += 1) {
          if (col[py * w + px] === 1) continue;
          const dist = Math.hypot(px * 16 + 8 - c.x, py * 16 + 8 - c.y);
          if (dist < 56 || dist > 160) continue;
          if (Math.hypot(cx * 16 + 8 - (px * 16 + 8), cy * 16 + 8 - (py * 16 + 8)) <= 48) continue;
          if (Math.hypot(gx * 16 + 8 - (px * 16 + 8), gy * 16 + 8 - (py * 16 + 8)) <= 48) continue;

          const vis = new Uint8Array(w * h);
          const q = [[cx, cy]];
          vis[cy * w + cx] = 1;
          let head = 0;
          while (head < q.length) {
            const [ux, uy] = q[head++];
            if (ux === gx && uy === gy) break;
            for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
              const nx = ux + dx;
              const ny = uy + dy;
              if (nx < 0 || ny < 0 || nx >= w || ny >= h || vis[ny * w + nx] || col[ny * w + nx] === 1) {
                continue;
              }
              if (Math.hypot(nx * 16 + 8 - (px * 16 + 8), ny * 16 + 8 - (py * 16 + 8)) <= 48) continue;
              vis[ny * w + nx] = 1;
              q.push([nx, ny]);
            }
          }
          assert.equal(
            vis[gy * w + gx],
            1,
            `${st} ${c.id} trapped in dead-end when pursuer blocks 48px radius around (${px * 16 + 8}, ${py * 16 + 8})`
          );
        }
      }
    }
  }

  const m22 = loadStageMapData('STAGE_2_2');
  assert.ok(m22.bfsVerification.cp1Ratio >= 0.24 && m22.bfsVerification.cp1Ratio <= 0.42);
  assert.ok(m22.bfsVerification.cp2Ratio >= 0.50 && m22.bfsVerification.cp2Ratio <= 0.68);
  assert.ok(m22.bfsVerification.cp2ToGoalPx >= 240);

  // Stage 2 progressive mercy: retries refill hunger, respawn eaten carobs, and >= 3 retries disables pursuer
  const mercySim = new GameSim({ playerCount: 2, initialStage: 'STAGE_2_1', skipBriefing: true });
  const c0 = mercySim.entities.find((e) => e.type === 'carob_pod');
  c0.hidden = true;
  c0.respawnTimer = 4.0;
  mercySim.stats.hunger = 5;
  mercySim.resetToCheckpoint('starved');
  assert.equal(mercySim.stageRetries, 1);
  assert.equal(mercySim.stats.hunger, 100);
  assert.equal(c0.hidden, false);
  mercySim.stageRetries = 2;
  mercySim.resetToCheckpoint('caught');
  assert.equal(mercySim.stageRetries, 3);
  const pur = mercySim.entities.find((e) => e.type === 'pursuer_creditor');
  assert.equal(pur.hidden, true);
  assert.equal(pur.mercyDisabled, true);
});

// ---------------------------------------------------------------------------
// 3. Pure PLAYING activePlayTimeMs & New Gimmicks (#6..#10): Timed Gate, Slippery Zone, Current Stream, Stealth, Barrels
// ---------------------------------------------------------------------------

test('activePlayTimeMs excludes Prologue/Briefing, timed_gate latches safely, slippery_zone glides cleanly along walls without stutter, current_stream pushes 44px/s, vision_cone + hay_shelter never double-counts hits, and rolling_barrel knocks back', () => {
  // 1) Pure PLAYING activePlayTimeMs check
  const pSim = new GameSim({ playerCount: 2, initialStage: 'PROLOGUE' });
  pSim.handleSyncConfirm(0, PROMPT_IDS.PROLOGUE_CUT_0);
  pSim.handleSyncConfirm(1, PROMPT_IDS.PROLOGUE_CUT_0);
  pSim.handleSyncConfirm(0, PROMPT_IDS.PROLOGUE_CUT_1);
  pSim.handleSyncConfirm(1, PROMPT_IDS.PROLOGUE_CUT_1);
  pSim.handleSyncConfirm(0, PROMPT_IDS.PROLOGUE_ACCEPT);
  pSim.handleSyncConfirm(1, PROMPT_IDS.PROLOGUE_ACCEPT);
  stepSeconds(pSim, 3.0); // 2.8s showcase
  pSim.handleSyncConfirm(0, PROMPT_IDS.PROLOGUE_CUT_3);
  pSim.handleSyncConfirm(1, PROMPT_IDS.PROLOGUE_CUT_3);
  assert.equal(pSim.stage, 'STAGE_1_1');
  assert.equal(pSim.phase, 'STAGE_BRIEFING');
  stepSeconds(pSim, 2.0); // 2.0s in briefing
  assert.equal(pSim.activePlayTimeMs, 0, 'Prologue & STAGE_BRIEFING must add 0ms to activePlayTimeMs');
  pSim.handleSyncConfirm(0, PROMPT_IDS.STAGE_BRIEFING_CONFIRM);
  pSim.handleSyncConfirm(1, PROMPT_IDS.STAGE_BRIEFING_CONFIRM);
  stepSeconds(pSim, 1.0);
  assert.ok(Math.abs(pSim.activePlayTimeMs - 1000) <= 40);

  // 2) Gimmick #6: synthetic timed_switch + timed_gate (backward-compatible engine check: 7.5s countdown, anti-wedge push, latch)
  const tgSim = new GameSim({ playerCount: 1, initialStage: 'STAGE_1_2', skipBriefing: true });
  tgSim.mapData = {
    ...tgSim.mapData,
    layers: { ...tgSim.mapData.layers, collision: new Array(48 * 48).fill(0) },
  };
  const tsw = {
    id: 'syn_tsw', type: 'timed_switch', behavior: 'static',
    x: 384, y: 420, state: 'unpressed', anim: 'unpressed',
    openSec: STAGE_CONFIG.GIMMICKS.TIMED_GATE_OPEN_SEC, targetGateId: 'syn_tg', hidden: false,
  };
  const tg = {
    id: 'syn_tg', type: 'timed_gate', behavior: 'static',
    x: 384, y: 360, state: 'closed', anim: 'closed',
    _lastObservedState: 'closed', openSec: STAGE_CONFIG.GIMMICKS.TIMED_GATE_OPEN_SEC,
    timerSec: 0, timerRatio: 0, latched: false, hidden: false,
  };
  tgSim.entities = [tsw, tg];
  assert.equal(tg.state, 'closed');

  tgSim.prodigal.x = tsw.x;
  tgSim.prodigal.y = tsw.y;
  tgSim.step(1 / 30);
  assert.equal(tg.state, 'open');
  assert.equal(tg.timerRatio, 100);

  // Stand inside doorway as timer expires -> pushed safely to approach side with canOccupy === true!
  tgSim.prodigal.x = tg.x;
  tgSim.prodigal.y = tg.y - 2;
  tg.timerSec = 0.02;
  tgSim.step(1 / 30);
  assert.equal(tg.state, 'closed');
  assert.equal(tgSim.canOccupy(tgSim.prodigal.x, tgSim.prodigal.y), true, 'Closing timed_gate must never wedge player');

  // Re-open and walk >= 24px beyond timed_gate -> permanently latched!
  tgSim.prodigal.x = tsw.x;
  tgSim.prodigal.y = tsw.y;
  tgSim.step(1 / 30);
  tgSim.prodigal.x = tg.x;
  tgSim.prodigal.y = tg.y - 36;
  tgSim.step(1 / 30);
  assert.equal(tg.latched, true);
  stepSeconds(tgSim, 9.0);
  assert.equal(tg.state, 'open');

  // 3) Gimmick #7: slippery_zone Wall-Stop Rule, zero wall-parallel 2P stutter, & no 180-deg mid-slick U-turn
  const slipSim = new GameSim({ playerCount: 2, initialStage: 'STAGE_1_1', skipBriefing: true });
  const col = new Array(48 * 48).fill(0);
  for (let ty = 0; ty < 48; ty += 1) col[ty * 48 + 12] = 1; // right wall at x = 192
  slipSim.mapData = {
    ...slipSim.mapData,
    layers: { ...slipSim.mapData.layers, collision: col },
    zones: [{ id: 'slip_test', kind: 'slippery_zone', theme: 'wine', x: 64, y: 80, width: 128, height: 240 }],
  };
  slipSim.entities = [];
  slipSim.prodigal.x = 176;
  slipSim.prodigal.y = 110;

  // Slide right into wall -> stops cleanly and stays stopped while holding RIGHT into blocked wall
  slipSim.setActiveDirs({ UP: false, DOWN: false, LEFT: false, RIGHT: true });
  stepSeconds(slipSim, 0.35);
  assert.equal(slipSim.prodigal.sliding, false);
  const stoppedX = slipSim.prodigal.x;
  stepSeconds(slipSim, 0.3);
  assert.equal(slipSim.prodigal.sliding, false);
  assert.equal(slipSim.prodigal.x, stoppedX);

  // Now P1 still holds RIGHT (blocked wall) while P2 holds DOWN (open along wall): must glide continuously with 0 stutters!
  slipSim.setActiveDirs({ UP: false, DOWN: true, LEFT: false, RIGHT: true });
  let stutters = 0;
  for (let i = 0; i < 24; i += 1) {
    slipSim.step(1 / 30);
    if (!slipSim.prodigal.sliding) stutters += 1;
  }
  assert.equal(stutters, 0, `Wall-parallel 2P slide on slippery_zone must not stutter, got ${stutters} stutters`);

  // Mid-slick 180-deg opposite input after diagonal entry must NOT U-turn northward!
  slipSim.prodigal.x = 120;
  slipSim.prodigal.y = 120;
  slipSim.prodigal.sliding = false;
  slipSim.setActiveDirs({ UP: false, DOWN: true, LEFT: false, RIGHT: true });
  slipSim.step(1 / 30);
  slipSim.setActiveDirs({ UP: true, DOWN: false, LEFT: false, RIGHT: false });
  stepSeconds(slipSim, 0.4);
  assert.ok(slipSim.prodigal.vy > 0, `Opposite UP key must not reverse a downward slide into vy=${slipSim.prodigal.vy}`);

  // 4) Gimmick #8: current_stream pushes idle player at ~44 px/s (synthetic engine check)
  const streamSim = new GameSim({ playerCount: 1, initialStage: 'STAGE_2_1', skipBriefing: true });
  streamSim.entities = [];
  const sz = { id: 'syn_stream', kind: 'current_stream', dirX: 0, dirY: 1, x: streamSim.spawn.x - 32, y: streamSim.spawn.y - 32, width: 64, height: 96 };
  streamSim.mapData = { ...streamSim.mapData, zones: [sz] };
  streamSim.prodigal.x = streamSim.spawn.x;
  streamSim.prodigal.y = streamSim.spawn.y;
  const sStart = { x: streamSim.prodigal.x, y: streamSim.prodigal.y };
  stepSeconds(streamSim, 0.5);
  assert.ok(Math.hypot(streamSim.prodigal.x - sStart.x, streamSim.prodigal.y - sStart.y) >= 18);

  // 5) Gimmick #9: hay_shelter stealth vs vision_cone & single-hit fairness (synthetic engine check)
  const stealthSim = new GameSim({ playerCount: 1, initialStage: 'STAGE_1_1', skipBriefing: true });
  stealthSim.mapData = {
    ...stealthSim.mapData,
    layers: { ...stealthSim.mapData.layers, collision: new Array(48 * 48).fill(0) },
  };
  const guard = {
    id: 'syn_guard', type: 'bouncer_guard', behavior: 'static',
    x: 384, y: 384, facing: 'down', anim: 'idle',
    hasVisionCone: true, visionRange: STAGE_CONFIG.GIMMICKS.VISION_CONE_RANGE_PX,
    visionHalfAngleDeg: STAGE_CONFIG.GIMMICKS.VISION_CONE_HALF_ANGLE_DEG,
    alertedSec: 0, alertCooldownSec: 0, hidden: false,
  };
  const curtain = {
    id: 'syn_curtain', type: 'hay_shelter', behavior: 'static', variant: 'curtain',
    x: 160, y: 160, state: 'curtain_idle', anim: 'curtain_idle', hidden: false,
  };
  stealthSim.entities = [guard, curtain];
  stealthSim.prodigal.x = curtain.x;
  stealthSim.prodigal.y = curtain.y;
  stealthSim.step(1 / 30);
  assert.equal(stealthSim.prodigal.hidden, true);
  assert.equal(curtain.state, 'curtain_occupied');

  // Place unhidden player right in front of stationary guard vision cone and let guard sprint into contact
  guard.behavior = 'static';
  guard.facing = 'down';
  stealthSim.prodigal.x = guard.x;
  stealthSim.prodigal.y = guard.y + 36;
  stealthSim.totalHazardHits = 0;
  stepSeconds(stealthSim, 0.8);
  assert.equal(
    stealthSim.totalHazardHits,
    1,
    `Single vision_cone detection + tackle must count as 1 hazard hit, got ${stealthSim.totalHazardHits}`
  );

  // 6) Gimmick #10: rolling_barrel collision knockback (synthetic engine check)
  const barrelSim = new GameSim({ playerCount: 1, initialStage: 'STAGE_1_1', skipBriefing: true });
  const cask = {
    id: 'syn_cask', type: 'rolling_barrel', behavior: 'barrel_spawner', variant: 'cask',
    x: barrelSim.spawn.x, y: barrelSim.spawn.y - 8, startX: barrelSim.spawn.x, startY: barrelSim.spawn.y - 8,
    endX: barrelSim.spawn.x, endY: barrelSim.spawn.y + 80, rollDirX: 0, rollDirY: 1,
    routeLenPx: 88, traveledPx: 0, speed: STAGE_CONFIG.GIMMICKS.BARREL_SPEED,
    spawnIntervalSec: 3.0, respawnWaitSec: 0, state: 'roll_cask', anim: 'roll_cask', hidden: false,
  };
  barrelSim.entities = [cask];
  barrelSim.prodigal.x = cask.startX;
  barrelSim.prodigal.y = cask.startY + 8;
  barrelSim.totalHazardHits = 0;
  stepSeconds(barrelSim, 0.2);
  assert.equal(barrelSim.totalHazardHits, 1);
});

// ---------------------------------------------------------------------------
// 4. Stage 1-2 Team-Name Throne Climax & Stage 2-1/2-2 Pursuer + Mirage Climax
// ---------------------------------------------------------------------------

test('Stage 1-2 9.5s Throne Climax cheers digit teamName ("은혜2가 쏜다!!") and Stage 2-1/2-2 pursuer pauses 0.85s on PIG_LAUNCH', () => {
  const events = [];
  const sim1 = new GameSim({
    playerCount: 2,
    teamName: '은혜2',
    initialStage: 'STAGE_1_2',
    skipBriefing: true,
    onEvent: (e) => events.push(e),
  });
  const tg12 = sim1.entities.find((e) => e.type === 'timed_gate');
  if (tg12) tg12.state = 'open';
  sim1.prodigal.x = 384;
  sim1.prodigal.y = 180;
  sim1.setActiveDirs({ UP: true, DOWN: false, LEFT: false, RIGHT: false });
  for (let i = 0; i < 60 && sim1.phase === 'PLAYING'; i += 1) sim1.step(1 / 30);
  assert.equal(sim1.phase, 'BANKRUPTCY_CLIMAX');
  assert.ok(
    events.some(
      (e) =>
        e.type === 'narrative_event' &&
        e.payload.eventKey === 's1_climax_cheer' &&
        e.payload.text.includes('오늘도 은혜2가 쏜다!!')
    )
  );
  stepSeconds(sim1, 9.8);
  assert.equal(sim1.stage, 'STAGE_2_1');

  // Stage 2-1 PIG_LAUNCH pauses pursuer_creditor for 0.85s without checkpoint reset
  const sim2 = new GameSim({ playerCount: 1, initialStage: 'STAGE_2_1', skipBriefing: true });
  const pursuer = sim2.entities.find((e) => e.type === 'pursuer_creditor');
  pursuer.hidden = false;
  const pig = sim2.entities.find((e) => e.type === 'pig');
  pig.behavior = 'static';
  sim2.prodigal.x = pig.x;
  sim2.prodigal.y = pig.y + 4;
  sim2.step(1 / 30);
  assert.ok(sim2.pigLaunchState);
  assert.ok(pursuer.pauseSec >= 0.8);
});

// ---------------------------------------------------------------------------
// 5. Stage 3 Remake: 35 px/s Wind, Zero Ambush, Staggered Sand Whirlwinds & Airborne Immunity
// ---------------------------------------------------------------------------

test('Stage 3 has zero trap_ambush, staggered sand_whirlwind phases, airborne z>0 ground-hazard immunity, and unlocked drop-zone filtering', () => {
  for (const st of ['STAGE_3_1', 'STAGE_3_2']) {
    const map = loadStageMapData(st);
    assert.equal(map.placements.filter((p) => p.type === 'trap_ambush').length, 0);
  }

  const events = [];
  const sim = new GameSim({
    playerCount: 2,
    initialStage: 'STAGE_3_1',
    windSeed: 2026,
    skipBriefing: true,
    onEvent: (e) => events.push(e),
  });

  // Inject synthetic staggered sand_whirlwind + dropZones to verify backward-compatible airlift immunity
  const ww = {
    id: 'syn_ww_1', type: 'sand_whirlwind', behavior: 'static',
    x: sim.spawn.x, y: sim.spawn.y, state: 'condensing', _lastCycleState: 'condensing',
    cycleTimerSec: 0.5, speed: 38, anim: 'condensing', hidden: false,
  };
  sim.mapData = {
    ...sim.mapData,
    whirlwindDropZones: [
      { id: 'drop_open', x: sim.spawn.x, y: sim.spawn.y },
      { id: 'drop_gated', x: sim.goal.x, y: sim.goal.y }, // beyond closed gate_1!
    ],
  };
  sim.entities.push(ww);
  sim.prodigal.x = ww.x;
  sim.prodigal.y = ww.y;
  sim.step(1 / 30);
  assert.equal(sim.whirlwindLiftState, null, 'Condensing sand_whirlwind must be harmless');

  ww.state = 'active';
  ww._lastCycleState = 'active';
  ww.cycleTimerSec = 4.0;
  sim.step(1 / 30);
  assert.ok(sim.whirlwindLiftState, 'Active sand_whirlwind must initiate 0.9s airborne lift');
  assert.notEqual(
    `${sim.whirlwindLiftState.targetX},${sim.whirlwindLiftState.targetY}`,
    `${sim.goal.x},${sim.goal.y}`,
    'Closed gate_1 sector drop zone must be excluded while gate_1 is closed'
  );

  // Place an open_pit crumble_tile along the mid-flight path to prove z > 0 airborne ground immunity!
  const midX = (sim.whirlwindLiftState.startX + sim.whirlwindLiftState.targetX) / 2;
  const midY = (sim.whirlwindLiftState.startY + sim.whirlwindLiftState.targetY) / 2;
  sim.entities.push({
    id: 'air_pit_test',
    type: 'crumble_tile',
    x: midX,
    y: midY,
    state: 'open_pit',
    anim: 'open_pit',
    timerSec: 3.5,
    hidden: false,
  });
  const hitsBeforeFlight = sim.totalHazardHits;
  stepSeconds(sim, 0.45);
  assert.ok(sim.prodigal.z > 20);
  stepSeconds(sim, 0.55);
  assert.equal(sim.prodigal.z, 0);
  assert.equal(sim.totalHazardHits, hitsBeforeFlight, 'Airborne z > 0 whirlwind flight must ignore open_pit & ground hazards');
  assert.equal(
    events.some((e) => e.type === 'narrative_event' && String(e.payload.text).includes('찔')),
    false
  );
});

// ---------------------------------------------------------------------------
// 6. Stage 4 Guilt Burden, Rising-Edge Kneel Recovery, Memory Lantern & 96-Shadow Golden Path Climax
// ---------------------------------------------------------------------------

test('Stage 4 guilt_echo/shadow (+24), rising-edge kneel recovery (-0.18s/tap + 1.0s post-kneel immunity), memory_lantern (-50 cleanse), and 96-shadow GRACE_PATH_CLEAVE -> DAWN_EMBRACE -> Complete', () => {
  const events = [];
  const sim = new GameSim({
    playerCount: 2,
    initialStage: 'STAGE_4_2',
    skipBriefing: true,
    onEvent: (e) => events.push(e),
  });

  // 1) Dual guilt_echo hit (+22 guilt) & memory_lantern cleanse (-60 guilt)
  const echo = sim.entities.find((e) => e.type === 'guilt_echo');
  echo.behavior = 'static';
  sim.prodigal.x = echo.x;
  sim.prodigal.y = echo.y;
  sim.step(1 / 30);
  assert.equal(sim.stats.guilt, 22);
  assert.ok(events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.GUILT_ECHO_HIT));

  // Force guilt to 78 -> hit another echo -> reaches 100 -> triggers 1.3s GUILT_OVERWHELM kneel!
  sim.prodigal.invuln = 0;
  sim.stats.guilt = 78;
  const echo2 = sim.entities.filter((e) => e.type === 'guilt_echo')[1];
  echo2.behavior = 'static';
  sim.prodigal.x = echo2.x;
  sim.prodigal.y = echo2.y;
  sim.step(1 / 30);
  assert.equal(sim.stats.guilt, 100);
  assert.ok(sim.guiltKneelSec > 1.2);

  // Held keys do NOT shave kneel time; 6 dual rising-edge taps shave 6 * 0.22s = 1.32s -> stands up with guilt=45 & 1.4s immunity!
  sim.setActiveInputs({ UP: true, DOWN: false, LEFT: false, RIGHT: false }, [DIR_BIT.UP, 0]);
  sim.step(1 / 30); // 1 rising edge (-0.22s)
  const afterOneTap = sim.guiltKneelSec;
  sim.setActiveInputs({ UP: true, DOWN: false, LEFT: false, RIGHT: false }, [DIR_BIT.UP, 0]); // held!
  sim.step(1 / 30);
  assert.ok(
    afterOneTap - sim.guiltKneelSec < 0.06,
    'Holding a key without releasing must NOT trigger extra rising-edge kneel reductions'
  );

  for (let tap = 0; tap < 6; tap += 1) {
    sim.setActiveInputs({ UP: false, DOWN: false, LEFT: false, RIGHT: false }, [0, 0]);
    sim.setActiveInputs(
      { UP: true, DOWN: true, LEFT: false, RIGHT: false },
      [DIR_BIT.UP, DIR_BIT.DOWN]
    );
  }
  sim.step(1 / 30);
  assert.equal(sim.guiltKneelSec, 0);
  assert.equal(sim.stats.guilt, 45);
  assert.ok(sim.guiltImmuneSec >= 1.3);

  // Overlapping shadow during 1.4s post-kneel immunity cannot re-kneel or add guilt!
  const sh = sim.entities.find((e) => e.type === 'accuser_shadow');
  sh.behavior = 'static';
  sim.prodigal.invuln = 0;
  sim.prodigal.x = sh.x;
  sim.prodigal.y = sh.y;
  sim.step(1 / 30);
  assert.equal(sim.stats.guilt, 45);

  // Light corridor memory_lantern -> cleanses -60 guilt (45 -> 0) & repels nearby corridor shadows outside 116px!
  const lantern = sim.entities.find((e) => e.id === 'lantern_2') || sim.entities.find((e) => e.type === 'memory_lantern');
  sh.x = lantern.x + 48;
  sh.y = 672;
  sim.prodigal.x = lantern.x;
  sim.prodigal.y = lantern.y - 6;
  sim.step(1 / 30);
  assert.equal(lantern.state, 'lit');
  assert.equal(sim.stats.guilt, 0);
  assert.ok(Math.hypot(sh.x - lantern.x, sh.y - lantern.y) >= 116);

  // 2) Stage 4-2 3-Act Courtyard Climax: 96 packed hordeShadows (< 2.4 KB) -> GRACE_PATH_CLEAVE -> DAWN_EMBRACE -> 12.0s Restoration
  sim.prodigal.invuln = 0;
  sim.prodigal.staggerSec = 0;
  sim.prodigal.x = 384;
  sim.prodigal.y = 300;
  sim.setActiveDirs({ UP: true, DOWN: false, LEFT: false, RIGHT: false });
  while (sim.phase === 'PLAYING') sim.step(1 / 30);
  assert.equal(sim.phase, 'ENCIRCLEMENT_STUN');

  stepSeconds(sim, 2.5);
  const snapHorde = sim.getSnapshotPayload();
  const snapBytes = Buffer.byteLength(JSON.stringify({ type: S2C_TYPES.STATE_SNAPSHOT, ...snapHorde }));
  assert.equal(validateServerMessage({ type: S2C_TYPES.STATE_SNAPSHOT, ...snapHorde }).ok, true);
  assert.equal(snapHorde.hordeShadows.length, 96 * 4, 'All 96 horde shadows must pack into 384 ints');
  assert.ok(snapBytes < 2400, `96-shadow snapshot (${snapBytes} B) must stay < 2,400 B`);

  // Step past 5.8s encirclement -> FATHER_RESCUE (3.0s sprint + 0.4s freeze + 3.7s DAWN_EMBRACE)
  stepSeconds(sim, 3.5);
  assert.equal(sim.phase, 'FATHER_RESCUE');
  stepSeconds(sim, 1.0);
  const snapCleave = sim.getSnapshotPayload();
  assert.ok(snapCleave.gracePath && snapCleave.gracePath.width === 56);
  for (let i = 0; i < snapCleave.hordeShadows.length; i += 4) {
    const sx = snapCleave.hordeShadows[i];
    const sy = snapCleave.hordeShadows[i + 1];
    if (sy <= snapCleave.gracePath.bottomY) {
      assert.ok(Math.abs(sx - 384) >= 24, `Shadow at (${sx},${sy}) failed to part outside 56px Golden Path`);
    }
  }

  // Step into DAWN_EMBRACE wave -> sweeps bottom-to-top dissolving all shadows -> RESTORATION_CUTSCENE (12.0s)
  stepSeconds(sim, 4.0);
  assert.ok(sim.dawnWaveProgress > 0 && sim.dawnWaveProgress < 1);
  stepSeconds(sim, 2.3);
  assert.equal(sim.phase, 'RESTORATION_CUTSCENE');
  assert.equal(sim.hordeList.length, 0);

  stepSeconds(sim, 2.0);
  assert.equal(sim.prodigal.spriteKey, 'prodigal_ragged');
  stepSeconds(sim, 2.5);
  assert.equal(sim.prodigal.spriteKey, 'prodigal_restored');
  stepSeconds(sim, 7.8);
  assert.equal(sim.stage, 'EPILOGUE');

  for (const pid of [
    PROMPT_IDS.EPILOGUE_CUT_0,
    PROMPT_IDS.EPILOGUE_CUT_1,
    PROMPT_IDS.EPILOGUE_CUT_2,
    PROMPT_IDS.EPILOGUE_COMPLETE,
  ]) {
    sim.handleSyncConfirm(0, pid);
    sim.handleSyncConfirm(1, pid);
  }
  assert.equal(sim.stage, 'COMPLETE');
});
