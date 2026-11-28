// public/js/audio.mjs
// Dependency-free Web Audio API 8-bit NDS chiptune BGM & SFX engine (v2.1).
// Supports all 8 sub-stages, dramatic stage climaxes, and lingering starry ending chords.

const MUTE_STORAGE_KEY = 'rotp_audio_muted_v1';

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const BGM_THEMES = Object.freeze({
  LOBBY: {
    stepMs: 260,
    wave: 'triangle',
    gain: 0.045,
    melody: [62, 65, 69, 74, 72, 69, 65, 67, 62, 65, 69, 72, 69, null, 67, null],
    bass:   [50, null, 50, null, 48, null, 48, null, 46, null, 46, null, 45, null, 45, null],
  },
  PROLOGUE: {
    stepMs: 310,
    wave: 'triangle',
    gain: 0.045,
    melody: [62, 69, 65, 62, 60, 67, 64, null, 58, 65, 62, 58, 57, null, 64, null],
    bass:   [50, null, null, null, 48, null, null, null, 46, null, null, null, 45, null, null, null],
  },
  STAGE_1_1: {
    stepMs: 155,
    wave: 'square',
    gain: 0.032,
    melody: [74, 78, 81, 78, 83, 81, 78, 74, 76, 79, 81, 79, 78, 76, 74, null],
    bass:   [50, 50, 57, 57, 59, 59, 54, 54, 55, 55, 57, 57, 50, null, 57, null],
  },
  STAGE_1_2: {
    stepMs: 145,
    wave: 'square',
    gain: 0.034,
    melody: [78, 81, 86, 85, 81, 78, 79, 83, 81, 78, 76, 74, 78, null, 81, null],
    bass:   [50, 57, 50, 57, 54, 61, 55, 62, 57, 57, 52, 52, 50, null, 45, null],
  },
  STAGE_1_DARK: {
    stepMs: 420,
    wave: 'triangle',
    gain: 0.03,
    melody: [50, null, null, null, 46, null, 45, null],
    bass:   [38, null, null, null, 34, null, null, null],
  },
  STAGE_2_1: {
    stepMs: 285,
    wave: 'triangle',
    gain: 0.045,
    melody: [57, null, 60, 58, 57, null, 55, null, 53, null, 57, 55, 50, null, null, null],
    bass:   [45, null, null, null, 43, null, null, null, 41, null, null, null, 38, null, null, null],
  },
  STAGE_2_2: {
    stepMs: 255,
    wave: 'triangle',
    gain: 0.045,
    melody: [62, null, 65, 64, 62, 58, 57, null, 55, 58, 62, 60, 57, null, null, null],
    bass:   [38, null, 45, null, 43, null, 45, null, 46, null, 43, null, 38, null, null, null],
  },
  STAGE_3_1: {
    stepMs: 185,
    wave: 'square',
    gain: 0.028,
    melody: [64, 65, 64, 62, 64, null, 69, 65, 64, 65, 62, 60, 57, null, null, null],
    bass:   [45, 45, null, 45, 46, 46, null, 46, 45, 45, null, 43, 45, null, null, null],
  },
  STAGE_3_2: {
    stepMs: 210,
    wave: 'triangle',
    gain: 0.04,
    melody: [69, 72, 71, 69, 65, null, 64, 62, 64, 69, 67, 64, 62, null, null, null],
    bass:   [45, null, 45, null, 41, null, 41, null, 43, null, 40, null, 38, null, null, null],
  },
  STAGE_4_1: {
    stepMs: 230,
    wave: 'triangle',
    gain: 0.042,
    melody: [58, 62, 65, null, 57, 60, 64, null, 55, 58, 62, 65, 64, null, 61, null],
    bass:   [46, null, 46, null, 45, null, 45, null, 43, null, 43, null, 45, null, 45, null],
  },
  STAGE_4_2: {
    stepMs: 215,
    wave: 'triangle',
    gain: 0.044,
    melody: [62, 65, 69, null, 64, 67, 72, null, 65, 69, 74, 72, 69, null, 67, null],
    bass:   [50, null, 50, null, 48, null, 48, null, 46, null, 46, null, 45, null, 45, null],
  },
  GRACE_HYMN: {
    stepMs: 240,
    wave: 'triangle',
    gain: 0.055,
    melody: [65, 69, 72, 77, 76, 72, 74, 69, 70, 74, 77, 81, 79, 77, 77, null],
    bass:   [53, null, 48, null, 50, null, 45, null, 46, null, 53, null, 48, null, 53, null],
  },
  EPILOGUE: {
    stepMs: 340,
    wave: 'triangle',
    gain: 0.04,
    melody: [69, null, 67, 65, 64, null, 62, null, 60, null, 58, 57, 57, null, null, null],
    bass:   [45, null, null, null, 41, null, null, null, 43, null, null, null, 45, null, null, null],
  },
  STARRY_ENDING: {
    stepMs: 440,
    wave: 'triangle',
    gain: 0.042,
    melody: [65, 69, 72, 79, 77, null, 72, null, 70, 74, 77, 81, 77, null, null, null],
    bass:   [41, null, null, null, 48, null, null, null, 46, null, null, null, 41, null, null, null],
  },
});

