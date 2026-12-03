#!/usr/bin/env node
/**
 * Compare real-play run CSVs (pause menu / run-end DOWNLOAD RUN CSV) against bot runs written by
 * `npm run sim:suite -- --csv-dir <dir>`, to see where the sim bot plays differently from a person.
 *
 *   node scripts/telemetry-compare.mjs --player my-runs/ --sim sim-out/csv [--hero mage] [--out report.md]
 *
 * `--player` / `--sim` take files or folders (every *.csv inside). A file whose `# source,sim`
 * header says it came from the bot is always counted as a sim run. Older (v1) exports lack the
 * movement / pickup / pick columns: those cells show as "–".
 *
 * The report has: one row per run, a minute-by-minute player-vs-bot table, red flags per run
 * (one fusion doing most of the damage, near-zero damage taken, pickups piling up on screen,
 * fusions left on the table), and a list of the biggest player-vs-bot gaps with the bot knob each
 * one points at.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const FLAGS = {
  dominantShare: 0.5, // one damage source (fusion + its branches pooled) above this share
  noThreatPctPerMin: 1, // damage taken under 1% Max HP per minute...
  noThreatMinutes: 4, // ...for this many minutes in a row (after minute 2)
  heartsOnScreen: 5,
  magnetsOnScreen: 3,
  fusionWaitSec: 20,
};

// ---------------------------------------------------------------------------------------------
// Parsing

function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

function table(lines) {
  if (!lines || lines.length === 0) return [];
  const head = splitCsvLine(lines[0]);
  return lines.slice(1).map((l) => {
    const cells = splitCsvLine(l);
    const row = {};
    head.forEach((h, i) => {
      const v = cells[i];
      row[h] = v === undefined || v === '' ? null : Number.isNaN(Number(v)) ? v : Number(v);
    });
    return row;
  });
}

function parseRun(file) {
  const text = readFileSync(file, 'utf8');
  const meta = {};
  const sections = {};
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('# ') && line.includes(',')) {
      const i = line.indexOf(',');
      meta[line.slice(2, i)] = line.slice(i + 1);
    } else if (line.startsWith('[')) {
      cur = line.replace(/[[\]]/g, '').trim();
      sections[cur] = [];
    } else if (cur && line.trim()) sections[cur].push(line);
  }
  return {
    file: basename(file),
    meta,
    timeline: table(sections.timeline),
    sources: table(sections.damage_by_source),
    picks: sections.picks ? table(sections.picks) : null,
    takenByEnemy: sections.damage_taken_by_enemy ? table(sections.damage_taken_by_enemy) : null,
    kills: sections.kills_by_type ? table(sections.kills_by_type) : null,
    elites: sections.elites ? table(sections.elites) : null,
    bosses: sections.bosses ? table(sections.bosses) : null,
  };
}

function listCsv(paths) {
  const out = [];
  for (const p of paths) {
    const st = statSync(p);
    if (st.isDirectory()) {
      for (const f of readdirSync(p).sort()) if (f.endsWith('.csv')) out.push(join(p, f));
    } else out.push(p);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Metrics

/** Fusion branches (`x_a`, `x_b`) and the fusion's own id (`x`) count as one source. */
function sourceGroup(id, allIds) {
  const m = /^(.*)_[ab]$/.exec(id);
  if (m && (allIds.has(m[1]) || allIds.has(`${m[1]}_a`) || allIds.has(`${m[1]}_b`))) return m[1];
  return id;
}

const median = (xs) => {
  const a = xs.filter((x) => x !== null && x !== undefined && Number.isFinite(x)).sort((p, q) => p - q);
  if (!a.length) return null;
  const k = Math.floor(a.length / 2);
  return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2;
};
const mean = (xs) => {
  const a = xs.filter((x) => x !== null && x !== undefined && Number.isFinite(x));
  return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
};
const max = (xs) => {
  const a = xs.filter((x) => x !== null && x !== undefined && Number.isFinite(x));
  return a.length ? Math.max(...a) : null;
};
const col = (rows, k) => rows.map((r) => (typeof r[k] === 'number' ? r[k] : null));
const has = (rows, k) => rows.some((r) => typeof r[k] === 'number');

