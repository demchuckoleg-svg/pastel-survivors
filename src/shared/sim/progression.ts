import {
  ABILITIES,
  areaOverflowDamageMult,
  getAbilitiesForClass,
  softCapAreaMult,
} from '../data/abilities';
import { getAvailableBossArtifacts } from '../data/artifacts';
import {
  CLASSES,
  FUSION_UNLOCK_LEVELS,
  MAX_ABILITY_LEVEL,
  MAX_ACTIVE_ABILITY_SLOTS,
  MAX_FUSION_SLOTS,
} from '../data/classes';
import {
  ABILITY_FLAVORS,
  FLAVORS,
  MAX_CRIT_CHANCE,
  SUGAR_PER_LEVEL,
  createEmptyFlavorPools,
  getFusionTierMult,
  getGoldenSpoonMult,
  getOverchargeMult,
} from '../data/cakeStack';
import { PALETTE } from '../data/palette';
import { PLAYER_SPEED_MULT } from '../data/tempo';
import { levelMaxHpBonus, levelRegenPerSec } from '../data/scaling';
import { getEvolutionBranchDef, getSynergiesForClass, getSynergyDef } from '../data/synergies';
import type {
  AbilityLevelStep,
  ArtifactDef,
  GlobalStatKey,
  SynergyDef,
  SynergyId,
} from '../data/types';
import type { RngSource } from './rng';
import type {
  ChoiceTier,
  ComputedPlayerStats,
  LevelUpChoice,
  PendingChoiceBatch,
  PlayerState,
} from './types';

// ============================================================================
// 3-FUSION-SLOT PROGRESSION HELPERS
// ============================================================================

/**
 * Returns how many Fusion/Synergy slots a player has unlocked at `level`:
 * one slot per `FUSION_UNLOCK_LEVELS` threshold (Lv 25 / 50 / 75; hard cap = 3).
 */
export function getUnlockedFusionSlots(level: number): number {
  let unlocked = 0;
  for (let i = 0; i < FUSION_UNLOCK_LEVELS.length; i++) {
    if (level >= FUSION_UNLOCK_LEVELS[i]) {
      unlocked++;
    }
  }
  return Math.min(MAX_FUSION_SLOTS, unlocked);
}

/**
 * Returns the next level threshold that unlocks a Fusion slot, or `null` once
 * all 3 Fusion slots are unlocked or filled.
 */
export function getNextFusionUnlockLevel(level: number, activeFusions: number): number | null {
  if (activeFusions >= MAX_FUSION_SLOTS) return null;
  for (let i = 0; i < FUSION_UNLOCK_LEVELS.length; i++) {
    if (level < FUSION_UNLOCK_LEVELS[i]) {
      return FUSION_UNLOCK_LEVELS[i];
    }
  }
  return null;
}

/**
 * Formats the player-facing fusion progress string for HUD & upgrade modals:
 * e.g. `Fusions: 1/3 — Next at Lv 50`, `Fusions: 0/3 — Slot Ready!`, or `Fusions: 3/3 — MAX`.
 */
export function formatFusionSlotStatus(level: number, activeFusions: number): string {
  const clampedActive = Math.max(0, Math.min(MAX_FUSION_SLOTS, activeFusions));
  if (clampedActive >= MAX_FUSION_SLOTS) {
    return `Fusions: ${MAX_FUSION_SLOTS}/${MAX_FUSION_SLOTS} — MAX`;
  }
  const unlocked = getUnlockedFusionSlots(level);
  const nextLv = getNextFusionUnlockLevel(level, clampedActive);
  if (clampedActive < unlocked) {
    return nextLv
      ? `Fusions: ${clampedActive}/${MAX_FUSION_SLOTS} — Slot Ready (Next Lv ${nextLv})`
      : `Fusions: ${clampedActive}/${MAX_FUSION_SLOTS} — Slot Ready!`;
  }
  return nextLv
    ? `Fusions: ${clampedActive}/${MAX_FUSION_SLOTS} — Next at Lv ${nextLv}`
    : `Fusions: ${clampedActive}/${MAX_FUSION_SLOTS}`;
}

export function canEvolveMoreFusions(
  player: Pick<PlayerState, 'level' | 'ownedSynergies'>
): boolean {
  const active = player.ownedSynergies.size;
  if (active >= MAX_FUSION_SLOTS) return false;
  return active < getUnlockedFusionSlots(player.level);
}

/**
 * Pure stat aggregation from hero base stats, Global Passive Ledger,
 * active passive abilities, owned artifacts, and active temporary buffs.
 */
