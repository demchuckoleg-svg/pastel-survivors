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
// POWER-SIZED BOSS HP
// ============================================================================

/**
 * Bosses used to size HP from the clock (× a 0.6-1.4 level factor), while party damage grows
 * with the build, so a strong build melted a 20-minute boss in 10-20 s. Now a boss gets at
 * least enough HP for `BOSS_TARGET_FIGHT_SEC` of the party's recent damage output.
 *
 * Recent output is an exponential moving average of damage dealt to regular enemies (capped
 * at each target's remaining HP, so overkill on slimes doesn't count). Horde damage is
 * mostly AoE spread over many targets, so only `BOSS_DPS_FOCUS` of it is assumed to land
 * on a single boss.
 */
export const BOSS_TARGET_FIGHT_SEC = 50;
/**
 * Share of recent horde DPS that a build is assumed to put into one boss. Kept low on purpose:
 * single-target output varies a lot by hero (an AoE Mage puts ~5% of its horde DPS into a
 * boss, a Ranger 30-130%), so this only sets a safe starting size and the pace check below
 * does the fine sizing from the boss's own damage taken.
 */
export const BOSS_DPS_FOCUS = 0.15;
/** Time constant (s) of the party DPS moving average. */
export const PARTY_DPS_EMA_SEC = 30;
/** Power-sized HP never exceeds this multiple of the clock-curve HP (keeps weak bots sane). */
export const BOSS_POWER_HP_MAX_MULT = 5;

/**
 * Final boss HP (whole encounter, before the Twin Macaron split): the clock curve, raised to
 * the power-sized HP when the party's recent output would melt it, capped at
 * `BOSS_POWER_HP_MAX_MULT` × the curve.
 */
export function powerSizedBossHp(curveHp: number, recentPartyDps: number): number {
  const powerHp = Math.max(0, recentPartyDps) * BOSS_DPS_FOCUS * BOSS_TARGET_FIGHT_SEC;
  return Math.round(Math.max(curveHp, Math.min(powerHp, curveHp * BOSS_POWER_HP_MAX_MULT)));
}

// ============================================================================
// FAT ENEMY HP GROWTH
// ============================================================================

/**
 * Extra HP growth per minute for fat enemies (Porcelain Golems and elite-flagged mobs), on top
 * of the shared enemy HP curve: ×1.15 at 10m, ×1.3 at 20m, ×1.45 at 30m. Slimes stay easy
 * fodder while the big ones keep demanding focus as the build grows.
 */
export const FAT_ENEMY_HP_EXTRA_PER_MIN = 0.015;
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
export const BOSS_PACE_CHECK_SEC: readonly number[] = [4, 10, 18];
/** Total pace-check growth is capped at this multiple of the boss's spawn HP. */
export const BOSS_PACE_MAX_MULT = 8;

/** HP multiplier for a pace check (1 = on or behind pace). */
export function bossPaceHpMult(
  fightSec: number,
  damageTaken: number,
  hp: number,
  growthSoFar: number
): number {
  if (fightSec <= 0 || damageTaken <= 0 || hp <= 0) return 1;
  const observedDps = damageTaken / fightSec;
  const projectedRemaining = hp / observedDps;
  const desiredRemaining = Math.max(0, BOSS_TARGET_FIGHT_SEC - fightSec);
  if (projectedRemaining >= desiredRemaining) return 1;
  const headroom = Math.max(1, BOSS_PACE_MAX_MULT / Math.max(1, growthSoFar));
  return Math.min(headroom, desiredRemaining / Math.max(0.5, projectedRemaining));
}
