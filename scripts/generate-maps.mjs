// scripts/generate-maps.mjs
// V3.2 Procedural 8-Tileset, 8 Loop-Safe 48x48 2D Map JSON, 12-Gimmick Layout & Mathematical Proof Generator
// Pure Node.js ESM using pngjs — strictly adheres to docs/ART_BIBLE.md v3.1, docs/MASTER_PLAN.md v3.1 & docs/NARRATIVE_SCRIPT.md v3.1.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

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

// Authoritative V3.1 35 Entity Hitboxes (MASTER_PLAN.md v3.1 §2.3 & ART_BIBLE.md v3.1 §3.1 byte-identical)
const V3_HITBOXES = Object.freeze({
  temptress:        { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  false_friend:     { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  party_dancer:     { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  wine_table:       { offsetX: -13, offsetY: -12, width: 26, height: 14 },
  feast_cart:       { offsetX: -13, offsetY: -12, width: 26, height: 14 },
  luxury_chest:     { offsetX: -9,  offsetY: -12, width: 18, height: 14 },
  throne:           { offsetX: -18, offsetY: -22, width: 36, height: 24 },
  pig:              { offsetX: -8,  offsetY: -10, width: 16, height: 10 },
  creditor:         { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  pursuer_creditor: { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  carob_pod:        { offsetX: -7,  offsetY: -10, width: 14, height: 12 },
  cactus:           { offsetX: -7,  offsetY: -10, width: 14, height: 12 },
  dust_devil:       { offsetX: -8,  offsetY: -10, width: 16, height: 12 },
  mirage_house:     { offsetX: -18, offsetY: -24, width: 36, height: 28 },
  mirage_room:      { offsetX: -18, offsetY: -24, width: 36, height: 28 },
  mirage_food:      { offsetX: -18, offsetY: -24, width: 36, height: 28 },
  mirage_smile:     { offsetX: -18, offsetY: -24, width: 36, height: 28 },
  accuser_shadow:   { offsetX: -7,  offsetY: -9,  width: 14, height: 11 },
  father:           { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  elder_brother:    { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  banquet_table:    { offsetX: -20, offsetY: -16, width: 40, height: 18 },
  switch_plate:     { offsetX: -8,  offsetY: -8, width: 16, height: 12 },
  gate_door:        { offsetX: -16, offsetY: -14, width: 32, height: 16 },
  crumble_tile:     { offsetX: -7,  offsetY: -7,  width: 14, height: 14 },
  trap_ambush:      { offsetX: -8,  offsetY: -8,  width: 16, height: 16 },
  timed_switch:     { offsetX: -8,  offsetY: -8,  width: 16, height: 12 },
  timed_gate:       { offsetX: -16, offsetY: -14, width: 32, height: 16 },
  slippery_puddle:  { offsetX: -8,  offsetY: -8,  width: 16, height: 16 },
  current_tile:     { offsetX: -8,  offsetY: -8,  width: 16, height: 16 },
  bouncer_guard:    { offsetX: -6,  offsetY: -8,  width: 12, height: 10 },
  hay_shelter:      { offsetX: -14, offsetY: -12, width: 28, height: 16 },
  rolling_barrel:   { offsetX: -9,  offsetY: -9,  width: 18, height: 14 },
  sand_whirlwind:   { offsetX: -10, offsetY: -10, width: 20, height: 16 },
  guilt_echo:       { offsetX: -8,  offsetY: -9,  width: 16, height: 12 },
  memory_lantern:   { offsetX: -10, offsetY: -10, width: 20, height: 14 },
});

function getAABB(x, y, hb) {
  return {
    left: x + hb.offsetX,
    right: x + hb.offsetX + hb.width,
    top: y + hb.offsetY,
    bottom: y + hb.offsetY + hb.height,
  };
}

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

const MAP_W = 48;
const MAP_H = 48;
const MACRO_COORDS = [6, 15, 24, 33, 42]; // Centerlines: 4-tile (64px) corridors [c-2 .. c+1], 5-tile (80px) solid islands!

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

  const xa = Math.min(xA, xB) - 2;
  const xb = Math.max(xA, xB) + 1;
  const ya = Math.min(yA, yB) - 2;
  const yb = Math.max(yA, yB) + 1;

  for (let ty = ya; ty <= yb; ty += 1) {
    for (let tx = xa; tx <= xb; tx += 1) {
      const isHoriz = yA === yB;
      const isCenterRoad = isHoriz
        ? (ty === yA - 1 || ty === yA)
        : (tx === xA - 1 || tx === xA);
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
 * for `rolling_barrel`, `hay_shelter`, or roadside `memory_lantern` shrines!
 */
function carveDeepSafetyAlcove(layers, gx, gy, orient, side = 1, offsetTiles = 0, floorId = 5) {
  const cx = macroToTile(gx);
  const cy = macroToTile(gy);
  if (orient === 'V') {
    const midY = cy + offsetTiles;
    const ax0 = side < 0 ? cx - 4 : cx + 2;
    const ax1 = side < 0 ? cx - 3 : cx + 3; // 2 tiles = 32px deep!
    carveRect(layers, ax0, midY - 1, ax1, midY + 1, () => floorId, true);
    return {
      x: ((ax0 + ax1 + 1) * 16) / 2,
      y: (midY + 0.5) * 16,
    };
  }
  const midX = cx + offsetTiles;
  const ay0 = side < 0 ? cy - 4 : cy + 2;
  const ay1 = side < 0 ? cy - 3 : cy + 3; // 2 tiles = 32px deep!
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
    const ty = side < 0 ? cy - 3 : cy + 2;
    carveRect(layers, cx - 1, Math.min(cy - 2, ty), cx + 1, Math.max(cy + 1, ty), (_x, y) => (y === cy - 1 || y === cy ? 3 : 1), true);
    return { x: cx * 16, y: side < 0 ? (cy - 2) * 16 - 2 : (cy + 2) * 16 + 2 };
  }
  const tx = side < 0 ? cx - 3 : cx + 2;
  carveRect(layers, Math.min(cx - 2, tx), cy - 1, Math.max(cx + 1, tx), cy + 1, (x) => (x === cx - 1 || x === cx ? 3 : 1), true);
  return { x: side < 0 ? (cx - 2) * 16 - 2 : (cx + 2) * 16 + 2, y: cy * 16 };
}

/**
 * Places a continuous wall-hugging strip of `count` (3–4) `cactus` pinball bumpers inside a shallow
 * 1-tile canyon perimeter shelf so Stage 3 corridors stay >= 36px wide in the center while wind drift
 * genuinely bounces players off prickly canyon walls!
 */
function placeWallCactusStrip(layers, idPrefix, gx, gy, orient, side = 1, offsetTiles = 0, count = 3) {
  const cx = macroToTile(gx) + (orient === 'H' ? offsetTiles : 0);
  const cy = macroToTile(gy) + (orient === 'V' ? offsetTiles : 0);
  const halfSpan = Math.ceil((count * 1.15) / 2);
  const list = [];

  if (orient === 'V') {
    const tx = side < 0 ? cx - 3 : cx + 2;
    carveRect(
      layers,
      Math.min(cx - 2, tx),
      cy - halfSpan,
      Math.max(cx + 1, tx),
      cy + halfSpan,
      (x) => (x === cx - 1 || x === cx ? 3 : 1),
      true
    );
    const px = side < 0 ? (cx - 2) * 16 - 4 : (cx + 2) * 16 + 4;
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

  const ty = side < 0 ? cy - 3 : cy + 2;
  carveRect(
    layers,
    cx - halfSpan,
    Math.min(cy - 2, ty),
    cx + halfSpan,
    Math.max(cy + 1, ty),
    (_x, y) => (y === cy - 1 || y === cy ? 3 : 1),
    true
  );
  const py = side < 0 ? (cy - 2) * 16 - 2 : (cy + 2) * 16 + 4;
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

function installNorthSouthGateChoke(layers, gFrom, gTo, gateId, gateType = 'gate_door') {
  if (gFrom[0] !== gTo[0]) {
    throw new Error(`${gateType} ${gateId} must sit on a vertical N-S corridor segment!`);
  }
  const cx = macroToTile(gFrom[0]);
  const gateRow = Math.round((macroToTile(gFrom[1]) + macroToTile(gTo[1])) / 2);

  for (let dy = -1; dy <= 1; dy += 1) {
    setTile(layers, cx - 3, gateRow + dy, { prop: 8, solid: true });
    setTile(layers, cx + 2, gateRow + dy, { prop: 8, solid: true });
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
    ...(gateType === 'timed_gate' ? { openSec: 7.5 } : {}),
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
      for (let dx = -3; dx <= 2; dx += 1) {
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
    const gateEnt = installNorthSouthGateChoke(layers, tgSpec.seg[0], tgSpec.seg[1], tgSpec.gateId, 'timed_gate');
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
      openSec: 7.5,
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

  for (const p of bp.placements(layers, { spawn, midCheckpoint, midCheckpoint2, goal })) {
    placements.push(p);
  }

  // Re-enforce all permanent & timed gate chokes AFTER `bp.placements` so no side pocket/strip can ever nibble a gate pillar!
  for (const gSpec of bp.gates || []) {
    installNorthSouthGateChoke(layers, gSpec.seg[0], gSpec.seg[1], gSpec.gateId, 'gate_door');
  }
  for (const tgSpec of bp.timedGates || []) {
    installNorthSouthGateChoke(layers, tgSpec.seg[0], tgSpec.seg[1], tgSpec.gateId, 'timed_gate');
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
    // 1. STAGE_1_1: 제1-1장: 먼 나라의 연회 골목
    //    Gimmicks: slippery_zone (wine), bouncer_guard (vision_cone) + hay_shelter (curtain),
    //              rolling_barrel (cask + >=32px safety alcoves), switch_plate->gate_door,
    //              crumble_tile span bridge, trap_ambush, leech_chase, temptations!
    // ========================================================================
    {
      id: 'STAGE_1_1',
      title: '제1-1장: 먼 나라의 연회 골목',
      architectural: true,
      spine: [
        [3, 4], [2, 4], [1, 4], [0, 4],
        [0, 3], [0, 2], [0, 1], [0, 0],
        [1, 0], [2, 0], [3, 0], [4, 0],
        [4, 1], [4, 2], [4, 3],
        [3, 3], [2, 3], [1, 3],
        [1, 2], [1, 1],
        [2, 1], [3, 1],
        [3, 2], [2, 2],
      ],
      spurs: [{ from: [4, 3], to: [4, 4] }],
      gates: [
        { switchId: 'switch_1', switchNode: [4, 4], gateId: 'gate_1', seg: [[1, 3], [1, 2]] },
      ],
      cp1Node: [3, 0],
      cp2Node: [1, 3],
      zones: () => [
        // Spilled banquet wine carpets (Wall-Stop slippery_zone, >=56px clear of spawn/cp1/cp2!)
        makeZone('slip_wine_1', 'slippery_zone', 'wine', 4, 40, 8, 4),
        makeZone('slip_wine_2', 'slippery_zone', 'wine', 19, 4, 8, 4),
      ],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(4), y: macroToPx(4), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => {
        const w1 = carveSideHazardBay(layers, 2, 4, 'H', 1);
        const c1 = carveSideHazardBay(layers, 3, 1, 'H', -1);
        const c2 = carveSideHazardBay(layers, 3, 2, 'V', 1);
        // Deep >=32px curtain stealth alcoves alongside bouncer_guard patrol lanes!
        const curtainA = carveDeepSafetyAlcove(layers, 0, 2, 'V', -1, 0, 5);
        const curtainB = carveDeepSafetyAlcove(layers, 2, 3, 'H', 1, 4, 5);

        return [
          { id: 'wine_1', type: 'wine_table', x: w1.x, y: w1.y, behavior: 'static' },
          { ...nodeStatic('friend_1', 'false_friend', 1, 4, 0, -4), behavior: 'leech_chase', speed: 62 },

          // Vision-cone Bouncer Guard #1 + Royal Crimson Drapery Shelter #1!
          vPatrol('guard_1', 'bouncer_guard', 0, 1, 3, 46, { hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28 }),
          { id: 'shelter_curtain_1', type: 'hay_shelter', variant: 'curtain', state: 'curtain_idle', x: curtainA.x, y: curtainA.y, behavior: 'static' },

          ambushTrap('ambush_1', 0, 0, -8, 8, 'feast_cart', 135, 0),
          hPatrol('temptress_1', 'temptress', 1, 2, 0, 48, { minX: 224, maxX: 400 }),

          // Narrowed 32px Rolling Oak Wine Cask chute down East corridor (4,0 -> 4,3) + two >=32px safety alcoves!
          createBarrelRun(layers, { id: 'barrel_cask_1', variant: 'cask', orient: 'V', gx: 4, gy: 1, minG: 0, maxG: 3, alcoveSide: 1, padStartPx: 48, padEndPx: 48 }),
          { ...nodeStatic('friend_2', 'false_friend', 4, 3, -10, -4), behavior: 'leech_chase', speed: 62 },

          // Vision-cone Bouncer Guard #2 + Royal Crimson Drapery Shelter #2 (>=56px clear of cp2 at 240,528)!
          hPatrol('guard_2', 'bouncer_guard', 2, 3, 3, 48, { minX: 336, maxX: 544, hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28 }),
          { id: 'shelter_curtain_2', type: 'hay_shelter', variant: 'curtain', state: 'curtain_idle', x: curtainB.x, y: curtainB.y, behavior: 'static' },

          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 1, 19),
          hPatrol('dancer_1', 'party_dancer', 1, 2, 1, 52),
          { id: 'chest_1', type: 'luxury_chest', x: c1.x, y: c1.y, behavior: 'static', state: 'closed' },
          { id: 'chest_2', type: 'luxury_chest', x: c2.x, y: c2.y, behavior: 'static', state: 'closed' },
        ];
      },
    },

    // ========================================================================
    // 2. STAGE_1_2: 제1-2장: 황금 왕좌의 대신전
    //    Gimmicks: timed_switch + timed_gate (7.5s, 208px sprint!), switch_plate->gate_door,
    //              slippery_zone (wine), bouncer_guard + hay_shelter (curtain), rolling_barrel (cask),
    //              crumble_tile, trap_ambush, leech_chase, Golden Throne Climax!
    // ========================================================================
    {
      id: 'STAGE_1_2',
      title: '제1-2장: 황금 왕좌의 대신전',
      architectural: true,
      spine: [
        [1, 0], [0, 0],
        [0, 1], [0, 2], [0, 3], [0, 4],
        [1, 4], [2, 4], [3, 4], [4, 4],
        [4, 3], [4, 2], [4, 1], [4, 0],
        [3, 0], [3, 1], [3, 2], [3, 3],
        [2, 3], [1, 3],
        [1, 2], [1, 1],
        [2, 1], [2, 0],
      ],
      spurs: [{ from: [3, 2], to: [2, 2] }],
      gates: [
        { switchId: 'switch_1', switchNode: [2, 2], gateId: 'gate_1', seg: [[1, 3], [1, 2]] },
      ],
      timedGates: [
        // 7.5s Timed Gate on final royal approach [2,1] -> [2,0] (x=384, y=168), switch at [1,1] (x=240, y=240 -> 161px sprint!)
        { switchId: 'timed_switch_1', switchNode: [1, 1], gateId: 'timed_gate_1', seg: [[2, 1], [2, 0]] },
      ],
      cp1Node: [2, 4],
      cp2Node: [1, 2],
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
        makeZone('slip_wine_1', 'slippery_zone', 'wine', 4, 10, 4, 6),
        makeZone('slip_wine_2', 'slippery_zone', 'wine', 28, 40, 9, 4),
      ],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(2), y: macroToPx(2), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(1), y: macroToPx(1), kind: 'timed_switch', targetId: 'timed_switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => {
        const w1 = carveSideHazardBay(layers, 1, 4, 'H', 1);
        const c1 = carveSideHazardBay(layers, 4, 0, 'H', -1);
        const curtainA = carveDeepSafetyAlcove(layers, 4, 2, 'V', 1, 0, 5);
        const curtainB = carveDeepSafetyAlcove(layers, 2, 3, 'H', 1, 0, 5);

        return [
          { id: 'throne_1', type: 'throne', x: 384, y: 76, behavior: 'static', state: 'idle' },
          vPatrol('dancer_1', 'party_dancer', 0, 0, 1, 50, { minY: 112, maxY: 224 }),
          // Narrowed 32px Rolling Wine Cask chute down West Colonnade + >=32px safety alcoves!
          createBarrelRun(layers, { id: 'barrel_cask_1', variant: 'cask', orient: 'V', gx: 0, gy: 2, minG: 2, maxG: 4, alcoveSide: -1, padStartPx: 0, padEndPx: 48 }),
          { id: 'wine_1', type: 'wine_table', x: w1.x, y: w1.y, behavior: 'static' },
          hPatrol('cart_1', 'feast_cart', 0, 1, 4, 58, { minX: 112, maxX: 304, state: 'roll' }),
          ambushTrap('ambush_1', 4, 4, -8, -4, 'feast_cart', 0, -135),

          // Vision-cone Bouncer Guard #1 + Curtain Drapery #1!
          vPatrol('guard_1', 'bouncer_guard', 4, 1, 3, 48, { hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28 }),
          { id: 'shelter_curtain_1', type: 'hay_shelter', variant: 'curtain', state: 'curtain_idle', x: curtainA.x, y: curtainA.y, behavior: 'static' },

          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 4, 10),
          { id: 'chest_1', type: 'luxury_chest', x: c1.x, y: c1.y, behavior: 'static', state: 'closed' },
          vPatrol('temptress_1', 'temptress', 3, 1, 2, 50),

          // Vision-cone Bouncer Guard #2 + Curtain Drapery #2!
          hPatrol('guard_2', 'bouncer_guard', 1, 3, 3, 48, { hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28 }),
          { id: 'shelter_curtain_2', type: 'hay_shelter', variant: 'curtain', state: 'curtain_idle', x: curtainB.x, y: curtainB.y, behavior: 'static' },

          { ...nodeStatic('friend_1', 'false_friend', 2, 1, -18, 0), behavior: 'leech_chase', speed: 62 },
        ];
      },
    },

    // ========================================================================
    // 3. STAGE_2_1: 제2-1장: 진흙탕 돼지우리
    //    REMAKE: 100% Zero Dead-End `carobLoopVerified` Double-Ladder Loops,
    //            55 px/s Pursuer Creditor, slippery_zone (mud), current_stream (mud),
    //            Torch Creditor (vision_cone) + hay_shelter (hay), pig launch!
    // ========================================================================
    {
      id: 'STAGE_2_1',
      title: '제2-1장: 진흙탕 돼지우리',
      spine: [
        [3, 1], [2, 1], [1, 1],
        [1, 2], [1, 3], [1, 4], [0, 4],
        [0, 3], [0, 2], [0, 1], [0, 0],
        [1, 0], [2, 0], [3, 0], [4, 0],
        [4, 1], [4, 2], [4, 3], [4, 4],
        [3, 4], [2, 4],
        [2, 3], [2, 2],
      ],
      // Extra cross-rungs turning BOTH Pre-Gate and Post-Gate into 100% 2-Way Open Island Ladders!
      loopEdges: [
        [[0, 2], [1, 2]],
        [[1, 1], [1, 0]],
        [[3, 1], [3, 0]],
        [[2, 2], [4, 2]],
        [[2, 3], [4, 3]],
        [[3, 2], [3, 4]],
      ],
      gates: [
        { switchId: 'switch_1', switchNode: [0, 4], gateId: 'gate_1', seg: [[4, 0], [4, 1]] },
      ],
      cp1Node: [0, 4],
      cp1OffsetTiles: [4, 0],
      cp2Node: [1, 0],
      zones: () => [
        makeZone('slip_mud_1', 'slippery_zone', 'mud', 4, 28, 4, 8),
        makeZone('stream_mud_1', 'current_stream', 'mud', 20, 4, 9, 4, { dirX: -1, dirY: 0, speed: 44 }),
        makeZone('stream_mud_2', 'current_stream', 'mud', 40, 20, 4, 8, { dirX: 0, dirY: 1, speed: 44 }),
      ],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(0), y: macroToPx(4), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers, { spawn }) => {
        const hayA = carveDeepSafetyAlcove(layers, 0, 1, 'V', -1, 4, 5);
        const hayB = carveDeepSafetyAlcove(layers, 3, 4, 'H', 1, 0, 5);

        return [
          // Fair 55 px/s Pursuer Creditor with 2.5s spawn grace!
          { id: 'pursuer_1', type: 'pursuer_creditor', x: spawn.x, y: spawn.y, behavior: 'pursuer_chase', speed: 55, spawnDelaySec: 2.5 },

          // 8 Carob Pods — placed on exact tile centers `(tx*16+8, ty*16+8)` on 2-Way Open Island Loops!
          nodeStatic('carob_1', 'carob_pod', 0, 4, -8, -24),
          nodeStatic('carob_2', 'carob_pod', 0, 3, -8, -8),
          nodeStatic('carob_3', 'carob_pod', 0, 2, -8, -8),
          nodeStatic('carob_4', 'carob_pod', 0, 1, -8, -8),
          nodeStatic('carob_5', 'carob_pod', 1, 0, -24, -8),
          nodeStatic('carob_6', 'carob_pod', 4, 3, 8, -8),
          nodeStatic('carob_7', 'carob_pod', 4, 4, 8, -8),
          nodeStatic('carob_8', 'carob_pod', 2, 4, -8, 8),

          // Torch-bearing Creditors (`vision_cone`) + Golden Haystack Shelters (`hay`)!
          vPatrol('creditor_1', 'creditor', 0, 1, 2, 46, { minY: 228, maxY: 396, hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28 }),
          { id: 'shelter_hay_1', type: 'hay_shelter', variant: 'hay', state: 'hay_idle', x: hayA.x, y: hayA.y, behavior: 'static' },

          hPatrol('creditor_2', 'creditor', 2, 4, 4, 48, { hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28 }),
          { id: 'shelter_hay_2', type: 'hay_shelter', variant: 'hay', state: 'hay_idle', x: hayB.x, y: hayB.y, behavior: 'static' },

          // Charging Mud Pigs + Crumble Span Bridge + Dry-Ground Haystack Pig Ambushes!
          vPatrol('pig_1', 'pig', 1, 2, 3, 54, { minY: 372, maxY: 540 }),
          hPatrol('pig_2', 'pig', 2, 3, 0, 56, { minX: 336, maxX: 536 }),
          hPatrol('pig_3', 'pig', 3, 4, 2, 56, { minX: 496, maxX: 672 }),
          vPatrol('pig_4', 'pig', 3, 2, 4, 54),
          hPatrol('pig_5', 'pig', 2, 4, 3, 56),

          ...crumbleSpanAcrossHorizontalCorridor(layers, 'crumble_a', 37, 0),
          ambushTrap('ambush_1', 1, 3, 8, 8, 'pig', 0, -135),
          ambushTrap('ambush_2', 4, 3, -8, -28, 'pig', -135, 0),
        ];
      },
    },

    // ========================================================================
    // 4. STAGE_2_2: 제2-2장: 굶주림의 메마른 언덕
    //    REMAKE: 100% `carobLoopVerified`, cp1 ~32%, cp2 ~60%, cp2ToGoal >= 280px,
    //            timed_switch + timed_gate (7.5s), slippery_zone + current_stream,
    //            Torch Creditor + hay_shelter (hay), Feathered Waving Father Mirage!
    // ========================================================================
    {
      id: 'STAGE_2_2',
      title: '제2-2장: 굶주림의 메마른 언덕',
      spine: [
        [2, 2], [3, 2], [3, 1], [3, 0], [4, 0],
        [4, 1], [4, 2], [4, 3], [4, 4],
        [3, 4], [2, 4], [1, 4],
        [1, 3], [0, 3], [0, 2], [0, 1], [1, 1], [2, 1], [2, 0],
      ],
      // 2-Way Open Island Ladders in BOTH Pre-Gate Sector 1 and Post-Gate Sector 2!
      loopEdges: [
        [[3, 2], [4, 2]],
        [[2, 2], [2, 4]],
        [[3, 2], [3, 4]],
        [[0, 2], [1, 2]],
        [[1, 2], [1, 3]],
        [[1, 2], [1, 1]],
        [[0, 1], [0, 0]],
        [[0, 0], [1, 0]],
        [[1, 0], [1, 1]],
      ],
      gates: [
        { switchId: 'switch_1', switchNode: [4, 0], gateId: 'gate_1', seg: [[1, 4], [1, 3]] },
      ],
      timedGates: [
        // 7.5s Timed Famine Sluice Gate on [2,1] -> [2,0], switch at [1,0] (~340px = 4.0s sprint!)
        { switchId: 'timed_switch_1', switchNode: [1, 0], gateId: 'timed_gate_1', seg: [[2, 1], [2, 0]] },
      ],
      cp1Node: [4, 2],
      cp2Node: [2, 4],
      skipDefaultGoalPad: true,
      goalOverride: { x: 384, y: 120, radius: 36 },
      customCarve: (layers) => {
        carveRect(layers, 20, 3, 27, 8, (_tx, ty) => (ty <= 6 ? 7 : 5));
        for (const [sx, sy, p] of [
          [22, 9, 13], [23, 9, 0], [24, 9, 0], [25, 9, 13],
          [22, 10, 0], [23, 10, 13], [24, 10, 0],
        ]) {
          if (layers.collision[sy * MAP_W + sx] === 0) {
            setTile(layers, sx, sy, { ground: 5, prop: p, solid: false });
          }
        }
      },
      zones: () => [
        makeZone('slip_mud_1', 'slippery_zone', 'mud', 40, 29, 4, 7),
        makeZone('stream_mud_1', 'current_stream', 'mud', 29, 40, 9, 4, { dirX: 1, dirY: 0, speed: 44 }),
        makeZone('stream_mud_2', 'current_stream', 'mud', 13, 17, 4, 7, { dirX: 0, dirY: -1, speed: 44 }),
      ],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: macroToPx(4), y: macroToPx(0), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(1), y: macroToPx(0), kind: 'timed_switch', targetId: 'timed_switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers, { spawn }) => {
        const hayA = carveDeepSafetyAlcove(layers, 3, 1, 'V', -1, 0, 5);
        const hayB = carveDeepSafetyAlcove(layers, 0, 2, 'V', -1, 4, 5);

        return [
          { id: 'mirage_home_climax', type: 'mirage_house', x: 384, y: 74, behavior: 'static', state: 'intact' },
          { id: 'mirage_father_wave', type: 'father', x: 384, y: 98, behavior: 'static', state: 'wave', anim: 'wave' },
          { id: 'pursuer_1', type: 'pursuer_creditor', x: spawn.x, y: spawn.y, behavior: 'pursuer_chase', speed: 55, spawnDelaySec: 2.5 },

          // 8 Carob Pods — placed on exact tile centers `(tx*16+8, ty*16+8)` on 2-Way Open Island Loops (>216px from bridges)!
          nodeStatic('carob_1', 'carob_pod', 4, 0, -24, 8),
          nodeStatic('carob_2', 'carob_pod', 4, 1, 8, -8),
          nodeStatic('carob_3', 'carob_pod', 4, 2, 8, 24),
          nodeStatic('carob_4', 'carob_pod', 4, 3, 8, -8),
          nodeStatic('carob_5', 'carob_pod', 4, 4, 8, -8),
          nodeStatic('carob_6', 'carob_pod', 4, 2, -8, -72),
          nodeStatic('carob_7', 'carob_pod', 0, 3, -8, -8),
          nodeStatic('carob_8', 'carob_pod', 0, 2, -8, 40),

          // Torch Creditors (`vision_cone`) + Haystack Shelters (`hay`)!
          vPatrol('creditor_1', 'creditor', 3, 0, 2, 46, { hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28 }),
          { id: 'shelter_hay_1', type: 'hay_shelter', variant: 'hay', state: 'hay_idle', x: hayA.x, y: hayA.y, behavior: 'static' },

          vPatrol('creditor_2', 'creditor', 0, 1, 3, 48, { hasVisionCone: true, visionRange: 92, visionHalfAngleDeg: 28 }),
          { id: 'shelter_hay_2', type: 'hay_shelter', variant: 'hay', state: 'hay_idle', x: hayB.x, y: hayB.y, behavior: 'static' },

          vPatrol('pig_1', 'pig', 4, 3, 4, 56, { minY: 468, maxY: 660 }),
          hPatrol('pig_2', 'pig', 3, 4, 4, 56, { minX: 468, maxX: 660 }),
          hPatrol('pig_3', 'pig', 0, 1, 2, 56),
          hPatrol('pig_4', 'pig', 0, 1, 0, 56),

          ...crumbleSpanAcrossHorizontalCorridor(layers, 'crumble_a', 18, 4),
          ambushTrap('ambush_1', 3, 3, -8, 0, 'pig', -135, 0),
          ambushTrap('ambush_2', 0, 3, 8, -4, 'pig', 0, -135),
        ];
      },
    },

    // ========================================================================
    // 5. STAGE_3_1: 제3-1장: 모래폭풍과 가시벽 협곡
    //    REMAKE: ZERO `trap_ambush`! >=24 Perimeter Wall-`cactus` Pinball Bumper Strips,
    //            3 `sand_whirlwind`s + 4 Baked `whirlwindDropZones`, Narrowed 32px `rolling_barrel`
    //            Boulder Chute + Dry Sandstone Safety Alcoves, `current_stream` (sand)!
    // ========================================================================
    {
      id: 'STAGE_3_1',
      title: '제3-1장: 모래폭풍과 가시벽 협곡',
      spine: [
        [0, 0], [0, 1], [0, 2],
        [1, 2], [1, 1], [1, 0],
        [2, 0], [2, 1], [2, 2], [2, 3],
        [3, 3], [3, 2], [3, 1], [3, 0],
        [4, 0], [4, 1], [4, 2], [4, 3], [4, 4],
        [3, 4], [2, 4], [1, 4],
        [1, 3], [0, 3],
      ],
      spurs: [{ from: [1, 4], to: [0, 4] }],
      gates: [
        { switchId: 'switch_1', switchNode: [0, 4], gateId: 'gate_1', seg: [[1, 4], [1, 3]] },
      ],
      cp1Node: [2, 0],
      cp2Node: [4, 4],
      customCarve: (layers) => {
        carveWindbreakPocket(layers, { orient: 'V', gx: 0, gy: 1, offsetTiles: -1, side: -1 });
        carveWindbreakPocket(layers, { orient: 'V', gx: 1, gy: 1, offsetTiles: 1, side: 1 });
        carveWindbreakPocket(layers, { orient: 'V', gx: 2, gy: 1, offsetTiles: 2, side: -1 });
        carveWindbreakPocket(layers, { orient: 'V', gx: 4, gy: 2, offsetTiles: 0, side: -1 });
        carveWindbreakPocket(layers, { orient: 'H', gx: 2, gy: 4, offsetTiles: 2, side: 1 });
      },
      zones: () => [
        makeZone('stream_sand_1', 'current_stream', 'sand', 22, 18, 4, 8, { dirX: 0, dirY: -1, speed: 44 }),
        makeZone('stream_sand_2', 'current_stream', 'sand', 24, 40, 11, 4, { dirX: 1, dirY: 0, speed: 44 }),
      ],
      whirlwindDropZones: () => [
        // 3 unlocked-sector safe drop zones (> 180px apart, baked 2x2 sunlit sandstone medallions!) + 1 post-gate pad
        { id: 'drop_3_1_a', x: macroToPx(0), y: macroToPx(1), sectorGateId: null },
        { id: 'drop_3_1_b', x: macroToPx(1), y: macroToPx(0), sectorGateId: null },
        { id: 'drop_3_1_c', x: macroToPx(3), y: macroToPx(3), sectorGateId: null },
        { id: 'drop_3_1_d', x: macroToPx(1), y: macroToPx(3), sectorGateId: 'gate_1' },
      ],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(0), y: macroToPx(4), kind: 'switch', targetId: 'switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => [
        // 24 Perimeter Wall-Cactus Pinball Bumpers (8 strips x 3 cacti hugging canyon walls, >=56px clear of spawn/cp/dropZones!)
        ...placeWallCactusStrip(layers, 'cactus_w1', 0, 2, 'V', -1, -1, 3),
        ...placeWallCactusStrip(layers, 'cactus_w2', 0, 2, 'H', 1, 4, 3),
        ...placeWallCactusStrip(layers, 'cactus_w3', 1, 1, 'V', -1, -2, 3),
        ...placeWallCactusStrip(layers, 'cactus_w4', 2, 2, 'V', 1, -2, 3),
        ...placeWallCactusStrip(layers, 'cactus_w5', 2, 3, 'H', 1, 3, 3),
        ...placeWallCactusStrip(layers, 'cactus_w6', 3, 0, 'H', -1, 4, 3),
        ...placeWallCactusStrip(layers, 'cactus_w7', 4, 1, 'V', 1, 2, 3),
        ...placeWallCactusStrip(layers, 'cactus_w8', 2, 4, 'H', -1, -2, 3),

        // Narrowed 32px Rolling Sandstone Boulder chute down Col 3 + >=32px dry sandstone safety alcoves!
        createBarrelRun(layers, {
          id: 'barrel_boulder_1', variant: 'boulder', orient: 'V', gx: 3, gy: 1,
          minG: 0, maxG: 3, alcoveSide: 1, alcoveFloorId: 7, dryPebble: true, padStartPx: 48, padEndPx: 64,
        }),

        // 3 Gradual Sand Whirlwinds (ZERO trap_ambush in Stage 3; >=56px clear of spawn/cp1/cp2!)
        vPatrol('whirlwind_1', 'sand_whirlwind', 2, 1, 2, 38, { minY: 176, maxY: 416, state: 'active' }),
        vPatrol('whirlwind_2', 'sand_whirlwind', 4, 1, 3, 38, { minY: 228, maxY: 540, state: 'active' }),
        hPatrol('whirlwind_3', 'sand_whirlwind', 1, 3, 4, 38, { minX: 228, maxX: 560, state: 'active' }),

        ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 2, 29),
        ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_b', 4, 10),
      ],
    },

    // ========================================================================
    // 6. STAGE_3_2: 제3-2장: 신기루 사막과 회개의 마루
    //    REMAKE: ZERO `trap_ambush`! `timed_switch + timed_gate` (7.5s), 4 Off-Axis Oasis Mirages,
    //            >=24 Perimeter Wall-`cactus` Bumpers, 3 `sand_whirlwind`s + 4 Baked `whirlwindDropZones`,
    //            Narrowed 32px `rolling_barrel` Boulder Chute + Dry Alcoves, Repentance Ridge!
    // ========================================================================
    {
      id: 'STAGE_3_2',
      title: '제3-2장: 신기루 사막과 회개의 마루',
      spine: [
        [1, 0], [0, 0],
        [0, 1], [1, 1],
        [1, 2], [0, 2],
        [0, 3], [1, 3],
        [1, 4], [2, 4], [3, 4], [4, 4],
        [4, 3], [4, 2], [4, 1], [4, 0],
        [3, 0], [3, 1], [3, 2], [3, 3],
        [2, 3], [2, 2], [2, 1], [2, 0],
      ],
      spurs: [{ from: [1, 4], to: [0, 4] }],
      gates: [
        { switchId: 'switch_1', switchNode: [0, 4], gateId: 'gate_1', seg: [[4, 3], [4, 2]] },
      ],
      timedGates: [
        // 7.5s Timed Sandstone Gate on [2,2] -> [2,1] (x=384, y=312), timed_switch at [2,3] (x=384, y=528 -> 216px straight N sprint!)
        { switchId: 'timed_switch_1', switchNode: [2, 3], gateId: 'timed_gate_1', seg: [[2, 2], [2, 1]] },
      ],
      cp1Node: [1, 3],
      cp2Node: [3, 3],
      skipDefaultGoalPad: true,
      goalOverride: { x: 384, y: 96, radius: 36 },
      customCarve: (layers) => {
        // 4 Deep Side Oasis Alcoves (>80px off-axis so all 4 mirages are 100% dodgeable; SOLE users of oasisWave tile 5!)
        carveRect(layers, 1, 26, 9, 31, (tx) => (tx <= 4 ? 5 : (tx === 6 || tx === 7 ? 3 : 1)), true);
        carveRect(layers, 27, 38, 32, 46, (_tx, ty) => (ty >= 43 ? 5 : (ty === 40 || ty === 41 ? 3 : 1)), true);
        carveRect(layers, 38, 8, 46, 13, (tx) => (tx >= 43 ? 5 : (tx === 40 || tx === 41 ? 3 : 1)), true);
        carveRect(layers, 29, 17, 37, 22, (tx) => (tx >= 34 ? 5 : (tx === 31 || tx === 32 ? 3 : 1)), true);

        carveWindbreakPocket(layers, { orient: 'V', gx: 0, gy: 0, offsetTiles: 4, side: -1 });
        carveWindbreakPocket(layers, { orient: 'H', gx: 1, gy: 4, offsetTiles: 4, side: 1 });
        carveWindbreakPocket(layers, { orient: 'H', gx: 3, gy: 3, offsetTiles: -4, side: 1 });

        // Warm Sunlit Judean Sandstone Repentance Ridge at (2,0)
        carveRect(layers, 20, 3, 27, 9, () => 7);
        setTile(layers, 20, 9, { prop: 14, solid: true });
        setTile(layers, 27, 9, { prop: 15, solid: true });
        for (const [lx, ly] of [[21, 4], [26, 4], [22, 7], [25, 7], [23, 5], [24, 5]]) {
          setTile(layers, lx, ly, { ground: 7, prop: 12, solid: false });
        }
      },
      zones: () => [
        makeZone('stream_sand_1', 'current_stream', 'sand', 18, 40, 8, 4, { dirX: -1, dirY: 0, speed: 44 }),
        makeZone('stream_sand_2', 'current_stream', 'sand', 40, 32, 4, 6, { dirX: 0, dirY: 1, speed: 44 }),
      ],
      whirlwindDropZones: () => [
        { id: 'drop_3_2_a', x: macroToPx(0), y: macroToPx(0), sectorGateId: null },
        { id: 'drop_3_2_b', x: macroToPx(0), y: macroToPx(3), sectorGateId: null },
        { id: 'drop_3_2_c', x: macroToPx(4), y: macroToPx(4), sectorGateId: null },
        { id: 'drop_3_2_d', x: macroToPx(3), y: macroToPx(0), sectorGateId: 'gate_1' },
      ],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(0), y: macroToPx(4), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(2), y: macroToPx(3), kind: 'timed_switch', targetId: 'timed_switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => [
        // All 4 Nostalgia Mirages in off-axis oasis alcoves (>80px bypass clearance!)
        { id: 'mirage_1_room', type: 'mirage_room', x: 42, y: 456, behavior: 'static', state: 'intact' },
        { id: 'mirage_2_food', type: 'mirage_food', x: 480, y: 722, behavior: 'static', state: 'intact' },
        { id: 'mirage_3_smile', type: 'mirage_smile', x: 714, y: 176, behavior: 'static', state: 'intact' },
        { id: 'mirage_4_house', type: 'mirage_house', x: 574, y: 320, behavior: 'static', state: 'intact' },

        // 24 Perimeter Wall-Cactus Pinball Bumpers (8 strips x 3 cacti hugging canyon walls, >=56px clear of spawn/cp/dropZones!)
        ...placeWallCactusStrip(layers, 'cactus_w1', 0, 0, 'H', -1, 4, 3),
        ...placeWallCactusStrip(layers, 'cactus_w2', 0, 1, 'H', 1, 4, 3),
        ...placeWallCactusStrip(layers, 'cactus_w3', 1, 1, 'V', 1, 4, 3),
        ...placeWallCactusStrip(layers, 'cactus_w4', 0, 2, 'H', -1, 4, 3),
        ...placeWallCactusStrip(layers, 'cactus_w5', 3, 4, 'H', -1, 2, 3),
        ...placeWallCactusStrip(layers, 'cactus_w6', 4, 3, 'V', 1, 2, 3),
        ...placeWallCactusStrip(layers, 'cactus_w7', 4, 0, 'H', -1, -4, 3),
        ...placeWallCactusStrip(layers, 'cactus_w8', 2, 2, 'V', -1, 1, 3),

        // Narrowed 32px Rolling Sandstone Boulder chute + >=32px dry sandstone safety alcove!
        createBarrelRun(layers, {
          id: 'barrel_boulder_1', variant: 'boulder', orient: 'V', gx: 4, gy: 1,
          minG: 0, maxG: 2, alcoveSide: -1, alcoveFloorId: 7, dryPebble: true, padStartPx: 48, padEndPx: 48,
        }),

        // 3 Sand Whirlwinds (ZERO trap_ambush in Stage 3; >=56px clear of spawn/cp1/cp2!)
        hPatrol('whirlwind_1', 'sand_whirlwind', 0, 1, 1, 38, { state: 'active' }),
        hPatrol('whirlwind_2', 'sand_whirlwind', 1, 3, 4, 38, { minX: 256, maxX: 544, state: 'active' }),
        vPatrol('whirlwind_3', 'sand_whirlwind', 3, 0, 2, 38, { minY: 112, maxY: 416, state: 'active' }),

        ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 1, 37),
        ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_b', 2, 11),
      ],
    },

    // ========================================================================
    // 7. STAGE_4_1: 제4-1장: 죄책감의 어두운 골짜기
    //    Gimmicks: guilt_burden + 4 `guilt_echo` (demand & squander) + 4 `memory_lantern` shrines,
    //              `timed_switch + timed_gate` (7.5s), `switch_plate -> gate_door`,
    //              8 `accuser_shadow` (tagIdx 0..7), `trap_ambush`, `crumble_tile`!
    // ========================================================================
    {
      id: 'STAGE_4_1',
      title: '제4-1장: 죄책감의 어두운 골짜기',
      spine: [
        [2, 2], [3, 2], [3, 3], [3, 4],
        [4, 4], [4, 3], [4, 2], [4, 1],
        [3, 1], [3, 0], [2, 0],
        [2, 1], [1, 1], [1, 2], [1, 3],
        [2, 3], [2, 4], [1, 4], [0, 4],
        [0, 3], [0, 2], [0, 1], [0, 0], [1, 0],
      ],
      spurs: [{ from: [3, 0], to: [4, 0] }],
      gates: [
        { switchId: 'switch_1', switchNode: [4, 0], gateId: 'gate_1', seg: [[1, 2], [1, 3]] },
      ],
      timedGates: [
        // 7.5s Timed Ravine Gate on [0,2] -> [0,1] (x=96, y=312), timed_switch at [0,3] (x=96, y=528 -> 216px straight N sprint!)
        { switchId: 'timed_switch_1', switchNode: [0, 3], gateId: 'timed_gate_1', seg: [[0, 2], [0, 1]] },
      ],
      cp1Node: [4, 2],
      cp2Node: [2, 4],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(4), y: macroToPx(0), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(0), y: macroToPx(3), kind: 'timed_switch', targetId: 'timed_switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => {
        // 4 Warm Roadside Memory Lantern Sanctuary Alcoves (-50 guilt & 104px shadow repel!)
        const lan1 = carveDeepSafetyAlcove(layers, 3, 3, 'V', -1, -3, 7);
        const lan2 = carveDeepSafetyAlcove(layers, 2, 0, 'H', -1, 0, 7);
        const lan3 = carveDeepSafetyAlcove(layers, 1, 4, 'H', 1, 0, 7);
        const lan4 = carveDeepSafetyAlcove(layers, 0, 1, 'V', -1, -3, 7);

        return [
          { id: 'lantern_1', type: 'memory_lantern', x: lan1.x, y: lan1.y, behavior: 'static', state: 'unlit' },
          { id: 'lantern_2', type: 'memory_lantern', x: lan2.x, y: lan2.y, behavior: 'static', state: 'unlit' },
          { id: 'lantern_3', type: 'memory_lantern', x: lan3.x, y: lan3.y, behavior: 'static', state: 'unlit' },
          { id: 'lantern_4', type: 'memory_lantern', x: lan4.x, y: lan4.y, behavior: 'static', state: 'unlit' },

          // 4 Dual-Sin Guilt Echo Mirror Phantoms (`demand` inheritance pouch & `squander` goblet/coins; >=56px clear of cp1/cp2!)
          vPatrol('echo_1_demand', 'guilt_echo', 4, 3, 4, 44, { minY: 464, maxY: 660, variant: 'demand', anim: 'demand_idle' }),
          hPatrol('echo_2_squander', 'guilt_echo', 2, 3, 0, 44, { variant: 'squander', anim: 'squander_idle' }),
          hPatrol('echo_3_demand', 'guilt_echo', 1, 2, 3, 44, { variant: 'demand', anim: 'demand_idle' }),
          vPatrol('echo_4_squander', 'guilt_echo', 0, 0, 1, 44, { variant: 'squander', anim: 'squander_idle' }),

          // 8 Accuser Shadows (tagIdx 0..7; >=56px clear of spawn/cp1/cp2!)
          vPatrol('shadow_1', 'accuser_shadow', 3, 3, 4, 52, { minY: 464, maxY: 672, tagIdx: 0 }),
          { ...nodeStatic('shadow_2', 'accuser_shadow', 4, 1, -8, 0), behavior: 'stalk_shadow', speed: 56, tagIdx: 1 },
          { ...nodeStatic('shadow_3', 'accuser_shadow', 3, 1, -8, 0), behavior: 'stalk_shadow', speed: 56, tagIdx: 2 },
          hPatrol('shadow_4', 'accuser_shadow', 1, 2, 1, 56, { tagIdx: 3 }),
          vPatrol('shadow_5', 'accuser_shadow', 1, 2, 2, 54, { minY: 344, maxY: 428, tagIdx: 4 }),
          { ...nodeStatic('shadow_6', 'accuser_shadow', 2, 3, 8, -4), behavior: 'stalk_shadow', speed: 56, tagIdx: 5 },
          hPatrol('shadow_7', 'accuser_shadow', 0, 1, 4, 56, { minX: 88, maxX: 304, tagIdx: 6 }),
          hPatrol('shadow_8', 'accuser_shadow', 0, 1, 0, 56, { tagIdx: 7 }),

          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 4, 19),
          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_b', 1, 19),
          ambushTrap('ambush_1', 4, 4, -8, -4, 'accuser_shadow', 0, -135),
          ambushTrap('ambush_2', 1, 3, 6, 4, 'accuser_shadow', 135, 0),
        ];
      },
    },

    // ========================================================================
    // 8. STAGE_4_2: 제4-2장: 집 앞의 어둠과 은혜의 빛길
    //    Gimmicks: 4 `guilt_echo` (demand & squander) + 4 `memory_lantern` shrines,
    //              8 `accuser_shadow` (tagIdx 0..7), `switch_plate -> gate_door`, `trap_ambush`, `crumble_tile`,
    //              Grand 96-Shadow Courtyard + Flush Limestone Gate Piers + 56px `GRACE_PATH_CLEAVE`!
    // ========================================================================
    {
      id: 'STAGE_4_2',
      title: '제4-2장: 집 앞의 어둠과 은혜의 빛길',
      spine: [
        [3, 0], [4, 0],
        [4, 1], [3, 1],
        [3, 2], [4, 2],
        [4, 3], [3, 3],
        [3, 4], [2, 4], [1, 4], [0, 4],
        [0, 3], [0, 2], [0, 1], [0, 0],
        [1, 0], [1, 1], [1, 2], [1, 3],
        [2, 3], [2, 2], [2, 1],
      ],
      spurs: [{ from: [3, 4], to: [4, 4] }],
      gates: [
        { switchId: 'switch_1', switchNode: [4, 4], gateId: 'gate_1', seg: [[0, 3], [0, 2]] },
      ],
      cp1Node: [2, 4],
      cp2Node: [1, 2],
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

        // Paired warm olive-draped limestone gate piers (19..20, 7) and (27..28, 7) framing the 96px threshold!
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
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: macroToPx(4), y: macroToPx(4), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => {
        const lan1 = carveDeepSafetyAlcove(layers, 4, 0, 'V', 1, 4, 7);
        const lan2 = carveDeepSafetyAlcove(layers, 1, 4, 'H', 1, 0, 7);
        const lan3 = carveDeepSafetyAlcove(layers, 0, 1, 'V', -1, 0, 7);
        const lan4 = carveDeepSafetyAlcove(layers, 1, 3, 'H', 1, 3, 7);

        return [
          { id: 'banquet_home', type: 'banquet_table', x: 384, y: 68, behavior: 'static', state: 'idle' },
          { id: 'father_waiting', type: 'father', x: 384, y: 122, behavior: 'static' },

          // 4 Roadside Memory Lantern Shrines guiding the Prodigal home!
          { id: 'lantern_1', type: 'memory_lantern', x: lan1.x, y: lan1.y, behavior: 'static', state: 'unlit' },
          { id: 'lantern_2', type: 'memory_lantern', x: lan2.x, y: lan2.y, behavior: 'static', state: 'unlit' },
          { id: 'lantern_3', type: 'memory_lantern', x: lan3.x, y: lan3.y, behavior: 'static', state: 'unlit' },
          { id: 'lantern_4', type: 'memory_lantern', x: lan4.x, y: lan4.y, behavior: 'static', state: 'unlit' },

          // 4 Dual-Sin Guilt Echo Mirror Phantoms (`demand` & `squander`; >=56px clear of cp1/cp2!)
          hPatrol('echo_1_demand', 'guilt_echo', 3, 4, 1, 44, { variant: 'demand', anim: 'demand_idle' }),
          hPatrol('echo_2_squander', 'guilt_echo', 3, 3, 4, 44, { minX: 464, maxX: 544, variant: 'squander', anim: 'squander_idle' }),
          vPatrol('echo_3_demand', 'guilt_echo', 0, 0, 1, 44, { variant: 'demand', anim: 'demand_idle' }),
          vPatrol('echo_4_squander', 'guilt_echo', 2, 2, 3, 44, { minY: 400, maxY: 540, variant: 'squander', anim: 'squander_idle' }),

          // 8 Accuser Shadows (tagIdx 0..7; >=56px clear of spawn/cp1/cp2!)
          hPatrol('shadow_1', 'accuser_shadow', 3, 4, 3, 54, { tagIdx: 0 }),
          { ...nodeStatic('shadow_2', 'accuser_shadow', 3, 2, -8, 0), behavior: 'stalk_shadow', speed: 56, tagIdx: 1 },
          { ...nodeStatic('shadow_3', 'accuser_shadow', 4, 3, -8, 0), behavior: 'stalk_shadow', speed: 56, tagIdx: 2 },
          hPatrol('shadow_4', 'accuser_shadow', 0, 1, 4, 56, { minX: 88, maxX: 304, tagIdx: 3 }),
          hPatrol('shadow_5', 'accuser_shadow', 0, 1, 0, 56, { tagIdx: 4 }),
          vPatrol('shadow_6', 'accuser_shadow', 1, 3, 3, 58, { minY: 464, maxY: 540, tagIdx: 5 }),
          { ...nodeStatic('shadow_7', 'accuser_shadow', 2, 3, 8, -6), behavior: 'stalk_shadow', speed: 56, tagIdx: 6 },
          { ...nodeStatic('shadow_8', 'accuser_shadow', 1, 3, -8, -4), behavior: 'stalk_shadow', speed: 56, tagIdx: 7 },

          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 0, 20),
          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_b', 1, 10),
          ambushTrap('ambush_1', 4, 2, -6, 0, 'accuser_shadow', -135, 0),
          ambushTrap('ambush_2', 1, 1, 0, 6, 'accuser_shadow', 0, 135),
        ];
      },
    },
  ];
}

