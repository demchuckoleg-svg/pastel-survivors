/** Signatures for per-hero cast functions (src/shared/heroes/<hero>/cast.ts and fusionCast.ts). */
import type { AbilityId, AbilityStats, EvolutionBranchDef, SynergyId } from '../data/types';
import type { AbilityRunner, CombatContext } from './abilityRunner';

/** Values AbilityRunner precomputes before every cast (Cake Stack layers already baked into `damage`). */
export interface CastArgs {
  stats: AbilityStats;
  ctx: CombatContext;
  baseAngle: number;
  /** Shorthand for `ctx.player`. */
  p: CombatContext['player'];
  damage: number;
  area: number;
  kb: number;
  count: number;
  pierce: number;
  pierceBonus: number;
  rawPierce: number;
}

export interface AbilityCastArgs extends CastArgs {
  id: AbilityId;
  level: number;
}

export interface FusionCastArgs extends CastArgs {
  id: SynergyId;
  branch: EvolutionBranchDef;
}

export type AbilityCastFn = (r: AbilityRunner, args: AbilityCastArgs) => void;
export type FusionCastFn = (r: AbilityRunner, args: FusionCastArgs) => void;

/** Pure passive abilities apply continuous bonuses in buildComputedStats(); firing them does nothing. */
export const PASSIVE_NO_CAST: AbilityCastFn = () => {};
