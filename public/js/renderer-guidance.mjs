// public/js/renderer-guidance.mjs
// Pathfinding floor hint footsteps (>= 12s zero-progress assist), waypoint compass,
// and Stage 4 capped guilt-tag layout extracted from renderer.mjs.

import {
  GAME_HEIGHT,
  GAME_WIDTH,
  OBJECTIVE_HINT_STALL_SEC,
  SHADOW_GUILT_TAGS,
  TILE_SIZE,
} from '/shared/constants.mjs';

/**
 * Computes & caches tile-BFS path from Prodigal to active waypoint.
 * Recomputes only on tile step, waypoint change, or closed-gate state change (< 0.15ms).
 */
export function computeGuidancePathTiles(guidanceCache, stageId, mapData, prodigal, activeWp, entities) {
  if (!mapData?.layers?.collision || !prodigal || !activeWp) {
    return { key: null, tiles: [], leadDir: null };
  }
  const w = mapData.width || 48;
  const h = mapData.height || 48;
  const col = mapData.layers.collision;
  const sx = Math.max(0, Math.min(w - 1, Math.floor(prodigal.x / TILE_SIZE)));
  const sy = Math.max(0, Math.min(h - 1, Math.floor(prodigal.y / TILE_SIZE)));
  const gx = Math.max(0, Math.min(w - 1, Math.floor(activeWp.x / TILE_SIZE)));
  const gy = Math.max(0, Math.min(h - 1, Math.floor(activeWp.y / TILE_SIZE)));

  const closedGates = [];
  let gateMask = '';
  for (const ent of entities) {
    if ((ent.type === 'gate_door' || ent.type === 'timed_gate') && ent.state === 'closed') {
      closedGates.push(ent);
      gateMask += `${ent.id}|`;
    }
  }

  const cacheKey = `${stageId}:${sx},${sy}->${gx},${gy}:${gateMask}`;
  if (guidanceCache && guidanceCache.key === cacheKey) {
    return guidanceCache;
  }

  const isBlocked = (tx, ty) => {
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return true;
    if (col[ty * w + tx] === 1) return true;
    if (closedGates.length > 0) {
      const px = tx * TILE_SIZE + 8;
      const py = ty * TILE_SIZE + 8;
      for (const g of closedGates) {
        if (Math.abs(px - g.x) <= 16 && py >= g.y - 14 && py <= g.y + 2) return true;
      }
    }
    return false;
  };

  const snapWalkable = (tx, ty) => {
    if (!isBlocked(tx, ty)) return [tx, ty];
    for (const [ox, oy] of [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, 1]]) {
      if (!isBlocked(tx + ox, ty + oy)) return [tx + ox, ty + oy];
    }
    return [tx, ty];
  };

  const [stx, sty] = snapWalkable(sx, sy);
  const [gtx, gty] = snapWalkable(gx, gy);
  const startIdx = sty * w + stx;
  const goalIdx = gty * w + gtx;

  // Center-lane weighted Dijkstra: keeps footsteps down corridor centers & 32px gates
  const dist = new Int32Array(w * h).fill(1e9);
  const prev = new Int32Array(w * h).fill(-1);
  const settled = new Uint8Array(w * h);
  dist[startIdx] = 0;
  const open = [startIdx];

  const tileEdgePenalty = (nx, ny) => {
    for (const [ax, ay] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (isBlocked(nx + ax, ny + ay)) return 5;
    }
    return 1;
  };

  while (open.length > 0) {
    let bestPos = 0;
    let bestDist = dist[open[0]];
    for (let i = 1; i < open.length; i += 1) {
      const d = dist[open[i]];
      if (d < bestDist) {
        bestDist = d;
        bestPos = i;
      }
    }
    const cur = open[bestPos];
    open[bestPos] = open[open.length - 1];
    open.pop();

    if (settled[cur]) continue;
    settled[cur] = 1;
    if (cur === goalIdx) break;

    const cx = cur % w;
    const cy = Math.floor(cur / w);
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h || isBlocked(nx, ny)) continue;
      const nIdx = ny * w + nx;
      if (settled[nIdx]) continue;
      const nd = bestDist + tileEdgePenalty(nx, ny);
      if (nd < dist[nIdx]) {
        dist[nIdx] = nd;
        prev[nIdx] = cur;
        open.push(nIdx);
      }
    }
  }

  const tiles = [];
  if (dist[goalIdx] < 1e9) {
    let cur = goalIdx;
    while (cur !== -1) {
      tiles.push({ tx: cur % w, ty: Math.floor(cur / w) });
      cur = prev[cur];
    }
    tiles.reverse();
  }

  let leadDir = null;
  if (tiles.length >= 2) {
    const ref = tiles[Math.min(tiles.length - 1, 3)];
    const dx = ref.tx - tiles[0].tx;
    const dy = ref.ty - tiles[0].ty;
    if (Math.abs(dy) >= Math.abs(dx)) {
      leadDir = dy < 0 ? 'UP' : dy > 0 ? 'DOWN' : null;
    } else {
      leadDir = dx < 0 ? 'LEFT' : dx > 0 ? 'RIGHT' : null;
    }
  }

  return { key: cacheKey, tiles, leadDir };
}

