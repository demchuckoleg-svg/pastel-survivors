/**
 * One headless balance run for the multi-seed suite (`npm run sim:suite`, driven by
 * `scripts/sim-suite.mjs`). Prints a single JSON object on stdout.
 *
 * Uses the same bot as `sim-balance.ts`. Modes:
 *   `revive` (default): HP flows normally, so pickups / lifesteal / regen matter. When the bot is
 *     knocked out it is counted as a death and stood back up at full HP so the curve keeps running.
 *   `god`: HP refilled every tick, exactly like `sim:balance` (damage curve in isolation).
 *
 * Usage: node dist-server/sim-suite.js --hero ranger --seed 7 --minutes 40 [--mode revive|god] [--every 5]
 *        [--prefer boba_volley,...] [--engage-boss] [--smart] [--skill casual|mid|skilled]
 *          [--csv out/run.csv]   (also write the run as a game-format telemetry CSV)
 *          [--list-fusions mage]   (print that hero's fusion branch ids and exit)
 */
import { writeFileSync } from 'node:fs';
import type { HeroId } from '../shared/data/types';
import type { SimEvent } from '../shared/sim/events';
import { GameSimulation } from '../shared/sim/simulation';
import type { PlayerInput } from '../shared/sim/types';
import { createSimBot, fusionBranchIds } from './simBot';
import { SimTelemetry } from './simTelemetry';

interface Options {
  hero: HeroId;
  seed: number;
  minutes: number;
  mode: 'revive' | 'god';
  every: number;
  csv: string | null;
  fusion?: string;
  branch?: 'A' | 'B';
  /** Abilities the bot rushes like a human would (`--prefer boba_volley,...`). */
  prefer?: string[];
  /** Bot walks back into range of a live boss instead of kiting away from it (`--engage-boss`). */
  engageBoss?: boolean;
  /** Human-like bot AI: projectile/hazard dodging, hero-range boss orbiting, smart pickups (`--smart`). */
  smart?: boolean;
  /** Human-like handicap preset for the smart bot (`--skill casual|mid|skilled`). */
  skill?: 'casual' | 'mid' | 'skilled';
}

function parseArgs(argv: readonly string[]): Options {
  const o: Options = { hero: 'ranger', seed: 1234, minutes: 43, mode: 'revive', every: 5, csv: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '--hero' && v) o.hero = v as HeroId;
    else if (k === '--seed' && v) o.seed = Number(v);
    else if (k === '--minutes' && v) o.minutes = Number(v);
    else if (k === '--mode' && (v === 'revive' || v === 'god')) o.mode = v;
    else if (k === '--every' && v) o.every = Number(v);
    else if (k === '--csv' && v) o.csv = v;
    else if (k === '--list-fusions' && v) {
      console.log(JSON.stringify(fusionBranchIds(v)));
      process.exit(0);
    }
    else if (k === '--fusion' && v) o.fusion = v;
    else if (k === '--branch' && (v === 'A' || v === 'B')) o.branch = v;
    else if (k === '--prefer' && v) o.prefer = v.split(',');
    else if (k === '--engage-boss') o.engageBoss = true;
    else if (k === '--smart') o.smart = true;
    else if (k === '--skill' && (v === 'casual' || v === 'mid' || v === 'skilled')) o.skill = v;
  }
  return o;
}

interface WindowStats {
  endMin: number;
  level: number;
  maxHp: number;
  dps: number;
  killsPerMin: number;
  /** Damage taken (after shields) as % Max HP per second. */
  hurtPctPerSec: number;
  /** Damage soaked by shields as % Max HP per second. */
  shieldPctPerSec: number;
  /** All healing events as % Max HP per second, and the part of it from hearts. */
  healPctPerSec: number;
  heartHealPctPerSec: number;
  heartsCollected: number;
  /** Lowest HP seen in the window, % of Max HP (0 when the bot died). */
  hpLowPct: number;
  /** Share of the window spent below 30% HP. */
  timeBelow30Pct: number;
  deaths: number;
  /** Golden Spoons held and the Cake Tier multiplier at window end (boss-reward check). */
  goldenSpoons: number;
  cakeTierMult: number;
  topSources: { id: string; share: number }[];
}

interface BossFight {
  bossId: string;
  spawnSec: number;
  maxHp: number;
  /** Seconds from spawn to death, or null if it was still alive when the run ended. */
  durationSec: number | null;
  /** Boss HP left at run end (fraction), when not killed. */
  hpLeftFrac?: number;
  /** Damage taken by the player while this boss was alive, % Max HP per second. */
  hurtPctPerSec: number;
  deathsDuring: number;
}

