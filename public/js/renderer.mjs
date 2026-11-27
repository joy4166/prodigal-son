// public/js/renderer.mjs
// NDS Pokemon Gen 4/5 Top-Down Pixel World Renderer (320x288 logical resolution).
// Features:
// - Preloaded sprites-manifest.json + 15 sprite sheets + 4 stage maps & 16x16 tilesets
// - Offscreen cached ground/border layer + Y-sorted 3D props, entities, and Prodigal
// - Smooth 60fps snapshot interpolation + camera clamping
// - Floating coin/debt/carob popups, hunger sweat particles, sandstorm wind streaks,
//   mirage sand dissolve motes, encirclement dread vignette, and Father's Grace Shockwave.

import {
  FX_EVENTS,
  GAME_HEIGHT,
  GAME_WIDTH,
  MAP_PIXEL_HEIGHT,
  STAGE_CONFIG,
  TILE_SIZE,
  WIND_VECTORS_8,
} from '/shared/constants.mjs';

const TALL_PROP_IDS = new Set([8, 9, 10, 11, 14, 15]);

function loadImg(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export class WorldRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;

    this.manifest = null;
    this.spriteImages = new Map();
    this.maps = new Map();
    this.tilesetImages = new Map();
    this.bakedMaps = new Map(); // stageId -> { canvas, tallProps: [{ tx, ty, propId, sortY }] }
    this.assetsReady = false;

    // Smooth camera & interpolated visual positions
    this.cameraY = MAP_PIXEL_HEIGHT - GAME_HEIGHT;
    this.smoothPos = new Map(); // id ('__prodigal__' | entityId) -> { x, y }
    this.lastFrameMs = performance.now();

    // Particle & popup pools
    this.particles = [];
    this.popups = [];
    this.screenFlash = null; // { color, alpha, decay }
    this.sweatAccumSec = 0;

    // Pre-seeded sandstorm streak pool
    this.windStreaks = Array.from({ length: 28 }, (_, i) => ({
      x: (i * 47) % GAME_WIDTH,
      y: (i * 31) % GAME_HEIGHT,
      len: 7 + (i % 4) * 3,
      speedMul: 1.5 + (i % 3) * 0.35,
    }));
  }

  async preloadAssets() {
    try {
      const manifestRes = await fetch('/assets/sprites/sprites-manifest.json');
      if (manifestRes.ok) {
        this.manifest = await manifestRes.json();
      }
    } catch {
      this.manifest = null;
    }

    const tasks = [];

    if (this.manifest?.sprites) {
      for (const [key, spec] of Object.entries(this.manifest.sprites)) {
        tasks.push(
          loadImg(spec.file).then((img) => {
            if (img) this.spriteImages.set(key, img);
          })
        );
      }
    }

    for (const [stageId, num] of [
      ['STAGE_1', 1],
      ['STAGE_2', 2],
      ['STAGE_3', 3],
      ['STAGE_4', 4],
    ]) {
      tasks.push(
        (async () => {
          const [mapRes, tileImg] = await Promise.all([
            fetch(`/assets/maps/stage${num}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
            loadImg(`/assets/tiles/stage${num}_tiles.png`),
          ]);
          if (mapRes) this.maps.set(stageId, mapRes);
          if (tileImg) this.tilesetImages.set(stageId, tileImg);
          if (mapRes && tileImg) {
            this.bakeStageMap(stageId, mapRes, tileImg);
          }
        })()
      );
    }

    await Promise.all(tasks);
    this.assetsReady = true;
  }

  bakeStageMap(stageId, mapData, tileImg) {
    const off = document.createElement('canvas');
    off.width = mapData.width * TILE_SIZE;
    off.height = mapData.height * TILE_SIZE;
    const octx = off.getContext('2d');
    octx.imageSmoothingEnabled = false;

    const tallProps = [];
    const { width, height, layers } = mapData;

    const drawTile = (tileId, dx, dy) => {
      if (!tileId || tileId <= 0) return;
      const sx = (tileId % 8) * TILE_SIZE;
      const sy = Math.floor(tileId / 8) * TILE_SIZE;
      octx.drawImage(tileImg, sx, sy, TILE_SIZE, TILE_SIZE, dx, dy, TILE_SIZE, TILE_SIZE);
    };

    for (let ty = 0; ty < height; ty += 1) {
      for (let tx = 0; tx < width; tx += 1) {
        const idx = ty * width + tx;
        const px = tx * TILE_SIZE;
        const py = ty * TILE_SIZE;

        drawTile(layers.ground[idx], px, py);

        const propId = layers.props[idx];
        if (!propId) continue;

        const isOuterBorder = tx <= 1 || tx >= width - 2 || ty <= 1 || ty >= height - 1;
        // Quicksand (Stage 3 prop 11) is flat on the desert floor, whereas pillars/trees/stanchions are tall 3D props
        const isFlatQuicksand = stageId === 'STAGE_3' && propId === 11;

        if (isOuterBorder || isFlatQuicksand || !TALL_PROP_IDS.has(propId)) {
          drawTile(propId, px, py);
        } else {
          tallProps.push({
            tx,
            ty,
            propId,
            sortY: py + TILE_SIZE - 1,
          });
        }
      }
    }

    this.bakedMaps.set(stageId, { canvas: off, tallProps, tileImg });
  }

  resetStageSmoothing(prodigal) {
    this.smoothPos.clear();
    this.particles = [];
    this.popups = [];
    if (prodigal) {
      this.smoothPos.set('__prodigal__', { x: prodigal.x, y: prodigal.y });
      this.cameraY = Math.max(
        0,
        Math.min(MAP_PIXEL_HEIGHT - GAME_HEIGHT, prodigal.y - GAME_HEIGHT * 0.6)
      );
    }
  }

  triggerFx(fxPayload) {
    const { fx, x = 160, y = 480, amount = 0 } = fxPayload;

    switch (fx) {
      case FX_EVENTS.DEBT_HIT: {
        // Replace prior debt popup so rapid climax cascade never smudges into overlapping text
        this.popups = this.popups.filter((p) => !p.isDebt);
        const formatted = `-₩${Number(amount).toLocaleString('ko-KR')}`;
        this.popups.push({
          isDebt: true,
          x,
          y: y - 20,
          text: formatted,
          color: '#F28D85',
          outline: '#1E1619',
          life: 1.0,
          maxLife: 1.0,
          vy: -18,
        });
        for (let i = 0; i < 8; i += 1) {
          const ang = (Math.PI * 2 * i) / 8;
          this.particles.push({
            x,
            y: y - 12,
            vx: Math.cos(ang) * 42,
            vy: Math.sin(ang) * 34 - 16,
            size: 3,
            color: i % 2 === 0 ? '#F7C844' : '#D14949',
            life: 0.55,
          });
        }
        this.screenFlash = { color: 'rgba(209, 73, 73, 0.28)', alpha: 1, decay: 3.2 };
        break;
      }

      case FX_EVENTS.BANKRUPT: {
        this.popups = this.popups.filter((p) => !p.isDebt);
        this.popups.push({
          isDebt: true,
          x: 160,
          y: y - 22,
          text: '파산!! -₩9,999,999,999',
          color: '#FFF099',
          outline: '#5C1926',
          life: 2.0,
          maxLife: 2.0,
          vy: -10,
        });
        this.screenFlash = { color: 'rgba(255, 246, 227, 0.55)', alpha: 1, decay: 1.8 };
        break;
      }

      case FX_EVENTS.CAROB_EAT: {
        this.popups.push({
          x,
          y: y - 22,
          text: '+28 허기 회복',
          color: '#B8D474',
          outline: '#1E1619',
          life: 0.95,
          maxLife: 0.95,
          vy: -20,
        });
        for (let i = 0; i < 7; i += 1) {
          this.particles.push({
            x: x + (i - 3) * 4,
            y: y - 10,
            vx: (i - 3) * 8,
            vy: -28 - (i % 3) * 8,
            size: 2,
            color: '#B8D474',
            life: 0.55,
          });
        }
        break;
      }

      case FX_EVENTS.CHECKPOINT_RESET: {
        this.smoothPos.delete('__prodigal__');
        this.popups.push({
          x,
          y: y - 26,
          text: '체크포인트 복귀',
          color: '#F2D28B',
          outline: '#1E1619',
          life: 1.0,
          maxLife: 1.0,
          vy: -16,
        });
        this.screenFlash = { color: 'rgba(110, 71, 43, 0.42)', alpha: 1, decay: 2.5 };
        break;
      }

      case FX_EVENTS.MIRAGE_FADE: {
        this.popups.push({
          x,
          y: y - 28,
          text: '신기루 소멸…',
          color: '#A8E0E8',
          outline: '#1E1619',
          life: 1.1,
          maxLife: 1.1,
          vy: -16,
        });
        for (let i = 0; i < 14; i += 1) {
          this.particles.push({
            x: x - 16 + (i % 7) * 5,
            y: y - 6 - Math.floor(i / 7) * 12,
            vx: 18 + (i % 4) * 8,
            vy: -18 - (i % 3) * 10,
            size: 2,
            color: i % 2 === 0 ? '#A8E0E8' : '#F2D28B',
            life: 0.75,
          });
        }
        break;
      }

      case FX_EVENTS.SHADOW_HIT: {
        this.screenFlash = { color: 'rgba(67, 43, 79, 0.45)', alpha: 1, decay: 2.8 };
        for (let i = 0; i < 8; i += 1) {
          const ang = (Math.PI * 2 * i) / 8;
          this.particles.push({
            x,
            y: y - 12,
            vx: Math.cos(ang) * 36,
            vy: Math.sin(ang) * 36,
            size: 3,
            color: '#432B4F',
            life: 0.45,
          });
        }
        break;
      }

      case FX_EVENTS.FATHER_RESCUE: {
        this.screenFlash = { color: 'rgba(255, 240, 153, 0.65)', alpha: 1, decay: 1.5 };
        for (let i = 0; i < 24; i += 1) {
          const ang = (Math.PI * 2 * i) / 24;
          this.particles.push({
            x,
            y: y - 12,
            vx: Math.cos(ang) * (55 + (i % 3) * 20),
            vy: Math.sin(ang) * (55 + (i % 3) * 20),
            size: 3,
            color: i % 2 === 0 ? '#FFF099' : '#F7C844',
            life: 0.95,
          });
        }
        break;
      }

      case FX_EVENTS.RESTORE_ROBE: {
        this.popups.push({
          x,
          y: y - 30,
          text: '제일 좋은 옷과 가락지!',
          color: '#FFF099',
          outline: '#5C1926',
          life: 1.5,
          maxLife: 1.5,
          vy: -14,
        });
        for (let i = 0; i < 16; i += 1) {
          const ang = (Math.PI * 2 * i) / 16;
          this.particles.push({
            x: x + Math.cos(ang) * 10,
            y: y - 14 + Math.sin(ang) * 10,
            vx: Math.cos(ang) * 22,
            vy: -26 + Math.sin(ang) * 12,
            size: 2,
            color: i % 3 === 0 ? '#D14949' : '#FFF099',
            life: 0.85,
          });
        }
        break;
      }

      default:
        break;
    }
  }

  interpolateEntity(id, targetX, targetY, dt) {
    const prev = this.smoothPos.get(id);
    if (!prev || Math.hypot(targetX - prev.x, targetY - prev.y) > 48) {
      const fresh = { x: targetX, y: targetY };
      this.smoothPos.set(id, fresh);
      if (id === '__prodigal__') {
        this.cameraY = Math.max(
          0,
          Math.min(MAP_PIXEL_HEIGHT - GAME_HEIGHT, targetY - GAME_HEIGHT * 0.6)
        );
      }
      return fresh;
    }
    const alpha = Math.min(1, dt * 18);
    prev.x += (targetX - prev.x) * alpha;
    prev.y += (targetY - prev.y) * alpha;
    return prev;
  }

  /**
   * Projects world coordinates into normalized [0..1] viewport coordinates inside the 320x288 canvas
   */
  projectToNormalizedScreen(worldX, worldY) {
    const sx = worldX / GAME_WIDTH;
    const sy = (worldY - this.cameraY) / GAME_HEIGHT;
    return { nx: sx, ny: sy };
  }

  getSmoothProdigalPos(fallback) {
    return this.smoothPos.get('__prodigal__') || fallback;
  }

  render(gameState, nowMs = performance.now()) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    const ctx = this.ctx;
    const { stage, phase, prodigal, entities, stats, shockwave } = gameState;

    const smoothProd = this.interpolateEntity('__prodigal__', prodigal.x, prodigal.y, dt);

    const targetCamY = Math.max(
      0,
      Math.min(MAP_PIXEL_HEIGHT - GAME_HEIGHT, smoothProd.y - GAME_HEIGHT * 0.6)
    );
    this.cameraY += (targetCamY - this.cameraY) * Math.min(1, dt * 12);
    const camY = Math.round(this.cameraY);

    ctx.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // 1. Draw pre-baked ground + flat props layer
    const baked = this.bakedMaps.get(stage);
    if (baked) {
      ctx.drawImage(
        baked.canvas,
        0,
        camY,
        GAME_WIDTH,
        GAME_HEIGHT,
        0,
        0,
        GAME_WIDTH,
        GAME_HEIGHT
      );
    } else {
      ctx.fillStyle = '#332429';
      ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    }

    // 2. Build Y-sorted draw list (tall props + entities + prodigal)
    const drawQueue = [];

    if (baked) {
      for (const tp of baked.tallProps) {
        const sy = tp.ty * TILE_SIZE - camY;
        if (sy < -TILE_SIZE || sy > GAME_HEIGHT + TILE_SIZE) continue;
        drawQueue.push({
          kind: 'tile_prop',
          sortY: tp.sortY,
          tx: tp.tx,
          ty: tp.ty,
          propId: tp.propId,
          tileImg: baked.tileImg,
        });
      }
    }

    for (const ent of entities) {
      const pos = this.interpolateEntity(ent.id, ent.x, ent.y, dt);
      if (pos.y - camY < -56 || pos.y - camY > GAME_HEIGHT + 56) continue;
      drawQueue.push({
        kind: 'entity',
        sortY: pos.y,
        spriteKey: ent.type,
        x: pos.x,
        y: pos.y,
        facing: ent.facing || 'down',
        anim: ent.anim || (ent.state ? ent.state : 'idle'),
        state: ent.state,
        invuln: false,
      });
    }

    drawQueue.push({
      kind: 'entity',
      sortY: smoothProd.y,
      spriteKey: prodigal.spriteKey || 'prodigal_rich',
      x: smoothProd.x,
      y: smoothProd.y,
      facing: prodigal.facing || 'up',
      anim: prodigal.anim || 'idle',
      state: null,
      invuln: prodigal.invuln,
    });

    drawQueue.sort((a, b) => a.sortY - b.sortY);

    for (const item of drawQueue) {
      if (item.kind === 'tile_prop') {
        const sx = (item.propId % 8) * TILE_SIZE;
        const sy = Math.floor(item.propId / 8) * TILE_SIZE;
        ctx.drawImage(
          item.tileImg,
          sx,
          sy,
          TILE_SIZE,
          TILE_SIZE,
          item.tx * TILE_SIZE,
          item.ty * TILE_SIZE - camY,
          TILE_SIZE,
          TILE_SIZE
        );
      } else {
        this.drawSpriteEntity(ctx, item, camY, nowMs);
      }
    }

    // 3. Stage-specific continuous environmental FX
    this.updateAndDrawStageAtmosphere(ctx, { stage, phase, stats, smoothProd, camY, shockwave, dt, nowMs });

    // 4. Particles & Floating Pixel Popups
    this.updateAndDrawParticles(ctx, camY, dt);
  }

  drawSpriteEntity(ctx, item, camY, nowMs) {
    if (item.invuln && Math.floor(nowMs / 85) % 2 === 0) {
      return;
    }

    const spec = this.manifest?.sprites?.[item.spriteKey];
    const sheet = this.spriteImages.get(item.spriteKey);
    const screenX = Math.round(item.x);
    const screenY = Math.round(item.y - camY);

    if (spec && sheet) {
      let animKey = 'idle';
      if (spec.animations[item.state]) {
        animKey = item.state;
      } else if (spec.animations[item.facing]) {
        animKey = item.facing;
      } else {
        animKey = Object.keys(spec.animations)[0];
      }

      const animDef = spec.animations[animKey] || Object.values(spec.animations)[0];
      let col = animDef.idleFrame ?? 0;

      const isMovingChar =
        spec.category === 'character' || spec.category === 'npc' || spec.category === 'hazard';
      const shouldAnimate = isMovingChar ? item.anim === 'walk' : animDef.frames.length > 1;

      if (shouldAnimate && animDef.frames.length > 0) {
        const frameIdx = Math.floor((nowMs / 1000) * (animDef.fps || 6)) % animDef.frames.length;
        col = animDef.frames[frameIdx];
      }

      const sx = col * spec.frameWidth;
      const sy = (animDef.row || 0) * spec.frameHeight;
      const dx = screenX - spec.anchor.x;
      const dy = screenY - spec.anchor.y;

      ctx.drawImage(
        sheet,
        sx,
        sy,
        spec.frameWidth,
        spec.frameHeight,
        dx,
        dy,
        spec.frameWidth,
        spec.frameHeight
      );
      return;
    }

    // Minimal fallback block if manifest still loading
    ctx.fillStyle = '#1E1619';
    ctx.fillRect(screenX - 7, screenY - 22, 14, 22);
    ctx.fillStyle = '#D14949';
    ctx.fillRect(screenX - 6, screenY - 14, 12, 12);
  }

  updateAndDrawStageAtmosphere(ctx, { stage, phase, stats, smoothProd, camY, shockwave, dt, nowMs }) {
    // Stage 1: Flashing red debt border & cold ash bankruptcy dim
    if (stage === 'STAGE_1') {
      if ((stats.wealth ?? 0) < 0 && phase === 'PLAYING') {
        const pulse = 0.2 + 0.18 * Math.abs(Math.sin(nowMs * 0.008));
        ctx.strokeStyle = `rgba(209, 73, 73, ${pulse + 0.35})`;
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, GAME_WIDTH - 4, GAME_HEIGHT - 4);
      }
      if (phase === 'BANKRUPTCY_CLIMAX' && (stats.wealth ?? 0) <= STAGE_CONFIG.STAGE_1.MAX_CLIMAX_DEBT) {
        ctx.fillStyle = 'rgba(18, 13, 20, 0.52)';
        ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      }
    }

    // Stage 2: Hunger sweat droplets around the prodigal when hunger < 68
    if (stage === 'STAGE_2' && phase === 'PLAYING' && (stats.hunger ?? 100) < 68) {
      this.sweatAccumSec += dt;
      const interval = (stats.hunger ?? 100) < 30 ? 0.24 : 0.45;
      if (this.sweatAccumSec >= interval) {
        this.sweatAccumSec = 0;
        const side = Math.random() > 0.5 ? 8 : -9;
        this.particles.push({
          x: smoothProd.x + side,
          y: smoothProd.y - 22,
          vx: side * 0.8,
          vy: 22,
          size: 2,
          color: '#A8E0E8',
          life: 0.42,
        });
      }
    }

    // Stage 3: Directional sandstorm wind streaks & pre-shift warning border
    if (stage === 'STAGE_3' && phase === 'PLAYING') {
      const wind = WIND_VECTORS_8.find((w) => w.id === stats.windDir) || WIND_VECTORS_8[0];
      ctx.strokeStyle = 'rgba(255, 246, 227, 0.46)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const s of this.windStreaks) {
        s.x = (s.x + wind.dx * 135 * s.speedMul * dt + GAME_WIDTH * 2) % GAME_WIDTH;
        s.y = (s.y + wind.dy * 135 * s.speedMul * dt + GAME_HEIGHT * 2) % GAME_HEIGHT;
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + wind.dx * s.len, s.y + wind.dy * s.len);
      }
      ctx.stroke();

      if (stats.inShelter) {
        ctx.strokeStyle = 'rgba(184, 212, 116, 0.7)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(Math.round(smoothProd.x) - 10, Math.round(smoothProd.y - camY) - 28, 20, 30);
      }

      if (stats.windWarnDir) {
        const blink = Math.floor(nowMs / 140) % 2 === 0;
        if (blink) {
          ctx.strokeStyle = '#F7C844';
          ctx.lineWidth = 3;
          ctx.strokeRect(1.5, 1.5, GAME_WIDTH - 3, GAME_HEIGHT - 3);
        }
      }
    }

    // Stage 4: Dread vignette on encirclement -> Multi-ring Golden Grace Shockwave!
    if (stage === 'STAGE_4') {
      if (phase === 'ENCIRCLEMENT_STUN') {
        const grad = ctx.createRadialGradient(
          smoothProd.x,
          smoothProd.y - camY - 12,
          22,
          smoothProd.x,
          smoothProd.y - camY - 12,
          170
        );
        grad.addColorStop(0, 'rgba(18, 13, 20, 0)');
        grad.addColorStop(1, 'rgba(18, 13, 20, 0.76)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      }

      if (shockwave) {
        const sx = shockwave.x;
        const sy = shockwave.y - camY;
        ctx.save();
        ctx.strokeStyle = '#FFF099';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(sx, sy, shockwave.r, 0, Math.PI * 2);
        ctx.stroke();

        if (shockwave.r > 18) {
          ctx.strokeStyle = '#F7C844';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(sx, sy, shockwave.r * 0.72, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    if (this.screenFlash) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, this.screenFlash.alpha);
      ctx.fillStyle = this.screenFlash.color;
      ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      ctx.restore();
      this.screenFlash.alpha -= this.screenFlash.decay * dt;
      if (this.screenFlash.alpha <= 0) this.screenFlash = null;
    }
  }

  updateAndDrawParticles(ctx, camY, dt) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y - camY), p.size, p.size);
    }

    ctx.font = 'bold 9px Galmuri11, DungGeunMo, monospace';
    ctx.textAlign = 'center';
    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i];
      pop.y += pop.vy * dt;
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      const px = Math.max(46, Math.min(GAME_WIDTH - 46, Math.round(pop.x)));
      const py = Math.max(14, Math.min(GAME_HEIGHT - 10, Math.round(pop.y - camY)));

      ctx.fillStyle = pop.outline;
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        ctx.fillText(pop.text, px + ox, py + oy);
      }
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, px, py);
    }
  }
}