export function buildComputedStats(
  player: Pick<
    PlayerState,
    'heroId' | 'globalPassives' | 'ownedArtifacts' | 'retributionBuffTimer'
  > &
    Partial<
      Pick<
        PlayerState,
        | 'activeSlots'
        | 'hasteBuffTimer'
        | 'starlightBuffTimer'
        | 'sharedCdAuraTimer'
        | 'totemRegenTimer'
        | 'compassHasteStacks'
        | 'compassHasteTimer'
        | 'macaronAuraTimer'
        | 'level'
        | 'ownedSynergies'
        | 'sugarBonus'
        | 'goldenSpoons'
      >
    >,
  opts: { coop?: boolean } = {}
): ComputedPlayerStats {
  const base = CLASSES[player.heroId].baseStats;
  let maxHpFlat = 0;
  let maxHpMult = 0;
  let moveSpeedMult = 0;
  let pickupRadiusMult = 0;
  let armorBonus = 0;
  let contactResistBonus = 0;
  let evadeChanceBonus = 0;
  let critChanceBonus = 0;
  let critMultBonus = 0;
  let hpRegenBonus = 0;
  let damageMultBonus = 0;
  let cooldownReduction = 0;
  let areaMultBonus = 0;
  let xpGainMultBonus = 0;
  let knockbackMultBonus = 0;
  let projectileBonus = 0;
  let pierceBonus = 0;
  let closeRangeCritBonus = 0;
  let closeRangeDamageBonus = 0;
  let sugarFlatBonus = 0;
  let prismLevel = 0;
  let hasPrismLv5 = false;
  let hasPrismLv10 = false;
  const flavorPools = createEmptyFlavorPools();

  for (let i = 0; i < player.globalPassives.length; i++) {
    const entry = player.globalPassives[i];
    if (entry.id === 'rock_candy_prism_lv5') hasPrismLv5 = true;
    else if (entry.id === 'rock_candy_prism_lv10') hasPrismLv10 = true;
    const m = entry.modifiers;
    if (m.maxHpFlat) maxHpFlat += m.maxHpFlat;
    if (m.maxHpMult) maxHpMult += m.maxHpMult;
    if (m.moveSpeedMult) moveSpeedMult += m.moveSpeedMult;
    if (m.pickupRadiusMult) pickupRadiusMult += m.pickupRadiusMult;
    if (m.armor) armorBonus += m.armor;
    if (m.contactResist) contactResistBonus += m.contactResist;
    if (m.evadeChance) evadeChanceBonus += m.evadeChance;
    if (m.critChance) critChanceBonus += m.critChance;
    if (m.critMultiplier) critMultBonus += m.critMultiplier;
    if (m.hpRegen) hpRegenBonus += m.hpRegen;
    if (m.damageMult) damageMultBonus += m.damageMult;
    if (m.cooldownReduction) cooldownReduction += m.cooldownReduction;
    if (m.areaMult) areaMultBonus += m.areaMult;
    if (m.xpGainMult) xpGainMultBonus += m.xpGainMult;
    if (m.knockbackMult) knockbackMultBonus += m.knockbackMult;
    if (m.projectileBonus) projectileBonus += m.projectileBonus;
    if (m.pierceBonus) pierceBonus += m.pierceBonus;
    if (m.sugarFlat) sugarFlatBonus += m.sugarFlat;
    if (m.toastyDamage) flavorPools.toasty += m.toastyDamage;
    if (m.frostyDamage) flavorPools.frosty += m.frostyDamage;
    if (m.fizzyDamage) flavorPools.fizzy += m.fizzyDamage;
    if (m.fruityDamage) flavorPools.fruity += m.fruityDamage;
    if (m.chewyDamage) flavorPools.chewy += m.chewyDamage;
  }

  // Per-level scaling for active passive abilities
  const slots = player.activeSlots ?? [];
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (slot.kind !== 'ability') continue;
    switch (slot.id) {
      case 'sour_candy_core':
        critChanceBonus += slot.level * 0.015;
        closeRangeCritBonus += slot.level * 0.02;
        closeRangeDamageBonus += slot.level * 0.03;
        break;
      case 'rock_candy_prism':
        areaMultBonus += slot.level * 0.04;
        prismLevel = Math.max(prismLevel, slot.level);
        break;
      case 'wafer_scope':
        critChanceBonus += slot.level * 0.02;
        critMultBonus += slot.level * 0.05;
        break;
      case 'cinnamon_boots':
        moveSpeedMult += slot.level * 0.025;
        cooldownReduction += slot.level * 0.012;
        evadeChanceBonus += slot.level * 0.008;
        break;
      case 'sponge_cake_padding':
        contactResistBonus += slot.level * 0.03;
        maxHpFlat += slot.level * 6;
        break;
      case 'nougat_gauntlets':
        damageMultBonus += slot.level * 0.03;
        knockbackMultBonus += slot.level * 0.05;
        break;
      case 'sugar_glass_lens':
        areaMultBonus += slot.level * 0.035;
        cooldownReduction += slot.level * 0.012;
        break;
      case 'vanilla_censer':
        hpRegenBonus += slot.level * 0.2;
        pickupRadiusMult += slot.level * 0.06;
        break;
      case 'mochi_glaze_wraps':
        maxHpFlat += slot.level * 8;
        contactResistBonus += slot.level * 0.025;
        break;
      case 'yuzu_adrenaline':
        critChanceBonus += slot.level * 0.018;
        cooldownReduction += slot.level * 0.012;
        break;
      default:
        break;
    }
  }

  const retributionBonus = player.retributionBuffTimer > 0 ? 0.25 : 0;
  const hasteMoveBonus = (player.hasteBuffTimer ?? 0) > 0 ? 0.22 : 0;
  const hasteCdBonus = (player.hasteBuffTimer ?? 0) > 0 ? 0.16 : 0;
  // Sugar-Rush Aura grants +12% Crit Chance alongside move speed & cooldown haste
  const hasteCritBonus = (player.hasteBuffTimer ?? 0) > 0 ? 0.12 : 0;
  const starlightCritBonus = (player.starlightBuffTimer ?? 0) > 0 ? 0.15 : 0;
  const starlightCdBonus = (player.starlightBuffTimer ?? 0) > 0 ? 0.12 : 0;
  const sharedCdBonus = (player.sharedCdAuraTimer ?? 0) > 0 ? 0.12 : 0;
  const totemRegenBonus = (player.totemRegenTimer ?? 0) > 0 ? 0.8 : 0;

  // Velvet Ribbon Compass: +5% haste per XP pickup for 2s (caps at +15%)
  const compassStacks =
    (player.compassHasteTimer ?? 0) > 0
      ? Math.min(3, Math.max(0, player.compassHasteStacks ?? 0))
      : 0;
  const compassHasteBonus = compassStacks * 0.05;

  // Macaron Resonance Charm: co-op teammates within 300 px gain +8% Attack Speed (non-stacking)
  const macaronAuraBonus = (player.macaronAuraTimer ?? 0) > 0 ? 0.08 : 0;

  // Cake Stack layers 1, 2 & 4
  const level = Math.max(1, player.level ?? 1);
  const sugar = Math.max(0, (level - 1) * SUGAR_PER_LEVEL + (player.sugarBonus ?? 0) + sugarFlatBonus);
  const fusionTiers = player.ownedSynergies?.size ?? 0;
  const goldenSpoons = Math.max(0, player.goldenSpoons ?? 0);
  const cakeTierMult = getFusionTierMult(fusionTiers) * getGoldenSpoonMult(goldenSpoons);

  const hasMacaronResonanceCharm = player.ownedArtifacts.includes('macaron_resonance_charm');
  const hasCursedLicoriceDice = player.ownedArtifacts.includes('cursed_licorice_dice');
  const classDmgMult =
    (base.baseDamageMult ?? 1.0) * (opts.coop ? (base.coopDamageMult ?? 1.0) : 1.0);
  const classAreaMult = base.baseAreaMult ?? 1.0;
  const areaMultRaw = (1 + areaMultBonus) * classAreaMult;
  const sweetnessMult = Math.max(0.1, 1 + damageMultBonus + retributionBonus) * classDmgMult;

  const maxHp = Math.max(
    40,
    Math.round(
      (base.maxHp + maxHpFlat) *
        Math.max(0.4, 1 + maxHpMult + levelMaxHpBonus(player.heroId, level))
    )
  );

  // Mage Frost Glaze Ward scaling via Rock Candy Prism (base 8s CD / 25% DR / 155 px -> 4.5s / 40% / 215 px at Lv 10).
  const isMage = player.heroId === 'mage';
  const prismMilestones = (hasPrismLv5 ? 1 : 0) + (hasPrismLv10 ? 1 : 0);
  const frostWardCooldownSec = isMage
    ? Math.max(4.5, 8.0 - prismLevel * 0.3 - prismMilestones * 0.5)
    : 0;
  const frostWardDamageReduction = isMage
    ? Math.min(0.45, 0.25 + prismLevel * 0.005 + prismMilestones * 0.05)
    : 0;
  const frostWardRadius = isMage ? 155 + prismLevel * 6 + prismMilestones * 10 : 0;

  return {
    maxHp,
    moveSpeed:
      base.moveSpeed * (1 + moveSpeedMult + hasteMoveBonus + compassHasteBonus) * PLAYER_SPEED_MULT,
    pickupRadius: base.pickupRadius * (1 + pickupRadiusMult),
    armor: Math.min(0.75, base.armor + armorBonus),
    contactDamageResist: Math.min(0.65, base.contactDamageResist + contactResistBonus),
    flatDamageReduction: base.flatDamageReduction ?? 0,
    evadeChance: Math.min(0.25, (base.evadeChance ?? 0) + evadeChanceBonus),
    frostWardCooldownSec,
    frostWardDamageReduction,
    frostWardRadius,
    // Uncapped up to 300%: chance past 100% rolls Double-Dip / Triple-Dip crit tiers
    critChance: Math.min(
      MAX_CRIT_CHANCE,
      base.critChance + critChanceBonus + hasteCritBonus + starlightCritBonus
    ),
    critMultiplier: base.critMultiplier + critMultBonus,
    hpRegen:
      base.hpRegen +
      hpRegenBonus +
      totemRegenBonus +
      levelRegenPerSec(player.heroId, level, maxHp),
    damageMult: sweetnessMult * cakeTierMult * areaOverflowDamageMult(areaMultRaw),
    bossDamageMult: base.bossDamageMult ?? 1.0,
    cooldownMult: Math.max(
      0.42,
      1 -
        (cooldownReduction +
          hasteCdBonus +
          starlightCdBonus +
          sharedCdBonus +
          compassHasteBonus +
          macaronAuraBonus)
    ),
    areaMult: softCapAreaMult(areaMultRaw),
    areaMultRaw,
    xpGainMult: 1 + xpGainMultBonus,
    knockbackMult: 1 + knockbackMultBonus,
    projectileBonus: Math.min(1, Math.round(projectileBonus * 0.8)),
    pierceBonus: Math.round(pierceBonus),
    reviveSpeedMult: base.reviveSpeedMult ?? 1.0,
    reviveRadiusMult: base.reviveRadiusMult ?? 1.0,
    waferAegisIntervalSec: base.waferAegisIntervalSec ?? 0,
    noShields: Boolean(base.noShields),
    closeRangeLifesteal: base.closeRangeLifesteal ?? 0,
    killHealFlat: base.killHealFlat ?? 0,
    closeRangeCritBonus,
    closeRangeDamageBonus,
    hasRetributionAegis: player.ownedArtifacts.includes('retribution_aegis'),
    hasOverhealToShield: !base.noShields && player.ownedArtifacts.includes('aether_alembic'),
    hasAuraRadiusBoost: hasMacaronResonanceCharm,
    hasPrismSugarLens: player.ownedArtifacts.includes('prism_sugar_lens'),
    hasWhippedMirageBell: player.ownedArtifacts.includes('whipped_mirage_bell'),
    hasSourLemonBattery: player.ownedArtifacts.includes('sour_lemon_battery'),
    hasCaramelizedHourglass: player.ownedArtifacts.includes('caramelized_hourglass'),
    hasMarshmallowCushion: player.ownedArtifacts.includes('marshmallow_cushion'),
    hasStrawberryJamJar: player.ownedArtifacts.includes('strawberry_jam_jar'),
    hasVelvetRibbonCompass: player.ownedArtifacts.includes('velvet_ribbon_compass'),
    hasDoubleScoopSundae: player.ownedArtifacts.includes('double_scoop_sundae'),
    hasMacaronResonanceCharm,
    bonusRerolls: hasCursedLicoriceDice ? 1 : 0,
    sugar,
    sweetnessMult,
    flavorPools,
    fusionTiers,
    goldenSpoons,
    cakeTierMult,
  };
}

