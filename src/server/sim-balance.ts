/**
 * Headless Solo balance harness (Cake Stack damage scaling vs. enemy / boss HP curves).
 *
 * Drives the real `GameSimulation` with a simple kiting + gem-collecting bot, auto-picks
 * upgrades (fusion-pair aware), and prints per-hero progression, damage and boss timings.
 *
 * Usage:
 *   npm run sim:balance                                  # all 6 heroes, 40 min, god mode
 *   npm run sim:balance -- --heroes mage,ranger --minutes 30 --mode mortal --seed 7
 *   npm run sim:balance -- --heroes shinobi --skill skilled   # scripted "good player" Shinobi
 *
 * `god` mode refills HP every tick (keeping normal hit i-frames) to measure the damage/progression
 * curve in isolation; `hurt` reports incoming damage as %Max HP per second, a late-game threat gauge;
 * `mortal` mode reports when the (dumb) bot dies. Bot skill is far below a human player,
 * so read absolute numbers as a floor and compare runs before/after a balance change.
 *
 * `--skill skilled` swaps the kiting bot for a scripted Shinobi pilot that plays the hero's
 * movement mechanics on purpose: it circles the nearest elite/boss (or pack) at close range to
 * land risky hops and Soft Spot hits, reverses direction every few seconds or when a projectile
 * is about to hit (Flick Hops / perfect dodges / pivots), and briefly stops after sprints.
 * It is still far from a human, but brackets the Shinobi skill ceiling against the bot floor.
 */
import { formatBig, formatMult } from '../shared/bigNumber';
import { getSweetStreakBonus } from '../shared/data/cakeStack';
import { SYNERGIES } from '../shared/data/synergies';
import type { HeroId } from '../shared/data/types';
import type { SimEvent } from '../shared/sim/events';
import { GameSimulation } from '../shared/sim/simulation';
import type { LevelUpChoice, PlayerInput } from '../shared/sim/types';

interface Options {
  heroes: HeroId[];
  minutes: number;
  mode: 'god' | 'mortal';
  seed: number;
  reportEveryMin: number;
  skill: 'bot' | 'skilled';
}

function parseArgs(argv: readonly string[]): Options {
  const opts: Options = {
    heroes: ['mage', 'ranger', 'knight', 'alchemist', 'mochi_brawler', 'shinobi'],
    minutes: 40,
    mode: 'god',
    seed: 1234,
    reportEveryMin: 5,
    skill: 'bot',
  };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const val = argv[i + 1];
    if (key === '--heroes' && val) opts.heroes = val.split(',') as HeroId[];
    else if (key === '--minutes' && val) opts.minutes = Number(val);
    else if (key === '--mode' && (val === 'god' || val === 'mortal')) opts.mode = val;
    else if (key === '--seed' && val) opts.seed = Number(val);
    else if (key === '--every' && val) opts.reportEveryMin = Number(val);
    else if (key === '--skill' && (val === 'bot' || val === 'skilled')) opts.skill = val;
  }
  return opts;
}

const PARTNER = new Map<string, string>();
for (const syn of Object.values(SYNERGIES)) {
  PARTNER.set(syn.requires[0], syn.requires[1]);
  PARTNER.set(syn.requires[1], syn.requires[0]);
}

