import type {
  AbilityId,
  ArtifactDef,
  ArtifactId,
  BossAttackSpec,
  BossDef,
  BossId,
  ClassId,
  CombatSourceId,
  EnemySpriteId,
  EvolutionBranchId,
  EvolutionBranchKey,
  EvolutionBranchRole,
  FlavorTag,
  GlobalStatKey,
  HeroId,
  IconId,
  PickupSpriteId,
  ProjectileSpriteId,
  SynergyId,
} from '../data/types';
import type { SpatialEntity } from './spatialHash';

export type AimMode = 'auto' | 'mouse';

export type GameState =
  | 'menu'
  | 'playing'
  | 'paused'
  | 'levelup'
  | 'artifact'
  | 'gameover';

export type RoomMode = 'solo' | 'coop';

/**
 * Lobby pace mode:
 * - `standard`: Classic 30-minute timeline (1.0x time scaling, first boss at 10:00, then every 5:00).
 * - `coop_pace`: Default for co-op (1.5x time scaling, bosses at 5:00, 10:00, 15:00, 20:00).
 */
export type RoomPaceMode = 'standard' | 'coop_pace';

export type PlayerId = string;

/**
 * Bitmask flags broadcast per player so teammates see live state indicators
 * (e.g., an upgrade badge above players currently picking a live draft card).
 */
export const PlayerStateFlag = {
  NONE: 0,
  CHOOSING_UPGRADE: 1 << 0,
  DOWNED: 1 << 1,
  INVULNERABLE: 1 << 2,
  REVIVING_ALLY: 1 << 3,
  BEING_REVIVED: 1 << 4,
} as const;

/**
 * Bitmask flags broadcast per enemy for shared visual debuffs & elite aura.
 */
export const EnemyStateFlag = {
  NONE: 0,
  CHILLED: 1 << 0,
  FROZEN: 1 << 1,
  STUNNED: 1 << 2,
  BURNING: 1 << 3,
  TAUNTED: 1 << 4,
  ELITE: 1 << 5,
  ARMOR_SHRED: 1 << 6,
} as const;

export interface PlayerInput {
  moveX: number;
  moveY: number;
  aimMode: AimMode;
  /** Optional world-space aim target when aimMode === 'mouse'. */
  aimTargetX?: number;
  aimTargetY?: number;
  hasAimTarget?: boolean;
  /** Optional explicit aim angle in radians (used by compact binary network INPUT packets). */
  aimAngle?: number;
}

export interface GlobalPassiveEntry {
  id: string;
  sourceType: 'ability_lv5' | 'ability_lv10' | 'synergy' | 'artifact' | 'mastery';
  sourceId: string;
  sourceName: string;
  label: string;
  modifiers: Partial<Record<GlobalStatKey, number>>;
}

export interface ComputedPlayerStats {
  maxHp: number;
  moveSpeed: number;
  pickupRadius: number;
  armor: number;
  contactDamageResist: number;
  flatDamageReduction: number;
  /** Chance (0..0.25) to evade an incoming hit completely (Ranger passive). */
  evadeChance: number;
  /** Mage Frost Glaze Ward cooldown in seconds (0 for non-Mage). */
  frostWardCooldownSec: number;
  /** Mage Frost Glaze Ward triggering-hit reduction fraction (0.25..0.40). */
  frostWardDamageReduction: number;
  /** Mage Frost Glaze Ward chill/pushback pulse radius in px. */
  frostWardRadius: number;
  critChance: number;
  critMultiplier: number;
  hpRegen: number;
  damageMult: number;
  bossDamageMult: number;
  cooldownMult: number;
  /** Effective % Area after the global soft cap (`softCapAreaMult`); every radius reads this. */
  areaMult: number;
  /** Uncapped sum of all % Area sources, for the stat sheet only. */
  areaMultRaw: number;
  xpGainMult: number;
  knockbackMult: number;
  projectileBonus: number;
  pierceBonus: number;
  reviveSpeedMult: number;
  reviveRadiusMult: number;
  waferAegisIntervalSec: number;
  noShields: boolean;
  closeRangeLifesteal: number;
  killHealFlat: number;
  closeRangeCritBonus: number;
  closeRangeDamageBonus: number;
  hasRetributionAegis: boolean;
  hasOverhealToShield: boolean;
  hasAuraRadiusBoost: boolean;
  hasPrismSugarLens: boolean;
  hasWhippedMirageBell: boolean;
  hasSourLemonBattery: boolean;
  hasCaramelizedHourglass: boolean;
  hasMarshmallowCushion: boolean;
  hasStrawberryJamJar: boolean;
  hasVelvetRibbonCompass: boolean;
  hasDoubleScoopSundae: boolean;
  hasMacaronResonanceCharm: boolean;
  bonusRerolls: number;

