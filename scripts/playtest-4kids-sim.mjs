// scripts/playtest-4kids-sim.mjs
// v4.1 Clumsy 4-Kid Cooperative Simulator (`npm.cmd run test:kids`)
// Runs 20 deterministic seeded 4-player groups across PROLOGUE -> STAGE_1_1..STAGE_4_2 -> EPILOGUE -> COMPLETE
// using the real authoritative GameSim at 30Hz with realistic youth reaction lag (180-420ms),
// idle hesitation, opposite-direction mispresses, cost-aware Dijkstra navigation,
// Stage 1 golden bait detour, Stage 2 loop-pocket carobs & timed-gate urgency,
// Stage 3 counter-wind steering & rock-shelter pauses, and Stage 4-2 Self-Collapse -> Father Rescue.

import assert from 'node:assert/strict';
import {
  DIR_BIT,
  FX_EVENTS,
  MAP_TILE_HEIGHT,
  MAP_TILE_WIDTH,
  STAGE_CONFIG,
  TILE_SIZE,
  WIND_VECTORS_8,
  createMulberry32,
  getAssignedDirections,
} from '../shared/constants.mjs';
import { S2C_TYPES, validateServerMessage } from '../shared/protocol.mjs';
import { GameSim } from '../server/game-sim.mjs';

const DT = 1 / 30;
const GROUPS = 20;
const MAX_SIM_SEC_PER_GROUP = 18 * 60; // hard upper timeout per group (18 simulated min)
const LUXURY_BAIT_TYPES = new Set([
  'luxury_chest',
  'wine_table',
  'feast_cart',
  'party_dancer',
  'temptress',
]);

class MinHeap {
  constructor() {
    this.items = [];
  }
  push(node) {
    this.items.push(node);
    let i = this.items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.items[p].cost <= this.items[i].cost) break;
      const tmp = this.items[p];
      this.items[p] = this.items[i];
      this.items[i] = tmp;
      i = p;
    }
  }
  pop() {
    if (this.items.length === 0) return null;
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      const len = this.items.length;
      while (true) {
        let best = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < len && this.items[l].cost < this.items[best].cost) best = l;
        if (r < len && this.items[r].cost < this.items[best].cost) best = r;
        if (best === i) break;
        const tmp = this.items[i];
        this.items[i] = this.items[best];
        this.items[best] = tmp;
        i = best;
      }
    }
    return top;
  }
  get size() {
    return this.items.length;
  }
}

