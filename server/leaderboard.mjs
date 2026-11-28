// server/leaderboard.mjs
// Dual Top-10 Hall of Fame Leaderboard Engine ('fastest' & 'leastHits')
// with strict coop eligibility anti-cheat guards and Windows NTFS serialized atomic write queue.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeTeamName } from '../shared/protocol.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_LEADERBOARD_PATH = path.resolve(__dirname, '..', 'data', 'leaderboard.json');

const MAX_TOP_ENTRIES = 10;

export function isEligibleForLeaderboard(meta = {}) {
  const solo = Boolean(meta.solo);
  const initialPlayerCount = Number(meta.initialPlayerCount ?? meta.playerCount ?? 1);
  const minConnected = Number(
    meta.minConnectedPlayersAcrossStages ?? meta.minConnected ?? initialPlayerCount
  );
  const usedDebugStage = Boolean(meta.usedDebugStage);
  const usedSkipBriefing = Boolean(meta.usedSkipBriefing);
  const stagesCleared = Number(meta.stagesCleared ?? 0);

  return (
    !solo &&
    initialPlayerCount >= 2 &&
    minConnected >= 2 &&
    !usedDebugStage &&
    !usedSkipBriefing &&
    stagesCleared === 8
  );
}

function compareFastest(a, b) {
  if (a.activePlayTimeMs !== b.activePlayTimeMs) {
    return a.activePlayTimeMs - b.activePlayTimeMs;
  }
  if (a.totalHazardHits !== b.totalHazardHits) {
    return a.totalHazardHits - b.totalHazardHits;
  }
  return String(a.completedAt).localeCompare(String(b.completedAt));
}