/**
 * Returns all Synergy Evolutions currently ready for a player
 * (both component abilities active at Lv 10, Synergy not yet owned,
 * AND the player has an open Fusion slot unlocked per `FUSION_UNLOCK_LEVELS` (Lv 25 / 50 / 75), max 3).
 */
export function getAvailableSynergyEvolutionsForPlayer(player: PlayerState): SynergyDef[] {
  if (!canEvolveMoreFusions(player)) return [];
  const classSynergies = getSynergiesForClass(player.heroId);
  return classSynergies.filter((syn) => {
    if (player.ownedSynergies.has(syn.id)) return false;
    const [reqA, reqB] = syn.requires;
    const slotA = player.activeSlots.find(
      (s) => s.kind === 'ability' && s.id === reqA && s.level >= MAX_ABILITY_LEVEL
    );
    const slotB = player.activeSlots.find(
      (s) => s.kind === 'ability' && s.id === reqB && s.level >= MAX_ABILITY_LEVEL
    );
    return Boolean(slotA && slotB);
  });
}

// ============================================================================
// SPEED-READABLE METADATA FORMATTERS (LIVE CO-OP DRAFTING)
// ============================================================================

export function formatGlobalPassiveShortTag(
  modifiers: Partial<Record<GlobalStatKey, number>>
): string {
  for (const flavor of Object.values(FLAVORS)) {
    const v = modifiers[flavor.statKey];
    if (v) return `+${Math.round(v * 100)}% ${flavor.name.toUpperCase()}`;
  }
  if (modifiers.sugarFlat) {
    return `+${Math.round(modifiers.sugarFlat)} SUGAR`;
  }
  if (modifiers.cooldownReduction) {
    return `ALL -${Math.round(modifiers.cooldownReduction * 100)}% CD`;
  }
  if (modifiers.projectileBonus) {
    return `ALL +${Math.round(modifiers.projectileBonus)} PROJ`;
  }
  if (modifiers.pierceBonus) {
    return `ALL +${Math.round(modifiers.pierceBonus)} PRC`;
  }
  if (modifiers.damageMult) {
    return `ALL +${Math.round(modifiers.damageMult * 100)}% DMG`;
  }
  if (modifiers.areaMult) {
    return `ALL +${Math.round(modifiers.areaMult * 100)}% AREA`;
  }
  if (modifiers.critChance) {
    return `ALL +${Math.round(modifiers.critChance * 100)}% CRIT`;
  }
  if (modifiers.critMultiplier) {
    return `ALL +${Math.round(modifiers.critMultiplier * 100)}% CDMG`;
  }
  if (modifiers.moveSpeedMult) {
    return `ALL +${Math.round(modifiers.moveSpeedMult * 100)}% SPD`;
  }
  if (modifiers.contactResist) {
    return `ALL +${Math.round(modifiers.contactResist * 100)}% CONT`;
  }
  if (modifiers.armor) {
    return `ALL +${Math.round(modifiers.armor * 100)}% ARM`;
  }
  if (modifiers.maxHpFlat) {
    return `ALL +${Math.round(modifiers.maxHpFlat)} HP`;
  }
  if (modifiers.hpRegen) {
    return `ALL +${modifiers.hpRegen} REGEN`;
  }
  if (modifiers.xpGainMult) {
    return `ALL +${Math.round(modifiers.xpGainMult * 100)}% XP`;
  }
  if (modifiers.pickupRadiusMult) {
    return `ALL +${Math.round(modifiers.pickupRadiusMult * 100)}% MAG`;
  }
  if (modifiers.knockbackMult) {
    return `ALL +${Math.round(modifiers.knockbackMult * 100)}% KB`;
  }
  return 'GLOBAL BUFF';
}