// ============================================================================
// 5. Mathematical Proof Engine (Grid-BFS, Zero Gate-Bypass, Stage 2 3-Tile Blockade
//    Carob Loop Proof, Stage 2-2 Checkpoint Spacing, Stage 3 Zero Ambush & Mirage Dodge!)
// ============================================================================

function runTileGridBfs(collisionGrid, startPt, goalPt, extraBlockedTiles = [], useSingleTile = false) {
  const blocked = [...collisionGrid];
  for (const [bx, by] of extraBlockedTiles) {
    if (bx >= 0 && bx < MAP_W && by >= 0 && by < MAP_H) {
      blocked[by * MAP_W + bx] = 1;
    }
  }

  if (useSingleTile) {
    const canOccupy1x1 = (tx, ty) => tx >= 0 && tx < MAP_W && ty >= 0 && ty < MAP_H && blocked[ty * MAP_W + tx] === 0;
    const sx = Math.floor(startPt.x / 16);
    const sy = Math.floor(startPt.y / 16);
    const gx = Math.floor(goalPt.x / 16);
    const gy = Math.floor(goalPt.y / 16);
    if (!canOccupy1x1(sx, sy) || !canOccupy1x1(gx, gy)) return null;

    const prev = new Int32Array(MAP_W * MAP_H).fill(-1);
    const visited = new Uint8Array(MAP_W * MAP_H);
    const startIdx = sy * MAP_W + sx;
    const goalIdx = gy * MAP_W + gx;
    const queue = [startIdx];
    visited[startIdx] = 1;
    const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      if (cur === goalIdx) break;
      const cx = cur % MAP_W;
      const cy = Math.floor(cur / MAP_W);
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        const nIdx = ny * MAP_W + nx;
        if (nx >= 0 && nx < MAP_W && ny >= 0 && ny < MAP_H && !visited[nIdx] && canOccupy1x1(nx, ny)) {
          visited[nIdx] = 1;
          prev[nIdx] = cur;
          queue.push(nIdx);
        }
      }
    }
    if (!visited[goalIdx]) return null;
    const path = [];
    let cur = goalIdx;
    while (cur !== -1) {
      path.push([cur % MAP_W, Math.floor(cur / MAP_W)]);
      cur = prev[cur];
    }
    path.reverse();
    return path;
  }

  const canOccupy2x2 = (tx, ty) => {
    if (tx < 0 || tx + 1 >= MAP_W || ty < 0 || ty + 1 >= MAP_H) return false;
    return (
      blocked[ty * MAP_W + tx] === 0 &&
      blocked[ty * MAP_W + (tx + 1)] === 0 &&
      blocked[(ty + 1) * MAP_W + tx] === 0 &&
      blocked[(ty + 1) * MAP_W + (tx + 1)] === 0
    );
  };

  // Snap to nearest valid 2x2 anchor within 1 tile if entity sits in a side bay
  const find2x2Anchor = (pt) => {
    const bx = Math.floor(pt.x / 16) - 1;
    const by = Math.floor(pt.y / 16) - 1;
    for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]]) {
      if (canOccupy2x2(bx + ox, by + oy)) return [bx + ox, by + oy];
    }
    return null;
  };

  const sAnchor = find2x2Anchor(startPt);
  const gAnchor = find2x2Anchor(goalPt);
  if (!sAnchor || !gAnchor) return null;

  const [sx, sy] = sAnchor;
  const [gx, gy] = gAnchor;

  const prev = new Int32Array(MAP_W * MAP_H).fill(-1);
  const visited = new Uint8Array(MAP_W * MAP_H);
  const startIdx = sy * MAP_W + sx;
  const goalIdx = gy * MAP_W + gx;

  const queue = [startIdx];
  visited[startIdx] = 1;
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === goalIdx) break;
    const cx = cur % MAP_W;
    const cy = Math.floor(cur / MAP_W);
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      const nIdx = ny * MAP_W + nx;
      if (!visited[nIdx] && canOccupy2x2(nx, ny)) {
        visited[nIdx] = 1;
        prev[nIdx] = cur;
        queue.push(nIdx);
      }
    }
  }

  if (!visited[goalIdx]) return null;

  const path = [];
  let cur = goalIdx;
  while (cur !== -1) {
    path.push([(cur % MAP_W) + 1, Math.floor(cur / MAP_W) + 1]);
    cur = prev[cur];
  }
  path.reverse();
  return path;
}