function runHero(hero: HeroId, opts: Options): string[] {
  const sim = new GameSimulation(opts.seed);
  sim.startRun([{ id: 'p1', heroId: hero }], {
    seed: opts.seed,
    mode: 'solo',
    asyncLevelUps: true,
  });
  const p = sim.getPlayer('p1')!;
  const owns = (id: string): boolean => p.activeSlots.some((s) => s.id === id);

  const score = (c: LevelUpChoice): number => {
    if (c.kind === 'synergy') return 1000 - (c.branchKey === 'A' ? 0 : 1);
    if (c.kind === 'artifact') return 900;
    if (c.kind === 'overcharge') return 150 + (c.synergyId ? 20 : 0);
    if (c.kind === 'mastery') return 1;
    const partner = c.abilityId ? PARTNER.get(c.abilityId) : undefined;
    const pairOwned = partner !== undefined && owns(partner);
    if (!c.isNew) return (pairOwned ? 500 : 300) + (c.nextLevel ?? 0);
    return pairOwned ? 400 : 200;
  };

  const dt = 1 / 20;
  const totalSec = opts.minutes * 60;
  const log: string[] = [];
  const bossSeen = new Map<number, { t: number; id: string; hp: number }>();
  let t = 0;
  let orbit = 0;
  let fusions = 0;
  let windowHits = 0;
  let windowDamage = 0;
  let windowMaxHit = 0;
  let windowKills = 0;
  let lastKills = 0;
  const bySource = new Map<string, number>();
  let windowTaken = 0;
  let knockouts = 0;
  let nextReportSec = opts.reportEveryMin * 60;

  const input: PlayerInput = { moveX: 0, moveY: 0, aimMode: 'auto' };
  const skillState: SkillState = { orbitSign: 1, nextFlip: 3, stopUntil: 0, nextStop: 2.5 };
  const inputs = new Map<string, PlayerInput>([['p1', input]]);

  while (t < totalSec) {
    const pay = sim.getPersonalUpgradePayload('p1');
    if (pay && pay.choices.length > 0) {
      let best = 0;
      for (let i = 1; i < pay.choices.length; i++) {
        if (score(pay.choices[i]) > score(pay.choices[best])) best = i;
      }
      sim.pickUpgrade('p1', best as 0 | 1 | 2);
    }

    // Kite away from nearby enemies; collect gems when it's calm; slow orbit otherwise.
    let ax = 0;
    let ay = 0;
    let threats = 0;
    for (const e of sim.enemies) {
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 260 * 260 && d2 > 1) {
        ax += dx / d2;
        ay += dy / d2;
        threats++;
      }
    }
    orbit += dt * 0.4;
    let mx = Math.cos(orbit) * 0.5;
    let my = Math.sin(orbit) * 0.5;
    if (threats > 0) {
      const len = Math.hypot(ax, ay) || 1;
      mx += (ax / len) * 0.8;
      my += (ay / len) * 0.8;
    }
    // Always drift toward gems like a human weaving through the horde: strongly when it's
    // calm, more gently (and only for close gems) while kiting a crowd.
    {
      const calm = threats < 4;
      let best = Infinity;
      let gx = 0;
      let gy = 0;
      for (const g of sim.pickups) {
        const d2 = (g.x - p.x) ** 2 + (g.y - p.y) ** 2;
        if (d2 < best) {
          best = d2;
          gx = g.x - p.x;
          gy = g.y - p.y;
        }
      }
      const reach = calm ? 600 : 320;
      if (best < reach * reach) {
        const len = Math.hypot(gx, gy) || 1;
        const pull = calm ? 0.9 : 0.6;
        mx += (gx / len) * pull;
        my += (gy / len) * pull;
      }
    }
    if (opts.skill === 'skilled' && p.shinobi) {
      const dir = skilledShinobiMove(sim, p, t, skillState);
      if (dir) {
        mx = dir.x;
        my = dir.y;
      }
    }
    const mlen = Math.hypot(mx, my) || 1;
    input.moveX = mx / Math.max(1, mlen);
    input.moveY = my / Math.max(1, mlen);

    const events: SimEvent[] = sim.step(dt, inputs);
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
      if (e.isBoss && !bossSeen.has(e.id)) {
        bossSeen.set(e.id, { t, id: e.bossId ?? '?', hp: e.maxHp });
        log.push(`  boss ${e.bossId} spawned ${(t / 60).toFixed(2)}m  HP ${formatBig(e.maxHp)}`);
      }
    }
    for (const [id, info] of bossSeen) {
      if (info.t >= 0 && !sim.enemies.some((e) => e.id === id)) {
        log.push(`  boss ${info.id} killed in ${(t - info.t).toFixed(0)}s`);
        bossSeen.set(id, { ...info, t: -1 });
      }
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
      windowHits = 0;
      windowDamage = 0;
      windowMaxHit = 0;
    }
  }
  if (p.shinobi) {
    const sh = p.shinobi;
    log.push(
      `  shinobi: hops ${sh.hopCount} flicks ${sh.flickCount} perfect dodges ${sh.perfectDodges}` +
        ` soft-spot hits ${sh.softSpotHits} exposes ${sh.exposes} peak combo ${sh.peakCombo}` +
        ` i-frame/vanish uptime ${((sh.iframeSeconds / Math.max(1, t)) * 100).toFixed(1)}%`
    );
  }
  log.push(
    `  build: ${p.activeSlots.map((s) => `${s.id}:${s.level}`).join(' ')}` +
      ` | fusions: ${[...p.ownedSynergies].join(' ') || '-'}` +
      ` | crit from: ${p.globalPassives.filter((g) => g.modifiers.critChance).map((g) => `${g.id}+${Math.round((g.modifiers.critChance ?? 0) * 100)}`).join(' ')}` +
      ` | one-tick knockouts ${knockouts}`
  );
  return log;
}

