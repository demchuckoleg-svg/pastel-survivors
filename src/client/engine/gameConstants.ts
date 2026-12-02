/** Constants and small helpers shared by game.ts and the modules split out of it. */
import type { CoopLocalProgression } from './game';
import { CLASSES } from '@shared/data/classes';
import { BOSSES } from '@shared/data/enemies';
import { PALETTE } from '@shared/data/palette';
import type {
  AbilityId,
  BossId,
  GroundSpriteId,
  HeroId,
  SynergyId,
} from '@shared/data/types';
import { type WireEnemyTypeName } from '@shared/protocol';
import { buildComputedStats } from '@shared/sim/progression';
import type { ActiveAbilitySlot } from '@shared/sim/types';
import { type GraphicsQuality } from './storage';

export const MAX_DT = 0.05;

export const PIXEL_SCALE = 3;

/** Hero size relative to the original 2x (64px) frame: smaller hero = more dynamic, readable arena. */
export const HERO_SIZE = 0.8;

/** Scale for 32x32 playable heroes (~51px pixel-art frame). */
export const HERO_SCALE = 2 * HERO_SIZE;

/** Hero ground-shadow / ring offsets below the sprite center, scaled with the hero. */
export const HERO_SHADOW_Y = Math.round(21 * HERO_SIZE);

export const HERO_RING_Y = Math.round(19 * HERO_SIZE);

export const TILE_PX = 16 * PIXEL_SCALE;

export const CAMERA_SMOOTHNESS = 8.5;

export const MAX_PARTICLES = 450;

export const MAX_GROUND_DECALS = 48;

export const MAX_FLOATING_NUMBERS = 140;

/** Graphics tier → particle cap & burst density multiplier (read via `getGraphicsQuality()`). */
export const GRAPHICS_PARTICLE_CAP: Record<GraphicsQuality, number> = {
  low: 120,
  medium: MAX_PARTICLES,
  high: 760,
};

export const GRAPHICS_PARTICLE_DENSITY: Record<GraphicsQuality, number> = {
  low: 0.35,
  medium: 1,
  high: 1.45,
};

export const DECOR_KEYS: readonly GroundSpriteId[] = [
  'flower_pink',
  'flower_blue',
  'flower_yellow',
  'clover',
  'pebble',
  'tuft',
];

export function isBossWireType(type: WireEnemyTypeName): type is BossId {
  return (
    type === 'king_mochi' ||
    type === 'lady_wisteria' ||
    type === 'aegis' ||
    type === 'twin_macaron_mint' ||
    type === 'twin_macaron_rose' ||
    type === 'countess_tiramisu'
  );
}

export function getEnemyAccentColor(type: WireEnemyTypeName): string {
  if (isBossWireType(type)) return BOSSES[type].accentColor;
  if (type === 'golem') return PALETTE.babyBlue;
  if (type === 'wisp') return PALETTE.lavender;
  if (type === 'minislime') return PALETTE.rose;
  if (type === 'jellybean') return PALETTE.mint;
  return PALETTE.coral;
}

/**
 * Cake Stack floating-number palette: cream normal hits, butter crits,
 * pink Double-Dip / Triple-Dip crits, icy blue shatters.
 */
export function damageNumberColor(isCrit: boolean, critTier: number, shattered: boolean): string {
  if (shattered) return PALETTE.babyBlueLight;
  if (critTier >= 2) return PALETTE.rose;
  return isCrit ? PALETTE.butter : PALETTE.cream;
}

export function createInitialCoopProgression(heroId: HeroId): CoopLocalProgression {
  const cls = CLASSES[heroId];
  const initialSlots: ActiveAbilitySlot[] = [
    {
      kind: 'ability',
      id: cls.startingAbilityId,
      level: 1,
      cooldownTimer: 0,
    },
  ];
  const prog: CoopLocalProgression = {
    heroId,
    activeSlots: initialSlots,
    fusionSlots: [],
    consumedAbilities: new Set<AbilityId>(),
    ownedSynergies: new Set<SynergyId>(),
    syncedActiveFusions: 0,
    ownedArtifacts: [],
    globalPassives: [],
    computedStats: buildComputedStats({
      heroId,
      activeSlots: initialSlots,
      globalPassives: [],
      ownedArtifacts: [],
      retributionBuffTimer: 0,
    }),
    masteryCount: 0,
  };
  return prog;
}