function distPointToRect(px, py, rx, ry, rw, rh) {
  const dx = Math.max(rx - px, 0, px - (rx + rw));
  const dy = Math.max(ry - py, 0, py - (ry + rh));
  return Math.hypot(dx, dy);
}

/**
 * Enforces >= 56px Sanctuary Clearance around `spawn`, `midCheckpoint`, and `midCheckpoint2`
 * against all hazard/patrol bounding segments, `crumble_tile`s, `trap_ambush`es, and `zones[]`!
 */
function assertSpawnAndCheckpointSanctuary(map) {
  const safeTypes = new Set([
    'switch_plate', 'timed_switch', 'gate_door', 'timed_gate',
    'hay_shelter', 'memory_lantern', 'carob_pod', 'throne',
    'father', 'elder_brother', 'banquet_table',
    'mirage_house', 'mirage_room', 'mirage_food', 'mirage_smile',
  ]);
  const sanctuaries = [
    { label: 'spawn', pt: map.spawn },
    { label: 'midCheckpoint', pt: map.midCheckpoint },
    { label: 'midCheckpoint2', pt: map.midCheckpoint2 },
  ];

  for (const { label, pt } of sanctuaries) {
    for (const z of map.zones || []) {
      const dz = distPointToRect(pt.x, pt.y, z.x, z.y, z.width, z.height);
      if (dz < 56) {
        throw new Error(`${map.id}: ${label} (${pt.x},${pt.y}) is ${dz.toFixed(1)}px (< 56px) from zone ${z.id}!`);
      }
    }
    for (const p of map.placements) {
      if (safeTypes.has(p.type)) continue;
      if (p.type === 'pursuer_creditor' && p.spawnDelaySec >= 2.0) continue;

      let d;
      if (p.behavior === 'patrol_x') {
        d = distPointToRect(pt.x, pt.y, p.minX, p.y, p.maxX - p.minX, 0);
      } else if (p.behavior === 'patrol_y') {
        d = distPointToRect(pt.x, pt.y, p.x, p.minY, 0, p.maxY - p.minY);
      } else if (p.behavior === 'barrel_spawner') {
        const bx0 = Math.min(p.startX, p.endX);
        const by0 = Math.min(p.startY, p.endY);
        d = distPointToRect(pt.x, pt.y, bx0, by0, Math.abs(p.endX - p.startX), Math.abs(p.endY - p.startY));
      } else {
        d = Math.hypot(pt.x - p.x, pt.y - p.y);
      }

      if (d < 56) {
        throw new Error(`${map.id}: ${label} (${pt.x},${pt.y}) is ${d.toFixed(1)}px (< 56px) from hazard ${p.id} (${p.type})!`);
      }
    }
  }
}