function compareLeastHits(a, b) {
  if (a.totalHazardHits !== b.totalHazardHits) {
    return a.totalHazardHits - b.totalHazardHits;
  }
  if (a.activePlayTimeMs !== b.activePlayTimeMs) {
    return a.activePlayTimeMs - b.activePlayTimeMs;
  }
  return String(a.completedAt).localeCompare(String(b.completedAt));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class LeaderboardStore {
  constructor({ filePath = process.env.LEADERBOARD_PATH || DEFAULT_LEADERBOARD_PATH } = {}) {
    this.filePath = path.resolve(filePath);
    this.fastest = [];
    this.leastHits = [];
    this.totalClears = 0;
    this.updatedAt = new Date().toISOString();

    this._seq = 0;
    this._writeQueue = Promise.resolve();
    this._loadInitialSync();
  }

  _loadInitialSync() {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.fastest)) {
        this.fastest = parsed.fastest.slice(0, MAX_TOP_ENTRIES);
      }
      if (Array.isArray(parsed.leastHits)) {
        this.leastHits = parsed.leastHits.slice(0, MAX_TOP_ENTRIES);
      }
      if (Number.isInteger(parsed.totalClears) && parsed.totalClears >= 0) {
        this.totalClears = parsed.totalClears;
      }
      if (typeof parsed.updatedAt === 'string') {
        this.updatedAt = parsed.updatedAt;
      }
    } catch {
      // Corrupt or missing file: start clean without crashing boot
      this.fastest = [];
      this.leastHits = [];
      this.totalClears = 0;
    }
  }

  getPayload(latestEntry = undefined) {
    const payload = {
      fastest: this.fastest.map((e) => ({ ...e })),
      leastHits: this.leastHits.map((e) => ({ ...e })),
      totalClears: this.totalClears,
      updatedAt: this.updatedAt,
    };
    if (latestEntry) {
      payload.latestEntry = { ...latestEntry };
    }
    return payload;
  }

  /**
   * Evaluates eligibility, synchronously updates in-memory Top 10 rankings so callers
   * immediately receive deterministic rank numbers, and returns a Promise that resolves
   * once the serialized Windows-safe atomic disk write completes.
   */
  recordRun(runData = {}) {
    const eligible = isEligibleForLeaderboard(runData);
    if (!eligible) {
      return Promise.resolve({
        recorded: false,
        eligible: false,
        fastestRank: null,
        leastHitsRank: null,
        entry: null,
        payload: this.getPayload(),
      });
    }

    const completedAt =
      typeof runData.completedAt === 'string' ? runData.completedAt : new Date().toISOString();
    const nicknames = Array.isArray(runData.playerNicknames)
      ? runData.playerNicknames.slice(0, 4).map((n) => String(n))
      : [];

    const entry = {
      id: runData.id || crypto.randomBytes(6).toString('hex'),
      roomCode: String(runData.roomCode || '----').slice(0, 4),
      teamName: sanitizeTeamName(runData.teamName, nicknames[0] || '순례자1'),
      playerCount: Math.max(2, Math.min(4, Number(runData.playerCount) || 2)),
      playerNicknames: nicknames,
      activePlayTimeMs: Math.max(1, Math.round(Number(runData.activePlayTimeMs) || 1)),
      totalHazardHits: Math.max(0, Math.round(Number(runData.totalHazardHits) || 0)),
      completedAt,
    };

    this.totalClears += 1;
    this.updatedAt = completedAt;

    this.fastest = [...this.fastest, entry].sort(compareFastest).slice(0, MAX_TOP_ENTRIES);
    this.leastHits = [...this.leastHits, entry].sort(compareLeastHits).slice(0, MAX_TOP_ENTRIES);

    const fIdx = this.fastest.findIndex((e) => e.id === entry.id);
    const hIdx = this.leastHits.findIndex((e) => e.id === entry.id);
    const fastestRank = fIdx !== -1 ? fIdx + 1 : null;
    const leastHitsRank = hIdx !== -1 ? hIdx + 1 : null;

    const snapshotPayload = this.getPayload(entry);
    const diskJson = JSON.stringify(
      {
        fastest: this.fastest,
        leastHits: this.leastHits,
        totalClears: this.totalClears,
        updatedAt: this.updatedAt,
      },
      null,
      2
    );

    const writePromise = this._enqueueAtomicWrite(diskJson);
    return writePromise.then(() => ({
      recorded: true,
      eligible: true,
      fastestRank,
      leastHitsRank,
      entry,
      payload: snapshotPayload,
    }));
  }

  /**
   * Synchronous helper used by RoomManager on GAME_COMPLETE so summary ranks are immediate
   * while disk persistence finishes asynchronously on the serialized queue.
   */
  recordRunSyncWithAsyncFlush(runData = {}) {
    const eligible = isEligibleForLeaderboard(runData);
    if (!eligible) {
      return {
        recorded: false,
        eligible: false,
        fastestRank: null,
        leastHitsRank: null,
        entry: null,
        payload: this.getPayload(),
        flushPromise: Promise.resolve(),
      };
    }

    const completedAt =
      typeof runData.completedAt === 'string' ? runData.completedAt : new Date().toISOString();
    const nicknames = Array.isArray(runData.playerNicknames)
      ? runData.playerNicknames.slice(0, 4).map((n) => String(n))
      : [];

    const entry = {
      id: runData.id || crypto.randomBytes(6).toString('hex'),
      roomCode: String(runData.roomCode || '----').slice(0, 4),
      teamName: sanitizeTeamName(runData.teamName, nicknames[0] || '순례자1'),
      playerCount: Math.max(2, Math.min(4, Number(runData.playerCount) || 2)),
      playerNicknames: nicknames,
      activePlayTimeMs: Math.max(1, Math.round(Number(runData.activePlayTimeMs) || 1)),
      totalHazardHits: Math.max(0, Math.round(Number(runData.totalHazardHits) || 0)),
      completedAt,
    };

    this.totalClears += 1;
    this.updatedAt = completedAt;

    this.fastest = [...this.fastest, entry].sort(compareFastest).slice(0, MAX_TOP_ENTRIES);
    this.leastHits = [...this.leastHits, entry].sort(compareLeastHits).slice(0, MAX_TOP_ENTRIES);

    const fIdx = this.fastest.findIndex((e) => e.id === entry.id);
    const hIdx = this.leastHits.findIndex((e) => e.id === entry.id);
    const fastestRank = fIdx !== -1 ? fIdx + 1 : null;
    const leastHitsRank = hIdx !== -1 ? hIdx + 1 : null;

    const snapshotPayload = this.getPayload(entry);
    const diskJson = JSON.stringify(
      {
        fastest: this.fastest,
        leastHits: this.leastHits,
        totalClears: this.totalClears,
        updatedAt: this.updatedAt,
      },
      null,
      2
    );

    const flushPromise = this._enqueueAtomicWrite(diskJson);
    return {
      recorded: true,
      eligible: true,
      fastestRank,
      leastHitsRank,
      entry,
      payload: snapshotPayload,
      flushPromise,
    };
  }

  _enqueueAtomicWrite(jsonText) {
    this._writeQueue = this._writeQueue
      .then(() => this._atomicWrite(jsonText))
      .catch(() => {});
    return this._writeQueue;
  }

  async _atomicWrite(jsonText) {
    const dir = path.dirname(this.filePath);
    await fs.promises.mkdir(dir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${++this._seq}.tmp`;
    await fs.promises.writeFile(tmpPath, jsonText, 'utf8');

    let renamed = false;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        await fs.promises.rename(tmpPath, this.filePath);
        renamed = true;
        break;
      } catch (err) {
        if (err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES')) {
          await sleep(15 * (attempt + 1));
          continue;
        }
        throw err;
      }
    }

    if (!renamed) {
      await fs.promises.copyFile(tmpPath, this.filePath);
      await fs.promises.unlink(tmpPath).catch(() => {});
    }
  }

  flush() {
    return this._writeQueue;
  }
}
