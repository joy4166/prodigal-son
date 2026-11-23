import { describe, it, expect } from 'vitest';
import { CUTSCENES, getNextTransitionAfterCutscene } from '../src/shared/cutscenes';
import { STAGES, STAGE_ORDER, getNextTransitionAfterStage } from '../src/shared/maps/stages';
import { FATHER_RESCUE_PROGRESS } from '../src/shared/types';

describe('Cutscenes & 16 Sub-Stages', () => {
  it('defines exact panel counts and core narrative beats across all 5 cutscenes', () => {
    expect(CUTSCENES.prologue.panels).toHaveLength(3);
    expect(CUTSCENES.intermission_1.panels).toHaveLength(2);
    expect(CUTSCENES.intermission_2.panels).toHaveLength(3);
    expect(CUTSCENES.intermission_3.panels).toHaveLength(2);
    expect(CUTSCENES.epilogue.panels).toHaveLength(5);

    const epiText = CUTSCENES.epilogue.panels.map((p) => p.text).join(' ');
    expect(epiText).toContain('송아지');
    expect(epiText).toContain('둘째도');
    expect(getNextTransitionAfterCutscene('intermission_2')).toEqual({ type: 'stage', stageId: '3-1' });
    expect(getNextTransitionAfterCutscene('epilogue')).toEqual({ type: 'completed' });
  });

  it('defines all 16 sub-stages with required world gimmicks and transitions', () => {
    expect(STAGE_ORDER).toHaveLength(16);
    for (const id of STAGE_ORDER) {
      expect(STAGES[id].spawn.x).toBeGreaterThanOrEqual(16);
      expect(STAGES[id].spawn.y).toBeLessThanOrEqual(304);
    }
    expect(STAGES['1-4'].throneRect).not.toBeNull();
    expect(STAGES['1-4'].redCarpetTriggerY).not.toBeNull();
    expect(STAGES['2-1'].carobPods.length).toBeGreaterThanOrEqual(4);
    expect(STAGES['2-2'].carobPods.length).toBeGreaterThanOrEqual(4);
    expect(STAGES['3-1'].sandTiles.length).toBeGreaterThan(0);
    expect(STAGES['3-4'].windPattern).not.toBeNull();
    expect(STAGES['4-4'].fatherRescueTriggerProgress).toBe(FATHER_RESCUE_PROGRESS);
    expect(getNextTransitionAfterStage('1-4')).toEqual({ type: 'cutscene', cutsceneId: 'intermission_1' });
    expect(getNextTransitionAfterStage('2-4')).toEqual({ type: 'cutscene', cutsceneId: 'intermission_2' });
    expect(getNextTransitionAfterStage('3-4')).toEqual({ type: 'cutscene', cutsceneId: 'intermission_3' });
    expect(getNextTransitionAfterStage('4-4')).toEqual({ type: 'cutscene', cutsceneId: 'epilogue' });
  });
});
