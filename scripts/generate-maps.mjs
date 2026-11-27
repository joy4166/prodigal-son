// scripts/generate-maps.mjs
// Procedural NDS Gen 4/5 Tileset, Stage 1-4 Map JSON, and Full Composite Map Preview Generator
// Pure Node.js ESM using pngjs — strictly adheres to docs/ART_BIBLE.md v1.1 & docs/MASTER_PLAN.md v1.1.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { ENTITY_HITBOXES, getWorldAABB, aabbOverlap } from '../shared/constants.mjs';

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
      for (let dx = 0; dx < w; dx += 1) {
        this.set(x + dx, y + dy, hex);
      }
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

  dither2x2Cluster(baseHex, clusterHex) {
    // Subtle 2x2 ordered NDS cluster accent (never noisy 1x1 checkerboard!)
    this.rect(0, 0, this.width, this.height, baseHex);
    for (const [cx, cy] of [[2, 2], [10, 6], [5, 11], [12, 13]]) {
      this.rect(cx, cy, 2, 2, clusterHex);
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

  saveBothNames(stageNum) {
    fs.mkdirSync(OUT_TILES, { recursive: true });
    const buf = PNG.sync.write(this.toPNG());
    fs.writeFileSync(path.join(OUT_TILES, `stage${stageNum}_tiles.png`), buf);
    fs.writeFileSync(path.join(OUT_TILES, `stage${stageNum}-tiles.png`), buf);
  }
}

function makeSheetFrom16Tiles(tiles) {
  const sheet = new TileCanvas(128, 32);
  for (let id = 0; id < 16; id += 1) {
    const t = tiles[id];
    if (!t) continue;
    sheet.blit(t, (id % 8) * 16, Math.floor(id / 8) * 16);
  }
  return sheet;
}

// ============================================================================
// 1. Stage 1~4 NDS 16x16 Tileset Builders (Cluster Shading, Zero 1x1 Moiré!)
// ============================================================================

function buildStage1Tiles() {
  const t = Array.from({ length: 16 }, () => new TileCanvas(16, 16));
  // 1: Limestone street paver A (#CFC7BE / #998F86)
  t[1].rect(0, 0, 16, 16, C.STONE_HI);
  t[1].hline(0, 15, 7, C.RAG);
  t[1].hline(0, 15, 15, C.RAG);
  t[1].vline(7, 0, 7, C.RAG);
  t[1].vline(15, 8, 15, C.RAG);
  t[1].hline(1, 6, 0, C.CREAM);
  t[1].hline(9, 14, 8, C.CREAM);

  // 2: Limestone paver B with warm sand bevel
  t[2].blit(t[1], 0, 0);
  t[2].rect(2, 2, 3, 2, C.SAND);
  t[2].rect(10, 10, 3, 2, C.CREAM);

  // 3: Festive Crimson Royal Carpet (#D14949 / #962934 — rich plush cluster weave)
  t[3].rect(0, 0, 16, 16, C.CRIMSON);
  t[3].rect(2, 3, 3, 2, C.WINE);
  t[3].rect(10, 11, 3, 2, C.WINE);
  t[3].hline(7, 8, 7, C.ROSE);
  t[3].hline(7, 8, 8, C.WINE);

  // 4: Gold-trimmed Red Carpet Border
  t[4].blit(t[3], 0, 0);
  t[4].vline(0, 0, 15, C.GOLD_SH);
  t[4].vline(1, 0, 15, C.GOLD);
  t[4].vline(2, 0, 15, C.GOLD_HI);
  t[4].vline(13, 0, 15, C.GOLD_HI);
  t[4].vline(14, 0, 15, C.GOLD);
  t[4].vline(15, 0, 15, C.GOLD_SH);

  // 5: Sunlit Banquet Courtyard Marble (clean slab, no 1x1 noise)
  t[5].rect(0, 0, 16, 16, C.CREAM);
  t[5].rect(1, 1, 13, 13, C.STONE_HI);
  t[5].hline(1, 12, 1, C.CREAM);
  t[5].hline(0, 15, 15, C.RAG);
  t[5].vline(15, 0, 15, C.RAG);

  // 6: Mid-Checkpoint Golden Floor Medallion
  t[6].blit(t[3], 0, 0);
  t[6].oval(7.5, 7.5, 5.5, 5.5, C.GOLD_SH);
  t[6].oval(7.5, 7.5, 4, 4, C.GOLD);
  t[6].oval(7.5, 7.5, 2, 2, C.GOLD_HI);

  // 7: Plush Royal Velvet Throne Dais Floor (NO noisy yellow waffle grid! Low-contrast luxury weave so Throne pops!)
  t[7].rect(0, 0, 16, 16, C.WINE);
  t[7].rect(1, 1, 14, 14, C.CRIMSON);
  t[7].hline(2, 5, 2, C.ROSE);
  t[7].hline(10, 13, 13, C.MULBERRY);
  t[7].rect(7, 7, 2, 2, C.WINE);

  // 8: Vertically Seamless Ashlar Palace Masonry Wall (NO repeating cornice/button ladder!)
  t[8].rect(0, 0, 16, 16, C.RAG);
  // Row A stone course (y=0..7)
  t[8].rect(1, 0, 13, 7, C.STONE_HI);
  t[8].hline(1, 13, 0, C.CREAM);
  t[8].vline(8, 0, 7, C.COBBLE);
  t[8].hline(0, 15, 7, C.COBBLE);
  // Row B offset stone course (y=8..15)
  t[8].rect(1, 8, 13, 7, C.STONE_HI);
  t[8].hline(1, 13, 8, C.CREAM);
  t[8].vline(4, 8, 15, C.COBBLE);
  t[8].vline(12, 8, 15, C.COBBLE);
  t[8].hline(0, 15, 15, C.COBBLE);
  // Subtle vertical gold/crimson pilaster edge on inner wall side
  t[8].vline(14, 0, 15, C.GOLD_SH);
  t[8].vline(15, 0, 15, C.BARK);

  // 9: Gilded Marble Colonnade Pillar (collision=1)
  t[9].oval(7.5, 14, 5.5, 2, C.ESPRESSO);
  t[9].rect(3, 1, 10, 3, C.GOLD);
  t[9].hline(4, 11, 1, C.GOLD_HI);
  t[9].rect(4, 4, 8, 9, C.CREAM);
  t[9].vline(6, 4, 12, C.STONE_HI);
  t[9].vline(9, 4, 12, C.STONE_HI);
  t[9].vline(11, 4, 12, C.RAG);
  t[9].rect(2, 12, 12, 3, C.GOLD_SH);
  t[9].hline(3, 12, 12, C.GOLD);

  // 10: Ornamental Potted Cypress / Golden Urn (collision=1)
  t[10].oval(7.5, 14, 5, 2, C.ESPRESSO);
  t[10].oval(7.5, 6, 5.5, 5, C.OLIVE);
  t[10].oval(6.2, 4.5, 3.2, 2.8, C.SPROUT);
  t[10].oval(9.2, 7.5, 3.2, 2.8, C.CYPRESS);
  t[10].rect(4, 11, 8, 4, C.GOLD);
  t[10].hline(3, 12, 11, C.GOLD_HI);
  t[10].hline(4, 11, 14, C.BRONZE);

  // 11: Sculpted Gold Stanchion Post + Curved Sagging Velvet Rope + Ground Shadow (NO + cross!)
  t[11].oval(7.5, 14, 4.5, 1.8, C.ESPRESSO);
  // Curved catenary crimson velvet rope sagging gracefully from post to post!
  for (let x = 0; x < 16; x += 1) {
    const dist = Math.abs(x - 7.5);
    const ry = dist > 5 ? 6 : dist > 3 ? 8 : 9;
    t[11].set(x, ry - 1, C.ROSE);
    t[11].set(x, ry, C.CRIMSON);
    t[11].set(x, ry + 1, C.MULBERRY);
  }
  // Golden post + spherical finial + stepped base in front of rope ends
  t[11].rect(6, 3, 4, 3, C.GOLD);
  t[11].rect(6, 3, 2, 2, C.GOLD_HI);
  t[11].rect(7, 6, 2, 7, C.GOLD);
  t[11].vline(7, 6, 12, C.GOLD_HI);
  t[11].rect(5, 12, 6, 3, C.GOLD_SH);
  t[11].hline(5, 10, 12, C.GOLD);

  // 12: Decorative Rose Petals & Sparkles (non-colliding)
  for (const [px, py, c] of [[3, 4, C.ROSE], [4, 4, C.CRIMSON], [11, 6, C.GOLD_HI], [6, 12, C.ROSE], [12, 11, C.CRIMSON]]) {
    t[12].set(px, py, c);
  }

  // 13: Warm Golden Lantern Glow Tile (non-colliding)
  t[13].oval(7.5, 7.5, 5.5, 4, C.SAND);
  t[13].oval(7.5, 7.5, 3, 2, C.GOLD_HI);

  // 14 & 15: Northern Grand Arch Left & Right Pillars
  for (const [id, isLeft] of [[14, true], [15, false]]) {
    t[id].rect(isLeft ? 2 : 4, 0, 10, 16, C.GOLD);
    t[id].rect(isLeft ? 4 : 6, 2, 6, 12, C.CRIMSON);
    t[id].vline(isLeft ? 2 : 13, 0, 15, C.GOLD_HI);
    t[id].hline(0, 15, 15, C.BRONZE);
  }

  return makeSheetFrom16Tiles(t);
}

function buildStage2Tiles() {
  const t = Array.from({ length: 16 }, () => new TileCanvas(16, 16));
  // 1: Packed Pigpen Mud A (#6E472B solid base + 3x2 / 4x2 organic clod clusters — ZERO 1x1 moiré!)
  t[1].rect(0, 0, 16, 16, C.MUD);
  t[1].rect(2, 3, 4, 2, C.BARK);
  t[1].rect(10, 10, 4, 2, C.WOOD);
  t[1].hline(9, 11, 4, C.WOOD);
  t[1].hline(3, 5, 13, C.BARK);

  // 2: Puddled Ashen Mud B (solid #6E472B base + 4x3 dark puddle & stone cluster)
  t[2].rect(0, 0, 16, 16, C.MUD);
  t[2].oval(6, 6, 4, 2.5, C.BARK);
  t[2].oval(6, 6, 2.2, 1.3, C.ESPRESSO);
  t[2].rect(11, 11, 3, 2, C.COBBLE);
  t[2].hline(11, 12, 11, C.RAG);

  // 3: Central Muddy Wagon Rut Track
  t[3].rect(0, 0, 16, 16, C.MUD);
  t[3].rect(2, 0, 3, 16, C.BARK);
  t[3].vline(5, 0, 15, C.WOOD);
  t[3].rect(11, 0, 3, 16, C.BARK);
  t[3].vline(14, 0, 15, C.WOOD);
  t[3].rect(7, 5, 2, 3, C.WOOD);

  // 4: Weathered Timber Plank Road Curb
  t[4].rect(0, 0, 16, 16, C.WOOD);
  t[4].hline(0, 15, 0, C.OCHRE);
  t[4].hline(0, 15, 7, C.MUD);
  t[4].hline(0, 15, 15, C.ESPRESSO);

  // 5: Trampled Dry Straw Patch (solid #A6723F/#D9A85B clusters + straw stalks, ZERO 1x1 checkerboard!)
  t[5].rect(0, 0, 16, 16, C.WOOD);
  t[5].oval(7.5, 7.5, 6.5, 5.5, C.OCHRE);
  t[5].hline(3, 8, 4, C.SAND);
  t[5].hline(7, 13, 8, C.SAND);
  t[5].hline(4, 10, 11, C.SAND);
  t[5].hline(5, 9, 6, C.WOOD);

  // 6: Mid-Checkpoint Lantern Stone
  t[6].blit(t[1], 0, 0);
  t[6].oval(7.5, 7.5, 5.5, 5.5, C.STONE_HI);
  t[6].oval(7.5, 7.5, 3, 3, C.GOLD);
  t[6].rect(7, 7, 2, 2, C.GOLD_HI);

  // 7: Sunlit Country Dirt Escape Road (solid #D9A85B warm packed earth + soft #F2D28B highlight clusters)
  t[7].rect(0, 0, 16, 16, C.OCHRE);
  t[7].oval(5, 5, 3.5, 2, C.SAND);
  t[7].oval(11, 11, 3.5, 2, C.SAND);
  t[7].rect(2, 12, 3, 2, C.WOOD);

  // 8: Mud-Brick Barn Wall (collision=1)
  t[8].rect(0, 0, 16, 16, C.BARK);
  t[8].rect(1, 1, 6, 6, C.MUD);
  t[8].rect(9, 1, 6, 6, C.MUD);
  t[8].rect(1, 9, 14, 6, C.ESPRESSO);
  t[8].hline(1, 14, 9, C.WOOD);

  // 9: Wooden Pigpen Fence Post & Rails (collision=1)
  t[9].rect(0, 0, 16, 16, C.MUD);
  t[9].rect(5, 1, 6, 14, C.ESPRESSO);
  t[9].rect(6, 2, 4, 12, C.WOOD);
  t[9].rect(0, 4, 16, 3, C.WOOD);
  t[9].hline(0, 15, 4, C.OCHRE);
  t[9].rect(0, 10, 16, 3, C.WOOD);
  t[9].hline(0, 15, 12, C.ESPRESSO);

  // 10: Dead Thornbush Obstacle (collision=1)
  t[10].oval(7.5, 9, 6.5, 5.5, C.ESPRESSO);
  t[10].oval(7, 8, 5, 4, C.BARK);
  for (const [px, py] of [[4, 5], [10, 4], [6, 9], [11, 9], [5, 12]]) {
    t[10].rect(px, py, 2, 1, C.OCHRE);
  }

  // 11: Wooden Pig Slop Trough (collision=1)
  t[11].rect(1, 4, 14, 9, C.ESPRESSO);
  t[11].rect(2, 5, 12, 7, C.WOOD);
  t[11].rect(3, 6, 10, 4, C.OCHRE);
  t[11].hline(4, 10, 7, C.MUD);

  // 12: Roadside Sprout & Straw Tuft (non-colliding)
  t[12].rect(4, 6, 3, 2, C.OLIVE);
  t[12].set(5, 5, C.SPROUT);
  t[12].hline(9, 13, 11, C.SAND);

  // 13: Broken Clay Pot Shards (non-colliding)
  t[13].rect(4, 6, 4, 3, C.SKIN_SH);
  t[13].set(5, 6, C.SKIN_MID);
  t[13].rect(9, 10, 3, 2, C.BARK);

  // 14 & 15: Pigpen Exit Wooden Gateposts with Lanterns
  for (const [id, isLeft] of [[14, true], [15, false]]) {
    t[id].rect(isLeft ? 3 : 5, 0, 8, 16, C.ESPRESSO);
    t[id].rect(isLeft ? 4 : 6, 1, 6, 14, C.WOOD);
    t[id].rect(isLeft ? 5 : 7, 3, 3, 4, C.GOLD);
    t[id].set(isLeft ? 6 : 8, 4, C.GOLD_HI);
  }

  return makeSheetFrom16Tiles(t);
}

function buildStage3Tiles() {
  const t = Array.from({ length: 16 }, () => new TileCanvas(16, 16));
  // 1: Sun-Baked Golden Desert Sand A (#F2D28B / #D9A85B)
  t[1].rect(0, 0, 16, 16, C.SAND);
  t[1].rect(2, 3, 3, 1, C.OCHRE);
  t[1].rect(10, 11, 3, 1, C.OCHRE);
  t[1].hline(3, 5, 2, C.CREAM);

  // 2: Curved Wind-Sculpted Dune Ripple Sand B
  t[2].rect(0, 0, 16, 16, C.SAND);
  for (let x = 1; x <= 14; x += 1) {
    const wy1 = 4 + Math.round(Math.sin(x * 0.45) * 1.4);
    const wy2 = 11 + Math.round(Math.cos(x * 0.45) * 1.4);
    t[2].set(x, wy1, C.OCHRE);
    if (x >= 3 && x <= 11) t[2].set(x, wy1 - 1, C.CREAM);
    t[2].set(x, wy2, C.OCHRE);
  }

  // 3: Cohesive Sandstone Flagstone Trail (NO chessboard alternation!)
  t[3].rect(0, 0, 16, 16, C.OCHRE);
  t[3].rect(1, 1, 6, 6, C.SAND);
  t[3].rect(8, 1, 7, 6, C.SAND);
  t[3].rect(1, 8, 9, 7, C.SAND);
  t[3].rect(11, 8, 4, 7, C.SAND);
  t[3].hline(2, 5, 1, C.CREAM);
  t[3].hline(2, 8, 8, C.CREAM);
  t[3].hline(0, 15, 7, C.WOOD);
  t[3].hline(0, 15, 15, C.WOOD);

  // 4: Drifted-Sand Trail Curb Border
  t[4].rect(0, 0, 16, 16, C.SAND);
  t[4].rect(3, 2, 10, 5, C.OCHRE);
  t[4].hline(4, 11, 2, C.CREAM);
  t[4].rect(2, 9, 11, 5, C.OCHRE);
  t[4].hline(3, 11, 9, C.CREAM);
  t[4].hline(3, 12, 7, C.WOOD);

  // 5: Seamless Oasis Mirage Shimmer Sand (continuous wavy cyan/cream mirage ripples across tile edges!)
  t[5].rect(0, 0, 16, 16, C.SAND);
  for (let x = 0; x < 16; x += 1) {
    const ry1 = 4 + Math.round(Math.sin((x / 16) * Math.PI * 2) * 1.5);
    const ry2 = 11 + Math.round(Math.cos((x / 16) * Math.PI * 2) * 1.5);
    t[5].set(x, ry1, C.CYAN);
    t[5].set(x, ry1 + 1, C.CREAM);
    t[5].set(x, ry2, C.CYAN);
    if (x >= 4 && x <= 11) t[5].set(x, 7, C.AZURE);
  }

  // 6: Mid-Checkpoint Waystone Medallion
  t[6].blit(t[3], 0, 0);
  t[6].oval(7.5, 7.5, 5.5, 5.5, C.STONE_HI);
  t[6].oval(7.5, 7.5, 3, 3, C.GOLD);
  t[6].rect(7, 7, 2, 2, C.GOLD_HI);

  // 7: Warm Sunlit Judean Sandstone Repentance Ridge (NO stark white garage shutters!)
  t[7].rect(0, 0, 16, 16, C.SAND);
  t[7].rect(1, 1, 13, 6, C.STONE_HI);
  t[7].hline(1, 12, 1, C.CREAM);
  t[7].hline(0, 15, 7, C.OCHRE);
  t[7].rect(1, 8, 6, 7, C.STONE_HI);
  t[7].rect(8, 8, 7, 7, C.CREAM);
  t[7].hline(0, 15, 15, C.OCHRE);
  t[7].vline(7, 8, 15, C.OCHRE);

  // 8: Jagged Sandstone Canyon Cliff Wall (collision=1 — vertically seamless strata)
  t[8].rect(0, 0, 16, 16, C.MUD);
  t[8].rect(1, 0, 14, 7, C.WOOD);
  t[8].hline(2, 13, 1, C.OCHRE);
  t[8].hline(0, 15, 7, C.ESPRESSO);
  t[8].rect(1, 8, 14, 7, C.WOOD);
  t[8].hline(1, 11, 9, C.OCHRE);
  t[8].hline(0, 15, 15, C.ESPRESSO);

  // 9: Multi-Tile Windbreak Sandstone Outcrop Block (collision=1)
  t[9].oval(7.5, 13.5, 7, 2.5, C.MUD);
  t[9].rect(1, 3, 14, 11, C.WOOD);
  t[9].rect(2, 2, 12, 5, C.OCHRE);
  t[9].hline(3, 11, 2, C.SAND);
  t[9].hline(2, 13, 13, C.ESPRESSO);

  // 10: Sculpted Desert Boulder Cluster (collision=1)
  t[10].oval(7.5, 9.5, 7, 5.5, C.MUD);
  t[10].oval(7, 8, 5.8, 4.5, C.WOOD);
  t[10].oval(6, 6.5, 3.8, 2.8, C.OCHRE);
  t[10].hline(4, 8, 5, C.SAND);

  // 11: Swirling Quicksand Sinkhole Pit (collision=1)
  t[11].oval(7.5, 7.5, 7, 6.5, C.OCHRE);
  t[11].oval(7.5, 7.5, 5.2, 4.8, C.WOOD);
  t[11].oval(7.5, 7.5, 3.2, 3, C.MUD);
  t[11].oval(7.5, 7.5, 1.5, 1.5, C.ESPRESSO);

  // 12: Hardy Desert Scrub (non-colliding)
  t[12].hline(5, 10, 11, C.MUD);
  t[12].rect(4, 8, 8, 3, C.CYPRESS);
  t[12].hline(5, 9, 8, C.OLIVE);

  // 13: Warm Dawn Altar Light / Sandstone Cairn Glow (non-colliding)
  t[13].oval(7.5, 7.5, 5.5, 4, C.GOLD);
  t[13].oval(7.5, 7.5, 3, 2, C.GOLD_HI);

  // 14 & 15: Weathered Judean Stone Ridge Pillars
  for (const [id, isLeft] of [[14, true], [15, false]]) {
    t[id].rect(isLeft ? 2 : 4, 0, 10, 16, C.OCHRE);
    t[id].rect(isLeft ? 3 : 5, 1, 8, 14, C.STONE_HI);
    t[id].hline(isLeft ? 3 : 5, isLeft ? 10 : 12, 1, C.CREAM);
    t[id].rect(isLeft ? 5 : 7, 5, 4, 4, C.GOLD);
    t[id].rect(isLeft ? 6 : 8, 6, 2, 2, C.GOLD_HI);
  }

  return makeSheetFrom16Tiles(t);
}

function buildStage4Tiles() {
  const t = Array.from({ length: 16 }, () => new TileCanvas(16, 16));
  // 1: Twilight Shadow Cobble (cluster-shaded stone blocks, zero 1x1 noise)
  t[1].rect(0, 0, 16, 16, C.COBBLE);
  t[1].rect(1, 1, 6, 6, C.RAG);
  t[1].rect(8, 8, 6, 6, C.RAG);
  t[1].hline(0, 15, 7, C.BARK);
  t[1].hline(0, 15, 15, C.BARK);
  t[1].vline(7, 0, 7, C.BARK);
  t[1].vline(14, 8, 15, C.BARK);

  // 2: Dark Violet-Tinted Dread Ground (organic dark earth clusters)
  t[2].rect(0, 0, 16, 16, C.COBBLE);
  t[2].oval(5, 5, 4, 2.5, C.VIOLET);
  t[2].oval(11, 11, 4, 2.5, C.BARK);
  t[2].rect(10, 3, 3, 2, C.INK);

  // 3: Homeland Warm Stone Path (clean sunlit flagstones warming toward Father's house!)
  t[3].rect(0, 0, 16, 16, C.STONE_HI);
  t[3].hline(0, 15, 7, C.RAG);
  t[3].hline(0, 15, 15, C.RAG);
  t[3].vline(8, 0, 7, C.RAG);
  t[3].vline(4, 8, 15, C.RAG);
  t[3].hline(1, 7, 1, C.CREAM);
  t[3].hline(6, 13, 9, C.CREAM);

  // 4: Homeland Stone Curb with Olive Moss
  t[4].rect(0, 0, 16, 16, C.RAG);
  t[4].hline(0, 15, 0, C.STONE_HI);
  t[4].oval(5, 11, 3, 2, C.OLIVE);
  t[4].oval(11, 4, 3, 2, C.CYPRESS);

  // 5: Lush Homeland Olive Orchard Grass (clean 2x2 grass blade clusters)
  t[5].rect(0, 0, 16, 16, C.OLIVE);
  t[5].oval(4, 11, 3.5, 2, C.CYPRESS);
  t[5].oval(12, 5, 3.5, 2, C.CYPRESS);
  t[5].hline(2, 4, 4, C.SPROUT);
  t[5].hline(10, 12, 11, C.SPROUT);

  // 6: Mid-Checkpoint Distant Home Lantern Beacon
  t[6].blit(t[3], 0, 0);
  t[6].oval(7.5, 7.5, 5.5, 5.5, C.GOLD_SH);
  t[6].oval(7.5, 7.5, 3.2, 3.2, C.GOLD_HI);

  // 7: Father's Sunlit Courtyard Flagstones (SERENE warm #FFF6E3/#F5DEC0/#CFC7BE flagstones — NO target squares!)
  t[7].rect(0, 0, 16, 16, C.SKIN_HI);
  t[7].rect(1, 1, 6, 6, C.CREAM);
  t[7].rect(8, 1, 7, 6, C.CREAM);
  t[7].rect(1, 8, 9, 7, C.CREAM);
  t[7].rect(11, 8, 4, 7, C.SKIN_HI);
  t[7].hline(0, 15, 7, C.STONE_HI);
  t[7].hline(0, 15, 15, C.STONE_HI);
  t[7].vline(7, 0, 7, C.STONE_HI);
  t[7].vline(10, 8, 15, C.STONE_HI);

  // 8: Judean Limestone Courtyard Wall (collision=1)
  t[8].rect(0, 0, 16, 16, C.RAG);
  t[8].rect(1, 0, 14, 7, C.STONE_HI);
  t[8].hline(1, 14, 0, C.CREAM);
  t[8].hline(0, 15, 7, C.COBBLE);
  t[8].rect(1, 8, 6, 7, C.STONE_HI);
  t[8].rect(8, 8, 7, 7, C.STONE_HI);
  t[8].hline(0, 15, 15, C.BARK);

  // 9: Jagged Country Dry-Stone Crag (collision=1)
  t[9].rect(0, 4, 16, 12, C.BARK);
  t[9].oval(5, 7, 4.5, 4, C.COBBLE);
  t[9].oval(11, 8, 4.5, 4, C.RAG);
  t[9].hline(3, 7, 4, C.STONE_HI);
  t[9].oval(8, 11, 6, 3.5, C.COBBLE);

  // 10: Ancient Judean Olive Tree (collision=1)
  t[10].rect(6, 10, 4, 6, C.MUD);
  t[10].vline(7, 10, 15, C.WOOD);
  t[10].oval(7.5, 6.5, 6.8, 5.5, C.FOLIAGE);
  t[10].oval(7.5, 6, 5.5, 4.5, C.OLIVE);
  t[10].oval(6, 4.5, 3.2, 2.5, C.SPROUT);

  // 11: Seamless Jagged Dark Ravine Cliff / Twisted Cypress Wall (collision=1 — NO bubble-wrap circle!)
  t[11].rect(0, 0, 16, 16, C.INK);
  t[11].rect(1, 0, 14, 7, C.BARK);
  t[11].hline(2, 11, 1, C.COBBLE);
  t[11].rect(3, 5, 10, 6, C.VIOLET);
  t[11].rect(1, 9, 13, 6, C.ESPRESSO);
  t[11].hline(4, 13, 10, C.COBBLE);

  // 12: Homeland Wildflowers & Olive Sprigs (non-colliding)
  t[12].rect(3, 6, 3, 2, C.SPROUT);
  t[12].set(4, 5, C.GOLD_HI);
  t[12].rect(10, 11, 3, 2, C.OLIVE);
  t[12].set(11, 10, C.ROSE);

  // 13: Soft Golden Courtyard Lantern Glow (non-colliding)
  t[13].oval(7.5, 7.5, 5.5, 4, C.SAND);
  t[13].oval(7.5, 7.5, 3, 2, C.GOLD_HI);

  // 14 & 15: Lit Father's House Banquet Gate Archway (Left & Right Pillars!)
  for (const [id, isLeft] of [[14, true], [15, false]]) {
    t[id].rect(isLeft ? 1 : 3, 0, 12, 16, C.STONE_HI);
    t[id].hline(isLeft ? 1 : 3, isLeft ? 12 : 14, 0, C.CREAM);
    const lx = isLeft ? 8 : 5;
    t[id].rect(lx, 4, 4, 6, C.GOLD);
    t[id].rect(lx + 1, 5, 2, 4, C.GOLD_HI);
    t[id].hline(lx, lx + 3, 3, C.BRONZE);
    t[id].rect(isLeft ? 2 : 4, 12, 10, 4, C.CRIMSON);
  }

  return makeSheetFrom16Tiles(t);
}

// ============================================================================
// 2. Stage 1~4 Map Layouts (20x60 = 1200 tiles, Refined per #30 & #31!)
// ============================================================================

const W = 20;
const H = 60;

function createEmptyLayers(defaultGround = 1) {
  return {
    ground: new Array(W * H).fill(defaultGround),
    props: new Array(W * H).fill(0),
    collision: new Array(W * H).fill(0),
  };
}

function setCell(layers, tx, ty, { ground, prop, solid }) {
  if (tx < 0 || tx >= W || ty < 0 || ty >= H) return;
  const idx = ty * W + tx;
  if (ground !== undefined) layers.ground[idx] = ground;
  if (prop !== undefined) layers.props[idx] = prop;
  if (solid !== undefined) layers.collision[idx] = solid ? 1 : 0;
}

function buildStage1Map() {
  const layers = createEmptyLayers(1);

  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const g = (x + y * 3) % 5 === 0 ? 2 : (x <= 3 || x >= 16) ? 5 : 1;
      setCell(layers, x, y, { ground: g, prop: 0, solid: false });

      // Central Royal Red Carpet (cols 8..11, gold borders at 7 & 12)
      if (x >= 8 && x <= 11 && y >= 3 && y <= 58) {
        setCell(layers, x, y, { ground: 3 });
      } else if ((x === 7 || x === 12) && y >= 3 && y <= 58) {
        setCell(layers, x, y, { ground: 4 });
      }

      // Seamless ashlar palace outer walls (cols 0..1 and 18..19) + top/bottom caps
      if (x <= 1 || x >= 18 || y === 59 || y <= 1) {
        setCell(layers, x, y, { ground: 5, prop: 8, solid: true });
      }
    }
  }

  // Royal Velvet Throne Dais (rows 2..8, cols 5..14) + Unreachable Golden Throne Velvet Rope Guard at row 8!
  for (let y = 2; y <= 8; y += 1) {
    for (let x = 5; x <= 14; x += 1) {
      setCell(layers, x, y, { ground: 7 });
    }
  }
  setCell(layers, 6, 4, { prop: 14, solid: true });
  setCell(layers, 13, 4, { prop: 15, solid: true });
  for (let x = 2; x <= 17; x += 1) {
    setCell(layers, x, 8, { prop: 11, solid: true });
  }

  // Colonnade pillars & braziers on rows that NEVER intersect patrol trajectories!
  for (const py of [15, 23, 35, 42, 51]) {
    setCell(layers, 4, py, { prop: 9, solid: true });
    setCell(layers, 15, py, { prop: 9, solid: true });
    setCell(layers, 5, py, { prop: 13, solid: false });
    setCell(layers, 14, py, { prop: 13, solid: false });
  }
  for (const by of [19, 28, 39, 47]) {
    setCell(layers, 3, by, { prop: 10, solid: true });
    setCell(layers, 16, by, { prop: 10, solid: true });
    setCell(layers, 9, by, { prop: 12, solid: false });
    setCell(layers, 10, by + 1, { prop: 12, solid: false });
  }

  // Mid-checkpoint medallion at y = 480 (row 30)
  for (let x = 8; x <= 11; x += 1) setCell(layers, x, 30, { ground: 6 });

  return {
    id: 'STAGE_1',
    title: '제1장: 먼 나라의 화려한 거리',
    width: W,
    height: H,
    tileSize: 16,
    tileset: '/assets/tiles/stage1_tiles.png',
    layers,
    spawn: { x: 160, y: 912 },
    midCheckpoint: { x: 160, y: 480 },
    goalY: 96,
    placements: [
      { id: 'throne_1', type: 'throne', x: 160, y: 96, behavior: 'static' },
      // Pulled onto/beside the inner red-carpet dodge lanes per @architect-planner #30!
      { id: 'chest_1', type: 'luxury_chest', x: 184, y: 760, behavior: 'static' },
      { id: 'friend_1', type: 'false_friend', x: 112, y: 712, behavior: 'patrol_x', minX: 88, maxX: 232, speed: 42 },
      { id: 'temptress_1', type: 'temptress', x: 204, y: 608, behavior: 'patrol_x', minX: 88, maxX: 232, speed: 46 },
      { id: 'chest_2', type: 'luxury_chest', x: 136, y: 544, behavior: 'static' },
      { id: 'friend_2', type: 'false_friend', x: 160, y: 432, behavior: 'patrol_x', minX: 88, maxX: 232, speed: 48 },
      { id: 'chest_3', type: 'luxury_chest', x: 188, y: 344, behavior: 'static' },
      { id: 'temptress_2', type: 'temptress', x: 112, y: 276, behavior: 'patrol_x', minX: 88, maxX: 232, speed: 50 },
      { id: 'friend_3', type: 'false_friend', x: 196, y: 200, behavior: 'patrol_x', minX: 88, maxX: 232, speed: 44 },
    ],
  };
}