function assertEntityAndZoneIntegrity(map) {
  // Stage 3 strictly forbids `trap_ambush` & requires >= 22 perimeter `cactus` bumpers!
  if (map.id.startsWith('STAGE_3')) {
    const illegalAmbush = map.placements.find((p) => p.type === 'trap_ambush');
    if (illegalAmbush) {
      throw new Error(`${map.id}: trap_ambush (${illegalAmbush.id}) is strictly forbidden in Stage 3!`);
    }
    const cacti = map.placements.filter((p) => p.type === 'cactus');
    if (cacti.length < 22) {
      throw new Error(`${map.id}: requires >= 22 perimeter cactus bumpers, found ${cacti.length}!`);
    }
    if (!map.whirlwindDropZones || map.whirlwindDropZones.length < 3) {
      throw new Error(`${map.id}: requires >= 3 whirlwindDropZones!`);
    }
    for (const dz of map.whirlwindDropZones) {
      const tx = Math.floor(dz.x / 16);
      const ty = Math.floor(dz.y / 16);
      if (map.layers.collision[ty * MAP_W + tx] === 1) {
        throw new Error(`${map.id}: whirlwindDropZone ${dz.id} sits on a solid tile!`);
      }
      for (const c of cacti) {
        const dc = Math.hypot(dz.x - c.x, dz.y - c.y);
        if (dc < 56) {
          throw new Error(`${map.id}: whirlwindDropZone ${dz.id} is ${dc.toFixed(1)}px (< 56px) from ${c.id}!`);
        }
      }
    }
  }

  // Zero `trap_ambush` or `hay_shelter` overlapping `zones[]` (`slippery_zone` / `current_stream`)!
  for (const p of map.placements) {
    if (p.type !== 'trap_ambush' && p.type !== 'hay_shelter') continue;
    for (const z of map.zones || []) {
      const dz = distPointToRect(p.x, p.y, z.x, z.y, z.width, z.height);
      if (dz < 12) {
        throw new Error(`${map.id}: ${p.id} (${p.type}) overlaps zone ${z.id}!`);
      }
    }
  }

  // Verify every zone rectangle sits 100% on walkable `collision === 0` tiles!
  for (const z of map.zones || []) {
    const tx0 = Math.floor(z.x / 16);
    const tx1 = Math.floor((z.x + z.width - 1) / 16);
    const ty0 = Math.floor(z.y / 16);
    const ty1 = Math.floor((z.y + z.height - 1) / 16);
    for (let ty = ty0; ty <= ty1; ty += 1) {
      for (let tx = tx0; tx <= tx1; tx += 1) {
        if (map.layers.collision[ty * MAP_W + tx] === 1) {
          throw new Error(`${map.id}: zone ${z.id} overlaps solid tile (${tx}, ${ty})!`);
        }
      }
    }
  }

  // Verify zero overlap between crumble_tile and gate_door / timed_gate rows!
  const gates = map.placements.filter((p) => p.type === 'gate_door' || p.type === 'timed_gate');
  for (const cr of map.placements.filter((p) => p.type === 'crumble_tile')) {
    for (const g of gates) {
      if (Math.abs(cr.x - g.x) <= 32 && Math.abs(cr.y - (g.y - 8)) <= 16) {
        throw new Error(`${map.id}: crumble_tile ${cr.id} overlaps gate ${g.id}!`);
      }
    }
  }

  // Verify every placement & patrol/barrel trajectory sits 100% on `collision === 0` tiles!
  for (const p of map.placements) {
    const hb = V3_HITBOXES[p.type];
    if (!hb) throw new Error(`${map.id}: unknown placement type ${p.type}`);

    const checkAt = (x, y, label) => {
      const box = getAABB(x, y, hb);
      const tx0 = Math.max(0, Math.floor(box.left / 16));
      const tx1 = Math.min(MAP_W - 1, Math.floor((box.right - 0.001) / 16));
      const ty0 = Math.max(0, Math.floor(box.top / 16));
      const ty1 = Math.min(MAP_H - 1, Math.floor((box.bottom - 0.001) / 16));
      for (let ty = ty0; ty <= ty1; ty += 1) {
        for (let tx = tx0; tx <= tx1; tx += 1) {
          if (map.layers.collision[ty * MAP_W + tx] === 1) {
            throw new Error(`${map.id}: ${label} overlaps solid collision tile (${tx}, ${ty})`);
          }
        }
      }
    };

    if (p.type === 'gate_door' || p.type === 'timed_gate') {
      checkAt(p.x, p.y, `${p.id} (${p.type})`);
    } else if (p.behavior === 'patrol_x') {
      for (let x = p.minX; x <= p.maxX; x += 4) checkAt(x, p.y, `${p.id} (x=${x})`);
      checkAt(p.maxX, p.y, `${p.id} (maxX)`);
    } else if (p.behavior === 'patrol_y') {
      for (let y = p.minY; y <= p.maxY; y += 4) checkAt(p.x, y, `${p.id} (y=${y})`);
      checkAt(p.x, p.maxY, `${p.id} (maxY)`);
    } else if (p.behavior === 'barrel_spawner') {
      if (p.dirY !== 0) {
        for (let y = p.minY; y <= p.maxY; y += 4) checkAt(p.x, y, `${p.id} (y=${y})`);
      } else {
        for (let x = p.minX; x <= p.maxX; x += 4) checkAt(x, p.y, `${p.id} (x=${x})`);
      }
    } else if (p.behavior === 'wander_box') {
      for (let y = p.minY; y <= p.maxY; y += 4) {
        for (let x = p.minX; x <= p.maxX; x += 4) checkAt(x, y, `${p.id}`);
      }
    } else {
      checkAt(p.x, p.y, `${p.id} (${p.behavior})`);
    }
  }
}

