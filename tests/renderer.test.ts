import { describe, it, expect, vi } from 'vitest';
import { GameRenderer } from '../src/client/renderer';
import type { RoomSnapshot } from '../src/shared/types';

function makeMockCtx() {
  return {
    imageSmoothingEnabled: true,
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    clip: vi.fn(),
    rect: vi.fn(),
    clearRect: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: 'left',
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
}

describe('2D Pixel Canvas Renderer', () => {
  it('enforces pixel-crisp smoothing=false and spawns gold particles, floating text, and shake on gold_lost', () => {
    const renderer = new GameRenderer();
    const ctx = makeMockCtx();
    renderer.pushEvents([{ type: 'gold_lost', amount: 120_000, x: 160, y: 160 }]);
    const snap = {
      phase: 'playing', world: 1, stageId: '1-2', playerX: 160, playerY: 160,
      isJittering: false, conflictAxes: [], gold: 880_000, hunger: 65,
      obstacles: [], collectedPodIds: [], collapsedTiles: [], sandTileTimers: {},
      gateOpen: false, visionRadius: null, fatherX: null, fatherY: null,
    } as unknown as RoomSnapshot;

    renderer.renderFrame(ctx, snap, 100);
    expect(ctx.imageSmoothingEnabled).toBe(false);
    const vs = renderer.getVisualState();
    expect(vs.coinParticles.length).toBeGreaterThan(0);
    expect(vs.floatingTexts[0].text).toContain('-120,000 G');
    expect(vs.shakeRemainingMs).toBeGreaterThan(0);
  });

  it('activates jitter visuals, Stage 1 blackout mood reversal, and Stage 2 overhead monologue', () => {
    const renderer = new GameRenderer();
    const ctx = makeMockCtx();
    renderer.pushEvents([{ type: 'bankrupt_blackout' }, { type: 'monologue', text: '배가 고파...' }]);

    const snap = {
      phase: 'bankrupting', world: 1, stageId: '1-4', playerX: 160, playerY: 160,
      isJittering: true, conflictAxes: ['horizontal'], gold: 0, hunger: 65,
      obstacles: [], collectedPodIds: [], collapsedTiles: [], sandTileTimers: {},
      gateOpen: false, visionRadius: null, fatherX: null, fatherY: null,
    } as unknown as RoomSnapshot;

    renderer.renderFrame(ctx, snap, 200);
    const vs = renderer.getVisualState();
    expect(vs.blackoutActive).toBe(true);
    expect(vs.activeMonologue).toBe('배가 고파...');
    expect(ctx.fillText).toHaveBeenCalled();
  });
});