function buildStage2Map() {
  const layers = createEmptyLayers(1);

  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const g = (x * 7 + y * 3) % 4 === 0 ? 2 : (x >= 8 && x <= 11) ? 3 : 1;
      setCell(layers, x, y, { ground: g, prop: 0, solid: false });
      if (x <= 1 || x >= 18 || y === 59 || y <= 1) {
        setCell(layers, x, y, { ground: 2, prop: x === 1 || x === 18 ? 9 : 8, solid: true });
      }
    }
  }

  // Organic rounded straw pockets along left/right pens where nourishing carob pods grow
  for (const [sx, sy] of [[4, 50], [15, 42], [4, 33], [15, 24], [5, 13]]) {
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) >= 3) continue;
        setCell(layers, sx + dx, sy + dy, { ground: 5, prop: dy === 1 && dx === 0 ? 12 : 0 });
      }
    }
  }

  // Fair cooperative chicane troughs & fences (leaving >= 6-8 tiles open width!)
  for (let x = 2; x <= 6; x += 1) setCell(layers, x, 45, { prop: x <= 4 ? 9 : 11, solid: true });
  for (let x = 13; x <= 17; x += 1) setCell(layers, x, 37, { prop: x >= 15 ? 9 : 11, solid: true });
  for (let x = 8; x <= 11; x += 1) setCell(layers, x, 26, { prop: 11, solid: true });
  for (let x = 2; x <= 5; x += 1) setCell(layers, x, 18, { prop: 10, solid: true });
  for (let x = 14; x <= 17; x += 1) setCell(layers, x, 18, { prop: 10, solid: true });

  // Mid-checkpoint at y = 480 (row 30)
  for (let x = 7; x <= 12; x += 1) setCell(layers, x, 30, { ground: 6, prop: 0, solid: false });

  // Framed Northern Pigpen Exit Gate (NO abrupt 8x6 beige rectangle! Fences funnel into gateposts 14/15 + sunlit dirt road!)
  for (let y = 2; y <= 7; y += 1) {
    // Barn/fence side enclosures outside the exit road
    for (let x = 2; x <= 6; x += 1) {
      if (y <= 5) setCell(layers, x, y, { ground: 1, prop: y === 5 ? 9 : 8, solid: true });
    }
    for (let x = 13; x <= 17; x += 1) {
      if (y <= 5) setCell(layers, x, y, { ground: 1, prop: y === 5 ? 9 : 8, solid: true });
    }
    // Natural 4-tile sunlit escape dirt road (cols 8..11) + timber plank curbs (cols 7, 12)
    setCell(layers, 7, y, { ground: 4, prop: y === 6 ? 14 : 0, solid: y <= 6 });
    setCell(layers, 12, y, { ground: 4, prop: y === 6 ? 15 : 0, solid: y <= 6 });
    for (let x = 8; x <= 11; x += 1) {
      setCell(layers, x, y, { ground: 7, prop: (y === 3 && (x === 8 || x === 11)) ? 12 : 0, solid: false });
    }
  }

  for (const [px, py, pid] of [[6, 52, 13], [13, 47, 12], [5, 28, 13], [14, 15, 12]]) {
    setCell(layers, px, py, { prop: pid, solid: false });
  }

  return {
    id: 'STAGE_2',
    title: '제2장: 돼지우리의 기근',
    width: W,
    height: H,
    tileSize: 16,
    tileset: '/assets/tiles/stage2_tiles.png',
    layers,
    spawn: { x: 160, y: 912 },
    midCheckpoint: { x: 160, y: 480 },
    goalY: 96,
    placements: [
      { id: 'carob_1', type: 'carob_pod', x: 72, y: 800, behavior: 'static' },
      { id: 'pig_1', type: 'pig', x: 160, y: 752, behavior: 'patrol_x', minX: 64, maxX: 256, speed: 50 },
      { id: 'carob_2', type: 'carob_pod', x: 240, y: 672, behavior: 'static' },
      // Fixed wander_box so pig_2 NEVER overlaps row 37 fence (y=592..608)!
      { id: 'pig_2', type: 'pig', x: 128, y: 640, behavior: 'wander_box', minX: 64, maxX: 196, minY: 620, maxY: 668, speed: 52 },
      { id: 'carob_3', type: 'carob_pod', x: 72, y: 528, behavior: 'static' },
      { id: 'creditor_1', type: 'creditor', x: 200, y: 448, behavior: 'patrol_x', minX: 64, maxX: 256, speed: 48 },
      { id: 'carob_4', type: 'carob_pod', x: 240, y: 384, behavior: 'static' },
      { id: 'pig_3', type: 'pig', x: 96, y: 336, behavior: 'patrol_x', minX: 56, maxX: 264, speed: 54 },
      { id: 'creditor_2', type: 'creditor', x: 160, y: 240, behavior: 'patrol_x', minX: 72, maxX: 248, speed: 50 },
      { id: 'carob_5', type: 'carob_pod', x: 88, y: 208, behavior: 'static' },
      { id: 'creditor_3', type: 'creditor', x: 160, y: 144, behavior: 'patrol_x', minX: 128, maxX: 192, speed: 46 },
    ],
  };
}

