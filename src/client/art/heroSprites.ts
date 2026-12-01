import type { HeroId } from '@shared/data/types';
import { bakeMirrored } from './spriteCache';
import {
  SHINOBI_BACK_LEG,
  SHINOBI_FRONT_LEG,
  SHINOBI_GEAR_ATTACK,
  SHINOBI_GEAR_IDLE,
  SHINOBI_GEAR_WALK,
  SHINOBI_IDLE_HALF,
  SHINOBI_WALK_BODY_HALF,
} from './shinobiSprites';

/**
 * 32x32 playable hero sprites with 4-frame animations:
 *   [0] idle  (neutral standing stance)
 *   [1] walkA (left leg forward/down, right leg tucked back/lifted)
 *   [2] walkB (right leg forward/down, left leg tucked back/lifted)
 *   [3] attack / cast (raised weapon + bright accent)
 *
 * Symmetrical upper bodies are authored as compact 16x32 left-half grids
 * (cols 0..15, where col 15 meets the vertical centerline) and mirrored via
 * `mirrorHorizontal()` inside `bakeMirrored()`. Asymmetric front-to-back leg
 * strides and held weapons are applied cleanly as pixel overlays.
 */

export type HeroSpriteFrames = [
  HTMLCanvasElement,
  HTMLCanvasElement,
  HTMLCanvasElement,
  HTMLCanvasElement,
];

type PixelOverlay = readonly [number, number, string];

/**
 * Builds pixel overlays that clear rows `yStart..yEnd` (cols 6..25) and paint
 * an asymmetric front-to-back walking stride (one leg planted down/forward,
 * the other lifted & tucked behind under the hip — never spreading outward).
 */
function buildStrideOverlays(opts: {
  side: 'left' | 'right';
  yStart: number;
  yEnd: number;
  /** Front-leg rows (each 5 cols wide) */
  frontLegRows: readonly string[];
  /** Back-leg rows (lifted/tucked, each 4 cols wide) */
  backLegRows: readonly string[];
  leftCol?: number;
  rightCol?: number;
}): PixelOverlay[] {
  const overlays: PixelOverlay[] = [];
  // Clear symmetric idle legs so only the alternating stride legs remain
  for (let y = opts.yStart; y <= opts.yEnd; y++) {
    for (let x = 6; x <= 25; x++) {
      overlays.push([x, y, '.']);
    }
  }

  const leftBaseX = opts.leftCol ?? 9;
  const rightBaseX = opts.rightCol ?? 18;
  const frontX = opts.side === 'left' ? leftBaseX : rightBaseX;
  const backX = opts.side === 'left' ? rightBaseX + 1 : leftBaseX;

  // Paint back (lifted/tucked) leg first
  for (let r = 0; r < opts.backLegRows.length; r++) {
    const row = opts.backLegRows[r];
    const y = opts.yStart + r;
    if (y > 31) continue;
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch !== '.') {
        overlays.push([backX + c, y, ch]);
      }
    }
  }

  // Paint front (stepped forward/down) leg
  for (let r = 0; r < opts.frontLegRows.length; r++) {
    const row = opts.frontLegRows[r];
    const y = opts.yStart + r;
    if (y > 31) continue;
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch !== '.') {
        overlays.push([frontX + c, y, ch]);
      }
    }
  }

  return overlays;
}

// ============================================================================
// 1. MAGE (Pointed lavender wizard hat, star band, peach face, flowing robes)
// ============================================================================

const MAGE_IDLE_HALF = [
  '................',
  '..............kk',
  '.............klv',
  '............klvl',
  '...........kllvl',
  '..........kllllv',
  '.........kllllll',
  '........klllvlll',
  '.......klyyyyyyy',
  '.....kkkllllllLl',
  '....kllllLLLLLLl',
  '.....kkkkppppppp',
  '........kphppppp',
  '........kppkkppp',
  '........kppkkppp',
  '........kpoppppp',
  '........kkpppppp',
  '.......kllkccccc',
  '......kllvkyyyyy',
  '.....kllvvcccccc',
  '.....klllLcccccc',
  '.....klllLllllll',
  '......kllLllllvl',
  '......kllLllllll',
  '......kllLLlllll',
  '.......kkLLlllll',
  '........kLLkk...',
  '........kPPk....',
  '........kPPk....',
  '........kkkk....',
  '................',
  '................',
];

