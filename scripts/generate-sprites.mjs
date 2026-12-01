// scripts/generate-sprites.mjs
// Procedural NDS Gen 4/5 (HGSS/BW) Pixel Art, 28-Sprite Suite & Bespoke Title Logo Generator for 「Way Back Home (돌아온 탕자: 함께 집으로)」
// Pure Node.js ESM using pngjs — strictly adheres to docs/ART_BIBLE.md v2.1 & docs/MASTER_PLAN.md v2.1.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const OUT_SPRITES = path.join(ROOT_DIR, 'public', 'assets', 'sprites');
const OUT_UI = path.join(ROOT_DIR, 'public', 'assets', 'ui');
const OUT_PREVIEW = path.join(ROOT_DIR, 'public', 'assets', 'preview');

// ============================================================================
// 1. Unified 32-Color Warm Palette (docs/ART_BIBLE.md v2.1 §2 exact order)
// ============================================================================
export const PALETTE_LIST = Object.freeze([
  // R1: Ink & Warm Outline
  '#4E393B', '#332429', '#1E1619', '#120D14',
  // R2: Linen & Skin
  '#FFF6E3', '#F5DEC0', '#DFA882', '#B57453',
  // R3: Ochre, Sand & Mud
  '#F2D28B', '#D9A85B', '#A6723F', '#6E472B',
  // R4: Royal Gold & Grace
  '#FFF099', '#F7C844', '#D48E24', '#8F5319',
  // R5: Crimson & Silk
  '#F28D85', '#D14949', '#962934', '#5C1926',
  // R6: Olive & Carob
  '#B8D474', '#78A346', '#466E36', '#2A4528',
  // R7: Mirage & Indigo
  '#A8E0E8', '#5BA3C2', '#36638A', '#223854',
  // R8: Stone, Rag & Violet
  '#CFC7BE', '#998F86', '#695E63', '#432B4F',
]);

const PALETTE_SET = new Set(PALETTE_LIST);

const C = Object.freeze({
  BARK: '#4E393B', ESPRESSO: '#332429', INK: '#1E1619', ABYSS: '#120D14',
  CREAM: '#FFF6E3', SKIN_HI: '#F5DEC0', SKIN_MID: '#DFA882', SKIN_SH: '#B57453',
  SAND: '#F2D28B', OCHRE: '#D9A85B', WOOD: '#A6723F', MUD: '#6E472B',
  GOLD_HI: '#FFF099', GOLD: '#F7C844', GOLD_SH: '#D48E24', BRONZE: '#8F5319',
  ROSE: '#F28D85', CRIMSON: '#D14949', WINE: '#962934', MULBERRY: '#5C1926',
  SPROUT: '#B8D474', OLIVE: '#78A346', CYPRESS: '#466E36', FOLIAGE: '#2A4528',
  CYAN: '#A8E0E8', AZURE: '#5BA3C2', INDIGO: '#36638A', NIGHT: '#223854',
  STONE_HI: '#CFC7BE', RAG: '#998F86', COBBLE: '#695E63', VIOLET: '#432B4F',
});

function hexToRgb(hex) {
  const clean = hex.slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

const RGB_CACHE = new Map(PALETTE_LIST.map((h) => [h, hexToRgb(h)]));

function getSelOutColor(neighborHex, isLitEdge) {
  if (!neighborHex) return C.INK;
  if ([C.CRIMSON, C.ROSE, C.WINE, C.MULBERRY].includes(neighborHex)) {
    return isLitEdge ? C.MULBERRY : C.INK;
  }
  if ([C.GOLD_HI, C.GOLD, C.GOLD_SH, C.BRONZE, C.SAND, C.OCHRE, C.WOOD].includes(neighborHex)) {
    return isLitEdge ? C.MUD : C.ESPRESSO;
  }
  if ([C.SPROUT, C.OLIVE, C.CYPRESS, C.FOLIAGE].includes(neighborHex)) {
    return isLitEdge ? C.FOLIAGE : C.INK;
  }
  if ([C.CYAN, C.AZURE, C.INDIGO, C.NIGHT].includes(neighborHex)) {
    return isLitEdge ? C.NIGHT : C.INK;
  }
  if ([C.VIOLET].includes(neighborHex)) {
    return isLitEdge ? C.VIOLET : C.INK;
  }
  return isLitEdge ? C.BARK : C.INK;
}

// ============================================================================
// 2. Indexed Pixel Canvas (strictly enforces 32-color palette on all game assets)
// ============================================================================
class PixelCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.grid = new Array(width * height).fill(null);
  }

  inBounds(x, y) {
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  set(x, y, hex) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (!this.inBounds(ix, iy)) return;
    if (hex === null) {
      this.grid[iy * this.width + ix] = null;
      return;
    }
    if (!PALETTE_SET.has(hex)) {
      throw new Error(`Illegal off-palette color ${hex} at (${ix},${iy})`);
    }
    this.grid[iy * this.width + ix] = hex;
  }

  get(x, y) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (!this.inBounds(ix, iy)) return null;
    return this.grid[iy * this.width + ix];
  }

  hline(x1, x2, y, hex) {
    const a = Math.min(x1, x2);
    const b = Math.max(x1, x2);
    for (let x = a; x <= b; x += 1) this.set(x, y, hex);
  }

  vline(x, y1, y2, hex) {
    const a = Math.min(y1, y2);
    const b = Math.max(y1, y2);
    for (let y = a; y <= b; y += 1) this.set(x, y, hex);
  }

  rect(x, y, w, h, hex) {
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        this.set(x + dx, y + dy, hex);
      }
    }
  }

  oval(cx, cy, rx, ry, hex) {
    const x0 = Math.floor(cx - rx - 1);
    const x1 = Math.ceil(cx + rx + 1);
    const y0 = Math.floor(cy - ry - 1);
    const y1 = Math.ceil(cy + ry + 1);
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1.0) {
          this.set(x, y, hex);
        }
      }
    }
  }

  stamp(ox, oy, rows, map, flipX = false) {
    for (let r = 0; r < rows.length; r += 1) {
      const line = rows[r];
      for (let c = 0; c < line.length; c += 1) {
        const ch = line[flipX ? line.length - 1 - c : c];
        if (ch === '.' || ch === ' ') continue;
        const col = map[ch];
        if (col !== undefined) {
          this.set(ox + c, oy + r, col);
        }
      }
    }
  }

  blit(src, dx, dy) {
    for (let y = 0; y < src.height; y += 1) {
      for (let x = 0; x < src.width; x += 1) {
        const c = src.get(x, y);
        if (c !== null) this.set(dx + x, dy + y, c);
      }
    }
  }

  applyWarmSelOut(minY = 0, maxY = this.height - 1) {
    const snapshot = [...this.grid];
    const getSnap = (x, y) => (this.inBounds(x, y) ? snapshot[y * this.width + x] : null);
    const centerY = (minY + maxY) * 0.5;
    const centerX = this.width * 0.5;

    for (let y = minY; y <= maxY; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        if (getSnap(x, y) !== null) continue;
        const nUp = getSnap(x, y - 1);
        const nDown = getSnap(x, y + 1);
        const nLeft = getSnap(x - 1, y);
        const nRight = getSnap(x + 1, y);
        const neighbor = nDown || nRight || nUp || nLeft;
        if (!neighbor) continue;
        const isLitEdge = y < centerY && x <= centerX + 2;
        this.set(x, y, getSelOutColor(neighbor, isLitEdge));
      }
    }
  }

  toPNG() {
    const png = new PNG({ width: this.width, height: this.height });
    for (let i = 0; i < this.grid.length; i += 1) {
      const hex = this.grid[i];
      const idx = i * 4;
      if (hex === null) {
        png.data[idx] = 0;
        png.data[idx + 1] = 0;
        png.data[idx + 2] = 0;
        png.data[idx + 3] = 0;
      } else {
        const [r, g, b] = RGB_CACHE.get(hex);
        png.data[idx] = r;
        png.data[idx + 1] = g;
        png.data[idx + 2] = b;
        png.data[idx + 3] = 255;
      }
    }
    return png;
  }

  save(filePath) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, PNG.sync.write(this.toPNG()));
  }
}

// ============================================================================
// 3. NDS Gen 4/5 4-Direction Character Sheet Builder (24x32 frames, 3x4 or 3x5)
// ============================================================================

function drawGroundShadow(fc, cx = 12, cy = 28, rx = 5.5) {
  for (let x = Math.ceil(cx - rx); x <= Math.floor(cx + rx); x += 1) {
    const dist = Math.abs(x - cx);
    fc.set(x, cy, dist > rx - 1.4 ? C.BARK : C.ESPRESSO);
    if (dist <= rx - 1.8 && cy + 1 < fc.height) {
      fc.set(x, cy + 1, C.ESPRESSO);
    }
  }
}

function buildHumanoidSheet(spec) {
  const totalRows = spec.extraWaveRow || spec.extraKneelRow ? 5 : 4;
  const sheet = new PixelCanvas(72, totalRows * 32);
  const dirs = ['down', 'left', 'right', 'up'];

  for (let row = 0; row < 4; row += 1) {
    const dir = dirs[row];
    for (let col = 0; col < 3; col += 1) {
      const fc = new PixelCanvas(24, 32);
      const isWalk = col > 0;
      const stride = col === 1 ? -1 : col === 2 ? 1 : 0;
      const bob = isWalk ? -1 : 0; // Mandatory 1px vertical walk bob
      const slump = spec.slump || 0;
      const headY = 5 + bob + slump;
      const torsoY = 16 + bob + slump;

      if (spec.backProp) spec.backProp(fc, dir, col, headY, torsoY, stride);
      drawFeet(fc, spec, dir, col, stride);
      drawTorsoAndArms(fc, spec, dir, col, torsoY, stride);
      drawHeadAndHair(fc, spec, dir, col, headY);
      fc.applyWarmSelOut(0, 29);
      drawGroundShadow(fc, 12, 28, spec.wideShadow ? 6.2 : 5.2);
      drawFeetForeground(fc, spec, dir, col, stride);
      drawForegroundDetails(fc, spec, dir, col, headY, torsoY, stride);

      sheet.blit(fc, col * 24, row * 32);
    }
  }

  // Row 4: Father's Stage 2-2 Heart-Tugging Mirage Wave Animation (`wave`: frames [0, 1, 2, 1])!
  // High overhead waving hand (y = 2..9) sweeping 4px left-to-right + open welcoming other arm!
  if (spec.extraWaveRow) {
    for (let col = 0; col < 3; col += 1) {
      const fc = new PixelCanvas(24, 32);
      const bob = col === 1 ? -1 : 0;
      const headY = 6 + bob;
      const torsoY = 17 + bob;

      // Grounded bare feet & ankles
      fc.rect(8, 25, 3, 3, C.SKIN_MID);
      fc.rect(13, 25, 3, 3, C.SKIN_MID);

      // Flowing crimson & ivory robe
      for (let y = torsoY; y <= 25; y += 1) {
        const hw = y - torsoY >= 5 ? 6 : 5;
        fc.hline(12 - hw, 11 + hw, y, y < torsoY + 5 ? C.CRIMSON : C.WINE);
        fc.hline(10, 13, y, y < torsoY + 5 ? C.CREAM : C.SKIN_HI);
      }

      // Left arm (screen-right) extended outward in an open welcoming gesture!
      fc.rect(17, torsoY, 3, 3, C.CRIMSON);
      fc.rect(19, torsoY - 1, 2, 2, C.SKIN_HI);

      // Right arm (screen-left) raised HIGH ABOVE HEAD/SHOULDER sweeping 4px across col 0 -> 1 -> 2!
      const palmX = col === 0 ? 1 : col === 1 ? 3 : 5;
      const palmY = col === 1 ? 2 : 3;
      // Wide billowing crimson & cream sleeve connecting shoulder (6, torsoY) up to raised wrist
      for (let t = 0; t <= 8; t += 1) {
        const sx = Math.round(6 + ((palmX + 1 - 6) * t) / 8);
        const sy = Math.round((torsoY + 1) + ((palmY + 3 - (torsoY + 1)) * t) / 8);
        fc.rect(sx, sy, 3, 2, t < 5 ? C.CRIMSON : C.ROSE);
        if (t >= 5) fc.set(sx + 2, sy + 1, C.CREAM);
      }
      // Prominent 3x3 waving open hand high at y = 2..5!
      fc.rect(palmX, palmY, 3, 3, C.SKIN_HI);
      fc.hline(palmX, palmX + 2, palmY + 2, C.SKIN_MID);

      drawHeadAndHair(fc, spec, 'down', col, headY);
      fc.applyWarmSelOut(0, 29);
      drawGroundShadow(fc, 12, 28, 6.2);
      fc.hline(8, 10, 27, C.SKIN_MID);
      fc.hline(13, 15, 27, C.SKIN_MID);
      drawForegroundDetails(fc, spec, 'down', col, headY, torsoY, 0);

      sheet.blit(fc, col * 24, 4 * 32);
    }
  }

  // Row 4: Prodigal Ragged's Stage 4-2 Self-Collapse Kneel Pose (`kneel`: frames [1, 2], idleFrame: 0, fps: 4)
  // col 0 = dropping onto one knee; col 1-2 = fallen on both knees, hands braced in dirt, trembling head bowed
  if (spec.extraKneelRow) {
    for (let col = 0; col < 3; col += 1) {
      const fc = new PixelCanvas(24, 32);
      const headY = col === 0 ? 8 : col === 1 ? 9 : 10;
      const torsoY = col === 0 ? 17 : col === 1 ? 18 : 19;
      const trembleX = col === 2 ? 1 : 0;

      // Grounded bent knees & muddy bare feet splayed behind in dirt
      if (col === 0) {
        // One knee planted at y=25..27, other foot tucked back
        fc.rect(7, 25, 4, 3, C.COBBLE);
        fc.hline(7, 10, 27, C.MUD);
        fc.rect(13, 24, 4, 3, C.RAG);
        fc.rect(14, 26, 3, 2, C.MUD);
      } else {
        // Both knees on ground, muddy calves/feet splayed left & right
        fc.rect(6, 25, 4, 3, C.COBBLE);
        fc.hline(5, 8, 27, C.MUD);
        fc.rect(14, 25, 4, 3, C.COBBLE);
        fc.hline(15, 18, 27, C.MUD);
      }

      // Slumped ragged tunic torso
      for (let y = torsoY; y <= 25; y += 1) {
        const hw = y - torsoY >= 4 ? 5 : 4;
        for (let x = 12 - hw + trembleX; x <= 11 + hw + trembleX; x += 1) {
          const isLeft = x <= 10 + trembleX;
          const isRight = x >= 14 + trembleX;
          const patch = (y === torsoY + 3 && x === 13) || (y === 25 && (x === 9 || x === 14));
          fc.set(
            x,
            y,
            patch ? C.MUD : isLeft ? spec.tunicHi : isRight ? spec.tunicShade : spec.tunicMid
          );
        }
      }

      // Braced/hanging gaunt arms reaching toward ground
      if (col === 0) {
        fc.rect(6, torsoY + 1, 2, 5, spec.sleeveHi);
        fc.rect(6, torsoY + 6, 2, 2, C.SKIN_MID);
        fc.rect(16, torsoY + 1, 2, 5, spec.sleeveShade);
        fc.rect(16, torsoY + 6, 2, 2, C.SKIN_SH);
      } else {
        // Hands pressed down into the dust at y=26..27
        fc.rect(6 + trembleX, torsoY + 2, 2, 4, spec.sleeveHi);
        fc.rect(6 + trembleX, 26, 3, 2, C.SKIN_MID);
        fc.rect(16 + trembleX, torsoY + 2, 2, 4, spec.sleeveShade);
        fc.rect(15 + trembleX, 26, 3, 2, C.SKIN_SH);
      }

      drawHeadAndHair(fc, spec, 'down', col, headY);
      fc.applyWarmSelOut(0, 29);
      drawGroundShadow(fc, 12, 28, 6.0);
      if (col === 0) {
        fc.hline(7, 10, 27, C.MUD);
        fc.hline(14, 16, 27, C.SKIN_SH);
      } else {
        fc.hline(6 + trembleX, 8 + trembleX, 27, C.SKIN_MID);
        fc.hline(15 + trembleX, 17 + trembleX, 27, C.SKIN_SH);
      }
      drawForegroundDetails(fc, spec, 'down', col, headY, torsoY, 0);

      sheet.blit(fc, col * 24, 4 * 32);
    }
  }

  return sheet;
}

function drawFeet(fc, spec, dir, col, stride) {
  const footStyle = spec.feet || 'boots';
  if (footStyle === 'gown' || footStyle === 'dancer_skirt') {
    const sway = stride;
    for (let y = 24; y <= 27; y += 1) {
      const halfW = y >= 26 ? 6 : 5;
      const trimCol = footStyle === 'dancer_skirt' ? (y === 26 ? C.AZURE : C.GOLD) : C.GOLD;
      fc.hline(12 - halfW + sway, 11 + halfW + sway, y, y >= 26 ? trimCol : spec.robeShade);
    }
    return;
  }

  if (footStyle === 'bare_father') {
    if (col === 0) {
      fc.rect(8, 25, 3, 3, C.SKIN_MID);
      fc.rect(13, 25, 3, 3, C.SKIN_MID);
    } else if (dir === 'down' || dir === 'up') {
      const leftFootY = stride < 0 ? 25 : 23;
      const rightFootY = stride > 0 ? 25 : 23;
      fc.rect(8, 21, 3, leftFootY - 21 + 3, C.SKIN_SH);
      fc.rect(7, leftFootY, 4, 3, C.SKIN_MID);
      fc.hline(7, 9, leftFootY, C.SKIN_HI);

      fc.rect(13, 21, 3, rightFootY - 21 + 3, C.SKIN_SH);
      fc.rect(13, rightFootY, 4, 3, C.SKIN_MID);
      fc.hline(13, 15, rightFootY, C.SKIN_HI);
    } else {
      const dirSign = dir === 'left' ? -1 : 1;
      const frontX = 11 + dirSign * (stride < 0 ? 3 : -2);
      const backX = 11 - dirSign * (stride < 0 ? 3 : -2);
      fc.rect(Math.min(11, frontX), 21, 3, 4, C.SKIN_SH);
      fc.rect(frontX - 1, 24, 4, 3, C.SKIN_MID);
      fc.rect(Math.min(11, backX), 21, 3, 3, C.SKIN_SH);
      fc.rect(backX - 1, 23, 4, 3, C.SKIN_SH);
    }
    return;
  }

  const mainCol =
    footStyle === 'bare_muddy' ? C.SKIN_MID :
    footStyle === 'sandals' ? C.OCHRE : C.WOOD;
  const shadeCol =
    footStyle === 'bare_muddy' ? C.MUD :
    footStyle === 'sandals' ? C.WOOD : C.MUD;

  if (col === 0) {
    if (dir === 'down' || dir === 'up') {
      fc.rect(8, 25, 3, 3, mainCol);
      fc.rect(13, 25, 3, 3, shadeCol);
    } else {
      fc.rect(10, 25, 4, 3, mainCol);
    }
  } else if (dir === 'down' || dir === 'up') {
    const ly = stride < 0 ? 26 : 24;
    const ry = stride > 0 ? 26 : 24;
    fc.rect(8, 23, 3, ly - 21, stride < 0 ? mainCol : shadeCol);
    fc.rect(13, 23, 3, ry - 21, stride > 0 ? mainCol : shadeCol);
  } else {
    const fSign = dir === 'left' ? -1 : 1;
    if (col === 1) {
      const frontX = fSign < 0 ? 7 : 14;
      const backX = fSign < 0 ? 14 : 7;
      fc.rect(frontX, 24, 3, 3, mainCol);
      fc.set(frontX + (fSign < 0 ? -1 : 3), 26, mainCol);
      fc.rect(backX, 23, 3, 3, shadeCol);
    } else {
      const nearBackX = fSign < 0 ? 12 : 9;
      const farFrontX = fSign < 0 ? 9 : 12;
      fc.rect(farFrontX, 23, 3, 3, shadeCol);
      fc.rect(nearBackX, 24, 3, 4, mainCol);
    }
  }
}

function drawFeetForeground(fc, spec, dir, col, stride) {
  if (spec.feet === 'bare_father' && col > 0) {
    if (dir === 'down' || dir === 'up') {
      const leftY = stride < 0 ? 25 : 23;
      const rightY = stride > 0 ? 25 : 23;
      fc.hline(8, 10, leftY, C.SKIN_HI);
      fc.hline(8, 10, leftY + 1, C.SKIN_MID);
      fc.hline(13, 15, rightY, C.SKIN_HI);
      fc.hline(13, 15, rightY + 1, C.SKIN_MID);
    } else {
      const dirSign = dir === 'left' ? -1 : 1;
      const frontX = 11 + dirSign * (stride < 0 ? 3 : -2);
      const backX = 11 - dirSign * (stride < 0 ? 3 : -2);
      fc.rect(frontX, 25, 3, 2, C.SKIN_HI);
      fc.rect(backX, 24, 2, 2, C.SKIN_MID);
    }
  } else if (spec.feet === 'bare_father' && col === 0) {
    fc.hline(8, 10, 27, C.SKIN_MID);
    fc.hline(13, 15, 27, C.SKIN_MID);
  } else if (spec.feet === 'sandals') {
    if (col === 0 && (dir === 'down' || dir === 'up')) {
      fc.set(9, 26, C.SKIN_HI);
      fc.set(14, 26, C.SKIN_MID);
    }
  } else if (spec.feet === 'bare_muddy') {
    fc.set(9, 26, C.MUD);
    fc.set(14, 26, C.MUD);
    if (col > 0) {
      const mudX = stride < 0 ? 8 : 13;
      fc.set(mudX, 27, C.MUD);
      fc.set(mudX + 1, 26, C.SKIN_MID);
    }
  }
}

