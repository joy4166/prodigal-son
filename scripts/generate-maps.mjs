// scripts/generate-maps.mjs
// V4.1 Procedural 8-Tileset, 8 Loop-Safe 48x48 2D Map JSON & Chapter-Diverse Gimmick Generator
// Pure Node.js ESM using pngjs — delegates verification to scripts/map-proofs.mjs and consumes shared/constants.mjs SSOT.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import {
  ENTITY_HITBOXES,
  MAP_TILE_HEIGHT,
  MAP_TILE_WIDTH,
  TILE_SIZE,
  getWorldAABB,
} from '../shared/constants.mjs';
import {
  assertAggregateMapMetrics,
  verifyAndAnnotateMapBfs,
} from './map-proofs.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const OUT_TILES = path.join(ROOT_DIR, 'public', 'assets', 'tiles');
const OUT_MAPS = path.join(ROOT_DIR, 'public', 'assets', 'maps');
const OUT_PREVIEW = path.join(ROOT_DIR, 'public', 'assets', 'preview');
const SPRITES_DIR = path.join(ROOT_DIR, 'public', 'assets', 'sprites');

const PALETTE_LIST = Object.freeze([
  '#4E393B', '#332429', '#1E1619', '#120D14',
  '#FFF6E3', '#F5DEC0', '#DFA882', '#B57453',
  '#F2D28B', '#D9A85B', '#A6723F', '#6E472B',
  '#FFF099', '#F7C844', '#D48E24', '#8F5319',
  '#F28D85', '#D14949', '#962934', '#5C1926',
  '#B8D474', '#78A346', '#466E36', '#2A4528',
  '#A8E0E8', '#5BA3C2', '#36638A', '#223854',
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

const RGB_MAP = new Map(
  PALETTE_LIST.map((hex) => [
    hex,
    [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16),
    ],
  ])
);

class TileCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.grid = new Array(width * height).fill(null);
  }

  set(x, y, hex) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    if (hex !== null && !PALETTE_SET.has(hex)) {
      throw new Error(`Off-palette tile color ${hex}`);
    }
    this.grid[iy * this.width + ix] = hex;
  }

  get(x, y) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return null;
    return this.grid[y * this.width + x];
  }

  rect(x, y, w, h, hex) {
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) this.set(x + dx, y + dy, hex);
    }
  }

  hline(x1, x2, y, hex) {
    for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x += 1) this.set(x, y, hex);
  }

  vline(x, y1, y2, hex) {
    for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y += 1) this.set(x, y, hex);
  }

  oval(cx, cy, rx, ry, hex) {
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1.0) this.set(x, y, hex);
      }
    }
  }

  blit(src, ox, oy) {
    for (let y = 0; y < src.height; y += 1) {
      for (let x = 0; x < src.width; x += 1) {
        const c = src.get(x, y);
        if (c !== null) this.set(ox + x, oy + y, c);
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
        const [r, g, b] = RGB_MAP.get(hex);
        png.data[idx] = r;
        png.data[idx + 1] = g;
        png.data[idx + 2] = b;
        png.data[idx + 3] = 255;
      }
    }
    return png;
  }

  saveTileFile(baseName) {
    fs.mkdirSync(OUT_TILES, { recursive: true });
    const buf = PNG.sync.write(this.toPNG());
    fs.writeFileSync(path.join(OUT_TILES, `${baseName}_tiles.png`), buf);
    fs.writeFileSync(path.join(OUT_TILES, `${baseName}-tiles.png`), buf);
  }
}

function makeSheetFrom16Tiles(tiles) {
  const sheet = new TileCanvas(128, 32);
  for (let id = 0; id < 16; id += 1) {
    if (tiles[id]) sheet.blit(tiles[id], (id % 8) * 16, Math.floor(id / 8) * 16);
  }
  return sheet;
}

// ============================================================================
// 1. Eight Sub-Stage Tilesets (0..15 Contract, Chapter-Bespoke NDS Wall Masses)
// ============================================================================

function paintChapterWallPair(t8, t9, theme) {
  switch (theme.wallStyle) {
    case 'palace_slate': {
      t8.rect(0, 0, 16, 16, C.NIGHT);
      for (const ry of [0, 8]) {
        const off = ry === 0 ? 0 : 4;
        t8.hline(0, 15, ry, C.INDIGO);
        t8.hline(0, 15, ry + 6, C.ABYSS);
        for (let sx = off; sx < 16; sx += 8) {
          t8.vline(sx % 16, ry + 1, ry + 6, C.ABYSS);
          t8.hline((sx + 1) % 16, Math.min(15, (sx + 5) % 16), ry + 1, C.COBBLE);
        }
      }
      t9.blit(t8, 0, 0);
      t9.rect(0, 5, 16, 3, C.MULBERRY);
      t9.hline(0, 15, 5, C.WINE);
      t9.hline(2, 6, 12, C.INDIGO);
      t9.hline(10, 14, 12, C.INDIGO);
      break;
    }

    case 'temple_ashlar': {
      t8.rect(0, 0, 16, 16, C.COBBLE);
      t8.hline(0, 15, 7, C.BARK);
      t8.hline(0, 15, 15, C.BARK);
      t8.vline(7, 0, 6, C.BARK);
      t8.vline(15, 0, 6, C.BARK);
      t8.vline(3, 8, 14, C.BARK);
      t8.vline(11, 8, 14, C.BARK);
      t8.rect(1, 1, 5, 5, C.RAG);
      t8.rect(9, 1, 5, 5, C.RAG);
      t8.rect(5, 9, 5, 5, C.RAG);
      t8.hline(1, 5, 1, C.STONE_HI);
      t8.hline(9, 13, 1, C.STONE_HI);
      t8.hline(5, 9, 9, C.STONE_HI);

      t9.blit(t8, 0, 0);
      t9.hline(2, 5, 4, C.GOLD_SH);
      t9.hline(10, 13, 12, C.GOLD_SH);
      break;
    }

    case 'pigpen_timber': {
      t8.rect(0, 0, 16, 16, C.BARK);
      t8.hline(0, 15, 7, C.ESPRESSO);
      t8.hline(0, 15, 15, C.ESPRESSO);
      t8.vline(7, 0, 6, C.ESPRESSO);
      t8.vline(15, 8, 14, C.ESPRESSO);
      t8.rect(1, 1, 5, 5, C.MUD);
      t8.rect(9, 1, 6, 5, C.MUD);
      t8.rect(2, 9, 11, 5, C.MUD);
      t8.hline(1, 5, 1, C.WOOD);
      t8.hline(3, 10, 9, C.WOOD);

      t9.blit(t8, 0, 0);
      t9.rect(0, 3, 16, 3, C.WOOD);
      t9.hline(0, 15, 3, C.OCHRE);
      t9.hline(0, 15, 6, C.ESPRESSO);
      t9.rect(0, 11, 16, 3, C.WOOD);
      t9.hline(0, 15, 11, C.OCHRE);
      t9.hline(0, 15, 14, C.ESPRESSO);
      break;
    }

    case 'cracked_clay': {
      t8.rect(0, 0, 16, 16, C.MUD);
      t8.rect(2, 2, 5, 3, C.WOOD);
      t8.rect(10, 9, 5, 3, C.WOOD);
      for (let i = 0; i < 6; i += 1) {
        t8.set(2 + i, 5 + Math.floor(i / 2), C.ESPRESSO);
        t8.set(8 + i, 12 - Math.floor(i / 2), C.ESPRESSO);
      }
      t8.set(5, 8, C.ESPRESSO);
      t8.set(5, 9, C.ESPRESSO);
      t8.hline(3, 6, 2, C.OCHRE);
      t8.hline(10, 13, 9, C.OCHRE);

      t9.blit(t8, 0, 0);
      t9.set(7, 11, C.ESPRESSO);
      t9.set(8, 11, C.ESPRESSO);
      t9.set(6, 9, C.CYPRESS);
      t9.set(7, 10, C.CYPRESS);
      t9.set(8, 9, C.CYPRESS);
      t9.set(9, 10, C.OCHRE);
      t9.set(5, 8, C.OCHRE);
      t9.set(10, 8, C.SAND);
      break;
    }

    case 'sandstone_strata': {
      t8.rect(0, 0, 16, 4, C.WOOD);
      t8.rect(0, 4, 16, 4, C.MUD);
      t8.rect(0, 8, 16, 5, C.WOOD);
      t8.rect(0, 13, 16, 3, C.BARK);
      t8.hline(0, 9, 0, C.OCHRE);
      t8.hline(10, 15, 1, C.OCHRE);
      t8.hline(2, 7, 1, C.SAND);
      t8.hline(0, 5, 8, C.OCHRE);
      t8.hline(6, 15, 9, C.OCHRE);
      t8.hline(8, 13, 8, C.SAND);
      t8.vline(9, 0, 3, C.MUD);
      t8.vline(5, 8, 12, C.MUD);
      t8.hline(0, 15, 4, C.BARK);
      t8.hline(0, 15, 13, C.ESPRESSO);

      t9.rect(0, 0, 16, 5, C.MUD);
      t9.rect(0, 5, 16, 4, C.WOOD);
      t9.rect(0, 9, 16, 4, C.MUD);
      t9.rect(0, 13, 16, 3, C.WOOD);
      t9.hline(0, 11, 5, C.OCHRE);
      t9.hline(3, 8, 5, C.SAND);
      t9.hline(6, 15, 13, C.OCHRE);
      t9.vline(11, 5, 8, C.BARK);
      t9.hline(0, 15, 9, C.BARK);
      break;
    }

    case 'jagged_crag': {
      t8.rect(0, 0, 16, 16, C.BARK);
      for (let i = 0; i < 7; i += 1) {
        t8.hline(1 + i, Math.min(14, 5 + i), 2 + i, i < 2 ? C.COBBLE : C.VIOLET);
        t8.set(1 + i, 3 + i, C.ESPRESSO);
      }
      for (let i = 0; i < 5; i += 1) {
        t8.hline(8 - i, 12 - i, 9 + i, i === 0 ? C.COBBLE : C.VIOLET);
        t8.set(13 - i, 9 + i, C.INK);
      }
      t8.hline(3, 6, 1, C.RAG);

      t9.blit(t8, 0, 0);
      t9.hline(9, 13, 3, C.COBBLE);
      t9.hline(2, 6, 12, C.INK);
      break;
    }

    case 'olive_canopy':
    default: {
      t8.rect(0, 0, 16, 16, C.FOLIAGE);
      t8.oval(4, 5, 4.8, 3.8, C.CYPRESS);
      t8.oval(12, 6, 4.5, 3.6, C.CYPRESS);
      t8.oval(8, 12, 5.2, 3.8, C.CYPRESS);
      t8.oval(4, 4, 3.4, 2.5, C.OLIVE);
      t8.oval(12, 5, 3.2, 2.4, C.OLIVE);
      t8.oval(8, 11, 3.6, 2.5, C.OLIVE);
      t8.hline(3, 5, 2, C.SPROUT);
      t8.hline(11, 13, 3, C.SPROUT);
      t8.hline(7, 9, 9, C.SPROUT);

      t9.rect(0, 0, 16, 16, C.FOLIAGE);
      t9.oval(8, 4, 5.0, 3.6, C.CYPRESS);
      t9.oval(3, 11, 4.4, 3.5, C.CYPRESS);
      t9.oval(13, 12, 4.4, 3.5, C.CYPRESS);
      t9.oval(8, 3, 3.4, 2.3, C.OLIVE);
      t9.oval(3, 10, 3.0, 2.2, C.OLIVE);
      t9.oval(13, 11, 3.0, 2.2, C.OLIVE);
      t9.hline(7, 9, 1, C.SPROUT);
      t9.hline(2, 4, 8, C.SPROUT);
      t9.set(11, 6, C.ROSE);
      break;
    }
  }
}

function buildSubStageTileset(theme) {
  const t = Array.from({ length: 16 }, () => new TileCanvas(16, 16));

  t[1].rect(0, 0, 16, 16, theme.floorA);
  t[1].rect(3, 4, 3, 2, theme.floorAccent);
  t[1].rect(11, 11, 3, 2, theme.floorAccent);

  t[2].rect(0, 0, 16, 16, theme.floorA);
  t[2].oval(6, 10, 2.5, 1.5, theme.floorB);
  t[2].rect(10, 3, 3, 2, theme.floorAccent);

  t[3].rect(0, 0, 16, 16, theme.road);
  t[3].hline(2, 6, 4, theme.roadShade);
  t[3].hline(9, 13, 12, theme.roadShade);

  t[4].rect(0, 0, 16, 16, theme.curb);
  t[4].rect(2, 2, 12, 12, theme.road);
  t[4].hline(2, 13, 2, theme.curbHi);

  t[5].rect(0, 0, 16, 16, theme.altFloor);
  if (theme.oasisWave) {
    for (let x = 0; x < 16; x += 1) {
      const wy = 5 + Math.round(Math.sin((x / 16) * Math.PI * 2) * 1.4);
      t[5].set(x, wy, C.CYAN);
      t[5].set(x, wy + 1, C.AZURE);
      t[5].set(x, wy + 6, C.CREAM);
    }
  } else {
    t[5].oval(5, 6, 3, 1.8, theme.altAccent);
    t[5].oval(11, 12, 3, 1.8, theme.altAccent);
  }

  t[6].blit(t[3], 0, 0);
  t[6].oval(7.5, 7.5, 5.5, 5.5, C.GOLD_SH);
  t[6].oval(7.5, 7.5, 3.8, 3.8, C.GOLD);
  t[6].oval(7.5, 7.5, 1.8, 1.8, C.GOLD_HI);

  t[7].rect(0, 0, 16, 16, theme.goalFloor);
  t[7].hline(0, 15, 7, theme.goalSeam);
  t[7].hline(0, 15, 15, theme.goalSeam);
  t[7].vline(8, 0, 6, theme.goalSeam);
  t[7].vline(3, 8, 14, theme.goalSeam);
  t[7].vline(12, 8, 14, theme.goalSeam);
  t[7].hline(1, 6, 1, theme.goalHi);
  t[7].hline(10, 14, 1, theme.goalHi);
  t[7].hline(5, 10, 9, theme.goalHi);

  paintChapterWallPair(t[8], t[9], theme);

  if (theme.treeStyle === 'brazier') {
    t[10].blit(t[8], 0, 0);
    t[10].oval(7.5, 13.5, 5, 2, C.ESPRESSO);
    t[10].oval(7.5, 6.5, 4.2, 4.5, C.CRIMSON);
    t[10].oval(7.5, 6.5, 3.0, 3.4, C.GOLD);
    t[10].oval(7.5, 7.0, 1.6, 2.2, C.GOLD_HI);
    t[10].rect(4, 10, 8, 4, C.GOLD_SH);
    t[10].hline(3, 12, 10, C.GOLD);
  } else if (theme.treeStyle === 'boulder') {
    t[10].rect(0, 0, 16, 16, theme.floorA);
    t[10].oval(8, 12.5, 6.5, 2.5, C.BARK);
    t[10].oval(7.5, 8.5, 6.5, 5.5, C.MUD);
    t[10].oval(7.2, 7.5, 5.4, 4.3, C.WOOD);
    t[10].oval(6.2, 6.0, 3.8, 2.8, C.OCHRE);
    t[10].hline(4, 8, 4, C.SAND);
    t[10].hline(5, 7, 3, C.CREAM);
  } else {
    t[10].blit(t[8], 0, 0);
    t[10].rect(6, 10, 4, 5, C.MUD);
    t[10].oval(7.5, 6.5, 6.8, 5.5, C.FOLIAGE);
    t[10].oval(7.5, 6, 5.4, 4.4, C.OLIVE);
    t[10].oval(6, 4.5, 3, 2.4, C.SPROUT);
  }

  t[11].blit(t[8], 0, 0);
  if (theme.stanchion) {
    t[11].oval(7.5, 14, 4.5, 1.8, C.ESPRESSO);
    for (let x = 0; x < 16; x += 1) {
      const dist = Math.abs(x - 7.5);
      const ry = dist > 5 ? 6 : dist > 3 ? 8 : 9;
      t[11].set(x, ry - 1, C.ROSE);
      t[11].set(x, ry, C.CRIMSON);
      t[11].set(x, ry + 1, C.MULBERRY);
    }
    t[11].rect(6, 3, 4, 3, C.GOLD);
    t[11].rect(7, 6, 2, 7, C.GOLD);
    t[11].rect(5, 12, 6, 3, C.GOLD_SH);
  } else if (theme.trough) {
    t[11].rect(1, 4, 14, 9, C.ESPRESSO);
    t[11].rect(2, 5, 12, 7, C.WOOD);
    t[11].hline(2, 13, 5, C.OCHRE);
    t[11].rect(3, 7, 10, 4, C.MUD);
    t[11].hline(4, 9, 8, C.SAND);
  } else {
    t[11].oval(7.5, 9, 6.5, 5, C.MUD);
    t[11].oval(7, 7.5, 5, 3.8, C.OCHRE);
    t[11].hline(5, 9, 5, C.SAND);
  }

  t[12].oval(7.5, 7.5, 5.2, 3.8, theme.glowOuter);
  t[12].oval(7.5, 7.5, 2.8, 2.0, theme.glowInner);

  if (theme.wildflowers) {
    t[13].set(4, 5, C.OLIVE);
    t[13].set(4, 4, C.GOLD_HI);
    t[13].set(5, 4, C.ROSE);
    t[13].set(11, 11, C.OLIVE);
    t[13].set(11, 10, C.CREAM);
    t[13].set(12, 10, C.GOLD);
  } else {
    t[13].hline(3, 7, 5, theme.speckleA);
    t[13].hline(9, 13, 11, theme.speckleB);
    t[13].set(6, 10, theme.speckleA);
  }

  for (const [id, isLeft] of [[14, true], [15, false]]) {
    t[id].blit(t[8], 0, 0);
    t[id].rect(2, 1, 12, 14, theme.pillarBody || C.STONE_HI);
    t[id].hline(2, 13, 1, theme.pillarHi || C.CREAM);
    t[id].vline(isLeft ? 13 : 2, 2, 13, theme.pillarHi || C.CREAM);
    t[id].hline(2, 13, 14, theme.pillarShade || C.COBBLE);
    const lx = isLeft ? 9 : 4;
    t[id].rect(lx, 4, 3, 5, C.GOLD_SH);
    t[id].rect(lx, 5, 3, 3, C.GOLD);
    t[id].set(lx + 1, 5, C.GOLD_HI);
  }

  return makeSheetFrom16Tiles(t);
}

