/** 16x16 regular mob half-matrices and their pastel palette variants. Pure data; baked into canvases by ../sprites.ts. */
import { PALETTE } from '../palette';

// ============================================================================
// REGULAR MOB 8x16 HALF-GRIDS & 4 PASTEL PALETTE VARIANTS
// ============================================================================

export const MOB_SLIME_0_HALF = [
  '........',
  '........',
  '........',
  '........',
  '.....kkk',
  '...kkooo',
  '..koowwo',
  '..koowoo',
  '.koorooo',
  '.koorkoo',
  '.koooooo',
  '.koooOoo',
  '..kOOOOO',
  '...kkkkk',
  '........',
  '........',
];

export const MOB_SLIME_1_HALF = [
  '........',
  '........',
  '........',
  '........',
  '........',
  '........',
  '....kkkk',
  '..kkoooo',
  '.koowwoo',
  '.koorkoo',
  '.koooooo',
  '.kOOOOOO',
  '..kkkkkk',
  '........',
  '........',
  '........',
];

export const MOB_GOLEM_0_HALF = [
  '....kkkk',
  '...kSSSS',
  '..kSSsss',
  '..kSskks',
  '..kSskys',
  '.kkSSSSS',
  'kSSsSSSS',
  'kSSsSSky',
  'kSSsSSky',
  'kSSsSSSS',
  'ksssksss',
  '.kk.kss.',
  '....kss.',
  '...kttt.',
  '...kkkk.',
  '........',
];

export const MOB_GOLEM_1_HALF = [
  '........',
  '....kkkk',
  '...kSSSS',
  '..kSSsss',
  '..kSskks',
  '..kSskys',
  '.kkSSSSS',
  'kSSsSSSS',
  'kSSsSSky',
  'kSSsSSky',
  'ksssksss',
  '.kk.kss.',
  '...kss..',
  '..kttt..',
  '..kkkk..',
  '........',
];

export const MOB_WISP_0_HALF = [
  '.......k',
  '......ku',
  '.....kuu',
  '....kuuw',
  '...kuuuu',
  '...kuuky',
  '...kuuky',
  '...kuuUU',
  '....kuuU',
  '.....kku',
  '....k.ku',
  '.....k.k',
  '......k.',
  '.......k',
  '........',
  '........',
];

export const MOB_WISP_1_HALF = [
  '........',
  '.......k',
  '......ku',
  '.....kuu',
  '....kuuw',
  '...kuuuu',
  '...kuuky',
  '...kuuky',
  '...kuuUU',
  '....kuuU',
  '.....kku',
  '...k..ku',
  '....k..k',
  '......k.',
  '........',
  '........',
];

export const MOB_MINISLIME_0_HALF = [
  '........',
  '........',
  '........',
  '........',
  '........',
  '........',
  '......kk',
  '....kkpp',
  '...kpwpp',
  '...kppkp',
  '...kpppp',
  '....kPPP',
  '.....kkk',
  '........',
  '........',
  '........',
];

export const MOB_MINISLIME_1_HALF = [
  '........',
  '........',
  '........',
  '........',
  '........',
  '........',
  '........',
  '.....kkk',
  '...kkppp',
  '..kpwkpp',
  '..kppppp',
  '...kPPPP',
  '....kkkk',
  '........',
  '........',
  '........',
];

/**
 * 4 cohesive pastel palette variants per regular mob:
 *   0: Strawberry Pink, 1: Mint Green, 2: Blueberry, 3: Lavender/Lemon
 */
export const SLIME_VARIANTS: ReadonlyArray<Readonly<Record<string, string>>> = [
  { o: PALETTE.rose, O: PALETTE.roseDark, r: PALETTE.coral },
  { o: PALETTE.mint, O: PALETTE.mintDark, r: PALETTE.mintLight },
  { o: PALETTE.babyBlue, O: PALETTE.babyBlueDark, r: PALETTE.periwinkle },
  { o: PALETTE.lavender, O: PALETTE.lavenderDark, r: PALETTE.butter },
];

export const GOLEM_VARIANTS: ReadonlyArray<Readonly<Record<string, string>>> = [
  { S: PALETTE.rose, s: PALETTE.roseDark, t: PALETTE.coralDark, y: PALETTE.butter },
  { S: PALETTE.mintLight, s: PALETTE.sage, t: PALETTE.sageDark, y: PALETTE.butterLight },
  { S: PALETTE.babyBlueLight, s: PALETTE.slateLight, t: PALETTE.slateDark, y: PALETTE.butter },
  { S: PALETTE.lavenderLight, s: PALETTE.lavender, t: PALETTE.lavenderDark, y: PALETTE.butter },
];

export const WISP_VARIANTS: ReadonlyArray<Readonly<Record<string, string>>> = [
  { u: PALETTE.rose, U: PALETTE.roseDark, y: PALETTE.butterLight },
  { u: PALETTE.mint, U: PALETTE.mintDark, y: PALETTE.butterLight },
  { u: PALETTE.periwinkle, U: PALETTE.periwinkleDark, y: PALETTE.butter },
  { u: PALETTE.butter, U: PALETTE.butterDark, y: PALETTE.lavenderLight },
];

export const MINISLIME_VARIANTS: ReadonlyArray<Readonly<Record<string, string>>> = [
  { p: PALETTE.peach, P: PALETTE.peachDark },
  { p: PALETTE.mint, P: PALETTE.mintDark },
  { p: PALETTE.babyBlue, P: PALETTE.babyBlueDark },
  { p: PALETTE.lavender, P: PALETTE.lavenderDark },
];

export const MOB_JELLYBEAN_0_HALF = [
  '........',
  '........',
  '........',
  '.....kkk',
  '.kk.kppp',
  'ksskkwwp',
  'ksSkpspp',
  'ksSkpkpp',
  'ksskkppp',
  '.kk.kPPp',
  '....kPPP',
  '.....kkk',
  '....k..k',
  '........',
  '........',
  '........',
];

export const MOB_JELLYBEAN_1_HALF = [
  '........',
  '........',
  '.....kkk',
  '....kppp',
  '.kk.kwwp',
  'ksskkspp',
  'ksSkpkpp',
  'ksskkppp',
  '.kk.kPPp',
  '....kPPP',
  '.....kkk',
  '.....k..',
  '........',
  '........',
  '........',
  '........',
];

export const JELLYBEAN_VARIANTS: readonly Record<string, string>[] = [
  { p: PALETTE.rose, P: PALETTE.roseDark, s: PALETTE.butter, S: PALETTE.butterDark },
  { p: PALETTE.butter, P: PALETTE.butterDark, s: PALETTE.rose, S: PALETTE.roseDark },
  { p: PALETTE.mint, P: PALETTE.mintDark, s: PALETTE.cream, S: PALETTE.peach },
  { p: PALETTE.babyBlue, P: PALETTE.babyBlueDark, s: PALETTE.butterLight, S: PALETTE.butter },
  { p: PALETTE.coral, P: PALETTE.coralDark, s: PALETTE.mintLight, S: PALETTE.mint },
  { p: PALETTE.lavender, P: PALETTE.lavenderDark, s: PALETTE.butter, S: PALETTE.butterDark },
];