function buildHazardCostGrid(sim, w, h) {
  const total = w * h;
  const extraCost = new Uint16Array(total);
  const col = sim.mapData?.layers?.collision;
  const isStage3 = sim.stage.startsWith('STAGE_3');

  // In Stage 3, prefer center corridor tiles over wall-hugging outer tiles near cactus belts
  if (isStage3 && col) {
    for (let ty = 1; ty < h - 1; ty += 1) {
      for (let tx = 1; tx < w - 1; tx += 1) {
        const idx = ty * w + tx;
        if (col[idx] === 1) continue;
        if (
          col[(ty - 1) * w + tx] === 1 ||
          col[(ty + 1) * w + tx] === 1 ||
          col[ty * w + (tx - 1)] === 1 ||
          col[ty * w + (tx + 1)] === 1
        ) {
          extraCost[idx] += 8;
        }
      }
    }
  }

  for (const ent of sim.entities) {
    if (ent.hidden) continue;

    if (ent.type === 'cactus') {
      const tx0 = Math.max(0, Math.floor((ent.x - 22) / TILE_SIZE));
      const tx1 = Math.min(w - 1, Math.floor((ent.x + 22) / TILE_SIZE));
      const ty0 = Math.max(0, Math.floor((ent.y - 22) / TILE_SIZE));
      const ty1 = Math.min(h - 1, Math.floor((ent.y + 22) / TILE_SIZE));
      for (let ty = ty0; ty <= ty1; ty += 1) {
        for (let tx = tx0; tx <= tx1; tx += 1) {
          const px = tx * TILE_SIZE + 8;
          const py = ty * TILE_SIZE + 8;
          const d = Math.hypot(px - ent.x, py - ent.y);
          if (d <= 15) {
            extraCost[ty * w + tx] += 220;
          } else if (d <= 22) {
            extraCost[ty * w + tx] += 24;
          }
        }
      }
    } else if (ent.type === 'crumble_tile' && ent.state === 'open_pit') {
      const tx = Math.max(0, Math.min(w - 1, Math.floor(ent.x / TILE_SIZE)));
      const ty = Math.max(0, Math.min(h - 1, Math.floor(ent.y / TILE_SIZE)));
      extraCost[ty * w + tx] += 240;
    } else if (ent.type === 'pursuer_creditor') {
      const tx0 = Math.max(0, Math.floor((ent.x - 36) / TILE_SIZE));
      const tx1 = Math.min(w - 1, Math.floor((ent.x + 36) / TILE_SIZE));
      const ty0 = Math.max(0, Math.floor((ent.y - 36) / TILE_SIZE));
      const ty1 = Math.min(h - 1, Math.floor((ent.y + 36) / TILE_SIZE));
      for (let ty = ty0; ty <= ty1; ty += 1) {
        for (let tx = tx0; tx <= tx1; tx += 1) {
          const px = tx * TILE_SIZE + 8;
          const py = ty * TILE_SIZE + 8;
          if (Math.hypot(px - ent.x, py - ent.y) <= 36) {
            extraCost[ty * w + tx] += 150;
          }
        }
      }
    } else if (ent.type === 'sand_whirlwind' && ent.state === 'active') {
      const tx0 = Math.max(0, Math.floor((ent.x - 26) / TILE_SIZE));
      const tx1 = Math.min(w - 1, Math.floor((ent.x + 26) / TILE_SIZE));
      const ty0 = Math.max(0, Math.floor((ent.y - 26) / TILE_SIZE));
      const ty1 = Math.min(h - 1, Math.floor((ent.y + 26) / TILE_SIZE));
      for (let ty = ty0; ty <= ty1; ty += 1) {
        for (let tx = tx0; tx <= tx1; tx += 1) {
          const px = tx * TILE_SIZE + 8;
          const py = ty * TILE_SIZE + 8;
          if (Math.hypot(px - ent.x, py - ent.y) <= 26) {
            extraCost[ty * w + tx] += 110;
          }
        }
      }
    } else if ((ent.type === 'bouncer_guard' || ent.type === 'creditor') && ent.hasVisionCone) {
      const r = ent.visionRange || 92;
      const cosHalf = Math.cos(((ent.visionHalfAngleDeg || 28) * Math.PI) / 180);
      const fx = ent.facing === 'right' ? 1 : ent.facing === 'left' ? -1 : 0;
      const fy = ent.facing === 'down' ? 1 : ent.facing === 'up' ? -1 : 0;
      const tx0 = Math.max(0, Math.floor((ent.x - r) / TILE_SIZE));
      const tx1 = Math.min(w - 1, Math.floor((ent.x + r) / TILE_SIZE));
      const ty0 = Math.max(0, Math.floor((ent.y - r) / TILE_SIZE));
      const ty1 = Math.min(h - 1, Math.floor((ent.y + r) / TILE_SIZE));
      for (let ty = ty0; ty <= ty1; ty += 1) {
        for (let tx = tx0; tx <= tx1; tx += 1) {
          const px = tx * TILE_SIZE + 8;
          const py = ty * TILE_SIZE + 8;
          const dx = px - ent.x;
          const dy = py - ent.y;
          const d = Math.hypot(dx, dy);
          if (d <= 22 || (d <= r && (dx * fx + dy * fy) / d >= cosHalf)) {
            extraCost[ty * w + tx] += 95;
          }
        }
      }
    } else if (ent.type === 'rolling_barrel') {
      const tx0 = Math.max(0, Math.floor((ent.x - 22) / TILE_SIZE));
      const tx1 = Math.min(w - 1, Math.floor((ent.x + 22) / TILE_SIZE));
      const ty0 = Math.max(0, Math.floor((ent.y - 22) / TILE_SIZE));
      const ty1 = Math.min(h - 1, Math.floor((ent.y + 22) / TILE_SIZE));
      for (let ty = ty0; ty <= ty1; ty += 1) {
        for (let tx = tx0; tx <= tx1; tx += 1) {
          const px = tx * TILE_SIZE + 8;
          const py = ty * TILE_SIZE + 8;
          if (Math.hypot(px - ent.x, py - ent.y) <= 22) {
            extraCost[ty * w + tx] += 80;
          }
        }
      }
    }
  }

  return extraCost;
}