const MAGE_WALK_BODY_HALF = [
  '................',
  '................',
  '..............kk',
  '.............klv',
  '............klvl',
  '...........kllvl',
  '..........kllllv',
  '.........kllllll',
  '........klllvlll',
  '.......klyyyyyyy',
  '.....kkkllllllLl',
  '....kllllLLLLLLl',
  '.....kkkkppppppp',
  '........kphppppp',
  '........kppkkppp',
  '........kppkkppp',
  '........kpoppppp',
  '........kkpppppp',
  '.......kllkccccc',
  '......kllvkyyyyy',
  '.....kllvvcccccc',
  '.....klllLcccccc',
  '.....klllLllllll',
  '......kllLllllvl',
  '......kllLllllll',
  '......kllLLlllll',
  '.......kkLLlllll',
  '................',
  '................',
  '................',
  '................',
  '................',
];

const MAGE_FRONT_LEG = [
  'kLLk.',
  'kpPk.',
  'kPPk.',
  'kkkk.',
];
const MAGE_BACK_LEG = [
  'kPk.',
  'kkk.',
];

const MAGE_STRIDE_LEFT = buildStrideOverlays({
  side: 'left',
  yStart: 27,
  yEnd: 30,
  frontLegRows: MAGE_FRONT_LEG,
  backLegRows: MAGE_BACK_LEG,
  leftCol: 9,
  rightCol: 19,
});

const MAGE_STRIDE_RIGHT = buildStrideOverlays({
  side: 'right',
  yStart: 27,
  yEnd: 30,
  frontLegRows: MAGE_FRONT_LEG,
  backLegRows: MAGE_BACK_LEG,
  leftCol: 9,
  rightCol: 19,
});

const MAGE_STAFF_IDLE: ReadonlyArray<PixelOverlay> = [
  [27, 9, 'k'],
  [26, 10, 'k'], [27, 10, 'z'], [28, 10, 'k'],
  [25, 11, 'k'], [26, 11, 'y'], [27, 11, 'w'], [28, 11, 'y'], [29, 11, 'k'],
  [26, 12, 'k'], [27, 12, 'y'], [28, 12, 'k'],
  [26, 13, 'k'], [27, 13, 'P'], [28, 13, 'k'],
  [26, 14, 'k'], [27, 14, 'P'], [28, 14, 'k'],
  [26, 15, 'k'], [27, 15, 'P'], [28, 15, 'k'],
  [26, 16, 'k'], [27, 16, 'p'], [28, 16, 'k'],
  [26, 17, 'k'], [27, 17, 'P'], [28, 17, 'k'],
  [26, 18, 'k'], [27, 18, 'P'], [28, 18, 'k'],
  [26, 19, 'k'], [27, 19, 'P'], [28, 19, 'k'],
  [26, 20, 'k'], [27, 20, 'P'], [28, 20, 'k'],
  [26, 21, 'k'], [27, 21, 'p'], [28, 21, 'k'],
  [26, 22, 'k'], [27, 22, 'P'], [28, 22, 'k'],
  [26, 23, 'k'], [27, 23, 'P'], [28, 23, 'k'],
  [26, 24, 'k'], [27, 24, 'P'], [28, 24, 'k'],
  [26, 25, 'k'], [27, 25, 'P'], [28, 25, 'k'],
  [26, 26, 'k'], [27, 26, 'k'], [28, 26, 'k'],
];

const MAGE_STAFF_WALK: ReadonlyArray<PixelOverlay> =
  MAGE_STAFF_IDLE.map(([x, y, ch]) => [x, Math.min(31, y + 1), ch]);

const MAGE_STAFF_ATTACK: ReadonlyArray<PixelOverlay> = [
  [27, 4, 'w'],
  [27, 5, 'z'],
  [25, 6, 'z'], [26, 6, 'k'], [27, 6, 'w'], [28, 6, 'k'], [29, 6, 'z'],
  [24, 7, 'w'], [25, 7, 'y'], [26, 7, 'w'], [27, 7, 'w'], [28, 7, 'w'], [29, 7, 'y'], [30, 7, 'w'],
  [25, 8, 'z'], [26, 8, 'y'], [27, 8, 'w'], [28, 8, 'y'], [29, 8, 'z'],
  [26, 9, 'k'], [27, 9, 'y'], [28, 9, 'k'],
  [26, 10, 'k'], [27, 10, 'P'], [28, 10, 'k'],
  [26, 11, 'k'], [27, 11, 'P'], [28, 11, 'k'],
  [26, 12, 'k'], [27, 12, 'p'], [28, 12, 'k'],
  [26, 13, 'k'], [27, 13, 'P'], [28, 13, 'k'],
  [26, 14, 'k'], [27, 14, 'P'], [28, 14, 'k'],
  [26, 15, 'k'], [27, 15, 'P'], [28, 15, 'k'],
  [26, 16, 'k'], [27, 16, 'P'], [28, 16, 'k'],
  [26, 17, 'k'], [27, 17, 'p'], [28, 17, 'k'],
  [26, 18, 'k'], [27, 18, 'P'], [28, 18, 'k'],
  [26, 19, 'k'], [27, 19, 'P'], [28, 19, 'k'],
  [26, 20, 'k'], [27, 20, 'P'], [28, 20, 'k'],
  [26, 21, 'k'], [27, 21, 'k'], [28, 21, 'k'],
];

