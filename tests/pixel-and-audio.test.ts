import { describe, it, expect } from 'vitest';
import { PALETTE } from '../src/client/pixel/palette';
import { SPRITES } from '../src/client/pixel/sprites';
import { CUTSCENE_SCENE_TAGS } from '../src/client/pixel/cutscenePainter';
import { CUTSCENES } from '../src/shared/cutscenes';
import { SoundEngine } from '../src/client/audio';
import type { ObstacleKind } from '../src/shared/types';

describe('Pixel Art Atlas & Retro Audio', () => {
  it('defines valid uniform pixel matrices for every obstacle kind and character state', () => {
    const validateMatrix = (mat: readonly string[]) => {
      expect(mat.length).toBeGreaterThanOrEqual(8);
      for (const row of mat) {
        expect(row.length).toBe(mat[0].length);
        for (const ch of row) {
          expect(ch === '.' || ch in PALETTE).toBe(true);
        }
      }
    };

    const kinds: ObstacleKind[] = [
      'cup', 'dancer', 'luxury', 'feast', 'fake_friend',
      'bill', 'pig', 'debtor', 'rock', 'shame_shadow',
    ];
    for (const kind of kinds) {
      validateMatrix(SPRITES.obstacles[kind].default);
      if (SPRITES.obstacles[kind].alt) {
        validateMatrix(SPRITES.obstacles[kind].alt!);
      }
    }
    validateMatrix(SPRITES.playerWalk);
    validateMatrix(SPRITES.playerJitter);
    validateMatrix(SPRITES.playerFall);
    validateMatrix(SPRITES.fatherRun);
    validateMatrix(SPRITES.carobPod);
    for (const fxMat of Object.values(SPRITES.fx)) {
      validateMatrix(fxMat);
    }
    expect(SPRITES.obstacles.fake_friend.alt).toBeDefined();
    expect(SPRITES.obstacles.dancer.alt).toBeDefined();
  });

  it('covers all 15 cutscene panels across all 5 cutscenes', () => {
    for (const [id, def] of Object.entries(CUTSCENES)) {
      for (const panel of def.panels) {
        expect(CUTSCENE_SCENE_TAGS.has(`${id}:${panel.sceneTag}`)).toBe(true);
      }
    }
  });

  it('toggles mute safely and handles headless environment without AudioContext', () => {
    const audio = new SoundEngine();
    expect(audio.isMuted()).toBe(false);
    audio.setMuted(true);
    expect(audio.isMuted()).toBe(true);
    expect(() => {
      audio.playBgmForPhase('playing', 1);
      audio.stopWithRecordScratch();
      audio.playSfx('gold_lost');
    }).not.toThrow();
  });
});
