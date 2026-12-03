import { PALETTE } from './palette';
import type {
  AbilityIconId,
  ArtifactIconId,
  BossId,
  EnemySpriteId,
  GroundSpriteId,
  HeroId,
  IconId,
  PickupSpriteId,
  ProjectileSpriteId,
  SynergyIconId,
} from '@shared/data/types';
import {
  bakeMatrix,
  bakeMirrored,
  drawPixelSegment,
  drawPixelShadow,
  drawPixelSprite,
  drawRotatedPixelSprite,
  drawTintedPixelRing,
  getFlashSprite,
  getSpriteDataUrl,
  getTintedSprite,
  mirrorHorizontal,
  type ShadowSize,
} from './spriteCache';
import { bakeHeroes32, type HeroSpriteFrames } from './heroSprites';
import { bakeVfxSprites, type VfxSpriteAtlas } from './vfxSprites';
import {
  BOSS_KING_MOCHI_0_HALF,
  BOSS_KING_MOCHI_1_HALF,
  BOSS_LADY_WISTERIA_0_HALF,
  BOSS_LADY_WISTERIA_1_HALF,
  BOSS_AEGIS_0_HALF,
  BOSS_AEGIS_1_HALF,
  BOSS_TWIN_MACARON_MINT_0_HALF,
  BOSS_TWIN_MACARON_MINT_1_HALF,
  BOSS_TWIN_MACARON_ROSE_0_HALF,
  BOSS_TWIN_MACARON_ROSE_1_HALF,
  BOSS_COUNTESS_TIRAMISU_0_HALF,
  BOSS_COUNTESS_TIRAMISU_1_HALF,
  BOSS_ATTACK_SPARKLES,
} from './data/bosses';
import {
  MOB_SLIME_0_HALF,
  MOB_SLIME_1_HALF,
  MOB_GOLEM_0_HALF,
  MOB_GOLEM_1_HALF,
  MOB_WISP_0_HALF,
  MOB_WISP_1_HALF,
  MOB_MINISLIME_0_HALF,
  MOB_MINISLIME_1_HALF,
  SLIME_VARIANTS,
  GOLEM_VARIANTS,
  WISP_VARIANTS,
  MINISLIME_VARIANTS,
  MOB_JELLYBEAN_0_HALF,
  MOB_JELLYBEAN_1_HALF,
  JELLYBEAN_VARIANTS,
} from './data/mobs';
import {
  PICKUP_XP_SMALL,
  PICKUP_XP_MEDIUM,
  PICKUP_XP_LARGE,
  PICKUP_HEART,
  PICKUP_MAGNET,
  PICKUP_CHEST,
} from './data/pickups';
import {
  PROJ_FIREBALL,
  PROJ_ICE,
  PROJ_LIGHTNING,
  PROJ_ARCANE,
  PROJ_SHADOW,
  PROJ_BULLET,
  PROJ_ARROW,
  PROJ_AXE,
  PROJ_HAMMER,
  PROJ_SPEAR,
  PROJ_HOOK,
  PROJ_LICORICE,
  PROJ_BOBA,
  PROJ_CHAKRAM,
  PROJ_JAWBREAKER,
  PROJ_HONEYCOMB,
  PROJ_LYCHEE_WAVE,
  PROJ_SESAME,
  PROJ_ENEMY_ORB,
  PROJ_VIAL,
} from './data/projectiles';
import {
  GROUND_TILE,
  DECOR_FLOWER_PINK,
  DECOR_FLOWER_BLUE,
  DECOR_FLOWER_YELLOW,
  DECOR_CLOVER,
  DECOR_PEBBLE,
  DECOR_TUFT,
} from './data/ground';
import {
  ICON_MATRICES,
} from './data/icons';

export type {
  AbilityIconId,
  ArtifactIconId,
  BossId,
  EnemySpriteId,
  GroundSpriteId,
  HeroId,
  HeroSpriteFrames,
  IconId,
  PickupSpriteId,
  ProjectileSpriteId,
  ShadowSize,
  SynergyIconId,
  VfxSpriteAtlas,
};

export {
  drawPixelSegment,
  drawPixelShadow,
  drawPixelSprite,
  drawRotatedPixelSprite,
  drawTintedPixelRing,
  getFlashSprite,
  getSpriteDataUrl,
  getTintedSprite,
  mirrorHorizontal,
};

export type BossSpriteFrames = [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];

export interface SpriteAtlas {
  /** 32x32 playable heroes: [idle, walk, attack] */
  heroes: Record<HeroId, HeroSpriteFrames>;
  /** 16x16 regular mobs (variant 0 fallback): [walk0, walk1] */
  enemies: Record<EnemySpriteId, [HTMLCanvasElement, HTMLCanvasElement]>;
  /** 16x16 regular mobs in 4 cohesive pastel variants (strawberry, mint, blueberry, lavender) */
  enemyVariants: Record<EnemySpriteId, Array<[HTMLCanvasElement, HTMLCanvasElement]>>;
  /** 32x32 bosses: [idle, walk, attack] */
  bosses: Record<BossId, BossSpriteFrames>;
  pickups: Record<PickupSpriteId, HTMLCanvasElement>;
  projectiles: Record<ProjectileSpriteId, HTMLCanvasElement>;
  ground: Record<GroundSpriteId, HTMLCanvasElement>;
  vfx: VfxSpriteAtlas;
  icons: Record<IconId, HTMLCanvasElement>;
  iconUrls: Record<IconId, string>;
}