function computeCostAwareTarget(sim, goalX, goalY) {
  const map = sim.mapData;
  if (!map?.layers?.collision) return { x: goalX, y: goalY, nextTile: { x: goalX, y: goalY } };
  const w = map.width || MAP_TILE_WIDTH;
  const h = map.height || MAP_TILE_HEIGHT;
  const col = map.layers.collision;

  const sx = Math.max(0, Math.min(w - 1, Math.floor(sim.prodigal.x / TILE_SIZE)));
  const sy = Math.max(0, Math.min(h - 1, Math.floor(sim.prodigal.y / TILE_SIZE)));
  const gx = Math.max(0, Math.min(w - 1, Math.floor(goalX / TILE_SIZE)));
  const gy = Math.max(0, Math.min(h - 1, Math.floor(goalY / TILE_SIZE)));
  if (sx === gx && sy === gy) return { x: goalX, y: goalY, nextTile: { x: goalX, y: goalY } };

  const closedGates = sim.entities.filter(
    (e) => !e.hidden && (e.type === 'gate_door' || e.type === 'timed_gate') && e.state === 'closed'
  );
  const extraCost = buildHazardCostGrid(sim, w, h);

  const total = w * h;
  const dist = new Int32Array(total).fill(0x3fffffff);
  const parent = new Int32Array(total).fill(-1);
  const startIdx = sy * w + sx;
  const goalIdx = gy * w + gx;

  dist[startIdx] = 0;
  const heap = new MinHeap();
  heap.push({ idx: startIdx, cost: 0 });
  let found = false;

  while (heap.size > 0) {
    const { idx: cur, cost } = heap.pop();
    if (cost > dist[cur]) continue;
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const cx = cur % w;
    const cy = Math.floor(cur / w);
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (col[nIdx] === 1) continue;
      const px = nx * TILE_SIZE + 8;
      const py = ny * TILE_SIZE + 8;
      let blocked = false;
      for (const g of closedGates) {
        if (Math.abs(px - g.x) <= 16 && py >= g.y - 14 && py <= g.y + 4) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      const nextCost = cost + 10 + extraCost[nIdx];
      if (nextCost < dist[nIdx]) {
        dist[nIdx] = nextCost;
        parent[nIdx] = cur;
        heap.push({ idx: nIdx, cost: nextCost });
      }
    }
  }

  if (!found) return { x: goalX, y: goalY, nextTile: { x: goalX, y: goalY } };

  const trace = [];
  let cursor = goalIdx;
  while (cursor !== -1 && cursor !== startIdx) {
    trace.push(cursor);
    cursor = parent[cursor];
  }
  trace.reverse();

  const firstIdx = trace[0] ?? goalIdx;
  const firstTile = {
    x: (firstIdx % w) * TILE_SIZE + 8,
    y: Math.floor(firstIdx / w) * TILE_SIZE + 8,
  };

  let lookIdx = firstIdx;
  const maxLook = sim.stage.startsWith('STAGE_3') ? 1 : 2;
  const candIdx = trace[Math.min(maxLook, trace.length - 1)] ?? goalIdx;
  const candX = (candIdx % w) * TILE_SIZE + 8;
  const candY = Math.floor(candIdx / w) * TILE_SIZE + 8;

  if (
    extraCost[candIdx] < 80 &&
    sim.hasLineOfSight(sim.prodigal.x, sim.prodigal.y, candX, candY)
  ) {
    lookIdx = candIdx;
  }

  const tx = lookIdx % w;
  const ty = Math.floor(lookIdx / w);
  return { x: tx * TILE_SIZE + 8, y: ty * TILE_SIZE + 8, nextTile: firstTile };
}

