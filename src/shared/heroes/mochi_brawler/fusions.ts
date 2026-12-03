/** Mochi Brawler fusions (synergy evolutions), each with Branch A and Branch B. */
import { PALETTE } from '../../data/palette';
import type { SynergyDef, SynergyId } from '../../data/types';
import { buildSynergy } from '../builders';

/** Mochi Brawler Synergies (5) */
export const MOCHI_BRAWLER_FUSIONS = {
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
      'Vampiric elastic guard counters + sesame bursts forged from Sesame Flurry + Mochi Ice Guard.',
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
          cooldown: 22.4,
          minCooldown: 20,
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
          cooldown: 22.4,
          minCooldown: 20,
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

} satisfies Partial<Record<SynergyId, SynergyDef>>;

/** Mochi Brawler +3 Class-Exclusive Sweet Fusions (6..8) */
export const MOCHI_BRAWLER_SWEET_FUSIONS = {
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
      'Punch-mimicking afterimages + yuzu adrenaline forged from Lychee Sorbet Afterimage + Yuzu Sugar Rush.',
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
} satisfies Partial<Record<SynergyId, SynergyDef>>;