// ============================================================================
// 2. RANGER (Mint hooded cloak, cream tunic, sage trousers, leather boots, bow)
// ============================================================================

const RANGER_IDLE_HALF = [
  '................',
  '................',
  '................',
  '...........kkkkk',
  '.........kkmnnnn',
  '........kmmnnmmm',
  '.......kmmnmmmmm',
  '......kmmmMMMMMM',
  '......kmmMkppppp',
  '......kmmkphpppp',
  '......kmmkppkkpp',
  '......kmmkppkkpp',
  '......kmmkpopppp',
  '.......kmkkppppp',
  '......kmmmkyyyyy',
  '.....kmmnnmccccc',
  '.....kmmmmMccccc',
  '....kmmmmMMccccc',
  '....kmmmMMMppppp',
  '....kmmMMmMggggg',
  '.....kk.kMMggggg',
  '........kMMggggg',
  '........kMMggMMM',
  '........kgggk...',
  '........kgggk...',
  '........kPPPk...',
  '........kPPPk...',
  '.......kPPPPk...',
  '.......kkkkkk...',
  '................',
  '................',
  '................',
];

const RANGER_WALK_BODY_HALF = [
  '................',
  '................',
  '................',
  '................',
  '...........kkkkk',
  '.........kkmnnnn',
  '........kmmnnmmm',
  '.......kmmnmmmmm',
  '......kmmmMMMMMM',
  '......kmmMkppppp',
  '......kmmkphpppp',
  '......kmmkppkkpp',
  '......kmmkppkkpp',
  '......kmmkpopppp',
  '.......kmkkppppp',
  '......kmmmkyyyyy',
  '.....kmmnnmccccc',
  '.....kmmmmMccccc',
  '....kmmmmMMccccc',
  '....kmmmMMMppppp',
  '.....kk.kMMggggg',
  '........kMMggggg',
  '........kMMggggg',
  '........kMMggMMM',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
];

const RANGER_FRONT_LEG = [
  'kgggk',
  'kgggk',
  'kpPPk',
  'kPPPk',
  'kPPPk',
  'kkkkk',
];
const RANGER_BACK_LEG = [
  'kGGk',
  'kPPk',
  'kkkk',
];

const RANGER_STRIDE_LEFT = buildStrideOverlays({
  side: 'left',
  yStart: 24,
  yEnd: 29,
  frontLegRows: RANGER_FRONT_LEG,
  backLegRows: RANGER_BACK_LEG,
  leftCol: 9,
  rightCol: 18,
});

const RANGER_STRIDE_RIGHT = buildStrideOverlays({
  side: 'right',
  yStart: 24,
  yEnd: 29,
  frontLegRows: RANGER_FRONT_LEG,
  backLegRows: RANGER_BACK_LEG,
  leftCol: 9,
  rightCol: 18,
});

const RANGER_BOW_IDLE: ReadonlyArray<PixelOverlay> = [
  [25, 13, 'k'], [26, 13, 'P'], [27, 13, 'k'],
  [26, 14, 'k'], [27, 14, 'p'], [28, 14, 'k'],
  [27, 15, 'k'], [28, 15, 'P'], [29, 15, 'k'],
  [25, 14, 'c'], [25, 15, 'c'], [25, 16, 'c'], [25, 17, 'c'],
  [25, 18, 'c'], [25, 19, 'c'], [25, 20, 'c'], [25, 21, 'c'],
  [28, 16, 'k'], [29, 16, 'P'], [30, 16, 'k'],
  [28, 17, 'k'], [29, 17, 'y'], [30, 17, 'k'],
  [28, 18, 'k'], [29, 18, 'y'], [30, 18, 'k'],
  [28, 19, 'k'], [29, 19, 'P'], [30, 19, 'k'],
  [27, 20, 'k'], [28, 20, 'P'], [29, 20, 'k'],
  [26, 21, 'k'], [27, 21, 'p'], [28, 21, 'k'],
  [25, 22, 'k'], [26, 22, 'P'], [27, 22, 'k'],
];

const RANGER_BOW_WALK: ReadonlyArray<PixelOverlay> =
  RANGER_BOW_IDLE.map(([x, y, ch]) => [x, Math.min(31, y + 1), ch]);

const RANGER_BOW_ATTACK: ReadonlyArray<PixelOverlay> = [
  ...RANGER_BOW_IDLE,
  [24, 17, 'w'], [25, 17, 'n'], [26, 17, 'n'], [27, 17, 'w'], [28, 17, 'w'], [29, 17, 'n'], [30, 17, 'w'], [31, 17, 'w'],
  [30, 16, 'n'], [30, 18, 'n'],
];