  // --- Cake Stack damage layers (see `src/shared/data/cakeStack.ts`) ---
  /** Layer 1: flat Sugar added to every hit (scaled per ability by its Sugar Ratio). */
  sugar: number;
  /** Layer 2: `(1 + Σ Sweetness%) × class damage modifier`. */
  sweetnessMult: number;
  /** Layer 3: additive per-flavor bonus pools (e.g. `frosty: 0.35` = +35% Frosty damage). */
  flavorPools: Record<FlavorTag, number>;
  /** Layer 4: number of active fusions (each ×1.30). */
  fusionTiers: number;
  /** Layer 4: party-wide Golden Spoons from defeated bosses (each ×1.12). */
  goldenSpoons: number;
  /** Layer 4: `fusionTierMult × goldenSpoonMult` (Overcharge is per-ability). */
  cakeTierMult: number;
}

export interface ActiveAbilitySlot {
  kind: 'ability' | 'synergy';
  id: AbilityId | SynergyId;
  branchId?: EvolutionBranchId;
  level: number;
  cooldownTimer: number;
  /** Cake Stack Overcharge levels earned past Lv 10 (each ×1.06 damage for this weapon). */
  overcharge?: number;
}

export type ChoiceTier = 'standard' | 'milestone' | 'synergy' | 'artifact';

export type PendingChoiceSource = 'levelup' | 'boss_chest';

export interface LevelUpChoice {
  kind: 'ability' | 'synergy' | 'mastery' | 'artifact' | 'overcharge';
  abilityId?: AbilityId;
  synergyId?: SynergyId;
  branchId?: EvolutionBranchId;
  branchKey?: EvolutionBranchKey;
  branchRole?: EvolutionBranchRole;
  masteryId?: string;
  artifactId?: ArtifactId;
  /** Speed-readable tier badge for live co-op drafting. */
  tier: ChoiceTier;
  /** Icon sprite identifier for fast recognition without reading prose. */
  iconId: IconId;
  /** Concise speed-readable title (e.g., `Fireball Lv 4`, `FIRESTORM`). */
  shortTitle: string;
  /** Concise speed-readable stat tag (e.g., `+1 Proj`, `ALL -5% CD`, `SWARM · VORTEX`). */
  shortTag: string;
  title: string;
  subtitle: string;
  description: string;
  passivePreview?: string;
  nextLevel?: number;
  isNew?: boolean;
  color: string;
  masteryModifiers?: Partial<Record<GlobalStatKey, number>>;
  masteryHeal?: number;
}

export interface PendingChoiceBatch {
  id: number;
  source: PendingChoiceSource;
  choices: LevelUpChoice[];
  rerollsUsed?: number;
}

export interface PlayerState {
  id: PlayerId;
  heroId: HeroId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  radius: number;
  hp: number;
  maxHp: number;
  xp: number;
  xpToNext: number;
  level: number;
  facingLeft: boolean;
  aimAngle: number;
  aimMode: AimMode;
  walkTime: number;
  isMoving: boolean;
  /** Exclusively level-up/upgrade (2.0s) and revive invulnerability; damage uses per-source cooldowns. */
  invulnTimer: number;
  hitFlashTimer: number;
  retributionBuffTimer: number;
  shieldHp: number;
  /** Running total of damage shields actually absorbed (balance telemetry; not sent over the wire). */
  shieldAbsorbedTotal?: number;
  shieldTimer: number;
  hasteBuffTimer: number;
  starlightBuffTimer: number;
  sharedCdAuraTimer: number;
  totemRegenTimer: number;
  cushionCooldownTimer: number;
  jamJarCooldownTimer: number;
  compassHasteStacks: number;
  compassHasteTimer: number;
  macaronAuraTimer: number;
  waferAegisTimer: number;
  /** Mage class passive cooldown: Frost Glaze Ward pulse + 25% hit reduction on taking damage. */
  mageFrostWardCooldown: number;
  vampHealIcdTimer: number;
  killHealIcdTimer: number;
  vampHealWindowAmount: number;
  vampHealWindowTimer: number;
  alive: boolean;