function run(o: Options): unknown {
  const sim = new GameSimulation(o.seed);
  sim.startRun([{ id: 'p1', heroId: o.hero }], { seed: o.seed, mode: 'solo', asyncLevelUps: true });
  const p = sim.getPlayer('p1')!;
  const bot = createSimBot(sim, 'p1', {
    returnToGems: true,
    focusFusion: o.fusion,
    branch: o.branch,
    preferAbilities: o.prefer,
    engageBoss: o.engageBoss,
    smart: o.smart,
    skill: o.skill,
  });
  const inputs = new Map<string, PlayerInput>([['p1', bot.input]]);
  const tel = o.csv ? new SimTelemetry(sim, 'p1', o.hero, `seed=${o.seed} mode=${o.mode}${o.fusion ? ` fusion=${o.fusion}_${(o.branch ?? 'A').toLowerCase()}` : ''}`) : null;

  const dt = 1 / 20;
  const totalSec = o.minutes * 60;
  const winSec = o.every * 60;
  let t = 0;

  const windows: WindowStats[] = [];
  const fusions: { id: string; min: number; level: number }[] = [];
  const deaths: number[] = [];
  const bossFights = new Map<number, BossFight & { _taken: number; _deaths0: number }>();
  const runSources = new Map<string, number>();
  let runDamage = 0;
  let heartsTotal = 0;
  let heartsWasted = 0;

  // window accumulators
  let wDamage = 0;
  let wTaken = 0;
  let wShield = 0;
  let wHeal = 0;
  let wHeartHeal = 0;
  let wHearts = 0;
  let wLow = 1;
  let wBelow30 = 0;
  let wDeaths = 0;
  let wKills0 = 0;
  const wSources = new Map<string, number>();
  let nextWin = winSec;

  while (t < totalSec) {
    const pickEvents = bot.act(dt);
    const absorbedBefore = p.shieldAbsorbedTotal ?? 0;
    const events: SimEvent[] = sim.step(dt, inputs);
    // Only damage a shield actually soaked (shield expiry / refresh clamps don't count).
    wShield += (p.shieldAbsorbedTotal ?? 0) - absorbedBefore;
    t += dt;

    let heartPending = false;
    for (const ev of events) {
      if (ev.type === 'PlayerDamaged' && ev.playerId === 'p1') {
        wTaken += ev.amount;
        for (const b of bossFights.values()) if (b.durationSec === null) b._taken += ev.amount;
      } else if (ev.type === 'PickupCollected' && ev.playerId === 'p1' && ev.kind === 'heart') {
        wHearts++;
        heartsTotal++;
        if (heartPending) heartsWasted++;
        heartPending = true;
      } else if (ev.type === 'PlayerHealed' && ev.playerId === 'p1') {
        wHeal += ev.amount;
        if (heartPending) {
          wHeartHeal += ev.amount;
          heartPending = false;
        }
      } else if (ev.type === 'DamageDealt' && ev.playerId === 'p1') {
        // HP actually removed (no overkill), so AoE deleting trash isn't over-credited.
        const dealt = ev.effectiveAmount ?? ev.amount;
        wDamage += dealt;
        runDamage += dealt;
        const src = ev.sourceId ?? '?';
        wSources.set(src, (wSources.get(src) ?? 0) + dealt);
        runSources.set(src, (runSources.get(src) ?? 0) + dealt);
      } else if (ev.type === 'EnemyKilled' && ev.isBoss) {
        const b = bossFights.get(ev.enemyId);
        if (b && b.durationSec === null) b.durationSec = Math.round(t - b.spawnSec);
      }
    }
    if (heartPending) heartsWasted++;
    if (tel) tel.step(t, pickEvents.length > 0 ? [...pickEvents, ...events] : events);

    const knocked = p.downed || !p.alive || sim.getState() === 'gameover';
    if (o.mode === 'god') {
      if (knocked) {
        deaths.push(t);
        wDeaths++;
        p.downed = false;
        p.alive = true;
        (sim as unknown as { state: string }).state = 'playing';
      }
      p.hp = p.maxHp;
    } else {
      const frac = knocked ? 0 : Math.max(0, p.hp / p.maxHp);
      if (frac < wLow) wLow = frac;
      if (frac < 0.3) wBelow30 += dt;
      if (knocked) {
        deaths.push(t);
        wDeaths++;
        p.downed = false;
        p.alive = true;
        p.hp = p.maxHp;
        // Same 2 s grace as a real revive / level-up, so one swarm can't chain-kill the bot every tick.
        p.invulnTimer = Math.max(p.invulnTimer, 2);
        (sim as unknown as { state: string }).state = 'playing';
      }
    }

    for (const e of sim.enemies) {
      if (e.isBoss && !bossFights.has(e.id)) {
        bossFights.set(e.id, {
          bossId: e.bossId ?? '?',
          spawnSec: Math.round(t),
          maxHp: e.maxHp,
          durationSec: null,
          hurtPctPerSec: 0,
          deathsDuring: 0,
          _taken: 0,
          _deaths0: deaths.length,
        });
      }
    }
    // Bosses that vanish without an EnemyKilled event (despawn) count as fights that ended.
    for (const [id, b] of bossFights) {
      if (b.durationSec === null && !sim.enemies.some((e) => e.id === id)) {
        b.durationSec = Math.round(t - b.spawnSec);
      }
    }

    if (owned(p.ownedSynergies).length !== fusions.length) {
      for (const id of owned(p.ownedSynergies)) {
        if (!fusions.some((f) => f.id === id)) fusions.push({ id, min: round2(t / 60), level: p.level });
      }
    }

    if (t >= nextWin - 1e-6) {
      nextWin += winSec;
      const kills = sim.getKills();
      const top = [...wSources.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id, v]) => ({ id, share: round3(wDamage > 0 ? v / wDamage : 0) }));
      const perSecHp = (x: number): number => round3((x / winSec / p.maxHp) * 100);
      windows.push({
        endMin: Math.round(t / 60),
        level: p.level,
        maxHp: Math.round(p.maxHp),
        dps: Math.round(wDamage / winSec),
        killsPerMin: Math.round((kills - wKills0) / o.every),
        hurtPctPerSec: perSecHp(wTaken),
        shieldPctPerSec: perSecHp(wShield),
        healPctPerSec: perSecHp(wHeal),
        heartHealPctPerSec: perSecHp(wHeartHeal),
        heartsCollected: wHearts,
        hpLowPct: o.mode === 'god' ? 100 : Math.round(wLow * 100),
        timeBelow30Pct: round3(wBelow30 / winSec),
        deaths: wDeaths,
        goldenSpoons: p.goldenSpoons,
        cakeTierMult: round3(p.computedStats.cakeTierMult),
        topSources: top,
      });
      wKills0 = kills;
      wDamage = wTaken = wShield = wHeal = wHeartHeal = wBelow30 = 0;
      wHearts = wDeaths = 0;
      wLow = 1;
      wSources.clear();
    }
  }

  const bosses: BossFight[] = [];
  for (const [id, b] of bossFights) {
    const end = b.durationSec !== null ? b.spawnSec + b.durationSec : t;
    const span = Math.max(1, end - b.spawnSec);
    const live = sim.enemies.find((e) => e.id === id);
    bosses.push({
      bossId: b.bossId,
      spawnSec: b.spawnSec,
      maxHp: Math.round(b.maxHp),
      durationSec: b.durationSec,
      ...(b.durationSec === null && live ? { hpLeftFrac: round3(live.hp / live.maxHp) } : {}),
      hurtPctPerSec: round3((b._taken / span / p.maxHp) * 100),
      deathsDuring: deaths.filter((d) => d >= b.spawnSec && d <= end).length,
    });
  }

  if (tel && o.csv) writeFileSync(o.csv, tel.csv(t));

  const runTop = [...runSources.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, v]) => ({ id, share: round3(runDamage > 0 ? v / runDamage : 0) }));

  return {
    hero: o.hero,
    ...(o.fusion ? { targetFusion: `${o.fusion}_${(o.branch ?? 'A').toLowerCase()}` } : {}),
    seed: o.seed,
    minutes: o.minutes,
    mode: o.mode,
    finalLevel: p.level,
    finalMaxHp: Math.round(p.maxHp),
    goldenSpoons: p.goldenSpoons,
    bossesKilled: bosses.filter((b) => b.durationSec !== null).length,
    deaths: deaths.map((d) => round2(d / 60)),
    heartsCollected: heartsTotal,
    heartsWasted,
    fusions,
    bosses,
    windows,
    runTopSources: runTop,
    build: p.activeSlots.map((s) => `${s.id}:${s.level}`),
  };
}

function owned(s: ReadonlySet<string> | Iterable<string>): string[] {
  return [...s];
}
function round2(x: number): number {
  return Math.round(x * 100) / 100;
}
function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

console.log(JSON.stringify(run(parseArgs(process.argv.slice(2)))));
