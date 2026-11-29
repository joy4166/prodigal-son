// public/js/renderer.mjs
// v3.1 NDS Pokemon Gen 4/5 2D Scrolling World Renderer (320x288 logical viewport over 768x768 maps).
// Features:
// - Preloads all 38 sprites (sprites-manifest.json v3), 8 48x48 maps & tilesets, and pure pixel UI icons
// - Exposed-boundary 2px warm wall outlining + high-contrast etched whirlwindDropZones sandstone spirals
// - Seamless slippery_zone (wine/mud sheen) & current_stream (8fps scrolling chevrons) rendering
// - All 12 v3.1 gimmicks: vision_cone (±28°, 92px pixel sector), timed_gate (28x5px countdown bar),
//   hay_shelter (curtain/hay), rolling_barrel (cask/boulder), sand_whirlwind (z: 0->56->0 16fps 4-facing spin),
//   guilt_echo (demand/squander), and memory_lantern (36px warm golden sanctuary aura)
// - High-DPI DOM-projected de-overlapped popups (zero 9px canvas blur) + Tug-of-War ±2.5px jitter
// - Stage 4 guilt tunnel-vision vignette + kneel crouch & recovery gauge + 96-shadow hordeShadows
//   -> quantized 56px GRACE_PATH_CLEAVE golden highway -> stepped DAWN_EMBRACE sunrise bands beneath crisp Father & Son!