// ============================================================================
// 3. KNIGHT (Baby-blue plumed helm, cream & butter plate armor, sword & shield)
// ============================================================================

const KNIGHT_IDLE_HALF = [
  '................',
  '..............kk',
  '............kkrr',
  '...........krrxx',
  '...........kkrrr',
  '.........kkkbbii',
  '........kbbiiibb',
  '.......kbbbibbbb',
  '.......kbbbBBbbb',
  '.......kbbkkkkkk',
  '.......kbbkppppp',
  '.......kbbkpkppp',
  '.......kbbkkkkkk',
  '........kkBBBBBB',
  '......kkkkbbbbbb',
  '.....kbbiiyccccc',
  '.....kbbbbyccccc',
  '.....kbbbBkyyyyy',
  '.....kbbBBcccccc',
  '.....kBBBkbbbbbb',
  '......kkk.kbbBBb',
  '..........kbbBBb',
  '.........kbbBBBB',
  '.........kbbbk..',
  '.........kBBBk..',
  '........kbbbbk..',
  '........kBBBBk..',
  '........kttttk..',
  '........kkkkkk..',
  '................',
  '................',
  '................',
];

const KNIGHT_WALK_BODY_HALF = [
  '................',
  '................',
  '..............kk',
  '............kkrr',
  '...........krrxx',
  '...........kkrrr',
  '.........kkkbbii',
  '........kbbiiibb',
  '.......kbbbibbbb',
  '.......kbbbBBbbb',
  '.......kbbkkkkkk',
  '.......kbbkppppp',
  '.......kbbkpkppp',
  '.......kbbkkkkkk',
  '........kkBBBBBB',
  '......kkkkbbbbbb',
  '.....kbbiiyccccc',
  '.....kbbbbyccccc',
  '.....kbbbBkyyyyy',
  '.....kbbBBcccccc',
  '......kkk.kbbBBb',
  '..........kbbBBb',
  '..........kbbBBb',
  '.........kbbBBBB',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
];

const KNIGHT_FRONT_LEG = [
  'kbbbk',
  'kbiBk',
  'kBBBk',
  'kBBBk',
  'ktttk',
  'kkkkk',
];
const KNIGHT_BACK_LEG = [
  'kBBk',
  'kttk',
  'kkkk',
];

const KNIGHT_STRIDE_LEFT = buildStrideOverlays({
  side: 'left',
  yStart: 24,
  yEnd: 29,
  frontLegRows: KNIGHT_FRONT_LEG,
  backLegRows: KNIGHT_BACK_LEG,
  leftCol: 9,
  rightCol: 18,
});

const KNIGHT_STRIDE_RIGHT = buildStrideOverlays({
  side: 'right',
  yStart: 24,
  yEnd: 29,
  frontLegRows: KNIGHT_FRONT_LEG,
  backLegRows: KNIGHT_BACK_LEG,
  leftCol: 9,
  rightCol: 18,
});

const KNIGHT_GEAR_IDLE: ReadonlyArray<PixelOverlay> = [
  [3, 16, 'k'], [4, 16, 'k'], [5, 16, 'k'], [6, 16, 'k'],
  [2, 17, 'k'], [3, 17, 'y'], [4, 17, 'y'], [5, 17, 'y'], [6, 17, 'k'],
  [2, 18, 'k'], [3, 18, 'b'], [4, 18, 'i'], [5, 18, 'b'], [6, 18, 'k'],
  [2, 19, 'k'], [3, 19, 'b'], [4, 19, 'w'], [5, 19, 'b'], [6, 19, 'k'],
  [2, 20, 'k'], [3, 20, 'b'], [4, 20, 'y'], [5, 20, 'b'], [6, 20, 'k'],
  [3, 21, 'k'], [4, 21, 'B'], [5, 21, 'B'], [6, 21, 'k'],
  [4, 22, 'k'], [5, 22, 'k'],
  [27, 7, 'k'],
  [26, 8, 'k'], [27, 8, 'w'], [28, 8, 'k'],
  [26, 9, 'k'], [27, 9, 'i'], [28, 9, 'k'],
  [26, 10, 'k'], [27, 10, 'w'], [28, 10, 'k'],
  [26, 11, 'k'], [27, 11, 'i'], [28, 11, 'k'],
  [26, 12, 'k'], [27, 12, 'w'], [28, 12, 'k'],
  [26, 13, 'k'], [27, 13, 'i'], [28, 13, 'k'],
  [26, 14, 'k'], [27, 14, 'w'], [28, 14, 'k'],
  [26, 15, 'k'], [27, 15, 'i'], [28, 15, 'k'],
  [26, 16, 'k'], [27, 16, 'w'], [28, 16, 'k'],
  [26, 17, 'k'], [27, 17, 'i'], [28, 17, 'k'],
  [25, 18, 'k'], [26, 18, 'y'], [27, 18, 'y'], [28, 18, 'y'], [29, 18, 'k'],
  [26, 19, 'k'], [27, 19, 'P'], [28, 19, 'k'],
  [26, 20, 'k'], [27, 20, 'P'], [28, 20, 'k'],
  [26, 21, 'k'], [27, 21, 'y'], [28, 21, 'k'],
  [27, 22, 'k'],
];