/**
 * Exhaustive Mathematical Proof for Stage 2 (`MASTER_PLAN.md` v3.1 §5.1 #2):
 * For EVERY `carob_pod` C in `STAGE_2_1` & `STAGE_2_2` and EVERY walkable tile P within
 * Euclidean distance `[56px, 160px]` of C, blocking a `3-tile (48px)` radius around P
 * MUST still leave a valid Grid-BFS escape path `C -> goal`!
 */
function assertStage2CarobLoops(map) {
  const carobs = map.placements.filter((p) => p.type === 'carob_pod');
  if (carobs.length < 6) {
    throw new Error(`${map.id}: expected >= 6 carob_pod placements on loops, found ${carobs.length}`);
  }

  for (const c of carobs) {
    for (let py = 0; py < MAP_H; py += 1) {
      for (let px = 0; px < MAP_W; px += 1) {
        if (map.layers.collision[py * MAP_W + px] !== 0) continue;
        const pCenterX = px * 16 + 8;
        const pCenterY = py * 16 + 8;
        const dist = Math.hypot(pCenterX - c.x, pCenterY - c.y);
        if (dist < 56 || dist > 160) continue;

        // Block every tile within radius 3 tiles (48px) around P!
        const blockedDisk = [];
        for (let by = Math.max(0, py - 3); by <= Math.min(MAP_H - 1, py + 3); by += 1) {
          for (let bx = Math.max(0, px - 3); bx <= Math.min(MAP_W - 1, px + 3); bx += 1) {
            if (Math.hypot((bx - px) * 16, (by - py) * 16) <= 48) {
              blockedDisk.push([bx, by]);
            }
          }
        }

        const escapePath = runTileGridBfs(
          map.layers.collision,
          { x: c.x, y: c.y },
          map.goal,
          blockedDisk,
          true
        );
        if (!escapePath) {
          throw new Error(
            `${map.id}: DEAD-END CAROB DETECTED at ${c.id} (${c.x},${c.y}) when pursuer blocks 48px around tile (${px},${py})!`
          );
        }
      }
    }
  }
  return true;
}

