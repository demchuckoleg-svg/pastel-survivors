import { ENEMIES } from './enemies';
import type { EnemySpriteId } from './types';

/**
 * Themed waves: the regular horde is a mix of slimes and golems (plus the periodic fast
 * swarm packs and Jellybean candy hordes). Every few minutes a 1-2 minute themed wave takes
 * over the continuous spawner:
 *
 * - `elite`  — somewhat fewer spawns, mostly fat Porcelain Golems (a share flagged elite).
 * - `swarm`  — far more spawns, all fast frail Jellybeans and slimes.
 * - `ranged` — somewhat fewer spawns, mostly Wisteria Wisps (ranged kiters).
 * - `stampede` — lanes of slimes led by golems charge straight across the screen through a
 *   hero's spot every few seconds; they don't turn, so you step out of the lane.
 * - `shower` — sprinkle meteors: marked circles land on each hero's spot (plus a few around
 *   them) after a short fuse. Standing still gets hit; walking a few steps dodges.
 * - `siege` — every few seconds a ring of golems spawns around a hero and closes in; break
 *   out through the gaps before it tightens into a wall.
 *
 * The last three are aimed at semi-AFK builds that clear the horde on their own: they hurt
 * whoever stands still, not whoever lacks damage.
 *
 * Elite and ranged waves used to halve spawns and pause swarm packs / candy hordes, which
 * emptied the screen; they now run at 0.75-0.8x and keep the packs.
 *
 * Ranged Wisps come mostly in their own wave, so they arrive in bursts you can plan around.
 * Outside it there's only a light sprinkle: ~5% of the mixed horde and ~8% of the elite and
 * siege waves. No Wisps at all (and no ranged wave) until the party has beaten its second boss
 * (`WISP_UNLOCK_BOSSES_DEFEATED`): the early game is melee-only, wisps are a late-game threat. Swarm waves use the cheapest enemies and the
 * existing MAX_ENEMIES cap, so they stay cheap for the server.
 *
 * Waves start at 5:00, run on real run time (like candy hordes) and never start while a boss is up; a wave
 * that is running when a boss arrives ends early. The active theme is sent to co-op clients in
 * the snapshot header (`WAVE_THEME_IDS` index), so this order is a wire contract: append only.
 */
export type WaveThemeId = 'mixed' | 'elite' | 'swarm' | 'ranged' | 'stampede' | 'shower' | 'siege';
export type ThemedWaveId = Exclude<WaveThemeId, 'mixed'>;

/** Wire order (snapshot header, 3 bits): append only. */
export const WAVE_THEME_IDS: readonly WaveThemeId[] = [
  'mixed',
  'elite',
  'swarm',
  'ranged',
  'stampede',
  'shower',
  'siege',
];

export interface WaveThemeDef {
  id: WaveThemeId;
  /** Multiplier on the continuous spawn rate. */
  spawnRateMult: number;
  /** Multiplier on each regular enemy's XP, so XP/min stays near the mixed horde's. */
  xpMult: number;
  /** Archetype weights for the continuous spawner (ignores unlock minutes except `minMinute`). */
  weights: Partial<Record<EnemySpriteId, number>>;
  /** Extra chance that a spawn is flagged elite (on top of overflow elites). */
  eliteChance: number;
  /** Whether the periodic swarm packs and candy hordes keep coming during this wave. */
  keepSwarmPacks: boolean;
  /** Earliest run minute this theme can be picked. */
  minMinute: number;
  /** Relative chance to be picked as the next themed wave. */
  pickWeight: number;
  /** Banner accent / screen-edge tint. */
  color: string;
}

/** Default horde mix (replaces `ENEMIES[*].spawnWeight` for the continuous spawner). */
export const MIXED_WEIGHTS: Partial<Record<EnemySpriteId, number>> = {
  slime: 70,
  golem: 25,
  // A light sprinkle of ranged Wisps (after the 2nd boss); the bulk comes in the ranged wave.
  wisp: 5,
};