const KNIGHT_GEAR_WALK: ReadonlyArray<PixelOverlay> =
  KNIGHT_GEAR_IDLE.map(([x, y, ch]) => [x, Math.min(31, y + 1), ch]);

const KNIGHT_GEAR_ATTACK: ReadonlyArray<PixelOverlay> = [
  [3, 15, 'k'], [4, 15, 'k'], [5, 15, 'k'], [6, 15, 'k'],
  [2, 16, 'k'], [3, 16, 'y'], [4, 16, 'y'], [5, 16, 'y'], [6, 16, 'k'],
  [2, 17, 'k'], [3, 17, 'b'], [4, 17, 'w'], [5, 17, 'b'], [6, 17, 'k'],
  [2, 18, 'k'], [3, 18, 'b'], [4, 18, 'y'], [5, 18, 'b'], [6, 18, 'k'],
  [3, 19, 'k'], [4, 19, 'B'], [5, 19, 'B'], [6, 19, 'k'],
  [4, 20, 'k'], [5, 20, 'k'],
  [25, 16, 'k'], [25, 17, 'y'], [25, 18, 'y'], [25, 19, 'y'], [25, 20, 'k'],
  [26, 17, 'k'], [27, 17, 'k'], [28, 17, 'k'], [29, 17, 'k'], [30, 17, 'k'],
  [26, 18, 'w'], [27, 18, 'w'], [28, 18, 'i'], [29, 18, 'w'], [30, 18, 'w'], [31, 18, 'w'],
  [26, 19, 'k'], [27, 19, 'k'], [28, 19, 'k'], [29, 19, 'k'], [30, 19, 'k'],
  [29, 15, 'w'], [30, 16, 'i'], [30, 20, 'i'], [29, 21, 'w'],
];

// ============================================================================
// 4. ALCHEMIST (Peach beret, 2-lens brass goggles, cream lab coat, mint flask)
// ============================================================================

const ALCHEMIST_IDLE_HALF = [
  '................',
  '................',
  '..........kkkkkk',
  '........kkpphhhh',
  '.......kppphpppp',
  '......kppppppppp',
  '......kppPPPPPPp',
  '.......kkYYYYYYk',
  '.......kYkbbbwYk',
  '.......kYkbwwwYY',
  '.......kkYYYYYYk',
  '........kphppppp',
  '........kpoppppp',
  '........kppppppp',
  '........kkpppppp',
  '.......kcckmmmmm',
  '......kccckmmmmm',
  '.....kcccccccccc',
  '.....kcccCyyyyyy',
  '.....kcccCmmmccc',
  '.....kcccCcccccc',
  '......kccCcccccc',
  '......kccCccCCCC',
  '......kccCcccccc',
  '.......kkCcck...',
  '........kPPPk...',
  '........kPPPk...',
  '.......kPPPPk...',
  '.......kkkkkk...',
  '................',
  '................',
  '................',
];

const ALCHEMIST_WALK_BODY_HALF = [
  '................',
  '................',
  '................',
  '..........kkkkkk',
  '........kkpphhhh',
  '.......kppphpppp',
  '......kppppppppp',
  '......kppPPPPPPp',
  '.......kkYYYYYYk',
  '.......kYkbbbwYk',
  '.......kYkbwwwYY',
  '.......kkYYYYYYk',
  '........kphppppp',
  '........kpoppppp',
  '........kppppppp',
  '........kkpppppp',
  '.......kcckmmmmm',
  '......kccckmmmmm',
  '.....kcccccccccc',
  '.....kcccCyyyyyy',
  '.....kcccCmmmccc',
  '.....kcccCcccccc',
  '......kccCcccccc',
  '......kccCccCCCC',
  '.......kkCcccccc',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
];

const ALCHEMIST_FRONT_LEG = [
  'kccck',
  'kpPPk',
  'kPPPk',
  'kPPPk',
  'kkkkk',
];
const ALCHEMIST_BACK_LEG = [
  'kPPk',
  'kkkk',
];

