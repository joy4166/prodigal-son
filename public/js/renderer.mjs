// public/js/renderer.mjs
// v2.1 NDS Pokemon Gen 4/5 2D Scrolling World Renderer (320x288 viewport over 768x768 maps).
// Features:
// - Preloads 28 sprites (sprites-manifest.json), 8 48x48 maps & tilesets (stage1_1..4_2), and UI icons
// - Exposed-boundary 2px warm wall outlining (zero internal Lego grid lines) + Y-sorted 3D landmarks
// - Smooth 2D camera clamping [0, 448] x [0, 480] + 18px inset edge waypoint compass
// - Stage 1 pulsing hazard rings, COIN_LEECH stream, & 4-beat Throne Spotlight/Floor-Drop cinema
// - Stage 2 parabolic z-arc PIG_LAUNCH, pursuer torch glow, trap_ambush '!' badge, & waving Father mirage
// - Stage 3 dense 62 px/s sandstorm streaks, cactus thorn flash, & 4 nostalgia oasis mirages
// - Stage 4 capped dark guilt-tag pills (ART_BIBLE §1.2), 40-shadow horde, barefoot Father footprints,
//   & Triple Golden Shockwaves ascending into light motes

import {
  ARCADE_STAGES,
  FX_EVENTS,
  GAME_HEIGHT,
  GAME_WIDTH,
  MAP_PIXEL_HEIGHT,
  MAP_PIXEL_WIDTH,
  SHADOW_GUILT_TAGS,
  STAGE_META,
  TILE_SIZE,
  WIND_VECTORS_8,
} from '/shared/constants.mjs';