function drawTorsoAndArms(fc, spec, dir, col, torsoY, stride) {
  const isWalk = col > 0;
  const hemY =
    spec.id === 'father' ? (isWalk ? torsoY + 6 : torsoY + 9) :
    (spec.feet === 'gown' || spec.feet === 'dancer_skirt') ? 25 :
    spec.raggedHem ? torsoY + 7 :
    torsoY + (spec.shortTunic ? 8 : 9);

  const halfW = spec.broadShoulders ? 5 : spec.narrowShoulders ? 4 : 5;

  for (let y = torsoY; y <= hemY; y += 1) {
    const dy = y - torsoY;
    let rowHalf = halfW;
    if (dy === 0) rowHalf = halfW - 1;
    if (dy >= 5 && spec.flaredHem) rowHalf = halfW + 1;
    if (isWalk && (dir === 'left' || dir === 'right') && col === 1 && dy >= 5 && !spec.narrowShoulders) {
      rowHalf += 1;
    }

    for (let x = 12 - rowHalf; x <= 11 + rowHalf; x += 1) {
      if (spec.raggedHem) {
        if (x >= 13 && y >= hemY - 1) continue;
        if (y === hemY && (x === 9 || x === 11)) continue;
      }
      let color = spec.tunicMid;
      if (x <= 12 - rowHalf + 2 && dy <= 4) color = spec.tunicHi;
      else if (x >= 11 + rowHalf - 1 || dy >= hemY - torsoY - 1) color = spec.tunicShade;
      if (spec.linenFolds && dy >= 2) {
        if (x === 9 || x === 13) color = C.SKIN_HI;
        if (x === 11 || x === 15) color = C.STONE_HI;
      }
      fc.set(x, y, color);
    }
  }

  if (spec.raggedHem) {
    fc.rect(8, hemY - 2, 2, 2, C.MUD);
    fc.set(13, hemY - 3, C.BARK);
    fc.set(12, hemY - 3, C.COBBLE);
  }

  if (spec.id === 'father' && dir === 'up') {
    fc.hline(7, 16, torsoY, C.GOLD);
    fc.hline(6, 17, torsoY + 1, C.CRIMSON);
  }

  if (spec.innerPanel && dir !== 'up') {
    const x0 = dir === 'left' ? 8 : dir === 'right' ? 13 : 10;
    const x1 = dir === 'left' ? 10 : dir === 'right' ? 15 : 13;
    for (let y = torsoY + 1; y <= hemY; y += 1) {
      fc.hline(x0, x1, y, y < torsoY + 5 ? spec.innerPanel.hi : spec.innerPanel.mid);
    }
  }

  if (spec.capelet) {
    const capeBottom = dir === 'up' ? torsoY + 7 : torsoY + 4;
    for (let y = torsoY; y <= capeBottom; y += 1) {
      const flare = y >= torsoY + 2 ? 6 : 5;
      const sway = isWalk && dir === 'up' ? stride : 0;
      for (let x = 12 - flare + sway; x <= 11 + flare + sway; x += 1) {
        fc.set(x, y, x < 11 ? spec.capelet.hi : x > 13 ? spec.capelet.sh : spec.capelet.mid);
      }
    }
  }

  if (spec.diagonalShawl) {
    for (let y = torsoY; y <= torsoY + 6; y += 1) {
      const sx = 8 + Math.floor((y - torsoY) * 0.85);
      fc.hline(Math.max(8, sx - 2), Math.min(15, sx + 1), y, y < torsoY + 3 ? C.CRIMSON : C.WINE);
    }
    fc.hline(8, 15, torsoY + 5, C.GOLD);
  }

  if (spec.waistSash) {
    // Continuous modest azure & gold waist sash across all 4 facings (party_dancer)
    fc.hline(12 - halfW, 11 + halfW, torsoY + 4, spec.waistSash.top);
    fc.hline(12 - halfW, 11 + halfW, torsoY + 5, spec.waistSash.bottom);
  }

  if (spec.dancerTambourine) {
    // Draw connected 2px silk ribbon sash BEFORE applyWarmSelOut so it gets a proper warm dark outline!
    const sway = col === 1 ? -1 : col === 2 ? 1 : 0;
    const anchorX = dir === 'left' ? 16 : dir === 'right' ? 6 : 17;
    const dirOut = dir === 'right' ? -1 : 1;
    for (let i = 0; i < 7; i += 1) {
      const rx = anchorX + dirOut * Math.min(3, Math.floor(i * 0.5)) + (i >= 4 ? sway : 0);
      const ry = torsoY + 1 + i;
      fc.hline(Math.min(rx, rx + dirOut), Math.max(rx, rx + dirOut), ry, i < 3 ? C.ROSE : C.CRIMSON);
    }
  }
  if (spec.skirtColor) {
    const shift = isWalk ? stride : 0;
    for (let y = torsoY + 5; y <= hemY; y += 1) {
      fc.hline(12 - halfW, 11 + halfW, y, y === torsoY + 5 ? spec.skirtColor.hi : spec.skirtColor.sh);
    }
    if (isWalk) fc.set(12 + shift * 3, hemY, spec.skirtColor.hi);
  }

  if (spec.crossedArms && (dir === 'down' || dir === 'left' || dir === 'right')) {
    const twist = stride;
    const armY = torsoY + 2;
    fc.rect(6 + (twist > 0 ? 1 : 0), torsoY + 1, 12, 3, spec.tunicMid);
    fc.hline(7 + twist, 16 + twist, armY + 1, spec.tunicHi);
    fc.hline(8, 15, armY + 2, spec.tunicShade);
    fc.set(9 + twist, armY + 1, C.SKIN_MID);
    fc.set(14 + twist, armY + 1, C.SKIN_MID);
    return;
  }

  if (dir === 'down' || dir === 'up') {
    const lArmSwing = stride;
    const rArmSwing = -stride;
    const armXLeft = 12 - halfW - 1;
    const armXRight = 11 + halfW + 1;

    if (spec.raisedGoblet || spec.raisedTorch || spec.dancerTambourine || spec.guardLantern) {
      const propSideX = dir === 'down' ? armXLeft - 1 : armXRight;
      const otherX = dir === 'down' ? armXRight : armXLeft;
      fc.rect(propSideX, torsoY - (spec.guardLantern ? 1 : 3), 2, 5, spec.sleeveHi || spec.tunicHi);
      fc.set(propSideX, torsoY - (spec.guardLantern ? 2 : 4), C.SKIN_HI);
      fc.rect(otherX, torsoY + 1 + rArmSwing, 2, 5, spec.tunicShade);
      if (dir === 'down') fc.set(otherX, torsoY + 6 + rArmSwing, C.SKIN_MID);
      return;
    }

    if (spec.wideSleeves && isWalk) {
      fc.rect(armXLeft - 1, torsoY + lArmSwing, 3, 5, spec.tunicHi);
      fc.rect(armXLeft - 1, torsoY + 4 + lArmSwing, 2, 2, C.SKIN_HI);
      fc.rect(armXRight, torsoY + rArmSwing, 3, 5, spec.tunicMid);
      fc.rect(armXRight + 1, torsoY + 4 + rArmSwing, 2, 2, C.SKIN_MID);
      return;
    }

    const leftOut = spec.graceRing && dir === 'down' ? -1 : 0;
    fc.rect(armXLeft + leftOut, torsoY + 1 + lArmSwing, 2, 5, spec.sleeveHi || spec.tunicHi);
    fc.rect(armXRight, torsoY + 1 + rArmSwing, 2, 5, spec.sleeveShade || spec.tunicShade);
    if (dir === 'down') {
      fc.rect(armXLeft + leftOut, torsoY + 5 + lArmSwing, 2, 2, C.SKIN_HI);
      fc.set(armXRight + 1, torsoY + 6 + rArmSwing, C.SKIN_MID);
    }
  } else {
    const fSign = dir === 'left' ? -1 : 1;
    const armHi = spec.sleeveHi || spec.tunicHi;
    const armSh = spec.sleeveShade || spec.tunicShade;

    if (spec.raisedGoblet || spec.raisedTorch || spec.dancerTambourine || spec.guardLantern) {
      const frontX = dir === 'left' ? 6 : 16;
      fc.rect(frontX, torsoY - (spec.guardLantern ? 1 : 3), 2, 5, armHi);
      fc.set(frontX, torsoY - (spec.guardLantern ? 2 : 4), C.SKIN_HI);
      if (col === 1) fc.rect(12 - fSign * 4, torsoY + 2, 3, 4, armSh);
      else if (col === 2) fc.rect(11 + fSign * 1, torsoY + 3, 3, 3, armSh);
    } else if (spec.outstretchedScroll) {
      const frontX = dir === 'left' ? 5 : 16;
      fc.rect(frontX, torsoY + 1, 3, 3, spec.tunicMid);
      fc.set(frontX, torsoY + 2, C.SKIN_MID);
      if (col === 1) {
        fc.rect(11 + fSign * 1, torsoY + 2, 3, 4, armHi);
        fc.set(11 + fSign * 2, torsoY + 6, C.SKIN_HI);
      } else if (col === 2) {
        fc.rect(12 - fSign * 4, torsoY + 2, 3, 4, armSh);
        fc.set(12 - fSign * 4, torsoY + 6, C.SKIN_MID);
      }
    } else if (col === 0) {
      fc.rect(11, torsoY + 1, 3, 5, armHi);
      fc.rect(11, torsoY + 6, 2, 1, C.SKIN_HI);
    } else if (col === 1) {
      fc.rect(11, torsoY + 1, 3, 2, armHi);
      fc.rect(11 + fSign * 2, torsoY + 2, 3, 3, armHi);
      fc.rect(11 + fSign * 3, torsoY + 4, 2, 2, C.SKIN_HI);
    } else {
      fc.rect(11 - fSign * 1, torsoY + 1, 3, 2, armSh);
      fc.rect(11 - fSign * 3, torsoY + 2, 3, 3, armSh);
      fc.rect(11 - fSign * 4, torsoY + 4, 2, 2, C.SKIN_MID);
    }
  }
}

function drawHeadAndHair(fc, spec, dir, col, headY) {
  for (let dy = 0; dy <= 9; dy += 1) {
    let x0 = 6;
    let x1 = 17;
    if (dy === 0 || dy === 9) { x0 = 8; x1 = 15; }
    else if (dy === 1 || dy === 8) { x0 = 7; x1 = 16; }
    for (let x = x0; x <= x1; x += 1) {
      const shade = x <= 10 && dy <= 5 ? C.SKIN_HI : x >= 15 || dy >= 8 ? C.SKIN_SH : C.SKIN_MID;
      fc.set(x, headY + dy, shade);
    }
  }

  const hHi = spec.hair.hi;
  const hMid = spec.hair.mid;
  const hSh = spec.hair.sh;

  if (dir === 'up') {
    for (let dy = -1; dy <= 9; dy += 1) {
      let x0 = 5;
      let x1 = 18;
      if (dy === -1) { x0 = 8; x1 = 15; }
      else if (dy === 0 || dy === 9) { x0 = 6; x1 = 17; }
      for (let x = x0; x <= x1; x += 1) {
        const isHi = (x >= 7 && x <= 11 && dy >= 0 && dy <= 3) || (x >= 8 && x <= 10 && dy === 4);
        const isSh = x >= 15 || dy >= 7 || ((x + dy) % 6 === 0 && dy >= 4);
        fc.set(x, headY + dy, isHi ? hHi : isSh ? hSh : hMid);
      }
    }
  } else if (dir === 'down') {
    fc.hline(8, 15, headY - 1, hMid);
    fc.hline(8, 11, headY - 1, hHi);
    fc.hline(6, 17, headY, hMid);
    fc.hline(7, 11, headY, hHi);
    fc.hline(6, 17, headY + 1, hMid);
    fc.hline(7, 10, headY + 1, hHi);
    fc.hline(15, 17, headY + 1, hSh);
    fc.hline(6, 8, headY + 2, hHi);
    fc.hline(15, 17, headY + 2, hSh);
    if (!spec.headband && !spec.tallCap && !spec.pursuerCap && !spec.guardHelmet) {
      fc.hline(9, 10, headY + 2, hHi);
      fc.set(10, headY + 3, hMid);
      fc.hline(13, 14, headY + 2, hMid);
      fc.set(14, headY + 3, hSh);
    }
    fc.vline(6, headY + 3, headY + 5, hMid);
    fc.vline(17, headY + 3, headY + 5, hSh);
    fc.set(6, headY + 6, C.SKIN_MID);
    fc.set(17, headY + 6, C.SKIN_SH);
  } else {
    const isLeft = dir === 'left';
    fc.hline(8, 15, headY - 1, hMid);
    fc.hline(8, 11, headY - 1, hHi);
    fc.hline(6, 17, headY, hMid);
    fc.hline(7, 11, headY, hHi);
    fc.hline(6, 17, headY + 1, hMid);
    if (isLeft) {
      for (let dy = 2; dy <= 8; dy += 1) {
        const backX = dy <= 6 ? 18 : dy === 7 ? 17 : 16;
        const startX = dy <= 3 ? 11 : 12;
        fc.hline(startX, backX, headY + dy, dy <= 4 ? hMid : hSh);
      }
      fc.hline(6, 9, headY + 2, hHi);
      fc.set(7, headY + 3, hHi);
      fc.set(11, headY + 5, C.SKIN_HI);
      fc.set(11, headY + 6, C.SKIN_SH);
    } else {
      for (let dy = 2; dy <= 8; dy += 1) {
        const backX = dy <= 6 ? 5 : dy === 7 ? 6 : 7;
        const endX = dy <= 3 ? 12 : 11;
        fc.hline(backX, endX, headY + dy, dy <= 4 ? hHi : hMid);
      }
      fc.hline(14, 17, headY + 2, hSh);
      fc.set(16, headY + 3, hMid);
      fc.set(12, headY + 5, C.SKIN_HI);
      fc.set(12, headY + 6, C.SKIN_SH);
    }
  }

  if (spec.messySpikes) {
    fc.set(6, headY - 1, hMid);
    fc.set(11, headY - 2, hHi);
    fc.set(16, headY - 2, hSh);
    fc.set(4, headY + 2, hMid);
    fc.set(19, headY + 3, hSh);
  }

  if (spec.fullBeard) {
    if (dir === 'down') {
      fc.rect(5, headY + 3, 2, 6, hHi);
      fc.rect(17, headY + 3, 2, 6, hSh);
      fc.hline(8, 15, headY + 7, C.CREAM);
      for (let dy = 8; dy <= 12; dy += 1) {
        const bw = dy === 8 ? 6 : dy === 9 ? 5 : dy === 10 ? 4 : dy === 11 ? 3 : 2;
        for (let x = 12 - bw; x <= 11 + bw; x += 1) {
          fc.set(x, headY + dy, x <= 11 && dy <= 10 ? C.CREAM : x >= 14 || dy >= 11 ? C.STONE_HI : C.SKIN_HI);
        }
      }
    } else if (dir === 'left' || dir === 'right') {
      const isLeft = dir === 'left';
      for (let dy = 7; dy <= 11; dy += 1) {
        const len = dy <= 8 ? 5 : dy === 9 ? 4 : dy === 10 ? 3 : 2;
        const bx = isLeft ? 6 : 18 - len;
        fc.hline(bx, bx + len - 1, headY + dy, dy <= 9 ? C.CREAM : C.STONE_HI);
      }
    } else {
      for (let dy = -1; dy <= 10; dy += 1) {
        const hw = dy === -1 ? 3 : dy === 0 ? 5 : dy <= 7 ? 6 : dy === 8 ? 6 : dy === 9 ? 5 : 3;
        for (let x = 12 - hw; x <= 11 + hw; x += 1) {
          if (dy === 10 && (x === 10 || x === 13)) continue;
          const colLock =
            x <= 9 && dy <= 5 ? C.CREAM :
            (x === 8 || x === 11 || x === 14) && dy >= 2 ? C.STONE_HI :
            x >= 15 || dy >= 9 ? C.STONE_HI :
            x <= 12 ? C.CREAM : C.SKIN_HI;
          fc.set(x, headY + dy, colLock);
        }
      }
    }
  }

  if (spec.veilAndTiara) {
    const flutter = col === 1 ? -1 : col === 2 ? 1 : 0;
    fc.hline(9, 14, headY - 2, C.GOLD);
    fc.set(11, headY - 3, C.GOLD_HI);
    fc.set(12, headY - 3, C.GOLD_HI);
    if (dir === 'down') {
      for (let dy = 2; dy <= 11; dy += 1) {
        const w = dy <= 5 ? 1 : 2;
        fc.rect(6 - w, headY + dy, w, 1, dy <= 6 ? C.CRIMSON : C.WINE);
        fc.rect(18, headY + dy, w, 1, dy <= 6 ? C.WINE : C.MULBERRY);
      }
      fc.set(5, headY + 11, C.GOLD);
      fc.set(18, headY + 11, C.GOLD);
    } else if (dir === 'up') {
      for (let dy = 0; dy <= 13; dy += 1) {
        const hw = dy <= 1 ? 4 : dy <= 4 ? 5 : dy <= 9 ? 6 : dy === 10 ? 5 : dy === 11 ? 4 : dy === 12 ? 3 : 2;
        const swayX = dy >= 9 ? flutter : 0;
        for (let x = 12 - hw + swayX; x <= 11 + hw + swayX; x += 1) {
          const isEdge = x === 12 - hw + swayX || x === 11 + hw + swayX;
          const isBottom = dy >= 12 || (dy >= 10 && isEdge);
          const foldCol = isBottom ? C.GOLD : (x % 3 === 0) ? C.MULBERRY : x <= 11 ? C.CRIMSON : C.WINE;
          fc.set(x, headY + dy, foldCol);
        }
      }
    } else {
      const isLeft = dir === 'left';
      for (let dy = 0; dy <= 12; dy += 1) {
        const step = Math.floor(dy * 0.45) + (dy >= 8 ? (flutter > 0 ? 1 : 0) : 0);
        const width = dy <= 2 ? 3 : dy <= 7 ? 4 : dy <= 10 ? 3 : 2;
        const startX = isLeft ? 13 + Math.min(3, step) : 10 - Math.min(3, step) - width + 1;
        for (let i = 0; i < width; i += 1) {
          const px = startX + i;
          const isGoldTrim = dy === 12 || (dy >= 9 && (isLeft ? i === width - 1 : i === 0));
          const foldCol = isGoldTrim ? C.GOLD : i === 0 && isLeft ? C.ROSE : i === width - 1 ? C.MULBERRY : C.WINE;
          fc.set(px, headY + dy, foldCol);
        }
      }
    }
  }

  if (spec.dancerFloralCrown) {
    // Festive floral & gold crown + ponytail silhouette for party_dancer!
    fc.hline(7, 16, headY + 1, C.GOLD);
    fc.rect(8, headY, 2, 2, C.ROSE);
    fc.rect(14, headY, 2, 2, C.CYAN);
    fc.set(11, headY, C.GOLD_HI);
    // Flowing high ponytail on side/back
    const sway = col === 1 ? -1 : col === 2 ? 1 : 0;
    if (dir === 'left' || dir === 'right') {
      const px = dir === 'left' ? 17 : 5;
      fc.rect(px, headY + 1, 3, 5, hMid);
      fc.set(px + (dir === 'left' ? 2 : 0), headY + 6 + sway, hSh);
    } else if (dir === 'up') {
      fc.rect(10 + sway, headY + 2, 4, 7, hHi);
    }
  }

  if (spec.banquetCap) {
    fc.hline(5, 17, headY, C.AZURE);
    fc.hline(6, 18, headY - 1, C.AZURE);
    fc.hline(8, 16, headY - 2, C.INDIGO);
    fc.hline(7, 12, headY - 1, C.CYAN);
    fc.set(17, headY - 2, C.CYAN);
    fc.set(18, headY - 3, C.CYAN);
    fc.set(19, headY - 4, C.GOLD_HI);
    fc.set(18, headY - 4, C.CYAN);
  }

  if (spec.tallCap) {
    fc.rect(7, headY - 4, 10, 5, C.NIGHT);
    fc.rect(8, headY - 5, 8, 2, C.INDIGO);
    fc.vline(11, headY - 4, headY - 1, C.GOLD);
    fc.vline(12, headY - 4, headY - 1, C.GOLD_SH);
    fc.hline(6, 17, headY + 1, C.NIGHT);
  }

  if (spec.pursuerCap) {
    // Relentless pursuer_creditor: dark mulberry/abyss cap + sweeping crimson feather plume!
    fc.rect(7, headY - 4, 10, 5, C.MULBERRY);
    fc.rect(8, headY - 5, 8, 2, C.WINE);
    fc.vline(11, headY - 4, headY - 1, C.CRIMSON);
    fc.vline(12, headY - 4, headY - 1, C.GOLD_HI);
    fc.hline(6, 17, headY + 1, C.ABYSS);
    // Blazing crimson feather plume arcing back!
    const pSign = dir === 'right' ? -1 : 1;
    const px = pSign > 0 ? 16 : 7;
    fc.hline(px, px + pSign * 2, headY - 4, C.CRIMSON);
    fc.hline(px + pSign, px + pSign * 3, headY - 5, C.ROSE);
  }

  if (spec.guardHelmet) {
    // Royal Banquet Bouncer Guard: bronze-and-gold crested helmet + cheek guards!
    fc.rect(6, headY - 2, 12, 4, C.GOLD_SH);
    fc.rect(7, headY - 3, 10, 3, C.GOLD);
    fc.hline(8, 13, headY - 3, C.GOLD_HI);
    fc.hline(6, 17, headY + 1, C.BRONZE);
    fc.hline(8, 15, headY + 2, C.GOLD);
    // Bold crimson horsehair crest ridge
    fc.rect(10, headY - 5, 4, 2, C.CRIMSON);
    fc.hline(10, 12, headY - 5, C.ROSE);
    if (dir === 'left' || dir === 'right') {
      const backX = dir === 'left' ? 14 : 7;
      fc.rect(backX, headY - 4, 3, 3, C.CRIMSON);
    }
    if (dir === 'down') {
      fc.vline(6, headY + 2, headY + 6, C.GOLD_SH);
      fc.vline(17, headY + 2, headY + 6, C.BRONZE);
    }
  }
}

function drawForegroundDetails(fc, spec, dir, col, headY, torsoY, stride) {
  if (spec.headband) {
    fc.hline(6, 17, headY + 2, spec.headband.main);
    fc.hline(8, 12, headY + 2, spec.headband.hi);
    if (dir === 'up') {
      fc.set(12, headY + 3, spec.headband.main);
      fc.set(11, headY + 4, spec.headband.hi);
      fc.set(13, headY + 4, spec.headband.sh);
    } else if (dir === 'left') {
      fc.set(18, headY + 3, spec.headband.main);
      fc.set(19, headY + 4, spec.headband.sh);
    } else if (dir === 'right') {
      fc.set(5, headY + 3, spec.headband.main);
      fc.set(4, headY + 4, spec.headband.sh);
    }
  }

  if (dir === 'down') {
    const eyeY = headY + 5;
    if (spec.slyEyes) {
      fc.hline(8, 9, eyeY, C.ABYSS);
      fc.set(7, eyeY + 1, C.BARK);
      fc.hline(14, 15, eyeY, C.ABYSS);
      fc.set(16, eyeY + 1, C.BARK);
      fc.hline(10, 13, eyeY + 3, C.BARK);
    } else {
      fc.set(8, eyeY, C.CREAM);
      fc.set(9, eyeY, C.ABYSS);
      fc.set(9, eyeY + 1, C.ABYSS);
      fc.set(15, eyeY, C.CREAM);
      fc.set(14, eyeY, C.ABYSS);
      fc.set(14, eyeY + 1, C.ABYSS);

      if (spec.sternBrows) {
        fc.set(8, eyeY - 1, C.INK);
        fc.set(9, eyeY - 1, C.INK);
        fc.set(10, eyeY, C.BARK);
        fc.set(15, eyeY - 1, C.INK);
        fc.set(14, eyeY - 1, C.INK);
        fc.set(13, eyeY, C.BARK);
      } else if (spec.wearyBrows) {
        fc.hline(8, 9, eyeY - 1, C.BARK);
        fc.hline(14, 15, eyeY - 1, C.BARK);
        fc.set(7, eyeY + 2, C.MUD);
      } else if (spec.fullBeard) {
        fc.hline(8, 9, eyeY - 1, C.CREAM);
        fc.hline(14, 15, eyeY - 1, C.CREAM);
      }
    }
  } else if (dir === 'left' || dir === 'right') {
    const eyeX = dir === 'left' ? 8 : 15;
    const browInner = dir === 'left' ? 7 : 16;
    const eyeY = headY + 5;
    fc.set(eyeX, eyeY, C.ABYSS);
    fc.set(eyeX, eyeY + 1, C.ABYSS);
    fc.set(dir === 'left' ? 9 : 14, eyeY, C.CREAM);
    if (spec.sternBrows) {
      fc.set(eyeX, eyeY - 1, C.BARK);
      fc.set(browInner, eyeY - 1, C.INK);
    } else if (spec.fullBeard) {
      fc.set(eyeX, eyeY - 1, C.CREAM);
    }
  }

  if (spec.capelet && dir === 'down') {
    fc.hline(11, 12, torsoY + 1, C.GOLD_HI);
    fc.hline(7, 16, torsoY + 8, C.GOLD);
  }

  if (spec.graceRing) {
    if (dir === 'down') {
      const ry = torsoY + 5 + stride;
      fc.rect(4, ry, 2, 2, C.GOLD);
      fc.set(4, ry, C.GOLD_HI);
      fc.set(5, ry + 1, C.CRIMSON);
    } else if (dir === 'right') {
      const rx = col === 0 ? 12 : col === 1 ? 15 : 8;
      const ry = col === 0 ? torsoY + 5 : torsoY + 4;
      fc.rect(rx, ry, 2, 2, C.GOLD);
      fc.set(rx, ry, C.GOLD_HI);
    }
  }

  if (spec.raisedGoblet && dir !== 'up') {
    const gx = dir === 'down' ? 4 : dir === 'left' ? 5 : 17;
    const gy = torsoY - 7;
    fc.hline(gx, gx + 2, gy, C.GOLD_HI);
    fc.set(gx + 1, gy, C.CRIMSON);
    fc.hline(gx, gx + 2, gy + 1, C.GOLD);
    fc.set(gx + 1, gy + 2, C.GOLD_SH);
    fc.hline(gx, gx + 2, gy + 3, C.GOLD);
  }

  if (spec.raisedTorch && dir !== 'up') {
    // Blazing handheld pursuer torch + crimson arrest warrant!
    const tx = dir === 'down' ? 4 : dir === 'left' ? 4 : 18;
    const ty = torsoY - 8;
    const flick = col === 1 ? -1 : col === 2 ? 1 : 0;
    fc.vline(tx + 1, ty + 4, ty + 7, C.WOOD);
    // Animated torch flame (#FFF6E3 core -> #FFF099 -> #F7C844 -> #D14949)
    fc.oval(tx + 1, ty + 2.5, 2.2, 2.5, C.CRIMSON);
    fc.rect(tx, ty + 2, 3, 2, C.GOLD);
    fc.set(tx + 1, ty + 2, C.CREAM);
    fc.set(tx + 1 + flick, ty, C.GOLD_HI);
    if (dir === 'down') {
      // Red arrest warrant in opposite hand (zero text!)
      fc.rect(17, torsoY + 3 - stride, 4, 4, C.CREAM);
      fc.rect(18, torsoY + 4 - stride, 2, 2, C.CRIMSON);
    }
  }

  if (spec.guardLantern) {
    // Brass oil lantern projecting golden vision_cone!
    const lx = dir === 'down' ? 3 : dir === 'left' ? 2 : 18;
    const ly = torsoY - 2;
    if (dir !== 'up') {
      fc.hline(lx + 1, lx + 2, ly, C.GOLD); // brass ring handle
      fc.hline(lx, lx + 3, ly + 1, C.BRONZE); // lantern roof
      fc.rect(lx, ly + 2, 4, 4, C.GOLD);
      fc.rect(lx + 1, ly + 2, 2, 3, C.GOLD_HI);
      fc.set(lx + 1 + (col % 2), ly + 3, C.CREAM);
      fc.hline(lx, lx + 3, ly + 6, C.BRONZE); // lantern base
      fc.set(lx, ly + 7, C.INK);
      fc.set(lx + 3, ly + 7, C.INK);
    } else {
      fc.rect(18, torsoY - 1, 3, 4, C.GOLD);
      fc.set(19, torsoY, C.GOLD_HI);
    }
    if (dir === 'down') {
      // Gold cuirass shoulder pauldrons & belt buckle
      fc.rect(7, torsoY, 3, 2, C.GOLD);
      fc.rect(14, torsoY, 3, 2, C.GOLD_SH);
      fc.rect(11, torsoY + 4, 2, 2, C.GOLD_HI);
    }
  }

  if (spec.dancerTambourine) {
    // Continuous modest azure & gold waist sash + clean golden tambourine held in hand!
    if (dir !== 'up') {
      const tx = dir === 'down' ? 2 : dir === 'left' ? 3 : 16;
      const ty = torsoY - 8;
      // Warm outline around tambourine hoop + bright cream drumhead & gold jingles
      fc.oval(tx + 2, ty + 2, 3, 3, C.MUD);
      fc.oval(tx + 2, ty + 2, 2.2, 2.2, C.GOLD);
      fc.rect(tx + 1, ty + 1, 2, 2, C.CREAM);
      fc.set(tx + 1, ty, C.GOLD_HI);
      fc.set(tx + 4, ty + 2, C.GOLD_HI);
      // Connect tan hand cleanly to bottom of tambourine
      fc.rect(tx + 2, ty + 4, 2, 1, C.SKIN_HI);
      if (dir === 'down') fc.hline(9, 14, torsoY, C.GOLD_HI);
    }
  }

  if (spec.temptressProp && dir !== 'up') {
    const lx = dir === 'right' ? 16 : 4;
    const ly = torsoY + 1;
    fc.vline(lx, ly, ly + 3, C.GOLD_HI);
    fc.vline(lx + 2, ly, ly + 3, C.GOLD);
    fc.hline(lx, lx + 2, ly + 3, C.GOLD_SH);
    fc.set(lx + 1, ly + 1, C.ROSE);
    if (dir === 'down') fc.hline(9, 14, torsoY, C.GOLD_HI);
  }

  if (spec.outstretchedScroll && dir !== 'up') {
    const sx = dir === 'down' ? 5 : dir === 'left' ? 2 : 18;
    const sy = torsoY + 2;
    fc.rect(sx, sy, 4, 5, C.CREAM);
    fc.hline(sx, sx + 3, sy, C.SAND);
    fc.hline(sx, sx + 3, sy + 4, C.OCHRE);
    fc.set(sx + 2, sy + 2, C.CRIMSON);
    fc.hline(sx, sx + 3, sy - 1, C.BARK);
    fc.hline(sx, sx + 3, sy + 5, C.INK);
    fc.vline(sx - 1, sy, sy + 4, C.BARK);
    fc.vline(sx + 4, sy, sy + 4, C.INK);
  }

  if (spec.backProp) {
    if (dir === 'up') {
      for (let i = 0; i < 12; i += 1) {
        const px = 7 + Math.floor(i * 0.75);
        const py = torsoY + 8 - i;
        fc.set(px, py, C.WOOD);
        fc.set(px + 1, py, C.MUD);
      }
      fc.hline(15, 19, headY - 2, C.STONE_HI);
      fc.hline(16, 19, headY - 1, C.COBBLE);
      fc.set(19, headY, C.COBBLE);
    } else if (dir === 'down') {
      for (let i = 0; i < 5; i += 1) {
        fc.set(8 + i, torsoY + i, C.WOOD);
      }
    }
  }
}