export const WAVE_THEMES: Record<WaveThemeId, WaveThemeDef> = {
  mixed: {
    id: 'mixed',
    spawnRateMult: 1,
    xpMult: 1,
    weights: MIXED_WEIGHTS,
    eliteChance: 0,
    keepSwarmPacks: true,
    minMinute: 0,
    pickWeight: 0,
    color: '#ffffff',
  },
  elite: {
    id: 'elite',
    // Golems with a slime escort: an all-golem wave walled off melee heroes in the sim.
    spawnRateMult: 0.8,
    xpMult: 1.05,
    weights: { golem: 60, slime: 32, wisp: 8 },
    eliteChance: 0.15,
    keepSwarmPacks: true,
    minMinute: 1.5,
    pickWeight: 1,
    color: '#a8c8f0',
  },
  swarm: {
    id: 'swarm',
    spawnRateMult: 1.9,
    xpMult: 0.85,
    weights: { jellybean: 75, slime: 25 },
    eliteChance: 0,
    keepSwarmPacks: true,
    minMinute: 0,
    pickWeight: 1,
    color: '#ffb3c7',
  },
  ranged: {
    id: 'ranged',
    spawnRateMult: 0.75,
    xpMult: 1.15,
    weights: { wisp: 80, slime: 20 },
    eliteChance: 0,
    keepSwarmPacks: true,
    minMinute: 3,
    // 1.5x weight: with six themes it still comes up a little more often per hour than when
    // it was one of three (the only wave with Wisps, and the one swarm builds feel most).
    // At 2x the melee bots fell behind on XP (Wisps kite away from them).
    pickWeight: 1.5,
    color: '#c9b3f0',
  },
  stampede: {
    id: 'stampede',
    // Charging lanes (see STAMPEDE_*) on top of a slightly thinner mixed horde. Chargers that
    // run off-screen drop nothing, so the horde pays a bit more (at 0.7x / 1.1 XP a forced
    // stampede-only run left the knight bot 4 levels behind by 25:00).
    spawnRateMult: 0.9,
    xpMult: 1.25,
    weights: { slime: 70, golem: 30 },
    eliteChance: 0,
    keepSwarmPacks: true,
    minMinute: 0,
    pickWeight: 1,
    color: '#f5c98a',
  },
  shower: {
    id: 'shower',
    // Sprinkle meteors (see SHOWER_*) on top of a thinner mixed horde.
    spawnRateMult: 0.8,
    xpMult: 1.1,
    weights: { slime: 75, golem: 25 },
    eliteChance: 0,
    keepSwarmPacks: true,
    minMinute: 0,
    pickWeight: 1,
    color: '#ffd6a5',
  },
  siege: {
    id: 'siege',
    // Closing golem rings (see SIEGE_*) on top of a thinner mixed horde.
    spawnRateMult: 0.8,
    xpMult: 1.1,
    weights: { slime: 74, golem: 18, wisp: 8 },
    eliteChance: 0,
    keepSwarmPacks: true,
    minMinute: 0,
    pickWeight: 1,
    color: '#b5e3c4',
  },
};

/** Stampede: seconds between charging lanes (solo; co-op divides by 1 + 0.35 per extra hero). */
export const STAMPEDE_LANE_INTERVAL_SEC = 2.8;
/** Stampede charge speed (px/s) and contact-damage multiplier while charging. */
export const STAMPEDE_SPEED = 330;
export const STAMPEDE_DAMAGE_MULT = 1.3;
/** Seconds a charger runs before it leaves (about 1.5 screens), unless killed first. */
export const STAMPEDE_CHARGE_SEC = 5.5;
/** Charger HP multiplier, so a lane mostly reaches the hero instead of melting at the screen edge. */
export const STAMPEDE_HP_MULT = 1.5;

/** Shower: seconds between meteors aimed at each hero, and between extra stray meteors. */
export const SHOWER_TARGETED_INTERVAL_SEC = 1.5;
export const SHOWER_STRAY_INTERVAL_SEC = 0.6;
/** Meteor fuse (s), blast radius (px) and base damage (scaled like enemy damage). */
export const SHOWER_FUSE_SEC = 1.2;
export const SHOWER_RADIUS = 62;
export const SHOWER_BASE_DAMAGE = 12;

