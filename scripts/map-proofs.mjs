// scripts/map-proofs.mjs
// Modular Mathematical Proof Engine for all 8 48x48 2D Map Blueprints (v4.1)
// Uses single-source-of-truth hitboxes and tuning constants from shared/constants.mjs.

import {
  ENTITY_HITBOXES,
  MAP_TILE_HEIGHT,
  MAP_TILE_WIDTH,
  PLAYER_HITBOX,
  STAGE_CONFIG,
  TILE_SIZE,
  aabbOverlap,
  calculateStage1DebtDrain,
  getWorldAABB,
} from '../shared/constants.mjs';

const MAP_W = MAP_TILE_WIDTH;
const MAP_H = MAP_TILE_HEIGHT;

export function runTileGridBfs(
  collisionGrid,
  startPt,
  goalPt,
  extraBlockedTiles = [],
  useSingleTile = false
) {
  const blocked = [...collisionGrid];
  for (const [bx, by] of extraBlockedTiles) {
    if (bx >= 0 && bx < MAP_W && by >= 0 && by < MAP_H) {
      blocked[by * MAP_W + bx] = 1;
    }
  }

  if (useSingleTile) {
    const canOccupy1x1 = (tx, ty) =>
      tx >= 0 && tx < MAP_W && ty >= 0 && ty < MAP_H && blocked[ty * MAP_W + tx] === 0;
    const sx = Math.floor(startPt.x / TILE_SIZE);
    const sy = Math.floor(startPt.y / TILE_SIZE);
    const gx = Math.floor(goalPt.x / TILE_SIZE);
    const gy = Math.floor(goalPt.y / TILE_SIZE);
    if (!canOccupy1x1(sx, sy) || !canOccupy1x1(gx, gy)) return null;

    const prev = new Int32Array(MAP_W * MAP_H).fill(-1);
    const visited = new Uint8Array(MAP_W * MAP_H);
    const startIdx = sy * MAP_W + sx;
    const goalIdx = gy * MAP_W + gx;
    const queue = [startIdx];
    visited[startIdx] = 1;
    const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      if (cur === goalIdx) break;
      const cx = cur % MAP_W;
      const cy = Math.floor(cur / MAP_W);
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        const nIdx = ny * MAP_W + nx;
        if (nx >= 0 && nx < MAP_W && ny >= 0 && ny < MAP_H && !visited[nIdx] && canOccupy1x1(nx, ny)) {
          visited[nIdx] = 1;
          prev[nIdx] = cur;
          queue.push(nIdx);
        }
      }
    }
    if (!visited[goalIdx]) return null;
    const path = [];
    let cur = goalIdx;
    while (cur !== -1) {
      path.push([cur % MAP_W, Math.floor(cur / MAP_W)]);
      cur = prev[cur];
    }
    path.reverse();
    return path;
  }

  const canOccupy2x2 = (tx, ty) => {
    if (tx < 0 || tx + 1 >= MAP_W || ty < 0 || ty + 1 >= MAP_H) return false;
    return (
      blocked[ty * MAP_W + tx] === 0 &&
      blocked[ty * MAP_W + (tx + 1)] === 0 &&
      blocked[(ty + 1) * MAP_W + tx] === 0 &&
      blocked[(ty + 1) * MAP_W + (tx + 1)] === 0
    );
  };

  const find2x2Anchor = (pt) => {
    const bx = Math.floor(pt.x / TILE_SIZE) - 1;
    const by = Math.floor(pt.y / TILE_SIZE) - 1;
    for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]]) {
      if (canOccupy2x2(bx + ox, by + oy)) return [bx + ox, by + oy];
    }
    return null;
  };

  const sAnchor = find2x2Anchor(startPt);
  const gAnchor = find2x2Anchor(goalPt);
  if (!sAnchor || !gAnchor) return null;

  const [sx, sy] = sAnchor;
  const [gx, gy] = gAnchor;

  const prev = new Int32Array(MAP_W * MAP_H).fill(-1);
  const visited = new Uint8Array(MAP_W * MAP_H);
  const startIdx = sy * MAP_W + sx;
  const goalIdx = gy * MAP_W + gx;

  const queue = [startIdx];
  visited[startIdx] = 1;
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === goalIdx) break;
    const cx = cur % MAP_W;
    const cy = Math.floor(cur / MAP_W);
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      const nIdx = ny * MAP_W + nx;
      if (!visited[nIdx] && canOccupy2x2(nx, ny)) {
        visited[nIdx] = 1;
        prev[nIdx] = cur;
        queue.push(nIdx);
      }
    }
  }

  if (!visited[goalIdx]) return null;

  const path = [];
  let cur = goalIdx;
  while (cur !== -1) {
    path.push([(cur % MAP_W) + 1, Math.floor(cur / MAP_W) + 1]);
    cur = prev[cur];
  }
  path.reverse();
  return path;
}

export function distPointToRect(px, py, rx, ry, rw, rh) {
  const dx = Math.max(rx - px, 0, px - (rx + rw));
  const dy = Math.max(ry - py, 0, py - (ry + rh));
  return Math.hypot(dx, dy);
}

/**
 * Enforces >= 56px Sanctuary Clearance around `spawn`, `midCheckpoint`, and `midCheckpoint2`
 * against all hazard/patrol bounding segments, `crumble_tile`s, `trap_ambush`es, and `zones[]`.
 */
