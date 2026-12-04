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

/**
 * Small swarm enemies (jellybeans, boss minislimes) come in huge packs, so they roll
 * Magnet / Heart drops at this fraction of the normal chance.
 */
export const SMALL_SWARM_RARE_DROP_MULT = 0.25;

/**
 * Most Hearts / Magnets allowed on the field at once. When a new one drops at the cap,
 * the oldest one that isn't already flying to a player is removed, so fresh drops near
 * the fight replace forgotten ones. Co-op adds room per extra player.
 */
export const MAX_HEARTS_ON_FIELD = 3;
export const MAX_MAGNETS_ON_FIELD = 1;
export const HEARTS_PER_EXTRA_PLAYER = 2;
export const MAGNETS_PER_EXTRA_PLAYER = 1;

export function maxRareDropsOnField(kind: 'heart' | 'magnet', playerCount: number): number {
  const extra = Math.max(0, playerCount - 1);
  return kind === 'heart'
    ? MAX_HEARTS_ON_FIELD + HEARTS_PER_EXTRA_PLAYER * extra
    : MAX_MAGNETS_ON_FIELD + MAGNETS_PER_EXTRA_PLAYER * extra;
}

/**
 * XP orb merging (performance): once more than `XP_MERGE_THRESHOLD` XP orbs are on the
 * field, every `XP_MERGE_INTERVAL_SEC` idle orbs (not flying to a player) within
 * Euclidean proximity are folded into an existing nearby orb as an `xp_cluster` worth
 * their summed XP. Passes step through `XP_MERGE_RADII` from tightest to widest and stop
 * as soon as the count is back at `XP_MERGE_THRESHOLD`, keeping drops organically
 * clumped at their real drop positions instead of snapping them onto a square grid.
 * No XP is ever lost.
 */
export const XP_MERGE_THRESHOLD = 120;
export const XP_MERGE_INTERVAL_SEC = 0.5;
export const XP_MERGE_RADII: readonly number[] = [28, 56, 96, 145];
