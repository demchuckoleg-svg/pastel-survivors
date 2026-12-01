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
    description: 'Giant blazing fire tornadoes forged from Sugar Bolt and Cotton Candy Gust.',
    branchA: {
      role: 'SWARM',
      name: 'Toffee Twister',
      shortTag: 'SWARM · VORTEX',
      color: PALETTE.coral,
      description:
        'Five fire tornadoes spin out from you, suck enemies in and haul them away before they blow.',
      evolvedSpec: {
        behavior: 'boomerang',
        summary:
          'Fire tornadoes spin outward and never come back, dragging whatever they catch along with them, then explode.',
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
      description: '3 giant caramel fire tornadoes pull foes in and melt frosting (+30% vuln) with high sizzle DPS.',
      evolvedSpec: {
        behavior: 'boomerang',
        summary: 'Focused giant fire tornadoes that pull foes inward, shred boss armor, and inflict heavy burn.',
        specialMechanics: ['pull_vortex', 'armor_shred_30', 'heavy_burn_dot', 'crit_surge'],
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
          area: 150,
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
          area: 96,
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
          area: 80,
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
      description:
        '8 rapid-fire homing rounds pierce and hop across whole waves, losing a bit of punch with each hop. Weak against bosses.',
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
          damage: 100,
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
    name: 'Crimson Wrecking Drop',
    color: PALETTE.coral,
    requires: ['berry_dropkick', 'tapioca_stomp'],
    description:
      'Rebounding mochi wrecking balls + berry dropkicks forged from Berry Dropkick + Mochi Wrecking Ball.',
    branchA: {
      role: 'SWARM',
      name: 'Bouncing Tapioca Orbs',
      shortTag: 'SWARM · 3 REBOUND',
      color: PALETTE.coral,
      description:
        'Launches 3 elastic mochi wrecking balls that rebound back to the Brawler, crushing packs twice.',
      evolvedSpec: {
        behavior: 'rolling_boulder',
        summary: 'Launches 3 elastic mochi wrecking balls that rebound back to the Brawler, crushing packs twice.',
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
      name: 'Meteor Stun Wrecking Ball',
      shortTag: 'BOSS · STUN + VAMP',
      color: PALETTE.roseDark,
      description:
        'Slams a colossal rebounding mochi sphere into Bosses for heavy stun and vampiric healing.',
      evolvedSpec: {
        behavior: 'rolling_boulder',
        summary: 'Slams a colossal rebounding mochi sphere into Bosses for heavy stun and vampiric healing.',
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
    name: 'Azuki Pressure Cataclysm',
    color: PALETTE.mint,
    requires: ['matcha_palm', 'red_bean_smash'],
    description:
      'Delayed chi pressure marks + red-bean craters forged from Pressure-Point Mark + Red Bean Smash.',
    branchA: {
      role: 'SWARM',
      name: 'Chain Chi Detonation',
      shortTag: 'SWARM · CHAIN MARK',
      color: PALETTE.mint,
      description:
        'Popping a pressure-point mark triggers a chain-reaction chi wave that bursts nearby mobs and spawns heal orbs.',
      evolvedSpec: {
        behavior: 'detonation_mark',
        summary: 'Popping a pressure-point mark triggers a chain-reaction chi wave that bursts nearby mobs and spawns heal orbs.',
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
      name: 'Triple-Stack Execution',
      shortTag: 'BOSS · EXEC MARK',
      color: PALETTE.coralDark,
      description:
        'Stamps triple-potency pressure marks onto Bosses for massive execution pops and guaranteed Berry Orbs.',
      evolvedSpec: {
        behavior: 'detonation_mark',
        summary: 'Stamps triple-potency pressure marks onto Bosses for massive execution pops and guaranteed Berry Orbs.',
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
    name: 'Mochi Counter-Breaker',
    color: PALETTE.peach,
    requires: ['sesame_flurry', 'syrup_counter'],
    description:
      'Vampiric elastic guard counters + sesame bursts forged from Sesame Flurry + Mochi Guard Counter.',
    branchA: {
      role: 'SWARM',
      name: 'Vortex Counter-Slam',
      shortTag: 'SWARM · PULL GUARD',
      color: PALETTE.peach,
      description:
        'Triggering Mochi Guard pulls surrounding swarms inward and stuns them with a vampiric shockwave.',
      evolvedSpec: {
        behavior: 'counter_stance',
        summary: 'Triggering Mochi Guard pulls surrounding swarms inward and stuns them with a vampiric shockwave.',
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
      name: 'True-Impact Haymaker',
      shortTag: 'BOSS · VAMP PARRY',
      color: PALETTE.butter,
      description:
        'Absorbing or completing Guard unleashes a devastating Boss-crushing haymaker + instant Berry Heal.',
      evolvedSpec: {
        behavior: 'counter_stance',
        summary: 'Absorbing or completing Guard unleashes a devastating Boss-crushing haymaker + instant Berry Heal.',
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
    name: 'Mirage Boba Nova',
    projectileSprite: 'arcane',
    color: PALETTE.lavenderDark,
    requires: ['boba_volley', 'sour_candy_core'],
    description:
      'Explosive pastel decoy clones + close-range crit forged from Mirage Macaron + Sour Candy Core.',
    branchA: {
      role: 'SWARM',
      name: 'Twin Mirage Clones',
      shortTag: 'SWARM · 2 DECOYS',
      color: PALETTE.lavenderDark,
      description:
        'Spawns twin taunting macaron decoys that lure crowds in before erupting into overlapping boba novas.',
      evolvedSpec: {
        behavior: 'tripwire_trap',
        summary: 'Spawns twin taunting macaron decoys that lure crowds in before erupting into overlapping boba novas.',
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
      name: 'Sniper Mirage Clone',
      shortTag: 'BOSS · CRIT DECOY',
      color: PALETTE.butter,
      description:
        'Deploys a decoy clone that fires rapid high-crit sugar volleys at Bosses before shattering.',
      evolvedSpec: {
        behavior: 'tripwire_trap',
        summary: 'Deploys a decoy clone that fires rapid high-crit sugar volleys at Bosses before shattering.',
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
      'Refractive laser prisms + crackling detonation marks forged from Sugar-Glass Prism + Pop-Rock Hex.',
    branchA: {
      role: 'SWARM',
      name: 'Tri-Prism Lattice',
      shortTag: 'SWARM · LASER WEB',
      color: PALETTE.rose,
      description:
        'Deploys a 3-prism pastel laser triangle that slices swarms and stamps Pop-Rock Hexes on contact.',
      evolvedSpec: {
        behavior: 'prism_relay',
        summary: 'Deploys a 3-prism pastel laser triangle that slices swarms and stamps Pop-Rock Hexes on contact.',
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
      name: 'Boss-Focus Refractor',
      shortTag: 'BOSS · FOCUS PRISM',
      color: PALETTE.peachDark,
      description:
        'Focuses all active prism lasers onto the highest-HP Boss or Elite, stacking high-crit detonation marks.',
      evolvedSpec: {
        behavior: 'prism_relay',
        summary: 'Focuses all active prism lasers onto the highest-HP Boss or Elite, stacking high-crit detonation marks.',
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
      'Elastic damage-sharing tethers + crystal refraction forged from Taffy Singularity Link + Rock Candy Prism.',
    branchA: {
      role: 'SWARM',
      name: 'Singularity Web',
      shortTag: 'SWARM · 6-TETHER',
      color: PALETTE.lavender,
      description:
        'Chains elastic tethers across up to 6 enemies, pulling packs tightly inward and shattering on kill.',
      evolvedSpec: {
        behavior: 'tether_link',
        summary: 'Chains elastic tethers across up to 6 enemies, pulling packs tightly inward and shattering on kill.',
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
      name: 'Boss Conduit Link',
      shortTag: 'BOSS · DMG SHARE',
      color: PALETTE.babyBlue,
      description:
        'Locks onto the Boss and nearby adds, amplifying Boss damage taken by +25% and sharing cleave damage.',
      evolvedSpec: {
        behavior: 'tether_link',
        summary: 'Locks onto the Boss and nearby adds, amplifying Boss damage taken by +25% and sharing cleave damage.',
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
    name: 'Orbital Frost-Lock',
    color: PALETTE.rose,
    requires: ['frosting_nova', 'wafer_scope'],
    description:
      'Orbital laser target-locks + wafer optics forged from Target-Lock Flare + Wafer Sight Lens.',
    branchA: {
      role: 'SWARM',
      name: 'Frost-Shatter Flare',
      shortTag: 'SWARM · AOE FLARE',
      color: PALETTE.rose,
      description:
        'Paints multiple enemies with orbital frost-flares that detonate in wide chilling shatter blasts.',
      evolvedSpec: {
        behavior: 'detonation_mark',
        summary: 'Paints multiple enemies with orbital frost-flares that detonate in wide chilling shatter blasts.',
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
      name: 'Execution Rail-Lock',
      shortTag: 'BOSS · CRIT LOCK',
      color: PALETTE.butter,
      description:
        'Locks an orbital crit-reticle onto the highest-HP Boss for massive armor-shredding execution damage.',
      evolvedSpec: {
        behavior: 'detonation_mark',
        summary: 'Locks an orbital crit-reticle onto the highest-HP Boss for massive armor-shredding execution damage.',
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
      'Laser tripwire webs + rebounding jawbreakers forged from Pinball Jawbreaker + Peppermint Tripwire.',
    branchA: {
      role: 'SWARM',
      name: 'Zig-Zag Laser Web',
      shortTag: 'SWARM · TRIPWIRES',
      color: PALETTE.coral,
      description:
        'Lays multi-segment peppermint laser tripwires that snap-detonate whole waves crossing them.',
      evolvedSpec: {
        behavior: 'tripwire_trap',
        summary: 'Lays multi-segment peppermint laser tripwires that snap-detonate whole waves crossing them.',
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
      name: 'Claymore Shrapnel Cone',
      shortTag: 'BOSS · SHRAPNEL',
      color: PALETTE.peach,
      description:
        'Snapping a tripwire fires a directional shrapnel cone + rebounding pinball jawbreaker into Bosses.',
      evolvedSpec: {
        behavior: 'tripwire_trap',
        summary: 'Snapping a tripwire fires a directional shrapnel cone + rebounding pinball jawbreaker into Bosses.',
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
      'Rooting taffy bolas + agile stride forged from Bola Snare + Cinnamon Stride.',
    branchA: {
      role: 'SWARM',
      name: 'Cinnamon Root Web',
      shortTag: 'SWARM · ROOT NET',
      color: PALETTE.mint,
      description:
        'Tosses wide cinnamon bolas that root packs in place and yank nearby swarmers into the knot.',
      evolvedSpec: {
        behavior: 'tether_link',
        summary: 'Tosses wide cinnamon bolas that root packs in place and yank nearby swarmers into the knot.',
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
      name: 'Hunter Tether Shred',
      shortTag: 'BOSS · ARMOR SHRED',
      color: PALETTE.coralDark,
      description:
        'Binds the Boss with a cinnamon tether that shreds armor by +25% and boosts Ranger agility.',
      evolvedSpec: {
        behavior: 'tether_link',
        summary: 'Binds the Boss with a cinnamon tether that shreds armor by +25% and boosts Ranger agility.',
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
      'Physical candy barricades + fluffy armor forged from Sponge Cake Padding + Nougat Barricade.',
    branchA: {
      role: 'SWARM',
      name: 'Spiked Wafer Ring',
      shortTag: 'SWARM · BARRICADE',
      color: PALETTE.peachDark,
      description:
        'Slams down twin spiked nougat barricades that block, bounce, and bruise advancing swarms.',
      evolvedSpec: {
        behavior: 'tripwire_trap',
        summary: 'Slams down twin spiked nougat barricades that block, bounce, and bruise advancing swarms.',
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
      name: 'Mirror Bulwark Wall',
      shortTag: 'BOSS · REFLECT WALL',
      color: PALETTE.creamDark,
      description:
        'Raises a fortified reflective barricade that blocks projectiles and reflects heavy damage at Bosses.',
      evolvedSpec: {
        behavior: 'tripwire_trap',
        summary: 'Raises a fortified reflective barricade that blocks projectiles and reflects heavy damage at Bosses.',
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
    name: 'Royal Siege Boulder',
    projectileSprite: 'spear',
    color: PALETTE.butterDark,
    requires: ['caramel_lance_volley', 'nougat_gauntlets'],
    description:
      'Crushing rolling boulders + powerhouse gauntlets forged from Rolling Jawbreaker + Nougat Gauntlets.',
    branchA: {
      role: 'SWARM',
      name: 'Triple Bowling Glaze',
      shortTag: 'SWARM · 3 BOULDERS',
      color: PALETTE.butterDark,
      description:
        'Bowls 3 lane-clearing caramel jawbreaker boulders that grow larger with every foe flattened.',
      evolvedSpec: {
        behavior: 'rolling_boulder',
        summary: 'Bowls 3 lane-clearing caramel jawbreaker boulders that grow larger with every foe flattened.',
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
      name: 'Colossal Siege Boulder',
      shortTag: 'BOSS · SIEGE CRUSH',
      color: PALETTE.peach,
      description:
        'Launches one gigantic armor-cracking siege boulder that stuns and shreds Bosses on impact.',
      evolvedSpec: {
        behavior: 'rolling_boulder',
        summary: 'Launches one gigantic armor-cracking siege boulder that stuns and shreds Bosses on impact.',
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
    name: 'Royal Aegis Banner',
    projectileSprite: 'hammer',
    color: PALETTE.butter,
    requires: ['gingerbread_sentry', 'choco_bell_chime'],
    description:
      'Projectile-blocking pastry banners + golden riposte forged from Waffle Rally Banner + Riposte Parry.',
    branchA: {
      role: 'SWARM',
      name: 'Taunting War Standard',
      shortTag: 'SWARM · TAUNT BANNER',
      color: PALETTE.peachDark,
      description:
        'Plants a royal standard that intercepts enemy projectiles and pulses taunting shockwaves.',
      evolvedSpec: {
        behavior: 'rally_banner',
        summary: 'Plants a royal standard that intercepts enemy projectiles and pulses taunting shockwaves.',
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
      name: 'Aegis Sanctuary Dome',
      shortTag: 'TEAM · PROJ SHIELD',
      color: PALETTE.butter,
      description:
        'Projects a wide projectile-deleting banner dome granting nearby allies +22% DR and periodic shields.',
      evolvedSpec: {
        behavior: 'rally_banner',
        summary: 'Projects a wide projectile-deleting banner dome granting nearby allies +22% DR and periodic shields.',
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
    name: 'Kaleidoscope Catalyst',
    color: PALETTE.rose,
    requires: ['caramel_beam', 'sugar_glass_lens'],
    description:
      'Debuff-detonating glaze marks + spun-sugar optics forged from Catalyst Pop + Sugar-Glass Lens.',
    branchA: {
      role: 'SWARM',
      name: 'Chain Catalyst Cascade',
      shortTag: 'SWARM · CHAIN POP',
      color: PALETTE.rose,
      description:
        'Marks whole slowed packs; detonating one enemy triggers a cascading chain-reaction across nearby foes.',
      evolvedSpec: {
        behavior: 'detonation_mark',
        summary:
          'Marks whole slowed packs; detonating one enemy triggers a cascading chain-reaction across nearby foes.',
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
      name: 'Prismatic Boss Melt',
      shortTag: 'BOSS · DEBUFF BURST',
      color: PALETTE.peachDark,
      description:
        'Detonates active slow, acid, and burn stacks on Bosses for huge prismatic burst damage.',
      evolvedSpec: {
        behavior: 'detonation_mark',
        summary:
          'Detonates active slow, acid, and burn stacks on Bosses for huge prismatic burst damage.',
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
    name: 'Royal Jelly Escort',
    projectileSprite: 'vial',
    color: PALETTE.butter,
    requires: ['honeycomb_drones', 'vanilla_censer'],
    description:
      'Ally-orbiting honeybees + bakery aroma forged from Honeybee Escort + Vanilla Bean Diffuser.',
    branchA: {
      role: 'SWARM',
      name: 'Squad Honeybee Guard',
      shortTag: 'SWARM · ALLY BEES',
      color: PALETTE.butter,
      description:
        'Dispatches orbiting honeybee swarms to protect allies, intercepting close mobs and pulsing shields.',
      evolvedSpec: {
        behavior: 'rally_banner',
        summary: 'Dispatches orbiting honeybee swarms to protect allies, intercepting close mobs and pulsing shields.',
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
      name: 'Haste Nectar Escort',
      shortTag: 'TEAM · +20% HASTE',
      color: PALETTE.cream,
      description:
        'Empowers escorted allies with shields, steady nectar regen, and +20% attack speed.',
      evolvedSpec: {
        behavior: 'rally_banner',
        summary: 'Empowers escorted allies with shields, steady nectar regen, and +20% attack speed.',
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
    name: 'Alchemical Syphon Coil',
    projectileSprite: 'vial',
    color: PALETTE.mint,
    requires: ['fizzy_soda_arc', 'gelatin_dispenser'],
    description:
      'HP-draining syphon tethers + splitting soda flasks forged from Fizzy Chain-Flask + Alchemical Syphon.',
    branchA: {
      role: 'SWARM',
      name: 'Tri-Syphon Fountain',
      shortTag: 'SWARM · 3 TETHERS',
      color: PALETTE.mintLight,
      description:
        'Syphons up to 3 enemies simultaneously, pulsing continuous squad-wide strawberry regen.',
      evolvedSpec: {
        behavior: 'tether_link',
        summary: 'Syphons up to 3 enemies simultaneously, pulsing continuous squad-wide strawberry regen.',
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
      name: 'Boss Acid Conduit',
      shortTag: 'BOSS · +20% VULN',
      color: PALETTE.mint,
      description:
        'Locks a concentrated syphon beam onto the Boss, amplifying squad damage taken by +20% while healing allies.',
      evolvedSpec: {
        behavior: 'tether_link',
        summary: 'Locks a concentrated syphon beam onto the Boss, amplifying squad damage taken by +20% while healing allies.',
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
    name: 'Citrus Phantom Combo',
    projectileSprite: 'arcane',
    color: PALETTE.butter,
    requires: ['lychee_haymaker_wave', 'yuzu_adrenaline'],
    description:
      'Punch-mimicking afterimages + yuzu adrenaline forged from Phantom Afterimage + Yuzu Sugar Rush.',
    branchA: {
      role: 'SWARM',
      name: 'Twin Echo Brawlers',
      shortTag: 'SWARM · 2 CLONES',
      color: PALETTE.rose,
      description:
        'Leaves 2 glowing mochi afterimages that unleash rapid mimicking shock-punches into nearby crowds.',
      evolvedSpec: {
        behavior: 'prism_relay',
        summary: 'Leaves 2 glowing mochi afterimages that unleash rapid mimicking shock-punches into nearby crowds.',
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
      name: 'Crit-Echo Finisher',
      shortTag: 'BOSS · +40% CRIT',
      color: PALETTE.butter,
      description:
        'Phantom afterimages focus Bosses with +40% crit damage combo finishers and Berry Lifesteal.',
      evolvedSpec: {
        behavior: 'prism_relay',
        summary: 'Phantom afterimages focus Bosses with +40% crit damage combo finishers and Berry Lifesteal.',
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
    name: 'Crimson Leech Tether',
    color: PALETTE.coral,
    requires: ['taro_seismic_line', 'mango_salsa_ring'],
    description:
      'Vampiric berry tethers + taro leech bats forged from Taro Leech Bats + Blood-Berry Tether.',
    branchA: {
      role: 'SWARM',
      name: 'Tri-Vamp Tether Swarm',
      shortTag: 'SWARM · 3 DRAINS',
      color: PALETTE.coral,
      description:
        'Latches crimson berry tethers onto 3 foes at once, flooding the Brawler with zipping Berry Heal Orbs.',
      evolvedSpec: {
        behavior: 'tether_link',
        summary: 'Latches crimson berry tethers onto 3 foes at once, flooding the Brawler with zipping Berry Heal Orbs.',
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
      name: 'Crimson Boss Drain',
      shortTag: 'BOSS · 2x DRAIN',
      color: PALETTE.lavender,
      description:
        'Locks a heavy vampiric tether onto the Boss for 2x drain rate and +25% melee damage.',
      evolvedSpec: {
        behavior: 'tether_link',
        summary: 'Locks a heavy vampiric tether onto the Boss for 2x drain rate and +25% melee damage.',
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
  // ==========================================================================
  // SHINOBI SYNERGIES (8) — movement-driven fusions
  // ==========================================================================
  tailwind_barrage: buildSynergy({
    id: 'tailwind_barrage',
    classId: 'shinobi',
    name: 'Pocky Tailwind Barrage',
    projectileSprite: 'kunai',
    color: PALETTE.rose,
    requires: ['sakura_kunai', 'mint_wind_fan'],
    description: 'Sprint-fed kunai storms forged from Pocky Kunai + Mint Tailwind Fan. Hits harder the faster you run.',
    branchA: {
      role: 'SWARM',
      name: 'Thousand Pocky Volley',
      shortTag: 'SWARM · SPRINT FAN',
      color: PALETTE.rose,
      description: 'A wide 9-kunai fan at the nearest foe, each piercing twice. Up to +60% damage at full sprint.',
      evolvedSpec: {
        behavior: 'projectile',
        summary: '9 piercing kunai in a wide fan, scaled by run speed.',
        specialMechanics: ['speed_scaled_damage', 'wide_spread'],
        stats: { damage: 25, cooldown: 0.62, count: 9, area: 10, pierce: 3, duration: 1.3, speed: 620, knockback: 20 },
      },
      bonusPassive: {
        id: 'synergy_tailwind_barrage_a',
        label: '+12% Move Speed, +10% All Damage',
        modifiers: { moveSpeedMult: 0.12, damageMult: 0.1 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Mint Gale Guillotine',
      shortTag: 'BOSS · TAILWIND',
      color: PALETTE.mint,
      description: 'Two giant mint fans inherit your sprint and shred bosses (+25% armor shred) on the way out and back.',
      evolvedSpec: {
        behavior: 'boomerang',
        summary: '2 huge sprint-boosted boomerang fans with crit and armor shred.',
        specialMechanics: ['speed_scaled_damage', 'armor_shred_25', 'crit_precision'],
        stats: { damage: 96, cooldown: 0.95, count: 2, area: 34, pierce: 999, duration: 1.7, speed: 440, knockback: 30 },
      },
      bonusPassive: {
        id: 'synergy_tailwind_barrage_b',
        label: '+12% Crit Chance, +12% All Damage',
        modifiers: { critChance: 0.12, damageMult: 0.12 },
      },
    },
  }),

  crescent_chain_dance: buildSynergy({
    id: 'crescent_chain_dance',
    classId: 'shinobi',
    name: 'Licorice Crescent Dance',
    color: PALETTE.coral,
    requires: ['crescent_slash', 'licorice_kusarigama'],
    description: 'Pivot cuts and chain-sickle whirls forged from Wafer Crescent Slash + Licorice Kusarigama.',
    branchA: {
      role: 'SWARM',
      name: 'Licorice Whirl Waltz',
      shortTag: 'SWARM · DRIFT WHIRL',
      color: PALETTE.slate,
      description: 'Constant double 360° chain whirls that grow up to 40% wider while you curve and circle.',
      evolvedSpec: {
        behavior: 'melee_arc',
        summary: '2 full-circle sickle whirls, widened by turning.',
        specialMechanics: ['curvature_scaled_area', 'full_circle'],
        stats: { damage: 26, cooldown: 0.95, count: 2, area: 110, pierce: 999, duration: 0.3, speed: 0, knockback: 70 },
      },
      bonusPassive: {
        id: 'synergy_crescent_chain_dance_a',
        label: '+14% All Area, +10% All Damage',
        modifiers: { areaMult: 0.14, damageMult: 0.1 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Wafer Iaido Pivot',
      shortTag: 'BOSS · PIVOT CRIT',
      color: PALETTE.coral,
      description: 'Every sharp turn draws a huge triple crescent in your new heading with +30% crit chance.',
      evolvedSpec: {
        behavior: 'melee_arc',
        summary: 'Pivot-triggered triple crescent with heavy crit.',
        specialMechanics: ['pivot_trigger', 'crit_precision', 'armor_shred_25'],
        stats: { damage: 150, cooldown: 0.55, count: 3, area: 112, pierce: 999, duration: 0.22, speed: 0, knockback: 60 },
      },
      bonusPassive: {
        id: 'synergy_crescent_chain_dance_b',
        label: '+0.35x Crit Mult, +10% Crit Chance',
        modifiers: { critMultiplier: 0.35, critChance: 0.1 },
      },
    },
  }),

  vanishing_act: buildSynergy({
    id: 'vanishing_act',
    classId: 'shinobi',
    name: 'Cotton Candy Vanish',
    color: PALETTE.lavender,
    requires: ['smoke_bomb', 'kawarimi_log'],
    description: 'Smoke-and-substitution escapes forged from Cotton Candy Smoke Bomb + Swiss Roll Swap.',
    branchA: {
      role: 'SWARM',
      name: 'Spun Sugar Smokescreen',
      shortTag: 'SWARM · FLICK SMOKE',
      color: PALETTE.lavenderLight,
      description: 'Every Flick Hop leaves a big blinding cloud at both ends of the blink that slows and Melts foes.',
      evolvedSpec: {
        behavior: 'zone',
        summary: 'Two big smoke clouds per Flick Hop.',
        specialMechanics: ['flick_trigger', 'double_cloud', 'melt_zone'],
        stats: { damage: 10, cooldown: 2.0, count: 2, area: 100, pierce: 999, duration: 3.0, speed: 0, knockback: 0 },
      },
      bonusPassive: {
        id: 'synergy_vanishing_act_a',
        label: '-12% All Cooldowns, +8% Move Speed',
        modifiers: { cooldownReduction: 0.12, moveSpeedMult: 0.08 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Exploding Swiss Roll',
      shortTag: 'BOSS · COUNTER',
      color: PALETTE.peachDark,
      description: 'A near-permanent substitution stance whose log blast hits bosses for massive armor-shredding damage.',
      evolvedSpec: {
        behavior: 'counter_stance',
        summary: 'Fast-rearming substitution stance with a huge counter-blast.',
        specialMechanics: ['counter_trigger', 'armor_shred_25'],
        stats: { damage: 190, cooldown: 1.8, count: 1, area: 140, pierce: 999, duration: 2.6, speed: 0, knockback: 180 },
      },
      bonusPassive: {
        id: 'synergy_vanishing_act_b',
        label: '+30 Max HP, +12% All Damage',
        modifiers: { maxHpFlat: 30, damageMult: 0.12 },
      },
    },
  }),

  dango_shadow_army: buildSynergy({
    id: 'dango_shadow_army',
    classId: 'shinobi',
    name: 'Dango Shadow Army',
    projectileSprite: 'kunai',
    color: PALETTE.periwinkle,
    requires: ['shadow_clone', 'silent_steps'],
    description: 'A squad of Flick afterimages forged from Jelly Afterimage + Marshmallow Tabi.',
    branchA: {
      role: 'SWARM',
      name: 'Jelly Legion',
      shortTag: 'SWARM · 3 CLONES',
      color: PALETTE.periwinkle,
      description: 'Every Flick Hop leaves 3 clones fanning kunai at nearby crowds (up to 6 at once).',
      evolvedSpec: {
        behavior: 'turret',
        summary: '3 kunai-throwing clones per Flick Hop.',
        specialMechanics: ['flick_trigger', 'triple_clone'],
        stats: { damage: 30, cooldown: 1.0, count: 3, area: 330, pierce: 1, duration: 5.0, speed: 560, knockback: 14 },
      },
      bonusPassive: {
        id: 'synergy_dango_shadow_army_a',
        label: '+10% Move Speed, -8% All Cooldowns',
        modifiers: { moveSpeedMult: 0.1, cooldownReduction: 0.08 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Twin Dango Shades',
      shortTag: 'BOSS · MIRROR',
      color: PALETTE.periwinkleDark,
      description: 'Every Flick Hop leaves one elite clone whose heavy kunai lock onto bosses and elites.',
      evolvedSpec: {
        behavior: 'turret',
        summary: 'A heavy boss-hunting clone per Flick Hop.',
        specialMechanics: ['flick_trigger', 'boss_priority_lock', 'crit_precision'],
        stats: { damage: 78, cooldown: 1.0, count: 1, area: 380, pierce: 2, duration: 6.0, speed: 640, knockback: 10 },
      },
      bonusPassive: {
        id: 'synergy_dango_shadow_army_b',
        label: '+12% Crit Chance, +12% All Damage',
        modifiers: { critChance: 0.12, damageMult: 0.12 },
      },
    },
  }),

  death_blossom: buildSynergy({
    id: 'death_blossom',
    classId: 'shinobi',
    name: 'Sakura Mochi Blossom',
    color: PALETTE.periwinkle,
    requires: ['death_mark', 'shadow_strike'],
    description:
      'Vanish into the shadows and assassinate from nowhere. Forged from Yuzu Death Mark + Meringue Drop Strike.',
    branchA: {
      role: 'SWARM',
      name: 'Hundred Sprinkle Waltz',
      shortTag: 'SWARM · 50 COMBO VANISH',
      color: PALETTE.periwinkle,
      description:
        'At a 50 Hop Combo you vanish (untargetable 2s) and blink between every foe in range, spreading cuts across the crowd. Cuts execute non-bosses under 25% HP.',
      evolvedSpec: {
        behavior: 'strike',
        summary: 'Combo-triggered untargetable shadow flurry spread across every foe in range.',
        specialMechanics: ['combo_trigger', 'untargetable', 'shadow_flurry', 'execute_25'],
        stats: { damage: 95, cooldown: 9.0, count: 20, area: 320, pierce: 999, duration: 2.0, speed: 0, knockback: 20 },
      },
      bonusPassive: {
        id: 'synergy_death_blossom_a',
        label: '+14% All Damage, +8% Move Speed',
        modifiers: { damageMult: 0.14, moveSpeedMult: 0.08 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Yuzu Requiem',
      shortTag: 'BOSS · EXPOSE VANISH',
      color: PALETTE.periwinkleDark,
      description:
        'Exposing an elite/boss (all 4 Soft Spots) makes you vanish (untargetable 2s) and pour every cut into that one target, each also dealing 0.4% of its current HP.',
      evolvedSpec: {
        behavior: 'strike',
        summary: 'Expose-triggered untargetable flurry focused on one boss/elite.',
        specialMechanics: ['expose_trigger', 'untargetable', 'shadow_flurry', 'current_hp_cuts'],
        stats: { damage: 140, cooldown: 7.0, count: 14, area: 320, pierce: 999, duration: 2.0, speed: 0, knockback: 10 },
      },
      bonusPassive: {
        id: 'synergy_death_blossom_b',
        label: '+0.4x Crit Mult, +8% Crit Chance',
        modifiers: { critMultiplier: 0.4, critChance: 0.08 },
      },
    },
  }),

  fortune_minefield: buildSynergy({
    id: 'fortune_minefield',
    classId: 'shinobi',
    name: 'Fortune Minefield',
    color: PALETTE.butter,
    requires: ['caltrop_sprinkles', 'paper_bomb'],
    description: 'Kite-laid explosives forged from Caltrop Sprinkles + Fortune Cookie Bomb.',
    branchA: {
      role: 'SWARM',
      name: 'Sprinkle Mine Trail',
      shortTag: 'SWARM · DISTANCE MINES',
      color: PALETTE.rose,
      description: 'Every ~100 px travelled drops a paper-bomb mine that blasts the first pursuer to step on it.',
      evolvedSpec: {
        behavior: 'zone',
        summary: 'Distance-laid exploding caltrop mines.',
        specialMechanics: ['distance_trigger', 'explosive_mines'],
        stats: { damage: 50, cooldown: 0.35, count: 1, area: 70, pierce: 999, duration: 6.0, speed: 0, knockback: 90 },
      },
      bonusPassive: {
        id: 'synergy_fortune_minefield_a',
        label: '+12% All Area, +10% All Damage',
        modifiers: { areaMult: 0.12, damageMult: 0.1 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Grand Fortune Cookie Detonation',
      shortTag: 'BOSS · STOP BLAST',
      color: PALETTE.butterDark,
      description: 'Stopping after a sprint plants one enormous fortune bomb that shreds bosses. Faster sprints, bigger booms.',
      evolvedSpec: {
        behavior: 'projectile',
        summary: 'Stop-triggered huge blast scaled by sprint speed.',
        specialMechanics: ['stop_trigger', 'speed_scaled_damage', 'armor_shred_25'],
        stats: { damage: 320, cooldown: 0.9, count: 1, area: 120, pierce: 0, duration: 0.6, speed: 0, knockback: 160 },
      },
      bonusPassive: {
        id: 'synergy_fortune_minefield_b',
        label: '+18% All Damage, +6% Crit Chance',
        modifiers: { damageMult: 0.18, critChance: 0.06 },
      },
    },
  }),

  razor_slipstream: buildSynergy({
    id: 'razor_slipstream',
    classId: 'shinobi',
    name: 'Ribbon Candy Razor',
    color: PALETTE.lavender,
    requires: ['slipstream_ribbon', 'close_call'],
    description: 'A danger-fed razor wake forged from Ribbon Candy Slipstream + Pop-Rock Close Call.',
    branchA: {
      role: 'SWARM',
      name: 'Spun Sugar Wake',
      shortTag: 'SWARM · WIDE WAKE',
      color: PALETTE.lavender,
      description: 'A wide, long razor ribbon trails you everywhere, slowing and slicing everything you lead through it.',
      evolvedSpec: {
        behavior: 'dash',
        summary: 'Wide, long-lasting slowing ribbon trail.',
        specialMechanics: ['distance_trail', 'trail_chill'],
        stats: { damage: 26, cooldown: 0.25, count: 1, area: 34, pierce: 999, duration: 3.0, speed: 0, knockback: 0 },
      },
      bonusPassive: {
        id: 'synergy_razor_slipstream_a',
        label: '+10% Move Speed, +12% All Area',
        modifiers: { moveSpeedMult: 0.1, areaMult: 0.12 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Rock Candy Edge',
      shortTag: 'BOSS · FOCUS EDGE',
      color: PALETTE.butter,
      description: 'The ribbon deals +12% damage per Focus stack and grazes build Focus twice as fast.',
      evolvedSpec: {
        behavior: 'dash',
        summary: 'Focus-scaled razor ribbon; double Focus gain.',
        specialMechanics: ['distance_trail', 'focus_scaled_damage'],
        stats: { damage: 34, cooldown: 0.25, count: 1, area: 24, pierce: 999, duration: 2.0, speed: 0, knockback: 0 },
      },
      bonusPassive: {
        id: 'synergy_razor_slipstream_b',
        label: '+12% Crit Chance, +0.25x Crit Mult',
        modifiers: { critChance: 0.12, critMultiplier: 0.25 },
      },
    },
  }),

  sakura_snare_storm: buildSynergy({
    id: 'sakura_snare_storm',
    classId: 'shinobi',
    name: 'Black Sesame Snare Storm',
    projectileSprite: 'kunai',
    color: PALETTE.coralLight,
    requires: ['petal_storm', 'ink_snare'],
    description: 'Loop-and-lasso petal storms forged from Sakura Mochi Loop + Black Sesame Snare.',
    branchA: {
      role: 'SWARM',
      name: 'Taffy Cyclone Lasso',
      shortTag: 'SWARM · LOOP STORM',
      color: PALETTE.coralLight,
      description: 'Completing a loop drops a huge petal storm in your circle and ink-roots everything caught inside.',
      evolvedSpec: {
        behavior: 'rain',
        summary: 'Loop-triggered petal storm with mass root.',
        specialMechanics: ['loop_trigger', 'mass_root'],
        stats: { damage: 52, cooldown: 1.2, count: 16, area: 40, pierce: 999, duration: 0.3, speed: 0, knockback: 10 },
      },
      bonusPassive: {
        id: 'synergy_sakura_snare_storm_a',
        label: '+14% All Area, +10% All Damage',
        modifiers: { areaMult: 0.14, damageMult: 0.1 },
      },
    },
    branchB: {
      role: 'BOSS',
      name: 'Sesame Lasso Execution',
      shortTag: 'BOSS · TETHER',
      color: PALETTE.slateDark,
      description: 'Lashes the biggest foe you brush past with a heavy ink chain that shreds armor and drags it behind you.',
      evolvedSpec: {
        behavior: 'tether_link',
        summary: 'Heavy brush-triggered armor-shredding tether.',
        specialMechanics: ['brush_trigger', 'armor_shred_25', 'boss_priority_lock'],
        stats: { damage: 44, cooldown: 1.4, count: 2, area: 70, pierce: 999, duration: 3.0, speed: 0, knockback: 0 },
      },
      bonusPassive: {
        id: 'synergy_sakura_snare_storm_b',
        label: '+16% All Damage, +8% Crit Chance',
        modifiers: { damageMult: 0.16, critChance: 0.08 },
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
