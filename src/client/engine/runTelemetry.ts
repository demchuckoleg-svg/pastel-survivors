// ============================================================================
// RUN TELEMETRY (client-side balance CSV export)
// ============================================================================
//
// Samples the local player's run every 10 seconds (one timeline row) and
// aggregates damage dealt per source (ability / fusion branch id). The result
// is exported as a single CSV with `#` metadata lines and two tables, so a run
// can be analysed in a spreadsheet or with the `balance-csv` agent skill.
//
// Solo: damage sources come from `DamageDealt.sourceId`, damage taken from
// `PlayerDamaged`. Co-op: the wire `DamageNumber` carries the ability/fusion id
// (protocol v4); other own hits (burn, artifacts...) are pooled under `coop_other`,
// and damage taken comes from HP drops.

import { ABILITIES } from '@shared/data/abilities';
import { enemyHpMultiplier } from '@shared/data/enemies';
import { EVOLUTION_BRANCHES } from '@shared/data/synergies';
import type { AbilityId, EvolutionBranchId } from '@shared/data/types';

export const TELEMETRY_SAMPLE_SEC = 10;

export interface TelemetrySnapshot {
  elapsedSec: number;
  level: number;
  kills: number;
  aliveEnemies: number;
  hp: number;
  maxHp: number;
  sugar: number;
  sweetnessMult: number;
  cakeTierMult: number;
  fusions: number;
  goldenSpoons: number;
  streakBonus: number;
  critChance: number;
  critMultiplier: number;
  bossesDefeated: number;
  bossAlive: boolean;
}

export interface TelemetryMeta {
  mode: 'solo' | 'coop';
  heroId: string;
  players: number;
  build: string;
}

interface SourceAgg {
  total: number;
  hits: number;
  crits: number;
  maxHit: number;
}

interface TimelineRow {
  snap: TelemetrySnapshot;
  dmgWindow: number;
  hitsWindow: number;
  maxHitWindow: number;
  takenWindow: number;
  topSource: string;
  topShare: number;
}

export function telemetrySourceName(id: string): string {
  if (Object.prototype.hasOwnProperty.call(EVOLUTION_BRANCHES, id)) {
    const b = EVOLUTION_BRANCHES[id as EvolutionBranchId];
    return `${b.name} [${b.branch}]`;
  }
  if (Object.prototype.hasOwnProperty.call(ABILITIES, id)) {
    return ABILITIES[id as AbilityId].name;
  }
  if (id === 'burn') return 'Burn (DoT)';
  if (id === 'trail') return 'Ground trail';
  if (id === 'coop_unknown') return 'Co-op hits (source not sent)';
  if (id === 'coop_other') return 'Co-op other hits (burn, artifacts...)';
  if (id === 'unknown') return 'Unattributed';
  return id;
}