// ============================================================================
// 4. Quadruped Pig & Gaunt Accuser Shadow Wraith (4-Dir 24x32 Sheets)
// ============================================================================

function buildPigSheet() {
  const sheet = new PixelCanvas(72, 128);
  const dirs = ['down', 'left', 'right', 'up'];

  for (let row = 0; row < 4; row += 1) {
    const dir = dirs[row];
    for (let col = 0; col < 3; col += 1) {
      const fc = new PixelCanvas(24, 32);
      const bob = col > 0 ? -1 : 0;
      const stride = col === 1 ? -1 : col === 2 ? 1 : 0;
      const by = 18 + bob;

      if (dir === 'down' || dir === 'up') {
        fc.oval(11.5, by + 3, 7, 5, C.SKIN_MID);
        fc.oval(10.5, by + 1.5, 5, 3, C.SKIN_HI);
        fc.rect(13, by + 2, 3, 2, C.MUD);
        fc.rect(7, by + 5, 2, 2, C.MUD);
        const ly = stride < 0 ? 27 : 26;
        const ry = stride > 0 ? 27 : 26;
        fc.rect(7, ly - 2, 2, 3, C.MUD);
        fc.rect(14, ry - 2, 2, 3, C.MUD);
        fc.rect(6, by - 2, 3, 2, C.SKIN_SH);
        fc.rect(15, by - 2, 3, 2, C.SKIN_SH);
      } else {
        const isLeft = dir === 'left';
        fc.oval(12, by + 3, 8, 4.8, C.SKIN_MID);
        fc.oval(11, by + 1.2, 6, 2.5, C.SKIN_HI);
        fc.rect(10, by + 4, 4, 2, C.MUD);
        const hx = isLeft ? 4 : 16;
        fc.rect(hx, by + 1, 4, 5, C.SKIN_MID);
        fc.rect(isLeft ? 3 : 19, by + 3, 2, 3, C.ROSE);
        fc.rect(isLeft ? 6 : 15, by - 1, 3, 2, C.SKIN_SH);
        const tx = isLeft ? 20 : 3;
        fc.set(tx, by + 1, C.SKIN_SH);
        fc.set(tx + (isLeft ? 1 : -1), by, C.SKIN_MID);
        fc.rect(6 + stride, 25, 2, 3, C.MUD);
        fc.rect(9 - stride, 25, 2, 2, C.SKIN_SH);
        fc.rect(14 - stride, 25, 2, 3, C.MUD);
        fc.rect(16 + stride, 25, 2, 2, C.SKIN_SH);
      }

      fc.applyWarmSelOut(11, 29);
      drawGroundShadow(fc, 12, 28, 6.5);

      if (dir === 'down') {
        fc.rect(9, by + 3, 6, 4, C.ROSE);
        fc.set(10, by + 4, C.MULBERRY);
        fc.set(13, by + 4, C.MULBERRY);
        fc.set(8, by + 1, C.ABYSS);
        fc.set(15, by + 1, C.ABYSS);
      } else if (dir === 'up') {
        fc.set(12, by + 1, C.ROSE);
        fc.set(13, by, C.ROSE);
        fc.set(12, by - 1, C.SKIN_SH);
      } else {
        fc.set(dir === 'left' ? 6 : 17, by + 2, C.ABYSS);
      }

      sheet.blit(fc, col * 24, row * 32);
    }
  }
  return sheet;
}

function buildAccuserShadowSheet() {
  const sheet = new PixelCanvas(72, 128);
  const dirs = ['down', 'left', 'right', 'up'];

  for (let row = 0; row < 4; row += 1) {
    const dir = dirs[row];
    for (let col = 0; col < 3; col += 1) {
      const fc = new PixelCanvas(24, 32);
      const bob = col > 0 ? -1 : 0;
      const sway = col === 1 ? -1 : col === 2 ? 1 : 0;
      const hy = 4 + bob;

      const profile = [
        [11, 13], [10, 14], [9, 15], [7, 16], [6, 17],
        [6, 17], [6, 17], [7, 16],
        [5, 18], [4, 19], [4, 19], [5, 18], [6, 17],
        [7, 16], [8, 15], [9, 14], [8, 15],
      ];

      for (let dy = 0; dy < profile.length; dy += 1) {
        const [x0, x1] = profile[dy];
        const lean = dy < 5 ? (dir === 'left' ? -1 : dir === 'right' ? 1 : sway) : 0;
        fc.set(x0 - 1 + lean, hy + dy, dy % 3 === 0 ? C.COBBLE : C.VIOLET);
        fc.set(x1 + 1 + lean, hy + dy, dy % 3 === 1 ? C.COBBLE : C.VIOLET);
        for (let x = x0 + lean; x <= x1 + lean; x += 1) {
          const isFold = (x + dy) % 5 === 0 && dy >= 8;
          fc.set(x, hy + dy, isFold ? C.INK : C.ABYSS);
        }
      }

      for (let t = 0; t < 8; t += 1) {
        const dy = 17 + t;
        const curve = Math.round(Math.sin(t * 0.65 + (col === 1 ? 0.9 : col === 2 ? -0.9 : 0)) * 2.4);
        const halfW = t < 3 ? 4 : t < 5 ? 3 : t < 7 ? 2 : 1;
        const cx = 12 + curve;
        fc.set(cx - halfW - 1, hy + dy, C.VIOLET);
        fc.set(cx + halfW, hy + dy, t >= 5 ? C.COBBLE : C.VIOLET);
        for (let x = cx - halfW; x < cx + halfW; x += 1) {
          fc.set(x, hy + dy, t >= 6 ? C.VIOLET : C.ABYSS);
        }
      }
      fc.set(6 - sway, hy + 21, C.VIOLET);
      fc.set(17 + sway, hy + 20, C.COBBLE);

      if (dir === 'down') {
        fc.rect(2, hy + 11 + sway, 3, 2, C.ABYSS);
        fc.vline(2, hy + 12 + sway, hy + 15 + sway, C.VIOLET);
        fc.set(3, hy + 15 + sway, C.ROSE);

        fc.rect(19, hy + 11 - sway, 3, 2, C.ABYSS);
        fc.vline(21, hy + 12 - sway, hy + 15 - sway, C.VIOLET);
        fc.set(20, hy + 15 - sway, C.ROSE);
      } else if (dir === 'left' || dir === 'right') {
        const isLeft = dir === 'left';
        const c1x = isLeft ? 1 : 18;
        const c2x = isLeft ? 3 : 16;
        fc.hline(c1x, c1x + 4, hy + 10 + sway, C.ABYSS);
        fc.set(isLeft ? c1x : c1x + 4, hy + 11 + sway, C.ROSE);
        fc.hline(c2x, c2x + 4, hy + 13 - sway, C.VIOLET);
        fc.set(isLeft ? c2x : c2x + 4, hy + 14 - sway, C.ROSE);
      } else {
        fc.vline(9, hy + 8, hy + 14, C.INK);
        fc.vline(14, hy + 8, hy + 14, C.INK);
        fc.set(11 + sway, hy - 1, C.VIOLET);
      }

      if (dir === 'down') {
        fc.rect(8, hy + 6, 2, 2, C.ROSE);
        fc.set(9, hy + 6, C.GOLD_HI);
        fc.rect(14, hy + 6, 2, 2, C.ROSE);
        fc.set(14, hy + 6, C.GOLD_HI);
      } else if (dir === 'left' || dir === 'right') {
        const ex = dir === 'left' ? 7 : 15;
        fc.rect(ex, hy + 6, 2, 2, C.ROSE);
        fc.set(ex, hy + 6, C.GOLD_HI);
      }

      sheet.blit(fc, col * 24, row * 32);
    }
  }
  return sheet;
}

// ============================================================================
// 5. V1 + V2 Pickups, Hazards, 4 Mirages & Puzzle Props (16 Non-Humanoid Sheets!)
// ============================================================================

function buildCarobPodSheet() {
  const sheet = new PixelCanvas(48, 32);
  for (let col = 0; col < 2; col += 1) {
    const fc = new PixelCanvas(24, 32);
    const oy = 6 + (col === 1 ? -1 : 0);

    fc.rect(11, oy + 1, 2, 3, C.MUD);
    fc.oval(8.5, oy + 3, 3.5, 2, C.OLIVE);
    fc.hline(7, 9, oy + 2, C.SPROUT);
    fc.oval(15, oy + 3, 3.5, 2, C.CYPRESS);
    fc.hline(14, 16, oy + 2, C.OLIVE);

    const podPts = [
      [10, 5, 3], [9, 6, 3], [8, 7, 3], [7, 8, 4], [7, 9, 4],
      [8, 10, 4], [9, 11, 4], [10, 12, 4], [12, 13, 4], [14, 13, 3],
    ];
    for (const [px, py, pw] of podPts) {
      fc.hline(px, px + pw - 1, oy + py, C.MUD);
      fc.set(px, oy + py, C.OCHRE);
    }
    for (let dy = 6; dy <= 11; dy += 1) {
      fc.hline(13, 16, oy + dy, dy < 9 ? C.WOOD : C.MUD);
    }

    fc.applyWarmSelOut(2, 23);
    drawGroundShadow(fc, 12, 26, 4.5);

    const sx = col === 0 ? 5 : 18;
    const sy = col === 0 ? oy + 6 : oy + 9;
    fc.set(sx, sy, C.GOLD_HI);
    fc.set(sx - 1, sy, C.GOLD);
    fc.set(sx + 1, sy, C.GOLD);
    fc.set(sx, sy - 1, C.GOLD);
    fc.set(sx, sy + 1, C.GOLD);

    sheet.blit(fc, col * 24, 0);
  }
  return sheet;
}

function buildCactusSheet() {
  // cactus: 24x32 (2x1), anchor (12, 28), hitbox (-7, -10, 14, 12), idle [0,1] fps 2
  const sheet = new PixelCanvas(48, 32);
  for (let col = 0; col < 2; col += 1) {
    const fc = new PixelCanvas(24, 32);
    // Main trunk (x=9..14, y=7..27)
    fc.rect(9, 8, 6, 19, C.OLIVE);
    fc.vline(9, 8, 26, C.SPROUT);
    fc.vline(10, 7, 26, C.SPROUT);
    fc.vline(12, 8, 26, C.CYPRESS);
    fc.vline(14, 8, 26, C.CYPRESS);
    fc.hline(10, 13, 7, C.OLIVE);

    // Left high arm (x=4..8, y=10..18)
    fc.rect(5, 11, 3, 7, C.OLIVE);
    fc.vline(5, 11, 17, C.SPROUT);
    fc.rect(7, 16, 2, 3, C.OLIVE);

    // Right lower arm (x=15..19, y=13..21)
    fc.rect(16, 14, 3, 7, C.CYPRESS);
    fc.vline(16, 14, 20, C.OLIVE);
    fc.rect(15, 19, 2, 3, C.CYPRESS);

    fc.applyWarmSelOut(5, 28);
    drawGroundShadow(fc, 12, 28, 5.5);

    // Crisp prickly white/sand needle spines along silhouette!
    for (const [sx, sy] of [[3, 13], [3, 16], [8, 9], [15, 10], [20, 15], [20, 18], [7, 22], [16, 24]]) {
      fc.set(sx, sy, C.CREAM);
    }
    // Desert coral blossom on top pulsing gently between frames
    fc.rect(11, 5, 2, 2, C.ROSE);
    fc.set(11 + col, 5, C.GOLD_HI);
    if (col === 1) {
      fc.set(10, 5, C.ROSE);
      fc.set(13, 5, C.ROSE);
    }

    sheet.blit(fc, col * 24, 0);
  }
  return sheet;
}

function buildDustDevilSheet() {
  // dust_devil: 24x32 (3x1), anchor (12, 28), hitbox (-8, -10, 16, 12), spin [0,1,2] fps 10
  const sheet = new PixelCanvas(72, 32);
  for (let col = 0; col < 3; col += 1) {
    const fc = new PixelCanvas(24, 32);
    const phase = (col * Math.PI * 2) / 3;

    // Conical whirling sand tornado (y=5..28)
    for (let y = 5; y <= 27; y += 1) {
      const t = (27 - y) / 22; // 0 at narrow foot, 1 at wide top funnel
      const halfW = 1.8 + t * 6.5;
      const cx = 12 + Math.sin(y * 0.48 + phase) * (1.2 + t * 1.4);
      const x0 = Math.round(cx - halfW);
      const x1 = Math.round(cx + halfW);

      for (let x = x0; x <= x1; x += 1) {
        const band = (y + col * 2) % 4;
        const hex =
          x === x0 ? C.CREAM :
          x === x1 ? C.WOOD :
          band === 0 ? C.CREAM :
          band === 1 ? C.SAND : C.OCHRE;
        fc.set(x, y, hex);
      }
      // Warm dusty sel-out rim wisps
      if (y % 2 === 0) {
        fc.set(x0 - 1, y, C.WOOD);
        fc.set(x1 + 1, y, C.MUD);
      }
    }
    // Orbiting flying sand debris motes
    fc.set(4 + col * 3, 9, C.CREAM);
    fc.set(19 - col * 3, 13, C.MUD);
    fc.set(5 + ((col * 5) % 13), 20, C.OCHRE);
    fc.oval(12, 28, 4.5, 1.5, C.WOOD);

    sheet.blit(fc, col * 24, 0);
  }
  return sheet;
}

function buildWineTableSheet() {
  // wine_table: 32x32 (2x1), anchor (16, 28), hitbox (-13, -12, 26, 14), idle [0,1] fps 3
  const sheet = new PixelCanvas(64, 32);
  for (let col = 0; col < 2; col += 1) {
    const fc = new PixelCanvas(32, 32);
    fc.oval(16, 28, 12, 2.5, C.ESPRESSO);

    // Carved mahogany table legs & velvet mulberry/crimson tablecloth (x=4..27, y=12..27)
    fc.rect(5, 20, 3, 7, C.MUD);
    fc.rect(24, 20, 3, 7, C.MUD);
    fc.rect(4, 12, 24, 9, C.CRIMSON);
    fc.rect(4, 18, 24, 4, C.WINE);
    fc.hline(4, 27, 12, C.ROSE);
    fc.hline(4, 27, 21, C.GOLD);

    // Tall golden wine ewer/pitcher at left-center
    fc.rect(9, 7, 5, 7, C.GOLD);
    fc.vline(9, 7, 13, C.GOLD_HI);
    fc.hline(10, 12, 6, C.GOLD_HI);
    fc.rect(14, 8, 2, 4, C.GOLD_SH); // pitcher handle

    // Two ruby wine goblets at right
    for (const gx of [17, 22]) {
      fc.rect(gx, 9, 3, 3, C.GOLD);
      fc.set(gx + 1, 9, C.CRIMSON);
      fc.set(gx + 1, 12, C.GOLD_SH);
      fc.hline(gx, gx + 2, 13, C.GOLD);
    }

    // Overflowing purple/violet grape cluster spilling over front-center
    fc.oval(15, 15, 3, 2, C.VIOLET);
    fc.set(14, 14, C.ROSE);
    fc.set(16, 15, C.WINE);
    fc.set(15, 13, C.OLIVE);

    fc.applyWarmSelOut(4, 28);
    // Shimmering temptation glint
    const sx = col === 0 ? 10 : 23;
    const sy = col === 0 ? 5 : 8;
    fc.set(sx, sy, C.CREAM);
    fc.set(sx - 1, sy, C.GOLD_HI);
    fc.set(sx + 1, sy, C.GOLD_HI);

    sheet.blit(fc, col * 32, 0);
  }
  return sheet;
}

function buildFeastCartSheet() {
  // feast_cart: 32x32 (2x1), anchor (16, 28), hitbox (-13, -12, 26, 14), idle [0], roll [0,1] fps 8
  const sheet = new PixelCanvas(64, 32);
  for (let col = 0; col < 2; col += 1) {
    const fc = new PixelCanvas(32, 32);
    const bounce = col === 1 ? -1 : 0;
    fc.oval(16, 28, 12.5, 2.5, C.ESPRESSO);

    // Gilded wooden cart chassis + brass push-bar (x=3..28, y=12..23)
    fc.rect(5, 13 + bounce, 22, 9, C.WOOD);
    fc.hline(5, 26, 13 + bounce, C.GOLD);
    fc.rect(6, 15 + bounce, 20, 4, C.CRIMSON);
    fc.hline(6, 25, 19 + bounce, C.GOLD_SH);
    // Push handle on left
    fc.rect(2, 11 + bounce, 3, 2, C.GOLD_HI);
    fc.vline(4, 11 + bounce, 16 + bounce, C.GOLD);

    // Luxury golden dome cloche platter + wine amphora on top!
    fc.oval(14, 11 + bounce, 6, 4.5, C.GOLD);
    fc.oval(12.5, 9.5 + bounce, 3, 2.2, C.GOLD_HI);
    fc.rect(13, 6 + bounce, 2, 2, C.CREAM); // cloche knob
    fc.rect(21, 7 + bounce, 4, 6, C.WINE);
    fc.hline(22, 23, 6 + bounce, C.GOLD);

    // Two spoked wooden wheels (x=9 & x=22, y=21..27) rotating spokes between col 0 and col 1!
    for (const wx of [9, 22]) {
      fc.oval(wx, 24, 3.6, 3.6, C.MUD);
      fc.oval(wx, 24, 2.2, 2.2, C.OCHRE);
      if (col === 0) {
        fc.hline(wx - 2, wx + 2, 24, C.ESPRESSO);
        fc.vline(wx, 22, 26, C.ESPRESSO);
      } else {
        fc.set(wx - 1, 23, C.ESPRESSO);
        fc.set(wx + 1, 25, C.ESPRESSO);
        fc.set(wx + 1, 23, C.ESPRESSO);
        fc.set(wx - 1, 25, C.ESPRESSO);
      }
      fc.set(wx, 24, C.GOLD_HI);
    }

    fc.applyWarmSelOut(4, 28);
    sheet.blit(fc, col * 32, 0);
  }
  return sheet;
}

function buildLuxuryChestSheet() {
  const sheet = new PixelCanvas(48, 32);
  {
    const fc = new PixelCanvas(24, 32);
    fc.rect(4, 17, 16, 10, C.CRIMSON);
    fc.rect(14, 18, 6, 9, C.WINE);
    fc.rect(4, 13, 16, 4, C.ROSE);
    fc.rect(5, 12, 14, 2, C.CRIMSON);
    fc.vline(4, 13, 26, C.GOLD);
    fc.vline(19, 13, 26, C.GOLD_SH);
    fc.hline(4, 19, 17, C.GOLD);
    fc.hline(4, 19, 26, C.GOLD_SH);
    fc.rect(10, 16, 4, 4, C.GOLD_HI);
    fc.rect(11, 17, 2, 2, C.BRONZE);
    fc.applyWarmSelOut(9, 28);
    drawGroundShadow(fc, 12, 28, 7.5);
    fc.set(6, 10, C.GOLD_HI);
    fc.hline(5, 7, 11, C.GOLD_HI);
    fc.set(6, 12, C.GOLD_HI);
    sheet.blit(fc, 0, 0);
  }
  {
    const fc = new PixelCanvas(24, 32);
    fc.rect(4, 9, 16, 5, C.WINE);
    fc.hline(4, 19, 9, C.GOLD_SH);
    fc.rect(5, 14, 14, 4, C.ABYSS);
    fc.rect(4, 18, 16, 9, C.WINE);
    fc.vline(4, 18, 26, C.GOLD_SH);
    fc.vline(19, 18, 26, C.BRONZE);
    fc.hline(4, 19, 18, C.GOLD_SH);
    fc.rect(10, 18, 4, 3, C.BRONZE);
    fc.applyWarmSelOut(7, 28);
    drawGroundShadow(fc, 12, 28, 7.5);
    fc.oval(11, 11, 4, 3, C.COBBLE);
    fc.oval(14, 7, 3.5, 2.5, C.RAG);
    fc.oval(9, 5, 2.5, 2, C.VIOLET);
    fc.set(12, 3, C.STONE_HI);
    sheet.blit(fc, 24, 0);
  }
  return sheet;
}

function buildBanquetTableSheet() {
  const sheet = new PixelCanvas(96, 32);
  for (let col = 0; col < 2; col += 1) {
    const fc = new PixelCanvas(48, 32);
    fc.rect(5, 27, 38, 3, C.ESPRESSO);
    fc.rect(6, 20, 4, 8, C.WOOD);
    fc.rect(8, 20, 2, 8, C.MUD);
    fc.rect(38, 20, 4, 8, C.MUD);
    fc.rect(10, 20, 28, 4, C.MUD);
    fc.rect(4, 10, 40, 10, C.OCHRE);
    fc.hline(4, 43, 10, C.SAND);
    fc.hline(4, 43, 19, C.WOOD);
    fc.rect(14, 10, 20, 14, C.CREAM);
    fc.rect(16, 10, 16, 13, C.CRIMSON);
    fc.hline(14, 33, 23, C.GOLD);

    fc.oval(24, 14, 7, 3.2, C.GOLD);
    fc.oval(24, 13, 5.2, 2.6, C.WOOD);
    fc.oval(23, 12, 3.5, 1.6, C.OCHRE);
    fc.hline(19, 20, 12, C.CREAM);

    fc.oval(11, 15, 3.2, 2, C.SAND);
    fc.set(10, 14, C.CREAM);
    fc.oval(15, 12, 2.2, 1.5, C.OLIVE);
    fc.set(15, 12, C.ROSE);

    fc.rect(34, 9, 4, 6, C.WINE);
    fc.hline(35, 36, 8, C.GOLD);
    fc.set(35, 10, C.ROSE);
    fc.oval(39, 15, 2.5, 1.8, C.SPROUT);

    for (const cx of [7, 40]) {
      fc.vline(cx, 8, 12, C.GOLD);
      fc.hline(cx - 1, cx + 1, 12, C.GOLD_SH);
    }

    fc.applyWarmSelOut(4, 28);
    const tipShift = col === 0 ? 0 : 1;
    for (const cx of [7, 40]) {
      fc.set(cx, 7, C.CRIMSON);
      fc.set(cx, 6, C.GOLD);
      fc.set(cx + tipShift - (cx > 24 ? 1 : 0), 5, C.GOLD_HI);
      fc.set(cx, 6, C.GOLD_HI);
    }
    sheet.blit(fc, col * 48, 0);
  }
  return sheet;
}

function buildThroneSheet() {
  const sheet = new PixelCanvas(96, 48);
  for (let col = 0; col < 2; col += 1) {
    const fc = new PixelCanvas(48, 48);
    fc.rect(5, 39, 38, 5, C.STONE_HI);
    fc.hline(5, 42, 43, C.RAG);
    fc.rect(8, 35, 32, 4, C.STONE_HI);
    fc.hline(8, 39, 38, C.RAG);
    fc.rect(11, 31, 26, 4, C.STONE_HI);
    fc.rect(18, 31, 12, 13, C.CRIMSON);
    fc.vline(18, 31, 43, C.GOLD);
    fc.vline(29, 31, 43, C.GOLD);

    fc.rect(15, 8, 18, 23, C.GOLD);
    fc.rect(17, 6, 14, 3, C.GOLD_HI);
    fc.vline(15, 4, 8, C.GOLD_HI);
    fc.vline(23, 2, 7, C.GOLD_HI);
    fc.vline(24, 2, 7, C.GOLD);
    fc.vline(32, 4, 8, C.GOLD_SH);
    fc.rect(23, 5, 2, 2, C.CYAN);
    fc.set(15, 5, C.AZURE);
    fc.set(32, 5, C.AZURE);

    fc.rect(18, 11, 12, 13, C.WINE);
    fc.rect(19, 12, 10, 11, C.CRIMSON);
    fc.hline(19, 25, 12, C.ROSE);
    for (const [tx, ty] of [[21, 15], [26, 15], [23, 18], [21, 21], [26, 21]]) {
      fc.set(tx, ty, C.MULBERRY);
      fc.set(tx, ty - 1, C.ROSE);
    }
    fc.rect(16, 24, 16, 5, C.CRIMSON);
    fc.hline(17, 26, 24, C.ROSE);
    fc.hline(16, 31, 28, C.MULBERRY);
    fc.rect(13, 20, 4, 11, C.GOLD);
    fc.rect(13, 20, 3, 3, C.GOLD_HI);
    fc.rect(31, 20, 4, 11, C.GOLD_SH);
    fc.rect(31, 20, 3, 3, C.GOLD);

    fc.applyWarmSelOut(1, 45);
    if (col === 0) {
      fc.vline(16, 9, 18, C.GOLD_HI);
      fc.hline(17, 22, 7, C.GOLD_HI);
      fc.set(15, 3, C.GOLD_HI);
      fc.set(14, 21, C.GOLD_HI);
    } else {
      fc.vline(31, 10, 19, C.GOLD_HI);
      fc.hline(24, 30, 7, C.GOLD_HI);
      fc.set(23, 1, C.GOLD_HI);
      fc.hline(22, 24, 2, C.GOLD_HI);
      fc.set(32, 21, C.GOLD_HI);
    }
    sheet.blit(fc, col * 48, 0);
  }
  return sheet;
}

