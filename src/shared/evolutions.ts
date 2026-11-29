import { PALETTE } from './data/palette';
import type {
  AbilityId,
  ClassId,
  CombatSourceId,
  EvolutionBranchDef,
  EvolutionBranchId,
  EvolutionBranchKey,
  EvolutionBranchRole,
  GlobalPassive,
  ProjectileSpriteId,
  SynergyBehaviorSpec,
  SynergyDef,
  SynergyId,
} from './data/types';

interface BranchSeed {
  role: EvolutionBranchRole;
  name: string;
  shortTag: string;
  color: string;
  projectileSprite?: ProjectileSpriteId;
  description: string;
  evolvedSpec: SynergyBehaviorSpec;
  bonusPassive: GlobalPassive;
}

interface SynergySeed {
  id: SynergyId;
  classId: ClassId | 'any';
  name: string;
  projectileSprite?: ProjectileSpriteId;
  color: string;
  requires: readonly [AbilityId, AbilityId];
  description: string;
  branchA: BranchSeed;
  branchB: BranchSeed;
}

function buildSynergy(seed: SynergySeed): SynergyDef {
  const branchA: EvolutionBranchDef = {
    id: `${seed.id}_a`,
    synergyId: seed.id,
    branch: 'A',
    role: seed.branchA.role,
    name: seed.branchA.name,
    shortTitle: seed.branchA.name,
    shortTag: seed.branchA.shortTag,
    color: seed.branchA.color,
    projectileSprite: seed.branchA.projectileSprite ?? seed.projectileSprite,
    description: seed.branchA.description,
    evolvedSpec: seed.branchA.evolvedSpec,
    bonusPassive: seed.branchA.bonusPassive,
  };

  const branchB: EvolutionBranchDef = {
    id: `${seed.id}_b`,
    synergyId: seed.id,
    branch: 'B',
    role: seed.branchB.role,
    name: seed.branchB.name,
    shortTitle: seed.branchB.name,
    shortTag: seed.branchB.shortTag,
    color: seed.branchB.color,
    projectileSprite: seed.branchB.projectileSprite ?? seed.projectileSprite,
    description: seed.branchB.description,
    evolvedSpec: seed.branchB.evolvedSpec,
    bonusPassive: seed.branchB.bonusPassive,
  };

  return {
    id: seed.id,
    classId: seed.classId,
    name: seed.name,
    iconId: seed.id,
    projectileSprite: seed.projectileSprite,
    color: seed.color,
    requires: seed.requires,
    description: seed.description,
    evolvedSpec: branchA.evolvedSpec,
    bonusPassive: branchA.bonusPassive,
    branches: [branchA, branchB],
  };
}

/**
 * All 20 Evolved Synergies (5 per class), each offering 2 tactical branching forks:
 * - Branch A (`SWARM`): wide AoE, ricochet/chain, slow/knockback, or lingering puddles for wave clear.
 * - Branch B (`BOSS` or `TEAM`): focused pierce/ramp damage, armor shred, or squad utility for bosses.
 */