const SUB_STAGE_THEMES = {
  STAGE_1_1: {
    wallStyle: 'palace_slate',
    floorA: C.COBBLE, floorB: C.RAG, floorAccent: C.BARK,
    road: C.WINE, roadShade: C.MULBERRY, curb: C.GOLD_SH, curbHi: C.OCHRE,
    altFloor: C.RAG, altAccent: C.COBBLE,
    goalFloor: C.WINE, goalHi: C.ROSE, goalSeam: C.MULBERRY,
    pillarBody: C.INDIGO, pillarHi: C.AZURE, pillarShade: C.NIGHT,
    treeStyle: 'brazier', stanchion: true,
    glowOuter: C.OCHRE, glowInner: C.GOLD_HI, speckleA: C.ROSE, speckleB: C.GOLD,
  },
  STAGE_1_2: {
    wallStyle: 'temple_ashlar',
    floorA: C.STONE_HI, floorB: C.SKIN_HI, floorAccent: C.RAG,
    road: C.WINE, roadShade: C.MULBERRY, curb: C.OCHRE, curbHi: C.GOLD,
    altFloor: C.SKIN_HI, altAccent: C.STONE_HI,
    goalFloor: C.WINE, goalHi: C.ROSE, goalSeam: C.MULBERRY,
    pillarBody: C.RAG, pillarHi: C.STONE_HI, pillarShade: C.COBBLE,
    treeStyle: 'brazier', stanchion: true,
    glowOuter: C.SAND, glowInner: C.GOLD_HI, speckleA: C.ROSE, speckleB: C.GOLD,
  },
  STAGE_2_1: {
    wallStyle: 'pigpen_timber',
    floorA: C.MUD, floorB: C.BARK, floorAccent: C.BARK,
    road: C.BARK, roadShade: C.ESPRESSO, curb: C.WOOD, curbHi: C.OCHRE,
    altFloor: C.WOOD, altAccent: C.OCHRE,
    goalFloor: C.OCHRE, goalHi: C.SAND, goalSeam: C.WOOD,
    pillarBody: C.WOOD, pillarHi: C.OCHRE, pillarShade: C.MUD,
    treeStyle: 'boulder', trough: true,
    glowOuter: C.WOOD, glowInner: C.SAND, speckleA: C.OCHRE, speckleB: C.SAND,
  },
  STAGE_2_2: {
    wallStyle: 'cracked_clay',
    floorA: C.WOOD, floorB: C.MUD, floorAccent: C.MUD,
    road: C.MUD, roadShade: C.BARK, curb: C.OCHRE, curbHi: C.SAND,
    altFloor: C.SAND, altAccent: C.OCHRE,
    goalFloor: C.SAND, goalHi: C.CREAM, goalSeam: C.OCHRE,
    pillarBody: C.OCHRE, pillarHi: C.SAND, pillarShade: C.MUD,
    treeStyle: 'boulder', trough: false,
    glowOuter: C.OCHRE, glowInner: C.GOLD_HI, speckleA: C.SAND, speckleB: C.CREAM,
  },
  STAGE_3_1: {
    wallStyle: 'sandstone_strata',
    floorA: C.SAND, floorB: C.OCHRE, floorAccent: C.OCHRE,
    road: C.OCHRE, roadShade: C.WOOD, curb: C.WOOD, curbHi: C.SAND,
    altFloor: C.SAND, altAccent: C.CREAM, oasisWave: false,
    goalFloor: C.SAND, goalHi: C.CREAM, goalSeam: C.OCHRE,
    pillarBody: C.OCHRE, pillarHi: C.SAND, pillarShade: C.WOOD,
    treeStyle: 'boulder', trough: false,
    glowOuter: C.GOLD, glowInner: C.GOLD_HI, speckleA: C.WOOD, speckleB: C.CREAM,
  },
  STAGE_3_2: {
    wallStyle: 'sandstone_strata',
    floorA: C.SAND, floorB: C.CREAM, floorAccent: C.OCHRE,
    road: C.OCHRE, roadShade: C.WOOD, curb: C.STONE_HI, curbHi: C.CREAM,
    altFloor: C.SAND, altAccent: C.CYAN, oasisWave: true,
    goalFloor: C.SKIN_HI, goalHi: C.CREAM, goalSeam: C.OCHRE,
    pillarBody: C.OCHRE, pillarHi: C.SAND, pillarShade: C.WOOD,
    treeStyle: 'boulder', trough: false,
    glowOuter: C.GOLD, glowInner: C.GOLD_HI, speckleA: C.WOOD, speckleB: C.CREAM,
  },
  STAGE_4_1: {
    wallStyle: 'jagged_crag',
    floorA: C.COBBLE, floorB: C.BARK, floorAccent: C.BARK,
    road: C.RAG, roadShade: C.COBBLE, curb: C.COBBLE, curbHi: C.STONE_HI,
    altFloor: C.BARK, altAccent: C.VIOLET,
    goalFloor: C.SKIN_HI, goalHi: C.CREAM, goalSeam: C.RAG,
    pillarBody: C.COBBLE, pillarHi: C.RAG, pillarShade: C.VIOLET,
    treeStyle: 'olive', trough: false,
    glowOuter: C.OCHRE, glowInner: C.GOLD_HI, speckleA: C.SPROUT, speckleB: C.OLIVE,
  },
  STAGE_4_2: {
    wallStyle: 'olive_canopy',
    floorA: C.RAG, floorB: C.COBBLE, floorAccent: C.COBBLE,
    road: C.STONE_HI, roadShade: C.RAG, curb: C.OLIVE, curbHi: C.SPROUT,
    altFloor: C.OLIVE, altAccent: C.CYPRESS,
    goalFloor: C.CREAM, goalHi: C.GOLD_HI, goalSeam: C.SKIN_HI,
    pillarBody: C.SKIN_HI, pillarHi: C.CREAM, pillarShade: C.OCHRE,
    treeStyle: 'olive', trough: false, wildflowers: true,
    glowOuter: C.GOLD, glowInner: C.GOLD_HI, speckleA: C.SPROUT, speckleB: C.ROSE,
  },
};

// ============================================================================
// 2. 48x48 (768x768px) Maze, Loop, Safety Alcove, Zone & Gate Carving Helpers
// ============================================================================

const MAP_W = MAP_TILE_WIDTH;
const MAP_H = MAP_TILE_HEIGHT;
const MACRO_COORDS = [6, 15, 24, 33, 42]; // Centerlines: 5-tile (80px) corridors [c-2 .. c+2], 4-tile (64px) solid islands!

function stageFileStem(stageId) {
  return stageId.toLowerCase().replace(/^stage_/, 'stage');
}

function macroToTile(g) {
  return MACRO_COORDS[g];
}

function macroToPx(g) {
  return MACRO_COORDS[g] * 16;
}

function createSolidMapLayers() {
  const size = MAP_W * MAP_H;
  const ground = new Array(size).fill(1);
  const props = new Array(size).fill(8);
  const collision = new Array(size).fill(1);
  for (let y = 0; y < MAP_H; y += 1) {
    for (let x = 0; x < MAP_W; x += 1) {
      const idx = y * MAP_W + x;
      ground[idx] = (x * 3 + y * 5) % 4 === 0 ? 2 : 1;
      props[idx] = (x * 7 + y * 11) % 4 === 0 ? 9 : 8;
    }
  }
  return { ground, props, collision };
}

function setTile(layers, tx, ty, { ground, prop, solid }) {
  if (tx < 0 || tx >= MAP_W || ty < 0 || ty >= MAP_H) return;
  const idx = ty * MAP_W + tx;
  if (ground !== undefined) layers.ground[idx] = ground;
  if (prop !== undefined) layers.props[idx] = prop;
  if (solid !== undefined) layers.collision[idx] = solid ? 1 : 0;
}

function carveRect(layers, x0, y0, x1, y1, groundFn, allowEdge = false) {
  const minBound = allowEdge ? 1 : 2;
  const maxBound = allowEdge ? MAP_W - 2 : MAP_W - 3;
  const xa = Math.max(minBound, Math.min(x0, x1));
  const xb = Math.min(maxBound, Math.max(x0, x1));
  const ya = Math.max(minBound, Math.min(y0, y1));
  const yb = Math.min(maxBound, Math.max(y0, y1));
  for (let ty = ya; ty <= yb; ty += 1) {
    for (let tx = xa; tx <= xb; tx += 1) {
      const g = groundFn ? groundFn(tx, ty) : ((tx + ty) % 5 === 0 ? 2 : 1);
      setTile(layers, tx, ty, { ground: g, prop: 0, solid: false });
    }
  }
}

function carveCorridorSegment(layers, gA, gB) {
  const xA = macroToTile(gA[0]);
  const yA = macroToTile(gA[1]);
  const xB = macroToTile(gB[0]);
  const yB = macroToTile(gB[1]);

  // v4.0: 5-tile (80px) wide corridors [c-2 .. c+2] while keeping 4-tile (64px) walls between macro lines
  const xa = Math.max(2, Math.min(xA, xB) - 2);
  const xb = Math.min(MAP_W - 3, Math.max(xA, xB) + 2);
  const ya = Math.max(2, Math.min(yA, yB) - 2);
  const yb = Math.min(MAP_H - 3, Math.max(yA, yB) + 2);

  for (let ty = ya; ty <= yb; ty += 1) {
    for (let tx = xa; tx <= xb; tx += 1) {
      const isHoriz = yA === yB;
      const isCenterRoad = isHoriz
        ? (ty >= yA - 1 && ty <= yA + 1)
        : (tx >= xA - 1 && tx <= xA + 1);
      const curGround = layers.ground[ty * MAP_W + tx];
      const wasOpen = layers.collision[ty * MAP_W + tx] === 0;
      const g = (wasOpen && curGround === 3) || isCenterRoad
        ? 3
        : ((tx * 3 + ty) % 5 === 0 ? 2 : 1);
      setTile(layers, tx, ty, { ground: g, prop: 0, solid: false });
    }
  }
}

function organicizeNaturalCorridors(layers, protectedGateRows) {
  const orig = [...layers.collision];
  const isOrigOpen = (x, y) => x >= 0 && x < MAP_W && y >= 0 && y < MAP_H && orig[y * MAP_W + x] === 0;

  for (let ty = 2; ty < MAP_H - 2; ty += 1) {
    for (let tx = 2; tx < MAP_W - 2; tx += 1) {
      if (orig[ty * MAP_W + tx] !== 1) continue;
      if (protectedGateRows.has(`${tx},${ty}`)) continue;

      const nOpen = isOrigOpen(tx, ty - 1);
      const sOpen = isOrigOpen(tx, ty + 1);
      const wOpen = isOrigOpen(tx - 1, ty);
      const eOpen = isOrigOpen(tx + 1, ty);
      const orthoCount = (nOpen ? 1 : 0) + (sOpen ? 1 : 0) + (wOpen ? 1 : 0) + (eOpen ? 1 : 0);
      if (orthoCount !== 1) continue;

      const smoothWave = Math.sin(tx * 0.42 + ty * 0.29) + Math.cos(ty * 0.37 - tx * 0.23);
      if (smoothWave < 0.55) continue;

      let safeDeep = false;
      if (nOpen && !isOrigOpen(tx, ty + 1) && !isOrigOpen(tx, ty + 2) && !isOrigOpen(tx - 1, ty + 1) && !isOrigOpen(tx + 1, ty + 1)) safeDeep = true;
      if (sOpen && !isOrigOpen(tx, ty - 1) && !isOrigOpen(tx, ty - 2) && !isOrigOpen(tx - 1, ty - 1) && !isOrigOpen(tx + 1, ty - 1)) safeDeep = true;
      if (wOpen && !isOrigOpen(tx + 1, ty) && !isOrigOpen(tx + 2, ty) && !isOrigOpen(tx + 1, ty - 1) && !isOrigOpen(tx + 1, ty + 1)) safeDeep = true;
      if (eOpen && !isOrigOpen(tx - 1, ty) && !isOrigOpen(tx - 2, ty) && !isOrigOpen(tx - 1, ty - 1) && !isOrigOpen(tx - 1, ty + 1)) safeDeep = true;

      if (safeDeep) {
        setTile(layers, tx, ty, {
          ground: (tx + ty) % 3 === 0 ? 2 : 1,
          prop: smoothWave > 1.35 ? 13 : 0,
          solid: false,
        });
      }
    }
  }
}

function carveWindbreakPocket(layers, { orient, gx, gy, offsetTiles = 0, side = 1 }) {
  const cx = macroToTile(gx);
  const cy = macroToTile(gy);

  if (orient === 'V') {
    const midY = cy + offsetTiles;
    const bx = side < 0 ? cx - 3 : cx + 2;
    const x0 = side < 0 ? cx - 4 : cx - 2;
    const x1 = side < 0 ? cx + 1 : cx + 3;
    carveRect(layers, x0, midY - 2, x1, midY + 2, (tx) => (tx === cx - 1 || tx === cx ? 3 : 1), true);
    setTile(layers, bx, midY, { ground: 1, prop: 10, solid: true });
    setTile(layers, bx, midY - 1, { ground: 1, prop: 13, solid: false });
    setTile(layers, bx, midY + 1, { ground: 1, prop: 13, solid: false });
    if (side < 0 && bx - 1 >= 1) setTile(layers, bx - 1, midY, { ground: 1, prop: 13, solid: false });
    if (side > 0 && bx + 1 <= MAP_W - 2) setTile(layers, bx + 1, midY, { ground: 1, prop: 13, solid: false });
  } else {
    const midX = cx + offsetTiles;
    const by = side < 0 ? cy - 3 : cy + 2;
    const y0 = side < 0 ? cy - 4 : cy - 2;
    const y1 = side < 0 ? cy + 1 : cy + 3;
    carveRect(layers, midX - 2, y0, midX + 2, y1, (_tx, ty) => (ty === cy - 1 || ty === cy ? 3 : 1), true);
    setTile(layers, midX, by, { ground: 1, prop: 10, solid: true });
    setTile(layers, midX - 1, by, { ground: 1, prop: 13, solid: false });
    setTile(layers, midX + 1, by, { ground: 1, prop: 13, solid: false });
    if (side < 0 && by - 1 >= 1) setTile(layers, midX, by - 1, { ground: 1, prop: 13, solid: false });
    if (side > 0 && by + 1 <= MAP_H - 2) setTile(layers, midX, by + 1, { ground: 1, prop: 13, solid: false });
  }
}

