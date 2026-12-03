import { PALETTE } from './palette';
import type { ArtifactDef, ArtifactId, ClassId } from './types';

/**
 * Unified 19-Artifact Shared Pool (no class or boss drop restrictions)
 * plus the fallback relic granted once a player owns all 19 artifacts.
 */
export const ARTIFACTS: Record<ArtifactId, ArtifactDef> = {
  // ==========================================================================
  // 1-6: MERGED CORE ARTIFACTS (SHARED POOL)
  // ==========================================================================
  prismatic_focus: {
    id: 'prismatic_focus',
    classId: 'any',
    name: 'Prismatic Focus',
    iconId: 'prismatic_focus',
    color: PALETTE.lavender,
    description: '+25% All Area and +15% Crit Chance.',
    passive: {
      id: 'artifact_prismatic_focus',
      label: '+25% All Area, +15% Crit Chance',
      modifiers: {
        areaMult: 0.25,
        critChance: 0.15,
      },
    },
  },

  mana_conduit: {
    id: 'mana_conduit',
    classId: 'any',
    name: 'Mana Conduit',
    iconId: 'mana_conduit',
    color: PALETTE.rose,
    description: '+35% XP Gain and +18% All Damage.',
    passive: {
      id: 'artifact_mana_conduit',
      label: '+35% XP Gain, +18% All Damage',
      modifiers: {
        xpGainMult: 0.35,
        damageMult: 0.18,
      },
    },
  },

  quicksilver_quiver: {
    id: 'quicksilver_quiver',
    classId: 'any',
    name: 'Quicksilver Quiver',
    iconId: 'quicksilver_quiver',
    color: PALETTE.mint,
    description: '-20% All Cooldowns and +15% Move Speed.',
    passive: {
      id: 'artifact_quicksilver_quiver',
      label: '-20% All Cooldowns, +15% Move Speed',
      modifiers: {
        cooldownReduction: 0.2,
        moveSpeedMult: 0.15,
      },
    },
  },

  valkyrie_crest: {
    id: 'valkyrie_crest',
    classId: 'any',
    name: 'Valkyrie Crest',
    iconId: 'valkyrie_crest',
    color: PALETTE.butterLight,
    description: '+45 Max HP, +2 HP/s Regen, and +10% Armor.',
    passive: {
      id: 'artifact_valkyrie_crest',
      label: '+45 Max HP, +2 HP/s Regen, +10% Armor',
      modifiers: {
        maxHpFlat: 45,
        hpRegen: 2,
        armor: 0.1,
      },
    },
  },

  retribution_aegis: {
    id: 'retribution_aegis',
    classId: 'any',
    name: 'Retribution Aegis',
    iconId: 'retribution_aegis',
    color: PALETTE.coral,
    description:
      'Taking damage unleashes a pastel shockwave and grants +25% All Damage for 4s.',
    passive: {
      id: 'artifact_retribution_aegis',
      label: 'On Hit: Pastel Shockwave & +25% Damage (4s)',
      modifiers: {},
    },
    specialEffect: 'retribution_shockwave',
  },

  aether_alembic: {
    id: 'aether_alembic',
    classId: 'any',
    name: 'Aether Alembic',
    iconId: 'aether_alembic',
    color: PALETTE.mint,
    description:
      '+1.5 HP/s Regen and +18% All Area. Excess healing converts into capped pastel shield HP.',
    passive: {
      id: 'artifact_aether_alembic',
      label: '+1.5 HP/s Regen, +18% Area (Overheal -> Shield)',
      modifiers: {
        hpRegen: 1.5,
        areaMult: 0.18,
      },
    },
    specialEffect: 'overheal_to_shield',
  },

  // ==========================================================================
  // 7-16: NEW PASTEL ARTIFACTS (SHARED POOL)
  // ==========================================================================
  prism_sugar_lens: {
    id: 'prism_sugar_lens',
    classId: 'any',
    name: 'Prism Sugar Lens',
    iconId: 'prism_sugar_lens',
    color: PALETTE.babyBlue,
    description: '+1 Projectile Pierce and +15% damage to enemies more than 350 px away.',
    passive: {
      id: 'artifact_prism_sugar_lens',
      label: '+1 Pierce, +15% Long-Range Damage (>350 px)',
      modifiers: {
        pierceBonus: 1,
      },
    },
    specialEffect: 'long_range_damage',
  },

  whipped_mirage_bell: {
    id: 'whipped_mirage_bell',
    classId: 'any',
    name: 'Whipped Mirage Bell',
    iconId: 'whipped_mirage_bell',
    color: PALETTE.creamDark,
    description: 'Every 6th weapon activation triggers a non-recursive echo cast at 60% damage.',
    passive: {
      id: 'artifact_whipped_mirage_bell',
      label: 'Every 6th Weapon Cast: 60% Damage Echo',
      modifiers: {},
    },
    specialEffect: 'echo_cast_every_6th',
  },

  sour_lemon_battery: {
    id: 'sour_lemon_battery',
    classId: 'any',
    name: 'Sour Lemon Battery',
    iconId: 'sour_lemon_battery',
    color: PALETTE.butter,
    description:
      '15% chance on hit to arc lightning to 2 nearby enemies for 35% weapon damage. +15% Fizzy Damage.',
    passive: {
      id: 'artifact_sour_lemon_battery',
      label: '15% On Hit: Chain Lightning (2 targets, 35% DMG), +15% Fizzy Damage',
      modifiers: {
        fizzyDamage: 0.15,
      },
    },
    specialEffect: 'lemon_chain_lightning',
  },

  caramelized_hourglass: {
    id: 'caramelized_hourglass',
    classId: 'any',
    name: 'Caramelized Hourglass',
    iconId: 'caramelized_hourglass',
    color: PALETTE.peach,
    description:
      'Party-wide Melt: every distinct status on an enemy (chill/slow, freeze, burn, stun) amplifies ALL party damage by +15% instead of +5%, and debuffs last 25% longer.',
    passive: {
      id: 'artifact_caramelized_hourglass',
      label: 'Melt +15% per Status (from +5%) & +25% Debuff Duration',
      modifiers: {},
    },
    specialEffect: 'debuff_amp_and_duration',
  },

  marshmallow_cushion: {
    id: 'marshmallow_cushion',
    classId: 'any',
    name: 'Marshmallow Cushion',
    iconId: 'marshmallow_cushion',
    color: PALETTE.rose,
    description:
      '+15% Max HP; reduces single hits exceeding 25% Max HP by 35% (10s internal cooldown).',
    passive: {
      id: 'artifact_marshmallow_cushion',
      label: '+15% Max HP, -35% Heavy Hit Damage (10s CD)',
      modifiers: {
        maxHpMult: 0.15,
      },
    },
    specialEffect: 'heavy_hit_cushion',
  },

  strawberry_jam_jar: {
    id: 'strawberry_jam_jar',
    classId: 'any',
    name: 'Strawberry Jam Jar',
    iconId: 'strawberry_jam_jar',
    color: PALETTE.coral,
    description:
      'Damaging bosses or killing elites spawns a Jam Droplet healing 4 HP on pickup (3s cooldown). +6 Sugar and +15% Fruity Damage.',
    passive: {
      id: 'artifact_strawberry_jam_jar',
      label: 'Boss Hit / Elite Kill: 4 HP Jam Droplet (3s CD), +6 Sugar, +15% Fruity Damage',
      modifiers: {
        sugarFlat: 6,
        fruityDamage: 0.15,
      },
    },
    specialEffect: 'jam_droplet_spawner',
  },

  velvet_ribbon_compass: {
    id: 'velvet_ribbon_compass',
    classId: 'any',
    name: 'Velvet Ribbon Compass',
    iconId: 'velvet_ribbon_compass',
    color: PALETTE.periwinkle,
    description:
      '+12% Move Speed, +35% Pickup Radius, and XP pickups grant +5% haste for 2s (caps at +15%).',
    passive: {
      id: 'artifact_velvet_ribbon_compass',
      label: '+12% Move Speed, +35% Pickup Radius, XP Haste (+15% cap)',
      modifiers: {
        moveSpeedMult: 0.12,
        pickupRadiusMult: 0.35,
      },
    },
    specialEffect: 'xp_haste_stacks',
  },

  double_scoop_sundae: {
    id: 'double_scoop_sundae',
    classId: 'any',
    name: 'Double-Scoop Sundae',
    iconId: 'double_scoop_sundae',
    color: PALETTE.peachLight,
    description:
      '+12% Crit Chance and +25% Crit Damage specifically against Bosses and Elites. +8 Sugar on every hit.',
    passive: {
      id: 'artifact_double_scoop_sundae',
      label: '+12% Crit & +25% Crit DMG vs Bosses & Elites, +8 Sugar',
      modifiers: {
        sugarFlat: 8,
      },
    },
    specialEffect: 'boss_elite_crit',
  },

  macaron_resonance_charm: {
    id: 'macaron_resonance_charm',
    classId: 'any',
    name: 'Macaron Resonance Charm',
    iconId: 'macaron_resonance_charm',
    color: PALETTE.sage,
    description:
      '+25% Ground Zone / Aura radius; in co-op, teammates within 300 px gain +8% Attack Speed (non-stacking).',
    passive: {
      id: 'artifact_macaron_resonance_charm',
      label: '+25% Zone/Aura Radius; +8% Ally Attack Speed (300 px)',
      modifiers: {},
    },
    specialEffect: 'macaron_resonance_aura',
  },

  cursed_licorice_dice: {
    id: 'cursed_licorice_dice',
    classId: 'any',
    name: 'Cursed Licorice Dice',
    iconId: 'cursed_licorice_dice',
    color: PALETTE.lavenderDark,
    description: '+25% All Damage and +1 Level-Up Reroll, at the cost of -15% Max HP.',
    passive: {
      id: 'artifact_cursed_licorice_dice',
      label: '+25% All Damage, +1 Level-Up Reroll, -15% Max HP',
      modifiers: {
        damageMult: 0.25,
        maxHpMult: -0.15,
      },
    },
    specialEffect: 'bonus_reroll',
  },

  // ==========================================================================
  // 17-19: FLAVOR ARTIFACTS (Toasty / Frosty / Chewy; Fizzy & Fruity live on
  // Sour Lemon Battery & Strawberry Jam Jar)
  // ==========================================================================
  toasted_marshmallow_torch: {
    id: 'toasted_marshmallow_torch',
    classId: 'any',
    name: 'Toasted Marshmallow Torch',
    iconId: 'toasted_marshmallow_torch',
    color: PALETTE.coral,
    description: '+20% Toasty Damage and +12% All Area.',
    passive: {
      id: 'artifact_toasted_marshmallow_torch',
      label: '+20% Toasty Damage, +12% All Area',
      modifiers: {
        toastyDamage: 0.2,
        areaMult: 0.12,
      },
    },
  },

  peppermint_snow_globe: {
    id: 'peppermint_snow_globe',
    classId: 'any',
    name: 'Peppermint Snow Globe',
    iconId: 'peppermint_snow_globe',
    color: PALETTE.babyBlue,
    description: '+20% Frosty Damage and -10% All Cooldowns.',
    passive: {
      id: 'artifact_peppermint_snow_globe',
      label: '+20% Frosty Damage, -10% All Cooldowns',
      modifiers: {
        frostyDamage: 0.2,
        cooldownReduction: 0.1,
      },
    },
  },

  taffy_pull_anchor: {
    id: 'taffy_pull_anchor',
    classId: 'any',
    name: 'Taffy-Pull Anchor',
    iconId: 'taffy_pull_anchor',
    color: PALETTE.peach,
    description: '+20% Chewy Damage and +8% Armor.',
    passive: {
      id: 'artifact_taffy_pull_anchor',
      label: '+20% Chewy Damage, +8% Armor',
      modifiers: {
        chewyDamage: 0.2,
        armor: 0.08,
      },
    },
  },

  // ==========================================================================
  // FALLBACK REWARD (WHEN ALL 19 ARTIFACTS ARE OWNED)
  // ==========================================================================
  ascended_relic: {
    id: 'ascended_relic',
    classId: 'any',
    name: 'Ascended Feast',
    iconId: 'ascended_relic',
    color: PALETTE.cream,
    description: 'All 19 Artifacts owned! Restores Full HP and grants a large bonus XP surge.',
    passive: {
      id: 'artifact_ascended_relic',
      label: 'Full Heal + Bonus XP Surge',
      modifiers: {},
    },
    specialEffect: 'full_heal_on_pickup',
    isFallback: true,
  },
};

export const SHARED_ARTIFACTS: readonly ArtifactDef[] = Object.values(ARTIFACTS).filter(
  (a) => !a.isFallback
);

/** Alias preserved for any existing callers expecting `CLASS_ARTIFACTS`. */
export const CLASS_ARTIFACTS: readonly ArtifactDef[] = SHARED_ARTIFACTS;

export const ASCENDED_RELIC: ArtifactDef = ARTIFACTS.ascended_relic;

export function getArtifactDef(id: ArtifactId): ArtifactDef {
  return ARTIFACTS[id] ?? ASCENDED_RELIC;
}

export function getArtifactsForClass(_classId?: ClassId): ArtifactDef[] {
  return [...SHARED_ARTIFACTS];
}

/**
 * Returns all unowned artifacts from the unified 19-artifact shared pool,
 * or falls back to Ascended Feast once the player owns all 19.
 */
export function getAvailableBossArtifacts(
  ownedIds: ReadonlySet<ArtifactId>
): ArtifactDef[] {
  const unowned = SHARED_ARTIFACTS.filter((a) => !ownedIds.has(a.id));
  return unowned.length > 0 ? unowned : [ASCENDED_RELIC];
}
