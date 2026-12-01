// tests/stage-mechanics.test.mjs
// v4.1 Authoritative Gimmick Physics, 48x48 Topology Proof & Dramatic Self-Collapse Climax Suite:
// - 37-sprite manifest parity (34 ENTITY_HITBOXES + 3 prodigal_*, zero memory_lantern, prodigal_ragged Row 4 kneel)
// - All 8 48x48 maps: Grid-BFS >=1,100px (>=9,600px total), 4-dir balance, ZERO bypass around closed gate_door AND timed_gate,
//   4px pixel-reachability of EVERY interactive entity, varied chapter-appropriate gimmicks, zero memory_lantern,
//   Stage 1-2 >=6 funnel stations, Stage 2 0 main-path carobs + 48px pursuer-blockade loop proof + pig guards <= 96px,
//   Stage 3 >=80 dual-wall cacti (0 isolated) + 0 trap_ambush + >=3 whirlwindDropZones
// - Pure PLAYING activePlayTimeMs & R4 conditional hint footsteps (noProgressSec < 12 -> >= 12 on stall -> resets on progress)
// - R2 Stage 1 luxury addictionStacks, 1.28x boost, delayed BILL_BOMB, leech speed scaling, S1-2 pre-Throne wealth < 0
// - R3 Stage 2 4.5/s hunger drain, 74 px/s pursuer in 1.7s, mercy ONLY at stageRetries >= 2 (disabled >= 3)
// - R3 Stage 3 55 px/s wind (~20% sheltered), 0.8s cactus thorn stun + 3-hit repeat THORN_STUN pushback (76px), airborne immunity
// - R1/R5 Stage 4 zero memory_lantern, SELF_COLLAPSE pre-swarm beat -> ENCIRCLEMENT_STUN (96 shadows / 384 ints) -> FATHER_RESCUE (56px) -> DAWN_EMBRACE -> COMPLETE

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
  MAP_REQUIREMENTS_V4,
  MAP_TILE_HEIGHT,
  MAP_TILE_WIDTH,
  OBJECTIVE_HINT_STALL_SEC,
  PHYSICS,
  PLAYER_HITBOX,
  PROMPT_IDS,
  SHADOW_GUILT_TAGS,
  STAGE_CONFIG,
  TILE_SIZE,
  WIND_VECTORS_8,
  aabbOverlap,
  calculateStage1BillBomb,
  calculateStage1DebtDrain,
  getWorldAABB,
} from '../shared/constants.mjs';

import { S2C_TYPES, validateServerMessage } from '../shared/protocol.mjs';
import { GameSim, loadStageMapData } from '../server/game-sim.mjs';
import { runTileGridBfs as run2x2CorridorBfs } from '../scripts/map-proofs.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function stepSeconds(sim, seconds, dt = 1 / 30) {
  const ticks = Math.round(seconds / dt);
  for (let i = 0; i < ticks; i += 1) {
    sim.step(dt);
  }
}

// ---------------------------------------------------------------------------
// 1. 37-Sprite Manifest Parity, 8-Map Grid-BFS, Closed Gate/Timed-Gate Choke & v4.1 Gimmicks
// ---------------------------------------------------------------------------