  // Co-op downed / revive & status flags
  downed: boolean;
  reviveProgressSec: number;
  revivePct: number;
  stateFlags: number;

  // Per-player progression state (independent per player in co-op)
  activeSlots: ActiveAbilitySlot[];
  fusionSlots: ActiveAbilitySlot[];
  consumedAbilities: Set<AbilityId>;
  ownedSynergies: Set<SynergyId>;
  ownedSynergyBranches: Map<SynergyId, EvolutionBranchId>;
  ownedArtifacts: ArtifactId[];
  globalPassives: GlobalPassiveEntry[];
  computedStats: ComputedPlayerStats;
  masteryCount: number;
  /** Cake Stack: extra Sugar from elite Sugar Cubes (level Sugar is derived from `level`). */
  sugarBonus: number;
  /** Cake Stack: run time (seconds) before this player can receive another Sugar Cube. */
  nextSugarCubeSec: number;
  /** Cake Stack: party-wide Golden Spoons (mirrors bosses defeated this run). */
  goldenSpoons: number;
  /** Cake Stack: exponentially-decayed rolling kill count driving Sweet Streak. */
  sweetStreakKills: number;
  pendingLevelUps: number;
  pendingChoiceQueue: PendingChoiceBatch[];
  /** Number of additional choice batches queued behind the active batch (client `+N` badge). */
  pendingQueueCount: number;
  /** Currently active head batch of choices (kept synced with `pendingChoiceQueue[0]?.choices ?? []`). */
  pendingChoices: LevelUpChoice[];
  pendingArtifactChoices: ArtifactDef[];
}

export interface EnemyEntity extends SpatialEntity {
  id: number;
  archetypeId: EnemySpriteId;
  bossId?: BossId;
  linkedBossId?: number;
  isBoss: boolean;
  isElite: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  kbVx: number;
  kbVy: number;
  /** Diminishing returns window for repeated knockback hits (decays kbHitsRecent when expired). */
  kbDrTimer?: number;
  kbHitsRecent?: number;
  /** Per-player earliest `elapsedRunSec` when this enemy may deal contact damage again. */
  nextContactHitSec?: Map<PlayerId, number>;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  xpValue: number;
  knockbackResist: number;
  facingLeft: boolean;
  walkTime: number;
  hitFlashTimer: number;
  slowTimer: number;
  slowFactor: number;
  chilled: boolean;
  freezeTimer: number;
  stunTimer: number;
  burnTimer: number;
  burnDps: number;
  burnTickTimer: number;
  burnColor: string;
  burnSourcePlayerId?: PlayerId;
  armorShredTimer: number;
  armorShredBonus: number;
  tauntTimer: number;
  tauntTargetId: PlayerId | null;
  tauntTargetX: number | null;
  tauntTargetY: number | null;
  stateFlags: number;
  rangedCooldown: number;
  /** `charge`: a Stampede wave charger running straight along `lungeDir` until `aiTimer` runs out. */
  aiState?: 'normal' | 'windup' | 'lunge' | 'charge';
  aiTimer?: number;
  aiCooldown?: number;
  lungeDirX?: number;
  lungeDirY?: number;
  bossEncounterIndex?: number;
  alive: boolean;
}

export interface PickupEntity {
  id: number;
  kind: PickupSpriteId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  radius: number;
  magnetized: boolean;
  magnetTargetId?: PlayerId;
  age: number;
}

export interface EnemyProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  life: number;
  maxLife: number;
  color: string;
  /** Network replication ID (authoritative co-op server only). */
  netId?: number;
  /** Fired by a boss (telemetry: damage-taken source). */
  fromBoss?: boolean;
  /** Archetype of the regular enemy that fired it (telemetry: damage taken by enemy type). */
  ownerType?: string;
}