const Y_SORT_PROP_IDS = new Set([10, 11, 14, 15]);
const STAGE1_RING_HAZARDS = new Set([
  'wine_table',
  'feast_cart',
  'party_dancer',
  'temptress',
  'luxury_chest',
  'false_friend',
]);
const MIRAGE_SET = new Set(['mirage_house', 'mirage_room', 'mirage_food', 'mirage_smile']);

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
    this.bakedMaps = new Map(); // stageId -> { canvas, tallProps, tileImg }
    this.uiImages = {
      waypoint: null,
      alert: null,
      coin: null,
    };
    this.assetsReady = false;

    // Smooth 2D camera & interpolated visual positions
    this.cameraX = 0;
    this.cameraY = 0;
    this.smoothPos = new Map(); // id ('__prodigal__' | entityId) -> { x, y }
    this.lastFrameMs = performance.now();

    // Particle & popup pools
    this.particles = [];
    this.popups = [];
    this.screenFlash = null; // { color, alpha, decay }
    this.gateBurstSec = 0;
    this.gateBurstPos = { x: 384, y: 108 };
    this.sweatAccumSec = 0;
    this.fatherStepAccumSec = 0;
    this.prevVisibleShadowIds = new Set();
    this.activeGuiltTags = [];

    // Dense 62 px/s sandstorm streak pool
    this.windStreaks = Array.from({ length: 44 }, (_, i) => ({
      x: (i * 43) % GAME_WIDTH,
      y: (i * 29) % GAME_HEIGHT,
      len: 8 + (i % 5) * 3,
      speedMul: 1.65 + (i % 4) * 0.32,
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

  /**
   * Bakes the 768x768 stage ground + wall masses with Exposed-Boundary 2px Warm Outlining
   * (ART_BIBLE.md v2.1 §1.1 & §5.1 — zero internal Lego grid lines!).
   */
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

    // Pass 1: Walkable ground (1..7) + non-colliding floor accents (12, 13) + solid wall masses (8, 9)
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
          // If a 3D landmark sits inside solid wall rim, also lay wall base (8) under it so exposed rim joins seamlessly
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

    // Pass 2: Exposed-Boundary 2px Warm Outlining + North Rim Highlight + South Floor Drop Shadow
    for (let ty = 0; ty < height; ty += 1) {
      for (let tx = 0; tx < width; tx += 1) {
        const idx = ty * width + tx;
        if (layers.collision[idx] !== 1) continue;

        const propId = layers.props[idx];
        const openN = isOpen(tx, ty - 1);
        const openS = isOpen(tx, ty + 1);
        const openW = isOpen(tx - 1, ty);
        const openE = isOpen(tx + 1, ty);

        // Standalone Stage 3 windbreak boulders surrounded by sand keep their organic oval boulder silhouette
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

  resetStageSmoothing(prodigal) {
    this.smoothPos.clear();
    this.particles = [];
    this.popups = [];
    this.gateBurstSec = 0;
    this.prevVisibleShadowIds.clear();
    this.activeGuiltTags = [];
    if (prodigal) {
      this.smoothPos.set('__prodigal__', { x: prodigal.x, y: prodigal.y });
      this.cameraX = this.clampCameraX(prodigal.x);
      this.cameraY = this.clampCameraY(prodigal.y);
    }
  }

  triggerFx(fxPayload, prodigalRef = null) {
    const { fx, x = 384, y = 384, amount = 0 } = fxPayload;
    const prod = this.smoothPos.get('__prodigal__') || prodigalRef || { x, y };

    switch (fx) {
      case FX_EVENTS.COIN_LEECH: {
        this.popups = this.popups.filter((p) => !p.isDebt);
        const formatted = `-₩${Number(amount).toLocaleString('ko-KR')}`;
        this.popups.push({
          isDebt: true,
          x: prod.x,
          y: prod.y - 24,
          text: formatted,
          color: '#FFF099',
          outline: '#5C1926',
          life: 0.95,
          vy: -18,
        });
        // Gold coin stream sucked from Prodigal toward chasing false_friend (x, y)
        for (let i = 0; i < 10; i += 1) {
          const dx = x - prod.x;
          const dy = y - prod.y;
          this.particles.push({
            x: prod.x + (i - 5) * 2,
            y: prod.y - 14 - (i % 3) * 3,
            vx: dx * 2.2 + (i % 3 - 1) * 14,
            vy: dy * 2.2 - 18,
            size: 3,
            color: i % 2 === 0 ? '#FFF099' : '#F7C844',
            life: 0.45 + (i % 3) * 0.08,
          });
        }
        break;
      }

      case FX_EVENTS.DEBT_HIT: {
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
          x: prod.x,
          y: prod.y - 26,
          text: '파산!! -₩9,999,999',
          color: '#FFF099',
          outline: '#5C1926',
          life: 2.0,
          vy: -10,
        });
        this.screenFlash = { color: 'rgba(255, 246, 227, 0.5)', alpha: 1, decay: 2.0 };
        break;
      }

      case FX_EVENTS.SPOTLIGHT_ISOLATE: {
        this.popups = [];
        this.particles = [];
        this.screenFlash = { color: 'rgba(18, 13, 20, 0.85)', alpha: 1, decay: 2.6 };
        break;
      }

      case FX_EVENTS.FLOOR_DROP: {
        for (let i = 0; i < 16; i += 1) {
          const ang = (Math.PI * 2 * i) / 16;
          this.particles.push({
            x: prod.x + Math.cos(ang) * 14,
            y: prod.y + Math.sin(ang) * 8,
            vx: Math.cos(ang) * 48,
            vy: -36 - (i % 4) * 14,
            size: 3,
            color: i % 2 === 0 ? '#CFC7BE' : '#695E63',
            life: 0.75,
          });
        }
        break;
      }

      case FX_EVENTS.PIG_LAUNCH: {
        this.popups.push({
          x,
          y: y - 24,
          text: '-12 허기!',
          color: '#F28D85',
          outline: '#1E1619',
          life: 0.9,
          vy: -22,
        });
        // Mud splash burst
        for (let i = 0; i < 14; i += 1) {
          const ang = (Math.PI * 2 * i) / 14;
          this.particles.push({
            x,
            y: y - 6,
            vx: Math.cos(ang) * (34 + (i % 3) * 16),
            vy: Math.sin(ang) * 24 - 28,
            size: i % 2 === 0 ? 3 : 2,
            color: i % 3 === 0 ? '#D9A85B' : '#6E472B',
            life: 0.6,
          });
        }
        this.screenFlash = { color: 'rgba(166, 114, 63, 0.3)', alpha: 1, decay: 3.0 };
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
          vy: -20,
        });
        for (let i = 0; i < 8; i += 1) {
          this.particles.push({
            x: x + (i - 3.5) * 4,
            y: y - 10,
            vx: (i - 3.5) * 8,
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
          text: '이정표 복귀',
          color: '#F2D28B',
          outline: '#1E1619',
          life: 1.0,
          vy: -16,
        });
        this.screenFlash = { color: 'rgba(110, 71, 43, 0.42)', alpha: 1, decay: 2.5 };
        break;
      }

      case FX_EVENTS.SWITCH_OPEN: {
        this.popups.push({
          x: prod.x,
          y: prod.y - 26,
          text: '성문 개방!',
          color: '#FFF099',
          outline: '#2A4528',
          life: 1.15,
          vy: -18,
        });
        for (let i = 0; i < 12; i += 1) {
          const ang = (Math.PI * 2 * i) / 12;
          this.particles.push({
            x,
            y: y - 10,
            vx: Math.cos(ang) * 38,
            vy: Math.sin(ang) * 28 - 14,
            size: 3,
            color: i % 2 === 0 ? '#FFF099' : '#B8D474',
            life: 0.65,
          });
        }
        break;
      }

      case FX_EVENTS.TRAP_ALERT: {
        for (let i = 0; i < 6; i += 1) {
          this.particles.push({
            x: x + (i - 2.5) * 4,
            y: y - 14,
            vx: (i - 2.5) * 12,
            vy: -30,
            size: 2,
            color: '#F7C844',
            life: 0.35,
          });
        }
        break;
      }

      case FX_EVENTS.THORN_PRICK: {
        this.popups.push({
          x: prod.x,
          y: prod.y - 24,
          text: '가시 찔림!',
          color: '#F28D85',
          outline: '#1E1619',
          life: 0.85,
          vy: -18,
        });
        this.screenFlash = { color: 'rgba(209, 73, 73, 0.34)', alpha: 1, decay: 3.4 };
        for (let i = 0; i < 8; i += 1) {
          const ang = (Math.PI * 2 * i) / 8;
          this.particles.push({
            x,
            y: y - 10,
            vx: Math.cos(ang) * 34,
            vy: Math.sin(ang) * 34,
            size: 2,
            color: i % 2 === 0 ? '#D14949' : '#78A346',
            life: 0.45,
          });
        }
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
          vy: -16,
        });
        for (let i = 0; i < 18; i += 1) {
          this.particles.push({
            x: x - 18 + (i % 9) * 4.5,
            y: y - 4 - Math.floor(i / 9) * 14,
            vx: -14 + (i % 5) * 8,
            vy: -22 - (i % 4) * 9,
            size: 2,
            color: i % 2 === 0 ? '#A8E0E8' : '#F2D28B',
            life: 0.85,
          });
        }
        break;
      }

      case FX_EVENTS.SHADOW_HIT: {
        this.screenFlash = { color: 'rgba(67, 43, 79, 0.48)', alpha: 1, decay: 2.8 };
        for (let i = 0; i < 12; i += 1) {
          const ang = (Math.PI * 2 * i) / 12;
          this.particles.push({
            x: prod.x,
            y: prod.y - 6,
            vx: Math.cos(ang) * 42,
            vy: Math.sin(ang) * 26,
            size: 3,
            color: i % 2 === 0 ? '#432B4F' : '#CFC7BE',
            life: 0.5,
          });
        }
        break;
      }

      case FX_EVENTS.GATE_LIGHT_BURST: {
        this.gateBurstSec = 3.2;
        this.gateBurstPos = { x, y };
        this.screenFlash = { color: 'rgba(255, 240, 153, 0.58)', alpha: 1, decay: 1.4 };
        break;
      }

      case FX_EVENTS.FATHER_RESCUE: {
        this.screenFlash = { color: 'rgba(255, 240, 153, 0.72)', alpha: 1, decay: 1.8 };
        for (let i = 0; i < 28; i += 1) {
          const ang = (Math.PI * 2 * i) / 28;
          this.particles.push({
            x,
            y: y - 12,
            vx: Math.cos(ang) * (50 + (i % 3) * 22),
            vy: Math.sin(ang) * (50 + (i % 3) * 22),
            size: 3,
            color: i % 2 === 0 ? '#FFF099' : '#F7C844',
            life: 0.95,
          });
        }
        break;
      }

      case FX_EVENTS.TRIPLE_SHOCKWAVE: {
        this.screenFlash = { color: 'rgba(255, 246, 227, 0.62)', alpha: 1, decay: 1.5 };
        break;
      }

      case FX_EVENTS.RESTORE_ROBE: {
        this.popups.push({
          x,
          y: y - 30,
          text: '제일 좋은 옷과 가락지!',
          color: '#FFF099',
          outline: '#5C1926',
          life: 1.8,
          vy: -12,
        });
        for (let i = 0; i < 20; i += 1) {
          const ang = (Math.PI * 2 * i) / 20;
          this.particles.push({
            x: x + Math.cos(ang) * 10,
            y: y - 14 + Math.sin(ang) * 10,
            vx: Math.cos(ang) * 24,
            vy: -28 + Math.sin(ang) * 12,
            size: 2,
            color: i % 3 === 0 ? '#D14949' : '#FFF099',
            life: 0.95,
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
    if (!prev || Math.hypot(targetX - prev.x, targetY - prev.y) > 72) {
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
      entities,
      stats,
      shockwaves = [],
      shockwave,
      climaxBeat = 0,
      waypoint,
      objectiveWaypoint,
    } = gameState;

    const smoothProd = this.interpolateEntity('__prodigal__', prodigal.x, prodigal.y, dt);

    const targetCamX = this.clampCameraX(smoothProd.x);
    const targetCamY = this.clampCameraY(smoothProd.y);
    this.cameraX += (targetCamX - this.cameraX) * Math.min(1, dt * 12);
    this.cameraY += (targetCamY - this.cameraY) * Math.min(1, dt * 12);

    const camX = Math.round(this.cameraX);
    const camY = Math.round(this.cameraY);

    ctx.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // 1. Pre-baked 768x768 ground + exposed-boundary wall mass layer
    const baked = this.bakedMaps.get(stage);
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

    // 2. Stage 1-2 Beat 4 Abyss Pit beneath collapsing floor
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

    // 3. Flat floor-level entities (switch_plate, crumble_tile, trap_ambush) & hazard warning rings
    const drawQueue = [];
    const visibleShadows = [];
    const currentShadowIds = new Set();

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

    for (const ent of entities) {
      const pos = this.interpolateEntity(ent.id, ent.x, ent.y, dt);
      const sx = pos.x - camX;
      const sy = pos.y - camY;
      if (sx < -56 || sx > GAME_WIDTH + 56 || sy < -56 || sy > GAME_HEIGHT + 56) {
        if (ent.type === 'accuser_shadow') currentShadowIds.add(ent.id);
        continue;
      }

      if (ent.type === 'accuser_shadow') {
        currentShadowIds.add(ent.id);
        visibleShadows.push({ ent, x: pos.x, y: pos.y, sx, sy });
      }

      // Stage 1 pulsing ground warning rings beneath debt/temptation hazards
      if (
        stage.startsWith('STAGE_1') &&
        phase === 'PLAYING' &&
        STAGE1_RING_HAZARDS.has(ent.type) &&
        !(ent.type === 'luxury_chest' && ent.state === 'opened')
      ) {
        const rx = ent.type === 'wine_table' || ent.type === 'feast_cart' ? 16 : 12;
        const ry = ent.type === 'wine_table' || ent.type === 'feast_cart' ? 9 : 7;
        ctx.save();
        ctx.fillStyle = `rgba(209, 73, 73, ${0.15 + pulseWave * 0.14})`;
        ctx.beginPath();
        ctx.ellipse(Math.round(sx), Math.round(sy - 3), rx + pulseWave * 2, ry + pulseWave, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ent.type === 'false_friend' ? '#F7C844' : '#D14949';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      // Stage 2 Pursuer Creditor torch glow
      if (ent.type === 'pursuer_creditor') {
        const flicker = 20 + Math.sin(nowMs * 0.022) * 3;
        const tGrad = ctx.createRadialGradient(sx, sy - 10, 2, sx, sy - 10, flicker);
        tGrad.addColorStop(0, 'rgba(247, 200, 68, 0.38)');
        tGrad.addColorStop(0.6, 'rgba(209, 73, 73, 0.2)');
        tGrad.addColorStop(1, 'rgba(209, 73, 73, 0)');
        ctx.fillStyle = tGrad;
        ctx.beginPath();
        ctx.arc(sx, sy - 10, flicker, 0, Math.PI * 2);
        ctx.fill();
      }

      // Stage 3 Shimmering cyan/gold mirage ground halo
      if (MIRAGE_SET.has(ent.type) && ent.state !== 'dissolving') {
        ctx.save();
        ctx.strokeStyle = `rgba(168, 224, 232, ${0.35 + pulseWave * 0.3})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(Math.round(sx), Math.round(sy - 4), 22 + pulseWave * 3, 11 + pulseWave * 1.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Flat floor tiles render BEFORE standing sprites so characters cleanly stand on top of switches & bridges!
      if (ent.type === 'crumble_tile' || ent.type === 'switch_plate' || ent.type === 'trap_ambush') {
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
        }
        continue;
      }

      drawQueue.push({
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
        fastHorde: ent.type === 'accuser_shadow' && phase === 'ENCIRCLEMENT_STUN',
      });
    }

    // Spawn ascending golden light motes whenever shadows are disintegrated by Father's shockwaves!
    const activeShockList = shockwaves.length > 0 ? shockwaves : shockwave ? [shockwave] : [];
    if (stage === 'STAGE_4_2' && activeShockList.length > 0) {
      for (const prevId of this.prevVisibleShadowIds) {
        if (!currentShadowIds.has(prevId)) {
          const prevPos = this.smoothPos.get(prevId);
          if (prevPos) {
            for (let m = 0; m < 4; m += 1) {
              this.particles.push({
                x: prevPos.x + (m - 1.5) * 4,
                y: prevPos.y - 10,
                vx: (m - 1.5) * 10,
                vy: -36 - m * 8,
                size: m % 2 === 0 ? 3 : 2,
                color: m % 2 === 0 ? '#FFF099' : '#FFF6E3',
                life: 0.95,
              });
            }
          }
        }
      }
    }
    this.prevVisibleShadowIds = currentShadowIds;

    // Barefoot Father golden dust footprints during 3.0s sprint
    if (stage === 'STAGE_4_2' && phase === 'FATHER_RESCUE' && activeShockList.length === 0) {
      const fatherEnt = entities.find((e) => e.type === 'father' && e.anim === 'walk');
      if (fatherEnt) {
        this.fatherStepAccumSec += dt;
        if (this.fatherStepAccumSec >= 0.14) {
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

    drawQueue.push({
      kind: 'entity',
      sortY: smoothProd.y,
      spriteKey: prodigal.spriteKey || 'prodigal_rich',
      x: smoothProd.x,
      y: smoothProd.y,
      z: prodigal.z || 0,
      facing: prodigal.facing || 'down',
      anim: prodigal.anim || 'idle',
      state: null,
      invuln: prodigal.invuln,
      fastHorde: false,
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
          item.tx * TILE_SIZE - camX,
          item.ty * TILE_SIZE - camY,
          TILE_SIZE,
          TILE_SIZE
        );
      } else {
        this.drawSpriteEntity(ctx, item, camX, camY, nowMs);
      }
    }

    // 4. Trap Ambush '!' Overhead Alert Badges (always above sprites)
    for (const ent of entities) {
      if (ent.type === 'trap_ambush' && ent.state === 'telegraph') {
        const pos = this.smoothPos.get(ent.id) || ent;
        const sx = Math.round(pos.x - camX);
        const sy = Math.round(pos.y - camY - 22 - Math.abs(Math.sin(nowMs * 0.02)) * 4);
        if (this.uiImages.alert) {
          ctx.drawImage(this.uiImages.alert, sx - 8, sy - 8, 16, 16);
        } else {
          ctx.fillStyle = '#D14949';
          ctx.fillRect(sx - 6, sy - 6, 12, 12);
        }
      }
    }

    // 5. Stage 4 Capped Guilt-Tag Layout for High-DPI DOM Overlay (ART_BIBLE.md v2.1 §1.2)
    if (stage.startsWith('STAGE_4') && (phase === 'PLAYING' || phase === 'ENCIRCLEMENT_STUN')) {
      this.activeGuiltTags = this.computeCappedGuiltTags(visibleShadows, smoothProd, phase, camX, camY, nowMs);
    } else {
      this.activeGuiltTags = [];
    }

    // 6. Stage Atmosphere, Stage 1-2 Spotlight/Drop, & Stage 4-2 Gate Burst + Triple Shockwaves
    this.updateAndDrawStageAtmosphere(ctx, {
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

    // 7. World Particles & Floating Pixel Popups
    this.updateAndDrawParticles(ctx, camX, camY, dt);

    // 8. 18px Inset Edge Waypoint Compass (ONLY during PLAYING when dist > 48px)
    const activeWp = objectiveWaypoint || waypoint;
    if (phase === 'PLAYING' && activeWp) {
      this.renderWaypointCompass(ctx, activeWp, smoothProd, camX, camY, nowMs);
    }
  }

  drawSpriteEntity(ctx, item, camX, camY, nowMs) {
    if (item.invuln && !(item.z > 0.5) && Math.floor(nowMs / 85) % 2 === 0) {
      return;
    }

    const spec = this.manifest?.sprites?.[item.spriteKey];
    const sheet = this.spriteImages.get(item.spriteKey);
    let screenX = Math.round(item.x - camX);
    const groundY = Math.round(item.y - camY);

    // Shake jitter on crumble_tile ('shaking') & trap_ambush ('telegraph')
    if (
      (item.spriteKey === 'crumble_tile' && item.state === 'shaking') ||
      (item.spriteKey === 'trap_ambush' && item.state === 'telegraph')
    ) {
      screenX += Math.floor(nowMs / 45) % 2 === 0 ? -1 : 1;
    }

    // Parabolic airborne ground shadow when z > 0 (Stage 2 PIG_LAUNCH)
    if (item.z > 0.5) {
      const shadowScale = Math.max(0.45, 1 - item.z / 38);
      ctx.save();
      ctx.fillStyle = 'rgba(18, 13, 20, 0.42)';
      ctx.beginPath();
      ctx.ellipse(screenX, groundY - 2, Math.round(8 * shadowScale), Math.round(4 * shadowScale), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const screenY = groundY - Math.round(item.z || 0);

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

      const isSpecialAnim =
        animKey === 'wave' ||
        animKey === 'spin' ||
        animKey === 'roll' ||
        animKey === 'shaking' ||
        animKey === 'telegraph' ||
        animKey === 'intact' ||
        animKey === 'dissolving';

      const isDirectionalWalker =
        (spec.category === 'character' || spec.category === 'npc' || spec.category === 'hazard') &&
        !isSpecialAnim;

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

    ctx.fillStyle = '#1E1619';
    ctx.fillRect(screenX - 7, screenY - 22, 14, 22);
    ctx.fillStyle = '#D14949';
    ctx.fillRect(screenX - 6, screenY - 14, 12, 12);
  }

  /**
   * Computes normalized screen positions for High-DPI DOM guilt-tag pills strictly capped per ART_BIBLE.md §1.2:
   * - PLAYING: nearest <= 4 visible shadows with collision-free spacing
   * - ENCIRCLEMENT_STUN: 7 outer-ring tags spread radially (r ≈ 68..84px in 320x288 space) around the 40-shadow circle
   */
  computeCappedGuiltTags(visibleShadows, smoothProd, phase, camX, camY, nowMs) {
    if (visibleShadows.length === 0) return [];

    const prodSx = smoothProd.x - camX;
    const prodSy = smoothProd.y - camY - 12;
    const result = [];
    const placedBoxes = [];

    const placeBox = (rawX, rawY, text, isAccent) => {
      const estW = Math.max(46, text.length * 8 + 14);
      const estH = 18;
      let px = Math.max(estW * 0.5 + 4, Math.min(GAME_WIDTH - estW * 0.5 - 4, rawX));
      let py = Math.max(estH * 0.5 + 4, Math.min(GAME_HEIGHT - estH * 0.5 - 4, rawY));

      for (let pass = 0; pass < 3; pass += 1) {
        for (const box of placedBoxes) {
          const overlapX = (estW + box.w) * 0.5 + 4 - Math.abs(px - box.x);
          const overlapY = (estH + box.h) * 0.5 + 3 - Math.abs(py - box.y);
          if (overlapX > 0 && overlapY > 0) {
            py += py <= box.y ? -overlapY : overlapY;
            py = Math.max(estH * 0.5 + 4, Math.min(GAME_HEIGHT - estH * 0.5 - 4, py));
          }
        }
      }

      placedBoxes.push({ x: px, y: py, w: estW, h: estH });
      result.push({
        text,
        nx: px / GAME_WIDTH,
        ny: py / GAME_HEIGHT,
        accent: isAccent,
      });
    };

    if (phase === 'PLAYING') {
      const nearest = [...visibleShadows]
        .sort(
          (a, b) =>
            Math.hypot(a.x - smoothProd.x, a.y - smoothProd.y) -
            Math.hypot(b.x - smoothProd.x, b.y - smoothProd.y)
        )
        .slice(0, 4);

      nearest.forEach((item, idx) => {
        const tagIdx = Number.isInteger(item.ent.tagIdx) ? item.ent.tagIdx : idx;
        const text = SHADOW_GUILT_TAGS[tagIdx % SHADOW_GUILT_TAGS.length];
        if (text) {
          placeBox(item.sx, item.sy - 34, text, idx % 2 === 1);
        }
      });
      return result;
    }

    // ENCIRCLEMENT_STUN: 7 tags arranged radially around the outer perimeter (r ≈ 68..84px)
    // rotating cleanly on a 1.2s cadence so all 40 encircling shadows stay 100% visible!
    const cycle = Math.floor(nowMs / 1200);
    const count = Math.min(7, Math.max(6, Math.min(7, visibleShadows.length)));
    for (let k = 0; k < count; k += 1) {
      const angle = -Math.PI * 0.5 + (k * Math.PI * 2) / count;
      const radiusX = 82 + (k % 2) * 8;
      const radiusY = 66 + (k % 2) * 8;
      const rx = prodSx + Math.cos(angle) * radiusX;
      const ry = prodSy + Math.sin(angle) * radiusY;
      const text = SHADOW_GUILT_TAGS[(k + cycle) % SHADOW_GUILT_TAGS.length];
      if (text) {
        placeBox(rx, ry, text, k % 2 === 0);
      }
    }
    return result;
  }

  renderWaypointCompass(ctx, wp, smoothProd, camX, camY, nowMs) {
    const dist = Math.hypot(wp.x - smoothProd.x, wp.y - smoothProd.y);
    if (dist <= 48) return;

    const wpScreenX = wp.x - camX;
    const wpScreenY = wp.y - camY;
    const inset = 18;
    const bob = Math.sin(nowMs * 0.008) * 2.5;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    const ringColor =
      wp.kind === 'switch' ? '#F7C844' : wp.kind === 'checkpoint' ? '#B8D474' : '#FFF099';

    // If waypoint is comfortably inside viewport, bob a downward indicator right over it
    if (
      wpScreenX >= inset + 8 &&
      wpScreenX <= GAME_WIDTH - inset - 8 &&
      wpScreenY >= inset + 16 &&
      wpScreenY <= GAME_HEIGHT - inset - 8
    ) {
      const ix = Math.round(wpScreenX);
      const iy = Math.round(wpScreenY - 22 + bob);
      if (this.uiImages.waypoint) {
        ctx.translate(ix, iy);
        ctx.rotate(Math.PI); // UP chevron rotated 180deg -> points DOWN onto target
        ctx.drawImage(this.uiImages.waypoint, -8, -8, 16, 16);
      }
      ctx.restore();
      return;
    }

    // Clamp onto the 18px inset viewport border pointing from Prodigal toward waypoint
    const pScreenX = smoothProd.x - camX;
    const pScreenY = smoothProd.y - camY - 12;
    const dx = wpScreenX - pScreenX;
    const dy = wpScreenY - pScreenY;

    const minX = inset;
    const maxX = GAME_WIDTH - inset;
    const minY = inset;
    const maxY = GAME_HEIGHT - inset;

    let t = Infinity;
    if (dx > 0.001) t = Math.min(t, (maxX - pScreenX) / dx);
    else if (dx < -0.001) t = Math.min(t, (minX - pScreenX) / dx);
    if (dy > 0.001) t = Math.min(t, (maxY - pScreenY) / dy);
    else if (dy < -0.001) t = Math.min(t, (minY - pScreenY) / dy);
    if (!Number.isFinite(t)) t = 1;

    const edgeX = Math.round(Math.max(minX, Math.min(maxX, pScreenX + dx * t)));
    const edgeY = Math.round(Math.max(minY, Math.min(maxY, pScreenY + dy * t)));

    // Dark badge backing for instant legibility over any floor/wall
    ctx.fillStyle = 'rgba(18, 13, 20, 0.86)';
    ctx.beginPath();
    ctx.arc(edgeX, edgeY, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // icon_waypoint_arrow.png is UP-pointing (0, -1), so rotation = atan2(dx, -dy)
    const rot = Math.atan2(dx, -dy);
    ctx.translate(edgeX, edgeY);
    ctx.rotate(rot);
    if (this.uiImages.waypoint) {
      ctx.drawImage(this.uiImages.waypoint, -8, -8, 16, 16);
    } else {
      ctx.fillStyle = ringColor;
      ctx.fillRect(-3, -5, 6, 10);
    }
    ctx.restore();
  }

  updateAndDrawStageAtmosphere(
    ctx,
    { stage, phase, stats, smoothProd, camX, camY, shockwaves, climaxBeat, dt, nowMs }
  ) {
    const prodSx = Math.round(smoothProd.x - camX);
    const prodSy = Math.round(smoothProd.y - camY);

    // Stage 1: Red debt border + Beat 3 Spotlight Isolate + Beat 4 Speed Lines
    if (stage.startsWith('STAGE_1')) {
      if ((stats.wealth ?? 0) < 0 && phase === 'PLAYING') {
        const pulse = 0.22 + 0.2 * Math.abs(Math.sin(nowMs * 0.008));
        ctx.strokeStyle = `rgba(209, 73, 73, ${pulse + 0.35})`;
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, GAME_WIDTH - 4, GAME_HEIGHT - 4);
      }

      if (phase === 'BANKRUPTCY_CLIMAX') {
        if (climaxBeat === 2) {
          ctx.fillStyle = 'rgba(18, 13, 20, 0.34)';
          ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
        } else if (climaxBeat === 3) {
          // Beat 3: Complete theater lights-out except crisp warm spotlight on ragged Prodigal!
          const spotGrad = ctx.createRadialGradient(prodSx, prodSy - 12, 16, prodSx, prodSy - 12, 42);
          spotGrad.addColorStop(0, 'rgba(255, 240, 153, 0.14)');
          spotGrad.addColorStop(0.65, 'rgba(18, 13, 20, 0.65)');
          spotGrad.addColorStop(1, 'rgba(18, 13, 20, 0.93)');
          ctx.fillStyle = spotGrad;
          ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
        } else if (climaxBeat === 4) {
          ctx.fillStyle = 'rgba(18, 13, 20, 0.78)';
          ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
          // Upward rushing speed lines during downward fall into Stage 2
          ctx.strokeStyle = 'rgba(207, 199, 190, 0.48)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (let i = 0; i < 18; i += 1) {
            const lx = 18 + ((i * 37) % (GAME_WIDTH - 36));
            const ly = ((i * 53 - nowMs * 0.45) % GAME_HEIGHT + GAME_HEIGHT) % GAME_HEIGHT;
            ctx.moveTo(lx, ly);
            ctx.lineTo(lx, ly + 22);
          }
          ctx.stroke();
        }
      }
    }

    // Stage 2: Hunger sweat droplets around Prodigal when hunger < 68
    if (stage.startsWith('STAGE_2') && phase === 'PLAYING' && (stats.hunger ?? 100) < 68) {
      this.sweatAccumSec += dt;
      const interval = (stats.hunger ?? 100) < 30 ? 0.22 : 0.44;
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

    // Stage 3: Dense 62 px/s sandstorm streaks, shelter shield, & pre-shift warning border
    if (stage.startsWith('STAGE_3') && phase === 'PLAYING') {
      const wind = WIND_VECTORS_8.find((w) => w.id === stats.windDir) || WIND_VECTORS_8[0];
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 246, 227, 0.52)';
      ctx.fillStyle = 'rgba(242, 210, 139, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const s of this.windStreaks) {
        s.x = (s.x + wind.dx * 155 * s.speedMul * dt + GAME_WIDTH * 2) % GAME_WIDTH;
        s.y = (s.y + wind.dy * 155 * s.speedMul * dt + GAME_HEIGHT * 2) % GAME_HEIGHT;
        if (s.isGrain) {
          ctx.fillRect(Math.round(s.x), Math.round(s.y), 2, 2);
        } else {
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(s.x + wind.dx * s.len, s.y + wind.dy * s.len);
        }
      }
      ctx.stroke();
      ctx.restore();

      if (stats.inShelter) {
        ctx.strokeStyle = 'rgba(184, 212, 116, 0.78)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(prodSx - 10, prodSy - 28, 20, 30);
      }

      if (stats.windWarnDir && Math.floor(nowMs / 140) % 2 === 0) {
        ctx.strokeStyle = '#F7C844';
        ctx.lineWidth = 3;
        ctx.strokeRect(1.5, 1.5, GAME_WIDTH - 3, GAME_HEIGHT - 3);
      }
    }

    // Stage 4: Encirclement dread vignette, Gate Light Burst, & Triple Golden Shockwaves
    if (stage.startsWith('STAGE_4')) {
      if (phase === 'ENCIRCLEMENT_STUN') {
        const grad = ctx.createRadialGradient(prodSx, prodSy - 12, 20, prodSx, prodSy - 12, 165);
        grad.addColorStop(0, 'rgba(18, 13, 20, 0)');
        grad.addColorStop(0.7, 'rgba(67, 43, 79, 0.45)');
        grad.addColorStop(1, 'rgba(18, 13, 20, 0.84)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      }

      if (this.gateBurstSec > 0) {
        this.gateBurstSec = Math.max(0, this.gateBurstSec - dt);
        const gx = Math.round(this.gateBurstPos.x - camX);
        const gy = Math.round(this.gateBurstPos.y - camY);
        const alpha = Math.min(0.65, this.gateBurstSec * 0.25);
        const bGrad = ctx.createRadialGradient(gx, gy, 4, gx, gy, 120);
        bGrad.addColorStop(0, `rgba(255, 240, 153, ${alpha})`);
        bGrad.addColorStop(0.5, `rgba(247, 200, 68, ${alpha * 0.45})`);
        bGrad.addColorStop(1, 'rgba(247, 200, 68, 0)');
        ctx.fillStyle = bGrad;
        ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      }

      if (shockwaves && shockwaves.length > 0) {
        ctx.save();
        for (let idx = 0; idx < shockwaves.length; idx += 1) {
          const sw = shockwaves[idx];
          const sx = sw.x - camX;
          const sy = sw.y - camY;
          ctx.strokeStyle = idx === 0 ? '#FFF099' : '#F7C844';
          ctx.lineWidth = Math.max(2, 5 - idx);
          ctx.beginPath();
          ctx.arc(sx, sy, sw.r, 0, Math.PI * 2);
          ctx.stroke();

          if (sw.r > 16) {
            ctx.strokeStyle = 'rgba(255, 246, 227, 0.55)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(sx, sy, sw.r * 0.86, 0, Math.PI * 2);
            ctx.stroke();
          }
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

  updateAndDrawParticles(ctx, camX, camY, dt) {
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
      ctx.fillRect(Math.round(p.x - camX), Math.round(p.y - camY), p.size, p.size);
    }

    ctx.font = 'bold 9px Galmuri11, DungGeunMo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i];
      pop.y += pop.vy * dt;
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      const px = Math.max(52, Math.min(GAME_WIDTH - 52, Math.round(pop.x - camX)));
      const py = Math.max(16, Math.min(GAME_HEIGHT - 10, Math.round(pop.y - camY)));

      ctx.fillStyle = pop.outline;
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        ctx.fillText(pop.text, px + ox, py + oy);
      }
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, px, py);
    }
  }
}