/** Siege: seconds between closing rings, and how far from the hero a ring spawns (px). */
export const SIEGE_RING_INTERVAL_SEC = 8;
export const SIEGE_RING_RADIUS = 470;
/**
 * Ring golems are sturdier and quicker than horde golems, so a build that clears the horde
 * standing still can't just melt the ring before it closes (first try at x1 HP / x1 speed
 * dealt no damage to a standing bot on any hero). XP per golem rises with the HP.
 */
export const SIEGE_HP_MULT = 2.5;
export const SIEGE_SPEED_MULT = 1.6;
export const SIEGE_XP_MULT = 2;
/** Share of ring golems flagged elite. */
export const SIEGE_ELITE_CHANCE = 0.2;

/**
 * Run second the first themed wave starts. Continuous spawns ramp with the base horde density
 * (×1 → ×2.5 by minute 8): ~4.7/s at 3:00, ~8.3/s at 5:00, ~15.7/s at 8:00. A half-spawn
 * elite/ranged wave at 2:30 left minute 3 nearly empty; from 5:00 there's enough horde to halve.
 */
export const THEMED_WAVE_FIRST_SEC = 300;
/**
 * How long a themed wave lasts (s). With the gap below a wave starts every ~110 s instead of
 * every 180 s (75 s wave + 105 s gap before), about 1.6x as often.
 */
export const THEMED_WAVE_DURATION_SEC = 60;
/** Mixed horde between themed waves (s). */
export const THEMED_WAVE_GAP_SEC = 50;
/** If a boss blocks a wave from starting, retry this many seconds after the boss is gone. */
export const THEMED_WAVE_AFTER_BOSS_DELAY_SEC = 30;

/**
 * Wisps (the mixed-horde sprinkle, the elite / siege share and the whole ranged wave) only
 * show up once this many bosses are down. Solo bosses come at 10:00 and 15:00, co-op at 5:00
 * and 10:00, so wisps normally start around 15-16 min solo / 10-11 min co-op.
 */
export const WISP_UNLOCK_BOSSES_DEFEATED = 2;

/** Whether wisps can spawn yet, given the party's boss kills. */
export function wispsUnlocked(bossesDefeated: number): boolean {
  return bossesDefeated >= WISP_UNLOCK_BOSSES_DEFEATED;
}

/**
 * Picks the next themed wave: weighted by `pickWeight` over the themes unlocked at `minutes`,
 * never repeating the previous theme when another is available.
 */
export function pickThemedWave(
  minutes: number,
  previous: WaveThemeId,
  rand: number,
  allowWisps = true
): ThemedWaveId {
  const all = WAVE_THEME_IDS.filter((id): id is ThemedWaveId => id !== 'mixed');
  const unlocked = all.filter(
    (id) => minutes >= WAVE_THEMES[id].minMinute && (allowWisps || id !== 'ranged')
  );
  const pool = unlocked.length > 1 ? unlocked.filter((id) => id !== previous) : unlocked;
  if (pool.length === 0) return 'swarm';
  const total = pool.reduce((sum, id) => sum + WAVE_THEMES[id].pickWeight, 0);
  let roll = rand * total;
  for (const id of pool) {
    roll -= WAVE_THEMES[id].pickWeight;
    if (roll < 0) return id;
  }
  return pool[pool.length - 1];
}

/** Picks a continuous-spawn archetype for the active theme. */
export function pickThemedArchetype(
  theme: WaveThemeId,
  minutes: number,
  rand: number,
  allowWisps = true
): EnemySpriteId {
  const weights = WAVE_THEMES[theme].weights;
  let entries = Object.entries(weights) as Array<[EnemySpriteId, number]>;
  if (!allowWisps) entries = entries.filter(([id]) => id !== 'wisp');
  if (theme === 'mixed') {
    // Mixed horde keeps the archetype unlock minutes (golems from 1.5m, wisps from 3m once unlocked).
    entries = entries.filter(([id]) => minutes >= ENEMIES[id].minMinute);
  }
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = rand * total;
  for (const [id, w] of entries) {
    roll -= w;
    if (roll <= 0) return id;
  }
  return entries[0]?.[0] ?? 'slime';
}