function assertMirageAndStationaryHazardsDodgeable(map) {
  const hazardBlockedTiles = [];

  for (const p of map.placements) {
    if (
      map.id === 'STAGE_3_2' &&
      (p.type === 'mirage_room' || p.type === 'mirage_food' || p.type === 'mirage_smile' || p.type === 'mirage_house')
    ) {
      for (let ty = 0; ty < MAP_H; ty += 1) {
        for (let tx = 0; tx < MAP_W; tx += 1) {
          if (Math.hypot(tx * 16 + 8 - p.x, ty * 16 + 8 - p.y) <= 40) {
            hazardBlockedTiles.push([tx, ty]);
          }
        }
      }
    } else if (p.type === 'wine_table' || p.type === 'luxury_chest' || p.type === 'cactus') {
      const box = getAABB(p.x, p.y, V3_HITBOXES[p.type]);
      const tx0 = Math.floor(box.left / 16);
      const tx1 = Math.floor((box.right - 0.001) / 16);
      const ty0 = Math.floor(box.top / 16);
      const ty1 = Math.floor((box.bottom - 0.001) / 16);
      for (let ty = ty0; ty <= ty1; ty += 1) {
        for (let tx = tx0; tx <= tx1; tx += 1) hazardBlockedTiles.push([tx, ty]);
      }
    }
  }

  if (hazardBlockedTiles.length === 0) return;

  for (let i = 0; i < map.waypoints.length - 1; i += 1) {
    const safeLeg = runTileGridBfs(
      map.layers.collision,
      map.waypoints[i],
      map.waypoints[i + 1],
      hazardBlockedTiles
    );
    if (!safeLeg) {
      throw new Error(
        `${map.id}: Stationary hazard or Stage 3-2 mirage blocks >=32px dodgeable lane on waypoint leg ${i}->${i + 1}!`
      );
    }
  }
}

