// ============================================================================
// RUN TELEMETRY (balance CSV, shared by the client export and the sim bot)
// ============================================================================
//
// Samples one player's run every 10 seconds (one timeline row) and aggregates
// damage dealt per source (ability / fusion branch id). The result is a single
// CSV with `#` metadata lines and several tables, so a run can be analysed in a
// spreadsheet, with the `balance-csv` agent skill, or compared against bot runs
// with `scripts/telemetry-compare.mjs`.
//
// The same class runs in the browser (solo + co-op export) and in the headless
// sim harness (`sim-suite --csv`), so a human run and a bot run have the same
// columns. Keep it DOM-free: the browser download helper lives in the client.
//
// Solo / sim: damage, heals, pickups and upgrade picks come from `SimEvent`s
// (`consumeSimEvent`). Co-op: the wire `DamageNumber` carries the ability/fusion
// id; other own hits (burn, artifacts...) are pooled under `coop_other`, damage
// taken comes from HP drops, and picks come from `UpgradeApplied` messages.
//
// Movement and pickups-on-screen come from `tick(snap, meta, world)`, sampled
// every frame. "On screen" is a fixed 1280×720 box around the player (not the
// real viewport) so phone, desktop and bot runs are comparable.

import { ABILITIES } from '../data/abilities';
import { enemyHpMultiplier } from '../data/enemies';
import { EVOLUTION_BRANCHES } from '../data/synergies';
import type { AbilityId, EvolutionBranchId } from '../data/types';
import type { PlayerDamageSource, SimEvent } from '../sim/events';
import type { LevelUpChoice } from '../sim/types';

export const TELEMETRY_SAMPLE_SEC = 10;
/** Bumped when columns or sections are added (old files lack the newer columns). */
export const TELEMETRY_VERSION = 2;

/** Half-size of the fixed "screen" box used for pickups-on-screen counts. */
const SCREEN_HALF_W = 640;
const SCREEN_HALF_H = 360;
/** An enemy this close counts as "in contact range" for `near_enemy_pct`. */
const NEAR_ENEMY_PX = 120;
/** Radius for the `crowd_300` average (enemies around the player). */
const CROWD_PX = 300;
/** Nearest-enemy distance is capped here so an empty screen doesn't blow up the average. */
const NEAREST_CAP_PX = 1000;
/** Moving slower than this counts as standing still. */
const STILL_SPEED_PX = 30;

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
  /** Who played: a person (`player`, the default) or the headless bot (`sim`). */
  source?: 'player' | 'sim';
  /** Free-form run tag, e.g. `seed=3 bot=v1` for sim runs. */
  tag?: string;
}

/** Per-frame world view for movement / pickup stats. All positions in world px. */
export interface TelemetryEnemy {
  x: number;
  y: number;
  /** Optional extras for elite / boss lifetimes and kill counts. */
  id?: number;
  isElite?: boolean;
  isBoss?: boolean;
  maxHp?: number;
  archetypeId?: string;
  bossId?: string;
}

export interface TelemetryWorld {
  x: number;
  y: number;
  enemies: ArrayLike<TelemetryEnemy>;
  pickups: ArrayLike<{ kind: string; x: number; y: number }>;
}

/** The subset of a level-up choice the telemetry needs (also built from co-op `UpgradeApplied`). */
export interface TelemetryChoice {
  kind: LevelUpChoice['kind'];
  abilityId?: string;
  synergyId?: string;
  branchId?: string;
  branchKey?: string;
  artifactId?: string;
  masteryId?: string;
  nextLevel?: number;
}

interface SourceAgg {
  total: number;
  hits: number;
  crits: number;
  maxHit: number;
}

interface WorldWindow {
  sec: number;
  moved: number;
  stillSec: number;
  nearSec: number;
  crowdSec: number;
  nearestSec: number;
  hpFullSec: number;
  heartsScreen: number;
  magnetsScreen: number;
  gemsScreen: number;
  heartsScreenMax: number;
  magnetsScreenMax: number;
}