export class ChiptuneAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.muted = this.loadMutePref();
    this.unlocked = false;
    this.currentThemeKey = null;
    this.stepIndex = 0;
    this.loopTimer = null;

    this.bindGestureUnlock();
  }

  loadMutePref() {
    try {
      return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  saveMutePref() {
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }

  bindGestureUnlock() {
    const unlock = () => {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.ctx && this.ctx.state === 'running') {
        this.unlocked = true;
      }
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    window.addEventListener('click', unlock, { passive: true });
  }

  ensureContext() {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.7;
      this.masterGain.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this.saveMutePref();
    this.ensureContext();
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.7, this.ctx.currentTime);
    }
    if (!this.muted && this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setBgmTheme(themeKey) {
    if (this.currentThemeKey === themeKey) return;
    this.currentThemeKey = themeKey;
    this.stepIndex = 0;
    clearInterval(this.loopTimer);
    this.loopTimer = null;

    const theme = BGM_THEMES[themeKey];
    if (!theme) return;

    this.loopTimer = setInterval(() => {
      this.playBgmStep(theme);
    }, theme.stepMs);
  }

  playBgmStep(theme) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const idx = this.stepIndex % theme.melody.length;
    this.stepIndex += 1;

    const mel = theme.melody[idx];
    const bas = theme.bass[idx % theme.bass.length];
    const durSec = (theme.stepMs / 1000) * 0.86;

    if (mel !== null && mel !== undefined) {
      this.triggerTone(midiToFreq(mel), durSec, theme.wave, theme.gain);
    }
    if (bas !== null && bas !== undefined) {
      this.triggerTone(midiToFreq(bas), durSec * 0.95, 'triangle', theme.gain * 0.75);
    }
  }

  triggerTone(freq, durationSec, type = 'square', peakGain = 0.05, delaySec = 0, slideToFreq = null) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideToFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(24, slideToFreq),
        start + Math.max(0.03, durationSec)
      );
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peakGain, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(0.03, durationSec));

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  }

  playSfx(name) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
      if (ctx.state !== 'running') return;
    }

    switch (name) {
      case 'ui_tap':
        this.triggerTone(660, 0.06, 'square', 0.045, 0);
        break;
      case 'confirm_ready':
        this.triggerTone(587.3, 0.08, 'square', 0.05, 0);
        this.triggerTone(880, 0.12, 'square', 0.05, 0.07);
        break;
      case 'wealth_deposit':
        // Celebratory 7-note ascending golden arpeggio for ₩ 100,000,000 showcase!
        [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0].forEach((f, i) => {
          this.triggerTone(f, 0.22, i < 4 ? 'square' : 'triangle', 0.065, i * 0.085);
        });
        break;
      case 'coin_leech':
        this.triggerTone(987.77, 0.07, 'square', 0.055, 0);
        this.triggerTone(659.25, 0.11, 'sawtooth', 0.06, 0.06);
        this.triggerTone(329.63, 0.15, 'sawtooth', 0.06, 0.12);
        break;
      case 'debt_hit':
        this.triggerTone(220, 0.12, 'sawtooth', 0.07, 0);
        this.triggerTone(155.56, 0.18, 'sawtooth', 0.07, 0.08);
        break;
      case 'bankrupt':
        [311.13, 277.18, 233.08, 174.61].forEach((f, i) => {
          this.triggerTone(f, 0.28, 'sawtooth', 0.075, i * 0.16);
        });
        break;
      case 'spotlight_isolate':
      case 'lights_out':
        // Heavy stage breaker shutoff thud
        this.triggerTone(140, 0.22, 'sawtooth', 0.09, 0, 42);
        this.triggerTone(82, 0.28, 'triangle', 0.08, 0.04, 36);
        break;
      case 'floor_drop':
        this.triggerTone(520, 0.65, 'triangle', 0.075, 0, 68);
        break;
      case 'pig_launch':
        this.triggerTone(210, 0.18, 'square', 0.065, 0, 540);
        this.triggerTone(160, 0.16, 'sawtooth', 0.06, 0.19, 95);
        break;
      case 'carob_eat':
        this.triggerTone(523.25, 0.09, 'triangle', 0.07, 0);
        this.triggerTone(698.46, 0.14, 'triangle', 0.07, 0.07);
        break;
      case 'checkpoint_reset':
        this.triggerTone(293.66, 0.12, 'square', 0.06, 0);
        this.triggerTone(196.0, 0.22, 'square', 0.06, 0.1);
        break;
      case 'switch_open':
        [440.0, 554.37, 659.25, 880.0].forEach((f, i) => {
          this.triggerTone(f, 0.14, 'triangle', 0.065, i * 0.065);
        });
        break;
      case 'trap_alert':
        this.triggerTone(987.77, 0.07, 'square', 0.065, 0);
        this.triggerTone(1318.51, 0.11, 'square', 0.065, 0.065);
        break;
      case 'thorn_prick':
        this.triggerTone(349.23, 0.08, 'sawtooth', 0.065, 0);
        this.triggerTone(233.08, 0.14, 'sawtooth', 0.065, 0.06);
        break;
      case 'wind_warn':
        this.triggerTone(784, 0.08, 'square', 0.045, 0);
        this.triggerTone(784, 0.08, 'square', 0.045, 0.12);
        break;
      case 'mirage_fade':
        [783.99, 698.46, 587.33, 466.16].forEach((f, i) => {
          this.triggerTone(f, 0.11, 'triangle', 0.055, i * 0.06);
        });
        break;
      case 'shadow_hit':
        this.triggerTone(146.83, 0.18, 'sawtooth', 0.075, 0);
        this.triggerTone(110.0, 0.24, 'sawtooth', 0.075, 0.09);
        break;
      case 'gate_light_burst':
        [440.0, 554.37, 659.25, 880.0, 1108.73].forEach((f, i) => {
          this.triggerTone(f, 0.34, 'triangle', 0.065, i * 0.06);
        });
        break;
      case 'father_rescue':
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
          this.triggerTone(f, 0.28, 'triangle', 0.075, i * 0.08);
        });
        break;
      case 'triple_shockwave':
        [0, 0.28, 0.56].forEach((offset, waveIdx) => {
          const base = 523.25 * Math.pow(1.12246, waveIdx);
          this.triggerTone(base, 0.42, 'triangle', 0.07, offset);
          this.triggerTone(base * 1.5, 0.42, 'triangle', 0.055, offset + 0.04);
        });
        break;
      case 'restore_robe':
        [587.33, 739.99, 880.0, 1174.66].forEach((f, i) => {
          this.triggerTone(f, 0.22, 'triangle', 0.065, i * 0.075);
        });
        break;
      case 'ending_chord':
        // Warm lingering Fmaj9 starry night chord
        [174.61, 261.63, 349.23, 440.0, 523.25, 659.25, 783.99].forEach((f, i) => {
          this.triggerTone(f, 2.2, 'triangle', 0.042, i * 0.09);
        });
        break;
      default:
        break;
    }
  }
}