/**
 * Carves a >= 32px deep (2-tile x 3-tile = 32x48px) Safety Alcove / Shelter Bay alongside a corridor
 * for `rolling_barrel` or `hay_shelter`.
 */
function carveDeepSafetyAlcove(layers, gx, gy, orient, side = 1, offsetTiles = 0, floorId = 5) {
  const cx = macroToTile(gx);
  const cy = macroToTile(gy);
  if (orient === 'V') {
    const midY = cy + offsetTiles;
    const ax0 = side < 0 ? cx - 4 : cx + 3;
    const ax1 = side < 0 ? cx - 3 : cx + 4;
    carveRect(layers, ax0, midY - 1, ax1, midY + 1, () => floorId, true);
    return {
      x: ((ax0 + ax1 + 1) * 16) / 2,
      y: (midY + 0.5) * 16,
    };
  }
  const midX = cx + offsetTiles;
  const ay0 = side < 0 ? cy - 4 : cy + 3;
  const ay1 = side < 0 ? cy - 3 : cy + 4;
  carveRect(layers, midX - 1, ay0, midX + 1, ay1, () => floorId, true);
  return {
    x: (midX + 0.5) * 16,
    y: ((ay0 + ay1 + 1) * 16) / 2,
  };
}

function carveSideHazardBay(layers, gx, gy, orient, side = 1, offsetTiles = 0) {
  const cx = macroToTile(gx) + (orient === 'H' ? offsetTiles : 0);
  const cy = macroToTile(gy) + (orient === 'V' ? offsetTiles : 0);
  if (orient === 'H') {
    const ty = side < 0 ? cy - 4 : cy + 4;
    carveRect(layers, cx - 1, Math.min(cy - 2, ty), cx + 1, Math.max(cy + 2, ty), (_x, y) => (y >= cy - 1 && y <= cy + 1 ? 3 : 1), true);
    return { x: cx * 16, y: side < 0 ? (cy - 2) * 16 - 8 : (cy + 3) * 16 + 8 };
  }
  const tx = side < 0 ? cx - 4 : cx + 4;
  carveRect(layers, Math.min(cx - 2, tx), cy - 1, Math.max(cx + 2, tx), cy + 1, (x) => (x >= cx - 1 && x <= cx + 1 ? 3 : 1), true);
  return { x: side < 0 ? (cx - 2) * 16 - 8 : (cx + 3) * 16 + 8, y: cy * 16 };
}

/**
 * Places a wall-hugging strip of `cactus` bumpers along a 1-tile canyon shelf
 * outside the 5-tile (80px) road so >= 64px center walking lane stays completely open.
 */
function placeWallCactusStrip(layers, idPrefix, gx, gy, orient, side = 1, offsetTiles = 0, count = 3) {
  const cx = macroToTile(gx) + (orient === 'H' ? offsetTiles : 0);
  const cy = macroToTile(gy) + (orient === 'V' ? offsetTiles : 0);
  const halfSpan = Math.ceil((count * 1.15) / 2);
  const list = [];

  if (orient === 'V') {
    const tx = side < 0 ? cx - 3 : cx + 3;
    carveRect(
      layers,
      Math.min(cx - 2, tx),
      cy - halfSpan,
      Math.max(cx + 2, tx),
      cy + halfSpan,
      (x) => (x >= cx - 1 && x <= cx + 1 ? 3 : 1),
      true
    );
    const px = side < 0 ? (cx - 2) * 16 - 4 : (cx + 3) * 16 + 4;
    const startY = cy * 16 - ((count - 1) * 18) / 2 + 4;
    for (let i = 0; i < count; i += 1) {
      list.push({
        id: `${idPrefix}_${i + 1}`,
        type: 'cactus',
        x: px,
        y: Math.round(startY + i * 18),
        behavior: 'static',
      });
    }
    return list;
  }

  const ty = side < 0 ? cy - 3 : cy + 3;
  carveRect(
    layers,
    cx - halfSpan,
    Math.min(cy - 2, ty),
    cx + halfSpan,
    Math.max(cy + 2, ty),
    (_x, y) => (y >= cy - 1 && y <= cy + 1 ? 3 : 1),
    true
  );
  const py = side < 0 ? (cy - 2) * 16 - 4 : (cy + 3) * 16 + 4;
  const startX = cx * 16 - ((count - 1) * 18) / 2;
  for (let i = 0; i < count; i += 1) {
    list.push({
      id: `${idPrefix}_${i + 1}`,
      type: 'cactus',
      x: Math.round(startX + i * 18),
      y: py,
      behavior: 'static',
    });
  }
  return list;
}

/**
 * STAGE_1_2: Narrows a 5-tile banquet corridor into a 2-tile (32px) or 3-tile (48px)
 * golden-carpeted banquet arch so centered `wine_table` / `feast_cart` / twin `luxury_chest`s
 * are 100% unavoidable before reaching the Golden Throne.
 */
function carveBanquetFunnelArch(layers, gx, gy, orient, offsetTiles = 0, archWidthTiles = 2) {
  const cx = macroToTile(gx);
  const cy = macroToTile(gy);

  if (orient === 'V') {
    const midY = cy + offsetTiles;
    if (archWidthTiles === 2) {
      setTile(layers, cx - 3, midY, { prop: 8, solid: true });
      setTile(layers, cx - 2, midY, { ground: 4, prop: 14, solid: true });
      setTile(layers, cx - 1, midY, { ground: 3, prop: 0, solid: false });
      setTile(layers, cx, midY, { ground: 3, prop: 0, solid: false });
      setTile(layers, cx + 1, midY, { ground: 4, prop: 15, solid: true });
      setTile(layers, cx + 2, midY, { prop: 8, solid: true });
      setTile(layers, cx + 3, midY, { prop: 8, solid: true });
      return { x: cx * 16, y: midY * 16 + 8 };
    }
    setTile(layers, cx - 3, midY, { prop: 8, solid: true });
    setTile(layers, cx - 2, midY, { ground: 4, prop: 14, solid: true });
    setTile(layers, cx - 1, midY, { ground: 3, prop: 0, solid: false });
    setTile(layers, cx, midY, { ground: 3, prop: 0, solid: false });
    setTile(layers, cx + 1, midY, { ground: 3, prop: 0, solid: false });
    setTile(layers, cx + 2, midY, { ground: 4, prop: 15, solid: true });
    setTile(layers, cx + 3, midY, { prop: 8, solid: true });
    return {
      x: cx * 16 + 8,
      y: midY * 16 + 8,
      twinLeftX: cx * 16 - 4,
      twinRightX: cx * 16 + 18,
    };
  }

  const midX = cx + offsetTiles;
  setTile(layers, midX, cy - 3, { prop: 8, solid: true });
  setTile(layers, midX, cy - 2, { ground: 4, prop: 14, solid: true });
  setTile(layers, midX, cy - 1, { ground: 3, prop: 0, solid: false });
  setTile(layers, midX, cy, { ground: 3, prop: 0, solid: false });
  setTile(layers, midX, cy + 1, { ground: 4, prop: 15, solid: true });
  setTile(layers, midX, cy + 2, { prop: 8, solid: true });
  setTile(layers, midX, cy + 3, { prop: 8, solid: true });
  return { x: midX * 16 + 8, y: cy * 16 + 5 };
}

/**
 * STAGE_2_1 & STAGE_2_2: Carves a U-shaped 2-entrance pigpen loop pocket off a corridor,
 * separated by an 80x32px center divider wall so a 48px pursuer blocking one entrance
 * always leaves the second entrance open. Places 2-3 `carob_pod`s (`> 48px` off main shortest paths)
 * guarded by 1 `pig`.
 */
function carvePigpenLoopPocket(layers, {
  gx, gy, orient = 'H', side = -1, idPrefix, carobCount = 3, pigSpeed = 52,
}) {
  const cx = macroToTile(gx);
  const cy = macroToTile(gy);
  const placements = [];

  if (orient === 'H') {
    const openY0 = side < 0 ? cy - 4 : cy + 3;
    const openY1 = side < 0 ? cy - 3 : cy + 4;
    const laneY0 = side < 0 ? cy - 6 : cy + 5;
    const laneY1 = side < 0 ? cy - 5 : cy + 6;
    const py = (side < 0 ? cy - 5 : cy + 6) * 16 + 8;

    carveRect(layers, cx - 4, openY0, cx - 3, openY1, () => 1, true);
    carveRect(layers, cx + 3, openY0, cx + 4, openY1, () => 1, true);
    carveRect(layers, cx - 4, laneY0, cx + 4, laneY1, () => 5, true);
    // Ensure both pocket entrances join a full-width corridor apron
    carveRect(layers, cx - 4, cy - 2, cx + 4, cy + 2, (_tx, ty) => (ty >= cy - 1 && ty <= cy + 1 ? 3 : 1), true);

    const xs = carobCount === 2
      ? [(cx - 1) * 16, (cx + 2) * 16 + 8]
      : [(cx - 2) * 16 - 4, cx * 16 + 8, (cx + 2) * 16 + 12];
    for (let i = 0; i < xs.length; i += 1) {
      placements.push({
        id: `${idPrefix}_carob_${i + 1}`,
        type: 'carob_pod',
        x: xs[i],
        y: py,
        behavior: 'static',
      });
    }
    placements.push({
      id: `${idPrefix}_pig`,
      type: 'pig',
      x: cx * 16 + 8,
      y: py,
      behavior: 'patrol_x',
      minX: (cx - 3) * 16 + 8,
      maxX: (cx + 3) * 16 + 8,
      speed: pigSpeed,
    });
    return placements;
  }

  const openX0 = side < 0 ? cx - 4 : cx + 3;
  const openX1 = side < 0 ? cx - 3 : cx + 4;
  const laneX0 = side < 0 ? cx - 6 : cx + 5;
  const laneX1 = side < 0 ? cx - 5 : cx + 6;
  const px = (side < 0 ? cx - 5 : cx + 6) * 16 + 8;

  carveRect(layers, openX0, cy - 4, openX1, cy - 3, () => 1, true);
  carveRect(layers, openX0, cy + 3, openX1, cy + 4, () => 1, true);
  carveRect(layers, laneX0, cy - 4, laneX1, cy + 4, () => 5, true);

  const ys = carobCount === 2
    ? [(cy - 2) * 16, (cy + 2) * 16 + 8]
    : [(cy - 2) * 16 - 4, cy * 16 + 8, (cy + 2) * 16 + 12];
  for (let i = 0; i < ys.length; i += 1) {
    placements.push({
      id: `${idPrefix}_carob_${i + 1}`,
      type: 'carob_pod',
      x: px,
      y: ys[i],
      behavior: 'static',
    });
  }
  placements.push({
    id: `${idPrefix}_pig`,
    type: 'pig',
    x: px,
    y: cy * 16 + 8,
    behavior: 'patrol_y',
    minY: (cy - 3) * 16 + 8,
    maxY: (cy + 3) * 16 + 8,
    speed: pigSpeed,
  });
  return placements;
}

/**
 * STAGE_3_1 & STAGE_3_2: Lines BOTH walls of every straight canyon corridor segment
 * with dense, zero-gap `cactus` thorn-wall belts while leaving the 48px center lane open.
 */
function lineStage3CanyonCactusBelts(layers, segments, existingPlacements, {
  spawn, midCheckpoint, midCheckpoint2, goal, zones = [], whirlwindDropZones = [],
}) {
  const hb = ENTITY_HITBOXES.cactus;
  const cacti = [];
  const placedKeys = new Set();

  const isTileWalkable = (tx, ty) =>
    tx >= 0 && tx < MAP_W && ty >= 0 && ty < MAP_H && layers.collision[ty * MAP_W + tx] === 0;

  const isRockOrRingNear = (px, py) => {
    const tx0 = Math.max(0, Math.floor((px - 36) / TILE_SIZE));
    const tx1 = Math.min(MAP_W - 1, Math.floor((px + 36) / TILE_SIZE));
    const ty0 = Math.max(0, Math.floor((py - 36) / TILE_SIZE));
    const ty1 = Math.min(MAP_H - 1, Math.floor((py + 36) / TILE_SIZE));
    for (let ty = ty0; ty <= ty1; ty += 1) {
      for (let tx = tx0; tx <= tx1; tx += 1) {
        const pId = layers.props[ty * MAP_W + tx];
        if (pId === 10 || pId === 13 || pId === 14 || pId === 15) {
          if (Math.hypot(tx * TILE_SIZE + 8 - px, ty * TILE_SIZE + 8 - py) <= 36) return true;
        }
      }
    }
    return false;
  };

  const canPlaceCactus = (x, y) => {
    const key = `${Math.round(x)},${Math.round(y)}`;
    if (placedKeys.has(key)) return false;
    const box = getWorldAABB(x, y, hb);
    const tx0 = Math.floor(box.left / TILE_SIZE);
    const tx1 = Math.floor((box.right - 0.001) / TILE_SIZE);
    const ty0 = Math.floor(box.top / TILE_SIZE);
    const ty1 = Math.floor((box.bottom - 0.001) / TILE_SIZE);
    for (let ty = ty0; ty <= ty1; ty += 1) {
      for (let tx = tx0; tx <= tx1; tx += 1) {
        if (!isTileWalkable(tx, ty)) return false;
      }
    }
    if (isRockOrRingNear(x, y)) return false;

    for (const pt of [spawn, midCheckpoint, midCheckpoint2, goal]) {
      if (pt && Math.hypot(x - pt.x, y - pt.y) < 58) return false;
    }
    for (const dz of whirlwindDropZones || []) {
      if (Math.hypot(x - dz.x, y - dz.y) < 40) return false;
    }
    for (const z of zones || []) {
      if (box.right > z.x - 2 && box.left < z.x + z.width + 2 && box.bottom > z.y - 2 && box.top < z.y + z.height + 2) {
        return false;
      }
    }
    for (const p of existingPlacements) {
      if (p.type === 'rolling_barrel') {
        const minBx = Math.min(p.startX, p.endX) - 36;
        const maxBx = Math.max(p.startX, p.endX) + 36;
        const minBy = Math.min(p.startY, p.endY) - 36;
        const maxBy = Math.max(p.startY, p.endY) + 36;
        if (x >= minBx && x <= maxBx && y >= minBy && y <= maxBy) return false;
      } else if (p.type.startsWith('mirage_')) {
        if (Math.hypot(x - p.x, y - p.y) < 52) return false;
      } else if (
        p.type === 'switch_plate' || p.type === 'timed_switch' ||
        p.type === 'gate_door' || p.type === 'timed_gate' ||
        p.type === 'crumble_tile'
      ) {
        if (Math.hypot(x - p.x, y - p.y) < 42) return false;
      }
    }
    return true;
  };

  let idx = 1;
  const pushCactus = (x, y) => {
    if (!canPlaceCactus(x, y)) return;
    placedKeys.add(`${Math.round(x)},${Math.round(y)}`);
    cacti.push({
      id: `cactus_belt_${idx++}`,
      type: 'cactus',
      x: Math.round(x),
      y: Math.round(y),
      behavior: 'static',
    });
  };

  for (const [gA, gB] of segments) {
    if (gA[0] === gB[0]) {
      // Vertical canyon segment
      const cx = macroToTile(gA[0]);
      const yMin = Math.min(macroToTile(gA[1]), macroToTile(gB[1])) * TILE_SIZE + 28;
      const yMax = Math.max(macroToTile(gA[1]), macroToTile(gB[1])) * TILE_SIZE - 12;
      for (let py = yMin; py <= yMax; py += 10) {
        const ty = Math.floor(py / TILE_SIZE);
        if (!isTileWalkable(cx - 3, ty) && !isTileWalkable(cx - 3, ty - 1)) {
          pushCactus((cx - 2) * TILE_SIZE + 8, py);
        }
        if (!isTileWalkable(cx + 3, ty) && !isTileWalkable(cx + 3, ty - 1)) {
          pushCactus((cx + 2) * TILE_SIZE + 8, py);
        }
      }
    } else if (gA[1] === gB[1]) {
      // Horizontal canyon segment
      const cy = macroToTile(gA[1]);
      const xMin = Math.min(macroToTile(gA[0]), macroToTile(gB[0])) * TILE_SIZE + 28;
      const xMax = Math.max(macroToTile(gA[0]), macroToTile(gB[0])) * TILE_SIZE - 12;
      for (let px = xMin; px <= xMax; px += 10) {
        const tx = Math.floor(px / TILE_SIZE);
        if (!isTileWalkable(tx, cy - 3) && !isTileWalkable(tx - 1, cy - 3)) {
          pushCactus(px, (cy - 2) * TILE_SIZE + 10);
        }
        if (!isTileWalkable(tx, cy + 3) && !isTileWalkable(tx - 1, cy + 3)) {
          pushCactus(px, (cy + 2) * TILE_SIZE + 10);
        }
      }
    }
  }

  // Prune any isolated single-cactus dots so every thorn-wall cactus has >= 1 neighbor within <= 24px
  let filtered = cacti;
  let changed = true;
  while (changed) {
    changed = false;
    const next = filtered.filter((c) =>
      filtered.some((other) => other !== c && Math.hypot(c.x - other.x, c.y - other.y) <= 24)
    );
    if (next.length !== filtered.length) {
      filtered = next;
      changed = true;
    }
  }
  return filtered.map((c, i) => ({ ...c, id: `cactus_belt_${i + 1}` }));
}

