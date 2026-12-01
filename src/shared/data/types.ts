export type HeroId = 'mage' | 'ranger' | 'knight' | 'alchemist' | 'mochi_brawler' | 'shinobi';
export type EnemySpriteId = 'slime' | 'golem' | 'wisp' | 'minislime' | 'jellybean';
export type BossId =
  | 'king_mochi'
  | 'lady_wisteria'
  | 'aegis'
  | 'twin_macaron_mint'
  | 'twin_macaron_rose'
  | 'countess_tiramisu';
export type PickupSpriteId =
  | 'xp_small'
  | 'xp_medium'
  | 'xp_large'
  | 'heart'
  | 'magnet'
  | 'chest'
  | 'jam_droplet';
export type ProjectileSpriteId =
  | 'fireball'
  | 'ice'
  | 'lightning'
  | 'arcane'
  | 'shadow'
  | 'bullet'
  | 'arrow'
  | 'axe'
  | 'hammer'
  | 'spear'
  | 'vial'
  | 'hook'
  | 'licorice'
  | 'boba'
  | 'chakram'
  | 'jawbreaker'
  | 'honeycomb'
  | 'lychee_wave'
  | 'sesame'
  | 'kunai'
  | 'shuriken'
  | 'enemy_orb';
export type GroundSpriteId =
  | 'tile'
  | 'flower_pink'
  | 'flower_blue'
  | 'flower_yellow'
  | 'clover'
  | 'pebble'
  | 'tuft';

export type AbilityIconId =
  // Mage (16)
  | 'fireball'
  | 'wind_blade'
  | 'ice_shard'
  | 'frost_nova'
  | 'chain_lightning'
  | 'plasma_beam'
  | 'arcane_orb'
  | 'shadow_bolt'
  | 'earth_spike'
  | 'meteor_rain'
  | 'boba_volley'
  | 'sour_candy_core'
  | 'marshmallow_turret'
  | 'cotton_candy_mist'
  | 'licorice_whip'
  | 'rock_candy_prism'
  // Ranger (16)
  | 'twin_pistols'
  | 'homing_arrow'
  | 'magic_longbow'
  | 'piercing_rail_bow'
  | 'shotgun_blast'
  | 'explosive_crossbow'
  | 'ricochet_revolver'
  | 'frost_quiver'
  | 'gatling_turret'
  | 'rain_of_arrows'
  | 'frosting_nova'
  | 'wafer_scope'
  | 'jawbreaker_sling'
  | 'pop_rocks_mine'
  | 'taffy_tether'
  | 'cinnamon_boots'
  // Knight (16)
  | 'greatsword_cleave'
  | 'orbiting_blades'
  | 'shield_bash'
  | 'shockwave_stomp'
  | 'spinning_axe'
  | 'chain_flail'
  | 'ground_slam'
  | 'holy_hammer'
  | 'spear_thrust'
  | 'blade_dash'
  | 'sponge_cake_padding'
  | 'waffle_bulwark'
  | 'caramel_lance_volley'
  | 'nougat_gauntlets'
  | 'gingerbread_sentry'
  | 'choco_bell_chime'
  // Alchemist (16)
  | 'healing_mist'
  | 'acid_flask'
  | 'haste_aura'
  | 'protective_ward'
  | 'venom_nova'
  | 'frost_tonic'
  | 'bouncing_vial'
  | 'revive_totem'
  | 'gravity_potion'
  | 'starlight_elixir'
  | 'caramel_beam'
  | 'sugar_glass_lens'
  | 'honeycomb_drones'
  | 'vanilla_censer'
  | 'fizzy_soda_arc'
  | 'gelatin_dispenser'
  // Mochi Brawler (16)
  | 'whipped_knuckles'
  | 'caramel_uppercut'
  | 'berry_dropkick'
  | 'tapioca_stomp'
  | 'dough_hook'
  | 'jam_knuckle_aura'
  | 'matcha_palm'
  | 'red_bean_smash'
  | 'sesame_flurry'
  | 'syrup_counter'
  | 'sprinkle_chakram'
  | 'mochi_glaze_wraps'
  | 'lychee_haymaker_wave'
  | 'yuzu_adrenaline'
  | 'taro_seismic_line'
  | 'mango_salsa_ring'
  // Shinobi (16)
  | 'sakura_kunai'
  | 'slipstream_ribbon'
  | 'licorice_kusarigama'
  | 'crescent_slash'
  | 'smoke_bomb'
  | 'kawarimi_log'
  | 'shadow_clone'
  | 'silent_steps'
  | 'death_mark'
  | 'shadow_strike'
  | 'caltrop_sprinkles'
  | 'paper_bomb'
  | 'mint_wind_fan'
  | 'close_call'
  | 'petal_storm'
  | 'ink_snare';

