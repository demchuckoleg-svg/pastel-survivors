import { PALETTE } from './palette';
import type {
  AbilityDef,
  AbilityId,
  AbilityStats,
  FlavorTag,
  GlobalStatKey,
} from './types';

// ============================================================================
// CAKE STACK — LAYERED DAMAGE SCALING
// ============================================================================
//
// Every player hit is assembled from independent layers. Bonuses ADD inside a
// layer and layers MULTIPLY each other, so spreading a build across systems
// (levels, flavors, fusions, boss kills, momentum, crits, debuffs) compounds
// into arbitrarily large late-game numbers while each individual pick stays
// readable:
//
//   hit = (Recipe + Sugar × sugarRatio)      // 1. base: ability level damage + flat Sugar
//       × (1 + Σ Sweetness%)                  // 2. generic additive "% All Damage" pool
//       × (1 + max Flavor%[ability flavors])  // 3. strongest matching additive flavor pool
//       × Π Cake Tiers                        // 4. fusions × Golden Spoons × Overcharge
//       × Sweet Streak                        // 5. short-lived kill-streak momentum
//       × crit tier                           // 6. crit / Double-Dip / Triple-Dip
//       × (1 + Melt%[enemy])                  // 7. enemy-side debuff amplification
//       × situational (boss role mult, range falloff, shatter, …)
//
// Layers 1, 3 and Overcharge are baked into per-cast ability stats by the
// AbilityRunner; layers 2 and the party-wide Cake Tiers live in
// `ComputedPlayerStats.damageMult`; layers 5–7 are resolved per hit inside
// `GameSimulation.damageEnemy`.

export const FLAVOR_LIST: readonly FlavorTag[] = ['toasty', 'frosty', 'fizzy', 'fruity', 'chewy'];

export interface FlavorMeta {
  id: FlavorTag;
  name: string;
  /** Global passive modifier key feeding this flavor's additive pool. */
  statKey: GlobalStatKey;
  color: string;
  blurb: string;
}

export const FLAVORS: Record<FlavorTag, FlavorMeta> = {
  toasty: {
    id: 'toasty',
    name: 'Toasty',
    statKey: 'toastyDamage',
    color: PALETTE.coral,
    blurb: 'Marshmallow flame, baked biscuits & caramelized crunch',
  },
  frosty: {
    id: 'frosty',
    name: 'Frosty',
    statKey: 'frostyDamage',
    color: PALETTE.babyBlue,
    blurb: 'Sorbet, slushie, peppermint chill & crystal sugar',
  },
  fizzy: {
    id: 'fizzy',
    name: 'Fizzy',
    statKey: 'fizzyDamage',
    color: PALETTE.lavender,
    blurb: 'Sour-pop sparks, soda bubbles, pop rocks & sprinkles',
  },
  fruity: {
    id: 'fruity',
    name: 'Fruity',
    statKey: 'fruityDamage',
    color: PALETTE.rose,
    blurb: 'Berries, jams, citrus zest & tangy sours',
  },
  chewy: {
    id: 'chewy',
    name: 'Chewy',
    statKey: 'chewyDamage',
    color: PALETTE.peach,
    blurb: 'Mochi, taffy, fudge, licorice & jawbreaker heft',
  },
};