test('37-sprite manifest matches v4.1 hitboxes (0 memory_lantern, Row 4 kneel) and all 8 48x48 maps pass Grid-BFS, gate chokes, 4px reachability, and chapter gimmicks', () => {
  const manifestPath = path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'sprites-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.version, 3);
  assert.equal(Object.keys(manifest.sprites).length, 37);
  assert.equal('memory_lantern' in manifest.sprites, false, 'memory_lantern must be removed from sprites-manifest.json');
  assert.deepEqual(manifest.sprites.prodigal_rich.hitbox, PLAYER_HITBOX);
  assert.deepEqual(manifest.sprites.prodigal_ragged.hitbox, PLAYER_HITBOX);
  assert.equal(manifest.sprites.prodigal_ragged.rows, 5, 'prodigal_ragged must have 5 rows including Row 4 kneel');
  assert.equal(manifest.sprites.prodigal_ragged.animations?.kneel?.row, 4, 'prodigal_ragged must define Row 4 kneel pose');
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

    // 3) 2x2 Corridor Waypoint-chain Grid-BFS >= 1,100px & >= 15% per direction
    const dirCounts = { UP: 0, DOWN: 0, LEFT: 0, RIGHT: 0 };
    let stageSteps = 0;
    for (let i = 0; i < map.waypoints.length - 1; i += 1) {
      const seg = run2x2CorridorBfs(map.layers.collision, map.waypoints[i], map.waypoints[i + 1], [], false);
      assert.ok(seg && seg.length > 1, `${stageId} waypoint segment ${i}->${i + 1} unreachable`);
      for (let s = 0; s < seg.length - 1; s += 1) {
        const [x0, y0] = seg[s];
        const [x1, y1] = seg[s + 1];
        const dir = y1 < y0 ? 'UP' : y1 > y0 ? 'DOWN' : x1 < x0 ? 'LEFT' : 'RIGHT';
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

    // R1: Zero memory_lantern across all 8 maps
    assert.equal(
      map.placements.filter((p) => p.type === 'memory_lantern').length,
      0,
      `${stageId} must have zero memory_lantern placements`
    );

    // R4: Chapter-appropriate varied terrain gimmicks
    const zones = map.zones || [];
    const hasPlacement = (type) => map.placements.some((p) => p.type === type);
    const hasZoneKind = (kind) => zones.some((z) => z.kind === kind);

    if (stageId.startsWith('STAGE_1')) {
      assert.ok(hasZoneKind('slippery_zone'), `${stageId} must include slippery_zone`);
      assert.ok(hasPlacement('bouncer_guard'), `${stageId} must include bouncer_guard`);
      assert.ok(hasPlacement('hay_shelter'), `${stageId} must include hay_shelter`);
      assert.ok(hasPlacement('rolling_barrel'), `${stageId} must include rolling_barrel`);
      assert.ok(hasPlacement('crumble_tile'), `${stageId} must include crumble_tile`);
      assert.ok(hasPlacement('timed_switch') && hasPlacement('timed_gate'), `${stageId} must include timed_switch -> timed_gate`);
      if (stageId === 'STAGE_1_2') {
        const funnelCount = map.placements.filter((p) => p.funnel === true).length;
        assert.ok(funnelCount >= 6, `STAGE_1_2 must have >= 6 funnel: true banquet stations, found ${funnelCount}`);
      }
    } else if (stageId.startsWith('STAGE_2')) {
      assert.ok(hasZoneKind('slippery_zone'), `${stageId} must include slippery_zone`);
      assert.ok(hasZoneKind('current_stream'), `${stageId} must include current_stream`);
      assert.ok(
        map.placements.some((p) => p.type === 'creditor' && p.hasVisionCone === true),
        `${stageId} must include torch creditor with hasVisionCone === true`
      );
      assert.ok(hasPlacement('hay_shelter'), `${stageId} must include hay_shelter`);
      assert.ok(hasPlacement('crumble_tile'), `${stageId} must include crumble_tile`);
      const pursuer = map.placements.find((p) => p.type === 'pursuer_creditor');
      assert.ok(pursuer, `${stageId} must include pursuer_creditor`);
      assert.equal(pursuer.speed, undefined, `${stageId} pursuer_creditor must not override SSOT speed`);
      assert.equal(pursuer.spawnDelaySec, undefined, `${stageId} pursuer_creditor must not override SSOT spawnDelaySec`);
    } else if (stageId.startsWith('STAGE_3')) {
      assert.equal(
        map.placements.filter((p) => p.type === 'trap_ambush').length,
        0,
        `${stageId} must contain zero trap_ambush`
      );
      const cacti = map.placements.filter((p) => p.type === 'cactus');
      assert.ok(cacti.length >= 80, `${stageId} must have >= 80 dense canyon-wall cacti, found ${cacti.length}`);
      for (const c of cacti) {
        const hasNeighbor = cacti.some((o) => o !== c && Math.hypot(c.x - o.x, c.y - o.y) <= 24);
        assert.equal(hasNeighbor, true, `${stageId} isolated single-cactus dot at ${c.id} (${c.x},${c.y})`);
      }
      assert.ok(hasZoneKind('current_stream'), `${stageId} must include current_stream`);
      assert.ok(hasPlacement('rolling_barrel'), `${stageId} must include rolling_barrel`);
      assert.ok(hasPlacement('crumble_tile'), `${stageId} must include crumble_tile`);
      assert.ok(hasPlacement('timed_switch') && hasPlacement('timed_gate'), `${stageId} must include timed_switch -> timed_gate`);
      assert.ok(
        map.placements.filter((p) => p.type === 'sand_whirlwind').length >= 2,
        `${stageId} must include >= 2 sand_whirlwind`
      );
      assert.ok(
        (map.whirlwindDropZones || []).length >= 3,
        `${stageId} must include >= 3 whirlwindDropZones`
      );
    } else if (stageId.startsWith('STAGE_4')) {
      assert.ok(hasPlacement('guilt_echo'), `${stageId} must include guilt_echo`);
      assert.ok(hasPlacement('accuser_shadow'), `${stageId} must include accuser_shadow`);
      assert.ok(hasPlacement('crumble_tile'), `${stageId} must include crumble_tile`);
      assert.ok(hasPlacement('timed_switch') && hasPlacement('timed_gate'), `${stageId} must include timed_switch -> timed_gate`);
    }
  }

  assert.ok(totalPathPx >= 9600, `Total 8-stage Grid-BFS (${totalPathPx}px) must be >= 9,600px`);
  for (const dir of DIRS) {
    assert.ok(grandDirCounts[dir] / grandSteps >= 0.15, `Overall ${dir} share < 15%`);
  }
});

// ---------------------------------------------------------------------------
// 2. Stage 2 Loop Pigpens (0 Main-Path Carobs, Pig Guard <= 96px), 48px Blockade & Mercy >= 2
// ---------------------------------------------------------------------------

test('Stage 2-1 & 2-2 place carobs ONLY in 2-entrance pigpen loops (0 main-path, pig <= 96px), pass 48px blockade proof, and apply mercy ONLY at stageRetries >= 2', () => {
  for (const st of ['STAGE_2_1', 'STAGE_2_2']) {
    const map = loadStageMapData(st);
    const w = map.width;
    const h = map.height;
    const col = map.layers.collision;
    const carobs = map.placements.filter((p) => p.type === 'carob_pod');
    const pigs = map.placements.filter((p) => p.type === 'pig');
    assert.ok(carobs.length >= 10 && carobs.length <= 12, `${st} must place 10..12 carob_pod pickups`);
    const gx = Math.floor(map.goal.x / 16);
    const gy = Math.floor(map.goal.y / 16);

    // R3: Compute main shortest trace across waypoints; assert ZERO carob_pods within 48px of main highway
    const mainTrace = [];
    for (let i = 0; i < map.waypoints.length - 1; i += 1) {
      const seg = run2x2CorridorBfs(col, map.waypoints[i], map.waypoints[i + 1], [], false);
      assert.ok(seg && seg.length > 0, `${st} main waypoint leg ${i}->${i + 1} must be walkable`);
      mainTrace.push(...seg);
    }
    let mainPathCarobs = 0;
    for (const c of carobs) {
      let minRoadDist = Infinity;
      for (const [tx, ty] of mainTrace) {
        const d = Math.hypot(tx * TILE_SIZE - c.x, ty * TILE_SIZE - c.y);
        if (d < minRoadDist) minRoadDist = d;
      }
      if (minRoadDist <= 48) mainPathCarobs += 1;
      assert.ok(
        minRoadDist > 48,
        `${st} ${c.id} (${c.x},${c.y}) is ${minRoadDist.toFixed(1)}px (<= 48px) from main road!`
      );

      // Every carob_pod inside a pigpen loop must be guarded by a pig within <= 96px
      let minPigDist = Infinity;
      for (const pig of pigs) {
        let d;
        if (pig.behavior === 'patrol_x') {
          const dx = Math.max(pig.minX - c.x, 0, c.x - pig.maxX);
          d = Math.hypot(dx, c.y - pig.y);
        } else if (pig.behavior === 'patrol_y') {
          const dy = Math.max(pig.minY - c.y, 0, c.y - pig.maxY);
          d = Math.hypot(c.x - pig.x, dy);
        } else {
          d = Math.hypot(c.x - pig.x, c.y - pig.y);
        }
        if (d < minPigDist) minPigDist = d;
      }
      assert.ok(
        minPigDist <= 96,
        `${st} ${c.id} has no guarding pig within <= 96px (nearest ${minPigDist.toFixed(1)}px)`
      );
    }
    assert.equal(mainPathCarobs, MAP_REQUIREMENTS_V4.STAGE2_MAIN_PATH_CAROBS);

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

  // R3 Stage 2 pursuit & retry mercy: attempt 0 & retry 1 keep full 74 px/s pursuer + 4.5/s drain; mercy ONLY at >= 2 retries; >= 3 disables pursuer
  const mercySim = new GameSim({ playerCount: 2, initialStage: 'STAGE_2_1', skipBriefing: true });
  const pur = mercySim.entities.find((e) => e.type === 'pursuer_creditor');
  assert.equal(pur.hidden, true);
  stepSeconds(mercySim, 1.8); // > PURSUER_SPAWN_DELAY_SEC (1.7s)
  assert.equal(pur.hidden, false, 'pursuer_creditor must spawn promptly within 1.7s on attempt 0');
  assert.equal(pur.speed, STAGE_CONFIG.STAGE_2.PURSUER_SPEED, 'pursuer speed must be 74 px/s on attempt 0');
  assert.ok(
    Math.abs(mercySim.stats.hunger - (100 - STAGE_CONFIG.STAGE_2.HUNGER_DRAIN_PER_SEC * 1.8)) <= 0.6,
    `Expected ~4.5/s hunger drain on attempt 0, got hunger=${mercySim.stats.hunger}`
  );

  // Retry 1 (< MERCY_START_RETRY = 2): refills hunger & respawns carobs, but NO drain/speed mercy yet!
  const c0 = mercySim.entities.find((e) => e.type === 'carob_pod');
  c0.hidden = true;
  c0.respawnTimer = 4.0;
  mercySim.stats.hunger = 5;
  mercySim.resetToCheckpoint('starved');
  assert.equal(mercySim.stageRetries, 1);
  assert.equal(mercySim.stats.hunger, 100);
  assert.equal(c0.hidden, false);
  assert.equal(pur.speed, STAGE_CONFIG.STAGE_2.PURSUER_SPEED, 'Retry 1 (< 2) must NOT nerf pursuer speed');
  stepSeconds(mercySim, 1.0);
  assert.ok(
    Math.abs(mercySim.stats.hunger - (100 - STAGE_CONFIG.STAGE_2.HUNGER_DRAIN_PER_SEC)) <= 0.4,
    `Retry 1 (< 2) must keep full 4.5/s hunger drain, got hunger=${mercySim.stats.hunger}`
  );

  // Retry 2 (>= MERCY_START_RETRY): mercy gently reduces drain & pursuer speed while keeping pursuer active
  mercySim.resetToCheckpoint('caught');
  assert.equal(mercySim.stageRetries, 2);
  assert.ok(pur.speed < STAGE_CONFIG.STAGE_2.PURSUER_SPEED, 'Retry 2 must begin reducing pursuer speed');
  assert.equal(Boolean(pur.mercyDisabled), false, 'Pursuer must stay active at retry 2');
  const hBeforeMercy = mercySim.stats.hunger;
  stepSeconds(mercySim, 1.0);
  const mercyDrain = hBeforeMercy - mercySim.stats.hunger;
  assert.ok(
    mercyDrain < STAGE_CONFIG.STAGE_2.HUNGER_DRAIN_PER_SEC - 0.2,
    `Retry 2 must reduce hunger drain below 4.5/s, drained ${mercyDrain}`
  );

  // Retry 3 (>= MERCY_DISABLE_PURSUER_RETRIES): pursuer disabled
  mercySim.resetToCheckpoint('caught');
  assert.equal(mercySim.stageRetries, 3);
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

  // 7) R4 Conditional Hint Footsteps Stall Tracker (noProgressSec < 12 -> >= 12 -> resets on progress)
  const stallSim = new GameSim({ playerCount: 1, initialStage: 'STAGE_1_1', skipBriefing: true });
  stallSim.entities = stallSim.entities.filter(
    (e) => e.type === 'switch_plate' || e.type === 'gate_door' || e.type === 'timed_switch' || e.type === 'timed_gate'
  );
  assert.equal(stallSim.getSnapshotPayload().stats.noProgressSec, 0);
  stepSeconds(stallSim, 11.5);
  const preStallSnap = stallSim.getSnapshotPayload();
  assert.ok(
    preStallSnap.stats.noProgressSec >= 11 && preStallSnap.stats.noProgressSec < OBJECTIVE_HINT_STALL_SEC,
    `At 11.5s stall, noProgressSec (${preStallSnap.stats.noProgressSec}) must remain < ${OBJECTIVE_HINT_STALL_SEC}`
  );
  stepSeconds(stallSim, 1.0); // 12.5s total stall
  const stalledSnap = stallSim.getSnapshotPayload();
  assert.ok(
    stalledSnap.stats.noProgressSec >= OBJECTIVE_HINT_STALL_SEC,
    `At 12.5s stall, noProgressSec (${stalledSnap.stats.noProgressSec}) must reach >= ${OBJECTIVE_HINT_STALL_SEC}`
  );

  // Move meaningfully toward active waypoint -> resets noProgressSec < 12
  const wp = stallSim.computeActiveWaypoint();
  assert.ok(wp, 'STAGE_1_1 must expose an active objective waypoint');
  const dx = wp.x - stallSim.prodigal.x;
  const dy = wp.y - stallSim.prodigal.y;
  stallSim.setActiveDirs({
    UP: dy < -4,
    DOWN: dy > 4,
    LEFT: dx < -4,
    RIGHT: dx > 4,
  });
  stepSeconds(stallSim, 0.6);
  const recoveredSnap = stallSim.getSnapshotPayload();
  assert.ok(
    recoveredSnap.stats.noProgressSec < OBJECTIVE_HINT_STALL_SEC,
    `Moving toward waypoint must reset noProgressSec < 12, got ${recoveredSnap.stats.noProgressSec}`
  );
});

// ---------------------------------------------------------------------------
// 4. Stage 1 Golden Bait/Addiction/Bill-Bombs/Pre-Throne Debt & Stage 2 Pursuer Pause
// ---------------------------------------------------------------------------

test('Stage 1 addictionStacks, 1.28x boost, delayed BILL_BOMB, leech scaling, S1-2 pre-Throne wealth < 0, and Stage 2 1.2s PIG_LAUNCH pause', () => {
  // R2: Luxury pickup -> LUXURY_PICKUP FX, addictionStacks, 1.28x boost, leech speed scaling, delayed BILL_BOMB
  const baitEvents = [];
  const s1Sim = new GameSim({
    playerCount: 1,
    initialStage: 'STAGE_1_1',
    skipBriefing: true,
    onEvent: (e) => baitEvents.push(e),
  });
  const chest = s1Sim.entities.find((e) => e.type === 'luxury_chest');
  const leech = s1Sim.entities.find((e) => e.type === 'false_friend');
  assert.ok(chest, 'STAGE_1_1 must contain luxury_chest');
  assert.ok(leech, 'STAGE_1_1 must contain false_friend');
  const wealthBefore = s1Sim.stats.wealth;

  // Opaque-box false_friend chase speed comparison: 0 addictionStacks vs >= 1 addictionStacks on open corridor
  const leechSim = new GameSim({ playerCount: 1, initialStage: 'STAGE_1_1', skipBriefing: true });
  leechSim.mapData = {
    ...leechSim.mapData,
    zones: [],
    layers: { ...leechSim.mapData.layers, collision: new Array(48 * 48).fill(0) },
  };
  const probeChest = leechSim.entities.find((e) => e.type === 'luxury_chest');
  const probeLeech = leechSim.entities.find((e) => e.type === 'false_friend');
  assert.ok(probeChest && probeLeech);
  leechSim.entities = [probeChest, probeLeech];
  probeChest.x = 600;
  probeChest.y = 600;
  probeLeech.behavior = 'leech_chase';
  probeLeech.leechCooldownSec = 0;
  probeLeech.x = 200;
  probeLeech.y = 200;
  leechSim.prodigal.invuln = 0;
  leechSim.prodigal.x = 300; // within LEECH_AGGRO_RADIUS (125px)
  leechSim.prodigal.y = 200;
  leechSim.setActiveDirs({ UP: false, DOWN: false, LEFT: false, RIGHT: false });
  stepSeconds(leechSim, 0.5);
  const leechDistStacks0 = probeLeech.x - 200;
  assert.ok(leechDistStacks0 > 15, `Baseline false_friend must chase inside aggro radius, moved ${leechDistStacks0.toFixed(1)}px`);

  // Pick up luxury_chest in probe sim -> addictionStacks >= 1 -> measure faster chase over 0.5s
  leechSim.prodigal.x = probeChest.x;
  leechSim.prodigal.y = probeChest.y;
  leechSim.step(1 / 30);
  const probeStacks = leechSim.getSnapshotPayload().stats.addictionStacks;
  assert.ok(probeStacks >= 1, 'Picking up luxury_chest in leech probe must add addictionStacks');
  probeLeech.leechCooldownSec = 0;
  probeLeech.x = 200;
  probeLeech.y = 200;
  leechSim.prodigal.invuln = 0;
  leechSim.prodigal.x = 300;
  leechSim.prodigal.y = 200;
  stepSeconds(leechSim, 0.5);
  const leechDistStacked = probeLeech.x - 200;
  const expectedBonusDist = STAGE_CONFIG.STAGE_1.LEECH_SPEED_PER_STACK * probeStacks * 0.5;
  assert.ok(
    leechDistStacked > leechDistStacks0 && leechDistStacked - leechDistStacks0 >= expectedBonusDist - 2,
    `Stacked false_friend chase (${leechDistStacked.toFixed(1)}px) must exceed baseline (${leechDistStacks0.toFixed(1)}px) by >= ${(expectedBonusDist - 2).toFixed(1)}px`
  );

  s1Sim.prodigal.invuln = 0;
  s1Sim.prodigal.x = chest.x;
  s1Sim.prodigal.y = chest.y;
  s1Sim.step(1 / 30);

  const snapAfterBait = s1Sim.getSnapshotPayload();
  assert.equal(validateServerMessage({ type: S2C_TYPES.STATE_SNAPSHOT, ...snapAfterBait }).ok, true);
  assert.ok(
    baitEvents.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.LUXURY_PICKUP),
    'Picking up luxury_chest must emit FX_EVENTS.LUXURY_PICKUP'
  );
  assert.ok(snapAfterBait.stats.addictionStacks >= 1, 'addictionStacks must increment on luxury pickup');
  assert.ok(
    Number.isInteger(snapAfterBait.stats.pendingBillBombs) && snapAfterBait.stats.pendingBillBombs >= 1,
    `pendingBillBombs must be integer >= 1, got ${snapAfterBait.stats.pendingBillBombs}`
  );

  // Measure speed boost during LUXURY_SPEED_BOOST_SEC on open spawn corridor
  s1Sim.prodigal.x = s1Sim.spawn.x;
  s1Sim.prodigal.y = s1Sim.spawn.y;
  s1Sim.setActiveDirs({ UP: false, DOWN: false, LEFT: false, RIGHT: true });
  const x0 = s1Sim.prodigal.x;
  stepSeconds(s1Sim, 0.25);
  const boostedDist = s1Sim.prodigal.x - x0;
  const expectedBoosted = PHYSICS.BASE_SPEED * STAGE_CONFIG.STAGE_1.LUXURY_SPEED_MULT * 0.25;
  assert.ok(
    boostedDist >= PHYSICS.BASE_SPEED * 0.25 + 2 && boostedDist <= expectedBoosted + 6,
    `Expected boosted travel ~${expectedBoosted.toFixed(1)}px, got ${boostedDist.toFixed(1)}px`
  );

  // Wait past BILL_BOMB_DELAY_SEC (2.2s) -> BILL_BOMB detonates and deducts calculateStage1BillBomb(stacks)
  stepSeconds(s1Sim, STAGE_CONFIG.STAGE_1.BILL_BOMB_DELAY_SEC + 0.05);
  assert.ok(
    baitEvents.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.BILL_BOMB),
    'Delayed bill bomb must emit FX_EVENTS.BILL_BOMB'
  );
  assert.ok(
    s1Sim.stats.wealth <= wealthBefore - calculateStage1BillBomb(snapAfterBait.stats.addictionStacks),
    'BILL_BOMB must deduct at least calculateStage1BillBomb(addictionStacks) from wealth'
  );
  assert.equal(s1Sim.getSnapshotPayload().stats.pendingBillBombs, 0);

  // R2: STAGE_1_2 unavoidable banquet funnel guarantees wealth < 0 BEFORE Throne BANKRUPTCY_CLIMAX
  const events = [];
  const sim1 = new GameSim({
    playerCount: 2,
    teamName: '은혜2',
    initialStage: 'STAGE_1_2',
    skipBriefing: true,
    onEvent: (e) => events.push(e),
  });
  const funnels = sim1.entities.filter((e) => e.funnel === true);
  assert.ok(funnels.length >= 6, 'STAGE_1_2 must load >= 6 funnel stations');
  for (const st of funnels) {
    sim1.prodigal.invuln = 0;
    sim1.prodigal.staggerSec = 0;
    sim1.prodigal.x = st.x;
    sim1.prodigal.y = st.y;
    sim1.step(1 / 30);
    stepSeconds(sim1, STAGE_CONFIG.STAGE_1.BILL_BOMB_DELAY_SEC + 0.15);
  }
  assert.equal(sim1.phase, 'PLAYING', 'Player must still be in PLAYING before reaching Throne');
  assert.ok(
    sim1.stats.wealth < 0,
    `STAGE_1_2 unavoidable banquet funnel must put wealth < 0 before Throne, got ${sim1.stats.wealth}`
  );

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

  // Stage 2-1 PIG_LAUNCH pauses pursuer_creditor for 1.2s without checkpoint reset
  const sim2 = new GameSim({ playerCount: 1, initialStage: 'STAGE_2_1', skipBriefing: true });
  const pursuer = sim2.entities.find((e) => e.type === 'pursuer_creditor');
  pursuer.hidden = false;
  const pig = sim2.entities.find((e) => e.type === 'pig');
  pig.behavior = 'static';
  sim2.prodigal.x = pig.x;
  sim2.prodigal.y = pig.y + 4;
  sim2.step(1 / 30);
  assert.ok(sim2.pigLaunchState);
  assert.ok(pursuer.pauseSec >= 1.1, `Expected >= 1.1s pursuer pause on PIG_LAUNCH, got ${pursuer.pauseSec}`);
});