interface TimelineRow {
  snap: TelemetrySnapshot;
  dmgWindow: number;
  hitsWindow: number;
  maxHitWindow: number;
  takenWindow: number;
  takenBy: Record<PlayerDamageSource, number>;
  eliteKills: number;
  elitesAlive: number;
  healWindow: number;
  got: Record<PickupBucket, number>;
  world: WorldWindow;
  picks: number;
  topSource: string;
  topShare: number;
}

interface PickRow {
  tSec: number;
  level: number;
  kind: string;
  id: string;
  branch: string;
  nextLevel: number | '';
  offered: string;
  fusionOffered: string;
  fusionWaitSec: number | '';
}

interface TrackedFoe {
  kind: 'elite' | 'boss';
  name: string;
  spawnSec: number;
  endSec: number | null;
  killed: boolean;
  maxHp: number;
  /** Player DPS (last full window) when it appeared, for time-to-kill context. */
  dpsAtSpawn: number;
  levelAtSpawn: number;
}

interface TakenAgg {
  source: string;
  total: number;
  hits: number;
}

type PickupBucket = 'heart' | 'magnet' | 'chest' | 'gem' | 'other';

function pickupBucket(kind: string): PickupBucket {
  if (kind === 'heart' || kind === 'magnet' || kind === 'chest') return kind;
  if (kind.startsWith('xp_')) return 'gem';
  return 'other';
}

function emptyGot(): Record<PickupBucket, number> {
  return { heart: 0, magnet: 0, chest: 0, gem: 0, other: 0 };
}

function emptyTakenBy(): Record<PlayerDamageSource, number> {
  return { contact: 0, ranged: 0, boss: 0 };
}

function emptyWorld(): WorldWindow {
  return {
    sec: 0,
    moved: 0,
    stillSec: 0,
    nearSec: 0,
    crowdSec: 0,
    nearestSec: 0,
    hpFullSec: 0,
    heartsScreen: 0,
    magnetsScreen: 0,
    gemsScreen: 0,
    heartsScreenMax: 0,
    magnetsScreenMax: 0,
  };
}

