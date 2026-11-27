// public/js/comic-player.mjs
// Renders wordless 640x480 NDS pixel comic panels (prologue_1..4.png, epilogue_1..4.png)
// onto the 320x288 upper screen canvas with exact 2:1 integer scaling (320x240),
// ornamental Judean frame bars, cut progress pips, and ₩ 0 -> ₩ 100,000,000 deposit FX.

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
        '성경은 아버지의 간절한 초대 앞에서 멈춰 섭니다.\n잔칫집 등불이 비치는 맏아들의 두 눈동자는\n아버지의 기쁨을 거절한 채 차갑게 굳어 있었습니다.',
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
    this.lastKey = '';
    this.fadeStartMs = 0;

    // Inheritance ₩ 0 -> ₩ 100,000,000 deposit FX state
    this.depositStartMs = 0;
    this.depositActive = false;
    this.coins = [];

    this.preloadAll();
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
  }

  getCutMeta(sequence, cutIndex) {
    const list = COMIC_SCRIPT[sequence] || COMIC_SCRIPT.PROLOGUE;
    return list[Math.max(0, Math.min(list.length - 1, cutIndex))];
  }

  triggerDepositFx() {
    this.depositActive = true;
    this.depositStartMs = performance.now();
    this.coins = Array.from({ length: 24 }, (_, i) => ({
      x: 24 + ((i * 37) % (GAME_WIDTH - 48)),
      y: -8 - (i % 6) * 18,
      vy: 95 + (i % 5) * 22,
      size: i % 3 === 0 ? 6 : 4,
    }));
  }

  getAnimatedDepositWealth(nowMs = performance.now()) {
    if (!this.depositActive) return null;
    const t = Math.min(1, (nowMs - this.depositStartMs) / 1100);
    if (t >= 1 && nowMs - this.depositStartMs > 2200) {
      this.depositActive = false;
      return null;
    }
    const eased = 1 - Math.pow(1 - t, 3);
    return Math.round(STAGE_CONFIG.INITIAL_WEALTH * eased);
  }

  render(ctx, { sequence = 'PROLOGUE', cutIndex = 0, promptId = '' }, nowMs = performance.now()) {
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
      // Crisp fallback while PNG loads
      ctx.fillStyle = sequence === 'PROLOGUE' ? '#36638A' : '#223854';
      ctx.fillRect(0, panelY, GAME_WIDTH, panelH);
    }

    // Subtle golden shimmer vignette when [ 유산 수락하기 ] prompt is active
    if (promptId === PROMPT_IDS.PROLOGUE_ACCEPT) {
      const pulse = 0.22 + 0.14 * Math.sin(nowMs * 0.006);
      ctx.strokeStyle = `rgba(255, 240, 153, ${pulse + 0.45})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(2, panelY + 2, GAME_WIDTH - 4, panelH - 4);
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

    // Coin shower animation if deposit FX active
    this.renderDepositOverlay(ctx, nowMs);
  }

  renderDepositOverlay(ctx, nowMs = performance.now()) {
    if (!this.depositActive) return;
    const elapsedSec = (nowMs - this.depositStartMs) / 1000;
    if (elapsedSec <= 2.2) {
      for (const c of this.coins) {
        const cy = (c.y + c.vy * elapsedSec) % (GAME_HEIGHT + 20);
        ctx.fillStyle = '#D48E24';
        ctx.fillRect(Math.round(c.x), Math.round(cy), c.size, c.size);
        ctx.fillStyle = '#FFF099';
        ctx.fillRect(
          Math.round(c.x) + 1,
          Math.round(cy) + 1,
          Math.max(2, c.size - 2),
          Math.max(2, c.size - 2)
        );
      }
    } else {
      this.depositActive = false;
    }
  }
}