function installNorthSouthGateChoke(layers, gFrom, gTo, gateId, gateType = 'gate_door', openSec = 7.5) {
  if (gFrom[0] !== gTo[0]) {
    throw new Error(`${gateType} ${gateId} must sit on a vertical N-S corridor segment!`);
  }
  const cx = macroToTile(gFrom[0]);
  const gateRow = Math.round((macroToTile(gFrom[1]) + macroToTile(gTo[1])) / 2);

  for (let dy = -1; dy <= 1; dy += 1) {
    setTile(layers, cx - 3, gateRow + dy, { prop: 8, solid: true });
    setTile(layers, cx - 2, gateRow + dy, { prop: 8, solid: true });
    setTile(layers, cx + 1, gateRow + dy, { prop: 8, solid: true });
    setTile(layers, cx + 2, gateRow + dy, { prop: 8, solid: true });
    setTile(layers, cx + 3, gateRow + dy, { prop: 8, solid: true });
  }
  setTile(layers, cx - 2, gateRow, { ground: 4, prop: 14, solid: true });
  setTile(layers, cx - 1, gateRow, { ground: 3, prop: 0, solid: false });
  setTile(layers, cx, gateRow, { ground: 3, prop: 0, solid: false });
  setTile(layers, cx + 1, gateRow, { ground: 4, prop: 15, solid: true });

  return {
    id: gateId,
    type: gateType,
    x: cx * 16,
    y: (gateRow + 1) * 16,
    behavior: 'static',
    state: 'closed',
    ...(gateType === 'timed_gate' ? { openSec } : {}),
    chokeTiles: [
      [cx - 1, gateRow],
      [cx, gateRow],
    ],
  };
}

function paintCheckpointPadAtTile(layers, cx, cy) {
  for (let dy = -1; dy <= 0; dy += 1) {
    for (let dx = -1; dx <= 0; dx += 1) {
      setTile(layers, cx + dx, cy + dy, { ground: 6, prop: 0, solid: false });
    }
  }
  return { x: cx * 16, y: cy * 16 };
}

function paintCheckpointPad(layers, gx, gy, dTileX = 0, dTileY = 0) {
  return paintCheckpointPadAtTile(layers, macroToTile(gx) + dTileX, macroToTile(gy) + dTileY);
}

// ============================================================================
// 3. Entity & Zone Placement Builders (All 12 Gimmicks!)
// ============================================================================

function hPatrol(id, type, gxMin, gxMax, gy, speed, extra = {}) {
  const { minX: customMinX, maxX: customMaxX, ...rest } = extra;
  const minX = customMinX !== undefined ? customMinX : macroToPx(gxMin) - 16;
  const maxX = customMaxX !== undefined ? customMaxX : macroToPx(gxMax) + 16;
  return {
    id,
    type,
    x: Math.round((minX + maxX) / 2),
    y: macroToPx(gy) - 4,
    behavior: 'patrol_x',
    minX,
    maxX,
    speed,
    ...rest,
  };
}

function vPatrol(id, type, gx, gyMin, gyMax, speed, extra = {}) {
  const { minY: customMinY, maxY: customMaxY, ...rest } = extra;
  const minY = customMinY !== undefined ? customMinY : macroToPx(gyMin) - 12;
  const maxY = customMaxY !== undefined ? customMaxY : macroToPx(gyMax) + 12;
  return {
    id,
    type,
    x: macroToPx(gx) - 8,
    y: Math.round((minY + maxY) / 2),
    behavior: 'patrol_y',
    minY,
    maxY,
    speed,
    ...rest,
  };
}

function nodeStatic(id, type, gx, gy, dx = 0, dy = 0, extra = {}) {
  return {
    id,
    type,
    x: macroToPx(gx) + dx,
    y: macroToPx(gy) + dy,
    behavior: 'static',
    ...extra,
  };
}

function crumbleSpanAcrossVerticalCorridor(layers, prefix, gx, rowTile) {
  const cx = macroToTile(gx);
  setTile(layers, cx - 3, rowTile, { prop: 8, solid: true });
  setTile(layers, cx + 2, rowTile, { prop: 8, solid: true });
  const spans = [];
  for (let i = 0; i < 4; i += 1) {
    const tx = cx - 2 + i;
    setTile(layers, tx, rowTile, { ground: 3, prop: 0, solid: false });
    spans.push({
      id: `${prefix}_${i + 1}`,
      type: 'crumble_tile',
      x: tx * 16 + 8,
      y: rowTile * 16 + 8,
      behavior: 'static',
      state: 'intact',
    });
  }
  return spans;
}

function crumbleSpanAcrossHorizontalCorridor(layers, prefix, colTile, gy) {
  const cy = macroToTile(gy);
  setTile(layers, colTile, cy - 3, { prop: 8, solid: true });
  setTile(layers, colTile, cy + 2, { prop: 8, solid: true });
  const spans = [];
  for (let i = 0; i < 4; i += 1) {
    const ty = cy - 2 + i;
    setTile(layers, colTile, ty, { ground: 3, prop: 0, solid: false });
    spans.push({
      id: `${prefix}_${i + 1}`,
      type: 'crumble_tile',
      x: colTile * 16 + 8,
      y: ty * 16 + 8,
      behavior: 'static',
      state: 'intact',
    });
  }
  return spans;
}

function ambushTrap(id, gx, gy, dx, dy, spawnType, vx, vy) {
  return {
    id,
    type: 'trap_ambush',
    x: macroToPx(gx) + dx,
    y: macroToPx(gy) + dy,
    behavior: 'ambush',
    state: 'armed',
    spawnType,
    ambushSpawnType: spawnType,
    vx,
    vy,
    triggerRadius: 72,
  };
}

/**
 * Narrowed 32px (`2-tile`) Rolling Barrel / Boulder chute punctuated by >= 32px deep dry side safety alcoves!
 * Inside the 32px chute (`[cx*16 - 16, cx*16 + 16]`), the centered 18px barrel leaves only 7px on either side
 * (< 12px player width), making ducking into the >=32px side alcoves genuinely essential & rewarding!
 */
function createBarrelRun(layers, {
  id, variant, orient, gx, gy, minG, maxG, alcoveSide = 1,
  alcoveFloorId = 5, dryPebble = false, padStartPx = 0, padEndPx = 0,
}) {
  const anim = variant === 'boulder' ? 'roll_boulder' : 'roll_cask';
  const isOpen = (tx, ty) => tx >= 0 && tx < MAP_W && ty >= 0 && ty < MAP_H && layers.collision[ty * MAP_W + tx] === 0;

  if (orient === 'V') {
    const cx = macroToTile(gx);
    const gMidA = Math.min(minG, maxG);
    const gMidB = Math.max(minG, maxG);
    const startY = macroToPx(minG) + (minG <= maxG ? padStartPx : -padStartPx);
    const endY = macroToPx(maxG) + (maxG >= minG ? -padEndPx : padEndPx);
    const minTileY = Math.floor(Math.min(startY, endY) / 16) + 2;
    const maxTileY = Math.floor(Math.max(startY, endY) / 16) - 2;

    // Narrow straight 4-tile segments into a 2-tile (32px) barrel chute where no side branch connects
    for (let ty = minTileY; ty <= maxTileY; ty += 1) {
      if (!isOpen(cx - 3, ty)) setTile(layers, cx - 2, ty, { prop: 8, solid: true });
      if (!isOpen(cx + 2, ty)) setTile(layers, cx + 1, ty, { prop: 8, solid: true });
      setTile(layers, cx - 1, ty, { ground: 3, prop: 0, solid: false });
      setTile(layers, cx, ty, { ground: 3, prop: 0, solid: false });
    }

    // Carve >= 32px deep (3-tile = 48px lateral clearance from center!) dry safety alcoves opening off the 32px chute!
    const carveChuteAlcove = (midRow, side) => {
      const x0 = side < 0 ? cx - 4 : cx + 1;
      const x1 = side < 0 ? cx - 2 : cx + 3; // 3 tiles = 48px lateral recess from center 2-tile chute!
      carveRect(layers, x0, midRow - 1, x1, midRow + 1, () => alcoveFloorId, true);
      if (dryPebble) {
        setTile(layers, side < 0 ? x0 : x1, midRow - 1, { ground: alcoveFloorId, prop: 13, solid: false });
      }
    };

    carveChuteAlcove(macroToTile(gMidA) + 4, alcoveSide);
    if (gMidB - gMidA >= 2) {
      carveChuteAlcove(macroToTile(gMidB) - 4, -alcoveSide);
    }

    const centerChuteX = cx * 16;
    return {
      id,
      type: 'rolling_barrel',
      variant,
      anim,
      x: centerChuteX,
      y: Math.round((startY + endY) / 2),
      startX: centerChuteX,
      startY,
      endX: centerChuteX,
      endY,
      minY: Math.min(startY, endY),
      maxY: Math.max(startY, endY),
      dirX: 0,
      dirY: endY >= startY ? 1 : -1,
      behavior: 'barrel_spawner',
      speed: 104,
      spawnIntervalSec: 3.2,
    };
  }

  const cy = macroToTile(gy);
  const gMidA = Math.min(minG, maxG);
  const gMidB = Math.max(minG, maxG);
  const startX = macroToPx(minG) + (minG <= maxG ? padStartPx : -padStartPx);
  const endX = macroToPx(maxG) + (maxG >= minG ? -padEndPx : padEndPx);
  const minTileX = Math.floor(Math.min(startX, endX) / 16) + 2;
  const maxTileX = Math.floor(Math.max(startX, endX) / 16) - 2;

  for (let tx = minTileX; tx <= maxTileX; tx += 1) {
    if (!isOpen(tx, cy - 3)) setTile(layers, tx, cy - 2, { prop: 8, solid: true });
    if (!isOpen(tx, cy + 2)) setTile(layers, tx, cy + 1, { prop: 8, solid: true });
    setTile(layers, tx, cy - 1, { ground: 3, prop: 0, solid: false });
    setTile(layers, tx, cy, { ground: 3, prop: 0, solid: false });
  }

  const carveHorizAlcove = (midCol, side) => {
    const y0 = side < 0 ? cy - 4 : cy + 1;
    const y1 = side < 0 ? cy - 2 : cy + 3;
    carveRect(layers, midCol - 1, y0, midCol + 1, y1, () => alcoveFloorId, true);
    if (dryPebble) {
      setTile(layers, midCol - 1, side < 0 ? y0 : y1, { ground: alcoveFloorId, prop: 13, solid: false });
    }
  };
  carveHorizAlcove(macroToTile(gMidA) + 4, alcoveSide);
  if (gMidB - gMidA >= 2) {
    carveHorizAlcove(macroToTile(gMidB) - 4, -alcoveSide);
  }

  const centerChuteY = cy * 16;
  return {
    id,
    type: 'rolling_barrel',
    variant,
    anim,
    x: Math.round((startX + endX) / 2),
    y: centerChuteY,
    startX,
    startY: centerChuteY,
    endX,
    endY: centerChuteY,
    minX: Math.min(startX, endX),
    maxX: Math.max(startX, endX),
    dirX: endX >= startX ? 1 : -1,
    dirY: 0,
    behavior: 'barrel_spawner',
    speed: 104,
    spawnIntervalSec: 3.2,
  };
}

function makeZone(id, kind, theme, tx0, ty0, tileW, tileH, extra = {}) {
  return {
    id,
    kind,
    theme,
    x: tx0 * 16,
    y: ty0 * 16,
    width: tileW * 16,
    height: tileH * 16,
    ...extra,
  };
}

// ============================================================================
// 4. Build All 8 Rebuilt Loop-Safe 48x48 Sub-Stage Maps & 12-Gimmick Layouts
// ============================================================================

