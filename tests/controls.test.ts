import { describe, it, expect } from 'vitest';
import {
  assignDirectionsForWorld,
  rotateBonusDirection,
  delegateDisconnectedDirections,
  resolveMovementInput,
} from '../src/shared/controls';

describe('Co-op Controls Engine', () => {
  it('assigns 1 direction per player for 4 players and 2 per player for 2 players', () => {
    const four = assignDirectionsForWorld(['p1', 'p2', 'p3', 'p4'], undefined, () => 0.25);
    expect(new Set(Object.values(four.assignments)).size).toBe(4);
    expect(four.bonusDirection).toBeNull();

    const two = assignDirectionsForWorld(['p1', 'p2'], undefined, () => 0.5);
    expect(two.fixedByPlayer.p1).toHaveLength(2);
    expect(two.fixedByPlayer.p2).toHaveLength(2);
    expect(two.bonusDirection).toBeNull();
  });

  it('gives 3 players 1 fixed direction each plus 1 rotating bonus direction and clears stale hold on rotation', () => {
    const three = assignDirectionsForWorld(['p1', 'p2', 'p3'], undefined, () => 0.1);
    expect(three.bonusDirection).not.toBeNull();
    const bonusDir = three.bonusDirection!;
    const oldHolder = three.assignments[bonusDir];
    const rotated = rotateBonusDirection(['p1', 'p2', 'p3'], three.assignments, bonusDir, () => 0.7);
    expect(rotated.nextHolderId).not.toBe(oldHolder);

    // Review Focus #3: old holder still holding the stale bonus key must NOT move the character
    const res = resolveMovementInput(rotated.assignments, {
      [oldHolder]: { [bonusDir]: true },
    });
    expect(res).toEqual({ vx: 0, vy: 0, isJittering: false, conflictAxes: [] });
  });

  it('normalizes diagonal movement and triggers jitter on opposing directions', () => {
    const map = { up: 'p1', down: 'p2', left: 'p3', right: 'p4' } as const;
    const diag = resolveMovementInput(map, { p1: { up: true }, p4: { right: true } });
    expect(Math.hypot(diag.vx, diag.vy)).toBeCloseTo(1, 5);
    expect(diag.isJittering).toBe(false);

    const clash = resolveMovementInput(map, { p1: { up: true }, p2: { down: true } });
    expect(clash.vx).toBe(0);
    expect(clash.vy).toBe(0);
    expect(clash.isJittering).toBe(true);
    expect(clash.conflictAxes).toContain('vertical');
  });

  it('temporarily delegates disconnected players keys to online teammates', () => {
    const base = { up: 'p1', down: 'p2', left: 'p3', right: 'p4' } as const;
    const delegated = delegateDisconnectedDirections(base, ['p1', 'p2', 'p3'], ['p4']);
    expect(['p1', 'p2', 'p3']).toContain(delegated.right);
  });
});