function chooseNavigationTarget(sim, baitCooldowns, elapsedSec) {
  const wp = sim.computeActiveWaypoint();
  if (!wp) return { x: sim.prodigal.x, y: sim.prodigal.y };

  const timedGateUrgent = sim.entities.some(
    (e) => !e.hidden && e.type === 'timed_gate' && e.state === 'open' && !e.latched
  );

  // Stage 1: irresistibly detour up to 95px toward reachable golden luxury bait (especially chests/wine/carts)
  if (sim.stage.startsWith('STAGE_1') && !timedGateUrgent) {
    const reachable = sim.computeReachableMaskFrom(sim.prodigal.x, sim.prodigal.y);
    const w = sim.mapData?.width || MAP_TILE_WIDTH;
    let bestBait = null;
    let bestDist = 95;
    for (const ent of sim.entities) {
      if (ent.hidden || !LUXURY_BAIT_TYPES.has(ent.type)) continue;
      if (ent.type === 'luxury_chest' && ent.state === 'opened') continue;
      if ((baitCooldowns.get(ent.id) || 0) > elapsedSec) continue;
      if (reachable) {
        const tx = Math.max(0, Math.min(w - 1, Math.floor(ent.x / TILE_SIZE)));
        const ty = Math.max(0, Math.min(w - 1, Math.floor(ent.y / TILE_SIZE)));
        if (reachable[ty * w + tx] !== 1) continue;
      }
      const d = Math.hypot(ent.x - sim.prodigal.x, ent.y - sim.prodigal.y);
      if (d < bestDist) {
        bestDist = d;
        bestBait = ent;
      }
    }
    if (bestBait) {
      return { x: bestBait.x, y: bestBait.y };
    }
  }

  // Stage 2: duck into reachable 2-entrance loop pigpen pockets (<= 165px) for carobs when hungry
  if (sim.stage.startsWith('STAGE_2') && (sim.stats?.hunger ?? 100) <= 76 && !timedGateUrgent) {
    const reachable = sim.computeReachableMaskFrom(sim.prodigal.x, sim.prodigal.y);
    const w = sim.mapData?.width || MAP_TILE_WIDTH;
    const pursuer = sim.entities.find((e) => !e.hidden && e.type === 'pursuer_creditor');
    let bestCarob = null;
    let bestDist = 165;
    for (const ent of sim.entities) {
      if (ent.hidden || ent.type !== 'carob_pod' || ent.state === 'eaten') continue;
      if (reachable) {
        const tx = Math.max(0, Math.min(w - 1, Math.floor(ent.x / TILE_SIZE)));
        const ty = Math.max(0, Math.min(w - 1, Math.floor(ent.y / TILE_SIZE)));
        if (reachable[ty * w + tx] !== 1) continue;
      }
      if (
        pursuer &&
        (sim.stats?.hunger ?? 100) >= 32 &&
        Math.hypot(ent.x - pursuer.x, ent.y - pursuer.y) < 44
      ) {
        continue;
      }
      const d = Math.hypot(ent.x - sim.prodigal.x, ent.y - sim.prodigal.y);
      if (d < bestDist) {
        bestDist = d;
        bestCarob = ent;
      }
    }
    if (bestCarob) {
      return { x: bestCarob.x, y: bestCarob.y };
    }
  }

  return wp;
}