/** Primary Flavor tag for every class-exclusive ability (fusions inherit both parts). */
export const ABILITY_FLAVORS: Record<AbilityId, FlavorTag> = {
  // Mage — Toasty / Frosty / Fizzy core with a Chewy gumball sideline
  fireball: 'toasty',
  wind_blade: 'fizzy',
  ice_shard: 'frosty',
  frost_nova: 'frosty',
  chain_lightning: 'fizzy',
  plasma_beam: 'toasty',
  arcane_orb: 'chewy',
  shadow_bolt: 'toasty',
  earth_spike: 'chewy',
  meteor_rain: 'toasty',
  boba_volley: 'fizzy',
  sour_candy_core: 'fizzy',
  marshmallow_turret: 'toasty',
  cotton_candy_mist: 'fizzy',
  licorice_whip: 'chewy',
  rock_candy_prism: 'frosty',

  // Ranger — Frosty peppermint, Chewy gummies, Toasty popcorn, Fizzy sprinkles
  twin_pistols: 'frosty',
  homing_arrow: 'chewy',
  magic_longbow: 'frosty',
  piercing_rail_bow: 'toasty',
  shotgun_blast: 'frosty',
  explosive_crossbow: 'toasty',
  ricochet_revolver: 'chewy',
  frost_quiver: 'frosty',
  gatling_turret: 'chewy',
  rain_of_arrows: 'fizzy',
  frosting_nova: 'toasty',
  wafer_scope: 'toasty',
  jawbreaker_sling: 'chewy',
  pop_rocks_mine: 'fizzy',
  taffy_tether: 'chewy',
  cinnamon_boots: 'toasty',

  // Knight — Toasty bakery steel vs Chewy chocolate heft
  greatsword_cleave: 'chewy',
  orbiting_blades: 'toasty',
  shield_bash: 'toasty',
  shockwave_stomp: 'chewy',
  spinning_axe: 'toasty',
  chain_flail: 'chewy',
  ground_slam: 'chewy',
  holy_hammer: 'toasty',
  spear_thrust: 'toasty',
  blade_dash: 'toasty',
  sponge_cake_padding: 'toasty',
  waffle_bulwark: 'chewy',
  caramel_lance_volley: 'chewy',
  nougat_gauntlets: 'chewy',
  gingerbread_sentry: 'toasty',
  choco_bell_chime: 'chewy',

  // Alchemist — Fruity tonics, Fizzy sodas, a Frosty mint & Chewy truffles
  healing_mist: 'fruity',
  acid_flask: 'fruity',
  haste_aura: 'fizzy',
  protective_ward: 'chewy',
  venom_nova: 'fruity',
  frost_tonic: 'frosty',
  bouncing_vial: 'fizzy',
  revive_totem: 'toasty',
  gravity_potion: 'chewy',
  starlight_elixir: 'fizzy',
  caramel_beam: 'fizzy',
  sugar_glass_lens: 'frosty',
  honeycomb_drones: 'fruity',
  vanilla_censer: 'fruity',
  fizzy_soda_arc: 'fizzy',
  gelatin_dispenser: 'fruity',

  // Mochi Brawler — Chewy mochi fists & Fruity vampiric berries, Toasty sesame
  whipped_knuckles: 'chewy',
  caramel_uppercut: 'chewy',
  berry_dropkick: 'fruity',
  tapioca_stomp: 'chewy',
  dough_hook: 'chewy',
  jam_knuckle_aura: 'fruity',
  matcha_palm: 'toasty',
  red_bean_smash: 'chewy',
  sesame_flurry: 'toasty',
  syrup_counter: 'chewy',
  sprinkle_chakram: 'fizzy',
  mochi_glaze_wraps: 'chewy',
  lychee_haymaker_wave: 'fruity',
  yuzu_adrenaline: 'fruity',
  taro_seismic_line: 'fruity',
  mango_salsa_ring: 'fruity',
  // Shinobi
  sakura_kunai: 'fruity',
  slipstream_ribbon: 'fizzy',
  licorice_kusarigama: 'chewy',
  crescent_slash: 'toasty',
  smoke_bomb: 'fizzy',
  kawarimi_log: 'toasty',
  shadow_clone: 'chewy',
  silent_steps: 'frosty',
  death_mark: 'fruity',
  shadow_strike: 'frosty',
  caltrop_sprinkles: 'fizzy',
  paper_bomb: 'toasty',
  mint_wind_fan: 'frosty',
  close_call: 'fizzy',
  petal_storm: 'fruity',
  ink_snare: 'chewy',
};

// ----------------------------------------------------------------------------
// Layer 1 — Sugar (flat per-hit damage)
// ----------------------------------------------------------------------------

/** Sugar gained automatically on every level-up. */
export const SUGAR_PER_LEVEL = 1;
/** Flat Sugar granted to the killer by each elite Sugar Cube. */
export const SUGAR_CUBE_VALUE = 2;
/** Chance an elite kill awards its killer a Sugar Cube (subject to the cooldown below). */
export const SUGAR_CUBE_ELITE_DROP_CHANCE = 0.18;
/**
 * Minimum seconds between Sugar Cubes per player. Overflow pressure can flood the arena
 * with elites, so the cooldown keeps cubes a steady trickle (~+2 Sugar / 45s at most).
 */
export const SUGAR_CUBE_COOLDOWN_SEC = 45;

/** Optional hand-tuned Sugar Ratios (otherwise derived from base hit size & cadence). */
const SUGAR_RATIO_OVERRIDES: Partial<Record<AbilityId, number>> = {
  // 10-jump chain zaps would otherwise double-dip Sugar on every bounce.
  chain_lightning: 0.55,
  // Persistent damage-over-time ticks.
  healing_mist: 0.35,
  acid_flask: 0.45,
  gravity_potion: 0.45,
  // Shinobi ground DoTs (ribbon trail, caltrop patches, smoke cloud).
  slipstream_ribbon: 0.35,
  caltrop_sprinkles: 0.35,
  smoke_bomb: 0.35,
};