function buildStage3Map() {
  const layers = createEmptyLayers(1);

  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const g = (x + y * 2) % 3 === 0 ? 2 : 1;
      setCell(layers, x, y, { ground: g, prop: 0, solid: false });
      if (x <= 1 || x >= 18 || y === 59 || y <= 1) {
        setCell(layers, x, y, { ground: 1, prop: 8, solid: true });
      }
    }
  }

  // Winding Sandstone Flagstone Trail (cohesive tile 3 interior + tile 4 curb edges, curving past mirages & windbreaks!)
  for (let y = 8; y <= 58; y += 1) {
    let centerCol = 9; // default center (cols 8..11)
    if (y >= 41 && y <= 49) centerCol = 5;      // bends left toward mirage_1 around lower canyon windbreak!
    else if (y >= 22 && y <= 29) centerCol = 13; // bends right toward mirage_2 around upper canyon windbreak!
    else if (y === 50 || y === 40) centerCol = 7;
    else if (y === 30 || y === 21) centerCol = 11;

    setCell(layers, centerCol - 2, y, { ground: 4 });
    for (let dx = -1; dx <= 1; dx += 1) {
      setCell(layers, centerCol + dx, y, { ground: 3 });
    }
    setCell(layers, centerCol + 2, y, { ground: 4 });
  }

  // Soft Oasis Mirage Ripple Pools around mirage_1 (x=96, y=688 -> col 6, row 43) & mirage_2 (x=216, y=392 -> col 13, row 24)
  for (const [mx, my] of [[5, 43], [14, 24]]) {
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) >= 4) continue;
        if (mx + dx > 1 && mx + dx < 18) {
          setCell(layers, mx + dx, my + dy, { ground: 5 });
        }
      }
    }
  }

  // 3 Multi-Tile Sandstone Canyon Windbreak Outcrops (breaking straight x=160 highway + offering tactical wind shelter!)
  // Outcrop A (rows 44..45, cols 9..13 -> routes teams left past mirage_1 while keeping cols 2..8 wide open!)
  for (let y = 44; y <= 45; y += 1) {
    for (let x = 9; x <= 13; x += 1) {
      setCell(layers, x, y, { prop: y === 44 ? 8 : 9, solid: true });
    }
  }
  setCell(layers, 14, 45, { prop: 10, solid: true });

  // Outcrop B (rows 34..35, cols 3..6 -> tactical windbreak on left, cols 7..17 wide open!)
  for (let y = 34; y <= 35; y += 1) {
    for (let x = 3; x <= 6; x += 1) {
      setCell(layers, x, y, { prop: y === 34 ? 8 : 9, solid: true });
    }
  }
  setCell(layers, 7, 35, { prop: 10, solid: true });

  // Outcrop C (rows 24..25, cols 6..10 -> routes teams right past mirage_2 while keeping cols 11..17 wide open!)
  for (let y = 24; y <= 25; y += 1) {
    for (let x = 6; x <= 10; x += 1) {
      setCell(layers, x, y, { prop: y === 24 ? 8 : 9, solid: true });
    }
  }
  setCell(layers, 5, 25, { prop: 10, solid: true });

  // Quicksand sinkholes & scrub accents on outer margins
  for (const [qx, qy] of [[15, 52], [16, 52], [14, 15], [15, 15], [4, 15]]) {
    setCell(layers, qx, qy, { prop: 11, solid: true });
  }
  for (const [sx, sy] of [[4, 53], [15, 38], [3, 28], [8, 13]]) {
    setCell(layers, sx, sy, { prop: 12, solid: false });
  }

  // Mid-checkpoint at y = 480 (row 30)
  for (let x = 8; x <= 11; x += 1) setCell(layers, x, 30, { ground: 6, prop: 0, solid: false });

  // Warm Judean Sandstone Repentance Ridge (rows 2..7, y <= 112) + Dawn Milestone Altar Glow!
  for (let y = 2; y <= 7; y += 1) {
    for (let x = 4; x <= 15; x += 1) {
      setCell(layers, x, y, { ground: 7, prop: 0, solid: false });
    }
  }
  setCell(layers, 9, 4, { prop: 13, solid: false });
  setCell(layers, 10, 4, { prop: 13, solid: false });
  setCell(layers, 5, 7, { prop: 14, solid: true });
  setCell(layers, 14, 7, { prop: 15, solid: true });
  for (let x = 2; x <= 4; x += 1) setCell(layers, x, 7, { prop: 9, solid: true });
  for (let x = 15; x <= 17; x += 1) setCell(layers, x, 7, { prop: 9, solid: true });

  return {
    id: 'STAGE_3',
    title: '제3장: 광야의 모래폭풍과 신기루',
    width: W,
    height: H,
    tileSize: 16,
    tileset: '/assets/tiles/stage3_tiles.png',
    layers,
    spawn: { x: 160, y: 912 },
    midCheckpoint: { x: 160, y: 480 },
    goalY: 96,
    placements: [
      // Positioned right alongside the windbreak detour lanes so players are genuinely tempted!
      { id: 'mirage_1', type: 'mirage_house', x: 96, y: 688, behavior: 'static' },
      { id: 'mirage_2', type: 'mirage_house', x: 216, y: 392, behavior: 'static' },
    ],
  };
}

