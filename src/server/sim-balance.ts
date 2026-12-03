/**
 * Headless Solo balance harness (Cake Stack damage scaling vs. enemy / boss HP curves).
 *
 * Drives the real `GameSimulation` with a simple kiting + gem-collecting bot, auto-picks
 * upgrades (fusion-pair aware), and prints per-hero progression, damage and boss timings.
 *
 * Usage:
 *   npm run sim:balance                                  # all 5 heroes, 40 min, god mode
 *   npm run sim:balance -- --heroes mage,ranger --minutes 30 --mode mortal --seed 7
 *
 * `god` mode refills HP every tick (keeping normal hit i-frames) to measure the damage/progression
 * curve in isolation; `hurt` reports incoming damage as %Max HP per second, a late-game threat gauge,
 * and `shield` reports damage absorbed by shields (Knight's Wafer Aegis etc.) on the same scale;
 * `mortal` mode reports when the (dumb) bot dies. Bot skill is far below a human player,
 * so read absolute numbers as a floor and compare runs before/after a balance change.
 */
import { formatBig, formatMult } from '../shared/bigNumber';
import { getSweetStreakBonus } from '../shared/data/cakeStack';
import type { HeroId } from '../shared/data/types';
import type { SimEvent } from '../shared/sim/events';
import { GameSimulation } from '../shared/sim/simulation';
import type { PlayerInput } from '../shared/sim/types';
import { createSimBot } from './simBot';

interface Options {
  heroes: HeroId[];
  minutes: number;
  mode: 'god' | 'mortal';
  seed: number;
  reportEveryMin: number;
}

function parseArgs(argv: readonly string[]): Options {
  const opts: Options = {
    heroes: ['mage', 'ranger', 'knight', 'alchemist', 'mochi_brawler'],
    minutes: 40,
    mode: 'god',
    seed: 1234,
    reportEveryMin: 5,
  };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const val = argv[i + 1];
    if (key === '--heroes' && val) opts.heroes = val.split(',') as HeroId[];
    else if (key === '--minutes' && val) opts.minutes = Number(val);
    else if (key === '--mode' && (val === 'god' || val === 'mortal')) opts.mode = val;
    else if (key === '--seed' && val) opts.seed = Number(val);
    else if (key === '--every' && val) opts.reportEveryMin = Number(val);
  }
  return opts;
}