export function formatAbilityStepShortTag(step?: AbilityLevelStep): string {
  if (!step) return 'UPGRADE';
  if (step.description.includes('Close Crit')) return '+CLOSE CRIT';
  if (step.description.includes('Contact Resist')) return '+3% CONT +HP';
  const d = step.deltas;
  if (d.count && d.count > 0) return `+${d.count} Proj`;
  if (d.pierce && d.pierce > 0) return `+${d.pierce} Pierce`;
  if (d.cooldown && d.cooldown < 0) return `${d.cooldown}s CD`;
  if (d.damage && d.damage > 0) return `+${d.damage} DMG`;
  if (d.area && d.area > 0) return `+${d.area} Area`;
  if (d.duration && d.duration > 0) return `+${d.duration}s Dur`;
  if (d.speed && d.speed > 0) return `+${d.speed} Spd`;
  if (d.knockback && d.knockback > 0) return `+${d.knockback} KB`;
  return 'UPGRADE';
}

export function formatArtifactShortTag(artifact: ArtifactDef): string {
  switch (artifact.specialEffect) {
    case 'retribution_shockwave':
      return 'SHOCKWAVE';
    case 'full_heal_on_pickup':
      return 'HEAL + XP';
    case 'overheal_to_shield':
      return 'OVERHEAL SHIELD';
    case 'long_range_damage':
      return '+1 PRC · RANGE';
    case 'echo_cast_every_6th':
      return '6TH ECHO';
    case 'lemon_chain_lightning':
      return '15% ARC';
    case 'debuff_amp_and_duration':
      return 'MELT +15%/STATUS';
    case 'heavy_hit_cushion':
      return '+15% HP · GUARD';
    case 'jam_droplet_spawner':
      return 'JAM · +6 SUGAR';
    case 'xp_haste_stacks':
      return 'XP HASTE';
    case 'boss_elite_crit':
      return 'BOSS CRIT · +8 SUGAR';
    case 'macaron_resonance_aura':
      return '+25% AURA';
    case 'bonus_reroll':
      return '+25% DMG · REROLL';
    default:
      return formatGlobalPassiveShortTag(artifact.passive.modifiers);
  }
}