// Shared 3-frame Mirage Shimmer & Sand-Mote Dissolve Pipeline (48x48 -> 144x48)
function makeThreeFrameMirageSheet(base) {
  const sheet = new PixelCanvas(144, 48);
  sheet.blit(base, 0, 0);

  const wave = new PixelCanvas(48, 48);
  for (let y = 0; y < 48; y += 1) {
    const shift = Math.round(Math.sin(y * 0.65) * 1.6);
    for (let x = 0; x < 48; x += 1) {
      const c = base.get(x, y);
      if (c !== null) {
        wave.set(x + shift, y, (x + y) % 13 === 0 ? C.CYAN : c);
      }
    }
  }
  sheet.blit(wave, 48, 0);

  const diss = new PixelCanvas(48, 48);
  for (let y = 0; y < 48; y += 1) {
    const shift = (y % 2 === 0 ? 1 : -1) * (2 + (y % 3));
    for (let x = 0; x < 48; x += 1) {
      const c = base.get(x, y);
      if (c === null) continue;
      const hash = (x * 37 + y * 17) % 11;
      if (hash >= 5) continue;
      const moteCol = hash === 0 ? C.CYAN : hash === 1 ? C.AZURE : hash === 2 ? C.SAND : C.OCHRE;
      diss.set(x + shift, y - (hash % 2), moteCol);
    }
  }
  sheet.blit(diss, 96, 0);
  return sheet;
}

function buildMirageHouseSheet() {
  const base = new PixelCanvas(48, 48);
  base.oval(24, 41, 19, 4, C.SAND);
  base.oval(36, 40, 6, 2.5, C.AZURE);
  base.oval(35, 39.5, 3.5, 1.3, C.CYAN);

  base.oval(20, 16, 10, 6, C.OCHRE);
  base.oval(18, 14, 7, 4, C.SAND);
  base.hline(19, 21, 9, C.GOLD_HI);
  base.rect(9, 17, 22, 23, C.SAND);
  base.rect(24, 18, 7, 22, C.OCHRE);
  base.hline(8, 31, 17, C.CREAM);
  base.rect(17, 29, 6, 11, C.GOLD);
  base.rect(18, 28, 4, 12, C.GOLD_HI);
  base.rect(12, 22, 3, 4, C.GOLD_HI);
  base.rect(25, 22, 3, 4, C.GOLD);

  for (let y = 18; y <= 38; y += 1) {
    const tx = 36 + Math.round(Math.sin((y - 18) * 0.2) * 1.5);
    base.hline(tx, tx + 2, y, y % 2 === 0 ? C.WOOD : C.MUD);
  }
  base.oval(37, 15, 6, 3, C.OLIVE);
  base.hline(32, 37, 13, C.SPROUT);
  base.hline(38, 43, 14, C.CYPRESS);
  base.hline(31, 34, 16, C.OLIVE);
  base.hline(40, 44, 17, C.FOLIAGE);

  base.applyWarmSelOut(7, 44);
  base.hline(12, 18, 10, C.CYAN);
  base.set(7, 24, C.CYAN);
  base.set(42, 28, C.CYAN);
  return makeThreeFrameMirageSheet(base);
}

function buildMirageRoomSheet() {
  // Nostalgic mirage of warm childhood bedroom (bed + pillow + crimson quilt + glowing oil lamp + arched window)
  const base = new PixelCanvas(48, 48);
  base.oval(24, 41, 19, 4.5, C.CYAN);
  base.oval(24, 40.5, 17, 3.5, C.SAND);

  // Warm Judean cutaway stone wall backdrop (x=8..39, y=10..36)
  base.rect(9, 11, 30, 25, C.STONE_HI);
  base.hline(9, 38, 11, C.CREAM);
  base.rect(29, 14, 6, 9, C.NIGHT); // starry arched window
  base.rect(30, 15, 4, 7, C.INDIGO);
  base.set(32, 16, C.GOLD_HI);

  // Cozy wooden bed with plump cream pillow & festive crimson quilt (x=9..28, y=22..38)
  base.rect(9, 20, 3, 18, C.WOOD); // headboard
  base.rect(11, 25, 17, 11, C.CRIMSON);
  base.rect(11, 31, 17, 5, C.WINE);
  base.hline(11, 27, 25, C.GOLD);
  base.oval(14.5, 24.5, 3.2, 2, C.CREAM); // soft white pillow
  base.rect(26, 23, 3, 15, C.WOOD); // footboard

  // Bedside table + warm glowing amber oil lamp (x=31..38, y=24..37)
  base.rect(31, 28, 7, 9, C.WOOD);
  base.hline(31, 37, 28, C.OCHRE);
  base.rect(33, 24, 3, 4, C.GOLD);
  base.oval(34.5, 22, 2, 2.5, C.GOLD_HI);
  base.set(34, 22, C.CREAM);

  base.applyWarmSelOut(8, 44);
  base.hline(12, 22, 10, C.CYAN);
  base.set(6, 30, C.CYAN);
  base.set(41, 26, C.CYAN);
  return makeThreeFrameMirageSheet(base);
}

function buildMirageFoodSheet() {
  // Nostalgic mirage of steaming home-cooked feast table
  const base = new PixelCanvas(48, 48);
  base.oval(24, 41, 19, 4.5, C.CYAN);
  base.oval(24, 40.5, 17, 3.5, C.SAND);

  // Warm family wooden table + cream cloth (x=8..39, y=22..39)
  base.rect(11, 31, 4, 8, C.MUD);
  base.rect(33, 31, 4, 8, C.MUD);
  base.oval(24, 26, 15, 6.5, C.WOOD);
  base.oval(24, 25, 13, 5, C.CREAM);
  base.oval(24, 25, 11, 3.8, C.SAND);

  // Big steaming terracotta stew pot in center + braided bread loaves + fruit!
  base.oval(24, 22, 5.5, 4, C.SKIN_SH);
  base.oval(24, 20, 4.5, 2, C.OCHRE);
  base.hline(20, 28, 19, C.GOLD);
  // Golden bread loaves on left, figs/olives on right
  base.oval(14.5, 25, 3.5, 2, C.GOLD);
  base.hline(13, 16, 24, C.GOLD_HI);
  base.oval(33, 25, 3.2, 2, C.OLIVE);
  base.set(32, 24, C.CRIMSON);
  base.set(34, 25, C.ROSE);

  base.applyWarmSelOut(14, 44);
  // Rising warm cream & cyan steam ribbons above pot (y=6..17)!
  for (let sy = 7; sy <= 17; sy += 1) {
    const sx1 = 21 + Math.round(Math.sin(sy * 0.6) * 1.5);
    const sx2 = 27 + Math.round(Math.cos(sy * 0.6) * 1.5);
    base.set(sx1, sy, sy < 11 ? C.CYAN : C.CREAM);
    base.set(sx2, sy, sy < 11 ? C.CYAN : C.CREAM);
  }
  return makeThreeFrameMirageSheet(base);
}

function buildMirageSmileSheet() {
  // Dreamlike nostalgic vision of welcoming family (NO grey stone tombstone arch! Soft golden-cyan shimmer cloud!)
  const base = new PixelCanvas(48, 48);

  // Soft scalloped dreamlike mirage cloud aura (#A8E0E8 outer mist -> #FFF099 -> #FFF6E3 warm inner glow)
  base.oval(24, 25, 18, 14, C.CYAN);
  base.oval(14, 28, 8, 7, C.CYAN);
  base.oval(34, 28, 8, 7, C.CYAN);
  base.oval(24, 25, 15, 12, C.GOLD_HI);
  base.oval(24, 24, 11.5, 9.5, C.CREAM);

  // Warm half-body companion/household figure on right (x=27..36, y=18..37) smiling gently
  base.rect(28, 26, 8, 11, C.OLIVE);
  base.rect(30, 26, 4, 11, C.SAND);
  base.oval(32, 21, 3.8, 4, C.SKIN_MID);
  base.hline(29, 35, 17, C.BARK);
  base.hline(28, 35, 18, C.ESPRESSO);
  base.set(30, 21, C.ABYSS);
  base.set(33, 21, C.ABYSS);
  base.hline(31, 32, 23, C.ROSE);

  // Prominent half-body silver-bearded Father at center-left (x=13..29, y=12..38) with BOTH ARMS OPEN WIDE!
  base.rect(16, 24, 12, 14, C.CRIMSON);
  base.rect(19, 24, 6, 14, C.CREAM);
  // Wide welcoming arms & open hands!
  base.rect(9, 23, 7, 4, C.ROSE);
  base.rect(7, 22, 3, 3, C.SKIN_HI);
  base.rect(28, 24, 6, 4, C.CRIMSON);
  base.rect(33, 23, 3, 3, C.SKIN_HI);

  // Expressive smiling face & soft rounded white beard
  base.oval(22, 18, 5.5, 5.5, C.CREAM);
  base.rect(18, 15, 8, 5, C.SKIN_HI);
  // Happy welcoming eyes & warm smile nestled in white beard
  base.hline(19, 20, 17, C.BARK);
  base.hline(24, 25, 17, C.BARK);
  base.set(20, 18, C.ABYSS);
  base.set(24, 18, C.ABYSS);
  base.set(18, 19, C.ROSE);
  base.set(26, 19, C.ROSE);
  base.hline(21, 23, 20, C.CRIMSON);

  // Soft swirling sand & cyan mirage mist along bottom (melting dreamlike into desert floor)
  base.oval(24, 39, 17, 3.5, C.SAND);
  base.oval(16, 40, 8, 2, C.CYAN);
  base.oval(32, 40, 8, 2, C.CYAN);
  for (const [gx, gy] of [[7, 16], [40, 15], [11, 11], [36, 11]]) {
    base.set(gx, gy, C.CYAN);
    base.set(gx + 1, gy, C.GOLD_HI);
  }

  return makeThreeFrameMirageSheet(base);
}

function buildSwitchPlateSheet() {
  // switch_plate: 24x24 (2x1), anchor (12, 16), hitbox (-8, -8, 16, 12), unpressed [0], pressed [1]
  const sheet = new PixelCanvas(48, 24);

  // Col 0: Unpressed raised bronze & olive stone plate
  {
    const fc = new PixelCanvas(24, 24);
    fc.rect(2, 5, 20, 15, C.INK);
    fc.rect(3, 6, 18, 13, C.COBBLE);
    // Raised 3D plate top (y=6..14) + front bevel face (y=15..17)
    fc.rect(5, 6, 14, 9, C.GOLD_SH);
    fc.hline(5, 18, 6, C.GOLD_HI);
    fc.rect(6, 7, 12, 7, C.GOLD);
    fc.rect(5, 15, 14, 3, C.BRONZE);
    // Olive emblem in center
    fc.rect(10, 9, 4, 3, C.CYPRESS);
    fc.hline(11, 12, 9, C.OLIVE);
    sheet.blit(fc, 0, 0);
  }

  // Col 1: Pressed flush with glowing sprout-green & gold activation rune!
  {
    const fc = new PixelCanvas(24, 24);
    fc.rect(2, 5, 20, 15, C.INK);
    fc.rect(3, 6, 18, 13, C.COBBLE);
    fc.hline(3, 20, 6, C.ESPRESSO);
    // Depressed flush plate (y=8..17)
    fc.rect(5, 8, 14, 9, C.OLIVE);
    fc.rect(6, 9, 12, 7, C.SPROUT);
    fc.rect(9, 11, 6, 3, C.GOLD_HI);
    fc.hline(10, 13, 12, C.CREAM);
    sheet.blit(fc, 24, 0);
  }

  return sheet;
}

function buildGateDoorSheet() {
  // gate_door: 32x32 (2x1), anchor (16, 28), hitbox (-16, -14, 32, 16), closed [0], open [1]
  // Spans FULL 32px width (x=0..31) to guarantee ZERO side gap in 2-tile N-S choke points (ART_BIBLE §3.2)!
  const sheet = new PixelCanvas(64, 32);

  const drawArchFrame = (fc, isOpen) => {
    // Left & right solid stone piers (x=0..4 and x=27..31, y=2..29)
    for (const [px0, px1] of [[0, 4], [27, 31]]) {
      fc.rect(px0, 2, 5, 27, C.INK);
      fc.rect(px0 + 1, 3, 3, 25, C.STONE_HI);
      fc.hline(px0 + 1, px1 - 1, 3, C.CREAM);
      fc.hline(px0, px1, 11, C.COBBLE);
      fc.hline(px0, px1, 20, C.COBBLE);
      fc.hline(px0, px1, 28, C.ESPRESSO);
    }
    // Overhead arched stone lintel (x=0..31, y=0..8)
    fc.rect(0, 1, 32, 7, C.INK);
    fc.rect(1, 2, 30, 5, C.STONE_HI);
    fc.hline(2, 29, 2, C.CREAM);
    // Keystone indicator gem at center top (x=14..17, y=2..6)
    fc.rect(13, 1, 6, 6, C.GOLD_SH);
    fc.rect(14, 2, 4, 4, isOpen ? C.SPROUT : C.CRIMSON);
    fc.set(14, 2, isOpen ? C.CREAM : C.ROSE);
  };

  // Col 0: Closed iron-bound oak double gate + golden lock beam
  {
    const fc = new PixelCanvas(32, 32);
    drawArchFrame(fc, false);
    fc.rect(5, 8, 22, 21, C.INK);
    fc.rect(6, 8, 9, 19, C.WOOD);
    fc.rect(17, 8, 9, 19, C.WOOD);
    for (const bx of [8, 12, 19, 23]) {
      fc.vline(bx, 8, 26, C.MUD);
    }
    // Iron studded straps + heavy golden lock crossbar
    fc.hline(6, 25, 11, C.COBBLE);
    fc.hline(6, 25, 23, C.COBBLE);
    fc.rect(8, 16, 16, 3, C.GOLD);
    fc.hline(8, 23, 16, C.GOLD_HI);
    fc.hline(5, 26, 28, C.ESPRESSO);
    sheet.blit(fc, 0, 0);
  }

  // Col 1: Open! Doors swung inward flush against piers, central 18px passage completely open!
  {
    const fc = new PixelCanvas(32, 32);
    drawArchFrame(fc, true);
    // Open wooden door leaves tucked against inner stone piers (x=5..6 and x=25..26)
    fc.rect(5, 8, 2, 20, C.MUD);
    fc.vline(6, 8, 27, C.OCHRE);
    fc.rect(25, 8, 2, 20, C.MUD);
    fc.vline(25, 8, 27, C.OCHRE);
    sheet.blit(fc, 32, 0);
  }

  return sheet;
}

function buildCrumbleTileSheet() {
  // crumble_tile: 16x16 (3x1), anchor (8, 8), hitbox (-7, -7, 14, 14), intact [0], shaking [0,1], open_pit [2]
  const sheet = new PixelCanvas(48, 16);

  // Col 0: Intact cracked slab
  {
    const fc = new PixelCanvas(16, 16);
    fc.rect(0, 0, 16, 16, C.MUD);
    fc.rect(1, 1, 14, 14, C.OCHRE);
    fc.hline(1, 13, 1, C.SAND);
    for (const [cx, cy] of [[4, 4], [5, 5], [6, 5], [7, 6], [8, 7], [9, 7], [10, 8], [11, 10], [6, 8], [5, 10]]) {
      fc.set(cx, cy, C.ESPRESSO);
    }
    sheet.blit(fc, 0, 0);
  }

  // Col 1: Shaking slab — recessed #6E472B/#4E393B stone-rim edges + jagged dark interior fissures (NO black square!)
  {
    const fc = new PixelCanvas(16, 16);
    fc.rect(0, 0, 16, 16, C.MUD);
    fc.rect(1, 1, 14, 14, C.BARK);
    // Four shifted irregular stone slabs with jagged dark interior fissures between them
    fc.rect(1, 2, 6, 5, C.OCHRE);
    fc.hline(2, 6, 2, C.SAND);
    fc.rect(9, 1, 6, 6, C.SAND);
    fc.rect(2, 9, 5, 6, C.WOOD);
    fc.rect(8, 9, 6, 5, C.OCHRE);
    // Jagged dark interior fissure veins
    for (const [fx, fy] of [[7, 2], [8, 3], [7, 4], [8, 5], [7, 6], [6, 7], [7, 7], [8, 7], [9, 8], [7, 10], [7, 12], [4, 8], [12, 8]]) {
      fc.set(fx, fy, C.INK);
    }
    fc.set(7, 7, C.ABYSS);
    fc.set(8, 6, C.ABYSS);
    // Popping dust chips
    fc.set(3, 1, C.CREAM);
    fc.set(13, 14, C.SAND);
    sheet.blit(fc, 16, 0);
  }

  // Col 2: Collapsed open abyss pit with prominent 3px bevelled 3/4 upper cliff-lip!
  {
    const fc = new PixelCanvas(16, 16);
    fc.rect(0, 0, 16, 16, C.MUD);
    fc.oval(7.5, 8.5, 7, 6.5, C.INK);
    fc.oval(7.5, 9.8, 6.2, 5, C.ABYSS);
    // 3px bevelled 3/4 upper cliff-lip overhanging the abyss!
    fc.hline(3, 12, 1, C.SAND);
    fc.hline(2, 13, 2, C.OCHRE);
    fc.hline(2, 13, 3, C.WOOD);
    fc.hline(3, 12, 4, C.MUD);
    fc.set(5, 4, C.BARK);
    fc.set(10, 4, C.BARK);
    sheet.blit(fc, 32, 0);
  }

  return sheet;
}

function buildTrapAmbushSheet() {
  // trap_ambush: 24x24 (3x1), anchor (12, 16), hitbox (-8, -8, 16, 16), armed [0], telegraph [0,1], triggered [2]
  const sheet = new PixelCanvas(72, 24);

  const drawRuffledStraw = (fc, oy, spread) => {
    fc.oval(12, 17, 9 + spread, 3, C.MUD);
    fc.oval(12, oy + 4, 8 + spread, 5, C.WOOD);
    fc.oval(12, oy + 3, 7 + spread, 4, C.OCHRE);
    // Jagged crisscrossing straw wisps & protruding stalks (NOT a smooth shiny bun!)
    const stalks = [
      [5, oy + 3, 4, C.SAND], [10, oy + 1, 5, C.SAND], [14, oy + 2, 4, C.OCHRE],
      [7, oy + 5, 5, C.SAND], [12, oy + 4, 5, C.CREAM], [6, oy + 7, 4, C.OCHRE],
      [13, oy + 6, 5, C.SAND], [8, oy, 2, C.SAND], [15, oy, 2, C.SAND],
    ];
    for (const [sx, sy, len, col] of stalks) {
      fc.hline(sx, sx + len - 1, sy, col);
    }
    // Irregular straw tips jutting out at edges
    fc.set(4 - spread, oy + 4, C.SAND);
    fc.set(19 + spread, oy + 5, C.OCHRE);
    fc.set(11, oy - 1, C.CREAM);
  };

  // Col 0: Armed ruffled haystack/brush mound
  {
    const fc = new PixelCanvas(24, 24);
    drawRuffledStraw(fc, 9, 0);
    fc.applyWarmSelOut(5, 20);
    sheet.blit(fc, 0, 0);
  }

  // Col 1: Telegraph — ruffled straw parting around a jagged shadow crevice (NO rectangular robot visor!)
  {
    const fc = new PixelCanvas(24, 24);
    drawRuffledStraw(fc, 8, 1);
    // Irregular jagged shadow crevice tucked beneath overhanging straw wisps
    fc.hline(9, 11, 13, C.INK);
    fc.hline(13, 15, 13, C.INK);
    fc.hline(8, 15, 14, C.ABYSS);
    fc.set(12, 13, C.OCHRE); // overhanging straw strand breaking up any visor shape!
    fc.set(10, 12, C.SAND);
    fc.set(14, 12, C.SAND);
    // Two tiny glinting ambush eyes nestled inside the irregular crevice
    fc.set(10, 14, C.GOLD_HI);
    fc.set(14, 14, C.GOLD_HI);
    fc.applyWarmSelOut(4, 20);
    for (const [sx, sy] of [[3, 6], [20, 5], [5, 9], [19, 9], [12, 3]]) {
      fc.set(sx, sy, C.GOLD_HI);
    }
    sheet.blit(fc, 24, 0);
  }

  // Col 2: Triggered burst-open ruffled straw crater
  {
    const fc = new PixelCanvas(24, 24);
    fc.oval(12, 15, 9.5, 4.5, C.WOOD);
    fc.oval(12, 15, 6, 2.8, C.ESPRESSO);
    for (const [dx, dy] of [[3, 12], [18, 11], [5, 18], [17, 18], [10, 10], [14, 10]]) {
      fc.hline(dx, dx + 2, dy, C.SAND);
    }
    fc.applyWarmSelOut(8, 21);
    sheet.blit(fc, 48, 0);
  }

  return sheet;
}

// ============================================================================
// 5B. V3.1 12-Gimmick Suite Sprite Builders (#29..#38 in ART_BIBLE.md v3.1 §3.1)
// ============================================================================

function buildTimedSwitchSheet() {
  // #29 timed_switch: 24x24 (2x1), anchor (12, 16), hitbox (-8, -8, 16, 12)
  // unpressed: [0], ticking: [0,1] idle 1 fps 8 — Golden Hourglass floor plate!
  const sheet = new PixelCanvas(48, 24);

  // Col 0: Unpressed raised bronze/mulberry plate with golden hourglass emblem
  {
    const fc = new PixelCanvas(24, 24);
    fc.rect(2, 5, 20, 15, C.INK);
    fc.rect(3, 6, 18, 13, C.BARK);
    fc.rect(5, 5, 14, 10, C.BRONZE);
    fc.hline(5, 18, 5, C.GOLD);
    fc.rect(6, 6, 12, 8, C.MULBERRY);
    fc.rect(5, 15, 14, 3, C.ESPRESSO);
    // Crisp sculpted hourglass in center (x=9..14, y=7..13)
    fc.hline(9, 14, 7, C.GOLD_HI);
    fc.hline(10, 13, 8, C.GOLD);
    fc.hline(10, 13, 9, C.OCHRE);
    fc.hline(11, 12, 10, C.GOLD_HI);
    fc.hline(10, 13, 11, C.BRONZE);
    fc.hline(10, 13, 12, C.GOLD_SH);
    fc.hline(9, 14, 13, C.GOLD);
    sheet.blit(fc, 0, 0);
  }

  // Col 1: Ticking depressed plate with blazing hourglass & corner countdown pips!
  {
    const fc = new PixelCanvas(24, 24);
    fc.rect(2, 5, 20, 15, C.INK);
    fc.rect(3, 6, 18, 13, C.BARK);
    fc.hline(3, 20, 6, C.ABYSS);
    fc.rect(5, 7, 14, 10, C.CRIMSON);
    fc.rect(6, 8, 12, 8, C.WINE);
    // Glowing active hourglass streaming golden sand
    fc.hline(9, 14, 8, C.CREAM);
    fc.hline(10, 13, 9, C.GOLD_HI);
    fc.hline(11, 12, 10, C.CREAM);
    fc.hline(11, 12, 11, C.GOLD_HI);
    fc.hline(10, 13, 12, C.GOLD_HI);
    fc.hline(10, 13, 13, C.GOLD);
    fc.hline(9, 14, 14, C.CREAM);
    // 4 glowing countdown pips in corners
    for (const [px, py] of [[6, 8], [17, 8], [6, 15], [17, 15]]) {
      fc.set(px, py, C.GOLD_HI);
    }
    sheet.blit(fc, 24, 0);
  }

  return sheet;
}

function buildTimedGateSheet() {
  // #30 timed_gate: 32x32 (2x1), anchor (16, 28), hitbox (-16, -14, 32, 16)
  // Full 32px Zero Side-Gap bronze portcullis with amber hourglass/clock crest!
  const sheet = new PixelCanvas(64, 32);

  const drawBronzeArch = (fc, isOpen) => {
    // Fluted dark-bronze & gold piers (x=0..4 and x=27..31)
    for (const [px0, px1] of [[0, 4], [27, 31]]) {
      fc.rect(px0, 2, 5, 27, C.INK);
      fc.rect(px0 + 1, 3, 3, 25, C.BRONZE);
      fc.vline(px0 + 1, 3, 27, C.OCHRE);
      fc.hline(px0 + 1, px1 - 1, 3, C.GOLD);
      fc.hline(px0, px1, 12, C.ESPRESSO);
      fc.hline(px0, px1, 21, C.ESPRESSO);
      fc.hline(px0, px1, 28, C.INK);
    }
    // Overhead bronze lintel (x=0..31, y=1..8)
    fc.rect(0, 1, 32, 7, C.INK);
    fc.rect(1, 2, 30, 5, C.BRONZE);
    fc.hline(2, 29, 2, C.GOLD);
    // Circular Amber Clockwork / Hourglass Crest at Crown (x=11..20, y=0..8)
    fc.oval(15.5, 4, 4.8, 4.2, C.INK);
    fc.oval(15.5, 4, 3.8, 3.2, C.GOLD);
    fc.oval(15.5, 4, 2.5, 2.2, isOpen ? C.SPROUT : C.MULBERRY);
    // Clock hands / hourglass gleam inside crest
    fc.vline(15, 2, 4, C.CREAM);
    fc.hline(15, 17, 4, isOpen ? C.GOLD_HI : C.CRIMSON);
  };

  // Col 0: Closed bronze spear portcullis + amber countdown lock bar
  {
    const fc = new PixelCanvas(32, 32);
    drawBronzeArch(fc, false);
    fc.rect(5, 8, 22, 21, C.ABYSS);
    // 5 vertical bronze portcullis bars with silver spear tips
    for (const bx of [7, 11, 15, 19, 23]) {
      fc.vline(bx, 8, 25, C.GOLD_SH);
      fc.vline(bx + 1, 8, 25, C.BRONZE);
      fc.set(bx, 26, C.STONE_HI);
      fc.set(bx + 1, 26, C.RAG);
      fc.set(bx, 27, C.CREAM);
    }
    // Horizontal riveted crossbeams + amber seal
    fc.rect(5, 11, 22, 2, C.BRONZE);
    fc.rect(5, 16, 22, 3, C.GOLD_SH);
    fc.hline(6, 25, 16, C.GOLD_HI);
    fc.rect(13, 15, 6, 5, C.CRIMSON);
    fc.rect(14, 16, 4, 3, C.GOLD_HI);
    fc.hline(5, 26, 28, C.INK);
    sheet.blit(fc, 0, 0);
  }

  // Col 1: Open! Portcullis raised into lintel, wide central passage clear!
  {
    const fc = new PixelCanvas(32, 32);
    drawBronzeArch(fc, true);
    // Raised spear tips peeking 2px under lintel (y=8..9)
    for (const bx of [7, 11, 15, 19, 23]) {
      fc.set(bx, 8, C.GOLD);
      fc.set(bx, 9, C.CREAM);
    }
    // Side bronze guide rails flush against piers
    fc.vline(5, 8, 27, C.BRONZE);
    fc.vline(26, 8, 27, C.BRONZE);
    sheet.blit(fc, 32, 0);
  }

  return sheet;
}