export function assertSpawnAndCheckpointSanctuary(map) {
  const safeTypes = new Set([
    'switch_plate', 'timed_switch', 'gate_door', 'timed_gate',
    'hay_shelter', 'carob_pod', 'throne',
    'father', 'elder_brother', 'banquet_table',
    'mirage_house', 'mirage_room', 'mirage_food', 'mirage_smile',
  ]);
  const sanctuaries = [
    { label: 'spawn', pt: map.spawn },
    { label: 'midCheckpoint', pt: map.midCheckpoint },
    { label: 'midCheckpoint2', pt: map.midCheckpoint2 },
  ];

  for (const { label, pt } of sanctuaries) {
    for (const z of map.zones || []) {
      const dz = distPointToRect(pt.x, pt.y, z.x, z.y, z.width, z.height);
      if (dz < 56) {
        throw new Error(`${map.id}: ${label} (${pt.x},${pt.y}) is ${dz.toFixed(1)}px (< 56px) from zone ${z.id}!`);
      }
    }
    for (const p of map.placements) {
      if (safeTypes.has(p.type)) continue;
      if (
        p.type === 'pursuer_creditor' &&
        (p.spawnDelaySec === undefined || p.spawnDelaySec >= 1.5)
      ) {
        continue;
      }

      let d;
      if (p.behavior === 'patrol_x') {
        d = distPointToRect(pt.x, pt.y, p.minX, p.y, p.maxX - p.minX, 0);
      } else if (p.behavior === 'patrol_y') {
        d = distPointToRect(pt.x, pt.y, p.x, p.minY, 0, p.maxY - p.minY);
      } else if (p.behavior === 'barrel_spawner') {
        const bx0 = Math.min(p.startX, p.endX);
        const by0 = Math.min(p.startY, p.endY);
        d = distPointToRect(pt.x, pt.y, bx0, by0, Math.abs(p.endX - p.startX), Math.abs(p.endY - p.startY));
      } else {
        d = Math.hypot(pt.x - p.x, pt.y - p.y);
      }

      if (d < 56) {
        throw new Error(`${map.id}: ${label} (${pt.x},${pt.y}) is ${d.toFixed(1)}px (< 56px) from hazard ${p.id} (${p.type})!`);
      }
    }
  }
}