export type SynergyIconId =
  // Mage (8)
  | 'firestorm'
  | 'absolute_zero'
  | 'tempest_lance'
  | 'eclipse_singularity'
  | 'cataclysm'
  | 'bubble_tea_barrage'
  | 'smores_foundry'
  | 'prism_taffy_storm'
  // Ranger (8)
  | 'smart_bullets'
  | 'starlight_railgun'
  | 'cluster_cannon'
  | 'glacial_ricochet'
  | 'artillery_barrage'
  | 'frosted_sniper_burst'
  | 'peppermint_claymore'
  | 'cinnamon_snare_net'
  // Knight (8)
  | 'whirlwind_tempest'
  | 'bastion_quake'
  | 'reapers_pendulum'
  | 'divine_judgment'
  | 'valkyrie_blitz'
  | 'tiramisu_fortress'
  | 'royal_glaze_barrage'
  | 'biscuit_battalion'
  // Alchemist (8)
  | 'sanctuary_choir'
  | 'caustic_singularity'
  | 'aegis_lantern'
  | 'plague_glacier'
  | 'celestial_panacea'
  | 'kaleidoscope_sugar_beam'
  | 'royal_jelly_swarm'
  | 'soda_fountain_coil'
  // Mochi Brawler (8)
  | 'mochi_haymaker'
  | 'crimson_meteor_drop'
  | 'glazed_cyclone'
  | 'azuki_cataclysm'
  | 'sticky_ring_brawl'
  | 'shortcake_bastion'
  | 'citrus_combo_breaker'
  | 'tropical_brawl_pit'
  // Shinobi (8)
  | 'tailwind_barrage'
  | 'crescent_chain_dance'
  | 'vanishing_act'
  | 'dango_shadow_army'
  | 'death_blossom'
  | 'fortune_minefield'
  | 'razor_slipstream'
  | 'sakura_snare_storm';

export type ArtifactIconId =
  // Unified 16-Artifact Shared Pool (6 merged core + 10 new pastel artifacts)
  | 'prismatic_focus'
  | 'mana_conduit'
  | 'quicksilver_quiver'
  | 'valkyrie_crest'
  | 'retribution_aegis'
  | 'aether_alembic'
  | 'prism_sugar_lens'
  | 'whipped_mirage_bell'
  | 'sour_lemon_battery'
  | 'caramelized_hourglass'
  | 'marshmallow_cushion'
  | 'strawberry_jam_jar'
  | 'velvet_ribbon_compass'
  | 'double_scoop_sundae'
  | 'macaron_resonance_charm'
  | 'cursed_licorice_dice'
  // Fallback once all 16 are owned
  | 'ascended_relic';

export type IconId = AbilityIconId | SynergyIconId | ArtifactIconId;

export type ClassId = HeroId;
export type AbilityId = AbilityIconId;
export type SynergyId = SynergyIconId;
export type ArtifactId = ArtifactIconId;

export type EvolutionBranchRole = 'SWARM' | 'BOSS' | 'TEAM';
export type EvolutionBranchKey = 'A' | 'B';
export type EvolutionBranchId = `${SynergyId}_a` | `${SynergyId}_b`;
export type CombatSourceId = AbilityId | SynergyId | EvolutionBranchId;

/**
 * Permanent global stat modifier keys accumulated from Lv 5 / Lv 10 ability passives,
 * Synergy bonus passives, and Boss Artifacts.
 */
export type GlobalStatKey =
  | 'damageMult'
  | 'cooldownReduction'
  | 'areaMult'
  | 'moveSpeedMult'
  | 'pickupRadiusMult'
  | 'critChance'
  | 'critMultiplier'
  | 'xpGainMult'
  | 'maxHpFlat'
  | 'maxHpMult'
  | 'hpRegen'
  | 'armor'
  | 'contactResist'
  | 'knockbackMult'
  | 'projectileBonus'
  | 'pierceBonus'
  // Cake Stack damage layers (see `src/shared/data/cakeStack.ts`)
  | 'sugarFlat'
  | 'toastyDamage'
  | 'frostyDamage'
  | 'fizzyDamage'
  | 'fruityDamage'
  | 'chewyDamage';

