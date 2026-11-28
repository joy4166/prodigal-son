// scripts/generate-maps.mjs
// V2.1 Procedural 8-Tileset, 8 Winding 48x48 2D Map JSON, Exposed-Boundary Wall Renderer & True Grid-BFS Proof Generator
// Pure Node.js ESM using pngjs — strictly adheres to docs/ART_BIBLE.md v2.1 & docs/MASTER_PLAN.md v2.1.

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

// Authoritative V2.1 Entity Hitboxes (MASTER_PLAN.md v2.1 §2.3 & ART_BIBLE.md v2.1 §3.1 byte-for-byte)
const V2_HITBOXES = Object.freeze({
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
  switch_plate:     { offsetX: -8,  offsetY: -8,  width: 16, height: 12 },
  gate_door:        { offsetX: -16, offsetY: -14, width: 32, height: 16 },
  crumble_tile:     { offsetX: -7,  offsetY: -7,  width: 14, height: 14 },
  trap_ambush:      { offsetX: -8,  offsetY: -8,  width: 16, height: 16 },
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
// 1. Eight Sub-Stage Tilesets (0..15 Contract, Chapter-Bespoke NDS Wall Masses!)
//    ART_BIBLE.md v2.1 §1.1 & §5.1 + @art-director #72 Refinements:
//    - Tiles 1..7: Calm, low-contrast walkable floors + staggered flagstone tile 7!
//    - Tiles 8..9: Chapter-bespoke seamless NDS 3/4 wall masses (palace slate, temple ashlar,
//                  pigpen mud-brick & timber rails, cracked clay & scrub, stratified sandstone
//                  mesa strata, jagged dusk crags, and lush overlapping olive-grove canopies!).
// ============================================================================

function paintChapterWallPair(t8, t9, theme) {
  switch (theme.wallStyle) {
    case 'palace_slate': {
      // STAGE_1_1: Coursed night-slate palace roof tiles & deep mulberry eaves (zero #5BA3C2 blobs!)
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
      // STAGE_1_2: Grand limestone temple coursed ashlar stone blocks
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
      // STAGE_2_1: Packed sun-dried mud-brick embankments (t8) + weathered timber fence courses (t9)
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

      // Horizontal weathered timber pigpen rails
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
      // STAGE_2_2: Sun-baked cracked famine clay (t8) + dry desert scrub tufts (t9)
      t8.rect(0, 0, 16, 16, C.MUD);
      t8.rect(2, 2, 5, 3, C.WOOD);
      t8.rect(10, 9, 5, 3, C.WOOD);
      // Diagonal drought fissures
      for (let i = 0; i < 6; i += 1) {
        t8.set(2 + i, 5 + Math.floor(i / 2), C.ESPRESSO);
        t8.set(8 + i, 12 - Math.floor(i / 2), C.ESPRESSO);
      }
      t8.set(5, 8, C.ESPRESSO);
      t8.set(5, 9, C.ESPRESSO);
      t8.hline(3, 6, 2, C.OCHRE);
      t8.hline(10, 13, 9, C.OCHRE);

      t9.blit(t8, 0, 0);
      // Withered thorn/scrub tuft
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
      // STAGE_3_1 & STAGE_3_2: Natural 3-to-4px thick Judean sandstone mesa strata with stepped rock shelves (zero 1px scanlines!)
      t8.rect(0, 0, 16, 4, C.WOOD);
      t8.rect(0, 4, 16, 4, C.MUD);
      t8.rect(0, 8, 16, 5, C.WOOD);
      t8.rect(0, 13, 16, 3, C.BARK);
      // Stepped sunlit sandstone ledges & vertical rock joints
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
      // STAGE_4_1: Jagged dark slate ravine crags (diagonal angular rock facets)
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
      // STAGE_4_2: Lush overlapping olive-grove leaf canopy clusters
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
      t9.set(11, 6, C.ROSE); // Tiny spring blossom accent
      break;
    }
  }
}

function buildSubStageTileset(theme) {
  const t = Array.from({ length: 16 }, () => new TileCanvas(16, 16));

  // 1: Calm Walkable Ground A (soft low-contrast cluster)
  t[1].rect(0, 0, 16, 16, theme.floorA);
  t[1].rect(3, 4, 3, 2, theme.floorAccent);
  t[1].rect(11, 11, 3, 2, theme.floorAccent);

  // 2: Calm Walkable Ground B (subtle variation)
  t[2].rect(0, 0, 16, 16, theme.floorA);
  t[2].oval(6, 10, 2.5, 1.5, theme.floorB);
  t[2].rect(10, 3, 3, 2, theme.floorAccent);

  // 3: Main Path / Carpet / Road Tile (low internal contrast, smooth directional guide)
  t[3].rect(0, 0, 16, 16, theme.road);
  t[3].hline(2, 6, 4, theme.roadShade);
  t[3].hline(9, 13, 12, theme.roadShade);

  // 4: Road Curb / Carpet Trim Tile
  t[4].rect(0, 0, 16, 16, theme.curb);
  t[4].rect(2, 2, 12, 12, theme.road);
  t[4].hline(2, 13, 2, theme.curbHi);

  // 5: Secondary Theme Floor (plaza / straw / oasis ripple / northern sand ridge / olive grass)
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

  // 6: Checkpoint Beacon Medallion Floor Tile
  t[6].blit(t[3], 0, 0);
  t[6].oval(7.5, 7.5, 5.5, 5.5, C.GOLD_SH);
  t[6].oval(7.5, 7.5, 3.8, 3.8, C.GOLD);
  t[6].oval(7.5, 7.5, 1.8, 1.8, C.GOLD_HI);

  // 7: Staggered Judean Flagstone Sanctuary / Dais / Ridge / Courtyard Tile (ZERO notebook-ruled lines!)
  t[7].rect(0, 0, 16, 16, theme.goalFloor);
  // Staggered ashlar mortar seams (2 courses per 16px with vertical cross-joints)
  t[7].hline(0, 15, 7, theme.goalSeam);
  t[7].hline(0, 15, 15, theme.goalSeam);
  t[7].vline(8, 0, 6, theme.goalSeam);
  t[7].vline(3, 8, 14, theme.goalSeam);
  t[7].vline(12, 8, 14, theme.goalSeam);
  // Warm sunlit top-left flagstone bevels
  t[7].hline(1, 6, 1, theme.goalHi);
  t[7].hline(10, 14, 1, theme.goalHi);
  t[7].hline(5, 10, 9, theme.goalHi);

  // 8 & 9: Chapter-Bespoke Seamless NDS 3/4 Wall / Cliff / Canopy Masses!
  paintChapterWallPair(t[8], t[9], theme);

  // 10: Natural Landmark Obstacle A — Golden Brazier / Standalone Canyon Windbreak Boulder / Ancient Olive Tree (collision: 1)
  if (theme.treeStyle === 'brazier') {
    t[10].blit(t[8], 0, 0);
    t[10].oval(7.5, 13.5, 5, 2, C.ESPRESSO);
    t[10].oval(7.5, 6.5, 4.2, 4.5, C.CRIMSON);
    t[10].oval(7.5, 6.5, 3.0, 3.4, C.GOLD);
    t[10].oval(7.5, 7.0, 1.6, 2.2, C.GOLD_HI);
    t[10].rect(4, 10, 8, 4, C.GOLD_SH);
    t[10].hline(3, 12, 10, C.GOLD);
  } else if (theme.treeStyle === 'boulder') {
    // Sculpted sandstone windbreak boulder over canyon sand (works both inside canyon shelter pockets & cliff rims!)
    t[10].rect(0, 0, 16, 16, theme.floorA);
    t[10].oval(8, 12.5, 6.5, 2.5, C.BARK);
    t[10].oval(7.5, 8.5, 6.5, 5.5, C.MUD);
    t[10].oval(7.2, 7.5, 5.4, 4.3, C.WOOD);
    t[10].oval(6.2, 6.0, 3.8, 2.8, C.OCHRE);
    t[10].hline(4, 8, 4, C.SAND);
    t[10].hline(5, 7, 3, C.CREAM);
  } else {
    // Ancient Olive / Cypress Tree
    t[10].blit(t[8], 0, 0);
    t[10].rect(6, 10, 4, 5, C.MUD);
    t[10].oval(7.5, 6.5, 6.8, 5.5, C.FOLIAGE);
    t[10].oval(7.5, 6, 5.4, 4.4, C.OLIVE);
    t[10].oval(6, 4.5, 3, 2.4, C.SPROUT);
  }

  // 11: Natural Obstacle B — Velvet Rope Stanchion / Wooden Mud Trough / Rock Crag (collision: 1)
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
    // Wooden Pigpen Mud Trough filled with slop/bran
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

  // 12: Non-colliding Floor Accent A (warm golden lantern glow pool)
  t[12].oval(7.5, 7.5, 5.2, 3.8, theme.glowOuter);
  t[12].oval(7.5, 7.5, 2.8, 2.0, theme.glowInner);

  // 13: Non-colliding Floor Accent B (straw wisps / leeward sand ripples / spring wildflowers)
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

  // 14 & 15: Archway Choke Left & Right Stone Jamb Pillars (collision: 1)
  for (const [id, isLeft] of [[14, true], [15, false]]) {
    t[id].blit(t[8], 0, 0);
    t[id].rect(2, 1, 12, 14, C.STONE_HI);
    t[id].hline(2, 13, 1, C.CREAM);
    t[id].hline(2, 13, 14, C.COBBLE);
    const lx = isLeft ? 9 : 4;
    t[id].rect(lx, 4, 3, 5, C.GOLD);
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
    treeStyle: 'brazier', stanchion: true,
    glowOuter: C.OCHRE, glowInner: C.GOLD_HI, speckleA: C.ROSE, speckleB: C.GOLD,
  },
  STAGE_1_2: {
    wallStyle: 'temple_ashlar',
    floorA: C.STONE_HI, floorB: C.SKIN_HI, floorAccent: C.RAG,
    road: C.WINE, roadShade: C.MULBERRY, curb: C.OCHRE, curbHi: C.GOLD,
    altFloor: C.SKIN_HI, altAccent: C.STONE_HI,
    goalFloor: C.WINE, goalHi: C.ROSE, goalSeam: C.MULBERRY,
    treeStyle: 'brazier', stanchion: true,
    glowOuter: C.SAND, glowInner: C.GOLD_HI, speckleA: C.ROSE, speckleB: C.GOLD,
  },
  STAGE_2_1: {
    wallStyle: 'pigpen_timber',
    floorA: C.MUD, floorB: C.BARK, floorAccent: C.BARK,
    road: C.BARK, roadShade: C.ESPRESSO, curb: C.WOOD, curbHi: C.OCHRE,
    altFloor: C.WOOD, altAccent: C.OCHRE,
    goalFloor: C.OCHRE, goalHi: C.SAND, goalSeam: C.WOOD,
    treeStyle: 'boulder', trough: true,
    glowOuter: C.WOOD, glowInner: C.SAND, speckleA: C.OCHRE, speckleB: C.SAND,
  },
  STAGE_2_2: {
    wallStyle: 'cracked_clay',
    floorA: C.WOOD, floorB: C.MUD, floorAccent: C.MUD,
    road: C.MUD, roadShade: C.BARK, curb: C.OCHRE, curbHi: C.SAND,
    altFloor: C.SAND, altAccent: C.OCHRE,
    goalFloor: C.SAND, goalHi: C.CREAM, goalSeam: C.OCHRE,
    treeStyle: 'boulder', trough: false,
    glowOuter: C.OCHRE, glowInner: C.GOLD_HI, speckleA: C.SAND, speckleB: C.CREAM,
  },
  STAGE_3_1: {
    wallStyle: 'sandstone_strata',
    floorA: C.SAND, floorB: C.OCHRE, floorAccent: C.OCHRE,
    road: C.OCHRE, roadShade: C.WOOD, curb: C.WOOD, curbHi: C.SAND,
    altFloor: C.SAND, altAccent: C.CREAM, oasisWave: true,
    // Warm sunlit Judean sandstone goal slabs (#FFF6E3 / #F2D28B / #D9A85B — zero concrete grey!)
    goalFloor: C.SAND, goalHi: C.CREAM, goalSeam: C.OCHRE,
    treeStyle: 'boulder', trough: false,
    glowOuter: C.GOLD, glowInner: C.GOLD_HI, speckleA: C.WOOD, speckleB: C.CREAM,
  },
  STAGE_3_2: {
    wallStyle: 'sandstone_strata',
    floorA: C.SAND, floorB: C.CREAM, floorAccent: C.OCHRE,
    road: C.OCHRE, roadShade: C.WOOD, curb: C.STONE_HI, curbHi: C.CREAM,
    altFloor: C.SAND, altAccent: C.CYAN, oasisWave: true,
    // Warm sunlit Judean limestone Repentance Ridge slabs (#FFF6E3 / #F2D28B / #D9A85B!)
    goalFloor: C.SKIN_HI, goalHi: C.CREAM, goalSeam: C.OCHRE,
    treeStyle: 'boulder', trough: false,
    glowOuter: C.GOLD, glowInner: C.GOLD_HI, speckleA: C.WOOD, speckleB: C.CREAM,
  },
  STAGE_4_1: {
    wallStyle: 'jagged_crag',
    floorA: C.COBBLE, floorB: C.BARK, floorAccent: C.BARK,
    road: C.RAG, roadShade: C.COBBLE, curb: C.COBBLE, curbHi: C.STONE_HI,
    altFloor: C.BARK, altAccent: C.VIOLET,
    goalFloor: C.SKIN_HI, goalHi: C.CREAM, goalSeam: C.RAG,
    treeStyle: 'olive', trough: false,
    glowOuter: C.OCHRE, glowInner: C.GOLD_HI, speckleA: C.SPROUT, speckleB: C.OLIVE,
  },
  STAGE_4_2: {
    wallStyle: 'olive_canopy',
    floorA: C.RAG, floorB: C.COBBLE, floorAccent: C.COBBLE,
    road: C.STONE_HI, roadShade: C.RAG, curb: C.OLIVE, curbHi: C.SPROUT,
    altFloor: C.OLIVE, altAccent: C.CYPRESS,
    // Staggered warm cream limestone flagstones (#FFF6E3 / #F5DEC0 subtle mortar + #FFF099 highlight!)
    goalFloor: C.CREAM, goalHi: C.GOLD_HI, goalSeam: C.SKIN_HI,
    treeStyle: 'olive', trough: false, wildflowers: true,
    glowOuter: C.GOLD, glowInner: C.GOLD_HI, speckleA: C.SPROUT, speckleB: C.ROSE,
  },
};

// ============================================================================
// 2. Collision-Proof 48x48 (768x768px) 2D Winding Maze, Organic Bays & Windbreaks
// ============================================================================

const MAP_W = 48;
const MAP_H = 48;
const MACRO_COORDS = [6, 15, 24, 33, 42]; // Centerlines: base corridor occupies [c-2 .. c+1] (64px)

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

/**
 * Organicizes natural cliff/mud/canopy edges (STAGE_2_1 .. STAGE_4_2) so natural maps
 * have stepped/chamfered rock banks & side pockets instead of CAD-ruler straight lines,
 * while strictly preserving >= 2 solid tiles between non-adjacent corridors (zero leaks!).
 */
function organicizeNaturalCorridors(layers, protectedGateRows) {
  const orig = [...layers.collision];
  const isOrigOpen = (x, y) => x >= 0 && x < MAP_W && y >= 0 && y < MAP_H && orig[y * MAP_W + x] === 0;

  for (let ty = 2; ty < MAP_H - 2; ty += 1) {
    for (let tx = 2; tx < MAP_W - 2; tx += 1) {
      if (orig[ty * MAP_W + tx] !== 1) continue;
      if (protectedGateRows.has(`${tx},${ty}`)) continue;

      // Count orthogonal open neighbors in original carve
      const nOpen = isOrigOpen(tx, ty - 1);
      const sOpen = isOrigOpen(tx, ty + 1);
      const wOpen = isOrigOpen(tx - 1, ty);
      const eOpen = isOrigOpen(tx + 1, ty);
      const orthoCount = (nOpen ? 1 : 0) + (sOpen ? 1 : 0) + (wOpen ? 1 : 0) + (eOpen ? 1 : 0);

      // Only erode 1-tile bays along straight wall runs where the opposite 2 tiles deeper into the wall are solid!
      if (orthoCount !== 1) continue;

      // Smooth 3-to-6 tile wide low-frequency natural cliff/riverbank shelves (ZERO 1-tile castle battlements!)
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

/**
 * Carves a widened Stage 3 Canyon Windbreak Shelter Pocket & places a 2-tile sandstone boulder
 * outcrop (`prop: 10, solid: true`) with leeward sand-ripple shelter floor (`prop: 13`) right behind it,
 * while leaving >= 3 tiles (48px >= 32px) unobstructed passability on the main canyon lane!
 */
function carveWindbreakPocket(layers, { orient, gx, gy, offsetTiles = 0, side = 1 }) {
  const cx = macroToTile(gx);
  const cy = macroToTile(gy);

  if (orient === 'V') {
    const midY = cy + offsetTiles;
    const bx = side < 0 ? cx - 3 : cx + 2; // 1-tile bay on `side`
    const x0 = side < 0 ? cx - 4 : cx - 2;
    const x1 = side < 0 ? cx + 1 : cx + 3;
    carveRect(layers, x0, midY - 2, x1, midY + 2, (tx) => (tx === cx - 1 || tx === cx ? 3 : 1), true);
    // 1x2 Sandstone Boulder Windbreak Outcrop + cozy leeward shelter alcove above/below & behind it!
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
 * Widens a small 1-tile side bay for a stationary hazard (`wine_table`, `luxury_chest`, `cactus`)
 * so teams ALWAYS have a clean >= 32px (>= 28px) dodgeable lane past its hitbox!
 */
function carveSideHazardBay(layers, gx, gy, orient, side = 1) {
  const cx = macroToTile(gx);
  const cy = macroToTile(gy);
  if (orient === 'H') {
    const ty = side < 0 ? cy - 3 : cy + 2;
    carveRect(layers, cx - 2, Math.min(cy - 2, ty), cx + 1, Math.max(cy + 1, ty), (_x, y) => (y === cy - 1 || y === cy ? 3 : 1), true);
    return { x: cx * 16 - 8, y: side < 0 ? (cy - 2) * 16 - 2 : (cy + 2) * 16 + 2 };
  }
  const tx = side < 0 ? cx - 3 : cx + 2;
  carveRect(layers, Math.min(cx - 2, tx), cy - 2, Math.max(cx + 1, tx), cy + 1, (x) => (x === cx - 1 || x === cx ? 3 : 1), true);
  return { x: side < 0 ? (cx - 2) * 16 - 2 : (cx + 2) * 16 + 2, y: cy * 16 - 4 };
}

function installNorthSouthGateChoke(layers, gFrom, gTo, gateId) {
  if (gFrom[0] !== gTo[0]) {
    throw new Error(`gate_door ${gateId} must sit on a vertical N-S corridor segment!`);
  }
  const cx = macroToTile(gFrom[0]);
  const gateRow = Math.round((macroToTile(gFrom[1]) + macroToTile(gTo[1])) / 2);

  // Restore crisp 4-tile archway frame around gateRow so organic erosion never widens the 32px choke!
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
    type: 'gate_door',
    x: cx * 16,
    y: (gateRow + 1) * 16,
    behavior: 'static',
    state: 'closed',
    chokeTiles: [
      [cx - 1, gateRow],
      [cx, gateRow],
    ],
  };
}

function paintCheckpointPad(layers, gx, gy) {
  const cx = macroToTile(gx);
  const cy = macroToTile(gy);
  for (let dy = -1; dy <= 0; dy += 1) {
    for (let dx = -1; dx <= 0; dx += 1) {
      setTile(layers, cx + dx, cy + dy, { ground: 6, prop: 0, solid: false });
    }
  }
  return { x: cx * 16, y: cy * 16 };
}

// ============================================================================
// 3. Placement Builders (Span Crumble Bridges, Vector Ambushes, Patrols)
// ============================================================================

function hPatrol(id, type, gxMin, gxMax, gy, speed, extra = {}) {
  const minX = macroToPx(gxMin) - 16;
  const maxX = macroToPx(gxMax) + 16;
  return {
    id,
    type,
    x: Math.round((minX + maxX) / 2),
    y: macroToPx(gy) - 4,
    behavior: 'patrol_x',
    minX,
    maxX,
    speed,
    ...extra,
  };
}

function vPatrol(id, type, gx, gyMin, gyMax, speed, extra = {}) {
  const minY = macroToPx(gyMin) - 12;
  const maxY = macroToPx(gyMax) + 12;
  return {
    id,
    type,
    x: macroToPx(gx) - 8,
    y: Math.round((minY + maxY) / 2),
    behavior: 'patrol_y',
    minY,
    maxY,
    speed,
    ...extra,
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

/**
 * Creates a full-corridor `crumble_tile` span bridge (`4` tiles = `64px` across a corridor pinch point)
 * so 2-4P teams must genuinely coordinate and sprint across within the 0.65s shake window!
 */
function crumbleSpanAcrossVerticalCorridor(layers, prefix, gx, rowTile) {
  const cx = macroToTile(gx);
  // Crisp 4-tile bridge pinch so organic side bays don't bypass the bridge!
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

/**
 * Authoritative V2.1 `trap_ambush` schema (`behavior: "ambush"`, `spawnType`, `ambushSpawnType`, `vx`, `vy`)
 */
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

// ============================================================================
// 4. Build All 8 Distinct Winding 48x48 Sub-Stage Maps
// ============================================================================

function buildMapFromBlueprint(bp) {
  const layers = createSolidMapLayers();

  // 1) Carve main tree spine
  for (let i = 0; i < bp.spine.length - 1; i += 1) {
    carveCorridorSegment(layers, bp.spine[i], bp.spine[i + 1]);
  }
  // 2) Carve dead-end switch branch spurs
  for (const spur of bp.spurs || []) {
    carveCorridorSegment(layers, spur.from, spur.to);
    const sx = macroToTile(spur.to[0]);
    const sy = macroToTile(spur.to[1]);
    carveRect(layers, sx - 2, sy - 2, sx + 1, sy + 1, () => 5);
  }

  // 3) Organicize natural stages (STAGE_2_1 .. STAGE_4_2) while keeping STAGE_1 architectural!
  const protectedGateCells = new Set();
  for (const gSpec of bp.gates || []) {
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

  // 5) Install N-S 2-tile (32px) gate_door choke points & linked switch_plates
  const placements = [];
  const gateMetaList = [];

  for (const gSpec of bp.gates || []) {
    const gateEnt = installNorthSouthGateChoke(layers, gSpec.seg[0], gSpec.seg[1], gSpec.gateId);
    const { chokeTiles, ...cleanGateEnt } = gateEnt;
    gateMetaList.push({ ...cleanGateEnt, chokeTiles, switchId: gSpec.switchId });

    const swX = macroToPx(gSpec.switchNode[0]);
    const swY = macroToPx(gSpec.switchNode[1]);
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

  // 6) Spawn, Checkpoints 1 & 2, Goal
  const spawn = bp.spawnOverride || {
    x: macroToPx(bp.spine[0][0]),
    y: macroToPx(bp.spine[0][1]),
  };
  const midCheckpoint = paintCheckpointPad(layers, bp.cp1Node[0], bp.cp1Node[1]);
  const midCheckpoint2 = paintCheckpointPad(layers, bp.cp2Node[0], bp.cp2Node[1]);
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

  // 7) Add stage-specific NPCs, span crumble bridges, ambushes, pickups & side-bay hazards
  for (const p of bp.placements(layers, { spawn, midCheckpoint, midCheckpoint2, goal })) {
    placements.push(p);
  }

  // 8) Subtle non-colliding floor accents (12/13) & terrace landmarks (10/11) along wall rims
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
          // Visible wooden mud troughs (11) & boulders (10) along pigpen fences!
          layers.props[idx] = tx % 2 === 0 ? 11 : 10;
        } else if (bp.id.startsWith('STAGE_1')) {
          layers.props[idx] = (tx + ty) % 3 === 0 ? 11 : 10;
        } else if (bp.id.startsWith('STAGE_4')) {
          layers.props[idx] = 10; // Olive trees along valley/orchard ridges
        } else {
          layers.props[idx] = (tx + ty) % 3 === 0 ? 11 : 10;
        }
      }
    }
  }

  const waypoints = bp.waypoints({ spawn, midCheckpoint, midCheckpoint2, goal, placements });
  const fileStem = stageFileStem(bp.id);

  return {
    map: {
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
      placements,
    },
    gateMetaList,
  };
}

function buildAll8Blueprints() {
  return [
    // ========================================================================
    // 1. STAGE_1_1: 제1-1장: 먼 나라의 연회 골목 (Architectural Banquet Spiral)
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
      cp1Node: [2, 0],
      cp2Node: [2, 3],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(4), y: macroToPx(4), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => {
        const w1 = carveSideHazardBay(layers, 1, 4, 'H', 1);
        const w2 = carveSideHazardBay(layers, 3, 0, 'H', -1);
        const c1 = carveSideHazardBay(layers, 4, 1, 'V', 1);
        const w3 = carveSideHazardBay(layers, 3, 3, 'H', 1);
        const c2 = carveSideHazardBay(layers, 2, 1, 'H', -1);
        const c3 = carveSideHazardBay(layers, 3, 2, 'V', 1);

        return [
          { id: 'wine_1', type: 'wine_table', x: w1.x, y: w1.y, behavior: 'static' },
          hPatrol('dancer_1', 'party_dancer', 0, 2, 4, 50),
          { ...nodeStatic('friend_1', 'false_friend', 0, 3, -8, 0), behavior: 'leech_chase', speed: 62 },
          vPatrol('dancer_2', 'party_dancer', 0, 1, 2, 50),
          ambushTrap('ambush_1', 0, 0, -8, 8, 'feast_cart', 135, 0),
          hPatrol('temptress_1', 'temptress', 1, 3, 0, 48),
          { id: 'wine_2', type: 'wine_table', x: w2.x, y: w2.y, behavior: 'static' },
          { id: 'chest_1', type: 'luxury_chest', x: c1.x, y: c1.y, behavior: 'static', state: 'closed' },
          { ...nodeStatic('friend_2', 'false_friend', 4, 2, -8, 0), behavior: 'leech_chase', speed: 62 },
          vPatrol('cart_1', 'feast_cart', 4, 2, 3, 56, { state: 'roll' }),
          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 4, 37),
          ambushTrap('ambush_2', 3, 3, 12, -4, 'feast_cart', -135, 0),
          { id: 'wine_3', type: 'wine_table', x: w3.x, y: w3.y, behavior: 'static' },
          hPatrol('temptress_2', 'temptress', 1, 2, 3, 50),
          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_b', 1, 19),
          { id: 'chest_2', type: 'luxury_chest', x: c2.x, y: c2.y, behavior: 'static', state: 'closed' },
          hPatrol('dancer_3', 'party_dancer', 2, 3, 1, 54),
          { ...nodeStatic('friend_3', 'false_friend', 3, 1, 0, 8), behavior: 'leech_chase', speed: 62 },
          { id: 'chest_3', type: 'luxury_chest', x: c3.x, y: c3.y, behavior: 'static', state: 'closed' },
        ];
      },
    },

    // ========================================================================
    // 2. STAGE_1_2: 제1-2장: 황금 왕좌의 대신전 (Royal Brazier Throne Dais!)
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
      cp1Node: [2, 4],
      cp2Node: [1, 1],
      skipDefaultGoalPad: true,
      goalOverride: { x: 384, y: 124, radius: 36 },
      customCarve: (layers) => {
        // Grand Royal Throne Dais Chamber around (2,0) = cols 19..28, rows 3..9!
        carveRect(layers, 19, 3, 28, 9, () => 7);
        setTile(layers, 19, 9, { prop: 14, solid: true });
        setTile(layers, 28, 9, { prop: 15, solid: true });
        // Symmetrical Royal Golden Flame Braziers (prop 10) & Lantern Glows (prop 12) flanking the Throne!
        for (const [bx, by] of [[20, 4], [27, 4], [20, 7], [27, 7]]) {
          setTile(layers, bx, by, { ground: 7, prop: 10, solid: true });
        }
        for (const [lx, ly] of [[21, 5], [26, 5], [21, 8], [26, 8]]) {
          setTile(layers, lx, ly, { ground: 7, prop: 12, solid: false });
        }
      },
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(2), y: macroToPx(2), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => {
        const w1 = carveSideHazardBay(layers, 0, 1, 'V', -1);
        const w2 = carveSideHazardBay(layers, 1, 4, 'H', 1);
        const c1 = carveSideHazardBay(layers, 4, 0, 'H', -1);
        const w3 = carveSideHazardBay(layers, 3, 1, 'V', -1);
        const c2 = carveSideHazardBay(layers, 2, 1, 'H', 1);

        return [
          { id: 'throne_1', type: 'throne', x: 384, y: 78, behavior: 'static', state: 'idle' },
          hPatrol('dancer_0', 'party_dancer', 0, 1, 0, 50),
          vPatrol('cart_1', 'feast_cart', 0, 2, 4, 56, { state: 'roll' }),
          { id: 'wine_1', type: 'wine_table', x: w1.x, y: w1.y, behavior: 'static' },
          { id: 'wine_2', type: 'wine_table', x: w2.x, y: w2.y, behavior: 'static' },
          hPatrol('cart_2', 'feast_cart', 1, 3, 4, 58, { state: 'roll' }),
          ambushTrap('ambush_1', 4, 4, -8, -4, 'feast_cart', 0, -140),
          { ...nodeStatic('friend_1', 'false_friend', 4, 3, -8, 0), behavior: 'leech_chase', speed: 62 },
          vPatrol('dancer_1', 'party_dancer', 4, 1, 2, 54),
          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 4, 10),
          { id: 'chest_1', type: 'luxury_chest', x: c1.x, y: c1.y, behavior: 'static', state: 'closed' },
          { id: 'wine_3', type: 'wine_table', x: w3.x, y: w3.y, behavior: 'static' },
          vPatrol('temptress_1', 'temptress', 3, 1, 2, 52),
          ambushTrap('ambush_2', 3, 3, 0, -6, 'feast_cart', -135, 0),
          hPatrol('temptress_2', 'temptress', 1, 2, 3, 52),
          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_b', 1, 19),
          { ...nodeStatic('friend_2', 'false_friend', 2, 1, -18, -4), behavior: 'leech_chase', speed: 62 },
          { id: 'chest_2', type: 'luxury_chest', x: c2.x, y: c2.y, behavior: 'static', state: 'closed' },
        ];
      },
    },

    // ========================================================================
    // 3. STAGE_2_1: 제2-1장: 진흙탕 돼지우리 (Distinct S-Switchback + 9 Carob Pods + 6 Pigs!)
    // ========================================================================
    {
      id: 'STAGE_2_1',
      title: '제2-1장: 진흙탕 돼지우리',
      spine: [
        [4, 4], [3, 4], [2, 4], [1, 4], [0, 4],
        [0, 3], [1, 3], [2, 3], [3, 3],
        [3, 2], [2, 2], [1, 2], [0, 2],
        [0, 1], [0, 0],
        [1, 0], [1, 1], [2, 1], [2, 0], [3, 0], [4, 0],
        [4, 1], [4, 2], [4, 3],
      ],
      spurs: [{ from: [3, 0], to: [3, 1] }],
      gates: [
        { switchId: 'switch_1', switchNode: [3, 1], gateId: 'gate_1', seg: [[4, 0], [4, 1]] },
      ],
      cp1Node: [2, 3],
      cp2Node: [1, 0],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(3), y: macroToPx(1), kind: 'switch', targetId: 'switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers, { spawn }) => [
        // Relentless Pursuer Creditor spawns AT spawn after 2.5s delay!
        { id: 'pursuer_1', type: 'pursuer_creditor', x: spawn.x, y: spawn.y, behavior: 'pursuer_chase', speed: 62, spawnDelaySec: 2.5 },

        // 9 Nutritious Carob Pods tucked along side pockets across every switchback!
        nodeStatic('carob_1', 'carob_pod', 3, 4, 0, 8),
        nodeStatic('carob_2', 'carob_pod', 0, 4, -12, -8),
        nodeStatic('carob_3', 'carob_pod', 1, 3, 0, -10),
        nodeStatic('carob_4', 'carob_pod', 3, 3, 8, 8),
        nodeStatic('carob_5', 'carob_pod', 2, 2, 0, 10),
        nodeStatic('carob_6', 'carob_pod', 0, 1, -12, 0),
        nodeStatic('carob_7', 'carob_pod', 1, 1, 8, 8),
        nodeStatic('carob_8', 'carob_pod', 3, 1, -14, -10),
        nodeStatic('carob_9', 'carob_pod', 4, 2, 8, 0),

        // 6 Charging Pigs + Patrolling Creditor
        hPatrol('pig_1', 'pig', 1, 3, 4, 54),
        hPatrol('pig_2', 'pig', 1, 3, 3, 56),
        hPatrol('pig_3', 'pig', 1, 2, 2, 56),
        vPatrol('pig_4', 'pig', 0, 0, 2, 54),
        hPatrol('creditor_1', 'creditor', 1, 2, 1, 48),
        hPatrol('pig_5', 'pig', 2, 4, 0, 58),
        vPatrol('pig_6', 'pig', 4, 1, 2, 58),

        // Real 4-tile Crumble Span Bridges + Vector Ambushes!
        ...crumbleSpanAcrossHorizontalCorridor(layers, 'crumble_a', 10, 2),
        ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_b', 4, 28),
        ambushTrap('ambush_1', 0, 3, 8, -4, 'pig', 140, 0),
        ambushTrap('ambush_2', 2, 0, 8, 0, 'pig', 140, 0),
      ],
    },

    // ========================================================================
    // 4. STAGE_2_2: 제2-2장: 굶주림의 메마른 언덕 (Feathered Sand Mirage + 9 Carobs!)
    // ========================================================================
    {
      id: 'STAGE_2_2',
      title: '제2-2장: 굶주림의 메마른 언덕',
      spine: [
        [3, 0], [4, 0],
        [4, 1], [4, 2], [4, 3], [4, 4],
        [3, 4], [2, 4], [1, 4], [0, 4],
        [0, 3], [0, 2], [0, 1], [0, 0],
        [1, 0], [1, 1], [1, 2], [1, 3],
        [2, 3], [3, 3],
        [3, 2], [3, 1],
        [2, 1], [2, 0],
      ],
      spurs: [{ from: [1, 2], to: [2, 2] }],
      gates: [
        { switchId: 'switch_1', switchNode: [2, 2], gateId: 'gate_1', seg: [[3, 3], [3, 2]] },
      ],
      cp1Node: [2, 4],
      cp2Node: [3, 1],
      skipDefaultGoalPad: true,
      goalOverride: { x: 384, y: 120, radius: 36 },
      customCarve: (layers) => {
        // Northern Shimmering Sand Mirage Clearing around (2,0) = cols 20..27, rows 3..9
        carveRect(layers, 20, 3, 27, 9, (_tx, ty) => (ty <= 6 ? 7 : 5));
        // Feather 3 organic rows (rows 10..12) of drifted sand (tile 5) + sand ripples (tile 13) into the clay corridor!
        for (const [sx, sy, p] of [
          [22, 10, 13], [23, 10, 0], [24, 10, 0], [25, 10, 13],
          [22, 11, 0], [23, 11, 13], [24, 11, 0],
          [23, 12, 13],
        ]) {
          if (layers.collision[sy * MAP_W + sx] === 0) {
            setTile(layers, sx, sy, { ground: 5, prop: p, solid: false });
          }
        }
      },
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(2), y: macroToPx(2), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers, { spawn }) => [
        { id: 'mirage_home_climax', type: 'mirage_house', x: 384, y: 76, behavior: 'static', state: 'intact' },
        { id: 'mirage_father_wave', type: 'father', x: 384, y: 100, behavior: 'static', state: 'wave', anim: 'wave' },
        { id: 'pursuer_1', type: 'pursuer_creditor', x: spawn.x, y: spawn.y, behavior: 'pursuer_chase', speed: 62, spawnDelaySec: 2.5 },

        // 9 Carob Pods distributed across all famine hill stretches!
        nodeStatic('carob_1', 'carob_pod', 4, 1, 8, 0),
        nodeStatic('carob_2', 'carob_pod', 4, 3, 8, 0),
        nodeStatic('carob_3', 'carob_pod', 3, 4, 0, 8),
        nodeStatic('carob_4', 'carob_pod', 1, 4, 0, -10),
        nodeStatic('carob_5', 'carob_pod', 0, 2, -12, 0),
        nodeStatic('carob_6', 'carob_pod', 1, 0, 8, 8),
        nodeStatic('carob_7', 'carob_pod', 1, 2, -12, -8),
        nodeStatic('carob_8', 'carob_pod', 2, 3, 0, 8),
        nodeStatic('carob_9', 'carob_pod', 2, 1, -12, -8),

        // 5 Pigs + Patrolling Creditor
        vPatrol('pig_1', 'pig', 4, 1, 3, 56),
        hPatrol('pig_2', 'pig', 1, 3, 4, 56),
        vPatrol('pig_3', 'pig', 0, 1, 3, 56),
        vPatrol('creditor_1', 'creditor', 1, 0, 2, 50),
        hPatrol('pig_4', 'pig', 2, 3, 3, 58),
        vPatrol('pig_5', 'pig', 3, 1, 2, 58),

        ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 0, 19),
        ...crumbleSpanAcrossHorizontalCorridor(layers, 'crumble_b', 19, 2),
        ambushTrap('ambush_1', 3, 4, -8, -4, 'pig', -140, 0),
        ambushTrap('ambush_2', 1, 3, 8, -4, 'pig', 140, 0),
      ],
    },

    // ========================================================================
    // 5. STAGE_3_1: 제3-1장: 모래폭풍 협곡 (Vertical Canyon Switchbacks + 5 Real Windbreak Rock Shelters!)
    // ========================================================================
    {
      id: 'STAGE_3_1',
      title: '제3-1장: 모래폭풍 협곡',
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
      cp1Node: [2, 2],
      cp2Node: [3, 4],
      customCarve: (layers) => {
        // 5 Real Sandstone Boulder Windbreak Shelter Pockets along the canyon switchbacks!
        carveWindbreakPocket(layers, { orient: 'V', gx: 0, gy: 1, offsetTiles: 0, side: -1 });
        carveWindbreakPocket(layers, { orient: 'V', gx: 1, gy: 1, offsetTiles: 0, side: 1 });
        carveWindbreakPocket(layers, { orient: 'V', gx: 2, gy: 1, offsetTiles: 2, side: -1 });
        carveWindbreakPocket(layers, { orient: 'V', gx: 3, gy: 2, offsetTiles: -2, side: 1 });
        carveWindbreakPocket(layers, { orient: 'V', gx: 4, gy: 2, offsetTiles: 0, side: 1 });
        carveWindbreakPocket(layers, { orient: 'H', gx: 2, gy: 4, offsetTiles: 2, side: 1 });
      },
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: macroToPx(0), y: macroToPx(4), kind: 'switch', targetId: 'switch_1' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => {
        const k1 = carveSideHazardBay(layers, 0, 2, 'V', -1);
        const k2 = carveSideHazardBay(layers, 2, 0, 'H', -1);
        const k3 = carveSideHazardBay(layers, 3, 0, 'H', -1);
        const k4 = carveSideHazardBay(layers, 4, 3, 'V', 1);

        return [
          { id: 'cactus_1', type: 'cactus', x: k1.x, y: k1.y, behavior: 'static' },
          { id: 'cactus_2', type: 'cactus', x: k2.x, y: k2.y, behavior: 'static' },
          { id: 'cactus_3', type: 'cactus', x: k3.x, y: k3.y, behavior: 'static' },
          { id: 'cactus_4', type: 'cactus', x: k4.x, y: k4.y, behavior: 'static' },
          vPatrol('devil_1', 'dust_devil', 2, 0, 1, 58, { state: 'spin' }),
          vPatrol('devil_2', 'dust_devil', 3, 1, 3, 60, { state: 'spin' }),
          vPatrol('devil_3', 'dust_devil', 4, 1, 3, 60, { state: 'spin' }),
          hPatrol('devil_4', 'dust_devil', 1, 3, 4, 62, { state: 'spin' }),
          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 2, 28),
          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_b', 4, 10),
          ambushTrap('ambush_1', 1, 0, 6, 0, 'dust_devil', 135, 0),
          ambushTrap('ambush_2', 4, 4, -8, -4, 'dust_devil', -135, 0),
        ];
      },
    },

    // ========================================================================
    // 6. STAGE_3_2: 제3-2장: 신기루 사막과 회개의 마루 (4 Off-Axis Side Oasis Alcoves + Windbreaks!)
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
      cp1Node: [2, 4],
      cp2Node: [3, 2],
      skipDefaultGoalPad: true,
      goalOverride: { x: 384, y: 96, radius: 36 },
      customCarve: (layers) => {
        // 4 Deep Side Oasis Alcoves (9 tiles = 144px wide!) so disciplined teams have > 80px (> 40px MIRAGE_DISSOLVE_RADIUS)
        // bypass lane along the main canyon while tired teams are tempted into the shimmering cyan oasis shelter!

        // Oasis Alcove 1 (West bay off (0,2)->(0,3), tx=1..9, ty=26..31)
        carveRect(layers, 1, 26, 9, 31, (tx) => (tx <= 4 ? 5 : (tx === 6 || tx === 7 ? 3 : 1)), true);
        // Oasis Alcove 2 (South bay off (2,4)->(3,4), tx=27..32, ty=38..46)
        carveRect(layers, 27, 38, 32, 46, (_tx, ty) => (ty >= 43 ? 5 : (ty === 40 || ty === 41 ? 3 : 1)), true);
        // Oasis Alcove 3 (East bay off (4,1)->(4,0), tx=38..46, ty=8..13)
        carveRect(layers, 38, 8, 46, 13, (tx) => (tx >= 43 ? 5 : (tx === 40 || tx === 41 ? 3 : 1)), true);
        // Oasis Alcove 4 (East bay off (3,1)->(3,2), tx=29..37, ty=17..22; keeps tx=26..28 & tx=38..39 solid!)
        carveRect(layers, 29, 17, 37, 22, (tx) => (tx >= 34 ? 5 : (tx === 31 || tx === 32 ? 3 : 1)), true);

        // 5 Real Sandstone Boulder Windbreak Shelters along the desert pilgrimage!
        carveWindbreakPocket(layers, { orient: 'V', gx: 0, gy: 0, offsetTiles: 4, side: -1 });
        carveWindbreakPocket(layers, { orient: 'H', gx: 1, gy: 4, offsetTiles: 4, side: 1 });
        carveWindbreakPocket(layers, { orient: 'V', gx: 4, gy: 3, offsetTiles: 3, side: 1 });
        carveWindbreakPocket(layers, { orient: 'H', gx: 3, gy: 3, offsetTiles: -4, side: 1 });
        carveWindbreakPocket(layers, { orient: 'V', gx: 2, gy: 2, offsetTiles: 3, side: -1 });

        // Warm Sunlit Judean Sandstone/Limestone Repentance Ridge at (2,0) + Golden Lantern Glows (tile 12)!
        carveRect(layers, 20, 3, 27, 9, () => 7);
        setTile(layers, 20, 9, { prop: 14, solid: true });
        setTile(layers, 27, 9, { prop: 15, solid: true });
        for (const [lx, ly] of [[21, 4], [26, 4], [22, 7], [25, 7], [23, 5], [24, 5]]) {
          setTile(layers, lx, ly, { ground: 7, prop: 12, solid: false });
        }
      },
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: macroToPx(0), y: macroToPx(4), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => {
        const k1 = carveSideHazardBay(layers, 1, 1, 'V', 1);
        const k2 = carveSideHazardBay(layers, 4, 2, 'V', 1);
        const k3 = carveSideHazardBay(layers, 3, 0, 'H', -1);

        return [
          // All 4 Nostalgia Mirages nestled off-axis inside shimmering side oasis alcoves (> 80px bypass clearance!)
          { id: 'mirage_1_room', type: 'mirage_room', x: 42, y: 456, behavior: 'static', state: 'intact' },
          { id: 'mirage_2_food', type: 'mirage_food', x: 480, y: 722, behavior: 'static', state: 'intact' },
          { id: 'mirage_3_smile', type: 'mirage_smile', x: 714, y: 176, behavior: 'static', state: 'intact' },
          { id: 'mirage_4_house', type: 'mirage_house', x: 574, y: 320, behavior: 'static', state: 'intact' },

          { id: 'cactus_1', type: 'cactus', x: k1.x, y: k1.y, behavior: 'static' },
          { id: 'cactus_2', type: 'cactus', x: k2.x, y: k2.y, behavior: 'static' },
          { id: 'cactus_3', type: 'cactus', x: k3.x, y: k3.y, behavior: 'static' },

          hPatrol('devil_1', 'dust_devil', 0, 1, 3, 58, { state: 'spin' }),
          hPatrol('devil_2', 'dust_devil', 3, 4, 4, 60, { state: 'spin' }),
          vPatrol('devil_3', 'dust_devil', 2, 1, 2, 60, { state: 'spin' }),

          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 1, 37),
          ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_b', 2, 26),
          ambushTrap('ambush_1', 1, 2, -6, 0, 'dust_devil', -135, 0),
          ambushTrap('ambush_2', 3, 3, 0, -4, 'dust_devil', -135, 0),
        ];
      },
    },

    // ========================================================================
    // 7. STAGE_4_1: 제4-1장: 정죄의 어두운 골짜기 (Central Pit Escape Twist -> Northern Homeland Pass!)
    // ========================================================================
    {
      id: 'STAGE_4_1',
      title: '제4-1장: 정죄의 어두운 골짜기',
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
      cp1Node: [4, 2],
      cp2Node: [2, 4],
      waypoints: ({ spawn, midCheckpoint, midCheckpoint2, goal }) => [
        { x: spawn.x, y: spawn.y, kind: 'spawn' },
        { x: midCheckpoint.x, y: midCheckpoint.y, kind: 'checkpoint' },
        { x: macroToPx(4), y: macroToPx(0), kind: 'switch', targetId: 'switch_1' },
        { x: midCheckpoint2.x, y: midCheckpoint2.y, kind: 'checkpoint' },
        { x: goal.x, y: goal.y, kind: 'goal' },
      ],
      placements: (layers) => [
        vPatrol('shadow_1', 'accuser_shadow', 3, 2, 4, 52, { tagIdx: 0 }),
        vPatrol('shadow_2', 'accuser_shadow', 4, 2, 4, 54, { tagIdx: 1 }),
        { ...nodeStatic('shadow_3', 'accuser_shadow', 3, 1, -8, 0), behavior: 'stalk_shadow', speed: 56, tagIdx: 2 },
        hPatrol('shadow_4', 'accuser_shadow', 2, 3, 0, 56, { tagIdx: 3 }),
        hPatrol('shadow_5', 'accuser_shadow', 1, 2, 1, 56, { tagIdx: 4 }),
        { ...nodeStatic('shadow_6', 'accuser_shadow', 2, 3, 8, -4), behavior: 'stalk_shadow', speed: 56, tagIdx: 5 },
        hPatrol('shadow_7', 'accuser_shadow', 0, 1, 4, 56, { tagIdx: 6 }),
        vPatrol('shadow_8', 'accuser_shadow', 0, 1, 3, 58, { tagIdx: 7 }),

        ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 4, 19),
        ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_b', 0, 19),
        ambushTrap('ambush_1', 4, 4, -8, -4, 'accuser_shadow', 0, -135),
        ambushTrap('ambush_2', 1, 3, 6, 4, 'accuser_shadow', 135, 0),
        ambushTrap('ambush_3', 0, 0, 8, 4, 'accuser_shadow', 135, 0),
      ],
    },

    // ========================================================================
    // 8. STAGE_4_2: 제4-2장: 집 앞의 포위망과 아버지의 품 (40-Shadow Flagstone Courtyard & Olive Estate!)
    // ========================================================================
    {
      id: 'STAGE_4_2',
      title: '제4-2장: 집 앞의 포위망과 아버지의 품',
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
        // Grand Unobstructed 10-tile-wide Staggered Cream Flagstone Courtyard (cols 19..28, rows 3..18)
        carveRect(layers, 19, 3, 28, 18, (tx, ty) => {
          if (ty <= 7) return 7; // Father's sunlit banquet terrace
          if (tx === 19 || tx === 28) return 5; // Olive orchard wildflower lawn borders
          return 7;
        });

        // Frame the Northern Father's Estate & Courtyard Borders with Ancient Olive Trees (prop 10)!
        for (const [ox, oy] of [
          [18, 3], [18, 5], [18, 9], [18, 13], [18, 17],
          [29, 3], [29, 5], [29, 9], [29, 13], [29, 17],
          [20, 2], [22, 2], [25, 2], [27, 2],
        ]) {
          setTile(layers, ox, oy, { ground: 5, prop: 10, solid: true });
        }

        // Father's Lit Judean Courtyard Gateway across row 7 (wide 6-tile central opening cols 21..26!)
        setTile(layers, 19, 7, { ground: 5, prop: 10, solid: true });
        setTile(layers, 20, 7, { ground: 7, prop: 14, solid: true });
        setTile(layers, 27, 7, { ground: 7, prop: 15, solid: true });
        setTile(layers, 28, 7, { ground: 5, prop: 10, solid: true });

        // Warm golden lantern pools (prop 12) lining the courtyard approach & spring wildflowers (prop 13) on lawns!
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
      placements: (layers) => [
        { id: 'banquet_home', type: 'banquet_table', x: 384, y: 68, behavior: 'static', state: 'idle' },
        { id: 'father_waiting', type: 'father', x: 384, y: 108, behavior: 'static' },

        hPatrol('shadow_1', 'accuser_shadow', 3, 4, 1, 52, { tagIdx: 0 }),
        hPatrol('shadow_2', 'accuser_shadow', 3, 4, 3, 54, { tagIdx: 1 }),
        { ...nodeStatic('shadow_3', 'accuser_shadow', 1, 4, 0, -6), behavior: 'stalk_shadow', speed: 56, tagIdx: 2 },
        hPatrol('shadow_4', 'accuser_shadow', 0, 2, 4, 56, { tagIdx: 3 }),
        vPatrol('shadow_5', 'accuser_shadow', 0, 0, 1, 56, { tagIdx: 4 }),
        vPatrol('shadow_6', 'accuser_shadow', 1, 2, 3, 58, { tagIdx: 5 }),
        { ...nodeStatic('shadow_7', 'accuser_shadow', 2, 3, 8, -6), behavior: 'stalk_shadow', speed: 56, tagIdx: 6 },
        { ...nodeStatic('shadow_8', 'accuser_shadow', 2, 2, 0, 4), behavior: 'stalk_shadow', speed: 56, tagIdx: 7 },

        ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_a', 0, 20),
        ...crumbleSpanAcrossVerticalCorridor(layers, 'crumble_b', 1, 10),
        ambushTrap('ambush_1', 4, 2, -6, 0, 'accuser_shadow', -135, 0),
        ambushTrap('ambush_2', 1, 1, 0, 6, 'accuser_shadow', 0, 135),
      ],
    },
  ];
}