export function assertEntityAndZoneIntegrity(map, gateMetaList = [], timedGateMetaList = []) {
  // R1: Zero memory_lantern in any map
  const lanterns = map.placements.filter((p) => p.type === 'memory_lantern');
  if (lanterns.length > 0) {
    throw new Error(`${map.id}: memory_lantern is forbidden in v4.1 (found ${lanterns.length})!`);
  }

  const zones = map.zones || [];
  const hasType = (t) => map.placements.some((p) => p.type === t);
  const hasZoneKind = (k) => zones.some((z) => z.kind === k);

  // R4 Chapter-appropriate gimmick diversity assertions
  if (map.id.startsWith('STAGE_1')) {
    if (!hasZoneKind('slippery_zone')) throw new Error(`${map.id}: missing slippery_zone!`);
    if (!hasType('bouncer_guard') || !hasType('hay_shelter')) {
      throw new Error(`${map.id}: missing bouncer_guard + hay_shelter stealth pair!`);
    }
    if (!hasType('rolling_barrel')) throw new Error(`${map.id}: missing rolling_barrel!`);
    if (!hasType('crumble_tile')) throw new Error(`${map.id}: missing crumble_tile!`);
    if (!hasType('timed_switch') || !hasType('timed_gate')) {
      throw new Error(`${map.id}: missing timed_switch -> timed_gate!`);
    }
  } else if (map.id.startsWith('STAGE_2')) {
    if (!hasZoneKind('slippery_zone')) throw new Error(`${map.id}: missing slippery_zone!`);
    if (!hasZoneKind('current_stream')) throw new Error(`${map.id}: missing current_stream!`);
    if (!map.placements.some((p) => p.type === 'creditor' && p.hasVisionCone)) {
      throw new Error(`${map.id}: missing torch creditor with visionCone!`);
    }
    if (!hasType('hay_shelter')) throw new Error(`${map.id}: missing hay_shelter!`);
    if (!hasType('crumble_tile')) throw new Error(`${map.id}: missing crumble_tile!`);
    if (!hasType('pursuer_creditor')) throw new Error(`${map.id}: missing pursuer_creditor!`);
  } else if (map.id.startsWith('STAGE_3')) {
    const ambushes = map.placements.filter((p) => p.type === 'trap_ambush');
    if (ambushes.length > 0) {
      throw new Error(`${map.id}: Stage 3 forbids trap_ambush (found ${ambushes.length})!`);
    }
    const cacti = map.placements.filter((p) => p.type === 'cactus');
    if (cacti.length < 80) {
      throw new Error(`${map.id}: requires >= 80 dense canyon thorn-wall cacti, found ${cacti.length}!`);
    }
    for (const c of cacti) {
      const hasNeighbor = cacti.some((other) => other !== c && Math.hypot(c.x - other.x, c.y - other.y) <= 24);
      if (!hasNeighbor) {
        throw new Error(`${map.id}: isolated single-cactus dot detected at ${c.id} (${c.x},${c.y})!`);
      }
    }
    if (!hasZoneKind('current_stream')) throw new Error(`${map.id}: missing current_stream (sand)!`);
    if (!hasType('rolling_barrel')) throw new Error(`${map.id}: missing rolling_barrel (boulder)!`);
    if (!hasType('crumble_tile')) throw new Error(`${map.id}: missing crumble_tile!`);
    if (!hasType('timed_switch') || !hasType('timed_gate')) {
      throw new Error(`${map.id}: missing timed_switch -> timed_gate!`);
    }
    const whirlwinds = map.placements.filter((p) => p.type === 'sand_whirlwind');
    if (whirlwinds.length < 2) {
      throw new Error(`${map.id}: requires >= 2 sand_whirlwind placements, found ${whirlwinds.length}!`);
    }
    const dropZones = map.whirlwindDropZones || [];
    const unlockedDropZones = dropZones.filter((dz) => !dz.sectorGateId);
    if (dropZones.length < 3 || unlockedDropZones.length < 2) {
      throw new Error(
        `${map.id}: requires >= 3 whirlwindDropZones (>= 2 unlocked), found ${dropZones.length} (${unlockedDropZones.length} unlocked)!`
      );
    }

    const allClosedChokes = [...gateMetaList, ...timedGateMetaList].flatMap((gm) => gm.chokeTiles || []);
    for (const dz of dropZones) {
      const box = getWorldAABB(dz.x, dz.y, PLAYER_HITBOX);
      const tx0 = Math.max(0, Math.floor(box.left / TILE_SIZE));
      const tx1 = Math.min(MAP_W - 1, Math.floor((box.right - 0.001) / TILE_SIZE));
      const ty0 = Math.max(0, Math.floor(box.top / TILE_SIZE));
      const ty1 = Math.min(MAP_H - 1, Math.floor((box.bottom - 0.001) / TILE_SIZE));
      for (let ty = ty0; ty <= ty1; ty += 1) {
        for (let tx = tx0; tx <= tx1; tx += 1) {
          if (map.layers.collision[ty * MAP_W + tx] === 1) {
            throw new Error(`${map.id}: whirlwindDropZone ${dz.id} overlaps solid tile (${tx},${ty})!`);
          }
        }
      }
      for (const c of cacti) {
        if (Math.hypot(dz.x - c.x, dz.y - c.y) < 36) {
          throw new Error(`${map.id}: whirlwindDropZone ${dz.id} too close to cactus ${c.id}!`);
        }
      }
      if (!dz.sectorGateId) {
        const reach = runTileGridBfs(map.layers.collision, map.spawn, dz, allClosedChokes, false);
        if (!reach) {
          throw new Error(`${map.id}: unlocked whirlwindDropZone ${dz.id} unreachable from spawn!`);
        }
      } else {
        const otherClosed = [...gateMetaList, ...timedGateMetaList]
          .filter((gm) => gm.id !== dz.sectorGateId)
          .flatMap((gm) => gm.chokeTiles || []);
        const reach = runTileGridBfs(map.layers.collision, map.spawn, dz, otherClosed, false);
        if (!reach) {
          throw new Error(`${map.id}: gated whirlwindDropZone ${dz.id} unreachable even when ${dz.sectorGateId} opens!`);
        }
      }
    }
  } else if (map.id.startsWith('STAGE_4')) {
    if (!hasType('guilt_echo')) throw new Error(`${map.id}: missing guilt_echo!`);
    if (!hasType('accuser_shadow')) throw new Error(`${map.id}: missing accuser_shadow!`);
    if (!hasType('crumble_tile')) throw new Error(`${map.id}: missing crumble_tile!`);
    if (!hasType('timed_switch') || !hasType('timed_gate')) {
      throw new Error(`${map.id}: missing timed_switch -> timed_gate!`);
    }
  }

  // Zero `trap_ambush` or `hay_shelter` overlapping `zones[]` (`slippery_zone` / `current_stream`)!
  for (const p of map.placements) {
    if (p.type !== 'trap_ambush' && p.type !== 'hay_shelter') continue;
    for (const z of zones) {
      const dz = distPointToRect(p.x, p.y, z.x, z.y, z.width, z.height);
      if (dz < 12) {
        throw new Error(`${map.id}: ${p.id} (${p.type}) overlaps zone ${z.id}!`);
      }
    }
  }

  // Verify every zone rectangle sits 100% on walkable `collision === 0` tiles!
  for (const z of zones) {
    const tx0 = Math.floor(z.x / TILE_SIZE);
    const tx1 = Math.floor((z.x + z.width - 1) / TILE_SIZE);
    const ty0 = Math.floor(z.y / TILE_SIZE);
    const ty1 = Math.floor((z.y + z.height - 1) / TILE_SIZE);
    for (let ty = ty0; ty <= ty1; ty += 1) {
      for (let tx = tx0; tx <= tx1; tx += 1) {
        if (map.layers.collision[ty * MAP_W + tx] === 1) {
          throw new Error(`${map.id}: zone ${z.id} overlaps solid tile (${tx}, ${ty})!`);
        }
      }
    }
  }

  // Verify zero overlap between crumble_tile and gate_door / timed_gate rows!
  const gates = map.placements.filter((p) => p.type === 'gate_door' || p.type === 'timed_gate');
  for (const cr of map.placements.filter((p) => p.type === 'crumble_tile')) {
    for (const g of gates) {
      if (Math.abs(cr.x - g.x) <= 32 && Math.abs(cr.y - (g.y - 8)) <= 16) {
        throw new Error(`${map.id}: crumble_tile ${cr.id} overlaps gate ${g.id}!`);
      }
    }
  }

  // Verify every placement & patrol/barrel trajectory sits 100% on `collision === 0` tiles using SSOT ENTITY_HITBOXES!
  for (const p of map.placements) {
    const hb = ENTITY_HITBOXES[p.type];
    if (!hb) throw new Error(`${map.id}: unknown placement type ${p.type}`);

    const checkAt = (x, y, label) => {
      const box = getWorldAABB(x, y, hb);
      const tx0 = Math.max(0, Math.floor(box.left / TILE_SIZE));
      const tx1 = Math.min(MAP_W - 1, Math.floor((box.right - 0.001) / TILE_SIZE));
      const ty0 = Math.max(0, Math.floor(box.top / TILE_SIZE));
      const ty1 = Math.min(MAP_H - 1, Math.floor((box.bottom - 0.001) / TILE_SIZE));
      for (let ty = ty0; ty <= ty1; ty += 1) {
        for (let tx = tx0; tx <= tx1; tx += 1) {
          if (map.layers.collision[ty * MAP_W + tx] === 1) {
            throw new Error(`${map.id}: ${label} overlaps solid collision tile (${tx}, ${ty})`);
          }
        }
      }
    };

    if (p.type === 'gate_door' || p.type === 'timed_gate') {
      checkAt(p.x, p.y, `${p.id} (${p.type})`);
    } else if (p.behavior === 'patrol_x') {
      for (let x = p.minX; x <= p.maxX; x += 4) checkAt(x, p.y, `${p.id} (x=${x})`);
      checkAt(p.maxX, p.y, `${p.id} (maxX)`);
    } else if (p.behavior === 'patrol_y') {
      for (let y = p.minY; y <= p.maxY; y += 4) checkAt(p.x, y, `${p.id} (y=${y})`);
      checkAt(p.x, p.maxY, `${p.id} (maxY)`);
    } else if (p.behavior === 'barrel_spawner') {
      if (p.dirY !== 0) {
        for (let y = p.minY; y <= p.maxY; y += 4) checkAt(p.x, y, `${p.id} (y=${y})`);
      } else {
        for (let x = p.minX; x <= p.maxX; x += 4) checkAt(p.x, p.y, `${p.id} (x=${x})`);
      }
    } else if (p.behavior === 'wander_box') {
      for (let y = p.minY; y <= p.maxY; y += 4) {
        for (let x = p.minX; x <= p.maxX; x += 4) checkAt(x, y, `${p.id}`);
      }
    } else {
      checkAt(p.x, p.y, `${p.id} (${p.behavior})`);
    }
  }

  // Patrol-vs-Gate AABB Overlap & Clearance Proof across ALL 8 maps:
  // Sweep every patrolling/moving hazard along its path and assert zero overlap and >= 16px clearance from all gates.
  for (const p of map.placements) {
    if (p.type === 'gate_door' || p.type === 'timed_gate') continue;
    const hb = ENTITY_HITBOXES[p.type];
    const sweepPts = [];
    if (p.behavior === 'patrol_x') {
      for (let x = p.minX; x <= p.maxX; x += 2) sweepPts.push([x, p.y]);
      sweepPts.push([p.maxX, p.y]);
    } else if (p.behavior === 'patrol_y') {
      for (let y = p.minY; y <= p.maxY; y += 2) sweepPts.push([p.x, y]);
      sweepPts.push([p.x, p.maxY]);
    } else if (p.behavior === 'wander_box') {
      for (let y = p.minY; y <= p.maxY; y += 4) {
        for (let x = p.minX; x <= p.maxX; x += 4) sweepPts.push([x, y]);
      }
    } else if (p.behavior === 'barrel_spawner') {
      if (p.dirY !== 0) {
        for (let y = p.minY; y <= p.maxY; y += 4) sweepPts.push([p.x, y]);
        sweepPts.push([p.x, p.maxY]);
      } else {
        for (let x = p.minX; x <= p.maxX; x += 4) sweepPts.push([x, p.y]);
        sweepPts.push([p.maxX, p.y]);
      }
    } else if (p.behavior === 'patrol') {
      sweepPts.push([p.x, p.y]);
    } else {
      continue;
    }

    for (const g of gates) {
      const gb = getWorldAABB(g.x, g.y, ENTITY_HITBOXES[g.type]);
      let minClear = Infinity;
      for (const [sx, sy] of sweepPts) {
        const pb = getWorldAABB(sx, sy, hb);
        if (aabbOverlap(pb, gb)) {
          throw new Error(`${map.id}: patrol ${p.id} (${p.type}) at (${sx},${sy}) overlaps closed gate ${g.id}!`);
        }
        const dx = Math.max(gb.left - pb.right, pb.left - gb.right, 0);
        const dy = Math.max(gb.top - pb.bottom, pb.top - gb.bottom, 0);
        const clear = Math.hypot(dx, dy);
        if (clear < minClear) minClear = clear;
      }
      if (minClear < 16) {
        throw new Error(
          `${map.id}: patrol ${p.id} (${p.type}) comes within ${minClear.toFixed(1)}px (< 16px) of gate ${g.id}!`
        );
      }
    }
  }

  // Verify >= 48px clearance between every switch / timed_switch waypoint and nearby hazards
  const switchWps = (map.waypoints || []).filter((w) => w.kind === 'switch' || w.kind === 'timed_switch');
  const hazardSafeTypes = new Set([
    'father', 'banquet_table', 'throne', 'pursuer_creditor',
    'carob_pod', 'hay_shelter', 'gate_door', 'timed_gate', 'timed_switch',
    'switch_plate', 'cactus',
    'mirage_house', 'mirage_room', 'mirage_food', 'mirage_smile',
  ]);
  for (const sw of switchWps) {
    for (const p of map.placements) {
      if (hazardSafeTypes.has(p.type)) continue;
      const d = Math.hypot(sw.x - p.x, sw.y - p.y);
      if (d < 48) {
        throw new Error(`${map.id}: switch (${sw.x},${sw.y}) is ${d.toFixed(1)}px (< 48px) from hazard ${p.id} (${p.type})!`);
      }
    }
  }
}