/**
 * Cake Stack Flavor tags. Every ability carries one primary flavor; fusions inherit
 * the flavors of both component abilities. Each flavor has its own additive "Flavor %"
 * pool that multiplies with generic Sweetness %.
 */
export type FlavorTag = 'toasty' | 'frosty' | 'fizzy' | 'fruity' | 'chewy';

export interface GlobalPassive {
  id: string;
  label: string;
  modifiers: Partial<Record<GlobalStatKey, number>>;
}

export interface ClassBaseStats {
  maxHp: number;
  moveSpeed: number;
  pickupRadius: number;
  /** Damage reduction fraction (e.g., 0.15 = 15% Armor). */
  armor: number;
  /** Baseline contact-damage reduction fraction on frontline classes (e.g., 0.25 = -25% contact dmg). */
  contactDamageResist: number;
  /** Flat damage reduction applied per hit (Knight TANK passive). */
  flatDamageReduction?: number;
  /** Base critical strike chance fraction (e.g., 0.05 = 5%). */
  critChance: number;
  /** Base critical strike damage multiplier (e.g., 1.5 = 150%). */
  critMultiplier: number;
  /** Base HP regenerated per second. */
  hpRegen: number;
  /** Baseline direct damage multiplier (e.g. Alchemist 0.68 support role). */
  baseDamageMult?: number;
  /** Baseline area multiplier (e.g. Ranger 0.85 tight precision role). */
  baseAreaMult?: number;
  /** Multiplier against Bosses & Elites (Mage 0.78, Ranger 1.35). */
  bossDamageMult?: number;
  /** Co-op revive speed multiplier when reviving downed allies (Alchemist 1.85x). */
  reviveSpeedMult?: number;
  /** Co-op revive circle radius multiplier when reviving downed allies (Alchemist 1.65x). */
  reviveRadiusMult?: number;
  /** Periodic damage-absorbing Wafer Aegis shield + knockback shockwave cadence (Knight). */
  waferAegisIntervalSec?: number;
  /** Prevents all shields so sustain comes strictly from aggression (Mochi Brawler). */
  noShields?: boolean;
  /** Berry Lifesteal fraction of close-range damage dealt (Mochi Brawler). */
  closeRangeLifesteal?: number;
  /** Flat HP burst restored on kills (Mochi Brawler). */
  killHealFlat?: number;
  /** Flick Hop: snapping the move direction blinks the hero forward with i-frames (Shinobi). */
  flickStep?: boolean;
  /** Bonus damage vs. non-boss enemies already below 35% HP (Shinobi assassin passive). */
  lowHpDamageBonus?: number;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  title: string;
  description: string;
  roleSummary: string;
  accentColor: string;
  baseStats: ClassBaseStats;
  startingAbilityId: AbilityId;
}

export type AbilityBehaviorType =
  | 'projectile'
  | 'homing'
  | 'boomerang'
  | 'ricochet'
  | 'beam'
  | 'nova'
  | 'orbit'
  | 'strike'
  | 'melee_arc'
  | 'dash'
  | 'turret'
  | 'rain'
  | 'chain'
  | 'zone'
  | 'totem'
  | 'passive'
  | 'prism_relay'
  | 'detonation_mark'
  | 'tether_link'
  | 'tripwire_trap'
  | 'rolling_boulder'
  | 'rally_banner'
  | 'counter_stance';

export interface AbilityStats {
  damage: number;
  /** Seconds between casts. */
  cooldown: number;
  /** Projectiles, strikes, blades, or turrets spawned per cast. */
  count: number;
  /** Effect / hitbox radius in pixels. */
  area: number;
  /** Additional targets pierced (0 = stops on first hit; 999 = infinite). */
  pierce: number;
  /** Active lifetime in seconds. */
  duration: number;
  /** Movement speed in pixels/second (0 for stationary/instant effects). */
  speed: number;
  /** Optional knockback impulse in pixels/second. */
  knockback?: number;
  /**
   * Cake Stack: original recipe damage before Sugar / Flavor / Overcharge were baked into
   * `damage`. Heals, shields and shred strength derive from this so they don't explode.
   */
  recipeDamage?: number;
}

