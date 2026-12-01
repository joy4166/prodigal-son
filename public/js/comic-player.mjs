// public/js/comic-player.mjs
// Renders wordless 640x480 NDS pixel comic panels (prologue_1..4.png, epilogue_1..4.png)
// onto the 320x288 upper screen canvas with exact 2:1 integer scaling (320x240),
// Prologue Cut 3 interactive pulsing golden pouch aura, and 2.8s 48+ coin fountain showcase.

import { GAME_HEIGHT, GAME_WIDTH, PROMPT_IDS, STAGE_CONFIG } from '/shared/constants.mjs';

export const COMIC_SCRIPT = Object.freeze({
  PROLOGUE: [
    {
      file: '/assets/comics/prologue_1.png',
      speaker: 'NARRATOR',
      caption:
        '아버지의 집엔 부족한 것이 없었지만,\n둘째의 눈은 늘 담장 너머를 향했습니다.\n"저곳엔 훨씬 더 빛나는 자유가 있을 거야…"',
    },
    {
      file: '/assets/comics/prologue_2.png',
      speaker: 'PRODIGAL',
      caption:
        '어느 날, 둘째는 살아계신 아버지 앞에서\n차마 해선 안 될 말을 꺼내고 말았습니다.\n"아버지, 내게 돌아올 분깃을 지금 주세요."',
    },
    {
      file: '/assets/comics/prologue_3.png',
      speaker: 'NARRATOR',
      caption:
        '아버지는 꾸짖지도, 억지로 잡지도 않으셨습니다.\n그저 떨리는 손으로 자신의 살림을 쪼개어\n아들의 두 손에 묵직한 유산을 쥐여 주셨습니다.',
    },
    {
      file: '/assets/comics/prologue_4.png',
      speaker: 'NARRATOR',
      caption:
        '아들은 아버지를 등지고 대문 밖으로 떠났습니다.\n문턱에서 끝까지 뒷모습을 바라보시는 그 눈빛이\n훗날 맨발로 달려올 사랑인 줄은 모른 채로요.',
    },
  ],
  EPILOGUE: [
    {
      file: '/assets/comics/epilogue_1.png',
      speaker: 'ELDER_BROTHER',
      caption:
        "밭에서 돌아온 맏아들은 문밖에서 분노했습니다.\n\"유혹에 빠져 살림을 삼킨 '아버지의 저 아들'을\n위해 어찌 살진 송아지를 잡아 주십니까!\"",
    },
    {
      file: '/assets/comics/epilogue_2.png',
      speaker: 'FATHER',
      caption:
        '아버지는 형을 달래려 다시 문밖으로 나오셨습니다.\n"얘야, 내 것이 다 네 것이로되 이 네 동생은\n죽었다가 살아났으니 함께 기뻐함이 마땅하단다."',
    },
    {
      file: '/assets/comics/epilogue_3.png',
      speaker: 'NARRATOR',
      caption:
        '성경은 아버지의 간절한 초대 앞에서 멈춰 섭니다.\n잔칫집 불빛이 비치는 맏아들의 두 눈동자는\n아버지의 기쁨을 거절한 채 차갑게 굳어 있었습니다.',
    },
    {
      file: '/assets/comics/epilogue_4.png',
      speaker: 'NARRATOR',
      caption:
        '집을 떠났던 동생은 아버지의 품으로 들어왔는데,\n집 안에 있던 형의 마음은 홀로 광야로 걸어갑니다.\n오늘 이 밤, 당신의 마음은 어디에 서 있습니까?',
    },
  ],
});

export class ComicPlayer {
  constructor() {
    this.images = new Map();
    this.coinImg = null;
    this.lastKey = '';
    this.fadeStartMs = 0;

    // 2.8s PROLOGUE_DEPOSIT_SHOWCASE fountain FX state (52 upward bursting coins on #fx-overlay-layer)
    this.depositStartMs = 0;
    this.depositDurationMs = STAGE_CONFIG.PROLOGUE_DEPOSIT_SHOWCASE_SEC * 1000;
    this.depositActive = false;
    this.coins = [];
    this.overlayCoinCount = 0;
    this.overlayCoinCanvasActive = false;
    this.overlayCoinMaxBounds = null;
    this.overlaySizeCache = { w: 0, h: 0, dpr: 0 };

    this.preloadAll();
  }

