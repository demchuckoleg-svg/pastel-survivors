import { PALETTE } from './palette';
import type { AbilityDef, AbilityLevelStep, AbilityStats, GlobalPassive } from './types';

/**
 * Shinobi (ASSASSIN) — 16 class-exclusive sweet abilities.
 *
 * Kit identity: almost every ability reads how you move. Speed & distance (Kunai, Tailwind Fan,
 * Ribbon Candy Slipstream, Caltrops), path shape (Wafer Crescent Slash on sharp turns, Sakura Mochi Loop on full
 * circles, Licorice Kusarigama while curving), Flick Hop payoffs (Smoke Bomb, Jelly Afterimage,
 * Meringue Drop Strike, Swiss Roll Swap) and hit-and-run brushes (Death Mark, Ink Snare), plus
 * Fortune Cookie Bomb. Passives: Marshmallow Tabi (Flick cooldown) and Pop-Rock Close Call (Hop Combo).
 */

function passive(id: string, label: string, modifiers: GlobalPassive['modifiers']): GlobalPassive {
  return { id, label, modifiers };
}

function step(
  level: AbilityLevelStep['level'],
  description: string,
  deltas: Partial<AbilityStats>
): AbilityLevelStep {
  return { level, description, deltas };
}

export type ShinobiAbilityId =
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

/** Silent Steps: Flick Hop cooldown reduction per level. */
export const SILENT_STEPS_FLICK_CDR_PER_LEVEL = 0.035;

