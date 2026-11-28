import type { HeroId } from '@shared/data/types';
import { bakeMirrored } from './spriteCache';

/**
 * 32x32 playable hero sprites with 3-frame animations:
 *   [0] idle / walk A
 *   [1] walk B (step + robe/cloak bob)
 *   [2] attack / cast (raised weapon + bright accent)
 *
 * Symmetrical chibi bodies are authored as compact 16x32 left-half grids
 * (cols 0..15, where col 15 meets the vertical centerline) and mirrored via
 * `mirrorHorizontal()` inside `bakeMirrored()`. Asymmetric held weapons
 * (staff, bow, sword/shield, potion flask) are applied cleanly as overlays.
 */

export type HeroSpriteFrames = [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];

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

const MAGE_WALK_HALF = [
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
  '.....klllLllllvl',
  '......kllLLlllll',
  '.......kkLLlllll',
  '.......kLLk.....',
  '......kPPk......',
  '......kPPk......',
  '......kkkk......',
  '................',
  '................',
];

const MAGE_STAFF_IDLE: ReadonlyArray<readonly [number, number, string]> = [
  // Glowing star crystal at top of staff (x=26..29, y=9..12)
  [27, 9, 'k'],
  [26, 10, 'k'], [27, 10, 'z'], [28, 10, 'k'],
  [25, 11, 'k'], [26, 11, 'y'], [27, 11, 'w'], [28, 11, 'y'], [29, 11, 'k'],
  [26, 12, 'k'], [27, 12, 'y'], [28, 12, 'k'],
  // Wooden staff shaft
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

const MAGE_STAFF_WALK: ReadonlyArray<readonly [number, number, string]> =
  MAGE_STAFF_IDLE.map(([x, y, ch]) => [x, Math.min(31, y + 1), ch]);

const MAGE_STAFF_ATTACK: ReadonlyArray<readonly [number, number, string]> = [
  // Raised staff + bright radiant starburst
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
// 2. RANGER (Mint hooded cloak, coral scarf, cream tunic, leather boots, bow)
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

const RANGER_WALK_HALF = [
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
  '........kMMggMMM',
  '.......kgggk....',
  '.......kgggk....',
  '......kPPPk.....',
  '......kPPPk.....',
  '.....kPPPPk.....',
  '.....kkkkkk.....',
  '................',
  '................',
  '................',
];

const RANGER_BOW_IDLE: ReadonlyArray<readonly [number, number, string]> = [
  // Curved pastel bow on right side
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

const RANGER_BOW_WALK: ReadonlyArray<readonly [number, number, string]> =
  RANGER_BOW_IDLE.map(([x, y, ch]) => [x, Math.min(31, y + 1), ch]);

const RANGER_BOW_ATTACK: ReadonlyArray<readonly [number, number, string]> = [
  ...RANGER_BOW_IDLE,
  // Glowing nocked arrow pointing right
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

const KNIGHT_WALK_HALF = [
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
  '.........kbbBBBB',
  '........kbbbk...',
  '........kBBBk...',
  '.......kbbbbk...',
  '.......kBBBBk...',
  '.......kttttk...',
  '.......kkkkkk...',
  '................',
  '................',
  '................',
];

const KNIGHT_GEAR_IDLE: ReadonlyArray<readonly [number, number, string]> = [
  // Left-hand pastel kite shield (x=2..6, y=16..22)
  [3, 16, 'k'], [4, 16, 'k'], [5, 16, 'k'], [6, 16, 'k'],
  [2, 17, 'k'], [3, 17, 'y'], [4, 17, 'y'], [5, 17, 'y'], [6, 17, 'k'],
  [2, 18, 'k'], [3, 18, 'b'], [4, 18, 'i'], [5, 18, 'b'], [6, 18, 'k'],
  [2, 19, 'k'], [3, 19, 'b'], [4, 19, 'w'], [5, 19, 'b'], [6, 19, 'k'],
  [2, 20, 'k'], [3, 20, 'b'], [4, 20, 'y'], [5, 20, 'b'], [6, 20, 'k'],
  [3, 21, 'k'], [4, 21, 'B'], [5, 21, 'B'], [6, 21, 'k'],
  [4, 22, 'k'], [5, 22, 'k'],
  // Right-hand greatsword held upright (x=26..29, y=7..22)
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

const KNIGHT_GEAR_WALK: ReadonlyArray<readonly [number, number, string]> =
  KNIGHT_GEAR_IDLE.map(([x, y, ch]) => [x, Math.min(31, y + 1), ch]);

const KNIGHT_GEAR_ATTACK: ReadonlyArray<readonly [number, number, string]> = [
  // Shield raised slightly
  [3, 15, 'k'], [4, 15, 'k'], [5, 15, 'k'], [6, 15, 'k'],
  [2, 16, 'k'], [3, 16, 'y'], [4, 16, 'y'], [5, 16, 'y'], [6, 16, 'k'],
  [2, 17, 'k'], [3, 17, 'b'], [4, 17, 'w'], [5, 17, 'b'], [6, 17, 'k'],
  [2, 18, 'k'], [3, 18, 'b'], [4, 18, 'y'], [5, 18, 'b'], [6, 18, 'k'],
  [3, 19, 'k'], [4, 19, 'B'], [5, 19, 'B'], [6, 19, 'k'],
  [4, 20, 'k'], [5, 20, 'k'],
  // Greatsword swung forward horizontally with bright slash glint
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

const ALCHEMIST_WALK_HALF = [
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
  '......kccCccCCCC',
  '.......kkCcck...',
  '.......kPPPk....',
  '.......kPPPk....',
  '......kPPPPk....',
  '......kkkkkk....',
  '................',
  '................',
  '................',
  '................',
];

const ALCHEMIST_FLASK_IDLE: ReadonlyArray<readonly [number, number, string]> = [
  // Bubbling mint potion flask on right side (x=24..29, y=14..22)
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

const ALCHEMIST_FLASK_WALK: ReadonlyArray<readonly [number, number, string]> =
  ALCHEMIST_FLASK_IDLE.map(([x, y, ch]) => [x, Math.min(31, y + 1), ch]);

const ALCHEMIST_FLASK_ATTACK: ReadonlyArray<readonly [number, number, string]> = [
  // Raised glowing flask + rising pastel bubbles
  [27, 8, 'w'], [29, 9, 'n'], [25, 10, 'n'],
  [26, 11, 'k'], [27, 11, 'P'], [28, 11, 'k'],
  [26, 12, 'k'], [27, 12, 'w'], [28, 12, 'k'],
  [25, 13, 'k'], [26, 13, 'n'], [27, 13, 'w'], [28, 13, 'n'], [29, 13, 'k'],
  [24, 14, 'k'], [25, 14, 'n'], [26, 14, 'w'], [27, 14, 'm'], [28, 14, 'n'], [29, 14, 'k'],
  [24, 15, 'k'], [25, 15, 'm'], [26, 15, 'n'], [27, 15, 'm'], [28, 15, 'm'], [29, 15, 'k'],
  [25, 16, 'k'], [26, 16, 'm'], [27, 16, 'M'], [28, 16, 'k'],
  [26, 17, 'k'], [27, 17, 'k'], [28, 17, 'k'],
];

export function bakeHeroes32(): Record<HeroId, HeroSpriteFrames> {
  return {
    mage: [
      bakeMirrored(MAGE_IDLE_HALF, 16, undefined, MAGE_STAFF_IDLE),
      bakeMirrored(MAGE_WALK_HALF, 16, undefined, MAGE_STAFF_WALK),
      bakeMirrored(MAGE_IDLE_HALF, 16, undefined, MAGE_STAFF_ATTACK),
    ],
    ranger: [
      bakeMirrored(RANGER_IDLE_HALF, 16, undefined, RANGER_BOW_IDLE),
      bakeMirrored(RANGER_WALK_HALF, 16, undefined, RANGER_BOW_WALK),
      bakeMirrored(RANGER_IDLE_HALF, 16, undefined, RANGER_BOW_ATTACK),
    ],
    knight: [
      bakeMirrored(KNIGHT_IDLE_HALF, 16, undefined, KNIGHT_GEAR_IDLE),
      bakeMirrored(KNIGHT_WALK_HALF, 16, undefined, KNIGHT_GEAR_WALK),
      bakeMirrored(KNIGHT_IDLE_HALF, 16, undefined, KNIGHT_GEAR_ATTACK),
    ],
    alchemist: [
      bakeMirrored(ALCHEMIST_IDLE_HALF, 16, undefined, ALCHEMIST_FLASK_IDLE),
      bakeMirrored(ALCHEMIST_WALK_HALF, 16, undefined, ALCHEMIST_FLASK_WALK),
      bakeMirrored(ALCHEMIST_IDLE_HALF, 16, undefined, ALCHEMIST_FLASK_ATTACK),
    ],
  };
}
