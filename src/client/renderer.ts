import { STAGES } from '../shared/maps/stages';
import {
  MAP_SIZE_PX,
  TILE_SIZE_PX,
  type RoomSnapshot,
  type SimEvent,
} from '../shared/types';
import { PALETTE } from './pixel/palette';
import { drawPixelSprite, SPRITES } from './pixel/sprites';

export interface CoinParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  lifeMs: number;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  lifeMs: number;
}

export interface RendererVisualState {
  coinParticles: CoinParticle[];
  floatingTexts: FloatingText[];
  shakeRemainingMs: number;
  blackoutActive: boolean;
  activeMonologue: string | null;
}

export class GameRenderer {
  private coinParticles: CoinParticle[] = [];
  private floatingTexts: FloatingText[] = [];
  private shakeRemainingMs = 0;
  private blackoutActive = false;
  private activeMonologue: string | null = null;
  private monologueTimerMs = 0;
  private lastNowMs: number | null = null;

  pushEvents(events: SimEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'gold_lost') {
        this.shakeRemainingMs = 280;
        this.floatingTexts.push({
          x: ev.x,
          y: Math.max(24, ev.y - 14),
          text: `-${ev.amount.toLocaleString('en-US')} G!`,
          color: '#F87171',
          lifeMs: 1100,
        });
        for (let i = 0; i < 10; i++) {
          const angle = (Math.PI * 2 * i) / 10;
          const speed = 35 + (i % 3) * 20;
          this.coinParticles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 18,
            lifeMs: 650,
          });
        }
      } else if (ev.type === 'bankrupt_blackout') {
        this.blackoutActive = true;
        this.shakeRemainingMs = 450;
      } else if (ev.type === 'monologue') {
        this.activeMonologue = ev.text;
        this.monologueTimerMs = 2600;
      } else if (ev.type === 'spawn_reset') {
        this.shakeRemainingMs = Math.max(this.shakeRemainingMs, 180);
      } else if (ev.type === 'father_rescue_started') {
        this.shakeRemainingMs = 220;
      }
    }
  }

  getVisualState(): RendererVisualState {
    return {
      coinParticles: [...this.coinParticles],
      floatingTexts: [...this.floatingTexts],
      shakeRemainingMs: this.shakeRemainingMs,
      blackoutActive: this.blackoutActive,
      activeMonologue: this.activeMonologue,
    };
  }

  private stepEffects(dtMs: number, snapshot: RoomSnapshot): void {
    const dtSec = dtMs / 1000;
    this.shakeRemainingMs = Math.max(0, this.shakeRemainingMs - dtMs);

    this.coinParticles = this.coinParticles
      .map((p) => ({
        ...p,
        x: p.x + p.vx * dtSec,
        y: p.y + p.vy * dtSec,
        vy: p.vy + 85 * dtSec,
        lifeMs: p.lifeMs - dtMs,
      }))
      .filter((p) => p.lifeMs > 0);

    this.floatingTexts = this.floatingTexts
      .map((t) => ({
        ...t,
        y: t.y - 22 * dtSec,
        lifeMs: t.lifeMs - dtMs,
      }))
      .filter((t) => t.lifeMs > 0);

    if (snapshot.phase === 'bankrupting') {
      this.blackoutActive = true;
    } else if (
      snapshot.phase === 'playing' ||
      snapshot.phase === 'key_intro' ||
      snapshot.phase === 'lobby' ||
      snapshot.world !== 1
    ) {
      this.blackoutActive = false;
    }

    if (snapshot.monologueText) {
      this.activeMonologue = snapshot.monologueText;
      this.monologueTimerMs = Math.max(this.monologueTimerMs, 300);
    } else if (this.monologueTimerMs > 0) {
      this.monologueTimerMs = Math.max(0, this.monologueTimerMs - dtMs);
      if (this.monologueTimerMs === 0) {
        this.activeMonologue = null;
      }
    }
  }

  renderFrame(ctx: CanvasRenderingContext2D, snapshot: RoomSnapshot, nowMs: number): void {
    ctx.imageSmoothingEnabled = false;
    const dtMs = this.lastNowMs === null ? 16 : Math.min(100, Math.max(0, nowMs - this.lastNowMs));
    this.lastNowMs = nowMs;
    this.stepEffects(dtMs, snapshot);

    const stage = STAGES[snapshot.stageId];
    ctx.save();

    if (this.shakeRemainingMs > 0) {
      const sx = Math.round(Math.sin(nowMs * 0.09) * 3);
      const sy = Math.round(Math.cos(nowMs * 0.11) * 3);
      ctx.translate(sx, sy);
    }

    // 1. World floor tiles
    const floorColors: Record<number, [string, string]> = {
      1: this.blackoutActive ? ['#18181B', '#27272A'] : ['#1E1B4B', '#2E1065'],
      2: ['#3B2313', '#4A2C18'],
      3: ['#92400E', '#B45309'],
      4: ['#14532D', '#166534'],
    };
    const [cA, cB] = floorColors[snapshot.world] ?? ['#1E293B', '#334155'];
    for (let row = 0; row < 20; row++) {
      for (let col = 0; col < 20; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? cA : cB;
        ctx.fillRect(col * TILE_SIZE_PX, row * TILE_SIZE_PX, TILE_SIZE_PX, TILE_SIZE_PX);
      }
    }

    // 1-4 red carpet & golden throne
    if (snapshot.stageId === '1-4' && !this.blackoutActive) {
      ctx.fillStyle = '#991B1B';
      ctx.fillRect(128, 48, 64, 248);
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(126, 48, 2, 248);
      ctx.fillRect(192, 48, 2, 248);
    }
    if (stage.throneRect) {
      ctx.fillStyle = this.blackoutActive ? '#334155' : '#CA8A04';
      ctx.fillRect(stage.throneRect.x, stage.throneRect.y, stage.throneRect.w, stage.throneRect.h);
      ctx.fillStyle = this.blackoutActive ? '#475569' : '#FACC15';
      ctx.fillRect(stage.throneRect.x + 6, stage.throneRect.y + 4, stage.throneRect.w - 12, stage.throneRect.h - 10);
    }

    // Stage 3 sand tiles & collapsed holes
    const collapsedSet = new Set(snapshot.collapsedTiles ?? []);
    for (const tile of stage.sandTiles) {
      const key = `${tile.col},${tile.row}`;
      const tx = tile.col * TILE_SIZE_PX;
      const ty = tile.row * TILE_SIZE_PX;
      if (collapsedSet.has(key)) {
        ctx.fillStyle = '#090D16';
        ctx.fillRect(tx, ty, TILE_SIZE_PX, TILE_SIZE_PX);
      } else {
        const timer = snapshot.sandTileTimers?.[key];
        ctx.fillStyle = timer !== undefined ? '#F59E0B' : '#FBBF24';
        ctx.fillRect(tx + 1, ty + 1, TILE_SIZE_PX - 2, TILE_SIZE_PX - 2);
      }
    }

    // Exit gate / father's house
    if (stage.exitRect) {
      const er = stage.exitRect;
      ctx.fillStyle = snapshot.gateOpen
        ? snapshot.world === 4
          ? '#FACC15'
          : '#22C55E'
        : '#64748B';
      ctx.fillRect(er.x, er.y, er.w, er.h);
      ctx.strokeStyle = '#0F172A';
      ctx.strokeRect(er.x, er.y, er.w, er.h);
    }

    // Walls
    ctx.fillStyle = snapshot.world === 1 && !this.blackoutActive ? '#4C1D95' : '#1E293B';
    for (const w of stage.walls) {
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeStyle = '#0F172A';
      ctx.strokeRect(w.x, w.y, w.w, w.h);
    }

    // Carob pods
    const collected = new Set(snapshot.collectedPodIds ?? []);
    for (const pod of stage.carobPods) {
      if (collected.has(pod.id)) continue;
      drawPixelSprite(ctx, SPRITES.carobPod, pod.x - 6, pod.y - 4, 1);
    }

    // Obstacles
    for (const obs of snapshot.obstacles ?? []) {
      const entry = SPRITES.obstacles[obs.kind];
      const sprite = (obs.variant === 'alt' || this.blackoutActive) && entry.alt ? entry.alt : entry.default;
      drawPixelSprite(ctx, sprite, obs.x - sprite[0].length / 2, obs.y - sprite.length / 2, 1);
      if (obs.kind === 'shame_shadow' && obs.label) {
        ctx.fillStyle = '#F8FAFC';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(obs.label, Math.round(obs.x), Math.round(obs.y - 12));
      }
    }

    // Blackout spotlight & crack under player
    if (this.blackoutActive) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, MAP_SIZE_PX, MAP_SIZE_PX);
      ctx.arc(snapshot.playerX, snapshot.playerY, 44, 0, Math.PI * 2, true);
      ctx.clip();
      ctx.fillStyle = 'rgba(9, 11, 18, 0.78)';
      ctx.fillRect(0, 0, MAP_SIZE_PX, MAP_SIZE_PX);
      ctx.restore();
      drawPixelSprite(ctx, SPRITES.fx.crack, snapshot.playerX - 8, snapshot.playerY + 4, 1);
    }

    // Player character
    let pOffX = 0;
    let pOffY = 0;
    let playerMat = SPRITES.playerWalk;
    if (this.blackoutActive) {
      playerMat = SPRITES.playerFall;
    } else if (snapshot.isJittering) {
      playerMat = SPRITES.playerJitter;
      const pulse = Math.floor(nowMs / 40) % 2 === 0 ? 2 : -2;
      if (snapshot.conflictAxes.includes('horizontal')) pOffX = pulse;
      if (snapshot.conflictAxes.includes('vertical')) pOffY = pulse;
    }
    drawPixelSprite(ctx, playerMat, snapshot.playerX - 8 + pOffX, snapshot.playerY - 8 + pOffY, 1);

    if (snapshot.isJittering && !this.blackoutActive) {
      drawPixelSprite(ctx, SPRITES.fx.sweat, snapshot.playerX - 14, snapshot.playerY - 16, 1);
      drawPixelSprite(ctx, SPRITES.fx.clash, snapshot.playerX + 8, snapshot.playerY - 16, 1);
      ctx.fillStyle = '#FACC15';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('?!', Math.round(snapshot.playerX), Math.round(snapshot.playerY - 13));
    }

    // Father rescue sprint sprite
    if (snapshot.fatherX !== null && snapshot.fatherY !== null) {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
      ctx.beginPath();
      ctx.arc(snapshot.fatherX, snapshot.fatherY, 22, 0, Math.PI * 2);
      ctx.fill();
      drawPixelSprite(ctx, SPRITES.fatherRun, snapshot.fatherX - 8, snapshot.fatherY - 8, 1);
    }

    // Stage 3 wind streaks
    if (snapshot.windActive) {
      ctx.fillStyle = 'rgba(253, 230, 138, 0.45)';
      for (let i = 0; i < 6; i++) {
        const wy = (i * 53 + Math.floor(nowMs * 0.04)) % MAP_SIZE_PX;
        const wx = ((i * 71 + Math.floor(nowMs * 0.12)) % MAP_SIZE_PX);
        ctx.fillRect(wx, wy, 14, 2);
      }
    }

    // Stage 3 limited vision vignette
    if (snapshot.visionRadius !== null) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, MAP_SIZE_PX, MAP_SIZE_PX);
      ctx.arc(snapshot.playerX, snapshot.playerY, snapshot.visionRadius, 0, Math.PI * 2, true);
      ctx.clip();
      ctx.fillStyle = 'rgba(15, 18, 28, 0.88)';
      ctx.fillRect(0, 0, MAP_SIZE_PX, MAP_SIZE_PX);
      ctx.restore();
    }

    // Coin particles & floating -G texts
    for (const p of this.coinParticles) {
      drawPixelSprite(ctx, SPRITES.fx.coin, p.x - 4, p.y - 4, 1);
    }
    for (const ft of this.floatingTexts) {
      ctx.fillStyle = PALETTE.K;
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, Math.round(ft.x) + 1, Math.round(ft.y) + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
    }

    // Overhead monologue pixel speech bubble
    if (this.activeMonologue) {
      const bx = Math.max(66, Math.min(MAP_SIZE_PX - 66, Math.round(snapshot.playerX)));
      const by = Math.max(24, Math.round(snapshot.playerY - 26));
      const bw = Math.min(180, this.activeMonologue.length * 8 + 18);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(bx - bw / 2, by - 11, bw, 16);
      ctx.strokeStyle = '#12131A';
      ctx.strokeRect(bx - bw / 2, by - 11, bw, 16);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.activeMonologue, bx, by);
    }

    ctx.restore();
  }
}