export function artifactToLevelUpChoice(artifact: ArtifactDef): LevelUpChoice {
  return {
    kind: 'artifact',
    artifactId: artifact.id,
    tier: 'artifact',
    iconId: artifact.iconId,
    shortTitle: artifact.name,
    shortTag: formatArtifactShortTag(artifact),
    title: artifact.name,
    subtitle: artifact.isFallback ? 'ASCENDED FEAST' : 'BOSS ARTIFACT',
    description: artifact.description,
    passivePreview: artifact.passive.label,
    color: artifact.color,
  };
}

/**
 * Generates up to `count` (default 3) deduplicated Boss Artifact choices from the
 * unified 19-artifact shared pool. Falls back to Ascended Feast (Full Heal + Bonus XP)
 * once a player owns all 19 artifacts.
 */
export function generateBossArtifactChoicesForPlayer(
  player: PlayerState,
  rng?: RngSource,
  count = 3
): LevelUpChoice[] {
  const ownedSet = new Set(player.ownedArtifacts);
  const available = getAvailableBossArtifacts(ownedSet);
  const pool: ArtifactDef[] = [...available];
  if (rng && pool.length > 1) {
    rng.shuffle(pool);
  }
  return pool.slice(0, count).map(artifactToLevelUpChoice);
}

export const ENDLESS_MASTERY_CARDS: readonly LevelUpChoice[] = [
  {
    kind: 'mastery',
    masteryId: 'mastery_power',
    tier: 'standard',
    iconId: 'ascended_relic',
    shortTitle: 'Pastel Might',
    shortTag: 'ALL +4% DMG',
    title: 'Pastel Might',
    subtitle: 'ENDLESS MASTERY',
    description: '+4% All Damage permanently (diminishing).',
    color: PALETTE.coral,
    masteryModifiers: { damageMult: 0.04 },
  },
  {
    kind: 'mastery',
    masteryId: 'mastery_haste',
    tier: 'standard',
    iconId: 'ascended_relic',
    shortTitle: 'Pastel Haste',
    shortTag: 'ALL -2% CD',
    title: 'Pastel Haste',
    subtitle: 'ENDLESS MASTERY',
    description: '-2% All Cooldowns & +2% Move Speed permanently (diminishing).',
    color: PALETTE.babyBlue,
    masteryModifiers: { cooldownReduction: 0.02, moveSpeedMult: 0.02 },
  },
  {
    kind: 'mastery',
    masteryId: 'mastery_vitality',
    tier: 'standard',
    iconId: 'ascended_relic',
    shortTitle: 'Pastel Vitality',
    shortTag: '+10 HP +HEAL',
    title: 'Pastel Vitality',
    subtitle: 'ENDLESS MASTERY',
    description: '+10 Max HP, +0.2 HP/s Regen, and heal 20 HP (diminishing).',
    color: PALETTE.mint,
    masteryModifiers: { maxHpFlat: 10, hpRegen: 0.2 },
    masteryHeal: 20,
  },
];

