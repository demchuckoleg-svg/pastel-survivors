import { ABILITIES, getAbilityDef } from '../data/abilities';
import { getArtifactDef } from '../data/artifacts';
import {
  CLASSES,
  MAX_ABILITY_LEVEL,
  MAX_ACTIVE_ABILITY_SLOTS,
  MAX_FUSION_SLOTS,
} from '../data/classes';
import {
  BOSS_FOLLOWUP_INTERVAL_MIN,
  BOSS_SPAWN_INTERVAL_MIN,
  BOSSES,
  COOP_BOSS_FOLLOWUP_INTERVAL_MIN,
  COOP_BOSS_SPAWN_INTERVAL_MIN,
  COOP_PACE_TIME_SCALE,
  ENEMIES,
  enemyDamage,
  getBossForEncounter,
  scaledBossHP,
  scaledEnemyHP,
  scaledEnemyXP,
  scaledSpawnRate,
  postBossSpawnMult,
  postBossXpMult,
  spawnDensityMult,
  densityXpMult,
  xpNeeded,
} from '../data/enemies';
import {
  THEMED_WAVE_AFTER_BOSS_DELAY_SEC,
  THEMED_WAVE_DURATION_SEC,
  THEMED_WAVE_FIRST_SEC,
  THEMED_WAVE_GAP_SEC,
  SHOWER_BASE_DAMAGE,
  SHOWER_FUSE_SEC,
  SHOWER_RADIUS,
  SHOWER_STRAY_INTERVAL_SEC,
  SHOWER_TARGETED_INTERVAL_SEC,
  SIEGE_ELITE_CHANCE,
  SIEGE_HP_MULT,
  SIEGE_SPEED_MULT,
  SIEGE_XP_MULT,
  SIEGE_RING_INTERVAL_SEC,
  SIEGE_RING_RADIUS,
  STAMPEDE_CHARGE_SEC,
  STAMPEDE_DAMAGE_MULT,
  STAMPEDE_HP_MULT,
  STAMPEDE_LANE_INTERVAL_SEC,
  STAMPEDE_SPEED,
  WAVE_THEMES,
  pickThemedArchetype,
  pickThemedWave,
  wispsUnlocked,
  type WaveThemeId,
} from '../data/waves';
import { fatEnemyHpMult } from '../data/scaling';
import {
  HEART_DROP_CHANCE,
  MAGNET_DROP_CHANCE,
  SMALL_SWARM_RARE_DROP_MULT,
  XP_MERGE_INTERVAL_SEC,
  XP_MERGE_RADII,
  XP_MERGE_THRESHOLD,
  maxRareDropsOnField,
  rareDropChanceMult,
} from '../data/drops';
import {
  MAX_CRIT_CHANCE,
  SUGAR_CUBE_COOLDOWN_SEC,
  SUGAR_CUBE_ELITE_DROP_CHANCE,
  SUGAR_CUBE_VALUE,
  SWEET_STREAK_WINDOW_SEC,
  computeMelt,
  getGoldenSpoonMult,
  getSweetStreakBonus,
  rollCritTier,
} from '../data/cakeStack';
import { PALETTE } from '../data/palette';
import { ENEMY_PROJECTILE_SPEED_MULT, ENEMY_SPEED_MULT, PICKUP_SPEED_MULT, PLAYER_RADIUS, PLAYER_SPEED_MULT } from '../data/tempo';
import { getEvolutionBranchDef, getSynergyDef } from '../data/synergies';
import type {
  AbilityId,
  ArtifactDef,
  ArtifactId,
  BossId,
  EnemySpriteId,
  EvolutionBranchId,
  HeroId,
  PickupSpriteId,
  SynergyDef,
  SynergyId,
} from '../data/types';
import { AbilityRunner, type CombatContext } from './abilityRunner';
import {
  BossAIManager,
  getBossDamageScale,
  getBossScaledHp,
  type BossAIContext,
} from './bossAI';
import type { PlayerDamageSource, SimEvent } from './events';
import {
  buildComputedStats,
  canEvolveMoreFusions,
  generateBossArtifactChoicesForPlayer,
  generateLevelUpChoicesForPlayer,
  getAvailableSynergyEvolutionsForPlayer,
  getUnlockedFusionSlots,
  refreshPendingChoiceBatch,
} from './progression';
import { knockbackTaken } from './math';
import { createRng, type RngSource } from './rng';
import { SpatialHash } from './spatialHash';
import {
  EnemyStateFlag,
  PlayerStateFlag,
  type ActiveAbilitySlot,
  type BossActiveInfo,
  type DamageOptions,
  type EnemyEntity,
  type EnemyProjectile,
  type EnemySnapshot,
  type GameState,
  type GlobalPassiveEntry,
  type LevelUpChoice,
  type ParticleBurstOptions,
  type PendingChoiceBatch,
  type PendingChoiceSource,
  type PersonalUpgradePayload,
  type PickupEntity,
  type PickupSnapshot,
  type PlayerId,
  type PlayerInput,
  type PlayerSnapshot,
  type PlayerState,
  type RoomMode,
  type RoomPaceMode,
  type RoomSnapshot,
  type RunStatsSnapshot,
  type UpgradeChoiceIndex,
} from './types';

export const DEFAULT_LOCAL_PLAYER_ID: PlayerId = 'local';
export const MAX_PLAYERS = 4;
export const MAX_ENEMIES = 1000;
export const MAX_PICKUPS = 400;

/** Over-cap pressure ceiling; multipliers scale linearly up to it. */
export const OVERFLOW_PRESSURE_MAX = 100;
/** Pressure added per spawn that the enemy cap turned away. */
export const OVERFLOW_PRESSURE_PER_UNIT = 0.25;
/** Proportional pressure bleed per second (equilibrium ≈ 5 × overflow spawns/s). */
export const OVERFLOW_PRESSURE_DECAY_PER_SEC = 0.05;
export const OVERFLOW_HP_BONUS = 0.2;
/** XP catch-up for pinned parties (keeps level pace close to the old elite-heavy mix). */
export const OVERFLOW_XP_BONUS = 0.6;
/** Elite share at full pressure: 6% + 0.6%/min, capped at 24% (≈ minute 30). */
export const OVERFLOW_ELITE_CHANCE_BASE = 0.06;
export const OVERFLOW_ELITE_CHANCE_PER_MIN = 0.006;
export const OVERFLOW_ELITE_CHANCE_MAX = 0.24;

export const REVIVE_CIRCLE_RADIUS = 72;
export const REVIVE_DURATION_SEC = 10.0;
export const REVIVE_HP_RATIO = 0.2;
export const BOSS_KILL_REVIVE_HP_RATIO = 0.5;
export const REVIVE_INVULN_SEC = 2.0;
export const UPGRADE_INVULN_SEC = 2.0;
export const GHOST_DRIFT_SPEED_MULT = 0.35;

export interface PlayerInitConfig {
  id: PlayerId;
  heroId: HeroId;
}

export interface StartRunOptions {
  seed?: number;
  mode?: RoomMode;
  paceMode?: RoomPaceMode;
  /** When true (default in co-op), level-ups & Boss Chests queue asynchronously without pausing the room. */
  asyncLevelUps?: boolean;
}

export interface OverflowMultipliers {
  hpMult: number;
  xpMult: number;
  eliteChance: number;
}

/**
 * Pure headless game simulation for Pastel Survivors.
 *
 * - Supports 1 player (Solo Offline) or up to 4 players (Co-op).
 * - Zero browser, DOM, Canvas, or Web Audio dependencies.
 * - Emits lightweight typed `SimEvent` objects every tick for the client
 *   renderer/audio/UI layers or authoritative co-op server to consume.
 */
export class GameSimulation {
  public readonly spatialHash: SpatialHash<EnemyEntity>;
  public readonly bossAI: BossAIManager;

  public readonly players = new Map<PlayerId, PlayerState>();
  public readonly abilityRunners = new Map<PlayerId, AbilityRunner>();

  public enemies: EnemyEntity[] = [];
  public enemyProjectiles: EnemyProjectile[] = [];
  public pickups: PickupEntity[] = [];

  private rng: RngSource;
  private state: GameState = 'menu';
  private mode: RoomMode = 'solo';
  private paceMode: RoomPaceMode = 'standard';
  private asyncLevelUps = false;
  private tickCount = 0;
  private elapsedRunSec = 0;
  /** Last heal-zone tick per `${playerId}|${sourceId}` (see healAlliesInRadius stackKey). */
  private readonly zoneHealLastSec = new Map<string, number>();

  // Reference viewport / arena dimensions used for wave spawn & recycle rings
  private arenaWidth = 1280;
  private arenaHeight = 720;

  // Wave director & run counters
  private nextEnemyId = 1;
  private nextPickupId = 1;
  private xpMergeTimer = 0;
  private nextChoiceBatchId = 1;
  private nextProjectileNetId = 1;
  private readonly replicatedEnemyProjectiles = new Map<number, EnemyProjectile>();
  private readonly seenEnemyProjIdsBuf = new Set<number>();
  private spawnAccumulator = 0;
  private overflowSpawnPressure = 0;
  private nextBossEncounterIndex = 0;
  private nextSwarmWaveSec = 45;
  private nextCandyHordeSec = 180;
  private vampOrbs: Array<{
    playerId: PlayerId;
    x: number;
    y: number;
    heal: number;
    age: number;
  }> = [];
  private kills = 0;
  private bossesDefeated = 0;
  /** Themed wave director (data/waves.ts). */
  private waveTheme: WaveThemeId = 'mixed';
  private waveThemeEndSec = 0;
  private nextThemedWaveSec = THEMED_WAVE_FIRST_SEC;
  private lastThemedWave: WaveThemeId = 'mixed';
  /** Next Stampede lane / Siege ring (run seconds). */
  private nextWaveEventSec = 0;
  /** Next Shower meteor aimed at each hero / stray meteor (run seconds). */
  private nextShowerTargetSec = 0;
  private nextShowerStraySec = 0;
  /** Pending Shower meteors (rendered in solo; sent to co-op as `meteor_mark` hazards). */
  private readonly waveHazards: Array<{
    x: number;
    y: number;
    radius: number;
    age: number;
    fuse: number;
    damage: number;
  }> = [];

  // Reusable buffers
  private readonly sepQueryBuf: EnemyEntity[] = [];
  private readonly tauntQueryBuf: EnemyEntity[] = [];
  private events: SimEvent[] = [];

  constructor(seed?: number) {
    this.rng = createRng(seed);
    this.spatialHash = new SpatialHash<EnemyEntity>(64);
    this.bossAI = new BossAIManager(() => this.rng.next());

    // Initialize a default solo local player so UI/menu queries always have a valid player
    this.createPlayerState(DEFAULT_LOCAL_PLAYER_ID, 'mage');
  }

  // ==========================================================================
  // PUBLIC ACCESSORS
  // ==========================================================================

  public getState(): GameState {
    return this.state;
  }

  public setState(next: GameState): void {
    this.state = next;
  }

  public getMode(): RoomMode {
    return this.mode;
  }

  public getPaceMode(): RoomPaceMode {
    return this.paceMode;
  }

  public setPaceMode(paceMode: RoomPaceMode): void {
    this.paceMode = paceMode;
  }

  public isAsyncLevelUps(): boolean {
    return this.asyncLevelUps;
  }

  public getTickCount(): number {
    return this.tickCount;
  }

  public getElapsedRunSec(): number {
    return this.elapsedRunSec;
  }

  public getEffectiveMinutes(): number {
    const rawMinutes = this.elapsedRunSec / 60;
    return this.paceMode === 'coop_pace' ? rawMinutes * COOP_PACE_TIME_SCALE : rawMinutes;
  }

  public getBossSpawnIntervalSec(): number {
    const intervalMin =
      this.paceMode === 'coop_pace' ? COOP_BOSS_SPAWN_INTERVAL_MIN : BOSS_SPAWN_INTERVAL_MIN;
    return intervalMin * 60;
  }

  /** Run time (sec) of the given boss encounter: first at the spawn interval, then every follow-up interval. */
  public getBossEncounterSec(encounterIndex: number): number {
    const followupMin =
      this.paceMode === 'coop_pace' ? COOP_BOSS_FOLLOWUP_INTERVAL_MIN : BOSS_FOLLOWUP_INTERVAL_MIN;
    return this.getBossSpawnIntervalSec() + encounterIndex * followupMin * 60;
  }

  public getPlayerCount(): number {
    return Math.max(1, this.players.size);
  }

  public getOverflowPressure(): number {
    return this.overflowSpawnPressure;
  }

  /**
   * Over-cap rules. Pressure (0..100) tracks how far spawns are outrunning kills while the
   * arena sits at MAX_ENEMIES, so it ramps with how overwhelmed the party is instead of
   * snapping to max the moment the cap is hit. Pinned heroes get a mild HP bump (so a
   * slow-clearing hero isn't pushed into a sponge spiral) and an XP catch-up, while the
   * elite share grows with run time, so late-game danger keeps climbing past minute 15.
   */
  public getOverflowMultipliers(): OverflowMultipliers {
    const ratio = Math.min(1, Math.max(0, this.overflowSpawnPressure) / OVERFLOW_PRESSURE_MAX);
    const minutes = this.getEffectiveMinutes();
    const eliteCap = Math.min(
      OVERFLOW_ELITE_CHANCE_MAX,
      OVERFLOW_ELITE_CHANCE_BASE + OVERFLOW_ELITE_CHANCE_PER_MIN * minutes
    );
    return {
      hpMult: 1 + ratio * OVERFLOW_HP_BONUS,
      xpMult: 1 + ratio * OVERFLOW_XP_BONUS,
      eliteChance: ratio * eliteCap,
    };
  }

  private addOverflowPressure(units: number): void {
    this.overflowSpawnPressure = Math.min(
      OVERFLOW_PRESSURE_MAX,
      this.overflowSpawnPressure + units * OVERFLOW_PRESSURE_PER_UNIT
    );
  }

  public getKills(): number {
    return this.kills;
  }

  public getBossesDefeated(): number {
    return this.bossesDefeated;
  }

  public setArenaViewport(width: number, height: number): void {
    if (width > 0 && height > 0) {
      this.arenaWidth = width;
      this.arenaHeight = height;
    }
  }

  public getArenaViewport(): { width: number; height: number } {
    return { width: this.arenaWidth, height: this.arenaHeight };
  }

  public getPlayer(playerId: PlayerId = DEFAULT_LOCAL_PLAYER_ID): PlayerState | undefined {
    return this.players.get(playerId);
  }

  public getPrimaryPlayer(): PlayerState {
    const local = this.players.get(DEFAULT_LOCAL_PLAYER_ID);
    if (local) return local;
    const first = this.players.values().next().value;
    if (!first) {
      return this.createPlayerState(DEFAULT_LOCAL_PLAYER_ID, 'mage');
    }
    return first;
  }

  public getPlayers(): PlayerState[] {
    return Array.from(this.players.values());
  }

  public getAlivePlayers(): PlayerState[] {
    const alive: PlayerState[] = [];
    for (const p of this.players.values()) {
      if (p.alive && !p.downed) alive.push(p);
    }
    return alive;
  }

  public getAbilityRunner(playerId: PlayerId = DEFAULT_LOCAL_PLAYER_ID): AbilityRunner | undefined {
    return this.abilityRunners.get(playerId);
  }

