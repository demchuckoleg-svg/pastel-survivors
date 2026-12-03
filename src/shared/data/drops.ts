/**
 * Rare regular-enemy drop tuning (Magnet Orb & Pastel Heart): one place to tune.
 *
 * Drops are rolled per kill, so once the horde explodes (~1,000 kills/min at 8m,
 * ~2,400 at 13m for a solo Ranger) hearts and magnets became abundant. After
 * `LATE_DROP_START_MIN` the per-kill chance is scaled down so the drop rate per
 * minute stays near the mid-game level instead of tracking kill count.
 * Early game (before `LATE_DROP_START_MIN`) is unchanged.
 */

/** Base per-kill Magnet Orb chance. */
export const MAGNET_DROP_CHANCE = 0.0055;
/** Base per-kill Pastel Heart chance. */
export const HEART_DROP_CHANCE = 0.0125;

/** Minute at which late-game drop reduction kicks in. */
export const LATE_DROP_START_MIN = 8;
/** Flat multiplier applied as soon as the late phase starts (1 = no step down). */
export const LATE_DROP_STEP_MULT = 0.6;
/**
 * Falloff exponent after the start: chance × (start / t)^pow. Kill rate grows
 * roughly with t² in this window, so 2 keeps drops/min about flat.
 */
export const LATE_DROP_FALLOFF_POW = 2;
/** Lowest the late-game multiplier can go. */
export const LATE_DROP_MIN_MULT = 0.1;

/** Multiplier on rare drop chances at run time `t` (minutes). */
export function rareDropChanceMult(t: number): number {
  if (t < LATE_DROP_START_MIN) return 1;
  const falloff = Math.pow(LATE_DROP_START_MIN / t, LATE_DROP_FALLOFF_POW);
  return Math.max(LATE_DROP_MIN_MULT, LATE_DROP_STEP_MULT * falloff);
}
