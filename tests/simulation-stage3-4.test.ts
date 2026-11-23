import { describe, it, expect } from 'vitest';
import { createSimulation, enterStage, stepSimulation } from '../src/server/simulation';
import { STAGES } from '../src/shared/maps/stages';
import { SAND_COLLAPSE_MS } from '../src/shared/types';

describe('Server Simulation - Stage 3 & Stage 4', () => {
  it('collapses stepped sand tiles after 700ms and resets player when stepping onto collapsed void', () => {
    const sim = createSimulation(['p1', 'p2'], 0);
    enterStage(sim, '3-1', ['p1', 'p2'], 0);
    sim.keyIntroRemainingMs = 0;
    const tile = STAGES['3-1'].sandTiles[0];
    const key = `${tile.col},${tile.row}`;

    // Step onto sand tile, then step off and wait SAND_COLLAPSE_MS
    sim.playerX = tile.col * 16 + 8;
    sim.playerY = tile.row * 16 + 8;
    stepSimulation(sim, {}, 33);
    sim.playerX = tile.col * 16 + 24;
    stepSimulation(sim, {}, SAND_COLLAPSE_MS + 50);
    expect(sim.collapsedTiles).toContain(key);

    // Step back onto collapsed tile -> spawn_reset and tiles restored
    sim.playerX = tile.col * 16 + 8;
    const events = stepSimulation(sim, {}, 33);
    expect(events.some((e) => e.type === 'spawn_reset')).toBe(true);
    expect(sim.collapsedTiles).toHaveLength(0);
  });

  it('applies desert wind drift in Stage 3 even with zero player input', () => {
    const sim = createSimulation(['p1', 'p2'], 0);
    enterStage(sim, '3-4', ['p1', 'p2'], 0);
    sim.keyIntroRemainingMs = 0;
    const startX = sim.playerX;
    const startY = sim.playerY;
    stepSimulation(sim, {}, 300);
    expect(sim.playerX !== startX || sim.playerY !== startY).toBe(true);
  });

  it('triggers Father rescue at 4-4 35% progress, clears shame shadows without reset, and transitions to epilogue', () => {
    const sim = createSimulation(['p1', 'p2'], 0);
    enterStage(sim, '4-4', ['p1', 'p2'], 0);
    sim.keyIntroRemainingMs = 0;
    sim.playerY = 200; // past 35% vertical progress toward top home gate

    const events = stepSimulation(sim, {}, 33);
    expect(sim.phase).toBe('father_rescue');
    expect(events.some((e) => e.type === 'father_rescue_started')).toBe(true);

    // Review Focus #4: Father clears obstacles; player never suffers spawn_reset during rescue
    const rescueEvents = stepSimulation(sim, {}, 4000);
    expect(rescueEvents.some((e) => e.type === 'spawn_reset')).toBe(false);
    expect(sim.obstacles).toHaveLength(0);
    expect(sim.phase).toBe('cutscene');
    expect(sim.cutsceneId).toBe('epilogue');
  });
});