/**
 * How much of the player's Sugar an ability adds to each hit.
 * Heavy, slow single hits scale up to ~200% of Sugar; rapid multi-hit weapons
 * land around 35–55% so fire rate doesn't multiply flat Sugar out of control.
 */
export function getSugarRatio(def: AbilityDef): number {
  if (def.behavior === 'passive') return 0;
  const override = SUGAR_RATIO_OVERRIDES[def.id];
  if (override !== undefined) return override;
  const hitSize = def.baseStats.damage / 22;
  const cadence = Math.sqrt(Math.max(0.2, def.baseStats.cooldown) / 1.4);
  const raw = hitSize * cadence;
  return Math.round(Math.min(2.0, Math.max(0.3, raw)) * 20) / 20;
}

// ----------------------------------------------------------------------------
// Layer 4 — Cake Tiers (multiplicative milestones)
// ----------------------------------------------------------------------------

/** Each active Fusion adds a tier to the cake (party member-specific). */
export const FUSION_TIER_MULT = 1.3;
/** Each defeated boss grants the whole party a permanent Golden Spoon. */
export const GOLDEN_SPOON_MULT = 1.12;
/** Each Overcharge level on a maxed ability / fusion multiplies that weapon only. */
export const OVERCHARGE_MULT = 1.06;

export function getFusionTierMult(fusions: number): number {
  return Math.pow(FUSION_TIER_MULT, Math.max(0, fusions));
}

export function getGoldenSpoonMult(spoons: number): number {
  return Math.pow(GOLDEN_SPOON_MULT, Math.max(0, spoons));
}

export function getOverchargeMult(overcharge: number): number {
  return Math.pow(OVERCHARGE_MULT, Math.max(0, overcharge));
}

// ----------------------------------------------------------------------------
// Layer 5 — Sweet Streak (kill-streak momentum)
// ----------------------------------------------------------------------------

/** Rolling kill window (seconds) approximated by an exponential decay. */
export const SWEET_STREAK_WINDOW_SEC = 4;
export const SWEET_STREAK_KILLS_PER_STEP = 10;
export const SWEET_STREAK_STEP_BONUS = 0.01;
export const SWEET_STREAK_MAX_BONUS = 0.6;

/** Streak bonus fraction (`0..0.6`) for a rolling recent-kill count. */
export function getSweetStreakBonus(recentKills: number): number {
  const steps = Math.floor(Math.max(0, recentKills) / SWEET_STREAK_KILLS_PER_STEP);
  return Math.min(SWEET_STREAK_MAX_BONUS, steps * SWEET_STREAK_STEP_BONUS);
}

// ----------------------------------------------------------------------------
// Layer 6 — Crit tiers (Double-Dip / Triple-Dip)
// ----------------------------------------------------------------------------

/** Crit chance is uncapped up to 300% (guaranteed Triple-Dip). */
export const MAX_CRIT_CHANCE = 3.0;
export const MAX_CRIT_TIER = 3;

/**
 * Converts a (possibly >100%) crit chance into a crit tier:
 * 0 = normal, 1 = crit, 2 = Double-Dip (crit²), 3 = Triple-Dip (crit³).
 */
export function rollCritTier(critChance: number, roll: number): number {
  const c = Math.max(0, Math.min(MAX_CRIT_CHANCE, critChance));
  const guaranteed = Math.floor(c);
  const tier = guaranteed + (roll < c - guaranteed ? 1 : 0);
  return Math.min(MAX_CRIT_TIER, tier);
}

// ----------------------------------------------------------------------------
// Layer 7 — Melt (enemy-side debuff amplification, shared by the whole party)
// ----------------------------------------------------------------------------

/** Max Melt contributed by armor-shred effects (Acid Glaze, Caustic branches…). */
export const MELT_SHRED_CAP = 0.6;
/** Melt per distinct status effect (chill/slow, freeze, burn, stun). */
export const MELT_PER_STATUS = 0.05;
/** Melt per distinct status while any living party member holds Caramelized Hourglass. */
export const MELT_PER_STATUS_HOURGLASS = 0.15;
export const MELT_TOTAL_CAP = 1.2;

