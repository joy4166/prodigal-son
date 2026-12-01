// public/js/renderer-fx.mjs
// Stage-specific visual auras, FX event triggers, gimmicks rendering, atmosphere & popup projection
// extracted from renderer.mjs. Zero circular dependencies (imports only /shared/constants.mjs).

import {
  FX_EVENTS,
  GAME_HEIGHT,
  GAME_WIDTH,
  STAGE_CONFIG,
  WIND_VECTORS_8,
} from '/shared/constants.mjs';

export const STAGE1_GOLDEN_BAITS = new Set([
  'wine_table',
  'feast_cart',
  'party_dancer',
  'temptress',
  'luxury_chest',
]);
export const STAGE1_LEECHES = new Set(['false_friend']);
export const MIRAGE_SET = new Set(['mirage_house', 'mirage_room', 'mirage_food', 'mirage_smile']);

function facingAngleRad(facing) {
  if (facing === 'right') return 0;
  if (facing === 'up') return -Math.PI * 0.5;
  if (facing === 'left') return Math.PI;
  return Math.PI * 0.5;
}

export function pushStagePopup(popups, { key = null, x, y, text, tone = 'gold', life = 0.95, vy = -16 }) {
  const list = key ? popups.filter((p) => p.key !== key) : popups;
  list.push({
    key,
    x,
    y,
    text,
    tone,
    life,
    maxLife: life,
    vy,
  });
  while (list.length > 4) {
    list.shift();
  }
  return list;
}