const ALCHEMIST_STRIDE_LEFT = buildStrideOverlays({
  side: 'left',
  yStart: 25,
  yEnd: 29,
  frontLegRows: ALCHEMIST_FRONT_LEG,
  backLegRows: ALCHEMIST_BACK_LEG,
  leftCol: 9,
  rightCol: 18,
});

const ALCHEMIST_STRIDE_RIGHT = buildStrideOverlays({
  side: 'right',
  yStart: 25,
  yEnd: 29,
  frontLegRows: ALCHEMIST_FRONT_LEG,
  backLegRows: ALCHEMIST_BACK_LEG,
  leftCol: 9,
  rightCol: 18,
});

const ALCHEMIST_FLASK_IDLE: ReadonlyArray<PixelOverlay> = [
  [27, 14, 'n'],
  [26, 15, 'k'], [27, 15, 'P'], [28, 15, 'k'],
  [26, 16, 'k'], [27, 16, 'i'], [28, 16, 'k'],
  [25, 17, 'k'], [26, 17, 'i'], [27, 17, 'w'], [28, 17, 'i'], [29, 17, 'k'],
  [24, 18, 'k'], [25, 18, 'm'], [26, 18, 'n'], [27, 18, 'm'], [28, 18, 'm'], [29, 18, 'k'],
  [24, 19, 'k'], [25, 19, 'm'], [26, 19, 'w'], [27, 19, 'm'], [28, 19, 'M'], [29, 19, 'k'],
  [24, 20, 'k'], [25, 20, 'm'], [26, 20, 'm'], [27, 20, 'M'], [28, 20, 'M'], [29, 20, 'k'],
  [25, 21, 'k'], [26, 21, 'M'], [27, 21, 'M'], [28, 21, 'k'],
  [26, 22, 'k'], [27, 22, 'k'], [28, 22, 'k'],
];

const ALCHEMIST_FLASK_WALK: ReadonlyArray<PixelOverlay> =
  ALCHEMIST_FLASK_IDLE.map(([x, y, ch]) => [x, Math.min(31, y + 1), ch]);

const ALCHEMIST_FLASK_ATTACK: ReadonlyArray<PixelOverlay> = [
  [27, 8, 'w'], [29, 9, 'n'], [25, 10, 'n'],
  [26, 11, 'k'], [27, 11, 'P'], [28, 11, 'k'],
  [26, 12, 'k'], [27, 12, 'w'], [28, 12, 'k'],
  [25, 13, 'k'], [26, 13, 'n'], [27, 13, 'w'], [28, 13, 'n'], [29, 13, 'k'],
  [24, 14, 'k'], [25, 14, 'n'], [26, 14, 'w'], [27, 14, 'm'], [28, 14, 'n'], [29, 14, 'k'],
  [24, 15, 'k'], [25, 15, 'm'], [26, 15, 'n'], [27, 15, 'm'], [28, 15, 'm'], [29, 15, 'k'],
  [25, 16, 'k'], [26, 16, 'm'], [27, 16, 'M'], [28, 16, 'k'],
  [26, 17, 'k'], [27, 17, 'k'], [28, 17, 'k'],
];

// ============================================================================
// 5. MOCHI BRAWLER (Strawberry-mochi hood, berry headband, sleeveless gi, whipped gauntlets)
// ============================================================================

const MOCHI_BRAWLER_IDLE_HALF = [
  '................',
  '................',
  '..........kkkkkk',
  '........kkooowwo',
  '.......kooowoooo',
  '......koorrrrrrr',
  '......korRRryyRR',
  '......koorrrrrrr',
  '......kooccccccc',
  '......koccwccccc',
  '......kocckkcccc',
  '......kocckwcccc',
  '......kooorccccc',
  '.......koccccccc',
  '........kkcccccc',
  '......kkookrrrrr',
  '.....koooookrRRr',
  '....kocccookrrrk',
  '....kcwwcookrrrk',
  '....kcwwcookrrrr',
  '....kccccooOyyyy',
  '.....kccCooOrrrr',
  '......kkOooOrrRR',
  '.......kOooOrrRR',
  '.......kOOOkrrk.',
  '........kOOOk...',
  '........kOOOk...',
  '.......kRRRRk...',
  '.......kkkkkk...',
  '................',
  '................',
  '................',
];

const MOCHI_BRAWLER_WALK_BODY_HALF = [
  '................',
  '................',
  '................',
  '..........kkkkkk',
  '........kkooowwo',
  '.......kooowoooo',
  '......koorrrrrrr',
  '......korRRryyRR',
  '......koorrrrrrr',
  '......kooccccccc',
  '......koccwccccc',
  '......kocckkcccc',
  '......kocckwcccc',
  '......kooorccccc',
  '.......koccccccc',
  '........kkcccccc',
  '......kkookrrrrr',
  '.....koooookrRRr',
  '....kocccookrrrk',
  '....kcwwcookrrrk',
  '....kcwwcookrrrr',
  '....kccccooOyyyy',
  '.....kccCooOrrrr',
  '......kkOooOrrRR',
  '.......kOooOrrRR',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
];

