/** Tuning constants and helpers shared by AbilityRunner, its entity updaters and hero cast code. */

/** Standard ranged projectile/beam cap (~viewport edge) to prevent off-screen mob clearing. */
export const STANDARD_RANGED_MAX_RANGE = 900;
export const FALLOFF_START_DIST = 450;
export const MAX_RANGE_FALLOFF_PENALTY = 0.2; // up to -20% damage at viewport edge

export function assertNever(value: never): never {
  throw new Error(`Unhandled ability/synergy id: ${String(value)}`);
}

/** Gummy Swarm Volley (Smart Jellybeans SWARM): damage multiplier vs bosses & per-retarget decay. */
export const GUMMY_SWARM_BOSS_DAMAGE_MULT = 0.6;
export const GUMMY_SWARM_RETARGET_DECAY = 0.75;

/** Toffee Twister (Caramel Cyclone SWARM) per-tick damage vs. the old single-pass tornado hit. */
export const TOFFEE_TWISTER_TICK_DAMAGE_MULT = 0.06;