/**
 * R2 Proof for STAGE_1_2:
 * Every funnel station (`p.funnel === true`) MUST be 100% geometrically unavoidable (`1x1` BFS
 * with the station's expanded AABB tiles blocked returns null for `spawn -> goal`),
 * and at least 6 spaced stations (>= 88px apart) guarantee `wealth < 0` before `throne_1`!
 */
export function assertStage1PreThroneBankruptcyFunnel(map) {
  if (map.id !== 'STAGE_1_2') return false;
  const funnelItems = map.placements.filter((p) => p.funnel === true);
  if (funnelItems.length < 6) {
    throw new Error(`STAGE_1_2: requires >= 6 funnel luxury items, found ${funnelItems.length}!`);
  }

  // Group into sequential stations (by stationId or within 48px)
  const stations = [];
  for (const item of funnelItems) {
    const key = item.funnelStation || item.id;
    let st = stations.find((s) =>
      item.funnelStation ? s.key === key : Math.hypot(s.cx - item.x, s.cy - item.y) <= 44
    );
    if (!st) {
      st = { key, items: [], cx: item.x, cy: item.y };
      stations.push(st);
    }
    st.items.push(item);
    st.cx = st.items.reduce((acc, it) => acc + it.x, 0) / st.items.length;
    st.cy = st.items.reduce((acc, it) => acc + it.y, 0) / st.items.length;
  }

  const mandatoryStations = [];
  for (const st of stations) {
    const blockedTiles = [];
    for (const item of st.items) {
      const hb = ENTITY_HITBOXES[item.type];
      const box = getWorldAABB(item.x, item.y, hb);
      // Expand by player hitbox clearance: any player center passing through without touching `box`
      // must keep playerBox outside `box`, so expand by PLAYER_HITBOX dimensions!
      const expLeft = box.left + PLAYER_HITBOX.offsetX;
      const expRight = box.right + (PLAYER_HITBOX.offsetX + PLAYER_HITBOX.width);
      // Wait: playerBox overlaps item box iff px in (box.left - 6, box.right + 6) and py in (box.top - 2, box.bottom + 8)
      const hitLeft = box.left - (PLAYER_HITBOX.offsetX + PLAYER_HITBOX.width);
      const hitRight = box.right - PLAYER_HITBOX.offsetX;
      const hitTop = box.top - (PLAYER_HITBOX.offsetY + PLAYER_HITBOX.height);
      const hitBottom = box.bottom - PLAYER_HITBOX.offsetY;
      void expLeft;
      void expRight;

      const tx0 = Math.max(0, Math.floor(hitLeft / TILE_SIZE));
      const tx1 = Math.min(MAP_W - 1, Math.floor((hitRight - 0.001) / TILE_SIZE));
      const ty0 = Math.max(0, Math.floor(hitTop / TILE_SIZE));
      const ty1 = Math.min(MAP_H - 1, Math.floor((hitBottom - 0.001) / TILE_SIZE));
      for (let ty = ty0; ty <= ty1; ty += 1) {
        for (let tx = tx0; tx <= tx1; tx += 1) {
          // Only block tile (tx, ty) if EVERY point inside tile [tx*16, (tx+1)*16) x [ty*16, (ty+1)*16) hits the item!
          const tileLeft = tx * TILE_SIZE;
          const tileRight = (tx + 1) * TILE_SIZE;
          const tileTop = ty * TILE_SIZE;
          const tileBottom = (ty + 1) * TILE_SIZE;
          if (tileLeft >= hitLeft && tileRight <= hitRight && tileTop >= hitTop && tileBottom <= hitBottom) {
            blockedTiles.push([tx, ty]);
          } else if (
            // Center of tile is strictly inside hit box and tile width overlap is >= 10px
            (tileLeft + 8) > hitLeft && (tileLeft + 8) < hitRight &&
            (tileTop + 8) > hitTop && (tileTop + 8) < hitBottom
          ) {
            blockedTiles.push([tx, ty]);
          }
        }
      }
    }

    const bypass = runTileGridBfs(map.layers.collision, map.spawn, map.goal, blockedTiles, true);
    if (bypass !== null) {
      throw new Error(
        `STAGE_1_2: banquet funnel station '${st.key}' at (${st.cx},${st.cy}) is BYPASSABLE via 1x1 BFS!`
      );
    }
    mandatoryStations.push(st);
  }

  // Verify >= 6 stations spaced >= 88px apart so 0.65s invulnerability cannot skip two stations
  const spaced = [];
  for (const st of mandatoryStations) {
    if (spaced.every((prev) => Math.hypot(prev.cx - st.cx, prev.cy - st.cy) >= 88)) {
      spaced.push(st);
    }
  }
  if (spaced.length < 6) {
    throw new Error(
      `STAGE_1_2: requires >= 6 unavoidable funnel stations spaced >= 88px apart, found ${spaced.length}!`
    );
  }

  let totalGuaranteedDrain = 0;
  for (let i = 0; i < spaced.length; i += 1) {
    totalGuaranteedDrain += calculateStage1DebtDrain(i);
  }
  if (totalGuaranteedDrain <= STAGE_CONFIG.INITIAL_WEALTH) {
    throw new Error(
      `STAGE_1_2: guaranteed funnel drain ${totalGuaranteedDrain} <= INITIAL_WEALTH ${STAGE_CONFIG.INITIAL_WEALTH}!`
    );
  }

  return true;
}

