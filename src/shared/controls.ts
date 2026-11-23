import type { Direction, KeyAssignmentMap, PlayerInputState } from './types';

export const ALL_DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

export interface WorldAssignmentResult {
  assignments: KeyAssignmentMap;
  fixedByPlayer: Record<string, Direction[]>;
  bonusDirection: Direction | null;
  nextBonusHolderId: string | null;
}

export interface MovementResolution {
  vx: number;
  vy: number;
  isJittering: boolean;
  conflictAxes: ('vertical' | 'horizontal')[];
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.max(0, Math.min(0.999999, rng())) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function sameAssignments(a: KeyAssignmentMap, b: KeyAssignmentMap): boolean {
  return ALL_DIRECTIONS.every((d) => a[d] === b[d]);
}

function buildFixedMap(playerIds: string[], assignments: KeyAssignmentMap, bonusDir: Direction | null): Record<string, Direction[]> {
  const fixed: Record<string, Direction[]> = {};
  for (const id of playerIds) fixed[id] = [];
  for (const dir of ALL_DIRECTIONS) {
    if (dir === bonusDir) continue;
    const owner = assignments[dir];
    if (fixed[owner]) fixed[owner].push(dir);
  }
  return fixed;
}

export function assignDirectionsForWorld(
  playerIds: string[],
  prev?: KeyAssignmentMap,
  rng: () => number = Math.random,
): WorldAssignmentResult {
  if (playerIds.length < 2 || playerIds.length > 4) {
    throw new Error(`Expected 2..4 players, got ${playerIds.length}`);
  }

  let attempts = 0;
  let dirs = shuffleWithRng(ALL_DIRECTIONS, rng);
  let players = shuffleWithRng(playerIds, rng);

  const buildCandidate = (shuffledDirs: Direction[], shuffledPlayers: string[]): WorldAssignmentResult => {
    const assignments = {} as KeyAssignmentMap;
    if (shuffledPlayers.length === 4) {
      shuffledDirs.forEach((d, idx) => {
        assignments[d] = shuffledPlayers[idx];
      });
      return {
        assignments,
        fixedByPlayer: buildFixedMap(playerIds, assignments, null),
        bonusDirection: null,
        nextBonusHolderId: null,
      };
    }

    if (shuffledPlayers.length === 2) {
      assignments[shuffledDirs[0]] = shuffledPlayers[0];
      assignments[shuffledDirs[1]] = shuffledPlayers[0];
      assignments[shuffledDirs[2]] = shuffledPlayers[1];
      assignments[shuffledDirs[3]] = shuffledPlayers[1];
      return {
        assignments,
        fixedByPlayer: buildFixedMap(playerIds, assignments, null),
        bonusDirection: null,
        nextBonusHolderId: null,
      };
    }

    // 3 players: 1 fixed direction each + 1 rotating bonus direction
    shuffledPlayers.forEach((pid, idx) => {
      assignments[shuffledDirs[idx]] = pid;
    });
    const bonusDirection = shuffledDirs[3];
    const holder = shuffledPlayers[0];
    assignments[bonusDirection] = holder;
    const nextHolder = shuffledPlayers[1];
    return {
      assignments,
      fixedByPlayer: buildFixedMap(playerIds, assignments, bonusDirection),
      bonusDirection,
      nextBonusHolderId: nextHolder,
    };
  };

  let result = buildCandidate(dirs, players);
  while (prev && sameAssignments(result.assignments, prev) && attempts < 8) {
    attempts++;
    dirs = shuffleWithRng(ALL_DIRECTIONS, () => ((rng() + attempts * 0.19) % 1));
    players = shuffleWithRng(playerIds, () => ((rng() + attempts * 0.31) % 1));
    result = buildCandidate(dirs, players);
  }
  return result;
}

export function rotateBonusDirection(
  playerIds: string[],
  current: KeyAssignmentMap,
  bonusDirection: Direction,
  rng: () => number = Math.random,
): { assignments: KeyAssignmentMap; nextHolderId: string } {
  const currentHolder = current[bonusDirection];
  const candidates = playerIds.filter((id) => id !== currentHolder);
  const pool = candidates.length > 0 ? candidates : playerIds;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * pool.length);
  const nextHolderId = pool[idx];
  return {
    assignments: {
      ...current,
      [bonusDirection]: nextHolderId,
    },
    nextHolderId,
  };
}

export function delegateDisconnectedDirections(
  base: KeyAssignmentMap,
  onlineIds: string[],
  disconnectedIds: string[],
): KeyAssignmentMap {
  if (onlineIds.length === 0 || disconnectedIds.length === 0) {
    return { ...base };
  }
  const disconnectedSet = new Set(disconnectedIds);
  const next: KeyAssignmentMap = { ...base };
  let rr = 0;
  for (const dir of ALL_DIRECTIONS) {
    if (disconnectedSet.has(next[dir])) {
      next[dir] = onlineIds[rr % onlineIds.length];
      rr++;
    }
  }
  return next;
}

export function resolveMovementInput(
  assignments: KeyAssignmentMap,
  inputsByPlayer: Record<string, PlayerInputState>,
): MovementResolution {
  const isPressed = (dir: Direction): boolean => {
    const ownerId = assignments[dir];
    return Boolean(inputsByPlayer[ownerId]?.[dir]);
  };

  const up = isPressed('up');
  const down = isPressed('down');
  const left = isPressed('left');
  const right = isPressed('right');

  const conflictAxes: ('vertical' | 'horizontal')[] = [];
  if (up && down) conflictAxes.push('vertical');
  if (left && right) conflictAxes.push('horizontal');

  let vx = (right ? 1 : 0) - (left ? 1 : 0);
  let vy = (down ? 1 : 0) - (up ? 1 : 0);

  if (vx !== 0 && vy !== 0) {
    const inv = 1 / Math.SQRT2;
    vx *= inv;
    vy *= inv;
  }

  return {
    vx,
    vy,
    isJittering: conflictAxes.length > 0,
    conflictAxes,
  };
}
