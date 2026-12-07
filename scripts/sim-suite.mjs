#!/usr/bin/env node
/**
 * Multi-seed balance suite: runs `src/server/sim-suite.ts` for every hero × seed in parallel,
 * then writes raw JSON plus a Markdown summary with flags against balance targets.
 *
 *   npm run sim:suite                                    # 5 heroes × 5 seeds, 43 min (the 40m boss gets 3 min), revive mode
 *   npm run sim:suite -- --seeds 1,2,3 --minutes 30 --heroes ranger,mage --out sim-out/main
 *   npm run sim:suite -- --compare sim-out/main.json sim-out/branch.json --out sim-out/diff
 *   npm run sim:suite -- --heroes mage --fusion eclipse_singularity --branch B --out sim-out/eclipse-b   (steer the bot into one fusion fork)
 *   npm run sim:suite -- --heroes mage --minutes 12 --csv-dir sim-out/csv   # + one game-format CSV per run
 *     (compare with your own exported runs: node scripts/telemetry-compare.mjs --player my.csv --sim sim-out/csv)
 *   npm run sim:suite -- --heroes mage --fusions all --seeds 1,2   # one bot build per fusion branch
 *   npm run sim:suite -- --heroes mage --fusions eclipse_singularity_a,eclipse_singularity_b
 *     (the report then lists each hero@branch as its own row)
 *   npm run sim:suite -- --heroes mage --prefer boba_volley --engage-boss   # human-like bot: rush Mirage Macaron,
 *     stay in range of bosses (and inside Countess's arena ring) instead of kiting away from them
 *   npm run sim:suite -- --smart [--skill casual|mid|skilled]   # smart dodging/orbiting bot (+ optional human handicap preset)
 *
 * Targets (edit TARGETS below): boss fights 45–60 s, no single damage source above 50% of a
 * run, no bot deaths after the first 10 minutes.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname } from 'node:path';

const TARGETS = { bossMin: 45, bossMax: 60, bossMeltBelow: 30, bossWallAbove: 90, topShareMax: 0.5 };
const ALL_HEROES = ['mage', 'ranger', 'knight', 'alchemist', 'mochi_brawler'];

function parseArgs(argv) {
  const o = {
    heroes: ALL_HEROES,
    seeds: [1, 2, 3, 4, 5],
    minutes: 43,
    mode: 'revive',
    jobs: Math.max(1, cpus().length),
    out: 'sim-out/suite',
    compare: null,
    csvDir: null,
    fusions: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '--heroes') o.heroes = v.split(',');
    else if (k === '--seeds') o.seeds = v.split(',').map(Number);
    else if (k === '--minutes') o.minutes = Number(v);
    else if (k === '--mode') o.mode = v;
    else if (k === '--jobs') o.jobs = Number(v);
    else if (k === '--out') o.out = v;
    else if (k === '--fusion') o.fusion = v;
    else if (k === '--branch') o.branch = v;
    else if (k === '--compare') o.compare = [argv[i + 1], argv[i + 2]];
    else if (k === '--csv-dir') o.csvDir = v;
    else if (k === '--fusions') o.fusions = v;
    else if (k === '--prefer') o.prefer = v;
    else if (k === '--engage-boss') o.engageBoss = true;
    else if (k === '--smart') o.smart = true;
    else if (k === '--skill') {
      if (v !== 'casual' && v !== 'mid' && v !== 'skilled') throw new Error(`unknown --skill ${v}`);
      o.skill = v;
    }
  }
  return o;
}

const median = (xs) => {
  const a = xs.filter((x) => x !== null && x !== undefined && !Number.isNaN(x)).sort((x, y) => x - y);
  if (a.length === 0) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const fmt = (x, d = 0) => (x === null || x === undefined ? '–' : Number(x).toFixed(d));
const big = (x) => {
  if (x === null || x === undefined) return '–';
  const units = ['', 'K', 'M', 'B', 'T'];
  let i = 0;
  while (Math.abs(x) >= 1000 && i < units.length - 1) {
    x /= 1000;
    i++;
  }
  return `${x >= 100 || i === 0 ? x.toFixed(0) : x.toFixed(1)}${units[i]}`;
};

async function runAll(o) {
  execFileSync(
    'npx',
    ['esbuild', 'src/server/sim-suite.ts', '--bundle', '--platform=node', '--target=node22', '--format=esm', '--outfile=dist-server/sim-suite.js', '--log-level=warning'],
    { stdio: 'inherit', shell: process.platform === 'win32' }
  );
  if (o.csvDir) mkdirSync(o.csvDir, { recursive: true });
  const jobs = [];
  for (const hero of o.heroes) {
    let fusions = [null];
    if (o.fusions) {
      const own = JSON.parse(execFileSync(process.execPath, ['dist-server/sim-suite.js', '--list-fusions', hero], { encoding: 'utf8' }));
      // `all` = every branch of this hero; a list keeps only this hero's branches.
      fusions = o.fusions === 'all' ? own : o.fusions.split(',').filter((f) => own.includes(f));
      if (fusions.length === 0) continue;
    }
    for (const fusion of fusions) for (const seed of o.seeds) jobs.push({ hero, seed, fusion });
  }
  const results = [];
  let next = 0;
  let done = 0;
  const t0 = Date.now();
  const worker = async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      const out = await new Promise((resolve, reject) => {
        const args = ['dist-server/sim-suite.js', '--hero', job.hero, '--seed', String(job.seed), '--minutes', String(o.minutes), '--mode', o.mode];
        // A swept branch id (`x_a` / `x_b`) maps to --fusion x --branch A|B.
        const fusion = job.fusion ? job.fusion.replace(/_[ab]$/, '') : o.fusion;
        const branch = job.fusion ? job.fusion.slice(-1).toUpperCase() : o.branch;
        if (fusion) args.push('--fusion', fusion);
        if (branch) args.push('--branch', branch);
        if (o.prefer) args.push('--prefer', o.prefer);
        if (o.engageBoss) args.push('--engage-boss');
        if (o.smart) args.push('--smart');
        if (o.skill) args.push('--skill', o.skill);
        if (o.csvDir) args.push('--csv', `${o.csvDir}/pastel-run-sim-${job.hero}${job.fusion ? `-${job.fusion}` : ''}-s${job.seed}.csv`);
        const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'inherit'] });
        let buf = '';
        child.stdout.on('data', (d) => (buf += d));
        child.on('close', (code) => (code === 0 ? resolve(buf) : reject(new Error(`${job.hero} seed ${job.seed} exited ${code}`))));
      });
      const res = JSON.parse(out);
      // Each targeted fusion is its own report row.
      if (res.targetFusion) res.hero = `${res.hero}@${res.targetFusion}`;
      results.push(res);
      done++;
      process.stderr.write(`  [${done}/${jobs.length}] ${job.hero}${job.fusion ? `@${job.fusion}` : ''} seed ${job.seed} (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(o.jobs, jobs.length) }, worker));
  results.sort((a, b) => a.hero.localeCompare(b.hero) || a.seed - b.seed);
  return { meta: { minutes: o.minutes, mode: o.mode, seeds: o.seeds, heroes: o.heroes, ...(o.fusions ? { fusions: o.fusions } : {}), ...(o.prefer ? { prefer: o.prefer } : {}), ...(o.engageBoss ? { engageBoss: true } : {}), ...(o.smart ? { smart: true } : {}), ...(o.skill ? { skill: o.skill } : {}), createdAt: new Date().toISOString() }, runs: results };
}

/** Per-hero summary over seeds. */
function summarize(suite) {
  const byHero = new Map();
  for (const r of suite.runs) {
    if (!byHero.has(r.hero)) byHero.set(r.hero, []);
    byHero.get(r.hero).push(r);
  }
  const out = {};
  for (const [hero, runs] of byHero) {
    const winAt = (r, m) => r.windows.find((w) => w.endMin === m);
    const minutes = [...new Set(runs.flatMap((r) => r.windows.map((w) => w.endMin)))].sort((a, b) => a - b);
    const curve = minutes.map((m) => {
      const ws = runs.map((r) => winAt(r, m)).filter(Boolean);
      return {
        min: m,
        level: median(ws.map((w) => w.level)),
        maxHp: median(ws.map((w) => w.maxHp)),
        dps: median(ws.map((w) => w.dps)),
        hurt: median(ws.map((w) => w.hurtPctPerSec)),
        shield: median(ws.map((w) => w.shieldPctPerSec)),
        heal: median(ws.map((w) => w.healPctPerSec)),
        heartHeal: median(ws.map((w) => w.heartHealPctPerSec)),
        hearts: median(ws.map((w) => w.heartsCollected)),
        hpLow: median(ws.map((w) => w.hpLowPct)),
        below30: median(ws.map((w) => w.timeBelow30Pct)),
        deaths: ws.reduce((s, w) => s + w.deaths, 0) / Math.max(1, ws.length),
        topShare: median(ws.map((w) => w.topSources[0]?.share ?? 0)),
      };
    });
    // Boss fights grouped by encounter order (twin macarons share an encounter: take the slower one).
    const encounters = new Map();
    for (const r of runs) {
      const bySpawn = new Map();
      for (const b of r.bosses) {
        const k = Math.round(b.spawnSec / 60);
        const prev = bySpawn.get(k);
        const dur = b.durationSec;
        if (!prev) bySpawn.set(k, { ids: [b.bossId], dur, hp: b.maxHp, hurt: b.hurtPctPerSec, deaths: b.deathsDuring });
        else {
          prev.ids.push(b.bossId);
          prev.dur = prev.dur === null || dur === null ? null : Math.max(prev.dur, dur);
          prev.hp += b.maxHp;
          prev.hurt = Math.max(prev.hurt, b.hurtPctPerSec);
          prev.deaths = Math.max(prev.deaths, b.deathsDuring);
        }
      }
      for (const [k, v] of bySpawn) {
        if (!encounters.has(k)) encounters.set(k, []);
        encounters.get(k).push(v);
      }
    }
    const bosses = [...encounters.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([min, fights]) => {
        const durs = fights.map((f) => f.dur).filter((d) => d !== null);
        return {
          min,
          name: [...new Set(fights[0].ids.map((id) => id.replace(/_(mint|rose)$/, '')))].join('+'),
          hp: median(fights.map((f) => f.hp)),
          dur: median(durs),
          durMin: durs.length ? Math.min(...durs) : null,
          durMax: durs.length ? Math.max(...durs) : null,
          unkilled: fights.length - durs.length,
          n: fights.length,
          hurt: median(fights.map((f) => f.hurt)),
          deaths: fights.reduce((s, f) => s + f.deaths, 0),
        };
      });
    const fusionSources = new Map();
    for (const r of runs) {
      const top = r.runTopSources[0];
      if (top) fusionSources.set(top.id, (fusionSources.get(top.id) ?? 0) + 1);
    }
    out[hero] = {
      seeds: runs.length,
      finalLevel: median(runs.map((r) => r.finalLevel)),
      finalMaxHp: median(runs.map((r) => r.finalMaxHp)),
      deathsTotal: median(runs.map((r) => r.deaths.length)),
      deathsAfter10: median(runs.map((r) => r.deaths.filter((d) => d >= 10).length)),
      firstDeath: median(runs.map((r) => (r.deaths.length ? r.deaths[0] : null))),
      hearts: median(runs.map((r) => r.heartsCollected)),
      spoons: median(runs.map((r) => r.goldenSpoons)),
      bossesKilled: median(runs.map((r) => r.bossesKilled)),
      cakeTierEnd: median(runs.map((r) => r.windows.at(-1)?.cakeTierMult ?? null)),
      heartsWastedShare: median(runs.map((r) => (r.heartsCollected ? r.heartsWasted / r.heartsCollected : 0))),
      runTopShare: median(runs.map((r) => r.runTopSources[0]?.share ?? 0)),
      runTopShareMax: Math.max(...runs.map((r) => r.runTopSources[0]?.share ?? 0)),
      runTopIds: [...fusionSources.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id}×${n}`).join(', '),
      fusion1: median(runs.map((r) => r.fusions[0]?.min ?? null)),
      fusion2: median(runs.map((r) => r.fusions[1]?.min ?? null)),
      fusion3: median(runs.map((r) => r.fusions[2]?.min ?? null)),
      curve,
      bosses,
    };
  }
  return out;
}

function bossFlag(b) {
  if (b.unkilled > 0) return `⚠ ${b.unkilled}/${b.n} not killed`;
  if (b.dur === null) return '';
  if (b.dur < TARGETS.bossMeltBelow) return '⚠ melts';
  if (b.dur > TARGETS.bossWallAbove) return '⚠ wall';
  if (b.dur < TARGETS.bossMin || b.dur > TARGETS.bossMax) return 'off target';
  return '✓';
}

function report(suite) {
  const s = summarize(suite);
  const L = [];
  L.push(`# Balance suite — ${suite.meta.minutes} min, ${suite.meta.mode} mode, seeds ${suite.meta.seeds.join(',')}`);
  L.push('');
  L.push(`Targets: boss fight ${TARGETS.bossMin}–${TARGETS.bossMax}s (⚠ under ${TARGETS.bossMeltBelow}s or over ${TARGETS.bossWallAbove}s), top source ≤ ${TARGETS.topShareMax * 100}% of run damage. Values are medians over seeds.`);
  L.push('');
  L.push('| Hero | Final Lv | Max HP | Deaths (after 10m) | Hearts (wasted) | Top source share (max) | Top source | Fusions at (min) | Bosses killed / Spoons / Tiers@end |');
  L.push('|---|---|---|---|---|---|---|---|---|');
  for (const [hero, h] of Object.entries(s)) {
    const share = `${fmt(h.runTopShare * 100)}% (${fmt(h.runTopShareMax * 100)}%)${h.runTopShareMax > TARGETS.topShareMax ? ' ⚠' : ''}`;
    L.push(`| ${hero} | ${fmt(h.finalLevel)} | ${fmt(h.finalMaxHp)} | ${fmt(h.deathsTotal)} (${fmt(h.deathsAfter10)}) | ${fmt(h.hearts)} (${fmt(h.heartsWastedShare * 100)}%) | ${share} | ${h.runTopIds} | ${fmt(h.fusion1, 1)} / ${fmt(h.fusion2, 1)} / ${fmt(h.fusion3, 1)} | ${fmt(h.bossesKilled)} / ${fmt(h.spoons)} / ×${fmt(h.cakeTierEnd, 2)} |`);
  }
  L.push('');
  L.push('## Boss fights (seconds, median and range over seeds)');
  L.push('');
  L.push('| Hero | ' + (s[Object.keys(s)[0]]?.bosses ?? []).map((b) => `${b.min}m ${b.name}`).join(' | ') + ' |');
  L.push('|---|' + (s[Object.keys(s)[0]]?.bosses ?? []).map(() => '---').join('|') + '|');
  for (const [hero, h] of Object.entries(s)) {
    L.push(`| ${hero} | ` + h.bosses.map((b) => `${fmt(b.dur)} (${fmt(b.durMin)}–${fmt(b.durMax)}) ${bossFlag(b)}<br>HP ${big(b.hp)}, hurt ${fmt(b.hurt, 1)}%/s, deaths ${b.deaths}`).join(' | ') + ' |');
  }
  for (const [hero, h] of Object.entries(s)) {
    L.push('');
    L.push(`## ${hero}`);
    L.push('');
    L.push('| Min | Lv | Max HP | DPS | Hurt %HP/s | Shield %HP/s | Heal %HP/s (hearts) | Hearts | HP low % | Time <30% HP | Deaths/run | Top source share |');
    L.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const c of h.curve) {
      L.push(`| ${c.min} | ${fmt(c.level)} | ${fmt(c.maxHp)} | ${big(c.dps)} | ${fmt(c.hurt, 1)} | ${fmt(c.shield, 1)} | ${fmt(c.heal, 1)} (${fmt(c.heartHeal, 2)}) | ${fmt(c.hearts)} | ${fmt(c.hpLow)} | ${fmt(c.below30 * 100)}% | ${fmt(c.deaths, 1)} | ${fmt(c.topShare * 100)}% |`);
    }
  }
  return { md: L.join('\n') + '\n', summary: s };
}

function compare(a, b) {
  const A = summarize(a);
  const B = summarize(b);
  const L = [];
  const arrow = (x, y, d = 0, unit = '') => `${fmt(x, d)}${unit} → ${fmt(y, d)}${unit}`;
  L.push(`# Balance suite: before → after`);
  L.push('');
  L.push(`Before: ${a.meta.minutes} min, ${a.meta.mode}, seeds ${a.meta.seeds.join(',')}. After: ${b.meta.minutes} min, ${b.meta.mode}, seeds ${b.meta.seeds.join(',')}. Medians over seeds.`);
  L.push('');
  L.push('| Hero | Final Lv | Max HP @end | Deaths (after 10m) | Hearts | Top source share | DPS @20m | DPS @40m | Bosses killed | Spoons | Tiers@end |');
  L.push('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const hero of Object.keys(A)) {
    const x = A[hero];
    const y = B[hero];
    if (!y) continue;
    const at = (h, m) => h.curve.find((c) => c.min === m)?.dps ?? null;
    const shareFlag = y.runTopShareMax > TARGETS.topShareMax ? ' ⚠' : ' ✓';
    L.push(`| ${hero} | ${arrow(x.finalLevel, y.finalLevel)} | ${arrow(x.finalMaxHp, y.finalMaxHp)} | ${arrow(x.deathsTotal, y.deathsTotal)} (${arrow(x.deathsAfter10, y.deathsAfter10)}) | ${arrow(x.hearts, y.hearts)} | ${arrow(x.runTopShare * 100, y.runTopShare * 100, 0, '%')}${shareFlag} | ${big(at(x, 20))} → ${big(at(y, 20))} | ${big(at(x, 40))} → ${big(at(y, 40))} | ${arrow(x.bossesKilled, y.bossesKilled)} | ${arrow(x.spoons, y.spoons)} | ${arrow(x.cakeTierEnd, y.cakeTierEnd, 2)} |`);
  }
  L.push('');
  L.push(`## Boss fight seconds (target ${TARGETS.bossMin}–${TARGETS.bossMax}s)`);
  L.push('');
  for (const hero of Object.keys(A)) {
    if (!B[hero]) continue;
    const mins = [...new Set([...A[hero].bosses, ...B[hero].bosses].map((b) => b.min))].sort((p, q) => p - q);
    const cells = mins.map((m) => {
      const x = A[hero].bosses.find((b) => b.min === m);
      const y = B[hero].bosses.find((b) => b.min === m);
      return `${m}m: ${x ? fmt(x.dur) : '–'} → ${y ? `${fmt(y.dur)} ${bossFlag(y)}` : '–'}`;
    });
    L.push(`- **${hero}**: ${cells.join('; ')}`);
  }
  L.push('');
  L.push('## HP low % / hurt %HP/s / hearts per window');
  L.push('');
  for (const hero of Object.keys(A)) {
    if (!B[hero]) continue;
    L.push(`- **${hero}**: ` + A[hero].curve.map((c) => {
      const y = B[hero].curve.find((q) => q.min === c.min);
      return `${c.min}m low ${fmt(c.hpLow)}→${fmt(y?.hpLow)}, hurt ${fmt(c.hurt, 1)}→${fmt(y?.hurt, 1)}, hearts ${fmt(c.hearts)}→${fmt(y?.hearts)}`;
    }).join('; '));
  }
  return L.join('\n') + '\n';
}

const o = parseArgs(process.argv.slice(2));
mkdirSync(dirname(o.out + '.x'), { recursive: true });
if (o.compare) {
  const [pa, pb] = o.compare.map((p) => JSON.parse(readFileSync(p, 'utf8')));
  const md = compare(pa, pb);
  writeFileSync(`${o.out}.md`, md);
  console.log(md);
} else {
  const suite = await runAll(o);
  writeFileSync(`${o.out}.json`, JSON.stringify(suite));
  const { md } = report(suite);
  writeFileSync(`${o.out}.md`, md);
  console.log(md);
}