function verifyAndAnnotateMapBfs(map, gateMetaList, timedGateMetaList) {
  if (
    map.layers.ground.length !== 2304 ||
    map.layers.props.length !== 2304 ||
    map.layers.collision.length !== 2304
  ) {
    throw new Error(`${map.id}: layers must be exact length 2304 (48x48)`);
  }

  assertEntityAndZoneIntegrity(map);
  assertSpawnAndCheckpointSanctuary(map);
  assertMirageAndStationaryHazardsDodgeable(map);

  // Verify every `memory_lantern`, `hay_shelter`, and `carob_pod` is 100% reachable from `spawn`!
  for (const p of map.placements) {
    if (p.type !== 'memory_lantern' && p.type !== 'hay_shelter' && p.type !== 'carob_pod') continue;
    const reach = runTileGridBfs(map.layers.collision, map.spawn, { x: p.x, y: p.y }, [], true);
    if (!reach) {
      throw new Error(`${map.id}: ${p.id} (${p.type}) at (${p.x},${p.y}) is unreachable from spawn!`);
    }
  }

  // Closed-Gate Zero-Bypass Proof (BOTH 2x2 AND strict 1x1 flood-fill for `gate_door` & `timed_gate`!)
  for (const gm of [...gateMetaList, ...timedGateMetaList]) {
    const sw = map.placements.find((p) => p.id === gm.switchId);
    if (!sw) throw new Error(`${map.id}: missing switch ${gm.switchId}`);

    const pathToSwitchWhileClosed = runTileGridBfs(
      map.layers.collision,
      map.spawn,
      { x: sw.x, y: sw.y },
      gm.chokeTiles
    );
    if (!pathToSwitchWhileClosed) {
      throw new Error(`${map.id}: switch ${gm.switchId} is unreachable while ${gm.id} is closed!`);
    }

    const bypass2x2 = runTileGridBfs(map.layers.collision, map.spawn, map.goal, gm.chokeTiles, false);
    const bypass1x1 = runTileGridBfs(map.layers.collision, map.spawn, map.goal, gm.chokeTiles, true);
    if (bypass2x2 !== null || bypass1x1 !== null) {
      throw new Error(`${map.id}: CLOSED-GATE BYPASS DETECTED (1x1 or 2x2)! Goal is reachable without opening ${gm.id}!`);
    }
  }

  // Stage 2 Exhaustive 3-Tile Blockade Carob Loop Proof!
  let carobLoopVerified;
  if (map.id.startsWith('STAGE_2')) {
    carobLoopVerified = assertStage2CarobLoops(map);
  }

  // True Sequential Grid-BFS Shortest Path & Checkpoint Ratio Audit
  const counts = { UP: 0, DOWN: 0, LEFT: 0, RIGHT: 0 };
  const fullGridTrace = [];
  let cp1Step = null;
  let cp2Step = null;
  let runningSteps = 0;

  for (let i = 0; i < map.waypoints.length - 1; i += 1) {
    const leg = runTileGridBfs(map.layers.collision, map.waypoints[i], map.waypoints[i + 1]);
    if (!leg) {
      throw new Error(`${map.id}: Grid-BFS failed between waypoint ${i} and ${i + 1}!`);
    }
    for (let s = 0; s < leg.length - 1; s += 1) {
      const [x0, y0] = leg[s];
      const [x1, y1] = leg[s + 1];
      if (y1 < y0) counts.UP += 1;
      else if (y1 > y0) counts.DOWN += 1;
      else if (x1 < x0) counts.LEFT += 1;
      else if (x1 > x0) counts.RIGHT += 1;
      fullGridTrace.push(leg[s]);
      runningSteps += 1;
    }
    const nextWp = map.waypoints[i + 1];
    if (nextWp.kind === 'checkpoint') {
      if (cp1Step === null) cp1Step = runningSteps;
      else cp2Step = runningSteps;
    }
    if (i === map.waypoints.length - 2) {
      fullGridTrace.push(leg[leg.length - 1]);
    }
  }

  const totalSteps = counts.UP + counts.DOWN + counts.LEFT + counts.RIGHT;
  const totalPx = totalSteps * 16;
  const share = {
    UP:    Number((counts.UP / totalSteps).toFixed(4)),
    DOWN:  Number((counts.DOWN / totalSteps).toFixed(4)),
    LEFT:  Number((counts.LEFT / totalSteps).toFixed(4)),
    RIGHT: Number((counts.RIGHT / totalSteps).toFixed(4)),
  };

  if (totalPx < 2000) {
    throw new Error(`${map.id}: Grid-BFS shortest path ${totalPx}px < required 2000px!`);
  }
  for (const dir of ['UP', 'DOWN', 'LEFT', 'RIGHT']) {
    if (share[dir] < 0.15) {
      throw new Error(`${map.id}: direction ${dir} share ${share[dir]} < required 0.15!`);
    }
  }

  const directCp2ToGoal = runTileGridBfs(map.layers.collision, map.midCheckpoint2, map.goal);
  const cp2ToGoalPx = directCp2ToGoal ? (directCp2ToGoal.length - 1) * 16 : 0;
  const cp1Ratio = cp1Step !== null ? Number((cp1Step / totalSteps).toFixed(4)) : undefined;
  const cp2Ratio = cp2Step !== null ? Number((cp2Step / totalSteps).toFixed(4)) : undefined;

  // Enforce MASTER_PLAN.md v3.1 §5.1 #3 Stage 2-2 Checkpoint Spacing!
  if (map.id === 'STAGE_2_2') {
    if (cp1Ratio < 0.26 || cp1Ratio > 0.38) {
      throw new Error(`STAGE_2_2: cp1Ratio ${cp1Ratio} outside required [0.26, 0.38] (~32%)!`);
    }
    if (cp2Ratio < 0.54 || cp2Ratio > 0.66) {
      throw new Error(`STAGE_2_2: cp2Ratio ${cp2Ratio} outside required [0.54, 0.66] (~60%)!`);
    }
    if (cp2ToGoalPx < 280) {
      throw new Error(`STAGE_2_2: cp2ToGoalPx ${cp2ToGoalPx}px < required 280px!`);
    }
  }

  map.bfsVerification = {
    totalPx,
    share,
    cp1Ratio,
    cp2Ratio,
    cp2ToGoalPx,
    ...(carobLoopVerified !== undefined ? { carobLoopVerified } : {}),
  };
  map.directionShare = { ...share };
  return { counts, totalPx, share, fullGridTrace, cp1Ratio, cp2Ratio, cp2ToGoalPx, carobLoopVerified };
}