function csvCell(v: string | number): string {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return '';
    return Number.isInteger(v) ? String(v) : v.toFixed(Math.abs(v) >= 100 ? 1 : 3);
  }
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export class RunTelemetry {
  private meta: TelemetryMeta = { mode: 'solo', heroId: '?', players: 1, build: '' };
  private startedAt = new Date();
  private rows: TimelineRow[] = [];
  private sources = new Map<string, SourceAgg>();
  private windowSources = new Map<string, number>();
  private lastSampleSec = 0;
  private lastElapsed = 0;
  private windowDamage = 0;
  private windowHits = 0;
  private windowMaxHit = 0;
  private windowTaken = 0;
  private lastHp = -1;
  private totalTaken = 0;
  private active = false;

  public reset(meta: TelemetryMeta): void {
    this.meta = meta;
    this.startedAt = new Date();
    this.rows = [];
    this.sources.clear();
    this.windowSources.clear();
    this.lastSampleSec = 0;
    this.lastElapsed = 0;
    this.windowDamage = 0;
    this.windowHits = 0;
    this.windowMaxHit = 0;
    this.windowTaken = 0;
    this.lastHp = -1;
    this.totalTaken = 0;
    this.active = true;
  }

  public hasData(): boolean {
    return this.active && (this.rows.length > 0 || this.windowDamage > 0);
  }

  public recordDamage(sourceId: string | undefined, amount: number, isCrit: boolean): void {
    if (!this.active || !(amount > 0)) return;
    const id = sourceId || 'unknown';
    let agg = this.sources.get(id);
    if (!agg) {
      agg = { total: 0, hits: 0, crits: 0, maxHit: 0 };
      this.sources.set(id, agg);
    }
    agg.total += amount;
    agg.hits++;
    if (isCrit) agg.crits++;
    if (amount > agg.maxHit) agg.maxHit = amount;
    this.windowSources.set(id, (this.windowSources.get(id) ?? 0) + amount);
    this.windowDamage += amount;
    this.windowHits++;
    if (amount > this.windowMaxHit) this.windowMaxHit = amount;
  }

  public recordDamageTaken(amount: number): void {
    if (!this.active || !(amount > 0)) return;
    this.windowTaken += amount;
    this.totalTaken += amount;
  }

  /** Co-op path: derive damage taken from HP drops between frames (heals are ignored). */
  public trackHp(hp: number, downed: boolean): void {
    if (!this.active) return;
    if (this.lastHp >= 0 && hp < this.lastHp && !downed) this.recordDamageTaken(this.lastHp - hp);
    else if (this.lastHp > 0 && downed) this.recordDamageTaken(this.lastHp);
    this.lastHp = downed ? 0 : hp;
  }

  /** Call every frame; detects new runs (timer went backwards) and emits a row every 10s. */
  public tick(snap: TelemetrySnapshot, meta: TelemetryMeta): void {
    if (!this.active || snap.elapsedSec + 1 < this.lastElapsed) {
      this.reset(meta);
    }
    this.meta.players = meta.players;
    this.lastElapsed = snap.elapsedSec;
    if (snap.elapsedSec - this.lastSampleSec < TELEMETRY_SAMPLE_SEC) return;
    this.lastSampleSec = snap.elapsedSec - ((snap.elapsedSec - this.lastSampleSec) % TELEMETRY_SAMPLE_SEC);

    let topSource = '';
    let topDmg = 0;
    for (const [id, dmg] of this.windowSources) {
      if (dmg > topDmg) {
        topDmg = dmg;
        topSource = id;
      }
    }
    this.rows.push({
      snap: { ...snap },
      dmgWindow: this.windowDamage,
      hitsWindow: this.windowHits,
      maxHitWindow: this.windowMaxHit,
      takenWindow: this.windowTaken,
      topSource,
      topShare: this.windowDamage > 0 ? topDmg / this.windowDamage : 0,
    });
    this.windowSources.clear();
    this.windowDamage = 0;
    this.windowHits = 0;
    this.windowMaxHit = 0;
    this.windowTaken = 0;
  }

  public buildCsv(final?: TelemetrySnapshot): string {
    const lines: string[] = [];
    const last = final ?? this.rows[this.rows.length - 1]?.snap;
    const totalDamage = [...this.sources.values()].reduce((s, a) => s + a.total, 0);
    lines.push('# Pastel Survivors run telemetry');
    lines.push(`# exported,${new Date().toISOString()}`);
    lines.push(`# started,${this.startedAt.toISOString()}`);
    lines.push(`# mode,${this.meta.mode}`);
    lines.push(`# hero,${this.meta.heroId}`);
    lines.push(`# players,${this.meta.players}`);
    if (this.meta.build) lines.push(`# build,${this.meta.build}`);
    lines.push(`# sample_sec,${TELEMETRY_SAMPLE_SEC}`);
    if (last) {
      lines.push(`# run_sec,${Math.round(last.elapsedSec)}`);
      lines.push(`# final_level,${last.level}`);
      lines.push(`# kills,${last.kills}`);
      lines.push(`# bosses_defeated,${last.bossesDefeated}`);
    }
    lines.push(`# total_damage,${Math.round(totalDamage)}`);
    lines.push(`# total_damage_taken,${Math.round(this.totalTaken)}`);
    if (this.meta.mode === 'coop') {
      lines.push('# note,co-op damage is own hits only (burn/artifact hits pooled as coop_other); damage taken is derived from HP drops');
    }
    lines.push('');

    lines.push('[timeline]');
    lines.push(
      [
        't_sec', 'level', 'kills_total', 'kpm', 'alive', 'boss_alive', 'bosses_defeated',
        'dmg_window', 'dps', 'hits', 'avg_hit', 'max_hit', 'dmg_taken_window', 'hp', 'max_hp',
        'sugar', 'sweetness_mult', 'cake_tier_mult', 'fusions', 'spoons', 'streak_pct',
        'crit_pct', 'crit_mult', 'total_mult', 'enemy_hp_mult', 'dps_per_enemy_hp',
        'top_source', 'top_source_share',
      ].join(',')
    );
    let prevKills = 0;
    let prevT = 0;
    for (const r of this.rows) {
      const s = r.snap;
      const span = Math.max(1, s.elapsedSec - prevT);
      const kpm = ((s.kills - prevKills) / span) * 60;
      const dps = r.dmgWindow / span;
      const hpMult = enemyHpMultiplier(s.elapsedSec / 60);
      const totalMult = s.sweetnessMult * s.cakeTierMult * (1 + s.streakBonus);
      lines.push(
        [
          Math.round(s.elapsedSec), s.level, s.kills, Math.round(kpm), s.aliveEnemies,
          s.bossAlive ? 1 : 0, s.bossesDefeated, Math.round(r.dmgWindow), Math.round(dps),
          r.hitsWindow, r.hitsWindow > 0 ? Math.round(r.dmgWindow / r.hitsWindow) : 0,
          Math.round(r.maxHitWindow), Math.round(r.takenWindow), Math.round(s.hp), Math.round(s.maxHp),
          Math.round(s.sugar), s.sweetnessMult, s.cakeTierMult, s.fusions, s.goldenSpoons,
          Math.round(s.streakBonus * 100), Math.round(s.critChance * 100), s.critMultiplier,
          totalMult, hpMult, dps / hpMult, csvCell(r.topSource), Math.round(r.topShare * 100) / 100,
        ]
          .map((v) => (typeof v === 'string' ? v : csvCell(v)))
          .join(',')
      );
      prevKills = s.kills;
      prevT = s.elapsedSec;
    }
    lines.push('');

    lines.push('[damage_by_source]');
    lines.push('source_id,name,total_damage,share_pct,hits,crit_pct,avg_hit,max_hit');
    const sorted = [...this.sources.entries()].sort((a, b) => b[1].total - a[1].total);
    for (const [id, a] of sorted) {
      lines.push(
        [
          csvCell(id),
          csvCell(telemetrySourceName(id)),
          Math.round(a.total),
          totalDamage > 0 ? Math.round((a.total / totalDamage) * 1000) / 10 : 0,
          a.hits,
          a.hits > 0 ? Math.round((a.crits / a.hits) * 100) : 0,
          a.hits > 0 ? Math.round(a.total / a.hits) : 0,
          Math.round(a.maxHit),
        ].join(',')
      );
    }
    return lines.join('\n') + '\n';
  }

  public buildFilename(): string {
    const d = this.startedAt;
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
    return `pastel-run-${this.meta.mode}-${this.meta.heroId}-${stamp}.csv`;
  }
}

/** Triggers a browser download of the given CSV text. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1000);
}