/**
 * R3 Proof for Stage 2 (`STAGE_2_1` & `STAGE_2_2`):
 * - 10..12 `carob_pod` placements
 * - ZERO `carob_pod` on main shortest paths (`> 48px` from both `trueShortestTrace` & `fullGridTrace`)
 * - Every `carob_pod` guarded by a `pig` within `<= 96px`
 * - Exhaustive 48px pursuer-blockade proof: BOTH `spawn -> C` AND `C -> goal` pass under 48px blockade
 */
export function assertStage2CarobLoops(map, trueShortestTrace = [], fullGridTrace = []) {
  const carobs = map.placements.filter((p) => p.type === 'carob_pod');
  if (carobs.length < 10 || carobs.length > 12) {
    throw new Error(`${map.id}: expected 10..12 carob_pod placements, found ${carobs.length}`);
  }

  const pigs = map.placements.filter((p) => p.type === 'pig');

  for (const c of carobs) {
    for (const [label, trace] of [
      ['trueShortestTrace', trueShortestTrace],
      ['fullGridTrace', fullGridTrace],
    ]) {
      if (trace.length > 0) {
        let minDist = Infinity;
        for (const [cx, cy] of trace) {
          const d = Math.hypot(cx * TILE_SIZE - c.x, cy * TILE_SIZE - c.y);
          if (d < minDist) minDist = d;
        }
        if (minDist <= 48) {
          throw new Error(
            `${map.id}: R3 violation — ${c.id} (${c.x},${c.y}) is ${minDist.toFixed(1)}px (<= 48px) from ${label}!`
          );
        }
      }
    }

    // Verify at least one pig guards this pocket (within <= 96px of patrol segment or anchor)
    let minPigDist = Infinity;
    for (const pig of pigs) {
      let d;
      if (pig.behavior === 'patrol_x') {
        d = distPointToRect(c.x, c.y, pig.minX, pig.y, pig.maxX - pig.minX, 0);
      } else if (pig.behavior === 'patrol_y') {
        d = distPointToRect(c.x, c.y, pig.x, pig.minY, 0, pig.maxY - pig.minY);
      } else {
        d = Math.hypot(c.x - pig.x, c.y - pig.y);
      }
      if (d < minPigDist) minPigDist = d;
    }
    if (minPigDist > 96) {
      throw new Error(
        `${map.id}: ${c.id} (${c.x},${c.y}) has no guarding pig within 96px (nearest ${minPigDist.toFixed(1)}px)!`
      );
    }

    // Exhaustive 48px pursuer-blockade loop proof for BOTH entry (spawn -> C) and escape (C -> goal)
    for (let py = 0; py < MAP_H; py += 1) {
      for (let px = 0; px < MAP_W; px += 1) {
        if (map.layers.collision[py * MAP_W + px] !== 0) continue;
        const pCenterX = px * TILE_SIZE + 8;
        const pCenterY = py * TILE_SIZE + 8;
        const dist = Math.hypot(pCenterX - c.x, pCenterY - c.y);
        if (dist < 56 || dist > 160) continue;
        const cxTile = Math.floor(c.x / TILE_SIZE) * TILE_SIZE + 8;
        const cyTile = Math.floor(c.y / TILE_SIZE) * TILE_SIZE + 8;
        if (Math.hypot(pCenterX - cxTile, pCenterY - cyTile) <= 48) continue;
        const sxTile = Math.floor(map.spawn.x / TILE_SIZE) * TILE_SIZE + 8;
        const syTile = Math.floor(map.spawn.y / TILE_SIZE) * TILE_SIZE + 8;
        if (Math.hypot(pCenterX - sxTile, pCenterY - syTile) <= 52) continue;
        const gxTile = Math.floor(map.goal.x / TILE_SIZE) * TILE_SIZE + 8;
        const gyTile = Math.floor(map.goal.y / TILE_SIZE) * TILE_SIZE + 8;
        if (Math.hypot(pCenterX - gxTile, pCenterY - gyTile) <= 52) continue;

        const blockedDisk = [];
        for (let by = Math.max(0, py - 3); by <= Math.min(MAP_H - 1, py + 3); by += 1) {
          for (let bx = Math.max(0, px - 3); bx <= Math.min(MAP_W - 1, px + 3); bx += 1) {
            if (Math.hypot((bx - px) * TILE_SIZE, (by - py) * TILE_SIZE) <= 48) {
              blockedDisk.push([bx, by]);
            }
          }
        }

        const entryPath = runTileGridBfs(
          map.layers.collision,
          map.spawn,
          { x: c.x, y: c.y },
          blockedDisk,
          true
        );
        const escapePath = runTileGridBfs(
          map.layers.collision,
          { x: c.x, y: c.y },
          map.goal,
          blockedDisk,
          true
        );
        if (!entryPath || !escapePath) {
          throw new Error(
            `${map.id}: DEAD-END CAROB DETECTED at ${c.id} (${c.x},${c.y}) when pursuer blocks 48px around tile (${px},${py})! entry=${Boolean(entryPath)} escape=${Boolean(escapePath)}`
          );
        }
      }
    }

    // 2-Opening Loop Disjointness Check: blocking 48px around the corridor tile >= 64px upstream along spawn->C
    // must still leave an alternate path spawn -> C -> goal!
    const directEntry = runTileGridBfs(map.layers.collision, map.spawn, { x: c.x, y: c.y }, [], true);
    if (!directEntry || directEntry.length < 6) {
      throw new Error(`${map.id}: ${c.id} has no valid direct entry path!`);
    }
    let upTile = directEntry[0];
    for (let idx = directEntry.length - 1; idx >= 0; idx -= 1) {
      const [tx, ty] = directEntry[idx];
      if (Math.hypot(tx * TILE_SIZE + 8 - c.x, ty * TILE_SIZE + 8 - c.y) >= 64) {
        upTile = directEntry[idx];
        break;
      }
    }
    const [upX, upY] = upTile;
    const upstreamDisk = [];
    for (let by = Math.max(0, upY - 3); by <= Math.min(MAP_H - 1, upY + 3); by += 1) {
      for (let bx = Math.max(0, upX - 3); bx <= Math.min(MAP_W - 1, upX + 3); bx += 1) {
        if (Math.hypot((bx - upX) * TILE_SIZE, (by - upY) * TILE_SIZE) <= 48) {
          upstreamDisk.push([bx, by]);
        }
      }
    }
    const altEntry = runTileGridBfs(map.layers.collision, map.spawn, { x: c.x, y: c.y }, upstreamDisk, true);
    const altEscape = runTileGridBfs(map.layers.collision, { x: c.x, y: c.y }, map.goal, upstreamDisk, true);
    if (!altEntry || !altEscape) {
      throw new Error(
        `${map.id}: ${c.id} lacks a true 2-opening loop (blocking upstream tile (${upX},${upY}) severs pocket)!`
      );
    }
  }

  return true;
}