import {
  ARCADE_STAGES,
  FX_EVENTS,
  GAME_HEIGHT,
  GAME_WIDTH,
  MAP_PIXEL_HEIGHT,
  MAP_PIXEL_WIDTH,
  PHYSICS,
  SHADOW_GUILT_TAGS,
  STAGE_CONFIG,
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
  'lit',
  'unlit',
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

function facingAngleRad(facing) {
  if (facing === 'right') return 0;
  if (facing === 'up') return -Math.PI * 0.5;
  if (facing === 'left') return Math.PI;
  return Math.PI * 0.5;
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
    this.bakedMaps = new Map();
    this.uiImages = {
      waypoint: null,
      alert: null,
      coin: null,
      lantern: null,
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
    this.gateBurstSec = 0;
    this.gateBurstPos = { x: 384, y: 108 };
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
      loadImg('/assets/ui/icon_lantern.png').then((img) => {
        this.uiImages.lantern = img;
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

    // Pass 1.5: High-contrast 24x24px etched sandstone whirlwindDropZones spiral markers (ART_BIBLE v3.1 §4.2 #4)
    if (Array.isArray(mapData.whirlwindDropZones)) {
      for (const dz of mapData.whirlwindDropZones) {
        const cx = Math.round(dz.x);
        const cy = Math.round(dz.y);
        // Subtle recessed sandstone disc backing
        octx.fillStyle = 'rgba(110, 71, 43, 0.24)';
        for (let dy = -10; dy <= 10; dy += 1) {
          const span = Math.floor(Math.sqrt(Math.max(0, 100 - dy * dy)) * 1.15);
          octx.fillRect(cx - span, cy + dy, span * 2, 1);
        }
        // Outer etched bronze/mud rim (high contrast against sunlit ground:7 medallion)
        for (let step = 0; step < 24; step += 1) {
          const ang = (Math.PI * 2 * step) / 24;
          const rx = Math.round(cx + Math.cos(ang) * 11.5);
          const ry = Math.round(cy + Math.sin(ang) * 9.5);
          octx.fillStyle = step % 2 === 0 ? '#6E472B' : '#8F5319';
          octx.fillRect(rx - 1, ry - 1, 2, 2);
        }
        // Dual etched + sunlit inner spiral arms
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
        // Crisp center eye dot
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

  resetStageSmoothing(prodigal) {
    this.smoothPos.clear();
    this.particles = [];
    this.popups = [];
    this.activePopups = [];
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

  pushPopup({ key = null, x, y, text, tone = 'gold', life = 0.95, vy = -16 }) {
    if (key) {
      this.popups = this.popups.filter((p) => p.key !== key);
    }
    this.popups.push({
      key,
      x,
      y,
      text,
      tone,
      life,
      maxLife: life,
      vy,
    });
    if (this.popups.length > 4) {
      this.popups.shift();
    }
  }

  triggerFx(fxPayload, prodigalRef = null) {
    const { fx, x = 384, y = 384, amount = 0 } = fxPayload;
    const prod =
      prodigalRef && Number.isFinite(prodigalRef.x)
        ? prodigalRef
        : this.smoothPos.get('__prodigal__') || { x, y };

    switch (fx) {
      case FX_EVENTS.TUG_OF_WAR: {
        const tx = fxPayload.x ?? prod.x;
        const ty = fxPayload.y ?? prod.y;
        this.pushPopup({
          key: 'tug',
          x: tx,
          y: ty - 34,
          text: '반대 방향 충돌!',
          tone: 'danger',
          life: 0.75,
          vy: -14,
        });
        for (let i = 0; i < 8; i += 1) {
          const ang = (Math.PI * 2 * i) / 8;
          this.particles.push({
            x: tx,
            y: ty - 4,
            vx: Math.cos(ang) * 32,
            vy: Math.sin(ang) * 18 - 10,
            size: 2,
            color: i % 2 === 0 ? '#F7C844' : '#D14949',
            life: 0.35,
          });
        }
        break;
      }

      case FX_EVENTS.COIN_LEECH: {
        const formatted = `-₩${Number(amount).toLocaleString('ko-KR')}`;
        this.pushPopup({
          key: 'debt',
          x: prod.x,
          y: prod.y - 34,
          text: formatted,
          tone: 'gold',
          life: 0.95,
          vy: -16,
        });
        for (let i = 0; i < 10; i += 1) {
          const dx = x - prod.x;
          const dy = y - prod.y;
          this.particles.push({
            x: prod.x + (i - 5) * 2,
            y: prod.y - 14 - (i % 3) * 3,
            vx: dx * 2.2 + ((i % 3) - 1) * 14,
            vy: dy * 2.2 - 18,
            size: 3,
            color: i % 2 === 0 ? '#FFF099' : '#F7C844',
            life: 0.45 + (i % 3) * 0.08,
          });
        }
        break;
      }

      case FX_EVENTS.DEBT_HIT: {
        const formatted = `-₩${Number(amount).toLocaleString('ko-KR')}`;
        this.pushPopup({
          key: 'debt',
          x,
          y: y - 32,
          text: formatted,
          tone: 'danger',
          life: 1.0,
          vy: -16,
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
        this.pushPopup({
          key: 'debt',
          x: prod.x,
          y: prod.y - 36,
          text: '파산!! -₩9,999,999',
          tone: 'gold',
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
        this.pushPopup({
          key: 'pig',
          x,
          y: y - 34,
          text: `-${STAGE_CONFIG.STAGE_2.PIG_LAUNCH_HUNGER_PENALTY} 허기!`,
          tone: 'danger',
          life: 0.9,
          vy: -18,
        });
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
        this.pushPopup({
          key: 'carob',
          x,
          y: y - 32,
          text: `+${STAGE_CONFIG.STAGE_2.CAROB_RESTORE} 허기 회복`,
          tone: 'olive',
          life: 0.95,
          vy: -18,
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
        this.pushPopup({
          key: 'reset',
          x,
          y: y - 34,
          text: '이정표 복귀',
          tone: 'gold',
          life: 1.0,
          vy: -14,
        });
        this.screenFlash = { color: 'rgba(110, 71, 43, 0.42)', alpha: 1, decay: 2.5 };
        break;
      }

      case FX_EVENTS.SWITCH_OPEN:
      case FX_EVENTS.TIMED_SWITCH_OPEN: {
        this.pushPopup({
          key: 'switch',
          x: prod.x,
          y: prod.y - 34,
          text: fx === FX_EVENTS.TIMED_SWITCH_OPEN ? '7.5s 시한 개방!' : '성문 개방!',
          tone: 'olive',
          life: 1.1,
          vy: -16,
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

      case FX_EVENTS.TIMED_GATE_CLOSE: {
        this.pushPopup({
          key: 'gate_close',
          x,
          y: y - 40,
          text: '시한 성문 닫힘!',
          tone: 'danger',
          life: 0.9,
          vy: -14,
        });
        break;
      }

      case FX_EVENTS.SLIP_SLIDE: {
        for (let i = 0; i < 6; i += 1) {
          this.particles.push({
            x: prod.x + (i - 2.5) * 3,
            y: prod.y - 2,
            vx: (i - 2.5) * 10,
            vy: -16,
            size: 2,
            color: fxPayload.theme === 'wine' ? '#F28D85' : '#D9A85B',
            life: 0.4,
          });
        }
        break;
      }

      case FX_EVENTS.STEALTH_ALERT: {
        this.pushPopup({
          key: 'stealth',
          x,
          y: y - 44,
          text: '발각됨!',
          tone: 'danger',
          life: 0.95,
          vy: -14,
        });
        this.screenFlash = { color: 'rgba(209, 73, 73, 0.28)', alpha: 1, decay: 3.0 };
        break;
      }

      case FX_EVENTS.BARREL_HIT: {
        this.pushPopup({
          key: 'barrel',
          x: prod.x,
          y: prod.y - 34,
          text: fxPayload.variant === 'cask' ? '오크통 충돌!' : '낙석 충돌!',
          tone: 'danger',
          life: 0.9,
          vy: -16,
        });
        for (let i = 0; i < 10; i += 1) {
          const ang = (Math.PI * 2 * i) / 10;
          this.particles.push({
            x,
            y: y - 8,
            vx: Math.cos(ang) * 40,
            vy: Math.sin(ang) * 28 - 10,
            size: 3,
            color: i % 2 === 0 ? '#D9A85B' : '#6E472B',
            life: 0.5,
          });
        }
        this.screenFlash = { color: 'rgba(209, 73, 73, 0.28)', alpha: 1, decay: 3.2 };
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

      case FX_EVENTS.CACTUS_BOUNCE:
      case 'THORN_PRICK': {
        this.pushPopup({
          key: 'cactus',
          x: prod.x,
          y: prod.y - 34,
          text: '가시벽 반동!',
          tone: 'danger',
          life: 0.85,
          vy: -16,
        });
        this.screenFlash = { color: 'rgba(209, 73, 73, 0.3)', alpha: 1, decay: 3.4 };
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

      case FX_EVENTS.WHIRLWIND_TELEPORT: {
        this.pushPopup({
          key: 'whirlwind',
          x: prod.x,
          y: prod.y - 36,
          text: '모래 회오리 부양!',
          tone: 'gold',
          life: 1.0,
          vy: -18,
        });
        for (let i = 0; i < 16; i += 1) {
          const ang = (Math.PI * 2 * i) / 16;
          this.particles.push({
            x: prod.x + Math.cos(ang) * 10,
            y: prod.y - 8,
            vx: Math.cos(ang) * 36,
            vy: -38 - (i % 4) * 8,
            size: 2,
            color: i % 2 === 0 ? '#FFF099' : '#D9A85B',
            life: 0.75,
          });
        }
        break;
      }

      case FX_EVENTS.MIRAGE_FADE: {
        this.pushPopup({
          key: 'mirage',
          x,
          y: y - 36,
          text: '신기루 소멸…',
          tone: 'cyan',
          life: 1.05,
          vy: -14,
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

      case FX_EVENTS.SHADOW_HIT:
      case FX_EVENTS.GUILT_ECHO_HIT: {
        this.pushPopup({
          key: 'guilt_hit',
          x: prod.x,
          y: prod.y - 34,
          text: `+${STAGE_CONFIG.STAGE_4.GUILT_PER_HIT} 죄책감`,
          tone: 'violet',
          life: 0.9,
          vy: -16,
        });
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

      case FX_EVENTS.GUILT_OVERWHELM: {
        this.pushPopup({
          key: 'guilt_kneel',
          x: prod.x,
          y: prod.y - 44,
          text: '방향키 연타로 회복!',
          tone: 'gold',
          life: 1.35,
          vy: -10,
        });
        this.screenFlash = { color: 'rgba(18, 13, 20, 0.68)', alpha: 1, decay: 2.0 };
        break;
      }

      case FX_EVENTS.LANTERN_PURIFY: {
        this.pushPopup({
          key: 'lantern',
          x,
          y: y - 36,
          text: `-${STAGE_CONFIG.STAGE_4.LANTERN_CLEANSE_AMOUNT} 죄책감 정화!`,
          tone: 'olive',
          life: 1.15,
          vy: -16,
        });
        for (let i = 0; i < 18; i += 1) {
          const ang = (Math.PI * 2 * i) / 18;
          this.particles.push({
            x,
            y: y - 12,
            vx: Math.cos(ang) * 52,
            vy: Math.sin(ang) * 40 - 12,
            size: i % 2 === 0 ? 3 : 2,
            color: i % 2 === 0 ? '#FFF099' : '#B8D474',
            life: 0.75,
          });
        }
        this.screenFlash = { color: 'rgba(255, 240, 153, 0.32)', alpha: 1, decay: 2.4 };
        break;
      }

      case FX_EVENTS.GATE_LIGHT_BURST:
      case FX_EVENTS.GRACE_PATH_CLEAVE: {
        this.gateBurstSec = 3.2;
        this.gateBurstPos = {
          x: fxPayload.topX ?? x,
          y: fxPayload.topY ?? y,
        };
        this.screenFlash = { color: 'rgba(255, 240, 153, 0.58)', alpha: 1, decay: 1.5 };
        break;
      }

      case FX_EVENTS.FATHER_RESCUE: {
        this.screenFlash = { color: 'rgba(255, 240, 153, 0.48)', alpha: 1, decay: 1.8 };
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

      case FX_EVENTS.DAWN_EMBRACE: {
        this.screenFlash = { color: 'rgba(255, 246, 227, 0.36)', alpha: 1, decay: 1.5 };
        break;
      }

      case FX_EVENTS.RESTORE_ROBE: {
        this.pushPopup({
          key: 'robe',
          x,
          y: y - 36,
          text: '제일 좋은 옷과 가락지!',
          tone: 'gold',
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

  renderZones(ctx, stageId, mapData, camX, camY, nowMs) {
    const zones = mapData?.zones;
    if (!Array.isArray(zones) || zones.length === 0) return;

    const chapter = stageId.startsWith('STAGE_1')
      ? 1
      : stageId.startsWith('STAGE_2')
        ? 2
        : stageId.startsWith('STAGE_3')
          ? 3
          : 4;

    for (const z of zones) {
      const sx = Math.round(z.x - camX);
      const sy = Math.round(z.y - camY);
      const w = Math.round(z.width);
      const h = Math.round(z.height);
      if (sx + w < -8 || sx > GAME_WIDTH + 8 || sy + h < -8 || sy > GAME_HEIGHT + 8) continue;

      if (z.kind === 'slippery_zone') {
        const isWine = (z.theme || (chapter === 1 ? 'wine' : 'mud')) === 'wine';
        ctx.save();
        ctx.fillStyle = isWine ? 'rgba(150, 41, 52, 0.72)' : 'rgba(110, 71, 43, 0.74)';
        ctx.fillRect(sx, sy, w, h);

        ctx.strokeStyle = isWine ? '#5C1926' : '#332429';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx + 0.5, sy + 0.5, w - 1, h - 1);

        const phase = Math.floor(nowMs / 280);
        ctx.fillStyle = isWine ? '#F28D85' : '#D9A85B';
        for (let py = 6; py < h - 4; py += 16) {
          for (let px = 6; px < w - 6; px += 22) {
            const shift = ((px + py + phase * 4) % 8) - 4;
            ctx.fillRect(sx + px + shift, sy + py, 5, 1);
            if ((px + py) % 3 === 0) {
              ctx.fillStyle = isWine ? '#FFF6E3' : '#F2D28B';
              ctx.fillRect(sx + px + shift + 1, sy + py - 1, 2, 1);
              ctx.fillStyle = isWine ? '#F28D85' : '#D9A85B';
            }
          }
        }
        ctx.restore();
      } else if (z.kind === 'current_stream') {
        const dx = Number(z.dirX || 0);
        const dy = Number(z.dirY || 0);
        const isSand = chapter === 3;
        ctx.save();
        ctx.fillStyle = isSand ? 'rgba(217, 168, 91, 0.34)' : 'rgba(54, 99, 138, 0.42)';
        ctx.fillRect(sx, sy, w, h);
        ctx.strokeStyle = isSand ? '#A6723F' : '#223854';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx + 0.5, sy + 0.5, w - 1, h - 1);

        const stepOffset = (Math.floor(nowMs / 125) * 3) % 16;
        const chevColor = isSand ? '#FFF099' : '#A8E0E8';
        ctx.fillStyle = chevColor;
        for (let ty = 8; ty < h - 4; ty += 16) {
          for (let tx = 8; tx < w - 4; tx += 16) {
            const cx = Math.round(sx + ((tx + dx * stepOffset + w) % w));
            const cy = Math.round(sy + ((ty + dy * stepOffset + h) % h));
            ctx.fillRect(cx - 1, cy - 1, 2, 2);
            ctx.fillRect(Math.round(cx - dx * 2 + dy * 2) - 1, Math.round(cy - dy * 2 - dx * 2) - 1, 2, 2);
            ctx.fillRect(Math.round(cx - dx * 2 - dy * 2) - 1, Math.round(cy - dy * 2 + dx * 2) - 1, 2, 2);
          }
        }
        ctx.restore();
      }
    }
  }

  renderVisionCone(ctx, sx, sy, ent, prodigalHidden, nowMs) {
    const range = STAGE_CONFIG.GIMMICKS.VISION_CONE_RANGE_PX || 92;
    const halfRad = ((STAGE_CONFIG.GIMMICKS.VISION_CONE_HALF_ANGLE_DEG || 28) * Math.PI) / 180;
    const centerAng = facingAngleRad(ent.facing || 'down');
    const alerted = Boolean(ent.alerted);

    ctx.save();
    const ox = Math.round(sx);
    const oy = Math.round(sy - 8);

    if (alerted) {
      const blink = Math.floor(nowMs / 90) % 2 === 0;
      ctx.fillStyle = blink ? 'rgba(209, 73, 73, 0.38)' : 'rgba(242, 141, 133, 0.28)';
      ctx.strokeStyle = '#F28D85';
    } else if (prodigalHidden) {
      ctx.fillStyle = 'rgba(168, 224, 232, 0.10)';
      ctx.strokeStyle = 'rgba(153, 143, 134, 0.35)';
    } else {
      const grad = ctx.createRadialGradient(ox, oy, 6, ox, oy, range);
      grad.addColorStop(0, 'rgba(255, 240, 153, 0.30)');
      grad.addColorStop(1, 'rgba(247, 200, 68, 0.16)');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#D48E24';
    }

    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, range, centerAng - halfRad, centerAng + halfRad);
    ctx.closePath();
    ctx.fill();

    ctx.lineWidth = 1;
    ctx.setLineDash(alerted ? [] : [3, 3]);
    ctx.stroke();
    ctx.restore();
  }

  renderTimedGateBar(ctx, sx, sy, timerRatio, nowMs) {
    const ratio = Math.max(0, Math.min(100, Number(timerRatio) || 0));
    const barW = 28;
    const barH = 5;
    const bx = Math.round(sx - barW * 0.5);
    const by = Math.round(sy - 34);

    ctx.fillStyle = '#1E1619';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = '#120D14';
    ctx.fillRect(bx, by, barW, barH);

    const fillW = Math.max(1, Math.round(((barW - 2) * ratio) / 100));
    if (ratio > 50) {
      ctx.fillStyle = '#B8D474';
    } else if (ratio > 33) {
      ctx.fillStyle = '#F7C844';
    } else {
      ctx.fillStyle = Math.floor(nowMs / 62) % 2 === 0 ? '#D14949' : '#F28D85';
    }
    ctx.fillRect(bx + 1, by + 1, fillW, barH - 2);
  }

  /**
   * Quantized 2px-stepped vertical Golden Path beam (ART_BIBLE.md v3.1 §4.3 #2)
   */
  renderGracePathBeam(ctx, gracePath, camX, camY, dt, nowMs) {
    if (!gracePath) return;
    const topX = gracePath.topX - camX;
    const topY = Math.round((gracePath.topY - camY - 18) / 2) * 2;
    const botX = gracePath.bottomX - camX;
    const botY = Math.round((gracePath.bottomY - camY + 6) / 2) * 2;
    const wOuter = gracePath.width || 56;
    const wMid = 40;
    const wCore = 24;
    const pulse = Math.round(Math.sin(nowMs * 0.02)) * 2;

    const spanY = Math.max(2, botY - topY);
    const startY = Math.max(0, topY);
    const endY = Math.min(GAME_HEIGHT, botY);

    ctx.save();
    for (let py = startY; py < endY; py += 2) {
      const u = Math.max(0, Math.min(1, (py - topY) / spanY));
      const cx = Math.round((topX + (botX - topX) * u) / 2) * 2;

      const hwOuter = Math.round((wOuter + pulse) * 0.25) * 2;
      const hwMid = Math.round(wMid * 0.25) * 2;
      const hwCore = Math.round(wCore * 0.25) * 2;

      ctx.fillStyle = 'rgba(247, 200, 68, 0.44)';
      ctx.fillRect(cx - hwOuter, py, hwOuter * 2, 2);

      ctx.fillStyle = 'rgba(255, 240, 153, 0.68)';
      ctx.fillRect(cx - hwMid, py, hwMid * 2, 2);

      ctx.fillStyle = 'rgba(255, 246, 227, 0.90)';
      ctx.fillRect(cx - hwCore, py, hwCore * 2, 2);

      // 2px burnished gold pixel border ticks along outer highway edge
      if ((py / 2) % 2 === 0) {
        ctx.fillStyle = '#D48E24';
        ctx.fillRect(cx - hwOuter, py, 2, 2);
        ctx.fillRect(cx + hwOuter - 2, py, 2, 2);
      }
    }
    ctx.restore();

    if (Math.random() < Math.min(0.9, dt * 36)) {
      const u = Math.random();
      const side = Math.random() > 0.5 ? 1 : -1;
      const wx = gracePath.topX + (gracePath.bottomX - gracePath.topX) * u + side * (wOuter * 0.5);
      const wy = gracePath.topY + (gracePath.bottomY - gracePath.topY) * u;
      this.particles.push({
        x: wx,
        y: wy,
        vx: side * (22 + Math.random() * 18),
        vy: -18 - Math.random() * 16,
        size: Math.random() > 0.5 ? 3 : 2,
        color: Math.random() > 0.4 ? '#FFF099' : '#D48E24',
        life: 0.55,
      });
    }
  }

  /**
   * Computes & caches tile-BFS path from Prodigal to active waypoint for floor footsteps.
   * Recomputes only on tile step, waypoint change, or closed-gate state change (< 0.15ms).
   */
  computeGuidancePathTiles(stageId, mapData, prodigal, activeWp, entities) {
    if (!mapData?.layers?.collision || !prodigal || !activeWp) {
      return { tiles: [], leadDir: null };
    }
    const w = mapData.width || 48;
    const h = mapData.height || 48;
    const col = mapData.layers.collision;
    const sx = Math.max(0, Math.min(w - 1, Math.floor(prodigal.x / TILE_SIZE)));
    const sy = Math.max(0, Math.min(h - 1, Math.floor(prodigal.y / TILE_SIZE)));
    const gx = Math.max(0, Math.min(w - 1, Math.floor(activeWp.x / TILE_SIZE)));
    const gy = Math.max(0, Math.min(h - 1, Math.floor(activeWp.y / TILE_SIZE)));

    const closedGates = [];
    let gateMask = '';
    for (const ent of entities) {
      if ((ent.type === 'gate_door' || ent.type === 'timed_gate') && ent.state === 'closed') {
        closedGates.push(ent);
        gateMask += `${ent.id}|`;
      }
    }

    const cacheKey = `${stageId}:${sx},${sy}->${gx},${gy}:${gateMask}`;
    if (this.guidanceCache.key === cacheKey) {
      return this.guidanceCache;
    }

    const isBlocked = (tx, ty) => {
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) return true;
      if (col[ty * w + tx] === 1) return true;
      if (closedGates.length > 0) {
        const px = tx * TILE_SIZE + 8;
        const py = ty * TILE_SIZE + 8;
        for (const g of closedGates) {
          if (Math.abs(px - g.x) <= 16 && py >= g.y - 14 && py <= g.y + 2) return true;
        }
      }
      return false;
    };

    const snapWalkable = (tx, ty) => {
      if (!isBlocked(tx, ty)) return [tx, ty];
      for (const [ox, oy] of [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, 1]]) {
        if (!isBlocked(tx + ox, ty + oy)) return [tx + ox, ty + oy];
      }
      return [tx, ty];
    };

    const [stx, sty] = snapWalkable(sx, sy);
    const [gtx, gty] = snapWalkable(gx, gy);
    const startIdx = sty * w + stx;
    const goalIdx = gty * w + gtx;

    // Center-lane weighted Dijkstra: keep golden footsteps down the center of 5-tile corridors & 32px gates!
    const dist = new Int32Array(w * h).fill(1e9);
    const prev = new Int32Array(w * h).fill(-1);
    const settled = new Uint8Array(w * h);
    dist[startIdx] = 0;
    const open = [startIdx];

    const tileEdgePenalty = (nx, ny) => {
      for (const [ax, ay] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        if (isBlocked(nx + ax, ny + ay)) return 5;
      }
      return 1;
    };

    while (open.length > 0) {
      let bestPos = 0;
      let bestDist = dist[open[0]];
      for (let i = 1; i < open.length; i += 1) {
        const d = dist[open[i]];
        if (d < bestDist) {
          bestDist = d;
          bestPos = i;
        }
      }
      const cur = open[bestPos];
      open[bestPos] = open[open.length - 1];
      open.pop();

      if (settled[cur]) continue;
      settled[cur] = 1;
      if (cur === goalIdx) break;

      const cx = cur % w;
      const cy = Math.floor(cur / w);
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= h || isBlocked(nx, ny)) continue;
        const nIdx = ny * w + nx;
        if (settled[nIdx]) continue;
        const nd = bestDist + tileEdgePenalty(nx, ny);
        if (nd < dist[nIdx]) {
          dist[nIdx] = nd;
          prev[nIdx] = cur;
          open.push(nIdx);
        }
      }
    }

    const tiles = [];
    if (dist[goalIdx] < 1e9) {
      let cur = goalIdx;
      while (cur !== -1) {
        tiles.push({ tx: cur % w, ty: Math.floor(cur / w) });
        cur = prev[cur];
      }
      tiles.reverse();
    }

    let leadDir = null;
    if (tiles.length >= 2) {
      const ref = tiles[Math.min(tiles.length - 1, 3)];
      const dx = ref.tx - tiles[0].tx;
      const dy = ref.ty - tiles[0].ty;
      if (Math.abs(dy) >= Math.abs(dx)) {
        leadDir = dy < 0 ? 'UP' : dy > 0 ? 'DOWN' : null;
      } else {
        leadDir = dx < 0 ? 'LEFT' : dx > 0 ? 'RIGHT' : null;
      }
    }

    this.guidanceCache = { key: cacheKey, tiles, leadDir };
    return this.guidanceCache;
  }

  /**
   * Renders 24px-spaced alternating 5x7px golden pixel footsteps on the floor (tiles 2..14 ahead)
   * plus pulsing golden double target ring under active waypoint (ART_BIBLE.md v4.0 §1.2).
   */
  renderFloorGoldenFootsteps(ctx, stageId, phase, mapData, smoothProd, activeWp, entities, camX, camY, nowMs) {
    if (phase !== 'PLAYING' || !activeWp || !mapData) {
      this.lastFootstepCount = 0;
      this.lastLeadFootstepDir = null;
      return;
    }

    const { tiles, leadDir } = this.computeGuidancePathTiles(stageId, mapData, smoothProd, activeWp, entities);
    this.lastLeadFootstepDir = leadDir;

    // 1) Pulsing golden double target ring on active waypoint floor
    const wx = Math.round(activeWp.x - camX);
    const wy = Math.round(activeWp.y - camY - 2);
    if (wx >= -28 && wx <= GAME_WIDTH + 28 && wy >= -28 && wy <= GAME_HEIGHT + 28) {
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.008);
      const rOuter = 16 + Math.round(pulse * 5);
      const rInner = 11 + Math.round(pulse * 3);
      ctx.save();
      ctx.strokeStyle = activeWp.kind === 'switch' ? '#F7C844' : '#FFF099';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(wx, wy, rOuter, Math.round(rOuter * 0.65), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#D48E24';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(wx, wy, rInner, Math.round(rInner * 0.65), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2) Build world-space polyline across tiles[2..14] ahead and sample alternating footprints every 24px
    const slice = tiles.slice(2, Math.min(tiles.length, 15));
    if (slice.length === 0) {
      this.lastFootstepCount = 0;
      return;
    }

    const waveStep = (nowMs / 1000) * 6; // 6Hz sequential forward wave
    let markerIdx = 0;
    let accumPx = 0;
    let prevPt = { x: slice[0].tx * TILE_SIZE + 8, y: slice[0].ty * TILE_SIZE + 8 };

    const drawFootprintAt = (worldX, worldY, dirX, dirY, stepParity, seqIdx) => {
      const len = Math.hypot(dirX, dirY) || 1;
      const ux = dirX / len;
      const uy = dirY / len;
      const perpX = -uy;
      const perpY = ux;
      const latOffset = stepParity % 2 === 0 ? -3.5 : 3.5;

      const fx = Math.round(worldX + perpX * latOffset - camX);
      const fy = Math.round(worldY + perpY * latOffset - camY);
      if (fx < -8 || fx > GAME_WIDTH + 8 || fy < -8 || fy > GAME_HEIGHT + 8) return;

      const phaseDist = ((seqIdx - waveStep) % 8 + 8) % 8;
      const brightness = phaseDist < 2.5 ? 0.94 : 0.56 + 0.14 * Math.sin(phaseDist);

      ctx.save();
      ctx.globalAlpha = brightness;
      ctx.translate(fx, fy);
      ctx.rotate(Math.atan2(uy, ux) + Math.PI * 0.5);

      // 5x7 crisp pixel footprint (#1E1619 sel-out -> #D48E24 shade -> #F7C844 body -> #FFF099 core)
      ctx.fillStyle = '#1E1619';
      ctx.fillRect(-3, -4, 5, 7);
      ctx.fillStyle = '#D48E24';
      ctx.fillRect(-2, -3, 3, 5);
      ctx.fillStyle = '#F7C844';
      ctx.fillRect(-2, -2, 3, 3);
      ctx.fillStyle = '#FFF099';
      ctx.fillRect(-1, -3, 2, 2);
      ctx.fillRect(-1, 1, 1, 1);

      ctx.restore();
      markerIdx += 1;
    };

    // First marker near slice[0]
    const nextPt0 = slice.length > 1
      ? { x: slice[1].tx * TILE_SIZE + 8, y: slice[1].ty * TILE_SIZE + 8 }
      : { x: activeWp.x, y: activeWp.y };
    drawFootprintAt(prevPt.x, prevPt.y, nextPt0.x - prevPt.x, nextPt0.y - prevPt.y, 0, 0);

    for (let i = 1; i < slice.length && markerIdx < 8; i += 1) {
      const curPt = { x: slice[i].tx * TILE_SIZE + 8, y: slice[i].ty * TILE_SIZE + 8 };
      const segDx = curPt.x - prevPt.x;
      const segDy = curPt.y - prevPt.y;
      const segLen = Math.hypot(segDx, segDy);
      accumPx += segLen;
      if (accumPx >= 24) {
        accumPx -= 24;
        drawFootprintAt(curPt.x, curPt.y, segDx, segDy, markerIdx, markerIdx);
      }
      prevPt = curPt;
    }

    this.lastFootstepCount = markerIdx;
  }

  /**
   * Stepped 4px pixel bands for Act 3 DAWN_EMBRACE rendered BENEATH Father & Prodigal
   * so Father & Prodigal remain 100% razor-sharp & heroic at the climax!
   */
  renderSteppedDawnBands(ctx, dawnWaveProgress, embraceWorldX, embraceWorldY, camX, camY, dt) {
    if (dawnWaveProgress === undefined || dawnWaveProgress <= 0) return;
    const u = Math.max(0, Math.min(1, Number(dawnWaveProgress)));
    const rawCrestY = GAME_HEIGHT * (1 - u);
    const crestY = Math.floor(rawCrestY / 4) * 4;
    const fadeOut = u > 0.85 ? Math.max(0.15, 1 - (u - 0.85) / 0.15) : 1;

    ctx.save();
    for (let py = Math.max(0, crestY - 8); py < GAME_HEIGHT; py += 4) {
      const distBelowCrest = py - crestY;
      if (distBelowCrest < 0) {
        ctx.fillStyle = `rgba(242, 141, 133, ${(0.28 * fadeOut).toFixed(2)})`;
      } else if (distBelowCrest < 4) {
        // Rose sunrise leading crest (#F28D85)
        ctx.fillStyle = `rgba(242, 141, 133, ${(0.64 * fadeOut).toFixed(2)})`;
      } else if (distBelowCrest < 12) {
        // Royal gold sparkle crest (#FFF099)
        ctx.fillStyle = `rgba(255, 240, 153, ${(0.54 * fadeOut).toFixed(2)})`;
      } else if (distBelowCrest < 36) {
        // Warm golden body (#F7C844)
        ctx.fillStyle = `rgba(247, 200, 68, ${(0.34 * fadeOut).toFixed(2)})`;
      } else {
        // Gentle linen dawn afterglow (#FFF6E3)
        ctx.fillStyle = `rgba(255, 246, 227, ${(0.22 * fadeOut).toFixed(2)})`;
      }
      ctx.fillRect(0, py, GAME_WIDTH, 4);
    }

    // Crisp stepped pixel sanctuary halo beneath embracing Father & Prodigal
    const ex = Math.round(embraceWorldX - camX);
    const ey = Math.round(embraceWorldY - camY - 6);
    for (const [rx, ry, col] of [
      [28, 16, 'rgba(247, 200, 68, 0.42)'],
      [20, 11, 'rgba(255, 240, 153, 0.65)'],
      [13, 7, 'rgba(255, 246, 227, 0.85)'],
    ]) {
      ctx.fillStyle = col;
      for (let dy = -ry; dy <= ry; dy += 2) {
        const span = Math.round((rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry)))) / 2) * 2;
        ctx.fillRect(ex - span, ey + dy, span * 2, 2);
      }
    }
    ctx.restore();

    this.dawnMoteAccumSec += dt;
    if (this.dawnMoteAccumSec >= 0.06 && u < 0.96) {
      this.dawnMoteAccumSec = 0;
      this.particles.push({
        x: camX + 16 + Math.random() * (GAME_WIDTH - 32),
        y: camY + crestY + 4,
        vx: (Math.random() - 0.5) * 14,
        vy: -28 - Math.random() * 18,
        size: Math.random() > 0.5 ? 3 : 2,
        color: Math.random() > 0.4 ? '#FFF099' : '#B8D474',
        life: 0.85,
      });
    }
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

    ctx.clearRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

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
      this.renderZones(ctx, stage, mapData, camX, camY, nowMs);
    }

    // 2.5. Alternating 5x7px floor golden footsteps + active waypoint halo (v4.0)
    const activeWpFloor = objectiveWaypoint || waypoint;
    this.renderFloorGoldenFootsteps(
      ctx,
      stage,
      phase,
      mapData,
      smoothProd,
      activeWpFloor,
      entities,
      camX,
      camY,
      nowMs
    );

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
      this.renderGracePathBeam(ctx, gracePath, camX, camY, dt, nowMs);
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

    // 5. Vision cones & floor-level entities first
    for (const ent of entities) {
      const pos = this.interpolateEntity(ent.id, ent.x, ent.y, dt);
      const sx = pos.x - camX;
      const sy = pos.y - camY;

      if (ent.hasVisionCone && sx >= -110 && sx <= GAME_WIDTH + 110 && sy >= -110 && sy <= GAME_HEIGHT + 110) {
        this.renderVisionCone(ctx, sx, sy, ent, Boolean(prodigal.hidden), nowMs);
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

      if (ent.type === 'carob_pod' && stage.startsWith('STAGE_2')) {
        ctx.save();
        const rHalo = 10 + pulseWave * 1.5;
        ctx.strokeStyle = pulseWave > 0.5 ? '#FFF099' : '#B8D474';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(Math.round(sx), Math.round(sy - 3), rHalo, Math.round(rHalo * 0.65), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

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

      if (MIRAGE_SET.has(ent.type) && ent.state !== 'dissolving') {
        ctx.save();
        ctx.strokeStyle = `rgba(168, 224, 232, ${0.35 + pulseWave * 0.3})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(Math.round(sx), Math.round(sy - 4), 22 + pulseWave * 3, 11 + pulseWave * 1.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (ent.type === 'sand_whirlwind' && ent.state === 'condensing') {
        ctx.save();
        ctx.strokeStyle = '#F7C844';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 2]);
        ctx.beginPath();
        ctx.ellipse(Math.round(sx), Math.round(sy - 4), 12 + pulseWave * 3, 7 + pulseWave * 2, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (ent.type === 'memory_lantern') {
        if (ent.state === 'lit') {
          const rAura = STAGE_CONFIG.STAGE_4.LANTERN_SAFE_AURA_PX || 36;
          const lGrad = ctx.createRadialGradient(sx, sy - 8, 4, sx, sy - 8, rAura);
          lGrad.addColorStop(0, 'rgba(255, 240, 153, 0.42)');
          lGrad.addColorStop(0.65, 'rgba(247, 200, 68, 0.18)');
          lGrad.addColorStop(1, 'rgba(247, 200, 68, 0)');
          ctx.fillStyle = lGrad;
          ctx.beginPath();
          ctx.arc(sx, sy - 8, rAura, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.strokeStyle = 'rgba(255, 240, 153, 0.55)';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(Math.round(sx), Math.round(sy - 4), rAura - 2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.save();
          ctx.strokeStyle = `rgba(247, 200, 68, ${0.25 + pulseWave * 0.25})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(Math.round(sx), Math.round(sy - 3), 12, 7, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else if (ent.type === 'guilt_echo' && !String(ent.state || '').endsWith('dissolve')) {
        ctx.save();
        ctx.fillStyle = `rgba(67, 43, 79, ${0.28 + pulseWave * 0.18})`;
        ctx.beginPath();
        ctx.ellipse(Math.round(sx), Math.round(sy - 3), 13, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#962934';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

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

    const guiltCrouchPx =
      (prodigal.guiltKneelMs || 0) > 0 ? 3 : (stats.guilt || 0) >= 50 ? 1 : 0;

    // 60Hz-smooth 16 fps 4-direction spin during Stage 3 airborne whirlwind lift (ART_BIBLE v3.1 §4.2 #4)
    const isStage3AirborneSpin = stage.startsWith('STAGE_3') && (prodigal.z || 0) > 1.5;
    const prodFacing = isStage3AirborneSpin
      ? SPIN_FACINGS_16FPS[Math.floor((nowMs / 1000) * 16) % 4]
      : prodigal.facing || 'down';
    const prodAnim = isStage3AirborneSpin ? 'walk' : prodigal.anim || 'idle';

    const prodDrawItem = {
      kind: 'entity',
      sortY: smoothProd.y,
      spriteKey: prodigal.spriteKey || 'prodigal_rich',
      x: smoothProd.x + prodJitterX,
      y: smoothProd.y + prodJitterY,
      z: prodigal.z || 0,
      crouchPx: guiltCrouchPx,
      kneeling: (prodigal.guiltKneelMs || 0) > 0,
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

    // Act 3 Stepped Pixel Dawn Bands sweep OVER shadows & courtyard, then Father & Prodigal draw ON TOP at 100% crisp contrast!
    if (isDawnEmbraceActive) {
      this.renderSteppedDawnBands(
        ctx,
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
      this.renderTimedGateBar(ctx, bar.sx, bar.sy, bar.timerRatio, nowMs);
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

    if ((prodigal.guiltKneelMs || 0) > 0) {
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
    if (stage.startsWith('STAGE_4') && (phase === 'PLAYING' || phase === 'ENCIRCLEMENT_STUN')) {
      this.activeGuiltTags = this.computeCappedGuiltTags(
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

    // 10. World Particles & High-DPI De-Overlapped DOM Popups Projection
    this.updateParticlesAndProjectPopups(ctx, camX, camY, dt, alertBadgePositions, timedGateBars);

    // 11. 18px Inset Edge Waypoint Compass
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

    if (
      (item.spriteKey === 'crumble_tile' && item.state === 'shaking') ||
      (item.spriteKey === 'trap_ambush' && item.state === 'telegraph') ||
      item.kneeling
    ) {
      screenX += Math.floor(nowMs / 45) % 2 === 0 ? -1 : 1;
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
      return;
    }

    ctx.fillStyle = '#1E1619';
    ctx.fillRect(screenX - 7, screenY - 22, 14, 22);
    ctx.fillStyle = '#D14949';
    ctx.fillRect(screenX - 6, screenY - 14, 12, 12);
  }

  computeCappedGuiltTags(visibleShadows, smoothProd, phase, camX, camY, nowMs) {
    if (visibleShadows.length === 0) return [];

    const prodSx = smoothProd.x - camX;
    const prodSy = smoothProd.y - camY - 12;
    const result = [];
    const placedBoxes = [];

    const placeBox = (rawX, rawY, text, isAccent) => {
      const estW = Math.max(46, text.length * 8 + 14);
      const estH = 18;
      const minXBound = estW * 0.5 + 4;
      const maxXBound = GAME_WIDTH - estW * 0.5 - 4;
      const minYBound = estH * 0.5 + 4;
      const maxYBound = phase === 'ENCIRCLEMENT_STUN'
        ? Math.min(GAME_HEIGHT - estH * 0.5 - 4, Math.floor(GAME_HEIGHT * 0.72) - estH * 0.5)
        : GAME_HEIGHT - estH * 0.5 - 4;
      let px = Math.max(minXBound, Math.min(maxXBound, rawX));
      let py = Math.max(minYBound, Math.min(maxYBound, rawY));

      for (let pass = 0; pass < 4; pass += 1) {
        for (const box of placedBoxes) {
          const overlapX = (estW + box.w) * 0.5 + 4 - Math.abs(px - box.x);
          const overlapY = (estH + box.h) * 0.5 + 3 - Math.abs(py - box.y);
          if (overlapX > 0 && overlapY > 0) {
            if (overlapX < overlapY * 1.4) {
              px += px <= box.x ? -overlapX * 0.65 : overlapX * 0.65;
              px = Math.max(minXBound, Math.min(maxXBound, px));
            }
            if ((estH + box.h) * 0.5 + 3 - Math.abs(py - box.y) > 0) {
              py += py <= box.y ? -overlapY * 0.7 : overlapY * 0.7;
              py = Math.max(minYBound, Math.min(maxYBound, py));
            }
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
        const tagIdx = Number.isInteger(item.tagIdx) ? item.tagIdx : idx;
        const text = SHADOW_GUILT_TAGS[tagIdx % SHADOW_GUILT_TAGS.length];
        if (text) {
          placeBox(item.sx, item.sy - 34, text, idx % 2 === 1);
        }
      });
      return result;
    }

    const cycle = Math.floor(nowMs / 1000);
    const count = Math.min(8, Math.max(6, Math.min(8, visibleShadows.length)));
    for (let k = 0; k < count; k += 1) {
      const angle = -Math.PI * 0.5 + (k * Math.PI * 2) / count;
      const radiusX = 96 + (k % 2) * 12;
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
        ctx.rotate(Math.PI);
        ctx.drawImage(this.uiImages.waypoint, -8, -8, 16, 16);
      }
      ctx.restore();
      return;
    }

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

    ctx.fillStyle = 'rgba(18, 13, 20, 0.86)';
    ctx.beginPath();
    ctx.arc(edgeX, edgeY, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();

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
          const spotGrad = ctx.createRadialGradient(prodSx, prodSy - 12, 16, prodSx, prodSy - 12, 42);
          spotGrad.addColorStop(0, 'rgba(255, 240, 153, 0.14)');
          spotGrad.addColorStop(0.65, 'rgba(18, 13, 20, 0.65)');
          spotGrad.addColorStop(1, 'rgba(18, 13, 20, 0.93)');
          ctx.fillStyle = spotGrad;
          ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
        } else if (climaxBeat === 4) {
          ctx.fillStyle = 'rgba(18, 13, 20, 0.78)';
          ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
          ctx.strokeStyle = 'rgba(207, 199, 190, 0.48)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (let i = 0; i < 18; i += 1) {
            const lx = 18 + ((i * 37) % (GAME_WIDTH - 36));
            const ly = (((i * 53 - nowMs * 0.45) % GAME_HEIGHT) + GAME_HEIGHT) % GAME_HEIGHT;
            ctx.moveTo(lx, ly);
            ctx.lineTo(lx, ly + 22);
          }
          ctx.stroke();
        }
      }
    }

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

    if (stage.startsWith('STAGE_3') && phase === 'PLAYING') {
      const wind = WIND_VECTORS_8.find((w) => w.id === stats.windDir) || WIND_VECTORS_8[0];
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 246, 227, 0.46)';
      ctx.fillStyle = 'rgba(242, 210, 139, 0.62)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const s of this.windStreaks) {
        s.x = (s.x + wind.dx * 110 * s.speedMul * dt + GAME_WIDTH * 2) % GAME_WIDTH;
        s.y = (s.y + wind.dy * 110 * s.speedMul * dt + GAME_HEIGHT * 2) % GAME_HEIGHT;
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

    if (stage.startsWith('STAGE_4')) {
      const guilt = Math.max(0, Math.min(100, Number(stats.guilt) || 0));

      if (phase === 'PLAYING' && guilt > 0) {
        const clearR = Math.round(180 - (guilt / 100) * 126);
        const outerR = Math.max(clearR + 36, 185);
        const midAlpha = (0.18 + (guilt / 100) * 0.42).toFixed(2);
        const edgeAlpha = (0.35 + (guilt / 100) * 0.56).toFixed(2);
        const grad = ctx.createRadialGradient(prodSx, prodSy - 12, clearR * 0.55, prodSx, prodSy - 12, outerR);
        grad.addColorStop(0, 'rgba(18, 13, 20, 0)');
        grad.addColorStop(0.65, `rgba(67, 43, 79, ${midAlpha})`);
        grad.addColorStop(1, `rgba(18, 13, 20, ${edgeAlpha})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      } else if (phase === 'ENCIRCLEMENT_STUN') {
        const grad = ctx.createRadialGradient(prodSx, prodSy - 12, 18, prodSx, prodSy - 12, 155);
        grad.addColorStop(0, 'rgba(18, 13, 20, 0.10)');
        grad.addColorStop(0.58, 'rgba(67, 43, 79, 0.58)');
        grad.addColorStop(1, 'rgba(18, 13, 20, 0.88)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      }

      if (this.gateBurstSec > 0) {
        this.gateBurstSec = Math.max(0, this.gateBurstSec - dt);
        const gx = Math.round(this.gateBurstPos.x - camX);
        const gy = Math.round(this.gateBurstPos.y - camY);
        const alpha = Math.min(0.42, this.gateBurstSec * 0.18);
        const bGrad = ctx.createRadialGradient(gx, gy, 4, gx, gy, 110);
        bGrad.addColorStop(0, `rgba(255, 240, 153, ${alpha})`);
        bGrad.addColorStop(0.5, `rgba(247, 200, 68, ${alpha * 0.35})`);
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

  /**
   * Steps pixel particles on canvas and projects de-overlapped floating popups
   * for crisp native-DPR DOM rendering inside #world-popups-layer (zero 9px canvas blur!).
   */
  updateParticlesAndProjectPopups(ctx, camX, camY, dt, alertBadgePositions = [], timedGateBars = []) {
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

    const projected = [];
    const occupied = [];

    // Seed occupied boxes with overhead '!' alert badges & open timed_gate bars so popups never collide with them!
    for (const ab of alertBadgePositions) {
      occupied.push({ x: ab.sx, y: ab.sy - 4, w: 22, h: 20 });
    }
    for (const tb of timedGateBars) {
      occupied.push({ x: tb.sx, y: tb.sy - 32, w: 34, h: 12 });
    }

    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i];
      pop.y += pop.vy * dt;
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }

      const estW = Math.max(54, pop.text.length * 8 + 14);
      const estH = 18;
      let sx = Math.max(estW * 0.5 + 6, Math.min(GAME_WIDTH - estW * 0.5 - 6, pop.x - camX));
      let sy = Math.max(estH * 0.5 + 6, Math.min(GAME_HEIGHT - estH * 0.5 - 6, pop.y - camY));

      // Multi-pass vertical de-overlap (>= 18px separation in 320x288 space)
      for (let pass = 0; pass < 4; pass += 1) {
        for (const box of occupied) {
          const ox = (estW + box.w) * 0.5 + 4 - Math.abs(sx - box.x);
          const oy = (estH + box.h) * 0.5 + 3 - Math.abs(sy - box.y);
          if (ox > 0 && oy > 0) {
            sy = sy <= box.y ? sy - oy : sy + oy;
            sy = Math.max(estH * 0.5 + 6, Math.min(GAME_HEIGHT - estH * 0.5 - 6, sy));
          }
        }
      }

      occupied.push({ x: sx, y: sy, w: estW, h: estH });
      projected.push({
        text: pop.text,
        tone: pop.tone || 'gold',
        nx: sx / GAME_WIDTH,
        ny: sy / GAME_HEIGHT,
        alpha: Math.min(1, pop.life / 0.25),
      });
    }

    this.activePopups = projected;
  }
}