export interface DamageOptions {
  playerId?: PlayerId;
  /** Ability / fusion / artifact / `burn` that dealt this hit (run telemetry & balance CSV). */
  sourceId?: string;
  knockback?: number;
  sourceX?: number;
  sourceY?: number;
  color?: string;
  bonusCritChance?: number;
  bonusCritMult?: number;
  bossDamageMult?: number;
  extraHealOnHit?: number;
  extraHealOnKill?: number;
  chillDuration?: number;
  chillFactor?: number;
  freezeDuration?: number;
  stunDuration?: number;
  burnDps?: number;
  burnDuration?: number;
  burnColor?: string;
  armorShredDuration?: number;
  armorShredBonus?: number;
  tauntDuration?: number;
  tauntTargetId?: PlayerId;
  shatterBonus?: boolean;
  silent?: boolean;
  /** Prevents secondary artifact procs (e.g. Sour Lemon Battery) from recursively re-triggering. */
  isSecondaryProc?: boolean;
}

export interface ParticleBurstOptions {
  speedMin?: number;
  speedMax?: number;
  sizeMin?: number;
  sizeMax?: number;
  lifeMin?: number;
  lifeMax?: number;
  shape?: 'square' | 'circle' | 'spark';
  gravity?: number;
}

export interface NewBestFlags {
  time: boolean;
  level: boolean;
  kills: boolean;
  bosses: boolean;
  any: boolean;
}

export interface RunStatsSnapshot {
  elapsedRunSec: number;
  level: number;
  xp: number;
  xpToNext: number;
  kills: number;
  bossesDefeated: number;
  newBests?: NewBestFlags;
}

// ============================================================================
// CO-OP SNAPSHOTS & CLIENT/SERVER PROTOCOL MESSAGES
// ============================================================================

export interface PlayerSnapshot {
  id: PlayerId;
  heroId: HeroId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  xp: number;
  xpToNext: number;
  level: number;
  facingLeft: boolean;
  aimAngle: number;
  alive: boolean;
  downed: boolean;
  revivePct: number;
  invulnTimer: number;
  stateFlags: number;
  pendingQueueCount: number;
}

export interface EnemySnapshot {
  id: number;
  archetypeId: EnemySpriteId;
  bossId?: BossId;
  isBoss: boolean;
  isElite: boolean;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  facingLeft: boolean;
  chilled: boolean;
  tauntTargetId: PlayerId | null;
  stateFlags: number;
}

export interface PickupSnapshot {
  id: number;
  kind: PickupSpriteId;
  x: number;
  y: number;
  value: number;
}

export interface RoomSnapshot {
  tick: number;
  elapsedRunSec: number;
  mode: RoomMode;
  paceMode: RoomPaceMode;
  state: GameState;
  playerCount: number;
  enemyCount: number;
  enemyCap: number;
  overflowPressure: number;
  kills: number;
  bossesDefeated: number;
  nextBossCountdownSec: number;
  players: PlayerSnapshot[];
  enemies: EnemySnapshot[];
  pickups: PickupSnapshot[];
  activeBoss: BossActiveInfo | null;
}

export interface PersonalUpgradePayload {
  playerId: PlayerId;
  batchId: number;
  source: PendingChoiceSource;
  choices: LevelUpChoice[];
  pendingQueueCount: number;
  rerollsLeft?: number;
  activeFusions?: number;
  unlockedFusionSlots?: number;
  maxFusionSlots?: number;
}

export type UpgradeChoiceIndex = 0 | 1 | 2;

export type ClientMessage =
  | { type: 'INPUT'; input: PlayerInput }
  | { type: 'PICK_UPGRADE'; choiceIndex: UpgradeChoiceIndex }
  | { type: 'REROLL_UPGRADE' }
  | { type: 'SET_PACE_MODE'; paceMode: RoomPaceMode };

// ============================================================================
// BOSS RUNTIME TYPES (SHARED BETWEEN SIM & CLIENT RENDERER)
// ============================================================================

export type BossPhaseState = 'chase' | 'telegraph' | 'execute' | 'recover';

export interface BossActiveInfo {
  enemyId: number;
  bossId: BossId;
  name: string;
  title: string;
  hp: number;
  maxHp: number;
  accentColor: string;
  cycle: number;
  encounterIndex: number;
  enraged: boolean;
  /** Frosting Shield up (heavy damage reduction phase at 50% HP). */
  shielded: boolean;
  state: BossPhaseState;
  currentAttackName: string | null;
}

export interface BossVisualState {
  jumpHeight: number;
  scaleX: number;
  scaleY: number;
  airborne: boolean;
  telegraphRatio: number;
  enraged: boolean;
  shielded: boolean;
  accentColor: string;
}