function buildMapFromBlueprint(bp) {
  const layers = createSolidMapLayers();

  // 1) Carve primary edges (spine + loop edges!)
  for (let i = 0; i < bp.spine.length - 1; i += 1) {
    carveCorridorSegment(layers, bp.spine[i], bp.spine[i + 1]);
  }
  for (const [gA, gB] of bp.loopEdges || []) {
    carveCorridorSegment(layers, gA, gB);
  }
  // 2) Carve switch/shrine branch spurs (using dry sunlit sandstone in Stage 3, never oasisWave tile 5!)
  const spurFloorId = bp.id.startsWith('STAGE_3') ? 7 : 5;
  for (const spur of bp.spurs || []) {
    carveCorridorSegment(layers, spur.from, spur.to);
    const sx = macroToTile(spur.to[0]);
    const sy = macroToTile(spur.to[1]);
    carveRect(layers, sx - 2, sy - 2, sx + 1, sy + 1, () => spurFloorId);
    if (bp.id.startsWith('STAGE_3')) {
      setTile(layers, sx - 2, sy - 2, { ground: spurFloorId, prop: 13, solid: false });
      setTile(layers, sx + 1, sy + 1, { ground: spurFloorId, prop: 13, solid: false });
    }
  }

  // 3) Protect all permanent & timed gate rows from organic erosion
  const protectedGateCells = new Set();
  for (const gSpec of [...(bp.gates || []), ...(bp.timedGates || [])]) {
    const cx = macroToTile(gSpec.seg[0][0]);
    const gateRow = Math.round((macroToTile(gSpec.seg[0][1]) + macroToTile(gSpec.seg[1][1])) / 2);
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        protectedGateCells.add(`${cx + dx},${gateRow + dy}`);
      }
    }
  }
  if (!bp.architectural) {
    organicizeNaturalCorridors(layers, protectedGateCells);
  }

  // 4) Custom arena/sanctuary/windbreak/oasis carvings
  if (bp.customCarve) {
    bp.customCarve(layers);
  }

  // 5) Install permanent `switch_plate -> gate_door` & countdown `timed_switch -> timed_gate` (7.5s)!
  const placements = [];
  const gateMetaList = [];
  const timedGateMetaList = [];

  for (const gSpec of bp.gates || []) {
    const gateEnt = installNorthSouthGateChoke(layers, gSpec.seg[0], gSpec.seg[1], gSpec.gateId, 'gate_door');
    const { chokeTiles, ...cleanGateEnt } = gateEnt;
    gateMetaList.push({ ...cleanGateEnt, chokeTiles, switchId: gSpec.switchId });

    const swX = gSpec.switchPx ? gSpec.switchPx.x : macroToPx(gSpec.switchNode[0]);
    const swY = gSpec.switchPx ? gSpec.switchPx.y : macroToPx(gSpec.switchNode[1]);
    placements.push({
      id: gSpec.switchId,
      type: 'switch_plate',
      x: swX,
      y: swY,
      behavior: 'static',
      state: 'unpressed',
      targetGateId: gSpec.gateId,
      gateId: gSpec.gateId,
    });
    placements.push(cleanGateEnt);
  }

  for (const tgSpec of bp.timedGates || []) {
    const openSec = tgSpec.openSec ?? 7.5;
    const gateEnt = installNorthSouthGateChoke(layers, tgSpec.seg[0], tgSpec.seg[1], tgSpec.gateId, 'timed_gate', openSec);
    const { chokeTiles, ...cleanGateEnt } = gateEnt;
    timedGateMetaList.push({ ...cleanGateEnt, chokeTiles, switchId: tgSpec.switchId });

    const swX = tgSpec.switchPx ? tgSpec.switchPx.x : macroToPx(tgSpec.switchNode[0]);
    const swY = tgSpec.switchPx ? tgSpec.switchPx.y : macroToPx(tgSpec.switchNode[1]);
    placements.push({
      id: tgSpec.switchId,
      type: 'timed_switch',
      x: swX,
      y: swY,
      behavior: 'static',
      state: 'unpressed',
      openSec,
      targetGateId: tgSpec.gateId,
      gateId: tgSpec.gateId,
    });
    placements.push(cleanGateEnt);
  }

  // 6) Spawn, Checkpoints 1 & 2, Goal
  const spawn = bp.spawnOverride || {
    x: macroToPx(bp.spine[0][0]),
    y: macroToPx(bp.spine[0][1]),
  };
  const midCheckpoint = paintCheckpointPad(
    layers,
    bp.cp1Node[0],
    bp.cp1Node[1],
    bp.cp1OffsetTiles?.[0] || 0,
    bp.cp1OffsetTiles?.[1] || 0
  );
  const midCheckpoint2 = paintCheckpointPad(
    layers,
    bp.cp2Node[0],
    bp.cp2Node[1],
    bp.cp2OffsetTiles?.[0] || 0,
    bp.cp2OffsetTiles?.[1] || 0
  );
  const lastNode = bp.spine[bp.spine.length - 1];
  const goal = bp.goalOverride || {
    x: macroToPx(lastNode[0]),
    y: macroToPx(lastNode[1]),
    radius: 32,
  };

  if (!bp.skipDefaultGoalPad) {
    const gx = Math.floor(goal.x / 16);
    const gy = Math.floor(goal.y / 16);
    carveRect(layers, gx - 2, gy - 2, gx + 1, gy + 1, () => 7);
  }

  // 7) Stage-specific 12-gimmick placements, zones & whirlwindDropZones (with baked 2x2 sunlit sandstone medallions!)
  const zones = bp.zones ? bp.zones() : [];
  const whirlwindDropZones = bp.whirlwindDropZones ? bp.whirlwindDropZones() : undefined;
  if (whirlwindDropZones) {
    for (const dz of whirlwindDropZones) {
      const dtx = Math.floor(dz.x / 16);
      const dty = Math.floor(dz.y / 16);
      for (const [ox, oy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
        const tx = dtx + ox;
        const ty = dty + oy;
        if (tx >= 0 && tx < MAP_W && ty >= 0 && ty < MAP_H && layers.collision[ty * MAP_W + tx] === 0) {
          layers.ground[ty * MAP_W + tx] = 7;
        }
      }
    }
  }

  for (const p of bp.placements(layers, {
    spawn,
    midCheckpoint,
    midCheckpoint2,
    goal,
    zones,
    whirlwindDropZones,
    currentPlacements: placements,
  })) {
    placements.push(p);
  }

  // Re-enforce all permanent & timed gate chokes AFTER `bp.placements` so no side pocket/strip can ever nibble a gate pillar!
  for (const gSpec of bp.gates || []) {
    installNorthSouthGateChoke(layers, gSpec.seg[0], gSpec.seg[1], gSpec.gateId, 'gate_door');
  }
  for (const tgSpec of bp.timedGates || []) {
    installNorthSouthGateChoke(layers, tgSpec.seg[0], tgSpec.seg[1], tgSpec.gateId, 'timed_gate', tgSpec.openSec ?? 7.5);
  }

  // 8) Subtle floor accents (12/13) & terrace landmarks (10/11) along solid wall rims
  for (let ty = 3; ty < MAP_H - 3; ty += 1) {
    for (let tx = 3; tx < MAP_W - 3; tx += 1) {
      const idx = ty * MAP_W + tx;
      if (
        layers.collision[idx] === 0 &&
        layers.props[idx] === 0 &&
        layers.ground[idx] !== 6 &&
        ty % 6 === 3 &&
        tx % 7 === 4
      ) {
        layers.props[idx] = (tx + ty) % 2 === 0 ? 12 : 13;
      } else if (
        layers.collision[idx] === 1 &&
        (layers.props[idx] === 8 || layers.props[idx] === 9) &&
        layers.collision[(ty + 1) * MAP_W + tx] === 0 &&
        tx % 5 === 2
      ) {
        if (bp.id === 'STAGE_2_1') {
          layers.props[idx] = tx % 2 === 0 ? 11 : 10;
        } else if (bp.id.startsWith('STAGE_1')) {
          layers.props[idx] = (tx + ty) % 3 === 0 ? 11 : 10;
        } else if (bp.id.startsWith('STAGE_4')) {
          layers.props[idx] = 10;
        } else {
          layers.props[idx] = (tx + ty) % 3 === 0 ? 11 : 10;
        }
      }
    }
  }

  const waypoints = bp.waypoints({ spawn, midCheckpoint, midCheckpoint2, goal, placements });
  const fileStem = stageFileStem(bp.id);

  const map = {
    id: bp.id,
    title: bp.title,
    width: MAP_W,
    height: MAP_H,
    tileSize: 16,
    tileset: `/assets/tiles/${fileStem}_tiles.png`,
    layers,
    spawn,
    midCheckpoint,
    midCheckpoint2,
    goal,
    goalZone: { ...goal },
    goalY: goal.y,
    waypoints,
    zones,
    ...(whirlwindDropZones ? { whirlwindDropZones } : {}),
    placements,
  };

  return { map, gateMetaList, timedGateMetaList };
}

