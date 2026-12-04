import type { AbilityDef, AbilityId, AbilityStats, ClassId } from './types';

import { MAGE_ABILITIES, MAGE_SWEET_ABILITIES } from '../heroes/mage/abilities';
import { RANGER_ABILITIES, RANGER_SWEET_ABILITIES } from '../heroes/ranger/abilities';
import { KNIGHT_ABILITIES, KNIGHT_SWEET_ABILITIES } from '../heroes/knight/abilities';
import { ALCHEMIST_ABILITIES, ALCHEMIST_SWEET_ABILITIES } from '../heroes/alchemist/abilities';
import { MOCHI_BRAWLER_ABILITIES, MOCHI_BRAWLER_SWEET_ABILITIES } from '../heroes/mochi_brawler/abilities';

/**
 * All 80 class-exclusive abilities (16 per hero × 5 heroes), each with Lv 1–10
 * scaling steps plus permanent Lv 5 and Lv 10 global passives. Damage-themed
 * passives feed Cake Stack Flavor pools (see `cakeStack.ts` / `ABILITY_FLAVORS`).
 */
export const ABILITIES: Record<AbilityId, AbilityDef> = {
  // Key order is kept from the original single-file layout: base 10 per hero, then the
  // 6 sweet extras per hero. ABILITY_LIST follows it. New heroes append at the end.
  ...MAGE_ABILITIES,
  ...RANGER_ABILITIES,
  ...KNIGHT_ABILITIES,
  ...ALCHEMIST_ABILITIES,
  ...MOCHI_BRAWLER_ABILITIES,
  ...MAGE_SWEET_ABILITIES,
  ...RANGER_SWEET_ABILITIES,
  ...KNIGHT_SWEET_ABILITIES,
  ...ALCHEMIST_SWEET_ABILITIES,
  ...MOCHI_BRAWLER_SWEET_ABILITIES,
};

/**
 * Global "% Area" soft cap for every hero. Area cards are additive and come from ability Lv5 / Lv10
 * passives, fusion bonuses and artifacts, so a late build reached ×2–2.6 and turned Knight / Mochi
 * shockwaves and meteors into full-screen wipes. Full value up to ×1.3, 40% of the excess beyond
 * that, hard-capped at ×1.75. The stat sheet still shows the uncapped total (`areaMultRaw`).
 * Area the cap swallows is not wasted: every +10% of it becomes +3% damage
 * (`areaOverflowDamageMult`), so late Area cards still do something.
 */
export const AREA_SOFTCAP_START = 1.3;
export const AREA_SOFTCAP_RATE = 0.4;
export const AREA_HARD_CAP = 1.75;
export const AREA_OVERFLOW_DAMAGE_PER_AREA = 0.3;
export function areaOverflowDamageMult(rawAreaMult: number): number {
  return 1 + Math.max(0, rawAreaMult - softCapAreaMult(rawAreaMult)) * AREA_OVERFLOW_DAMAGE_PER_AREA;
}
export function softCapAreaMult(rawAreaMult: number): number {
  if (rawAreaMult <= AREA_SOFTCAP_START) return rawAreaMult;
  return Math.min(
    AREA_HARD_CAP,
    AREA_SOFTCAP_START + (rawAreaMult - AREA_SOFTCAP_START) * AREA_SOFTCAP_RATE
  );
}

/**
 * Screen-sized blasts (Caramel Meteor, Brain-Freeze Blizzard and their fusions Cataclysm /
 * Snow Cone Shatter, plus Knight Shockwave Stomp / Pudding Quake / Divine Judgment and Mochi
 * Azuki Cataclysm) are already huge by design, so the party "% Area" stat has diminishing
 * returns on them: full value up to ×1.15, 35% of the excess beyond that, hard-capped at ×1.4.
 * 1 world px = 1 CSS px, so on a 390px phone an uncapped nova covered the whole screen.
 */
export const BIG_AOE_AREA_SOFTCAP_START = 1.15;
export const BIG_AOE_AREA_SOFTCAP_MAX = 1.4;
export function bigAoeAreaMult(areaMult: number): number {
  if (areaMult <= BIG_AOE_AREA_SOFTCAP_START) return areaMult;
  return Math.min(
    BIG_AOE_AREA_SOFTCAP_MAX,
    BIG_AOE_AREA_SOFTCAP_START + (areaMult - BIG_AOE_AREA_SOFTCAP_START) * 0.35
  );
}

export const ABILITY_LIST: readonly AbilityDef[] = Object.values(ABILITIES);

export function getAbilityDef(id: AbilityId): AbilityDef {
  return ABILITIES[id];
}

export function getAbilitiesForClass(classId: ClassId): AbilityDef[] {
  return ABILITY_LIST.filter((a) => a.classId === classId);
}

export function getClassOnlyAbilities(classId: ClassId): AbilityDef[] {
  return ABILITY_LIST.filter((a) => a.classId === classId);
}

export function getSharedAbilities(): AbilityDef[] {
  return [];
}

/**
 * Computes the cumulative stats of an ability at a given level (1–10).
 */
export function getAbilityStatsAtLevel(def: AbilityDef, level: number): AbilityStats {
  const clamped = Math.max(1, Math.min(10, Math.floor(level)));
  const stats: AbilityStats = { ...def.baseStats };

  for (const s of def.levels) {
    if (s.level <= clamped) {
      if (s.deltas.damage !== undefined) stats.damage += s.deltas.damage;
      if (s.deltas.cooldown !== undefined) stats.cooldown += s.deltas.cooldown;
      if (s.deltas.count !== undefined) stats.count += s.deltas.count;
      if (s.deltas.area !== undefined) stats.area += s.deltas.area;
      if (s.deltas.pierce !== undefined) stats.pierce += s.deltas.pierce;
      if (s.deltas.duration !== undefined) stats.duration += s.deltas.duration;
      if (s.deltas.speed !== undefined) stats.speed += s.deltas.speed;
      if (s.deltas.knockback !== undefined) {
        stats.knockback = (stats.knockback ?? 0) + s.deltas.knockback;
      }
    }
  }

  stats.damage = Math.max(1, Math.round(stats.damage * 100) / 100);
  stats.cooldown = Math.max(0.15, Math.round(stats.cooldown * 1000) / 1000);
  stats.count = Math.max(1, Math.round(stats.count));
  stats.area = Math.max(4, Math.round(stats.area * 100) / 100);
  stats.pierce = Math.max(0, Math.round(stats.pierce));
  stats.duration = Math.max(0.05, Math.round(stats.duration * 1000) / 1000);
  stats.speed = Math.max(0, Math.round(stats.speed));

  return stats;
}

export * from '../evolutions';

