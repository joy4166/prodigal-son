// scripts/playtest-4kids-sim.mjs
// v4.0 Clumsy 4-Kid Cooperative Simulator (`npm.cmd run test:kids`)
// Runs 20 deterministic seeded 4-player groups across PROLOGUE -> STAGE_1_1..STAGE_4_2 -> EPILOGUE -> COMPLETE
// using the real authoritative GameSim at 30Hz with realistic youth reaction lag (180-420ms),
// idle hesitation (35% start/corner pauses), and 8% opposite-direction mispresses.

import assert from 'node:assert/strict';
import {
  DIR_BIT,
  DIRS,
  MAP_TILE_HEIGHT,
  MAP_TILE_WIDTH,
  TILE_SIZE,
  createMulberry32,
  getAssignedDirections,
} from '../shared/constants.mjs';
import { GameSim } from '../server/game-sim.mjs';

const DT = 1 / 30;
const GROUPS = 20;
const MAX_SIM_SEC_PER_GROUP = 18 * 60; // hard upper timeout per group (18 simulated min)

const OPPOSITE_DIR = Object.freeze({
  UP: 'DOWN',
  DOWN: 'UP',
  LEFT: 'RIGHT',
  RIGHT: 'LEFT',
});

function computeBfsNextTarget(sim, goalX, goalY) {
  const map = sim.mapData;
  if (!map?.layers?.collision) return { x: goalX, y: goalY };
  const w = map.width || MAP_TILE_WIDTH;
  const h = map.height || MAP_TILE_HEIGHT;
  const col = map.layers.collision;

  const sx = Math.max(0, Math.min(w - 1, Math.floor(sim.prodigal.x / TILE_SIZE)));
  const sy = Math.max(0, Math.min(h - 1, Math.floor(sim.prodigal.y / TILE_SIZE)));
  const gx = Math.max(0, Math.min(w - 1, Math.floor(goalX / TILE_SIZE)));
  const gy = Math.max(0, Math.min(h - 1, Math.floor(goalY / TILE_SIZE)));
  if (sx === gx && sy === gy) return { x: goalX, y: goalY };

  const closedGates = sim.entities.filter(
    (e) => !e.hidden && (e.type === 'gate_door' || e.type === 'timed_gate') && e.state === 'closed'
  );

  const total = w * h;
  const visited = new Uint8Array(total);
  const parent = new Int32Array(total).fill(-1);
  const startIdx = sy * w + sx;
  const goalIdx = gy * w + gx;
  const queue = [startIdx];
  visited[startIdx] = 1;
  let head = 0;
  let found = false;

  while (head < queue.length) {
    const cur = queue[head++];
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
      if (visited[nIdx] || col[nIdx] === 1) continue;
      const px = nx * TILE_SIZE + 8;
      const py = ny * TILE_SIZE + 8;
      let blocked = false;
      for (const g of closedGates) {
        if (Math.abs(px - g.x) <= 16 && py >= g.y - 14 && py <= g.y + 2) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      visited[nIdx] = 1;
      parent[nIdx] = cur;
      queue.push(nIdx);
    }
  }

  if (!found) return { x: goalX, y: goalY };

  const trace = [];
  let cursor = goalIdx;
  while (cursor !== -1 && cursor !== startIdx) {
    trace.push(cursor);
    cursor = parent[cursor];
  }
  trace.reverse();

  // Aim 2 tiles ahead on BFS trace when clear to avoid zig-zag jitter
  const lookIdx = trace[Math.min(2, trace.length - 1)] ?? goalIdx;
  const tx = lookIdx % w;
  const ty = Math.floor(lookIdx / w);
  return { x: tx * TILE_SIZE + 8, y: ty * TILE_SIZE + 8 };
}