function buildDiminishingMasteryCards(masteryCount: number): LevelUpChoice[] {
  const diminish = Math.max(0.2, 1 / (1 + Math.max(0, masteryCount) * 0.15));
  const dmg = Math.max(0.008, Math.round(0.04 * diminish * 1000) / 1000);
  const dmgPct = +(dmg * 100).toFixed(1);
  const cd = Math.max(0.004, Math.round(0.02 * diminish * 1000) / 1000);
  const cdPct = +(cd * 100).toFixed(1);
  const spd = Math.max(0.004, Math.round(0.02 * diminish * 1000) / 1000);
  const spdPct = +(spd * 100).toFixed(1);
  const hp = Math.max(2, Math.round(10 * diminish));
  const regen = Math.max(0.1, Math.round(0.2 * diminish * 10) / 10);
  const heal = Math.max(10, Math.round(20 * diminish));

  return [
    {
      ...ENDLESS_MASTERY_CARDS[0],
      shortTag: `ALL +${dmgPct}% DMG`,
      description: `+${dmgPct}% All Damage permanently (diminishing).`,
      masteryModifiers: { damageMult: dmg },
    },
    {
      ...ENDLESS_MASTERY_CARDS[1],
      shortTag: `ALL -${cdPct}% CD`,
      description: `-${cdPct}% All Cooldowns & +${spdPct}% Move Speed permanently (diminishing).`,
      masteryModifiers: { cooldownReduction: cd, moveSpeedMult: spd },
    },
    {
      ...ENDLESS_MASTERY_CARDS[2],
      shortTag: `+${hp} HP +HEAL`,
      description: `+${hp} Max HP, +${regen} HP/s Regen, and heal ${heal} HP (diminishing).`,
      masteryModifiers: { maxHpFlat: hp, hpRegen: regen },
      masteryHeal: heal,
    },
  ];
}