function buildAll8Blueprints() {
  return [
    // ========================================================================
    // 1. STAGE_1_1: 1-1장: 먼 나라 연회 골목
    //    Gimmicks: slippery_zone (wine), bouncer_guard + hay_shelter (curtain),
    //              rolling_barrel (cask + alcoves), crumble_tile, trap_ambush,
    //              switch_plate->gate_door, timed_switch->timed_gate, golden bait!
    // ========================================================================
    {
      id: 'STAGE_1_1',
      title: '1-1장: 먼 나라 연회 골목',
      architectural: true,
      spine: [
        [1, 2], [0, 2], [0, 3], [0, 4],
        [1, 4], [2, 4], [2, 3], [3, 3],
        [3, 2], [3, 1], [2, 1],
      ],
      spurs: [
        { from: [2, 3], to: [2, 2] },
        { from: [3, 2], to: [4, 2] },
      ],
      gates: [
        { switchId: 'switch_1', switchNode: [2, 2], gateId: 'gate_1', seg: [[3, 3], [3, 2]] },
      ],
      timedGates: [
        { switchId: 'timed_switch_1', switchNode: [4, 2], gateId: 'timed_gate_1', seg: [[3, 2], [3, 1]] },
      ],
      cp1Node: [1, 4],
      cp2Node: [3, 2],
      zones: () => [
        makeZone('slip_wine_1', 'slippery_zone', 'wine', 22, 36, 5, 4),
        makeZone('slip_wine_2', 'slippery_zone', 'wine', 28, 13, 4, 5),
      ],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(2), y: macroToPx(2), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(4), y: macroToPx(2), kind: 'timed_switch', targetId: 'timed_switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => {
        const w1 = carveSideHazardBay(layers, 0, 3, 'V', 1);
        const c1 = carveSideHazardBay(layers, 3, 1, 'V', 1);
        const c2 = carveSideHazardBay(layers, 2, 3, 'H', 1);
        const cur1 = carveDeepSafetyAlcove(layers, 0, 3, 'V', -1, 0, 5);
        const cur2 = carveDeepSafetyAlcove(layers, 2, 1, 'H', -1, 5, 5);
        return [
          { id: 'wine_1', type: 'wine_table', x: w1.x, y: w1.y, behavior: 'static' },
          { ...nodeStatic('friend_1', 'false_friend', 0, 4, 20, -14), behavior: 'leech_chase', speed: 48 },
          hPatrol('temptress_1', 'temptress', 2, 3, 3, 42, { minX: 400, maxX: 500 }),
          { ...nodeStatic('friend_2', 'false_friend', 3, 1, -20, 12), behavior: 'leech_chase', speed: 48 },
          hPatrol('dancer_1', 'party_dancer', 2, 3, 1, 44, { minX: 392, maxX: 480 }),
          { id: 'cart_1', type: 'feast_cart', x: macroToPx(0) + 18, y: macroToPx(3) - 18, behavior: 'static', state: 'idle' },
          { id: 'chest_1', type: 'luxury_chest', x: c1.x, y: c1.y, behavior: 'static', state: 'closed' },
          { id: 'chest_2', type: 'luxury_chest', x: c2.x, y: c2.y, behavior: 'static', state: 'closed' },

          vPatrol('guard_1', 'bouncer_guard', 0, 2, 3, 42, {
            minY: 420, maxY: 556, hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28,
          }),
          { id: 'shelter_curtain_1', type: 'hay_shelter', variant: 'curtain', state: 'curtain_idle', x: cur1.x, y: cur1.y, behavior: 'static' },
          hPatrol('guard_2', 'bouncer_guard', 2, 3, 1, 42, {
            minX: 400, maxX: 504, hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28,
          }),
          { id: 'shelter_curtain_2', type: 'hay_shelter', variant: 'curtain', state: 'curtain_idle', x: cur2.x, y: cur2.y, behavior: 'static' },

          createBarrelRun(layers, {
            id: 'barrel_cask_1', variant: 'cask', orient: 'V', gx: 0, gy: 3,
            minG: 2, maxG: 4, alcoveSide: -1, alcoveFloorId: 5, padStartPx: 68, padEndPx: 32,
          }),
          ...crumbleSpanAcrossHorizontalCorridor(layers, 'crumble_a', 28, 3),
          ambushTrap('ambush_1', 2, 3, -8, 12, 'feast_cart', 135, 0),
        ];
      },
    },

    // ========================================================================
    // 2. STAGE_1_2: 1-2장: 황금 왕좌의 전당
    //    R2: >= 6 unavoidable banquet funnel arches (`funnel: true`, >= 96px apart)
    //    before Golden Throne `throne_1` guaranteeing `wealth < 0`!
    // ========================================================================
    {
      id: 'STAGE_1_2',
      title: '1-2장: 황금 왕좌의 전당',
      architectural: true,
      spine: [
        [1, 2], [0, 2], [0, 3], [0, 4],
        [1, 4], [2, 4], [3, 4], [3, 3],
        [3, 2], [3, 1], [2, 1], [2, 0],
      ],
      spurs: [
        { from: [2, 4], to: [2, 3] },
        { from: [3, 2], to: [4, 2] },
      ],
      gates: [
        { switchId: 'switch_1', switchNode: [2, 3], gateId: 'gate_1', seg: [[3, 4], [3, 3]] },
      ],
      timedGates: [
        { switchId: 'timed_switch_1', switchNode: [4, 2], gateId: 'timed_gate_1', seg: [[3, 2], [3, 1]] },
      ],
      cp1Node: [1, 4],
      cp2Node: [3, 1],
      skipDefaultGoalPad: true,
      goalOverride: { x: 384, y: 120, radius: 36 },
      customCarve: (layers) => {
        carveRect(layers, 19, 3, 28, 8, () => 7);
        setTile(layers, 19, 8, { prop: 14, solid: true });
        setTile(layers, 28, 8, { prop: 15, solid: true });
        for (const [bx, by] of [[20, 4], [27, 4], [20, 7], [27, 7]]) {
          setTile(layers, bx, by, { ground: 7, prop: 10, solid: true });
        }
        for (const [lx, ly] of [[21, 5], [26, 5]]) {
          setTile(layers, lx, ly, { ground: 7, prop: 12, solid: false });
        }
      },
      zones: () => [
        makeZone('slip_wine_1', 'slippery_zone', 'wine', 4, 26, 5, 4),
        makeZone('slip_wine_2', 'slippery_zone', 'wine', 31, 25, 5, 4),
      ],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(2), y: macroToPx(3), kind: 'switch', targetId: 'switch_1' },
        { x: macroToPx(4), y: macroToPx(2), kind: 'timed_switch', targetId: 'timed_switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => {
        const st1 = carveBanquetFunnelArch(layers, 0, 3, 'V', -2, 2);
        const st2 = carveBanquetFunnelArch(layers, 0, 4, 'H', 5, 2);
        const st3 = carveBanquetFunnelArch(layers, 2, 4, 'H', 4, 2);
        const st4 = carveBanquetFunnelArch(layers, 3, 3, 'V', -2, 2);
        const st5 = carveBanquetFunnelArch(layers, 3, 1, 'H', -5, 2);
        const st6 = carveBanquetFunnelArch(layers, 2, 0, 'V', 4, 2);
        const cur1 = carveDeepSafetyAlcove(layers, 3, 2, 'V', -1, 0, 5);
        const cOpen = carveSideHazardBay(layers, 1, 2, 'V', 1, -2);
        return [
          { id: 'throne_1', type: 'throne', x: 384, y: 76, behavior: 'static', state: 'idle' },

          // 6 unavoidable golden-bait banquet funnel stations (>= 96px apart) before throne_1
          { id: 'funnel_wine_1', type: 'wine_table', x: st1.x, y: st1.y, behavior: 'static', funnel: true, funnelStation: 'st_1' },
          { id: 'funnel_cart_2', type: 'feast_cart', x: st2.x, y: st2.y, behavior: 'static', state: 'idle', funnel: true, funnelStation: 'st_2' },
          { id: 'funnel_wine_3', type: 'wine_table', x: st3.x, y: st3.y, behavior: 'static', funnel: true, funnelStation: 'st_3' },
          { id: 'funnel_cart_4', type: 'feast_cart', x: st4.x, y: st4.y, behavior: 'static', state: 'idle', funnel: true, funnelStation: 'st_4' },
          { id: 'funnel_wine_5', type: 'wine_table', x: st5.x, y: st5.y, behavior: 'static', funnel: true, funnelStation: 'st_5' },
          { id: 'funnel_cart_6', type: 'feast_cart', x: st6.x, y: st6.y, behavior: 'static', state: 'roll', funnel: true, funnelStation: 'st_6' },

          { id: 'chest_bait_1', type: 'luxury_chest', x: cOpen.x, y: cOpen.y, behavior: 'static', state: 'closed' },
          vPatrol('dancer_1', 'party_dancer', 0, 3, 4, 42, { minY: 540, maxY: 636 }),
          vPatrol('temptress_1', 'temptress', 3, 2, 3, 42, { minY: 400, maxY: 472 }),
          { ...nodeStatic('friend_1', 'false_friend', 2, 1, 0, 12), behavior: 'leech_chase', speed: 48 },
          { ...nodeStatic('friend_2', 'false_friend', 0, 2, 14, 14), behavior: 'leech_chase', speed: 48 },

          hPatrol('guard_1', 'bouncer_guard', 2, 3, 1, 44, {
            minX: 400, maxX: 464, hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28,
          }),
          { id: 'shelter_curtain_1', type: 'hay_shelter', variant: 'curtain', state: 'curtain_idle', x: cur1.x, y: cur1.y, behavior: 'static' },

          createBarrelRun(layers, {
            id: 'barrel_cask_1', variant: 'cask', orient: 'V', gx: 0, gy: 3,
            minG: 3, maxG: 4, alcoveSide: -1, alcoveFloorId: 5, padStartPx: 24, padEndPx: 24,
          }),
          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 2, 12),
          ambushTrap('ambush_1', 3, 4, -20, -8, 'feast_cart', -135, 0),
        ];
      },
    },

    // ========================================================================
    // 3. STAGE_2_1: 2-1장: 진흙탕 돼지우리
    //    R3: 0 main-road carobs; 11 carobs ONLY inside 4 U-shaped 2-entrance loop pigpen pockets
    //        guarded by pigs; pursuer_creditor inherits STAGE_CONFIG.STAGE_2 (74 px/s, 1.7s)!
    // ========================================================================
    {
      id: 'STAGE_2_1',
      title: '2-1장: 진흙탕 돼지우리',
      spine: [
        [3, 3], [2, 3], [1, 3], [0, 3], [0, 4],
        [1, 4], [2, 4], [3, 4], [4, 4], [4, 3],
        [4, 2], [3, 2], [2, 2], [2, 1], [2, 0],
        [3, 0], [4, 0], [4, 1], [4, 2],
      ],
      loopEdges: [
        [[1, 3], [1, 4]],
        [[3, 3], [3, 4]],
        [[3, 3], [4, 3]],
        [[2, 0], [1, 0]],
        [[1, 0], [1, 1]],
        [[1, 1], [2, 1]],
        [[1, 0], [0, 0]],
        [[0, 0], [0, 1]],
      ],
      gates: [
        { switchId: 'switch_1', switchNode: [0, 3], gateId: 'gate_1', seg: [[4, 3], [4, 2]] },
      ],
      timedGates: [
        { switchId: 'timed_switch_1', switchNode: [1, 1], gateId: 'timed_gate_1', seg: [[0, 0], [0, 1]] },
      ],
      cp1Node: [1, 4],
      cp1OffsetTiles: [0, 2],
      cp2Node: [4, 0],
      goalOverride: { x: macroToPx(0), y: macroToPx(1), radius: 32 },
      zones: () => [
        makeZone('slip_mud_1', 'slippery_zone', 'mud', 20, 40, 5, 4),
        makeZone('stream_water_1', 'current_stream', 'water', 22, 13, 5, 4, { dirX: 0, dirY: -1, speed: 44 }),
      ],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: macroToPx(0), y: macroToPx(3), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(1), y: macroToPx(1), kind: 'timed_switch', targetId: 'timed_switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers, { spawn }) => {
        const pocket1 = carvePigpenLoopPocket(layers, { gx: 1, gy: 3, orient: 'H', side: -1, idPrefix: 'pen1', carobCount: 3, pigSpeed: 50 });
        const pocket2 = carvePigpenLoopPocket(layers, { gx: 2, gy: 4, orient: 'H', side: -1, idPrefix: 'pen2', carobCount: 3, pigSpeed: 50 });
        const pocket3 = carvePigpenLoopPocket(layers, { gx: 3, gy: 0, orient: 'H', side: 1, idPrefix: 'pen3', carobCount: 3, pigSpeed: 50 });
        const pocket4 = carvePigpenLoopPocket(layers, { gx: 1, gy: 1, orient: 'H', side: 1, idPrefix: 'pen4', carobCount: 2, pigSpeed: 52 });
        const hay1 = carveDeepSafetyAlcove(layers, 0, 4, 'V', -1, 0, 5);
        const hay2 = carveDeepSafetyAlcove(layers, 4, 1, 'V', 1, 0, 5);
        return [
          { id: 'pursuer_1', type: 'pursuer_creditor', x: spawn.x, y: spawn.y, behavior: 'pursuer_chase' },
          ...pocket1,
          ...pocket2,
          ...pocket3,
          ...pocket4,

          vPatrol('creditor_1', 'creditor', 0, 3, 4, 46, {
            minY: 584, maxY: 660, hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28,
          }),
          { id: 'shelter_hay_1', type: 'hay_shelter', variant: 'hay', state: 'hay_idle', x: hay1.x, y: hay1.y, behavior: 'static' },
          vPatrol('creditor_2', 'creditor', 4, 0, 1, 46, {
            minY: 160, maxY: 280, hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28,
          }),
          { id: 'shelter_hay_2', type: 'hay_shelter', variant: 'hay', state: 'hay_idle', x: hay2.x, y: hay2.y, behavior: 'static' },

          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 2, 19),
          ambushTrap('ambush_1', 3, 2, -16, 0, 'pig', -135, 0),
        ];
      },
    },

    // ========================================================================
    // 4. STAGE_2_2: 2-2장: 배고픈 메마른 언덕
    //    R3: 0 main-road carobs; 11 carobs ONLY inside 4 loop pigpen pockets;
    //        cp1 [0.24, 0.42], cp2 [0.50, 0.68], cp2ToGoal >= 240px, Waving Father Mirage
    // ========================================================================
    {
      id: 'STAGE_2_2',
      title: '2-2장: 배고픈 메마른 언덕',
      spine: [
        [0, 3], [0, 4], [1, 4], [2, 4], [3, 4],
        [4, 4], [4, 3], [4, 2], [4, 1], [4, 0],
        [3, 0], [3, 1], [2, 1], [2, 0],
      ],
      loopEdges: [
        [[0, 3], [1, 3]],
        [[1, 3], [2, 3]],
        [[2, 3], [3, 3]],
        [[3, 3], [4, 3]],
        [[1, 3], [1, 4]],
        [[2, 3], [2, 4]],
        [[3, 3], [3, 4]],
        [[2, 1], [1, 1]],
        [[1, 1], [0, 1]],
        [[0, 1], [0, 0]],
        [[0, 0], [1, 0]],
        [[1, 0], [1, 1]],
      ],
      gates: [
        { switchId: 'switch_1', switchNode: [4, 4], gateId: 'gate_1', seg: [[4, 3], [4, 2]] },
      ],
      timedGates: [
        { switchId: 'timed_switch_1', switchNode: [0, 0], switchPx: { x: 88, y: 72 }, gateId: 'timed_gate_1', seg: [[2, 1], [2, 0]], openSec: 9.0 },
      ],
      cp1Node: [4, 4],
      cp1OffsetTiles: [-1, 0],
      cp2Node: [3, 1],
      spawnOverride: { x: macroToPx(0), y: macroToPx(3) - 16 },
      skipDefaultGoalPad: true,
      goalOverride: { x: 384, y: 120, radius: 36 },
      customCarve: (layers) => {
        carveRect(layers, 20, 3, 27, 8, (_tx, ty) => (ty <= 6 ? 7 : 5));
        for (const [sx, sy, p] of [
          [22, 9, 13], [23, 9, 0], [24, 9, 0], [25, 9, 13],
        ]) {
          if (layers.collision[sy * MAP_W + sx] === 0) {
            setTile(layers, sx, sy, { ground: 5, prop: p, solid: false });
          }
        }
      },
      zones: () => [
        makeZone('slip_mud_1', 'slippery_zone', 'mud', 20, 31, 5, 4),
        makeZone('stream_water_1', 'current_stream', 'water', 40, 18, 4, 4, { dirX: 0, dirY: -1, speed: 44 }),
      ],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(4), y: macroToPx(4), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(0), y: macroToPx(0), kind: 'timed_switch', targetId: 'timed_switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers, { spawn }) => {
        const pocket1 = carvePigpenLoopPocket(layers, { gx: 1, gy: 3, orient: 'H', side: -1, idPrefix: 'pen1', carobCount: 3, pigSpeed: 50 });
        const pocket2 = carvePigpenLoopPocket(layers, { gx: 2, gy: 3, orient: 'H', side: -1, idPrefix: 'pen2', carobCount: 3, pigSpeed: 50 });
        const pocket3 = carvePigpenLoopPocket(layers, { gx: 2, gy: 4, orient: 'H', side: -1, idPrefix: 'pen3', carobCount: 3, pigSpeed: 50 });
        const pocket4 = carvePigpenLoopPocket(layers, { gx: 0, gy: 1, orient: 'H', side: 1, idPrefix: 'pen4', carobCount: 2, pigSpeed: 52 });
        for (const p of pocket4) {
          if (p.id === 'pen4_carob_2') p.x = 108;
        }
        const hay1 = carveDeepSafetyAlcove(layers, 0, 1, 'V', -1, 0, 5);
        const hay2 = carveDeepSafetyAlcove(layers, 4, 1, 'V', 1, 0, 5);
        return [
          { id: 'mirage_home_climax', type: 'mirage_house', x: 384, y: 74, behavior: 'static', state: 'intact' },
          { id: 'mirage_father_wave', type: 'father', x: 384, y: 98, behavior: 'static', state: 'wave', anim: 'wave' },
          { id: 'pursuer_1', type: 'pursuer_creditor', x: spawn.x, y: spawn.y, behavior: 'pursuer_chase' },

          ...pocket1,
          ...pocket2,
          ...pocket3,
          ...pocket4,

          hPatrol('creditor_1', 'creditor', 0, 1, 0, 46, {
            minX: 148, maxX: 232, hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28,
          }),
          { id: 'shelter_hay_1', type: 'hay_shelter', variant: 'hay', state: 'hay_idle', x: hay1.x, y: hay1.y, behavior: 'static' },
          vPatrol('creditor_2', 'creditor', 4, 0, 1, 46, {
            minY: 128, maxY: 236, hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28,
          }),
          { id: 'shelter_hay_2', type: 'hay_shelter', variant: 'hay', state: 'hay_idle', x: hay2.x, y: hay2.y, behavior: 'static' },

          ...crumbleSpanAcrossHorizontalCorridor(layers, 'crumble_a', 29, 1),
          ambushTrap('ambush_1', 3, 4, 16, 0, 'pig', -135, 0),
        ];
      },
    },

    // ========================================================================
    // 5. STAGE_3_1: 3-1장: 모래바람 협곡
    //    R3: Dense dual-wall cactus thorn-wall belts (>= 40 cacti), 4 rock windbreak
    //        pockets, 3 sand_whirlwinds + 3 drop zones, boulder chute, sand currents,
    //        crumble_tile, timed_switch -> timed_gate, ZERO trap_ambush!
    // ========================================================================
    {
      id: 'STAGE_3_1',
      title: '3-1장: 모래바람 협곡',
      architectural: true,
      spine: [
        [1, 0], [0, 0], [0, 1], [0, 2], [0, 3], [0, 4],
        [1, 4], [1, 3], [1, 2], [2, 2], [2, 3], [3, 3],
        [3, 2], [3, 1], [2, 1], [2, 0],
      ],
      spurs: [
        { from: [3, 3], to: [4, 3] },
        { from: [3, 1], to: [4, 1] },
      ],
      gates: [
        { switchId: 'switch_1', switchNode: [4, 3], gateId: 'gate_1', seg: [[3, 3], [3, 2]] },
      ],
      timedGates: [
        { switchId: 'timed_switch_1', switchNode: [4, 1], gateId: 'timed_gate_1', seg: [[2, 1], [2, 0]] },
      ],
      cp1Node: [2, 2],
      cp2Node: [3, 2],
      customCarve: (layers) => {
        carveWindbreakPocket(layers, { orient: 'V', gx: 0, gy: 3, offsetTiles: 0, side: -1 });
        carveWindbreakPocket(layers, { orient: 'H', gx: 1, gy: 2, offsetTiles: 4, side: -1 });
        carveWindbreakPocket(layers, { orient: 'H', gx: 2, gy: 3, offsetTiles: 4, side: 1 });
        carveWindbreakPocket(layers, { orient: 'V', gx: 3, gy: 1, offsetTiles: 4, side: 1 });
      },
      zones: () => [
        makeZone('stream_sand_1', 'current_stream', 'sand', 14, 22, 6, 4, { dirX: -1, dirY: 0, speed: 44 }),
        makeZone('stream_sand_2', 'current_stream', 'sand', 25, 31, 5, 4, { dirX: 1, dirY: 0, speed: 44 }),
      ],
      whirlwindDropZones: () => [
        { id: 'drop_3_1_a', x: macroToPx(0), y: macroToPx(3), sectorGateId: null },
        { id: 'drop_3_1_b', x: macroToPx(2), y: macroToPx(3), sectorGateId: null },
        { id: 'drop_3_1_c', x: macroToPx(3), y: macroToPx(1), sectorGateId: 'gate_1' },
      ],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(4), y: macroToPx(3), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(4), y: macroToPx(1), kind: 'timed_switch', targetId: 'timed_switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers, { spawn, midCheckpoint, midCheckpoint2, goal, zones, whirlwindDropZones, currentPlacements }) => {
        const base = [
          createBarrelRun(layers, {
            id: 'barrel_boulder_1', variant: 'boulder', orient: 'V', gx: 3, gy: 2,
            minG: 1, maxG: 2, alcoveSide: -1, alcoveFloorId: 7, dryPebble: true, padStartPx: 24, padEndPx: 64,
          }),
          vPatrol('whirl_1', 'sand_whirlwind', 0, 2, 4, 38, { minY: 480, maxY: 568 }),
          vPatrol('whirl_2', 'sand_whirlwind', 2, 2, 3, 38, { minY: 456, maxY: 496 }),
          hPatrol('whirl_3', 'sand_whirlwind', 2, 3, 1, 38, { minX: 432, maxX: 500 }),
          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 0, 27),
        ];
        const segments = [
          [[1, 0], [0, 0]],
          [[0, 0], [0, 4]],
          [[0, 4], [1, 4]],
          [[1, 4], [1, 2]],
          [[1, 2], [2, 2]],
          [[2, 2], [2, 3]],
          [[2, 3], [3, 3]],
          [[3, 3], [3, 1]],
          [[3, 1], [2, 1]],
          [[2, 1], [2, 0]],
          [[3, 3], [4, 3]],
          [[3, 1], [4, 1]],
        ];
        const cactusBelts = lineStage3CanyonCactusBelts(
          layers,
          segments,
          [...currentPlacements, ...base],
          { spawn, midCheckpoint, midCheckpoint2, goal, zones, whirlwindDropZones }
        );
        return [...base, ...cactusBelts];
      },
    },

    // ========================================================================
    // 6. STAGE_3_2: 3-2장: 신기루 사막 언덕
    //    R3: Dense dual-wall cactus thorn-wall belts (>= 40 cacti), 4 rock windbreak
    //        pockets, 3 sand_whirlwinds + 4 drop zones, 4 off-axis Oasis Mirages,
    //        Repentance Ridge, boulder chute, sand currents, crumble_tile, timed_gate,
    //        ZERO trap_ambush!
    // ========================================================================
    {
      id: 'STAGE_3_2',
      title: '3-2장: 신기루 사막 언덕',
      architectural: true,
      spine: [
        [1, 2], [0, 2], [0, 3], [0, 4],
        [1, 4], [2, 4], [3, 4],
        [3, 3], [3, 2], [3, 1], [2, 1], [2, 0],
      ],
      spurs: [
        { from: [2, 4], to: [2, 3] },
        { from: [3, 1], to: [4, 1] },
      ],
      gates: [
        { switchId: 'switch_1', switchNode: [2, 3], gateId: 'gate_1', seg: [[3, 4], [3, 3]] },
      ],
      timedGates: [
        { switchId: 'timed_switch_1', switchNode: [4, 1], gateId: 'timed_gate_1', seg: [[2, 1], [2, 0]] },
      ],
      cp1Node: [1, 4],
      cp2Node: [3, 2],
      skipDefaultGoalPad: true,
      goalOverride: { x: 384, y: 96, radius: 36 },
      customCarve: (layers) => {
        // 4 Off-Axis Oasis Mirage Alcoves (> 80px clearance so all 4 are effortlessly dodgeable)
        carveRect(layers, 1, 26, 6, 31, (tx) => (tx <= 4 ? 5 : (tx === 6 ? 3 : 1)), true);
        carveRect(layers, 27, 41, 32, 46, (_tx, ty) => (ty >= 43 ? 5 : (ty === 41 ? 3 : 1)), true);
        carveRect(layers, 35, 8, 43, 16, (tx) => (tx >= 40 ? 5 : (tx === 37 || tx === 38 ? 3 : 1)), true);
        carveRect(layers, 34, 17, 38, 22, (tx) => (tx >= 35 ? 5 : 1), true);

        carveWindbreakPocket(layers, { orient: 'V', gx: 0, gy: 3, offsetTiles: 4, side: -1 });
        carveWindbreakPocket(layers, { orient: 'H', gx: 2, gy: 4, offsetTiles: -4, side: -1 });
        carveWindbreakPocket(layers, { orient: 'V', gx: 3, gy: 3, offsetTiles: -2, side: 1 });
        carveWindbreakPocket(layers, { orient: 'V', gx: 3, gy: 1, offsetTiles: 3, side: -1 });

        // Warm Sunlit Repentance Ridge at [2,0]
        carveRect(layers, 20, 3, 27, 9, () => 7);
        setTile(layers, 20, 9, { prop: 14, solid: true });
        setTile(layers, 27, 9, { prop: 15, solid: true });
        for (const [lx, ly] of [[21, 4], [26, 4], [22, 7], [25, 7]]) {
          setTile(layers, lx, ly, { ground: 7, prop: 12, solid: false });
        }
      },
      zones: () => [
        makeZone('stream_sand_1', 'current_stream', 'sand', 7, 41, 4, 2, { dirX: 1, dirY: 0, speed: 44 }),
        makeZone('stream_sand_2', 'current_stream', 'sand', 32, 28, 2, 4, { dirX: 0, dirY: -1, speed: 44 }),
      ],
      whirlwindDropZones: () => [
        { id: 'drop_3_2_a', x: macroToPx(0), y: macroToPx(2), sectorGateId: null },
        { id: 'drop_3_2_b', x: macroToPx(0), y: macroToPx(4), sectorGateId: null },
        { id: 'drop_3_2_c', x: macroToPx(3), y: macroToPx(4), sectorGateId: null },
        { id: 'drop_3_2_d', x: macroToPx(3), y: macroToPx(1), sectorGateId: 'gate_1' },
      ],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(2), y: macroToPx(3), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(4), y: macroToPx(1), kind: 'timed_switch', targetId: 'timed_switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers, { spawn, midCheckpoint, midCheckpoint2, goal, zones, whirlwindDropZones, currentPlacements }) => {
        const base = [
          { id: 'mirage_1_room', type: 'mirage_room', x: 42, y: 456, behavior: 'static', state: 'intact' },
          { id: 'mirage_2_food', type: 'mirage_food', x: 480, y: 722, behavior: 'static', state: 'intact' },
          { id: 'mirage_3_smile', type: 'mirage_smile', x: 664, y: 152, behavior: 'static', state: 'intact' },
          { id: 'mirage_4_house', type: 'mirage_house', x: 588, y: 320, behavior: 'static', state: 'intact' },

          createBarrelRun(layers, {
            id: 'barrel_boulder_1', variant: 'boulder', orient: 'H', gx: 2, gy: 1,
            minG: 2, maxG: 3, alcoveSide: -1, alcoveFloorId: 7, dryPebble: true, padStartPx: 32, padEndPx: 32,
          }),
          vPatrol('whirl_1', 'sand_whirlwind', 0, 2, 3, 38, { minY: 432, maxY: 512 }),
          hPatrol('whirl_2', 'sand_whirlwind', 2, 3, 4, 38, { minX: 400, maxX: 480 }),
          vPatrol('whirl_3', 'sand_whirlwind', 3, 1, 2, 38, { minY: 276, maxY: 318 }),
          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 0, 20),
        ];
        const segments = [
          [[1, 2], [0, 2]],
          [[0, 2], [0, 4]],
          [[0, 4], [3, 4]],
          [[3, 4], [3, 1]],
          [[3, 1], [2, 1]],
          [[2, 1], [2, 0]],
          [[2, 4], [2, 3]],
          [[3, 1], [4, 1]],
        ];
        const cactusBelts = lineStage3CanyonCactusBelts(
          layers,
          segments,
          [...currentPlacements, ...base],
          { spawn, midCheckpoint, midCheckpoint2, goal, zones, whirlwindDropZones }
        );
        return [...base, ...cactusBelts];
      },
    },

    // ========================================================================
    // 7. STAGE_4_1: 4-1장: 어두운 골짜기
    //    R1 & R4: ZERO memory_lantern! guilt_echo, accuser_shadow, crumble_tile,
    //             switch_plate -> gate_door, timed_switch -> timed_gate, trap_ambush!
    // ========================================================================
    {
      id: 'STAGE_4_1',
      title: '4-1장: 어두운 골짜기',
      spine: [
        [1, 0], [1, 1], [0, 1], [0, 2], [0, 3],
        [1, 3], [2, 3], [2, 2], [3, 2],
        [3, 1], [3, 0], [4, 0],
      ],
      spurs: [
        { from: [2, 3], to: [3, 3] },
        { from: [3, 1], to: [4, 1] },
      ],
      gates: [
        { switchId: 'switch_1', switchNode: [3, 3], gateId: 'gate_1', seg: [[2, 3], [2, 2]] },
      ],
      timedGates: [
        { switchId: 'timed_switch_1', switchNode: [4, 1], gateId: 'timed_gate_1', seg: [[3, 1], [3, 0]] },
      ],
      cp1Node: [1, 3],
      cp2Node: [3, 2],
      zones: () => [],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(3), y: macroToPx(3), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(4), y: macroToPx(1), kind: 'timed_switch', targetId: 'timed_switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => [
        vPatrol('echo_1_demand', 'guilt_echo', 0, 2, 3, 40, { minY: 400, maxY: 468, variant: 'demand', anim: 'demand_idle' }),
        hPatrol('echo_2_squander', 'guilt_echo', 1, 2, 3, 40, { minX: 304, maxX: 364, variant: 'squander', anim: 'squander_idle' }),
        hPatrol('echo_3_demand', 'guilt_echo', 2, 3, 2, 40, { minX: 408, maxX: 468, variant: 'demand', anim: 'demand_idle' }),
        vPatrol('echo_4_squander', 'guilt_echo', 3, 0, 1, 40, { minY: 88, maxY: 156, variant: 'squander', anim: 'squander_idle' }),

        { ...nodeStatic('shadow_1', 'accuser_shadow', 0, 3, 18, -14), behavior: 'stalk_shadow', speed: 44, tagIdx: 0 },
        { ...nodeStatic('shadow_2', 'accuser_shadow', 2, 3, 24, -12), behavior: 'stalk_shadow', speed: 44, tagIdx: 1 },
        vPatrol('shadow_3', 'accuser_shadow', 2, 2, 3, 44, { minY: 404, maxY: 446, tagIdx: 2 }),
        hPatrol('shadow_4', 'accuser_shadow', 2, 3, 2, 44, { minX: 412, maxX: 464, tagIdx: 3 }),
        { ...nodeStatic('shadow_5', 'accuser_shadow', 3, 1, 16, 0), behavior: 'stalk_shadow', speed: 44, tagIdx: 4 },
        hPatrol('shadow_6', 'accuser_shadow', 3, 4, 0, 44, { minX: 584, maxX: 644, tagIdx: 5 }),

        ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 0, 29),
        ...crumbleSpanAcrossHorizontalCorridor(layers, 'crumble_b', 28, 2),
        ambushTrap('ambush_1', 3, 1, -10, -8, 'accuser_shadow', 0, 135),
      ],
    },

    // ========================================================================
    // 8. STAGE_4_2: 4-2장: 아버지의 집 마당 (Self-Collapse -> 96-Shadow Climax Courtyard)
    //    R1 & R4 & R5: ZERO memory_lantern! Preserved courtyard (19..28, 3..18),
    //                  cp2 at y >= 480 so y <= 260 climax does not prematurely trigger!
    // ========================================================================
    {
      id: 'STAGE_4_2',
      title: '4-2장: 아버지의 집 마당',
      spine: [
        [0, 1], [0, 2], [0, 3], [0, 4],
        [1, 4], [2, 4], [3, 4],
        [3, 3], [2, 3], [2, 2], [2, 1],
      ],
      spurs: [
        { from: [3, 4], to: [4, 4] },
        { from: [2, 3], to: [1, 3] },
      ],
      gates: [
        { switchId: 'switch_1', switchNode: [4, 4], gateId: 'gate_1', seg: [[3, 4], [3, 3]] },
      ],
      timedGates: [
        { switchId: 'timed_switch_1', switchNode: [1, 3], gateId: 'timed_gate_1', seg: [[2, 3], [2, 2]] },
      ],
      cp1Node: [1, 4],
      cp2Node: [2, 3],
      skipDefaultGoalPad: true,
      goalOverride: { x: 384, y: 208, radius: 40 },
      customCarve: (layers) => {
        carveRect(layers, 19, 3, 28, 18, (tx, ty) => {
          if (ty <= 7) return 7;
          if (tx === 19 || tx === 28) return 5;
          return 7;
        });

        for (const [ox, oy] of [
          [18, 3], [18, 5], [18, 7], [18, 9], [18, 13], [18, 17],
          [29, 3], [29, 5], [29, 7], [29, 9], [29, 13], [29, 17],
          [20, 2], [22, 2], [25, 2], [27, 2],
        ]) {
          setTile(layers, ox, oy, { ground: 5, prop: 10, solid: true });
        }

        // Flush warm olive-draped limestone gate piers (19..20, 7) and (27..28, 7)
        setTile(layers, 19, 6, { ground: 5, prop: 10, solid: true });
        setTile(layers, 19, 7, { ground: 7, prop: 10, solid: true });
        setTile(layers, 20, 7, { ground: 7, prop: 14, solid: true });
        setTile(layers, 27, 7, { ground: 7, prop: 15, solid: true });
        setTile(layers, 28, 7, { ground: 7, prop: 10, solid: true });
        setTile(layers, 28, 6, { ground: 5, prop: 10, solid: true });

        for (const [lx, ly] of [
          [22, 18], [25, 18],
          [21, 15], [26, 15],
          [21, 11], [26, 11],
          [21, 8],  [26, 8],
          [21, 5],  [26, 5],
        ]) {
          setTile(layers, lx, ly, { prop: 12, solid: false });
        }
        for (const [wx, wy] of [[19, 9], [28, 9], [19, 12], [28, 12], [19, 16], [28, 16]]) {
          setTile(layers, wx, wy, { ground: 5, prop: 13, solid: false });
        }
      },
      zones: () => [],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(4), y: macroToPx(4), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(1), y: macroToPx(3), kind: 'timed_switch', targetId: 'timed_switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => [
        { id: 'banquet_home', type: 'banquet_table', x: 384, y: 68, behavior: 'static', state: 'idle' },
        { id: 'father_waiting', type: 'father', x: 384, y: 122, behavior: 'static' },

        vPatrol('echo_1_demand', 'guilt_echo', 0, 2, 3, 40, { minY: 396, maxY: 484, variant: 'demand', anim: 'demand_idle' }),
        hPatrol('echo_2_squander', 'guilt_echo', 2, 3, 4, 40, { minX: 432, maxX: 496, variant: 'squander', anim: 'squander_idle' }),
        vPatrol('echo_3_demand', 'guilt_echo', 3, 3, 4, 40, { minY: 548, maxY: 590, variant: 'demand', anim: 'demand_idle' }),
        vPatrol('echo_4_squander', 'guilt_echo', 2, 2, 3, 40, { minY: 328, maxY: 388, variant: 'squander', anim: 'squander_idle' }),

        { ...nodeStatic('shadow_1', 'accuser_shadow', 0, 3, 18, 0), behavior: 'stalk_shadow', speed: 44, tagIdx: 0 },
        { ...nodeStatic('shadow_2', 'accuser_shadow', 2, 4, -12, -16), behavior: 'stalk_shadow', speed: 44, tagIdx: 2 },
        { ...nodeStatic('shadow_3', 'accuser_shadow', 3, 4, 24, 0), behavior: 'stalk_shadow', speed: 44, tagIdx: 4 },
        hPatrol('shadow_4', 'accuser_shadow', 2, 3, 3, 44, { minX: 448, maxX: 500, tagIdx: 6 }),
        { ...nodeStatic('shadow_5', 'accuser_shadow', 2, 2, -18, 12), behavior: 'stalk_shadow', speed: 44, tagIdx: 7 },
        { ...nodeStatic('shadow_6', 'accuser_shadow', 1, 3, 56, 0), behavior: 'stalk_shadow', speed: 44, tagIdx: 1 },

        ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 0, 29),
        ...crumbleSpanAcrossHorizontalCorridor(layers, 'crumble_b', 28, 4),
        ambushTrap('ambush_1', 3, 3, -12, 8, 'accuser_shadow', -135, 0),
      ],
    },
  ];
}