/**
 * Renders waypoint floor ring and conditional subtle floor hint footsteps ONLY when
 * team objective progress has stalled for >= OBJECTIVE_HINT_STALL_SEC (12s),
 * fading smoothly from 0 -> 0.52 alpha over 12s..14s.
 */
export function renderFloorGoldenFootsteps(
  ctx,
  { guidanceCache, stageId, phase, mapData, smoothProd, activeWp, entities, camX, camY, noProgressSec = 0 },
  nowMs
) {
  if (phase !== 'PLAYING' || !activeWp || !mapData) {
    return { footstepCount: 0, leadDir: null, guidanceCache };
  }

  const nextCache = computeGuidancePathTiles(guidanceCache, stageId, mapData, smoothProd, activeWp, entities);
  const { tiles, leadDir } = nextCache;

  // 1) Pulsing golden double target ring on active waypoint floor
  const wx = Math.round(activeWp.x - camX);
  const wy = Math.round(activeWp.y - camY - 2);
  if (wx >= -28 && wx <= GAME_WIDTH + 28 && wy >= -28 && wy <= GAME_HEIGHT + 28) {
    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.008);
    const rOuter = 16 + Math.round(pulse * 5);
    const rInner = 11 + Math.round(pulse * 3);
    ctx.save();
    ctx.strokeStyle =
      activeWp.kind === 'switch' || activeWp.kind === 'timed_switch' ? '#F7C844' : '#FFF099';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(wx, wy, rOuter, Math.round(rOuter * 0.65), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#D48E24';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(wx, wy, rInner, Math.round(rInner * 0.65), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 2) Conditional hint footsteps: strictly hidden when noProgressSec < 12s
  const stallSec = Number(noProgressSec) || 0;
  if (stallSec < OBJECTIVE_HINT_STALL_SEC) {
    return { footstepCount: 0, leadDir, guidanceCache: nextCache };
  }

  const fadeProgress = Math.max(0.04, Math.min(1, (stallSec - OBJECTIVE_HINT_STALL_SEC) / 2));
  const hintAlphaCap = 0.52 * fadeProgress;

  const slice = tiles.slice(2, Math.min(tiles.length, 15));
  if (slice.length === 0) {
    return { footstepCount: 0, leadDir, guidanceCache: nextCache };
  }

  const waveStep = (nowMs / 1000) * 6;
  let markerIdx = 0;
  let accumPx = 0;
  let prevPt = { x: slice[0].tx * TILE_SIZE + 8, y: slice[0].ty * TILE_SIZE + 8 };

  const drawFootprintAt = (worldX, worldY, dirX, dirY, stepParity, seqIdx) => {
    const len = Math.hypot(dirX, dirY) || 1;
    const ux = dirX / len;
    const uy = dirY / len;
    const perpX = -uy;
    const perpY = ux;
    const latOffset = stepParity % 2 === 0 ? -3.5 : 3.5;

    const fx = Math.round(worldX + perpX * latOffset - camX);
    const fy = Math.round(worldY + perpY * latOffset - camY);
    if (fx < -8 || fx > GAME_WIDTH + 8 || fy < -8 || fy > GAME_HEIGHT + 8) return;

    const phaseDist = ((seqIdx - waveStep) % 8 + 8) % 8;
    const brightness = phaseDist < 2.5 ? 0.94 : 0.56 + 0.14 * Math.sin(phaseDist);

    ctx.save();
    ctx.globalAlpha = brightness * hintAlphaCap;
    ctx.translate(fx, fy);
    ctx.rotate(Math.atan2(uy, ux) + Math.PI * 0.5);

    ctx.fillStyle = '#1E1619';
    ctx.fillRect(-3, -4, 5, 7);
    ctx.fillStyle = '#D48E24';
    ctx.fillRect(-2, -3, 3, 5);
    ctx.fillStyle = '#F7C844';
    ctx.fillRect(-2, -2, 3, 3);
    ctx.fillStyle = '#FFF099';
    ctx.fillRect(-1, -3, 2, 2);
    ctx.fillRect(-1, 1, 1, 1);

    ctx.restore();
    markerIdx += 1;
  };

  const nextPt0 = slice.length > 1
    ? { x: slice[1].tx * TILE_SIZE + 8, y: slice[1].ty * TILE_SIZE + 8 }
    : { x: activeWp.x, y: activeWp.y };
  drawFootprintAt(prevPt.x, prevPt.y, nextPt0.x - prevPt.x, nextPt0.y - prevPt.y, 0, 0);

  for (let i = 1; i < slice.length && markerIdx < 8; i += 1) {
    const curPt = { x: slice[i].tx * TILE_SIZE + 8, y: slice[i].ty * TILE_SIZE + 8 };
    const segDx = curPt.x - prevPt.x;
    const segDy = curPt.y - prevPt.y;
    const segLen = Math.hypot(segDx, segDy);
    accumPx += segLen;
    if (accumPx >= 24) {
      accumPx -= 24;
      drawFootprintAt(curPt.x, curPt.y, segDx, segDy, markerIdx, markerIdx);
    }
    prevPt = curPt;
  }

  return { footstepCount: markerIdx, leadDir, guidanceCache: nextCache };
}

export function renderWaypointCompass(ctx, waypointImg, wp, smoothProd, camX, camY, nowMs) {
  const dist = Math.hypot(wp.x - smoothProd.x, wp.y - smoothProd.y);
  if (dist <= 48) return;

  const wpScreenX = wp.x - camX;
  const wpScreenY = wp.y - camY;
  const inset = 18;
  const bob = Math.sin(nowMs * 0.008) * 2.5;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  const ringColor =
    wp.kind === 'switch' || wp.kind === 'timed_switch'
      ? '#F7C844'
      : wp.kind === 'checkpoint'
        ? '#B8D474'
        : '#FFF099';

  if (
    wpScreenX >= inset + 8 &&
    wpScreenX <= GAME_WIDTH - inset - 8 &&
    wpScreenY >= inset + 16 &&
    wpScreenY <= GAME_HEIGHT - inset - 8
  ) {
    const ix = Math.round(wpScreenX);
    const iy = Math.round(wpScreenY - 22 + bob);
    if (waypointImg) {
      ctx.translate(ix, iy);
      ctx.rotate(Math.PI);
      ctx.drawImage(waypointImg, -8, -8, 16, 16);
    }
    ctx.restore();
    return;
  }

  const pScreenX = smoothProd.x - camX;
  const pScreenY = smoothProd.y - camY - 12;
  const dx = wpScreenX - pScreenX;
  const dy = wpScreenY - pScreenY;

  const minX = inset;
  const maxX = GAME_WIDTH - inset;
  const minY = inset;
  const maxY = GAME_HEIGHT - inset;

  let t = Infinity;
  if (dx > 0.001) t = Math.min(t, (maxX - pScreenX) / dx);
  else if (dx < -0.001) t = Math.min(t, (minX - pScreenX) / dx);
  if (dy > 0.001) t = Math.min(t, (maxY - pScreenY) / dy);
  else if (dy < -0.001) t = Math.min(t, (minY - pScreenY) / dy);
  if (!Number.isFinite(t)) t = 1;

  const edgeX = Math.round(Math.max(minX, Math.min(maxX, pScreenX + dx * t)));
  const edgeY = Math.round(Math.max(minY, Math.min(maxY, pScreenY + dy * t)));

  ctx.fillStyle = 'rgba(18, 13, 20, 0.86)';
  ctx.beginPath();
  ctx.arc(edgeX, edgeY, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const rot = Math.atan2(dx, -dy);
  ctx.translate(edgeX, edgeY);
  ctx.rotate(rot);
  if (waypointImg) {
    ctx.drawImage(waypointImg, -8, -8, 16, 16);
  } else {
    ctx.fillStyle = ringColor;
    ctx.fillRect(-3, -5, 6, 10);
  }
  ctx.restore();
}

export function computeCappedGuiltTags(visibleShadows, smoothProd, phase, camX, camY, nowMs) {
  if (visibleShadows.length === 0) return [];

  const prodSx = smoothProd.x - camX;
  const prodSy = smoothProd.y - camY - 12;
  const result = [];
  const placedBoxes = [];

  const placeBox = (rawX, rawY, text, isAccent) => {
    const estW = Math.max(46, text.length * 8 + 14);
    const estH = 18;
    const minXBound = estW * 0.5 + 4;
    const maxXBound = GAME_WIDTH - estW * 0.5 - 4;
    const minYBound = estH * 0.5 + 4;
    const maxYBound =
      phase === 'SELF_COLLAPSE' || phase === 'ENCIRCLEMENT_STUN'
        ? Math.min(GAME_HEIGHT - estH * 0.5 - 4, Math.floor(GAME_HEIGHT * 0.72) - estH * 0.5)
        : GAME_HEIGHT - estH * 0.5 - 4;
    let px = Math.max(minXBound, Math.min(maxXBound, rawX));
    let py = Math.max(minYBound, Math.min(maxYBound, rawY));

    for (let pass = 0; pass < 4; pass += 1) {
      for (const box of placedBoxes) {
        const overlapX = (estW + box.w) * 0.5 + 4 - Math.abs(px - box.x);
        const overlapY = (estH + box.h) * 0.5 + 3 - Math.abs(py - box.y);
        if (overlapX > 0 && overlapY > 0) {
          if (overlapX < overlapY * 1.4) {
            px += px <= box.x ? -overlapX * 0.65 : overlapX * 0.65;
            px = Math.max(minXBound, Math.min(maxXBound, px));
          }
          if ((estH + box.h) * 0.5 + 3 - Math.abs(py - box.y) > 0) {
            py += py <= box.y ? -overlapY * 0.7 : overlapY * 0.7;
            py = Math.max(minYBound, Math.min(maxYBound, py));
          }
        }
      }
    }

    placedBoxes.push({ x: px, y: py, w: estW, h: estH });
    result.push({
      text,
      nx: px / GAME_WIDTH,
      ny: py / GAME_HEIGHT,
      accent: isAccent,
    });
  };

  if (phase === 'PLAYING') {
    const nearest = [...visibleShadows]
      .sort(
        (a, b) =>
          Math.hypot(a.x - smoothProd.x, a.y - smoothProd.y) -
          Math.hypot(b.x - smoothProd.x, b.y - smoothProd.y)
      )
      .slice(0, 4);

    nearest.forEach((item, idx) => {
      const tagIdx = Number.isInteger(item.tagIdx) ? item.tagIdx : idx;
      const text = SHADOW_GUILT_TAGS[tagIdx % SHADOW_GUILT_TAGS.length];
      if (text) {
        placeBox(item.sx, item.sy - 34, text, idx % 2 === 1);
      }
    });
    return result;
  }

  const cycle = Math.floor(nowMs / 1000);
  const count = Math.min(8, Math.max(6, Math.min(8, visibleShadows.length)));
  for (let k = 0; k < count; k += 1) {
    const angle = -Math.PI * 0.5 + (k * Math.PI * 2) / count;
    const radiusX = 96 + (k % 2) * 12;
    const radiusY = 66 + (k % 2) * 8;
    const rx = prodSx + Math.cos(angle) * radiusX;
    const ry = prodSy + Math.sin(angle) * radiusY;
    const text = SHADOW_GUILT_TAGS[(k + cycle) % SHADOW_GUILT_TAGS.length];
    if (text) {
      placeBox(rx, ry, text, k % 2 === 0);
    }
  }
  return result;
}