export interface BossProjectileParams {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  maxLife: number;
  color: string;
}

export interface BossSummonSpot {
  x: number;
  y: number;
}

export type BossHazardKind = 'arena_ring' | 'meteor_mark' | 'tether_beam';

export interface BossMeteorMark {
  x: number;
  y: number;
  radius: number;
  trackDuration: number;
  lockDuration: number;
  elapsed: number;
  locked: boolean;
  impacted: boolean;
  targetPlayerId?: PlayerId;
}

export interface BossArenaRingState {
  active: boolean;
  telegraphing: boolean;
  centerX: number;
  centerY: number;
  radius: number;
  startRadius: number;
  minRadius: number;
  elapsed: number;
  telegraphDuration: number;
  activeDuration: number;
  tickTimer: number;
  damage: number;
}

export interface BossAttackData {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  radius: number;
  halfWidth: number;
  laneLength: number;
  baseAngle: number;
  beamAngles: number[];
  beamLength: number;
  beamHalfWidth: number;
  rotSpeed: number;
  rotDir: number;
  innerDangerRadius: number;
  outerSafeRadius: number;
  outerDangerRadius: number;
  tickTimer: number;
  stepCount: number;
  secondWaveFired: boolean;
  dashesRemaining: number;
  summonSpots: BossSummonSpot[];
  meteors: BossMeteorMark[];
  tetherHalfWidth: number;
  coneSpread: number;
}

export interface BossRuntime {
  enemyId: number;
  bossId: BossId;
  def: BossDef;
  encounterIndex: number;
  cycle: number;
  enraged: boolean;
  /** Seconds since this boss spawned; at `BOSS_ENRAGE_TIMER_SEC` it enrages regardless of HP. Paused while shielded. */
  aliveSec: number;
  /** Frosting Shield already used this fight (once, at 50% HP; Twin Macarons: on the partner's death). */
  shieldTriggered: boolean;
  /** Seconds of Frosting Shield left (takes `BOSS_SHIELD_DAMAGE_TAKEN` of incoming damage). */
  shieldSec: number;
  /** Set by `startShield`; the next `updateBoss` announces the shield and fires the signature attack. */
  shieldJustStarted?: boolean;
  state: BossPhaseState;
  currentAttack: BossAttackSpec | null;
  stateElapsed: number;
  stateDuration: number;
  globalCooldown: number;
  attackCooldowns: Record<string, number>;
  lastAttackId: string | null;
  jumpHeight: number;
  scaleX: number;
  scaleY: number;
  airborne: boolean;
  orbitDir: number;
  arenaRing?: BossArenaRingState;
  data: BossAttackData;
}

// ============================================================================
// ABILITY RUNTIME EFFECT TYPES (SHARED BETWEEN SIM & CLIENT RENDERER)
// ============================================================================

export interface ActiveProjectile {
  kind: 'linear' | 'homing' | 'boomerang' | 'ricochet' | 'dash' | 'spiral_boomerang' | 'tornado';
  sourceId: CombatSourceId;
  spriteId?: ProjectileSpriteId;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  radius: number;
  damage: number;
  knockback: number;
  pierceLeft: number;
  age: number;
  maxLife: number;
  rotation: number;
  spinSpeed: number;
  scale: number;
  hitIds: Set<number>;
  hitCooldowns?: Map<number, number>;
  explosiveRadius?: number;
  clusterShrapnelCount?: number;
  chillDuration?: number;
  chillFactor?: number;
  shatterBonus?: boolean;
  pullRadius?: number;
  pullStrength?: number;
  burnDps?: number;
  burnDuration?: number;
  burnColor?: string;
  armorShredDuration?: number;
  armorShredBonus?: number;
  grantStarlightBuffOnHit?: boolean;
  explosiveFinish?: boolean;
  splinterOnBounce?: boolean;
  retargetOnPierce?: boolean;
  bonusCritChance?: number;
  bonusCritMult?: number;
  bossDamageMult?: number;
  originX?: number;
  originY?: number;
  distanceTraveled?: number;
  maxRange?: number;
  turnRate?: number;
  tetherToPlayer?: boolean;
  leaveTrail?: boolean;
  trailTimer?: number;
  boomerangReturned?: boolean;
  spiralDir?: number;
  /**
   * Outward spiral motion (Toffee Twister): polar motion around (originX, originY) that only ever
   * moves away from the cast point — the radial speed never drops below zero, so it can't return.
   */
  spiralOut?: boolean;
  /** Fraction (0..1) of the projectile's own movement applied to non-boss enemies inside `pullRadius`. */
  carryStrength?: number;
  /** Multiplies this projectile's damage every time `retargetOnPierce` hops to a new target. */
  retargetDamageDecay?: number;
  /** Damage of the `explosiveFinish` blast (defaults to `damage × 1.15`). */
  finishDamage?: number;
  dashChainCount?: number;
  /**
   * Network replication bookkeeping (authoritative co-op server only).
   * `netId` is assigned the first tick the projectile is replicated; `netX/netY/netVx/netVy/netAge`
   * hold the last state sent to clients so the runner can detect drift and re-sync.
   */
  netId?: number;
  netX?: number;
  netY?: number;
  netVx?: number;
  netVy?: number;
  netAge?: number;
}

