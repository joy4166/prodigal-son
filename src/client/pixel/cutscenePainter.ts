import { CUTSCENES } from '../../shared/cutscenes';
import type { CutsceneId } from '../../shared/types';
import { PALETTE } from './palette';
import { drawPixelSprite, SPRITES } from './sprites';

export const CUTSCENE_SCENE_TAGS = new Set<string>(
  Object.entries(CUTSCENES).flatMap(([id, def]) =>
    def.panels.map((panel) => `${id}:${panel.sceneTag}`),
  ),
);

function drawDitheredSky(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  topHex: string,
  midHex: string,
  botHex: string,
): void {
  ctx.fillStyle = topHex;
  ctx.fillRect(0, 0, w, Math.floor(h * 0.42));
  ctx.fillStyle = midHex;
  ctx.fillRect(0, Math.floor(h * 0.42), w, Math.floor(h * 0.34));
  ctx.fillStyle = botHex;
  ctx.fillRect(0, Math.floor(h * 0.76), w, h - Math.floor(h * 0.76));

  // Pixel dithering seam for Sanabi/NDS retro mood
  ctx.fillStyle = midHex;
  for (let x = 0; x < w; x += 4) {
    ctx.fillRect(x, Math.floor(h * 0.42) - 2, 2, 2);
  }
}

function drawHousePixelArt(ctx: CanvasRenderingContext2D, x: number, y: number, lit: boolean): void {
  ctx.fillStyle = PALETTE.t;
  ctx.fillRect(x, y + 18, 72, 42);
  ctx.fillStyle = PALETTE.r;
  for (let i = 0; i < 18; i += 2) {
    ctx.fillRect(x - 6 + i, y + i, 84 - i * 2, 2);
  }
  ctx.fillStyle = PALETTE.D;
  ctx.fillRect(x + 28, y + 34, 16, 26);
  ctx.fillStyle = lit ? PALETTE.Y : PALETTE.E;
  ctx.fillRect(x + 8, y + 28, 12, 12);
  ctx.fillRect(x + 52, y + 28, 12, 12);
}