function runHero(hero: HeroId, opts: Options): string[] {
  const sim = new GameSimulation(opts.seed);
  sim.startRun([{ id: 'p1', heroId: hero }], {
    seed: opts.seed,
    mode: 'solo',
    asyncLevelUps: true,
  });
  const p = sim.getPlayer('p1')!;
  const dt = 1 / 20;
  const totalSec = opts.minutes * 60;
  const log: string[] = [];
  const bossSeen = new Map<number, { t: number; id: string; hp: number }>();
  let t = 0;
  let fusions = 0;
  let lastWaveTheme = 'mixed';
  let windowHits = 0;
  let windowDamage = 0;
  let windowMaxHit = 0;
  let windowKills = 0;
  let lastKills = 0;
  const bySource = new Map<string, number>();
  let windowTaken = 0;
  let windowShield = 0;
  let knockouts = 0;
  let nextReportSec = opts.reportEveryMin * 60;

  const bot = createSimBot(sim, 'p1');
  const inputs = new Map<string, PlayerInput>([['p1', bot.input]]);

  while (t < totalSec) {
    bot.act(dt);

    const shieldBefore = p.shieldHp;
    const events: SimEvent[] = sim.step(dt, inputs);
    // Shield HP lost to hits (not to expiry) this tick, so `hurt 0%` can't hide a shield soaking everything.
    if (p.shieldHp < shieldBefore && p.shieldTimer > 0) windowShield += shieldBefore - p.shieldHp;
    t += dt;

    for (const ev of events) {
      if (ev.type === 'PlayerDamaged' && ev.playerId === 'p1') windowTaken += ev.amount;
      if (ev.type === 'DamageDealt' && ev.playerId === 'p1') {
        windowHits++;
        windowDamage += ev.amount;
        if (ev.amount > windowMaxHit) windowMaxHit = ev.amount;
        const src = ev.sourceId ?? '?';
        bySource.set(src, (bySource.get(src) ?? 0) + ev.amount);
      }
    }

    if (opts.mode === 'god') {
      // Keep normal hit i-frames so incoming damage is measurable ("hurt" = %Max HP/s taken),
      // then refill HP and undo any one-tick knockout so the damage curve keeps running.
      if (p.downed || !p.alive) {
        knockouts++;
        p.downed = false;
        p.alive = true;
        (sim as unknown as { state: string }).state = 'playing';
      }
      p.hp = p.maxHp;
    } else if (p.downed || !p.alive || sim.getState() === 'gameover') {
      log.push(`  DIED at ${(t / 60).toFixed(2)}m (Lv ${p.level})`);
      break;
    }

    for (const e of sim.enemies) {
      const seen = e.isBoss ? bossSeen.get(e.id) : undefined;
      if (seen && seen.t >= 0) seen.hp = e.maxHp;
      if (e.isBoss && !bossSeen.has(e.id)) {
        bossSeen.set(e.id, { t, id: e.bossId ?? '?', hp: e.maxHp });
        log.push(
          `  boss ${e.bossId} spawned ${(t / 60).toFixed(2)}m  HP ${formatBig(e.maxHp)}  (hero Max HP ${Math.round(p.maxHp)})`
        );
      }
    }
    for (const [id, info] of bossSeen) {
      if (info.t >= 0 && !sim.enemies.some((e) => e.id === id)) {
        log.push(`  boss ${info.id} killed in ${(t - info.t).toFixed(0)}s  (final HP ${formatBig(info.hp)})`);
        bossSeen.set(id, { ...info, t: -1 });
      }
    }

    if (sim.getWaveTheme() !== lastWaveTheme) {
      lastWaveTheme = sim.getWaveTheme();
      if (lastWaveTheme !== 'mixed') log.push(`  wave ${lastWaveTheme} at ${(t / 60).toFixed(2)}m`);
    }

    if (p.ownedSynergies.size !== fusions) {
      fusions = p.ownedSynergies.size;
      log.push(`  FUSION ${fusions} at ${(t / 60).toFixed(2)}m (Lv ${p.level})`);
    }

    if (t >= nextReportSec) {
      nextReportSec += opts.reportEveryMin * 60;
      const kills = sim.getKills();
      windowKills = kills - lastKills;
      lastKills = kills;
      const st = p.computedStats;
      const avgHit = windowHits > 0 ? windowDamage / windowHits : 0;
      const dps = windowDamage / (opts.reportEveryMin * 60);
      log.push(
        `${String(Math.round(t / 60)).padStart(3)}m Lv${String(p.level).padStart(3)}` +
          ` kills/min ${String(Math.round(windowKills / opts.reportEveryMin)).padStart(4)}` +
          ` alive ${String(sim.enemies.length).padStart(3)}` +
          ` pressure ${String(Math.round(sim.getOverflowPressure())).padStart(3)}` +
          ` hurt ${String(Math.round((windowTaken / (opts.reportEveryMin * 60) / p.maxHp) * 1000) / 10).padStart(5)}%HP/s` +
          ` shield ${String(Math.round((windowShield / (opts.reportEveryMin * 60) / p.maxHp) * 1000) / 10).padStart(5)}%HP/s` +
          ` | DPS ${formatBig(dps).padStart(6)} avgHit ${formatBig(avgHit).padStart(6)} maxHit ${formatBig(windowMaxHit).padStart(6)}` +
          ` | Sugar ${Math.round(st.sugar)} Sweet ${formatMult(st.sweetnessMult)} Tiers ${formatMult(st.cakeTierMult)}` +
          ` Streak ${formatMult(1 + getSweetStreakBonus(p.sweetStreakKills))} Crit ${Math.round(st.critChance * 100)}%`
      );
      const top = [...bySource.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
      log.push(
        `      top sources: ${top.map(([k, v]) => `${k} ${Math.round((v / windowDamage) * 100)}%`).join(', ')}`
      );
      bySource.clear();
      windowTaken = 0;
      windowShield = 0;
      windowHits = 0;
      windowDamage = 0;
      windowMaxHit = 0;
    }
  }
  log.push(
    `  build: ${p.activeSlots.map((s) => `${s.id}:${s.level}`).join(' ')}` +
      ` | fusions: ${[...p.ownedSynergies].join(' ') || '-'}` +
      ` | crit from: ${p.globalPassives.filter((g) => g.modifiers.critChance).map((g) => `${g.id}+${Math.round((g.modifiers.critChance ?? 0) * 100)}`).join(' ')}` +
      ` | one-tick knockouts ${knockouts}`
  );
  return log;
}

const opts = parseArgs(process.argv.slice(2));
console.log(
  `Pastel Survivors balance harness — ${opts.minutes} min, ${opts.mode} mode, seed ${opts.seed}`
);
for (const hero of opts.heroes) {
  console.log(`\n== ${hero}`);
  for (const line of runHero(hero, opts)) console.log(line);
}