function simulateGroup(groupIdx) {
  const seed = 20261129 + groupIdx * 97;
  const rng = createMulberry32(seed);

  const telemetry = {
    preThroneWealth: null,
    luxuryPickups: 0,
    billBombs: 0,
    pursuerEngaged: false,
    stage3CounterWindTicks: 0,
    thornStuns: 0,
    whirlwindTeleports: 0,
    sawSelfCollapse: false,
    sawEncirclement96: false,
    sawGracePath: false,
    sawDawnEmbrace: false,
    lanternEvents: 0,
    validationErrors: 0,
  };

  const sim = new GameSim({
    roomCode: `K${String(groupIdx + 1).padStart(3, '0')}`,
    teamName: `수련회${groupIdx + 1}조`,
    roleSeed: seed,
    windSeed: seed + 13,
    playerCount: 4,
    initialStage: 'PROLOGUE',
    skipBriefing: false,
    onEvent: (evt) => {
      if (evt.type === 'fx_event') {
        const check = validateServerMessage({ type: S2C_TYPES.FX_EVENT, ...evt.payload });
        if (!check.ok) telemetry.validationErrors += 1;
        const fx = evt.payload?.fx;
        if (fx === FX_EVENTS.LUXURY_PICKUP) telemetry.luxuryPickups += 1;
        else if (fx === FX_EVENTS.BILL_BOMB) telemetry.billBombs += 1;
        else if (fx === FX_EVENTS.THORN_STUN || fx === FX_EVENTS.CACTUS_BOUNCE) telemetry.thornStuns += 1;
        else if (fx === FX_EVENTS.WHIRLWIND_TELEPORT) telemetry.whirlwindTeleports += 1;
        else if (fx === FX_EVENTS.SELF_COLLAPSE) telemetry.sawSelfCollapse = true;
        else if (fx === FX_EVENTS.GRACE_PATH_CLEAVE) telemetry.sawGracePath = true;
        else if (fx === FX_EVENTS.DAWN_EMBRACE) telemetry.sawDawnEmbrace = true;
        if (String(fx || '').includes('LANTERN')) telemetry.lanternEvents += 1;
      } else if (evt.type === 'narrative_event') {
        const check = validateServerMessage({ type: S2C_TYPES.NARRATIVE_EVENT, ...evt.payload });
        if (!check.ok) telemetry.validationErrors += 1;
        if (String(evt.payload?.eventKey || '').includes('lantern')) {
          telemetry.lanternEvents += 1;
        }
      } else if (evt.type === 'comic_state') {
        const check = validateServerMessage({ type: S2C_TYPES.COMIC_STATE, ...evt.payload });
        if (!check.ok) telemetry.validationErrors += 1;
      }
    },
  });

  // Per-kid latency/hesitation profile (160..340ms reaction delay)
  const kidState = Array.from({ length: 4 }, (_, slot) => ({
    slot,
    lagSec: 0.16 + rng() * 0.18,
    lagTimer: 0,
    pauseTimer: 0,
    mispressTimer: 0,
    heldDir: null,
  }));

  const baitCooldowns = new Map();
  let prevPromptKey = '';
  let promptWaitSec = 0;
  let totalWallSec = 0;
  let bfsRefreshSec = 0;
  let cachedAim = null;
  let maxStage2Retries = 0;
  let kneelPulse = false;
  let shelterPauseTimer = 0;
  let shelterPauseCooldown = 0;
  let prevStage = sim.stage;
  let prevPhase = sim.phase;

  const maxTicks = Math.round(MAX_SIM_SEC_PER_GROUP / DT);

  for (let tick = 0; tick < maxTicks && sim.stage !== 'COMPLETE'; tick += 1) {
    totalWallSec += DT;
    if (shelterPauseCooldown > 0) shelterPauseCooldown = Math.max(0, shelterPauseCooldown - DT);

    if (sim.stage !== prevStage) {
      baitCooldowns.clear();
      cachedAim = null;
      prevStage = sim.stage;
    }

    if (sim.stage === 'STAGE_1_2' && sim.phase === 'BANKRUPTCY_CLIMAX' && prevPhase !== 'BANKRUPTCY_CLIMAX') {
      telemetry.preThroneWealth = sim.stats.wealth;
    }
    if (sim.phase === 'SELF_COLLAPSE') {
      telemetry.sawSelfCollapse = true;
    }
    if (sim.phase === 'ENCIRCLEMENT_STUN' && sim.hordeList.length === 96) {
      telemetry.sawEncirclement96 = true;
    }

    if (sim.stage.startsWith('STAGE_2')) {
      if (sim.stageRetries > maxStage2Retries) {
        maxStage2Retries = sim.stageRetries;
      }
      if (sim.entities.some((e) => !e.hidden && e.type === 'pursuer_creditor')) {
        telemetry.pursuerEngaged = true;
      }
    }

    if (sim.stage.startsWith('STAGE_4')) {
      if (sim.entities.some((e) => e.type === 'memory_lantern')) {
        telemetry.lanternEvents += 1;
      }
    }

    // Periodically validate STATE_SNAPSHOT + on every phase change
    if (sim.phase !== prevPhase || tick % 15 === 0) {
      if (sim.mapData) {
        const snap = sim.getSnapshotPayload();
        const check = validateServerMessage({ type: S2C_TYPES.STATE_SNAPSHOT, ...snap });
        if (!check.ok) telemetry.validationErrors += 1;
      }
      prevPhase = sim.phase;
    }

    // 1) Handle Comic / Briefing / Repent prompts with 4-kid reading + talking stagger
    if (sim.activePromptId) {
      const pKey = `${sim.stage}:${sim.comicStepIndex}:${sim.activePromptId}`;
      if (pKey !== prevPromptKey) {
        prevPromptKey = pKey;
        const baseRead =
          sim.activePromptId === 'stage_briefing_confirm'
            ? 3.8 + rng() * 1.6
            : 3.6 + rng() * 1.6;
        promptWaitSec = baseRead;
      }
      promptWaitSec -= DT;
      if (promptWaitSec <= 0) {
        for (let s = 0; s < 4; s += 1) {
          if (!sim.confirmedSlots.has(s) && promptWaitSec <= -s * 0.4) {
            sim.handleSyncConfirm(s, sim.activePromptId);
          }
        }
      }
      sim.setActiveInputs({ UP: false, DOWN: false, LEFT: false, RIGHT: false }, [0, 0, 0, 0]);
      sim.step(DT);
      continue;
    }

    prevPromptKey = '';

    if (sim.phase !== 'PLAYING' || !sim.mapData) {
      sim.setActiveInputs({ UP: false, DOWN: false, LEFT: false, RIGHT: false }, [0, 0, 0, 0]);
      sim.step(DT);
      continue;
    }

    // Record Stage 1 luxury bait cooldowns when nearby so bots keep moving forward
    if (sim.stage.startsWith('STAGE_1')) {
      for (const ent of sim.entities) {
        if (!ent.hidden && LUXURY_BAIT_TYPES.has(ent.type)) {
          if (Math.hypot(ent.x - sim.prodigal.x, ent.y - sim.prodigal.y) <= 22) {
            baitCooldowns.set(ent.id, totalWallSec + 10.0);
          }
        }
      }
    }

    // 2) Stage 4 Kneel rising-edge mashing every 4 ticks
    if ((sim.guiltKneelSec || 0) > 0) {
      if (tick % 4 === 0) kneelPulse = !kneelPulse;
      const pulseDirs = kneelPulse
        ? { UP: true, DOWN: false, LEFT: true, RIGHT: false }
        : { UP: false, DOWN: true, LEFT: false, RIGHT: true };
      const slotMasks = [0, 0, 0, 0];
      const bySlot = getAssignedDirections(4, sim.stage, undefined, sim.roleSeed);
      for (let s = 0; s < 4; s += 1) {
        for (const d of bySlot[s] || []) {
          if (pulseDirs[d]) slotMasks[s] |= DIR_BIT[d];
        }
      }
      sim.setActiveInputs(pulseDirs, slotMasks);
      sim.step(DT);
      continue;
    }

    // 3) Clumsy 4-Kid Cost-Aware Dijkstra steering
    bfsRefreshSec -= DT;
    if (bfsRefreshSec <= 0 || !cachedAim) {
      bfsRefreshSec = sim.stage.startsWith('STAGE_3') ? 0.16 : 0.38;
      const target = chooseNavigationTarget(sim, baitCooldowns, totalWallSec);
      cachedAim = computeCostAwareTarget(sim, target.x, target.y);
    }

    const dx = cachedAim.x - sim.prodigal.x;
    const dy = cachedAim.y - sim.prodigal.y;
    const distAim = Math.hypot(dx, dy);

    // Wait briefly at open_pit crumble edge before crossing
    const openPitAhead = sim.entities.some(
      (e) =>
        !e.hidden &&
        e.type === 'crumble_tile' &&
        e.state === 'open_pit' &&
        Math.hypot(e.x - (cachedAim.nextTile?.x ?? cachedAim.x), e.y - (cachedAim.nextTile?.y ?? cachedAim.y)) <= 18 &&
        Math.hypot(e.x - sim.prodigal.x, e.y - sim.prodigal.y) <= 26
    );
    if (openPitAhead) {
      sim.setActiveInputs({ UP: false, DOWN: false, LEFT: false, RIGHT: false }, [0, 0, 0, 0]);
      sim.step(DT);
      continue;
    }

    const desiredDirs = new Set();
    if (sim.stage.startsWith('STAGE_3')) {
      const ux = distAim > 0.001 ? dx / distAim : 0;
      const uy = distAim > 0.001 ? dy / distAim : 0;
      const wind = WIND_VECTORS_8.find((w) => w.id === sim.stats?.windDir);

      if (
        sim.stats?.inShelter &&
        wind &&
        ux * wind.dx + uy * wind.dy < -0.45 &&
        shelterPauseCooldown <= 0
      ) {
        shelterPauseTimer = 0.6;
        shelterPauseCooldown = 14.0;
      }

      if (shelterPauseTimer > 0) {
        shelterPauseTimer -= DT;
        sim.setActiveInputs({ UP: false, DOWN: false, LEFT: false, RIGHT: false }, [0, 0, 0, 0]);
        sim.step(DT);
        continue;
      }

      if (!sim.stats?.inShelter && wind) {
        telemetry.stage3CounterWindTicks += 1;
        const steerX = ux * 84 - wind.dx * STAGE_CONFIG.STAGE_3.SANDSTORM_PUSH_SPEED * 0.92;
        const steerY = uy * 84 - wind.dy * STAGE_CONFIG.STAGE_3.SANDSTORM_PUSH_SPEED * 0.92;
        if (Math.abs(steerX) > 10) desiredDirs.add(steerX > 0 ? 'RIGHT' : 'LEFT');
        if (Math.abs(steerY) > 10) desiredDirs.add(steerY > 0 ? 'DOWN' : 'UP');
      } else {
        if (Math.abs(dx) > 4) desiredDirs.add(dx > 0 ? 'RIGHT' : 'LEFT');
        if (Math.abs(dy) > 4) desiredDirs.add(dy > 0 ? 'DOWN' : 'UP');
      }
    } else {
      if (Math.abs(dx) > 4) desiredDirs.add(dx > 0 ? 'RIGHT' : 'LEFT');
      if (Math.abs(dy) > 4) desiredDirs.add(dy > 0 ? 'DOWN' : 'UP');
    }

    if (desiredDirs.size === 0 && sim.goal) {
      const gx = sim.goal.x - sim.prodigal.x;
      const gy = sim.goal.y - sim.prodigal.y;
      if (Math.abs(gx) >= Math.abs(gy)) desiredDirs.add(gx >= 0 ? 'RIGHT' : 'LEFT');
      else desiredDirs.add(gy >= 0 ? 'DOWN' : 'UP');
    }

    const nearCrumble = sim.entities.some(
      (e) =>
        !e.hidden &&
        e.type === 'crumble_tile' &&
        Math.hypot(e.x - sim.prodigal.x, e.y - sim.prodigal.y) <= 24
    );
    const urgentTimedGate = sim.entities.some(
      (e) => !e.hidden && e.type === 'timed_gate' && e.state === 'open' && !e.latched
    );
    const pursuerClose =
      sim.stage.startsWith('STAGE_2') &&
      sim.entities.some(
        (e) =>
          !e.hidden &&
          e.type === 'pursuer_creditor' &&
          Math.hypot(e.x - sim.prodigal.x, e.y - sim.prodigal.y) <= 130
      );
    const shadowClose =
      sim.stage.startsWith('STAGE_4') &&
      sim.entities.some(
        (e) =>
          !e.hidden &&
          (e.type === 'accuser_shadow' || e.type === 'guilt_echo') &&
          Math.hypot(e.x - sim.prodigal.x, e.y - sim.prodigal.y) <= 88
      );
    const inWindDanger = sim.stage.startsWith('STAGE_3') && !sim.stats?.inShelter;
    const pauseProb = nearCrumble
      ? 0
      : urgentTimedGate || pursuerClose || shadowClose
        ? 0.02
        : inWindDanger
          ? 0.03
          : 0.09;
    const mispressProb = inWindDanger || urgentTimedGate || pursuerClose ? 0.03 : 0.05;

    const combined = { UP: false, DOWN: false, LEFT: false, RIGHT: false };
    const slotMasks = [0, 0, 0, 0];
    const assigned = getAssignedDirections(4, sim.stage, undefined, sim.roleSeed);

    for (let s = 0; s < 4; s += 1) {
      const kid = kidState[s];
      const myDirs = assigned[s] || [];
      const myWanted = myDirs.find((d) => desiredDirs.has(d)) || null;

      if (kid.pauseTimer > 0) {
        kid.pauseTimer -= DT;
        continue;
      }

      if (kid.mispressTimer > 0) {
        kid.mispressTimer -= DT;
        const wrongDir = myDirs[0];
        if (wrongDir) {
          combined[wrongDir] = true;
          slotMasks[s] |= DIR_BIT[wrongDir];
        }
        continue;
      }

      // Realistic idle hesitation + accidental opposite-direction tap per ~0.4s decision cadence
      if (tick % 12 === s * 3) {
        if (rng() < pauseProb) {
          kid.pauseTimer = 0.24 + rng() * 0.26;
          continue;
        }
        if (rng() < mispressProb) {
          kid.mispressTimer = 0.18 + rng() * 0.18;
          continue;
        }
      }

      // Reaction delay (180-420ms) when reacting to a newly needed direction
      if (myWanted !== kid.heldDir) {
        kid.lagTimer += DT;
        if (kid.lagTimer >= kid.lagSec) {
          kid.heldDir = myWanted;
          kid.lagTimer = 0;
        }
      } else {
        kid.lagTimer = 0;
      }

      if (kid.heldDir) {
        combined[kid.heldDir] = true;
        slotMasks[s] |= DIR_BIT[kid.heldDir];
      }
    }

    sim.setActiveInputs(combined, slotMasks);
    sim.step(DT);
  }

  return {
    groupIdx: groupIdx + 1,
    completed: sim.stage === 'COMPLETE',
    finalStage: sim.stage,
    totalMinutes: Number((totalWallSec / 60).toFixed(2)),
    activePlayMinutes: Number((sim.activePlayTimeMs / 60000).toFixed(2)),
    carobsEaten: sim.carobsEaten,
    hazardHits: sim.totalHazardHits,
    maxStage2Retries,
    ...telemetry,
  };
}