// ---------------------------------------------------------------------------
// 5. Stage 3 Overhaul: 55 px/s Wind, 20% Rock Shelter, 0.8s Cactus Thorn Stun + 3-Hit Pushback, Whirlwinds
// ---------------------------------------------------------------------------

test('Stage 3 has zero trap_ambush, 55 px/s wind (~20% sheltered), 0.8s cactus stun + 3-hit THORN_STUN pushback, staggered sand_whirlwinds & airborne immunity', () => {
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

  // R3: Measure 55 px/s unsheltered wind vs ~20% rock wind-shelter displacement
  const windSim = new GameSim({
    playerCount: 1,
    initialStage: 'STAGE_3_1',
    windSeed: 2026,
    skipBriefing: true,
  });
  windSim.entities = [];
  windSim.currentWindIndex = 1; // East (+1, 0)
  const eastWind = WIND_VECTORS_8[1];
  windSim.mapData = {
    ...windSim.mapData,
    zones: [],
    layers: {
      ...windSim.mapData.layers,
      collision: new Array(48 * 48).fill(0),
      props: new Array(48 * 48).fill(0),
    },
  };
  windSim.prodigal.x = 240;
  windSim.prodigal.y = 240;
  windSim.prodigal.invuln = 0;
  assert.equal(windSim.isShelteredFromWind(eastWind), false);
  const openStartX = windSim.prodigal.x;
  stepSeconds(windSim, 1.0);
  const openWindPush = windSim.prodigal.x - openStartX;
  assert.ok(
    openWindPush >= 50 && openWindPush <= 60,
    `Unsheltered Stage 3 wind must push ~${STAGE_CONFIG.STAGE_3.SANDSTORM_PUSH_SPEED} px/s, pushed ${openWindPush.toFixed(1)}px`
  );

  // Place rock windbreak prop upwind (16px west of player) -> ~20% sheltered (~11 px/s)
  const shelteredProps = new Array(48 * 48).fill(0);
  const rockTx = Math.floor((240 - 16) / TILE_SIZE);
  const rockTy = Math.floor(240 / TILE_SIZE);
  shelteredProps[rockTy * 48 + rockTx] = 8;
  windSim.mapData = {
    ...windSim.mapData,
    layers: { ...windSim.mapData.layers, props: shelteredProps },
  };
  windSim.currentWindIndex = 1;
  windSim.windTimerSec = STAGE_CONFIG.STAGE_3.SANDSTORM_PERIOD_SEC;
  windSim.prodigal.x = 240;
  windSim.prodigal.y = 240;
  assert.equal(windSim.isShelteredFromWind(eastWind), true);
  const shelStartX = windSim.prodigal.x;
  stepSeconds(windSim, 1.0);
  const shelWindPush = windSim.prodigal.x - shelStartX;
  assert.ok(
    shelWindPush >= 6 && shelWindPush <= 18,
    `Sheltered wind push must be ~20% (~11 px/s), pushed ${shelWindPush.toFixed(1)}px`
  );

  // R3: Cactus thorn-wall stun (0.8s) + 3-hit repeat THORN_STUN pushback (76px)
  const cactusEvents = [];
  const cacSim = new GameSim({
    playerCount: 1,
    initialStage: 'STAGE_3_1',
    skipBriefing: true,
    onEvent: (e) => cactusEvents.push(e),
  });
  const cac = cacSim.entities.find((e) => e.type === 'cactus');
  assert.ok(cac, 'STAGE_3_1 must have cactus entities');
  cacSim.mapData = {
    ...cacSim.mapData,
    zones: [],
    layers: { ...cacSim.mapData.layers, collision: new Array(48 * 48).fill(0) },
  };
  cacSim.entities = [cac];
  cac.x = 300;
  cac.y = 300;
  // Position prodigal on the activeCheckpoint / spawn side (North of cac) so 36px bounce & 76px checkpoint pushback align
  const hitStartX = cac.x;
  const hitStartY = cac.y - 4;
  cacSim.prodigal.invuln = 0;
  cacSim.prodigal.x = hitStartX;
  cacSim.prodigal.y = hitStartY;
  cacSim.step(1 / 30);
  assert.ok(
    cacSim.prodigal.staggerSec >= 0.72 && cacSim.prodigal.staggerSec <= 0.85,
    `First cactus hit must stagger ~0.8s, got ${cacSim.prodigal.staggerSec}`
  );
  const singleHitPush = Math.hypot(cacSim.prodigal.x - hitStartX, cacSim.prodigal.y - hitStartY);

  // Hit 2 (< CACTUS_REPEAT_HIT_THRESHOLD = 3) -> must emit repeatPushback: false and NOT apply heavy repeat pushback
  cacSim.prodigal.invuln = 0;
  cacSim.prodigal.staggerSec = 0;
  cacSim.prodigal.x = hitStartX;
  cacSim.prodigal.y = hitStartY;
  cacSim.step(1 / 30);
  const secondHitPush = Math.hypot(cacSim.prodigal.x - hitStartX, cacSim.prodigal.y - hitStartY);
  const thornEventsAfterHit2 = cactusEvents.filter(
    (e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.THORN_STUN
  );
  assert.equal(thornEventsAfterHit2.length, 2, 'Hits 1 & 2 must each emit FX_EVENTS.THORN_STUN');
  assert.equal(
    thornEventsAfterHit2[1].payload.repeatPushback,
    false,
    'Hit 2 (< CACTUS_REPEAT_HIT_THRESHOLD) must emit repeatPushback: false'
  );
  assert.ok(
    secondHitPush < STAGE_CONFIG.STAGE_3.CACTUS_REPEAT_PUSHBACK_PX - 12,
    `Hit 2 must use normal bounce (${secondHitPush.toFixed(1)}px), not repeat pushback`
  );

  // Hit 3 (=== CACTUS_REPEAT_HIT_THRESHOLD = 3) within CACTUS_REPEAT_HIT_WINDOW_SEC -> repeatPushback: true & >= 76px pushback
  cacSim.prodigal.invuln = 0;
  cacSim.prodigal.staggerSec = 0;
  cacSim.prodigal.x = hitStartX;
  cacSim.prodigal.y = hitStartY;
  cacSim.step(1 / 30);
  const thirdHitPush = Math.hypot(cacSim.prodigal.x - hitStartX, cacSim.prodigal.y - hitStartY);
  const thornEventsAfterHit3 = cactusEvents.filter(
    (e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.THORN_STUN
  );
  assert.equal(thornEventsAfterHit3.length, 3, 'Hit 3 must emit FX_EVENTS.THORN_STUN');
  assert.equal(
    thornEventsAfterHit3[2].payload.repeatPushback,
    true,
    '3rd repeated cactus hit must emit THORN_STUN with repeatPushback: true'
  );
  assert.ok(
    thirdHitPush >= STAGE_CONFIG.STAGE_3.CACTUS_REPEAT_PUSHBACK_PX - 4 && thirdHitPush > singleHitPush + 20,
    `3rd repeat cactus hit must apply heavy repeat pushback (${thirdHitPush.toFixed(1)}px vs single ${singleHitPush.toFixed(1)}px)`
  );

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
// 6. Stage 4 Guilt Burden, Rising-Edge Kneel Recovery, Zero Lanterns & SELF_COLLAPSE -> 96-Shadow Climax
// ---------------------------------------------------------------------------

test('Stage 4 guilt_echo/shadow (+22), rising-edge kneel (-0.22s/tap + 1.4s immunity), 0 memory_lantern, and SELF_COLLAPSE -> 96-shadow GRACE_PATH_CLEAVE -> DAWN_EMBRACE -> Complete', () => {
  const events = [];
  const sim = new GameSim({
    playerCount: 2,
    initialStage: 'STAGE_4_2',
    skipBriefing: true,
    onEvent: (e) => events.push(e),
  });

  // R1: Zero memory_lantern in Stage 4 entities
  assert.equal(sim.entities.some((e) => e.type === 'memory_lantern'), false, 'Stage 4-2 must have zero memory_lantern');

  // 1) Dual guilt_echo hit (+22 guilt)
  const echo = sim.entities.find((e) => e.type === 'guilt_echo');
  echo.behavior = 'static';
  sim.prodigal.x = echo.x;
  sim.prodigal.y = echo.y;
  sim.step(1 / 30);
  assert.equal(sim.stats.guilt, 22);
  assert.ok(events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.GUILT_ECHO_HIT));

  // Tier-2 boundary (guilt 99 vs 100): 77 + 22 = 99 must NOT force kneel; next echo -> 100 triggers 1.3s GUILT_OVERWHELM kneel!
  sim.prodigal.invuln = 0;
  sim.stats.guilt = 77;
  const echo2 = sim.entities.filter((e) => e.type === 'guilt_echo')[1];
  echo2.behavior = 'static';
  sim.prodigal.x = echo2.x;
  sim.prodigal.y = echo2.y;
  sim.step(1 / 30);
  assert.equal(sim.stats.guilt, 99, 'guilt 77 + 22 must equal 99 right below MAX_GUILT');
  assert.equal(sim.guiltKneelSec, 0, 'guilt === 99 must NOT trigger kneel');
  assert.equal(sim.prodigal.kneeling, false, 'prodigal.kneeling must stay false at guilt === 99');
  assert.equal(
    events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.GUILT_OVERWHELM),
    false,
    'guilt === 99 must NOT emit FX_EVENTS.GUILT_OVERWHELM'
  );

  sim.prodigal.invuln = 0;
  const echo3 = sim.entities.filter((e) => e.type === 'guilt_echo')[2];
  assert.ok(echo3, 'STAGE_4_2 must contain >= 3 guilt_echo entities');
  echo3.behavior = 'static';
  sim.prodigal.x = echo3.x;
  sim.prodigal.y = echo3.y;
  sim.step(1 / 30);
  assert.equal(sim.stats.guilt, 100);
  assert.ok(sim.guiltKneelSec > 1.2);
  assert.equal(sim.prodigal.kneeling, true);
  assert.ok(events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.GUILT_OVERWHELM));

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

  // 2) R5 Stage 4-2 Self-Collapse Pre-Swarm Beat -> 96 packed hordeShadows (< 2.4 KB) -> GRACE_PATH_CLEAVE -> DAWN_EMBRACE -> 12.0s Restoration
  events.length = 0;
  sim.prodigal.invuln = 0.85;
  sim.prodigal.staggerSec = 0;
  sim.prodigal.x = 384;
  sim.prodigal.y = 300;
  sim.setActiveDirs({ UP: true, DOWN: false, LEFT: false, RIGHT: false });
  while (sim.phase === 'PLAYING') sim.step(1 / 30);
  assert.equal(sim.phase, 'SELF_COLLAPSE', 'Approaching Father gate must enter SELF_COLLAPSE before ENCIRCLEMENT_STUN');
  assert.equal(sim.prodigal.invuln, 0, 'Entering SELF_COLLAPSE must clear prodigal.invuln to avoid kneeling flicker');
  assert.equal(sim.stats.guilt, 100);
  assert.ok(
    events.some((e) => e.type === 'fx_event' && e.payload.fx === FX_EVENTS.SELF_COLLAPSE),
    'SELF_COLLAPSE beat must emit FX_EVENTS.SELF_COLLAPSE'
  );
  const snapCollapse = sim.getSnapshotPayload();
  assert.equal(validateServerMessage({ type: S2C_TYPES.STATE_SNAPSHOT, ...snapCollapse }).ok, true);
  assert.equal(snapCollapse.prodigal.invuln, false, 'SELF_COLLAPSE snapshot must report invuln: false');
  assert.equal(snapCollapse.prodigal.kneeling, true, 'prodigal.kneeling must be true during SELF_COLLAPSE');
  assert.equal(snapCollapse.stats.selfCollapse, true, 'stats.selfCollapse must be true during SELF_COLLAPSE');
  assert.equal(
    snapCollapse.screenShakeMs ?? snapCollapse.stats.screenShakeMs,
    STAGE_CONFIG.STAGE_4.SELF_COLLAPSE_SHAKE_MS
  );

  // Step through 3.8s SELF_COLLAPSE -> verifies collapse despair narrative lines & transitions into ENCIRCLEMENT_STUN
  stepSeconds(sim, STAGE_CONFIG.STAGE_4.SELF_COLLAPSE_TOTAL_SEC + 0.1);
  assert.equal(
    events.filter((e) => e.type === 'narrative_event').length >= 2,
    true,
    'SELF_COLLAPSE must emit both collapse/despair narrative beats'
  );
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
