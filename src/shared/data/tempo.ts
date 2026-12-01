/**
 * Global tempo knobs: one place to make the whole run feel faster and snappier.
 * Applied at spawn / cast time in the shared sim, so solo and co-op stay in sync.
 * Run timeline (spawn waves, boss timers, run length) is intentionally NOT scaled.
 */
import type { AbilityStats } from './types';

/** Hero move speed (applied on top of class base + all bonuses). */
export const PLAYER_SPEED_MULT = 1.25;
/** Enemy and boss walk speed. Slightly under the hero bump so kiting gets a touch easier. */
export const ENEMY_SPEED_MULT = 1.2;
/** Enemy ranged projectile speed. */
export const ENEMY_PROJECTILE_SPEED_MULT = 1.2;
/** Player ability projectile / sweep / orbit speed. */
export const ABILITY_SPEED_MULT = 1.3;
/** Player ability fire rate (cooldowns are divided by this). */
export const ATTACK_RATE_MULT = 1.12;
/** XP / pickup magnet pull speed. */
export const PICKUP_SPEED_MULT = 1.35;

/** Hero collision radius (was 14) — smaller hero, matches the smaller sprite. */
export const PLAYER_RADIUS = 11;

/** Returns a copy of `stats` with the global tempo multipliers applied. */
export function applyAbilityTempo(stats: AbilityStats): AbilityStats {
  return {
    ...stats,
    speed: stats.speed * ABILITY_SPEED_MULT,
    cooldown: stats.cooldown / ATTACK_RATE_MULT,
  };
}