function buildStage4Map() {
  const layers = createEmptyLayers(1);

  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const wave = ((x * 5 + 3) % 3) - 1;
      let g = 1;
      if (y > 40 + wave) {
        g = (x >= 7 && x <= 12) ? 1 : 2;
      } else if (y > 17 + wave) {
        g = (x >= 7 && x <= 12) ? 3 : ((x + y) % 2 === 0 ? 2 : 1);
      } else if (y > 8) {
        g = (x >= 6 && x <= 13) ? 3 : 5;
      } else {
        g = (x >= 5 && x <= 14) ? 7 : 5;
      }
      setCell(layers, x, y, { ground: g, prop: 0, solid: false });

      // Staggered organic cliff/rock/olive border walls (ZERO identical bubble-wrap columns!)
      if (x <= 1 || x >= 18 || y === 59 || y <= 1) {
        let borderProp = 8;
        if (y > 11) {
          const hash = (x * 13 + y * 7) % 5;
          borderProp = hash === 0 ? 9 : hash === 1 && y < 38 ? 10 : 11;
        }
        setCell(layers, x, y, { ground: y <= 12 ? 5 : 2, prop: borderProp, solid: true });
      }
    }
  }

  // Organic irregular rock/tree projections along col 2 & col 17 so ravine never looks like straight ruler lines!
  for (const [rx, ry, pid] of [
    [2, 53, 9], [17, 49, 11], [2, 42, 11], [17, 38, 9],
    [2, 33, 9], [17, 29, 10], [2, 21, 10], [17, 19, 9],
  ]) {
    setCell(layers, rx, ry, { prop: pid, solid: true });
  }

  // Lush Ancient Olive Grove & Warm Lanterns welcoming the prodigal in rows 4..17!
  for (const [ox, oy] of [
    [3, 16], [16, 16], [4, 13], [15, 13], [3, 10], [16, 10], [3, 4], [16, 4],
  ]) {
    setCell(layers, ox, oy, { ground: 5, prop: 10, solid: true });
  }

  // Father's House Lit Banquet Gate at row 6 (y = 96) — wide central opening cols 7..12!
  for (let x = 2; x <= 5; x += 1) setCell(layers, x, 6, { prop: 8, solid: true });
  for (let x = 14; x <= 17; x += 1) setCell(layers, x, 6, { prop: 8, solid: true });
  setCell(layers, 6, 6, { prop: 14, solid: true });
  setCell(layers, 13, 6, { prop: 15, solid: true });

  // Warm golden lantern pools & wildflowers (subtle, keeping Father & Banquet Table focal!)
  for (const [lx, ly] of [[7, 7], [12, 7], [7, 11], [12, 11], [8, 4], [11, 4]]) {
    setCell(layers, lx, ly, { prop: 13, solid: false });
  }
  for (const [fx, fy] of [[5, 15], [14, 15], [5, 11], [14, 11], [6, 17], [13, 17]]) {
    setCell(layers, fx, fy, { prop: 12, solid: false });
  }

  // Mid-checkpoint at y = 480 (row 30)
  for (let x = 8; x <= 11; x += 1) setCell(layers, x, 30, { ground: 6, prop: 0, solid: false });

  return {
    id: 'STAGE_4',
    title: '제4장: 집으로 가는 길, 아버지의 품',
    width: W,
    height: H,
    tileSize: 16,
    tileset: '/assets/tiles/stage4_tiles.png',
    layers,
    spawn: { x: 160, y: 912 },
    midCheckpoint: { x: 160, y: 480 },
    goalY: 96,
    placements: [
      { id: 'banquet_1', type: 'banquet_table', x: 160, y: 56, behavior: 'static' },
      { id: 'father_gate', type: 'father', x: 160, y: 88, behavior: 'static' },
      // South Early Zone (y > 640): sparse dodgeable accuser shadows
      { id: 'shadow_1', type: 'accuser_shadow', x: 112, y: 800, behavior: 'patrol_x', minX: 64, maxX: 256, speed: 40 },
      { id: 'shadow_2', type: 'accuser_shadow', x: 208, y: 704, behavior: 'patrol_x', minX: 64, maxX: 256, speed: 44 },
      // Middle & Pre-Climax Escalation Zone (260 <= y <= 640): intensifying guilt whispers before y=224 encirclement!
      { id: 'shadow_3', type: 'accuser_shadow', x: 96, y: 576, behavior: 'patrol_x', minX: 64, maxX: 256, speed: 54 },
      { id: 'shadow_4', type: 'accuser_shadow', x: 160, y: 432, behavior: 'orbit', centerX: 160, centerY: 432, radius: 42, angularSpeed: 1.8, phase: 0 },
      { id: 'shadow_5', type: 'accuser_shadow', x: 160, y: 432, behavior: 'orbit', centerX: 160, centerY: 432, radius: 42, angularSpeed: 1.8, phase: 3.1416 },
      { id: 'shadow_6', type: 'accuser_shadow', x: 224, y: 360, behavior: 'patrol_x', minX: 64, maxX: 256, speed: 58 },
      { id: 'shadow_7', type: 'accuser_shadow', x: 104, y: 308, behavior: 'patrol_x', minX: 64, maxX: 256, speed: 60 },
      { id: 'shadow_8', type: 'accuser_shadow', x: 196, y: 264, behavior: 'patrol_x', minX: 72, maxX: 248, speed: 62 },
    ],
  };
}