export interface ActiveBeam {
  sourceId: CombatSourceId;
  spriteId?: ProjectileSpriteId;
  x: number;
  y: number;
  angle: number;
  /** Optional angular sweep rate (rad/s) for Kaleidoscope Sugar Beam mirrored flank rays. */
  sweepSpeed?: number;
  length: number;
  width: number;
  color: string;
  coreColor: string;
  damage: number;
  knockback: number;
  age: number;
  maxLife: number;
  hitIds: Set<number>;
  secondTickAt?: number;
  secondTickDone: boolean;
  chainArcCount?: number;
  chainArcRange?: number;
  bonusCritChance?: number;
  bonusCritMult?: number;
  bossDamageMult?: number;
  armorShredDuration?: number;
  armorShredBonus?: number;
  chillDuration?: number;
  chillFactor?: number;
  afterglowAt?: number;
  afterglowDone: boolean;
}

export interface ActiveNova {
  sourceId: string;
  x: number;
  y: number;
  maxRadius: number;
  currentRadius: number;
  color: string;
  ringColor: string;
  damage: number;
  knockback: number;
  age: number;
  maxLife: number;
  hitIds: Set<number>;
  chillDuration?: number;
  chillFactor?: number;
  freezeDuration?: number;
  stunDuration?: number;
  tauntDuration?: number;
  burnDps?: number;
  burnDuration?: number;
  burnColor?: string;
  armorShredDuration?: number;
  armorShredBonus?: number;
  shatterBonus?: boolean;
  followPlayer: boolean;
  lifestealOnMultiKill?: boolean;
  killsThisCast: number;
  lifestealAwarded: boolean;
}

export interface ActiveOrbitGroup {
  sourceId: CombatSourceId;
  visualKind: 'orb' | 'blade' | 'flail' | 'singularity' | 'greatsword' | 'ward' | 'fist';
  spriteId?: ProjectileSpriteId;
  color: string;
  count: number;
  orbitRadius: number;
  itemRadius: number;
  angularSpeed: number;
  baseAngle: number;
  damage: number;
  knockback: number;
  age: number;
  maxLife: number;
  hitCooldowns: Map<number, number>;
  gravityDragRadius?: number;
  cleavePulseTimer?: number;
  /** 360 cleave pulse reach; defaults to orbitRadius × 1.18. */
  cleavePulseRadius?: number;
  shieldPulseTimer?: number;
  shieldAmount?: number;
}

export interface ActiveMeleeArc {
  sourceId: CombatSourceId;
  visualKind: 'greatsword' | 'shield' | 'knuckle' | 'uppercut';
  angle: number;
  arcSpread: number;
  radius: number;
  forwardOffset?: number;
  color: string;
  damage: number;
  knockback: number;
  age: number;
  maxLife: number;
  hitIds: Set<number>;
  maxTargets?: number;
  tauntDuration?: number;
  pullStrength?: number;
  healOnHit?: number;
  healOnKill?: number;
  bonusCritChance?: number;
  armorShredDuration?: number;
  armorShredBonus?: number;
}