  getOverlayCoinCount() {
    return this.overlayCoinCount;
  }

  isOverlayCanvasActive() {
    return this.overlayCoinCanvasActive;
  }

  getOverlayCoinMaxBounds() {
    return this.overlayCoinMaxBounds ? { ...this.overlayCoinMaxBounds } : null;
  }

  clearOverlayFx(overlayCanvas) {
    this.overlayCoinCount = 0;
    this.overlayCoinCanvasActive = false;
    if (overlayCanvas) {
      const octx = overlayCanvas.getContext('2d');
      if (octx && overlayCanvas.width > 0 && overlayCanvas.height > 0) {
        octx.save();
        octx.setTransform(1, 0, 0, 1, 0, 0);
        octx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
        octx.restore();
      }
      overlayCanvas.hidden = true;
    }
  }

  preloadAll() {
    for (const seq of ['PROLOGUE', 'EPILOGUE']) {
      for (const item of COMIC_SCRIPT[seq]) {
        const entry = { img: new Image(), ready: false };
        entry.img.onload = () => {
          entry.ready = true;
        };
        entry.img.src = item.file;
        this.images.set(item.file, entry);
      }
    }
    const coin = new Image();
    coin.onload = () => {
      this.coinImg = coin;
    };
    coin.src = '/assets/ui/icon_coin.png';
  }

  getCutMeta(sequence, cutIndex) {
    const list = COMIC_SCRIPT[sequence] || COMIC_SCRIPT.PROLOGUE;
    return list[Math.max(0, Math.min(list.length - 1, cutIndex))];
  }

  triggerDepositFx(durationMs = STAGE_CONFIG.PROLOGUE_DEPOSIT_SHOWCASE_SEC * 1000) {
    const maxDefaultMs = STAGE_CONFIG.PROLOGUE_DEPOSIT_SHOWCASE_SEC * 1000;
    const safeMs = Number(durationMs);
    this.depositActive = true;
    this.depositDurationMs = Math.max(
      120,
      Math.min(maxDefaultMs, Number.isFinite(safeMs) && safeMs > 0 ? safeMs : maxDefaultMs)
    );
    this.depositStartMs = performance.now();
    this.overlayCoinCount = 0;
    this.overlayCoinCanvasActive = false;
    this.overlayCoinMaxBounds = null;

    // 52 real spinning icon_coin.png sprites erupting from pouch (160/320, 152/288)
    // and arcing unclipped across #fx-overlay-layer directly into #hud-primary-stat.
    // Tightened stagger (0..0.42s delay, 1.25..1.67s flight) keeps all 52 coins simultaneously
    // airborne during the peak showcase window (~0.45s..1.22s).
    this.coins = Array.from({ length: 52 }, (_, i) => {
      const fanNorm = ((i % 13) - 6) / 6; // -1..+1 wide fountain fan
      const rowTier = Math.floor(i / 13); // 0..3 staggered waves
      const delaySec = (i % 16) * 0.028; // 0..0.42s overlapping stagger
      const launchVx = fanNorm * (124 + (rowTier % 2) * 26); // broad horizontal eruption
      return {
        pouchNormX: 160 / GAME_WIDTH + (fanNorm * 14) / GAME_WIDTH,
        pouchNormY: 152 / GAME_HEIGHT + ((i % 3) * 3) / GAME_HEIGHT,
        launchVx,
        targetOffsetSeed: i * 23,
        arcHeight: 34 + (i % 5) * 11,
        delaySec,
        flightSec: 1.25 + (i % 4) * 0.14,
        size: i % 3 === 0 ? 16 : 12,
        spinSpeed: 0.011 + (i % 4) * 0.0025,
        sparklePhase: i * 0.73,
        impactFired: false,
      };
    });
  }

  ensureShowcaseSynced(remainingMs) {
    if (this.depositActive) return;
    if (remainingMs !== undefined && remainingMs !== null) {
      const safeMs = Number(remainingMs);
      if (Number.isFinite(safeMs) && safeMs <= 0) {
        this.depositActive = false;
        return;
      }
    }
    this.triggerDepositFx(remainingMs);
  }