// ============================================================================
// 3. Automated 2-Tile-Wide Cooperative BFS + Entity Trajectory Collision Assertions!
// ============================================================================

function assertBoxClearOfSolidTiles(map, aabb, label) {
  const tx0 = Math.max(0, Math.floor(aabb.left / 16));
  const tx1 = Math.min(map.width - 1, Math.floor((aabb.right - 0.001) / 16));
  const ty0 = Math.max(0, Math.floor(aabb.top / 16));
  const ty1 = Math.min(map.height - 1, Math.floor((aabb.bottom - 0.001) / 16));

  for (let ty = ty0; ty <= ty1; ty += 1) {
    for (let tx = tx0; tx <= tx1; tx += 1) {
      if (map.layers.collision[ty * map.width + tx] === 1) {
        const tileBox = { left: tx * 16, right: (tx + 1) * 16, top: ty * 16, bottom: (ty + 1) * 16 };
        if (aabbOverlap(aabb, tileBox)) {
          throw new Error(`${map.id}: placement ${label} overlaps solid collision tile (${tx}, ${ty})!`);
        }
      }
    }
  }
}

function verifyPlacementTrajectories(map) {
  for (const p of map.placements) {
    const hb = ENTITY_HITBOXES[p.type];
    if (!hb) throw new Error(`${map.id}: unknown placement type ${p.type}`);

    if (p.behavior === 'static') {
      assertBoxClearOfSolidTiles(map, getWorldAABB(p.x, p.y, hb), `${p.id} (static)`);
    } else if (p.behavior === 'patrol_x') {
      for (let x = p.minX; x <= p.maxX; x += 4) {
        assertBoxClearOfSolidTiles(map, getWorldAABB(x, p.y, hb), `${p.id} (patrol_x=${x})`);
      }
      assertBoxClearOfSolidTiles(map, getWorldAABB(p.maxX, p.y, hb), `${p.id} (patrol_x=${p.maxX})`);
    } else if (p.behavior === 'patrol_y') {
      for (let y = p.minY; y <= p.maxY; y += 4) {
        assertBoxClearOfSolidTiles(map, getWorldAABB(p.x, y, hb), `${p.id} (patrol_y=${y})`);
      }
    } else if (p.behavior === 'wander_box') {
      for (let y = p.minY; y <= p.maxY; y += 4) {
        for (let x = p.minX; x <= p.maxX; x += 4) {
          assertBoxClearOfSolidTiles(map, getWorldAABB(x, y, hb), `${p.id} (wander_box ${x},${y})`);
        }
      }
    } else if (p.behavior === 'orbit') {
      for (let deg = 0; deg < 360; deg += 10) {
        const rad = (deg * Math.PI) / 180;
        const ox = p.centerX + Math.cos(rad) * p.radius;
        const oy = p.centerY + Math.sin(rad) * p.radius;
        assertBoxClearOfSolidTiles(map, getWorldAABB(ox, oy, hb), `${p.id} (orbit deg=${deg})`);
      }
    }
  }
}

