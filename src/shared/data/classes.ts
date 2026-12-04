import { PALETTE } from './palette';
import type { ClassDef, ClassId } from './types';

/**
 * Playable hero classes with distinct Co-op roles, base stats, and signature starting abilities.
 */
export const CLASSES: Record<ClassId, ClassDef> = {
  mage: {
    id: 'mage',
    name: 'Mage',
    title: 'Elemental Swarm Weaver',
    description:
      'Supreme crowd-control & AoE counter: pulls swarms inward with Cotton Candy Vortex, stuns with Brain-Freeze Blizzard, and zaps with Sour-Pop Chain Lightning (lower single-target boss DPS).',
    roleSummary: 'CC / AOE · Frost Glaze Ward, Swarm Pull & Freeze (-12% Boss DPS)',
    accentColor: PALETTE.lavender,
    baseStats: {
      maxHp: 90,
      moveSpeed: 140,
      pickupRadius: 80,
      armor: 0,
      contactDamageResist: 0,
      critChance: 0.04,
      critMultiplier: 1.5,
      hpRegen: 0,
      baseAreaMult: 1.12,
      bossDamageMult: 0.88,
    },
    startingAbilityId: 'wind_blade',
  },
  ranger: {
    id: 'ranger',
    name: 'Ranger',
    title: 'Single-Target Boss Hunter',
    description:
      'High-velocity precision marksman wielding narrow Rock-Candy Piercers and Peppermint Focus Fire with massive crit & boss multipliers (+25% vs Bosses/Elites) and agile 12% Evade (upgradable to 25% via Cinnamon Stride).',
    roleSummary: 'BURST · 12% Evade, +25% Boss/Elite DMG, High Crit, Tight AoE',
    accentColor: PALETTE.mint,
    baseStats: {
      maxHp: 90,
      moveSpeed: 140,
      pickupRadius: 80,
      armor: 0,
      contactDamageResist: 0,
      evadeChance: 0.12,
      critChance: 0.14,
      critMultiplier: 1.6,
      hpRegen: 0,
      baseAreaMult: 0.85,
      bossDamageMult: 1.25,
    },
    startingAbilityId: 'twin_pistols',
  },
  knight: {
    id: 'knight',
    name: 'Knight',
    title: 'Porcelain Paladin',
    description:
      'Armored frontline juggernaut with high HP, flat damage reduction, periodic Wafer Aegis damage-absorbing shields + knockback shockwaves, and Choco-Mace Cleave.',
    roleSummary: 'TANK · Flat DR (-3), 25% Contact Resist, Periodic Wafer Aegis',
    accentColor: PALETTE.peach,
    baseStats: {
      maxHp: 160,
      moveSpeed: 114,
      pickupRadius: 70,
      armor: 0.15,
      contactDamageResist: 0.25,
      flatDamageReduction: 3,
      critChance: 0.04,
      critMultiplier: 1.5,
      hpRegen: 0.5,
      waferAegisIntervalSec: 8.0,
    },
    startingAbilityId: 'greatsword_cleave',
  },
  alchemist: {
    id: 'alchemist',
    name: 'Alchemist',
    title: 'Squad Apothecary',
    description:
      'Pure support multiplier with minimal direct DPS: sustains squads with Strawberry Heal Pools, Sugar-Rush Aura (+haste/crit), Acid Glaze Flasks (+25% dmg taken on bosses/elites), and faster, wider co-op revives.',
    roleSummary: 'SUPPORT · Team Heal/Haste/Crit, +25% Boss Debuff, 1.85x Wider Revives',
    accentColor: PALETTE.butter,
    baseStats: {
      maxHp: 95,
      moveSpeed: 128,
      pickupRadius: 80,
      armor: 0.04,
      contactDamageResist: 0,
      critChance: 0.04,
      critMultiplier: 1.5,
      hpRegen: 0.35,
      baseDamageMult: 0.68,
      coopDamageMult: 0.88,
      reviveSpeedMult: 1.85,
      reviveRadiusMult: 1.65,
    },
    startingAbilityId: 'healing_mist',
  },
  mochi_brawler: {
    id: 'mochi_brawler',
    name: 'Mochi Brawler',
    title: 'Berry-Glazed Bruiser',
    description:
      'Relentless frontline vampiric bruiser with high HP, solid speed, and zero shields; sustains specifically through his vampiric melee punches (Whipped Knuckles, Caramel Uppercut, Mochi Haymaker).',
    roleSummary: 'VAMP · Zero Shields, Vampiric Melee Punches, 22% Contact Resist',
    accentColor: PALETTE.rose,
    baseStats: {
      maxHp: 150,
      moveSpeed: 132,
      pickupRadius: 76,
      armor: 0.08,
      contactDamageResist: 0.22,
      critChance: 0.08,
      critMultiplier: 1.6,
      hpRegen: 0,
      noShields: true,
      closeRangeLifesteal: 0,
      killHealFlat: 0,
    },
    startingAbilityId: 'whipped_knuckles',
  },
};

export const CLASS_LIST: readonly ClassDef[] = [
  CLASSES.mage,
  CLASSES.ranger,
  CLASSES.knight,
  CLASSES.alchemist,
  CLASSES.mochi_brawler,
];

export const MAX_ACTIVE_ABILITY_SLOTS = 6;
export const MAX_ABILITY_LEVEL = 10;

/** 3-Fusion-Slot cap & level unlock thresholds. */
export const MAX_FUSION_SLOTS = 3;
export const FUSION_UNLOCK_LEVELS = [25, 50, 75] as const;

export function getClassDef(id: ClassId): ClassDef {
  return CLASSES[id];
}