// ============================================================================
// 5. Full 768x768 V4.1 Map Preview Renderer (Zones, Vision Cones, Drop Swirls & 11 Gimmicks!)
// ============================================================================

function loadPngSync(filePath) {
  return PNG.sync.read(fs.readFileSync(filePath));
}

function setRgbPixel(png, x, y, rgb, alpha = 1.0) {
  if (x < 0 || x >= png.width || y < 0 || y >= png.height) return;
  const idx = (y * png.width + x) * 4;
  if (alpha >= 1.0) {
    png.data[idx] = rgb[0];
    png.data[idx + 1] = rgb[1];
    png.data[idx + 2] = rgb[2];
    png.data[idx + 3] = 255;
  } else {
    png.data[idx] = Math.round(png.data[idx] * (1 - alpha) + rgb[0] * alpha);
    png.data[idx + 1] = Math.round(png.data[idx + 1] * (1 - alpha) + rgb[1] * alpha);
    png.data[idx + 2] = Math.round(png.data[idx + 2] * (1 - alpha) + rgb[2] * alpha);
    png.data[idx + 3] = 255;
  }
}

function fillRectRgb(png, x, y, w, h, rgb, alpha = 1.0) {
  for (let dy = 0; dy < h; dy += 1) {
    for (let dx = 0; dx < w; dx += 1) setRgbPixel(png, x + dx, y + dy, rgb, alpha);
  }
}

function blitSubPng(dst, src, sx, sy, sw, sh, dx, dy) {
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      const tx = dx + x;
      const ty = dy + y;
      if (tx < 0 || tx >= dst.width || ty < 0 || ty >= dst.height) continue;
      const sIdx = ((sy + y) * src.width + (sx + x)) * 4;
      if (src.data[sIdx + 3] === 0) continue;
      const dIdx = (ty * dst.width + tx) * 4;
      dst.data[dIdx] = src.data[sIdx];
      dst.data[dIdx + 1] = src.data[sIdx + 1];
      dst.data[dIdx + 2] = src.data[sIdx + 2];
      dst.data[dIdx + 3] = 255;
    }
  }
}

function drawCircleRingRgb(png, cx, cy, r, rgb, alpha = 0.55) {
  for (let y = Math.floor(cy - r - 2); y <= Math.ceil(cy + r + 2); y += 1) {
    for (let x = Math.floor(cx - r - 2); x <= Math.ceil(cx + r + 2); x += 1) {
      const d = Math.hypot(x - cx, y - cy);
      if (Math.abs(d - r) <= 1.2) {
        setRgbPixel(png, x, y, rgb, alpha);
      }
    }
  }
}

function drawVisionConeFan(png, ox, oy, dirAngleRad, rangePx = 92, halfAngleDeg = 28) {
  const halfRad = (halfAngleDeg * Math.PI) / 180;
  const innerRgb = RGB_MAP.get(C.GOLD_HI);
  const outerRgb = RGB_MAP.get(C.GOLD);
  const rimRgb = RGB_MAP.get(C.GOLD_SH);

  const minX = Math.max(0, Math.floor(ox - rangePx));
  const maxX = Math.min(png.width - 1, Math.ceil(ox + rangePx));
  const minY = Math.max(0, Math.floor(oy - rangePx));
  const maxY = Math.min(png.height - 1, Math.ceil(oy + rangePx));

  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const dx = x - ox;
      const dy = y - oy;
      const dist = Math.hypot(dx, dy);
      if (dist < 6 || dist > rangePx) continue;
      let diff = Math.atan2(dy, dx) - dirAngleRad;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > halfRad) continue;

      if (dist >= rangePx - 1.5 && (x + y) % 2 === 0) {
        setRgbPixel(png, x, y, rimRgb, 0.75);
      } else {
        setRgbPixel(png, x, y, dist < rangePx * 0.45 ? innerRgb : outerRgb, 0.24);
      }
    }
  }
}

function blitSubPngAlpha(dst, src, sx, sy, sw, sh, dx, dy, alpha = 1.0) {
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      const tx = dx + x;
      const ty = dy + y;
      if (tx < 0 || tx >= dst.width || ty < 0 || ty >= dst.height) continue;
      const sIdx = ((sy + y) * src.width + (sx + x)) * 4;
      if (src.data[sIdx + 3] === 0) continue;
      setRgbPixel(dst, tx, ty, [src.data[sIdx], src.data[sIdx + 1], src.data[sIdx + 2]], alpha);
    }
  }
}

function drawWhirlwindDropSwirl(png, cx, cy) {
  // ART_BIBLE.md v3.1 §4.2 #4: High-contrast 24x24px concentric sandstone spiral on 2x2 sunlit medallion!
  const mud = RGB_MAP.get(C.MUD);
  const bronze = RGB_MAP.get(C.BRONZE);
  const cream = RGB_MAP.get(C.CREAM);
  const hi = RGB_MAP.get(C.GOLD_HI);
  drawCircleRingRgb(png, cx, cy, 11, mud, 0.9);
  drawCircleRingRgb(png, cx, cy, 8, bronze, 0.88);
  for (let t = 0; t < 42; t += 1) {
    const u = t / 41;
    const ang = u * Math.PI * 3.4;
    const r = 1.2 + u * 9.5;
    const sx = Math.round(cx + Math.cos(ang) * r);
    const sy = Math.round(cy + Math.sin(ang) * r);
    setRgbPixel(png, sx, sy, u < 0.45 ? cream : hi, 0.95);
    setRgbPixel(png, sx + 1, sy + 1, bronze, 0.7);
  }
}

function drawRollingBarrelLaneCue(png, p) {
  const dotRgb = RGB_MAP.get(C.GOLD_SH);
  const hiRgb = RGB_MAP.get(C.GOLD_HI);
  const dx = p.endX - p.startX;
  const dy = p.endY - p.startY;
  const len = Math.hypot(dx, dy);
  if (len < 16) return;
  const ux = dx / len;
  const uy = dy / len;
  for (let d = 12; d <= len - 8; d += 12) {
    const px = Math.round(p.startX + ux * d);
    const py = Math.round(p.startY + uy * d);
    fillRectRgb(png, px - 1, py - 1, 3, 3, dotRgb, 0.72);
    if (d % 36 === 12) {
      setRgbPixel(png, px, py, hiRgb, 0.9);
      // Small directional chevron arrow
      const nx = -uy;
      const ny = ux;
      for (let k = 1; k <= 3; k += 1) {
        setRgbPixel(png, Math.round(px - ux * k + nx * k), Math.round(py - uy * k + ny * k), hiRgb, 0.85);
        setRgbPixel(png, Math.round(px - ux * k - nx * k), Math.round(py - uy * k - ny * k), hiRgb, 0.85);
      }
    }
  }
}

