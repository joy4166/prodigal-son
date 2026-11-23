import { describe, it, expect } from 'vitest';
import { createSimulation, enterStage, stepSimulation } from '../src/server/simulation';
import { STAGES } from '../src/shared/maps/stages';
import { INITIAL_GOLD, STAGE2_START_HUNGER, STAGE2_MAX_HUNGER } from '../src/shared/types';

describe('Server Simulation - Stage 1 & Stage 2', () => {
  it('deducts gold with gold_lost event on obstacle hit and triggers early bankruptcy at 0G in 1-2', () => {
    const sim = createSimulation(['p1', 'p2'], 0);
    enterStage(sim, '1-2', ['p1', 'p2'], 0);
    sim.keyIntroRemainingMs = 0;
    sim.gold = 50_000;
    const obs = sim.obstacles[0];
    sim.playerX = obs.x;
    sim.playerY = obs.y;

    const events = stepSimulation(sim, {}, 33);
    expect(events.some((e) => e.type === 'gold_lost')).toBe(true);
    expect(sim.gold).toBe(0);
    expect(sim.phase).toBe('bankrupting');

    // Review Focus #4: additional hits during bankrupting do not trigger spawn_reset
    const duringEvents = stepSimulation(sim, {}, 4000);
    expect(duringEvents.some((e) => e.type === 'spawn_reset')).toBe(false);
    expect(sim.phase).toBe('cutscene');
    expect(sim.cutsceneId).toBe('intermission_1');
  });

  it('forces bankruptcy on 1-4 red carpet so players never reach golden throne', () => {
    const sim = createSimulation(['p1', 'p2'], 0);
    enterStage(sim, '1-4', ['p1', 'p2'], 0);
    sim.keyIntroRemainingMs = 0;
    sim.gold = INITIAL_GOLD;
    sim.playerY = 110; // past redCarpetTriggerY

    const events = stepSimulation(sim, {}, 33);
    expect(sim.phase).toBe('bankrupting');
    expect(events.some((e) => e.type === 'bankrupt_blackout')).toBe(true);
    stepSimulation(sim, {}, 4000);
    expect(sim.gold).toBe(0);
    expect(sim.cutsceneId).toBe('intermission_1');
  });

  it('caps Stage 2 hunger at 65, emits monologues, resets at 0 hunger, and opens gate after all carob pods', () => {
    const sim = createSimulation(['p1', 'p2'], 0);
    enterStage(sim, '2-1', ['p1', 'p2'], 0);
    sim.keyIntroRemainingMs = 0;
    expect(sim.hunger).toBe(STAGE2_START_HUNGER);
    expect(sim.gateOpen).toBe(false);

    const emittedMonologues: string[] = [];
    for (const pod of STAGES['2-1'].carobPods) {
      sim.playerX = pod.x;
      sim.playerY = pod.y;
      const ev = stepSimulation(sim, {}, 33);
      expect(ev.some((e) => e.type === 'carob_eaten')).toBe(true);
      for (const e of ev) {
        if (e.type === 'monologue') emittedMonologues.push(e.text);
      }
      expect(sim.hunger).toBeLessThanOrEqual(STAGE2_MAX_HUNGER);
    }
    expect(emittedMonologues.length).toBeGreaterThan(0);
    expect(sim.gateOpen).toBe(true);

    // Hunger reaching 0 triggers spawn reset and restores STAGE2_START_HUNGER
    sim.hunger = 0.1;
    const starveEvents = stepSimulation(sim, {}, 1000);
    expect(starveEvents.some((e) => e.type === 'spawn_reset')).toBe(true);
    expect(sim.hunger).toBe(STAGE2_START_HUNGER);
  });
});
