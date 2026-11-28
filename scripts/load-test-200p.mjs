// scripts/load-test-200p.mjs
// Phase V3-5 Scalability & Stress Verification:
// Spawns an isolated server process (server/index.mjs) with an isolated temp LEADERBOARD_PATH,
// connects 4 projector dashboard subscribers (/?dashboard=1 -> subscribe_dashboard) PLUS
// 200 concurrent WebSocket players across 60 active rooms (10x 2P + 20x 3P + 30x 4P = 200 players)
// distributed across all 8 48x48 v3.1 sub-stages (STAGE_1_1..STAGE_4_2, incl. Stage 4-2 96-shadow
// hordeShadows rooms), synchronizes STAGE_BRIEFING into PLAYING, and drives 20Hz inputs for 30s.
//
// Asserts:
// - 0 unexpected dropped connections, 0 uncaught server errors, 0 protocol errors
// - /healthz: activeRooms === 60, connectedClients === 200, dashboardSubscribers === 4
// - Isolated server peak RSS memory < 300 MB
// - p95 WebSocket broadcast/RTT latency < 50 ms & server 30Hz tick drift p99 < 50 ms

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { ARCADE_STAGES, DIRS, PROMPT_IDS } from '../shared/constants.mjs';
import { C2S_TYPES, S2C_TYPES } from '../shared/protocol.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SERVER_ENTRY = path.join(ROOT_DIR, 'server', 'index.mjs');

const DURATION_MS = Number(process.env.LOAD_DURATION_MS ?? 30_000);
const INPUT_HZ = 20;
const INPUT_INTERVAL_MS = Math.round(1000 / INPUT_HZ);
const DASHBOARD_SUBSCRIBER_COUNT = 4;

// Exact 60 rooms / 200 players distribution: 10*2 + 20*3 + 30*4 = 20 + 60 + 120 = 200 players
const ROOM_PLAN = [
  ...new Array(10).fill(2),
  ...new Array(20).fill(3),
  ...new Array(30).fill(4),
];

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return Math.round(sorted[idx] * 100) / 100;
}

function startIsolatedServer(tempLbPath) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER_ENTRY], {
      cwd: ROOT_DIR,
      env: { ...process.env, PORT: '0', LEADERBOARD_PATH: tempLbPath },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const stderrChunks = [];
    let resolved = false;

    child.stderr.on('data', (chunk) => {
      stderrChunks.push(chunk.toString('utf8'));
    });

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      const match = text.match(/http:\/\/localhost:(\d+)/);
      if (match && !resolved) {
        resolved = true;
        resolve({
          child,
          port: Number(match[1]),
          getStderr: () => stderrChunks.join(''),
        });
      }
    });

    child.once('error', reject);
    child.once('exit', (code) => {
      if (!resolved) {
        reject(new Error(`Server exited early with code ${code}: ${stderrChunks.join('')}`));
      }
    });
  });
}

