/**
 * Feeds a headless sim run into the shared `RunTelemetry`, so a bot run exports the same CSV as
 * the game's DOWNLOAD RUN CSV button (`sim-suite --csv`). Compare the two with
 * `node scripts/telemetry-compare.mjs`.
 */
import { getSweetStreakBonus } from '../shared/data/cakeStack';
import type { SimEvent } from '../shared/sim/events';
import type { GameSimulation } from '../shared/sim/simulation';
import { RunTelemetry, type TelemetryMeta, type TelemetrySnapshot } from '../shared/telemetry/runTelemetry';

export class SimTelemetry {
  readonly tel = new RunTelemetry();
  private readonly meta: TelemetryMeta;

  constructor(private readonly sim: GameSimulation, private readonly playerId: string, heroId: string, tag: string) {
    this.meta = { mode: 'solo', heroId, players: 1, build: '', source: 'sim', tag };
    // Fixed timestamps keep the CSV byte-for-byte reproducible for a given seed.
    this.tel.reset(this.meta, new Date(0));
  }

  /** Call once per sim tick with every event the tick (and the bot's pick) produced. */
  step(elapsedSec: number, events: readonly SimEvent[]): void {
    for (const ev of events) this.tel.consumeSimEvent(ev, this.playerId);
    const p = this.sim.getPlayer(this.playerId);
    if (!p) return;
    this.tel.tick(this.snapshot(elapsedSec), this.meta, {
      x: p.x,
      y: p.y,
      enemies: this.sim.enemies,
      pickups: this.sim.pickups,
    });
  }

  snapshot(elapsedSec: number): TelemetrySnapshot {
    const p = this.sim.getPlayer(this.playerId)!;
    const st = p.computedStats;
    return {
      elapsedSec,
      level: p.level,
      kills: this.sim.getKills(),
      aliveEnemies: this.sim.enemies.length,
      hp: p.hp,
      maxHp: p.maxHp,
      sugar: st.sugar,
      sweetnessMult: st.sweetnessMult,
      cakeTierMult: st.cakeTierMult,
      fusions: st.fusionTiers,
      goldenSpoons: st.goldenSpoons,
      streakBonus: getSweetStreakBonus(p.sweetStreakKills),
      critChance: st.critChance,
      critMultiplier: st.critMultiplier,
      bossesDefeated: this.sim.getBossesDefeated(),
      bossAlive: this.sim.enemies.some((e) => e.isBoss),
    };
  }

  csv(elapsedSec: number): string {
    return this.tel.buildCsv(this.snapshot(elapsedSec), new Date(0));
  }
}