function buildSlipperyPuddleSheet() {
  // #31 slippery_puddle: 16x16 (2x2 = 32x32), anchor (8, 8), hitbox (-8, -8, 16, 16)
  // row 0: wine [0,1] fps 3; row 1: mud [0,1] fps 2 (seamless tileable!)
  const sheet = new PixelCanvas(32, 32);

  for (let col = 0; col < 2; col += 1) {
    const shift = col * 3;

    // Row 0: Stage 1 Spilled Banquet Wine Gloss
    const wine = new PixelCanvas(16, 16);
    wine.rect(0, 0, 16, 16, C.WINE);
    wine.oval(5, 5, 4.5, 3.2, C.CRIMSON);
    wine.oval(12, 12, 4.5, 3.2, C.MULBERRY);
    wine.oval(12, 4, 3.0, 2.0, C.CRIMSON);
    wine.oval(4, 12, 3.2, 2.0, C.MULBERRY);
    // Diagonal wet specular sheen streaks
    for (let i = 0; i < 5; i += 1) {
      wine.set((2 + i + shift) % 16, (6 - Math.floor(i / 2) + 16) % 16, C.ROSE);
      wine.set((9 + i + shift) % 16, (13 - Math.floor(i / 2) + 16) % 16, C.ROSE);
    }
    wine.set((4 + shift) % 16, 5, C.CREAM);
    wine.set((11 + shift) % 16, 12, C.GOLD_HI);
    sheet.blit(wine, col * 16, 0);

    // Row 1: Stage 2 Slick Pigpen Mud Gloss
    const mud = new PixelCanvas(16, 16);
    mud.rect(0, 0, 16, 16, C.MUD);
    mud.oval(5, 6, 4.8, 3.2, C.BARK);
    mud.oval(12, 11, 4.5, 3.2, C.WOOD);
    mud.oval(4, 13, 3.2, 2.0, C.WOOD);
    for (let i = 0; i < 5; i += 1) {
      mud.set((3 + i + shift) % 16, (4 + Math.floor(i / 2)) % 16, C.OCHRE);
      mud.set((9 + i + shift) % 16, (11 + Math.floor(i / 2)) % 16, C.OCHRE);
    }
    mud.set((5 + shift) % 16, 4, C.SAND);
    mud.set((11 + shift) % 16, 11, C.CREAM);
    sheet.blit(mud, col * 16, 16);
  }

  return sheet;
}

function buildCurrentTileSheet() {
  // #32 current_tile: 16x16 (3x4 = 48x64), anchor (8, 8), hitbox (-8, -8, 16, 16)
  // rows 0..3: down, left, right, up; frames [0,1,2] fps 8
  // Open/transparent background + zero side canal rails + clean modulo-16 wrapped warm chevrons
  // so multi-tile zones tile seamlessly in X & Y over both Stage 2 mud sluices and Stage 3 sand streams!
  const sheet = new PixelCanvas(48, 64);

  const buildUpCurrentFrame = (phasePx) => {
    const fc = new PixelCanvas(16, 16);

    // Primary bold chevron (x = 3..12 -> 3px clear of left/right tile seams!)
    const tip1 = (15 - (phasePx % 16) + 16) % 16;
    for (let dx = -4; dx <= 5; dx += 1) {
      // Symmetric 10px wide chevron centered at x = 7.5 (dx = -4..5 -> x = 3..12, dist = 0..4)
      const dist = dx <= 0 ? -dx : dx - 1; // 4,3,2,1,0,0,1,2,3,4
      const x = 7 + dx;
      const yMain = (tip1 + dist) % 16;
      const yGlow = (yMain + 1) % 16;
      const yShadow = (yMain + 2) % 16;

      fc.set(x, yShadow, C.ESPRESSO);
      fc.set(x, yGlow, dist <= 1 ? C.CYAN : C.OCHRE);
      fc.set(x, yMain, dist === 0 ? C.CREAM : dist <= 2 ? C.GOLD_HI : C.SAND);
    }

    // Secondary smaller trailing ripple chevron 8px behind (x = 5..10 -> 5px clear of side seams!)
    const tip2 = (15 - ((phasePx + 8) % 16) + 16) % 16;
    for (let dx = -2; dx <= 3; dx += 1) {
      const dist = dx <= 0 ? -dx : dx - 1; // 2,1,0,0,1,2
      const x = 7 + dx;
      const yMain = (tip2 + dist) % 16;
      const yShadow = (yMain + 1) % 16;

      fc.set(x, yShadow, C.BARK);
      fc.set(x, yMain, dist === 0 ? C.CYAN : C.SAND);
    }

    // Subtle open-water / sand-stream current flecks (never touching seams)
    fc.set(2, (tip1 + 6) % 16, C.OCHRE);
    fc.set(13, (tip2 + 5) % 16, C.CYAN);
    return fc;
  };

  const rotateFromUp = (upCanvas, dir) => {
    const dst = new PixelCanvas(16, 16);
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const hex = upCanvas.get(x, y);
        if (hex === null) continue;
        if (dir === 'up') dst.set(x, y, hex);
        else if (dir === 'down') dst.set(15 - x, 15 - y, hex);
        else if (dir === 'left') dst.set(y, 15 - x, hex);
        else if (dir === 'right') dst.set(15 - y, x, hex);
      }
    }
    return dst;
  };

  const phases = [0, 5, 11];
  const dirs = ['down', 'left', 'right', 'up'];
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const upFrame = buildUpCurrentFrame(phases[col]);
      const oriented = rotateFromUp(upFrame, dirs[row]);
      sheet.blit(oriented, col * 16, row * 16);
    }
  }

  return sheet;
}

function buildHayShelterSheet() {
  // #34 hay_shelter: 32x32 (2x2 = 64x64), anchor (16, 26), hitbox (-14, -12, 28, 16)
  // Row 0 (Stage 1 Grand Temple): curtain_idle [0], curtain_occupied [1] (crimson-gold silk drapery!)
  // Row 1 (Stage 2 Pigpen): hay_idle [0], hay_occupied [1] (warm ochre straw haystack!)
  const sheet = new PixelCanvas(64, 64);

  // --- Row 0: Royal Crimson-Gold Banquet Drapery Shelter ---
  for (let col = 0; col < 2; col += 1) {
    const occupied = col === 1;
    const fc = new PixelCanvas(32, 32);
    fc.oval(16, 26.5, 13, 2.5, C.ESPRESSO);

    // Ornate golden cornice rod & lotus finials (x=2..29, y=3..6)
    fc.hline(3, 28, 4, C.GOLD_HI);
    fc.hline(3, 28, 5, C.GOLD);
    fc.rect(2, 3, 2, 4, C.GOLD_HI);
    fc.rect(28, 3, 2, 4, C.GOLD);
    // Scalloped golden valance along top (y=6..8)
    fc.rect(4, 6, 24, 3, C.WINE);
    for (let vx = 5; vx <= 25; vx += 4) {
      fc.rect(vx, 6, 2, 2, C.GOLD);
      fc.set(vx, 8, C.GOLD_HI);
    }

    if (!occupied) {
      // Col 0 (`curtain_idle`): Parted velvet drapes revealing cozy shadowed sanctuary alcove!
      fc.rect(10, 9, 12, 17, C.ABYSS);
      fc.rect(12, 10, 8, 15, C.INK);
      // Left & Right pleated crimson drapes tied back with golden cords
      for (let y = 9; y <= 25; y += 1) {
        const pinch = y >= 15 && y <= 18 ? 1 : 0;
        const lw = 7 - pinch;
        fc.hline(4, 4 + lw, y, C.CRIMSON);
        fc.set(5, y, C.ROSE);
        fc.set(4 + lw, y, C.MULBERRY);

        fc.hline(27 - lw, 27, y, C.CRIMSON);
        fc.set(27 - lw, y, C.MULBERRY);
        fc.set(26, y, C.WINE);
      }
      // Golden tie-back cords & tassels
      fc.hline(4, 10, 16, C.GOLD);
      fc.vline(10, 17, 19, C.GOLD_HI);
      fc.hline(21, 27, 16, C.GOLD);
      fc.vline(21, 17, 19, C.GOLD_HI);
      // Gold brocade bottom trim
      fc.hline(4, 11, 25, C.GOLD);
      fc.hline(20, 27, 25, C.GOLD);
    } else {
      // Col 1 (`curtain_occupied`): Crimson velvet folds parted around a 6px shadowed interior gap
      // with two crisp #FFF6E3 peeking eyes sitting strictly INSIDE the dark gap (zero keyhole/T-bar!)
      fc.rect(12, 9, 8, 17, C.INK);
      fc.rect(13, 10, 6, 15, C.ABYSS);

      for (let y = 9; y <= 25; y += 1) {
        // Soft curved drape edges bowing gently open around y=13..18 where the player peeks out
        const innerGapHalf = y >= 13 && y <= 18 ? 3 : 2; // x=13..18 (6px dark gap!) at eye level
        const leftInner = 15 - innerGapHalf;
        const rightInner = 16 + innerGapHalf;

        fc.hline(4, leftInner, y, C.CRIMSON);
        fc.set(5, y, C.ROSE);
        fc.set(8, y, C.WINE);
        fc.set(leftInner, y, C.MULBERRY);

        fc.hline(rightInner, 27, y, C.CRIMSON);
        fc.set(rightInner, y, C.MULBERRY);
        fc.set(22, y, C.ROSE);
        fc.set(25, y, C.WINE);
      }

      // Subtle prodigal head shadow contour & two crisp #FFF6E3 peeking eyes INSIDE the 6px dark gap!
      fc.hline(14, 17, 13, C.BARK);
      fc.set(14, 15, C.CREAM);
      fc.set(17, 15, C.CREAM);
      fc.set(14, 16, C.SKIN_SH);
      fc.set(17, 16, C.SKIN_SH);

      // Side golden tie-cords & continuous gold brocade bottom hem (no center T-bar!)
      fc.hline(4, 9, 17, C.GOLD);
      fc.hline(22, 27, 17, C.GOLD);
      fc.hline(4, 13, 25, C.GOLD);
      fc.hline(18, 27, 25, C.GOLD);
    }

    fc.applyWarmSelOut(2, 27);
    sheet.blit(fc, col * 32, 0);
  }

  // --- Row 1: Stage 2 Cozy Golden-Ochre Haystack Shelter ---
  for (let col = 0; col < 2; col += 1) {
    const occupied = col === 1;
    const fc = new PixelCanvas(32, 32);
    const puff = occupied ? 1 : 0;

    fc.oval(16, 25.5, 13.5, 3, C.MUD);
    fc.oval(16, 19 - puff, 13, 7.5, C.WOOD);
    fc.oval(16, 17 - puff, 11.5, 6.8, C.OCHRE);
    fc.oval(15, 14 - puff, 8.5, 5.0, C.SAND);
    fc.oval(14.5, 11.5 - puff, 5.0, 2.8, C.CREAM);

    // Layered crisscrossing golden straw stalks & protruding wisps
    const sheaves = [
      [6, 18, 6, C.SAND], [19, 17, 7, C.SAND], [8, 14, 6, C.CREAM],
      [16, 13, 6, C.SAND], [5, 21, 7, C.OCHRE], [20, 21, 6, C.OCHRE],
      [11, 10 - puff, 5, C.CREAM], [16, 11 - puff, 5, C.SAND],
    ];
    for (const [sx, sy, len, hex] of sheaves) {
      fc.hline(sx, sx + len - 1, sy, hex);
    }
    for (const [tx, ty] of [[2, 20], [29, 19], [4, 15], [27, 14], [12, 7 - puff], [19, 8 - puff]]) {
      fc.set(tx, ty, C.SAND);
    }

    if (!occupied) {
      // Col 0 (`hay_idle`): Warm dark thatch hollow (#6E472B / #4E393B — NEVER a pitch-black pit hole!)
      fc.oval(16, 21.5, 4.8, 2.8, C.MUD);
      fc.oval(16, 22.0, 3.4, 1.8, C.BARK);
      fc.hline(12, 19, 19, C.OCHRE);
      fc.hline(13, 15, 20, C.WOOD);
      fc.hline(17, 19, 20, C.WOOD);
      fc.hline(14, 17, 23, C.MUD);
    } else {
      // Col 1 (`hay_occupied`): Cozy shadowed thatch pocket framing two crisp #FFF6E3 peeking eyes!
      fc.oval(16, 21.2, 4.8, 2.8, C.BARK);
      fc.oval(16, 21.2, 3.6, 2.0, C.INK);
      fc.hline(12, 19, 18, C.SAND);
      fc.set(15, 19, C.OCHRE);
      fc.set(14, 21, C.CREAM);
      fc.set(17, 21, C.CREAM);
      fc.set(9, 8, C.GOLD_HI);
      fc.set(22, 9, C.GOLD_HI);
    }

    fc.applyWarmSelOut(5, 27);
    sheet.blit(fc, col * 32, 32);
  }

  return sheet;
}

function buildRollingBarrelSheet() {
  // #35 rolling_barrel: 24x24 (4x2 = 96x48), anchor (12, 18), hitbox (-9, -9, 18, 14)
  // Row 0: roll_cask [0,1,2,3] fps 12 (Stage 1 oak wine cask)
  // Row 1: roll_boulder [0,1,2,3] fps 12 (Stage 2/3 sandstone boulder)
  const sheet = new PixelCanvas(96, 48);

  // Row 0: Spinning Oak Wine Cask
  for (let col = 0; col < 4; col += 1) {
    const fc = new PixelCanvas(24, 24);
    fc.oval(12, 19, 8.5, 2.2, C.ESPRESSO);

    // Barrel cylinder body (x=4..19, y=6..18)
    fc.oval(11.5, 12, 8.2, 6.5, C.MUD);
    fc.oval(11.5, 11.5, 7.4, 5.6, C.WOOD);
    fc.hline(6, 17, 7, C.OCHRE);
    fc.hline(5, 18, 8, C.OCHRE);

    // Rotating horizontal stave seams (scrolling 2px per frame!)
    for (let sy = 7; sy <= 16; sy += 1) {
      if ((sy + col) % 3 === 0) {
        fc.hline(5, 18, sy, C.MUD);
      }
    }

    // Twin iron/brass barrel hoops at x=6..7 and x=16..17
    for (const hx of [6, 16]) {
      fc.vline(hx, 6, 17, C.COBBLE);
      fc.vline(hx + 1, 6, 17, C.STONE_HI);
      fc.set(hx, 8 + (col % 3) * 3, C.GOLD_HI); // rotating brass rivet!
    }

    // Crimson wine bung plug orbiting vertically across the 4 frames!
    const bungY = [8, 11, 15, 6][col];
    if (bungY <= 15) {
      fc.rect(11, bungY, 2, 2, C.CRIMSON);
      fc.set(11, bungY, C.ROSE);
    }

    fc.applyWarmSelOut(4, 20);
    sheet.blit(fc, col * 24, 0);
  }

  // Row 1: Tumbling Faceted Sandstone Boulder (rotating 90 deg per frame!)
  const facets = [
    [[9, 8], [15, 13]],
    [[14, 9], [9, 14]],
    [[14, 14], [8, 10]],
    [[9, 14], [14, 9]],
  ];
  for (let col = 0; col < 4; col += 1) {
    const fc = new PixelCanvas(24, 24);
    fc.oval(12, 19, 8.0, 2.2, C.ESPRESSO);

    fc.oval(12, 12.2, 8.0, 7.2, C.MUD);
    fc.oval(11.6, 11.4, 7.0, 6.2, C.WOOD);
    fc.oval(10.8, 10.2, 5.2, 4.4, C.OCHRE);
    fc.oval(9.8, 8.8, 3.0, 2.2, C.SAND);

    // Rotating rock crater & fracture seam
    const [pA, pB] = facets[col];
    fc.rect(pA[0], pA[1], 3, 2, C.CREAM);
    fc.rect(pB[0], pB[1], 3, 2, C.BARK);
    fc.set(pB[0] + 1, pB[1] - 1, C.ESPRESSO);
    fc.set(pA[0] + 2, pA[1] + 2, C.MUD);

    fc.applyWarmSelOut(3, 20);
    // Tiny kicked-up sand puff behind rolling boulder
    fc.set(3 + (col % 2), 17, C.SAND);
    fc.set(20 - (col % 2), 16, C.OCHRE);
    sheet.blit(fc, col * 24, 24);
  }

  return sheet;
}

function buildSandWhirlwindSheet() {
  // #36 sand_whirlwind: 32x32 (4x1 = 128x32), anchor (16, 28), hitbox (-10, -10, 20, 16)
  // condensing: [0] fps 6 (spiral ground swirl); active: [1,2] fps 12 (wide diagonal wind bands + S-spin); fading: [3] fps 4
  const sheet = new PixelCanvas(128, 32);

  // Col 0 (`condensing`): Archimedean 2-arm spiral sand swirl on desert floor!
  {
    const fc = new PixelCanvas(32, 32);
    for (let step = 0; step < 56; step += 1) {
      const t = step / 55; // 0 at center, 1 at outer curl
      for (const armOffset of [0, Math.PI]) {
        const theta = t * Math.PI * 2.6 + armOffset;
        const rx = 2.0 + t * 10.5;
        const ry = 0.9 + t * 4.4;
        const px = Math.round(16 + Math.cos(theta) * rx);
        const py = Math.round(23.5 + Math.sin(theta) * ry);
        const hex = t < 0.35 ? C.CREAM : t < 0.72 ? C.SAND : C.OCHRE;
        fc.set(px, py, hex);
        if (t > 0.82) fc.set(px, py - 1, C.CYAN);
      }
    }
    for (const [mx, my, mc] of [[9, 17, C.CREAM], [23, 16, C.SAND], [14, 18, C.GOLD_HI], [20, 20, C.CYAN]]) {
      fc.set(mx, my, mc);
    }
    sheet.blit(fc, 0, 0);
  }

  // Col 1 & Col 2 (`active`): Sweeping diagonal sandstone wind ribbons (ZERO cyan fishnet!),
  // dark vortex eye (#6E472B -> #332429), and strong alternating S-bend silhouette!
  for (let i = 0; i < 2; i += 1) {
    const fc = new PixelCanvas(32, 32);
    const sSign = i === 0 ? 1 : -1;
    fc.oval(16 - sSign, 28, 7.2, 2.2, C.WOOD);

    for (let y = 6; y <= 28; y += 1) {
      const t = (28 - y) / 22; // 0 at foot, 1 at upper rim
      const halfW = 3.0 + Math.pow(t, 0.85) * 7.8;
      // Opposite S-curve between col 1 and col 2 so the cyclone visibly whips & spins at 12 fps!
      const cx = 16 + sSign * Math.sin(t * Math.PI * 1.45) * 2.8;
      const x0 = Math.round(cx - halfW);
      const x1 = Math.round(cx + halfW);

      for (let x = x0; x <= x1; x += 1) {
        // 3-to-4px wide diagonal sandstone wind bands (smooth ribbons, zero 1px checkerboard!)
        const ribbon = Math.floor((x * 0.45 + y * 0.75 + i * 6) / 3.2) % 4;
        let hex;
        if (x <= x0 + 1) hex = C.CREAM;
        else if (x >= x1 - 1) hex = C.MUD;
        else if (x >= x1 - 2) hex = C.WOOD;
        else if (ribbon === 0) hex = C.CREAM;
        else if (ribbon === 1) hex = C.SAND;
        else if (ribbon === 2) hex = C.OCHRE;
        else hex = C.WOOD;
        fc.set(x, y, hex);
      }
      // Warm sandstone sel-out contour
      fc.set(x0 - 1, y, C.OCHRE);
      fc.set(x1 + 1, y, C.BARK);
    }

    // 3/4 Top-down rounded cyclone crown & darkened vortex eye (#6E472B -> #332429)!
    const topCx = 16 - sSign * 2;
    fc.oval(topCx, 5.5, 9.2, 3.2, C.OCHRE);
    fc.oval(topCx - 0.5, 5.2, 7.8, 2.5, C.SAND);
    fc.hline(topCx - 6, topCx + 4, 3, C.CREAM);
    fc.oval(topCx, 5.2, 5.0, 1.6, C.MUD);
    fc.oval(topCx, 5.3, 3.0, 1.0, C.ESPRESSO);

    // 3 crisp outer #A8E0E8 wind-shear streaks + orbiting dust motes!
    if (i === 0) {
      fc.hline(3, 6, 10, C.CYAN);
      fc.hline(24, 27, 16, C.CYAN);
      fc.hline(6, 9, 23, C.CYAN);
      fc.rect(26, 8, 2, 2, C.SAND);
      fc.set(4, 18, C.CREAM);
    } else {
      fc.hline(24, 28, 9, C.CYAN);
      fc.hline(4, 7, 15, C.CYAN);
      fc.hline(22, 25, 22, C.CYAN);
      fc.rect(4, 8, 2, 2, C.SAND);
      fc.set(27, 19, C.CREAM);
    }

    sheet.blit(fc, (1 + i) * 32, 0);
  }

  // Col 3 (`fading`): Dispersing broken spiral ribbons settling harmlessly
  {
    const fc = new PixelCanvas(32, 32);
    for (let y = 9; y <= 27; y += 4) {
      const shift = ((y * 3) % 5) - 2;
      const hw = Math.max(3, Math.round(((28 - y) / 20) * 8));
      fc.hline(16 - hw + shift, 16 - hw + 4 + shift, y, C.SAND);
      fc.hline(16 + hw - 4 + shift, 16 + hw + shift, y + 1, y === 13 ? C.CYAN : C.OCHRE);
    }
    for (const [mx, my] of [[7, 12], [24, 10], [11, 21], [21, 23], [15, 27]]) {
      fc.set(mx, my, C.CREAM);
    }
    sheet.blit(fc, 96, 0);
  }

  return sheet;
}