/**
 * Mirrors a 16-column half-matrix horizontally into a 32x32 boss sprite
 * via `mirrorHorizontal()`, applying optional asymmetric pixel overlays.
 */
function bakeMirrored32(
  halfRows: readonly string[],
  overlays?: ReadonlyArray<readonly [number, number, string]>
): HTMLCanvasElement {
  return bakeMirrored(halfRows, 16, undefined, overlays);
}

/**
 * Deterministically picks one of the 4 baked pastel palette variants for a regular mob.
 */
export function getEnemyVariantSprite(
  atlas: SpriteAtlas,
  spriteId: EnemySpriteId,
  entityId: number,
  frame: 0 | 1
): HTMLCanvasElement {
  const variants = atlas.enemyVariants[spriteId];
  const idx = ((entityId % variants.length) + variants.length) % variants.length;
  return variants[idx][frame];
}

// Pixel matrices (heroes in ./heroSprites.ts, everything else in ./data/*).
// ============================================================================
// SINGLETON ATLAS BAKERY & CACHED DATA URLS
// ============================================================================

let atlasInstance: SpriteAtlas | null = null;

export function initSprites(): SpriteAtlas {
  if (atlasInstance) return atlasInstance;

  // 32x32 playable heroes with 3-frame [idle, walk, attack] animations
  const heroes = bakeHeroes32();

  // 16x16 regular mobs in pastel palette variants via mirrorHorizontal() 8x16 half-grids
  const enemyVariants: Record<EnemySpriteId, Array<[HTMLCanvasElement, HTMLCanvasElement]>> = {
    slime: SLIME_VARIANTS.map((pal) => [
      bakeMirrored(MOB_SLIME_0_HALF, 8, pal),
      bakeMirrored(MOB_SLIME_1_HALF, 8, pal),
    ]),
    golem: GOLEM_VARIANTS.map((pal) => [
      bakeMirrored(MOB_GOLEM_0_HALF, 8, pal),
      bakeMirrored(MOB_GOLEM_1_HALF, 8, pal),
    ]),
    wisp: WISP_VARIANTS.map((pal) => [
      bakeMirrored(MOB_WISP_0_HALF, 8, pal),
      bakeMirrored(MOB_WISP_1_HALF, 8, pal),
    ]),
    minislime: MINISLIME_VARIANTS.map((pal) => [
      bakeMirrored(MOB_MINISLIME_0_HALF, 8, pal),
      bakeMirrored(MOB_MINISLIME_1_HALF, 8, pal),
    ]),
    jellybean: JELLYBEAN_VARIANTS.map((pal) => [
      bakeMirrored(MOB_JELLYBEAN_0_HALF, 8, pal),
      bakeMirrored(MOB_JELLYBEAN_1_HALF, 8, pal),
    ]),
  };

  const enemies: Record<EnemySpriteId, [HTMLCanvasElement, HTMLCanvasElement]> = {
    slime: enemyVariants.slime[0],
    golem: enemyVariants.golem[0],
    wisp: enemyVariants.wisp[0],
    minislime: enemyVariants.minislime[0],
    jellybean: enemyVariants.jellybean[0],
  };

  // 32x32 bosses with 3-frame [idle, walk, attack] animations via mirrorHorizontal() 16x32 half-grids
  const bosses: Record<BossId, BossSpriteFrames> = {
    king_mochi: [
      bakeMirrored32(BOSS_KING_MOCHI_0_HALF),
      bakeMirrored32(BOSS_KING_MOCHI_1_HALF),
      bakeMirrored32(BOSS_KING_MOCHI_1_HALF, BOSS_ATTACK_SPARKLES),
    ],
    lady_wisteria: [
      bakeMirrored32(BOSS_LADY_WISTERIA_0_HALF),
      bakeMirrored32(BOSS_LADY_WISTERIA_1_HALF),
      bakeMirrored32(BOSS_LADY_WISTERIA_1_HALF, BOSS_ATTACK_SPARKLES),
    ],
    aegis: [
      bakeMirrored32(BOSS_AEGIS_0_HALF),
      bakeMirrored32(BOSS_AEGIS_1_HALF),
      bakeMirrored32(BOSS_AEGIS_1_HALF, BOSS_ATTACK_SPARKLES),
    ],
    twin_macaron_mint: [
      bakeMirrored32(BOSS_TWIN_MACARON_MINT_0_HALF),
      bakeMirrored32(BOSS_TWIN_MACARON_MINT_1_HALF),
      bakeMirrored32(BOSS_TWIN_MACARON_MINT_1_HALF, BOSS_ATTACK_SPARKLES),
    ],
    twin_macaron_rose: [
      bakeMirrored32(BOSS_TWIN_MACARON_ROSE_0_HALF),
      bakeMirrored32(BOSS_TWIN_MACARON_ROSE_1_HALF),
      bakeMirrored32(BOSS_TWIN_MACARON_ROSE_1_HALF, BOSS_ATTACK_SPARKLES),
    ],
    countess_tiramisu: [
      bakeMirrored32(BOSS_COUNTESS_TIRAMISU_0_HALF),
      bakeMirrored32(BOSS_COUNTESS_TIRAMISU_1_HALF),
      bakeMirrored32(BOSS_COUNTESS_TIRAMISU_1_HALF, BOSS_ATTACK_SPARKLES),
    ],
  };

  const PICKUP_JAM_DROPLET = [
    '................',
    '.......kk.......',
    '......krrk......',
    '.....krrrrk.....',
    '....krrwwrrk....',
    '...krrwwrrrrk...',
    '...krrrrrrrrk...',
    '..krrwrrrrrrrk..',
    '..krrrrrrrrrrk..',
    '..krrRRRRRRrrk..',
    '...kRRRRRRRRk...',
    '....kRRRRRRk....',
    '.....kkkkkk.....',
    '................',
    '................',
    '................',
  ];

  const pickups: Record<PickupSpriteId, HTMLCanvasElement> = {
    xp_small: bakeMatrix(PICKUP_XP_SMALL),
    xp_medium: bakeMatrix(PICKUP_XP_MEDIUM),
    xp_large: bakeMatrix(PICKUP_XP_LARGE),
    heart: bakeMatrix(PICKUP_HEART),
    magnet: bakeMatrix(PICKUP_MAGNET),
    chest: bakeMatrix(PICKUP_CHEST),
    jam_droplet: bakeMatrix(PICKUP_JAM_DROPLET),
    // Merged XP orb: the large gem recoloured rose so a clump reads as one big prize.
    xp_cluster: bakeMatrix(PICKUP_XP_LARGE, {
      l: PALETTE.rose,
      L: PALETTE.roseDark,
      v: PALETTE.coralLight,
    }),
  };

  const projectiles: Record<ProjectileSpriteId, HTMLCanvasElement> = {
    fireball: bakeMatrix(PROJ_FIREBALL),
    ice: bakeMatrix(PROJ_ICE),
    lightning: bakeMatrix(PROJ_LIGHTNING),
    arcane: bakeMatrix(PROJ_ARCANE),
    shadow: bakeMatrix(PROJ_SHADOW),
    bullet: bakeMatrix(PROJ_BULLET),
    arrow: bakeMatrix(PROJ_ARROW),
    axe: bakeMatrix(PROJ_AXE),
    hammer: bakeMatrix(PROJ_HAMMER),
    spear: bakeMatrix(PROJ_SPEAR),
    vial: bakeMatrix(PROJ_VIAL),
    hook: bakeMatrix(PROJ_HOOK),
    licorice: bakeMatrix(PROJ_LICORICE),
    boba: bakeMatrix(PROJ_BOBA),
    chakram: bakeMatrix(PROJ_CHAKRAM),
    jawbreaker: bakeMatrix(PROJ_JAWBREAKER),
    honeycomb: bakeMatrix(PROJ_HONEYCOMB),
    lychee_wave: bakeMatrix(PROJ_LYCHEE_WAVE),
    sesame: bakeMatrix(PROJ_SESAME),
    enemy_orb: bakeMatrix(PROJ_ENEMY_ORB),
  };

  const ground: Record<GroundSpriteId, HTMLCanvasElement> = {
    tile: bakeMatrix(GROUND_TILE),
    flower_pink: bakeMatrix(DECOR_FLOWER_PINK),
    flower_blue: bakeMatrix(DECOR_FLOWER_BLUE),
    flower_yellow: bakeMatrix(DECOR_FLOWER_YELLOW),
    clover: bakeMatrix(DECOR_CLOVER),
    pebble: bakeMatrix(DECOR_PEBBLE),
    tuft: bakeMatrix(DECOR_TUFT),
  };

  const vfx = bakeVfxSprites();

  const icons = {} as Record<IconId, HTMLCanvasElement>;
  const iconUrls = {} as Record<IconId, string>;

  for (const id of Object.keys(ICON_MATRICES) as IconId[]) {
    const canvas = bakeMatrix(ICON_MATRICES[id]);
    icons[id] = canvas;
    iconUrls[id] = canvas.toDataURL('image/png');
  }

  atlasInstance = {
    heroes,
    enemies,
    enemyVariants,
    bosses,
    pickups,
    projectiles,
    ground,
    vfx,
    icons,
    iconUrls,
  };

  return atlasInstance;
}

export function getSprites(): SpriteAtlas {
  return initSprites();
}

export function getIconDataUrl(id: IconId): string {
  return initSprites().iconUrls[id];
}