export interface ActiveStrikeOrRain {
  sourceId: string;
  visualKind:
    | 'earth_spike'
    | 'ground_slam'
    | 'meteor'
    | 'arrow_rain'
    | 'holy_hammer'
    | 'cataclysm_meteor'
    | 'divine_hammer';
  spriteId?: ProjectileSpriteId;
  x: number;
  y: number;
  radius: number;
  color: string;
  damage: number;
  knockback: number;
  delay: number;
  elapsed: number;
  impacted: boolean;
  lingerTime: number;
  radialEarthSpikes?: boolean;
  seismicAftershock?: boolean;
  lifestealOnMultiKill?: boolean;
  armorShredDuration?: number;
  armorShredBonus?: number;
  bonusCritChance?: number;
  screenShake?: number;
  /** Visual-only: caster's `area` stat multiplier, used to scale falling meteor sprites. */
  areaScale?: number;
}

export interface ActiveChainArc {
  /** Render-only: which ability spawned the arc (client VFX styling). */
  sourceId?: string;
  points: Array<{ x: number; y: number }>;
  color: string;
  age: number;
  maxLife: number;
  lineWidth: number;
}

export interface ActiveTurret {
  sourceId: CombatSourceId;
  x: number;
  y: number;
  angle: number;
  range: number;
  damage: number;
  speed: number;
  pierce: number;
  knockback: number;
  color: string;
  age: number;
  maxLife: number;
  fireTimer: number;
  fireInterval: number;
  barrageTimer: number;
  isArtillery: boolean;
  /** Render-only: which fusion branch placed this turret (turrets keep the bare synergy id). */
  visualBranch?: 'A' | 'B';
}

export interface ActiveGroundTrail {
  kind: 'damage_lane' | 'afterimage' | 'starlight_pulse';
  x: number;
  y: number;
  x2: number;
  y2: number;
  radius: number;
  color: string;
  damage: number;
  knockback: number;
  age: number;
  maxLife: number;
  hitCooldowns: Map<number, number>;
  heroId?: ClassId;
  facingLeft?: boolean;
}

export interface ActiveZone {
  sourceId: CombatSourceId;
  visualKind:
    | 'healing_mist'
    | 'acid_pool'
    | 'gravity_vortex'
    | 'sanctuary_choir'
    | 'caustic_singularity'
    | 'syrup_ring';
  x: number;
  y: number;
  radius: number;
  color: string;
  ringColor: string;
  damage: number;
  knockback: number;
  age: number;
  maxLife: number;
  tickTimer: number;
  tickInterval: number;
  healPerTick?: number;
  grantHasteSec?: number;
  armorShredBonus?: number;
  armorShredDuration?: number;
  chillDuration?: number;
  chillFactor?: number;
  pullStrength?: number;
  /**
   * Overlapping zones with the same `sourceId` and this flag damage an enemy at most once per
   * `tickInterval` (Gravity Potion vortexes used to stack 6-9 deep on the same clump).
   */
  noDamageStack?: boolean;
  burnDps?: number;
  burnDuration?: number;
}

export interface ActiveTotem {
  sourceId: 'revive_totem' | 'aegis_lantern';
  x: number;
  y: number;
  radius: number;
  damage: number;
  speed: number;
  pierce: number;
  knockback: number;
  color: string;
  age: number;
  maxLife: number;
  pulseTimer: number;
  fireTimer: number;
  isAegisLantern: boolean;
  /** Recipe-damage-derived pulse shield amount for Aegis Lantern (never Cake-Stack-inflated). */
  shieldAmount?: number;
  /** Render-only: which fusion branch placed this lantern (lanterns keep the bare synergy id). */
  visualBranch?: 'A' | 'B';
  reviveBoostMult: number;
  soloReviveRate: number;
}

export interface ActivePrismRelay {
  sourceId: CombatSourceId;
  variant: 'prism' | 'afterimage';
  x: number;
  y: number;
  radius: number;
  color: string;
  damage: number;
  knockback: number;
  age: number;
  maxLife: number;
  pulseTimer: number;
  pulseInterval: number;
  focusBoss?: boolean;
  /** For Mochi Phantom Afterimage: mimics a melee punch after delay. */
  mimicAngle?: number;
  mimicCritBonus?: number;
}

