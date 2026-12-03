import { ENEMIES } from './enemies';
import type { EnemySpriteId } from './types';

/**
 * Themed waves: the regular horde is a mix of slimes and golems (plus the periodic fast
 * swarm packs and Jellybean candy hordes). Every few minutes a 1-2 minute themed wave takes
 * over the continuous spawner:
 *
 * - `elite`  — fewer spawns, mostly fat Porcelain Golems (a share flagged elite).
 * - `swarm`  — far more spawns, all fast frail Jellybeans and slimes.
 * - `ranged` — fewer spawns, mostly Wisteria Wisps (ranged kiters).
 *
 * Ranged Wisps mostly arrive in their own wave, so they come in bursts you can plan around
 * instead of forcing active play the whole run. Swarm waves use the cheapest enemies and the
 * existing MAX_ENEMIES cap, so they stay cheap for the server.
 *
 * Waves start after the first boss, run on real run time (like candy hordes) and never start while a boss is up; a wave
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
  slime: 70,
  golem: 24,
  // A sprinkle of ranged Wisps between ranged waves (was 18 of 100).
  wisp: 6,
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
    spawnRateMult: 0.55,
    xpMult: 1.2,
    weights: { golem: 65, slime: 35 },
    eliteChance: 0.15,
    keepSwarmPacks: false,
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
    spawnRateMult: 0.5,
    xpMult: 1.4,
    weights: { wisp: 80, slime: 20 },
    eliteChance: 0,
    keepSwarmPacks: false,
    minMinute: 3,
    color: '#c9b3f0',
  },
};

/**
 * Themed waves start once the party has beaten this many bosses (then `THEMED_WAVE_AFTER_BOSS_DELAY_SEC`
 * after the boss dies). Before that the early game is the full mixed horde: a 2:30 elite or ranged
 * wave cut spawns to ~half and paused swarm packs, which left the screen nearly empty at minute 3.
 */
export const THEMED_WAVE_MIN_BOSSES_DEFEATED = 1;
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