function chooseNavigationTarget(sim) {
  const wp = sim.computeActiveWaypoint();
  if (!wp) return { x: sim.prodigal.x, y: sim.prodigal.y };

  // In Stage 2, naturally detour up to 92px toward nearby active carob_pods if hunger <= 72
  if (sim.stage.startsWith('STAGE_2') && (sim.stats?.hunger ?? 100) <= 72) {
    let bestCarob = null;
    let bestDist = 92;
    for (const ent of sim.entities) {
      if (ent.hidden || ent.type !== 'carob_pod' || ent.state === 'eaten') continue;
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

  const sim = new GameSim({
    roomCode: `K${String(groupIdx + 1).padStart(3, '0')}`,
    teamName: `수련회${groupIdx + 1}조`,
    roleSeed: seed,
    windSeed: seed + 13,
    playerCount: 4,
    initialStage: 'PROLOGUE',
    skipBriefing: false,
  });

  // Per-kid latency/hesitation profile (180..420ms reaction delay)
  const kidState = Array.from({ length: 4 }, (_, slot) => ({
    slot,
    lagSec: 0.18 + rng() * 0.24,
    lagTimer: 0,
    pauseTimer: 0,
    mispressTimer: 0,
    heldDir: null,
  }));

  let prevPromptKey = '';
  let promptWaitSec = 0;
  let totalWallSec = 0;
  let bfsRefreshSec = 0;
  let cachedAim = null;
  let maxStage2Retries = 0;
  let kneelPulse = false;

  const maxTicks = Math.round(MAX_SIM_SEC_PER_GROUP / DT);

  for (let tick = 0; tick < maxTicks && sim.stage !== 'COMPLETE'; tick += 1) {
    totalWallSec += DT;

    if (sim.stage.startsWith('STAGE_2') && sim.stageRetries > maxStage2Retries) {
      maxStage2Retries = sim.stageRetries;
    }

    // 1) Handle Comic / Briefing / Repent prompts with 4-kid reading + talking stagger
    if (sim.activePromptId) {
      const pKey = `${sim.stage}:${sim.comicStepIndex}:${sim.activePromptId}`;
      if (pKey !== prevPromptKey) {
        prevPromptKey = pKey;
        const baseRead =
          sim.activePromptId === 'stage_briefing_confirm'
            ? 6.2 + rng() * 2.4
            : 5.5 + rng() * 2.2;
        promptWaitSec = baseRead;
      }
      promptWaitSec -= DT;
      if (promptWaitSec <= 0) {
        for (let s = 0; s < 4; s += 1) {
          if (!sim.confirmedSlots.has(s) && promptWaitSec <= -s * 0.65) {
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

    // 3) Clumsy 4-Kid BFS steering along golden footsteps
    bfsRefreshSec -= DT;
    if (bfsRefreshSec <= 0 || !cachedAim) {
      bfsRefreshSec = 0.52;
      const target = chooseNavigationTarget(sim);
      cachedAim = computeBfsNextTarget(sim, target.x, target.y);
    }

    const dx = cachedAim.x - sim.prodigal.x;
    const dy = cachedAim.y - sim.prodigal.y;

    const desiredDirs = new Set();
    if (Math.abs(dx) > 4) desiredDirs.add(dx > 0 ? 'RIGHT' : 'LEFT');
    if (Math.abs(dy) > 4) desiredDirs.add(dy > 0 ? 'DOWN' : 'UP');
    if (desiredDirs.size === 0 && sim.goal) {
      const gx = sim.goal.x - sim.prodigal.x;
      const gy = sim.goal.y - sim.prodigal.y;
      if (Math.abs(gx) >= Math.abs(gy)) desiredDirs.add(gx >= 0 ? 'RIGHT' : 'LEFT');
      else desiredDirs.add(gy >= 0 ? 'DOWN' : 'UP');
    }

    // Periodic hesitant pauses (simulate kids pausing ~35% of the journey to talk / check keys)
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
        // Accidental tap (including opposite-direction tug-of-war clash!)
        const wrongDir = myDirs[0];
        if (wrongDir) {
          combined[wrongDir] = true;
          slotMasks[s] |= DIR_BIT[wrongDir];
        }
        continue;
      }

      // Realistic 35% idle hesitation + 8% accidental opposite-direction tap per ~0.4s decision cadence
      if (tick % 12 === (s * 3)) {
        if (rng() < 0.35) {
          kid.pauseTimer = 0.36 + rng() * 0.42;
          continue;
        }
        if (rng() < 0.08) {
          kid.mispressTimer = 0.28 + rng() * 0.28;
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

  console.log(
    `[4-Kids Sim] Completed: ${completedCount}/${GROUPS} | Avg Total: ${avgMin.toFixed(2)}m | Avg Active: ${avgActiveMin.toFixed(2)}m | Min Carobs: ${minCarobs} | Max Stage 2 Retries: ${maxS2Retry}`
  );
  for (const r of results) {
    console.log(
      `  - Team ${String(r.groupIdx).padStart(2, '0')}: ${r.completed ? 'CLEAR' : `FAIL(${r.finalStage})`} | total=${r.totalMinutes}m active=${r.activePlayMinutes}m carobs=${r.carobsEaten} hits=${r.hazardHits} s2Retries=${r.maxStage2Retries}`
    );
  }

  assert.equal(completedCount, GROUPS, `Expected 20/20 teams to complete, got ${completedCount}/${GROUPS}`);
  assert.ok(
    avgMin >= 8.0 && avgMin <= 11.0,
    `Expected average total playtime in [8.0, 11.0] min for youth retreat pacing, got ${avgMin.toFixed(2)}m`
  );
  console.log('[OK] All 20 clumsy 4-kid teams cleared 100% within the 8.0-11.0 min target window!');
}

main();
