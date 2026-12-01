// public/js/renderer.mjs
// v4.1 NDS Pokemon Gen 4/5 2D Scrolling World Renderer (320x288 logical viewport over 768x768 maps).
// Modularized orchestrator delegating FX/auras/atmosphere to renderer-fx.mjs and
// pathfinding/conditional footsteps/compass/guilt-tags to renderer-guidance.mjs.

import {
  ARCADE_STAGES,
  GAME_HEIGHT,
  GAME_WIDTH,
  MAP_PIXEL_HEIGHT,
  MAP_PIXEL_WIDTH,
  PHYSICS,
  STAGE_META,
  TILE_SIZE,
} from '/shared/constants.mjs';
import {
  renderGracePathBeam,
  renderStageEntityAuras,
  renderSteppedDawnBands,
  renderTimedGateBar,
  renderVisionCone,
  renderZones,
  triggerStageFx,
  updateAndDrawStageAtmosphere,
  updateParticlesAndProjectPopups,
} from '/js/renderer-fx.mjs';
import {
  computeCappedGuiltTags,
  renderFloorGoldenFootsteps,
  renderWaypointCompass,
} from '/js/renderer-guidance.mjs';

const Y_SORT_PROP_IDS = new Set([10, 11, 14, 15]);
const FLOOR_PASS_TYPES = new Set([
  'crumble_tile',
  'switch_plate',
  'timed_switch',
  'trap_ambush',
  'slippery_puddle',
  'current_tile',
]);
const SPECIAL_PROP_ANIMS = new Set([
  'wave',
  'spin',
  'roll',
  'roll_cask',
  'roll_boulder',
  'shaking',
  'telegraph',
  'intact',
  'dissolving',
  'ticking',
  'condensing',
  'active',
  'fading',
  'demand_idle',
  'demand_dissolve',
  'squander_idle',
  'squander_dissolve',
  'kneel',
  'wine',
  'mud',
  'curtain_idle',
  'curtain_occupied',
  'hay_idle',
  'hay_occupied',
]);
const SPIN_FACINGS_16FPS = Object.freeze(['down', 'left', 'up', 'right']);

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

    // Preloads all 37 sprites (sprites-manifest.json v4.1), 8 48x48 maps & tilesets, and pure pixel UI icons
    this.manifest = null;
    this.spriteImages = new Map();
    this.maps = new Map();
    this.tilesetImages = new Map();
    this.bakedMaps = new Map();
    this.uiImages = {
      waypoint: null,
      alert: null,
      coin: null,
    };
    this.assetsReady = false;

    this.cameraX = 0;
    this.cameraY = 0;
    this.smoothPos = new Map();
    this.lastFrameMs = performance.now();
    this.lastRenderedStage = null;

    this.particles = [];
    this.popups = [];
    this.activePopups = [];
    this.screenFlash = null;
    this.localShakeMs = 0;
    this.gateBurstSec = 0;
    this.gateBurstPos = { x: 384, y: 108 };
    this.luxurySparkAccumSec = 0;
    this.sweatAccumSec = 0;
    this.tugSparkAccumSec = 0;
    this.fatherStepAccumSec = 0;
    this.dawnMoteAccumSec = 0;
    this.prevHordeCount = 0;
    this.activeGuiltTags = [];
    this.guidanceCache = { key: null, tiles: [], leadDir: null };
    this.lastFootstepCount = 0;
    this.lastLeadFootstepDir = null;

    this.windStreaks = Array.from({ length: 40 }, (_, i) => ({
      x: (i * 43) % GAME_WIDTH,
      y: (i * 29) % GAME_HEIGHT,
      len: 7 + (i % 5) * 3,
      speedMul: 1.45 + (i % 4) * 0.28,
      isGrain: i % 3 === 0,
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

    const tasks = [
      loadImg('/assets/ui/icon_waypoint_arrow.png').then((img) => {
        this.uiImages.waypoint = img;
      }),
      loadImg('/assets/ui/icon_alert_bang.png').then((img) => {
        this.uiImages.alert = img;
      }),
      loadImg('/assets/ui/icon_coin.png').then((img) => {
        this.uiImages.coin = img;
      }),
    ];

    if (this.manifest?.sprites) {
      for (const [key, spec] of Object.entries(this.manifest.sprites)) {
        tasks.push(
          loadImg(spec.file).then((img) => {
            if (img) this.spriteImages.set(key, img);
          })
        );
      }
    }

    for (const stageId of ARCADE_STAGES) {
      const mapId = STAGE_META[stageId]?.mapId;
      if (!mapId) continue;
      tasks.push(
        (async () => {
          const [mapRes, tileImg] = await Promise.all([
            fetch(`/assets/maps/${mapId}.json`)
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null),
            loadImg(`/assets/tiles/${mapId}_tiles.png`),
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

    const isOpen = (tx, ty) =>
      tx >= 0 && tx < width && ty >= 0 && ty < height && layers.collision[ty * width + tx] === 0;

    // Pass 1: Walkable ground + floor props + wall base
    for (let ty = 0; ty < height; ty += 1) {
      for (let tx = 0; tx < width; tx += 1) {
        const idx = ty * width + tx;
        const px = tx * TILE_SIZE;
        const py = ty * TILE_SIZE;

        drawTile(layers.ground[idx], px, py);

        const propId = layers.props[idx];
        if (!propId) continue;

        if (!Y_SORT_PROP_IDS.has(propId)) {
          drawTile(propId, px, py);
        } else {
          if (layers.collision[idx] === 1 && !(stageId.startsWith('STAGE_3') && propId === 10)) {
            drawTile(8, px, py);
          }
          tallProps.push({
            tx,
            ty,
            propId,
            sortY: py + TILE_SIZE - 1,
          });
        }
      }
    }

    // Pass 1.5: High-contrast 24x24px etched sandstone whirlwindDropZones spiral markers
    if (Array.isArray(mapData.whirlwindDropZones)) {
      for (const dz of mapData.whirlwindDropZones) {
        const cx = Math.round(dz.x);
        const cy = Math.round(dz.y);
        octx.fillStyle = 'rgba(110, 71, 43, 0.24)';
        for (let dy = -10; dy <= 10; dy += 1) {
          const span = Math.floor(Math.sqrt(Math.max(0, 100 - dy * dy)) * 1.15);
          octx.fillRect(cx - span, cy + dy, span * 2, 1);
        }
        for (let step = 0; step < 24; step += 1) {
          const ang = (Math.PI * 2 * step) / 24;
          const rx = Math.round(cx + Math.cos(ang) * 11.5);
          const ry = Math.round(cy + Math.sin(ang) * 9.5);
          octx.fillStyle = step % 2 === 0 ? '#6E472B' : '#8F5319';
          octx.fillRect(rx - 1, ry - 1, 2, 2);
        }
        for (let step = 0; step < 26; step += 1) {
          const ang = step * 0.54;
          const r = 1.8 + step * 0.34;
          const px = Math.round(cx + Math.cos(ang) * r);
          const py = Math.round(cy + Math.sin(ang) * r * 0.82);
          octx.fillStyle = '#6E472B';
          octx.fillRect(px, py + 1, 2, 1);
          octx.fillStyle = step % 2 === 0 ? '#FFF099' : '#FFF6E3';
          octx.fillRect(px, py, 2, 1);
        }
        octx.fillStyle = '#8F5319';
        octx.fillRect(cx - 2, cy - 2, 4, 4);
        octx.fillStyle = '#FFF6E3';
        octx.fillRect(cx - 1, cy - 1, 2, 2);
      }
    }

    // Pass 2: Exposed-Boundary 2px Warm Outlining
    for (let ty = 0; ty < height; ty += 1) {
      for (let tx = 0; tx < width; tx += 1) {
        const idx = ty * width + tx;
        if (layers.collision[idx] !== 1) continue;

        const propId = layers.props[idx];
        const openN = isOpen(tx, ty - 1);
        const openS = isOpen(tx, ty + 1);
        const openW = isOpen(tx - 1, ty);
        const openE = isOpen(tx + 1, ty);

        const openCount = (openN ? 1 : 0) + (openS ? 1 : 0) + (openW ? 1 : 0) + (openE ? 1 : 0);
        if (stageId.startsWith('STAGE_3') && propId === 10 && openCount >= 3) {
          continue;
        }

        const px = tx * TILE_SIZE;
        const py = ty * TILE_SIZE;

        if (openS) {
          octx.fillStyle = 'rgba(18, 13, 20, 0.26)';
          octx.fillRect(px, py + TILE_SIZE, TILE_SIZE, 4);
          octx.fillStyle = '#4E393B';
          octx.fillRect(px, py + TILE_SIZE - 3, TILE_SIZE, 1);
          octx.fillStyle = '#1E1619';
          octx.fillRect(px, py + TILE_SIZE - 2, TILE_SIZE, 2);
        }
        if (openN) {
          octx.fillStyle = '#1E1619';
          octx.fillRect(px, py, TILE_SIZE, 2);
          octx.fillStyle = 'rgba(255, 246, 227, 0.42)';
          octx.fillRect(px, py + 2, TILE_SIZE, 1);
        }
        if (openW) {
          octx.fillStyle = '#1E1619';
          octx.fillRect(px, py, 2, TILE_SIZE);
        }
        if (openE) {
          octx.fillStyle = '#1E1619';
          octx.fillRect(px + TILE_SIZE - 2, py, 2, TILE_SIZE);
        }
      }
    }

    this.bakedMaps.set(stageId, { canvas: off, tallProps, tileImg });
  }

  clampCameraX(targetCenterX) {
    return Math.max(0, Math.min(MAP_PIXEL_WIDTH - GAME_WIDTH, targetCenterX - GAME_WIDTH * 0.5));
  }

  clampCameraY(targetCenterY) {
    return Math.max(0, Math.min(MAP_PIXEL_HEIGHT - GAME_HEIGHT, targetCenterY - GAME_HEIGHT * 0.54));
  }

  triggerScreenShake(ms = 0) {
    const val = Number(ms);
    if (Number.isFinite(val) && val > 0) {
      this.localShakeMs = Math.max(this.localShakeMs, val);
    }
  }

  resetStageSmoothing(prodigal) {
    this.smoothPos.clear();
    this.particles = [];
    this.popups = [];
    this.activePopups = [];
    this.localShakeMs = 0;
    this.gateBurstSec = 0;
    this.prevHordeCount = 0;
    this.activeGuiltTags = [];
    this.guidanceCache = { key: null, tiles: [], leadDir: null };
    this.lastFootstepCount = 0;
    this.lastLeadFootstepDir = null;
    if (prodigal) {
      this.smoothPos.set('__prodigal__', { x: prodigal.x, y: prodigal.y });
      this.cameraX = this.clampCameraX(prodigal.x);
      this.cameraY = this.clampCameraY(prodigal.y);
    }
  }

  triggerFx(fxPayload, prodigalRef = null) {
    triggerStageFx(this, fxPayload, prodigalRef);
  }

  interpolateEntity(id, targetX, targetY, dt) {
    const prev = this.smoothPos.get(id);
    if (!prev || Math.hypot(targetX - prev.x, targetY - prev.y) > 84) {
      const fresh = { x: targetX, y: targetY };
      this.smoothPos.set(id, fresh);
      if (id === '__prodigal__') {
        this.cameraX = this.clampCameraX(targetX);
        this.cameraY = this.clampCameraY(targetY);
      }
      return fresh;
    }
    const alpha = Math.min(1, dt * 18);
    prev.x += (targetX - prev.x) * alpha;
    prev.y += (targetY - prev.y) * alpha;
    return prev;
  }

  projectToNormalizedScreen(worldX, worldY) {
    const nx = (worldX - this.cameraX) / GAME_WIDTH;
    const ny = (worldY - this.cameraY) / GAME_HEIGHT;
    return { nx, ny };
  }

  getSmoothProdigalPos(fallback) {
    return this.smoothPos.get('__prodigal__') || fallback;
  }

  render(gameState, nowMs = performance.now()) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    const ctx = this.ctx;
    const {
      stage,
      phase,
      prodigal,
      entities = [],
      hordeShadows = [],
      gracePath = null,
      dawnWaveProgress,
      stats = {},
      shockwaves = [],
      shockwave,
      climaxBeat = 0,
      waypoint,
      objectiveWaypoint,
    } = gameState;

    if (this.lastRenderedStage !== stage) {
      this.lastRenderedStage = stage;
      this.resetStageSmoothing(prodigal);
      this.screenFlash = null;
    }

    const smoothProd = this.interpolateEntity('__prodigal__', prodigal.x, prodigal.y, dt);

    const targetCamX = this.clampCameraX(smoothProd.x);
    const targetCamY = this.clampCameraY(smoothProd.y);
    this.cameraX += (targetCamX - this.cameraX) * Math.min(1, dt * 12);
    this.cameraY += (targetCamY - this.cameraY) * Math.min(1, dt * 12);

    const camX = Math.round(this.cameraX);
    const camY = Math.round(this.cameraY);

    const snapShakeMs = Number(gameState.screenShakeMs ?? stats.screenShakeMs ?? 0);
    this.localShakeMs = Math.max(0, this.localShakeMs - dt * 1000);
    const activeShakeMs = Math.max(snapShakeMs, this.localShakeMs);

    ctx.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    ctx.save();
    if (activeShakeMs > 0) {
      ctx.fillStyle = '#120D14';
      ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      const amp = Math.min(3, Math.max(1, Math.ceil((activeShakeMs / 650) * 3)));
      const shakeOx = Math.round(Math.sin(nowMs * 0.085) * amp);
      const shakeOy = Math.round(Math.cos(nowMs * 0.115) * amp);
      ctx.translate(shakeOx, shakeOy);
    }

    // 1. Pre-baked 768x768 ground + exposed-boundary wall mass + whirlwindDropZones spirals
    const baked = this.bakedMaps.get(stage);
    const mapData = this.maps.get(stage);
    if (baked) {
      ctx.drawImage(
        baked.canvas,
        camX,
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

    // 2. Seamless slippery_zone & current_stream floor zones
    if (mapData) {
      renderZones(ctx, stage, mapData, camX, camY, nowMs);
    }

    // 2.5. Conditional floor hint footsteps (>= 12s zero objective progress) + waypoint floor ring
    const activeWpFloor = objectiveWaypoint || waypoint;
    const footstepResult = renderFloorGoldenFootsteps(
      ctx,
      {
        guidanceCache: this.guidanceCache,
        stageId: stage,
        phase,
        mapData,
        smoothProd,
        activeWp: activeWpFloor,
        entities,
        camX,
        camY,
        noProgressSec: Number(stats?.noProgressSec ?? 0),
      },
      nowMs
    );
    this.guidanceCache = footstepResult.guidanceCache;
    this.lastFootstepCount = footstepResult.footstepCount;
    this.lastLeadFootstepDir = footstepResult.leadDir;

    // 3. Stage 1-2 Beat 4 Abyss Pit beneath collapsing floor
    if (stage === 'STAGE_1_2' && phase === 'BANKRUPTCY_CLIMAX' && climaxBeat === 4) {
      const px = Math.round(smoothProd.x - camX);
      const py = Math.round(smoothProd.y - camY);
      ctx.save();
      ctx.fillStyle = '#120D14';
      ctx.beginPath();
      ctx.ellipse(px, py - 2, 34, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5C1926';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Act 2 Quantized 2px-stepped Golden Path ribbon
    if (stage === 'STAGE_4_2' && gracePath) {
      renderGracePathBeam(ctx, this.particles, gracePath, camX, camY, dt, nowMs);
    }

    const drawQueue = [];
    const foregroundHeroQueue = [];
    const visibleShadows = [];
    const alertBadgePositions = [];
    const timedGateBars = [];
    const isDawnEmbraceActive =
      stage === 'STAGE_4_2' && dawnWaveProgress !== undefined && dawnWaveProgress > 0;

    if (baked) {
      for (const tp of baked.tallProps) {
        const sx = tp.tx * TILE_SIZE - camX;
        const sy = tp.ty * TILE_SIZE - camY;
        if (sx < -TILE_SIZE || sx > GAME_WIDTH + TILE_SIZE || sy < -TILE_SIZE || sy > GAME_HEIGHT + TILE_SIZE) {
          continue;
        }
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

    const pulseWave = 0.5 + 0.5 * Math.sin(nowMs * 0.008);

    // 5. Vision cones, stage entity auras & floor-level entities
    for (let idx = 0; idx < entities.length; idx += 1) {
      const ent = entities[idx];
      const pos = this.interpolateEntity(ent.id, ent.x, ent.y, dt);
      const sx = pos.x - camX;
      const sy = pos.y - camY;

      if (ent.hasVisionCone && sx >= -110 && sx <= GAME_WIDTH + 110 && sy >= -110 && sy <= GAME_HEIGHT + 110) {
        renderVisionCone(ctx, sx, sy, ent, Boolean(prodigal.hidden), nowMs);
        if (ent.alerted) {
          alertBadgePositions.push({ sx, sy: sy - 28 });
        }
      }

      if (sx < -56 || sx > GAME_WIDTH + 56 || sy < -56 || sy > GAME_HEIGHT + 56) {
        continue;
      }

      if (ent.type === 'accuser_shadow') {
        visibleShadows.push({ tagIdx: ent.tagIdx ?? 0, x: pos.x, y: pos.y, sx, sy });
      }

      renderStageEntityAuras(ctx, ent, sx, sy, stage, phase, pulseWave, nowMs, idx);

      if (ent.type === 'timed_gate' && ent.state === 'open' && !ent.latched) {
        timedGateBars.push({ sx, sy, timerRatio: ent.timerRatio ?? 100 });
      }

      if (FLOOR_PASS_TYPES.has(ent.type)) {
        this.drawSpriteEntity(
          ctx,
          {
            spriteKey: ent.type,
            x: pos.x,
            y: pos.y,
            z: 0,
            facing: ent.facing || 'down',
            anim: ent.anim || ent.state || 'idle',
            state: ent.state,
            invuln: false,
            fastHorde: false,
          },
          camX,
          camY,
          nowMs
        );
        if (ent.type === 'trap_ambush' && ent.state === 'telegraph') {
          ctx.save();
          ctx.strokeStyle = '#D14949';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(Math.round(sx), Math.round(sy - 2), 14, 9, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          alertBadgePositions.push({ sx, sy: sy - 22 });
        }
        continue;
      }

      const entDrawItem = {
        kind: 'entity',
        sortY: pos.y,
        spriteKey: ent.type,
        x: pos.x,
        y: pos.y,
        z: 0,
        facing: ent.facing || 'down',
        anim: ent.anim || ent.state || 'idle',
        state: ent.state,
        invuln: false,
        fastHorde: false,
      };

      if (isDawnEmbraceActive && ent.type === 'father') {
        foregroundHeroQueue.push(entDrawItem);
      } else {
        drawQueue.push(entDrawItem);
      }
    }

    // 6. Unpack 96-shadow compact hordeShadows [x0, y0, tagIdx0, state0, ...]
    const currentHordeCount = Array.isArray(hordeShadows) ? Math.floor(hordeShadows.length / 4) : 0;
    if (currentHordeCount > 0) {
      for (let i = 0; i < currentHordeCount; i += 1) {
        const base = i * 4;
        const hx = hordeShadows[base];
        const hy = hordeShadows[base + 1];
        const tagIdx = hordeShadows[base + 2];
        const stateCode = hordeShadows[base + 3];
        const sx = hx - camX;
        const sy = hy - camY;
        if (sx < -32 || sx > GAME_WIDTH + 32 || sy < -32 || sy > GAME_HEIGHT + 32) continue;

        visibleShadows.push({ tagIdx, x: hx, y: hy, sx, sy, stateCode });
        drawQueue.push({
          kind: 'entity',
          sortY: hy,
          spriteKey: 'accuser_shadow',
          x: hx + (stateCode === 1 ? Math.sin(nowMs * 0.04 + i) * 1.5 : 0),
          y: hy,
          z: stateCode === 2 ? 4 : 0,
          facing: hx < smoothProd.x ? 'right' : 'left',
          anim: 'walk',
          state: null,
          invuln: false,
          fastHorde: true,
          eyeGlint: true,
          sublimating: stateCode === 2,
        });
      }
    }

    if (stage === 'STAGE_4_2' && currentHordeCount < this.prevHordeCount && dawnWaveProgress !== undefined) {
      const dissolved = Math.min(8, this.prevHordeCount - currentHordeCount);
      for (let m = 0; m < dissolved; m += 1) {
        this.particles.push({
          x: camX + 24 + Math.random() * (GAME_WIDTH - 48),
          y: camY + GAME_HEIGHT * (1 - (dawnWaveProgress || 0)),
          vx: (Math.random() - 0.5) * 20,
          vy: -34 - Math.random() * 24,
          size: m % 2 === 0 ? 3 : 2,
          color: m % 3 === 0 ? '#B8D474' : m % 2 === 0 ? '#FFF099' : '#FFF6E3',
          life: 0.95,
        });
      }
    }
    this.prevHordeCount = currentHordeCount;

    if (stage === 'STAGE_4_2' && phase === 'FATHER_RESCUE' && dawnWaveProgress === undefined) {
      const fatherEnt = entities.find((e) => e.type === 'father' && e.anim === 'walk');
      if (fatherEnt) {
        this.fatherStepAccumSec += dt;
        if (this.fatherStepAccumSec >= 0.12) {
          this.fatherStepAccumSec = 0;
          const fPos = this.smoothPos.get(fatherEnt.id) || fatherEnt;
          this.particles.push({
            x: fPos.x + (Math.random() > 0.5 ? 3 : -3),
            y: fPos.y - 1,
            vx: 0,
            vy: -6,
            size: 3,
            color: '#FFF099',
            life: 0.75,
          });
        }
      }
    }

    const tugX = Boolean(prodigal.tugOfWar?.x);
    const tugY = Boolean(prodigal.tugOfWar?.y);
    const jitterAmp = PHYSICS.TUG_OF_WAR_JITTER_PX || 2.5;
    const prodJitterX = tugX ? Math.sin(nowMs * 0.095) * jitterAmp : 0;
    const prodJitterY = tugY ? Math.cos(nowMs * 0.095) * jitterAmp : 0;

    if (tugX || tugY) {
      this.tugSparkAccumSec += dt;
      if (this.tugSparkAccumSec >= 0.14) {
        this.tugSparkAccumSec = 0;
        const side = Math.random() > 0.5 ? 7 : -7;
        this.particles.push({
          x: smoothProd.x + side,
          y: smoothProd.y - 22,
          vx: side * 1.4,
          vy: 18,
          size: 2,
          color: '#A8E0E8',
          life: 0.32,
        });
        this.particles.push({
          x: smoothProd.x + (Math.random() - 0.5) * 10,
          y: smoothProd.y - 2,
          vx: (Math.random() - 0.5) * 32,
          vy: -18 - Math.random() * 12,
          size: 2,
          color: Math.random() > 0.5 ? '#F7C844' : '#D14949',
          life: 0.28,
        });
      }
    }

    const spriteKey = prodigal.spriteKey || 'prodigal_rich';
    const isStage3AirborneSpin = stage.startsWith('STAGE_3') && (prodigal.z || 0) > 1.5;
    const thornStunned =
      stage.startsWith('STAGE_3') &&
      Boolean(prodigal.stunned) &&
      (prodigal.z || 0) <= 0.5 &&
      phase === 'PLAYING';
    const isCollapsedKneel =
      Boolean(prodigal.kneeling) ||
      (prodigal.guiltKneelMs || 0) > 0 ||
      (stage === 'STAGE_4_2' && (phase === 'SELF_COLLAPSE' || phase === 'ENCIRCLEMENT_STUN'));
    const hasKneelSprite = Boolean(this.manifest?.sprites?.[spriteKey]?.animations?.kneel);

    const prodFacing = isStage3AirborneSpin
      ? SPIN_FACINGS_16FPS[Math.floor((nowMs / 1000) * 16) % 4]
      : prodigal.facing || 'down';
    const prodAnim = isStage3AirborneSpin
      ? 'walk'
      : isCollapsedKneel && hasKneelSprite
        ? 'kneel'
        : prodigal.anim || 'idle';
    const guiltCrouchPx =
      isCollapsedKneel && hasKneelSprite
        ? 0
        : (prodigal.guiltKneelMs || 0) > 0
          ? 3
          : (stats.guilt || 0) >= 50
            ? 1
            : 0;

    const prodDrawItem = {
      kind: 'entity',
      sortY: smoothProd.y,
      spriteKey,
      x: smoothProd.x + prodJitterX,
      y: smoothProd.y + prodJitterY,
      z: prodigal.z || 0,
      crouchPx: guiltCrouchPx,
      kneeling: isCollapsedKneel,
      thornStunned,
      hiddenStealth: Boolean(prodigal.hidden),
      facing: prodFacing,
      anim: prodAnim,
      state: null,
      invuln: prodigal.invuln,
      fastHorde: false,
    };

    if (isDawnEmbraceActive) {
      foregroundHeroQueue.push(prodDrawItem);
    } else {
      drawQueue.push(prodDrawItem);
    }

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
          item.tx * TILE_SIZE - camX,
          item.ty * TILE_SIZE - camY,
          TILE_SIZE,
          TILE_SIZE
        );
      } else {
        this.drawSpriteEntity(ctx, item, camX, camY, nowMs);
      }
    }

    if (isDawnEmbraceActive) {
      renderSteppedDawnBands(
        ctx,
        this,
        dawnWaveProgress,
        smoothProd.x - 6,
        smoothProd.y,
        camX,
        camY,
        dt
      );
      foregroundHeroQueue.sort((a, b) => a.sortY - b.sortY);
      for (const hero of foregroundHeroQueue) {
        this.drawSpriteEntity(ctx, hero, camX, camY, nowMs);
      }
    }

    // 7. Timed Gate 28x5px Overhead Countdown Bars & Alert '!' Badges
    for (const bar of timedGateBars) {
      renderTimedGateBar(ctx, bar.sx, bar.sy, bar.timerRatio, nowMs);
    }

    for (const badge of alertBadgePositions) {
      const bx = Math.round(badge.sx);
      const by = Math.round(badge.sy - Math.abs(Math.sin(nowMs * 0.02)) * 4);
      if (this.uiImages.alert) {
        ctx.drawImage(this.uiImages.alert, bx - 8, by - 8, 16, 16);
      } else {
        ctx.fillStyle = '#D14949';
        ctx.fillRect(bx - 6, by - 6, 12, 12);
      }
    }

    if (phase === 'PLAYING' && (prodigal.guiltKneelMs || 0) > 0) {
      const px = Math.round(smoothProd.x - camX);
      const py = Math.round(smoothProd.y - camY - 34);
      const ratio = Math.max(0, Math.min(1, 1 - prodigal.guiltKneelMs / 1500));
      ctx.fillStyle = '#120D14';
      ctx.fillRect(px - 16, py - 3, 32, 6);
      ctx.strokeStyle = '#FFF099';
      ctx.lineWidth = 1;
      ctx.strokeRect(px - 16.5, py - 3.5, 33, 7);
      ctx.fillStyle = '#F7C844';
      ctx.fillRect(px - 15, py - 2, Math.max(2, Math.round(30 * ratio)), 4);
    }

    // 8. Stage 4 Capped Guilt-Tag Layout for High-DPI DOM Overlay
    if (
      stage.startsWith('STAGE_4') &&
      (phase === 'PLAYING' || phase === 'SELF_COLLAPSE' || phase === 'ENCIRCLEMENT_STUN')
    ) {
      this.activeGuiltTags = computeCappedGuiltTags(
        visibleShadows,
        smoothProd,
        phase,
        camX,
        camY,
        nowMs
      );
    } else {
      this.activeGuiltTags = [];
    }

    const activeShockList = shockwaves.length > 0 ? shockwaves : shockwave ? [shockwave] : [];

    // 9. Stage Atmosphere & Guilt Tunnel Vignette
    updateAndDrawStageAtmosphere(ctx, this, {
      stage,
      phase,
      stats,
      smoothProd,
      camX,
      camY,
      shockwaves: activeShockList,
      climaxBeat,
      dt,
      nowMs,
    });

    // 10. World Particles & High-DPI De-Overlapped DOM Popups Projection
    updateParticlesAndProjectPopups(ctx, this, camX, camY, dt, alertBadgePositions, timedGateBars);

    // 11. 18px Inset Edge Waypoint Compass
    const activeWp = objectiveWaypoint || waypoint;
    if (phase === 'PLAYING' && activeWp) {
      renderWaypointCompass(ctx, this.uiImages.waypoint, activeWp, smoothProd, camX, camY, nowMs);
    }

    ctx.restore();
  }

  drawSpriteEntity(ctx, item, camX, camY, nowMs) {
    if (item.invuln && !(item.z > 0.5) && Math.floor(nowMs / 85) % 2 === 0) {
      return;
    }

    const spec = this.manifest?.sprites?.[item.spriteKey];
    const sheet = this.spriteImages.get(item.spriteKey);
    let screenX = Math.round(item.x - camX);
    const groundY = Math.round(item.y - camY);

    if (
      (item.spriteKey === 'crumble_tile' && item.state === 'shaking') ||
      (item.spriteKey === 'trap_ambush' && item.state === 'telegraph') ||
      item.kneeling ||
      item.thornStunned
    ) {
      const shakeFreq = item.thornStunned ? 40 : 45;
      screenX += Math.floor(nowMs / shakeFreq) % 2 === 0 ? -1 : 1;
    }

    if (item.z > 0.5) {
      const shadowScale = Math.max(0.35, 1 - item.z / 64);
      ctx.save();
      ctx.fillStyle = 'rgba(18, 13, 20, 0.44)';
      ctx.beginPath();
      ctx.ellipse(
        screenX,
        groundY - 2,
        Math.max(3, Math.round(8 * shadowScale)),
        Math.max(2, Math.round(4 * shadowScale)),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }

    const screenY = groundY - Math.round(item.z || 0) + (item.crouchPx || 0);

    if (spec && sheet) {
      let animKey = 'idle';
      if (item.state && spec.animations[item.state]) {
        animKey = item.state;
      } else if (item.anim && spec.animations[item.anim]) {
        animKey = item.anim;
      } else if (spec.animations[item.facing]) {
        animKey = item.facing;
      } else {
        animKey = Object.keys(spec.animations)[0];
      }

      const animDef = spec.animations[animKey] || Object.values(spec.animations)[0];
      let col = animDef.idleFrame ?? 0;

      const isDirectionalWalker =
        (spec.category === 'character' || spec.category === 'npc' || spec.category === 'hazard') &&
        !SPECIAL_PROP_ANIMS.has(animKey);

      const shouldAnimate = isDirectionalWalker
        ? item.anim === 'walk' || item.fastHorde
        : animDef.frames.length > 1;

      if (shouldAnimate && animDef.frames.length > 0) {
        const fps = item.fastHorde ? 12 : animDef.fps || 6;
        const frameIdx = Math.floor((nowMs / 1000) * fps) % animDef.frames.length;
        col = animDef.frames[frameIdx];
      }

      const sx = col * spec.frameWidth;
      const sy = (animDef.row || 0) * spec.frameHeight;
      const dx = screenX - spec.anchor.x;
      const dy = screenY - spec.anchor.y;

      ctx.save();
      if (item.hiddenStealth) {
        ctx.globalAlpha = 0.62;
      } else if (item.sublimating) {
        ctx.globalAlpha = 0.55;
      }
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
      ctx.restore();

      if (item.eyeGlint && !item.sublimating) {
        ctx.fillStyle = (screenX + screenY) % 2 === 0 ? '#D14949' : '#FFF099';
        ctx.fillRect(screenX - 2, screenY - 19, 1, 1);
        ctx.fillRect(screenX + 1, screenY - 19, 1, 1);
      }

      if (item.hiddenStealth) {
        ctx.fillStyle = '#120D14';
        ctx.fillRect(screenX - 5, screenY - 33, 10, 6);
        ctx.fillStyle = '#B8D474';
        ctx.fillRect(screenX - 4, screenY - 32, 8, 4);
      }

      // Stage 3 Cactus Thorn-Stun: 3 crisp orbiting pixel stars (standing pose, distinct from Stage 4 kneel)
      if (item.thornStunned) {
        for (let s = 0; s < 3; s += 1) {
          const ang = nowMs * 0.009 + (Math.PI * 2 * s) / 3;
          const starX = Math.round(screenX + Math.cos(ang) * 8);
          const starY = Math.round(screenY - 30 + Math.sin(ang) * 3);
          ctx.fillStyle = '#1E1619';
          ctx.fillRect(starX - 1, starY - 1, 3, 3);
          ctx.fillStyle = s === 0 ? '#FFF099' : '#F7C844';
          ctx.fillRect(starX - 1, starY, 3, 1);
          ctx.fillRect(starX, starY - 1, 1, 3);
        }
      }
      return;
    }

    ctx.fillStyle = '#1E1619';
    ctx.fillRect(screenX - 7, screenY - 22, 14, 22);
    ctx.fillStyle = '#D14949';
    ctx.fillRect(screenX - 6, screenY - 14, 12, 12);
  }
}