export interface AbilityLevelStep {
  level: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
  description: string;
  deltas: Partial<AbilityStats>;
}

export interface AbilityDef {
  id: AbilityId;
  classId: ClassId | 'any';
  name: string;
  iconId: AbilityIconId;
  projectileSprite?: ProjectileSpriteId;
  color: string;
  behavior: AbilityBehaviorType;
  description: string;
  baseStats: AbilityStats;
  /** Upgrade steps for levels 2 through 10 (9 entries). */
  levels: readonly AbilityLevelStep[];
  /** Permanent global passive unlocked upon reaching Lv 5 (preserved even after Synergy evolution). */
  lv5Passive: GlobalPassive;
  /** Permanent global passive unlocked upon reaching Lv 10 (preserved even after Synergy evolution). */
  lv10Passive: GlobalPassive;
}

export interface SynergyBehaviorSpec {
  behavior: AbilityBehaviorType;
  summary: string;
  specialMechanics: readonly string[];
  stats: AbilityStats;
}

export interface EvolutionBranchDef {
  id: EvolutionBranchId;
  synergyId: SynergyId;
  branch: EvolutionBranchKey;
  role: EvolutionBranchRole;
  name: string;
  shortTitle: string;
  shortTag: string;
  color: string;
  projectileSprite?: ProjectileSpriteId;
  description: string;
  evolvedSpec: SynergyBehaviorSpec;
  bonusPassive: GlobalPassive;
}

export interface SynergyDef {
  id: SynergyId;
  classId: ClassId | 'any';
  name: string;
  iconId: SynergyIconId;
  projectileSprite?: ProjectileSpriteId;
  color: string;
  /** Exact pair of Lv 10 component abilities consumed to evolve into this Synergy. */
  requires: readonly [AbilityId, AbilityId];
  description: string;
  evolvedSpec: SynergyBehaviorSpec;
  /** Additional permanent global passive granted on evolution. */
  bonusPassive: GlobalPassive;
  /** Two tactical branching evolution forks: Branch A (SWARM) and Branch B (BOSS or TEAM). */
  branches: readonly [EvolutionBranchDef, EvolutionBranchDef];
}

export type ArtifactSpecialEffect =
  | 'retribution_shockwave'
  | 'full_heal_on_pickup'
  | 'overheal_to_shield'
  | 'long_range_damage'
  | 'echo_cast_every_6th'
  | 'lemon_chain_lightning'
  | 'debuff_amp_and_duration'
  | 'heavy_hit_cushion'
  | 'jam_droplet_spawner'
  | 'xp_haste_stacks'
  | 'boss_elite_crit'
  | 'macaron_resonance_aura'
  | 'bonus_reroll';

export interface ArtifactDef {
  id: ArtifactId;
  classId: ClassId | 'any';
  name: string;
  iconId: ArtifactIconId;
  color: string;
  description: string;
  passive: GlobalPassive;
  specialEffect?: ArtifactSpecialEffect;
  isFallback?: boolean;
}

export type EnemyBehaviorType =
  | 'chase_fast'
  | 'chase_tank'
  | 'ranged_kiter'
  | 'swarm_mini';

export interface EnemyArchetypeDef {
  id: EnemySpriteId;
  name: string;
  spriteId: EnemySpriteId;
  behavior: EnemyBehaviorType;
  baseHp: number;
  baseXp: number;
  speed: number;
  damage: number;
  radius: number;
  /** 0 = full knockback, 1 = immune to knockback. */
  knockbackResist: number;
  /** Elapsed minute when this enemy begins appearing in waves. */
  minMinute: number;
  spawnWeight: number;
  /** True for the 3 primary wave archetypes; false for boss-summoned adds like Mini-Slime. */
  isStandardWave: boolean;
  rangedRange?: number;
  rangedCooldown?: number;
  projectileSpeed?: number;
}

export interface BossAttackSpec {
  id: string;
  name: string;
  telegraphSec: number;
  cooldownSec: number;
  damage: number;
  description: string;
}

export interface BossDef {
  id: BossId;
  name: string;
  title: string;
  spriteId: BossId;
  /** First scheduled spawn time in minutes (10, 20, 30). */
  spawnMinute: number;
  baseHp: number;
  baseXp: number;
  speed: number;
  contactDamage: number;
  radius: number;
  accentColor: string;
  attacks: readonly BossAttackSpec[];
}