/**
 * Pure upgrade-roll logic:
 * - When a Synergy Evolution is ready, returns ONLY the 2 branching tactical forks
 *   (`SWARM` vs `BOSS`/`TEAM`) side by side for that synergy.
 * - Otherwise generates up to `count` ability upgrades / new abilities, with
 *   diminishing Endless Mastery fallbacks once maxed.
 */
export function generateLevelUpChoicesForPlayer(
  player: PlayerState,
  rng: RngSource,
  count = 3
): LevelUpChoice[] {
  // 1. High-priority Branching Synergy Evolution (ONLY 2 side-by-side branch cards)
  const readySynergies = getAvailableSynergyEvolutionsForPlayer(player);
  if (readySynergies.length > 0) {
    const syn = readySynergies[0];
    const [reqA, reqB] = syn.requires;
    return syn.branches.map((branch) => ({
      kind: 'synergy',
      synergyId: syn.id,
      branchId: branch.id,
      branchKey: branch.branch,
      branchRole: branch.role,
      tier: 'synergy',
      iconId: syn.iconId,
      shortTitle: branch.shortTitle,
      shortTag: branch.shortTag,
      title: branch.name,
      subtitle: `${syn.name} (${ABILITIES[reqA].name} + ${ABILITIES[reqB].name})`,
      description: branch.description,
      passivePreview: `Moves to Fusion Slot (frees 2 slots) + keeps Lv5/Lv10 passives + ${branch.bonusPassive.label}`,
      color: branch.color,
    }));
  }

  const choices: LevelUpChoice[] = [];

  // 2. Pool of eligible upgrades and new abilities
  const pool: LevelUpChoice[] = [];
  const classAbilities = getAbilitiesForClass(player.heroId);
  const hasFreeSlot = player.activeSlots.length < MAX_ACTIVE_ABILITY_SLOTS;

  for (const ab of classAbilities) {
    if (player.consumedAbilities.has(ab.id)) continue;

    const active = player.activeSlots.find(
      (s) => s.kind === 'ability' && s.id === ab.id
    );

    if (active) {
      if (active.level >= MAX_ABILITY_LEVEL) continue;
      const nextLv = active.level + 1;
      const step = ab.levels.find((l) => l.level === nextLv);
      let passivePreview: string | undefined;
      let tier: ChoiceTier = 'standard';
      let shortTag = formatAbilityStepShortTag(step);

      if (nextLv === 5) {
        tier = 'milestone';
        passivePreview = `Lv 5 Global Passive: ${ab.lv5Passive.label}`;
        shortTag = formatGlobalPassiveShortTag(ab.lv5Passive.modifiers);
      } else if (nextLv === 10) {
        tier = 'milestone';
        passivePreview = `Lv 10 Global Passive: ${ab.lv10Passive.label}`;
        shortTag = formatGlobalPassiveShortTag(ab.lv10Passive.modifiers);
      }

      pool.push({
        kind: 'ability',
        abilityId: ab.id,
        tier,
        iconId: ab.iconId,
        shortTitle: `${ab.name} Lv ${nextLv}`,
        shortTag,
        title: ab.name,
        subtitle: `Lv ${active.level} -> Lv ${nextLv}`,
        description: step ? step.description : ab.description,
        passivePreview,
        nextLevel: nextLv,
        isNew: false,
        color: ab.color,
      });
    } else if (hasFreeSlot) {
      pool.push({
        kind: 'ability',
        abilityId: ab.id,
        tier: 'standard',
        iconId: ab.iconId,
        shortTitle: `${ab.name} Lv 1`,
        shortTag: 'NEW',
        title: ab.name,
        subtitle: 'NEW ABILITY (Lv 1)',
        description: ab.description,
        passivePreview: `Lv 5: ${ab.lv5Passive.label} | Lv 10: ${ab.lv10Passive.label}`,
        nextLevel: 1,
        isNew: true,
        color: ab.color,
      });
    }
  }

  // Shuffle eligible ability pool using RNG source
  rng.shuffle(pool);

  while (choices.length < count && pool.length > 0) {
    const next = pool.shift();
    if (next) choices.push(next);
  }

  // 3. Cake Stack Overcharge: endless ×1.06 per-weapon levels for maxed abilities & fusions
  if (choices.length < count) {
    const overcharge = buildOverchargeChoices(player);
    rng.shuffle(overcharge);
    while (choices.length < count && overcharge.length > 0) {
      const next = overcharge.shift();
      if (next) choices.push(next);
    }
  }

  // 4. Endless Mastery fallback cards (only when nothing can be upgraded or overcharged)
  if (choices.length < count) {
    const masteryCards = buildDiminishingMasteryCards(player.masteryCount);
    let mIdx = 0;
    while (choices.length < count && mIdx < masteryCards.length) {
      choices.push(masteryCards[mIdx++]);
    }
  }

  return choices;
}