function drawTimedGateGauge(png, cx, topY) {
  // ART_BIBLE.md v3.1 §4.2 #2: 28x5 px pixel countdown bar 6px above timed_gate!
  const x0 = Math.round(cx - 14);
  const y0 = Math.round(topY - 6 - 5);
  fillRectRgb(png, x0, y0, 28, 5, RGB_MAP.get(C.INK), 1.0);
  fillRectRgb(png, x0 + 1, y0 + 1, 26, 3, RGB_MAP.get(C.ESPRESSO), 1.0);
  fillRectRgb(png, x0 + 1, y0 + 1, 20, 3, RGB_MAP.get(C.GOLD), 1.0);
  fillRectRgb(png, x0 + 1, y0 + 1, 20, 1, RGB_MAP.get(C.GOLD_HI), 1.0);
}

function renderMapPreview(map, tileSheetPng, manifest, spritePngs, fullGridTrace) {
  const out = new PNG({ width: MAP_W * 16, height: MAP_H * 16 });
  const { layers } = map;

  // 1) Base Ground + Interior Props
  for (let ty = 0; ty < MAP_H; ty += 1) {
    for (let tx = 0; tx < MAP_W; tx += 1) {
      const idx = ty * MAP_W + tx;
      const gId = layers.ground[idx];
      const pId = layers.props[idx];
      if (gId > 0) {
        blitSubPng(out, tileSheetPng, (gId % 8) * 16, Math.floor(gId / 8) * 16, 16, 16, tx * 16, ty * 16);
      }
      if (pId > 0) {
        blitSubPng(out, tileSheetPng, (pId % 8) * 16, Math.floor(pId / 8) * 16, 16, 16, tx * 16, ty * 16);
      }
    }
  }

  // 2) Seamless V3.1 Zones (`slippery_zone` cohesive glaze + 4-sided bevel & `current_stream` chevrons)!
  const puddlePng = spritePngs.slippery_puddle;
  const currentPng = spritePngs.current_tile;
  for (const z of map.zones || []) {
    const cols = Math.floor(z.width / 16);
    const rows = Math.floor(z.height / 16);
    if (z.kind === 'slippery_zone' && puddlePng) {
      const isMud = z.theme === 'mud';
      const glazeRgb = RGB_MAP.get(isMud ? C.MUD : C.WINE);
      const deepRgb = RGB_MAP.get(isMud ? C.BARK : C.MULBERRY);
      const bevelHi = RGB_MAP.get(isMud ? C.OCHRE : C.ROSE);
      const bevelSh = RGB_MAP.get(C.ESPRESSO);
      const sheenA = RGB_MAP.get(C.CREAM);
      const sheenB = RGB_MAP.get(isMud ? C.SAND : C.ROSE);

      // Continuous cohesive liquid glaze across the entire zone
      fillRectRgb(out, z.x, z.y, z.width, z.height, glazeRgb, 0.84);
      fillRectRgb(out, z.x + 2, z.y + 2, z.width - 4, z.height - 4, deepRgb, 0.25);

      // Soft organic surface ripple blend (no harsh 16x16 grid seams!)
      const srcRow = isMud ? 1 : 0;
      for (let ry = 0; ry < rows; ry += 1) {
        for (let rx = 0; rx < cols; rx += 1) {
          blitSubPngAlpha(out, puddlePng, ((rx + ry) % 2) * 16, srcRow * 16, 16, 16, z.x + rx * 16, z.y + ry * 16, 0.36);
        }
      }

      // Sparse diagonal specular sheen streaks across the continuous glaze
      for (let s = 12; s < z.width + z.height - 16; s += 26) {
        for (let k = 0; k < 9; k += 1) {
          const sx = z.x + s - k;
          const sy = z.y + 6 + ((s * 7) % Math.max(8, z.height - 14)) + Math.floor(k / 2);
          if (sx > z.x + 3 && sx < z.x + z.width - 4 && sy > z.y + 3 && sy < z.y + z.height - 4) {
            setRgbPixel(out, sx, sy, k < 3 ? sheenA : sheenB, 0.78);
          }
        }
      }

      // Full 4-sided 1px inset bevel (ART_BIBLE.md §4.2 #3)
      fillRectRgb(out, z.x, z.y, z.width, 1, bevelHi, 0.9);
      fillRectRgb(out, z.x, z.y, 1, z.height, bevelHi, 0.9);
      fillRectRgb(out, z.x, z.y + z.height - 1, z.width, 1, bevelSh, 0.9);
      fillRectRgb(out, z.x + z.width - 1, z.y, 1, z.height, bevelSh, 0.9);
    } else if (z.kind === 'current_stream' && currentPng) {
      const dirRow = z.dirY > 0 ? 0 : z.dirX < 0 ? 1 : z.dirX > 0 ? 2 : 3;
      for (let ry = 0; ry < rows; ry += 1) {
        for (let rx = 0; rx < cols; rx += 1) {
          blitSubPng(out, currentPng, 0, dirRow * 16, 16, 16, z.x + rx * 16, z.y + ry * 16);
        }
      }
    }
  }

  // 3) Bake Stage 3 `whirlwindDropZones` 24x24 concentric sandstone spiral markers onto the 2x2 sunlit medallions!
  for (const dz of map.whirlwindDropZones || []) {
    drawWhirlwindDropSwirl(out, dz.x, dz.y);
  }

  // 4) Exposed-Boundary 2px #1E1619 Wall Outlines + North Highlight Rim + South Drop Shadow
  const inkRgb = RGB_MAP.get(C.INK);
  const rimRgb = RGB_MAP.get(C.CREAM);
  const shadowRgb = RGB_MAP.get(C.ESPRESSO);
  const isWalkable = (tx, ty) => tx >= 0 && tx < MAP_W && ty >= 0 && ty < MAP_H && layers.collision[ty * MAP_W + tx] === 0;

  for (let ty = 0; ty < MAP_H; ty += 1) {
    for (let tx = 0; tx < MAP_W; tx += 1) {
      if (layers.collision[ty * MAP_W + tx] !== 1) continue;
      const px = tx * 16;
      const py = ty * 16;

      if (isWalkable(tx, ty - 1)) {
        fillRectRgb(out, px, py, 16, 2, inkRgb);
        fillRectRgb(out, px, py + 2, 16, 1, rimRgb, 0.65);
      }
      if (isWalkable(tx, ty + 1)) {
        fillRectRgb(out, px, py + 14, 16, 2, inkRgb);
        fillRectRgb(out, px, py + 16, 16, 3, shadowRgb, 0.45);
      }
      if (isWalkable(tx - 1, ty)) fillRectRgb(out, px, py, 2, 16, inkRgb);
      if (isWalkable(tx + 1, ty)) fillRectRgb(out, px + 14, py, 2, 16, inkRgb);

      if (!isWalkable(tx - 1, ty) && !isWalkable(tx, ty - 1) && isWalkable(tx - 1, ty - 1)) fillRectRgb(out, px, py, 2, 2, inkRgb);
      if (!isWalkable(tx + 1, ty) && !isWalkable(tx, ty - 1) && isWalkable(tx + 1, ty - 1)) fillRectRgb(out, px + 14, py, 2, 2, inkRgb);
      if (!isWalkable(tx - 1, ty) && !isWalkable(tx, ty + 1) && isWalkable(tx - 1, ty + 1)) fillRectRgb(out, px, py + 14, 2, 2, inkRgb);
      if (!isWalkable(tx + 1, ty) && !isWalkable(tx, ty + 1) && isWalkable(tx + 1, ty + 1)) fillRectRgb(out, px + 14, py + 14, 2, 2, inkRgb);
    }
  }

  // 5) Dotted Grid-BFS Shortest Path Line + Rolling Barrel Chute Direction Cues!
  for (let i = 0; i < fullGridTrace.length; i += 1) {
    const [cx, cy] = fullGridTrace[i];
    fillRectRgb(out, cx * 16 - 1, cy * 16 - 1, 3, 3, [168, 224, 232], 0.55);
  }
  for (const p of map.placements) {
    if (p.behavior === 'barrel_spawner') {
      drawRollingBarrelLaneCue(out, p);
    }
  }

  // 6) Vision Cones (92px, ±28°), Temptation Rings, Mirage 40px Rings & Guilt Echo Rings!
  const temptTypes = new Set(['wine_table', 'feast_cart', 'party_dancer', 'temptress', 'luxury_chest']);
  for (const p of map.placements) {
    if (p.hasVisionCone) {
      const angle = p.behavior === 'patrol_x' ? 0 : Math.PI / 2;
      drawVisionConeFan(out, p.x, p.y - 6, angle, p.visionRange || 92, p.visionHalfAngleDeg || 28);
    }
    if (temptTypes.has(p.type)) {
      drawCircleRingRgb(out, p.x, p.y - 2, 16, RGB_MAP.get(p.funnel ? C.GOLD : C.CRIMSON), 0.7);
    } else if (
      map.id === 'STAGE_3_2' &&
      (p.type === 'mirage_room' || p.type === 'mirage_food' || p.type === 'mirage_smile' || p.type === 'mirage_house')
    ) {
      drawCircleRingRgb(out, p.x, p.y, 40, RGB_MAP.get(C.CYAN), 0.5);
    } else if (p.type === 'carob_pod') {
      drawCircleRingRgb(out, p.x, p.y - 2, 10, RGB_MAP.get(C.SPROUT), 0.85);
    } else if (p.type === 'guilt_echo') {
      drawCircleRingRgb(out, p.x, p.y - 4, 18, RGB_MAP.get(C.VIOLET), 0.65);
      drawCircleRingRgb(out, p.x, p.y - 4, 16, RGB_MAP.get(C.CRIMSON), 0.55);
    }
  }

  drawCircleRingRgb(out, map.goal.x, map.goal.y, map.goal.radius, RGB_MAP.get(C.GOLD_HI), 0.85);

  // 7) Y-Sorted Placements + `timed_gate` 28x5 Overhead Pixel Countdown Gauge!
  const groundProps = [];
  const standingList = [];

  for (const p of map.placements) {
    const previewOffsetX = p.spawnDelaySec && p.x === map.spawn.x && p.y === map.spawn.y ? -18 : 0;
    const previewOffsetY = p.spawnDelaySec && p.x === map.spawn.x && p.y === map.spawn.y ? -6 : 0;

    let row = 0;
    let col = 0;
    if (p.state === 'wave') { row = 4; col = 1; }
    else if (p.type === 'hay_shelter') { row = p.variant === 'hay' ? 1 : 0; col = 0; }
    else if (p.type === 'rolling_barrel') { row = p.variant === 'boulder' ? 1 : 0; col = 0; }
    else if (p.type === 'sand_whirlwind') { row = 0; col = 1; }
    else if (p.type === 'guilt_echo') { row = p.variant === 'squander' ? 1 : 0; col = 0; }

    const item = {
      type: p.type,
      x: p.x + previewOffsetX,
      y: p.y + previewOffsetY,
      row,
      col,
    };

    if (p.type === 'crumble_tile' || p.type === 'switch_plate' || p.type === 'timed_switch') {
      groundProps.push(item);
    } else {
      standingList.push(item);
    }
  }

  standingList.push({
    type: map.id.startsWith('STAGE_1') ? 'prodigal_rich' : 'prodigal_ragged',
    x: map.spawn.x,
    y: map.spawn.y,
    row: 0,
    col: 0,
  });

  standingList.sort((a, b) => a.y - b.y);

  for (const item of [...groundProps, ...standingList]) {
    const meta = manifest.sprites[item.type];
    const spPng = spritePngs[item.type];
    if (!meta || !spPng) continue;
    const srcRow = Math.min(item.row || 0, meta.rows - 1);
    const srcCol = Math.min(item.col || 0, meta.columns - 1);
    const topY = Math.round(item.y - meta.anchor.y);
    blitSubPng(
      out,
      spPng,
      srcCol * meta.frameWidth,
      srcRow * meta.frameHeight,
      meta.frameWidth,
      meta.frameHeight,
      Math.round(item.x - meta.anchor.x),
      topY
    );
    if (item.type === 'timed_gate') {
      drawTimedGateGauge(out, item.x, topY);
    }
  }

  return out;
}

// ============================================================================
// 7. Main Execution & Aggregate 8-Stage Mathematical Proof Report
// ============================================================================

function main() {
  const blueprints = buildAll8Blueprints();

  const tileSheets = {};
  for (const bp of blueprints) {
    const sheet = buildSubStageTileset(SUB_STAGE_THEMES[bp.id]);
    sheet.saveTileFile(stageFileStem(bp.id));
    tileSheets[bp.id] = sheet;
  }
  tileSheets.STAGE_1_1.saveTileFile('stage1');
  tileSheets.STAGE_2_1.saveTileFile('stage2');
  tileSheets.STAGE_3_1.saveTileFile('stage3');
  tileSheets.STAGE_4_2.saveTileFile('stage4');

  fs.mkdirSync(OUT_MAPS, { recursive: true });
  fs.mkdirSync(OUT_PREVIEW, { recursive: true });

  const manifest = JSON.parse(
    fs.readFileSync(path.join(SPRITES_DIR, 'sprites-manifest.json'), 'utf8')
  );
  const spritePngs = {};
  for (const key of Object.keys(manifest.sprites)) {
    spritePngs[key] = loadPngSync(path.join(SPRITES_DIR, `${key}.png`));
  }

  const aggCounts = { UP: 0, DOWN: 0, LEFT: 0, RIGHT: 0 };
  let aggTotalPx = 0;

  for (const bp of blueprints) {
    const { map, gateMetaList, timedGateMetaList } = buildMapFromBlueprint(bp);
    const {
      counts, totalPx, share, fullGridTrace,
      cp1Ratio, cp2Ratio, cp2ToGoalPx, carobLoopVerified,
    } = verifyAndAnnotateMapBfs(map, gateMetaList, timedGateMetaList);

    aggCounts.UP += counts.UP;
    aggCounts.DOWN += counts.DOWN;
    aggCounts.LEFT += counts.LEFT;
    aggCounts.RIGHT += counts.RIGHT;
    aggTotalPx += totalPx;

    const baseName = stageFileStem(bp.id);
    fs.writeFileSync(
      path.join(OUT_MAPS, `${baseName}.json`),
      `${JSON.stringify(map, null, 2)}\n`,
      'utf8'
    );

    const previewPng = renderMapPreview(map, tileSheets[bp.id].toPNG(), manifest, spritePngs, fullGridTrace);
    fs.writeFileSync(
      path.join(OUT_PREVIEW, `${baseName}-map-preview.png`),
      PNG.sync.write(previewPng)
    );

    const extraTag = carobLoopVerified
      ? ` | carobLoopVerified=true | cp1=${(cp1Ratio * 100).toFixed(1)}% cp2=${(cp2Ratio * 100).toFixed(1)}% cp2ToGoal=${cp2ToGoalPx}px`
      : '';
    console.log(
      `[OK] ${map.id}: ${totalPx} px | UP ${(share.UP * 100).toFixed(1)}% | DOWN ${(share.DOWN * 100).toFixed(1)}% | LEFT ${(share.LEFT * 100).toFixed(1)}% | RIGHT ${(share.RIGHT * 100).toFixed(1)}% | zero gate-bypass${extraTag}`
    );
  }

  for (const [legacy, sub] of [['stage1', 'stage1_1'], ['stage2', 'stage2_1'], ['stage3', 'stage3_1'], ['stage4', 'stage4_1']]) {
    fs.copyFileSync(path.join(OUT_MAPS, `${sub}.json`), path.join(OUT_MAPS, `${legacy}.json`));
  }

  const aggShare = assertAggregateMapMetrics(aggCounts, aggTotalPx);

  console.log(
    `[TOTAL 8 STAGES] ${aggTotalPx} px (>= 9,600px) | UP ${(aggShare.UP * 100).toFixed(1)}% | DOWN ${(aggShare.DOWN * 100).toFixed(1)}% | LEFT ${(aggShare.LEFT * 100).toFixed(1)}% | RIGHT ${(aggShare.RIGHT * 100).toFixed(1)}%`
  );
}

main();
