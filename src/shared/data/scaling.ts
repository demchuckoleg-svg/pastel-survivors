import type { HeroId } from './types';

/**
 * Run-scaling knobs that tie survival and boss toughness to the player's build instead of
 * the clock alone: hero Max HP per level, power-sized boss HP, and faster HP growth for
 * fat enemies (Porcelain Golems and elite-flagged mobs). One place to tune.
 */

// ============================================================================
// PLAYER MAX HP PER LEVEL
// ============================================================================

/**
 * +% Max HP per level above 1 (additive with other % Max HP sources). Enemy contact damage
 * grows ~×3.3 by minute 20 while hero HP used to be flat, so a level-56 Ranger still had 90
 * HP and lived on heart pickups. Frontliners already have big HP pools and contact resist,
 * so they grow slower.
 */
export const HP_PER_LEVEL_PCT: Partial<Record<HeroId, number>> = {
  mage: 0.015,
  ranger: 0.015,
  alchemist: 0.015,
  mochi_brawler: 0.01,
  knight: 0.006,
};
/** Fallback for heroes missing from the table (e.g. a newly added hero). */
export const HP_PER_LEVEL_PCT_DEFAULT = 0.015;
/** Cap on the per-level bonus (+150% ≈ level 101 for a squishy hero). */
export const HP_PER_LEVEL_MAX_BONUS = 1.5;

/** Additive Max HP % bonus from hero level. */
export function levelMaxHpBonus(heroId: HeroId, level: number): number {
  const perLevel = HP_PER_LEVEL_PCT[heroId] ?? HP_PER_LEVEL_PCT_DEFAULT;
  return Math.min(HP_PER_LEVEL_MAX_BONUS, perLevel * Math.max(0, Math.floor(level) - 1));
}

// ============================================================================
// BOSS HP PACE CHECK
// ============================================================================

/**
 * Bosses size HP from the clock (× a 0.6-1.4 level factor), while party damage grows with the
 * build, so a strong build melted a 20-minute boss in 10-20 s. The pace check sizes up only
 * from damage the boss itself has taken: horde DPS is a poor guide (AoE builds and melee
 * heroes do far more to mobs than to one boss), and an earlier horde-DPS floor made fights
 * for Knight, Mochi and Mage run 2-10× longer in the sim.
 */
export const BOSS_TARGET_FIGHT_SEC = 45;

// ============================================================================
// FAT ENEMY HP GROWTH
// ============================================================================

/**
 * Extra HP growth per minute for elite-flagged enemies (big golems from elite waves and
 * overflow), on top of the shared enemy HP curve. Plain golems don't get it: applying it to
 * every golem slowed melee heroes' early game in the sim: ×1.1 at 10m, ×1.2 at 20m, ×1.3 at 30m. Slimes stay easy
 * fodder while the big ones keep demanding focus as the build grows.
 */
export const FAT_ENEMY_HP_EXTRA_PER_MIN = 0.01;
/** Cap on the extra fat-enemy HP multiplier. */
export const FAT_ENEMY_HP_EXTRA_MAX = 2.0;

export function fatEnemyHpMult(minutes: number): number {
  return Math.min(FAT_ENEMY_HP_EXTRA_MAX, 1 + FAT_ENEMY_HP_EXTRA_PER_MIN * Math.max(0, minutes));
}

/**
 * Boss pace check: at each of these fight seconds, the boss's damage taken so far is turned
 * into a projected kill time. If the fight would end before `BOSS_TARGET_FIGHT_SEC`, the boss's
 * HP and Max HP are raised by the same factor (its HP % is unchanged, so the bar doesn't jump).
 * Slow fights are never shortened: under-powered parties keep the clock-curve HP.
 */
export const BOSS_PACE_CHECK_SEC: readonly number[] = [3, 8, 16];
/** Total pace-check growth is capped at this multiple of the boss's spawn HP. */
export const BOSS_PACE_MAX_MULT = 3;
/**
 * Each Twin Macaron is paced on its own (only a twin that is being hit can grow, so a Rose left
 * alone after Mint melts keeps her spawn HP) against this share of the fight target.
 */
export const TWIN_BOSS_PACE_TARGET_SHARE = 0.5;

/** HP multiplier for a pace check (1 = on or behind pace). */
export function bossPaceHpMult(
  fightSec: number,
  damageTaken: number,
  hp: number,
  growthSoFar: number,
  targetSec: number = BOSS_TARGET_FIGHT_SEC
): number {
  if (fightSec <= 0 || damageTaken <= 0 || hp <= 0) return 1;
  const observedDps = damageTaken / fightSec;
  const projectedRemaining = hp / observedDps;
  const desiredRemaining = Math.max(0, targetSec - fightSec);
  if (projectedRemaining >= desiredRemaining) return 1;
  const headroom = Math.max(1, BOSS_PACE_MAX_MULT / Math.max(1, growthSoFar));
  // Square-root damping: early damage is noisy (a melee hero bursts the boss as it walks in,
  // then kites), so each check closes only part of the gap to the target.
  return Math.min(headroom, Math.sqrt(desiredRemaining / Math.max(0.5, projectedRemaining)));
}
