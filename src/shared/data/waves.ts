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
 *
 * Elite and ranged waves used to halve spawns and pause swarm packs / candy hordes, which
 * emptied the screen; they now run at 0.75-0.8x and keep the packs.
 *
 * Ranged Wisps only ever spawn in their own wave, so they come in bursts you can plan around
 * instead of forcing active play the whole run. Swarm waves use the cheapest enemies and the
 * existing MAX_ENEMIES cap, so they stay cheap for the server.
 *
 * Waves start at 5:00, run on real run time (like candy hordes) and never start while a boss is up; a wave
 * that is running when a boss arrives ends early. The active theme is sent to co-op clients in
 * the snapshot header (`WAVE_THEME_IDS` index), so this order is a wire contract: append only.
 */
export type WaveThemeId = 'mixed' | 'elite' | 'swarm' | 'ranged';
export type ThemedWaveId = Exclude<WaveThemeId, 'mixed'>;

/** Wire order (snapshot header, 3 bits): append only. */
export const WAVE_THEME_IDS: readonly WaveThemeId[] = ['mixed', 'elite', 'swarm', 'ranged'];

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
  /** Banner accent / screen-edge tint. */
  color: string;
}

/** Default horde mix (replaces `ENEMIES[*].spawnWeight` for the continuous spawner). */
export const MIXED_WEIGHTS: Partial<Record<EnemySpriteId, number>> = {
  slime: 74,
  golem: 26,
  // No ranged Wisps outside the ranged wave.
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
    color: '#ffffff',
  },
  elite: {
    id: 'elite',
    // Golems with a slime escort: an all-golem wave walled off melee heroes in the sim.
    spawnRateMult: 0.8,
    xpMult: 1.05,
    weights: { golem: 65, slime: 35 },
    eliteChance: 0.15,
    keepSwarmPacks: true,
    minMinute: 1.5,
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
    color: '#c9b3f0',
  },
};

/**
 * Run second the first themed wave starts. Continuous spawns ramp with the base horde density
 * (×1 → ×2.5 by minute 8): ~4.7/s at 3:00, ~8.3/s at 5:00, ~15.7/s at 8:00. A half-spawn
 * elite/ranged wave at 2:30 left minute 3 nearly empty; from 5:00 there's enough horde to halve.
 */
export const THEMED_WAVE_FIRST_SEC = 300;
/** How long a themed wave lasts (s). */
export const THEMED_WAVE_DURATION_SEC = 75;
/** Mixed horde between themed waves (s). */
export const THEMED_WAVE_GAP_SEC = 105;
/** If a boss blocks a wave from starting, retry this many seconds after the boss is gone. */
export const THEMED_WAVE_AFTER_BOSS_DELAY_SEC = 30;

/**
 * Picks the next themed wave: uniform over the themes unlocked at `minutes`, never repeating
 * the previous theme when another is available.
 */
export function pickThemedWave(
  minutes: number,
  previous: WaveThemeId,
  rand: number
): ThemedWaveId {
  const all: ThemedWaveId[] = ['elite', 'swarm', 'ranged'];
  const unlocked = all.filter((id) => minutes >= WAVE_THEMES[id].minMinute);
  const pool = unlocked.length > 1 ? unlocked.filter((id) => id !== previous) : unlocked;
  if (pool.length === 0) return 'swarm';
  return pool[Math.min(pool.length - 1, Math.floor(rand * pool.length))];
}

/** Picks a continuous-spawn archetype for the active theme. */
export function pickThemedArchetype(theme: WaveThemeId, minutes: number, rand: number): EnemySpriteId {
  const weights = WAVE_THEMES[theme].weights;
  let entries = Object.entries(weights) as Array<[EnemySpriteId, number]>;
  if (theme === 'mixed') {
    // Mixed horde keeps the archetype unlock minutes (golems from 1.5m, wisps from 3m).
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