const MOCHI_BRAWLER_FRONT_LEG = [
  'kOOOk',
  'kOORk',
  'kRRRk',
  'kRRRk',
  'kkkkk',
];
const MOCHI_BRAWLER_BACK_LEG = [
  'kRRk',
  'kkkk',
];

const MOCHI_BRAWLER_STRIDE_LEFT = buildStrideOverlays({
  side: 'left',
  yStart: 25,
  yEnd: 29,
  frontLegRows: MOCHI_BRAWLER_FRONT_LEG,
  backLegRows: MOCHI_BRAWLER_BACK_LEG,
  leftCol: 9,
  rightCol: 18,
});

const MOCHI_BRAWLER_STRIDE_RIGHT = buildStrideOverlays({
  side: 'right',
  yStart: 25,
  yEnd: 29,
  frontLegRows: MOCHI_BRAWLER_FRONT_LEG,
  backLegRows: MOCHI_BRAWLER_BACK_LEG,
  leftCol: 9,
  rightCol: 18,
});

// Trailing berry headband ribbon + oversized whipped-cream boxing gauntlets
const MOCHI_BRAWLER_FISTS_IDLE: ReadonlyArray<PixelOverlay> = [
  // Headband fluttering tails on left
  [3, 6, 'k'], [4, 6, 'r'], [5, 6, 'r'],
  [2, 7, 'k'], [3, 7, 'r'], [4, 7, 'R'], [5, 7, 'k'],
  [3, 8, 'k'], [4, 8, 'k'],
  // Right raised whipped-cream knuckle glove
  [25, 16, 'k'], [26, 16, 'k'], [27, 16, 'k'], [28, 16, 'k'],
  [24, 17, 'k'], [25, 17, 'w'], [26, 17, 'w'], [27, 17, 'c'], [28, 17, 'o'], [29, 17, 'k'],
  [24, 18, 'k'], [25, 18, 'w'], [26, 18, 'c'], [27, 18, 'c'], [28, 18, 'o'], [29, 18, 'k'],
  [24, 19, 'k'], [25, 19, 'c'], [26, 19, 'c'], [27, 19, 'C'], [28, 19, 'O'], [29, 19, 'k'],
  [25, 20, 'k'], [26, 20, 'r'], [27, 20, 'r'], [28, 20, 'k'],
  [26, 21, 'k'], [27, 21, 'k'],
];

const MOCHI_BRAWLER_FISTS_WALK: ReadonlyArray<PixelOverlay> =
  MOCHI_BRAWLER_FISTS_IDLE.map(([x, y, ch]) => [x, Math.min(31, y + 1), ch]);

const MOCHI_BRAWLER_FISTS_ATTACK: ReadonlyArray<PixelOverlay> = [
  // Headband tails whipped back
  [2, 5, 'k'], [3, 5, 'r'], [4, 5, 'r'], [5, 5, 'r'],
  [1, 6, 'k'], [2, 6, 'r'], [3, 6, 'R'], [4, 6, 'R'], [5, 6, 'k'],
  // Extended forward whipped-cream haymaker punch + berry shock sparks
  [24, 15, 'k'], [25, 15, 'k'], [26, 15, 'k'], [27, 15, 'k'], [28, 15, 'k'], [29, 15, 'k'],
  [23, 16, 'k'], [24, 16, 'r'], [25, 16, 'w'], [26, 16, 'w'], [27, 16, 'w'], [28, 16, 'c'], [29, 16, 'o'], [30, 16, 'k'],
  [23, 17, 'k'], [24, 17, 'r'], [25, 17, 'w'], [26, 17, 'w'], [27, 17, 'c'], [28, 17, 'c'], [29, 17, 'o'], [30, 17, 'k'],
  [23, 18, 'k'], [24, 18, 'R'], [25, 18, 'c'], [26, 18, 'c'], [27, 18, 'C'], [28, 18, 'O'], [29, 18, 'O'], [30, 18, 'k'],
  [24, 19, 'k'], [25, 19, 'k'], [26, 19, 'k'], [27, 19, 'k'], [28, 19, 'k'], [29, 19, 'k'],
  // Crescent punch impact sparks
  [31, 14, 'w'], [31, 16, 'o'], [31, 18, 'o'], [31, 20, 'w'],
  [30, 13, 'o'], [30, 21, 'o'],
];