  getAnimatedDepositWealth(nowMs = performance.now()) {
    if (!this.depositActive) return null;
    const elapsed = nowMs - this.depositStartMs;
    if (elapsed > this.depositDurationMs) {
      this.depositActive = false;
      return null;
    }
    const rollWindowMs = Math.min(1650, this.depositDurationMs * 0.65);
    const t = Math.max(0, Math.min(1, elapsed / rollWindowMs));
    const eased = 1 - Math.pow(1 - t, 3);
    return Math.round(STAGE_CONFIG.INITIAL_WEALTH * eased);
  }

  render(
    ctx,
    { sequence = 'PROLOGUE', cutIndex = 0, promptId = '', phase = 'PLAYING' },
    nowMs = performance.now()
  ) {
    const key = `${sequence}:${cutIndex}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.fadeStartMs = nowMs;
    }

    // Warm dark NDS cinema mattes (top 24px, middle 320x240 4:3 panel, bottom 24px)
    ctx.fillStyle = '#120D14';
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const cut = this.getCutMeta(sequence, cutIndex);
    const cached = this.images.get(cut.file);

    const panelY = 24;
    const panelH = 240;

    if (cached && cached.ready) {
      const fadeAlpha = Math.min(1, (nowMs - this.fadeStartMs) / 220);
      ctx.save();
      ctx.globalAlpha = fadeAlpha;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(cached.img, 0, panelY, GAME_WIDTH, panelH);
      ctx.restore();
    } else {
      ctx.fillStyle = sequence === 'PROLOGUE' ? '#36638A' : '#223854';
      ctx.fillRect(0, panelY, GAME_WIDTH, panelH);
    }

    // Cut 3 Interactive Pouch Pulsing Golden Aura (before accepting inheritance)
    if (
      sequence === 'PROLOGUE' &&
      cutIndex === 2 &&
      promptId === PROMPT_IDS.PROLOGUE_ACCEPT &&
      phase !== 'PROLOGUE_DEPOSIT_SHOWCASE'
    ) {
      this.renderPouchAura(ctx, panelY, panelH, nowMs);
    }

    // Ornamental top & bottom gold trim rules
    ctx.fillStyle = '#D48E24';
    ctx.fillRect(0, panelY - 2, GAME_WIDTH, 2);
    ctx.fillRect(0, panelY + panelH, GAME_WIDTH, 2);

    // 4 Cut Progress Pips centered in bottom matte
    const pipWidth = 14;
    const pipGap = 8;
    const totalW = 4 * pipWidth + 3 * pipGap;
    const startX = Math.round((GAME_WIDTH - totalW) / 2);
    for (let i = 0; i < 4; i += 1) {
      const x = startX + i * (pipWidth + pipGap);
      if (i === cutIndex) {
        ctx.fillStyle = '#FFF099';
        ctx.fillRect(x, 273, pipWidth, 5);
      } else if (i < cutIndex) {
        ctx.fillStyle = '#D48E24';
        ctx.fillRect(x, 274, pipWidth, 3);
      } else {
        ctx.fillStyle = '#4E393B';
        ctx.fillRect(x, 274, pipWidth, 3);
      }
    }

    // 2.8s Mega Deposit Fountain + Lower Pixel Banner (strictly guarded to Prologue Cut 3)
    if (sequence !== 'PROLOGUE' || cutIndex !== 2) {
      this.depositActive = false;
    } else if (phase === 'PROLOGUE_DEPOSIT_SHOWCASE' || this.depositActive) {
      this.renderDepositOverlay(ctx, nowMs);
    }
  }

  renderPouchAura(ctx, panelY, panelH, nowMs) {
    const cx = 160;
    const cy = 154;
    const wave = 0.5 + 0.5 * Math.sin(nowMs * 0.007);
    const outerR = 34 + wave * 9;

    ctx.save();
    const grad = ctx.createRadialGradient(cx, cy, 6, cx, cy, outerR);
    grad.addColorStop(0, `rgba(255, 240, 153, ${0.42 + wave * 0.2})`);
    grad.addColorStop(0.55, `rgba(247, 200, 68, ${0.22 + wave * 0.14})`);
    grad.addColorStop(1, 'rgba(247, 200, 68, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Crisp pulsing golden ring + 8 orbiting pixel sparkles
    ctx.strokeStyle = `rgba(255, 240, 153, ${0.55 + wave * 0.35})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 24 + wave * 5, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 8; i += 1) {
      const ang = (Math.PI * 2 * i) / 8 + nowMs * 0.0022;
      const r = 27 + (i % 2) * 6;
      const sx = Math.round(cx + Math.cos(ang) * r);
      const sy = Math.round(cy + Math.sin(ang) * r * 0.8);
      ctx.fillStyle = i % 2 === 0 ? '#FFF099' : '#FFF6E3';
      ctx.fillRect(sx - 1, sy - 1, 3, 3);
    }