/** Stable id for a choice: the branch for fusions, else the ability / artifact / mastery id. */
export function telemetryChoiceId(c: TelemetryChoice): string {
  if (c.kind === 'synergy') return c.branchId ?? c.synergyId ?? 'synergy';
  if (c.kind === 'artifact') return c.artifactId ?? 'artifact';
  if (c.kind === 'mastery') return c.masteryId ?? 'mastery';
  if (c.kind === 'overcharge') return `${c.synergyId ?? c.abilityId ?? '?'}+`;
  return c.abilityId ?? '?';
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
  private pickRows: PickRow[] = [];
  private sources = new Map<string, SourceAgg>();
  private windowSources = new Map<string, number>();
  private lastSampleSec = 0;
  private lastElapsed = 0;
  private lastLevel = 1;
  private windowDamage = 0;
  private windowHits = 0;
  private windowMaxHit = 0;
  private windowTaken = 0;
  private windowTakenBy = emptyTakenBy();
  private totalTakenBy = emptyTakenBy();
  private windowHeal = 0;
  private windowPicks = 0;
  private windowGot = emptyGot();
  private world = emptyWorld();
  private lastPos: { x: number; y: number } | null = null;
  private lastHp = -1;
  private totalTaken = 0;
  private totalHeal = 0;
  private offered: TelemetryChoice[] = [];
  private fusionFirstOffered = new Map<string, number>();
  private foes = new Map<number, TrackedFoe>();
  private foeList: TrackedFoe[] = [];
  private killsByType = new Map<string, number>();
  private takenByEnemy = new Map<string, TakenAgg>();
  private windowEliteKills = 0;
  private elitesAlive = 0;
  private lastDps = 0;
  private active = false;

  public reset(meta: TelemetryMeta, startedAt: Date = new Date()): void {
    this.meta = meta;
    this.startedAt = startedAt;
    this.rows = [];
    this.pickRows = [];
    this.sources.clear();
    this.windowSources.clear();
    this.lastSampleSec = 0;
    this.lastElapsed = 0;
    this.lastLevel = 1;
    this.windowDamage = 0;
    this.windowHits = 0;
    this.windowMaxHit = 0;
    this.windowTaken = 0;
    this.windowTakenBy = emptyTakenBy();
    this.totalTakenBy = emptyTakenBy();
    this.windowHeal = 0;
    this.windowPicks = 0;
    this.windowGot = emptyGot();
    this.world = emptyWorld();
    this.lastPos = null;
    this.lastHp = -1;
    this.totalTaken = 0;
    this.totalHeal = 0;
    this.offered = [];
    this.fusionFirstOffered.clear();
    this.foes.clear();
    this.foeList = [];
    this.killsByType.clear();
    this.takenByEnemy.clear();
    this.windowEliteKills = 0;
    this.elitesAlive = 0;
    this.lastDps = 0;
    this.active = true;
  }

  public hasData(): boolean {
    return this.active && (this.rows.length > 0 || this.windowDamage > 0);
  }

  /**
   * `amount` is the raw hit (max-hit stats); `effective` (HP actually removed, no overkill) feeds
   * totals, shares and DPS. Co-op wire events carry no effective amount, so it falls back to `amount`.
   */
  public recordDamage(sourceId: string | undefined, amount: number, isCrit: boolean, effective = amount): void {
    if (!this.active || !(amount > 0)) return;
    const id = sourceId || 'unknown';
    let agg = this.sources.get(id);
    if (!agg) {
      agg = { total: 0, hits: 0, crits: 0, maxHit: 0 };
      this.sources.set(id, agg);
    }
    agg.total += effective;
    agg.hits++;
    if (isCrit) agg.crits++;
    if (amount > agg.maxHit) agg.maxHit = amount;
    this.windowSources.set(id, (this.windowSources.get(id) ?? 0) + effective);
    this.windowDamage += effective;
    this.windowHits++;
    if (amount > this.windowMaxHit) this.windowMaxHit = amount;
  }

  /**
   * `source` splits damage taken into swarm contact / ranged enemies / bosses, and `enemyType`
   * (+ `elite`) names the enemy archetype that hit (solo + sim only).
   */
  public recordDamageTaken(amount: number, source?: PlayerDamageSource, enemyType?: string, elite?: boolean): void {
    if (!this.active || !(amount > 0)) return;
    this.windowTaken += amount;
    this.totalTaken += amount;
    if (source) {
      this.windowTakenBy[source] += amount;
      this.totalTakenBy[source] += amount;
      const key = `${source}:${source === 'boss' ? 'boss' : enemyType ?? '?'}${elite ? ' (elite)' : ''}`;
      let agg = this.takenByEnemy.get(key);
      if (!agg) {
        agg = { source, total: 0, hits: 0 };
        this.takenByEnemy.set(key, agg);
      }
      agg.total += amount;
      agg.hits++;
    }
  }

  /** An enemy died (solo / sim `EnemyKilled`). */
  public recordKill(enemyId: number, archetypeId: string, isBoss: boolean): void {
    if (!this.active) return;
    const foe = this.foes.get(enemyId);
    const key = isBoss ? 'boss' : foe?.kind === 'elite' ? `${archetypeId} (elite)` : archetypeId;
    this.killsByType.set(key, (this.killsByType.get(key) ?? 0) + 1);
    if (foe && foe.endSec === null) {
      foe.endSec = this.lastElapsed;
      foe.killed = true;
      this.foes.delete(enemyId);
      if (foe.kind === 'elite') this.windowEliteKills++;
    }
  }

  public recordHeal(amount: number): void {
    if (!this.active || !(amount > 0)) return;
    this.windowHeal += amount;
    this.totalHeal += amount;
  }

  public recordPickup(kind: string): void {
    if (!this.active) return;
    this.windowGot[pickupBucket(kind)]++;
  }

  /** The choices currently on offer (a new level-up card set, or the next queued batch). */
  public noteOffered(choices: readonly TelemetryChoice[]): void {
    if (!this.active) return;
    this.offered = choices.map((c) => ({ ...c }));
    for (const c of choices) {
      if (c.kind !== 'synergy') continue;
      const key = c.synergyId ?? telemetryChoiceId(c);
      if (!this.fusionFirstOffered.has(key)) this.fusionFirstOffered.set(key, this.lastElapsed);
    }
  }

  public recordPick(choice: TelemetryChoice): void {
    if (!this.active) return;
    const fusionsOffered = this.offered.filter((c) => c.kind === 'synergy').map(telemetryChoiceId);
    let wait: number | '' = '';
    if (choice.kind === 'synergy') {
      const first = this.fusionFirstOffered.get(choice.synergyId ?? telemetryChoiceId(choice));
      wait = first !== undefined ? Math.max(0, Math.round(this.lastElapsed - first)) : '';
    }
    this.pickRows.push({
      tSec: Math.round(this.lastElapsed),
      level: this.lastLevel,
      kind: choice.kind,
      id: telemetryChoiceId(choice),
      branch: choice.kind === 'synergy' ? choice.branchKey ?? (choice.branchId?.slice(-1).toUpperCase() ?? '') : '',
      nextLevel: choice.nextLevel ?? '',
      offered: this.offered.map(telemetryChoiceId).join('|'),
      fusionOffered: fusionsOffered.join('|'),
      fusionWaitSec: wait,
    });
    this.windowPicks++;
    this.offered = [];
  }

  /** Solo / sim path: feed every sim event; only `playerId`'s own events are used. */
  public consumeSimEvent(ev: SimEvent, playerId: string): void {
    if (!this.active) return;
    switch (ev.type) {
      case 'DamageDealt':
        if (ev.playerId === playerId) this.recordDamage(ev.sourceId, ev.amount, ev.isCrit, ev.effectiveAmount ?? ev.amount);
        break;
      case 'PlayerDamaged':
        if (ev.playerId === playerId) this.recordDamageTaken(ev.amount, ev.source, ev.enemyType, ev.elite);
        break;
      case 'PlayerHealed':
        if (ev.playerId === playerId) this.recordHeal(ev.amount);
        break;
      case 'PickupCollected':
        if (ev.playerId === playerId) this.recordPickup(ev.kind);
        break;
      case 'EnemyKilled':
        this.recordKill(ev.enemyId, ev.archetypeId, ev.isBoss);
        break;
      case 'LevelUpTriggered':
        if (ev.playerId === playerId && ev.choices.length > 0) this.noteOffered(ev.choices);
        break;
      case 'UpgradeChoicesQueued':
        if (ev.playerId === playerId && ev.isActive) this.noteOffered(ev.choices);
        break;
      case 'UpgradePicked':
        if (ev.playerId === playerId) {
          this.recordPick(ev.choice);
          if (ev.nextChoices.length > 0) this.noteOffered(ev.nextChoices);
        }
        break;
      default:
        break;
    }
  }

  /** Co-op path: derive damage taken from HP drops between frames (heals are ignored). */
  public trackHp(hp: number, downed: boolean): void {
    if (!this.active) return;
    if (this.lastHp >= 0 && hp < this.lastHp && !downed) this.recordDamageTaken(this.lastHp - hp);
    else if (this.lastHp > 0 && downed) this.recordDamageTaken(this.lastHp);
    this.lastHp = downed ? 0 : hp;
  }

  private sampleWorld(dt: number, snap: TelemetrySnapshot, w: TelemetryWorld): void {
    const acc = this.world;
    acc.sec += dt;
    if (this.lastPos) {
      const d = Math.hypot(w.x - this.lastPos.x, w.y - this.lastPos.y);
      // Ignore teleports (respawn / revive) so they don't read as sprinting.
      if (d < 2000 * dt + 50) {
        acc.moved += d;
        if (d / dt < STILL_SPEED_PX) acc.stillSec += dt;
      }
    }
    this.lastPos = { x: w.x, y: w.y };

    let nearest2 = NEAREST_CAP_PX * NEAREST_CAP_PX;
    let crowd = 0;
    let elites = 0;
    const seen = this.foes.size > 0 ? new Set<number>() : null;
    for (let i = 0; i < w.enemies.length; i++) {
      const e = w.enemies[i];
      if (e.id !== undefined && (e.isElite || e.isBoss)) {
        if (e.isElite) elites++;
        seen?.add(e.id);
        if (!this.foes.has(e.id)) {
          const foe: TrackedFoe = {
            kind: e.isBoss ? 'boss' : 'elite',
            name: e.isBoss ? e.bossId ?? e.archetypeId ?? 'boss' : e.archetypeId ?? 'elite',
            spawnSec: this.lastElapsed,
            endSec: null,
            killed: false,
            maxHp: e.maxHp ?? 0,
            dpsAtSpawn: this.lastDps,
            levelAtSpawn: snap.level,
          };
          this.foes.set(e.id, foe);
          this.foeList.push(foe);
        }
      }
      const d2 = (e.x - w.x) ** 2 + (e.y - w.y) ** 2;
      if (d2 < nearest2) nearest2 = d2;
      if (d2 < CROWD_PX * CROWD_PX) crowd++;
    }
    // Elites / bosses that left the list without an EnemyKilled event (co-op, despawn).
    if (seen) {
      for (const [id, foe] of this.foes) {
        if (seen.has(id) || foe.spawnSec === this.lastElapsed) continue;
        foe.endSec = this.lastElapsed;
        this.foes.delete(id);
      }
    }
    this.elitesAlive = elites;
    const nearest = Math.sqrt(nearest2);
    if (nearest < NEAR_ENEMY_PX) acc.nearSec += dt;
    acc.crowdSec += crowd * dt;
    acc.nearestSec += nearest * dt;
    if (snap.maxHp > 0 && snap.hp >= snap.maxHp - 0.5) acc.hpFullSec += dt;

    let hearts = 0;
    let magnets = 0;
    let gems = 0;
    for (let i = 0; i < w.pickups.length; i++) {
      const pk = w.pickups[i];
      if (Math.abs(pk.x - w.x) > SCREEN_HALF_W || Math.abs(pk.y - w.y) > SCREEN_HALF_H) continue;
      const b = pickupBucket(pk.kind);
      if (b === 'heart') hearts++;
      else if (b === 'magnet') magnets++;
      else if (b === 'gem') gems++;
    }
    acc.heartsScreen = hearts;
    acc.magnetsScreen = magnets;
    acc.gemsScreen = gems;
    if (hearts > acc.heartsScreenMax) acc.heartsScreenMax = hearts;
    if (magnets > acc.magnetsScreenMax) acc.magnetsScreenMax = magnets;
  }

  /**
   * Call every frame / tick; detects new runs (timer went backwards) and emits a row every 10 s.
   * Pass `world` to record movement and pickups-on-screen (omit it and those columns stay 0).
   */
  public tick(snap: TelemetrySnapshot, meta: TelemetryMeta, world?: TelemetryWorld): void {
    if (!this.active || snap.elapsedSec + 1 < this.lastElapsed) {
      this.reset(meta);
    }
    this.meta.players = meta.players;
    const dt = snap.elapsedSec - this.lastElapsed;
    this.lastElapsed = snap.elapsedSec;
    this.lastLevel = snap.level;
    if (world && dt > 0 && dt < 1) this.sampleWorld(dt, snap, world);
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
    this.lastDps = this.windowDamage / TELEMETRY_SAMPLE_SEC;
    this.rows.push({
      snap: { ...snap },
      dmgWindow: this.windowDamage,
      hitsWindow: this.windowHits,
      maxHitWindow: this.windowMaxHit,
      takenWindow: this.windowTaken,
      takenBy: this.windowTakenBy,
      eliteKills: this.windowEliteKills,
      elitesAlive: this.elitesAlive,
      healWindow: this.windowHeal,
      got: this.windowGot,
      world: this.world,
      picks: this.windowPicks,
      topSource,
      topShare: this.windowDamage > 0 ? topDmg / this.windowDamage : 0,
    });
    this.windowSources.clear();
    this.windowDamage = 0;
    this.windowHits = 0;
    this.windowMaxHit = 0;
    this.windowTaken = 0;
    this.windowTakenBy = emptyTakenBy();
    this.windowEliteKills = 0;
    this.windowHeal = 0;
    this.windowPicks = 0;
    this.windowGot = emptyGot();
    this.world = emptyWorld();
  }

  public buildCsv(final?: TelemetrySnapshot, exportedAt: Date = new Date()): string {
    const lines: string[] = [];
    const last = final ?? this.rows[this.rows.length - 1]?.snap;
    const totalDamage = [...this.sources.values()].reduce((s, a) => s + a.total, 0);
    lines.push('# Pastel Survivors run telemetry');
    lines.push(`# telemetry_version,${TELEMETRY_VERSION}`);
    lines.push(`# source,${this.meta.source ?? 'player'}`);
    if (this.meta.tag) lines.push(`# tag,${this.meta.tag}`);
    lines.push(`# exported,${exportedAt.toISOString()}`);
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
    if (this.meta.mode === 'solo') {
      lines.push(`# taken_contact,${Math.round(this.totalTakenBy.contact)}`);
      lines.push(`# taken_ranged,${Math.round(this.totalTakenBy.ranged)}`);
      lines.push(`# taken_boss,${Math.round(this.totalTakenBy.boss)}`);
    }
    lines.push(`# total_heal,${Math.round(this.totalHeal)}`);
    if (this.meta.mode === 'coop') {
      lines.push('# note,co-op damage is own hits only (burn/artifact hits pooled as coop_other); damage taken is derived from HP drops; heals and pickups are not tracked');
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
        // v2: heals, pickups, movement, picks
        'heal_window', 'hearts_got', 'magnets_got', 'chests_got', 'gems_got',
        'hearts_screen', 'magnets_screen', 'gems_screen', 'hearts_screen_max', 'magnets_screen_max',
        'move_speed', 'still_pct', 'near_enemy_pct', 'crowd_300', 'nearest_enemy', 'hp_full_pct', 'picks',
        'taken_contact', 'taken_ranged', 'taken_boss', 'elites_alive', 'elite_kills',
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
      const w = r.world;
      const ws = w.sec > 0 ? w.sec : 0;
      const per = (x: number): number => (ws > 0 ? x / ws : 0);
      lines.push(
        [
          Math.round(s.elapsedSec), s.level, s.kills, Math.round(kpm), s.aliveEnemies,
          s.bossAlive ? 1 : 0, s.bossesDefeated, Math.round(r.dmgWindow), Math.round(dps),
          r.hitsWindow, r.hitsWindow > 0 ? Math.round(r.dmgWindow / r.hitsWindow) : 0,
          Math.round(r.maxHitWindow), Math.round(r.takenWindow), Math.round(s.hp), Math.round(s.maxHp),
          Math.round(s.sugar), s.sweetnessMult, s.cakeTierMult, s.fusions, s.goldenSpoons,
          Math.round(s.streakBonus * 100), Math.round(s.critChance * 100), s.critMultiplier,
          totalMult, hpMult, dps / hpMult, csvCell(r.topSource), Math.round(r.topShare * 100) / 100,
          Math.round(r.healWindow), r.got.heart, r.got.magnet, r.got.chest, r.got.gem,
          w.heartsScreen, w.magnetsScreen, w.gemsScreen, w.heartsScreenMax, w.magnetsScreenMax,
          Math.round(per(w.moved)), Math.round(per(w.stillSec) * 100), Math.round(per(w.nearSec) * 100),
          Math.round(per(w.crowdSec) * 10) / 10, Math.round(ws > 0 ? per(w.nearestSec) : 0),
          Math.round(per(w.hpFullSec) * 100), r.picks,
          Math.round(r.takenBy.contact), Math.round(r.takenBy.ranged), Math.round(r.takenBy.boss),
          r.elitesAlive, r.eliteKills,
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
    // Pool bare fusion ids (e.g. `bastion_quake`) into their chosen branch (`bastion_quake_a`/`_b`)
    // when both appear, so dominance percentages aren't split across two rows.
    const branchBySynergy = new Map<string, string>();
    for (const id of this.sources.keys()) {
      if (Object.prototype.hasOwnProperty.call(EVOLUTION_BRANCHES, id)) {
        const b = EVOLUTION_BRANCHES[id as EvolutionBranchId];
        branchBySynergy.set(b.synergyId, id);
      }
    }
    const pooled = new Map<string, SourceAgg>();
    for (const [rawId, a] of this.sources.entries()) {
      const id = branchBySynergy.get(rawId) ?? rawId;
      const cur = pooled.get(id);
      if (!cur) {
        pooled.set(id, { total: a.total, hits: a.hits, crits: a.crits, maxHit: a.maxHit });
      } else {
        cur.total += a.total;
        cur.hits += a.hits;
        cur.crits += a.crits;
        if (a.maxHit > cur.maxHit) cur.maxHit = a.maxHit;
      }
    }
    const sorted = [...pooled.entries()].sort((a, b) => b[1].total - a[1].total);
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
    lines.push('');

    lines.push('[damage_taken_by_enemy]');
    lines.push('enemy,source,total_taken,share_pct,hits,avg_hit');
    const takenSorted = [...this.takenByEnemy.entries()].sort((a, b) => b[1].total - a[1].total);
    const takenSum = takenSorted.reduce((sum, [, a]) => sum + a.total, 0);
    for (const [key, a] of takenSorted) {
      lines.push(
        [
          csvCell(key.slice(key.indexOf(':') + 1)), a.source, Math.round(a.total),
          takenSum > 0 ? Math.round((a.total / takenSum) * 1000) / 10 : 0, a.hits,
          a.hits > 0 ? Math.round(a.total / a.hits) : 0,
        ].join(',')
      );
    }
    lines.push('');

    lines.push('[kills_by_type]');
    lines.push('enemy,kills');
    for (const [k, n] of [...this.killsByType.entries()].sort((a, b) => b[1] - a[1])) {
      lines.push(`${csvCell(k)},${n}`);
    }
    lines.push('');

    // Elites, per minute of spawn and archetype: how many, how long they lived, HP vs the curve.
    lines.push('[elites]');
    lines.push('minute,enemy,spawned,killed,life_med_sec,life_max_sec,max_hp,hp_over_curve,player_dps_at_spawn,hp_over_dps_sec');
    const groups = new Map<string, TrackedFoe[]>();
    for (const f of this.foeList) {
      if (f.kind !== 'elite') continue;
      const key = `${Math.floor(f.spawnSec / 60) + 1}|${f.name}`;
      const g = groups.get(key);
      if (g) g.push(f);
      else groups.set(key, [f]);
    }
    for (const [key, fs] of groups) {
      const [minute, name] = key.split('|');
      const lives = fs.map((f) => (f.endSec ?? this.lastElapsed) - f.spawnSec).sort((x, y) => x - y);
      const hp = Math.max(...fs.map((f) => f.maxHp));
      const dps = Math.round(fs.reduce((sum, f) => sum + f.dpsAtSpawn, 0) / fs.length);
      const curve = enemyHpMultiplier((fs[0].spawnSec + 30) / 60);
      lines.push(
        [
          minute, csvCell(name), fs.length, fs.filter((f) => f.killed).length,
          Math.round(lives[Math.floor(lives.length / 2)] * 10) / 10, Math.round(lives[lives.length - 1] * 10) / 10,
          Math.round(hp), hp > 0 ? csvCell(hp / curve) : '', dps, hp > 0 && dps > 0 ? csvCell(hp / dps) : '',
        ].join(',')
      );
    }
    lines.push('');

    lines.push('[bosses]');
    lines.push('boss,spawn_sec,end_sec,fight_sec,killed,max_hp,hp_over_curve,level,player_dps_at_spawn,hp_over_dps_sec');
    for (const f of this.foeList) {
      if (f.kind !== 'boss') continue;
      const end = f.endSec ?? this.lastElapsed;
      const curve = enemyHpMultiplier(f.spawnSec / 60);
      lines.push(
        [
          csvCell(f.name), Math.round(f.spawnSec), f.endSec === null ? '' : Math.round(f.endSec),
          Math.round(end - f.spawnSec), f.killed ? 1 : 0, Math.round(f.maxHp),
          f.maxHp > 0 ? csvCell(f.maxHp / curve) : '', f.levelAtSpawn, Math.round(f.dpsAtSpawn),
          f.maxHp > 0 && f.dpsAtSpawn > 0 ? csvCell(f.maxHp / f.dpsAtSpawn) : '',
        ].join(',')
      );
    }
    lines.push('');

    lines.push('[picks]');
    lines.push('t_sec,level,kind,id,branch,next_level,offered,fusion_offered,fusion_wait_sec');
    for (const p of this.pickRows) {
      lines.push(
        [
          p.tSec, p.level, p.kind, csvCell(p.id), p.branch, p.nextLevel,
          csvCell(p.offered), csvCell(p.fusionOffered), p.fusionWaitSec,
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