function buildGuiltEchoSheet() {
  // #37 guilt_echo: 24x32 (3x2 = 72x64), anchor (12, 28), hitbox (-8, -9, 16, 12)
  // True 3/4 chibi dark-violet mirror silhouette of `prodigal_rich` + organic mote-scatter dissolve!
  const sheet = new PixelCanvas(72, 64);

  const drawProdigalMirrorSilhouette = (fc, hy, ty, leanX = 0, phase = 0) => {
    // Ground shadow mist
    fc.oval(12, 28, 6.2, 1.8, C.VIOLET);
    fc.oval(12, 28, 3.8, 1.0, C.ABYSS);

    // 1) Distinct 3/4 Chibi Prodigal Head (width 10px: x=7..16, y=hy..hy+8) + Curly Spikes + Headband!
    for (let dy = 0; dy <= 8; dy += 1) {
      const hw = dy === 0 || dy === 8 ? 3 : dy === 1 || dy === 7 ? 4 : 5;
      const x0 = 12 - hw + leanX;
      const x1 = 11 + hw + leanX;
      for (let x = x0; x <= x1; x += 1) {
        const isRim = x === x0 && dy <= 5;
        const isEdge = x === x0 || x === x1 || dy === 0;
        fc.set(x, hy + dy, isRim ? C.COBBLE : isEdge ? C.VIOLET : C.ABYSS);
      }
    }
    // Prodigal's signature curly hair spikes & spectral crimson-gold headband (y=hy+2)
    fc.set(8 + leanX, hy - 1, C.COBBLE);
    fc.set(12 + leanX, hy - 1, C.VIOLET);
    fc.set(15 + leanX, hy, C.VIOLET);
    fc.hline(7 + leanX, 16 + leanX, hy + 2, C.WINE);
    fc.hline(8 + leanX, 11 + leanX, hy + 2, C.GOLD_SH);
    // Glowing mirror eyes (no pink chest bar!)
    fc.set(9 + leanX, hy + 5, C.CREAM);
    fc.set(10 + leanX, hy + 5, C.ROSE);
    fc.set(14 + leanX, hy + 5, C.CREAM);
    fc.set(13 + leanX, hy + 5, C.ROSE);

    // 2) Distinct 6px Neck Pinch at y = hy + 9 so head & capelet NEVER fuse into a rectangle!
    fc.hline(9 + leanX, 14 + leanX, hy + 9, C.INK);

    // 3) Flared Prodigal Capelet Shoulders (width 14px -> waist 8px -> tattered phantom hem wisps!)
    for (let dy = 0; dy <= 11; dy += 1) {
      let hw;
      if (dy === 0) hw = 5;
      else if (dy <= 3) hw = 7; // Flared Prodigal capelet!
      else if (dy <= 6) hw = 4; // Tapered waist!
      else if (dy <= 9) hw = 5; // Flared robe skirt!
      else hw = 4;

      const sway = dy >= 8 ? ((dy + phase) % 2 === 0 ? -1 : 1) : 0;
      const x0 = 12 - hw + leanX + sway;
      const x1 = 11 + hw + leanX + sway;

      for (let x = x0; x <= x1; x += 1) {
        // Tattered notches along bottom 2 rows
        if (dy >= 10 && ((x + dy) % 3 === 0)) continue;
        const isLeftRim = x === x0 || (x === x0 + 1 && dy <= 3);
        const isRightRim = x === x1;
        const isCapeFold = dy <= 3 && x <= x0 + 3;
        const colHex =
          isLeftRim ? (dy <= 3 ? C.WINE : C.COBBLE) :
          isRightRim ? C.VIOLET :
          isCapeFold ? C.MULBERRY :
          (x === 10 + leanX && dy >= 4 && dy <= 8) ? C.VIOLET : C.ABYSS;
        fc.set(x, ty + dy, colHex);
      }
    }
  };

  // Organic scatter-mote dissolve builder (same artisanal pixel-hash quality as `mirage_*`!)
  const buildOrganicEchoDissolve = (srcFrame) => {
    const diss = new PixelCanvas(24, 32);
    for (let y = 0; y < 32; y += 1) {
      for (let x = 0; x < 24; x += 1) {
        const c = srcFrame.get(x, y);
        if (c === null) continue;
        const hash = (x * 31 + y * 19) % 9;
        if (hash >= 4) continue;
        const dx = hash === 0 ? -2 : hash === 1 ? 2 : hash === 2 ? -1 : 1;
        const dy = -1 - (hash % 3);
        const isGoldOrRed = c === C.GOLD || c === C.GOLD_HI || c === C.CRIMSON || c === C.CREAM;
        const moteCol = isGoldOrRed ? C.GOLD_HI : hash === 0 ? C.COBBLE : hash === 1 ? C.WINE : C.VIOLET;
        diss.set(x + dx, y + dy, moteCol);
      }
    }
    // Add 4 rising ash/gold spark motes near crown
    for (const [sx, sy, sc] of [[7, 3, C.VIOLET], [15, 2, C.GOLD_HI], [11, 5, C.ROSE], [18, 9, C.COBBLE]]) {
      diss.set(sx, sy, sc);
    }
    return diss;
  };

  // --- Row 0: Sin #1 — Demanding the Inheritance Pouch (`demand_idle` [0,1], `demand_dissolve` [2]) ---
  let demandFrame0 = null;
  for (let col = 0; col < 2; col += 1) {
    const fc = new PixelCanvas(24, 32);
    const bob = col === 1 ? -1 : 0;
    const hy = 4 + bob;
    const ty = 14 + bob;
    drawProdigalMirrorSilhouette(fc, hy, ty, 1, col);

    // Outstretched demanding arm + knotted golden inheritance pouch (`x=0..6, y=ty+1..ty+9`)
    fc.rect(4, ty + 1, 3, 2, C.WINE);
    fc.rect(2, ty + 1, 2, 2, C.ROSE);
    fc.oval(3.5, ty + 6.2, 3.4, 3.0, C.INK);
    fc.hline(2, 4, ty + 3, C.GOLD_HI);
    fc.hline(2, 5, ty + 4, C.CRIMSON);
    fc.oval(3.5, ty + 6.2, 2.4, 2.0, C.GOLD);
    fc.set(3, ty + 5, C.CREAM);
    fc.set(4, ty + 7, C.GOLD_SH);

    if (col === 0) demandFrame0 = fc;
    sheet.blit(fc, col * 24, 0);
  }
  sheet.blit(buildOrganicEchoDissolve(demandFrame0), 48, 0);

  // --- Row 1: Sin #2 — Squandering Banquet Goblet & Coins (`squander_idle` [0,1], `squander_dissolve` [2]) ---
  let squanderFrame0 = null;
  for (let col = 0; col < 2; col += 1) {
    const fc = new PixelCanvas(24, 32);
    const bob = col === 1 ? -1 : 0;
    const hy = 4 + bob;
    const ty = 14 + bob;
    drawProdigalMirrorSilhouette(fc, hy, ty, -1, col);

    // Raised arm tipping an overflowing golden wine goblet (`x=17..22, y=ty-6..ty-1`)
    fc.rect(17, ty - 2, 2, 3, C.WINE);
    fc.rect(18, ty - 7, 5, 6, C.INK);
    fc.hline(19, 22, ty - 6, C.GOLD_HI);
    fc.set(20, ty - 6, C.CRIMSON);
    fc.hline(19, 22, ty - 5, C.GOLD);
    fc.set(20, ty - 4, C.GOLD_SH);
    fc.hline(19, 21, ty - 3, C.GOLD);
    fc.set(22, ty - 3 + col * 2, C.CRIMSON);
    fc.set(21, ty + col, C.ROSE);

    // Other arm scattering bright golden coins onto the ground (`x=1..5`)
    fc.rect(3, ty + 2, 3, 2, C.VIOLET);
    for (const [cx, cy] of [[1, ty + 5 + col * 2], [4, ty + 9 + col], [1, ty + 11 - col]]) {
      fc.rect(cx, cy, 3, 3, C.INK);
      fc.rect(cx + 1, cy + 1, 2, 2, C.GOLD);
      fc.set(cx + 1, cy + 1, C.GOLD_HI);
    }

    if (col === 0) squanderFrame0 = fc;
    sheet.blit(fc, col * 24, 32);
  }
  sheet.blit(buildOrganicEchoDissolve(squanderFrame0), 48, 32);

  return sheet;
}

// ============================================================================
// 6. Bespoke Handcrafted `way_back_home_logo.png` (240x84) & 8 UI Icons!
//    STRICTLY NO scaled-up 3x5/5x7 debug font — true high-res Roman-calligraphic serifs!
// ============================================================================

const SERIF_GLYPHS = {
  // Cap Height = 22 rows (row 0 = capline, row 21 = baseline; row 22..27 = descender zone)
  W: [
    '#####....###....#####',
    '.####....###....####.',
    '.####...#####...####.',
    '..####..#####..####..',
    '..####..#####..####..',
    '..####.#######.####..',
    '...###.###.###.###...',
    '...###.###.###.###...',
    '...#######.#######...',
    '....######.######....',
    '....######.######....',
    '....#####...#####....',
    '.....####...####.....',
    '.....####...####.....',
    '.....####...####.....',
    '......###...###......',
    '......###...###......',
    '......###...###......',
    '.......##...##.......',
    '.......##...##.......',
    '......####.####......',
    '......###...###......',
  ],
  B: [
    '############....',
    '.############...',
    '..####....####..',
    '..####.....####.',
    '..####.....####.',
    '..####.....####.',
    '..####....####..',
    '..###########...',
    '..############..',
    '..####.....####.',
    '..####......####',
    '..####......####',
    '..####......####',
    '..####......####',
    '..####.....####.',
    '..####....####..',
    '..###########...',
    '.###########....',
    '..####....###...',
    '..####.....##...',
    '.#############..',
    '############....',
  ],
  // Wait — let's make B clean 22-row classic Roman serif B without double bottom bowl!
  H: [
    '######.....######',
    '.####.......####.',
    '..###.......###..',
    '..###.......###..',
    '..###.......###..',
    '..###.......###..',
    '..###.......###..',
    '..###.......###..',
    '..###...#...###..',
    '..#############..',
    '..#############..',
    '..###...#...###..',
    '..###.......###..',
    '..###.......###..',
    '..###.......###..',
    '..###.......###..',
    '..###.......###..',
    '..###.......###..',
    '..###.......###..',
    '..###.......###..',
    '.#####.....#####.',
    '######.....######',
  ],
  k: [
    '#####.........',
    '.####.........',
    '..###.........',
    '..###.........',
    '..###.........',
    '..###.........',
    '..###.........',
    '..###...#####.',
    '..###...####..',
    '..###..####...',
    '..###.####....',
    '..#######.....',
    '..#######.....',
    '..########....',
    '..###..####...',
    '..###...####..',
    '..###....####.',
    '..###....####.',
    '..###.....###.',
    '..###.....####',
    '.#####...#####',
    '######...#####',
  ],
  // Lowercase x-height starts at row 7..21 (15px tall), y extends to row 27 (descender!)
  a: [
    '.............',
    '.............',
    '.............',
    '.............',
    '.............',
    '.............',
    '.............',
    '...#######...',
    '..#########..',
    '.####...####.',
    '.###.....###.',
    '.........###.',
    '....########.',
    '..##########.',
    '.####....###.',
    '####.....###.',
    '###......###.',
    '###.....####.',
    '####...#####.',
    '.###########.',
    '..#####..####',
    '...###....###',
  ],
  y: [
    '..............',
    '..............',
    '..............',
    '..............',
    '..............',
    '..............',
    '..............',
    '#####....#####',
    '.####.....###.',
    '..###.....###.',
    '..####...###..',
    '...###...###..',
    '...####.###...',
    '....###.###...',
    '....######....',
    '.....#####....',
    '.....####.....',
    '......###.....',
    '......###.....',
    '.....###......',
    '....####......',
    '..#####.......',
    '.#####........',
    '#####.........',
    '####..........',
    '.###..........',
  ],
  c: [
    '............',
    '............',
    '............',
    '............',
    '............',
    '............',
    '............',
    '...#######..',
    '..#########.',
    '.####...####',
    '.###.....###',
    '####......##',
    '###.........',
    '###.........',
    '###.........',
    '###.........',
    '###.........',
    '####........',
    '.###.....###',
    '.####...####',
    '..#########.',
    '...#######..',
  ],
  o: [
    '.............',
    '.............',
    '.............',
    '.............',
    '.............',
    '.............',
    '.............',
    '....#####....',
    '..#########..',
    '.####...####.',
    '####.....####',
    '###.......###',
    '###.......###',
    '###.......###',
    '###.......###',
    '###.......###',
    '###.......###',
    '###.......###',
    '####.....####',
    '.####...####.',
    '..#########..',
    '....#####....',
  ],
  m: [
    '...................',
    '...................',
    '...................',
    '...................',
    '...................',
    '...................',
    '...................',
    '####..#####...####.',
    '.##########.######.',
    '..####..#####..####',
    '..###....###....###',
    '..###....###....###',
    '..###....###....###',
    '..###....###....###',
    '..###....###....###',
    '..###....###....###',
    '..###....###....###',
    '..###....###....###',
    '..###....###....###',
    '..###....###....###',
    '.#####..#####..####',
    '######..#####..####',
  ],
  e: [
    '.............',
    '.............',
    '.............',
    '.............',
    '.............',
    '.............',
    '.............',
    '....#####....',
    '..#########..',
    '.####...####.',
    '####.....####',
    '###.......###',
    '#############',
    '#############',
    '###..........',
    '###..........',
    '###..........',
    '####.........',
    '.####....####',
    '..##########.',
    '...########..',
    '.....#####...',
  ],
};

// Fix Roman Serif B to perfection (crisp 2-bowl proportioned 22-row capital B)
SERIF_GLYPHS.B = [
  '############....',
  '.############...',
  '..###.....####..',
  '..###......####.',
  '..###......####.',
  '..###......####.',
  '..###.....####..',
  '..###########...',
  '..############..',
  '..###......####.',
  '..###.......####',
  '..###.......####',
  '..###.......####',
  '..###.......####',
  '..###.......####',
  '..###......####.',
  '..###.....####..',
  '..###########...',
  '..##########....',
  '..###.....###...',
  '.#############..',
  '############....',
];
// Clean classic 2-bowl Roman B without extra notch at row 19:
SERIF_GLYPHS.B = [
  '############....',
  '.############...',
  '..###.....####..',
  '..###......####.',
  '..###......####.',
  '..###......####.',
  '..###.....####..',
  '..###....####...',
  '..###########...',
  '..############..',
  '..###......####.',
  '..###.......####',
  '..###.......####',
  '..###.......####',
  '..###.......####',
  '..###.......####',
  '..###.......####',
  '..###......####.',
  '..###.....####..',
  '..###########...',
  '.############...',
  '############....',
];

function buildWayBackHomeLogo() {
  const W = 240;
  const H = 84;
  const logo = new PixelCanvas(W, H);

  // --------------------------------------------------------------------------
  // A) Biblical Symbolic Crest at Top Center (x=68..172, y=2..36):
  //    Wide Judean Stone Arch + Side-Jamb Oil-Lamp Sconce + Open Wooden Door + Tapered Golden Path!
  //    (Zero centered hanging bowl — zero face pareidolia!)
  // --------------------------------------------------------------------------
  // Soft warm ambient glow behind the Judean archway
  logo.oval(120, 17, 20, 13, C.BRONZE);
  logo.oval(120, 17, 16, 10, C.GOLD_SH);

  // Wide Judean rough limestone arched gateway (x=101..139, y=3..29) + raised central keystone!
  logo.oval(120, 15, 19, 12, C.STONE_HI);
  logo.rect(102, 15, 37, 15, C.STONE_HI);
  // Raised trapezoidal keystone at crown (x=117..123, y=2..8)
  logo.rect(117, 2, 7, 6, C.CREAM);
  logo.vline(117, 2, 7, C.RAG);
  logo.vline(123, 2, 7, C.RAG);
  // Radial voussoir arch joints & horizontal pier stone courses
  for (const [vx, vy] of [[110, 5], [111, 6], [112, 7], [130, 5], [129, 6], [128, 7], [105, 11], [106, 11], [134, 11], [135, 11]]) {
    logo.set(vx, vy, C.RAG);
  }
  logo.hline(102, 110, 18, C.RAG);
  logo.hline(130, 138, 18, C.RAG);
  logo.hline(102, 110, 24, C.RAG);
  logo.hline(130, 138, 24, C.RAG);
  logo.vline(103, 13, 28, C.CREAM);

  // Open archway interior (x=110..130, y=9..29): warm radial golden banquet light spilling out!
  logo.oval(120, 16, 10, 7, C.WINE);
  logo.rect(110, 16, 21, 14, C.GOLD_SH);
  logo.oval(118, 19, 8.5, 7, C.GOLD);
  logo.rect(111, 19, 13, 11, C.GOLD);
  logo.oval(116, 22, 6, 5.5, C.GOLD_HI);
  logo.oval(115, 24, 3.5, 3, C.CREAM);

  // Inward-open wooden gate door leaf angled cleanly on the right side (x=124..130, y=11..29)
  for (let dx = 0; dx < 6; dx += 1) {
    const topY = 11 + Math.floor(dx * 0.4);
    logo.vline(124 + dx, topY, 29, dx === 0 ? C.OCHRE : dx >= 4 ? C.MUD : C.WOOD);
  }
  logo.hline(124, 129, 16, C.ESPRESSO);
  logo.hline(124, 129, 24, C.ESPRESSO);
  logo.set(125, 20, C.GOLD); // brass door ring

  // Organic flanking olive sprigs with staggered leaves & olive berries (x=76..101 & x=139..164)
  for (let i = 0; i < 23; i += 1) {
    const dy = 25 - Math.round(Math.sin((i / 22) * Math.PI * 0.9) * 7);
    logo.set(101 - i, dy, C.WOOD);
    logo.set(139 + i, dy, C.WOOD);
    if (i % 5 === 1) {
      logo.hline(99 - i, 101 - i, dy - 2, C.SPROUT);
      logo.hline(100 - i, 102 - i, dy - 1, C.OLIVE);
      logo.hline(139 + i, 141 + i, dy - 2, C.SPROUT);
      logo.hline(138 + i, 140 + i, dy - 1, C.OLIVE);
    } else if (i % 5 === 3) {
      logo.hline(100 - i, 102 - i, dy + 1, C.OLIVE);
      logo.hline(99 - i, 101 - i, dy + 2, C.CYPRESS);
      logo.hline(138 + i, 140 + i, dy + 1, C.OLIVE);
      logo.hline(139 + i, 141 + i, dy + 2, C.CYPRESS);
    }
    if (i === 8 || i === 16) {
      logo.set(101 - i, dy + 1, C.MULBERRY);
      logo.set(139 + i, dy + 1, C.MULBERRY);
    }
  }

  logo.applyWarmSelOut(1, 30);

  // Side-mounted Judean oil-lamp sconce on LEFT stone pier (x=104..109, y=13..20 — warm & iconic, zero face pareidolia!)
  logo.hline(104, 107, 19, C.INK);
  logo.hline(105, 108, 18, C.BRONZE);
  logo.hline(106, 108, 17, C.GOLD);
  // Bright upward flickering oil-lamp flame on left jamb!
  logo.set(107, 13, C.ROSE);
  logo.rect(106, 14, 3, 2, C.GOLD_HI);
  logo.set(107, 15, C.CREAM);
  logo.set(107, 16, C.CREAM);

  // Winding golden homeward path tapering smoothly to a delicate 1px dithered point above 'Back' (y=29..36, NO flat cutoff!)
  const pathRows = [
    [114, 121, C.CREAM],
    [115, 122, C.GOLD_HI],
    [117, 123, C.GOLD_HI],
    [118, 123, C.GOLD],
    [118, 121, C.GOLD],
    [117, 119, C.OCHRE],
    [116, 117, C.OCHRE],
  ];
  for (let i = 0; i < pathRows.length; i += 1) {
    const [px0, px1, pCol] = pathRows[i];
    const py = 29 + i;
    logo.set(px0 - 1, py, C.INK);
    logo.set(px1 + 1, py, C.INK);
    logo.hline(px0, px1, py, pCol);
  }
  logo.set(115, 36, C.GOLD_SH);

  // --------------------------------------------------------------------------
  // B) Winding Golden Homeward Path Ribbon Beneath Typography (y=70..80)
  // --------------------------------------------------------------------------
  for (let x = 44; x <= 196; x += 1) {
    const norm = (x - 120) / 76;
    const py = 74 + Math.round(Math.sin(norm * Math.PI * 2) * 2.2);
    const thick = Math.abs(x - 120) < 42 ? 2 : 1;
    logo.rect(x, py + 1, 1, thick + 1, C.INK);
    logo.rect(x, py, 1, thick, Math.abs(x - 120) < 24 ? C.GOLD_HI : C.GOLD);
    if (thick === 2) logo.set(x, py + 1, C.GOLD_SH);
  }
  // Center diamond ornament on the homeward ribbon
  logo.oval(120, 74, 4, 3, C.INK);
  logo.oval(120, 74, 2.5, 1.8, C.GOLD_HI);
  logo.set(120, 74, C.CREAM);

  // --------------------------------------------------------------------------
  // C) Bespoke Pixel-Serif Calligraphy ("Way Back Home") with 4-Stop R4 Gold Bevel!
  // --------------------------------------------------------------------------
  const mask = Array.from({ length: H }, () => new Array(W).fill(false));
  const textSequence = [
    { ch: 'W', kern: 0 }, { ch: 'a', kern: 1 }, { ch: 'y', kern: 1 },
    { space: 8 },
    { ch: 'B', kern: 0 }, { ch: 'a', kern: 1 }, { ch: 'c', kern: 1 }, { ch: 'k', kern: 1 },
    { space: 8 },
    { ch: 'H', kern: 0 }, { ch: 'o', kern: 1 }, { ch: 'm', kern: 1 }, { ch: 'e', kern: 1 },
  ];

  // Measure exact pixel width to center cleanly on 240px
  let totalW = 0;
  for (const item of textSequence) {
    if (item.space) totalW += item.space;
    else totalW += item.kern + SERIF_GLYPHS[item.ch][0].length;
  }

  let cursorX = Math.floor((W - totalW) / 2);
  const baseTopY = 38;

  for (const item of textSequence) {
    if (item.space) {
      cursorX += item.space;
      continue;
    }
    cursorX += item.kern;
    const rows = SERIF_GLYPHS[item.ch];
    for (let r = 0; r < rows.length; r += 1) {
      for (let c = 0; c < rows[r].length; c += 1) {
        if (rows[r][c] === '#') {
          const px = cursorX + c;
          const py = baseTopY + r;
          if (py >= 0 && py < H && px >= 0 && px < W) {
            mask[py][px] = true;
          }
        }
      }
    }
    cursorX += rows[0].length;
  }

  const hasMask = (x, y) => x >= 0 && x < W && y >= 0 && y < H && mask[y][x];

  // Pass 1: Extruded 3D SE Drop Shadow (#120D14 / #332429)
  for (let y = 34; y < H - 2; y += 1) {
    for (let x = 8; x < W - 2; x += 1) {
      if (hasMask(x, y)) {
        logo.set(x + 2, y + 3, C.ABYSS);
        logo.set(x + 3, y + 3, C.ESPRESSO);
      }
    }
  }

  // Pass 2: Crisp 2px Warm Sel-Out Border (#1E1619) around every serif & curve!
  for (let y = 35; y < H - 1; y += 1) {
    for (let x = 8; x < W - 1; x += 1) {
      if (hasMask(x, y)) continue;
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          if (dx * dx + dy * dy <= 4 && hasMask(x + dx, y + dy)) {
            near = true;
            break;
          }
        }
      }
      if (near) logo.set(x, y, C.INK);
    }
  }

  // Pass 3: 4-Stop Chiseled R4 Royal Gold Bevel (#FFF099 -> #F7C844 -> #D48E24 -> #8F5319)
  for (let y = 36; y < H; y += 1) {
    for (let x = 8; x < W; x += 1) {
      if (!hasMask(x, y)) continue;
      const topEdge = !hasMask(x, y - 1);
      const bottomEdge = !hasMask(x, y + 1);
      const leftEdge = !hasMask(x - 1, y);
      const rightEdge = !hasMask(x + 1, y);
      const relY = y - baseTopY; // 0..25

      let hex = C.GOLD;
      if (topEdge && leftEdge && relY <= 10) {
        hex = C.CREAM; // Pinpoint starlight glint on upper-left serif corners!
      } else if (topEdge) {
        hex = C.GOLD_HI;
      } else if (bottomEdge) {
        hex = C.BRONZE;
      } else if (rightEdge && relY >= 9) {
        hex = C.BRONZE;
      } else if (relY <= 6) {
        hex = C.GOLD_HI;
      } else if (relY <= 13) {
        hex = leftEdge ? C.GOLD_HI : C.GOLD;
      } else if (relY <= 18) {
        hex = C.GOLD_SH;
      } else {
        hex = C.BRONZE;
      }
      logo.set(x, y, hex);
    }
  }

  // Pass 4: Delicate Twinkling Starlight Glints around Crest & Title
  for (const [sx, sy] of [[32, 22], [62, 11], [178, 10], [208, 24]]) {
    logo.set(sx, sy, C.CREAM);
    logo.set(sx - 1, sy, C.GOLD_HI);
    logo.set(sx + 1, sy, C.GOLD_HI);
    logo.set(sx, sy - 1, C.GOLD_HI);
    logo.set(sx, sy + 1, C.GOLD_HI);
  }
  for (const [dx, dy] of [[46, 30], [88, 8], [152, 8], [194, 30], [20, 48], [220, 46]]) {
    logo.set(dx, dy, C.CREAM);
  }

  logo.save(path.join(OUT_UI, 'way_back_home_logo.png'));
  return logo;
}