    // Golden shimmer border around panel
    ctx.strokeStyle = `rgba(255, 240, 153, ${0.45 + wave * 0.35})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(2, panelY + 2, GAME_WIDTH - 4, panelH - 4);
    ctx.restore();
  }

  renderDepositOverlay(ctx, nowMs = performance.now()) {
    if (!this.depositActive) return;
    const elapsedSec = (nowMs - this.depositStartMs) / 1000;
    const maxSec = this.depositDurationMs / 1000;
    if (elapsedSec > maxSec) {
      this.depositActive = false;
      return;
    }

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // 1) Radiant golden glow at pouch origin
    const burstFade = Math.max(0, 1 - elapsedSec / maxSec);
    const glow = ctx.createRadialGradient(160, 152, 4, 160, 152, 68);
    glow.addColorStop(0, `rgba(255, 240, 153, ${0.58 * burstFade})`);
    glow.addColorStop(1, 'rgba(247, 200, 68, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(68, 72, 184, 156);

    // 2) Lower pixel banner (by = 222, below the hands/pouch) so the upward coin fountain is 100% unobstructed!
    const popScale = elapsedSec < 0.18 ? 0.86 + (elapsedSec / 0.18) * 0.14 : 1.0;
    const bannerW = 248;
    const bannerH = 32;
    const bw = Math.round(bannerW * popScale);
    const bh = Math.round(bannerH * popScale);
    const bx = Math.round((GAME_WIDTH - bw) / 2);
    const by = 222;

    ctx.fillStyle = 'rgba(18, 13, 20, 0.93)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = '#F7C844';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);
    ctx.strokeStyle = '#FFF099';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + 4, by + 4, bw - 8, bh - 8);

    ctx.font = 'bold 12px Galmuri11, DungGeunMo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const bannerText = '+ ₩ 100,000,000 유산 수령!!';
    ctx.fillStyle = '#1E1619';
    ctx.fillText(bannerText, 161, by + Math.round(bh / 2) + 1);
    ctx.fillStyle = '#FFF099';
    ctx.fillText(bannerText, 160, by + Math.round(bh / 2));

    ctx.restore();
  }

  renderDepositOverlayOnLayer(
    overlayCanvas,
    { gameCanvas, hudTargetEl, screenEl, onCoinImpact } = {},
    nowMs = performance.now()
  ) {
    if (!overlayCanvas || !this.depositActive || !gameCanvas || !hudTargetEl || !screenEl) {
      this.clearOverlayFx(overlayCanvas);
      return;
    }

    const elapsedSec = (nowMs - this.depositStartMs) / 1000;
    const maxSec = this.depositDurationMs / 1000;
    if (elapsedSec > maxSec) {
      this.depositActive = false;
      this.clearOverlayFx(overlayCanvas);
      return;
    }

    const screenRect = screenEl.getBoundingClientRect();
    const canvasRect = gameCanvas.getBoundingClientRect();
    const hudRect = hudTargetEl.getBoundingClientRect();
    if (
      screenRect.width <= 0 ||
      screenRect.height <= 0 ||
      canvasRect.width <= 0 ||
      canvasRect.height <= 0
    ) {
      this.clearOverlayFx(overlayCanvas);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const targetW = Math.max(1, Math.round(screenRect.width * dpr));
    const targetH = Math.max(1, Math.round(screenRect.height * dpr));
    if (
      this.overlaySizeCache.w !== targetW ||
      this.overlaySizeCache.h !== targetH ||
      this.overlaySizeCache.dpr !== dpr
    ) {
      overlayCanvas.width = targetW;
      overlayCanvas.height = targetH;
      this.overlaySizeCache = { w: targetW, h: targetH, dpr };
    }

    overlayCanvas.hidden = false;
    const octx = overlayCanvas.getContext('2d');
    octx.save();
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.imageSmoothingEnabled = false;
    octx.clearRect(0, 0, screenRect.width, screenRect.height);

    const scaleRef = Math.max(0.75, canvasRect.width / GAME_WIDTH);
    const targetY = hudRect.top - screenRect.top + hudRect.height * 0.5;
    const hudSpan = Math.max(24, Math.round(hudRect.width - 16));

    let visibleCount = 0;
    let frameMinX = Infinity;
    let frameMinY = Infinity;
    let frameMaxX = -Infinity;
    let frameMaxY = -Infinity;

    for (const c of this.coins) {
      const localT = (elapsedSec - c.delaySec) / c.flightSec;
      if (localT < 0 || localT > 1.08) continue;
      const u = Math.min(1, localT);

      const startX = canvasRect.left - screenRect.left + c.pouchNormX * canvasRect.width;
      const startY = canvasRect.top - screenRect.top + c.pouchNormY * canvasRect.height;
      const targetX = hudRect.left - screenRect.left + 8 + (c.targetOffsetSeed % hudSpan);

      const fanOffset = Math.sin(u * Math.PI) * c.launchVx * 0.68 * scaleRef;
      const cx = startX + (targetX - startX) * (u * u) + fanOffset;
      const arcLift = Math.sin(u * Math.PI) * c.arcHeight * scaleRef;
      const cy = startY + (targetY - startY) * Math.pow(u, 1.35) - arcLift;

      const drawX = Math.round(cx);
      const drawY = Math.round(cy);
      const sizePx = Math.round(c.size * Math.min(1.65, Math.max(1, scaleRef * 0.92)));
      const half = sizePx / 2;

      const spinFlip = Math.cos(nowMs * c.spinSpeed + c.sparklePhase);
      const scaleX = Math.max(0.28, Math.abs(spinFlip));

      if (this.coinImg) {
        octx.save();
        octx.translate(drawX, drawY);
        octx.scale(scaleX, 1);
        octx.drawImage(this.coinImg, -half, -half, sizePx, sizePx);
        octx.restore();
      } else {
        octx.fillStyle = '#F7C844';
        octx.fillRect(drawX - half, drawY - half, sizePx, sizePx);
      }

      if (Math.sin(nowMs * 0.018 + c.sparklePhase) > 0.25) {
        const spX = drawX + (spinFlip >= 0 ? half + 1 : -half - 3);
        const spY = drawY - half + 1;
        octx.fillStyle = u < 0.5 ? '#FFF099' : '#FFF6E3';
        octx.fillRect(spX, spY, 3, 3);
      }

      if (localT >= 0.92 && !c.impactFired) {
        c.impactFired = true;
        if (typeof onCoinImpact === 'function') {
          onCoinImpact();
        }
      }

      visibleCount += 1;
      const vxLeft = screenRect.left + drawX - half;
      const vxRight = screenRect.left + drawX + half;
      const vyTop = screenRect.top + drawY - half;
      const vyBottom = screenRect.top + drawY + half;
      if (vxLeft < frameMinX) frameMinX = vxLeft;
      if (vyTop < frameMinY) frameMinY = vyTop;
      if (vxRight > frameMaxX) frameMaxX = vxRight;
      if (vyBottom > frameMaxY) frameMaxY = vyBottom;
    }

    octx.restore();

    this.overlayCoinCount = visibleCount;
    this.overlayCoinCanvasActive = true;
    if (visibleCount > 0) {
      const prev = this.overlayCoinMaxBounds;
      this.overlayCoinMaxBounds = {
        minX: prev ? Math.min(prev.minX, frameMinX) : frameMinX,
        minY: prev ? Math.min(prev.minY, frameMinY) : frameMinY,
        maxX: prev ? Math.max(prev.maxX, frameMaxX) : frameMaxX,
        maxY: prev ? Math.max(prev.maxY, frameMaxY) : frameMaxY,
      };
    }
  }
}