export function renderCutsceneIllustration(
  ctx: CanvasRenderingContext2D,
  cutsceneId: CutsceneId,
  cutIndex: number,
  tick: number,
): void {
  ctx.imageSmoothingEnabled = false;
  const w = 320;
  const h = 220;
  const def = CUTSCENES[cutsceneId];
  const panel = def.panels[Math.min(cutIndex, def.panels.length - 1)];
  const bob = tick % 20 < 10 ? 0 : -2;

  switch (panel.sceneTag) {
    case 'farm_brother': {
      drawDitheredSky(ctx, w, h, '#38BDF8', '#7DD3FC', '#15803D');
      ctx.fillStyle = PALETTE.Y;
      ctx.fillRect(256, 22, 24, 24);
      drawHousePixelArt(ctx, 28, 96, true);
      // Elder brother working in field
      drawPixelSprite(ctx, SPRITES.obstacles.debtor.default, 204, 134, 3);
      drawPixelSprite(ctx, SPRITES.playerWalk, 126, 138 + bob, 3);
      break;
    }
    case 'ask_inheritance': {
      drawDitheredSky(ctx, w, h, '#92400E', '#B45309', '#5C3A21');
      drawPixelSprite(ctx, SPRITES.fatherRun, 88, 108, 4);
      drawPixelSprite(ctx, SPRITES.playerWalk, 180, 114 + bob, 4);
      drawPixelSprite(ctx, SPRITES.fx.coin, 146, 132, 3);
      break;
    }
    case 'leave_for_city': {
      drawDitheredSky(ctx, w, h, '#1E1B4B', '#581C87', '#312E81');
      // Neon towers in distance
      ctx.fillStyle = PALETTE.M;
      ctx.fillRect(200, 54, 34, 110);
      ctx.fillStyle = PALETTE.C;
      ctx.fillRect(244, 36, 40, 128);
      ctx.fillStyle = PALETTE.Y;
      ctx.fillRect(212, 66, 8, 8);
      ctx.fillRect(256, 52, 8, 8);
      drawPixelSprite(ctx, SPRITES.playerWalk, 84, 126 + bob, 4);
      drawPixelSprite(ctx, SPRITES.fx.coin, 136, 138, 2);
      break;
    }
    case 'friends_turn_away': {
      drawDitheredSky(ctx, w, h, '#0F172A', '#1E293B', '#334155');
      drawPixelSprite(ctx, SPRITES.playerFall, 136, 128, 4);
      drawPixelSprite(ctx, SPRITES.obstacles.fake_friend.alt ?? SPRITES.obstacles.fake_friend.default, 48, 120, 3);
      drawPixelSprite(ctx, SPRITES.obstacles.dancer.alt ?? SPRITES.obstacles.dancer.default, 232, 120, 3);
      break;
    }
    case 'enter_pig_pen': {
      drawDitheredSky(ctx, w, h, '#1E293B', '#3B2313', '#5C3A21');
      drawPixelSprite(ctx, SPRITES.obstacles.pig.default, 76, 136, 3);
      drawPixelSprite(ctx, SPRITES.obstacles.pig.default, 204, 136, 3);
      drawPixelSprite(ctx, SPRITES.playerWalk, 136, 124, 3);
      break;
    }
    case 'slump_in_mud': {
      drawDitheredSky(ctx, w, h, '#0F172A', '#3B2313', '#332014');
      drawPixelSprite(ctx, SPRITES.playerFall, 128, 126, 4);
      drawPixelSprite(ctx, SPRITES.carobPod, 184, 152, 2);
      break;
    }
    case 'remember_home_table': {
      drawDitheredSky(ctx, w, h, '#0F172A', '#1E293B', '#3B2313');
      // Thought bubble showing warm feast
      ctx.fillStyle = PALETTE.W;
      ctx.fillRect(72, 24, 176, 98);
      ctx.strokeStyle = PALETTE.K;
      ctx.strokeRect(72, 24, 176, 98);
      drawPixelSprite(ctx, SPRITES.obstacles.feast.default, 128, 46, 4);
      drawPixelSprite(ctx, SPRITES.playerWalk, 48, 146, 3);
      break;
    }
    case 'resolve_to_return': {
      drawDitheredSky(ctx, w, h, '#1E3A8A', '#F59E0B', '#92400E');
      ctx.fillStyle = PALETTE.Y;
      ctx.fillRect(238, 72, 30, 30);
      drawPixelSprite(ctx, SPRITES.playerWalk, 92, 122 + bob, 4);
      break;
    }
    case 'glimpse_of_home': {
      drawDitheredSky(ctx, w, h, '#38BDF8', '#FDBA74', '#15803D');
      drawHousePixelArt(ctx, 198, 92, true);
      drawPixelSprite(ctx, SPRITES.playerWalk, 62, 138, 3);
      break;
    }
    case 'hesitate_at_road': {
      drawDitheredSky(ctx, w, h, '#334155', '#64748B', '#3B2313');
      drawPixelSprite(ctx, SPRITES.playerJitter, 132, 122 + bob, 4);
      drawPixelSprite(ctx, SPRITES.fx.sweat, 114, 108, 2);
      drawPixelSprite(ctx, SPRITES.obstacles.shame_shadow.default, 214, 122, 3);
      break;
    }
    case 'robe_and_ring': {
      drawDitheredSky(ctx, w, h, '#7C2D12', '#EA580C', '#B45309');
      drawPixelSprite(ctx, SPRITES.fatherRun, 92, 110, 4);
      drawPixelSprite(ctx, SPRITES.playerWalk, 176, 118, 4);
      drawPixelSprite(ctx, SPRITES.obstacles.luxury.default, 146, 86 + bob, 2);
      break;
    }
    case 'elder_angry_outside': {
      drawDitheredSky(ctx, w, h, '#0F172A', '#334155', '#15803D');
      drawHousePixelArt(ctx, 210, 92, true);
      drawPixelSprite(ctx, SPRITES.obstacles.debtor.default, 76, 122, 4);
      drawPixelSprite(ctx, SPRITES.fx.clash, 122, 104 + bob, 2);
      break;
    }
    case 'father_walks_out': {
      drawDitheredSky(ctx, w, h, '#1E293B', '#475569', '#15803D');
      drawHousePixelArt(ctx, 214, 92, true);
      drawPixelSprite(ctx, SPRITES.fatherRun, 144, 120 + bob, 4);
      drawPixelSprite(ctx, SPRITES.obstacles.debtor.default, 62, 124, 4);
      break;
    }
    case 'father_persuades_elder': {
      drawDitheredSky(ctx, w, h, '#9A3412', '#FB923C', '#15803D');
      drawPixelSprite(ctx, SPRITES.obstacles.debtor.default, 96, 114, 4);
      drawPixelSprite(ctx, SPRITES.fatherRun, 152, 112, 4);
      drawPixelSprite(ctx, SPRITES.fx.heart, 148, 86 + bob, 2);
      break;
    }
    case 'final_message':
    default: {
      drawDitheredSky(ctx, w, h, '#F59E0B', '#FDE68A', '#15803D');
      drawHousePixelArt(ctx, 124, 88, true);
      drawPixelSprite(ctx, SPRITES.obstacles.debtor.default, 74, 134, 3);
      drawPixelSprite(ctx, SPRITES.fatherRun, 140, 128, 3);
      drawPixelSprite(ctx, SPRITES.playerWalk, 204, 134, 3);
      break;
    }
  }
}