function buildUiAssets() {
  const logo = buildWayBackHomeLogo();

  // 1) icon_waypoint_arrow.png (16x16) — UP-pointing golden-compass chevron with crimson hub
  const waypoint = new PixelCanvas(16, 16);
  waypoint.stamp(0, 0, [
    '.......II.......',
    '......IHGI......',
    '.....IHHGGI.....',
    '....IHHHGGGI....',
    '...IHHHHGGGGI...',
    '..IHHHHHGGGGGI..',
    '.IHHHHIIBGGGGGI.',
    '.IHHHIRRRBGGGGI.',
    'IHHHIIRWRBIGGGGI',
    'IHHII.III..IGGGI',
    'IHII........IIGI',
    '.II..........II.',
    '................',
    '................',
    '................',
    '................',
  ], {
    I: C.INK,
    H: C.GOLD_HI,
    G: C.GOLD,
    B: C.GOLD_SH,
    R: C.CRIMSON,
    W: C.CREAM,
  });
  waypoint.save(path.join(OUT_UI, 'icon_waypoint_arrow.png'));

  // 2) icon_alert_bang.png (16x16) — High-contrast crimson/gold ambush warning '!' badge
  const alert = new PixelCanvas(16, 16);
  alert.stamp(0, 0, [
    '......IIII......',
    '....IIGGGGII....',
    '...IGRRRRRRGI...',
    '..IGRRRWWWRRGI..',
    '.IGRRRRWWWRRRGI.',
    '.IGRRRRWWWRRRGI.',
    'IGRRRRRWWWRRRRGI',
    'IGRRRRRWWWRRRRGI',
    'IGRRRRRWHWRRRRGI',
    'IGRRRRMMIIMRRRGI',
    '.IGRRRMMMMMRRGI.',
    '.IGRRRRWWWRRRGI.',
    '..IGRRRWWWRRGI..',
    '...IGMMMMMMMGI..',
    '....IIGGGGII....',
    '......IIII......',
  ], {
    I: C.INK,
    G: C.GOLD,
    R: C.CRIMSON,
    M: C.WINE,
    W: C.CREAM,
    H: C.GOLD_HI,
  });
  alert.save(path.join(OUT_UI, 'icon_alert_bang.png'));

  // 3) icon_coin.png (16x16)
  const coin = new PixelCanvas(16, 16);
  coin.stamp(0, 0, [
    '.....BBBBBB.....',
    '...BBGGGGGGEE...',
    '..BGGHHHHHHGGE..',
    '.BGHGGGGGGGGSGE.',
    '.BGHGGGHHGGGGSE.',
    'BGHGGGHWWGGGGSSE',
    'BGHGGHWWWWGGGSSE',
    'BGHGGGWWWWGGGSSE',
    'BGHGGGGWWGGGGSSE',
    'BGGGGGGSSGGGGSSE',
    'BGGGGGGGGGGGGSSE',
    '.BGGGGGGGGGGSSE.',
    '.BEGGGGGGGGSSSE.',
    '..BEEGGGGSSSSE..',
    '...BBEEESSSBB...',
    '.....BBBBBB.....',
  ], {
    B: C.ESPRESSO, E: C.BRONZE, S: C.GOLD_SH, G: C.GOLD, H: C.GOLD_HI, W: C.CREAM,
  });
  coin.save(path.join(OUT_UI, 'icon_coin.png'));

  // 4) icon_carob.png (16x16)
  const carob = new PixelCanvas(16, 16);
  carob.stamp(0, 0, [
    '.......FFFFF....',
    '.....FFLLSSLFF..',
    '....FLLSSSSLLFF.',
    '....FFLLLLLLFF..',
    '...BBBWMFFFFF...',
    '..BHOOWMBB......',
    '.BHOWWWMMBB.....',
    '.BHOWWMMMMBBB...',
    '.BBHOWWMMMMMBB..',
    '..BBHOWWWMMMMBB.',
    '...BBHOOWWMMMMB.',
    '....BBHWWMMMMMB.',
    '.....BBBMMMMMBB.',
    '.......BBBBBBB..',
    '................',
    '................',
  ], {
    F: C.FOLIAGE, L: C.OLIVE, S: C.SPROUT, B: C.ESPRESSO, H: C.OCHRE, O: C.WOOD, W: C.WOOD, M: C.MUD,
  });
  carob.save(path.join(OUT_UI, 'icon_carob.png'));

  // 5) icon_wind_arrow.png (16x16)
  const wind = new PixelCanvas(16, 16);
  wind.stamp(0, 0, [
    '.......II.......',
    '......IHH.......',
    '.....IHCCII.....',
    '....IHHCCAAI....',
    '...IHHCCCAAAI...',
    '..IHHCCCCAAAAI..',
    '.IHHCCCCCAAAAAI.',
    '.IIIIICCCAAIIII.',
    '.....IHCCAI.....',
    '.....IHCCAI.....',
    '.....IHCCAI.....',
    '.....IHCCAI.....',
    '....IHHCCAAI....',
    '....IHIIIIAI....',
    '....II....II....',
    '................',
  ], {
    I: C.INK, H: C.GOLD_HI, C: C.CYAN, A: C.AZURE,
  });
  wind.save(path.join(OUT_UI, 'icon_wind_arrow.png'));

  // 6) icon_grace_ring.png (16x16)
  const ring = new PixelCanvas(16, 16);
  ring.stamp(0, 0, [
    '......BBBB......',
    '....BBRRRRBB....',
    '...BRWRRRRRWB...',
    '...BRRRRRMMWB...',
    '....BBGGGGGB....',
    '..BBGGHHHHGGBB..',
    '.BGGHHBBBBGGGGB.',
    '.BGHGB....BGGSB.',
    'BGHGB......BGSSE',
    'BGHGB......BGSSE',
    'BGGGB......BGSSE',
    '.BGGB......BSSBE',
    '.BEGGGB..BGGSSE.',
    '..BEEGGGGGGSSBE.',
    '...BBEEGGGSSBB..',
    '.....BBBBBBB....',
  ], {
    B: C.ESPRESSO, E: C.BRONZE, R: C.CRIMSON, W: C.GOLD_HI, M: C.WINE, G: C.GOLD, H: C.GOLD_HI, S: C.GOLD_SH,
  });
  ring.save(path.join(OUT_UI, 'icon_grace_ring.png'));

  // 7) dpad_arrows.png (64x16)
  const dpad = new PixelCanvas(64, 16);
  const dpadStamps = [
    ['.......HH.......', '......HHGG......', '.....HHHGGG.....', '....HHHHGGGG....', '......HHGG......', '......HHGG......', '......HHGG......', '......GGGG......'],
    ['......HHGG......', '......HHGG......', '......HHGG......', '......HHGG......', '....HHHHGGGG....', '.....HHHGGG.....', '......HHGG......', '.......GG.......'],
    ['.......HH.......', '......HHH.......', '.....HHHHGGGG...', '....HHHHHGGGG...', '.....HHHHGGGG...', '......GGG.......', '.......GG.......', '................'],
    ['........HH......', '........HHH.....', '...HHHHGGGGH....', '...HHHHGGGGG....', '...GGGGGGGGH....', '........GGG.....', '........GG......', '................'],
  ];
  for (let i = 0; i < 4; i += 1) {
    const btn = new PixelCanvas(16, 16);
    btn.rect(1, 1, 14, 14, C.INK);
    btn.rect(2, 2, 12, 12, C.COBBLE);
    btn.hline(2, 13, 2, C.STONE_HI);
    btn.vline(2, 2, 13, C.STONE_HI);
    btn.hline(2, 13, 13, C.ESPRESSO);
    btn.vline(13, 2, 13, C.ESPRESSO);
    btn.stamp(0, 4, dpadStamps[i], { H: C.GOLD_HI, G: C.GOLD });
    dpad.blit(btn, i * 16, 0);
  }
  dpad.save(path.join(OUT_UI, 'dpad_arrows.png'));

  // 8) panel_9slice.png (24x24)
  const panel = new PixelCanvas(24, 24);
  panel.rect(0, 0, 24, 24, C.CREAM);
  panel.hline(1, 22, 0, C.INK);
  panel.hline(1, 22, 23, C.INK);
  panel.vline(0, 1, 22, C.INK);
  panel.vline(23, 1, 22, C.INK);
  panel.set(0, 0, null);
  panel.set(23, 0, null);
  panel.set(0, 23, null);
  panel.set(23, 23, null);
  panel.hline(1, 22, 1, C.GOLD_HI);
  panel.vline(1, 1, 22, C.GOLD_HI);
  panel.hline(1, 22, 22, C.GOLD_SH);
  panel.vline(22, 1, 22, C.GOLD_SH);
  panel.hline(2, 21, 2, C.GOLD_SH);
  panel.vline(2, 2, 21, C.GOLD_SH);
  panel.hline(2, 21, 21, C.BRONZE);
  panel.vline(21, 2, 21, C.BRONZE);
  panel.hline(3, 20, 3, C.SAND);
  panel.hline(3, 20, 20, C.SAND);
  panel.vline(3, 3, 20, C.SAND);
  panel.vline(20, 3, 20, C.SAND);
  for (const [rx, ry] of [[3, 3], [19, 3], [3, 19], [19, 19]]) {
    panel.rect(rx, ry, 2, 2, C.GOLD);
    panel.set(rx, ry, C.GOLD_HI);
  }
  panel.save(path.join(OUT_UI, 'panel_9slice.png'));

  // 10) icon_trophy.png (16x16) — Hall of Fame Championship Golden Trophy!
  const trophy = new PixelCanvas(16, 16);
  trophy.stamp(0, 0, [
    '...IIIIIIIIII...',
    '.IIHHHHHHHHGGII.',
    'IGHGGGGGGGGGGSHI',
    'IGIGWHGGGGGGSIGI',
    'IGIGWHGGGGGGSIGI',
    '.IIIGHGGGGGGSII.',
    '..IIEGGGGGGSSII.',
    '...IIEEGGGSSII..',
    '.....IIEGSII....',
    '......IEGSI.....',
    '.....IIEGSII....',
    '....IHHHHHHHII..',
    '...IGGGGGGRGGSI.',
    '..IEEEEEEEEEESSI',
    '..IIIIIIIIIIIIII',
    '................',
  ], {
    I: C.INK, H: C.GOLD_HI, W: C.CREAM, G: C.GOLD, S: C.GOLD_SH, E: C.BRONZE, R: C.CRIMSON,
  });
  trophy.save(path.join(OUT_UI, 'icon_trophy.png'));

  // 11) icon_stopwatch.png (16x16) — Brass Bezel (#D48E24/#8F5319), Cardinal Ticks & Crisp 1px Hands (12h + 4h)!
  const stopwatch = new PixelCanvas(16, 16);
  stopwatch.stamp(0, 0, [
    '.....IIIIII.....',
    '.....IGGGSI.....',
    '......ISSI..II..',
    '...IIIGGGGSIIGI.',
    '..IGGSSSSSSSEEII',
    '.IGSSWWWTWWWWEEI',
    'IGSWWWWWWMWWWWEI',
    'IGSWWWWWWMWWWWEI',
    'IGSWWWWWWMWWWWEI',
    'IGSTWWWWWMWWWTEI',
    'ISSWWWWWWWRWWEEI',
    '.ISSWWWWWWWRWEEI',
    '.IISSWWWTWWWEEII',
    '..IIEEEEEEEEII..',
    '....IIIIIIIIII..',
    '................',
  ], {
    I: C.INK, G: C.GOLD, S: C.GOLD_SH, E: C.BRONZE, W: C.CREAM, T: C.RAG, M: C.INK, R: C.CRIMSON,
  });
  stopwatch.save(path.join(OUT_UI, 'icon_stopwatch.png'));

  // 12) icon_shield.png (16x16) — Least Hazard Hits Top 10 Olive-and-Gold Heraldic Shield!
  const shield = new PixelCanvas(16, 16);
  shield.stamp(0, 0, [
    '..IIIIIIIIIIII..',
    '.IHHHHHHGGGGGGI.',
    'IHGLLLLHHLLLLGSI',
    'IHGLLLLHHLLLLGSI',
    'IHGLLHHHHHHLLGSI',
    'IHGLLHHHHHHLLGSI',
    'IHGLLLLHHLLLLGSI',
    'IGGLLLLHHCCCCSSI',
    '.IGLLLLHHCCCCSI.',
    '.IGLLLLHHCCCCSI.',
    '..IGLLLHHCCCSI..',
    '...IGLLHHCCSI...',
    '....IGLHHCSI....',
    '.....IGHGSI.....',
    '......IIII......',
    '................',
  ], {
    I: C.INK, H: C.GOLD_HI, G: C.GOLD, S: C.GOLD_SH, L: C.OLIVE, C: C.CYPRESS,
  });
  shield.save(path.join(OUT_UI, 'icon_shield.png'));

  // 13) icon_lantern.png (16x16) — Tapered Judean Lantern Frame, Dark Bronze Mullions & Teardrop Flame!
  const lantern = new PixelCanvas(16, 16);
  lantern.stamp(0, 0, [
    '......IIII......',
    '.....IGGGGII....',
    '.....IG..GI.....',
    '....IIGGGGII....',
    '...IHHGGGGSSI...',
    '..IIEEEEEEEEII..',
    '...IMHHRRHHBI...',
    '...IMGHWWHGBI...',
    '...IMGHWWHGBI...',
    '...IMGGWWGGBI...',
    '....IMBHHBMI....',
    '...IIEEEEEEII...',
    '..IIGGGGGGGSSI..',
    '..IIIIIIIIIIII..',
    '................',
    '................',
  ], {
    I: C.INK, H: C.GOLD_HI, G: C.GOLD, S: C.GOLD_SH, E: C.BRONZE, B: C.ESPRESSO, M: C.MUD, W: C.CREAM, R: C.CRIMSON,
  });
  lantern.save(path.join(OUT_UI, 'icon_lantern.png'));

  // 14) icon_gamepad.png (16x16) — 100% Symmetric Grips, Clean 3x3 D-Pad Left & Distinct Red/Gold Buttons Right!
  const gamepad = new PixelCanvas(16, 16);
  gamepad.stamp(0, 0, [
    '................',
    '................',
    '..IIIIIIIIIIII..',
    '.IHHHHHHHHHHSSI.',
    'IHHSSSSSSSSSSSSI',
    'IHSSISSSSSSRRSSI',
    'IHSIIISSSSSRRSSI',
    'IHSSISSSSGGSSCCI',
    'ISSSSSSSSGGSSCCI',
    'ISSSCIIIIICSSCCI',
    'ISSCCI....ICCCCI',
    'ISCCII....IICCCI',
    '.IIII......IIII.',
    '................',
    '................',
    '................',
  ], {
    I: C.INK, H: C.CREAM, S: C.STONE_HI, C: C.RAG, R: C.CRIMSON, G: C.GOLD,
  });
  gamepad.save(path.join(OUT_UI, 'icon_gamepad.png'));

  return {
    logo, waypoint, alert, coin, carob, wind, ring, dpad, panel,
    trophy, stopwatch, shield, lantern, gamepad,
  };
}

// ============================================================================
// 7. 4x Magnified V2.1 Preview Contact Sheet & Standalone Starry Logo Preview
// ============================================================================

const TINY_FONT = {
  A: ['0110', '1001', '1111', '1001', '1001'],
  B: ['1110', '1001', '1110', '1001', '1110'],
  C: ['0111', '1000', '1000', '1000', '0111'],
  D: ['1110', '1001', '1001', '1001', '1110'],
  E: ['1111', '1000', '1110', '1000', '1111'],
  F: ['1111', '1000', '1110', '1000', '1000'],
  G: ['0111', '1000', '1011', '1001', '0111'],
  H: ['1001', '1001', '1111', '1001', '1001'],
  I: ['111', '010', '010', '010', '111'],
  J: ['0011', '0001', '0001', '1001', '0110'],
  K: ['1001', '1010', '1100', '1010', '1001'],
  L: ['1000', '1000', '1000', '1000', '1111'],
  M: ['10001', '11011', '10101', '10001', '10001'],
  N: ['1001', '1101', '1011', '1001', '1001'],
  O: ['0110', '1001', '1001', '1001', '0110'],
  P: ['1110', '1001', '1110', '1000', '1000'],
  Q: ['0110', '1001', '1001', '0110', '0011'],
  R: ['1110', '1001', '1110', '1010', '1001'],
  S: ['0111', '1000', '0110', '0001', '1110'],
  T: ['111', '010', '010', '010', '010'],
  U: ['1001', '1001', '1001', '1001', '0110'],
  V: ['1001', '1001', '1001', '0110', '0110'],
  W: ['10001', '10001', '10101', '11011', '10001'],
  X: ['1001', '0110', '0110', '0110', '1001'],
  Y: ['101', '101', '010', '010', '010'],
  Z: ['1111', '0010', '0100', '1000', '1111'],
  '0': ['0110', '1001', '1001', '1001', '0110'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['1110', '0001', '0110', '1000', '1111'],
  '3': ['1110', '0001', '0110', '0001', '1110'],
  '4': ['1001', '1001', '1111', '0001', '0001'],
  '5': ['1111', '1000', '1110', '0001', '1110'],
  '6': ['0111', '1000', '1110', '1001', '0110'],
  '7': ['1111', '0001', '0010', '0100', '0100'],
  '8': ['0110', '1001', '0110', '1001', '0110'],
  '9': ['0110', '1001', '0111', '0001', '1110'],
  '_': ['0000', '0000', '0000', '0000', '1111'],
  '-': ['000', '000', '111', '000', '000'],
  ':': ['0', '1', '0', '1', '0'],
  ' ': ['00', '00', '00', '00', '00'],
};

function setPngPixel(png, x, y, r, g, b) {
  if (x < 0 || x >= png.width || y < 0 || y >= png.height) return;
  const idx = (y * png.width + x) * 4;
  png.data[idx] = r;
  png.data[idx + 1] = g;
  png.data[idx + 2] = b;
  png.data[idx + 3] = 255;
}

function fillPngRect(png, x, y, w, h, rgb) {
  for (let dy = 0; dy < h; dy += 1) {
    for (let dx = 0; dx < w; dx += 1) {
      setPngPixel(png, x + dx, y + dy, rgb[0], rgb[1], rgb[2]);
    }
  }
}

function drawPngText(png, x, y, text, rgb = [255, 246, 227], scale = 2) {
  let cx = x;
  for (const ch of text.toUpperCase()) {
    const glyph = TINY_FONT[ch] || TINY_FONT[' '];
    for (let r = 0; r < glyph.length; r += 1) {
      for (let c = 0; c < glyph[r].length; c += 1) {
        if (glyph[r][c] === '1') {
          fillPngRect(png, cx + c * scale, y + r * scale, scale, scale, rgb);
        }
      }
    }
    cx += (glyph[0].length + 1) * scale;
  }
}

function blitMagnifiedWithChecker(png, canvas, ox, oy, scale = 4, darkStarry = false) {
  const cw = canvas.width * scale;
  const ch = canvas.height * scale;
  for (let py = 0; py < ch; py += 1) {
    for (let px = 0; px < cw; px += 1) {
      if (darkStarry) {
        const band = py / ch;
        const bg = band < 0.45 ? [18, 13, 20] : band < 0.8 ? [34, 56, 84] : [54, 99, 138];
        setPngPixel(png, ox + px, oy + py, bg[0], bg[1], bg[2]);
      } else {
        const even = ((Math.floor(px / 8) + Math.floor(py / 8)) % 2) === 0;
        const v = even ? 66 : 52;
        setPngPixel(png, ox + px, oy + py, v, v, v + 4);
      }
    }
  }
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const hex = canvas.get(x, y);
      if (hex !== null) {
        fillPngRect(png, ox + x * scale, oy + y * scale, scale, scale, RGB_CACHE.get(hex));
      }
    }
  }
}

function buildLogoShowcasePng(logoCanvas, outFilePath) {
  const SCALE = 4;
  const W = logoCanvas.width * SCALE + 64;
  const H = logoCanvas.height * SCALE + 84;
  const png = new PNG({ width: W, height: H });
  fillPngRect(png, 0, 0, W, H, [18, 13, 20]);
  drawPngText(png, 32, 18, 'WAY_BACK_HOME_LOGO.PNG - 240X84 BESPOKE PIXEL SERIF AT 4X', [255, 240, 153], 2);
  blitMagnifiedWithChecker(png, logoCanvas, 32, 48, SCALE, true);
  fs.mkdirSync(path.dirname(outFilePath), { recursive: true });
  fs.writeFileSync(outFilePath, PNG.sync.write(png));
}

function buildContactSheet(spriteCanvases, uiCanvases) {
  const W = 2420;
  const H = 3720;
  const png = new PNG({ width: W, height: H });
  fillPngRect(png, 0, 0, W, H, [26, 22, 28]);

  drawPngText(png, 28, 20, 'WAY BACK HOME - PHASE V4-1 COMPLETE 37-SPRITE AND 14-UI CONTACT SHEET', [255, 240, 153], 3);

  // Row A: Bespoke 240x84 Logo (at 3x = 720x252 on starry night AND checker) + 32-Color Palette Swatches
  drawPngText(png, 28, 56, 'WAY_BACK_HOME_LOGO 240X84 - 3X ON STARRY ENDING SKY', [245, 222, 192], 2);
  blitMagnifiedWithChecker(png, uiCanvases.logo, 28, 78, 3, true);

  drawPngText(png, 780, 56, 'WAY_BACK_HOME_LOGO - 3X ON NEUTRAL CHECKER', [245, 222, 192], 2);
  blitMagnifiedWithChecker(png, uiCanvases.logo, 780, 78, 3, false);

  drawPngText(png, 1532, 56, '32-COLOR PALETTE RAMPS R1-R8', [245, 222, 192], 2);
  for (let r = 0; r < 8; r += 1) {
    const rx = 1532 + (r % 2) * 356;
    const ry = 84 + Math.floor(r / 2) * 62;
    drawPngText(png, rx, ry, `R${r + 1}`, [247, 200, 68], 2);
    for (let c = 0; c < 4; c += 1) {
      fillPngRect(png, rx + 36 + c * 72, ry - 4, 66, 38, RGB_CACHE.get(PALETTE_LIST[r * 4 + c]));
    }
  }

  // Row B: All 13 4-Direction Character/NPC/Hazard Sheets at 4x (7 cols x 2 rows; includes NEW bouncer_guard!)
  const charKeys = [
    'prodigal_rich', 'prodigal_ragged', 'prodigal_restored', 'father', 'elder_brother', 'temptress', 'false_friend',
    'party_dancer', 'bouncer_guard', 'pig', 'creditor', 'pursuer_creditor', 'accuser_shadow',
  ];

  for (let i = 0; i < charKeys.length; i += 1) {
    const key = charKeys[i];
    const gridCol = i % 7;
    const gridRow = Math.floor(i / 7);
    const bx = 28 + gridCol * 338;
    const by = 366 + gridRow * 700;

    drawPngText(png, bx, by, key, [255, 240, 153], 2);
    const sub =
      key === 'father' ? 'D-L-R-U + ROW4 WAVE 4X' :
      key === 'prodigal_ragged' ? 'D-L-R-U + ROW4 KNEEL 4X' :
      key === 'bouncer_guard' ? 'NEW V3 LANTERN GUARD 4X' : 'IDLE WALK1 WALK2 D-L-R-U 4X';
    drawPngText(png, bx, by + 16, sub, [207, 199, 190], 1);
    blitMagnifiedWithChecker(png, spriteCanvases[key], bx, by + 30, 4);
  }

  // Row C: V2 Hazards, Pickups & Base Puzzle Props at 4x!
  const propY1 = 1784;
  drawPngText(png, 28, propY1, 'V2 STAGE HAZARDS, PICKUPS AND PUZZLE MECHANISMS - 4X', [255, 240, 153], 2);
  const row1Props = [
    { key: 'wine_table', x: 28, sub: 'IDLE 0-1' },
    { key: 'feast_cart', x: 316, sub: 'IDLE - ROLL' },
    { key: 'luxury_chest', x: 604, sub: 'CLOSED - OPENED' },
    { key: 'carob_pod', x: 832, sub: 'IDLE 0-1' },
    { key: 'cactus', x: 1060, sub: 'IDLE 0-1' },
    { key: 'dust_devil', x: 1288, sub: 'SPIN 0-1-2' },
    { key: 'switch_plate', x: 1612, sub: 'UNPRESSED - PRESSED' },
    { key: 'gate_door', x: 1844, sub: 'CLOSED - OPEN 32PX' },
  ];
  for (const p of row1Props) {
    drawPngText(png, p.x, propY1 + 24, p.key, [245, 222, 192], 2);
    drawPngText(png, p.x, propY1 + 40, p.sub, [168, 224, 232], 1);
    blitMagnifiedWithChecker(png, spriteCanvases[p.key], p.x, propY1 + 54, 4);
  }

  const propY2 = 2004;
  const row2Props = [
    { key: 'crumble_tile', x: 28, sub: 'INTACT - SHAKE - PIT' },
    { key: 'trap_ambush', x: 260, sub: 'ARMED - TELEGRAPH - TRIG' },
    { key: 'banquet_table', x: 588, sub: 'CANDLE FLICKER 0-1' },
    { key: 'throne', x: 1012, sub: 'GOLD GLEAM 0-1' },
  ];
  for (const p of row2Props) {
    drawPngText(png, p.x, propY2, p.key, [245, 222, 192], 2);
    drawPngText(png, p.x, propY2 + 16, p.sub, [168, 224, 232], 1);
    blitMagnifiedWithChecker(png, spriteCanvases[p.key], p.x, propY2 + 30, 4);
  }

  // Row D: NEW V3.1 12-Gimmick Suite Multi-Row & Multi-Frame Sheets at 4x!
  const v3Y1 = 2260;
  drawPngText(png, 28, v3Y1, 'NEW V3-1 12-GIMMICK SUITE SPRITES - DUAL THEMES AND STATES - 4X', [255, 240, 153], 2);
  const v3Row1 = [
    { key: 'timed_switch', x: 28, sub: 'UNPRESSED - TICKING HOURGLASS' },
    { key: 'timed_gate', x: 280, sub: 'CLOSED - OPEN BRONZE CREST' },
    { key: 'slippery_puddle', x: 590, sub: 'R0 WINE / R1 MUD 2X2' },
    { key: 'current_tile', x: 820, sub: 'D-L-R-U STREAM 3X4' },
    { key: 'hay_shelter', x: 1080, sub: 'R0 CURTAIN / R1 HAY 2X2' },
    { key: 'rolling_barrel', x: 1400, sub: 'R0 WINE CASK / R1 BOULDER 4X2' },
  ];
  for (const p of v3Row1) {
    drawPngText(png, p.x, v3Y1 + 24, p.key, [245, 222, 192], 2);
    drawPngText(png, p.x, v3Y1 + 40, p.sub, [168, 224, 232], 1);
    blitMagnifiedWithChecker(png, spriteCanvases[p.key], p.x, v3Y1 + 54, 4);
  }

  const v3Y2 = 2600;
  const v3Row2 = [
    { key: 'sand_whirlwind', x: 28, sub: 'COL0 CONDENSE RING - COL1-2 ACTIVE VORTEX - COL3 FADE' },
    { key: 'guilt_echo', x: 640, sub: 'ROW0 DEMAND POUCH / ROW1 SQUANDER GOBLET-COINS 3X2' },
  ];
  for (const p of v3Row2) {
    drawPngText(png, p.x, v3Y2, p.key, [245, 222, 192], 2);
    drawPngText(png, p.x, v3Y2 + 16, p.sub, [168, 224, 232], 1);
    blitMagnifiedWithChecker(png, spriteCanvases[p.key], p.x, v3Y2 + 30, 4);
  }

  // Row E: All 4 Desert/Nostalgia Mirages at 3x (432x144 each)!
  const mirY = 2920;
  drawPngText(png, 28, mirY, '4 NOSTALGIA AND OASIS MIRAGES - INTACT / HEAT HAZE / DISSOLVE - 3X', [255, 240, 153], 2);
  const mirageKeys = ['mirage_house', 'mirage_room', 'mirage_food', 'mirage_smile'];
  for (let i = 0; i < mirageKeys.length; i += 1) {
    const mx = 28 + i * 576;
    drawPngText(png, mx, mirY + 24, mirageKeys[i], [245, 222, 192], 2);
    drawPngText(png, mx, mirY + 40, 'COL0 INTACT   COL1 SHIMMER   COL2 SAND DISSOLVE', [168, 224, 232], 1);
    blitMagnifiedWithChecker(png, spriteCanvases[mirageKeys[i]], mx, mirY + 54, 3);
  }

  // Row F: All 13 Pure Pixel UI Icons & Frames (+ Logo above = 14 UI Assets Total!) at 4x!
  const uiY = 3180;
  drawPngText(png, 28, uiY, '14 PURE PIXEL UI ASSETS - ZERO OS EMOJIS OR TOFU GLYPHS - 4X', [255, 240, 153], 2);
  const uiRow1 = [
    { label: 'ICON_WAYPOINT_ARROW', canvas: uiCanvases.waypoint, x: 28 },
    { label: 'ICON_ALERT_BANG', canvas: uiCanvases.alert, x: 290 },
    { label: 'ICON_COIN', canvas: uiCanvases.coin, x: 520 },
    { label: 'ICON_CAROB', canvas: uiCanvases.carob, x: 700 },
    { label: 'ICON_WIND_ARROW', canvas: uiCanvases.wind, x: 890 },
    { label: 'ICON_GRACE_RING', canvas: uiCanvases.ring, x: 1120 },
    { label: 'DPAD_ARROWS U-D-L-R', canvas: uiCanvases.dpad, x: 1350 },
    { label: 'PANEL_9SLICE', canvas: uiCanvases.panel, x: 1710 },
  ];
  for (const item of uiRow1) {
    drawPngText(png, item.x, uiY + 24, item.label, [245, 222, 192], 2);
    blitMagnifiedWithChecker(png, item.canvas, item.x, uiY + 44, 4);
  }

  const uiY2 = 3370;
  const uiRow2 = [
    { label: 'NEW ICON_TROPHY', canvas: uiCanvases.trophy, x: 28 },
    { label: 'NEW ICON_STOPWATCH', canvas: uiCanvases.stopwatch, x: 290 },
    { label: 'NEW ICON_SHIELD', canvas: uiCanvases.shield, x: 570 },
    { label: 'NEW ICON_LANTERN', canvas: uiCanvases.lantern, x: 830 },
    { label: 'NEW ICON_GAMEPAD', canvas: uiCanvases.gamepad, x: 1100 },
  ];
  for (const item of uiRow2) {
    drawPngText(png, item.x, uiY2, item.label, [255, 240, 153], 2);
    blitMagnifiedWithChecker(png, item.canvas, item.x, uiY2 + 20, 4);
  }

  fs.mkdirSync(OUT_PREVIEW, { recursive: true });
  const outPath = path.join(OUT_PREVIEW, 'art-contact-sheet.png');
  fs.writeFileSync(outPath, PNG.sync.write(png));
  return outPath;
}