// ============================================================================
// 6. Full 768x768 V3.2 Map Preview Renderer (Zones, Vision Cones, Drop Swirls & 12 Gimmicks!)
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

  // 6) Vision Cones (92px, ±28°), Temptation Rings, Mirage 40px Rings, Guilt Echo Rings & Lantern Safe Aura Rings!
  const temptTypes = new Set(['wine_table', 'feast_cart', 'party_dancer', 'temptress', 'luxury_chest']);
  for (const p of map.placements) {
    if (p.hasVisionCone) {
      const angle = p.behavior === 'patrol_x' ? 0 : Math.PI / 2;
      drawVisionConeFan(out, p.x, p.y - 6, angle, p.visionRange || 92, p.visionHalfAngleDeg || 28);
    }
    if (temptTypes.has(p.type)) {
      drawCircleRingRgb(out, p.x, p.y - 2, 16, RGB_MAP.get(C.CRIMSON), 0.7);
    } else if (
      map.id === 'STAGE_3_2' &&
      (p.type === 'mirage_room' || p.type === 'mirage_food' || p.type === 'mirage_smile' || p.type === 'mirage_house')
    ) {
      drawCircleRingRgb(out, p.x, p.y, 40, RGB_MAP.get(C.CYAN), 0.5);
    } else if (p.type === 'memory_lantern') {
      drawCircleRingRgb(out, p.x, p.y, 36, RGB_MAP.get(C.GOLD_HI), 0.55);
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
    else if (p.type === 'memory_lantern') { row = 0; col = 1; }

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

  const aggSteps = aggCounts.UP + aggCounts.DOWN + aggCounts.LEFT + aggCounts.RIGHT;
  const aggShare = {
    UP:    aggCounts.UP / aggSteps,
    DOWN:  aggCounts.DOWN / aggSteps,
    LEFT:  aggCounts.LEFT / aggSteps,
    RIGHT: aggCounts.RIGHT / aggSteps,
  };

  if (aggTotalPx < 17500) {
    throw new Error(`Aggregate 8-stage Grid-BFS distance ${aggTotalPx}px < required 17500px!`);
  }
  for (const dir of ['UP', 'DOWN', 'LEFT', 'RIGHT']) {
    if (aggShare[dir] < 0.20) {
      throw new Error(`Aggregate direction ${dir} share ${aggShare[dir].toFixed(4)} < required 0.20!`);
    }
  }

  console.log(
    `[TOTAL 8 STAGES] ${aggTotalPx} px (>= 17,500px) | UP ${(aggShare.UP * 100).toFixed(1)}% | DOWN ${(aggShare.DOWN * 100).toFixed(1)}% | LEFT ${(aggShare.LEFT * 100).toFixed(1)}% | RIGHT ${(aggShare.RIGHT * 100).toFixed(1)}%`
  );
}

main();
