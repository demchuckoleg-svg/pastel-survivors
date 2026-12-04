import type { HeroId } from './types';

/**
 * Run-scaling knobs: hero Max HP per level and faster HP growth for elite-flagged enemies.
 * Bosses don't grow mid-fight: a build strong enough to one-shot them is meant to. One place to tune.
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

/**
 * Hero HP regen that grows with level, as a fraction of Max HP per second per level above 1.
 * Mochi Brawler has no base regen and his vamp heals share a 1.8% Max HP/s budget, so once
 * hearts thin out after minute 8 he had nothing that kept pace with late damage.
 * 0.0005 → 1.25% Max HP/s at Lv 26, 2.5% at Lv 51, 3.75% at Lv 76.
 */
export const REGEN_PCT_PER_LEVEL: Partial<Record<HeroId, number>> = {
  mochi_brawler: 0.0005,
};

/** HP/s of level-scaled regen for this hero at this level and Max HP (0 for heroes without it). */
export function levelRegenPerSec(heroId: HeroId, level: number, maxHp: number): number {
  const perLevel = REGEN_PCT_PER_LEVEL[heroId] ?? 0;
  return perLevel * Math.max(0, Math.floor(level) - 1) * maxHp;
}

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