// ============================================================================
// 5. True 48x48 Grid-BFS Shortcut, Closed-Gate Zero-Bypass, Mirage Dodge & 4-Dir Proof!
// ============================================================================

function runTileGridBfs(collisionGrid, startPt, goalPt, extraBlockedTiles = []) {
  const blocked = [...collisionGrid];
  for (const [bx, by] of extraBlockedTiles) {
    if (bx >= 0 && bx < MAP_W && by >= 0 && by < MAP_H) {
      blocked[by * MAP_W + bx] = 1;
    }
  }

  // Require a 2x2-tile (32x32px) cooperative clearance footprint at `(tx, ty)` (center = `(tx+1)*16, (ty+1)*16`)
  const canOccupy2x2 = (tx, ty) => {
    if (tx < 0 || tx + 1 >= MAP_W || ty < 0 || ty + 1 >= MAP_H) return false;
    return (
      blocked[ty * MAP_W + tx] === 0 &&
      blocked[ty * MAP_W + (tx + 1)] === 0 &&
      blocked[(ty + 1) * MAP_W + tx] === 0 &&
      blocked[(ty + 1) * MAP_W + (tx + 1)] === 0
    );
  };

  const sx = Math.floor(startPt.x / 16) - 1;
  const sy = Math.floor(startPt.y / 16) - 1;
  const gx = Math.floor(goalPt.x / 16) - 1;
  const gy = Math.floor(goalPt.y / 16) - 1;

  if (!canOccupy2x2(sx, sy) || !canOccupy2x2(gx, gy)) {
    return null;
  }

  const prev = new Int32Array(MAP_W * MAP_H).fill(-1);
  const visited = new Uint8Array(MAP_W * MAP_H);
  const startIdx = sy * MAP_W + sx;
  const goalIdx = gy * MAP_W + gx;

  const queue = [startIdx];
  visited[startIdx] = 1;

  const dirs = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];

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