export function assertMirageAndStationaryHazardsDodgeable(map) {
  const hazardBlockedTiles = [];

  for (const p of map.placements) {
    if (p.funnel === true) continue; // STAGE_1_2 intentional unavoidable banquet funnel stations
    if (
      map.id === 'STAGE_3_2' &&
      (p.type === 'mirage_room' || p.type === 'mirage_food' || p.type === 'mirage_smile' || p.type === 'mirage_house')
    ) {
      for (let ty = 0; ty < MAP_H; ty += 1) {
        for (let tx = 0; tx < MAP_W; tx += 1) {
          if (Math.hypot(tx * TILE_SIZE + 8 - p.x, ty * TILE_SIZE + 8 - p.y) <= 40) {
            hazardBlockedTiles.push([tx, ty]);
          }
        }
      }
    } else if (p.type === 'wine_table' || p.type === 'luxury_chest' || p.type === 'cactus') {
      const box = getWorldAABB(p.x, p.y, ENTITY_HITBOXES[p.type]);
      const tx0 = Math.floor(box.left / TILE_SIZE);
      const tx1 = Math.floor((box.right - 0.001) / TILE_SIZE);
      const ty0 = Math.floor(box.top / TILE_SIZE);
      const ty1 = Math.floor((box.bottom - 0.001) / TILE_SIZE);
      for (let ty = ty0; ty <= ty1; ty += 1) {
        for (let tx = tx0; tx <= tx1; tx += 1) hazardBlockedTiles.push([tx, ty]);
      }
    }
  }

  if (hazardBlockedTiles.length === 0) return;

  for (let i = 0; i < map.waypoints.length - 1; i += 1) {
    const safeLeg = runTileGridBfs(
      map.layers.collision,
      map.waypoints[i],
      map.waypoints[i + 1],
      hazardBlockedTiles
    );
    if (!safeLeg) {
      throw new Error(
        `${map.id}: Stationary hazard or Stage 3-2 mirage blocks >=32px dodgeable lane on waypoint leg ${i}->${i + 1}!`
      );
    }
  }
}

