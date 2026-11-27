// scripts/generate-sprites.mjs
// Procedural NDS Gen 4/5 (HGSS/BW) Pixel Art & UI Generator for 「돌아온 탕자: 함께 집으로」
// Pure Node.js ESM using pngjs — strictly adheres to docs/ART_BIBLE.md v1.1 (32-color palette, warm sel-out, 1px walk bob).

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
// 1. Unified 32-Color Warm Palette (docs/ART_BIBLE.md §2.1 & §3.3 exact order)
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
  // R1
  BARK: '#4E393B',
  ESPRESSO: '#332429',
  INK: '#1E1619',
  ABYSS: '#120D14',
  // R2
  CREAM: '#FFF6E3',
  SKIN_HI: '#F5DEC0',
  SKIN_MID: '#DFA882',
  SKIN_SH: '#B57453',
  // R3
  SAND: '#F2D28B',
  OCHRE: '#D9A85B',
  WOOD: '#A6723F',
  MUD: '#6E472B',
  // R4
  GOLD_HI: '#FFF099',
  GOLD: '#F7C844',
  GOLD_SH: '#D48E24',
  BRONZE: '#8F5319',
  // R5
  ROSE: '#F28D85',
  CRIMSON: '#D14949',
  WINE: '#962934',
  MULBERRY: '#5C1926',
  // R6
  SPROUT: '#B8D474',
  OLIVE: '#78A346',
  CYPRESS: '#466E36',
  FOLIAGE: '#2A4528',
  // R7
  CYAN: '#A8E0E8',
  AZURE: '#5BA3C2',
  INDIGO: '#36638A',
  NIGHT: '#223854',
  // R8
  STONE_HI: '#CFC7BE',
  RAG: '#998F86',
  COBBLE: '#695E63',
  VIOLET: '#432B4F',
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

// Map each palette color to a warm sel-out partner for sunlit (NW) vs shaded (SE) edges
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
// 2. Indexed Pixel Canvas (strictly enforces 32-color palette on game assets)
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

  // Apply 4-connected warm selective outline around current non-null pixels (excluding ground shadow rows if desired)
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
    const buffer = PNG.sync.write(this.toPNG());
    fs.writeFileSync(filePath, buffer);
  }
}

// ============================================================================
// 3. NDS Gen 4/5 Character Sheet Builder (24x32 frames, 3 cols x 4 rows)
//    Row 0: down, Row 1: left, Row 2: right, Row 3: up
//    Col 0: idle, Col 1: walk1 (1px bob + L stride), Col 2: walk2 (1px bob + R stride)
// ============================================================================

function drawGroundShadow(fc, cx = 12, cy = 28, rx = 5.5) {
  for (let x = Math.ceil(cx - rx); x <= Math.floor(cx + rx); x += 1) {
    const dist = Math.abs(x - cx);
    fc.set(x, cy, dist > rx - 1.4 ? C.BARK : C.ESPRESSO);
    if (dist <= rx - 1.8) {
      fc.set(x, cy + 1, C.ESPRESSO);
    }
  }
}

/**
 * Rich modular NDS 24x32 chibi character painter.
 * Notice: Interior shapes are drawn cleanly first, then `applyWarmSelOut` wraps the body/head
 * in warm color-matched dark outlines, followed by crisp interior details (eyes, gold trim, ring, scroll).
 */
function buildHumanoidSheet(spec) {
  const sheet = new PixelCanvas(72, 128);
  const dirs = ['down', 'left', 'right', 'up'];

  for (let row = 0; row < 4; row += 1) {
    const dir = dirs[row];
    for (let col = 0; col < 3; col += 1) {
      const fc = new PixelCanvas(24, 32);
      const isWalk = col > 0;
      const stride = col === 1 ? -1 : col === 2 ? 1 : 0; // -1 = walk1, +1 = walk2
      const bob = isWalk ? -1 : 0; // MANDATORY 1px vertical walk bob on walk1/walk2!
      const slump = spec.slump || 0;
      const headY = 5 + bob + slump;
      const torsoY = 16 + bob + slump;

      // 1) Back-layer props behind body (e.g., elder_brother hoe when facing down/side, cape back)
      if (spec.backProp) {
        spec.backProp(fc, dir, col, headY, torsoY, stride);
      }

      // 2) Feet / Footwear (drawn before outline pass so feet get crisp warm outlines too)
      drawFeet(fc, spec, dir, col, stride);

      // 3) Torso / Garment / Robe + Swinging Arms
      drawTorsoAndArms(fc, spec, dir, col, torsoY, stride);

      // 4) Chibi Head + Hair / Hat Silhouette (interior fills)
      drawHeadAndHair(fc, spec, dir, col, headY);

      // 5) Selective Warm Outline pass over character body/head (y = 0..29)
      fc.applyWarmSelOut(0, 29);

      // 6) Ground shadow tucked neatly under feet at anchor (12, 28)
      drawGroundShadow(fc, 12, 28, spec.wideShadow ? 6.2 : 5.2);
      // Re-stamp lowest sole/barefoot pixels over shadow top row so feet read ultra-crisply!
      drawFeetForeground(fc, spec, dir, col, stride);

      // 7) Crisp Foreground Details (NDS eyes, eyebrows, beard texture, cape clasps, ring, scroll, goblet)
      drawForegroundDetails(fc, spec, dir, col, headY, torsoY, stride);

      sheet.blit(fc, col * 24, row * 32);
    }
  }
  return sheet;
}