function openLoadClient(port, statsTracker) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, { perMessageDeflate: false });
    let closingIntentionally = false;
    let lastSnapshotHr = null;

    const client = {
      ws,
      roomCode: null,
      slotIndex: 0,
      effectiveDirs: ['UP'],
      seq: 0,
      snapshotsReceived: 0,
      leaderboardUpdatesReceived: 0,
      markClosing() {
        closingIntentionally = true;
      },
    };

    const waiters = [];

    ws.on('message', (raw) => {
      statsTracker.totalMessagesReceived += 1;
      statsTracker.totalBytesReceived += raw.length;
      if (raw.length > statsTracker.maxFrameBytes) {
        statsTracker.maxFrameBytes = raw.length;
      }
      const msg = JSON.parse(raw.toString('utf8'));

      if (msg.type === S2C_TYPES.ERROR) {
        statsTracker.protocolErrors.push(`${msg.code}: ${msg.message}`);
      } else if (msg.type === S2C_TYPES.PONG) {
        const rttMs = performance.now() - msg.clientTs;
        statsTracker.rttSamplesMs.push(rttMs);
      } else if (msg.type === S2C_TYPES.LEADERBOARD_UPDATE) {
        client.leaderboardUpdatesReceived += 1;
      } else if (msg.type === S2C_TYPES.ROOM_ROSTER) {
        const me = msg.players?.find((p) => p.slotIndex === client.slotIndex);
        if (me?.effectiveDirs?.length) {
          client.effectiveDirs = me.effectiveDirs;
        }
      } else if (msg.type === S2C_TYPES.STAGE_INIT) {
        const eff = msg.effectiveDirsBySlot?.[client.slotIndex];
        if (eff?.length) client.effectiveDirs = eff;
      } else if (msg.type === S2C_TYPES.STATE_SNAPSHOT) {
        client.snapshotsReceived += 1;
        if (Array.isArray(msg.slotInputs)) {
          statsTracker.slotInputsFrames += 1;
        }
        if (Array.isArray(msg.hordeShadows) && msg.hordeShadows.length > statsTracker.maxHordeShadowsObserved) {
          statsTracker.maxHordeShadowsObserved = msg.hordeShadows.length;
        }
        if (msg.promptId && client.lastConfirmedPrompt !== `${msg.stage}:${msg.promptId}`) {
          client.lastConfirmedPrompt = `${msg.stage}:${msg.promptId}`;
          ws.send(
            JSON.stringify({
              type: C2S_TYPES.SYNC_CONFIRM,
              promptId: msg.promptId,
            })
          );
        }

        const now = performance.now();
        if (lastSnapshotHr !== null && statsTracker.measuringActive) {
          const intervalMs = now - lastSnapshotHr;
          const jitterMs = Math.abs(intervalMs - 50);
          if ((client.snapshotsReceived & 7) === 0) {
            statsTracker.snapshotJitterMs.push(jitterMs);
          }
        }
        lastSnapshotHr = now;
      }

      for (let i = waiters.length - 1; i >= 0; i -= 1) {
        if (waiters[i].pred(msg)) {
          const [w] = waiters.splice(i, 1);
          clearTimeout(w.timer);
          w.res(msg);
        }
      }
    });

    ws.on('close', () => {
      if (!closingIntentionally) {
        statsTracker.unexpectedDrops += 1;
      }
    });

    ws.on('error', (err) => {
      if (!closingIntentionally) {
        statsTracker.socketErrors.push(err.message);
      }
    });

    client.waitFor = (typeOrPred, timeoutMs = 8000) => {
      const pred =
        typeof typeOrPred === 'function' ? typeOrPred : (m) => m.type === typeOrPred;
      return new Promise((res, rej) => {
        const timer = setTimeout(
          () => rej(new Error(`Timeout waiting for ${typeOrPred}`)),
          timeoutMs
        );
        waiters.push({ pred, res, timer });
      });
    };

    ws.once('open', () => resolve(client));
    ws.once('error', reject);
  });
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wbh-v35-load-'));
  const tempLbPath = path.join(tmpDir, 'leaderboard.json');

  console.log(
    `[load-test-200p] Booting isolated v3.0 server & spinning up ${DASHBOARD_SUBSCRIBER_COUNT} projector dashboards + ${ROOM_PLAN.length} rooms / 200 concurrent players across 8 48x48 sub-stages for ${DURATION_MS / 1000}s...`
  );

  const { child, port, getStderr } = await startIsolatedServer(tempLbPath);

  const statsTracker = {
    measuringActive: false,
    unexpectedDrops: 0,
    socketErrors: [],
    protocolErrors: [],
    rttSamplesMs: [],
    snapshotJitterMs: [],
    healthSamples: [],
    totalMessagesSent: 0,
    totalMessagesReceived: 0,
    totalBytesReceived: 0,
    maxFrameBytes: 0,
    slotInputsFrames: 0,
    maxHordeShadowsObserved: 0,
    stageDistribution: {},
  };

  const dashboardClients = [];
  const allClients = [];

  try {
    // 0. Connect 4 isolated Projector Dashboard subscribers (subscribe_dashboard)
    for (let d = 0; d < DASHBOARD_SUBSCRIBER_COUNT; d += 1) {
      const dashClient = await openLoadClient(port, statsTracker);
      const lbInitP = dashClient.waitFor(S2C_TYPES.LEADERBOARD_UPDATE);
      dashClient.ws.send(
        JSON.stringify({
          type: C2S_TYPES.SUBSCRIBE_DASHBOARD,
          subscribe: true,
        })
      );
      await lbInitP;
      dashboardClients.push(dashClient);
    }

    // 1. Ramp up 60 rooms (200 WebSocket connections) across STAGE_1_1..STAGE_4_2 & confirm STAGE_BRIEFING
    for (let batchStart = 0; batchStart < ROOM_PLAN.length; batchStart += 15) {
      const slice = ROOM_PLAN.slice(batchStart, batchStart + 15);
      await Promise.all(
        slice.map(async (playerCount, offset) => {
          const roomIdx = batchStart + offset;
          const targetStage = ARCADE_STAGES[roomIdx % ARCADE_STAGES.length];
          statsTracker.stageDistribution[targetStage] =
            (statsTracker.stageDistribution[targetStage] || 0) + 1;

          const roomClients = await Promise.all(
            Array.from({ length: playerCount }, () => openLoadClient(port, statsTracker))
          );

          const host = roomClients[0];
          const hostJoinedP = host.waitFor(S2C_TYPES.ROOM_JOINED);
          host.ws.send(
            JSON.stringify({
              type: C2S_TYPES.CREATE_ROOM,
              nickname: `방장${roomIdx + 1}`,
              teamName: `수련회${roomIdx + 1}팀`,
              roleSeed: 30000 + roomIdx,
              solo: false,
              debugStage: targetStage,
              windSeed: 2000 + roomIdx,
            })
          );
          const joined = await hostJoinedP;
          const roomCode = joined.roomCode;
          host.roomCode = roomCode;
          host.slotIndex = 0;

          await Promise.all(
            roomClients.slice(1).map(async (member, mIdx) => {
              const joinP = member.waitFor(S2C_TYPES.ROOM_JOINED);
              member.ws.send(
                JSON.stringify({
                  type: C2S_TYPES.JOIN_ROOM,
                  roomCode,
                  nickname: `조원${mIdx + 2}`,
                })
              );
              const mJoined = await joinP;
              member.roomCode = roomCode;
              member.slotIndex = mJoined.slotIndex;
            })
          );

          const briefWaiters = roomClients.map((c) =>
            c.waitFor((m) => m.type === S2C_TYPES.STAGE_INIT && m.phase === 'STAGE_BRIEFING')
          );
          host.ws.send(
            JSON.stringify({
              type: C2S_TYPES.START_GAME,
              debugStage: targetStage,
              roleSeed: 30000 + roomIdx,
              windSeed: 2000 + roomIdx,
            })
          );
          await Promise.all(briefWaiters);

          const playingWaiters = roomClients.map((c) =>
            c.waitFor((m) => m.type === S2C_TYPES.STAGE_INIT && m.phase === 'PLAYING')
          );
          for (const c of roomClients) {
            c.ws.send(
              JSON.stringify({
                type: C2S_TYPES.SYNC_CONFIRM,
                promptId: PROMPT_IDS.STAGE_BRIEFING_CONFIRM,
              })
            );
          }
          await Promise.all(playingWaiters);

          allClients.push(...roomClients);
        })
      );
    }

    assert.equal(allClients.length, 200, 'Must connect all 200 WebSocket players');

    const initialHealth = await fetch(`http://127.0.0.1:${port}/healthz`).then((r) => r.json());
    assert.equal(initialHealth.activeRooms, 60);
    assert.equal(initialHealth.connectedClients, 200);
    assert.equal(initialHealth.dashboardSubscribers, DASHBOARD_SUBSCRIBER_COUNT);
    statsTracker.healthSamples.push(initialHealth);

    const apiLbCheck = await fetch(`http://127.0.0.1:${port}/api/leaderboard`).then((r) => r.json());
    assert.ok(Array.isArray(apiLbCheck.fastest) && Array.isArray(apiLbCheck.leastHits));

    console.log(
      `[load-test-200p] All 60 rooms / 200 players + ${DASHBOARD_SUBSCRIBER_COUNT} dashboards active! Running 20Hz input stress for ${DURATION_MS / 1000}s...`
    );

    // 2. Drive 20Hz directional inputs across all 200 clients + periodic RTT ping & /healthz sampling
    statsTracker.measuringActive = true;
    const startMs = performance.now();
    let driverTick = 0;

    const inputTimer = setInterval(() => {
      driverTick += 1;
      for (let i = 0; i < allClients.length; i += 1) {
        const c = allClients[i];
        if (c.ws.readyState !== WebSocket.OPEN) continue;

        c.seq += 1;
        const allowed = c.effectiveDirs.length > 0 ? c.effectiveDirs : DIRS;
        const phase = Math.floor(driverTick / 25); // rotate sweep direction every 1.25s across 2D corridors
        const chosenDir = allowed[(phase + i) % allowed.length];

        c.ws.send(
          JSON.stringify({
            type: C2S_TYPES.INPUT_STATE,
            seq: c.seq,
            dirs: {
              UP: chosenDir === 'UP',
              DOWN: chosenDir === 'DOWN',
              LEFT: chosenDir === 'LEFT',
              RIGHT: chosenDir === 'RIGHT',
            },
          })
        );
        statsTracker.totalMessagesSent += 1;
      }

      if (driverTick % 5 === 0) {
        const sliceOffset = (driverTick * 4) % allClients.length;
        for (let k = 0; k < 20; k += 1) {
          const probe = allClients[(sliceOffset + k) % allClients.length];
          if (probe.ws.readyState === WebSocket.OPEN) {
            probe.ws.send(
              JSON.stringify({
                type: C2S_TYPES.PING,
                clientTs: performance.now(),
              })
            );
          }
        }
      }
    }, INPUT_INTERVAL_MS);

    const healthTimer = setInterval(async () => {
      try {
        const h = await fetch(`http://127.0.0.1:${port}/healthz`).then((r) => r.json());
        statsTracker.healthSamples.push(h);
      } catch (err) {
        statsTracker.socketErrors.push(`healthz fetch error: ${err.message}`);
      }
    }, 2000);

    await new Promise((res) => setTimeout(res, DURATION_MS));

    clearInterval(inputTimer);
    clearInterval(healthTimer);
    statsTracker.measuringActive = false;

    const finalHealth = await fetch(`http://127.0.0.1:${port}/healthz`).then((r) => r.json());
    statsTracker.healthSamples.push(finalHealth);
    const actualDurationSec = (performance.now() - startMs) / 1000;

    // 3. Cleanly close all 200 player sockets + 4 dashboard sockets
    const everySocket = [...allClients, ...dashboardClients];
    for (const c of everySocket) c.markClosing();
    await Promise.all(
      everySocket.map(
        (c) =>
          new Promise((res) => {
            if (c.ws.readyState === WebSocket.CLOSED) return res();
            c.ws.once('close', res);
            c.ws.close();
          })
      )
    );

    const stderrOutput = getStderr().trim();
    const peakRssMB = Math.max(...statsTracker.healthSamples.map((h) => h.rssMB));
    const maxTickDriftP99Ms = Math.max(
      ...statsTracker.healthSamples.map((h) => h.tickDriftP99Ms)
    );
    const rttP50Ms = percentile(statsTracker.rttSamplesMs, 0.5);
    const rttP95Ms = percentile(statsTracker.rttSamplesMs, 0.95);
    const rttP99Ms = percentile(statsTracker.rttSamplesMs, 0.99);
    const jitterP95Ms = percentile(statsTracker.snapshotJitterMs, 0.95);
    const minSnapshotsPerClient = Math.min(...allClients.map((c) => c.snapshotsReceived));
    const avgSnapshotHz =
      Math.round(
        (allClients.reduce((acc, c) => acc + c.snapshotsReceived, 0) /
          allClients.length /
          actualDurationSec) *
          10
      ) / 10;

    const report = {
      ok: true,
      version: '3.0',
      durationSec: Math.round(actualDurationSec * 10) / 10,
      rooms: 60,
      roomBreakdown: '10x 2P + 20x 3P + 30x 4P',
      dashboardSubscribers: DASHBOARD_SUBSCRIBER_COUNT,
      stageDistribution: statsTracker.stageDistribution,
      concurrentPlayers: 200,
      inputRateHz: INPUT_HZ,
      unexpectedDrops: statsTracker.unexpectedDrops,
      uncaughtServerErrors: stderrOutput ? stderrOutput.split('\n').length : 0,
      protocolErrors: statsTracker.protocolErrors.length,
      peakServerRssMB: peakRssMB,
      wsBroadcastRttMs: { p50: rttP50Ms, p95: rttP95Ms, p99: rttP99Ms },
      serverTickDriftP99Ms: maxTickDriftP99Ms,
      snapshotJitterP95Ms: jitterP95Ms,
      avgSnapshotRateHz: avgSnapshotHz,
      maxSnapshotFrameBytes: statsTracker.maxFrameBytes,
      slotInputsFramesVerified: statsTracker.slotInputsFrames,
      totalInputsSent: statsTracker.totalMessagesSent,
      totalMessagesReceived: statsTracker.totalMessagesReceived,
      throughputMBps:
        Math.round((statsTracker.totalBytesReceived / (1024 * 1024) / actualDurationSec) * 100) /
        100,
    };

    console.log('[load-test-200p] Summary:\n' + JSON.stringify(report, null, 2));

    assert.equal(statsTracker.unexpectedDrops, 0, 'Must have 0 dropped WebSocket connections');
    assert.equal(statsTracker.socketErrors.length, 0, `Socket errors: ${statsTracker.socketErrors.join('; ')}`);
    assert.equal(statsTracker.protocolErrors.length, 0, `Protocol errors: ${statsTracker.protocolErrors.join('; ')}`);
    assert.equal(stderrOutput, '', `Uncaught server stderr output: ${stderrOutput}`);
    assert.equal(finalHealth.connectedClients, 200, 'All 200 clients must remain connected through end of test');
    assert.equal(finalHealth.dashboardSubscribers, DASHBOARD_SUBSCRIBER_COUNT, 'All dashboard subscribers must remain connected');
    assert.ok(statsTracker.slotInputsFrames > 100_000, 'Snapshots must carry v3.0 slotInputs arrays');
    assert.ok(peakRssMB < 300, `Server RSS ${peakRssMB}MB exceeded 300MB limit`);
    assert.ok(rttP95Ms < 50, `WS broadcast/RTT p95 ${rttP95Ms}ms exceeded 50ms limit`);
    assert.ok(maxTickDriftP99Ms < 50, `Server tick drift p99 ${maxTickDriftP99Ms}ms exceeded 50ms limit`);
    assert.ok(minSnapshotsPerClient > 200, `Expected continuous snapshots per client, got min=${minSnapshotsPerClient}`);
  } finally {
    child.kill('SIGTERM');
    await new Promise((res) => child.once('exit', res));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[load-test-200p] FAILED:', err);
  process.exit(1);
});