export interface MeltableEnemy {
  armorShredTimer: number;
  armorShredBonus: number;
  slowTimer: number;
  chilled: boolean;
  freezeTimer: number;
  burnTimer: number;
  stunTimer: number;
}

export function countMeltStatuses(enemy: MeltableEnemy): number {
  let n = 0;
  if (enemy.slowTimer > 0 || enemy.chilled) n++;
  if (enemy.freezeTimer > 0) n++;
  if (enemy.burnTimer > 0) n++;
  if (enemy.stunTimer > 0) n++;
  return n;
}

/** Total Melt fraction (`0..1.2`) applied to ALL party damage against `enemy`. */
export function computeMelt(enemy: MeltableEnemy, partyHasHourglass: boolean): number {
  const shred =
    enemy.armorShredTimer > 0 ? Math.min(MELT_SHRED_CAP, Math.max(0, enemy.armorShredBonus)) : 0;
  const perStatus = partyHasHourglass ? MELT_PER_STATUS_HOURGLASS : MELT_PER_STATUS;
  return Math.min(MELT_TOTAL_CAP, shred + countMeltStatuses(enemy) * perStatus);
}

// ----------------------------------------------------------------------------
// Per-cast ability stat assembly (layers 1, 3 and Overcharge)
// ----------------------------------------------------------------------------

export type FlavorPools = Record<FlavorTag, number>;

export function createEmptyFlavorPools(): FlavorPools {
  return { toasty: 0, frosty: 0, fizzy: 0, fruity: 0, chewy: 0 };
}

/**
 * Flavor multiplier for a weapon carrying `flavors`. Mixed-flavor fusions use the STRONGEST
 * matching pool (never the sum), so they can't double-dip two pools, while a mono-flavor
 * build keeps its full bonus on any fusion that shares its flavor.
 */
export function getFlavorMult(pools: FlavorPools, flavors: readonly FlavorTag[]): number {
  let bonus = 0;
  for (let i = 0; i < flavors.length; i++) {
    bonus = Math.max(bonus, pools[flavors[i]] ?? 0);
  }
  return 1 + bonus;
}

/** Flavors carried by a fusion (union of both component abilities). */
export function getFusionFlavors(requires: readonly [AbilityId, AbilityId]): FlavorTag[] {
  const a = ABILITY_FLAVORS[requires[0]];
  const b = ABILITY_FLAVORS[requires[1]];
  return a === b ? [a] : [a, b];
}

/**
 * Hand-tuned Sugar Ratios for specific fusion branches (keyed by branch id). A swarm branch
 * that inherits a slow sniper's ~200% ratio but sweeps pierce-all beams across the screen
 * would otherwise turn every level's Sugar into screen-wide flat damage.
 */
const FUSION_BRANCH_SUGAR_RATIO_OVERRIDES: Partial<Record<string, number>> = {
  starlight_railgun_a: 1.1,
  frosted_sniper_burst_a: 1.0,
};

/** Sugar ratio of a fusion: the heavier of its two component recipes (or a branch override). */
export function getFusionSugarRatio(partA: AbilityDef, partB: AbilityDef, branchId?: string): number {
  const override = branchId !== undefined ? FUSION_BRANCH_SUGAR_RATIO_OVERRIDES[branchId] : undefined;
  if (override !== undefined) return override;
  return Math.max(getSugarRatio(partA), getSugarRatio(partB), 0.5);
}

/**
 * Returns a copy of `stats` with Recipe + Sugar, Flavor % and Overcharge folded into
 * the per-hit `damage` value. Everything else (cooldown, area, count…) is untouched.
 */
export function bakeCakeStackIntoStats(
  stats: AbilityStats,
  sugar: number,
  sugarRatio: number,
  flavorMult: number,
  overcharge: number
): AbilityStats {
  const recipe = stats.damage + Math.max(0, sugar) * sugarRatio;
  return {
    ...stats,
    damage: recipe * flavorMult * getOverchargeMult(overcharge),
    recipeDamage: stats.recipeDamage ?? stats.damage,
  };
}

/** Human-readable fusion flavor list for UI copy. */
export function formatFlavorList(flavors: readonly FlavorTag[]): string {
  return flavors.map((f) => FLAVORS[f].name).join(' + ');
}

/** Convenience type guard used by UI breakdown panels. */
export function isFlavorStatKey(key: GlobalStatKey): boolean {
  return (
    key === 'toastyDamage' ||
    key === 'frostyDamage' ||
    key === 'fizzyDamage' ||
    key === 'fruityDamage' ||
    key === 'chewyDamage'
  );
}