export interface ActiveDetonationMark {
  sourceId: CombatSourceId;
  variant: 'hex' | 'orbital_flare' | 'catalyst' | 'pressure_point';
  enemyId: number;
  x: number;
  y: number;
  radius: number;
  color: string;
  damage: number;
  knockback: number;
  age: number;
  fuseDuration: number;
  detonated: boolean;
  lingerAge: number;
  bonusCritChance?: number;
  bonusCritMult?: number;
  bossDamageMult?: number;
  chillDuration?: number;
  spawnVampOrb?: boolean;
  chainOnPop?: boolean;
  consumeDebuffs?: boolean;
}

export interface ActiveTetherLink {
  sourceId: CombatSourceId;
  variant: 'enemy_link' | 'bola_snare' | 'alch_syphon' | 'vamp_drain';
  /** Anchor mode: player-to-enemy or enemy-to-enemy. */
  fromPlayer: boolean;
  fromEnemyId?: number;
  toEnemyId: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  damagePerTick: number;
  tickTimer: number;
  tickInterval: number;
  age: number;
  maxLife: number;
  pullStrength?: number;
  healPerTick?: number;
  armorShredBonus?: number;
  spawnVampOrb?: boolean;
  rootEnemy?: boolean;
}

export interface ActiveTripwireTrap {
  sourceId: CombatSourceId;
  variant: 'tripwire' | 'barricade' | 'decoy';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  radius: number;
  color: string;
  damage: number;
  knockback: number;
  age: number;
  maxLife: number;
  triggered: boolean;
  hp?: number;
  maxHp?: number;
  reflectDamage?: boolean;
  shrapnelCone?: boolean;
  fireVolleyTimer?: number;
  tauntPulseTimer?: number;
  tauntRadius?: number;
  hitCooldowns: Map<number, number>;
}

export interface ActiveRollingBoulder {
  sourceId: CombatSourceId;
  variant: 'boulder' | 'pinball' | 'splitting_flask' | 'wrecking_ball';
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  radius: number;
  maxRadius: number;
  color: string;
  damage: number;
  knockback: number;
  age: number;
  maxLife: number;
  rotation: number;
  bouncesLeft: number;
  bounceDamageBonus: number;
  splitCount: number;
  returnToPlayer?: boolean;
  returning?: boolean;
  armorShredBonus?: number;
  stunDuration?: number;
  vampHeal?: number;
  hitCooldowns: Map<number, number>;
}

export interface ActiveRallyBanner {
  sourceId: CombatSourceId;
  variant: 'banner' | 'honeybee_escort' | 'leech_bats';
  x: number;
  y: number;
  radius: number;
  color: string;
  damage: number;
  knockback: number;
  age: number;
  maxLife: number;
  pulseTimer: number;
  pulseInterval: number;
  interceptProjectiles: boolean;
  /** Remaining non-boss enemy projectiles this banner can intercept before only granting DR. */
  interceptsLeft?: number;
  drBonus: number;
  tauntPulse?: boolean;
  shieldAmount?: number;
  escortTargetPlayerId?: PlayerId;
  attackSpeedBoost?: boolean;
  orbitAngle: number;
  count: number;
}

export interface ActiveCounterStance {
  sourceId: CombatSourceId;
  variant: 'riposte' | 'mochi_guard';
  color: string;
  radius: number;
  damage: number;
  knockback: number;
  age: number;
  maxLife: number;
  consumed: boolean;
  stunDuration: number;
  healOnTrigger: number;
  pullStrength?: number;
  bossTrueDamageMult?: number;
}

export interface AbilityRenderState {
  readonly projectiles: readonly ActiveProjectile[];
  readonly beams: readonly ActiveBeam[];
  readonly novas: readonly ActiveNova[];
  readonly orbiters: readonly ActiveOrbitGroup[];
  readonly meleeArcs: readonly ActiveMeleeArc[];
  readonly strikes: readonly ActiveStrikeOrRain[];
  readonly chains: readonly ActiveChainArc[];
  readonly turrets: readonly ActiveTurret[];
  readonly trails: readonly ActiveGroundTrail[];
  readonly zones: readonly ActiveZone[];
  readonly totems: readonly ActiveTotem[];
  readonly prisms: readonly ActivePrismRelay[];
  readonly marks: readonly ActiveDetonationMark[];
  readonly tethers: readonly ActiveTetherLink[];
  readonly tripwires: readonly ActiveTripwireTrap[];
  readonly boulders: readonly ActiveRollingBoulder[];
  readonly banners: readonly ActiveRallyBanner[];
  readonly counterStances: readonly ActiveCounterStance[];
}