const SHINOBI_STRIDE_LEFT = buildStrideOverlays({
  side: 'left',
  yStart: 23,
  yEnd: 27,
  frontLegRows: SHINOBI_FRONT_LEG,
  backLegRows: SHINOBI_BACK_LEG,
  leftCol: 9,
  rightCol: 19,
});

const SHINOBI_STRIDE_RIGHT = buildStrideOverlays({
  side: 'right',
  yStart: 23,
  yEnd: 27,
  frontLegRows: SHINOBI_FRONT_LEG,
  backLegRows: SHINOBI_BACK_LEG,
  leftCol: 9,
  rightCol: 19,
});

export function bakeHeroes32(): Record<HeroId, HeroSpriteFrames> {
  return {
    shinobi: [
      bakeMirrored(SHINOBI_IDLE_HALF, 16, undefined, SHINOBI_GEAR_IDLE),
      bakeMirrored(SHINOBI_WALK_BODY_HALF, 16, undefined, [...SHINOBI_STRIDE_LEFT, ...SHINOBI_GEAR_WALK]),
      bakeMirrored(SHINOBI_WALK_BODY_HALF, 16, undefined, [...SHINOBI_STRIDE_RIGHT, ...SHINOBI_GEAR_WALK]),
      bakeMirrored(SHINOBI_IDLE_HALF, 16, undefined, SHINOBI_GEAR_ATTACK),
    ],
    mage: [
      bakeMirrored(MAGE_IDLE_HALF, 16, undefined, MAGE_STAFF_IDLE),
      bakeMirrored(MAGE_WALK_BODY_HALF, 16, undefined, [...MAGE_STRIDE_LEFT, ...MAGE_STAFF_WALK]),
      bakeMirrored(MAGE_WALK_BODY_HALF, 16, undefined, [...MAGE_STRIDE_RIGHT, ...MAGE_STAFF_WALK]),
      bakeMirrored(MAGE_IDLE_HALF, 16, undefined, MAGE_STAFF_ATTACK),
    ],
    ranger: [
      bakeMirrored(RANGER_IDLE_HALF, 16, undefined, RANGER_BOW_IDLE),
      bakeMirrored(RANGER_WALK_BODY_HALF, 16, undefined, [...RANGER_STRIDE_LEFT, ...RANGER_BOW_WALK]),
      bakeMirrored(RANGER_WALK_BODY_HALF, 16, undefined, [...RANGER_STRIDE_RIGHT, ...RANGER_BOW_WALK]),
      bakeMirrored(RANGER_IDLE_HALF, 16, undefined, RANGER_BOW_ATTACK),
    ],
    knight: [
      bakeMirrored(KNIGHT_IDLE_HALF, 16, undefined, KNIGHT_GEAR_IDLE),
      bakeMirrored(KNIGHT_WALK_BODY_HALF, 16, undefined, [...KNIGHT_STRIDE_LEFT, ...KNIGHT_GEAR_WALK]),
      bakeMirrored(KNIGHT_WALK_BODY_HALF, 16, undefined, [...KNIGHT_STRIDE_RIGHT, ...KNIGHT_GEAR_WALK]),
      bakeMirrored(KNIGHT_IDLE_HALF, 16, undefined, KNIGHT_GEAR_ATTACK),
    ],
    alchemist: [
      bakeMirrored(ALCHEMIST_IDLE_HALF, 16, undefined, ALCHEMIST_FLASK_IDLE),
      bakeMirrored(ALCHEMIST_WALK_BODY_HALF, 16, undefined, [...ALCHEMIST_STRIDE_LEFT, ...ALCHEMIST_FLASK_WALK]),
      bakeMirrored(ALCHEMIST_WALK_BODY_HALF, 16, undefined, [...ALCHEMIST_STRIDE_RIGHT, ...ALCHEMIST_FLASK_WALK]),
      bakeMirrored(ALCHEMIST_IDLE_HALF, 16, undefined, ALCHEMIST_FLASK_ATTACK),
    ],
    mochi_brawler: [
      bakeMirrored(MOCHI_BRAWLER_IDLE_HALF, 16, undefined, MOCHI_BRAWLER_FISTS_IDLE),
      bakeMirrored(MOCHI_BRAWLER_WALK_BODY_HALF, 16, undefined, [
        ...MOCHI_BRAWLER_STRIDE_LEFT,
        ...MOCHI_BRAWLER_FISTS_WALK,
      ]),
      bakeMirrored(MOCHI_BRAWLER_WALK_BODY_HALF, 16, undefined, [
        ...MOCHI_BRAWLER_STRIDE_RIGHT,
        ...MOCHI_BRAWLER_FISTS_WALK,
      ]),
      bakeMirrored(MOCHI_BRAWLER_IDLE_HALF, 16, undefined, MOCHI_BRAWLER_FISTS_ATTACK),
    ],
  };
}