function drawFeet(fc, spec, dir, col, stride) {
  const footStyle = spec.feet || 'boots';
  if (footStyle === 'gown') {
    // Modest floor-length silk gown sweeps cleanly to y=27 with subtle walk sway
    const sway = stride;
    for (let y = 24; y <= 27; y += 1) {
      const halfW = y >= 26 ? 6 : 5;
      fc.hline(12 - halfW + sway, 11 + halfW + sway, y, y === 27 ? C.GOLD : spec.robeShade);
    }
    return;
  }

  if (footStyle === 'bare_father') {
    // Father's bare feet & continuous ankles connected directly into hiked robe hem (no floating island gap!)
    if (col === 0) {
      fc.rect(8, 25, 3, 3, C.SKIN_MID);
      fc.rect(13, 25, 3, 3, C.SKIN_MID);
    } else if (dir === 'down' || dir === 'up') {
      const leftFootY = stride < 0 ? 25 : 23;
      const rightFootY = stride > 0 ? 25 : 23;
      // Continuous ankle bridge from robe hem (y=21..22) into bare feet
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
      // Continuous angled shins from hiked robe hem y=21 down to bare feet!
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
    // Distinct opposing side-profile scissor stride between col 1 (walk1) and col 2 (walk2)!
    const fSign = dir === 'left' ? -1 : 1;
    if (col === 1) {
      // walk1: wide open scissor stride (front foot extended forward, back foot trailing high)
      const frontX = fSign < 0 ? 7 : 14;
      const backX = fSign < 0 ? 14 : 7;
      fc.rect(frontX, 24, 3, 3, mainCol);
      fc.set(frontX + (fSign < 0 ? -1 : 3), 26, mainCol); // toe extended
      fc.rect(backX, 23, 3, 3, shadeCol);
    } else {
      // walk2: opposite recovery cross-step (nearside leg back-planted, farside leg tucked forward)
      const nearBackX = fSign < 0 ? 12 : 9;
      const farFrontX = fSign < 0 ? 9 : 12;
      fc.rect(farFrontX, 23, 3, 3, shadeCol);
      fc.rect(nearBackX, 24, 3, 4, mainCol);
    }
  }
}

function drawFeetForeground(fc, spec, dir, col, stride) {
  if (spec.feet === 'bare_father' && col > 0) {
    // Highlight Father's bare toes/instep cleanly while preserving ankle connection!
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
    // Mud smudges on knees/ankles and bare toes for prodigal_ragged!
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
  // Robe bottom Y: Father lifts his robe 2px higher when running; prodigal_ragged has short asymmetric tattered rags
  const hemY =
    spec.id === 'father' ? (isWalk ? torsoY + 6 : torsoY + 9) :
    spec.feet === 'gown' ? 26 :
    spec.raggedHem ? torsoY + 7 :
    torsoY + (spec.shortTunic ? 8 : 9);

  const halfW = spec.broadShoulders ? 5 : spec.narrowShoulders ? 4 : 5;

  // Main garment body with NW -> SE 3-tone cluster shading
  for (let y = torsoY; y <= hemY; y += 1) {
    const dy = y - torsoY;
    let rowHalf = halfW;
    if (dy === 0) rowHalf = halfW - 1;
    if (dy >= 5 && spec.flaredHem) rowHalf = halfW + 1;
    if (isWalk && (dir === 'left' || dir === 'right') && col === 1 && dy >= 5 && !spec.narrowShoulders) {
      rowHalf += 1; // Tunic hem flares slightly on wide stride walk1
    }

    for (let x = 12 - rowHalf; x <= 11 + rowHalf; x += 1) {
      // Strongly asymmetrical torn hem + missing notches for prodigal_ragged!
      if (spec.raggedHem) {
        if (x >= 13 && y >= hemY - 1) continue; // Right side ripped 2px higher!
        if (y === hemY && (x === 9 || x === 11)) continue;
      }
      let color = spec.tunicMid;
      if (x <= 12 - rowHalf + 2 && dy <= 4) color = spec.tunicHi;
      else if (x >= 11 + rowHalf - 1 || dy >= hemY - torsoY - 1) color = spec.tunicShade;
      // Pleated linen fold shading for prodigal_restored!
      if (spec.linenFolds && dy >= 2) {
        if (x === 9 || x === 13) color = C.SKIN_HI;
        if (x === 11 || x === 15) color = C.STONE_HI;
      }
      fc.set(x, y, color);
    }
  }

  // Mud stains & patch stitch on prodigal_ragged knees/hem!
  if (spec.raggedHem) {
    fc.rect(8, hemY - 2, 2, 2, C.MUD);
    fc.set(13, hemY - 3, C.BARK);
    fc.set(12, hemY - 3, C.COBBLE);
  }

  // Crimson collar seam at back of neck for Father (row 3 up) so white hair reads cleanly over robe
  if (spec.id === 'father' && dir === 'up') {
    fc.hline(7, 16, torsoY, C.GOLD);
    fc.hline(6, 17, torsoY + 1, C.CRIMSON);
  }

  // Secondary sash / inner robe / capelet layers
  if (spec.innerPanel && dir !== 'up') {
    const x0 = dir === 'left' ? 8 : dir === 'right' ? 13 : 10;
    const x1 = dir === 'left' ? 10 : dir === 'right' ? 15 : 13;
    for (let y = torsoY + 1; y <= hemY; y += 1) {
      fc.hline(x0, x1, y, y < torsoY + 5 ? spec.innerPanel.hi : spec.innerPanel.mid);
    }
  }

  if (spec.capelet) {
    // Broad royal shoulder capelet (prodigal_rich)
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
    // Festive crimson shawl draped over pleated cream robe (prodigal_restored)
    for (let y = torsoY; y <= torsoY + 6; y += 1) {
      const sx = 8 + Math.floor((y - torsoY) * 0.85);
      fc.hline(Math.max(8, sx - 2), Math.min(15, sx + 1), y, y < torsoY + 3 ? C.CRIMSON : C.WINE);
    }
    fc.hline(8, 15, torsoY + 5, C.GOLD);
  }

  if (spec.skirtColor) {
    // Lower tunic/sash split (elder_brother, creditor) with subtle 1px walk shift
    const shift = isWalk ? stride : 0;
    for (let y = torsoY + 5; y <= hemY; y += 1) {
      fc.hline(12 - halfW, 11 + halfW, y, y === torsoY + 5 ? spec.skirtColor.hi : spec.skirtColor.sh);
    }
    if (isWalk) fc.set(12 + shift * 3, hemY, spec.skirtColor.hi);
  }

  // Arms & Opposite Walk Swing!
  if (spec.crossedArms && (dir === 'down' || dir === 'left' || dir === 'right')) {
    // Elder brother's signature crossed-arms rigid stance with 1px walk shoulder twist!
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
    const lArmSwing = stride;      // -1 up, +1 down
    const rArmSwing = -stride;
    const armXLeft = 12 - halfW - 1;
    const armXRight = 11 + halfW + 1;

    // Raised goblet arm override for false_friend!
    if (spec.raisedGoblet) {
      const cupSideX = dir === 'down' ? armXLeft - 1 : armXRight;
      const otherX = dir === 'down' ? armXRight : armXLeft;
      fc.rect(cupSideX, torsoY - 3, 2, 5, spec.sleeveHi || spec.tunicHi);
      fc.set(cupSideX, torsoY - 4, C.SKIN_HI);
      fc.rect(otherX, torsoY + 1 + rArmSwing, 2, 5, spec.tunicShade);
      if (dir === 'down') fc.set(otherX, torsoY + 6 + rArmSwing, C.SKIN_MID);
      return;
    }

    // Father wide welcoming sleeves!
    if (spec.wideSleeves && isWalk) {
      fc.rect(armXLeft - 1, torsoY + lArmSwing, 3, 5, spec.tunicHi);
      fc.rect(armXLeft - 1, torsoY + 4 + lArmSwing, 2, 2, C.SKIN_HI);
      fc.rect(armXRight, torsoY + rArmSwing, 3, 5, spec.tunicMid);
      fc.rect(armXRight + 1, torsoY + 4 + rArmSwing, 2, 2, C.SKIN_MID);
      return;
    }

    // Prodigal restored extends right hand (screen-left on down) slightly outward to showcase the ring!
    const leftOut = spec.graceRing && dir === 'down' ? -1 : 0;
    fc.rect(armXLeft + leftOut, torsoY + 1 + lArmSwing, 2, 5, spec.sleeveHi || spec.tunicHi);
    fc.rect(armXRight, torsoY + 1 + rArmSwing, 2, 5, spec.sleeveShade || spec.tunicShade);
    if (dir === 'down') {
      fc.rect(armXLeft + leftOut, torsoY + 5 + lArmSwing, 2, 2, C.SKIN_HI);
      fc.set(armXRight + 1, torsoY + 6 + rArmSwing, C.SKIN_MID);
    }
  } else {
    // Side view (left / right): unmistakable opposite arm swing between idle (col 0), walk1 (col 1), and walk2 (col 2)!
    const fSign = dir === 'left' ? -1 : 1;
    const armHi = spec.sleeveHi || spec.tunicHi;
    const armSh = spec.sleeveShade || spec.tunicShade;

    if (spec.raisedGoblet) {
      const frontX = dir === 'left' ? 6 : 16;
      fc.rect(frontX, torsoY - 3, 2, 5, armHi);
      fc.set(frontX, torsoY - 4, C.SKIN_HI);
      // Trailing cape/arm counter-swing in profile!
      if (col === 1) fc.rect(12 - fSign * 4, torsoY + 2, 3, 4, armSh);
      else if (col === 2) fc.rect(11 + fSign * 1, torsoY + 3, 3, 3, armSh);
    } else if (spec.outstretchedScroll) {
      const frontX = dir === 'left' ? 5 : 16;
      fc.rect(frontX, torsoY + 1, 3, 3, spec.tunicMid);
      fc.set(frontX, torsoY + 2, C.SKIN_MID);
      // Nearside arm swings forward in col 1 and back in col 2!
      if (col === 1) {
        fc.rect(11 + fSign * 1, torsoY + 2, 3, 4, armHi);
        fc.set(11 + fSign * 2, torsoY + 6, C.SKIN_HI);
      } else if (col === 2) {
        fc.rect(12 - fSign * 4, torsoY + 2, 3, 4, armSh);
        fc.set(12 - fSign * 4, torsoY + 6, C.SKIN_MID);
      }
    } else if (col === 0) {
      // Idle: arm resting cleanly at side center
      fc.rect(11, torsoY + 1, 3, 5, armHi);
      fc.rect(11, torsoY + 6, 2, 1, C.SKIN_HI);
    } else if (col === 1) {
      // walk1: nearside arm swings diagonally FORWARD across chest!
      fc.rect(11, torsoY + 1, 3, 2, armHi);
      fc.rect(11 + fSign * 2, torsoY + 2, 3, 3, armHi);
      fc.rect(11 + fSign * 3, torsoY + 4, 2, 2, C.SKIN_HI);
    } else {
      // walk2: nearside arm swings diagonally BACKWARD behind hip, exposing front tunic/chest!
      fc.rect(11 - fSign * 1, torsoY + 1, 3, 2, armSh);
      fc.rect(11 - fSign * 3, torsoY + 2, 3, 3, armSh);
      fc.rect(11 - fSign * 4, torsoY + 4, 2, 2, C.SKIN_MID);
    }
  }
}

function drawHeadAndHair(fc, spec, dir, col, headY) {
  // Rounded 12x10 chibi cranium (x = 6..17, y = headY..headY+9)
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

  // Hair silhouette by direction (organic NDS curved clusters + ear separation on side profile)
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
    // Rounded NDS chibi crown + parted bangs framing face
    fc.hline(8, 15, headY - 1, hMid);
    fc.hline(8, 11, headY - 1, hHi);
    fc.hline(6, 17, headY, hMid);
    fc.hline(7, 11, headY, hHi);
    fc.hline(6, 17, headY + 1, hMid);
    fc.hline(7, 10, headY + 1, hHi);
    fc.hline(15, 17, headY + 1, hSh);
    // Curved side bangs + center hair tuft
    fc.hline(6, 8, headY + 2, hHi);
    fc.hline(15, 17, headY + 2, hSh);
    if (!spec.headband && !spec.tallCap) {
      fc.hline(9, 10, headY + 2, hHi);
      fc.set(10, headY + 3, hMid);
      fc.hline(13, 14, headY + 2, hMid);
      fc.set(14, headY + 3, hSh);
    }
    // Sideburns + cute chibi ears (#DFA882)
    fc.vline(6, headY + 3, headY + 5, hMid);
    fc.vline(17, headY + 3, headY + 5, hSh);
    fc.set(6, headY + 6, C.SKIN_MID);
    fc.set(17, headY + 6, C.SKIN_SH);
  } else {
    // True 3/4 side profile (left or right): rounded nape + distinct chibi ear!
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
      // Ear pixel separating face and back hair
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
      // Ear pixel separating face and back hair
      fc.set(12, headY + 5, C.SKIN_HI);
      fc.set(12, headY + 6, C.SKIN_SH);
    }
  }

  // Distinct character top-half silhouette modifiers!
  if (spec.messySpikes) {
    // Prodigal ragged spiky disheveled hair tufts!
    fc.set(6, headY - 1, hMid);
    fc.set(11, headY - 2, hHi);
    fc.set(16, headY - 2, hSh);
    fc.set(4, headY + 2, hMid);
    fc.set(19, headY + 3, hSh);
  }

  if (spec.fullBeard) {
    // Father's wide, warm silver-white beard & shoulder-length hair (tapered organic silhouette)!
    if (dir === 'down') {
      fc.rect(5, headY + 3, 2, 6, hHi);
      fc.rect(17, headY + 3, 2, 6, hSh);
      // Mustache + full rounded beard tapering gracefully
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
      // Wide flowing silver hair down to shoulders from behind (rounded crown + vertical silver lock shading!)
      for (let dy = -1; dy <= 10; dy += 1) {
        const hw = dy === -1 ? 3 : dy === 0 ? 5 : dy <= 7 ? 6 : dy === 8 ? 6 : dy === 9 ? 5 : 3;
        for (let x = 12 - hw; x <= 11 + hw; x += 1) {
          // Scalloped lock tips at bottom row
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
    // Temptress ornate golden hairpin crown + organically tapered silk veil with soft curved folds!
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
      // Gracefully tapered flowing veil in back (rounded shoulders -> scalloped gold-trimmed tip)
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
      // Side profile: diagonal stepped cascade flowing smoothly from crown behind shoulders!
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

  if (spec.banquetCap) {
    // False friend tilted azure banquet beret + tall cyan feather plume!
    fc.hline(5, 17, headY, C.AZURE);
    fc.hline(6, 18, headY - 1, C.AZURE);
    fc.hline(8, 16, headY - 2, C.INDIGO);
    fc.hline(7, 12, headY - 1, C.CYAN);
    // Jaunty feather plume jutting out on upper right!
    fc.set(17, headY - 2, C.CYAN);
    fc.set(18, headY - 3, C.CYAN);
    fc.set(19, headY - 4, C.GOLD_HI);
    fc.set(18, headY - 4, C.CYAN);
  }

  if (spec.tallCap) {
    // Creditor towering angular indigo official miter cap (y = headY-4 .. headY+1)!
    fc.rect(7, headY - 4, 10, 5, C.NIGHT);
    fc.rect(8, headY - 5, 8, 2, C.INDIGO);
    fc.vline(11, headY - 4, headY - 1, C.GOLD);
    fc.vline(12, headY - 4, headY - 1, C.GOLD_SH);
    fc.hline(6, 17, headY + 1, C.NIGHT);
  }
}

function drawForegroundDetails(fc, spec, dir, col, headY, torsoY, stride) {
  // Headbands (prodigal_rich gold band, elder_brother cloth band)
  if (spec.headband) {
    fc.hline(6, 17, headY + 2, spec.headband.main);
    fc.hline(8, 12, headY + 2, spec.headband.hi);
    if (dir === 'up') {
      // Trailing ribbon knot at back of head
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

  // Facial expressions (down, left, right)
  if (dir === 'down') {
    const eyeY = headY + 5;
    if (spec.slyEyes) {
      // Sly smiling squint eyes (false_friend)
      fc.hline(8, 9, eyeY, C.ABYSS);
      fc.set(7, eyeY + 1, C.BARK);
      fc.hline(14, 15, eyeY, C.ABYSS);
      fc.set(16, eyeY + 1, C.BARK);
      fc.hline(10, 13, eyeY + 3, C.BARK);
    } else {
      // Classic NDS 2px vertical eyes with upper sclera/brow nuance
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
        fc.set(7, eyeY + 2, C.MUD); // dirt smudge on cheek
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

  // Signature foreground props & sparkles!
  if (spec.capelet && dir === 'down') {
    fc.hline(11, 12, torsoY + 1, C.GOLD_HI);
    fc.hline(7, 16, torsoY + 8, C.GOLD);
  }

  if (spec.graceRing) {
    // Prodigal restored: clearly readable gleaming gold signet ring (#FFF099 + #F7C844 + #D14949 gem) on right hand!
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
    // Gleaming golden wine goblet held aloft!
    const gx = dir === 'down' ? 4 : dir === 'left' ? 5 : 17;
    const gy = torsoY - 7;
    fc.hline(gx, gx + 2, gy, C.GOLD_HI);
    fc.set(gx + 1, gy, C.CRIMSON);
    fc.hline(gx, gx + 2, gy + 1, C.GOLD);
    fc.set(gx + 1, gy + 2, C.GOLD_SH);
    fc.hline(gx, gx + 2, gy + 3, C.GOLD);
  }

  if (spec.temptressProp && dir !== 'up') {
    // Golden lyre/chalice ornament at side — modest court elegance
    const lx = dir === 'right' ? 16 : 4;
    const ly = torsoY + 1;
    fc.vline(lx, ly, ly + 3, C.GOLD_HI);
    fc.vline(lx + 2, ly, ly + 3, C.GOLD);
    fc.hline(lx, lx + 2, ly + 3, C.GOLD_SH);
    fc.set(lx + 1, ly + 1, C.ROSE);
    // Modest high gold collar
    if (dir === 'down') fc.hline(9, 14, torsoY, C.GOLD_HI);
  }

  if (spec.outstretchedScroll && dir !== 'up') {
    // Creditor's unrolled blank ivory debt scroll (strictly ZERO scribbles/glyphs!)
    const sx = dir === 'down' ? 5 : dir === 'left' ? 2 : 18;
    const sy = torsoY + 2;
    fc.rect(sx, sy, 4, 5, C.CREAM);
    fc.hline(sx, sx + 3, sy, C.SAND);
    fc.hline(sx, sx + 3, sy + 4, C.OCHRE);
    fc.set(sx + 2, sy + 2, C.CRIMSON); // pure wax seal dot, zero text
    // Outline scroll neatly
    fc.hline(sx, sx + 3, sy - 1, C.BARK);
    fc.hline(sx, sx + 3, sy + 5, C.INK);
    fc.vline(sx - 1, sy, sy + 4, C.BARK);
    fc.vline(sx + 4, sy, sy + 4, C.INK);
  }

  if (spec.backProp) {
    if (dir === 'up') {
      // Elder brother's wooden hoe strapped diagonally across his back (bottom-left -> top-right shoulder)!
      for (let i = 0; i < 12; i += 1) {
        const px = 7 + Math.floor(i * 0.75);
        const py = torsoY + 8 - i;
        fc.set(px, py, C.WOOD);
        fc.set(px + 1, py, C.MUD);
      }
      // Angled iron hoe blade above right shoulder (screen-right x=15..19)
      fc.hline(15, 19, headY - 2, C.STONE_HI);
      fc.hline(16, 19, headY - 1, C.COBBLE);
      fc.set(19, headY, C.COBBLE);
    } else if (dir === 'down') {
      // Diagonal leather strap across olive tunic chest connecting to back-strapped hoe!
      for (let i = 0; i < 5; i += 1) {
        fc.set(8 + i, torsoY + i, C.WOOD);
      }
    }
  }
}

// ============================================================================
// 4. Special 4-Dir Characters: `pig` (quadruped) & `accuser_shadow` (wraith)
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
        // Plump 16x10 body occupying lower frame around anchor (12, 28)
        fc.oval(11.5, by + 3, 7, 5, C.SKIN_MID);
        fc.oval(10.5, by + 1.5, 5, 3, C.SKIN_HI);
        // Mud spots
        fc.rect(13, by + 2, 3, 2, C.MUD);
        fc.rect(7, by + 5, 2, 2, C.MUD);
        // Short trotting legs
        const ly = stride < 0 ? 27 : 26;
        const ry = stride > 0 ? 27 : 26;
        fc.rect(7, ly - 2, 2, 3, C.MUD);
        fc.rect(14, ry - 2, 2, 3, C.MUD);
        // Floppy ears
        fc.rect(6, by - 2, 3, 2, C.SKIN_SH);
        fc.rect(15, by - 2, 3, 2, C.SKIN_SH);
      } else {
        // Full plump side-profile pig (18px wide!)
        const isLeft = dir === 'left';
        fc.oval(12, by + 3, 8, 4.8, C.SKIN_MID);
        fc.oval(11, by + 1.2, 6, 2.5, C.SKIN_HI);
        // Mud splash on flank & belly
        fc.rect(10, by + 4, 4, 2, C.MUD);
        // Head & snout extension
        const hx = isLeft ? 4 : 16;
        fc.rect(hx, by + 1, 4, 5, C.SKIN_MID);
        fc.rect(isLeft ? 3 : 19, by + 3, 2, 3, C.ROSE); // flat snout
        fc.rect(isLeft ? 6 : 15, by - 1, 3, 2, C.SKIN_SH); // floppy ear
        // Curly tail
        const tx = isLeft ? 20 : 3;
        fc.set(tx, by + 1, C.SKIN_SH);
        fc.set(tx + (isLeft ? 1 : -1), by, C.SKIN_MID);
        // 4 trotting legs
        fc.rect(6 + stride, 25, 2, 3, C.MUD);
        fc.rect(9 - stride, 25, 2, 2, C.SKIN_SH);
        fc.rect(14 - stride, 25, 2, 3, C.MUD);
        fc.rect(16 + stride, 25, 2, 2, C.SKIN_SH);
      }

      fc.applyWarmSelOut(11, 29);
      drawGroundShadow(fc, 12, 28, 6.5);

      // Crisp pig face / tail foreground details
      if (dir === 'down') {
        fc.rect(9, by + 3, 6, 4, C.ROSE);
        fc.set(10, by + 4, C.MULBERRY);
        fc.set(13, by + 4, C.MULBERRY);
        fc.set(8, by + 1, C.ABYSS);
        fc.set(15, by + 1, C.ABYSS);
      } else if (dir === 'up') {
        // Curly pig tail in back!
        fc.set(12, by + 1, C.ROSE);
        fc.set(13, by, C.ROSE);
        fc.set(12, by - 1, C.SKIN_SH);
      } else {
        const ex = dir === 'left' ? 6 : 17;
        fc.set(ex, by + 2, C.ABYSS);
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

      // Gaunt hunched hooded wraith with cinched waist & billowing S-curved smoke tail!
      // Hourglass width profile per scanline (dy = 0..23): pointed cowl -> wide jagged shoulders -> narrow waist -> billowing smoke wisps
      const profile = [
        [11, 13], [10, 14], [9, 15], [7, 16], [6, 17], // dy 0..4 pointed hunched cowl
        [6, 17], [6, 17], [7, 16],                     // dy 5..7 hood face cavity
        [5, 18], [4, 19], [4, 19], [5, 18], [6, 17],   // dy 8..12 broad menacing jagged shoulders
        [7, 16], [8, 15], [9, 14], [8, 15],            // dy 13..16 cinched gaunt waist (no beetle oval!)
      ];

      for (let dy = 0; dy < profile.length; dy += 1) {
        const [x0, x1] = profile[dy];
        const lean = dy < 5 ? (dir === 'left' ? -1 : dir === 'right' ? 1 : sway) : 0;
        // Violet spectral smoke aura 1px outside body
        fc.set(x0 - 1 + lean, hy + dy, dy % 3 === 0 ? C.COBBLE : C.VIOLET);
        fc.set(x1 + 1 + lean, hy + dy, dy % 3 === 1 ? C.COBBLE : C.VIOLET);
        for (let x = x0 + lean; x <= x1 + lean; x += 1) {
          const isFold = (x + dy) % 5 === 0 && dy >= 8;
          fc.set(x, hy + dy, isFold ? C.INK : C.ABYSS);
        }
      }

      // Asymmetric billowing S-curved smoky lower tail wisps (dy = 17..24, swaying oppositely between col 1 & col 2!)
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
      // Detached drifting shadow smoke motes
      fc.set(6 - sway, hy + 21, C.VIOLET);
      fc.set(17 + sway, hy + 20, C.COBBLE);

      // Extended crooked shadowy claws reaching forward!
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
        // Upper reaching claw
        fc.hline(c1x, c1x + 4, hy + 10 + sway, C.ABYSS);
        fc.set(isLeft ? c1x : c1x + 4, hy + 11 + sway, C.ROSE);
        // Lower secondary claw
        fc.hline(c2x, c2x + 4, hy + 13 - sway, C.VIOLET);
        fc.set(isLeft ? c2x : c2x + 4, hy + 14 - sway, C.ROSE);
      } else {
        // Row 3 (up): Pure dark cowl & tattered violet cloak folds — ZERO red vertical stripe!
        fc.vline(9, hy + 8, hy + 14, C.INK);
        fc.vline(14, hy + 8, hy + 14, C.INK);
        fc.set(11 + sway, hy - 1, C.VIOLET);
      }

      // Piercing glowing coral-rose eyes (#F28D85 + #FFF099 pinpoint)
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
// 5. Pickups & Oblique 3/4 NDS Props (carob_pod, luxury_chest, banquet_table, throne, mirage_house)
// ============================================================================

function buildCarobPodSheet() {
  const sheet = new PixelCanvas(48, 32);
  for (let col = 0; col < 2; col += 1) {
    const fc = new PixelCanvas(24, 32);
    const bob = col === 1 ? -1 : 0;
    const oy = 6 + bob;

    // Two curved crescent carob pods + olive leaves
    // Stem & vibrant green leaves at top
    fc.rect(11, oy + 1, 2, 3, C.MUD);
    fc.oval(8.5, oy + 3, 3.5, 2, C.OLIVE);
    fc.hline(7, 9, oy + 2, C.SPROUT);
    fc.oval(15, oy + 3, 3.5, 2, C.CYPRESS);
    fc.hline(14, 16, oy + 2, C.OLIVE);

    // Curved crescent pod 1 (left-front)
    const podPts = [
      [10, 5, 3], [9, 6, 3], [8, 7, 3], [7, 8, 4], [7, 9, 4],
      [8, 10, 4], [9, 11, 4], [10, 12, 4], [12, 13, 4], [14, 13, 3],
    ];
    for (const [px, py, pw] of podPts) {
      fc.hline(px, px + pw - 1, oy + py, C.MUD);
      fc.set(px, oy + py, C.WOOD);
    }
    // Second smaller pod behind right
    for (let dy = 6; dy <= 11; dy += 1) {
      fc.hline(13, 16, oy + dy, dy < 9 ? C.WOOD : C.MUD);
    }

    fc.applyWarmSelOut(2, 23);
    drawGroundShadow(fc, 12, 26, 4.5);

    // Sparkle glint shifting between frames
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

function buildLuxuryChestSheet() {
  const sheet = new PixelCanvas(48, 32);

  // Frame 0: Closed glittering crimson & royal gold chest
  {
    const fc = new PixelCanvas(24, 32);
    // 3/4 oblique front + arched lid (x=4..19, y=12..27)
    fc.rect(4, 17, 16, 10, C.CRIMSON);
    fc.rect(14, 18, 6, 9, C.WINE);
    // Arched top lid
    fc.rect(4, 13, 16, 4, C.ROSE);
    fc.rect(5, 12, 14, 2, C.CRIMSON);
    // Gold bands & central lock clasp
    fc.vline(4, 13, 26, C.GOLD);
    fc.vline(19, 13, 26, C.GOLD_SH);
    fc.hline(4, 19, 17, C.GOLD);
    fc.hline(4, 19, 26, C.GOLD_SH);
    fc.rect(10, 16, 4, 4, C.GOLD_HI);
    fc.rect(11, 17, 2, 2, C.BRONZE);

    fc.applyWarmSelOut(9, 28);
    drawGroundShadow(fc, 12, 28, 7.5);
    // Tempting gold star glint
    fc.set(6, 10, C.GOLD_HI);
    fc.hline(5, 7, 11, C.GOLD_HI);
    fc.set(6, 12, C.GOLD_HI);
    sheet.blit(fc, 0, 0);
  }

  // Frame 1: Opened empty trap chest with dark billow of smoke
  {
    const fc = new PixelCanvas(24, 32);
    // Thrown-back lid at top (y=9..14)
    fc.rect(4, 9, 16, 5, C.WINE);
    fc.hline(4, 19, 9, C.GOLD_SH);
    // Dark hollow interior
    fc.rect(5, 14, 14, 4, C.ABYSS);
    // Front chest box
    fc.rect(4, 18, 16, 9, C.WINE);
    fc.vline(4, 18, 26, C.GOLD_SH);
    fc.vline(19, 18, 26, C.BRONZE);
    fc.hline(4, 19, 18, C.GOLD_SH);
    fc.rect(10, 18, 4, 3, C.BRONZE);

    fc.applyWarmSelOut(7, 28);
    drawGroundShadow(fc, 12, 28, 7.5);

    // Rising empty debt smoke wisps (#695E63, #998F86, #432B4F)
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
    // Ground shadows under table legs
    fc.rect(5, 27, 38, 3, C.ESPRESSO);

    // Sturdy carved oak legs & front apron (y=20..28)
    fc.rect(6, 20, 4, 8, C.WOOD);
    fc.rect(8, 20, 2, 8, C.MUD);
    fc.rect(38, 20, 4, 8, C.MUD);
    fc.rect(10, 20, 28, 4, C.MUD);

    // Oblique tabletop (x=4..43, y=10..20)
    fc.rect(4, 10, 40, 10, C.OCHRE);
    fc.hline(4, 43, 10, C.SAND);
    fc.hline(4, 43, 19, C.WOOD);

    // Festive cream & crimson center runner hanging down front!
    fc.rect(14, 10, 20, 14, C.CREAM);
    fc.rect(16, 10, 16, 13, C.CRIMSON);
    fc.hline(14, 33, 23, C.GOLD);

    // Feast dishes:
    // 1) Center golden platter + roasted fattened calf!
    fc.oval(24, 14, 7, 3.2, C.GOLD);
    fc.oval(24, 13, 5.2, 2.6, C.WOOD);
    fc.oval(23, 12, 3.5, 1.6, C.OCHRE);
    fc.hline(19, 20, 12, C.CREAM); // bone end

    // 2) Left unleavened bread & fruit bowl
    fc.oval(11, 15, 3.2, 2, C.SAND);
    fc.set(10, 14, C.CREAM);
    fc.oval(15, 12, 2.2, 1.5, C.OLIVE);
    fc.set(15, 12, C.ROSE);

    // 3) Right wine amphora & fruit
    fc.rect(34, 9, 4, 6, C.WINE);
    fc.hline(35, 36, 8, C.GOLD);
    fc.set(35, 10, C.ROSE);
    fc.oval(39, 15, 2.5, 1.8, C.SPROUT);

    // 4) Twin golden candlesticks at left (x=7) and right (x=40)
    for (const cx of [7, 40]) {
      fc.vline(cx, 8, 12, C.GOLD);
      fc.hline(cx - 1, cx + 1, 12, C.GOLD_SH);
    }

    fc.applyWarmSelOut(4, 28);

    // Flickering candle flames (2-frame lively warm glow!)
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

    // 3-step limestone & royal red-carpet dais (y=31..44, anchor y=42)
    fc.rect(5, 39, 38, 5, C.STONE_HI);
    fc.hline(5, 42, 43, C.RAG);
    fc.rect(8, 35, 32, 4, C.STONE_HI);
    fc.hline(8, 39, 38, C.RAG);
    fc.rect(11, 31, 26, 4, C.STONE_HI);
    // Crimson carpet runner cascading down center of dais steps
    fc.rect(18, 31, 12, 13, C.CRIMSON);
    fc.vline(18, 31, 43, C.GOLD);
    fc.vline(29, 31, 43, C.GOLD);

    // Towering Golden Throne Backrest (x=14..33, y=5..31)
    fc.rect(15, 8, 18, 23, C.GOLD);
    fc.rect(17, 6, 14, 3, C.GOLD_HI);
    // Crown spires at top of throne
    fc.vline(15, 4, 8, C.GOLD_HI);
    fc.vline(23, 2, 7, C.GOLD_HI);
    fc.vline(24, 2, 7, C.GOLD);
    fc.vline(32, 4, 8, C.GOLD_SH);
    // Cold azure jewel finials hinting at heartless luxury
    fc.rect(23, 5, 2, 2, C.CYAN);
    fc.set(15, 5, C.AZURE);
    fc.set(32, 5, C.AZURE);

    // Padded tufted velvet crimson backrest cushion & seat + sculpted gold armrests (NO slash across red cushion!)
    fc.rect(18, 11, 12, 13, C.WINE);
    fc.rect(19, 12, 10, 11, C.CRIMSON);
    fc.hline(19, 25, 12, C.ROSE);
    // Tufted diamond buttons on royal velvet backrest
    for (const [tx, ty] of [[21, 15], [26, 15], [23, 18], [21, 21], [26, 21]]) {
      fc.set(tx, ty, C.MULBERRY);
      fc.set(tx, ty - 1, C.ROSE);
    }
    fc.rect(16, 24, 16, 5, C.CRIMSON);
    fc.hline(17, 26, 24, C.ROSE);
    fc.hline(16, 31, 28, C.MULBERRY);
    // Sculpted lion-paw gold armrests
    fc.rect(13, 20, 4, 11, C.GOLD);
    fc.rect(13, 20, 3, 3, C.GOLD_HI);
    fc.rect(31, 20, 4, 11, C.GOLD_SH);
    fc.rect(31, 20, 3, 3, C.GOLD);

    fc.applyWarmSelOut(1, 45);

    // Animated specular gleam strictly along the GOLD FRAME, finials, and armrests!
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

function buildMirageHouseSheet() {
  const sheet = new PixelCanvas(144, 48);

  // Build intact base frame first
  const base = new PixelCanvas(48, 48);
  // Warm sand & oasis water pool at base (anchor y=42)
  base.oval(24, 41, 19, 4, C.SAND);
  base.oval(36, 40, 6, 2.5, C.AZURE);
  base.oval(35, 39.5, 3.5, 1.3, C.CYAN);

  // Judean sandstone dome inn (x=8..32, y=12..40)
  // Dome roof
  base.oval(20, 16, 10, 6, C.OCHRE);
  base.oval(18, 14, 7, 4, C.SAND);
  base.hline(19, 21, 9, C.GOLD_HI); // spire finial
  // Main mudbrick walls
  base.rect(9, 17, 22, 23, C.SAND);
  base.rect(24, 18, 7, 22, C.OCHRE);
  base.hline(8, 31, 17, C.CREAM);
  // Warm inviting arched doorway & glowing lantern windows
  base.rect(17, 29, 6, 11, C.GOLD);
  base.rect(18, 28, 4, 12, C.GOLD_HI);
  base.rect(12, 22, 3, 4, C.GOLD_HI);
  base.rect(25, 22, 3, 4, C.GOLD);

  // Oasis date palm tree on right (x=33..44, y=10..39)
  for (let y = 18; y <= 38; y += 1) {
    const tx = 36 + Math.round(Math.sin((y - 18) * 0.2) * 1.5);
    base.hline(tx, tx + 2, y, y % 2 === 0 ? C.WOOD : C.MUD);
  }
  // Lush palm fronds
  base.oval(37, 15, 6, 3, C.OLIVE);
  base.hline(32, 37, 13, C.SPROUT);
  base.hline(38, 43, 14, C.CYPRESS);
  base.hline(31, 34, 16, C.OLIVE);
  base.hline(40, 44, 17, C.FOLIAGE);

  base.applyWarmSelOut(7, 44);
  // Subtle mirage cyan rim highlights on base
  base.hline(12, 18, 10, C.CYAN);
  base.set(7, 24, C.CYAN);
  base.set(42, 28, C.CYAN);

  // Col 0: Crisp intact oasis shelter
  sheet.blit(base, 0, 0);

  // Col 1: Shimmering mirage heat-haze (alternating 1-2px horizontal wave shift + cyan sparkles)
  const wave = new PixelCanvas(48, 48);
  for (let y = 0; y < 48; y += 1) {
    const shift = Math.round(Math.sin(y * 0.65) * 1.6);
    for (let x = 0; x < 48; x += 1) {
      const c = base.get(x, y);
      if (c !== null) {
        // Tint occasional edge pixels cyan to sell optical mirage shimmer
        const outCol = (x + y) % 13 === 0 ? C.CYAN : c;
        wave.set(x + shift, y, outCol);
      }
    }
  }
  sheet.blit(wave, 48, 0);

  // Col 2: Dissolving into drifting sand & cyan mirage motes!
  const diss = new PixelCanvas(48, 48);
  for (let y = 0; y < 48; y += 1) {
    const shift = (y % 2 === 0 ? 1 : -1) * (2 + (y % 3));
    for (let x = 0; x < 48; x += 1) {
      const c = base.get(x, y);
      if (c === null) continue;
      // Deterministic dissolve mask (~58% vanished, rest scattered into sand & cyan motes)
      const hash = (x * 37 + y * 17) % 11;
      if (hash >= 5) continue;
      const moteCol = hash === 0 ? C.CYAN : hash === 1 ? C.AZURE : hash === 2 ? C.SAND : C.OCHRE;
      diss.set(x + shift, y - (hash % 2), moteCol);
    }
  }
  sheet.blit(diss, 96, 0);

  return sheet;
}

// ============================================================================
// 6. Six NDS UI Pixel Assets (public/assets/ui/) — Zero Embedded Text!
// ============================================================================

function buildUiAssets() {
  // 1) icon_coin.png (16x16) — Gold coin with pure star/diamond facet, ZERO digits/letters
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
    B: C.ESPRESSO,
    E: C.BRONZE,
    S: C.GOLD_SH,
    G: C.GOLD,
    H: C.GOLD_HI,
    W: C.CREAM,
  });
  coin.save(path.join(OUT_UI, 'icon_coin.png'));

  // 2) icon_carob.png (16x16) — Connected olive leaves + glossy curved ochre/wood/mud carob pod!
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
    F: C.FOLIAGE,
    L: C.OLIVE,
    S: C.SPROUT,
    B: C.ESPRESSO,
    H: C.OCHRE,
    O: C.WOOD,
    W: C.WOOD,
    M: C.MUD,
  });
  carob.save(path.join(OUT_UI, 'icon_carob.png'));

  // 3) icon_wind_arrow.png (16x16) — Crisp UP wind-vane arrow (#FFF099, #A8E0E8, #1E1619)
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
    I: C.INK,
    H: C.GOLD_HI,
    C: C.CYAN,
    A: C.AZURE,
  });
  wind.save(path.join(OUT_UI, 'icon_wind_arrow.png'));

  // 4) icon_grace_ring.png (16x16) — Father's gold signet ring & festive crimson gem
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
    B: C.ESPRESSO,
    E: C.BRONZE,
    R: C.CRIMSON,
    W: C.GOLD_HI,
    M: C.WINE,
    G: C.GOLD,
    H: C.GOLD_HI,
    S: C.GOLD_SH,
  });
  ring.save(path.join(OUT_UI, 'icon_grace_ring.png'));

  // 5) dpad_arrows.png (64x16 — col 0: UP, col 1: DOWN, col 2: LEFT, col 3: RIGHT)
  const dpad = new PixelCanvas(64, 16);
  const dpadStamps = [
    // UP
    [
      '.......HH.......',
      '......HHGG......',
      '.....HHHGGG.....',
      '....HHHHGGGG....',
      '......HHGG......',
      '......HHGG......',
      '......HHGG......',
      '......GGGG......',
    ],
    // DOWN
    [
      '......HHGG......',
      '......HHGG......',
      '......HHGG......',
      '......HHGG......',
      '....HHHHGGGG....',
      '.....HHHGGG.....',
      '......HHGG......',
      '.......GG.......',
    ],
    // LEFT
    [
      '.......HH.......',
      '......HHH.......',
      '.....HHHHGGGG...',
      '....HHHHHGGGG...',
      '.....HHHHGGGG...',
      '......GGG.......',
      '.......GG.......',
      '................',
    ],
    // RIGHT
    [
      '........HH......',
      '........HHH.....',
      '...HHHHGGGGH....',
      '...HHHHGGGGG....',
      '...GGGGGGGGH....',
      '........GGG.....',
      '........GG......',
      '................',
    ],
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

  // 6) panel_9slice.png (24x24 — 8x8 corners/edges/center NDS dialogue frame)
  const panel = new PixelCanvas(24, 24);
  panel.rect(0, 0, 24, 24, C.CREAM);
  // Outer 1px ink border (rounded corners)
  panel.hline(1, 22, 0, C.INK);
  panel.hline(1, 22, 23, C.INK);
  panel.vline(0, 1, 22, C.INK);
  panel.vline(23, 1, 22, C.INK);
  panel.set(0, 0, null);
  panel.set(23, 0, null);
  panel.set(0, 23, null);
  panel.set(23, 23, null);
  // Sculpted 2px Royal Gold frame (#FFF099 / #F7C844 / #D48E24)
  panel.hline(1, 22, 1, C.GOLD_HI);
  panel.vline(1, 1, 22, C.GOLD_HI);
  panel.hline(1, 22, 22, C.GOLD_SH);
  panel.vline(22, 1, 22, C.GOLD_SH);
  panel.hline(2, 21, 2, C.GOLD_SH);
  panel.vline(2, 2, 21, C.GOLD_SH);
  panel.hline(2, 21, 21, C.BRONZE);
  panel.vline(21, 2, 21, C.BRONZE);
  // Inner warm sand hairline
  panel.hline(3, 20, 3, C.SAND);
  panel.hline(3, 20, 20, C.SAND);
  panel.vline(3, 3, 20, C.SAND);
  panel.vline(20, 3, 20, C.SAND);
  // Decorative NDS corner rivets inside the 8x8 corner slices
  for (const [rx, ry] of [[3, 3], [19, 3], [3, 19], [19, 19]]) {
    panel.rect(rx, ry, 2, 2, C.GOLD);
    panel.set(rx, ry, C.GOLD_HI);
  }
  panel.save(path.join(OUT_UI, 'panel_9slice.png'));

  return { coin, carob, wind, ring, dpad, panel };
}

// ============================================================================
// 7. 4x Magnified Preview Contact Sheet (ONLY for preview/art-contact-sheet.png)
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
  const upper = text.toUpperCase();
  for (const ch of upper) {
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

function blitMagnifiedWithChecker(png, canvas, ox, oy, scale = 4) {
  const cw = canvas.width * scale;
  const ch = canvas.height * scale;
  // Neutral mid-value checkerboard background (8x8 screen px squares)
  for (let py = 0; py < ch; py += 1) {
    for (let px = 0; px < cw; px += 1) {
      const even = ((Math.floor(px / 8) + Math.floor(py / 8)) % 2) === 0;
      const v = even ? 66 : 52;
      setPngPixel(png, ox + px, oy + py, v, v, v + 4);
    }
  }
  // Blit scaled sprite pixels
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const hex = canvas.get(x, y);
      if (hex !== null) {
        fillPngRect(png, ox + x * scale, oy + y * scale, scale, scale, RGB_CACHE.get(hex));
      }
    }
  }
}

function buildContactSheet(spriteCanvases, uiCanvases) {
  const SCALE = 4;
  const W = 1940;
  const H = 1940;
  const png = new PNG({ width: W, height: H });
  fillPngRect(png, 0, 0, W, H, [28, 24, 30]);

  drawPngText(png, 28, 20, 'RETURN OF THE PRODIGAL - PHASE 2 NDS 4X ART CONTACT SHEET', [255, 240, 153], 3);

  // 1) 32-Color Unified Warm Palette Swatches (8 Ramps x 4 Colors)
  drawPngText(png, 28, 56, '32-COLOR WARM PALETTE RAMPS R1-R8', [245, 222, 192], 2);
  for (let r = 0; r < 8; r += 1) {
    const rx = 28 + r * 234;
    drawPngText(png, rx, 76, `R${r + 1}`, [247, 200, 68], 2);
    for (let c = 0; c < 4; c += 1) {
      const hex = PALETTE_LIST[r * 4 + c];
      fillPngRect(png, rx + c * 48, 94, 44, 28, RGB_CACHE.get(hex));
    }
  }

  // 2) Ten 4-Direction Character/NPC/Hazard Sheets (2 rows of 5 sheets at 4x = 288x512 each!)
  const charKeys = [
    'prodigal_rich', 'prodigal_ragged', 'prodigal_restored', 'father', 'elder_brother',
    'temptress', 'false_friend', 'pig', 'creditor', 'accuser_shadow',
  ];

  for (let i = 0; i < charKeys.length; i += 1) {
    const key = charKeys[i];
    const gridCol = i % 5;
    const gridRow = Math.floor(i / 5);
    const bx = 28 + gridCol * 378;
    const by = 148 + gridRow * 576;

    drawPngText(png, bx, by, key, [255, 240, 153], 2);
    drawPngText(png, bx, by + 16, 'IDLE   WALK1  WALK2   D-L-R-U', [207, 199, 190], 1);
    blitMagnifiedWithChecker(png, spriteCanvases[key], bx, by + 30, SCALE);
  }

  // 3) Five Pickups & Large Oblique Props at 4x (zero overlap!)
  const propY = 1316;
  drawPngText(png, 28, propY, 'PICKUPS AND 3-4 OBLIQUE PROPS - 4X', [255, 240, 153], 2);
  const propPlacements = [
    { key: 'carob_pod', x: 28, sub: 'IDLE 0-1' },
    { key: 'luxury_chest', x: 256, sub: 'CLOSED - OPENED' },
    { key: 'banquet_table', x: 484, sub: 'CANDLE FLICKER 0-1' },
    { key: 'throne', x: 904, sub: 'GOLD GLEAM 0-1' },
    { key: 'mirage_house', x: 1324, sub: 'INTACT - HAZE - DISSOLVE' },
  ];
  for (const p of propPlacements) {
    drawPngText(png, p.x, propY + 24, p.key, [245, 222, 192], 2);
    drawPngText(png, p.x, propY + 40, p.sub, [168, 224, 232], 1);
    blitMagnifiedWithChecker(png, spriteCanvases[p.key], p.x, propY + 54, SCALE);
  }

  // 4) Six UI Pixel Assets at 4x
  const uiY = 1690;
  drawPngText(png, 28, uiY, 'UI PIXEL SHEETS - 4X', [255, 240, 153], 2);
  const uiItems = [
    { label: 'ICON_COIN', canvas: uiCanvases.coin, x: 28 },
    { label: 'ICON_CAROB', canvas: uiCanvases.carob, x: 220 },
    { label: 'ICON_WIND_ARROW', canvas: uiCanvases.wind, x: 420 },
    { label: 'ICON_GRACE_RING', canvas: uiCanvases.ring, x: 650 },
    { label: 'DPAD_ARROWS U-D-L-R', canvas: uiCanvases.dpad, x: 880 },
    { label: 'PANEL_9SLICE', canvas: uiCanvases.panel, x: 1240 },
  ];
  for (const item of uiItems) {
    drawPngText(png, item.x, uiY + 24, item.label, [245, 222, 192], 2);
    blitMagnifiedWithChecker(png, item.canvas, item.x, uiY + 44, SCALE);
  }

  fs.mkdirSync(OUT_PREVIEW, { recursive: true });
  const outPath = path.join(OUT_PREVIEW, 'art-contact-sheet.png');
  fs.writeFileSync(outPath, PNG.sync.write(png));
  return outPath;
}

// ============================================================================
// 8. Exact `sprites-manifest.json` Schema (docs/ART_BIBLE.md §3.3 byte-for-byte)
// ============================================================================

function charManifestEntry(key, category, fps, hitbox = { offsetX: -6, offsetY: -8, width: 12, height: 10 }) {
  return {
    file: `/assets/sprites/${key}.png`,
    category,
    frameWidth: 24,
    frameHeight: 32,
    columns: 3,
    rows: 4,
    anchor: { x: 12, y: 28 },
    hitbox,
    animations: {
      down:  { row: 0, frames: [1, 0, 2, 0], idleFrame: 0, fps },
      left:  { row: 1, frames: [1, 0, 2, 0], idleFrame: 0, fps },
      right: { row: 2, frames: [1, 0, 2, 0], idleFrame: 0, fps },
      up:    { row: 3, frames: [1, 0, 2, 0], idleFrame: 0, fps },
    },
  };
}

function writeSpritesManifest() {
  const manifest = {
    version: 1,
    palette: [...PALETTE_LIST],
    sprites: {
      prodigal_rich:     charManifestEntry('prodigal_rich', 'character', 8),
      prodigal_ragged:   charManifestEntry('prodigal_ragged', 'character', 7),
      prodigal_restored: charManifestEntry('prodigal_restored', 'character', 8),
      father:            charManifestEntry('father', 'character', 10),
      elder_brother:     charManifestEntry('elder_brother', 'character', 6),
      temptress:         charManifestEntry('temptress', 'npc', 7),
      false_friend:      charManifestEntry('false_friend', 'npc', 8),
      pig:               charManifestEntry('pig', 'hazard', 9, { offsetX: -8, offsetY: -10, width: 16, height: 10 }),
      creditor:          charManifestEntry('creditor', 'hazard', 8),
      accuser_shadow:    charManifestEntry('accuser_shadow', 'hazard', 8, { offsetX: -7, offsetY: -9, width: 14, height: 11 }),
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
      mirage_house: {
        file: '/assets/sprites/mirage_house.png',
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
// 9. Generate All 15 Sprites, 6 UI Assets, Manifest & 4x Contact Sheet
// ============================================================================

function main() {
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
      slump: 2, // Visibly slumped 2px lower posture than rich/restored!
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
        // 3D spatially consistent back-strapped wooden hoe (right shoulder -> left hip across all 4 views!)
        if (dir === 'down') {
          // Facing camera: right shoulder is screen-left (x=4..8)
          fc.vline(5, headY - 1, torsoY + 2, C.WOOD);
          fc.vline(6, headY, torsoY + 3, C.MUD);
          fc.hline(3, 7, headY - 2, C.STONE_HI);
          fc.hline(3, 6, headY - 1, C.COBBLE);
          fc.set(3, headY, C.COBBLE);
        } else if (dir === 'left') {
          // Facing left: back is screen-right (x=16..20), hoe angles backward above shoulder!
          for (let i = 0; i < 7; i += 1) {
            fc.set(15 + Math.floor(i * 0.5), torsoY + 3 - i, C.WOOD);
          }
          fc.hline(17, 20, headY - 1, C.STONE_HI);
          fc.hline(18, 20, headY, C.COBBLE);
          fc.set(20, headY + 1, C.COBBLE);
        } else if (dir === 'right') {
          // Facing right: back is screen-left (x=3..7), hoe angles backward above shoulder!
          for (let i = 0; i < 7; i += 1) {
            fc.set(8 - Math.floor(i * 0.5), torsoY + 3 - i, C.WOOD);
          }
          fc.hline(3, 6, headY - 1, C.STONE_HI);
          fc.hline(3, 5, headY, C.COBBLE);
          fc.set(3, headY + 1, C.COBBLE);
        }
      },
    }),

    temptress: buildHumanoidSheet({
      id: 'temptress',
      hair: { hi: C.BARK, mid: C.ESPRESSO, sh: C.INK },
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
      feet: 'gown', // Strictly modest floor-length silk attire!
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

    accuser_shadow: buildAccuserShadowSheet(),
    carob_pod: buildCarobPodSheet(),
    luxury_chest: buildLuxuryChestSheet(),
    banquet_table: buildBanquetTableSheet(),
    throne: buildThroneSheet(),
    mirage_house: buildMirageHouseSheet(),
  };

  for (const [key, canvas] of Object.entries(spriteCanvases)) {
    canvas.save(path.join(OUT_SPRITES, `${key}.png`));
  }

  const uiCanvases = buildUiAssets();
  const manifest = writeSpritesManifest();
  const contactPath = buildContactSheet(spriteCanvases, uiCanvases);

  console.log(
    `Generated ${Object.keys(manifest.sprites).length} sprites, 6 UI sheets, sprites-manifest.json, and ${contactPath}`
  );
}

main();