// ============================================================================
// 8. Complete 28-Sprite `sprites-manifest.json` (ART_BIBLE v2.1 §3.1 & MASTER_PLAN §2.3 byte-for-byte)
// ============================================================================

function charManifestEntry(key, category, fps, hitbox = { offsetX: -6, offsetY: -8, width: 12, height: 10 }, extraAnims = null, rows = 4) {
  return {
    file: `/assets/sprites/${key}.png`,
    category,
    frameWidth: 24,
    frameHeight: 32,
    columns: 3,
    rows,
    anchor: { x: 12, y: 28 },
    hitbox,
    animations: {
      down:  { row: 0, frames: [1, 0, 2, 0], idleFrame: 0, fps },
      left:  { row: 1, frames: [1, 0, 2, 0], idleFrame: 0, fps },
      right: { row: 2, frames: [1, 0, 2, 0], idleFrame: 0, fps },
      up:    { row: 3, frames: [1, 0, 2, 0], idleFrame: 0, fps },
      ...(extraAnims || {}),
    },
  };
}

function mirageManifestEntry(key) {
  return {
    file: `/assets/sprites/${key}.png`,
    category: 'prop',
    frameWidth: 48,
    frameHeight: 48,
    columns: 3,
    rows: 1,
    anchor: { x: 24, y: 42 },
    hitbox: { offsetX: -18, offsetY: -24, width: 36, height: 28 },
    animations: {
      intact:     { row: 0, frames: [0, 1], idleFrame: 0, fps: 3 },
      dissolving: { row: 0, frames: [1, 2], idleFrame: 2, fps: 6 },
    },
  };
}

function writeSpritesManifest() {
  const manifest = {
    version: 3,
    palette: [...PALETTE_LIST],
    sprites: {
      // 1..8 Characters & NPCs
      prodigal_rich:     charManifestEntry('prodigal_rich', 'character', 8),
      prodigal_ragged:   charManifestEntry(
        'prodigal_ragged',
        'character',
        7,
        { offsetX: -6, offsetY: -8, width: 12, height: 10 },
        { kneel: { row: 4, frames: [1, 2], idleFrame: 0, fps: 4 } },
        5
      ),
      prodigal_restored: charManifestEntry('prodigal_restored', 'character', 8),
      father:            charManifestEntry(
        'father',
        'character',
        10,
        { offsetX: -6, offsetY: -8, width: 12, height: 10 },
        { wave: { row: 4, frames: [0, 1, 2, 1], idleFrame: 1, fps: 6 } },
        5
      ),
      elder_brother:     charManifestEntry('elder_brother', 'character', 6),
      temptress:         charManifestEntry('temptress', 'npc', 7),
      false_friend:      charManifestEntry('false_friend', 'npc', 8),
      party_dancer:      charManifestEntry('party_dancer', 'npc', 9),

      // 9..12 Stage 1 Hazards & Props
      wine_table: {
        file: '/assets/sprites/wine_table.png',
        category: 'hazard',
        frameWidth: 32,
        frameHeight: 32,
        columns: 2,
        rows: 1,
        anchor: { x: 16, y: 28 },
        hitbox: { offsetX: -13, offsetY: -12, width: 26, height: 14 },
        animations: {
          idle: { row: 0, frames: [0, 1], idleFrame: 0, fps: 3 },
        },
      },
      feast_cart: {
        file: '/assets/sprites/feast_cart.png',
        category: 'hazard',
        frameWidth: 32,
        frameHeight: 32,
        columns: 2,
        rows: 1,
        anchor: { x: 16, y: 28 },
        hitbox: { offsetX: -13, offsetY: -12, width: 26, height: 14 },
        animations: {
          idle: { row: 0, frames: [0], idleFrame: 0, fps: 1 },
          roll: { row: 0, frames: [0, 1], idleFrame: 0, fps: 8 },
        },
      },
      luxury_chest: {
        file: '/assets/sprites/luxury_chest.png',
        category: 'prop',
        frameWidth: 24,
        frameHeight: 32,
        columns: 2,
        rows: 1,
        anchor: { x: 12, y: 28 },
        hitbox: { offsetX: -9, offsetY: -12, width: 18, height: 14 },
        animations: {
          closed: { row: 0, frames: [0], idleFrame: 0, fps: 1 },
          opened: { row: 0, frames: [1], idleFrame: 1, fps: 1 },
        },
      },
      throne: {
        file: '/assets/sprites/throne.png',
        category: 'prop',
        frameWidth: 48,
        frameHeight: 48,
        columns: 2,
        rows: 1,
        anchor: { x: 24, y: 42 },
        hitbox: { offsetX: -18, offsetY: -22, width: 36, height: 24 },
        animations: {
          idle: { row: 0, frames: [0, 1], idleFrame: 0, fps: 3 },
        },
      },

      // 13..16 Stage 2 Hazards & Pickups
      pig:              charManifestEntry('pig', 'hazard', 9, { offsetX: -8, offsetY: -10, width: 16, height: 10 }),
      creditor:         charManifestEntry('creditor', 'hazard', 8),
      pursuer_creditor: charManifestEntry('pursuer_creditor', 'hazard', 10),
      carob_pod: {
        file: '/assets/sprites/carob_pod.png',
        category: 'pickup',
        frameWidth: 24,
        frameHeight: 32,
        columns: 2,
        rows: 1,
        anchor: { x: 12, y: 26 },
        hitbox: { offsetX: -7, offsetY: -10, width: 14, height: 12 },
        animations: {
          idle: { row: 0, frames: [0, 1], idleFrame: 0, fps: 4 },
        },
      },

      // 17..22 Stage 3 Desert Hazards & 4 Nostalgia Mirages
      cactus: {
        file: '/assets/sprites/cactus.png',
        category: 'hazard',
        frameWidth: 24,
        frameHeight: 32,
        columns: 2,
        rows: 1,
        anchor: { x: 12, y: 28 },
        hitbox: { offsetX: -7, offsetY: -10, width: 14, height: 12 },
        animations: {
          idle: { row: 0, frames: [0, 1], idleFrame: 0, fps: 2 },
        },
      },
      dust_devil: {
        file: '/assets/sprites/dust_devil.png',
        category: 'hazard',
        frameWidth: 24,
        frameHeight: 32,
        columns: 3,
        rows: 1,
        anchor: { x: 12, y: 28 },
        hitbox: { offsetX: -8, offsetY: -10, width: 16, height: 12 },
        animations: {
          spin: { row: 0, frames: [0, 1, 2], idleFrame: 0, fps: 10 },
        },
      },
      mirage_house: mirageManifestEntry('mirage_house'),
      mirage_room:  mirageManifestEntry('mirage_room'),
      mirage_food:  mirageManifestEntry('mirage_food'),
      mirage_smile: mirageManifestEntry('mirage_smile'),

      // 23..24 Stage 4 Accuser Shadow & Father's Banquet Table
      accuser_shadow: charManifestEntry('accuser_shadow', 'hazard', 9, { offsetX: -7, offsetY: -9, width: 14, height: 11 }),
      banquet_table: {
        file: '/assets/sprites/banquet_table.png',
        category: 'prop',
        frameWidth: 48,
        frameHeight: 32,
        columns: 2,
        rows: 1,
        anchor: { x: 24, y: 28 },
        hitbox: { offsetX: -20, offsetY: -16, width: 40, height: 18 },
        animations: {
          idle: { row: 0, frames: [0, 1], idleFrame: 0, fps: 4 },
        },
      },

      // 25..28 Shared 2D Puzzle & Ambush Props
      switch_plate: {
        file: '/assets/sprites/switch_plate.png',
        category: 'prop',
        frameWidth: 24,
        frameHeight: 24,
        columns: 2,
        rows: 1,
        anchor: { x: 12, y: 16 },
        hitbox: { offsetX: -8, offsetY: -8, width: 16, height: 12 },
        animations: {
          unpressed: { row: 0, frames: [0], idleFrame: 0, fps: 1 },
          pressed:   { row: 0, frames: [1], idleFrame: 1, fps: 1 },
        },
      },
      gate_door: {
        file: '/assets/sprites/gate_door.png',
        category: 'prop',
        frameWidth: 32,
        frameHeight: 32,
        columns: 2,
        rows: 1,
        anchor: { x: 16, y: 28 },
        hitbox: { offsetX: -16, offsetY: -14, width: 32, height: 16 },
        animations: {
          closed: { row: 0, frames: [0], idleFrame: 0, fps: 1 },
          open:   { row: 0, frames: [1], idleFrame: 1, fps: 1 },
        },
      },
      crumble_tile: {
        file: '/assets/sprites/crumble_tile.png',
        category: 'prop',
        frameWidth: 16,
        frameHeight: 16,
        columns: 3,
        rows: 1,
        anchor: { x: 8, y: 8 },
        hitbox: { offsetX: -7, offsetY: -7, width: 14, height: 14 },
        animations: {
          intact:   { row: 0, frames: [0], idleFrame: 0, fps: 1 },
          shaking:  { row: 0, frames: [0, 1], idleFrame: 1, fps: 12 },
          open_pit: { row: 0, frames: [2], idleFrame: 2, fps: 1 },
        },
      },
      trap_ambush: {
        file: '/assets/sprites/trap_ambush.png',
        category: 'prop',
        frameWidth: 24,
        frameHeight: 24,
        columns: 3,
        rows: 1,
        anchor: { x: 12, y: 16 },
        hitbox: { offsetX: -8, offsetY: -8, width: 16, height: 16 },
        animations: {
          armed:     { row: 0, frames: [0], idleFrame: 0, fps: 1 },
          telegraph: { row: 0, frames: [0, 1], idleFrame: 1, fps: 14 },
          triggered: { row: 0, frames: [2], idleFrame: 2, fps: 1 },
        },
      },

      // 29..38 V3.1 12-Gimmick Suite Sprites (ART_BIBLE.md v3.1 §3.1 & MASTER_PLAN.md v3.1 §2.3 byte-exact)
      timed_switch: {
        file: '/assets/sprites/timed_switch.png',
        category: 'prop',
        frameWidth: 24,
        frameHeight: 24,
        columns: 2,
        rows: 1,
        anchor: { x: 12, y: 16 },
        hitbox: { offsetX: -8, offsetY: -8, width: 16, height: 12 },
        animations: {
          unpressed: { row: 0, frames: [0], idleFrame: 0, fps: 1 },
          ticking:   { row: 0, frames: [0, 1], idleFrame: 1, fps: 8 },
        },
      },
      timed_gate: {
        file: '/assets/sprites/timed_gate.png',
        category: 'prop',
        frameWidth: 32,
        frameHeight: 32,
        columns: 2,
        rows: 1,
        anchor: { x: 16, y: 28 },
        hitbox: { offsetX: -16, offsetY: -14, width: 32, height: 16 },
        animations: {
          closed: { row: 0, frames: [0], idleFrame: 0, fps: 1 },
          open:   { row: 0, frames: [1], idleFrame: 1, fps: 1 },
        },
      },
      slippery_puddle: {
        file: '/assets/sprites/slippery_puddle.png',
        category: 'prop',
        frameWidth: 16,
        frameHeight: 16,
        columns: 2,
        rows: 2,
        anchor: { x: 8, y: 8 },
        hitbox: { offsetX: -8, offsetY: -8, width: 16, height: 16 },
        animations: {
          wine: { row: 0, frames: [0, 1], idleFrame: 0, fps: 3 },
          mud:  { row: 1, frames: [0, 1], idleFrame: 0, fps: 2 },
        },
      },
      current_tile: {
        file: '/assets/sprites/current_tile.png',
        category: 'prop',
        frameWidth: 16,
        frameHeight: 16,
        columns: 3,
        rows: 4,
        anchor: { x: 8, y: 8 },
        hitbox: { offsetX: -8, offsetY: -8, width: 16, height: 16 },
        animations: {
          down:  { row: 0, frames: [0, 1, 2], idleFrame: 0, fps: 8 },
          left:  { row: 1, frames: [0, 1, 2], idleFrame: 0, fps: 8 },
          right: { row: 2, frames: [0, 1, 2], idleFrame: 0, fps: 8 },
          up:    { row: 3, frames: [0, 1, 2], idleFrame: 0, fps: 8 },
        },
      },
      bouncer_guard: charManifestEntry('bouncer_guard', 'hazard', 8),
      hay_shelter: {
        file: '/assets/sprites/hay_shelter.png',
        category: 'prop',
        frameWidth: 32,
        frameHeight: 32,
        columns: 2,
        rows: 2,
        anchor: { x: 16, y: 26 },
        hitbox: { offsetX: -14, offsetY: -12, width: 28, height: 16 },
        animations: {
          curtain_idle:     { row: 0, frames: [0], idleFrame: 0, fps: 1 },
          curtain_occupied: { row: 0, frames: [1], idleFrame: 1, fps: 1 },
          hay_idle:         { row: 1, frames: [0], idleFrame: 0, fps: 1 },
          hay_occupied:     { row: 1, frames: [1], idleFrame: 1, fps: 1 },
        },
      },
      rolling_barrel: {
        file: '/assets/sprites/rolling_barrel.png',
        category: 'hazard',
        frameWidth: 24,
        frameHeight: 24,
        columns: 4,
        rows: 2,
        anchor: { x: 12, y: 18 },
        hitbox: { offsetX: -9, offsetY: -9, width: 18, height: 14 },
        animations: {
          roll_cask:    { row: 0, frames: [0, 1, 2, 3], idleFrame: 0, fps: 12 },
          roll_boulder: { row: 1, frames: [0, 1, 2, 3], idleFrame: 0, fps: 12 },
        },
      },
      sand_whirlwind: {
        file: '/assets/sprites/sand_whirlwind.png',
        category: 'hazard',
        frameWidth: 32,
        frameHeight: 32,
        columns: 4,
        rows: 1,
        anchor: { x: 16, y: 28 },
        hitbox: { offsetX: -10, offsetY: -10, width: 20, height: 16 },
        animations: {
          condensing: { row: 0, frames: [0], idleFrame: 0, fps: 6 },
          active:     { row: 0, frames: [1, 2], idleFrame: 1, fps: 12 },
          fading:     { row: 0, frames: [3], idleFrame: 3, fps: 4 },
        },
      },
      guilt_echo: {
        file: '/assets/sprites/guilt_echo.png',
        category: 'hazard',
        frameWidth: 24,
        frameHeight: 32,
        columns: 3,
        rows: 2,
        anchor: { x: 12, y: 28 },
        hitbox: { offsetX: -8, offsetY: -9, width: 16, height: 12 },
        animations: {
          demand_idle:       { row: 0, frames: [0, 1], idleFrame: 0, fps: 5 },
          demand_dissolve:   { row: 0, frames: [2], idleFrame: 2, fps: 4 },
          squander_idle:     { row: 1, frames: [0, 1], idleFrame: 0, fps: 5 },
          squander_dissolve: { row: 1, frames: [2], idleFrame: 2, fps: 4 },
        },
      },
    },
  };

  fs.mkdirSync(OUT_SPRITES, { recursive: true });
  fs.writeFileSync(
    path.join(OUT_SPRITES, 'sprites-manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8'
  );
  return manifest;
}

// ============================================================================
// 9. Generate All 28 Sprites, 9 UI Assets (incl. Logo), Manifest & Previews
// ============================================================================

export function main() {
  const darkCurlyHair = { hi: C.BARK, mid: C.ESPRESSO, sh: C.INK };

  const spriteCanvases = {
    prodigal_rich: buildHumanoidSheet({
      id: 'prodigal_rich',
      hair: darkCurlyHair,
      headband: { hi: C.GOLD_HI, main: C.GOLD, sh: C.GOLD_SH },
      broadShoulders: true,
      capelet: { hi: C.ROSE, mid: C.CRIMSON, sh: C.WINE },
      tunicHi: C.ROSE,
      tunicMid: C.CRIMSON,
      tunicShade: C.WINE,
      feet: 'boots',
    }),

    prodigal_ragged: buildHumanoidSheet({
      id: 'prodigal_ragged',
      extraKneelRow: true, // Row 4 Stage 4-2 self-collapse kneel animation!
      slump: 2,
      narrowShoulders: true,
      hair: darkCurlyHair,
      messySpikes: true,
      wearyBrows: true,
      raggedHem: true,
      tunicHi: C.STONE_HI,
      tunicMid: C.RAG,
      tunicShade: C.COBBLE,
      sleeveHi: C.SKIN_MID,
      sleeveShade: C.SKIN_SH,
      feet: 'bare_muddy',
    }),

    prodigal_restored: buildHumanoidSheet({
      id: 'prodigal_restored',
      hair: darkCurlyHair,
      broadShoulders: true,
      flaredHem: true,
      linenFolds: true,
      diagonalShawl: true,
      graceRing: true,
      tunicHi: C.CREAM,
      tunicMid: C.CREAM,
      tunicShade: C.SKIN_HI,
      feet: 'sandals',
    }),

    father: buildHumanoidSheet({
      id: 'father',
      extraWaveRow: true, // Row 4 Stage 2-2 mirage wave animation!
      hair: { hi: C.CREAM, mid: C.SKIN_HI, sh: C.STONE_HI },
      fullBeard: true,
      broadShoulders: true,
      flaredHem: true,
      wideSleeves: true,
      wideShadow: true,
      innerPanel: { hi: C.CREAM, mid: C.SKIN_HI },
      tunicHi: C.ROSE,
      tunicMid: C.CRIMSON,
      tunicShade: C.WINE,
      feet: 'bare_father',
    }),

    elder_brother: buildHumanoidSheet({
      id: 'elder_brother',
      hair: { hi: C.ESPRESSO, mid: C.INK, sh: C.INK },
      headband: { hi: C.SAND, main: C.OCHRE, sh: C.WOOD },
      sternBrows: true,
      broadShoulders: true,
      crossedArms: true,
      tunicHi: C.OLIVE,
      tunicMid: C.CYPRESS,
      tunicShade: C.FOLIAGE,
      skirtColor: { hi: C.INDIGO, sh: C.NIGHT },
      feet: 'boots',
      backProp: (fc, dir, _col, headY, torsoY) => {
        if (dir === 'down') {
          fc.vline(5, headY - 1, torsoY + 2, C.WOOD);
          fc.vline(6, headY, torsoY + 3, C.MUD);
          fc.hline(3, 7, headY - 2, C.STONE_HI);
          fc.hline(3, 6, headY - 1, C.COBBLE);
          fc.set(3, headY, C.COBBLE);
        } else if (dir === 'left') {
          for (let i = 0; i < 7; i += 1) fc.set(15 + Math.floor(i * 0.5), torsoY + 3 - i, C.WOOD);
          fc.hline(17, 20, headY - 1, C.STONE_HI);
          fc.hline(18, 20, headY, C.COBBLE);
          fc.set(20, headY + 1, C.COBBLE);
        } else if (dir === 'right') {
          for (let i = 0; i < 7; i += 1) fc.set(8 - Math.floor(i * 0.5), torsoY + 3 - i, C.WOOD);
          fc.hline(3, 6, headY - 1, C.STONE_HI);
          fc.hline(3, 5, headY, C.COBBLE);
          fc.set(3, headY + 1, C.COBBLE);
        }
      },
    }),

    temptress: buildHumanoidSheet({
      id: 'temptress',
      hair: darkCurlyHair,
      veilAndTiara: true,
      flaredHem: true,
      temptressProp: true,
      innerPanel: { hi: C.VIOLET, mid: C.MULBERRY },
      tunicHi: C.ROSE,
      tunicMid: C.CRIMSON,
      tunicShade: C.WINE,
      robeShade: C.WINE,
      sleeveHi: C.ROSE,
      sleeveShade: C.VIOLET,
      feet: 'gown',
    }),

    false_friend: buildHumanoidSheet({
      id: 'false_friend',
      hair: { hi: C.WOOD, mid: C.MUD, sh: C.ESPRESSO },
      banquetCap: true,
      slyEyes: true,
      flaredHem: true,
      raisedGoblet: true,
      innerPanel: { hi: C.GOLD, mid: C.OCHRE },
      tunicHi: C.CYAN,
      tunicMid: C.AZURE,
      tunicShade: C.INDIGO,
      feet: 'boots',
    }),

    party_dancer: buildHumanoidSheet({
      id: 'party_dancer',
      hair: darkCurlyHair,
      dancerFloralCrown: true,
      flaredHem: true,
      dancerTambourine: true,
      waistSash: { top: C.GOLD, bottom: C.AZURE },
      innerPanel: { hi: C.GOLD, mid: C.OCHRE },
      tunicHi: C.ROSE,
      tunicMid: C.CRIMSON,
      tunicShade: C.WINE,
      robeShade: C.INDIGO,
      sleeveHi: C.ROSE,
      sleeveShade: C.WINE,
      feet: 'dancer_skirt', // 100% modest ankle-length festive attire!
    }),

    wine_table: buildWineTableSheet(),
    feast_cart: buildFeastCartSheet(),
    luxury_chest: buildLuxuryChestSheet(),
    throne: buildThroneSheet(),

    pig: buildPigSheet(),

    creditor: buildHumanoidSheet({
      id: 'creditor',
      hair: { hi: C.ESPRESSO, mid: C.INK, sh: C.INK },
      tallCap: true,
      sternBrows: true,
      narrowShoulders: true,
      outstretchedScroll: true,
      tunicHi: C.INDIGO,
      tunicMid: C.NIGHT,
      tunicShade: C.MULBERRY,
      skirtColor: { hi: C.MULBERRY, sh: C.INK },
      feet: 'boots',
    }),

    pursuer_creditor: buildHumanoidSheet({
      id: 'pursuer_creditor',
      hair: { hi: C.ESPRESSO, mid: C.INK, sh: C.INK },
      pursuerCap: true,
      sternBrows: true,
      broadShoulders: true,
      raisedTorch: true,
      innerPanel: { hi: C.CRIMSON, mid: C.WINE },
      tunicHi: C.WINE,
      tunicMid: C.MULBERRY,
      tunicShade: C.ABYSS,
      skirtColor: { hi: C.CRIMSON, sh: C.MULBERRY },
      feet: 'boots',
    }),

    carob_pod: buildCarobPodSheet(),
    cactus: buildCactusSheet(),
    dust_devil: buildDustDevilSheet(),
    mirage_house: buildMirageHouseSheet(),
    mirage_room: buildMirageRoomSheet(),
    mirage_food: buildMirageFoodSheet(),
    mirage_smile: buildMirageSmileSheet(),

    accuser_shadow: buildAccuserShadowSheet(),
    banquet_table: buildBanquetTableSheet(),

    switch_plate: buildSwitchPlateSheet(),
    gate_door: buildGateDoorSheet(),
    crumble_tile: buildCrumbleTileSheet(),
    trap_ambush: buildTrapAmbushSheet(),

    // 29..38 V3.1 12-Gimmick Suite Sprites!
    timed_switch: buildTimedSwitchSheet(),
    timed_gate: buildTimedGateSheet(),
    slippery_puddle: buildSlipperyPuddleSheet(),
    current_tile: buildCurrentTileSheet(),
    bouncer_guard: buildHumanoidSheet({
      id: 'bouncer_guard',
      hair: { hi: C.ESPRESSO, mid: C.INK, sh: C.INK },
      guardHelmet: true,
      sternBrows: true,
      broadShoulders: true,
      guardLantern: true,
      innerPanel: { hi: C.GOLD, mid: C.OCHRE },
      tunicHi: C.INDIGO,
      tunicMid: C.NIGHT,
      tunicShade: C.ABYSS,
      skirtColor: { hi: C.CRIMSON, sh: C.MULBERRY },
      feet: 'boots',
    }),
    hay_shelter: buildHayShelterSheet(),
    rolling_barrel: buildRollingBarrelSheet(),
    sand_whirlwind: buildSandWhirlwindSheet(),
    guilt_echo: buildGuiltEchoSheet(),
  };

  for (const [key, canvas] of Object.entries(spriteCanvases)) {
    canvas.save(path.join(OUT_SPRITES, `${key}.png`));
  }

  const uiCanvases = buildUiAssets();
  const manifest = writeSpritesManifest();
  const contactPath = buildContactSheet(spriteCanvases, uiCanvases);
  const logoPreviewPath = path.join(OUT_PREVIEW, 'logo-4x-preview.png');
  buildLogoShowcasePng(uiCanvases.logo, logoPreviewPath);

  console.log(
    `Generated ${Object.keys(manifest.sprites).length} sprites, ${Object.keys(uiCanvases).length} UI assets (incl. way_back_home_logo.png), sprites-manifest.json (v${manifest.version}), and ${contactPath}`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