export function triggerStageFx(stateObj, fxPayload, prodigalRef = null) {
  const { fx, x = 384, y = 384, amount = 0 } = fxPayload;
  const prod =
    prodigalRef && Number.isFinite(prodigalRef.x)
      ? prodigalRef
      : stateObj.smoothPos.get('__prodigal__') || { x, y };

  const addPopup = (opts) => {
    stateObj.popups = pushStagePopup(stateObj.popups, opts);
  };

  switch (fx) {
    case FX_EVENTS.TUG_OF_WAR: {
      const tx = fxPayload.x ?? prod.x;
      const ty = fxPayload.y ?? prod.y;
      addPopup({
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
        stateObj.particles.push({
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

    case FX_EVENTS.LUXURY_PICKUP: {
      addPopup({
        key: 'luxury',
        x: prod.x,
        y: prod.y - 36,
        text: fxPayload.label || '황금 보너스! 속도 UP!',
        tone: 'gold',
        life: 1.0,
        vy: -20,
      });
      for (let i = 0; i < 18; i += 1) {
        const ang = (Math.PI * 2 * i) / 18;
        const speed = 28 + (i % 4) * 14;
        stateObj.particles.push({
          x: prod.x,
          y: prod.y - 12,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed * 0.75 - 24,
          size: i % 2 === 0 ? 3 : 2,
          color: i % 3 === 0 ? '#FFF6E3' : i % 2 === 0 ? '#FFF099' : '#F7C844',
          life: 0.55 + (i % 3) * 0.1,
        });
      }
      stateObj.screenFlash = { color: 'rgba(255, 240, 153, 0.28)', alpha: 1, decay: 2.8 };
      break;
    }

    case FX_EVENTS.BILL_BOMB: {
      const formatted =
        amount > 0
          ? `청구서 폭탄! -₩${Number(amount).toLocaleString('ko-KR')}`
          : '청구서 폭탄!!';
      addPopup({
        key: 'bill_bomb',
        x: prod.x,
        y: prod.y - 36,
        text: formatted,
        tone: 'danger',
        life: 1.25,
        vy: -18,
      });
      for (let i = 0; i < 18; i += 1) {
        const ang = (Math.PI * 2 * i) / 18;
        const speed = 34 + (i % 3) * 16;
        stateObj.particles.push({
          x: prod.x,
          y: prod.y - 12,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - 14,
          size: i % 2 === 0 ? 3 : 2,
          color: i % 4 === 0 ? '#FFF099' : i % 2 === 0 ? '#D14949' : '#F28D85',
          life: 0.65,
        });
      }
      stateObj.screenFlash = { color: 'rgba(209, 73, 73, 0.42)', alpha: 1, decay: 2.6 };
      stateObj.localShakeMs = Math.max(stateObj.localShakeMs || 0, 260);
      break;
    }

    case FX_EVENTS.COIN_LEECH: {
      const formatted = `-₩${Number(amount).toLocaleString('ko-KR')}`;
      addPopup({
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
        stateObj.particles.push({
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
      addPopup({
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
        stateObj.particles.push({
          x,
          y: y - 12,
          vx: Math.cos(ang) * 42,
          vy: Math.sin(ang) * 34 - 16,
          size: 3,
          color: i % 2 === 0 ? '#F7C844' : '#D14949',
          life: 0.55,
        });
      }
      stateObj.screenFlash = { color: 'rgba(209, 73, 73, 0.28)', alpha: 1, decay: 3.2 };
      break;
    }

    case FX_EVENTS.BANKRUPT: {
      addPopup({
        key: 'debt',
        x: prod.x,
        y: prod.y - 36,
        text: '파산!! -₩9,999,999',
        tone: 'gold',
        life: 2.0,
        vy: -10,
      });
      stateObj.screenFlash = { color: 'rgba(255, 246, 227, 0.5)', alpha: 1, decay: 2.0 };
      break;
    }

    case FX_EVENTS.SPOTLIGHT_ISOLATE: {
      stateObj.popups = [];
      stateObj.particles = [];
      stateObj.screenFlash = { color: 'rgba(18, 13, 20, 0.85)', alpha: 1, decay: 2.6 };
      break;
    }

    case FX_EVENTS.FLOOR_DROP: {
      for (let i = 0; i < 16; i += 1) {
        const ang = (Math.PI * 2 * i) / 16;
        stateObj.particles.push({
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
      addPopup({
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
        stateObj.particles.push({
          x,
          y: y - 6,
          vx: Math.cos(ang) * (34 + (i % 3) * 16),
          vy: Math.sin(ang) * 24 - 28,
          size: i % 2 === 0 ? 3 : 2,
          color: i % 3 === 0 ? '#D9A85B' : '#6E472B',
          life: 0.6,
        });
      }
      stateObj.screenFlash = { color: 'rgba(166, 114, 63, 0.3)', alpha: 1, decay: 3.0 };
      break;
    }

    case FX_EVENTS.CAROB_EAT: {
      addPopup({
        key: 'carob',
        x,
        y: y - 32,
        text: `+${STAGE_CONFIG.STAGE_2.CAROB_RESTORE} 허기 회복`,
        tone: 'olive',
        life: 0.95,
        vy: -18,
      });
      for (let i = 0; i < 8; i += 1) {
        stateObj.particles.push({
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
      stateObj.smoothPos.delete('__prodigal__');
      addPopup({
        key: 'reset',
        x,
        y: y - 34,
        text: '이정표 복귀',
        tone: 'gold',
        life: 1.0,
        vy: -14,
      });
      stateObj.screenFlash = { color: 'rgba(110, 71, 43, 0.42)', alpha: 1, decay: 2.5 };
      break;
    }

    case FX_EVENTS.SWITCH_OPEN:
    case FX_EVENTS.TIMED_SWITCH_OPEN: {
      addPopup({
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
        stateObj.particles.push({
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
      addPopup({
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
        stateObj.particles.push({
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
      addPopup({
        key: 'stealth',
        x,
        y: y - 44,
        text: '발각됨!',
        tone: 'danger',
        life: 0.95,
        vy: -14,
      });
      stateObj.screenFlash = { color: 'rgba(209, 73, 73, 0.28)', alpha: 1, decay: 3.0 };
      break;
    }

    case FX_EVENTS.BARREL_HIT: {
      addPopup({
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
        stateObj.particles.push({
          x,
          y: y - 8,
          vx: Math.cos(ang) * 40,
          vy: Math.sin(ang) * 28 - 10,
          size: 3,
          color: i % 2 === 0 ? '#D9A85B' : '#6E472B',
          life: 0.5,
        });
      }
      stateObj.screenFlash = { color: 'rgba(209, 73, 73, 0.28)', alpha: 1, decay: 3.2 };
      break;
    }

    case FX_EVENTS.TRAP_ALERT: {
      for (let i = 0; i < 6; i += 1) {
        stateObj.particles.push({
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
      addPopup({
        key: 'cactus',
        x: prod.x,
        y: prod.y - 34,
        text: '가시벽 반동!',
        tone: 'danger',
        life: 0.85,
        vy: -16,
      });
      stateObj.screenFlash = { color: 'rgba(209, 73, 73, 0.3)', alpha: 1, decay: 3.4 };
      for (let i = 0; i < 8; i += 1) {
        const ang = (Math.PI * 2 * i) / 8;
        stateObj.particles.push({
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

    case FX_EVENTS.THORN_STUN: {
      const isRepeat =
        Boolean(fxPayload.repeatPushback) ||
        (Number(fxPayload.hits) || 0) >= STAGE_CONFIG.STAGE_3.CACTUS_REPEAT_HIT_THRESHOLD;
      addPopup({
        key: 'cactus',
        x: prod.x,
        y: prod.y - 36,
        text: isRepeat ? '연속 가시! 크게 밀려남!' : '가시 찔림! 0.8s 경직!',
        tone: 'danger',
        life: 0.95,
        vy: -16,
      });
      stateObj.screenFlash = { color: 'rgba(209, 73, 73, 0.36)', alpha: 1, decay: 3.2 };
      stateObj.localShakeMs = Math.max(stateObj.localShakeMs || 0, 220);
      for (let i = 0; i < 14; i += 1) {
        const ang = (Math.PI * 2 * i) / 14;
        const speed = 28 + (i % 3) * 12;
        stateObj.particles.push({
          x: prod.x,
          y: prod.y - 12,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - 8,
          size: i % 3 === 0 ? 3 : 2,
          color: i % 3 === 0 ? '#FFF099' : i % 2 === 0 ? '#D14949' : '#78A346',
          life: 0.5,
        });
      }
      break;
    }

    case FX_EVENTS.WHIRLWIND_TELEPORT: {
      addPopup({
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
        stateObj.particles.push({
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
      addPopup({
        key: 'mirage',
        x,
        y: y - 36,
        text: '신기루 소멸…',
        tone: 'cyan',
        life: 1.05,
        vy: -14,
      });
      for (let i = 0; i < 18; i += 1) {
        stateObj.particles.push({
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
      addPopup({
        key: 'guilt_hit',
        x: prod.x,
        y: prod.y - 34,
        text: `+${STAGE_CONFIG.STAGE_4.GUILT_PER_HIT} 죄책감`,
        tone: 'violet',
        life: 0.9,
        vy: -16,
      });
      stateObj.screenFlash = { color: 'rgba(67, 43, 79, 0.48)', alpha: 1, decay: 2.8 };
      for (let i = 0; i < 12; i += 1) {
        const ang = (Math.PI * 2 * i) / 12;
        stateObj.particles.push({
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
      addPopup({
        key: 'guilt_kneel',
        x: prod.x,
        y: prod.y - 44,
        text: '방향키 연타로 회복!',
        tone: 'gold',
        life: 1.35,
        vy: -10,
      });
      stateObj.screenFlash = { color: 'rgba(18, 13, 20, 0.68)', alpha: 1, decay: 2.0 };
      break;
    }

    case FX_EVENTS.SELF_COLLAPSE: {
      const shakeMs = Number(
        fxPayload.screenShakeMs ??
          fxPayload.shakeMs ??
          STAGE_CONFIG.STAGE_4.SELF_COLLAPSE_SHAKE_MS ??
          650
      );
      stateObj.localShakeMs = Math.max(stateObj.localShakeMs || 0, shakeMs);
      stateObj.screenFlash = { color: 'rgba(67, 43, 79, 0.56)', alpha: 1, decay: 1.9 };
      for (let i = 0; i < 14; i += 1) {
        const ang = (Math.PI * 2 * i) / 14;
        stateObj.particles.push({
          x: prod.x + Math.cos(ang) * 8,
          y: prod.y - 4,
          vx: Math.cos(ang) * 32,
          vy: Math.sin(ang) * 14 - 8,
          size: i % 2 === 0 ? 3 : 2,
          color: i % 2 === 0 ? '#998F86' : '#432B4F',
          life: 0.65,
        });
      }
      break;
    }

    case FX_EVENTS.GATE_LIGHT_BURST:
    case FX_EVENTS.GRACE_PATH_CLEAVE: {
      stateObj.gateBurstSec = 3.2;
      stateObj.gateBurstPos = {
        x: fxPayload.topX ?? x,
        y: fxPayload.topY ?? y,
      };
      stateObj.screenFlash = { color: 'rgba(255, 240, 153, 0.58)', alpha: 1, decay: 1.5 };
      break;
    }

    case FX_EVENTS.FATHER_RESCUE: {
      stateObj.screenFlash = { color: 'rgba(255, 240, 153, 0.48)', alpha: 1, decay: 1.8 };
      for (let i = 0; i < 28; i += 1) {
        const ang = (Math.PI * 2 * i) / 28;
        stateObj.particles.push({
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
      stateObj.screenFlash = { color: 'rgba(255, 246, 227, 0.36)', alpha: 1, decay: 1.5 };
      break;
    }

    case FX_EVENTS.RESTORE_ROBE: {
      addPopup({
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
        stateObj.particles.push({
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

export function renderZones(ctx, stageId, mapData, camX, camY, nowMs) {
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
      ctx.fillStyle = isSand ? '#FFF099' : '#A8E0E8';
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

export function renderVisionCone(ctx, sx, sy, ent, prodigalHidden, nowMs) {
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

export function renderTimedGateBar(ctx, sx, sy, timerRatio, nowMs) {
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

export function renderGracePathBeam(ctx, particles, gracePath, camX, camY, dt, nowMs) {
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
    particles.push({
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

export function renderSteppedDawnBands(
  ctx,
  stateObj,
  dawnWaveProgress,
  embraceWorldX,
  embraceWorldY,
  camX,
  camY,
  dt
) {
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
      ctx.fillStyle = `rgba(242, 141, 133, ${(0.64 * fadeOut).toFixed(2)})`;
    } else if (distBelowCrest < 12) {
      ctx.fillStyle = `rgba(255, 240, 153, ${(0.54 * fadeOut).toFixed(2)})`;
    } else if (distBelowCrest < 36) {
      ctx.fillStyle = `rgba(247, 200, 68, ${(0.34 * fadeOut).toFixed(2)})`;
    } else {
      ctx.fillStyle = `rgba(255, 246, 227, ${(0.22 * fadeOut).toFixed(2)})`;
    }
    ctx.fillRect(0, py, GAME_WIDTH, 4);
  }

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

  stateObj.dawnMoteAccumSec += dt;
  if (stateObj.dawnMoteAccumSec >= 0.06 && u < 0.96) {
    stateObj.dawnMoteAccumSec = 0;
    stateObj.particles.push({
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

export function renderStageEntityAuras(ctx, ent, sx, sy, stage, phase, pulseWave, nowMs, idx = 0) {
  if (stage.startsWith('STAGE_1') && phase === 'PLAYING') {
    const isOpenedChest = ent.type === 'luxury_chest' && ent.state === 'opened';
    if (STAGE1_GOLDEN_BAITS.has(ent.type) && !isOpenedChest) {
      const isWide = ent.type === 'wine_table' || ent.type === 'feast_cart';
      const rx = isWide ? 18 : 13;
      const ry = isWide ? 10 : 8;
      const cx = Math.round(sx);
      const cy = Math.round(sy - 5);

      ctx.save();
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx + 6);
      grad.addColorStop(0, `rgba(255, 240, 153, ${(0.34 + pulseWave * 0.2).toFixed(2)})`);
      grad.addColorStop(0.6, `rgba(247, 200, 68, ${(0.2 + pulseWave * 0.14).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(247, 200, 68, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2, rx + 5, ry + 4, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = pulseWave > 0.45 ? '#FFF099' : '#F7C844';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2, rx + pulseWave * 1.5, ry + pulseWave * 0.8, 0, 0, Math.PI * 2);
      ctx.stroke();

      // 3 orbiting 2x2 pixel glints (deterministic phase, zero allocation)
      const phaseSeed = idx * 1.37;
      for (let g = 0; g < 3; g += 1) {
        const ang = nowMs * 0.0042 + phaseSeed + (Math.PI * 2 * g) / 3;
        const gx = Math.round(cx + Math.cos(ang) * (rx + 2));
        const gy = Math.round(cy - 2 + Math.sin(ang) * (ry + 1));
        ctx.fillStyle = g === 0 ? '#FFF6E3' : '#FFF099';
        ctx.fillRect(gx - 1, gy - 1, 2, 2);
      }
      ctx.restore();
    } else if (STAGE1_LEECHES.has(ent.type)) {
      ctx.save();
      ctx.fillStyle = `rgba(209, 73, 73, ${(0.14 + pulseWave * 0.1).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(Math.round(sx), Math.round(sy - 3), 12 + pulseWave * 1.5, 7 + pulseWave * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pulseWave > 0.5 ? '#D14949' : '#F7C844';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.restore();
    }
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

  if (ent.type === 'guilt_echo' && !String(ent.state || '').endsWith('dissolve')) {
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
}

export function updateAndDrawStageAtmosphere(
  ctx,
  stateObj,
  { stage, phase, stats, smoothProd, camX, camY, shockwaves, climaxBeat, dt, nowMs }
) {
  const prodSx = Math.round(smoothProd.x - camX);
  const prodSy = Math.round(smoothProd.y - camY);

  if (stage.startsWith('STAGE_1')) {
    if (phase === 'PLAYING' && ((stats.speedMul || 1) > 1.05 || (stats.addictionStacks || 0) > 0)) {
      stateObj.luxurySparkAccumSec += dt;
      if (stateObj.luxurySparkAccumSec >= 0.07) {
        stateObj.luxurySparkAccumSec = 0;
        stateObj.particles.push({
          x: smoothProd.x + (Math.random() - 0.5) * 10,
          y: smoothProd.y - 8 + (Math.random() - 0.5) * 8,
          vx: (Math.random() - 0.5) * 14,
          vy: -14 - Math.random() * 12,
          size: Math.random() > 0.4 ? 2 : 3,
          color: Math.random() > 0.45 ? '#FFF099' : '#F7C844',
          life: 0.36,
        });
      }
    }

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
    stateObj.sweatAccumSec += dt;
    const interval = (stats.hunger ?? 100) < 30 ? 0.22 : 0.44;
    if (stateObj.sweatAccumSec >= interval) {
      stateObj.sweatAccumSec = 0;
      const side = Math.random() > 0.5 ? 8 : -9;
      stateObj.particles.push({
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
    for (const s of stateObj.windStreaks) {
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

    if (stats.windWarnDir) {
      if (Math.floor(nowMs / 140) % 2 === 0) {
        ctx.strokeStyle = '#F7C844';
        ctx.lineWidth = 3;
        ctx.strokeRect(1.5, 1.5, GAME_WIDTH - 3, GAME_HEIGHT - 3);
      }
      const nextWind = WIND_VECTORS_8.find((w) => w.id === stats.windWarnDir);
      if (nextWind) {
        const bx = GAME_WIDTH - 24;
        const by = 22;
        const angle = Math.atan2(nextWind.dy, nextWind.dx);
        ctx.save();
        ctx.fillStyle = 'rgba(18, 13, 20, 0.85)';
        ctx.beginPath();
        ctx.arc(bx, by, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = Math.floor(nowMs / 140) % 2 === 0 ? '#FFF099' : '#F7C844';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.translate(bx, by);
        ctx.rotate(angle);
        ctx.fillStyle = '#FFF099';
        ctx.fillRect(-6, -1.5, 8, 3);
        ctx.fillRect(1, -4, 2, 8);
        ctx.fillRect(3, -2.5, 2, 5);
        ctx.fillRect(5, -1, 2, 2);
        ctx.restore();
      }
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
    } else if (phase === 'SELF_COLLAPSE' || phase === 'ENCIRCLEMENT_STUN') {
      const grad = ctx.createRadialGradient(prodSx, prodSy - 12, 18, prodSx, prodSy - 12, 155);
      grad.addColorStop(0, 'rgba(18, 13, 20, 0.10)');
      grad.addColorStop(0.58, 'rgba(67, 43, 79, 0.58)');
      grad.addColorStop(1, 'rgba(18, 13, 20, 0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    }

    if (stateObj.gateBurstSec > 0) {
      stateObj.gateBurstSec = Math.max(0, stateObj.gateBurstSec - dt);
      const gx = Math.round(stateObj.gateBurstPos.x - camX);
      const gy = Math.round(stateObj.gateBurstPos.y - camY);
      const alpha = Math.min(0.42, stateObj.gateBurstSec * 0.18);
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

  if (stateObj.screenFlash) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, stateObj.screenFlash.alpha);
    ctx.fillStyle = stateObj.screenFlash.color;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    ctx.restore();
    stateObj.screenFlash.alpha -= stateObj.screenFlash.decay * dt;
    if (stateObj.screenFlash.alpha <= 0) stateObj.screenFlash = null;
  }
}

export function updateParticlesAndProjectPopups(
  ctx,
  stateObj,
  camX,
  camY,
  dt,
  alertBadgePositions = [],
  timedGateBars = []
) {
  for (let i = stateObj.particles.length - 1; i >= 0; i -= 1) {
    const p = stateObj.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) {
      stateObj.particles.splice(i, 1);
      continue;
    }
    ctx.fillStyle = p.color;
    ctx.fillRect(Math.round(p.x - camX), Math.round(p.y - camY), p.size, p.size);
  }

  const projected = [];
  const occupied = [];

  for (const ab of alertBadgePositions) {
    occupied.push({ x: ab.sx, y: ab.sy - 4, w: 22, h: 20 });
  }
  for (const tb of timedGateBars) {
    occupied.push({ x: tb.sx, y: tb.sy - 32, w: 34, h: 12 });
  }

  for (let i = stateObj.popups.length - 1; i >= 0; i -= 1) {
    const pop = stateObj.popups[i];
    pop.y += pop.vy * dt;
    pop.life -= dt;
    if (pop.life <= 0) {
      stateObj.popups.splice(i, 1);
      continue;
    }

    const estW = Math.max(54, pop.text.length * 8 + 14);
    const estH = 18;
    let sx = Math.max(estW * 0.5 + 6, Math.min(GAME_WIDTH - estW * 0.5 - 6, pop.x - camX));
    let sy = Math.max(estH * 0.5 + 6, Math.min(GAME_HEIGHT - estH * 0.5 - 6, pop.y - camY));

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

  stateObj.activePopups = projected;
}