export const SHINOBI_ABILITIES: Record<ShinobiAbilityId, AbilityDef> = {
  sakura_kunai: {
    id: 'sakura_kunai',
    classId: 'shinobi',
    name: 'Pocky Kunai',
    iconId: 'sakura_kunai',
    projectileSprite: 'kunai',
    color: PALETTE.rose,
    behavior: 'projectile',
    description:
      'MOVEMENT: flicks a fan of cherry-blossom kunai at the nearest foe. Hits up to +60% harder at full sprint, weaker while standing still.',
    baseStats: {
      damage: 13,
      cooldown: 0.74,
      count: 2,
      area: 9,
      pierce: 0,
      duration: 1.25,
      speed: 560,
      knockback: 18,
    },
    levels: [
      step(2, '+3 Damage, +40 Speed', { damage: 3, speed: 40 }),
      step(3, '+1 Kunai', { count: 1 }),
      step(4, '-0.05s Cooldown, +4 Damage', { cooldown: -0.05, damage: 4 }),
      step(5, '+5 Damage, +1 Pierce', { damage: 5, pierce: 1 }),
      step(6, '+1 Kunai', { count: 1 }),
      step(7, '-0.05s Cooldown, +5 Damage', { cooldown: -0.05, damage: 5 }),
      step(8, '+6 Damage, +1 Pierce', { damage: 6, pierce: 1 }),
      step(9, '-0.05s Cooldown, +6 Damage', { cooldown: -0.05, damage: 6 }),
      step(10, '+1 Kunai, +9 Damage', { count: 1, damage: 9 }),
    ],
    lv5Passive: passive('sakura_kunai_lv5', '+4% Crit, +8% Fruity Damage', {
      critChance: 0.04,
      fruityDamage: 0.08,
    }),
    lv10Passive: passive('sakura_kunai_lv10', '+6% Crit, +0.15x Crit Mult, +14% Fruity Damage', {
      critChance: 0.06,
      critMultiplier: 0.15,
      fruityDamage: 0.14,
    }),
  },

  slipstream_ribbon: {
    id: 'slipstream_ribbon',
    classId: 'shinobi',
    name: 'Ribbon Candy Slipstream',
    iconId: 'slipstream_ribbon',
    color: PALETTE.lavender,
    behavior: 'dash',
    description:
      'MOVEMENT: trails a razor candy ribbon behind you while you run. The farther you travel, the longer the ribbon that slices pursuers.',
    baseStats: {
      damage: 7,
      cooldown: 0.3,
      count: 1,
      area: 16,
      pierce: 999,
      duration: 1.4,
      speed: 0,
      knockback: 0,
    },
    levels: [
      step(2, '+2 Damage, +0.2s Ribbon Length', { damage: 2, duration: 0.2 }),
      step(3, '+3 Ribbon Width', { area: 3 }),
      step(4, '+2 Damage, +0.2s Ribbon Length', { damage: 2, duration: 0.2 }),
      step(5, '+3 Damage, +3 Ribbon Width', { damage: 3, area: 3 }),
      step(6, '+0.3s Ribbon Length', { duration: 0.3 }),
      step(7, '+3 Damage, +3 Ribbon Width', { damage: 3, area: 3 }),
      step(8, '+3 Damage, +0.2s Ribbon Length', { damage: 3, duration: 0.2 }),
      step(9, '+3 Damage, +3 Ribbon Width', { damage: 3, area: 3 }),
      step(10, '+5 Damage, +0.4s Ribbon Length', { damage: 5, duration: 0.4 }),
    ],
    lv5Passive: passive('slipstream_ribbon_lv5', '+10% Fizzy Damage, +4% Move Speed', {
      fizzyDamage: 0.1,
      moveSpeedMult: 0.04,
    }),
    lv10Passive: passive('slipstream_ribbon_lv10', '+18% Fizzy Damage, +6% Move Speed', {
      fizzyDamage: 0.18,
      moveSpeedMult: 0.06,
    }),
  },

  licorice_kusarigama: {
    id: 'licorice_kusarigama',
    classId: 'shinobi',
    name: 'Licorice Kusarigama',
    iconId: 'licorice_kusarigama',
    color: PALETTE.slate,
    behavior: 'melee_arc',
    description:
      'MOVEMENT: whirls a licorice-chain sickle around you. Curving and circling swings it up to 40% wider and harder; straight lines keep it tight.',
    baseStats: {
      damage: 11,
      cooldown: 1.7,
      count: 1,
      area: 76,
      pierce: 999,
      duration: 0.3,
      speed: 0,
      knockback: 55,
    },
    levels: [
      step(2, '+4 Damage, +6 Reach', { damage: 4, area: 6 }),
      step(3, '-0.12s Cooldown, +4 Damage', { cooldown: -0.12, damage: 4 }),
      step(4, '+1 Whirl', { count: 1 }),
      step(5, '+6 Damage, +8 Reach', { damage: 6, area: 8 }),
      step(6, '-0.12s Cooldown, +5 Damage', { cooldown: -0.12, damage: 5 }),
      step(7, '+7 Damage, +8 Reach', { damage: 7, area: 8 }),
      step(8, '+1 Whirl', { count: 1 }),
      step(9, '-0.12s Cooldown, +7 Damage', { cooldown: -0.12, damage: 7 }),
      step(10, '+12 Damage, +10 Reach', { damage: 12, area: 10 }),
    ],
    lv5Passive: passive('licorice_kusarigama_lv5', '+10% Chewy Damage', { chewyDamage: 0.1 }),
    lv10Passive: passive('licorice_kusarigama_lv10', '+18% Chewy Damage, +8% Area', {
      chewyDamage: 0.18,
      areaMult: 0.08,
    }),
  },

  crescent_slash: {
    id: 'crescent_slash',
    classId: 'shinobi',
    name: 'Wafer Crescent Slash',
    iconId: 'crescent_slash',
    color: PALETTE.coral,
    behavior: 'melee_arc',
    description:
      'MOVEMENT: any sharp turn (90°+) unleashes a crescent draw-cut in your new direction. Armed again after its cooldown.',
    baseStats: {
      damage: 26,
      cooldown: 1.05,
      count: 1,
      area: 74,
      pierce: 999,
      duration: 0.2,
      speed: 0,
      knockback: 35,
    },
    levels: [
      step(2, '+5 Damage, +6 Reach', { damage: 5, area: 6 }),
      step(3, '-0.07s Cooldown, +5 Damage', { cooldown: -0.07, damage: 5 }),
      step(4, '+1 Follow-up Slash', { count: 1 }),
      step(5, '+7 Damage, +8 Reach', { damage: 7, area: 8 }),
      step(6, '-0.07s Cooldown, +6 Damage', { cooldown: -0.07, damage: 6 }),
      step(7, '+8 Damage, +6 Reach', { damage: 8, area: 6 }),
      step(8, '+1 Follow-up Slash', { count: 1 }),
      step(9, '-0.07s Cooldown, +8 Damage', { cooldown: -0.07, damage: 8 }),
      step(10, '+14 Damage, +10 Reach', { damage: 14, area: 10 }),
    ],
    lv5Passive: passive('crescent_slash_lv5', '+10% Toasty Damage, +3% Crit', {
      toastyDamage: 0.1,
      critChance: 0.03,
    }),
    lv10Passive: passive('crescent_slash_lv10', '+18% Toasty Damage, +0.2x Crit Mult', {
      toastyDamage: 0.18,
      critMultiplier: 0.2,
    }),
  },

  smoke_bomb: {
    id: 'smoke_bomb',
    classId: 'shinobi',
    name: 'Cotton Candy Smoke Bomb',
    iconId: 'smoke_bomb',
    color: PALETTE.lavenderLight,
    behavior: 'zone',
    description:
      'FLICK: every Flick Hop pops a cotton-candy smoke cloud where you vanished. Foes inside are blinded (slowed) and exposed to Melt.',
    baseStats: {
      damage: 4,
      cooldown: 3.2,
      count: 1,
      area: 82,
      pierce: 999,
      duration: 3.0,
      speed: 0,
      knockback: 0,
    },
    levels: [
      step(2, '+2 Damage, +8 Radius', { damage: 2, area: 8 }),
      step(3, '+0.5s Duration', { duration: 0.5 }),
      step(4, '-0.4s Cooldown, +2 Damage', { cooldown: -0.4, damage: 2 }),
      step(5, '+3 Damage, +10 Radius', { damage: 3, area: 10 }),
      step(6, '+0.5s Duration, +2 Damage', { duration: 0.5, damage: 2 }),
      step(7, '-0.4s Cooldown, +8 Radius', { cooldown: -0.4, area: 8 }),
      step(8, '+3 Damage, +0.5s Duration', { damage: 3, duration: 0.5 }),
      step(9, '-0.4s Cooldown, +10 Radius', { cooldown: -0.4, area: 10 }),
      step(10, '+5 Damage, +1 Smoke Cloud', { damage: 5, count: 1 }),
    ],
    lv5Passive: passive('smoke_bomb_lv5', '+5% Move Speed, +8% Fizzy Damage', {
      moveSpeedMult: 0.05,
      fizzyDamage: 0.08,
    }),
    lv10Passive: passive('smoke_bomb_lv10', '+8% Move Speed, +6% Crit', {
      moveSpeedMult: 0.08,
      critChance: 0.06,
    }),
  },

  kawarimi_log: {
    id: 'kawarimi_log',
    classId: 'shinobi',
    name: 'Swiss Roll Swap',
    iconId: 'kawarimi_log',
    color: PALETTE.peachDark,
    behavior: 'counter_stance',
    description:
      'Substitution stance: once every 10s, the next hit is swapped onto a toasted swiss-roll log that bursts around you. A perfect Flick dodge also drops a free log.',
    baseStats: {
      damage: 30,
      cooldown: 10,
      count: 1,
      area: 96,
      pierce: 999,
      duration: 2.2,
      speed: 0,
      knockback: 140,
    },
    levels: [
      step(2, '+5 Damage, +8 Radius', { damage: 5, area: 8 }),
      step(3, '-0.5s Cooldown, +0.3s Stance', { cooldown: -0.5, duration: 0.3 }),
      step(4, '+6 Damage, +8 Radius', { damage: 6, area: 8 }),
      step(5, '-0.5s Cooldown, +6 Damage', { cooldown: -0.5, damage: 6 }),
      step(6, '+0.3s Stance, +8 Radius', { duration: 0.3, area: 8 }),
      step(7, '+8 Damage, -0.5s Cooldown', { damage: 8, cooldown: -0.5 }),
      step(8, '+10 Radius, +0.3s Stance', { area: 10, duration: 0.3 }),
      step(9, '+9 Damage, -0.5s Cooldown', { damage: 9, cooldown: -0.5 }),
      step(10, '+14 Damage, +12 Radius', { damage: 14, area: 12 }),
    ],
    lv5Passive: passive('kawarimi_log_lv5', '+15 Max HP, +8% Toasty Damage', {
      maxHpFlat: 15,
      toastyDamage: 0.08,
    }),
    lv10Passive: passive('kawarimi_log_lv10', '+25 Max HP, +14% Toasty Damage', {
      maxHpFlat: 25,
      toastyDamage: 0.14,
    }),
  },

  shadow_clone: {
    id: 'shadow_clone',
    classId: 'shinobi',
    name: 'Jelly Afterimage',
    iconId: 'shadow_clone',
    projectileSprite: 'kunai',
    color: PALETTE.periwinkle,
    behavior: 'turret',
    description:
      'FLICK: every Flick Hop leaves a dango shadow clone at the spot you left, hurling kunai at nearby foes.',
    baseStats: {
      damage: 9,
      cooldown: 3.6,
      count: 1,
      area: 300,
      pierce: 0,
      duration: 5.0,
      speed: 520,
      knockback: 12,
    },
    levels: [
      step(2, '+2 Damage, +0.5s Duration', { damage: 2, duration: 0.5 }),
      step(3, '-0.5s Cooldown, +2 Damage', { cooldown: -0.5, damage: 2 }),
      step(4, '+1 Clone', { count: 1 }),
      step(5, '+3 Damage, +1 Pierce', { damage: 3, pierce: 1 }),
      step(6, '-0.5s Cooldown, +0.5s Duration', { cooldown: -0.5, duration: 0.5 }),
      step(7, '+3 Damage, +40 Range', { damage: 3, area: 40 }),
      step(8, '+1 Clone', { count: 1 }),
      step(9, '-0.5s Cooldown, +4 Damage', { cooldown: -0.5, damage: 4 }),
      step(10, '+6 Damage, +1s Duration', { damage: 6, duration: 1.0 }),
    ],
    lv5Passive: passive('shadow_clone_lv5', '+10% Chewy Damage', { chewyDamage: 0.1 }),
    lv10Passive: passive('shadow_clone_lv10', '+16% Chewy Damage, -6% Cooldowns', {
      chewyDamage: 0.16,
      cooldownReduction: 0.06,
    }),
  },

  silent_steps: {
    id: 'silent_steps',
    classId: 'shinobi',
    name: 'Marshmallow Tabi',
    iconId: 'silent_steps',
    color: PALETTE.babyBlue,
    behavior: 'passive',
    description:
      'Squishy marshmallow-soled tabi: +2.5% Move Speed and -3.5% Flick Hop cooldown per level.',
    baseStats: { damage: 1, cooldown: 99, count: 1, area: 60, pierce: 0, duration: 1, speed: 0 },
    levels: [
      step(2, '+2.5% Move Speed, -3.5% Flick Hop Cooldown', { damage: 1 }),
      step(3, '+2.5% Move Speed, -3.5% Flick Hop Cooldown', { damage: 1 }),
      step(4, '+2.5% Move Speed, -3.5% Flick Hop Cooldown', { damage: 1 }),
      step(5, '+2.5% Move Speed, -3.5% Flick Hop Cooldown', { damage: 1 }),
      step(6, '+2.5% Move Speed, -3.5% Flick Hop Cooldown', { damage: 1 }),
      step(7, '+2.5% Move Speed, -3.5% Flick Hop Cooldown', { damage: 1 }),
      step(8, '+2.5% Move Speed, -3.5% Flick Hop Cooldown', { damage: 1 }),
      step(9, '+2.5% Move Speed, -3.5% Flick Hop Cooldown', { damage: 1 }),
      step(10, '+2.5% Move Speed, -3.5% Flick Hop Cooldown', { damage: 1 }),
    ],
    lv5Passive: passive('silent_steps_lv5', '+6% Move Speed, +8% Frosty Damage', {
      moveSpeedMult: 0.06,
      frostyDamage: 0.08,
    }),
    lv10Passive: passive('silent_steps_lv10', '+10% Move Speed, -6% Cooldowns', {
      moveSpeedMult: 0.1,
      cooldownReduction: 0.06,
    }),
  },

  death_mark: {
    id: 'death_mark',
    classId: 'shinobi',
    name: 'Yuzu Death Mark',
    iconId: 'death_mark',
    color: PALETTE.butterDark,
    behavior: 'detonation_mark',
    description:
      'MOVEMENT: foes you brush past get a yuzu sigil. It bursts once you are 200 px away (or after 4s), executing non-boss foes left under 18% HP.',
    baseStats: {
      damage: 30,
      cooldown: 2.5,
      count: 2,
      area: 40,
      pierce: 999,
      duration: 1.0,
      speed: 0,
      knockback: 30,
    },
    levels: [
      step(2, '+6 Damage, +6 Burst Radius', { damage: 6, area: 6 }),
      step(3, '+1 Mark', { count: 1 }),
      step(4, '-0.15s Cooldown, +6 Damage', { cooldown: -0.15, damage: 6 }),
      step(5, '+8 Damage, +6 Burst Radius', { damage: 8, area: 6 }),
      step(6, '+1 Mark', { count: 1 }),
      step(7, '-0.15s Cooldown, +8 Damage', { cooldown: -0.15, damage: 8 }),
      step(8, '+10 Damage, +6 Burst Radius', { damage: 10, area: 6 }),
      step(9, '+1 Mark, -0.15s Cooldown', { count: 1, cooldown: -0.15 }),
      step(10, '+16 Damage, +8 Burst Radius', { damage: 16, area: 8 }),
    ],
    lv5Passive: passive('death_mark_lv5', '+10% Fruity Damage', { fruityDamage: 0.1 }),
    lv10Passive: passive('death_mark_lv10', '+18% Fruity Damage, +5% Crit', {
      fruityDamage: 0.18,
      critChance: 0.05,
    }),
  },

  shadow_strike: {
    id: 'shadow_strike',
    classId: 'shinobi',
    name: 'Meringue Drop Strike',
    iconId: 'shadow_strike',
    color: PALETTE.mintDark,
    behavior: 'strike',
    description:
      'FLICK: after a Flick Hop, cuts down the most wounded foe near where you land with a high-crit iaijutsu strike.',
    baseStats: {
      damage: 36,
      cooldown: 1.8,
      count: 1,
      area: 26,
      pierce: 999,
      duration: 0.25,
      speed: 0,
      knockback: 25,
    },
    levels: [
      step(2, '+7 Damage', { damage: 7 }),
      step(3, '-0.12s Cooldown, +6 Damage', { cooldown: -0.12, damage: 6 }),
      step(4, '+1 Strike', { count: 1 }),
      step(5, '+10 Damage, +4 Radius', { damage: 10, area: 4 }),
      step(6, '-0.12s Cooldown, +8 Damage', { cooldown: -0.12, damage: 8 }),
      step(7, '+1 Strike', { count: 1 }),
      step(8, '+12 Damage, +4 Radius', { damage: 12, area: 4 }),
      step(9, '-0.12s Cooldown, +10 Damage', { cooldown: -0.12, damage: 10 }),
      step(10, '+1 Strike, +16 Damage', { count: 1, damage: 16 }),
    ],
    lv5Passive: passive('shadow_strike_lv5', '+5% Crit, +8% Frosty Damage', {
      critChance: 0.05,
      frostyDamage: 0.08,
    }),
    lv10Passive: passive('shadow_strike_lv10', '+8% Crit, +0.25x Crit Mult', {
      critChance: 0.08,
      critMultiplier: 0.25,
    }),
  },

  caltrop_sprinkles: {
    id: 'caltrop_sprinkles',
    classId: 'shinobi',
    name: 'Caltrop Sprinkles',
    iconId: 'caltrop_sprinkles',
    color: PALETTE.rose,
    behavior: 'zone',
    description:
      'MOVEMENT: drops a patch of spiky sprinkle caltrops every ~150 px you travel. Kiting lays a minefield.',
    baseStats: {
      damage: 5,
      cooldown: 0.6,
      count: 1,
      area: 48,
      pierce: 999,
      duration: 4.0,
      speed: 0,
      knockback: 0,
    },
    levels: [
      step(2, '+2 Damage, +6 Radius', { damage: 2, area: 6 }),
      step(3, '+1 Caltrop Patch', { count: 1 }),
      step(4, '-0.2s Cooldown, +2 Damage', { cooldown: -0.2, damage: 2 }),
      step(5, '+3 Damage, +6 Radius', { damage: 3, area: 6 }),
      step(6, '+1s Duration, +2 Damage', { duration: 1.0, damage: 2 }),
      step(7, '+1 Caltrop Patch', { count: 1 }),
      step(8, '-0.2s Cooldown, +3 Damage', { cooldown: -0.2, damage: 3 }),
      step(9, '+3 Damage, +8 Radius', { damage: 3, area: 8 }),
      step(10, '+5 Damage, +1 Caltrop Patch', { damage: 5, count: 1 }),
    ],
    lv5Passive: passive('caltrop_sprinkles_lv5', '+10% Fizzy Damage', { fizzyDamage: 0.1 }),
    lv10Passive: passive('caltrop_sprinkles_lv10', '+16% Fizzy Damage, +8% Area', {
      fizzyDamage: 0.16,
      areaMult: 0.08,
    }),
  },

  paper_bomb: {
    id: 'paper_bomb',
    classId: 'shinobi',
    name: 'Fortune Cookie Bomb',
    iconId: 'paper_bomb',
    projectileSprite: 'kunai',
    color: PALETTE.butter,
    behavior: 'projectile',
    description:
      'MOVEMENT: stopping after a sprint (0.5s+) plants a fortune cookie bomb. The faster the sprint, the bigger the blast.',
    baseStats: {
      damage: 26,
      cooldown: 1.9,
      count: 1,
      area: 44,
      pierce: 0,
      duration: 1.6,
      speed: 380,
      knockback: 70,
    },
    levels: [
      step(2, '+5 Damage, +5 Blast Radius', { damage: 5, area: 5 }),
      step(3, '-0.12s Cooldown, +5 Damage', { cooldown: -0.12, damage: 5 }),
      step(4, '+1 Cookie Bomb', { count: 1 }),
      step(5, '+7 Damage, +6 Blast Radius', { damage: 7, area: 6 }),
      step(6, '-0.12s Cooldown, +6 Damage', { cooldown: -0.12, damage: 6 }),
      step(7, '+8 Damage, +6 Blast Radius', { damage: 8, area: 6 }),
      step(8, '+1 Cookie Bomb', { count: 1 }),
      step(9, '-0.12s Cooldown, +9 Damage', { cooldown: -0.12, damage: 9 }),
      step(10, '+14 Damage, +8 Blast Radius', { damage: 14, area: 8 }),
    ],
    lv5Passive: passive('paper_bomb_lv5', '+10% Toasty Damage', { toastyDamage: 0.1 }),
    lv10Passive: passive('paper_bomb_lv10', '+18% Toasty Damage, +6% Area', {
      toastyDamage: 0.18,
      areaMult: 0.06,
    }),
  },

  mint_wind_fan: {
    id: 'mint_wind_fan',
    classId: 'shinobi',
    name: 'Mint Tailwind Fan',
    iconId: 'mint_wind_fan',
    projectileSprite: 'shuriken',
    color: PALETTE.mint,
    behavior: 'boomerang',
    description:
      'MOVEMENT: hurls a folding mint fan that boomerangs back. It inherits your running speed for extra reach and up to +50% damage.',
    baseStats: {
      damage: 16,
      cooldown: 1.45,
      count: 1,
      area: 22,
      pierce: 999,
      duration: 1.6,
      speed: 380,
      knockback: 30,
    },
    levels: [
      step(2, '+4 Damage, +4 Size', { damage: 4, area: 4 }),
      step(3, '-0.1s Cooldown, +4 Damage', { cooldown: -0.1, damage: 4 }),
      step(4, '+1 Wind Fan', { count: 1 }),
      step(5, '+6 Damage, +4 Size', { damage: 6, area: 4 }),
      step(6, '-0.1s Cooldown, +30 Speed', { cooldown: -0.1, speed: 30 }),
      step(7, '+7 Damage, +4 Size', { damage: 7, area: 4 }),
      step(8, '+1 Wind Fan', { count: 1 }),
      step(9, '-0.1s Cooldown, +8 Damage', { cooldown: -0.1, damage: 8 }),
      step(10, '+12 Damage, +6 Size', { damage: 12, area: 6 }),
    ],
    lv5Passive: passive('mint_wind_fan_lv5', '+10% Frosty Damage', { frostyDamage: 0.1 }),
    lv10Passive: passive('mint_wind_fan_lv10', '+18% Frosty Damage, +6% Move Speed', {
      frostyDamage: 0.18,
      moveSpeedMult: 0.06,
    }),
  },

  close_call: {
    id: 'close_call',
    classId: 'shinobi',
    name: 'Pop-Rock Close Call',
    iconId: 'close_call',
    color: PALETTE.butter,
    behavior: 'passive',
    description:
      'Hop Combo mastery: risky hops count from farther away (+30 px, +2 px per level) and grant 2 combo instead of 1, the combo window lasts 0.6s longer, and getting hit only halves your combo instead of resetting it.',
    baseStats: { damage: 1, cooldown: 99, count: 1, area: 60, pierce: 0, duration: 1, speed: 0 },
    levels: [
      step(2, '+2 px Risky Hop radius', { damage: 1 }),
      step(3, '+2 px Risky Hop radius', { damage: 1 }),
      step(4, '+2 px Risky Hop radius', { damage: 1 }),
      step(5, '+2 px Risky Hop radius', { damage: 1 }),
      step(6, '+2 px Risky Hop radius', { damage: 1 }),
      step(7, '+2 px Risky Hop radius', { damage: 1 }),
      step(8, '+2 px Risky Hop radius', { damage: 1 }),
      step(9, '+2 px Risky Hop radius', { damage: 1 }),
      step(10, '+2 px Risky Hop radius', { damage: 1 }),
    ],
    lv5Passive: passive('close_call_lv5', '+5% Crit, +8% Fizzy Damage', {
      critChance: 0.05,
      fizzyDamage: 0.08,
    }),
    lv10Passive: passive('close_call_lv10', '+8% Crit, +0.2x Crit Mult', {
      critChance: 0.08,
      critMultiplier: 0.2,
    }),
  },

  petal_storm: {
    id: 'petal_storm',
    classId: 'shinobi',
    name: 'Sakura Mochi Loop',
    iconId: 'petal_storm',
    projectileSprite: 'kunai',
    color: PALETTE.coralLight,
    behavior: 'rain',
    description:
      'MOVEMENT: run a full loop (300°+ of turning within 6s) and a sakura petal storm rains down inside your circle.',
    baseStats: {
      damage: 14,
      cooldown: 2.0,
      count: 5,
      area: 30,
      pierce: 999,
      duration: 0.3,
      speed: 0,
      knockback: 15,
    },
    levels: [
      step(2, '+3 Damage, +1 Petal', { damage: 3, count: 1 }),
      step(3, '-0.15s Cooldown, +4 Radius', { cooldown: -0.15, area: 4 }),
      step(4, '+4 Damage, +1 Petal', { damage: 4, count: 1 }),
      step(5, '+5 Damage, +4 Radius', { damage: 5, area: 4 }),
      step(6, '-0.15s Cooldown, +1 Petal', { cooldown: -0.15, count: 1 }),
      step(7, '+6 Damage, +4 Radius', { damage: 6, area: 4 }),
      step(8, '+1 Petal, +5 Damage', { count: 1, damage: 5 }),
      step(9, '-0.15s Cooldown, +6 Damage', { cooldown: -0.15, damage: 6 }),
      step(10, '+2 Petals, +9 Damage', { count: 2, damage: 9 }),
    ],
    lv5Passive: passive('petal_storm_lv5', '+10% Fruity Damage', { fruityDamage: 0.1 }),
    lv10Passive: passive('petal_storm_lv10', '+16% Fruity Damage, +8% Area', {
      fruityDamage: 0.16,
      areaMult: 0.08,
    }),
  },

  ink_snare: {
    id: 'ink_snare',
    classId: 'shinobi',
    name: 'Black Sesame Snare',
    iconId: 'ink_snare',
    color: PALETTE.slateDark,
    behavior: 'tether_link',
    description:
      'MOVEMENT: foes you brush past are lashed with a sticky black-sesame taffy chain and dragged along behind you.',
    baseStats: {
      damage: 9,
      cooldown: 2.8,
      count: 1,
      area: 60,
      pierce: 999,
      duration: 2.2,
      speed: 0,
      knockback: 0,
    },
    levels: [
      step(2, '+2 Tick Damage, +0.3s Snare', { damage: 2, duration: 0.3 }),
      step(3, '+1 Snare', { count: 1 }),
      step(4, '-0.2s Cooldown, +2 Tick Damage', { cooldown: -0.2, damage: 2 }),
      step(5, '+3 Tick Damage, +0.3s Snare', { damage: 3, duration: 0.3 }),
      step(6, '+1 Snare', { count: 1 }),
      step(7, '-0.2s Cooldown, +3 Tick Damage', { cooldown: -0.2, damage: 3 }),
      step(8, '+3 Tick Damage, +0.3s Snare', { damage: 3, duration: 0.3 }),
      step(9, '-0.2s Cooldown, +1 Snare', { cooldown: -0.2, count: 1 }),
      step(10, '+6 Tick Damage, +0.5s Snare', { damage: 6, duration: 0.5 }),
    ],
    lv5Passive: passive('ink_snare_lv5', '+10% Chewy Damage', { chewyDamage: 0.1 }),
    lv10Passive: passive('ink_snare_lv10', '+16% Chewy Damage, +5% Crit', {
      chewyDamage: 0.16,
      critChance: 0.05,
    }),
  },
};