function verifyCooperativePassability(map) {
  const { width, height, layers } = map;
  if (layers.ground.length !== 1200 || layers.props.length !== 1200 || layers.collision.length !== 1200) {
    throw new Error(`${map.id}: layer arrays must be exactly length 1200`);
  }
  if (layers.ground.some((g) => g < 1 || g > 15)) {
    throw new Error(`${map.id}: ground layer must strictly use tile IDs 1..15`);
  }

  verifyPlacementTrajectories(map);

  const canStand2x2 = (tx, ty) => {
    if (tx < 0 || tx + 1 >= width || ty < 0 || ty + 1 >= height) return false;
    return (
      layers.collision[ty * width + tx] === 0 &&
      layers.collision[ty * width + (tx + 1)] === 0 &&
      layers.collision[(ty + 1) * width + tx] === 0 &&
      layers.collision[(ty + 1) * width + (tx + 1)] === 0
    );
  };

  const startTx = Math.floor(map.spawn.x / 16) - 1;
  const startTy = Math.floor(map.spawn.y / 16) - 1;
  if (!canStand2x2(startTx, startTy)) {
    throw new Error(`${map.id}: spawn ${JSON.stringify(map.spawn)} is blocked!`);
  }

  const visited = new Set();
  const queue = [[startTx, startTy]];
  visited.add(`${startTx},${startTy}`);

  while (queue.length > 0) {
    const [cx, cy] = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      const key = `${nx},${ny}`;
      if (!visited.has(key) && canStand2x2(nx, ny)) {
        visited.add(key);
        queue.push([nx, ny]);
      }
    }
  }

  const midTx = Math.floor(map.midCheckpoint.x / 16) - 1;
  const midTy = Math.floor(map.midCheckpoint.y / 16) - 1;
  if (!visited.has(`${midTx},${midTy}`)) {
    throw new Error(`${map.id}: midCheckpoint is NOT reachable with 32px clearance!`);
  }

  const targetTy = map.id === 'STAGE_1' ? 9 : Math.floor(map.goalY / 16);
  let reachedNorth = false;
  for (let tx = 2; tx < width - 3; tx += 1) {
    if (visited.has(`${tx},${targetTy}`)) {
      reachedNorth = true;
      break;
    }
  }
  if (!reachedNorth) {
    throw new Error(`${map.id}: northern target row ${targetTy} is NOT reachable with 32px clearance!`);
  }
}