function metrics(run) {
  const tl = run.timeline;
  const runSec = Number(run.meta.run_sec ?? tl.at(-1)?.t_sec ?? 0);
  const runMin = Math.max(1 / 6, runSec / 60);
  const ids = new Set(run.sources.map((s) => String(s.source_id)));
  const grouped = new Map();
  let total = 0;
  for (const s of run.sources) {
    const g = sourceGroup(String(s.source_id), ids);
    grouped.set(g, (grouped.get(g) ?? 0) + (s.total_damage ?? 0));
    total += s.total_damage ?? 0;
  }
  const top = [...grouped.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['–', 0];
  const levelAt = (sec) => {
    const r = tl.find((x) => x.t_sec >= sec);
    return r ? r.level : null;
  };
  const fusionRow = tl.find((r) => (r.fusions ?? 0) >= 1);
  const fusionPick = run.picks?.find((p) => p.kind === 'synergy') ?? null;
  let fusionId = fusionPick ? String(fusionPick.id) : null;
  let fusionGroup = fusionId ? sourceGroup(fusionId, new Set([...ids, fusionId])) : null;
  if (!fusionGroup && fusionRow) {
    // Older exports have no [picks]: the fusion is the source with a branch id (`x_a` / `x_b`)
    // that tops the windows after the fusion count went up.
    const after = tl.filter((r) => r.t_sec >= fusionRow.t_sec && r.top_source);
    const branchy = run.sources.map((s) => String(s.source_id)).filter((id) => /_[ab]$/.test(id));
    const counts = new Map();
    for (const r of after) {
      const g = sourceGroup(String(r.top_source), ids);
      if (branchy.some((b) => sourceGroup(b, ids) === g)) counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    fusionGroup = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    if (fusionGroup) fusionId = branchy.find((b) => sourceGroup(b, ids) === fusionGroup) ?? fusionGroup;
  }
  // Share of the fusion (all its branches pooled) in the damage dealt after fusing.
  const fusionShare = fusionGroup && total > 0 ? (grouped.get(fusionGroup) ?? 0) / total : null;
  const maxHp = mean(col(tl, 'max_hp')) ?? 1;
  const taken = Number(run.meta.total_damage_taken ?? 0);
  const v2 = has(tl, 'move_speed');
  const pickOrder = (run.picks ?? []).filter((p) => p.kind === 'ability' && p.next_level === 1).map((p) => String(p.id));
  return {
    run,
    source: run.meta.source === 'sim' ? 'sim' : 'player',
    hero: run.meta.hero ?? '?',
    label: run.meta.source === 'sim' ? `bot ${run.meta.tag ?? run.file}` : `you ${run.file}`,
    v2,
    runMin,
    finalLevel: Number(run.meta.final_level ?? tl.at(-1)?.level ?? 0),
    level5: levelAt(300),
    level10: levelAt(600),
    kpm: Number(run.meta.kills ?? 0) / runMin,
    bosses: Number(run.meta.bosses_defeated ?? 0),
    fusionSec: fusionPick ? fusionPick.t_sec : fusionRow ? fusionRow.t_sec : null,
    fusionLevel: fusionPick ? fusionPick.level : fusionRow ? fusionRow.level : null,
    fusionId,
    fusionBranch: fusionPick?.branch ?? (fusionId && /_[ab]$/.test(fusionId) ? fusionId.slice(-1).toUpperCase() : null),
    fusionWait: max((run.picks ?? []).filter((p) => p.kind === 'synergy').map((p) => p.fusion_wait_sec)),
    fusionsSkipped: (run.picks ?? []).filter((p) => p.kind !== 'synergy' && p.fusion_offered).length,
    topSource: top[0],
    topShare: total > 0 ? top[1] / total : null,
    fusionShare,
    takenPctPerMin: (taken / maxHp / runMin) * 100,
    // Split of damage taken (v2 solo / sim files): swarm contact, ranged enemies, bosses.
    ...(() => {
      if (run.meta.taken_contact === undefined) return { takenContact: null, takenRanged: null, takenBoss: null, rangedShare: null };
      const c = Number(run.meta.taken_contact);
      const r = Number(run.meta.taken_ranged);
      const b = Number(run.meta.taken_boss);
      const per = (x) => (x / maxHp / runMin) * 100;
      return { takenContact: per(c), takenRanged: per(r), takenBoss: per(b), rangedShare: c + r + b > 0 ? r / (c + r + b) : null };
    })(),
    healPctPerMin: run.meta.total_heal !== undefined ? (Number(run.meta.total_heal) / maxHp / runMin) * 100 : null,
    crit: median(col(tl, 'crit_pct')),
    heartsGotPerMin: v2 ? (col(tl, 'hearts_got').reduce((s, x) => s + (x ?? 0), 0) / runMin) : null,
    magnetsGotPerMin: v2 ? (col(tl, 'magnets_got').reduce((s, x) => s + (x ?? 0), 0) / runMin) : null,
    heartsScreenMax: v2 ? max(col(tl, 'hearts_screen_max')) : null,
    magnetsScreenMax: v2 ? max(col(tl, 'magnets_screen_max')) : null,
    heartsScreenMed: v2 ? median(col(tl, 'hearts_screen')) : null,
    moveSpeed: v2 ? median(col(tl, 'move_speed')) : null,
    stillPct: v2 ? median(col(tl, 'still_pct')) : null,
    nearPct: v2 ? median(col(tl, 'near_enemy_pct')) : null,
    crowd: v2 ? median(col(tl, 'crowd_300')) : null,
    nearest: v2 ? median(col(tl, 'nearest_enemy')) : null,
    hpFullPct: v2 ? median(col(tl, 'hp_full_pct')) : null,
    pickOrder,
    topThreat: run.takenByEnemy?.[0] ? `${run.takenByEnemy[0].enemy} (${run.takenByEnemy[0].source}, ${fmt(run.takenByEnemy[0].share_pct)}%)` : null,
    eliteLife: run.elites?.length ? median(run.elites.flatMap((e) => Array(e.spawned).fill(e.life_med_sec))) : null,
    eliteHpOverDps: run.elites?.length ? median(run.elites.map((e) => e.hp_over_dps_sec)) : null,
    elitesSpawned: run.elites ? run.elites.reduce((sum, e) => sum + (e.spawned ?? 0), 0) / runMin : null,
    bossFights: run.bosses ? run.bosses.map((b) => `${b.boss} ${b.fight_sec}s${b.killed ? '' : ' (alive)'}`).join(', ') : null,
    firstBossSec: run.bosses?.[0] ? run.bosses[0].fight_sec : null,
  };
}

/** Per-minute values for one run: rows bucketed by the minute they end in. */
function perMinute(run) {
  const out = new Map();
  for (const r of run.timeline) {
    const m = Math.ceil(r.t_sec / 60);
    if (!out.has(m)) out.set(m, []);
    out.get(m).push(r);
  }
  const res = new Map();
  const ids = new Set(run.sources.map((s) => String(s.source_id)));
  for (const [m, rows] of out) {
    const maxHp = mean(col(rows, 'max_hp')) ?? 1;
    const takenSum = col(rows, 'dmg_taken_window').reduce((s, x) => s + (x ?? 0), 0);
    const span = rows.length * 10;
    // Pool each window's top source with its fusion siblings by id only (share is per window).
    const topShare = median(rows.map((r) => r.top_source_share));
    res.set(m, {
      level: rows.at(-1).level,
      dpsPerHp: median(col(rows, 'dps_per_enemy_hp')),
      takenPctPerMin: (takenSum / maxHp / span) * 60 * 100,
      topShare,
      top: rows.at(-1).top_source ? sourceGroup(String(rows.at(-1).top_source), ids) : null,
      heartsScreen: has(rows, 'hearts_screen') ? max(col(rows, 'hearts_screen_max')) : null,
      magnetsScreen: has(rows, 'magnets_screen') ? max(col(rows, 'magnets_screen_max')) : null,
      nearPct: has(rows, 'near_enemy_pct') ? mean(col(rows, 'near_enemy_pct')) : null,
      moveSpeed: has(rows, 'move_speed') ? mean(col(rows, 'move_speed')) : null,
    });
  }
  return res;
}

function flags(m) {
  const out = [];
  const tl = m.run.timeline;
  if (m.topShare !== null && m.topShare > FLAGS.dominantShare) {
    out.push(`one source does ${pct(m.topShare)} of all damage (${m.topSource}, branches pooled)`);
  }
  // Rolling 60 s: windows where the fusion group tops the chart with > 50% share.
  const ids = new Set(m.run.sources.map((s) => String(s.source_id)));
  let streak = 0;
  let worst = 0;
  for (const r of tl) {
    const g = r.top_source ? sourceGroup(String(r.top_source), ids) : null;
    if (g && r.top_source_share > FLAGS.dominantShare) streak++;
    else streak = 0;
    worst = Math.max(worst, streak);
  }
  if (worst >= 6) out.push(`a single source held > ${pct(FLAGS.dominantShare)} of damage for ${worst * 10}s in a row`);
  // No threat: damage taken under 1% Max HP / min for N minutes in a row after minute 2.
  const pm = perMinute(m.run);
  let calm = 0;
  let calmBest = 0;
  for (const [min, v] of [...pm.entries()].sort((a, b) => a[0] - b[0])) {
    if (min <= 2) continue;
    if (v.takenPctPerMin < FLAGS.noThreatPctPerMin) calm++;
    else calm = 0;
    calmBest = Math.max(calmBest, calm);
  }
  if (calmBest >= FLAGS.noThreatMinutes) out.push(`almost no damage taken for ${calmBest} minutes in a row (< ${FLAGS.noThreatPctPerMin}% Max HP/min)`);
  if (m.takenContact !== null && m.runMin >= 3 && m.takenContact < FLAGS.noThreatPctPerMin) {
    out.push(`the swarm barely touches the hero (contact damage ${fmt(m.takenContact, 2)}% Max HP/min${m.rangedShare !== null ? `; ${pct(m.rangedShare)} of damage taken is from ranged enemies` : ''})`);
  }
  if (m.heartsScreenMax !== null && m.heartsScreenMax >= FLAGS.heartsOnScreen) out.push(`up to ${m.heartsScreenMax} hearts on screen at once`);
  if (m.magnetsScreenMax !== null && m.magnetsScreenMax >= FLAGS.magnetsOnScreen) out.push(`up to ${m.magnetsScreenMax} magnets on screen at once`);
  if (m.fusionWait !== null && m.fusionWait > FLAGS.fusionWaitSec) out.push(`a fusion waited ${m.fusionWait}s between first offer and pick`);
  if (m.fusionsSkipped > 0) out.push(`${m.fusionsSkipped} level-ups skipped an offered fusion`);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Report

const fmt = (x, d = 0) => (x === null || x === undefined || !Number.isFinite(x) ? '–' : Number(x).toFixed(d));
const pct = (x) => (x === null || x === undefined ? '–' : `${Math.round(x * 100)}%`);
const mmss = (s) => (s === null || s === undefined ? '–' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);

/** Metrics compared player vs bot: [key, label, digits, what to tune in the bot]. */
const GAPS = [
  ['level5', 'Level at 5:00', 0, 'XP pickup: gem collection / magnet use (simBot gem pull)'],
  ['level10', 'Level at 10:00', 0, 'XP pickup and pick order'],
  ['kpm', 'Kills per minute', 0, 'damage build (pick order) and how close the bot fights'],
  ['fusionSec', 'First fusion at (s)', 0, 'fusion priority: rush the pair that completes a fusion'],
  ['fusionShare', 'Fusion share of damage', 2, 'which fusion and fork the bot takes (default bot: fork A; use --fusions to sweep)'],
  ['topShare', 'Top source share', 2, 'pick spread: the bot levels different weapons than you'],
  ['crit', 'Crit chance %', 0, 'pick scoring: the bot takes crit passives you skip'],
  ['takenPctPerMin', 'Damage taken (% Max HP / min)', 1, 'kiting: keep distance from the horde'],
  ['takenContact', 'Swarm contact damage (% Max HP / min)', 2, 'kiting vs melee swarms'],
  ['takenRanged', 'Ranged-enemy damage (% Max HP / min)', 2, 'dodging wisp shots'],
  ['takenBoss', 'Boss damage (% Max HP / min)', 2, 'dodging boss telegraphs'],
  ['eliteLife', 'Elite life (median s)', 1, 'how fast elites die: bot range / focus'],
  ['firstBossSec', 'First boss fight (s)', 0, 'boss damage uptime: bot positioning'],
  ['healPctPerMin', 'Healing (% Max HP / min)', 1, 'heart pickup timing'],
  ['heartsGotPerMin', 'Hearts picked up / min', 2, 'heart pickup: grab hearts only when hurt?'],
  ['heartsScreenMax', 'Max hearts on screen', 0, 'drops left lying around (bot route vs yours)'],
  ['magnetsScreenMax', 'Max magnets on screen', 0, 'drops left lying around'],
  ['moveSpeed', 'Move speed (px/s)', 0, 'movement: how much the bot walks'],
  ['stillPct', 'Standing still %', 0, 'movement: idling'],
  ['nearPct', 'Time with an enemy < 120px %', 0, 'kiting distance'],
  ['crowd', 'Enemies within 300px', 1, 'kiting: pulls packs together or walks away'],
  ['nearest', 'Nearest enemy (px)', 0, 'kiting distance'],
  ['hpFullPct', 'Time at full HP %', 0, 'danger level overall'],
];

function report(runs, heroFilter) {
  const ms = runs.map(metrics).filter((m) => !heroFilter || m.hero === heroFilter);
  const heroes = [...new Set(ms.map((m) => m.hero))].sort();
  const L = [];
  L.push('# Real play vs sim bot');
  L.push('');
  L.push(`${ms.filter((m) => m.source === 'player').length} player run(s), ${ms.filter((m) => m.source === 'sim').length} bot run(s). Bot values are medians over seeds. "–" means the file has no such column (older export).`);
  for (const hero of heroes) {
    const hs = ms.filter((m) => m.hero === hero);
    const you = hs.filter((m) => m.source === 'player');
    const bot = hs.filter((m) => m.source === 'sim');
    L.push('');
    L.push(`## ${hero}`);
    L.push('');
    L.push('### Runs');
    L.push('');
    L.push('| Run | Length | Final Lv | Lv @5m / @10m | Kills/min | First fusion | Top source (share) | Fusion share (whole run) | Taken %HP/min (swarm / ranged / boss) | Heal %HP/min | Crit % | Max hearts / magnets on screen | Move px/s | Still % | Near enemy % |');
    L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const m of hs) {
      const fusion = m.fusionSec !== null ? `${mmss(m.fusionSec)} Lv ${fmt(m.fusionLevel)}${m.fusionId ? ` ${m.fusionId}` : ''}` : '–';
      L.push(`| ${m.label} | ${mmss(m.runMin * 60)} | ${m.finalLevel} | ${fmt(m.level5)} / ${fmt(m.level10)} | ${fmt(m.kpm)} | ${fusion} | ${m.topSource} (${pct(m.topShare)}) | ${pct(m.fusionShare)} | ${fmt(m.takenPctPerMin, 1)}${m.takenContact !== null ? ` (${fmt(m.takenContact, 1)} / ${fmt(m.takenRanged, 1)} / ${fmt(m.takenBoss, 1)})` : ''} | ${fmt(m.healPctPerMin, 1)} | ${fmt(m.crit)} | ${fmt(m.heartsScreenMax)} / ${fmt(m.magnetsScreenMax)} | ${fmt(m.moveSpeed)} | ${fmt(m.stillPct)} | ${fmt(m.nearPct)} |`);
    }

    L.push('');
    L.push('### Threats, elites and bosses');
    L.push('');
    L.push('| Run | Top damage dealer to you | Elites / min | Elite life (median s) | Elite HP ÷ your DPS (s) | Boss fights |');
    L.push('|---|---|---|---|---|---|');
    for (const m of hs) {
      L.push(`| ${m.label} | ${m.topThreat ?? '–'} | ${fmt(m.elitesSpawned, 1)} | ${fmt(m.eliteLife, 1)} | ${fmt(m.eliteHpOverDps, 2)} | ${m.bossFights ?? '–'} |`);
    }

    L.push('');
    L.push('### Red flags');
    L.push('');
    let any = false;
    for (const m of hs) {
      const f = flags(m);
      if (!f.length) continue;
      any = true;
      L.push(`- **${m.label}**: ${f.join('; ')}.`);
    }
    if (!any) L.push('- none');

    if (you.length && bot.length) {
      L.push('');
      L.push('### Biggest gaps (you vs bot median)');
      L.push('');
      L.push('| Metric | You | Bot | Bot ÷ you | Bot knob |');
      L.push('|---|---|---|---|---|');
      const rows = [];
      for (const [k, label, d, knob] of GAPS) {
        const a = median(you.map((m) => m[k]));
        const b = median(bot.map((m) => m[k]));
        if (a === null || b === null) continue;
        const ratio = Math.abs(a) < 1e-9 ? (Math.abs(b) < 1e-9 ? 1 : Infinity) : b / a;
        const score = ratio === Infinity ? 99 : Math.abs(Math.log(Math.max(1e-3, ratio)));
        rows.push({ label, a, b, ratio, d, knob, score });
      }
      rows.sort((p, q) => q.score - p.score);
      for (const r of rows) {
        const mark = r.score > Math.log(1.5) ? ' ⚠' : '';
        L.push(`| ${r.label} | ${fmt(r.a, r.d)} | ${fmt(r.b, r.d)} | ${r.ratio === Infinity ? '∞' : `×${r.ratio.toFixed(2)}`}${mark} | ${r.knob} |`);
      }

      L.push('');
      L.push('### Minute by minute (you → bot median)');
      L.push('');
      L.push('| Min | Level | DPS ÷ enemy HP | Taken %HP/min | Top share | Top source | Hearts on screen | Near enemy % |');
      L.push('|---|---|---|---|---|---|---|---|');
      const yp = you.map((m) => perMinute(m.run));
      const bp = bot.map((m) => perMinute(m.run));
      const mins = [...new Set(yp.flatMap((p) => [...p.keys()]))].sort((p, q) => p - q);
      for (const min of mins) {
        const pick = (arr, k) => median(arr.map((p) => p.get(min)?.[k] ?? null));
        const topOf = (arr) => {
          const c = new Map();
          for (const p of arr) {
            const t = p.get(min)?.top;
            if (t) c.set(t, (c.get(t) ?? 0) + 1);
          }
          return [...c.entries()].sort((p, q) => q[1] - p[1])[0]?.[0] ?? '–';
        };
        const cell = (k, d) => `${fmt(pick(yp, k), d)} → ${fmt(pick(bp, k), d)}`;
        L.push(`| ${min} | ${cell('level', 0)} | ${cell('dpsPerHp', 0)} | ${cell('takenPctPerMin', 1)} | ${pct(pick(yp, 'topShare'))} → ${pct(pick(bp, 'topShare'))} | ${topOf(yp)} → ${topOf(bp)} | ${cell('heartsScreen', 0)} | ${cell('nearPct', 0)} |`);
      }

      L.push('');
      L.push('### Picks');
      L.push('');
      for (const m of hs) {
        if (!m.pickOrder.length && !m.fusionId) continue;
        L.push(`- **${m.label}**: new abilities in order ${m.pickOrder.join(' → ') || '–'}; fusion ${m.fusionId ?? '–'}${m.fusionBranch ? ` (branch ${m.fusionBranch})` : ''}.`);
      }
      if (you.every((m) => !m.run.picks)) {
        L.push('- Your files are older exports without a `[picks]` section; export a new run to compare pick order.');
      }
    }
  }
  return L.join('\n') + '\n';
}

// ---------------------------------------------------------------------------------------------

function parseArgs(argv) {
  const o = { player: [], sim: [], out: null, hero: null };
  let bucket = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--player') bucket = 'player';
    else if (a === '--sim') bucket = 'sim';
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--hero') o.hero = argv[++i];
    else if (bucket) o[bucket].push(a);
  }
  return o;
}

const o = parseArgs(process.argv.slice(2));
if (!o.player.length && !o.sim.length) {
  console.error('usage: node scripts/telemetry-compare.mjs --player <csv|dir>... --sim <csv|dir>... [--hero mage] [--out report.md]');
  process.exit(1);
}
const runs = [];
for (const f of listCsv(o.player)) runs.push(parseRun(f));
for (const f of listCsv(o.sim)) {
  const r = parseRun(f);
  r.meta.source = 'sim';
  runs.push(r);
}
const md = report(runs, o.hero);
if (o.out) writeFileSync(o.out, md);
console.log(md);