  public getActiveBoss(): EnemyEntity | null {
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].isBoss && this.enemies[i].alive) {
        return this.enemies[i];
      }
    }
    return null;
  }

  public getActiveBosses(): EnemyEntity[] {
    return this.enemies.filter((e) => e.isBoss && e.alive);
  }

  public getActiveBossInfo(): BossActiveInfo | null {
    const boss = this.getActiveBoss();
    if (!boss) return null;
    const info = this.bossAI.getBossInfo(boss);
    if (!info) return null;

    // Shared Boss HP bar for The Twin Macarons duo encounter
    if (boss.bossId === 'twin_macaron_mint' || boss.bossId === 'twin_macaron_rose') {
      const partner = boss.linkedBossId
        ? this.enemies.find((e) => e.id === boss.linkedBossId && e.alive)
        : undefined;
      if (partner) {
        return {
          ...info,
          name: 'The Twin Macarons',
          title: 'Mint & Rose Patisserie Duo',
          hp: Math.max(0, boss.hp) + Math.max(0, partner.hp),
          maxHp: boss.maxHp + partner.maxHp,
        };
      }
      return {
        ...info,
        name: boss.bossId === 'twin_macaron_mint' ? 'Mint Macaron' : 'Rose Macaron',
      };
    }

    return info;
  }

  public getNextBossCountdownSec(): number {
    const nextSec = this.getBossEncounterSec(this.nextBossEncounterIndex);
    return Math.max(0, nextSec - this.elapsedRunSec);
  }

  public getRunStatsSnapshot(playerId?: PlayerId): RunStatsSnapshot {
    const p = this.resolvePlayer(playerId);
    return {
      elapsedRunSec: this.elapsedRunSec,
      level: p.level,
      xp: p.xp,
      xpToNext: p.xpToNext,
      kills: this.kills,
      bossesDefeated: this.bossesDefeated,
    };
  }

  /**
   * Produces a broadcast-ready authoritative room snapshot for co-op clients,
   * including per-player `xp`, `xpToNext`, `level`, `revivePct`, `stateFlags`,
   * `pendingQueueCount`, and shared enemy debuff flags (`chilled`, `tauntTargetId`, `isElite`).
   */
  public getRoomSnapshot(): RoomSnapshot {
    const players: PlayerSnapshot[] = [];
    for (const p of this.players.values()) {
      players.push({
        id: p.id,
        heroId: p.heroId,
        x: p.x,
        y: p.y,
        vx: p.vx,
        vy: p.vy,
        hp: p.hp,
        maxHp: p.maxHp,
        xp: p.xp,
        xpToNext: p.xpToNext,
        level: p.level,
        facingLeft: p.facingLeft,
        aimAngle: p.aimAngle,
        alive: p.alive,
        downed: p.downed,
        revivePct: p.revivePct,
        invulnTimer: p.invulnTimer,
        stateFlags: p.stateFlags,
        pendingQueueCount: p.pendingQueueCount,
      });
    }

    const enemies: EnemySnapshot[] = [];
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      enemies.push({
        id: e.id,
        archetypeId: e.archetypeId,
        bossId: e.bossId,
        isBoss: e.isBoss,
        isElite: e.isElite,
        x: e.x,
        y: e.y,
        hp: e.hp,
        maxHp: e.maxHp,
        radius: e.radius,
        facingLeft: e.facingLeft,
        chilled: e.chilled,
        tauntTargetId: e.tauntTargetId,
        stateFlags: e.stateFlags,
      });
    }

    const pickups: PickupSnapshot[] = [];
    for (let i = 0; i < this.pickups.length; i++) {
      const item = this.pickups[i];
      pickups.push({
        id: item.id,
        kind: item.kind,
        x: item.x,
        y: item.y,
        value: item.value,
      });
    }

    return {
      tick: this.tickCount,
      elapsedRunSec: this.elapsedRunSec,
      mode: this.mode,
      paceMode: this.paceMode,
      state: this.state,
      playerCount: this.players.size,
      enemyCount: enemies.length,
      enemyCap: MAX_ENEMIES,
      overflowPressure: this.overflowSpawnPressure,
      kills: this.kills,
      bossesDefeated: this.bossesDefeated,
      nextBossCountdownSec: this.getNextBossCountdownSec(),
      players,
      enemies,
      pickups,
      activeBoss: this.getActiveBossInfo(),
    };
  }

  /**
   * Returns the private upgrade draft payload for a specific player if they have
   * an open choice batch, or `null` if their personal queue is empty.
   */
  public getRerollsLeftForPlayer(playerId?: PlayerId): number {
    const p = this.resolvePlayer(playerId);
    const head = p.pendingChoiceQueue[0];
    if (!head || head.source !== 'levelup') return 0;
    const isEvolutionFork =
      head.choices.length > 0 && head.choices.every((c) => c.kind === 'synergy');
    if (isEvolutionFork) return 0;
    return Math.max(0, p.computedStats.bonusRerolls - (head.rerollsUsed ?? 0));
  }

  public getPersonalUpgradePayload(playerId: PlayerId): PersonalUpgradePayload | null {
    const p = this.players.get(playerId);
    if (!p || p.pendingChoiceQueue.length === 0) return null;
    const head = p.pendingChoiceQueue[0];
    return {
      playerId: p.id,
      batchId: head.id,
      source: head.source,
      choices: head.choices,
      pendingQueueCount: p.pendingQueueCount,
      rerollsLeft: this.getRerollsLeftForPlayer(p.id),
      activeFusions: p.ownedSynergies.size,
      unlockedFusionSlots: getUnlockedFusionSlots(p.level),
      maxFusionSlots: MAX_FUSION_SLOTS,
    };
  }

  public getAbilityLevel(abilityId: AbilityId, playerId?: PlayerId): number {
    const p = this.resolvePlayer(playerId);
    const slot = p.activeSlots.find((s) => s.kind === 'ability' && s.id === abilityId);
    return slot ? slot.level : 0;
  }

  public drainEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  private emit(event: SimEvent): void {
    this.events.push(event);
  }

  private resolvePlayer(playerId?: PlayerId): PlayerState {
    if (playerId) {
      const found = this.players.get(playerId);
      if (found) return found;
    }
    return this.getPrimaryPlayer();
  }

  private createPlayerState(id: PlayerId, heroId: HeroId): PlayerState {
    const base = CLASSES[heroId].baseStats;
    const player: PlayerState = {
      id,
      heroId,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      speed: base.moveSpeed * PLAYER_SPEED_MULT,
      radius: PLAYER_RADIUS,
      hp: base.maxHp,
      maxHp: base.maxHp,
      xp: 0,
      xpToNext: xpNeeded(1),
      level: 1,
      facingLeft: false,
      aimAngle: 0,
      aimMode: 'auto',
      walkTime: 0,
      isMoving: false,
      invulnTimer: 0,
      hitFlashTimer: 0,
      retributionBuffTimer: 0,
      shieldHp: 0,
      shieldTimer: 0,
      hasteBuffTimer: 0,
      starlightBuffTimer: 0,
      sharedCdAuraTimer: 0,
      totemRegenTimer: 0,
      cushionCooldownTimer: 0,
      jamJarCooldownTimer: 0,
      compassHasteStacks: 0,
      compassHasteTimer: 0,
      macaronAuraTimer: 0,
      waferAegisTimer: base.waferAegisIntervalSec ? 1.5 : 0,
      mageFrostWardCooldown: 0,
      vampHealIcdTimer: 0,
      killHealIcdTimer: 0,
      vampHealWindowAmount: 0,
      vampHealWindowTimer: 0,
      alive: true,
      downed: false,
      reviveProgressSec: 0,
      revivePct: 0,
      stateFlags: PlayerStateFlag.NONE,
      activeSlots: [],
      fusionSlots: [],
      consumedAbilities: new Set<AbilityId>(),
      ownedSynergies: new Set<SynergyId>(),
      ownedSynergyBranches: new Map<SynergyId, EvolutionBranchId>(),
      ownedArtifacts: [],
      globalPassives: [],
      computedStats: buildComputedStats({
        heroId,
        globalPassives: [],
        ownedArtifacts: [],
        retributionBuffTimer: 0,
        activeSlots: [],
        goldenSpoons: this.bossesDefeated,
      }, { coop: this.mode === 'coop' }),
      masteryCount: 0,
      sugarBonus: 0,
      nextSugarCubeSec: 0,
      goldenSpoons: this.bossesDefeated,
      sweetStreakKills: 0,
      pendingLevelUps: 0,
      pendingChoiceQueue: [],
      pendingQueueCount: 0,
      pendingChoices: [],
      pendingArtifactChoices: [],
    };
    this.players.set(id, player);
    this.abilityRunners.set(id, new AbilityRunner(() => this.rng.next()));
    return player;
  }

  /**
   * Removes a disconnected player from an active room and checks if all
   * remaining connected players are downed.
   */
  public removePlayer(playerId: PlayerId): SimEvent[] {
    const runner = this.abilityRunners.get(playerId);
    if (runner && this.mode === 'coop') {
      const stale = runner.drainReplicatedProjectiles();
      for (let i = 0; i < stale.length; i++) {
        this.emit({
          type: 'ProjectileDespawned',
          netId: stale[i].netId,
          x: stale[i].x,
          y: stale[i].y,
        });
      }
    }
    this.players.delete(playerId);
    this.abilityRunners.delete(playerId);

    // Clear any enemy taunts pointing at the removed player
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].tauntTargetId === playerId) {
        this.enemies[i].tauntTargetId = null;
        this.enemies[i].tauntTimer = 0;
        this.syncEnemyStateFlags(this.enemies[i]);
      }
    }

    if (this.state === 'playing' && this.players.size > 0 && this.getAlivePlayers().length === 0) {
      this.state = 'gameover';
      this.emit({
        type: 'GameOverTriggered',
        snapshot: this.getRunStatsSnapshot(),
      });
    }

    return this.drainEvents();
  }

  private allocEnemyId(): number {
    const id = this.nextEnemyId;
    this.nextEnemyId = this.nextEnemyId >= 65535 ? 1 : this.nextEnemyId + 1;
    return id;
  }

  private allocProjectileNetId(): number {
    const id = this.nextProjectileNetId;
    this.nextProjectileNetId = this.nextProjectileNetId >= 65535 ? 1 : this.nextProjectileNetId + 1;
    return id;
  }

  // ==========================================================================
  // RUN LIFECYCLE
  // ==========================================================================

  /**
   * Starts a new run for 1 player (HeroId shorthand for Solo) or up to 4 players.
   */
  public startRun(
    config: HeroId | readonly PlayerInitConfig[] = 'mage',
    options: StartRunOptions = {}
  ): SimEvent[] {
    if (options.seed !== undefined) {
      this.rng = createRng(options.seed);
    }

    const roster: readonly PlayerInitConfig[] =
      typeof config === 'string'
        ? [{ id: DEFAULT_LOCAL_PLAYER_ID, heroId: config }]
        : config.slice(0, MAX_PLAYERS);

    this.mode = options.mode ?? (roster.length > 1 ? 'coop' : 'solo');
    this.paceMode = options.paceMode ?? (this.mode === 'coop' ? 'coop_pace' : 'standard');
    this.asyncLevelUps = options.asyncLevelUps ?? this.mode === 'coop';

    this.players.clear();
    this.abilityRunners.clear();
    this.events = [];

    this.tickCount = 0;
    this.elapsedRunSec = 0;
    this.zoneHealLastSec.clear();
    this.nextEnemyId = 1;
    this.nextPickupId = 1;
    this.xpMergeTimer = 0;
    this.nextChoiceBatchId = 1;
    this.nextProjectileNetId = 1;
    this.replicatedEnemyProjectiles.clear();
    this.seenEnemyProjIdsBuf.clear();
    this.spawnAccumulator = 0;
    this.overflowSpawnPressure = 0;
    this.nextBossEncounterIndex = 0;
    this.nextSwarmWaveSec = 45;
    this.nextCandyHordeSec = 180;
    this.vampOrbs.length = 0;
    this.kills = 0;
    this.bossesDefeated = 0;
    this.waveTheme = 'mixed';
    this.waveThemeEndSec = 0;
    this.nextThemedWaveSec = THEMED_WAVE_FIRST_SEC;
    this.lastThemedWave = 'mixed';
    this.nextWaveEventSec = 0;
    this.nextShowerTargetSec = 0;
    this.nextShowerStraySec = 0;
    this.waveHazards.length = 0;

    this.enemies.length = 0;
    this.enemyProjectiles.length = 0;
    this.pickups.length = 0;
    this.spatialHash.clear();
    this.bossAI.reset();

    for (let i = 0; i < roster.length; i++) {
      const entry = roster[i];
      const player = this.createPlayerState(entry.id, entry.heroId);
      if (roster.length > 1) {
        const angle = (Math.PI * 2 * i) / roster.length;
        player.x = Math.cos(angle) * 48;
        player.y = Math.sin(angle) * 48;
      }
      this.recomputeStats(player, false);
      const classDef = CLASSES[entry.heroId];
      this.acquireOrUpgradeAbility(classDef.startingAbilityId, player.id);
    }

    this.state = 'playing';
    return this.drainEvents();
  }

  // ==========================================================================
  // 6-SLOT CAP, GLOBAL PASSIVE LEDGER & SYNERGY EVOLUTION
  // ==========================================================================

  public canAcquireNewAbility(abilityId: AbilityId, playerId?: PlayerId): boolean {
    const p = this.resolvePlayer(playerId);
    if (p.consumedAbilities.has(abilityId)) return false;
    if (p.activeSlots.some((s) => s.kind === 'ability' && s.id === abilityId)) {
      return false;
    }
    return p.activeSlots.length < MAX_ACTIVE_ABILITY_SLOTS;
  }

  public acquireOrUpgradeAbility(abilityId: AbilityId, playerId?: PlayerId): boolean {
    const p = this.resolvePlayer(playerId);
    if (p.consumedAbilities.has(abilityId)) return false;

    const def = getAbilityDef(abilityId);
    const existing = p.activeSlots.find(
      (s) => s.kind === 'ability' && s.id === abilityId
    );

    if (existing) {
      if (existing.level >= MAX_ABILITY_LEVEL) return false;
      existing.level += 1;

      if (existing.level === 5) {
        this.recordGlobalPassive(p, {
          id: def.lv5Passive.id,
          sourceType: 'ability_lv5',
          sourceId: def.id,
          sourceName: `${def.name} Lv 5`,
          label: def.lv5Passive.label,
          modifiers: def.lv5Passive.modifiers,
        });
      } else if (existing.level === 10) {
        this.recordGlobalPassive(p, {
          id: def.lv10Passive.id,
          sourceType: 'ability_lv10',
          sourceId: def.id,
          sourceName: `${def.name} Lv 10`,
          label: def.lv10Passive.label,
          modifiers: def.lv10Passive.modifiers,
        });
      }

      this.recomputeStats(p, true);
      return true;
    }

    if (p.activeSlots.length >= MAX_ACTIVE_ABILITY_SLOTS) {
      return false;
    }

    p.activeSlots.push({
      kind: 'ability',
      id: abilityId,
      level: 1,
      cooldownTimer: 0.08,
    });
    this.recomputeStats(p, true);
    return true;
  }

  public getAvailableSynergyEvolutions(playerId?: PlayerId): SynergyDef[] {
    const p = this.resolvePlayer(playerId);
    return getAvailableSynergyEvolutionsForPlayer(p);
  }

  public evolveSynergy(
    synergyId: SynergyId,
    playerId?: PlayerId,
    branchId?: EvolutionBranchId
  ): boolean {
    const p = this.resolvePlayer(playerId);
    if (p.ownedSynergies.has(synergyId)) return false;
    if (!canEvolveMoreFusions(p)) return false;

    const syn = getSynergyDef(synergyId);
    const branch = getEvolutionBranchDef(branchId ?? synergyId);
    const [reqA, reqB] = syn.requires;

    const idxA = p.activeSlots.findIndex(
      (s) => s.kind === 'ability' && s.id === reqA && s.level >= MAX_ABILITY_LEVEL
    );
    const idxB = p.activeSlots.findIndex(
      (s) => s.kind === 'ability' && s.id === reqB && s.level >= MAX_ABILITY_LEVEL
    );
    if (idxA === -1 || idxB === -1) return false;

    // Guarantee both components' Lv 5 & Lv 10 passives remain preserved in the ledger
    for (const compId of [reqA, reqB] as const) {
      const compDef = ABILITIES[compId];
      this.recordGlobalPassive(p, {
        id: compDef.lv5Passive.id,
        sourceType: 'ability_lv5',
        sourceId: compDef.id,
        sourceName: `${compDef.name} Lv 5`,
        label: compDef.lv5Passive.label,
        modifiers: compDef.lv5Passive.modifiers,
      });
      this.recordGlobalPassive(p, {
        id: compDef.lv10Passive.id,
        sourceType: 'ability_lv10',
        sourceId: compDef.id,
        sourceName: `${compDef.name} Lv 10`,
        label: compDef.lv10Passive.label,
        modifiers: compDef.lv10Passive.modifiers,
      });
    }

    p.consumedAbilities.add(reqA);
    p.consumedAbilities.add(reqB);
    const runner = this.abilityRunners.get(p.id);
    runner?.clearEffectsForAbility(reqA);
    runner?.clearEffectsForAbility(reqB);

    p.activeSlots = p.activeSlots.filter(
      (s) => !(s.kind === 'ability' && (s.id === reqA || s.id === reqB))
    );

    const evolvedSlot: ActiveAbilitySlot = {
      kind: 'synergy',
      id: synergyId,
      branchId: branch.id,
      level: 1,
      cooldownTimer: 0.05,
    };
    p.fusionSlots.push(evolvedSlot);
    p.ownedSynergies.add(synergyId);
    p.ownedSynergyBranches.set(synergyId, branch.id);

    this.recordGlobalPassive(p, {
      id: branch.bonusPassive.id,
      sourceType: 'synergy',
      sourceId: branch.id,
      sourceName: `${branch.name} (${branch.role})`,
      label: branch.bonusPassive.label,
      modifiers: branch.bonusPassive.modifiers,
    });

    this.recomputeStats(p, true);

    this.emit({
      type: 'SynergyEvolved',
      playerId: p.id,
      synergyId: syn.id,
      branchId: branch.id,
      name: branch.name,
      color: branch.color,
      x: p.x,
      y: p.y,
    });

    return true;
  }

  public grantArtifact(artifactId: ArtifactId, playerId?: PlayerId): SimEvent[] {
    const p = this.resolvePlayer(playerId);
    this.applyArtifactInternal(p, artifactId);

    // If the head queued batch is a boss_chest batch, shift it and advance the queue
    if (p.pendingChoiceQueue.length > 0 && p.pendingChoiceQueue[0].source === 'boss_chest') {
      const chosen =
        p.pendingChoiceQueue[0].choices.find((c) => c.artifactId === artifactId) ??
        p.pendingChoiceQueue[0].choices[0];
      p.pendingChoiceQueue.shift();
      this.advanceChoiceQueueAfterPick(p, chosen);
    } else {
      p.pendingArtifactChoices = [];
      if (!p.downed && p.alive) {
        p.invulnTimer = Math.max(p.invulnTimer, UPGRADE_INVULN_SEC);
      }
      if (!this.asyncLevelUps && this.state === 'artifact') {
        if (p.pendingChoiceQueue.length > 0) {
          this.openHeadBatchForSolo(p);
        } else {
          this.state = 'playing';
        }
      }
      this.syncPlayerChoiceState(p);
    }

    return this.drainEvents();
  }

  private applyArtifactInternal(p: PlayerState, artifactId: ArtifactId): void {
    const def = getArtifactDef(artifactId);
    if (!def.isFallback && !p.ownedArtifacts.includes(artifactId)) {
      p.ownedArtifacts.push(artifactId);
    }

    const uniqueId = def.isFallback
      ? `${def.passive.id}_${p.ownedArtifacts.length}_${this.tickCount}`
      : def.passive.id;

    if (!def.isFallback) {
      this.recordGlobalPassive(p, {
        id: uniqueId,
        sourceType: 'artifact',
        sourceId: def.id,
        sourceName: def.name,
        label: def.passive.label,
        modifiers: def.passive.modifiers,
      });
    }

    this.recomputeStats(p, true);

    const fullHeal = def.specialEffect === 'full_heal_on_pickup';
    if (fullHeal && !p.downed) {
      p.hp = p.maxHp;
    }

    // Fallback once all 19 artifacts are owned: bonus heal + XP grant
    if (def.isFallback && !p.downed) {
      const bonusXp = Math.max(30, Math.round(p.xpToNext * 0.65));
      p.xp += bonusXp;
      while (p.xp >= p.xpToNext) {
        p.xp -= p.xpToNext;
        this.triggerSinglePersonalLevelUp(p);
      }
    }

    this.emit({
      type: 'ArtifactGranted',
      playerId: p.id,
      artifactId: def.id,
      name: def.name,
      color: def.color,
      x: p.x,
      y: p.y,
      fullHeal,
    });
  }

  public generateLevelUpChoices(count = 3, playerId?: PlayerId): LevelUpChoice[] {
    const p = this.resolvePlayer(playerId);
    return generateLevelUpChoicesForPlayer(p, this.rng, count);
  }

  /**
   * Consumes 1 Level-Up Reroll (granted by Cursed Licorice Dice) to re-roll the
   * active level-up choice batch. Not usable on 2-card branching evolutions or boss chests.
   */
  public rerollUpgrade(playerId?: PlayerId): SimEvent[] {
    const p = this.resolvePlayer(playerId);
    if (this.getRerollsLeftForPlayer(p.id) <= 0) {
      return this.drainEvents();
    }
    const head = p.pendingChoiceQueue[0];
    if (!head || head.source !== 'levelup') {
      return this.drainEvents();
    }

    head.rerollsUsed = (head.rerollsUsed ?? 0) + 1;
    head.choices = generateLevelUpChoicesForPlayer(p, this.rng, 3);
    this.syncPlayerChoiceState(p);

    const rerollsLeft = this.getRerollsLeftForPlayer(p.id);
    this.emit({
      type: 'UpgradeChoicesQueued',
      playerId: p.id,
      batchId: head.id,
      source: head.source,
      choices: head.choices,
      pendingQueueCount: p.pendingQueueCount,
      isActive: true,
      rerollsLeft,
    });

    if (!this.asyncLevelUps && this.state === 'levelup') {
      this.emit({
        type: 'LevelUpTriggered',
        playerId: p.id,
        newLevel: p.level,
        x: p.x,
        y: p.y,
        choices: head.choices,
        batchId: head.id,
        pendingQueueCount: p.pendingQueueCount,
        rerollsLeft,
      });
    }

    return this.drainEvents();
  }

  /**
   * Handles a player's `PICK_UPGRADE (0 | 1 | 2)` action against their active
   * head choice batch (either a personal level-up or a shared Boss Artifact roll).
   * Applies the upgrade immediately and deals the next queued set of 3 choices if any.
   */
  public pickUpgrade(playerId: PlayerId, choiceIndex: UpgradeChoiceIndex): SimEvent[] {
    const p = this.players.get(playerId);
    if (!p || p.pendingChoiceQueue.length === 0) {
      return this.drainEvents();
    }

    const head = p.pendingChoiceQueue[0];
    if (choiceIndex < 0 || choiceIndex >= head.choices.length) {
      return this.drainEvents();
    }

    const choice = head.choices[choiceIndex];
    this.applySingleChoiceEffect(p, choice);
    p.pendingChoiceQueue.shift();
    this.advanceChoiceQueueAfterPick(p, choice);

    return this.drainEvents();
  }

  public applyLevelUpChoice(choice: LevelUpChoice, playerId?: PlayerId): SimEvent[] {
    const p = this.resolvePlayer(playerId);
    this.applySingleChoiceEffect(p, choice);

    if (p.pendingChoiceQueue.length > 0) {
      p.pendingChoiceQueue.shift();
    }
    this.advanceChoiceQueueAfterPick(p, choice);

    return this.drainEvents();
  }

  private applySingleChoiceEffect(p: PlayerState, choice: LevelUpChoice): void {
    if (choice.kind === 'artifact' && choice.artifactId) {
      this.applyArtifactInternal(p, choice.artifactId);
    } else if (choice.kind === 'synergy' && choice.synergyId) {
      this.evolveSynergy(choice.synergyId, p.id, choice.branchId);
    } else if (choice.kind === 'ability' && choice.abilityId) {
      this.acquireOrUpgradeAbility(choice.abilityId, p.id);
    } else if (choice.kind === 'overcharge') {
      this.applyOvercharge(p, choice);
    } else if (choice.kind === 'mastery' && choice.masteryModifiers) {
      p.masteryCount++;
      const { projectileBonus: _ignoredProj, ...safeMasteryMods } = choice.masteryModifiers;
      this.recordGlobalPassive(p, {
        id: `${choice.masteryId ?? 'mastery'}_${p.masteryCount}`,
        sourceType: 'mastery',
        sourceId: choice.masteryId ?? 'mastery',
        sourceName: choice.title,
        label: choice.description,
        modifiers: safeMasteryMods,
      });
      this.recomputeStats(p, true);
      if (choice.masteryHeal) {
        this.healPlayer(choice.masteryHeal, p.id);
      }
    }
  }

  /** Cake Stack: +1 Overcharge level (×1.06 damage) on a maxed ability or fusion slot. */
  private applyOvercharge(p: PlayerState, choice: LevelUpChoice): void {
    const slot = choice.synergyId
      ? p.fusionSlots.find((s) => s.kind === 'synergy' && s.id === choice.synergyId)
      : p.activeSlots.find((s) => s.kind === 'ability' && s.id === choice.abilityId);
    if (!slot) return;
    slot.overcharge = (slot.overcharge ?? 0) + 1;
  }

  private advanceChoiceQueueAfterPick(p: PlayerState, pickedChoice?: LevelUpChoice): void {
    if (!p.downed && p.alive) {
      p.invulnTimer = Math.max(p.invulnTimer, UPGRADE_INVULN_SEC);
    }

    if (p.pendingChoiceQueue.length > 0) {
      // Refresh the newly active batch so all choices reflect the player's latest build
      p.pendingChoiceQueue[0] = refreshPendingChoiceBatch(p, p.pendingChoiceQueue[0], this.rng);
    }

    this.syncPlayerChoiceState(p);

    if (pickedChoice) {
      const nextHead = p.pendingChoiceQueue[0];
      this.emit({
        type: 'UpgradePicked',
        playerId: p.id,
        choice: pickedChoice,
        remainingQueueCount: p.pendingQueueCount,
        nextBatchId: nextHead?.id,
        nextChoices: nextHead ? nextHead.choices : [],
        nextRerollsLeft: nextHead ? this.getRerollsLeftForPlayer(p.id) : 0,
      });
    }

    if (!this.asyncLevelUps) {
      if (p.pendingChoiceQueue.length > 0) {
        this.openHeadBatchForSolo(p);
      } else if (this.state === 'levelup' || this.state === 'artifact') {
        this.state = 'playing';
      }
    }
  }

  private openHeadBatchForSolo(p: PlayerState): void {
    const head = p.pendingChoiceQueue[0];
    if (!head) return;

    if (head.source === 'boss_chest') {
      const artifactDefs: ArtifactDef[] = head.choices
        .filter((c): c is LevelUpChoice & { artifactId: ArtifactId } => Boolean(c.artifactId))
        .map((c) => getArtifactDef(c.artifactId));
      p.pendingArtifactChoices = artifactDefs;
      this.state = 'artifact';
      this.emit({
        type: 'BossChestOpened',
        playerId: p.id,
        x: p.x,
        y: p.y,
        choices: artifactDefs,
        upgradeChoices: head.choices,
        batchId: head.id,
        pendingQueueCount: p.pendingQueueCount,
      });
    } else {
      this.state = 'levelup';
      this.emit({
        type: 'LevelUpTriggered',
        playerId: p.id,
        newLevel: p.level,
        x: p.x,
        y: p.y,
        choices: head.choices,
        batchId: head.id,
        pendingQueueCount: p.pendingQueueCount,
        rerollsLeft: this.getRerollsLeftForPlayer(p.id),
      });
    }
  }

  public grantLevels(levels = 1, playerId?: PlayerId): SimEvent[] {
    const p = this.resolvePlayer(playerId);
    for (let i = 0; i < levels; i++) {
      this.triggerSinglePersonalLevelUp(p);
    }
    return this.drainEvents();
  }

  private triggerSinglePersonalLevelUp(player: PlayerState): void {
    player.level += 1;
    player.xpToNext = xpNeeded(player.level);
    // Cake Stack: every level adds Sugar (flat per-hit damage) and % Max HP (data/scaling.ts);
    // the Max HP gained on level-up is granted as current HP too.
    this.recomputeStats(player, true);

    // Immediately roll valid upgrade choices and push into this player's personal queue.
    const rolled = this.generateLevelUpChoices(3, player.id);
    const { batch, isActive } = this.enqueueChoiceBatch(player, 'levelup', rolled);

    if (!this.asyncLevelUps && this.state === 'playing' && isActive) {
      this.state = 'levelup';
    }

    this.emit({
      type: 'LevelUpTriggered',
      playerId: player.id,
      newLevel: player.level,
      x: player.x,
      y: player.y,
      choices: isActive ? batch.choices : [],
      batchId: batch.id,
      pendingQueueCount: player.pendingQueueCount,
      rerollsLeft: isActive ? this.getRerollsLeftForPlayer(player.id) : 0,
    });
  }

  private enqueueChoiceBatch(
    player: PlayerState,
    source: PendingChoiceSource,
    choices: LevelUpChoice[]
  ): { batch: PendingChoiceBatch; isActive: boolean } {
    const batch: PendingChoiceBatch = {
      id: this.nextChoiceBatchId++,
      source,
      choices,
      rerollsUsed: 0,
    };
    const isActive = player.pendingChoiceQueue.length === 0;
    player.pendingChoiceQueue.push(batch);
    this.syncPlayerChoiceState(player);

    this.emit({
      type: 'UpgradeChoicesQueued',
      playerId: player.id,
      batchId: batch.id,
      source,
      choices: batch.choices,
      pendingQueueCount: player.pendingQueueCount,
      isActive,
      rerollsLeft: isActive ? this.getRerollsLeftForPlayer(player.id) : 0,
    });

    return { batch, isActive };
  }

  private syncPlayerChoiceState(player: PlayerState): void {
    const head = player.pendingChoiceQueue[0];
    player.pendingChoices = head ? head.choices : [];
    player.pendingQueueCount = Math.max(0, player.pendingChoiceQueue.length - 1);
    player.pendingLevelUps = player.pendingQueueCount;

    if (head && head.source === 'boss_chest') {
      player.pendingArtifactChoices = head.choices
        .filter((c): c is LevelUpChoice & { artifactId: ArtifactId } => Boolean(c.artifactId))
        .map((c) => getArtifactDef(c.artifactId));
    } else {
      player.pendingArtifactChoices = [];
    }

    this.syncPlayerStateFlags(player);
  }

  private syncPlayerStateFlags(player: PlayerState): void {
    // Preserve transient revive-circle flags; recompute persistent status flags
    let flags =
      player.stateFlags & (PlayerStateFlag.REVIVING_ALLY | PlayerStateFlag.BEING_REVIVED);
    if (player.pendingChoiceQueue.length > 0) {
      flags |= PlayerStateFlag.CHOOSING_UPGRADE;
    }
    if (player.downed) {
      flags |= PlayerStateFlag.DOWNED;
    }
    if (!player.downed && player.invulnTimer > 0) {
      flags |= PlayerStateFlag.INVULNERABLE;
    }
    player.stateFlags = flags;
  }

  private syncEnemyStateFlags(enemy: EnemyEntity): void {
    let flags = EnemyStateFlag.NONE;
    if (enemy.slowTimer > 0) flags |= EnemyStateFlag.CHILLED;
    if (enemy.freezeTimer > 0) flags |= EnemyStateFlag.FROZEN;
    if (enemy.stunTimer > 0) flags |= EnemyStateFlag.STUNNED;
    if (enemy.burnTimer > 0) flags |= EnemyStateFlag.BURNING;
    if (enemy.tauntTimer > 0 && (enemy.tauntTargetId !== null || enemy.tauntTargetX !== null)) {
      flags |= EnemyStateFlag.TAUNTED;
    }
    if (enemy.isElite) flags |= EnemyStateFlag.ELITE;
    if (enemy.armorShredTimer > 0) flags |= EnemyStateFlag.ARMOR_SHRED;
    enemy.chilled = enemy.slowTimer > 0;
    enemy.stateFlags = flags;
  }

  public resume(playerId?: PlayerId): SimEvent[] {
    const p = this.resolvePlayer(playerId);
    if (!this.asyncLevelUps && this.state === 'paused' && p.pendingChoiceQueue.length > 0) {
      this.openHeadBatchForSolo(p);
      return this.drainEvents();
    }
    if (this.state === 'paused' || this.state === 'levelup' || this.state === 'artifact') {
      this.state = 'playing';
    }
    return this.drainEvents();
  }

  private recordGlobalPassive(player: PlayerState, entry: GlobalPassiveEntry): void {
    if (player.globalPassives.some((p) => p.id === entry.id)) return;
    player.globalPassives.push(entry);
  }

  private recomputeStats(player: PlayerState, healOnMaxHpGain: boolean): void {
    const prevMaxHp = player.maxHp;
    player.computedStats = buildComputedStats(player, { coop: this.mode === 'coop' });
    player.speed = player.computedStats.moveSpeed;
    player.maxHp = player.computedStats.maxHp;
    if (!player.downed && healOnMaxHpGain && player.maxHp > prevMaxHp) {
      player.hp = Math.min(player.maxHp, player.hp + (player.maxHp - prevMaxHp));
    } else if (!player.downed) {
      player.hp = Math.min(player.maxHp, player.hp);
    }
  }

  // ==========================================================================
  // ENEMY SPAWNING & COMBAT ACTIONS
  // ==========================================================================

  public spawnEnemy(
    archetypeId: EnemySpriteId,
    x: number,
    y: number,
    hpOverride?: number,
    opts?: { forceElite?: boolean; skipOverflow?: boolean; xpMult?: number; eliteChance?: number }
  ): EnemyEntity {
    const def = ENEMIES[archetypeId];
    const minutes = this.getEffectiveMinutes();
    const playerCount = this.getPlayerCount();
    const overflow = opts?.skipOverflow
      ? { hpMult: 1, xpMult: 1, eliteChance: 0 }
      : this.getOverflowMultipliers();

    const isElite =
      opts?.forceElite ??
      ((overflow.eliteChance > 0 && this.rng.next() < overflow.eliteChance) ||
        ((opts?.eliteChance ?? 0) > 0 && this.rng.next() < (opts?.eliteChance ?? 0)));
    const eliteHpMult = isElite ? 1.6 : 1;
    const eliteXpMult = isElite ? 2.0 : 1;
    const eliteDmgMult = isElite ? 1.15 : 1;

    const fatHpMult = isElite ? fatEnemyHpMult(minutes) : 1;
    const scaledHp =
      scaledEnemyHP(def.baseHp, minutes, playerCount) * overflow.hpMult * eliteHpMult * fatHpMult;
    const maxHp = Math.round(hpOverride ?? scaledHp);
    // Regular enemies share XP across the denser hordes; stochastic rounding keeps the
    // expected value exact for low-XP mobs (a 0.6 XP slime is worth 1 XP 60% of the time).
    const hordeXpMult =
      densityXpMult(minutes) * postBossXpMult(this.bossesDefeated);
    const rawXp =
      scaledEnemyXP(def.baseXp, minutes, playerCount) *
      overflow.xpMult *
      eliteXpMult *
      hordeXpMult *
      (opts?.xpMult ?? 1);
    const xpValue = Math.max(1, Math.floor(rawXp + this.rng.next()));
    const nearest = this.findNearestAlivePlayer(x, y);

    const enemy: EnemyEntity = {
      id: this.allocEnemyId(),
      archetypeId,
      isBoss: false,
      isElite,
      x,
      y,
      vx: 0,
      vy: 0,
      kbVx: 0,
      kbVy: 0,
      kbDrTimer: 0,
      kbHitsRecent: 0,
      radius: isElite ? Math.round(def.radius * 1.2) : def.radius,
      hp: maxHp,
      maxHp,
      speed: def.speed * ENEMY_SPEED_MULT,
      damage: enemyDamage(def.damage, minutes) * eliteDmgMult,
      xpValue,
      knockbackResist: isElite
        ? Math.min(0.85, def.knockbackResist + 0.2)
        : def.knockbackResist,
      facingLeft: nearest ? x > nearest.x : false,
      walkTime: this.rng.next() * 2,
      hitFlashTimer: 0,
      slowTimer: 0,
      slowFactor: 1,
      chilled: false,
      freezeTimer: 0,
      stunTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      burnTickTimer: 0,
      burnColor: PALETTE.coral,
      armorShredTimer: 0,
      armorShredBonus: 0,
      tauntTimer: 0,
      tauntTargetId: null,
      tauntTargetX: null,
      tauntTargetY: null,
      stateFlags: isElite ? EnemyStateFlag.ELITE : EnemyStateFlag.NONE,
      rangedCooldown: def.rangedCooldown
        ? def.rangedCooldown * (0.5 + this.rng.next() * 0.5)
        : 0,
      aiState: 'normal',
      aiTimer: 0,
      aiCooldown: def.behavior === 'chase_tank' ? 2.2 + this.rng.next() * 2.0 : 0,
      alive: true,
    };

    this.enemies.push(enemy);
    return enemy;
  }

  public spawnBoss(bossId?: BossId, encounterIndexOverride?: number): EnemyEntity {
    const anchor = this.getAlivePlayers()[0] ?? this.getPrimaryPlayer();
    const encounterIndex =
      encounterIndexOverride !== undefined
        ? encounterIndexOverride
        : bossId !== undefined
        ? this.bossesDefeated
        : this.nextBossEncounterIndex;

    const bossDef = bossId ? BOSSES[bossId] : getBossForEncounter(encounterIndex);
    const minutes = this.getEffectiveMinutes();
    const playerCount = this.getPlayerCount();
    const partyPlayers = Array.from(this.players.values());
    const avgPartyLevel =
      partyPlayers.reduce((sum, p) => sum + p.level, 0) / Math.max(1, partyPlayers.length);
    const soloBossHp = getBossScaledHp(bossDef, minutes, encounterIndex, avgPartyLevel);
    const maxHp = scaledBossHP(soloBossHp, playerCount);
    const xpValue = Math.max(40, Math.round(scaledEnemyXP(bossDef.baseXp, minutes, playerCount)));
    const contactDamage = bossDef.contactDamage * getBossDamageScale(minutes, encounterIndex);

    // Guarantee room for the boss even if regular waves hit MAX_ENEMIES
    if (this.enemies.length >= MAX_ENEMIES) {
      let farIdx = -1;
      let farDistSq = -1;
      for (let i = 0; i < this.enemies.length; i++) {
        const candidate = this.enemies[i];
        if (candidate.isBoss) continue;
        const dx = candidate.x - anchor.x;
        const dy = candidate.y - anchor.y;
        const dSq = dx * dx + dy * dy;
        if (dSq > farDistSq) {
          farDistSq = dSq;
          farIdx = i;
        }
      }
      if (farIdx !== -1) {
        this.enemies.splice(farIdx, 1);
      }
    }

    const spawnDist = Math.min(
      Math.max(260, Math.min(this.arenaWidth, this.arenaHeight) * 0.44),
      380
    );
    const angle = anchor.isMoving
      ? Math.atan2(anchor.vy, anchor.vx) + (this.rng.next() - 0.5) * 0.9
      : this.rng.next() * Math.PI * 2;
    const sx = anchor.x + Math.cos(angle) * spawnDist;
    const sy = anchor.y + Math.sin(angle) * spawnDist;

    const isTwinMacarons = bossDef.id === 'twin_macaron_mint';
    const perBossHp = isTwinMacarons ? Math.round(maxHp * 0.5) : maxHp;

    const boss: EnemyEntity = {
      id: this.allocEnemyId(),
      archetypeId: 'golem',
      bossId: bossDef.id,
      isBoss: true,
      isElite: false,
      bossEncounterIndex: encounterIndex,
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      kbVx: 0,
      kbVy: 0,
      kbDrTimer: 0,
      kbHitsRecent: 0,
      radius: bossDef.radius,
      hp: perBossHp,
      maxHp: perBossHp,
      speed: bossDef.speed * ENEMY_SPEED_MULT,
      damage: contactDamage,
      xpValue,
      knockbackResist: 1.0,
      facingLeft: sx > anchor.x,
      walkTime: 0,
      hitFlashTimer: 0,
      slowTimer: 0,
      slowFactor: 1,
      chilled: false,
      freezeTimer: 0,
      stunTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      burnTickTimer: 0,
      burnColor: bossDef.accentColor,
      armorShredTimer: 0,
      armorShredBonus: 0,
      tauntTimer: 0,
      tauntTargetId: null,
      tauntTargetX: null,
      tauntTargetY: null,
      stateFlags: EnemyStateFlag.NONE,
      rangedCooldown: 0,
      aiState: 'normal',
      aiTimer: 0,
      aiCooldown: 0,
      alive: true,
    };

    this.enemies.push(boss);
    this.bossAI.registerBoss(boss, bossDef.id, encounterIndex);

    // Spawn linked Rose Macaron partner symmetrically opposite Mint Macaron
    if (isTwinMacarons) {
      const roseDef = BOSSES.twin_macaron_rose;
      const roseAngle = angle + Math.PI * 0.85;
      const rx = anchor.x + Math.cos(roseAngle) * spawnDist;
      const ry = anchor.y + Math.sin(roseAngle) * spawnDist;
      const roseContactDmg = roseDef.contactDamage * getBossDamageScale(minutes, encounterIndex);
      const rose: EnemyEntity = {
        id: this.allocEnemyId(),
        archetypeId: 'golem',
        bossId: roseDef.id,
        linkedBossId: boss.id,
        isBoss: true,
        isElite: false,
        bossEncounterIndex: encounterIndex,
        x: rx,
        y: ry,
        vx: 0,
        vy: 0,
        kbVx: 0,
        kbVy: 0,
        kbDrTimer: 0,
        kbHitsRecent: 0,
        radius: roseDef.radius,
        hp: perBossHp,
        maxHp: perBossHp,
        speed: roseDef.speed * ENEMY_SPEED_MULT,
        damage: roseContactDmg,
        xpValue,
        knockbackResist: 1.0,
        facingLeft: rx > anchor.x,
        walkTime: 0,
        hitFlashTimer: 0,
        slowTimer: 0,
        slowFactor: 1,
        chilled: false,
        freezeTimer: 0,
        stunTimer: 0,
        burnTimer: 0,
        burnDps: 0,
        burnTickTimer: 0,
        burnColor: roseDef.accentColor,
        armorShredTimer: 0,
        armorShredBonus: 0,
        tauntTimer: 0,
        tauntTargetId: null,
        tauntTargetX: null,
        tauntTargetY: null,
        stateFlags: EnemyStateFlag.NONE,
        rangedCooldown: 0,
        aiState: 'normal',
        aiTimer: 0,
        aiCooldown: 0,
        alive: true,
      };
      boss.linkedBossId = rose.id;
      this.enemies.push(rose);
      this.bossAI.registerBoss(rose, roseDef.id, encounterIndex);
    }

    const info = this.getActiveBossInfo();
    if (info) {
      this.emit({
        type: 'BossSpawned',
        boss: info,
        x: sx,
        y: sy,
      });
    }

    return boss;
  }

  public spawnPickup(
    kind: PickupSpriteId,
    x: number,
    y: number,
    value = 0,
    sourceBossId?: BossId
  ): void {
    // Soft cap XP gems to protect framerate in extreme swarms (never cap hearts/magnets/chests).
    // At the cap, the idle XP gem farthest from every hero is folded into the new drop, so the
    // field keeps its gems where the fight is and no XP is lost. (Folding new drops into the
    // oldest gem instead parked all late-game XP in one gem the hero had left far behind.)
    if (kind.startsWith('xp_') && this.pickups.length >= MAX_PICKUPS) {
      const farIdx = this.findFarthestIdleXpPickup();
      if (farIdx >= 0) {
        value += this.pickups[farIdx].value;
        kind = 'xp_cluster';
        this.pickups.splice(farIdx, 1);
      }
    }

    // Hearts / Magnets: cap how many sit on the field; at the cap the oldest idle one
    // makes room for the new drop (data/drops.ts).
    if (kind === 'heart' || kind === 'magnet') {
      const cap = maxRareDropsOnField(kind, this.players.size);
      let count = 0;
      let oldestIdle = -1;
      for (let i = 0; i < this.pickups.length; i++) {
        const p = this.pickups[i];
        if (p.kind !== kind) continue;
        count++;
        if (oldestIdle < 0 && !p.magnetized) oldestIdle = i;
      }
      if (count >= cap) {
        if (oldestIdle < 0) return;
        this.pickups.splice(oldestIdle, 1);
      }
    }

    const scatter = kind === 'chest' ? 14 : 45;
    const pickupId = this.nextPickupId;
    this.nextPickupId = this.nextPickupId >= 65535 ? 1 : this.nextPickupId + 1;
    this.pickups.push({
      id: pickupId,
      kind,
      x,
      y,
      vx: (this.rng.next() - 0.5) * scatter,
      vy: (this.rng.next() - 0.5) * scatter,
      value,
      radius: kind === 'chest' ? 20 : 10,
      magnetized: false,
      age: 0,
    });

    if (kind === 'chest') {
      this.emit({
        type: 'ChestSpawned',
        x,
        y,
        sourceBossId,
      });
    }
  }

  /**
   * Index of the idle (not flying to a hero) XP gem whose nearest living hero is farthest
   * away; -1 when there is none. Deterministic: ties keep the earliest (oldest) gem.
   */
  private findFarthestIdleXpPickup(): number {
    const heroes = this.getAlivePlayers();
    if (heroes.length === 0) heroes.push(...this.players.values());
    let bestIdx = -1;
    let bestDistSq = -1;
    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (p.magnetized || !p.kind.startsWith('xp_')) continue;
      let nearestSq = Infinity;
      for (const h of heroes) {
        const dx = h.x - p.x;
        const dy = h.y - p.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < nearestSq) nearestSq = dSq;
      }
      if (nearestSq > bestDistSq) {
        bestDistSq = nearestSq;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  public damageEnemy = (
    enemy: EnemyEntity,
    rawDamage: number,
    opts: DamageOptions = {}
  ): boolean => {
    if (!enemy.alive) return false;

    const attacker = this.resolvePlayer(opts.playerId);
    const distSqToAttacker =
      (enemy.x - attacker.x) * (enemy.x - attacker.x) +
      (enemy.y - attacker.y) * (enemy.y - attacker.y);
    const isCloseRange = distSqToAttacker <= 240 * 240;

    // Double-Scoop Sundae: +12% Crit Chance and +25% Crit Damage vs Bosses and Elites
    const bossEliteBonusCrit =
      attacker.computedStats.hasDoubleScoopSundae && (enemy.isBoss || enemy.isElite) ? 0.12 : 0;
    const bossEliteBonusCritMult =
      attacker.computedStats.hasDoubleScoopSundae && (enemy.isBoss || enemy.isElite) ? 0.25 : 0;

    // Sour Candy Core: close-range crit chance & damage bonus within 240 px
    const closeCritBonus = isCloseRange ? attacker.computedStats.closeRangeCritBonus : 0;

    // Cake Stack layer 6: crit chance past 100% rolls Double-Dip (crit²) / Triple-Dip (crit³)
    const critChance = Math.min(
      MAX_CRIT_CHANCE,
      attacker.computedStats.critChance +
        (opts.bonusCritChance ?? 0) +
        bossEliteBonusCrit +
        closeCritBonus
    );
    const critTier = rollCritTier(critChance, this.rng.next());
    const isCrit = critTier > 0;
    const critMult =
      attacker.computedStats.critMultiplier + (opts.bonusCritMult ?? 0) + bossEliteBonusCritMult;

    let finalDamage = rawDamage * (isCrit ? Math.pow(critMult, critTier) : 1);

    // Cake Stack layer 5: Sweet Streak kill-momentum (+1% per 10 recent kills, max +60%)
    const streakBonus = getSweetStreakBonus(attacker.sweetStreakKills);
    if (streakBonus > 0) {
      finalDamage *= 1 + streakBonus;
    }

    // Sour Candy Core close-range damage amplification
    if (isCloseRange && attacker.computedStats.closeRangeDamageBonus > 0) {
      finalDamage *= 1 + attacker.computedStats.closeRangeDamageBonus;
    }

    // Class role & ability Boss / Elite multiplier (Mage CC 0.78x on bosses, Ranger Burst 1.25x on bosses/elites)
    if (enemy.isBoss || enemy.isElite) {
      const classBossMult = attacker.computedStats.bossDamageMult;
      if (enemy.isBoss) {
        finalDamage *= classBossMult;
      } else if (classBossMult > 1) {
        finalDamage *= classBossMult;
      }
      if (opts.bossDamageMult && opts.bossDamageMult !== 1) {
        finalDamage *= opts.bossDamageMult;
      }
    }

    // Prism Sugar Lens: +15% damage to enemies >350 px away
    if (attacker.computedStats.hasPrismSugarLens && distSqToAttacker > 350 * 350) {
      finalDamage *= 1.15;
    }

    // Cake Stack layer 7: Melt — corrosive armor shred (Acid Glaze, Caustic branches…) plus
    // +5% per distinct status (chill/slow, freeze, burn, stun; +15% with Caramelized Hourglass)
    // amplifies damage from ALL players against this enemy.
    let hasHourglass = attacker.computedStats.hasCaramelizedHourglass;
    if (!hasHourglass) {
      for (const pl of this.players.values()) {
        if (pl.alive && !pl.downed && pl.computedStats.hasCaramelizedHourglass) {
          hasHourglass = true;
          break;
        }
      }
    }
    const melt = computeMelt(enemy, hasHourglass);
    if (melt > 0) {
      finalDamage *= 1 + melt;
    }

    // Absolute Zero / Plague Glacier shatter bonus against frozen or chilled targets
    let shattered = false;
    if (opts.shatterBonus && (enemy.freezeTimer > 0 || enemy.slowTimer > 0)) {
      finalDamage *= 1.5;
      shattered = true;
    }

    // Frosting Shield (boss 50% HP phase): reduced damage, and the 50% line can't be burst past.
    if (enemy.isBoss) finalDamage = this.bossAI.applyShieldToDamage(enemy, finalDamage);

    const dmg = Math.max(1, Math.round(finalDamage));
    const effectiveDmg = Math.min(dmg, Math.max(0, enemy.hp));
    enemy.hp -= dmg;
    enemy.hitFlashTimer = 0.11;

    // Caramelized Hourglass: debuffs last 25% longer
    const debuffDurMult = attacker.computedStats.hasCaramelizedHourglass ? 1.25 : 1;

    // Status effects
    if (opts.chillDuration && opts.chillDuration > 0) {
      enemy.slowTimer = Math.max(enemy.slowTimer, opts.chillDuration * debuffDurMult);
      enemy.slowFactor = Math.min(enemy.slowFactor, opts.chillFactor ?? 0.55);
      enemy.chilled = true;
    }
    if (opts.freezeDuration && opts.freezeDuration > 0 && !enemy.isBoss) {
      enemy.freezeTimer = Math.max(enemy.freezeTimer, opts.freezeDuration * debuffDurMult);
    }
    if (opts.stunDuration && opts.stunDuration > 0 && !enemy.isBoss) {
      enemy.stunTimer = Math.max(enemy.stunTimer, opts.stunDuration);
    }
    if (opts.burnDps && opts.burnDuration && opts.burnDuration > 0) {
      enemy.burnTimer = Math.max(enemy.burnTimer, opts.burnDuration * debuffDurMult);
      enemy.burnDps = Math.max(enemy.burnDps, opts.burnDps);
      enemy.burnColor = opts.burnColor ?? PALETTE.coral;
      enemy.burnSourcePlayerId = attacker.id;
    }
    if (opts.armorShredDuration && opts.armorShredDuration > 0) {
      enemy.armorShredTimer = Math.max(
        enemy.armorShredTimer,
        opts.armorShredDuration * debuffDurMult
      );
      enemy.armorShredBonus = Math.max(enemy.armorShredBonus, opts.armorShredBonus ?? 0.25);
    }
    if (opts.tauntDuration && opts.tauntDuration > 0 && !enemy.isBoss) {
      const taunterId = opts.tauntTargetId ?? attacker.id;
      enemy.tauntTimer = Math.max(enemy.tauntTimer, opts.tauntDuration);
      enemy.tauntTargetId = taunterId;
      enemy.tauntTargetX = null;
      enemy.tauntTargetY = null;
      this.emit({
        type: 'EnemyTaunted',
        enemyId: enemy.id,
        targetPlayerId: taunterId,
        durationSec: enemy.tauntTimer,
        x: enemy.x,
        y: enemy.y,
      });
    }
    this.syncEnemyStateFlags(enemy);

    // Knockback impulse (boss-immune, elite-resistant, repeat-hit DR, velocity-capped)
    if (opts.knockback && opts.knockback > 0) {
      this.applyEnemyKnockback(
        enemy,
        opts.knockback,
        opts.sourceX ?? attacker.x,
        opts.sourceY ?? attacker.y
      );
    }

    this.emit({
      type: 'DamageDealt',
      enemyId: enemy.id,
      playerId: opts.playerId,
      x: enemy.x,
      y: enemy.y,
      radius: enemy.radius,
      amount: dmg,
      effectiveAmount: effectiveDmg,
      isCrit,
      critTier,
      sourceId: opts.sourceId,
      shattered,
      color: opts.color ?? PALETTE.cream,
      silent: opts.silent,
    });

    // Mochi Brawler Berry Lifesteal (chance-based close-range sustain under rolling 1.8% Max HP/s cap + ICD)
    if (
      attacker.alive &&
      !attacker.downed &&
      attacker.hp < attacker.maxHp &&
      !opts.isSecondaryProc &&
      opts.extraHealOnHit &&
      opts.extraHealOnHit > 0 &&
      attacker.vampHealIcdTimer <= 0 &&
      this.rng.next() < 0.45
    ) {
      const applied = this.consumeVampHealBudget(attacker, opts.extraHealOnHit);
      if (applied > 0) {
        attacker.vampHealIcdTimer = 0.28;
        this.healPlayer(applied, attacker.id, false);
      }
    }

    // Strawberry Jam Jar: damaging bosses or killing elites spawns a Jam Droplet (4 HP, 3s ICD)
    if (
      attacker.computedStats.hasStrawberryJamJar &&
      attacker.jamJarCooldownTimer <= 0 &&
      (enemy.isBoss || (enemy.isElite && enemy.hp <= 0))
    ) {
      attacker.jamJarCooldownTimer = 3.0;
      const ox = (this.rng.next() - 0.5) * 32;
      const oy = (this.rng.next() - 0.5) * 32;
      this.spawnPickup('jam_droplet', enemy.x + ox, enemy.y + oy, 4);
    }

    // Sour Lemon Battery: 15% chance on hit to arc lightning to 2 nearby enemies for 35% weapon damage
    // Guarded by `!opts.isSecondaryProc` to strictly prevent infinite recursion.
    if (
      !opts.isSecondaryProc &&
      attacker.computedStats.hasSourLemonBattery &&
      this.rng.next() < 0.15
    ) {
      const arcDmg = Math.max(1, Math.round(rawDamage * 0.35));
      const nearby = this.spatialHash.queryRadius(enemy.x, enemy.y, 220, []);
      const targets: EnemyEntity[] = [];
      for (let i = 0; i < nearby.length; i++) {
        const cand = nearby[i];
        if (!cand.alive || cand.id === enemy.id) continue;
        targets.push(cand);
      }
      targets.sort(
        (a, b) =>
          (a.x - enemy.x) * (a.x - enemy.x) +
          (a.y - enemy.y) * (a.y - enemy.y) -
          ((b.x - enemy.x) * (b.x - enemy.x) + (b.y - enemy.y) * (b.y - enemy.y))
      );
      const runner = this.abilityRunners.get(attacker.id);
      const pts: Array<{ x: number; y: number }> = [{ x: enemy.x, y: enemy.y }];
      const arcCount = Math.min(2, targets.length);
      for (let i = 0; i < arcCount; i++) {
        const t = targets[i];
        pts.push({ x: t.x, y: t.y });
        this.damageEnemy(t, arcDmg, {
          playerId: attacker.id,
          sourceId: 'sour_lemon_battery',
          color: PALETTE.butter,
          silent: true,
          isSecondaryProc: true,
        });
      }
      if (pts.length > 1) {
        runner?.addChainArc(pts, PALETTE.butter, 0.22, 3.5);
      }
    }

    if (enemy.hp <= 0) {
      // Ability-specific vampiric zipping berry heal orb on kills (Whipped Knuckles, Caramel Uppercut, Mochi Haymaker)
      const extraKillHeal = opts.extraHealOnKill ?? 0;
      if (
        extraKillHeal > 0 &&
        attacker.alive &&
        !attacker.downed &&
        attacker.hp < attacker.maxHp &&
        attacker.killHealIcdTimer <= 0 &&
        this.rng.next() < 0.5
      ) {
        const applied = this.consumeVampHealBudget(attacker, Math.round(extraKillHeal));
        if (applied > 0) {
          attacker.killHealIcdTimer = 0.35;
          this.vampOrbs.push({
            playerId: attacker.id,
            x: enemy.x,
            y: enemy.y,
            heal: applied,
            age: 0,
          });
          this.emit({
            type: 'VampOrb',
            playerId: attacker.id,
            fromX: enemy.x,
            fromY: enemy.y,
          });
        }
      }
      // Cake Stack: kill credit feeds the attacker's Sweet Streak; elites may award a Sugar Cube
      attacker.sweetStreakKills += 1;
      if (
        enemy.isElite &&
        !enemy.isBoss &&
        this.elapsedRunSec >= attacker.nextSugarCubeSec &&
        this.rng.next() < SUGAR_CUBE_ELITE_DROP_CHANCE
      ) {
        attacker.nextSugarCubeSec = this.elapsedRunSec + SUGAR_CUBE_COOLDOWN_SEC;
        this.awardSugarCube(attacker, enemy.x, enemy.y);
      }
      this.handleEnemyDeath(enemy);
      return true;
    }
    return false;
  };

  /** Cake Stack: grants a Sugar Cube (+flat Sugar on every hit) to `player`. */
  private awardSugarCube(player: PlayerState, x: number, y: number): void {
    player.sugarBonus += SUGAR_CUBE_VALUE;
    this.recomputeStats(player, false);
    this.emit({
      type: 'SugarCube',
      playerId: player.id,
      x,
      y,
      amount: SUGAR_CUBE_VALUE,
      totalSugar: player.computedStats.sugar,
    });
    this.emit({
      type: 'VfxText',
      x,
      y: y - 22,
      text: `+${SUGAR_CUBE_VALUE} SUGAR`,
      color: PALETTE.butterLight,
      isCrit: false,
    });
  }

  /**
   * Taunts nearby non-boss enemies within `radius` to focus `taunterId` (or world point `(x, y)` when `toPoint` is true) for `durationSec`.
   * Used by Knight's Shield Bash / Bastion Quake (player taunt) and Mage's Mirage Macaron decoy (point taunt).
   */
  public tauntNearbyEnemies(
    taunterId: PlayerId,
    x: number,
    y: number,
    radius: number,
    durationSec = 2.5,
    toPoint = false
  ): number {
    if (durationSec <= 0) return 0;
    if (!toPoint) {
      const taunter = this.players.get(taunterId);
      if (!taunter || !taunter.alive || taunter.downed) return 0;
    }

    const candidates = this.spatialHash.queryRadius(x, y, radius, this.tauntQueryBuf);
    let tauntedCount = 0;

    for (let i = 0; i < candidates.length; i++) {
      const enemy = candidates[i];
      if (!enemy.alive || enemy.isBoss) continue;
      enemy.tauntTimer = Math.max(enemy.tauntTimer, durationSec);
      if (toPoint) {
        enemy.tauntTargetId = null;
        enemy.tauntTargetX = x;
        enemy.tauntTargetY = y;
      } else {
        enemy.tauntTargetId = taunterId;
        enemy.tauntTargetX = null;
        enemy.tauntTargetY = null;
      }
      this.syncEnemyStateFlags(enemy);
      this.emit({
        type: 'EnemyTaunted',
        enemyId: enemy.id,
        targetPlayerId: taunterId,
        durationSec: enemy.tauntTimer,
        x: enemy.x,
        y: enemy.y,
      });
      tauntedCount++;
    }

    return tauntedCount;
  }

  /**
   * Rolling 1-second sustain cap for vampiric/ability self-healing (1.8% Max HP / sec, min 2 HP/s).
   * Prevents standing-still face-tanking in dense hordes while preserving steady melee sustain.
   */
  private getVampHealCapPerSec(player: PlayerState): number {
    return Math.max(2, player.maxHp * 0.018);
  }

  private consumeVampHealBudget(player: PlayerState, rawAmount: number): number {
    if (rawAmount <= 0 || !player.alive || player.downed || player.hp >= player.maxHp) {
      return 0;
    }
    const cap = this.getVampHealCapPerSec(player);
    const remaining = Math.max(0, cap - player.vampHealWindowAmount);
    const allowed = Math.floor(Math.min(rawAmount, remaining));
    if (allowed <= 0) return 0;
    player.vampHealWindowAmount = Math.min(cap, player.vampHealWindowAmount + allowed);
    return allowed;
  }

  public healPlayer = (
    amount: number,
    playerId?: PlayerId,
    allowOverhealShield = false
  ): void => {
    if (amount <= 0) return;
    const p = this.resolvePlayer(playerId);
    if (!p.alive || p.downed) return;
    const before = p.hp;
    const rawNewHp = p.hp + amount;
    p.hp = Math.min(p.maxHp, rawNewHp);
    const healed = Math.round(p.hp - before);

    // Aether Alembic: excess healing converts into temporary pastel shield HP (up to 25% Max HP)
    // Mochi Brawler (`noShields`) never gains shields.
    const overheal = rawNewHp - p.maxHp;
    if (
      overheal > 0 &&
      !p.computedStats.noShields &&
      (allowOverhealShield || p.computedStats.hasOverhealToShield)
    ) {
      const maxShield = Math.round(p.maxHp * 0.25);
      p.shieldHp = Math.min(maxShield, p.shieldHp + overheal * 0.5);
      p.shieldTimer = Math.max(p.shieldTimer, 3.5);
    }

    if (healed > 0) {
      this.emit({
        type: 'PlayerHealed',
        playerId: p.id,
        x: p.x,
        y: p.y,
        amount: healed,
      });
    }
  };

  /**
   * Applies knockback away from (sourceX, sourceY) with boss immunity, elite resistance,
   * repeat-hit diminishing returns, and a velocity cap so rapid multi-hits cannot lock out foes.
   */
  private applyEnemyKnockback(
    enemy: EnemyEntity,
    rawKnockback: number,
    sourceX: number,
    sourceY: number
  ): void {
    if (rawKnockback <= 0) return;
    const taken = knockbackTaken(enemy);
    if (taken <= 0) return;
    const hitsRecent = enemy.kbHitsRecent ?? 0;
    const drMult = 1 / (1 + hitsRecent * 0.75);
    const impulse = rawKnockback * taken * drMult;
    if (impulse <= 1) return;
    const dx = enemy.x - sourceX;
    const dy = enemy.y - sourceY;
    const d = Math.hypot(dx, dy);
    if (d <= 0.01) return;
    enemy.kbVx += (dx / d) * impulse;
    enemy.kbVy += (dy / d) * impulse;
    const maxKbSpeed = 360;
    const curSpeed = Math.hypot(enemy.kbVx, enemy.kbVy);
    if (curSpeed > maxKbSpeed) {
      const scale = maxKbSpeed / curSpeed;
      enemy.kbVx *= scale;
      enemy.kbVy *= scale;
    }
    enemy.kbHitsRecent = Math.min(8, hitsRecent + 1);
    enemy.kbDrTimer = 1.5;
  }

  private triggerWaferAegisShockwave(p: PlayerState): void {
    const radius = Math.round(138 * p.computedStats.areaMult);
    const kb = 260 * p.computedStats.knockbackMult;
    const targets = this.spatialHash.queryRadius(p.x, p.y, radius, this.tauntQueryBuf);
    for (let i = 0; i < targets.length; i++) {
      const e = targets[i];
      if (!e.alive) continue;
      this.applyEnemyKnockback(e, kb, p.x, p.y);
      if (!e.isBoss) {
        e.tauntTimer = Math.max(e.tauntTimer, 2.2);
        e.tauntTargetId = p.id;
        e.tauntTargetX = null;
        e.tauntTargetY = null;
        this.syncEnemyStateFlags(e);
      }
    }
    this.emit({
      type: 'VfxRing',
      x: p.x,
      y: p.y,
      color: PALETTE.babyBlue,
      maxRadius: radius,
      duration: 0.32,
    });
    this.emit({
      type: 'VfxBurst',
      x: p.x,
      y: p.y,
      color: PALETTE.cream,
      count: 14,
      opts: { speedMin: 80, speedMax: 195 },
    });
  }

  /**
   * Deals enemy body-contact damage with a per-enemy, per-player 0.45s cooldown (instead of
   * global player contact i-frames), so 1 enemy ticks at ~2.2/s at any sim Hz while swarms scale.
   */
  private tryEnemyContactDamage(
    enemy: EnemyEntity,
    player: PlayerState,
    opts: { source?: PlayerDamageSource; enemyType?: string; elite?: boolean }
  ): void {
    if ((enemy.nextContactHitSec?.get(player.id) ?? 0) > this.elapsedRunSec) return;
    if (!enemy.nextContactHitSec) enemy.nextContactHitSec = new Map();
    enemy.nextContactHitSec.set(player.id, this.elapsedRunSec + 0.45);
    this.damagePlayer(enemy.damage, player.id, { isContact: true, ...opts });
  }

  public damagePlayer(
    rawDamage: number,
    playerId?: PlayerId,
    opts?: {
      isContact?: boolean;
      isBossSkill?: boolean;
      source?: PlayerDamageSource;
      enemyType?: string;
      elite?: boolean;
    }
  ): void {
    const p = this.resolvePlayer(playerId);
    if (!p.alive || p.downed || this.state !== 'playing') return;
    const isBossSkill = Boolean(opts?.isBossSkill);
    // p.invulnTimer is exclusively level-up/upgrade (2.0s) and revive invulnerability.
    if (p.invulnTimer > 0) return;

    const isBossHit = isBossSkill || opts?.source === 'boss';

    // Ranger Evade passive (12% base, up to 25% via Cinnamon Stride): deterministic dodge roll
    if (p.computedStats.evadeChance > 0 && this.rng.next() < p.computedStats.evadeChance) {
      this.emit({
        type: 'VfxRing',
        x: p.x,
        y: p.y,
        color: PALETTE.mint,
        maxRadius: 32,
        duration: 0.24,
      });
      this.emit({
        type: 'VfxBurst',
        x: p.x,
        y: p.y,
        color: PALETTE.cream,
        count: 6,
        opts: { speedMin: 40, speedMax: 110 },
      });
      this.syncPlayerStateFlags(p);
      return;
    }

    // Counter Stance (Knight Riposte Parry / Mochi Ice Guard):
    // fully negates normal hits, but only reduces boss hits by 60% (no boss full-cancel).
    const ownRunner = this.abilityRunners.get(p.id);
    if (ownRunner?.tryTriggerCounterStance(this.createCombatContext(p))) {
      if (!isBossHit) {
        this.syncPlayerStateFlags(p);
        return;
      }
      rawDamage *= 0.4;
    }

    // Rally Banner / Honeybee Escort aura damage reduction (applies to self & nearby teammates)
    let bannerDr = 0;
    for (const runner of this.abilityRunners.values()) {
      const bonus = runner.getBannerDrBonusAt(p.x, p.y);
      if (bonus > bannerDr) bannerDr = bonus;
    }

    const contactMult = opts?.isContact ? 1 - p.computedStats.contactDamageResist : 1;
    let mitigated = Math.max(
      1,
      Math.round(rawDamage * (1 - p.computedStats.armor) * (1 - bannerDr) * contactMult) -
        p.computedStats.flatDamageReduction
    );
    if (mitigated < 1) mitigated = 1;

    // Mage class passive (Frost Glaze Ward, upgraded by Rock Candy Prism): reduces incoming hit
    // and emits a chilling pushback pulse against nearby swarms.
    if (p.computedStats.frostWardCooldownSec > 0 && p.mageFrostWardCooldown <= 0) {
      mitigated = Math.max(
        1,
        Math.round(mitigated * (1 - p.computedStats.frostWardDamageReduction))
      );
      p.mageFrostWardCooldown = p.computedStats.frostWardCooldownSec;
      const wardRadius = p.computedStats.frostWardRadius;
      const nearby = this.spatialHash.queryRadius(p.x, p.y, wardRadius, this.tauntQueryBuf);
      for (let i = 0; i < nearby.length; i++) {
        const e = nearby[i];
        if (!e.alive || e.isBoss) continue;
        e.slowTimer = Math.max(e.slowTimer, 2.5);
        e.slowFactor = Math.min(e.slowFactor, 0.45);
        e.chilled = true;
        this.applyEnemyKnockback(e, 140, p.x, p.y);
        this.syncEnemyStateFlags(e);
      }
      this.emit({
        type: 'VfxRing',
        x: p.x,
        y: p.y,
        color: PALETTE.babyBlue,
        maxRadius: wardRadius,
        duration: 0.34,
      });
    }

    // Marshmallow Cushion: reduces single hits exceeding 25% Max HP by 35% (10s internal cooldown)
    if (
      p.computedStats.hasMarshmallowCushion &&
      p.cushionCooldownTimer <= 0 &&
      mitigated > p.maxHp * 0.25
    ) {
      mitigated = Math.max(1, Math.round(mitigated * 0.65));
      p.cushionCooldownTimer = 10.0;
      this.emit({
        type: 'VfxRing',
        x: p.x,
        y: p.y,
        color: PALETTE.rose,
        maxRadius: 42,
        duration: 0.3,
      });
    }

    // Wafer Aegis / Protective Ward / Aegis Lantern / Aether Alembic pastel shield absorbs damage first
    if (!p.computedStats.noShields && p.shieldHp > 0) {
      const hadShield = p.shieldHp;
      const absorbed = Math.min(p.shieldHp, mitigated);
      p.shieldHp = Math.max(0, p.shieldHp - absorbed);
      p.shieldAbsorbedTotal = (p.shieldAbsorbedTotal ?? 0) + absorbed;
      mitigated -= absorbed;
      // Knight's Wafer Aegis bursts a knockback shockwave when absorbing a hit that shatters it
      if (hadShield > 0 && p.shieldHp <= 0 && p.computedStats.waferAegisIntervalSec > 0) {
        this.triggerWaferAegisShockwave(p);
      }
      if (mitigated <= 0) {
        this.emit({
          type: 'VfxRing',
          x: p.x,
          y: p.y,
          color: PALETTE.butterLight,
          maxRadius: 34,
          duration: 0.25,
        });
        this.syncPlayerStateFlags(p);
        return;
      }
    }

    p.hp = Math.max(0, p.hp - mitigated);
    p.hitFlashTimer = 0.16;

    this.emit({
      type: 'PlayerDamaged',
      playerId: p.id,
      x: p.x,
      y: p.y,
      amount: mitigated,
      remainingHp: p.hp,
      source: opts?.source ?? (opts?.isContact ? 'contact' : 'boss'),
      ...(opts?.enemyType ? { enemyType: opts.enemyType } : {}),
      ...(opts?.elite ? { elite: true } : {}),
    });

    // Retribution Aegis artifact special effect
    if (p.computedStats.hasRetributionAegis && p.hp > 0) {
      p.retributionBuffTimer = 4.0;
      this.recomputeStats(p, false);
      const runner = this.abilityRunners.get(p.id);
      runner?.triggerRetributionShockwave(this.createCombatContext(p));
    }

    if (p.hp <= 0) {
      p.hp = 0;
      p.shieldHp = 0;
      p.shieldTimer = 0;
      p.alive = false;
      p.downed = true;
      p.invulnTimer = 0;
      p.reviveProgressSec = 0;
      p.revivePct = 0;
      this.syncPlayerStateFlags(p);

      this.emit({
        type: 'PlayerDowned',
        playerId: p.id,
        x: p.x,
        y: p.y,
      });

      // Game over triggers ONLY when ALL connected players are downed simultaneously
      if (this.getAlivePlayers().length === 0) {
        this.state = 'gameover';
        this.emit({
          type: 'GameOverTriggered',
          snapshot: this.getRunStatsSnapshot(p.id),
        });
      }
    } else {
      this.syncPlayerStateFlags(p);
    }
  }

  private revivePlayer(
    player: PlayerState,
    hpRatio: number,
    reason: 'circle' | 'boss_kill',
    reviverIds: PlayerId[]
  ): void {
    if (!player.downed && player.alive) return;
    player.downed = false;
    player.alive = true;
    player.hp = Math.max(1, Math.round(player.maxHp * hpRatio));
    player.invulnTimer = Math.max(player.invulnTimer, REVIVE_INVULN_SEC);
    player.reviveProgressSec = 0;
    player.revivePct = 0;
    player.stateFlags &= ~(PlayerStateFlag.BEING_REVIVED | PlayerStateFlag.DOWNED);
    this.syncPlayerStateFlags(player);

    this.emit({
      type: 'PlayerRevived',
      playerId: player.id,
      reason,
      reviverIds,
      x: player.x,
      y: player.y,
      hp: player.hp,
    });
  }

  private handleEnemyDeath(enemy: EnemyEntity): void {
    enemy.alive = false;
    this.kills += 1;

    if (enemy.isBoss) {
      const bossInfo = this.bossAI.getBossInfo(enemy);
      this.bossAI.onBossRemoved(enemy.id);

      const bossAccent = bossInfo?.accentColor ?? PALETTE.butter;
      this.emit({
        type: 'EnemyKilled',
        enemyId: enemy.id,
        archetypeId: enemy.archetypeId,
        isBoss: true,
        bossId: enemy.bossId,
        x: enemy.x,
        y: enemy.y,
        radius: enemy.radius,
        accentColor: bossAccent,
      });

      // Duo Boss (The Twin Macarons): if the partner is still alive, enrage them and wait
      // until BOTH twins are defeated before dropping the Boss Chest & auto-reviving!
      const survivingPartner = enemy.linkedBossId
        ? this.enemies.find((e) => e.id === enemy.linkedBossId && e.alive)
        : undefined;
      if (survivingPartner) {
        this.bossAI.triggerEnrage(survivingPartner.id);
        this.bossAI.startShield(survivingPartner.id);
        this.emit({
          type: 'VfxText',
          x: survivingPartner.x,
          y: survivingPartner.y - survivingPartner.radius - 18,
          text: 'PARTNER FALLEN! ENRAGED!',
          color: survivingPartner.burnColor,
          isCrit: true,
        });
        this.emit({
          type: 'VfxRing',
          x: survivingPartner.x,
          y: survivingPartner.y,
          color: survivingPartner.burnColor,
          maxRadius: 140,
          duration: 0.5,
        });
        return;
      }

      this.bossesDefeated += 1;

      // Cake Stack: every boss kill awards the whole party a permanent Golden Spoon tier
      for (const p of this.players.values()) {
        p.goldenSpoons = this.bossesDefeated;
        this.recomputeStats(p, false);
      }
      this.emit({
        type: 'GoldenSpoon',
        spoons: this.bossesDefeated,
        mult: getGoldenSpoonMult(this.bossesDefeated),
      });
      this.emit({
        type: 'VfxText',
        x: enemy.x,
        y: enemy.y - enemy.radius - 30,
        text: `GOLDEN SPOON x${getGoldenSpoonMult(this.bossesDefeated).toFixed(2)}`,
        color: PALETTE.butter,
        isCrit: true,
      });

      // Killing any Boss immediately auto-revives all downed players at 50% HP
      for (const p of this.players.values()) {
        if (p.downed || !p.alive) {
          this.revivePlayer(p, BOSS_KILL_REVIVE_HP_RATIO, 'boss_kill', []);
        }
      }

      // Scatter a rewarding burst of large XP gems around the boss
      const gemCount = 4;
      const perGemXp = Math.max(10, Math.round(enemy.xpValue / gemCount));
      for (let g = 0; g < gemCount; g++) {
        const a = (Math.PI * 2 * g) / gemCount + 0.35;
        this.spawnPickup(
          'xp_large',
          enemy.x + Math.cos(a) * 26,
          enemy.y + Math.sin(a) * 26,
          perGemXp
        );
      }

      // Drop one shared Boss Chest at the boss's defeat location
      this.spawnPickup('chest', enemy.x, enemy.y, 0, enemy.bossId);

      if (bossInfo) {
        this.emit({
          type: 'BossDefeated',
          boss: bossInfo,
          x: enemy.x,
          y: enemy.y,
        });
      }
      return;
    }

    // Standard enemy pastel death burst
    const burstColor =
      enemy.archetypeId === 'slime'
        ? PALETTE.rose
        : enemy.archetypeId === 'golem'
        ? PALETTE.peach
        : enemy.archetypeId === 'wisp'
        ? PALETTE.lavender
        : PALETTE.mint;

    this.emit({
      type: 'EnemyKilled',
      enemyId: enemy.id,
      archetypeId: enemy.archetypeId,
      isBoss: false,
      x: enemy.x,
      y: enemy.y,
      radius: enemy.radius,
      accentColor: burstColor,
    });

    // Drop XP gem (3 tiers) — small swarm enemies have a 50% chance to drop XP
    const isSmallSwarm =
      enemy.archetypeId === 'jellybean' || enemy.archetypeId === 'minislime';
    if (!isSmallSwarm || this.rng.next() < 0.5) {
      const xpTier: PickupSpriteId =
        enemy.xpValue >= 20 ? 'xp_large' : enemy.xpValue >= 9 ? 'xp_medium' : 'xp_small';
      this.spawnPickup(xpTier, enemy.x, enemy.y, enemy.xpValue);
    }

    // Rare regular enemy drops: Magnet Orb & Pastel Heart, thinned late game (data/drops.ts)
    const roll = this.rng.next();
    const dropMult =
      rareDropChanceMult(this.getEffectiveMinutes()) * (isSmallSwarm ? SMALL_SWARM_RARE_DROP_MULT : 1);
    const magnetChance = MAGNET_DROP_CHANCE * dropMult;
    if (roll < magnetChance) {
      this.spawnPickup('magnet', enemy.x + 8, enemy.y, 0);
    } else if (roll < magnetChance + HEART_DROP_CHANCE * dropMult) {
      this.spawnPickup('heart', enemy.x + 8, enemy.y, 0);
    }
  }

  // ==========================================================================
  // SIMULATION TICK
  // ==========================================================================

  /**
   * Advances the headless simulation by `dt` seconds given per-player inputs
   * and returns all `SimEvent`s emitted during this tick.
   */
  public step(
    dt: number,
    inputs: ReadonlyMap<PlayerId, PlayerInput> | Readonly<Record<PlayerId, PlayerInput>>
  ): SimEvent[] {
    if (this.state !== 'playing') {
      return this.drainEvents();
    }

    this.tickCount += 1;
    this.elapsedRunSec += dt;

    this.updatePlayers(dt, inputs);
    this.updateReviveCircles(dt);
    this.updateWaveSpawner(dt);
    this.updateWaveHazards(dt);
    this.updateEnemies(dt);
    this.updateEnemyProjectiles(dt);
    this.updateVampOrbs(dt);

    // Populate 64px spatial hash, apply mass-aware separation, and refresh for combat queries
    this.spatialHash.clear();
    this.spatialHash.insertAll(this.enemies);
    this.resolveEnemySeparation();
    this.spatialHash.clear();
    this.spatialHash.insertAll(this.enemies);

    // Execute all active abilities & evolved synergies for every alive (non-downed) player
    for (const player of this.players.values()) {
      if (player.downed) this.abilityRunners.get(player.id)?.ageTotemsWhileDowned(dt);
      if (!player.alive || player.downed) continue;
      const runner = this.abilityRunners.get(player.id);
      if (!runner) continue;
      const combatCtx = this.createCombatContext(player);
      runner.update(dt, player.activeSlots, combatCtx, player.fusionSlots);
    }

    // Prune dead enemies after combat step
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (!this.enemies[i].alive) {
        if (this.enemies[i].isBoss) {
          this.bossAI.onBossRemoved(this.enemies[i].id);
        }
        this.enemies.splice(i, 1);
      }
    }

    this.updatePickups(dt);

    return this.drainEvents();
  }

  private getInputForPlayer(
    playerId: PlayerId,
    inputs: ReadonlyMap<PlayerId, PlayerInput> | Readonly<Record<PlayerId, PlayerInput>>
  ): PlayerInput | undefined {
    if (inputs instanceof Map) {
      return inputs.get(playerId);
    }
    return (inputs as Readonly<Record<PlayerId, PlayerInput>>)[playerId];
  }

  private updatePlayers(
    dt: number,
    inputs: ReadonlyMap<PlayerId, PlayerInput> | Readonly<Record<PlayerId, PlayerInput>>
  ): void {
    // Cake Stack Sweet Streak: rolling recent-kill count decays over a ~4s window
    const streakDecay = Math.exp(-dt / SWEET_STREAK_WINDOW_SEC);
    for (const p of this.players.values()) {
      p.sweetStreakKills = p.sweetStreakKills < 0.05 ? 0 : p.sweetStreakKills * streakDecay;
      const input = this.getInputForPlayer(p.id, inputs);
      const mx = input?.moveX ?? 0;
      const my = input?.moveY ?? 0;

      // Downed Pastel Ghost / Spirit: slow drift only, cannot attack, regen, or collect XP
      if (p.downed || !p.alive) {
        const ghostSpeed = p.speed * GHOST_DRIFT_SPEED_MULT;
        p.vx = mx * ghostSpeed;
        p.vy = my * ghostSpeed;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.isMoving = Math.abs(mx) > 0.01 || Math.abs(my) > 0.01;
        if (p.isMoving) {
          p.walkTime += dt * 0.6;
          if (Math.abs(mx) > 0.05) {
            p.facingLeft = mx < 0;
          }
        } else {
          p.walkTime = 0;
        }
        this.syncPlayerStateFlags(p);
        continue;
      }

      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
      if (p.mageFrostWardCooldown > 0) {
        p.mageFrostWardCooldown = Math.max(0, p.mageFrostWardCooldown - dt);
      }
      if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
      if (p.cushionCooldownTimer > 0) {
        p.cushionCooldownTimer = Math.max(0, p.cushionCooldownTimer - dt);
      }
      if (p.jamJarCooldownTimer > 0) {
        p.jamJarCooldownTimer = Math.max(0, p.jamJarCooldownTimer - dt);
      }
      if (p.vampHealIcdTimer > 0) {
        p.vampHealIcdTimer = Math.max(0, p.vampHealIcdTimer - dt);
      }
      if (p.killHealIcdTimer > 0) {
        p.killHealIcdTimer = Math.max(0, p.killHealIcdTimer - dt);
      }
      if (p.vampHealWindowAmount > 0) {
        p.vampHealWindowAmount = Math.max(
          0,
          p.vampHealWindowAmount - this.getVampHealCapPerSec(p) * dt
        );
      }

      // Knight TANK passive: periodic Wafer Aegis shield + knockback shockwave
      if (p.computedStats.waferAegisIntervalSec > 0 && !p.computedStats.noShields) {
        p.waferAegisTimer -= dt;
        if (p.waferAegisTimer <= 0) {
          p.waferAegisTimer = p.computedStats.waferAegisIntervalSec;
          // Smaller, slower wafer (was 30% / 18 + 1.6*Lv every 8 s): hits now shatter it, so its
          // knockback still fires, but late-game swarms can actually chip Knight.
          const shieldAmt = Math.min(
            Math.round(p.maxHp * 0.15),
            Math.round(12 + p.level * 1.0)
          );
          p.shieldHp = Math.max(p.shieldHp, shieldAmt);
          p.shieldTimer = Math.max(p.shieldTimer, p.computedStats.waferAegisIntervalSec + 1.0);
          // No shockwave on refresh: only a shattering hit blasts enemies back (see damagePlayer),
          // so hordes get a window to chip Knight between refreshes.
        }
      }

      let needsRecompute = false;
      if (p.retributionBuffTimer > 0) {
        p.retributionBuffTimer = Math.max(0, p.retributionBuffTimer - dt);
        if (p.retributionBuffTimer === 0) needsRecompute = true;
      }
      if (p.hasteBuffTimer > 0) {
        p.hasteBuffTimer = Math.max(0, p.hasteBuffTimer - dt);
        if (p.hasteBuffTimer === 0) needsRecompute = true;
      }
      if (p.starlightBuffTimer > 0) {
        p.starlightBuffTimer = Math.max(0, p.starlightBuffTimer - dt);
        if (p.starlightBuffTimer === 0) needsRecompute = true;
      }
      if (p.sharedCdAuraTimer > 0) {
        p.sharedCdAuraTimer = Math.max(0, p.sharedCdAuraTimer - dt);
        if (p.sharedCdAuraTimer === 0) needsRecompute = true;
      }
      if (p.totemRegenTimer > 0) {
        p.totemRegenTimer = Math.max(0, p.totemRegenTimer - dt);
        if (p.totemRegenTimer === 0) needsRecompute = true;
      }
      if (p.compassHasteTimer > 0) {
        p.compassHasteTimer = Math.max(0, p.compassHasteTimer - dt);
        if (p.compassHasteTimer === 0) {
          p.compassHasteStacks = 0;
          needsRecompute = true;
        }
      }
      if (p.macaronAuraTimer > 0) {
        p.macaronAuraTimer = Math.max(0, p.macaronAuraTimer - dt);
        if (p.macaronAuraTimer === 0) needsRecompute = true;
      }
      if (p.shieldTimer > 0) {
        p.shieldTimer = Math.max(0, p.shieldTimer - dt);
        if (p.shieldTimer === 0 || p.computedStats.noShields) {
          p.shieldHp = 0;
        }
      } else if (p.computedStats.noShields && p.shieldHp > 0) {
        p.shieldHp = 0;
      }
      if (needsRecompute) {
        this.recomputeStats(p, false);
      }

      // Macaron Resonance Charm: in co-op, teammates within 300 px gain +8% Attack Speed (non-stacking)
      if (p.computedStats.hasMacaronResonanceCharm) {
        const auraRSq = 300 * 300;
        for (const ally of this.players.values()) {
          if (ally.id === p.id || !ally.alive || ally.downed) continue;
          const adx = ally.x - p.x;
          const ady = ally.y - p.y;
          if (adx * adx + ady * ady <= auraRSq) {
            const wasInactive = ally.macaronAuraTimer <= 0;
            ally.macaronAuraTimer = Math.max(ally.macaronAuraTimer, 0.35);
            if (wasInactive) {
              this.recomputeStats(ally, false);
            }
          }
        }
      }

      // Passive HP regeneration
      if (p.computedStats.hpRegen > 0 && p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + p.computedStats.hpRegen * dt);
      }

      p.aimMode = input?.aimMode ?? 'auto';

      p.vx = mx * p.speed;
      p.vy = my * p.speed;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      p.isMoving = Math.abs(mx) > 0.01 || Math.abs(my) > 0.01;
      if (p.isMoving) {
        p.walkTime += dt;
        if (Math.abs(mx) > 0.05) {
          p.facingLeft = mx < 0;
        }
        if (p.aimMode === 'auto') {
          p.aimAngle = Math.atan2(my, mx);
        }
      } else {
        p.walkTime = 0;
      }

      if (
        p.aimMode === 'mouse' &&
        input?.hasAimTarget &&
        input.aimTargetX !== undefined &&
        input.aimTargetY !== undefined
      ) {
        const dx = input.aimTargetX - p.x;
        const dy = input.aimTargetY - p.y;
        if (dx * dx + dy * dy > 1) {
          p.aimAngle = Math.atan2(dy, dx);
          if (!p.isMoving && Math.abs(dx) > 4) {
            p.facingLeft = dx < 0;
          }
        }
      } else if (
        p.aimMode === 'mouse' &&
        input?.aimAngle !== undefined &&
        Number.isFinite(input.aimAngle)
      ) {
        p.aimAngle = input.aimAngle;
        if (!p.isMoving) {
          const cos = Math.cos(input.aimAngle);
          if (Math.abs(cos) > 0.05) {
            p.facingLeft = cos < 0;
          }
        }
      }

      this.syncPlayerStateFlags(p);
    }
  }

  /**
   * Standing inside a downed ally's revive circle accumulates progress toward
   * 10.0 cumulative seconds (does NOT reset when stepping out to dodge).
   * Alchemist revives from a wider radius (1.65x) and faster (1.85x speed).
   * Reaching 10.0s revives the ally at 20% HP with 2.0s of invulnerability.
   */
  private updateReviveCircles(dt: number): void {
    // Reset transient circle flags each tick
    for (const p of this.players.values()) {
      p.stateFlags &= ~(PlayerStateFlag.REVIVING_ALLY | PlayerStateFlag.BEING_REVIVED);
    }

    const alivePlayers = this.getAlivePlayers();
    if (alivePlayers.length === 0) return;

    for (const downedPlayer of this.players.values()) {
      if (!downedPlayer.downed) continue;

      const reviversInside: PlayerId[] = [];
      let bestAllyReviveSpeedMult = 1.0;
      for (let i = 0; i < alivePlayers.length; i++) {
        const ally = alivePlayers[i];
        if (ally.id === downedPlayer.id) continue;
        const effectiveRadius = REVIVE_CIRCLE_RADIUS * ally.computedStats.reviveRadiusMult;
        const dx = ally.x - downedPlayer.x;
        const dy = ally.y - downedPlayer.y;
        if (dx * dx + dy * dy <= effectiveRadius * effectiveRadius) {
          reviversInside.push(ally.id);
          ally.stateFlags |= PlayerStateFlag.REVIVING_ALLY;
          bestAllyReviveSpeedMult = Math.max(
            bestAllyReviveSpeedMult,
            ally.computedStats.reviveSpeedMult
          );
        }
      }

      // Check if any deployed Revive Totem / Aegis Lantern covers this downed ally
      let totemBoostMult = 1.0;
      let totemSoloRate = 0;
      for (const [ownerId, runner] of this.abilityRunners) {
        // A totem's solo self-revive is for teammates: an Alchemist downed inside their own
        // totem could revive alone forever, which made them unkillable in co-op.
        const isOwnTotem = ownerId === downedPlayer.id;
        const totems = runner.getActiveTotems();
        for (let ti = 0; ti < totems.length; ti++) {
          const t = totems[ti];
          const tdx = t.x - downedPlayer.x;
          const tdy = t.y - downedPlayer.y;
          if (tdx * tdx + tdy * tdy <= t.radius * t.radius) {
            totemBoostMult = Math.max(totemBoostMult, t.reviveBoostMult);
            if (!isOwnTotem) totemSoloRate = Math.max(totemSoloRate, t.soloReviveRate);
          }
        }
      }

      if (reviversInside.length > 0 || totemSoloRate > 0) {
        downedPlayer.stateFlags |= PlayerStateFlag.BEING_REVIVED;
        const speedMult =
          reviversInside.length > 0
            ? bestAllyReviveSpeedMult * totemBoostMult
            : totemSoloRate;
        downedPlayer.reviveProgressSec = Math.min(
          REVIVE_DURATION_SEC,
          downedPlayer.reviveProgressSec + dt * speedMult
        );
        downedPlayer.revivePct = Math.min(1, downedPlayer.reviveProgressSec / REVIVE_DURATION_SEC);

        if (downedPlayer.reviveProgressSec >= REVIVE_DURATION_SEC - 1e-6) {
          this.revivePlayer(downedPlayer, REVIVE_HP_RATIO, 'circle', reviversInside);
        }
      } else {
        // Cumulative progress is preserved while no ally or totem is inside
        downedPlayer.revivePct = Math.min(1, downedPlayer.reviveProgressSec / REVIVE_DURATION_SEC);
      }
    }
  }

  private findNearestAlivePlayer(x: number, y: number): PlayerState | null {
    let best: PlayerState | null = null;
    let bestDistSq = Infinity;
    for (const p of this.players.values()) {
      if (!p.alive || p.downed) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = p;
      }
    }
    return best;
  }

  /** Active spawn theme: `mixed` horde or a themed wave (data/waves.ts). */
  public getWaveTheme(): WaveThemeId {
    return this.waveTheme;
  }

  /** Seconds left in the active themed wave (0 during the mixed horde). */
  public getWaveThemeRemainingSec(): number {
    return this.waveTheme === 'mixed' ? 0 : Math.max(0, this.waveThemeEndSec - this.elapsedRunSec);
  }

  /** Starts / ends themed waves. Waves never start during a boss and end early when one arrives. */
  private updateThemedWave(bossActive: boolean): void {
    const now = this.elapsedRunSec;
    if (bossActive) {
      if (this.waveTheme !== 'mixed') this.waveTheme = 'mixed';
      this.nextThemedWaveSec = Math.max(this.nextThemedWaveSec, now + THEMED_WAVE_AFTER_BOSS_DELAY_SEC);
      return;
    }
    if (this.waveTheme !== 'mixed') {
      if (now >= this.waveThemeEndSec) {
        this.waveTheme = 'mixed';
        this.nextThemedWaveSec = now + THEMED_WAVE_GAP_SEC;
      }
      return;
    }
    if (now >= this.nextThemedWaveSec) {
      this.waveTheme = pickThemedWave(
        this.getEffectiveMinutes(),
        this.lastThemedWave,
        this.rng.next(),
        wispsUnlocked(this.bossesDefeated)
      );
      this.lastThemedWave = this.waveTheme;
      this.waveThemeEndSec = now + THEMED_WAVE_DURATION_SEC;
      // A short beat after the banner before the first lane / ring / meteor.
      this.nextWaveEventSec = now + 1.5;
      this.nextShowerTargetSec = now + 1.5;
      this.nextShowerStraySec = now + 2;
    }
  }

  /** Pending Shower meteors, for the solo renderer (`age` / `fuse` gives the fill). */
  public getWaveHazards(): ReadonlyArray<{ x: number; y: number; radius: number; age: number; fuse: number }> {
    return this.waveHazards;
  }

  /**
   * Stampede lanes, Shower meteors and Siege rings for the active themed wave (data/waves.ts).
   * Only runs while a wave is up, so never during a boss.
   */
  private updateThemedWaveEvents(
    alivePlayers: PlayerState[],
    minutes: number,
    playerCount: number,
    spawnRadius: number
  ): void {
    const now = this.elapsedRunSec;
    const coopMult = 1 + 0.35 * (playerCount - 1);
    const pickAnchor = () => alivePlayers[Math.floor(this.rng.next() * alivePlayers.length)];

    if (this.waveTheme === 'stampede' && now >= this.nextWaveEventSec) {
      this.nextWaveEventSec = now + STAMPEDE_LANE_INTERVAL_SEC / coopMult;
      this.spawnStampedeLane(pickAnchor(), minutes, spawnRadius);
    } else if (this.waveTheme === 'siege' && now >= this.nextWaveEventSec) {
      this.nextWaveEventSec = now + SIEGE_RING_INTERVAL_SEC / coopMult;
      this.spawnSiegeRing(pickAnchor(), minutes);
    } else if (this.waveTheme === 'shower') {
      if (now >= this.nextShowerTargetSec) {
        this.nextShowerTargetSec = now + SHOWER_TARGETED_INTERVAL_SEC;
        // One meteor on every hero's current spot: whoever keeps walking is never there.
        for (const p of alivePlayers) {
          if (p.downed) continue;
          this.spawnShowerMeteor(p.x, p.y, minutes);
        }
      }
      if (now >= this.nextShowerStraySec) {
        this.nextShowerStraySec = now + SHOWER_STRAY_INTERVAL_SEC / coopMult;
        // Strays land around a hero so the safe ground keeps moving.
        const anchor = pickAnchor();
        const a = this.rng.next() * Math.PI * 2;
        const r = 90 + this.rng.next() * 260;
        this.spawnShowerMeteor(anchor.x + Math.cos(a) * r, anchor.y + Math.sin(a) * r, minutes);
      }
    }
  }

  /** A column of slimes behind a golem lead, charging straight through `anchor`'s spot. */
  private spawnStampedeLane(anchor: PlayerState, minutes: number, spawnRadius: number): void {
    const count = Math.min(16, 7 + Math.floor(minutes * 0.25));
    const angle = this.rng.next() * Math.PI * 2;
    const dirX = -Math.cos(angle);
    const dirY = -Math.sin(angle);
    const startDist = spawnRadius * 0.8;
    // Two abreast, a few px apart, so the lane is wide enough to read but easy to sidestep.
    const sideX = -dirY;
    const sideY = dirX;
    for (let i = 0; i < count; i++) {
      if (this.enemies.length >= MAX_ENEMIES) break;
      const row = Math.floor(i / 2);
      const side = i % 2 === 0 ? -1 : 1;
      const back = startDist + row * 34;
      const x = anchor.x - dirX * back + sideX * side * 15;
      const y = anchor.y - dirY * back + sideY * side * 15;
      const e = this.spawnEnemy(i === 0 ? 'golem' : 'slime', x, y);
      e.aiState = 'charge';
      e.aiTimer = STAMPEDE_CHARGE_SEC + row * 0.1;
      e.lungeDirX = dirX;
      e.lungeDirY = dirY;
      e.speed = STAMPEDE_SPEED;
      e.damage *= STAMPEDE_DAMAGE_MULT;
      e.maxHp = Math.round(e.maxHp * STAMPEDE_HP_MULT);
      e.hp = e.maxHp;
      e.knockbackResist = Math.max(e.knockbackResist, 0.9);
      e.facingLeft = dirX < 0;
    }
  }

  /** A ring of golems around `anchor` that walks inward and closes into a wall. */
  private spawnSiegeRing(anchor: PlayerState, minutes: number): void {
    const count = Math.min(30, Math.round((14 + minutes * 0.4) * Math.min(1.5, spawnDensityMult(minutes))));
    const offset = this.rng.next() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      if (this.enemies.length >= MAX_ENEMIES) break;
      const a = offset + (i / count) * Math.PI * 2;
      const e = this.spawnEnemy(
        'golem',
        anchor.x + Math.cos(a) * SIEGE_RING_RADIUS,
        anchor.y + Math.sin(a) * SIEGE_RING_RADIUS,
        undefined,
        { eliteChance: SIEGE_ELITE_CHANCE, xpMult: SIEGE_XP_MULT }
      );
      e.maxHp = Math.round(e.maxHp * SIEGE_HP_MULT);
      e.hp = e.maxHp;
      e.speed *= SIEGE_SPEED_MULT;
      // Walk in together: no lunges until the ring has closed most of the way.
      e.aiCooldown = 4;
    }
  }

  private spawnShowerMeteor(x: number, y: number, minutes: number): void {
    const hazard = {
      x,
      y,
      radius: SHOWER_RADIUS,
      age: 0,
      fuse: SHOWER_FUSE_SEC,
      damage: enemyDamage(SHOWER_BASE_DAMAGE, minutes),
    };
    this.waveHazards.push(hazard);
    this.emit({
      type: 'BossHazard',
      hazardKind: 'meteor_mark',
      x,
      y,
      targetX: 0,
      targetY: 0,
      radius: SHOWER_RADIUS,
      durationMs: Math.round(SHOWER_FUSE_SEC * 1000),
      active: true,
    });
  }

  /** Ticks Shower meteor fuses and lands the ones that are due. */
  private updateWaveHazards(dt: number): void {
    for (let i = this.waveHazards.length - 1; i >= 0; i--) {
      const h = this.waveHazards[i];
      h.age += dt;
      if (h.age < h.fuse) continue;
      this.waveHazards.splice(i, 1);
      for (const p of this.players.values()) {
        if (!p.alive || p.downed) continue;
        const d = Math.hypot(p.x - h.x, p.y - h.y);
        if (d <= h.radius + p.radius * 0.5) this.damagePlayer(h.damage, p.id);
      }
      this.emit({ type: 'VfxRing', x: h.x, y: h.y, color: PALETTE.coral, maxRadius: h.radius + 12, duration: 0.38 });
      this.emit({
        type: 'VfxBurst',
        x: h.x,
        y: h.y,
        color: PALETTE.butter,
        count: 10,
        opts: { speedMin: 60, speedMax: 180, sizeMin: 3, sizeMax: 5 },
      });
    }
  }

  private updateWaveSpawner(dt: number): void {
    const alivePlayers = this.getAlivePlayers();
    if (alivePlayers.length === 0) return;

    // 1. Scheduled Boss encounters (Standard: 10:00/15:00/20:00/..., Co-op Pace: 5:00/10:00/15:00/...)
    let nextBossSec = this.getBossEncounterSec(this.nextBossEncounterIndex);
    while (this.elapsedRunSec >= nextBossSec) {
      const encounterIdx = this.nextBossEncounterIndex;
      this.nextBossEncounterIndex += 1;
      const bossDef = getBossForEncounter(encounterIdx);
      this.spawnBoss(bossDef.id, encounterIdx);
      nextBossSec = this.getBossEncounterSec(this.nextBossEncounterIndex);
    }

    const minutes = this.getEffectiveMinutes();
    const playerCount = this.getPlayerCount();
    const bossActive = this.bossAI.hasActiveBoss();
    const spawnRadius = Math.hypot(this.arenaWidth * 0.5, this.arenaHeight * 0.5) + 75;
    this.updateThemedWave(bossActive);
    const theme = WAVE_THEMES[this.waveTheme];

    // 2. Continuous scaled wave spawning (eased slightly during boss fights for readability)
    const surgeMult = postBossSpawnMult(this.bossesDefeated);
    const rate =
      scaledSpawnRate(minutes, playerCount) * (bossActive ? 0.55 : 1) * surgeMult * theme.spawnRateMult;
    this.spawnAccumulator += rate * dt;

    // Hard Active Enemy Cap (MAX_ENEMIES per room). Above the cap, stop adding entities and
    // convert turned-away spawns into overflow pressure (see getOverflowMultipliers).
    this.overflowSpawnPressure = Math.max(
      0,
      this.overflowSpawnPressure * (1 - OVERFLOW_PRESSURE_DECAY_PER_SEC * dt) - (this.enemies.length < MAX_ENEMIES ? dt : 0)
    );
    if (this.enemies.length >= MAX_ENEMIES) {
      const overflowUnits = Math.floor(this.spawnAccumulator);
      if (overflowUnits > 0) {
        this.spawnAccumulator -= overflowUnits;
        this.addOverflowPressure(overflowUnits);
      }
    } else {
      while (this.spawnAccumulator >= 1 && this.enemies.length < MAX_ENEMIES) {
        this.spawnAccumulator -= 1;
        const anchor = alivePlayers[Math.floor(this.rng.next() * alivePlayers.length)];
        const archetypeId = pickThemedArchetype(
          theme.id,
          minutes,
          this.rng.next(),
          wispsUnlocked(this.bossesDefeated)
        );
        const angle = this.rng.next() * Math.PI * 2;
        const dist = spawnRadius + this.rng.next() * 80;
        const sx = anchor.x + Math.cos(angle) * dist;
        const sy = anchor.y + Math.sin(angle) * dist;
        this.spawnEnemy(archetypeId, sx, sy, undefined, {
          xpMult: theme.xpMult,
          eliteChance: theme.eliteChance,
        });
      }

      if (this.enemies.length >= MAX_ENEMIES && this.spawnAccumulator >= 1) {
        const overflowUnits = Math.floor(this.spawnAccumulator);
        this.spawnAccumulator -= overflowUnits;
        this.addOverflowPressure(overflowUnits);
      }
    }

    // 2b. Stampede lanes / Shower meteors / Siege rings of the active themed wave
    if (!bossActive && theme.id !== 'mixed') {
      this.updateThemedWaveEvents(alivePlayers, minutes, playerCount, spawnRadius);
    }

    // 3. Periodic coordinated swarm clusters (every 50s when no boss is active)
    //    (skipped, not delayed, during elite / ranged themed waves)
    const swarmPackDue = !bossActive && this.elapsedRunSec >= this.nextSwarmWaveSec;
    if (swarmPackDue) this.nextSwarmWaveSec += 50;
    if (swarmPackDue && theme.keepSwarmPacks) {
      const anchor = alivePlayers[Math.floor(this.rng.next() * alivePlayers.length)];
      const packSize = Math.min(
        120,
        Math.round((7 + Math.floor(minutes * 2.4)) * (1 + 0.35 * (playerCount - 1)) * spawnDensityMult(minutes))
      );
      const baseAngle = this.rng.next() * Math.PI * 2;
      const arcSpan = Math.min(Math.PI * 1.2, 0.7 + minutes * 0.06);

      let skipped = 0;
      for (let i = 0; i < packSize; i++) {
        if (this.enemies.length >= MAX_ENEMIES) {
          skipped++;
          continue;
        }
        const frac = packSize > 1 ? i / (packSize - 1) - 0.5 : 0;
        const a = baseAngle + frac * arcSpan + (this.rng.next() - 0.5) * 0.12;
        const d = spawnRadius + 30 + this.rng.next() * 75;
        const sx = anchor.x + Math.cos(a) * d;
        const sy = anchor.y + Math.sin(a) * d;
        const isBruteLead = minutes >= 3.5 && i === Math.floor(packSize / 2);
        this.spawnEnemy(isBruteLead ? 'golem' : 'slime', sx, sy);
      }

      if (skipped > 0) {
        this.addOverflowPressure(skipped);
      }
    }

    // 4. Periodic colorful Sugar Jellybean Candy Hordes (2-3 tight-knit packs of 16-24 fast frail enemies)
    const candyHordeDue = !bossActive && this.elapsedRunSec >= this.nextCandyHordeSec;
    if (candyHordeDue) this.nextCandyHordeSec += 34;
    if (candyHordeDue && theme.keepSwarmPacks) {
      const packCount = 2 + (this.rng.next() < 0.5 ? 1 : 0); // 2..3 hordes at a time
      const baseHordeAngle = this.rng.next() * Math.PI * 2;
      for (let pack = 0; pack < packCount; pack++) {
        const anchor = alivePlayers[Math.floor(this.rng.next() * alivePlayers.length)];
        const hordeCount = Math.round((16 + Math.floor(this.rng.next() * 9)) * spawnDensityMult(minutes)); // × base horde density
        const hordeAngle =
          baseHordeAngle + (pack * Math.PI * 2) / packCount + (this.rng.next() - 0.5) * 0.45;
        const hordeDist = spawnRadius + 40 + this.rng.next() * 35;
        const centerX = anchor.x + Math.cos(hordeAngle) * hordeDist;
        const centerY = anchor.y + Math.sin(hordeAngle) * hordeDist;

        for (let i = 0; i < hordeCount; i++) {
          if (this.enemies.length >= MAX_ENEMIES) break;
          const a = (i / hordeCount) * Math.PI * 2 + (this.rng.next() - 0.5) * 0.4;
          const r = 10 + this.rng.next() * 34;
          this.spawnEnemy('jellybean', centerX + Math.cos(a) * r, centerY + Math.sin(a) * r);
        }
      }
    }
  }

  private updateVampOrbs(dt: number): void {
    for (let i = this.vampOrbs.length - 1; i >= 0; i--) {
      const orb = this.vampOrbs[i];
      orb.age += dt;
      const target = this.players.get(orb.playerId);
      if (!target || !target.alive || target.downed) {
        this.vampOrbs.splice(i, 1);
        continue;
      }
      const dx = target.x - orb.x;
      const dy = target.y - orb.y;
      const dist = Math.hypot(dx, dy);
      const speed = 520 + orb.age * 380;
      if (dist <= 24 || orb.age >= 1.1) {
        this.healPlayer(orb.heal, target.id, false);
        this.vampOrbs.splice(i, 1);
      } else {
        const stepDist = Math.min(dist, speed * dt);
        orb.x += (dx / dist) * stepDist;
        orb.y += (dy / dist) * stepDist;
      }
    }
  }

  private updateEnemies(dt: number): void {
    const alivePlayers = this.getAlivePlayers();
    if (alivePlayers.length === 0) return;

    const despawnDistSq =
      (Math.hypot(this.arenaWidth, this.arenaHeight) * 0.9 + 260) ** 2;
    const kbDecay = Math.exp(-10 * dt);

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) continue;

      if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      if ((e.kbDrTimer ?? 0) > 0) {
        e.kbDrTimer = Math.max(0, (e.kbDrTimer ?? 0) - dt);
        if (e.kbDrTimer === 0) e.kbHitsRecent = 0;
      }
      if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - dt);
      if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
      if (e.slowTimer > 0) {
        e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (e.slowTimer === 0) e.slowFactor = 1;
      }
      if (e.tauntTimer > 0) {
        e.tauntTimer = Math.max(0, e.tauntTimer - dt);
        if (e.tauntTimer === 0) {
          e.tauntTargetId = null;
          e.tauntTargetX = null;
          e.tauntTargetY = null;
        }
      }
      if (e.armorShredTimer > 0) {
        e.armorShredTimer = Math.max(0, e.armorShredTimer - dt);
        if (e.armorShredTimer === 0) e.armorShredBonus = 0;
      }

      // Burn / bleed DoT ticks
      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.burnTickTimer -= dt;
        if (e.burnTickTimer <= 0) {
          e.burnTickTimer = 0.4;
          const tickDmg = Math.max(1, e.burnDps * 0.4);
          this.damageEnemy(e, tickDmg, {
            playerId: e.burnSourcePlayerId,
            sourceId: 'burn',
            color: e.burnColor,
            silent: true,
          });
          if (!e.alive) continue;
        }
      }

      this.syncEnemyStateFlags(e);

      // Taunted non-boss enemies aggressively focus the taunting Knight
      let target: PlayerState | null = null;
      if (!e.isBoss && e.tauntTimer > 0 && e.tauntTargetId) {
        const taunter = this.players.get(e.tauntTargetId);
        if (taunter && taunter.alive && !taunter.downed) {
          target = taunter;
        } else {
          e.tauntTimer = 0;
          e.tauntTargetId = null;
          this.syncEnemyStateFlags(e);
        }
      }
      if (!target) {
        // Rose Macaron prefers orbiting a different player than Mint Macaron in Co-op
        if (e.bossId === 'twin_macaron_rose' && alivePlayers.length > 1) {
          const mint = e.linkedBossId
            ? this.enemies.find((other) => other.id === e.linkedBossId && other.alive)
            : undefined;
          const mintTarget = mint ? this.findNearestAlivePlayer(mint.x, mint.y) : null;
          let bestAlt: PlayerState | null = null;
          let bestAltDistSq = Infinity;
          for (let pi = 0; pi < alivePlayers.length; pi++) {
            const pl = alivePlayers[pi];
            if (mintTarget && pl.id === mintTarget.id) continue;
            const dSq = (pl.x - e.x) ** 2 + (pl.y - e.y) ** 2;
            if (dSq < bestAltDistSq) {
              bestAltDistSq = dSq;
              bestAlt = pl;
            }
          }
          target = bestAlt ?? this.findNearestAlivePlayer(e.x, e.y);
        } else {
          target = this.findNearestAlivePlayer(e.x, e.y);
        }
      }
      if (!target) continue;

      // Boss state machine execution
      if (e.isBoss) {
        const bossCtx = this.createBossAIContext(target);
        const canDealContact = this.bossAI.updateBoss(e, dt, bossCtx);
        if (canDealContact) {
          for (let pi = 0; pi < alivePlayers.length; pi++) {
            const pl = alivePlayers[pi];
            if (!pl.alive || pl.downed) continue;
            const bdx = pl.x - e.x;
            const bdy = pl.y - e.y;
            const hitDist = pl.radius + e.radius - 3;
            if (bdx * bdx + bdy * bdy <= hitDist * hitDist) {
              this.tryEnemyContactDamage(e, pl, { source: 'boss' });
            }
          }
        }
        continue;
      }

      const hasPointTaunt =
        !e.isBoss && e.tauntTimer > 0 && e.tauntTargetX !== null && e.tauntTargetY !== null;
      const chaseX = hasPointTaunt ? e.tauntTargetX! : target.x;
      const chaseY = hasPointTaunt ? e.tauntTargetY! : target.y;
      const dx = chaseX - e.x;
      const dy = chaseY - e.y;
      const distSq = dx * dx + dy * dy;

      // Stampede chargers run straight along their lane (no homing, no recycling), then leave.
      if (e.aiState === 'charge') {
        e.aiTimer = (e.aiTimer ?? 0) - dt;
        if ((e.aiTimer ?? 0) <= 0) {
          e.alive = false; // left the screen: no kill, no XP
          continue;
        }
        const immobile = e.freezeTimer > 0 || e.stunTimer > 0;
        const spd = immobile ? 0 : e.speed * (e.slowTimer > 0 ? e.slowFactor : 1);
        e.vx = (e.lungeDirX ?? 0) * spd;
        e.vy = (e.lungeDirY ?? 0) * spd;
        e.walkTime += dt;
        e.x += (e.vx + e.kbVx) * dt;
        e.y += (e.vy + e.kbVy) * dt;
        e.kbVx *= kbDecay;
        e.kbVy *= kbDecay;
        for (let pi = 0; pi < alivePlayers.length; pi++) {
          const pl = alivePlayers[pi];
          if (!pl.alive) continue;
          const cdx = pl.x - e.x;
          const cdy = pl.y - e.y;
          const hitDist = pl.radius + e.radius - 2;
          if (cdx * cdx + cdy * cdy <= hitDist * hitDist) {
            this.tryEnemyContactDamage(e, pl, { enemyType: e.archetypeId, elite: e.isElite });
          }
        }
        continue;
      }

      // Recycle far-away standard enemies back around the arena edge (measured from player)
      const playerDistSq = (target.x - e.x) * (target.x - e.x) + (target.y - e.y) * (target.y - e.y);
      if (playerDistSq > despawnDistSq) {
        const angle = this.rng.next() * Math.PI * 2;
        const r = Math.hypot(this.arenaWidth * 0.5, this.arenaHeight * 0.5) + 90;
        e.x = target.x + Math.cos(angle) * r;
        e.y = target.y + Math.sin(angle) * r;
        e.aiState = 'normal';
        e.aiTimer = 0;
        continue;
      }

      const d = Math.sqrt(distSq);
      const immobilized = e.freezeTimer > 0 || e.stunTimer > 0;

      if (hasPointTaunt && !immobilized && d <= 10) {
        e.vx = 0;
        e.vy = 0;
      } else if (!immobilized && d > 0.01) {
        const def = ENEMIES[e.archetypeId];
        const moveSpd = e.speed * (e.slowTimer > 0 ? e.slowFactor : 1);
        const nx = dx / d;
        const ny = dy / d;

        if (def.behavior === 'ranged_kiter' && def.rangedRange) {
          if (e.aiState === 'windup') {
            e.vx = nx * moveSpd * 0.15;
            e.vy = ny * moveSpd * 0.15;
            e.aiTimer = (e.aiTimer ?? 0) - dt;
            if ((e.aiTimer ?? 0) <= 0) {
              e.aiState = 'normal';
              e.rangedCooldown = (def.rangedCooldown ?? 2.6) * (0.9 + this.rng.next() * 0.2);
              const projSpd = (def.projectileSpeed ?? 185) * ENEMY_PROJECTILE_SPEED_MULT;
              this.enemyProjectiles.push({
                x: e.x,
                y: e.y,
                vx: nx * projSpd,
                vy: ny * projSpd,
                radius: 7,
                damage: e.damage,
                life: 0,
                maxLife: 2.8,
                color: PALETTE.lavender,
                ownerType: e.archetypeId,
              });
              this.emit({
                type: 'VfxBurst',
                x: e.x,
                y: e.y,
                color: PALETTE.lavenderLight,
                count: 4,
                opts: { speedMin: 25, speedMax: 80, sizeMin: 2, sizeMax: 4 },
              });
            }
          } else {
            if (d > def.rangedRange) {
              e.vx = nx * moveSpd;
              e.vy = ny * moveSpd;
            } else if (d < def.rangedRange * 0.7) {
              e.vx = -nx * moveSpd * 0.65;
              e.vy = -ny * moveSpd * 0.65;
            } else {
              const strafeDir = e.id % 2 === 0 ? 1 : -1;
              e.vx = -ny * moveSpd * 0.6 * strafeDir;
              e.vy = nx * moveSpd * 0.6 * strafeDir;
            }

            e.rangedCooldown -= dt;
            if (e.rangedCooldown <= 0 && d <= def.rangedRange * 1.35) {
              e.aiState = 'windup';
              e.aiTimer = 0.36;
            }
          }
        } else if (def.behavior === 'chase_tank') {
          e.aiCooldown = Math.max(0, (e.aiCooldown ?? 0) - dt);
          if (e.aiState === 'windup') {
            e.vx = 0;
            e.vy = 0;
            e.aiTimer = (e.aiTimer ?? 0) - dt;
            if ((e.aiTimer ?? 0) <= 0) {
              e.aiState = 'lunge';
              e.aiTimer = 0.32;
              e.lungeDirX = nx;
              e.lungeDirY = ny;
              this.emit({
                type: 'VfxBurst',
                x: e.x,
                y: e.y + 8,
                color: PALETTE.peach,
                count: 5,
                opts: { speedMin: 30, speedMax: 95 },
              });
            }
          } else if (e.aiState === 'lunge') {
            const lx = e.lungeDirX ?? nx;
            const ly = e.lungeDirY ?? ny;
            e.vx = lx * moveSpd * 1.85;
            e.vy = ly * moveSpd * 1.85;
            e.aiTimer = (e.aiTimer ?? 0) - dt;
            if ((e.aiTimer ?? 0) <= 0) {
              e.aiState = 'normal';
              e.aiCooldown = 4.6;
            }
          } else {
            e.vx = nx * moveSpd;
            e.vy = ny * moveSpd;
            if (d < 125 && (e.aiCooldown ?? 0) <= 0) {
              e.aiState = 'windup';
              e.aiTimer = 0.38;
            }
          }
        } else {
          const weave = Math.sin(e.walkTime * 3.8 + e.id * 1.7) * 0.28;
          const surge = d < 175 ? 1.12 : 1.0;
          const mvx = nx - ny * weave;
          const mvy = ny + nx * weave;
          const mLen = Math.hypot(mvx, mvy) || 1;
          e.vx = (mvx / mLen) * moveSpd * surge;
          e.vy = (mvy / mLen) * moveSpd * surge;
        }

        e.walkTime += dt;
        if (Math.abs(nx) > 0.08) {
          e.facingLeft = nx < 0;
        }
      } else {
        e.vx = 0;
        e.vy = 0;
      }

      // Apply movement + damped knockback
      e.x += (e.vx + e.kbVx) * dt;
      e.y += (e.vy + e.kbVy) * dt;
      e.kbVx *= kbDecay;
      e.kbVy *= kbDecay;

      // Contact damage check against alive players
      for (let pi = 0; pi < alivePlayers.length; pi++) {
        const pl = alivePlayers[pi];
        if (!pl.alive) continue;
        const cdx = pl.x - e.x;
        const cdy = pl.y - e.y;
        const hitDist = pl.radius + e.radius - 2;
        if (cdx * cdx + cdy * cdy <= hitDist * hitDist) {
          this.tryEnemyContactDamage(e, pl, { enemyType: e.archetypeId, elite: e.isElite });
        }
      }
    }
  }

  private resolveEnemySeparation(): void {
    const items = this.enemies;
    const neighbors = this.sepQueryBuf;
    const strength = 0.42;

    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      if (!a.alive) continue;
      if (a.isBoss && this.bossAI.isAirborne(a.id)) continue;

      const invMassA = a.isBoss ? 0 : a.archetypeId === 'golem' ? 0.35 : 1.0;
      this.spatialHash.queryRadius(a.x, a.y, a.radius * 2.2, neighbors);

      for (let j = 0; j < neighbors.length; j++) {
        const b = neighbors[j];
        if (!b.alive || a.id >= b.id) continue;
        if (b.isBoss && this.bossAI.isAirborne(b.id)) continue;

        const invMassB = b.isBoss ? 0 : b.archetypeId === 'golem' ? 0.35 : 1.0;
        const totalInvMass = invMassA + invMassB;
        if (totalInvMass <= 0) continue;

        const minDist = a.radius + b.radius;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dSq = dx * dx + dy * dy;

        if (dSq < minDist * minDist) {
          const shareA = invMassA / totalInvMass;
          const shareB = invMassB / totalInvMass;
          if (dSq > 0.0001) {
            const d = Math.sqrt(dSq);
            const push = (minDist - d) * strength;
            const nx = dx / d;
            const ny = dy / d;
            a.x += nx * push * shareA;
            a.y += ny * push * shareA;
            b.x -= nx * push * shareB;
            b.y -= ny * push * shareB;
          } else {
            const angle = (a.id * 1.61803398875) % (Math.PI * 2);
            const nudge = minDist * 0.25 * strength;
            a.x += Math.cos(angle) * nudge * shareA;
            a.y += Math.sin(angle) * nudge * shareA;
            b.x -= Math.cos(angle) * nudge * shareB;
            b.y -= Math.sin(angle) * nudge * shareB;
          }
        }
      }
    }
  }

  private updateEnemyProjectiles(dt: number): void {
    const alivePlayers = this.getAlivePlayers();

    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const proj = this.enemyProjectiles[i];
      proj.life += dt;
      if (proj.life >= proj.maxLife) {
        this.enemyProjectiles.splice(i, 1);
        continue;
      }

      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;

      let intercepted = false;
      for (const runner of this.abilityRunners.values()) {
        if (runner.tryInterceptEnemyProjectile(proj.x, proj.y, proj.radius, proj.fromBoss)) {
          intercepted = true;
          break;
        }
      }
      if (intercepted) {
        this.emit({
          type: 'VfxRing',
          x: proj.x,
          y: proj.y,
          color: PALETTE.butterLight,
          maxRadius: 24,
          duration: 0.2,
        });
        this.enemyProjectiles.splice(i, 1);
        continue;
      }

      let hit = false;
      for (let pi = 0; pi < alivePlayers.length; pi++) {
        const pl = alivePlayers[pi];
        if (!pl.alive || pl.downed) continue;
        const dx = pl.x - proj.x;
        const dy = pl.y - proj.y;
        const hitR = pl.radius + proj.radius;
        if (dx * dx + dy * dy <= hitR * hitR) {
          const bossAttack = !!proj.fromBoss;
          // A boss orb that level-up/revive i-frames would swallow flies on instead of popping on the hero.
          if (bossAttack && pl.invulnTimer > 0) continue;
          this.damagePlayer(proj.damage, pl.id, {
            isBossSkill: bossAttack,
            source: bossAttack ? 'boss' : 'ranged',
            enemyType: proj.ownerType,
          });
          this.emit({
            type: 'VfxBurst',
            x: proj.x,
            y: proj.y,
            color: proj.color,
            count: 5,
            opts: { speedMin: 30, speedMax: 90 },
          });
          hit = true;
          break;
        }
      }
      if (hit) {
        this.enemyProjectiles.splice(i, 1);
      }
    }

    if (this.mode === 'coop') {
      this.reconcileEnemyProjectiles();
    }
  }

  private reconcileEnemyProjectiles(): void {
    this.seenEnemyProjIdsBuf.clear();

    for (let i = 0; i < this.enemyProjectiles.length; i++) {
      const proj = this.enemyProjectiles[i];
      if (proj.netId === undefined) {
        const netId = this.allocProjectileNetId();
        proj.netId = netId;
        this.replicatedEnemyProjectiles.set(netId, proj);
        this.seenEnemyProjIdsBuf.add(netId);
        this.emit({
          type: 'ProjectileSpawned',
          netId,
          playerId: '',
          sourceId: 'fireball',
          spriteId: 'enemy_orb',
          kind: 'linear',
          x: proj.x,
          y: proj.y,
          vx: proj.vx,
          vy: proj.vy,
          radius: proj.radius,
          scale: Math.max(1.5, proj.radius / 4.2),
          spinSpeed: 0,
          remainingLifeSec: Math.max(0.1, proj.maxLife - proj.life),
        });
      } else {
        this.seenEnemyProjIdsBuf.add(proj.netId);
      }
    }

    for (const [netId, proj] of this.replicatedEnemyProjectiles) {
      if (!this.seenEnemyProjIdsBuf.has(netId)) {
        this.replicatedEnemyProjectiles.delete(netId);
        this.emit({
          type: 'ProjectileDespawned',
          netId,
          x: proj.x,
          y: proj.y,
        });
      }
    }
  }

  private updatePickups(dt: number): void {
    const alivePlayers = this.getAlivePlayers();
    if (alivePlayers.length === 0) return;
    const drag = Math.exp(-7 * dt);

    this.xpMergeTimer -= dt;
    if (this.xpMergeTimer <= 0) {
      this.xpMergeTimer = XP_MERGE_INTERVAL_SEC;
      this.mergeIdleXpOrbs();
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const item = this.pickups[i];
      item.age += dt;

      // Determine attracting/nearest living (non-downed) player
      let target: PlayerState | null = item.magnetTargetId
        ? this.players.get(item.magnetTargetId) ?? null
        : null;
      if (!target || !target.alive || target.downed) {
        item.magnetized = false;
        item.magnetTargetId = undefined;
        target = this.findNearestAlivePlayer(item.x, item.y);
      }
      if (!target) continue;

      const dx = target.x - item.x;
      const dy = target.y - item.y;
      const dSq = dx * dx + dy * dy;

      const isXp = item.kind.startsWith('xp_');
      if (!item.magnetized && item.kind !== 'chest') {
        const pickupRadius = target.computedStats.pickupRadius;
        const attractSq = isXp ? pickupRadius * pickupRadius : (pickupRadius * 0.65) ** 2;
        if (dSq <= attractSq) {
          item.magnetized = true;
          item.magnetTargetId = target.id;
        }
      }

      if (item.magnetized && dSq > 0.01) {
        const d = Math.sqrt(dSq);
        const pullSpd = Math.min(720, 320 + item.age * 240) * PICKUP_SPEED_MULT;
        item.vx = (dx / d) * pullSpd;
        item.vy = (dy / d) * pullSpd;
        item.x += item.vx * dt;
        item.y += item.vy * dt;
      } else {
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        item.vx *= drag;
        item.vy *= drag;
      }

      const collectR = target.radius + (item.kind === 'chest' ? item.radius + 10 : 14);
      const postDx = target.x - item.x;
      const postDy = target.y - item.y;
      if (postDx * postDx + postDy * postDy <= collectR * collectR) {
        this.collectPickup(item, target);
        this.pickups.splice(i, 1);
      }
    }
  }

  /**
   * Organic XP orb compaction: when the field holds more than `XP_MERGE_THRESHOLD` XP orbs,
   * fold idle orbs within Euclidean proximity into the nearest already-seen orb (`xp_cluster`)
   * worth their summed XP. Stepping from tight to wide radii and stopping as soon as
   * `xpCount <= XP_MERGE_THRESHOLD` preserves natural drop clumps at their real positions
   * instead of snapping orbs into a square grid. Deterministic (array order, no rng);
   * orbs already flying to a player are left alone.
   */
  private mergeIdleXpOrbs(): void {
    let xpCount = 0;
    for (let i = 0; i < this.pickups.length; i++) {
      if (this.pickups[i].kind.startsWith('xp_')) xpCount++;
    }
    if (xpCount <= XP_MERGE_THRESHOLD) return;

    const merged = new Set<PickupEntity>();
    for (let rIdx = 0; rIdx < XP_MERGE_RADII.length && xpCount > XP_MERGE_THRESHOLD; rIdx++) {
      const radius = XP_MERGE_RADII[rIdx];
      const rSq = radius * radius;
      const inv = 1 / radius;
      const buckets = new Map<number, PickupEntity[]>();

      for (let i = 0; i < this.pickups.length; i++) {
        const p = this.pickups[i];
        if (p.magnetized || !p.kind.startsWith('xp_') || merged.has(p)) continue;

        const cx = Math.floor(p.x * inv);
        const cy = Math.floor(p.y * inv);

        let bestKeeper: PickupEntity | null = null;
        let bestDistSq = rSq;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const key = (cx + ox + 1048576) * 2097152 + (cy + oy + 1048576);
            const bucket = buckets.get(key);
            if (!bucket) continue;
            for (let k = 0; k < bucket.length; k++) {
              const cand = bucket[k];
              const dx = cand.x - p.x;
              const dy = cand.y - p.y;
              const dSq = dx * dx + dy * dy;
              if (dSq < bestDistSq || (bestKeeper === null && dSq <= rSq)) {
                bestDistSq = dSq;
                bestKeeper = cand;
              }
            }
          }
        }

        if (!bestKeeper) {
          const key = (cx + 1048576) * 2097152 + (cy + 1048576);
          let bucket = buckets.get(key);
          if (!bucket) {
            bucket = [];
            buckets.set(key, bucket);
          }
          bucket.push(p);
          continue;
        }

        // Keep `bestKeeper` anchored at its actual drop position so clumps stay organic
        // and idle crystals never slide or align into a lattice.
        bestKeeper.value += p.value;
        bestKeeper.kind = 'xp_cluster';
        bestKeeper.age = Math.min(bestKeeper.age, p.age);
        merged.add(p);
        xpCount--;
        if (xpCount <= XP_MERGE_THRESHOLD) break;
      }
    }
    if (merged.size === 0) return;

    let w = 0;
    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (!merged.has(p)) this.pickups[w++] = p;
    }
    this.pickups.length = w;
  }

  private collectPickup(item: PickupEntity, player: PlayerState): void {
    if (!player.alive || player.downed) return;

    if (
      item.kind === 'xp_small' ||
      item.kind === 'xp_medium' ||
      item.kind === 'xp_large' ||
      item.kind === 'xp_cluster'
    ) {
      // Strictly personal XP: add XP ONLY to the player who collected the gem
      const gained = Math.max(1, Math.round(item.value * player.computedStats.xpGainMult));
      player.xp += gained;

      // Velvet Ribbon Compass: XP pickups grant +5% haste for 2s (caps at +15%)
      if (player.computedStats.hasVelvetRibbonCompass) {
        const nextStacks = Math.min(3, player.compassHasteStacks + 1);
        const changed = nextStacks !== player.compassHasteStacks || player.compassHasteTimer <= 0;
        player.compassHasteStacks = nextStacks;
        player.compassHasteTimer = 2.0;
        if (changed) {
          this.recomputeStats(player, false);
        }
      }

      const tier: 1 | 2 | 3 =
        item.kind === 'xp_large' || item.kind === 'xp_cluster' ? 3 : item.kind === 'xp_medium' ? 2 : 1;

      this.emit({
        type: 'PickupCollected',
        playerId: player.id,
        kind: item.kind,
        x: item.x,
        y: item.y,
        value: gained,
        xpTier: tier,
      });

      while (player.xp >= player.xpToNext) {
        player.xp -= player.xpToNext;
        this.triggerSinglePersonalLevelUp(player);
      }
      return;
    }

    if (item.kind === 'jam_droplet') {
      const healAmt = Math.max(1, item.value || 4);
      this.emit({
        type: 'PickupCollected',
        playerId: player.id,
        kind: 'jam_droplet',
        x: item.x,
        y: item.y,
        value: healAmt,
      });
      this.healPlayer(healAmt, player.id);
      return;
    }

    if (item.kind === 'heart') {
      this.emit({
        type: 'PickupCollected',
        playerId: player.id,
        kind: 'heart',
        x: item.x,
        y: item.y,
        value: Math.round(player.maxHp * 0.25),
      });
      this.healPlayer(Math.round(player.maxHp * 0.25), player.id);
      return;
    }

    if (item.kind === 'magnet') {
      const isCoop = this.mode === 'coop' || this.players.size > 1;
      const coopMagnetRadius = 420;
      const coopMagnetRadiusSq = coopMagnetRadius * coopMagnetRadius;
      for (let i = 0; i < this.pickups.length; i++) {
        const pk = this.pickups[i];
        if (!pk.kind.startsWith('xp_')) continue;
        if (isCoop) {
          const dx = pk.x - player.x;
          const dy = pk.y - player.y;
          if (dx * dx + dy * dy > coopMagnetRadiusSq) continue;
        }
        pk.magnetized = true;
        pk.magnetTargetId = player.id;
      }
      if (isCoop) {
        this.emit({
          type: 'VfxRing',
          x: player.x,
          y: player.y,
          color: PALETTE.babyBlue,
          maxRadius: coopMagnetRadius,
          duration: 0.45,
        });
      }
      this.emit({
        type: 'PickupCollected',
        playerId: player.id,
        kind: 'magnet',
        x: player.x,
        y: player.y,
        value: 0,
      });
      return;
    }

    if (item.kind === 'chest') {
      if (this.asyncLevelUps || this.players.size > 1) {
        // Shared Boss Chest: heal all living players and simultaneously push
        // deduplicated Boss Artifact choices from the unified 19-artifact pool into EVERY player's queue.
        for (const p of this.players.values()) {
          if (p.alive && !p.downed) {
            this.healPlayer(Math.round(p.maxHp * 0.35), p.id);
          }
          const artifactChoices = generateBossArtifactChoicesForPlayer(p, this.rng, 3);
          const availableDefs: ArtifactDef[] = artifactChoices
            .filter((c): c is LevelUpChoice & { artifactId: ArtifactId } => Boolean(c.artifactId))
            .map((c) => getArtifactDef(c.artifactId));
          const { batch } = this.enqueueChoiceBatch(p, 'boss_chest', artifactChoices);

          this.emit({
            type: 'BossChestOpened',
            playerId: p.id,
            openedByPlayerId: player.id,
            x: item.x,
            y: item.y,
            choices: availableDefs,
            upgradeChoices: batch.choices,
            batchId: batch.id,
            pendingQueueCount: p.pendingQueueCount,
          });
        }
      } else {
        // Solo offline mode: pause and present modal
        this.healPlayer(Math.round(player.maxHp * 0.35), player.id);
        const artifactChoices = generateBossArtifactChoicesForPlayer(player, this.rng, 3);
        const availableDefs: ArtifactDef[] = artifactChoices
          .filter((c): c is LevelUpChoice & { artifactId: ArtifactId } => Boolean(c.artifactId))
          .map((c) => getArtifactDef(c.artifactId));
        const { batch, isActive } = this.enqueueChoiceBatch(player, 'boss_chest', artifactChoices);
        if (isActive) {
          player.pendingArtifactChoices = availableDefs;
          this.state = 'artifact';
        }

        this.emit({
          type: 'BossChestOpened',
          playerId: player.id,
          openedByPlayerId: player.id,
          x: player.x,
          y: player.y,
          choices: availableDefs,
          upgradeChoices: batch.choices,
          batchId: batch.id,
          pendingQueueCount: player.pendingQueueCount,
        });
      }
    }
  }

  // ==========================================================================
  // CONTEXT FACTORIES FOR ABILITY RUNNER & BOSS AI
  // ==========================================================================

  private createCombatContext(player: PlayerState): CombatContext {
    const runner = this.abilityRunners.get(player.id);
    return {
      player,
      stats: player.computedStats,
      aimMode: player.aimMode,
      spatialHash: this.spatialHash,
      enemies: this.enemies,
      viewportWidth: this.arenaWidth,
      viewportHeight: this.arenaHeight,
      damageEnemy: (enemy, rawDamage, opts = {}) =>
        this.damageEnemy(enemy, rawDamage, {
          ...opts,
          playerId: player.id,
          sourceId: opts.sourceId ?? runner?.currentSourceId,
        }),
      tauntNearbyEnemies: (x, y, radius, durationSec, toPoint) =>
        this.tauntNearbyEnemies(player.id, x, y, radius, durationSec, toPoint),
      healPlayer: (amount) => {
        if (player.heroId === 'mochi_brawler') {
          const applied = this.consumeVampHealBudget(player, amount);
          if (applied > 0) {
            this.healPlayer(applied, player.id, false);
          }
          return;
        }
        this.healPlayer(amount, player.id, player.computedStats.hasOverhealToShield);
      },
      spawnVampOrb: (fromX, fromY, healAmount) => {
        if (this.vampOrbs.length >= 48) return;
        const applied = this.consumeVampHealBudget(player, Math.max(1, Math.round(healAmount)));
        if (applied <= 0) return;
        this.vampOrbs.push({
          playerId: player.id,
          x: fromX,
          y: fromY,
          heal: applied,
          age: 0,
        });
        this.emit({
          type: 'VampOrb',
          playerId: player.id,
          fromX,
          fromY,
        });
      },
      getLowestHpAlly: () => {
        let best: PlayerState | null = null;
        let bestPct = Infinity;
        for (const ally of this.players.values()) {
          if (!ally.alive || ally.downed) continue;
          const pct = ally.hp / Math.max(1, ally.maxHp);
          if (pct < bestPct) {
            bestPct = pct;
            best = ally;
          }
        }
        return best ? { id: best.id, x: best.x, y: best.y } : { id: player.id, x: player.x, y: player.y };
      },
      getAllyPosition: (id) => {
        const ally = this.players.get(id);
        return ally && ally.alive && !ally.downed ? { x: ally.x, y: ally.y } : null;
      },
      healAlliesInRadius: (x, y, radius, amount, allowOverhealShield = false, stackKey, stackWindowSec) => {
        const rSq = radius * radius;
        let count = 0;
        for (const ally of this.players.values()) {
          if (!ally.alive || ally.downed) continue;
          const dx = ally.x - x;
          const dy = ally.y - y;
          if (dx * dx + dy * dy <= rSq) {
            if (stackKey && stackWindowSec) {
              // Overlapping heal pools of the same kind heal once per tick, not once per pool.
              const key = `${ally.id}|${stackKey}`;
              const last = this.zoneHealLastSec.get(key);
              if (last !== undefined && this.elapsedRunSec - last < stackWindowSec * 0.9) continue;
              this.zoneHealLastSec.set(key, this.elapsedRunSec);
            }
            this.healPlayer(
              amount,
              ally.id,
              allowOverhealShield || player.computedStats.hasOverhealToShield
            );
            count++;
          }
        }
        return count;
      },
      grantShieldInRadius: (x, y, radius, shieldAmount, durationSec) => {
        const rSq = radius * radius;
        let count = 0;
        for (const ally of this.players.values()) {
          if (!ally.alive || ally.downed || ally.computedStats.noShields) continue;
          const dx = ally.x - x;
          const dy = ally.y - y;
          if (dx * dx + dy * dy <= rSq) {
            // Area shields cap at 20% Max HP but never shrink a bigger shield already up
            // (e.g. a Wafer Aegis refreshed just before; Shield Bash used to clamp a bigger shield down).
            const maxShield = Math.round(ally.maxHp * 0.2);
            ally.shieldHp = Math.max(ally.shieldHp, Math.min(maxShield, shieldAmount));
            ally.shieldTimer = Math.max(ally.shieldTimer, durationSec);
            count++;
          }
        }
        return count;
      },
      grantHasteInRadius: (x, y, radius, durationSec) => {
        const rSq = radius * radius;
        let count = 0;
        for (const ally of this.players.values()) {
          if (!ally.alive || ally.downed) continue;
          const dx = ally.x - x;
          const dy = ally.y - y;
          if (dx * dx + dy * dy <= rSq) {
            const wasInactive = ally.hasteBuffTimer <= 0;
            ally.hasteBuffTimer = Math.max(ally.hasteBuffTimer, durationSec);
            if (wasInactive) {
              this.recomputeStats(ally, false);
            }
            count++;
          }
        }
        return count;
      },
      grantStarlightInRadius: (x, y, radius, durationSec) => {
        const rSq = radius * radius;
        let count = 0;
        for (const ally of this.players.values()) {
          if (!ally.alive || ally.downed) continue;
          const dx = ally.x - x;
          const dy = ally.y - y;
          if (dx * dx + dy * dy <= rSq) {
            const wasInactive = ally.starlightBuffTimer <= 0;
            ally.starlightBuffTimer = Math.max(ally.starlightBuffTimer, durationSec);
            if (wasInactive) {
              this.recomputeStats(ally, false);
            }
            count++;
          }
        }
        return count;
      },
      grantTotemRegenInRadius: (x, y, radius, durationSec) => {
        const rSq = radius * radius;
        let count = 0;
        for (const ally of this.players.values()) {
          if (!ally.alive || ally.downed) continue;
          const dx = ally.x - x;
          const dy = ally.y - y;
          if (dx * dx + dy * dy <= rSq) {
            const wasInactive = ally.totemRegenTimer <= 0;
            ally.totemRegenTimer = Math.max(ally.totemRegenTimer, durationSec);
            if (wasInactive) {
              this.recomputeStats(ally, false);
            }
            count++;
          }
        }
        return count;
      },
      spawnParticles: (x, y, color, count, opts?: ParticleBurstOptions) =>
        this.emit({ type: 'VfxBurst', x, y, color, count, opts }),
      spawnRingParticle: (x, y, color, maxRadius, duration) =>
        this.emit({ type: 'VfxRing', x, y, color, maxRadius, duration }),
      spawnFloatingText: (x, y, text, color, isCrit) =>
        this.emit({ type: 'VfxText', x, y, text, color, isCrit }),
      addScreenShake: (intensity, durationSec) =>
        this.emit({ type: 'ScreenShake', intensity, durationSec }),
      onAbilityFired: (abilityId, isSynergy, color, isDoubleCast, aimAngle) =>
        this.emit({
          type: 'AbilityFired',
          playerId: player.id,
          abilityId,
          isSynergy,
          x: player.x,
          y: player.y,
          color,
          isDoubleCast,
          aimAngle,
        }),
      ...(this.mode === 'coop'
        ? {
            allocProjectileNetId: () => this.allocProjectileNetId(),
            onProjectileSpawned: (proj, netId) =>
              this.emit({
                type: 'ProjectileSpawned',
                netId,
                playerId: player.id,
                sourceId: proj.sourceId,
                spriteId: proj.spriteId,
                kind: proj.kind,
                x: proj.x,
                y: proj.y,
                vx: proj.vx,
                vy: proj.vy,
                radius: proj.radius,
                scale: proj.scale,
                spinSpeed: proj.spinSpeed,
                remainingLifeSec: Math.max(0.08, proj.maxLife - proj.age),
              }),
            onProjectileMoved: (proj, netId) =>
              this.emit({
                type: 'ProjectileMoved',
                netId,
                x: proj.x,
                y: proj.y,
                vx: proj.vx,
                vy: proj.vy,
              }),
            onProjectileDespawned: (netId, x, y) =>
              this.emit({
                type: 'ProjectileDespawned',
                netId,
                x,
                y,
              }),
          }
        : {}),
    };
  }

  private createBossAIContext(target: PlayerState): BossAIContext {
    const alivePlayers = this.getAlivePlayers();
    return {
      player: target,
      allAlivePlayers: alivePlayers,
      playerCount: this.getPlayerCount(),
      elapsedRunSec: this.elapsedRunSec,
      damagePlayer: (rawDamage) =>
        this.damagePlayer(rawDamage, target.id, { isBossSkill: true, source: 'boss' }),
      damagePlayerById: (playerId, rawDamage) =>
        this.damagePlayer(rawDamage, playerId, { isBossSkill: true, source: 'boss' }),
      getEnemyById: (enemyId) => this.enemies.find((e) => e.id === enemyId),
      spawnEnemyProjectile: (opts) => {
        this.enemyProjectiles.push({
          x: opts.x,
          y: opts.y,
          vx: opts.vx,
          vy: opts.vy,
          radius: opts.radius,
          damage: opts.damage,
          life: 0,
          maxLife: opts.maxLife,
          color: opts.color,
          fromBoss: true,
        });
      },
      spawnMinion: (archetypeId, x, y, impulseX = 0, impulseY = 0) => {
        if (this.enemies.length >= MAX_ENEMIES) return;
        const minion = this.spawnEnemy(archetypeId, x, y);
        minion.kbVx = impulseX;
        minion.kbVy = impulseY;
      },
      spawnParticles: (x, y, color, count, opts?: ParticleBurstOptions) =>
        this.emit({ type: 'VfxBurst', x, y, color, count, opts }),
      spawnRingParticle: (x, y, color, maxRadius, duration) =>
        this.emit({ type: 'VfxRing', x, y, color, maxRadius, duration }),
      spawnFloatingText: (x, y, text, color, isCrit) =>
        this.emit({ type: 'VfxText', x, y, text, color, isCrit }),
      addScreenShake: (intensity, durationSec) =>
        this.emit({ type: 'ScreenShake', intensity, durationSec }),
      getMinionCount: () => {
        let count = 0;
        for (let i = 0; i < this.enemies.length; i++) {
          if (this.enemies[i].alive && this.enemies[i].archetypeId === 'minislime') {
            count++;
          }
        }
        return count;
      },
      onTelegraph: (info) =>
        this.emit({
          type: 'BossTelegraph',
          ...info,
        }),
      onHazard: (info) =>
        this.emit({
          type: 'BossHazard',
          ...info,
        }),
    };
  }
}
