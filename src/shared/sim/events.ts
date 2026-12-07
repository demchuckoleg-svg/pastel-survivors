import type {
  ArtifactDef,
  ArtifactId,
  BossId,
  CombatSourceId,
  EnemySpriteId,
  EvolutionBranchId,
  PickupSpriteId,
  ProjectileSpriteId,
  SynergyId,
} from '../data/types';
import type {
  ActiveProjectile,
  BossActiveInfo,
  LevelUpChoice,
  ParticleBurstOptions,
  PendingChoiceSource,
  PlayerId,
  RunStatsSnapshot,
} from './types';

/**
 * Lightweight typed simulation events emitted during simulation ticks and actions.
 * The client renderer / audio layer consumes these to drive particles, floating
 * damage numbers, screen shake, sound effects, and UI modals — keeping simulation
 * logic 100% decoupled from browser/DOM/Canvas/Audio APIs.
 */
/** `contact`: a regular enemy touching the player; `ranged`: a regular enemy's projectile; `boss`: any boss attack. */
export type PlayerDamageSource = 'contact' | 'ranged' | 'boss';

export type SimEvent =
  | {
      type: 'AbilityFired';
      playerId: PlayerId;
      abilityId: CombatSourceId;
      isSynergy: boolean;
      x: number;
      y: number;
      color: string;
      isDoubleCast?: boolean;
      /**
       * The actual angle the cast was aimed at (auto-target toward nearest enemy or manual aim),
       * NOT the hero's facing/movement direction.
       */
      aimAngle: number;
    }
  | {
      /** Authoritative projectile entered the world (co-op replication only). */
      type: 'ProjectileSpawned';
      netId: number;
      playerId: PlayerId;
      sourceId: CombatSourceId;
      spriteId?: ProjectileSpriteId;
      kind: ActiveProjectile['kind'];
      x: number;
      y: number;
      vx: number;
      vy: number;
      radius: number;
      scale: number;
      spinSpeed: number;
      remainingLifeSec: number;
    }
  | {
      /** Authoritative projectile changed course / drifted from its last replicated path. */
      type: 'ProjectileMoved';
      netId: number;
      x: number;
      y: number;
      vx: number;
      vy: number;
    }
  | {
      /** Authoritative projectile was removed (hit, expired, or returned). */
      type: 'ProjectileDespawned';
      netId: number;
      x: number;
      y: number;
    }
  | {
      type: 'DamageDealt';
      enemyId: number;
      playerId?: PlayerId;
      x: number;
      y: number;
      radius: number;
      amount: number;
      /**
       * HP this hit actually removed (`amount` minus overkill). Telemetry and the sim suite use it
       * for damage shares / DPS so a 1M hit on a 5K slime counts 5K. Not sent over the wire.
       */
      effectiveAmount?: number;
      isCrit: boolean;
      /** Cake Stack crit tier: 0 normal, 1 crit, 2 Double-Dip, 3 Triple-Dip. */
      critTier?: number;
      /** Ability / fusion branch / artifact / `burn` that dealt this hit (solo telemetry). */
      sourceId?: string;
      shattered: boolean;
      color: string;
      silent?: boolean;
    }
  | {
      type: 'SugarCube';
      playerId: PlayerId;
      x: number;
      y: number;
      amount: number;
      totalSugar: number;
    }
  | {
      type: 'GoldenSpoon';
      spoons: number;
      mult: number;
    }
  | {
      type: 'EnemyKilled';
      enemyId: number;
      archetypeId: EnemySpriteId;
      isBoss: boolean;
      bossId?: BossId;
      x: number;
      y: number;
      radius: number;
      accentColor: string;
    }
  | {
      type: 'EnemyTaunted';
      enemyId: number;
      targetPlayerId: PlayerId;
      durationSec: number;
      x: number;
      y: number;
    }
  | {
      type: 'PlayerDamaged';
      playerId: PlayerId;
      x: number;
      y: number;
      amount: number;
      remainingHp: number;
      /** What hit the player (telemetry only, not sent over the wire). */
      source?: PlayerDamageSource;
      /** Enemy archetype that hit (regular enemies; `boss` hits leave it unset). */
      enemyType?: string;
      /** The hitting enemy was an elite. */
      elite?: boolean;
    }
  | {
      type: 'PlayerHealed';
      playerId: PlayerId;
      x: number;
      y: number;
      amount: number;
    }
  | {
      type: 'VampOrb';
      playerId: PlayerId;
      fromX: number;
      fromY: number;
    }
  | {
      type: 'PlayerDowned';
      playerId: PlayerId;
      x: number;
      y: number;
    }
  | {
      type: 'PlayerRevived';
      playerId: PlayerId;
      reason: 'circle' | 'boss_kill';
      reviverIds: PlayerId[];
      x: number;
      y: number;
      hp: number;
    }
  | {
      type: 'PickupCollected';
      playerId: PlayerId;
      kind: PickupSpriteId;
      x: number;
      y: number;
      value: number;
      xpTier?: 1 | 2 | 3;
    }
  | {
      type: 'LevelUpTriggered';
      playerId: PlayerId;
      newLevel: number;
      x: number;
      y: number;
      choices: LevelUpChoice[];
      batchId?: number;
      pendingQueueCount?: number;
      rerollsLeft?: number;
    }
  | {
      type: 'UpgradeChoicesQueued';
      playerId: PlayerId;
      batchId: number;
      source: PendingChoiceSource;
      choices: LevelUpChoice[];
      pendingQueueCount: number;
      isActive: boolean;
      rerollsLeft?: number;
    }
  | {
      type: 'UpgradePicked';
      playerId: PlayerId;
      choice: LevelUpChoice;
      remainingQueueCount: number;
      nextBatchId?: number;
      nextChoices: LevelUpChoice[];
      nextRerollsLeft?: number;
    }
  | {
      type: 'SynergyEvolved';
      playerId: PlayerId;
      synergyId: SynergyId;
      branchId: EvolutionBranchId;
      name: string;
      color: string;
      x: number;
      y: number;
    }
  | {
      type: 'ArtifactGranted';
      playerId: PlayerId;
      artifactId: ArtifactId;
      name: string;
      color: string;
      x: number;
      y: number;
      fullHeal: boolean;
    }
  | {
      type: 'BossSpawned';
      boss: BossActiveInfo;
      x: number;
      y: number;
    }
  | {
      type: 'BossDefeated';
      boss: BossActiveInfo;
      x: number;
      y: number;
    }
  | {
      type: 'BossTelegraph';
      enemyId: number;
      bossId: BossId;
      attackId: string;
      attackName: string;
      x: number;
      y: number;
      targetX: number;
      targetY: number;
      telegraphSec: number;
      color: string;
    }
  | {
      type: 'BossHazard';
      hazardKind: 'arena_ring' | 'meteor_mark' | 'tether_beam';
      x: number;
      y: number;
      targetX: number;
      targetY: number;
      radius: number;
      durationMs: number;
      active: boolean;
    }
  | {
      type: 'ChestSpawned';
      x: number;
      y: number;
      sourceBossId?: BossId;
    }
  | {
      type: 'BossChestOpened';
      playerId: PlayerId;
      openedByPlayerId?: PlayerId;
      x: number;
      y: number;
      choices: ArtifactDef[];
      upgradeChoices?: LevelUpChoice[];
      batchId?: number;
      pendingQueueCount?: number;
    }
  | {
      type: 'VfxBurst';
      x: number;
      y: number;
      color: string;
      count: number;
      opts?: ParticleBurstOptions;
    }
  | {
      type: 'VfxRing';
      x: number;
      y: number;
      color: string;
      maxRadius: number;
      duration?: number;
    }
  | {
      type: 'VfxText';
      x: number;
      y: number;
      text: string;
      color: string;
      isCrit?: boolean;
    }
  | {
      type: 'ScreenShake';
      intensity: number;
      durationSec: number;
    }
  | {
      type: 'GameOverTriggered';
      snapshot: RunStatsSnapshot;
    };