function main() {
  const results = [];
  for (let i = 0; i < GROUPS; i += 1) {
    results.push(simulateGroup(i));
  }

  const completedCount = results.filter((r) => r.completed).length;
  const avgMin = results.reduce((acc, r) => acc + r.totalMinutes, 0) / results.length;
  const avgActiveMin = results.reduce((acc, r) => acc + r.activePlayMinutes, 0) / results.length;
  const maxS2Retry = Math.max(...results.map((r) => r.maxStage2Retries));
  const minCarobs = Math.min(...results.map((r) => r.carobsEaten));
  const minLuxury = Math.min(...results.map((r) => r.luxuryPickups));
  const totalBombs = results.reduce((acc, r) => acc + r.billBombs, 0);
  const totalLanternEvents = results.reduce((acc, r) => acc + r.lanternEvents, 0);
  const totalValidationErrors = results.reduce((acc, r) => acc + r.validationErrors, 0);

  console.log(
    `[4-Kids Sim v4.1] Completed: ${completedCount}/${GROUPS} | Avg Total: ${avgMin.toFixed(2)}m | Avg Active: ${avgActiveMin.toFixed(2)}m | Min Carobs: ${minCarobs} | Min Luxury: ${minLuxury} | Bill Bombs: ${totalBombs} | Lantern Events: ${totalLanternEvents} | Max S2 Retries: ${maxS2Retry}`
  );
  for (const r of results) {
    console.log(
      `  - Team ${String(r.groupIdx).padStart(2, '0')}: ${r.completed ? 'CLEAR' : `FAIL(${r.finalStage})`} | total=${r.totalMinutes}m active=${r.activePlayMinutes}m preThroneWealth=${r.preThroneWealth} luxury=${r.luxuryPickups} bombs=${r.billBombs} carobs=${r.carobsEaten} s2Retries=${r.maxStage2Retries} windTicks=${r.stage3CounterWindTicks} collapse=${r.sawSelfCollapse}`
    );
  }

  assert.equal(completedCount, GROUPS, `Expected 20/20 teams to complete, got ${completedCount}/${GROUPS}`);
  assert.ok(
    avgMin >= 8.0 && avgMin <= 11.0,
    `Expected average total playtime in [8.0, 11.0] min for youth retreat pacing, got ${avgMin.toFixed(2)}m`
  );
  assert.ok(
    results.every((r) => r.preThroneWealth !== null && r.preThroneWealth < 0),
    'R2: Expected all 20 teams to arrive at STAGE_1_2 Golden Throne already in debt (preThroneWealth < 0)'
  );
  assert.ok(minLuxury >= 1 && totalBombs >= 20, 'R2: Expected Stage 1 luxury pickups and bill bombs');
  assert.ok(
    results.every((r) => r.pursuerEngaged) && minCarobs >= 1,
    'R3: Expected Stage 2 pursuer_creditor engagement and carob loop pickups on all 20 teams'
  );
  assert.ok(
    results.every((r) => r.stage3CounterWindTicks > 0),
    'R3: Expected Stage 3 counter-wind steering on all 20 teams'
  );
  assert.ok(
    results.every((r) => r.sawSelfCollapse && r.sawEncirclement96 && r.sawGracePath && r.sawDawnEmbrace),
    'R5: Expected Stage 4-2 SELF_COLLAPSE -> 96-shadow ENCIRCLEMENT_STUN -> GRACE_PATH_CLEAVE -> DAWN_EMBRACE on all 20 teams'
  );
  assert.equal(totalLanternEvents, 0, `R1: Expected 0 memory_lantern events, got ${totalLanternEvents}`);
  assert.equal(totalValidationErrors, 0, `Expected 0 protocol validation errors, got ${totalValidationErrors}`);

  console.log('[OK] All 20 clumsy 4-kid teams cleared 100% of v4.1 mechanics within the 8.0-11.0 min target window!');
}

main();