/**
 * Builds one Overcharge card per maxed (non-passive) ability slot and per fusion slot.
 * Overcharge is infinite: each level multiplies that weapon's damage by ×1.06.
 */
export function buildOverchargeChoices(
  player: Pick<PlayerState, 'activeSlots' | 'fusionSlots'>
): LevelUpChoice[] {
  const out: LevelUpChoice[] = [];
  for (const slot of player.activeSlots) {
    if (slot.kind !== 'ability' || slot.level < MAX_ABILITY_LEVEL) continue;
    const ab = ABILITIES[slot.id as keyof typeof ABILITIES];
    if (!ab || ab.behavior === 'passive') continue;
    const oc = slot.overcharge ?? 0;
    const flavor = FLAVORS[ABILITY_FLAVORS[ab.id]];
    out.push({
      kind: 'overcharge',
      abilityId: ab.id,
      tier: 'milestone',
      iconId: ab.iconId,
      shortTitle: `${ab.name} ★${oc + 1}`,
      shortTag: `×${getOverchargeMult(oc + 1).toFixed(2)} DMG`,
      title: `${ab.name} Overcharge`,
      subtitle: `OVERCHARGE ★${oc} -> ★${oc + 1} · ${flavor.name}`,
      description: `This weapon deals ×1.06 more damage (total ×${getOverchargeMult(oc + 1).toFixed(2)}). Overcharge never caps.`,
      passivePreview: 'Cake Tier: multiplies with Sugar, Sweetness, Flavor, Fusions & Golden Spoons',
      nextLevel: oc + 1,
      isNew: false,
      color: ab.color,
    });
  }
  for (const slot of player.fusionSlots) {
    if (slot.kind !== 'synergy') continue;
    const syn = getSynergyDef(slot.id as SynergyId);
    const branch = getEvolutionBranchDef(slot.branchId ?? syn.id);
    const oc = slot.overcharge ?? 0;
    out.push({
      kind: 'overcharge',
      synergyId: syn.id,
      branchId: branch.id,
      tier: 'milestone',
      iconId: syn.iconId,
      shortTitle: `${branch.shortTitle} ★${oc + 1}`,
      shortTag: `×${getOverchargeMult(oc + 1).toFixed(2)} DMG`,
      title: `${branch.name} Overcharge`,
      subtitle: `FUSION OVERCHARGE ★${oc} -> ★${oc + 1}`,
      description: `This fusion deals ×1.06 more damage (total ×${getOverchargeMult(oc + 1).toFixed(2)}). Overcharge never caps.`,
      passivePreview: 'Cake Tier: multiplies with Sugar, Sweetness, Flavor, Fusions & Golden Spoons',
      nextLevel: oc + 1,
      isNew: false,
      color: branch.color,
    });
  }
  return out;
}

/**
 * Re-validates a queued choice batch against the player's latest progression state
 * when it becomes the active batch after an earlier queued pick was applied.
 */
export function refreshPendingChoiceBatch(
  player: PlayerState,
  batch: PendingChoiceBatch,
  rng: RngSource
): PendingChoiceBatch {
  if (batch.source === 'boss_chest') {
    return {
      ...batch,
      choices: generateBossArtifactChoicesForPlayer(player, rng, 3),
    };
  }
  return {
    ...batch,
    choices: generateLevelUpChoicesForPlayer(player, rng, 3),
  };
}
