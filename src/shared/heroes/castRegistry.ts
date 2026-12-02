/** Maps every ability and fusion id to its hero's cast function. Adding a hero = add its maps here. */
import type { AbilityId, SynergyId } from '../data/types';
import type { AbilityCastFn, FusionCastFn } from '../sim/castTypes';
import { MAGE_CASTS } from './mage/cast';
import { RANGER_CASTS } from './ranger/cast';
import { KNIGHT_CASTS } from './knight/cast';
import { ALCHEMIST_CASTS } from './alchemist/cast';
import { MOCHI_BRAWLER_CASTS } from './mochi_brawler/cast';
import { MAGE_FUSION_CASTS } from './mage/fusionCast';
import { RANGER_FUSION_CASTS } from './ranger/fusionCast';
import { KNIGHT_FUSION_CASTS } from './knight/fusionCast';
import { ALCHEMIST_FUSION_CASTS } from './alchemist/fusionCast';
import { MOCHI_BRAWLER_FUSION_CASTS } from './mochi_brawler/fusionCast';

// Typed as a full Record, so a missing id is a compile error (replaces the old exhaustive switch).
export const ABILITY_CASTS: Record<AbilityId, AbilityCastFn> = {
  ...MAGE_CASTS,
  ...RANGER_CASTS,
  ...KNIGHT_CASTS,
  ...ALCHEMIST_CASTS,
  ...MOCHI_BRAWLER_CASTS,
};

export const FUSION_CASTS: Record<SynergyId, FusionCastFn> = {
  ...MAGE_FUSION_CASTS,
  ...RANGER_FUSION_CASTS,
  ...KNIGHT_FUSION_CASTS,
  ...ALCHEMIST_FUSION_CASTS,
  ...MOCHI_BRAWLER_FUSION_CASTS,
};