function assertEntityTrajectoriesClear(map) {
  for (const p of map.placements) {
    const hb = V2_HITBOXES[p.type];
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

    if (p.type === 'gate_door') {
      checkAt(p.x, p.y, `${p.id} (gate_door)`);
    } else if (p.behavior === 'patrol_x') {
      for (let x = p.minX; x <= p.maxX; x += 4) checkAt(x, p.y, `${p.id} (x=${x})`);
      checkAt(p.maxX, p.y, `${p.id} (maxX)`);
    } else if (p.behavior === 'patrol_y') {
      for (let y = p.minY; y <= p.maxY; y += 4) checkAt(p.x, y, `${p.id} (y=${y})`);
      checkAt(p.x, p.maxY, `${p.id} (maxY)`);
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
 * Proves mathematically via 2x2-tile (32px) Grid-BFS that:
 * 1) In STAGE_3_2, players can traverse every waypoint leg WITHOUT ever entering `MIRAGE_DISSOLVE_RADIUS = 40px`
 *    of any of the 4 nostalgia mirages!
 * 2) Across all 8 maps, stationary hazards (`wine_table`, `luxury_chest`, `cactus`) leave a >= 32px dodgeable lane!
 */
function assertMirageAndStationaryHazardsDodgeable(map) {
  const hazardBlockedTiles = [];

  for (const p of map.placements) {
    if (
      map.id === 'STAGE_3_2' &&
      (p.type === 'mirage_room' || p.type === 'mirage_food' || p.type === 'mirage_smile' || p.type === 'mirage_house')
    ) {
      // Block every tile whose center comes within 40px (MIRAGE_DISSOLVE_RADIUS) of the mirage!
      for (let ty = 0; ty < MAP_H; ty += 1) {
        for (let tx = 0; tx < MAP_W; tx += 1) {
          const cx = tx * 16 + 8;
          const cy = ty * 16 + 8;
          if (Math.hypot(cx - p.x, cy - p.y) <= 40) {
            hazardBlockedTiles.push([tx, ty]);
          }
        }
      }
    } else if (p.type === 'wine_table' || p.type === 'luxury_chest' || p.type === 'cactus') {
      const box = getAABB(p.x, p.y, V2_HITBOXES[p.type]);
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

function verifyAndAnnotateMapBfs(map, gateMetaList) {
  if (
    map.layers.ground.length !== 2304 ||
    map.layers.props.length !== 2304 ||
    map.layers.collision.length !== 2304
  ) {
    throw new Error(`${map.id}: layers must be exact length 2304 (48x48)`);
  }

  // 1) Entity trajectory solid-tile check
  assertEntityTrajectoriesClear(map);

  // 2) Mirage (>40px) & Stationary Hazard (>=32px) Dodgeable Lane Proof!
  assertMirageAndStationaryHazardsDodgeable(map);

  // 3) Closed-Gate Zero-Bypass Proof!
  for (const gm of gateMetaList) {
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

    const bypassToGoal = runTileGridBfs(
      map.layers.collision,
      map.spawn,
      map.goal,
      gm.chokeTiles
    );
    if (bypassToGoal !== null) {
      throw new Error(`${map.id}: CLOSED-GATE BYPASS DETECTED! Goal is reachable without opening ${gm.id}!`);
    }
  }

  // 4) True Sequential Grid-BFS Shortest Path across ordered waypoints
  const counts = { UP: 0, DOWN: 0, LEFT: 0, RIGHT: 0 };
  const fullGridTrace = [];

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

  map.bfsVerification = { totalPx, share };
  map.directionShare = { ...share };
  return { counts, totalPx, share, fullGridTrace };
}

// ============================================================================
// 6. Full 768x768 Exposed-Boundary NDS Map Preview Renderer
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

  // 2) ART_BIBLE v2.1 §1.1 Exposed-Boundary 2px #1E1619 Wall Outlining + North Highlight Rim + South Drop Shadow!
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
      if (isWalkable(tx - 1, ty)) {
        fillRectRgb(out, px, py, 2, 16, inkRgb);
      }
      if (isWalkable(tx + 1, ty)) {
        fillRectRgb(out, px + 14, py, 2, 16, inkRgb);
      }
      if (!isWalkable(tx - 1, ty) && !isWalkable(tx, ty - 1) && isWalkable(tx - 1, ty - 1)) {
        fillRectRgb(out, px, py, 2, 2, inkRgb);
      }
      if (!isWalkable(tx + 1, ty) && !isWalkable(tx, ty - 1) && isWalkable(tx + 1, ty - 1)) {
        fillRectRgb(out, px + 14, py, 2, 2, inkRgb);
      }
      if (!isWalkable(tx - 1, ty) && !isWalkable(tx, ty + 1) && isWalkable(tx - 1, ty + 1)) {
        fillRectRgb(out, px, py + 14, 2, 2, inkRgb);
      }
      if (!isWalkable(tx + 1, ty) && !isWalkable(tx, ty + 1) && isWalkable(tx + 1, ty + 1)) {
        fillRectRgb(out, px + 14, py + 14, 2, 2, inkRgb);
      }
    }
  }

  // 3) Subtle Dotted Grid-BFS Shortest Path Verification Line
  for (let i = 0; i < fullGridTrace.length; i += 1) {
    const [cx, cy] = fullGridTrace[i];
    fillRectRgb(out, cx * 16 - 1, cy * 16 - 1, 3, 3, [168, 224, 232], 0.55);
  }

  // 4) Stage 1 Temptation Floor Warning Rings & Stage 3-2 Mirage Dissolve Radius (40px) Preview Rings
  const temptTypes = new Set(['wine_table', 'feast_cart', 'party_dancer', 'temptress', 'luxury_chest']);
  for (const p of map.placements) {
    if (temptTypes.has(p.type)) {
      drawCircleRingRgb(out, p.x, p.y - 2, 16, RGB_MAP.get(C.CRIMSON), 0.7);
    } else if (
      map.id === 'STAGE_3_2' &&
      (p.type === 'mirage_room' || p.type === 'mirage_food' || p.type === 'mirage_smile' || p.type === 'mirage_house')
    ) {
      drawCircleRingRgb(out, p.x, p.y, 40, RGB_MAP.get(C.CYAN), 0.5);
    }
  }

  drawCircleRingRgb(out, map.goal.x, map.goal.y, map.goal.radius, RGB_MAP.get(C.GOLD_HI), 0.85);

  // 5) Y-Sorted Placements (crumble_tile & switch_plate ground layer first, then standing sprites!)
  const groundProps = [];
  const standingList = [];

  for (const p of map.placements) {
    // Offset delayed pursuer icon slightly in static preview so both spawn prodigal and delayed pursuer read cleanly!
    const previewOffsetX = p.spawnDelaySec && p.x === map.spawn.x && p.y === map.spawn.y ? -18 : 0;
    const previewOffsetY = p.spawnDelaySec && p.x === map.spawn.x && p.y === map.spawn.y ? -6 : 0;
    const item = {
      type: p.type,
      x: p.x + previewOffsetX,
      y: p.y + previewOffsetY,
      row: p.state === 'wave' ? 4 : 0,
    };
    if (p.type === 'crumble_tile' || p.type === 'switch_plate') {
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
  });

  standingList.sort((a, b) => a.y - b.y);

  for (const item of [...groundProps, ...standingList]) {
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
    const { map, gateMetaList } = buildMapFromBlueprint(bp);
    const { counts, totalPx, share, fullGridTrace } = verifyAndAnnotateMapBfs(map, gateMetaList);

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

    console.log(
      `[OK] ${map.id}: ${totalPx} px | UP ${(share.UP * 100).toFixed(1)}% | DOWN ${(share.DOWN * 100).toFixed(1)}% | LEFT ${(share.LEFT * 100).toFixed(1)}% | RIGHT ${(share.RIGHT * 100).toFixed(1)}% | zero gate-bypass | dodgeable hazards OK`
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