// ============================================================================
// 4. Composite Full Map Preview Renderer (320x960 PNG with tiles + props + sprites + markers)
// ============================================================================

function loadPngSync(filePath) {
  return PNG.sync.read(fs.readFileSync(filePath));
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

function drawDashedHLine(png, x1, x2, y, rgb) {
  if (y < 0 || y >= png.height) return;
  for (let x = Math.max(0, x1); x <= Math.min(png.width - 1, x2); x += 1) {
    if (Math.floor(x / 4) % 2 === 1) continue;
    const idx = (y * png.width + x) * 4;
    png.data[idx] = rgb[0];
    png.data[idx + 1] = rgb[1];
    png.data[idx + 2] = rgb[2];
    png.data[idx + 3] = 255;
  }
}

function renderMapPreview(map, tileSheetPng, manifest, spritePngs) {
  const out = new PNG({ width: map.width * 16, height: map.height * 16 });

  for (let ty = 0; ty < map.height; ty += 1) {
    for (let tx = 0; tx < map.width; tx += 1) {
      const idx = ty * map.width + tx;
      const gId = map.layers.ground[idx];
      const pId = map.layers.props[idx];

      if (gId > 0) {
        blitSubPng(out, tileSheetPng, (gId % 8) * 16, Math.floor(gId / 8) * 16, 16, 16, tx * 16, ty * 16);
      }
      if (pId > 0) {
        blitSubPng(out, tileSheetPng, (pId % 8) * 16, Math.floor(pId / 8) * 16, 16, 16, tx * 16, ty * 16);
      }
    }
  }

  drawDashedHLine(out, 32, 288, map.spawn.y, [184, 212, 116]);
  drawDashedHLine(out, 32, 288, map.midCheckpoint.y, [255, 240, 153]);
  drawDashedHLine(out, 32, 288, map.goalY, [242, 141, 133]);
  if (map.id === 'STAGE_1') drawDashedHLine(out, 32, 288, 176, [209, 73, 73]);
  if (map.id === 'STAGE_3') drawDashedHLine(out, 32, 288, 112, [168, 224, 232]);
  if (map.id === 'STAGE_4') drawDashedHLine(out, 32, 288, 224, [242, 141, 133]);

  const drawList = map.placements.map((p) => {
    let px = p.x;
    let py = p.y;
    if (p.behavior === 'orbit') {
      px = Math.round(p.centerX + Math.cos(p.phase || 0) * p.radius);
      py = Math.round(p.centerY + Math.sin(p.phase || 0) * p.radius);
    } else if (p.behavior === 'patrol_x') {
      drawDashedHLine(out, p.minX, p.maxX, p.y, [168, 224, 232]);
    }
    return { type: p.type, x: px, y: py, row: 0 };
  });

  drawList.push({
    type: map.id === 'STAGE_1' ? 'prodigal_rich' : 'prodigal_ragged',
    x: map.spawn.x,
    y: map.spawn.y,
    row: 3,
  });

  drawList.sort((a, b) => a.y - b.y);

  for (const item of drawList) {
    const meta = manifest.sprites[item.type];
    const spPng = spritePngs[item.type];
    if (!meta || !spPng) continue;
    const srcRow = Math.min(item.row || 0, meta.rows - 1);
    blitSubPng(
      out,
      spPng,
      0,
      srcRow * meta.frameHeight,
      meta.frameWidth,
      meta.frameHeight,
      Math.round(item.x - meta.anchor.x),
      Math.round(item.y - meta.anchor.y)
    );
  }

  return out;
}

function main() {
  const tileSheets = [
    buildStage1Tiles(),
    buildStage2Tiles(),
    buildStage3Tiles(),
    buildStage4Tiles(),
  ];

  tileSheets.forEach((sheet, idx) => sheet.saveBothNames(idx + 1));

  const maps = [
    buildStage1Map(),
    buildStage2Map(),
    buildStage3Map(),
    buildStage4Map(),
  ];

  fs.mkdirSync(OUT_MAPS, { recursive: true });
  fs.mkdirSync(OUT_PREVIEW, { recursive: true });

  const manifest = JSON.parse(
    fs.readFileSync(path.join(SPRITES_DIR, 'sprites-manifest.json'), 'utf8')
  );
  const spritePngs = {};
  for (const key of Object.keys(manifest.sprites)) {
    spritePngs[key] = loadPngSync(path.join(SPRITES_DIR, `${key}.png`));
  }

  for (let i = 0; i < maps.length; i += 1) {
    const map = maps[i];
    verifyCooperativePassability(map);

    fs.writeFileSync(
      path.join(OUT_MAPS, `stage${i + 1}.json`),
      `${JSON.stringify(map, null, 2)}\n`,
      'utf8'
    );

    const tilePng = tileSheets[i].toPNG();
    const previewPng = renderMapPreview(map, tilePng, manifest, spritePngs);
    fs.writeFileSync(
      path.join(OUT_PREVIEW, `stage${i + 1}-map-preview.png`),
      PNG.sync.write(previewPng)
    );
  }

  console.log('Generated refined stage1..4 tilesets, verified zero solid-tile overlaps & 2-4P passability, and rendered stage1..4-map-preview.png');
}

main();