interface SkillState {
  orbitSign: number;
  nextFlip: number;
  stopUntil: number;
  nextStop: number;
}

/** Scripted "skilled" Shinobi pilot (see header). Returns null to fall back to the base bot. */
function skilledShinobiMove(
  sim: GameSimulation,
  p: NonNullable<ReturnType<GameSimulation['getPlayer']>>,
  t: number,
  st: SkillState
): { x: number; y: number } | null {
  // Dodge: a projectile about to land → snap away (Flick Hop when ready)
  for (const pr of sim.enemyProjectiles) {
    const dx = p.x - pr.x;
    const dy = p.y - pr.y;
    if (dx * dx + dy * dy < 70 * 70) {
      st.orbitSign = -st.orbitSign;
      return { x: dx, y: dy };
    }
  }
  if (t < st.stopUntil) return { x: 0, y: 0 };
  if (t >= st.nextStop) {
    st.stopUntil = t + 0.25;
    st.nextStop = t + 2.6;
    return { x: 0, y: 0 };
  }
  if (t >= st.nextFlip) {
    st.orbitSign = -st.orbitSign;
    st.nextFlip = t + 2.6 + ((t * 7) % 1.4);
  }
  // Orbit target: nearest boss/elite within 450 px, else nearest enemy within 300 px
  let target: { x: number; y: number; r: number } | null = null;
  let best = Infinity;
  for (const e of sim.enemies) {
    if (!e.alive || !(e.isBoss || e.isElite)) continue;
    const d2 = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
    if (d2 < 450 * 450 && d2 < best) {
      best = d2;
      target = { x: e.x, y: e.y, r: e.radius };
    }
  }
  if (!target) {
    for (const e of sim.enemies) {
      if (!e.alive) continue;
      const d2 = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
      if (d2 < 300 * 300 && d2 < best) {
        best = d2;
        target = { x: e.x, y: e.y, r: e.radius };
      }
    }
  }
  if (!target) return null;
  const dx = p.x - target.x;
  const dy = p.y - target.y;
  const d = Math.hypot(dx, dy) || 1;
  const want = target.r + 75;
  const radial = (want - d) / want;
  const tx = (-dy / d) * st.orbitSign;
  const ty = (dx / d) * st.orbitSign;
  return { x: tx + (dx / d) * radial * 1.5, y: ty + (dy / d) * radial * 1.5 };
}

const opts = parseArgs(process.argv.slice(2));
console.log(
  `Pastel Survivors balance harness — ${opts.minutes} min, ${opts.mode} mode, seed ${opts.seed}, ${opts.skill} pilot`
);
for (const hero of opts.heroes) {
  console.log(`\n== ${hero}`);
  for (const line of runHero(hero, opts)) console.log(line);
}