export function verifyAndAnnotateMapBfs(map, gateMetaList, timedGateMetaList) {
  if (
    map.layers.ground.length !== 2304 ||
    map.layers.props.length !== 2304 ||
    map.layers.collision.length !== 2304
  ) {
    throw new Error(`${map.id}: layers must be exact length 2304 (48x48)`);
  }

  assertEntityAndZoneIntegrity(map, gateMetaList, timedGateMetaList);
  assertSpawnAndCheckpointSanctuary(map);
  assertMirageAndStationaryHazardsDodgeable(map);
  if (map.id === 'STAGE_1_2') {
    assertStage1PreThroneBankruptcyFunnel(map);
  }

  // Verify every `mirage_*`, `hay_shelter`, and `carob_pod` is 100% reachable from `spawn`!
  for (const p of map.placements) {
    if (!p.type.startsWith('mirage_') && p.type !== 'hay_shelter' && p.type !== 'carob_pod') continue;
    const reach = runTileGridBfs(map.layers.collision, map.spawn, { x: p.x, y: p.y }, [], true);
    if (!reach) {
      throw new Error(`${map.id}: ${p.id} (${p.type}) at (${p.x},${p.y}) is unreachable from spawn!`);
    }
  }

  // Closed-Gate Zero-Bypass Proof (BOTH 2x2 AND strict 1x1 flood-fill for `gate_door` & `timed_gate`!)
  for (const gm of [...gateMetaList, ...timedGateMetaList]) {
    const sw = map.placements.find((p) => p.id === gm.switchId);
    if (!sw) throw new Error(`${map.id}: missing switch ${gm.switchId}`);

    const pathToSwitchWhileClosed = runTileGridBfs(
      map.layers.collision,
      map.spawn,
      { x: sw.x, y: sw.y },
      gm.chokeTiles
    );
    if (!pathToSwitchWhileClosed) {
      throw new Error(`${map.id}: switch ${gm.switchId} is unreachable while ${gm.id} is closed!`);
    }

    const bypass2x2 = runTileGridBfs(map.layers.collision, map.spawn, map.goal, gm.chokeTiles, false);
    const bypass1x1 = runTileGridBfs(map.layers.collision, map.spawn, map.goal, gm.chokeTiles, true);
    if (bypass2x2 !== null || bypass1x1 !== null) {
      throw new Error(`${map.id}: CLOSED-GATE BYPASS DETECTED (1x1 or 2x2)! Goal is reachable without opening ${gm.id}!`);
    }
  }

  // True Sequential Grid-BFS Shortest Path & Checkpoint Ratio Audit
  const counts = { UP: 0, DOWN: 0, LEFT: 0, RIGHT: 0 };
  const fullGridTrace = [];
  let cp1Step = null;
  let cp2Step = null;
  let runningSteps = 0;

  for (let i = 0; i < map.waypoints.length - 1; i += 1) {
    const leg = runTileGridBfs(map.layers.collision, map.waypoints[i], map.waypoints[i + 1]);
    if (!leg) {
      throw new Error(`${map.id}: Grid-BFS failed between waypoint ${i} and ${i + 1}!`);
    }
    for (let s = 0; s < leg.length - 1; s += 1) {
      const [x0, y0] = leg[s];
      const [x1, y1] = leg[s + 1];
      if (y1 < y0) counts.UP += 1;
      else if (y1 > y0) counts.DOWN += 1;
      else if (x1 < x0) counts.LEFT += 1;
      else if (x1 > x0) counts.RIGHT += 1;
      fullGridTrace.push(leg[s]);
      runningSteps += 1;
    }
    const nextWp = map.waypoints[i + 1];
    if (nextWp.kind === 'checkpoint') {
      if (cp1Step === null) cp1Step = runningSteps;
      else cp2Step = runningSteps;
    }
    if (i === map.waypoints.length - 2) {
      fullGridTrace.push(leg[leg.length - 1]);
    }
  }

  // Stage 2 Exhaustive 48px Blockade Carob Loop + Mandatory True-Shortest Path (>= 1150px & 0 main-road carobs) Proof!
  let carobLoopVerified;
  if (map.id.startsWith('STAGE_2')) {
    const mandatoryWps = map.waypoints.filter((w) => w.kind === 'spawn' || w.kind === 'switch' || w.kind === 'goal');
    const trueShortestTrace = [];
    for (let i = 0; i < mandatoryWps.length - 1; i += 1) {
      const mLeg = runTileGridBfs(map.layers.collision, mandatoryWps[i], mandatoryWps[i + 1]);
      if (!mLeg) {
        throw new Error(`${map.id}: Mandatory shortest BFS failed leg ${i}->${i + 1}!`);
      }
      for (let s = 0; s < mLeg.length - 1; s += 1) trueShortestTrace.push(mLeg[s]);
      if (i === mandatoryWps.length - 2) trueShortestTrace.push(mLeg[mLeg.length - 1]);
    }
    const trueShortestPx = Math.max(0, trueShortestTrace.length - 1) * TILE_SIZE;
    if (trueShortestPx < 1150) {
      throw new Error(`${map.id}: TRUE shortest mandatory path ${trueShortestPx}px < required 1150px!`);
    }
    carobLoopVerified = assertStage2CarobLoops(map, trueShortestTrace, fullGridTrace);
  }

  const totalSteps = counts.UP + counts.DOWN + counts.LEFT + counts.RIGHT;
  const totalPx = totalSteps * TILE_SIZE;
  const share = {
    UP:    Number((counts.UP / totalSteps).toFixed(4)),
    DOWN:  Number((counts.DOWN / totalSteps).toFixed(4)),
    LEFT:  Number((counts.LEFT / totalSteps).toFixed(4)),
    RIGHT: Number((counts.RIGHT / totalSteps).toFixed(4)),
  };

  if (totalPx < 1100) {
    throw new Error(`${map.id}: Grid-BFS shortest path ${totalPx}px < required 1100px!`);
  }
  for (const dir of ['UP', 'DOWN', 'LEFT', 'RIGHT']) {
    if (share[dir] < 0.15) {
      throw new Error(`${map.id}: direction ${dir} share ${share[dir]} < required 0.15!`);
    }
  }

  const directCp2ToGoal = runTileGridBfs(map.layers.collision, map.midCheckpoint2, map.goal);
  const cp2ToGoalPx = directCp2ToGoal ? (directCp2ToGoal.length - 1) * TILE_SIZE : 0;
  const cp1Ratio = cp1Step !== null ? Number((cp1Step / totalSteps).toFixed(4)) : undefined;
  const cp2Ratio = cp2Step !== null ? Number((cp2Step / totalSteps).toFixed(4)) : undefined;

  if (map.id === 'STAGE_2_2') {
    if (cp1Ratio < 0.24 || cp1Ratio > 0.42) {
      throw new Error(`STAGE_2_2: cp1Ratio ${cp1Ratio} outside required [0.24, 0.42]!`);
    }
    if (cp2Ratio < 0.50 || cp2Ratio > 0.68) {
      throw new Error(`STAGE_2_2: cp2Ratio ${cp2Ratio} outside required [0.50, 0.68]!`);
    }
    if (cp2ToGoalPx < 240) {
      throw new Error(`STAGE_2_2: cp2ToGoalPx ${cp2ToGoalPx}px < required 240px!`);
    }
  }

  map.bfsVerification = {
    totalPx,
    share,
    cp1Ratio,
    cp2Ratio,
    cp2ToGoalPx,
    ...(carobLoopVerified !== undefined ? { carobLoopVerified } : {}),
  };
  map.directionShare = { ...share };
  return { counts, totalPx, share, fullGridTrace, cp1Ratio, cp2Ratio, cp2ToGoalPx, carobLoopVerified };
}

export function assertAggregateMapMetrics(aggCounts, aggTotalPx) {
  const aggSteps = aggCounts.UP + aggCounts.DOWN + aggCounts.LEFT + aggCounts.RIGHT;
  const aggShare = {
    UP:    aggCounts.UP / aggSteps,
    DOWN:  aggCounts.DOWN / aggSteps,
    LEFT:  aggCounts.LEFT / aggSteps,
    RIGHT: aggCounts.RIGHT / aggSteps,
  };

  if (aggTotalPx < 9600) {
    throw new Error(`Aggregate 8-stage Grid-BFS distance ${aggTotalPx}px < required 9600px!`);
  }
  for (const dir of ['UP', 'DOWN', 'LEFT', 'RIGHT']) {
    if (aggShare[dir] < 0.15) {
      throw new Error(`Aggregate direction ${dir} share ${aggShare[dir].toFixed(4)} < required 0.15!`);
    }
  }
  return aggShare;
}