export const SYNERGIES: Record<SynergyId, SynergyDef> = {
  // ==========================================================================
  // MAGE SYNERGIES (5)
  // ==========================================================================
  firestorm: buildSynergy({
    id: 'firestorm',
    classId: 'mage',
    name: 'Caramel Cyclone',
    projectileSprite: 'fireball',
    color: PALETTE.coral,
    requires: ['fireball', 'wind_blade'],
    description: 'Blazing flame cyclones forged from Sugar Bolt and Cotton Candy Gust.',
    branchA: {
      role: 'SWARM',
      name: 'Toffee Twister',
      shortTag: 'SWARM · VORTEX',
      color: PALETTE.coral,
      description: '5 wide flame cyclones pull hordes inward and burst in scorching blasts.',
      evolvedSpec: {
        behavior: 'boomerang',
        summary: '5 wide spiraling flame cyclones with strong vortex pull and explosive embers.',
        specialMechanics: ['pull_vortex', 'burn_dot', 'explosive_finish'],
        stats: {
          damage: 74,
          cooldown: 1.18,
          count: 5,
          area: 78,
          pierce: 999,
          duration: 2.7,
          speed: 280,
          knockback: 55,
        },
      },
      bonusPassive: {
        id: 'synergy_firestorm_a',
        label: '+15% All Area, +10% All Damage',
        modifiers: { areaMult: 0.15, damageMult: 0.1 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Crème Brûlée Lance',
      shortTag: 'BOSS · SHRED',
      color: PALETTE.peachDark,
      description: '3 toasted caramel cyclones melt frosting (+30% vuln) with high sizzle DPS.',
      evolvedSpec: {
        behavior: 'boomerang',
        summary: 'Focused high-speed solar cyclones that shred boss armor and inflict heavy burn.',
        specialMechanics: ['armor_shred_30', 'heavy_burn_dot', 'crit_surge'],
        stats: {
          damage: 112,
          cooldown: 1.05,
          count: 3,
          area: 54,
          pierce: 999,
          duration: 2.4,
          speed: 350,
          knockback: 35,
        },
      },
      bonusPassive: {
        id: 'synergy_firestorm_b',
        label: '+18% All Damage, +8% Crit Chance',
        modifiers: { damageMult: 0.18, critChance: 0.08 },
      },
    },
  }),

  absolute_zero: buildSynergy({
    id: 'absolute_zero',
    classId: 'mage',
    name: 'Absolute Gelato',
    projectileSprite: 'ice',
    color: PALETTE.babyBlue,
    requires: ['ice_shard', 'frost_nova'],
    description: 'Shattering glacial rings and freezing lances from Sorbet Shard + Sorbet Nova.',
    branchA: {
      role: 'SWARM',
      name: 'Snow Cone Shatter',
      shortTag: 'SWARM · FREEZE',
      color: PALETTE.babyBlue,
      description: 'Huge frost nova freezes packs and fires 12 piercing radial ice lances.',
      evolvedSpec: {
        behavior: 'nova',
        summary: 'Expansive glacial nova that freezes crowds and releases 12 shattering ice lances.',
        specialMechanics: ['freeze_slow', 'radial_ice_lances', 'shatter_bonus'],
        stats: {
          damage: 74,
          cooldown: 1.82,
          count: 12,
          area: 195,
          pierce: 999,
          duration: 0.95,
          speed: 440,
          knockback: 125,
        },
      },
      bonusPassive: {
        id: 'synergy_absolute_zero_a',
        label: '+18% All Area, -8% All Cooldowns',
        modifiers: { areaMult: 0.18, cooldownReduction: 0.08 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Popsicle Piercer',
      shortTag: 'BOSS · SHATTER',
      color: PALETTE.periwinkle,
      description: 'Concentrated volley of 6 high-crit glacial spears that shred chilled bosses.',
      evolvedSpec: {
        behavior: 'nova',
        summary: 'Focused glacial pulse + 6 aimed high-velocity boss-shattering frost spears.',
        specialMechanics: ['focused_ice_spears', 'armor_shred_25', 'shatter_bonus'],
        stats: {
          damage: 118,
          cooldown: 1.55,
          count: 6,
          area: 135,
          pierce: 999,
          duration: 0.85,
          speed: 560,
          knockback: 75,
        },
      },
      bonusPassive: {
        id: 'synergy_absolute_zero_b',
        label: '-12% All Cooldowns, +10% Crit Chance',
        modifiers: { cooldownReduction: 0.12, critChance: 0.1 },
      },
    },
  }),

  tempest_lance: buildSynergy({
    id: 'tempest_lance',
    classId: 'mage',
    name: 'Pop Rocks Tempest',
    projectileSprite: 'lightning',
    color: PALETTE.butter,
    requires: ['chain_lightning', 'plasma_beam'],
    description: 'High-voltage piercing lightning lasers from Pop Rocks Zap + Taffy Ray.',
    branchA: {
      role: 'SWARM',
      name: 'Fizz Storm Array',
      shortTag: 'SWARM · CHAIN',
      color: PALETTE.butter,
      description: 'Dual wide sugar-laser beams discharge 6 sour-pop arcs per toasted foe.',
      evolvedSpec: {
        behavior: 'beam',
        summary: 'Dual wide lightning beams that chain 6 bolts to surrounding crowds.',
        specialMechanics: ['chain_arc_on_hit', 'screen_wide_beam', 'wide_chain_6'],
        stats: {
          damage: 86,
          cooldown: 1.62,
          count: 2,
          area: 52,
          pierce: 999,
          duration: 0.75,
          speed: 0,
          knockback: 75,
        },
      },
      bonusPassive: {
        id: 'synergy_tempest_lance_a',
        label: '+14% All Area, +10% Crit Chance',
        modifiers: { areaMult: 0.14, critChance: 0.1 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Sugar Rush Rail',
      shortTag: 'BOSS · CRIT BEAM',
      color: PALETTE.lavender,
      description: 'Hyper-focused twin lightning lance with +25% crit chance and armor shred.',
      evolvedSpec: {
        behavior: 'beam',
        summary: 'Concentrated high-voltage rail beam with boosted crit scaling and shred.',
        specialMechanics: ['focused_boss_beam', 'armor_shred_25', 'crit_surge'],
        stats: {
          damage: 132,
          cooldown: 1.48,
          count: 1,
          area: 34,
          pierce: 999,
          duration: 0.8,
          speed: 0,
          knockback: 50,
        },
      },
      bonusPassive: {
        id: 'synergy_tempest_lance_b',
        label: '+15% Crit Chance, +14% All Damage',
        modifiers: { critChance: 0.15, damageMult: 0.14 },
      },
    },
  }),

  eclipse_singularity: buildSynergy({
    id: 'eclipse_singularity',
    classId: 'mage',
    name: 'Chocolate Eclipse',
    projectileSprite: 'shadow',
    color: PALETTE.lavenderDark,
    requires: ['arcane_orb', 'shadow_bolt'],
    description: 'Orbiting dark-cocoa gumballs firing seeking truffles from Gumball Orb + Dark Cocoa Bolt.',
    branchA: {
      role: 'SWARM',
      name: 'Glazed Donut Halo',
      shortTag: 'SWARM · ORBIT',
      color: PALETTE.lavenderDark,
      description: '7 wide orbiting singularities drag packs inward and fire seeking bolts.',
      evolvedSpec: {
        behavior: 'orbit',
        summary: '7 perpetual chewy gumball orbs with wide sugar-pull drag and seeking cocoa truffles.',
        specialMechanics: ['perpetual_orbit', 'emit_homing_bolts', 'gravity_drag'],
        stats: {
          damage: 54,
          cooldown: 2.35,
          count: 7,
          area: 34,
          pierce: 999,
          duration: 3.3,
          speed: 270,
          knockback: 90,
        },
      },
      bonusPassive: {
        id: 'synergy_eclipse_singularity_a',
        label: '-10% All Cooldowns, +25% Pickup Radius',
        modifiers: { cooldownReduction: 0.1, pickupRadiusMult: 0.25 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Dark Truffle Barrage',
      shortTag: 'BOSS · HOMING',
      color: PALETTE.rose,
      description: '4 dense gumballs rapidly fire glaze-shredding cocoa truffles at bosses.',
      evolvedSpec: {
        behavior: 'orbit',
        summary: '4 compact chewy cores that rapidly unleash high-damage homing cocoa bolts.',
        specialMechanics: ['rapid_boss_bolts', 'armor_shred_25', 'perpetual_orbit'],
        stats: {
          damage: 78,
          cooldown: 2.1,
          count: 4,
          area: 26,
          pierce: 999,
          duration: 3.2,
          speed: 310,
          knockback: 55,
        },
      },
      bonusPassive: {
        id: 'synergy_eclipse_singularity_b',
        label: '+16% All Damage, -10% All Cooldowns',
        modifiers: { damageMult: 0.16, cooldownReduction: 0.1 },
      },
    },
  }),

  cataclysm: buildSynergy({
    id: 'cataclysm',
    classId: 'mage',
    name: 'Molten Lava Cake',
    projectileSprite: 'fireball',
    color: PALETTE.peachDark,
    requires: ['earth_spike', 'meteor_rain'],
    description: 'Colossal meteors and earth-spike shockwaves from Rock Candy Spike + Caramel Meteor.',
    branchA: {
      role: 'SWARM',
      name: 'Rocky Road Deluge',
      shortTag: 'SWARM · METEORS',
      color: PALETTE.peachDark,
      description: '7 wide meteors shatter into radial earth spikes and heavy knockback.',
      evolvedSpec: {
        behavior: 'rain',
        summary: 'Calls down 7 wide meteors that erupt into radial earth-spike shockwaves.',
        specialMechanics: ['radial_earth_spikes', 'heavy_screen_shake', 'seismic_knockback'],
        stats: {
          damage: 108,
          cooldown: 2.2,
          count: 7,
          area: 118,
          pierce: 999,
          duration: 0.85,
          speed: 0,
          knockback: 200,
        },
      },
      bonusPassive: {
        id: 'synergy_cataclysm_a',
        label: '+20% All Area, +25 Max HP',
        modifiers: { areaMult: 0.2, maxHpFlat: 25 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Hot Fudge Faultline',
      shortTag: 'BOSS · CRATER',
      color: PALETTE.coralDark,
      description: '4 concentrated boss-locking meteors leave scorching magma craters.',
      evolvedSpec: {
        behavior: 'rain',
        summary: 'Drops 4 focused meteors directly on elites/bosses, leaving high-DPS magma pools.',
        specialMechanics: ['boss_lock_meteor', 'magma_puddle', 'armor_shred_25'],
        stats: {
          damage: 156,
          cooldown: 1.95,
          count: 4,
          area: 92,
          pierce: 999,
          duration: 0.85,
          speed: 0,
          knockback: 140,
        },
      },
      bonusPassive: {
        id: 'synergy_cataclysm_b',
        label: '+18% All Damage, +25 Max HP',
        modifiers: { damageMult: 0.18, maxHpFlat: 25 },
      },
    },
  }),

  // ==========================================================================
  // RANGER SYNERGIES (5)
  // ==========================================================================
  smart_bullets: buildSynergy({
    id: 'smart_bullets',
    classId: 'ranger',
    name: 'Smart Jellybeans',
    projectileSprite: 'bullet',
    color: PALETTE.mint,
    requires: ['twin_pistols', 'homing_arrow'],
    description: 'Curving auto-lock rounds forged from Jellybean Pistols + Gummy Seeker.',
    branchA: {
      role: 'SWARM',
      name: 'Gummy Swarm Volley',
      shortTag: 'SWARM · SEEKERS',
      color: PALETTE.mint,
      description: '8 rapid-fire homing rounds pierce and retarget across entire waves.',
      evolvedSpec: {
        behavior: 'homing',
        summary: 'Streams 8 agile smart rounds that retarget after every pierce.',
        specialMechanics: ['rapid_homing', 'retarget_on_pierce', 'wide_spread'],
        stats: {
          damage: 38,
          cooldown: 0.48,
          count: 8,
          area: 17,
          pierce: 4,
          duration: 2.3,
          speed: 520,
          knockback: 50,
        },
      },
      bonusPassive: {
        id: 'synergy_smart_bullets_a',
        label: '-10% All Cooldowns, +12% Move Speed',
        modifiers: { cooldownReduction: 0.1, moveSpeedMult: 0.12 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Hard Candy Hunters',
      shortTag: 'BOSS · CRIT LOCK',
      color: PALETTE.butter,
      description: '4 high-caliber rounds lock onto bosses with +25% crit and armor shred.',
      evolvedSpec: {
        behavior: 'homing',
        summary: '4 heavy boss-seeking smart rounds with elevated crit chance and shred.',
        specialMechanics: ['boss_priority_lock', 'armor_shred_20', 'crit_precision'],
        stats: {
          damage: 64,
          cooldown: 0.46,
          count: 4,
          area: 18,
          pierce: 2,
          duration: 2.1,
          speed: 600,
          knockback: 35,
        },
      },
      bonusPassive: {
        id: 'synergy_smart_bullets_b',
        label: '+12% Crit Chance, +12% All Damage',
        modifiers: { critChance: 0.12, damageMult: 0.12 },
      },
    },
  }),

  starlight_railgun: buildSynergy({
    id: 'starlight_railgun',
    classId: 'ranger',
    name: 'Rainbow Rock Railgun',
    projectileSprite: 'arrow',
    color: PALETTE.periwinkle,
    requires: ['magic_longbow', 'piercing_rail_bow'],
    description: 'Screen-wide starlight rail beams from Candy Cane Longbow + Pocky Rail-Bow.',
    branchA: {
      role: 'SWARM',
      name: 'Sprinkle Constellation',
      shortTag: 'SWARM · FAN BEAM',
      color: PALETTE.periwinkle,
      description: '4 wide fanned starlight beams sweep whole corridors with afterglow.',
      evolvedSpec: {
        behavior: 'beam',
        summary: 'Discharges 4 wide starlight rail beams in a sweeping fan with afterglow.',
        specialMechanics: ['screen_wide_beam', 'wide_fan_4', 'starlight_afterglow'],
        stats: {
          damage: 112,
          cooldown: 1.52,
          count: 4,
          area: 42,
          pierce: 999,
          duration: 0.48,
          speed: 0,
          knockback: 155,
        },
      },
      bonusPassive: {
        id: 'synergy_starlight_railgun_a',
        label: '+15% All Area, +12% Crit Chance',
        modifiers: { areaMult: 0.15, critChance: 0.12 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Supernova Sugar Shot',
      shortTag: 'BOSS · MEGA CRIT',
      color: PALETTE.butter,
      description: 'Twin converged beams with +35% crit chance, +0.6x crit mult, and shred.',
      evolvedSpec: {
        behavior: 'beam',
        summary: 'Converged high-impact starlight lance engineered to melt boss HP bars.',
        specialMechanics: ['converged_boss_beam', 'bonus_crit_mult', 'armor_shred_30'],
        stats: {
          damage: 168,
          cooldown: 1.42,
          count: 2,
          area: 30,
          pierce: 999,
          duration: 0.45,
          speed: 0,
          knockback: 120,
        },
      },
      bonusPassive: {
        id: 'synergy_starlight_railgun_b',
        label: '+18% Crit Chance, +0.4x Crit Mult',
        modifiers: { critChance: 0.18, critMultiplier: 0.4 },
      },
    },
  }),

  cluster_cannon: buildSynergy({
    id: 'cluster_cannon',
    classId: 'ranger',
    name: 'Popcorn Cannon',
    projectileSprite: 'fireball',
    color: PALETTE.coral,
    requires: ['shotgun_blast', 'explosive_crossbow'],
    description: 'Explosive shrapnel shells forged from Peppermint Volley + Popcorn Crossbow.',
    branchA: {
      role: 'SWARM',
      name: 'Kettle Corn Broadside',
      shortTag: 'SWARM · BLAST',
      color: PALETTE.coral,
      description: '9 wide explosive shells scatter piercing shrapnel and heavy knockback.',
      evolvedSpec: {
        behavior: 'projectile',
        summary: '9 wide coral blast shells that detonate into piercing shrapnel bursts.',
        specialMechanics: ['explosive_cone', 'cluster_shrapnel', 'heavy_knockback'],
        stats: {
          damage: 58,
          cooldown: 1.28,
          count: 9,
          area: 74,
          pierce: 2,
          duration: 1.15,
          speed: 440,
          knockback: 185,
        },
      },
      bonusPassive: {
        id: 'synergy_cluster_cannon_a',
        label: '+16% All Area, +12% All Damage',
        modifiers: { areaMult: 0.16, damageMult: 0.12 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Peanut Brittle Slug',
      shortTag: 'BOSS · BREACH',
      color: PALETTE.roseDark,
      description: '4 tight armor-piercing demolition slugs shred boss armor and scorch.',
      evolvedSpec: {
        behavior: 'projectile',
        summary: '4 tight high-damage breach shells with armor shred and lingering burn.',
        specialMechanics: ['tight_breach_cone', 'armor_shred_30', 'burn_dot'],
        stats: {
          damage: 102,
          cooldown: 1.15,
          count: 4,
          area: 58,
          pierce: 4,
          duration: 1.1,
          speed: 520,
          knockback: 130,
        },
      },
      bonusPassive: {
        id: 'synergy_cluster_cannon_b',
        label: '+20% All Damage, +1 Pierce',
        modifiers: { damageMult: 0.2, pierceBonus: 1 },
      },
    },
  }),

  glacial_ricochet: buildSynergy({
    id: 'glacial_ricochet',
    classId: 'ranger',
    name: 'Slushie Ricochet',
    projectileSprite: 'ice',
    color: PALETTE.babyBlue,
    requires: ['ricochet_revolver', 'frost_quiver'],
    description: 'Chilling bouncing frost slugs from Jawbreaker Revolver + Slushie Quiver.',
    branchA: {
      role: 'SWARM',
      name: 'Gumball Pinball',
      shortTag: 'SWARM · BOUNCE',
      color: PALETTE.babyBlue,
      description: '6 slugs ricochet 10 times, chilling crowds and shedding ice splinters.',
      evolvedSpec: {
        behavior: 'ricochet',
        summary: '6 hyper-bouncing frost slugs that splinter on every bounce across packs.',
        specialMechanics: ['freeze_slow', 'splinter_on_bounce', 'high_ricochet'],
        stats: {
          damage: 50,
          cooldown: 0.95,
          count: 6,
          area: 22,
          pierce: 10,
          duration: 2.9,
          speed: 500,
          knockback: 65,
        },
      },
      bonusPassive: {
        id: 'synergy_glacial_ricochet_a',
        label: '+12% Move Speed, +1 Pierce to All',
        modifiers: { moveSpeedMult: 0.12, pierceBonus: 1 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Ice Pop Magnum',
      shortTag: 'BOSS · SHATTER',
      color: PALETTE.periwinkle,
      description: '4 heavy cryo-magnum rounds shatter chilled targets with +20% crit.',
      evolvedSpec: {
        behavior: 'ricochet',
        summary: '4 high-velocity cryo slugs with shatter bonus and boss armor shred.',
        specialMechanics: ['freeze_slow', 'shatter_bonus', 'armor_shred_20'],
        stats: {
          damage: 84,
          cooldown: 0.88,
          count: 4,
          area: 20,
          pierce: 5,
          duration: 2.5,
          speed: 580,
          knockback: 55,
        },
      },
      bonusPassive: {
        id: 'synergy_glacial_ricochet_b',
        label: '+14% Crit Chance, +14% All Damage',
        modifiers: { critChance: 0.14, damageMult: 0.14 },
      },
    },
  }),

  artillery_barrage: buildSynergy({
    id: 'artillery_barrage',
    classId: 'ranger',
    name: 'Gumdrop Barrage',
    projectileSprite: 'arrow',
    color: PALETTE.sage,
    requires: ['gatling_turret', 'rain_of_arrows'],
    description: 'Fortified auto-turrets calling arrow volleys from Gumdrop Turret + Sprinkle Shower.',
    branchA: {
      role: 'SWARM',
      name: 'Sprinkle Battery',
      shortTag: 'SWARM · BARRAGE',
      color: PALETTE.sage,
      description: '3 turrets rain frequent wide arrow barrages across surrounding hordes.',
      evolvedSpec: {
        behavior: 'turret',
        summary: '3 artillery turrets that call down frequent wide overhead arrow volleys.',
        specialMechanics: ['turret_calls_arrow_rain', 'rapid_turret_fire', 'extended_range'],
        stats: {
          damage: 46,
          cooldown: 3.6,
          count: 3,
          area: 280,
          pierce: 4,
          duration: 9.0,
          speed: 520,
          knockback: 55,
        },
      },
      bonusPassive: {
        id: 'synergy_artillery_barrage_a',
        label: '+20% XP Gain, +14% All Area',
        modifiers: { xpGainMult: 0.2, areaMult: 0.14 },
      },
    },
    branchB: {
      role: 'TEAM',
      name: 'Candy Beacon Turret',
      shortTag: 'TEAM · OVERWATCH',
      color: PALETTE.butter,
      description: '2 heavy rail-turrets shred boss armor and grant nearby allies +12% haste.',
      evolvedSpec: {
        behavior: 'turret',
        summary: '2 high-caliber support turrets that shred armor and haste nearby teammates.',
        specialMechanics: ['armor_shred_turret', 'ally_haste_beacon', 'rapid_turret_fire'],
        stats: {
          damage: 68,
          cooldown: 3.4,
          count: 2,
          area: 310,
          pierce: 5,
          duration: 9.5,
          speed: 620,
          knockback: 40,
        },
      },
      bonusPassive: {
        id: 'synergy_artillery_barrage_b',
        label: '+15% All Damage, -10% All Cooldowns',
        modifiers: { damageMult: 0.15, cooldownReduction: 0.1 },
      },
    },
  }),

  // ==========================================================================
  // KNIGHT SYNERGIES (5)
  // ==========================================================================
  whirlwind_tempest: buildSynergy({
    id: 'whirlwind_tempest',
    classId: 'knight',
    name: 'Churro Whirlwind',
    color: PALETTE.peach,
    requires: ['greatsword_cleave', 'orbiting_blades'],
    description: '360° blade cyclone and orbiting greatswords from Baguette Cleave + Orbiting Churros.',
    branchA: {
      role: 'SWARM',
      name: 'Cinnamon Cyclone',
      shortTag: 'SWARM · 360°',
      color: PALETTE.peach,
      description: '7 giant orbiting greatswords pulse wide 360° cleave waves.',
      evolvedSpec: {
        behavior: 'orbit',
        summary: '7 giant greatswords in a wide 360° cyclone pulsing frequent cleave rings.',
        specialMechanics: ['360_cleave_pulse', 'perpetual_orbit', 'high_knockback'],
        stats: {
          damage: 64,
          cooldown: 1.65,
          count: 7,
          area: 125,
          pierce: 999,
          duration: 2.9,
          speed: 330,
          knockback: 165,
        },
      },
      bonusPassive: {
        id: 'synergy_whirlwind_tempest_a',
        label: '+16% All Area, +10% Move Speed',
        modifiers: { areaMult: 0.16, moveSpeedMult: 0.1 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Crunch Orbit',
      shortTag: 'BOSS · SHRED',
      color: PALETTE.coralDark,
      description: '4 ultra-fast heavy blades carve close-range bosses with armor shred.',
      evolvedSpec: {
        behavior: 'orbit',
        summary: '4 high-RPM heavy greatswords that shred boss armor and deal heavy crit damage.',
        specialMechanics: ['fast_boss_orbit', 'armor_shred_25', '360_cleave_pulse'],
        stats: {
          damage: 98,
          cooldown: 1.5,
          count: 4,
          area: 92,
          pierce: 999,
          duration: 2.8,
          speed: 440,
          knockback: 100,
        },
      },
      bonusPassive: {
        id: 'synergy_whirlwind_tempest_b',
        label: '+18% All Damage, +10% Crit Chance',
        modifiers: { damageMult: 0.18, critChance: 0.1 },
      },
    },
  }),

  bastion_quake: buildSynergy({
    id: 'bastion_quake',
    classId: 'knight',
    name: 'Pudding Quake',
    color: PALETTE.babyBlue,
    requires: ['shield_bash', 'shockwave_stomp'],
    description: 'Seismic shield shockwaves forged from Wafer Aegis + Pudding Stomp.',
    branchA: {
      role: 'SWARM',
      name: 'Flan Tremor',
      shortTag: 'SWARM · STUN',
      color: PALETTE.babyBlue,
      description: 'Double seismic shockwaves hurl packs back, micro-stun, and taunt foes.',
      evolvedSpec: {
        behavior: 'nova',
        summary: 'Massive double-ringed bastion quake with extreme knockback and crowd stun.',
        specialMechanics: ['double_shockwave_ring', 'massive_knockback', 'micro_stun'],
        stats: {
          damage: 86,
          cooldown: 1.72,
          count: 2,
          area: 192,
          pierce: 999,
          duration: 0.65,
          speed: 0,
          knockback: 330,
        },
      },
      bonusPassive: {
        id: 'synergy_bastion_quake_a',
        label: '+10% Armor, +40 Max HP',
        modifiers: { armor: 0.1, maxHpFlat: 40 },
      },
    },
    branchB: {
      role: 'TEAM',
      name: 'Wafer Rally Stomp',
      shortTag: 'TEAM · SHIELD',
      color: PALETTE.butter,
      description: 'Shockwave grants pastel shields to nearby teammates and shreds boss armor.',
      evolvedSpec: {
        behavior: 'nova',
        summary: 'Defensive quake that grants nearby allies temporary shields and shreds armor.',
        specialMechanics: ['ally_shield_pulse', 'armor_shred_25', 'micro_stun'],
        stats: {
          damage: 94,
          cooldown: 1.65,
          count: 2,
          area: 165,
          pierce: 999,
          duration: 0.65,
          speed: 0,
          knockback: 240,
        },
      },
      bonusPassive: {
        id: 'synergy_bastion_quake_b',
        label: '+12% Armor, +35 Max HP',
        modifiers: { armor: 0.12, maxHpFlat: 35 },
      },
    },
  }),

  reapers_pendulum: buildSynergy({
    id: 'reapers_pendulum',
    classId: 'knight',
    name: 'Pretzel Pendulum',
    projectileSprite: 'axe',
    color: PALETTE.coralDark,
    requires: ['spinning_axe', 'chain_flail'],
    description: 'Heavy spiraling boomerang flail-axes from Pretzel Axe + Licorice Flail.',
    branchA: {
      role: 'SWARM',
      name: 'Twisty Pretzel Ring',
      shortTag: 'SWARM · SWEEP',
      color: PALETTE.coralDark,
      description: '6 wide chained flail-axes sweep huge spiraling arcs across swarms.',
      evolvedSpec: {
        behavior: 'boomerang',
        summary: '6 wide spiraling boomerang axes tearing through swarms on both arcs.',
        specialMechanics: ['spiral_boomerang', 'bleed_bonus_crit', 'infinite_pierce'],
        stats: {
          damage: 80,
          cooldown: 1.22,
          count: 6,
          area: 48,
          pierce: 999,
          duration: 2.4,
          speed: 370,
          knockback: 140,
        },
      },
      bonusPassive: {
        id: 'synergy_reapers_pendulum_a',
        label: '+15% All Area, +10% All Damage',
        modifiers: { areaMult: 0.15, damageMult: 0.1 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Layer Cake Cleaver',
      shortTag: 'BOSS · BLEED',
      color: PALETTE.roseDark,
      description: '3 brutal boss-seeking axes deal massive crit damage and heavy bleed DoT.',
      evolvedSpec: {
        behavior: 'boomerang',
        summary: '3 high-velocity execution axes with +25% crit chance and severe bleed.',
        specialMechanics: ['boss_cleaver', 'heavy_bleed_dot', 'armor_shred_20'],
        stats: {
          damage: 126,
          cooldown: 1.12,
          count: 3,
          area: 38,
          pierce: 999,
          duration: 2.1,
          speed: 440,
          knockback: 95,
        },
      },
      bonusPassive: {
        id: 'synergy_reapers_pendulum_b',
        label: '+16% All Damage, +12% Crit Chance',
        modifiers: { damageMult: 0.16, critChance: 0.12 },
      },
    },
  }),

  divine_judgment: buildSynergy({
    id: 'divine_judgment',
    classId: 'knight',
    name: 'Divine Meringue',
    projectileSprite: 'hammer',
    color: PALETTE.butter,
    requires: ['ground_slam', 'holy_hammer'],
    description: 'Sacred hammers and seismic craters from Fudge Slam + Meringue Hammer.',
    branchA: {
      role: 'SWARM',
      name: 'Angel Cake Barrage',
      shortTag: 'SWARM · CRATERS',
      color: PALETTE.butter,
      description: '6 golden meringue mallets trigger wide biscuit aftershocks and heal on multi-kills.',
      evolvedSpec: {
        behavior: 'rain',
        summary: '6 towering meringue mallets creating wide biscuit aftershocks and sustain.',
        specialMechanics: ['seismic_aftershock', 'holy_crater', 'minor_lifesteal'],
        stats: {
          damage: 114,
          cooldown: 1.88,
          count: 6,
          area: 118,
          pierce: 999,
          duration: 0.75,
          speed: 0,
          knockback: 210,
        },
      },
      bonusPassive: {
        id: 'synergy_divine_judgment_a',
        label: '+1.5 HP/s Regen, +16% All Area',
        modifiers: { hpRegen: 1.5, areaMult: 0.16 },
      },
    },
    branchB: {
      role: 'TEAM',
      name: 'Gingerbread Cathedral',
      shortTag: 'TEAM · HEAL ZONE',
      color: PALETTE.mint,
      description: '4 sacred hammers drop consecrated zones that heal allies and burn bosses.',
      evolvedSpec: {
        behavior: 'rain',
        summary: '4 whipped-cream mallets that leave healing frosting zones for the whole squad.',
        specialMechanics: ['consecrated_heal_zone', 'armor_shred_20', 'holy_crater'],
        stats: {
          damage: 138,
          cooldown: 1.78,
          count: 4,
          area: 105,
          pierce: 999,
          duration: 0.75,
          speed: 0,
          knockback: 160,
        },
      },
      bonusPassive: {
        id: 'synergy_divine_judgment_b',
        label: '+2.0 HP/s Regen, +25 Max HP',
        modifiers: { hpRegen: 2.0, maxHpFlat: 25 },
      },
    },
  }),

  valkyrie_blitz: buildSynergy({
    id: 'valkyrie_blitz',
    classId: 'knight',
    name: 'Biscotti Blitz',
    projectileSprite: 'spear',
    color: PALETTE.rose,
    requires: ['spear_thrust', 'blade_dash'],
    description: 'Speedy biscotti-dashes forged from Biscotti Spear + Shortbread Dash.',
    branchA: {
      role: 'SWARM',
      name: 'Fruit Skewer Tempest',
      shortTag: 'SWARM · CHAIN DASH',
      color: PALETTE.rose,
      description: '5 crisp biscotti lances chain-dash across packs with wide berry-glaze trails.',
      evolvedSpec: {
        behavior: 'dash',
        summary: '5 high-speed biscotti lances slicing through dense lines with toasted trails.',
        specialMechanics: ['multi_phantom_dash', 'piercing_trail', 'high_speed_blitz'],
        stats: {
          damage: 78,
          cooldown: 1.0,
          count: 5,
          area: 54,
          pierce: 999,
          duration: 0.58,
          speed: 680,
          knockback: 125,
        },
      },
      bonusPassive: {
        id: 'synergy_valkyrie_blitz_a',
        label: '-10% All Cooldowns, +14% Move Speed',
        modifiers: { cooldownReduction: 0.1, moveSpeedMult: 0.14 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Golden Wafer Lance',
      shortTag: 'BOSS · PIERCE',
      color: PALETTE.butter,
      description: '3 focused golden lances impale bosses with +25% crit and armor shred.',
      evolvedSpec: {
        behavior: 'dash',
        summary: '3 ultra-fast boss-piercing lances with crit surge and armor shred.',
        specialMechanics: ['focused_boss_lance', 'armor_shred_25', 'crit_surge'],
        stats: {
          damage: 124,
          cooldown: 0.92,
          count: 3,
          area: 40,
          pierce: 999,
          duration: 0.52,
          speed: 780,
          knockback: 85,
        },
      },
      bonusPassive: {
        id: 'synergy_valkyrie_blitz_b',
        label: '+16% All Damage, -10% All Cooldowns',
        modifiers: { damageMult: 0.16, cooldownReduction: 0.1 },
      },
    },
  }),

  // ==========================================================================
  // ALCHEMIST SYNERGIES (5)
  // ==========================================================================
  sanctuary_choir: buildSynergy({
    id: 'sanctuary_choir',
    classId: 'alchemist',
    name: 'Soda Fountain Choir',
    color: PALETTE.mint,
    requires: ['healing_mist', 'haste_aura'],
    description: 'Sweet bakery clouds forged from Fizzy Mist + Espresso Aura.',
    branchA: {
      role: 'SWARM',
      name: 'Fizzy Float Field',
      shortTag: 'SWARM · PULSE ZONE',
      color: PALETTE.mint,
      description: '3 expansive whipped-cream clouds pulse wide knockback while healing.',
      evolvedSpec: {
        behavior: 'zone',
        summary: '3 wide harmonic clouds that clear packs with rhythmic damage pulses and heal.',
        specialMechanics: ['ally_heal_field', 'harmonic_damage_pulse', 'wide_zone'],
        stats: {
          damage: 44,
          cooldown: 4.1,
          count: 3,
          area: 152,
          pierce: 999,
          duration: 3.8,
          speed: 0,
          knockback: 75,
        },
      },
      bonusPassive: {
        id: 'synergy_sanctuary_choir_a',
        label: '+18% All Area, +1.5 HP/s Regen',
        modifiers: { areaMult: 0.18, hpRegen: 1.5 },
      },
    },
    branchB: {
      role: 'TEAM',
      name: 'Espresso Basilica',
      shortTag: 'TEAM · HASTE+HEAL',
      color: PALETTE.butter,
      description: '2 potent sanctuaries supercharge allies with rapid heals and +25% haste.',
      evolvedSpec: {
        behavior: 'zone',
        summary: '2 supercharged team sanctuaries with boosted healing and extended haste.',
        specialMechanics: ['ally_heal_field_strong', 'ally_haste_buff', 'harmonic_damage_pulse'],
        stats: {
          damage: 34,
          cooldown: 3.9,
          count: 2,
          area: 145,
          pierce: 999,
          duration: 4.2,
          speed: 0,
          knockback: 40,
        },
      },
      bonusPassive: {
        id: 'synergy_sanctuary_choir_b',
        label: '+2.5 HP/s Regen, -12% All Cooldowns',
        modifiers: { hpRegen: 2.5, cooldownReduction: 0.12 },
      },
    },
  }),

  caustic_singularity: buildSynergy({
    id: 'caustic_singularity',
    classId: 'alchemist',
    name: 'Sour Apple Vortex',
    projectileSprite: 'vial',
    color: PALETTE.butterDark,
    requires: ['acid_flask', 'gravity_potion'],
    description: 'Corrosive gravity wells forged from Sour Apple Flask + Gravity Truffle.',
    branchA: {
      role: 'SWARM',
      name: 'Sour Whirlpool',
      shortTag: 'SWARM · VORTEX',
      color: PALETTE.butterDark,
      description: '3 wide acid-gravity wells drag entire hordes inward and dissolve them.',
      evolvedSpec: {
        behavior: 'zone',
        summary: '3 wide corrosive vortexes that cluster packs tightly and dissolve them.',
        specialMechanics: ['gravity_vortex', 'armor_shred_35', 'acid_dot_pool'],
        stats: {
          damage: 48,
          cooldown: 2.3,
          count: 3,
          area: 158,
          pierce: 999,
          duration: 4.6,
          speed: 0,
          knockback: 0,
        },
      },
      bonusPassive: {
        id: 'synergy_caustic_singularity_a',
        label: '+18% All Area, +12% All Damage',
        modifiers: { areaMult: 0.18, damageMult: 0.12 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Candy Melt Crucible',
      shortTag: 'BOSS · +55% VULN',
      color: PALETTE.sage,
      description: '2 concentrated acid wells inflict +55% squad-wide armor shred and heavy DoT.',
      evolvedSpec: {
        behavior: 'zone',
        summary: '2 intense boss-melting acid wells with +55% damage vulnerability for the squad.',
        specialMechanics: ['armor_shred_55', 'heavy_acid_dot', 'gravity_vortex'],
        stats: {
          damage: 76,
          cooldown: 2.15,
          count: 2,
          area: 126,
          pierce: 999,
          duration: 4.8,
          speed: 0,
          knockback: 0,
        },
      },
      bonusPassive: {
        id: 'synergy_caustic_singularity_b',
        label: '+20% All Damage, +10% All Area',
        modifiers: { damageMult: 0.2, areaMult: 0.1 },
      },
    },
  }),

  aegis_lantern: buildSynergy({
    id: 'aegis_lantern',
    classId: 'alchemist',
    name: 'Marzipan Lantern',
    color: PALETTE.butter,
    requires: ['protective_ward', 'revive_totem'],
    description: 'Fortified bastion lanterns forged from Marzipan Ward + Cupcake Totem.',
    branchA: {
      role: 'SWARM',
      name: 'Sugar Glass Spire',
      shortTag: 'SWARM · BOLTS',
      color: PALETTE.peach,
      description: '3 ward lanterns fire rapid piercing light bolts and push packs away.',
      evolvedSpec: {
        behavior: 'totem',
        summary: '3 bright sugar lanterns firing rapid piercing sparkle volleys.',
        specialMechanics: ['rapid_ward_bolts', 'shield_pulse', 'rapid_revive_totem'],
        stats: {
          damage: 66,
          cooldown: 4.1,
          count: 3,
          area: 195,
          pierce: 4,
          duration: 11.0,
          speed: 460,
          knockback: 125,
        },
      },
      bonusPassive: {
        id: 'synergy_aegis_lantern_a',
        label: '+15% All Damage, +30 Max HP',
        modifiers: { damageMult: 0.15, maxHpFlat: 30 },
      },
    },
    branchB: {
      role: 'TEAM',
      name: 'Cupcake Beacon',
      shortTag: 'TEAM · REVIVE+',
      color: PALETTE.butter,
      description: '2 bastion lanterns grant thicker squad shields, regen, and 3x revive speed.',
      evolvedSpec: {
        behavior: 'totem',
        summary: '2 fortified support lanterns with boosted squad shields and ultra-fast revives.',
        specialMechanics: ['shield_pulse_strong', 'rapid_revive_totem_3x', 'orbiting_ward_bolts'],
        stats: {
          damage: 54,
          cooldown: 4.2,
          count: 2,
          area: 205,
          pierce: 3,
          duration: 12.5,
          speed: 420,
          knockback: 90,
        },
      },
      bonusPassive: {
        id: 'synergy_aegis_lantern_b',
        label: '+45 Max HP, +12% Armor',
        modifiers: { maxHpFlat: 45, armor: 0.12 },
      },
    },
  }),

  plague_glacier: buildSynergy({
    id: 'plague_glacier',
    classId: 'alchemist',
    name: 'Sour Slushie Glacier',
    projectileSprite: 'vial',
    color: PALETTE.babyBlue,
    requires: ['venom_nova', 'frost_tonic'],
    description: 'Sour-chilled novas forged from Sour Gummy Nova + Frozen Mint Tonic.',
    branchA: {
      role: 'SWARM',
      name: 'Frosty Sour Wave',
      shortTag: 'SWARM · FROST+DOT',
      color: PALETTE.babyBlue,
      description: 'Massive double sour-mint wave freezes crowds and spreads tangy fizz.',
      evolvedSpec: {
        behavior: 'nova',
        summary: 'Expansive double sour-mint rings that freeze and dissolve whole waves.',
        specialMechanics: ['freeze_slow', 'venom_dot', 'shatter_bonus'],
        stats: {
          damage: 78,
          cooldown: 1.82,
          count: 2,
          area: 195,
          pierce: 999,
          duration: 0.8,
          speed: 0,
          knockback: 125,
        },
      },
      bonusPassive: {
        id: 'synergy_plague_glacier_a',
        label: '+18% All Area, +10% All Damage',
        modifiers: { areaMult: 0.18, damageMult: 0.1 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Warhead Shatter',
      shortTag: 'BOSS · VENOM',
      color: PALETTE.mintDark,
      description: 'Concentrated sour-gummy nova inflicts +30% armor shred and heavy tangy DoT.',
      evolvedSpec: {
        behavior: 'nova',
        summary: 'High-potency sour-mint eruption that shreds boss armor and stacks tangy DoT.',
        specialMechanics: ['heavy_venom_dot', 'armor_shred_30', 'shatter_bonus'],
        stats: {
          damage: 118,
          cooldown: 1.62,
          count: 2,
          area: 148,
          pierce: 999,
          duration: 0.72,
          speed: 0,
          knockback: 80,
        },
      },
      bonusPassive: {
        id: 'synergy_plague_glacier_b',
        label: '+18% All Damage, -8% All Cooldowns',
        modifiers: { damageMult: 0.18, cooldownReduction: 0.08 },
      },
    },
  }),

  celestial_panacea: buildSynergy({
    id: 'celestial_panacea',
    classId: 'alchemist',
    name: 'Celestial Soda Pop',
    projectileSprite: 'vial',
    color: PALETTE.coral,
    requires: ['bouncing_vial', 'starlight_elixir'],
    description: 'Starlight-charged ricochet vials from Bouncy Boba + Starlight Soda.',
    branchA: {
      role: 'SWARM',
      name: 'Comet Boba Splash',
      shortTag: 'SWARM · RICOCHET',
      color: PALETTE.coral,
      description: '6 starlight vials bounce 10 times with explosive pastel spark bursts.',
      evolvedSpec: {
        behavior: 'ricochet',
        summary: '6 hyper-bouncing starlight vials erupting in wide pastel sparks.',
        specialMechanics: ['high_ricochet', 'spark_burst', 'ally_starlight_buff'],
        stats: {
          damage: 54,
          cooldown: 0.92,
          count: 6,
          area: 32,
          pierce: 10,
          duration: 2.9,
          speed: 495,
          knockback: 65,
        },
      },
      bonusPassive: {
        id: 'synergy_celestial_panacea_a',
        label: '+14% All Area, -10% All Cooldowns',
        modifiers: { areaMult: 0.14, cooldownReduction: 0.1 },
      },
    },
    branchB: {
      role: 'TEAM',
      name: 'Astral Soda Choir',
      shortTag: 'TEAM · CRIT BUFF',
      color: PALETTE.lavender,
      description: '4 homing vials bathe the squad in extended +15% Crit & Haste and heal.',
      evolvedSpec: {
        behavior: 'ricochet',
        summary: '4 focused sparkling-soda vials that continuously refresh squad crit/haste buffs and shred.',
        specialMechanics: ['ally_starlight_buff_strong', 'armor_shred_20', 'spark_burst'],
        stats: {
          damage: 72,
          cooldown: 0.88,
          count: 4,
          area: 28,
          pierce: 6,
          duration: 2.7,
          speed: 540,
          knockback: 45,
        },
      },
      bonusPassive: {
        id: 'synergy_celestial_panacea_b',
        label: '+16% Crit Chance, -10% All Cooldowns',
        modifiers: { critChance: 0.16, cooldownReduction: 0.1 },
      },
    },
  }),

  // ==========================================================================
  // MOCHI BRAWLER SYNERGIES (5)
  // ==========================================================================
  mochi_haymaker: buildSynergy({
    id: 'mochi_haymaker',
    classId: 'mochi_brawler',
    name: 'Mochi Haymaker',
    color: PALETTE.rose,
    requires: ['whipped_knuckles', 'caramel_uppercut'],
    description:
      'Relentless vampiric knuckle-uppercut barrages forged from Whipped Knuckles + Caramel Uppercut.',
    branchA: {
      role: 'SWARM',
      name: 'Whipped Barrage',
      shortTag: 'SWARM · PULL CLEAVE',
      color: PALETTE.rose,
      description:
        'Rapid 4-hit alternating crescent waves yank mobs into melee and burst with berry shockwaves.',
      evolvedSpec: {
        behavior: 'melee_arc',
        summary: '4 rapid wide alternating crescent cleaves with inward pull and sustain.',
        specialMechanics: ['alternating_haymaker', 'melee_pull', 'vamp_heal_bonus'],
        stats: {
          damage: 64,
          cooldown: 0.72,
          count: 4,
          area: 122,
          pierce: 999,
          duration: 0.24,
          speed: 0,
          knockback: 115,
        },
      },
      bonusPassive: {
        id: 'synergy_mochi_haymaker_a',
        label: '+16% All Area, +12% All Damage',
        modifiers: { areaMult: 0.16, damageMult: 0.12 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Caramel Knockout',
      shortTag: 'BOSS · DRAIN',
      color: PALETTE.peachDark,
      description:
        'Twin crushing uppercuts deal massive boss crit damage, shred armor (+25%), and heal heavily on hit.',
      evolvedSpec: {
        behavior: 'melee_arc',
        summary: '2 heavy vampiric uppercuts with +25% crit, armor shred, and strong drain.',
        specialMechanics: ['boss_uppercut', 'armor_shred_25', 'heavy_vamp_drain'],
        stats: {
          damage: 118,
          cooldown: 0.85,
          count: 2,
          area: 102,
          pierce: 999,
          duration: 0.28,
          speed: 0,
          knockback: 145,
        },
      },
      bonusPassive: {
        id: 'synergy_mochi_haymaker_b',
        label: '+18% All Damage, +12% Crit Chance',
        modifiers: { damageMult: 0.18, critChance: 0.12 },
      },
    },
  }),

  crimson_meteor_drop: buildSynergy({
    id: 'crimson_meteor_drop',
    classId: 'mochi_brawler',
    name: 'Crimson Meteor Drop',
    color: PALETTE.coral,
    requires: ['berry_dropkick', 'tapioca_stomp'],
    description:
      'Crushing dropkick shockwaves forged from Berry Dropkick + Tapioca Stomp.',
    branchA: {
      role: 'SWARM',
      name: 'Berry Quake Slam',
      shortTag: 'SWARM · STUN',
      color: PALETTE.coral,
      description:
        'Double stomping shockwaves stun swarms, launch mochi dropkicks, and heal on multi-kills.',
      evolvedSpec: {
        behavior: 'nova',
        summary: 'Massive double mochi stomp + strawberry dropkicks with crowd stun and sustain.',
        specialMechanics: ['double_shockwave_ring', 'micro_stun', 'minor_lifesteal'],
        stats: {
          damage: 88,
          cooldown: 1.68,
          count: 2,
          area: 185,
          pierce: 999,
          duration: 0.58,
          speed: 0,
          knockback: 220,
        },
      },
      bonusPassive: {
        id: 'synergy_crimson_meteor_drop_a',
        label: '+16% All Area, +12% Move Speed',
        modifiers: { areaMult: 0.16, moveSpeedMult: 0.12 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Mochi Piledriver',
      shortTag: 'BOSS · SHRED',
      color: PALETTE.roseDark,
      description:
        'Focused seismic piledriver deals massive close-range burst with +25% armor shred and vampiric drain.',
      evolvedSpec: {
        behavior: 'nova',
        summary: 'Concentrated boss-crushing shockwave with armor shred and vampiric heal.',
        specialMechanics: ['armor_shred_25', 'micro_stun', 'heavy_vamp_drain'],
        stats: {
          damage: 136,
          cooldown: 1.52,
          count: 2,
          area: 145,
          pierce: 999,
          duration: 0.55,
          speed: 0,
          knockback: 165,
        },
      },
      bonusPassive: {
        id: 'synergy_crimson_meteor_drop_b',
        label: '+18% All Damage, +35 Max HP',
        modifiers: { damageMult: 0.18, maxHpFlat: 35 },
      },
    },
  }),

  glazed_cyclone: buildSynergy({
    id: 'glazed_cyclone',
    classId: 'mochi_brawler',
    name: 'Glazed Cyclone',
    color: PALETTE.roseDark,
    requires: ['dough_hook', 'jam_knuckle_aura'],
    description:
      'Pulling glazed fist storms forged from Dough Hook + Jam Knuckle Orbit.',
    branchA: {
      role: 'SWARM',
      name: 'Berry Blender',
      shortTag: 'SWARM · PULL ORBIT',
      color: PALETTE.roseDark,
      description:
        '6 heavy glazed fists orbit rapidly with gravity pull, dragging hordes into melee shred.',
      evolvedSpec: {
        behavior: 'orbit',
        summary: '6 high-speed orbiting jam fists with gravity pull and cleave pulses.',
        specialMechanics: ['perpetual_orbit', 'gravity_drag', '360_cleave_pulse'],
        stats: {
          damage: 62,
          cooldown: 1.7,
          count: 6,
          area: 112,
          pierce: 999,
          duration: 2.9,
          speed: 340,
          knockback: 95,
        },
      },
      bonusPassive: {
        id: 'synergy_glazed_cyclone_a',
        label: '+14% All Area, +25% Pickup Radius',
        modifiers: { areaMult: 0.14, pickupRadiusMult: 0.25 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Sugar Crush Guard',
      shortTag: 'BOSS · RPM SHRED',
      color: PALETTE.coralDark,
      description:
        '4 dense ultra-fast fists shred boss armor (+25%) and constantly trigger Berry Lifesteal.',
      evolvedSpec: {
        behavior: 'orbit',
        summary: '4 high-RPM boss-shredding jam fists built for sustained close-range brawling.',
        specialMechanics: ['fast_boss_orbit', 'armor_shred_25', 'perpetual_orbit'],
        stats: {
          damage: 94,
          cooldown: 1.55,
          count: 4,
          area: 86,
          pierce: 999,
          duration: 2.9,
          speed: 450,
          knockback: 70,
        },
      },
      bonusPassive: {
        id: 'synergy_glazed_cyclone_b',
        label: '+16% All Damage, +8% Armor',
        modifiers: { damageMult: 0.16, armor: 0.08 },
      },
    },
  }),

  azuki_cataclysm: buildSynergy({
    id: 'azuki_cataclysm',
    classId: 'mochi_brawler',
    name: 'Azuki Cataclysm',
    color: PALETTE.mint,
    requires: ['matcha_palm', 'red_bean_smash'],
    description:
      'Explosive matcha-azuki shockwaves forged from Matcha Palm + Red Bean Smash.',
    branchA: {
      role: 'SWARM',
      name: 'Matcha Wave Cracker',
      shortTag: 'SWARM · CRATERS',
      color: PALETTE.mint,
      description:
        '5 sweeping red-bean craters erupt across nearby swarms with seismic aftershocks.',
      evolvedSpec: {
        behavior: 'strike',
        summary: '5 wide frontline craters that erupt into seismic aftershocks.',
        specialMechanics: ['seismic_aftershock', 'minor_lifesteal', 'heavy_knockback'],
        stats: {
          damage: 96,
          cooldown: 1.75,
          count: 5,
          area: 108,
          pierce: 999,
          duration: 0.6,
          speed: 0,
          knockback: 185,
        },
      },
      bonusPassive: {
        id: 'synergy_azuki_cataclysm_a',
        label: '+16% All Area, -8% All Cooldowns',
        modifiers: { areaMult: 0.16, cooldownReduction: 0.08 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Imperial Bean Breaker',
      shortTag: 'BOSS · SMASH',
      color: PALETTE.coralDark,
      description:
        '3 concentrated palm-crater strikes lock onto bosses with +30% armor shred and +20% crit.',
      evolvedSpec: {
        behavior: 'strike',
        summary: '3 boss-locking high-crit craters that shatter boss armor.',
        specialMechanics: ['boss_lock_meteor', 'armor_shred_30', 'crit_surge'],
        stats: {
          damage: 148,
          cooldown: 1.55,
          count: 3,
          area: 86,
          pierce: 999,
          duration: 0.55,
          speed: 0,
          knockback: 130,
        },
      },
      bonusPassive: {
        id: 'synergy_azuki_cataclysm_b',
        label: '+18% All Damage, +10% Crit Chance',
        modifiers: { damageMult: 0.18, critChance: 0.1 },
      },
    },
  }),

  sticky_ring_brawl: buildSynergy({
    id: 'sticky_ring_brawl',
    classId: 'mochi_brawler',
    name: 'Sticky Ring Brawl',
    color: PALETTE.peach,
    requires: ['sesame_flurry', 'syrup_counter'],
    description:
      'Sweet fighting arenas and sesame shock-sprays from Sesame Flurry + Syrup Dojo Ring.',
    branchA: {
      role: 'SWARM',
      name: 'Mochi Dojo Ring',
      shortTag: 'SWARM · ARENA',
      color: PALETTE.peach,
      description:
        '2 wide sticky syrup arenas slow & pull packs inward while pulsing heavy sesame bursts.',
      evolvedSpec: {
        behavior: 'zone',
        summary: '2 wide syrup fighting rings that pull swarms inward and pulse melee damage.',
        specialMechanics: ['gravity_vortex', 'freeze_slow', 'wide_zone'],
        stats: {
          damage: 46,
          cooldown: 2.6,
          count: 2,
          area: 155,
          pierce: 999,
          duration: 4.0,
          speed: 0,
          knockback: 35,
        },
      },
      bonusPassive: {
        id: 'synergy_sticky_ring_brawl_a',
        label: '+12% Contact Resist, +35 Max HP',
        modifiers: { contactResist: 0.12, maxHpFlat: 35 },
      },
    },
    branchB: {
      role: 'TEAM',
      name: 'Sweet Sparring Arena',
      shortTag: 'TEAM · HASTE+SHRED',
      color: PALETTE.butter,
      description:
        'Fortified dojo ring slows enemies, shreds armor (+25%), and hastes nearby frontline allies.',
      evolvedSpec: {
        behavior: 'zone',
        summary: 'Supportive brawl arena shredding enemy armor and granting ally haste.',
        specialMechanics: ['armor_shred_25', 'ally_haste_buff', 'freeze_slow'],
        stats: {
          damage: 58,
          cooldown: 2.5,
          count: 2,
          area: 145,
          pierce: 999,
          duration: 4.2,
          speed: 0,
          knockback: 30,
        },
      },
      bonusPassive: {
        id: 'synergy_sticky_ring_brawl_b',
        label: '+14% Contact Resist, -10% All Cooldowns',
        modifiers: { contactResist: 0.14, cooldownReduction: 0.1 },
      },
    },
  }),

  // ==========================================================================
  // MAGE +3 CLASS-EXCLUSIVE SWEET FUSIONS (6..8)
  // ==========================================================================
  bubble_tea_barrage: buildSynergy({
    id: 'bubble_tea_barrage',
    classId: 'mage',
    name: 'Bubble Tea Barrage',
    projectileSprite: 'arcane',
    color: PALETTE.lavenderDark,
    requires: ['boba_volley', 'sour_candy_core'],
    description:
      'Sour-charged tapioca pearl barrages forged from Boba Volley + Sour Candy Core.',
    branchA: {
      role: 'SWARM',
      name: 'Tapioca Storm',
      shortTag: 'SWARM · POP WAVE',
      color: PALETTE.lavenderDark,
      description:
        'Fires 8 bouncy boba pearls that burst into wide sour splash pops and chain shrapnel.',
      evolvedSpec: {
        behavior: 'projectile',
        summary: '8 explosive tapioca pearls popping into sour shrapnel across swarms.',
        specialMechanics: ['explosive_cone', 'cluster_shrapnel', 'crit_surge'],
        stats: {
          damage: 54,
          cooldown: 1.02,
          count: 8,
          area: 54,
          pierce: 2,
          duration: 1.5,
          speed: 440,
          knockback: 85,
        },
      },
      bonusPassive: {
        id: 'synergy_bubble_tea_barrage_a',
        label: '+14% Crit Chance, +12% All Area',
        modifiers: { critChance: 0.14, areaMult: 0.12 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Sour Pop Cannon',
      shortTag: 'BOSS · CLOSE CRIT',
      color: PALETTE.butter,
      description:
        '4 pressurized high-crit boba slugs shred boss armor (+25%) and hit hardest up close.',
      evolvedSpec: {
        behavior: 'projectile',
        summary: '4 rapid high-crit boba slugs with boss armor shred and elevated crit multiplier.',
        specialMechanics: ['armor_shred_25', 'crit_precision', 'boss_priority_lock'],
        stats: {
          damage: 88,
          cooldown: 0.92,
          count: 4,
          area: 40,
          pierce: 3,
          duration: 1.45,
          speed: 520,
          knockback: 65,
        },
      },
      bonusPassive: {
        id: 'synergy_bubble_tea_barrage_b',
        label: '+18% Crit Chance, +0.35x Crit Mult',
        modifiers: { critChance: 0.18, critMultiplier: 0.35 },
      },
    },
  }),

  smores_foundry: buildSynergy({
    id: 'smores_foundry',
    classId: 'mage',
    name: "S'mores Foundry",
    projectileSprite: 'fireball',
    color: PALETTE.cream,
    requires: ['marshmallow_turret', 'cotton_candy_mist'],
    description:
      'Toasted marshmallow mortar turrets + cotton-candy clouds forged from Marshmallow Dispenser + Cotton Candy Cloud.',
    branchA: {
      role: 'SWARM',
      name: 'Campfire Puff Battery',
      shortTag: 'SWARM · PUFF TURRETS',
      color: PALETTE.rose,
      description:
        'Deploys 3 fluffy marshmallow turrets that lob splashy toasted puffs and spin slowing sugar clouds.',
      evolvedSpec: {
        behavior: 'turret',
        summary: '3 rapid marshmallow dispensers firing explosive puffs inside slowing cotton-candy clouds.',
        specialMechanics: ['splash_puffs', 'slow_zone', 'high_cadence'],
        stats: {
          damage: 44,
          cooldown: 5.0,
          count: 3,
          area: 68,
          pierce: 2,
          duration: 11.5,
          speed: 370,
          knockback: 75,
        },
      },
      bonusPassive: {
        id: 'synergy_smores_foundry_a',
        label: '+16% All Area, -8% All Cooldowns',
        modifiers: { areaMult: 0.16, cooldownReduction: 0.08 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Toasted Graham Mortar',
      shortTag: 'BOSS · HEAVY PUFF',
      color: PALETTE.peachDark,
      description:
        '2 heavy s’mores cannons fire high-impact caramelized slugs that shred boss armor (+25%).',
      evolvedSpec: {
        behavior: 'turret',
        summary: '2 high-caliber s’mores turrets firing boss-shredding caramel slugs.',
        specialMechanics: ['armor_shred_25', 'boss_priority_lock'],
        stats: {
          damage: 78,
          cooldown: 4.8,
          count: 2,
          area: 50,
          pierce: 3,
          duration: 12.0,
          speed: 440,
          knockback: 95,
        },
      },
      bonusPassive: {
        id: 'synergy_smores_foundry_b',
        label: '+16% All Damage, +10% Crit Chance',
        modifiers: { damageMult: 0.16, critChance: 0.1 },
      },
    },
  }),

  prism_taffy_storm: buildSynergy({
    id: 'prism_taffy_storm',
    classId: 'mage',
    name: 'Prism Taffy Storm',
    projectileSprite: 'shadow',
    color: PALETTE.babyBlue,
    requires: ['licorice_whip', 'rock_candy_prism'],
    description:
      'Refracting sugar-prism ribbons forged from Licorice Snap + Rock Candy Prism.',
    branchA: {
      role: 'SWARM',
      name: 'Taffy Pinball Cascade',
      shortTag: 'SWARM · 9 BOUNCES',
      color: PALETTE.lavender,
      description:
        '4 crisp candy ribbons ricochet up to 9 times across crowds, popping chilled sugar bursts on bounce.',
      evolvedSpec: {
        behavior: 'ricochet',
        summary: '4 wide ricocheting candy ribbons bouncing 9 times across swarms.',
        specialMechanics: ['mega_ricochet', 'chill_on_hit'],
        stats: {
          damage: 52,
          cooldown: 1.05,
          count: 4,
          area: 28,
          pierce: 9,
          duration: 2.2,
          speed: 520,
          knockback: 65,
        },
      },
      bonusPassive: {
        id: 'synergy_prism_taffy_storm_a',
        label: '+16% All Area, +2 Pierce to All',
        modifiers: { areaMult: 0.16, pierceBonus: 2 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Crystal Lash Breaker',
      shortTag: 'BOSS · SHRED SNAP',
      color: PALETTE.babyBlue,
      description:
        '2 razor-sharp sugar-crystal lashes bounce rapidly with +25% crit and +25% armor shred.',
      evolvedSpec: {
        behavior: 'ricochet',
        summary: '2 high-velocity crystal ribbons shredding boss defenses with bonus crit.',
        specialMechanics: ['armor_shred_25', 'crit_surge'],
        stats: {
          damage: 94,
          cooldown: 0.95,
          count: 2,
          area: 24,
          pierce: 6,
          duration: 2.0,
          speed: 590,
          knockback: 80,
        },
      },
      bonusPassive: {
        id: 'synergy_prism_taffy_storm_b',
        label: '+16% All Damage, +12% Crit Chance',
        modifiers: { damageMult: 0.16, critChance: 0.12 },
      },
    },
  }),

  // ==========================================================================
  // RANGER +3 CLASS-EXCLUSIVE SWEET FUSIONS (6..8)
  // ==========================================================================
  frosted_sniper_burst: buildSynergy({
    id: 'frosted_sniper_burst',
    classId: 'ranger',
    name: 'Frosted Sniper Burst',
    color: PALETTE.rose,
    requires: ['frosting_nova', 'wafer_scope'],
    description:
      'High-crit whipped frosting shockwaves forged from Frosting Nova + Wafer Sight Lens.',
    branchA: {
      role: 'SWARM',
      name: 'Whipped Cream Shock-Ring',
      shortTag: 'SWARM · DOUBLE RING',
      color: PALETTE.rose,
      description:
        'Pulses a double pastel frosting shockwave that chills, pushes back, and crits surrounding crowds.',
      evolvedSpec: {
        behavior: 'nova',
        summary: 'Double wide frosting shockwave rings that chill and crit whole packs.',
        specialMechanics: ['double_nova', 'chill_on_hit', 'crit_surge'],
        stats: {
          damage: 66,
          cooldown: 1.75,
          count: 2,
          area: 175,
          pierce: 999,
          duration: 0.65,
          speed: 0,
          knockback: 185,
        },
      },
      bonusPassive: {
        id: 'synergy_frosted_sniper_burst_a',
        label: '+14% Crit Chance, +14% All Area',
        modifiers: { critChance: 0.14, areaMult: 0.14 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Precision Glaze Pulse',
      shortTag: 'BOSS · CRIT NOVA',
      color: PALETTE.butter,
      description:
        'Focused high-crit frosting detonation deals massive boss burst with +30% armor shred.',
      evolvedSpec: {
        behavior: 'nova',
        summary: 'Concentrated high-crit frosting burst shredding boss armor by 30%.',
        specialMechanics: ['armor_shred_30', 'crit_precision'],
        stats: {
          damage: 118,
          cooldown: 1.55,
          count: 1,
          area: 135,
          pierce: 999,
          duration: 0.55,
          speed: 0,
          knockback: 140,
        },
      },
      bonusPassive: {
        id: 'synergy_frosted_sniper_burst_b',
        label: '+18% Crit Chance, +0.35x Crit Mult',
        modifiers: { critChance: 0.18, critMultiplier: 0.35 },
      },
    },
  }),

  peppermint_claymore: buildSynergy({
    id: 'peppermint_claymore',
    classId: 'ranger',
    name: 'Peppermint Claymore',
    projectileSprite: 'bullet',
    color: PALETTE.coral,
    requires: ['jawbreaker_sling', 'pop_rocks_mine'],
    description:
      'Explosive returning jawbreaker mines forged from Jawbreaker Sling + Pop-Rocks Mine.',
    branchA: {
      role: 'SWARM',
      name: 'Pop-Rocks Sawblade',
      shortTag: 'SWARM · BOOMERANG BLAST',
      color: PALETTE.coral,
      description:
        'Hurls 4 sizzling jawbreaker discs that leave crackling pop-rocks blasts as they boomerang back.',
      evolvedSpec: {
        behavior: 'boomerang',
        summary: '4 explosive returning jawbreaker discs that detonate across crowds.',
        specialMechanics: ['explosive_boomerang', 'cluster_shrapnel'],
        stats: {
          damage: 64,
          cooldown: 1.2,
          count: 4,
          area: 34,
          pierce: 999,
          duration: 1.85,
          speed: 450,
          knockback: 115,
        },
      },
      bonusPassive: {
        id: 'synergy_peppermint_claymore_a',
        label: '+14% All Damage, +12% All Area',
        modifiers: { damageMult: 0.14, areaMult: 0.12 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Crackling Bunker-Buster',
      shortTag: 'BOSS · HEAVY BOOMER',
      color: PALETTE.peach,
      description:
        '2 giant pressurized jawbreakers tear through bosses twice with +25% crit and +25% armor shred.',
      evolvedSpec: {
        behavior: 'boomerang',
        summary: '2 colossal high-crit jawbreakers shredding boss armor on both passes.',
        specialMechanics: ['armor_shred_25', 'crit_precision'],
        stats: {
          damage: 114,
          cooldown: 1.12,
          count: 2,
          area: 28,
          pierce: 999,
          duration: 1.75,
          speed: 520,
          knockback: 130,
        },
      },
      bonusPassive: {
        id: 'synergy_peppermint_claymore_b',
        label: '+18% All Damage, +12% Crit Chance',
        modifiers: { damageMult: 0.18, critChance: 0.12 },
      },
    },
  }),

  cinnamon_snare_net: buildSynergy({
    id: 'cinnamon_snare_net',
    classId: 'ranger',
    name: 'Cinnamon Snare Web',
    color: PALETTE.mint,
    requires: ['taffy_tether', 'cinnamon_boots'],
    description:
      'Hyper-fast chaining taffy nets forged from Taffy Snare Bolt + Cinnamon Stride.',
    branchA: {
      role: 'SWARM',
      name: 'Spiced Taffy Web',
      shortTag: 'SWARM · 9-TARGET CHAIN',
      color: PALETTE.mint,
      description:
        'Snaps sizzling mint-cinnamon taffy arcs across 9 enemies at once, slowing entire waves.',
      evolvedSpec: {
        behavior: 'chain',
        summary: '9-target chaining cinnamon-taffy arcs that slow and shred dense packs.',
        specialMechanics: ['mega_chain', 'chill_on_hit'],
        stats: {
          damage: 58,
          cooldown: 1.05,
          count: 9,
          area: 250,
          pierce: 0,
          duration: 0.3,
          speed: 0,
          knockback: 55,
        },
      },
      bonusPassive: {
        id: 'synergy_cinnamon_snare_net_a',
        label: '+14% Move Speed, -10% All Cooldowns',
        modifiers: { moveSpeedMult: 0.14, cooldownReduction: 0.1 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Red-Hot Harpoon Line',
      shortTag: 'BOSS · RAPID SNAP',
      color: PALETTE.coralDark,
      description:
        'Rapidly fires focused cinnamon-taffy arcs with +25% crit and +25% boss armor shred.',
      evolvedSpec: {
        behavior: 'chain',
        summary: 'High-cadence focused taffy arcs shredding boss armor with bonus crit.',
        specialMechanics: ['armor_shred_25', 'crit_surge'],
        stats: {
          damage: 96,
          cooldown: 0.85,
          count: 4,
          area: 220,
          pierce: 0,
          duration: 0.28,
          speed: 0,
          knockback: 45,
        },
      },
      bonusPassive: {
        id: 'synergy_cinnamon_snare_net_b',
        label: '+14% Move Speed, +14% Crit Chance',
        modifiers: { moveSpeedMult: 0.14, critChance: 0.14 },
      },
    },
  }),

  // ==========================================================================
  // KNIGHT +3 CLASS-EXCLUSIVE SWEET FUSIONS (6..8)
  // ==========================================================================
  tiramisu_fortress: buildSynergy({
    id: 'tiramisu_fortress',
    classId: 'knight',
    name: 'Tiramisu Fortress',
    color: PALETTE.peachDark,
    requires: ['sponge_cake_padding', 'waffle_bulwark'],
    description:
      'Armored pastry bastion zones forged from Sponge Cake Padding + Waffle Bulwark.',
    branchA: {
      role: 'SWARM',
      name: 'Crispy Waffle Citadel',
      shortTag: 'SWARM · TAUNT ZONE',
      color: PALETTE.peachDark,
      description:
        'Drops 2 huge toasted waffle bastions that taunt swarms, heal inside, and crisp mobs.',
      evolvedSpec: {
        behavior: 'zone',
        summary: '2 wide toasted waffle bastions that heal allies and scorch approaching crowds.',
        specialMechanics: ['ally_heal_zone', 'taunt_pulse', 'high_knockback'],
        stats: {
          damage: 46,
          cooldown: 3.1,
          count: 2,
          area: 135,
          pierce: 999,
          duration: 5.5,
          speed: 0,
          knockback: 95,
        },
      },
      bonusPassive: {
        id: 'synergy_tiramisu_fortress_a',
        label: '+25% Contact Resist, +50 Max HP',
        modifiers: { contactResist: 0.25, maxHpFlat: 50 },
      },
    },
    branchB: {
      role: 'TEAM',
      name: 'Velvet Pastry Sanctuary',
      shortTag: 'TEAM · HEAL & ARMOR',
      color: PALETTE.creamDark,
      description:
        'Plants a fortified tiramisu pad that steadily heals the squad and boosts frontline durability.',
      evolvedSpec: {
        behavior: 'zone',
        summary: 'Fortified squad healing pastry zone with heavy contact protection.',
        specialMechanics: ['ally_heal_zone', 'ally_shield_pulse', 'armor_shred_20'],
        stats: {
          damage: 54,
          cooldown: 3.0,
          count: 1,
          area: 150,
          pierce: 999,
          duration: 6.2,
          speed: 0,
          knockback: 80,
        },
      },
      bonusPassive: {
        id: 'synergy_tiramisu_fortress_b',
        label: '+30% Contact Resist, +10% Armor, +55 Max HP',
        modifiers: { contactResist: 0.3, armor: 0.1, maxHpFlat: 55 },
      },
    },
  }),

  royal_glaze_barrage: buildSynergy({
    id: 'royal_glaze_barrage',
    classId: 'knight',
    name: 'Royal Glaze Barrage',
    projectileSprite: 'spear',
    color: PALETTE.butterDark,
    requires: ['caramel_lance_volley', 'nougat_gauntlets'],
    description:
      'Heavy seeking caramel javelins forged from Caramel Javelins + Nougat Gauntlets.',
    branchA: {
      role: 'SWARM',
      name: 'Nougat Lance Volley',
      shortTag: 'SWARM · 7 JAVELINS',
      color: PALETTE.butterDark,
      description:
        'Launches 7 seeking caramel javelins that pierce through packs with heavy knockback.',
      evolvedSpec: {
        behavior: 'homing',
        summary: '7 heavy homing caramel javelins cleaving and knocking back swarms.',
        specialMechanics: ['homing_pierce', 'high_knockback'],
        stats: {
          damage: 58,
          cooldown: 1.1,
          count: 7,
          area: 22,
          pierce: 3,
          duration: 2.1,
          speed: 450,
          knockback: 120,
        },
      },
      bonusPassive: {
        id: 'synergy_royal_glaze_barrage_a',
        label: '+16% All Damage, +20% Knockback',
        modifiers: { damageMult: 0.16, knockbackMult: 0.2 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Sovereign Sugar Pilum',
      shortTag: 'BOSS · HEAVY PIERCE',
      color: PALETTE.peach,
      description:
        '4 colossal nougat-weighted javelins lock onto bosses with +25% armor shred and crisp crit.',
      evolvedSpec: {
        behavior: 'homing',
        summary: '4 boss-seeking heavy caramel javelins with +25% armor shred.',
        specialMechanics: ['boss_priority_lock', 'armor_shred_25', 'crit_surge'],
        stats: {
          damage: 98,
          cooldown: 1.0,
          count: 4,
          area: 24,
          pierce: 4,
          duration: 2.1,
          speed: 520,
          knockback: 135,
        },
      },
      bonusPassive: {
        id: 'synergy_royal_glaze_barrage_b',
        label: '+20% All Damage, +10% Crit Chance',
        modifiers: { damageMult: 0.2, critChance: 0.1 },
      },
    },
  }),

  biscuit_battalion: buildSynergy({
    id: 'biscuit_battalion',
    classId: 'knight',
    name: 'Biscuit Battalion',
    projectileSprite: 'hammer',
    color: PALETTE.butter,
    requires: ['gingerbread_sentry', 'choco_bell_chime'],
    description:
      'Chime-ringing gingerbread sentries forged from Gingerbread Sentry + Choco-Bell Chime.',
    branchA: {
      role: 'SWARM',
      name: 'Gingerbread Guard Squad',
      shortTag: 'SWARM · 3 SENTRIES',
      color: PALETTE.peachDark,
      description:
        'Deploys 3 armored gingerbread sentries that fire cookie discs and ring chaining crowd chimes.',
      evolvedSpec: {
        behavior: 'turret',
        summary: '3 sturdy gingerbread sentries firing rapid cookie discs with knockback chimes.',
        specialMechanics: ['chime_chain', 'high_knockback'],
        stats: {
          damage: 52,
          cooldown: 5.0,
          count: 3,
          area: 34,
          pierce: 2,
          duration: 12.0,
          speed: 380,
          knockback: 110,
        },
      },
      bonusPassive: {
        id: 'synergy_biscuit_battalion_a',
        label: '+45 Max HP, +14% All Area',
        modifiers: { maxHpFlat: 45, areaMult: 0.14 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Royal Cookie Cannon',
      shortTag: 'BOSS · HEAVY SENTRY',
      color: PALETTE.butter,
      description:
        '2 giant cocoa-bell sentries hammer bosses with armor-shredding cookie slugs.',
      evolvedSpec: {
        behavior: 'turret',
        summary: '2 heavy gingerbread cannons shredding boss armor with cocoa shock-slugs.',
        specialMechanics: ['armor_shred_25', 'boss_priority_lock'],
        stats: {
          damage: 84,
          cooldown: 4.8,
          count: 2,
          area: 36,
          pierce: 3,
          duration: 12.5,
          speed: 440,
          knockback: 125,
        },
      },
      bonusPassive: {
        id: 'synergy_biscuit_battalion_b',
        label: '+50 Max HP, +8% Armor, +12% All Damage',
        modifiers: { maxHpFlat: 50, armor: 0.08, damageMult: 0.12 },
      },
    },
  }),

  // ==========================================================================
  // ALCHEMIST +3 CLASS-EXCLUSIVE SWEET FUSIONS (6..8)
  // ==========================================================================
  kaleidoscope_sugar_beam: buildSynergy({
    id: 'kaleidoscope_sugar_beam',
    classId: 'alchemist',
    name: 'Kaleidoscope Sugar Beam',
    color: PALETTE.rose,
    requires: ['caramel_beam', 'sugar_glass_lens'],
    description:
      'Prismatic multi-ray pastel beams forged from Caramel Beam + Sugar-Glass Lens.',
    branchA: {
      role: 'SWARM',
      name: 'Prismatic Sugar Fan',
      shortTag: 'SWARM · 5-RAY SWEEP',
      color: PALETTE.rose,
      description:
        'Fires a central high-energy pastel ray plus 4 mirrored angled rays sweeping both flanks to toast wide swarms.',
      evolvedSpec: {
        behavior: 'beam',
        summary:
          'Central high-energy pastel beam + 4 mirrored sweeping flank rays that chill and toast swarms.',
        specialMechanics: ['kaleidoscope_5_ray_sweep', 'chill_on_hit', 'double_sear_tick'],
        stats: {
          damage: 78,
          cooldown: 1.58,
          count: 5,
          area: 30,
          pierce: 999,
          duration: 0.65,
          speed: 0,
          knockback: 70,
        },
      },
      bonusPassive: {
        id: 'synergy_kaleidoscope_sugar_beam_a',
        label: '+16% All Area, -8% All Cooldowns',
        modifiers: { areaMult: 0.16, cooldownReduction: 0.08 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Refracted Glaze Lance',
      shortTag: 'BOSS · PRISM CRIT',
      color: PALETTE.peachDark,
      description:
        'Central toasted sugar beam flanked by 2 tight mirrored rays with +25% crit and +25% armor shred.',
      evolvedSpec: {
        behavior: 'beam',
        summary:
          '3 converged prism sugar rays engineered to melt bosses with elevated crit and shred.',
        specialMechanics: ['kaleidoscope_3_ray_focus', 'armor_shred_25', 'crit_surge'],
        stats: {
          damage: 122,
          cooldown: 1.48,
          count: 3,
          area: 26,
          pierce: 999,
          duration: 0.62,
          speed: 0,
          knockback: 55,
        },
      },
      bonusPassive: {
        id: 'synergy_kaleidoscope_sugar_beam_b',
        label: '+16% All Damage, +12% Crit Chance',
        modifiers: { damageMult: 0.16, critChance: 0.12 },
      },
    },
  }),

  royal_jelly_swarm: buildSynergy({
    id: 'royal_jelly_swarm',
    classId: 'alchemist',
    name: 'Royal Jelly Swarm',
    projectileSprite: 'vial',
    color: PALETTE.butter,
    requires: ['honeycomb_drones', 'vanilla_censer'],
    description:
      'Homing golden nectar seekers forged from Honeycomb Seekers + Vanilla Bean Diffuser.',
    branchA: {
      role: 'SWARM',
      name: 'Golden Nectar Volley',
      shortTag: 'SWARM · 7 SEEKERS',
      color: PALETTE.butter,
      description:
        'Releases 7 homing golden honey-drops that splash slow nectar and trickle squad healing.',
      evolvedSpec: {
        behavior: 'homing',
        summary: '7 homing honey-drop seekers that slow packs and gently heal the squad.',
        specialMechanics: ['homing_heal_splash', 'chill_on_hit'],
        stats: {
          damage: 46,
          cooldown: 1.05,
          count: 7,
          area: 22,
          pierce: 2,
          duration: 2.2,
          speed: 390,
          knockback: 50,
        },
      },
      bonusPassive: {
        id: 'synergy_royal_jelly_swarm_a',
        label: '+2.0 HP/s Regen, +25% Pickup Radius',
        modifiers: { hpRegen: 2.0, pickupRadiusMult: 0.25 },
      },
    },
    branchB: {
      role: 'TEAM',
      name: 'Vanilla Honey Balm',
      shortTag: 'TEAM · SQUAD HEAL',
      color: PALETTE.cream,
      description:
        '4 rich nectar seekers grant bursts of squad healing, regen, and +20% boss vulnerability.',
      evolvedSpec: {
        behavior: 'homing',
        summary: '4 supportive honey seekers amplifying team damage and sustaining squad HP.',
        specialMechanics: ['squad_heal_pulse', 'armor_shred_20'],
        stats: {
          damage: 62,
          cooldown: 1.15,
          count: 4,
          area: 24,
          pierce: 2,
          duration: 2.3,
          speed: 420,
          knockback: 45,
        },
      },
      bonusPassive: {
        id: 'synergy_royal_jelly_swarm_b',
        label: '+2.5 HP/s Regen, +20% XP Gain, +20% Pickup Radius',
        modifiers: { hpRegen: 2.5, xpGainMult: 0.2, pickupRadiusMult: 0.2 },
      },
    },
  }),

  soda_fountain_coil: buildSynergy({
    id: 'soda_fountain_coil',
    classId: 'alchemist',
    name: 'Soda Fountain Coil',
    projectileSprite: 'vial',
    color: PALETTE.mint,
    requires: ['fizzy_soda_arc', 'gelatin_dispenser'],
    description:
      'Sparkling soda-arc dispensers forged from Fizzy Soda Arc + Gelatin Dispenser.',
    branchA: {
      role: 'SWARM',
      name: 'Sparkling Jelly Fountain',
      shortTag: 'SWARM · 3 COILS',
      color: PALETTE.mintLight,
      description:
        'Deploys 3 fizzy jelly dispensers that fire slowing fruit blobs and zap crowds with soda arcs.',
      evolvedSpec: {
        behavior: 'turret',
        summary: '3 sparkling soda dispensers slowing swarms and discharging fizzy arcs.',
        specialMechanics: ['soda_arc_chain', 'chill_on_hit'],
        stats: {
          damage: 44,
          cooldown: 4.8,
          count: 3,
          area: 30,
          pierce: 2,
          duration: 12.0,
          speed: 370,
          knockback: 55,
        },
      },
      bonusPassive: {
        id: 'synergy_soda_fountain_coil_a',
        label: '+15% All Area, -8% All Cooldowns',
        modifiers: { areaMult: 0.15, cooldownReduction: 0.08 },
      },
    },
    branchB: {
      role: 'TEAM',
      name: 'Fizz-Pop Debuff Tower',
      shortTag: 'TEAM · +25% VULN',
      color: PALETTE.mint,
      description:
        '2 pressurized soda coils rapidly apply +25% squad vulnerability to bosses and elites.',
      evolvedSpec: {
        behavior: 'turret',
        summary: '2 team-support soda towers shredding boss defenses by 25%.',
        specialMechanics: ['armor_shred_25', 'boss_priority_lock'],
        stats: {
          damage: 66,
          cooldown: 4.6,
          count: 2,
          area: 28,
          pierce: 3,
          duration: 12.5,
          speed: 420,
          knockback: 50,
        },
      },
      bonusPassive: {
        id: 'synergy_soda_fountain_coil_b',
        label: '-10% All Cooldowns, +14% All Area',
        modifiers: { cooldownReduction: 0.1, areaMult: 0.14 },
      },
    },
  }),

  // ==========================================================================
  // MOCHI BRAWLER +3 CLASS-EXCLUSIVE SWEET FUSIONS (6..8)
  // ==========================================================================
  shortcake_bastion: buildSynergy({
    id: 'shortcake_bastion',
    classId: 'mochi_brawler',
    name: 'Shortcake Bastion',
    projectileSprite: 'axe',
    color: PALETTE.mint,
    requires: ['sprinkle_chakram', 'mochi_glaze_wraps'],
    description:
      'Frosted orbiting chakram rings forged from Sprinkle Chakram + Mochi Hand Wraps.',
    branchA: {
      role: 'SWARM',
      name: 'Frosted Chakram Ring',
      shortTag: 'SWARM · GUARD ORBIT',
      color: PALETTE.mint,
      description:
        '6 wide frosted chakram discs orbit rapidly, knocking back swarms and pulsing cleave shockwaves.',
      evolvedSpec: {
        behavior: 'orbit',
        summary: '6 wide orbiting frosted chakrams that cleave crowds and preserve contact cushion.',
        specialMechanics: ['perpetual_orbit', '360_cleave_pulse', 'high_knockback'],
        stats: {
          damage: 60,
          cooldown: 1.85,
          count: 6,
          area: 112,
          pierce: 999,
          duration: 3.0,
          speed: 320,
          knockback: 140,
        },
      },
      bonusPassive: {
        id: 'synergy_shortcake_bastion_a',
        label: '+25% Contact Resist, +45 Max HP',
        modifiers: { contactResist: 0.25, maxHpFlat: 45 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Glazed Chakram Saw',
      shortTag: 'BOSS · HEAVY ORBIT',
      color: PALETTE.rose,
      description:
        '4 high-speed glazed chakrams shred boss armor (+20%) while fortifying Brawler HP.',
      evolvedSpec: {
        behavior: 'orbit',
        summary: '4 fast heavy chakram rings that shred boss defenses and boost brawling toughness.',
        specialMechanics: ['perpetual_orbit', 'armor_shred_20'],
        stats: {
          damage: 78,
          cooldown: 1.75,
          count: 4,
          area: 94,
          pierce: 999,
          duration: 3.1,
          speed: 370,
          knockback: 110,
        },
      },
      bonusPassive: {
        id: 'synergy_shortcake_bastion_b',
        label: '+30% Contact Resist, +10% Armor, +50 Max HP',
        modifiers: { contactResist: 0.3, armor: 0.1, maxHpFlat: 50 },
      },
    },
  }),

  citrus_combo_breaker: buildSynergy({
    id: 'citrus_combo_breaker',
    classId: 'mochi_brawler',
    name: 'Citrus Combo Breaker',
    projectileSprite: 'arcane',
    color: PALETTE.butter,
    requires: ['lychee_haymaker_wave', 'yuzu_adrenaline'],
    description:
      'High-crit ricocheting fruit-impact orbs forged from Lychee Bounce Orb + Yuzu Sugar Rush.',
    branchA: {
      role: 'SWARM',
      name: 'Yuzu Pinball Frenzy',
      shortTag: 'SWARM · 8 BOUNCES',
      color: PALETTE.rose,
      description:
        '4 zesty lychee-yuzu spheres ricochet 8 times through packs with rapid crits and knockback.',
      evolvedSpec: {
        behavior: 'ricochet',
        summary: '4 bouncy citrus orbs pinballing 8 times across brawling crowds.',
        specialMechanics: ['mega_ricochet', 'crit_surge'],
        stats: {
          damage: 56,
          cooldown: 0.98,
          count: 4,
          area: 24,
          pierce: 8,
          duration: 2.0,
          speed: 490,
          knockback: 80,
        },
      },
      bonusPassive: {
        id: 'synergy_citrus_combo_breaker_a',
        label: '+14% Crit Chance, -8% All Cooldowns',
        modifiers: { critChance: 0.14, cooldownReduction: 0.08 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Zesty Haymaker Slug',
      shortTag: 'BOSS · CRIT BOUNCE',
      color: PALETTE.butter,
      description:
        '2 heavy citrus impact orbs slam bosses with +25% crit and +25% armor shred.',
      evolvedSpec: {
        behavior: 'ricochet',
        summary: '2 high-crit citrus impact orbs shredding boss armor.',
        specialMechanics: ['armor_shred_25', 'crit_precision'],
        stats: {
          damage: 98,
          cooldown: 0.88,
          count: 2,
          area: 22,
          pierce: 5,
          duration: 1.9,
          speed: 550,
          knockback: 90,
        },
      },
      bonusPassive: {
        id: 'synergy_citrus_combo_breaker_b',
        label: '+16% Crit Chance, +0.3x Crit Mult',
        modifiers: { critChance: 0.16, critMultiplier: 0.3 },
      },
    },
  }),

  tropical_brawl_pit: buildSynergy({
    id: 'tropical_brawl_pit',
    classId: 'mochi_brawler',
    name: 'Tropical Brawl Pit',
    color: PALETTE.coral,
    requires: ['taro_seismic_line', 'mango_salsa_ring'],
    description:
      'Sizzling mango sparring rings with chaining taro shocks forged from Taro Shock-Snap + Mango Chili Ring.',
    branchA: {
      role: 'SWARM',
      name: 'Mango-Taro Arena',
      shortTag: 'SWARM · SHOCK RING',
      color: PALETTE.coral,
      description:
        'Drops 2 wide sizzling mango rings that slow mobs and zap everyone inside with taro chains.',
      evolvedSpec: {
        behavior: 'zone',
        summary: '2 wide spicy-sweet sparring rings pulsing taro chain shocks across crowds.',
        specialMechanics: ['ring_chain_zap', 'slow_zone'],
        stats: {
          damage: 52,
          cooldown: 2.7,
          count: 2,
          area: 132,
          pierce: 999,
          duration: 5.0,
          speed: 0,
          knockback: 70,
        },
      },
      bonusPassive: {
        id: 'synergy_tropical_brawl_pit_a',
        label: '+16% All Area, +12% All Damage',
        modifiers: { areaMult: 0.16, damageMult: 0.12 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Chili-Taro Cage Match',
      shortTag: 'BOSS · SHRED RING',
      color: PALETTE.lavender,
      description:
        'Concentrated spicy sparring ring shreds boss armor (+25%) and deals rapid sizzle damage.',
      evolvedSpec: {
        behavior: 'zone',
        summary: 'Focused high-DPS chili-taro ring shredding boss armor by 25%.',
        specialMechanics: ['armor_shred_25', 'ring_chain_zap'],
        stats: {
          damage: 74,
          cooldown: 2.5,
          count: 1,
          area: 112,
          pierce: 999,
          duration: 5.2,
          speed: 0,
          knockback: 60,
        },
      },
      bonusPassive: {
        id: 'synergy_tropical_brawl_pit_b',
        label: '+18% All Damage, +10% Crit Chance',
        modifiers: { damageMult: 0.18, critChance: 0.1 },
      },
    },
  }),
};

export const SYNERGY_LIST: readonly SynergyDef[] = Object.values(SYNERGIES);

export const EVOLUTION_BRANCH_LIST: readonly EvolutionBranchDef[] = SYNERGY_LIST.flatMap(
  (syn) => syn.branches
);

export const EVOLUTION_BRANCHES: Record<EvolutionBranchId, EvolutionBranchDef> =
  EVOLUTION_BRANCH_LIST.reduce(
    (acc, branch) => {
      acc[branch.id] = branch;
      return acc;
    },
    {} as Record<EvolutionBranchId, EvolutionBranchDef>
  );

export const EVOLUTION_BRANCH_IDS: readonly EvolutionBranchId[] = EVOLUTION_BRANCH_LIST.map(
  (b) => b.id
);

export function getSynergyDef(id: SynergyId): SynergyDef {
  return SYNERGIES[id];
}

export function getSynergiesForClass(classId: ClassId): SynergyDef[] {
  return SYNERGY_LIST.filter((s) => s.classId === classId);
}

/**
 * Finds the synergy that uses a given ability, if any.
 */
export function findSynergyForAbility(abilityId: AbilityId): SynergyDef | undefined {
  return SYNERGY_LIST.find(
    (s) => s.requires[0] === abilityId || s.requires[1] === abilityId
  );
}

export function isEvolutionBranchId(id: string): id is EvolutionBranchId {
  return Object.prototype.hasOwnProperty.call(EVOLUTION_BRANCHES, id);
}

export function getEvolutionBranchDef(
  id: EvolutionBranchId | SynergyId
): EvolutionBranchDef {
  if (isEvolutionBranchId(id)) {
    return EVOLUTION_BRANCHES[id];
  }
  return SYNERGIES[id].branches[0];
}

export function getEvolutionBranchesForSynergy(
  synergyId: SynergyId
): readonly [EvolutionBranchDef, EvolutionBranchDef] {
  return SYNERGIES[synergyId].branches;
}

export function getBranchKeyFromId(id?: EvolutionBranchId): EvolutionBranchKey {
  return id?.endsWith('_b') ? 'B' : 'A';
}

export function parseSynergyIdFromSource(sourceId: CombatSourceId): SynergyId | null {
  if (isEvolutionBranchId(sourceId)) {
    return EVOLUTION_BRANCHES[sourceId].synergyId;
  }
  if (Object.prototype.hasOwnProperty.call(SYNERGIES, sourceId)) {
    return sourceId as SynergyId;
  }
  return null;
}
