import type { GamePhase, WorldNumber } from '../shared/types';

export type SfxName =
  | 'gold_lost'
  | 'reset'
  | 'carob'
  | 'gate'
  | 'collapse'
  | 'embrace'
  | 'cut_type';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private bgmStep = 0;
  private currentThemeKey = '';

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock(): void {
    this.ensureContext();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopBgm();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  private playTone(freq: number, durationSec: number, type: OscillatorType, volume = 0.08): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec);
  }

  private stopBgm(): void {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    this.currentThemeKey = '';
  }

  playBgmForPhase(phase: GamePhase, world: WorldNumber): void {
    if (this.muted || phase === 'bankrupting' || phase === 'lobby') {
      if (phase === 'bankrupting' || phase === 'lobby') this.stopBgm();
      return;
    }
    const key = `${phase === 'completed' ? 'feast' : world}`;
    if (key === this.currentThemeKey) return;
    this.stopBgm();
    this.currentThemeKey = key;
    this.bgmStep = 0;

    const melodies: Record<string, { notes: number[]; wave: OscillatorType; tempoMs: number }> = {
      '1': { notes: [523, 659, 784, 659, 880, 784, 659, 587], wave: 'square', tempoMs: 220 },
      '2': { notes: [196, 185, 174, 165], wave: 'triangle', tempoMs: 420 },
      '3': { notes: [293, 329, 349, 329, 261, 293], wave: 'triangle', tempoMs: 360 },
      '4': { notes: [392, 440, 494, 587, 523, 494, 440], wave: 'sine', tempoMs: 320 },
      feast: { notes: [523, 587, 659, 784, 880, 784], wave: 'triangle', tempoMs: 280 },
    };

    const spec = melodies[key] ?? melodies['1'];
    if (typeof window === 'undefined') return;
    this.bgmTimer = setInterval(() => {
      if (this.muted) return;
      const freq = spec.notes[this.bgmStep % spec.notes.length];
      this.bgmStep++;
      this.playTone(freq, spec.tempoMs / 1200, spec.wave, 0.035);
    }, spec.tempoMs);
  }

  stopWithRecordScratch(): void {
    this.stopBgm();
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.35);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  playSfx(name: SfxName): void {
    switch (name) {
      case 'gold_lost':
        this.playTone(987, 0.08, 'square', 0.09);
        this.playTone(659, 0.16, 'sawtooth', 0.08);
        break;
      case 'reset':
        this.playTone(311, 0.12, 'sawtooth', 0.08);
        this.playTone(196, 0.18, 'triangle', 0.08);
        break;
      case 'carob':
        this.playTone(440, 0.08, 'triangle', 0.07);
        this.playTone(587, 0.1, 'triangle', 0.06);
        break;
      case 'gate':
        this.playTone(523, 0.1, 'square', 0.07);
        this.playTone(784, 0.18, 'square', 0.07);
        break;
      case 'collapse':
        this.playTone(130, 0.22, 'sawtooth', 0.09);
        break;
      case 'embrace':
        this.playTone(523, 0.18, 'sine', 0.08);
        this.playTone(659, 0.24, 'sine', 0.08);
        this.playTone(784, 0.32, 'triangle', 0.08);
        break;
      case 'cut_type':
        this.playTone(720, 0.025, 'square', 0.02);
        break;
    }
  }
}
