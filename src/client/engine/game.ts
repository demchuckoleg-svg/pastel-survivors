import { formatBig, formatMult } from '@shared/bigNumber';
import { ABILITIES } from '@shared/data/abilities';
import { getGoldenSpoonMult, getSweetStreakBonus } from '@shared/data/cakeStack';
import { ARTIFACTS, getArtifactDef } from '@shared/data/artifacts';
import { CLASSES, MAX_FUSION_SLOTS } from '@shared/data/classes';
import { BOSSES, ENEMIES, xpNeeded } from '@shared/data/enemies';
import { PALETTE } from '@shared/data/palette';
import { SYNERGIES, getEvolutionBranchDef } from '@shared/data/synergies';
import type {
  AbilityId,
  ArtifactDef,
  ArtifactId,
  BossId,
  EnemySpriteId,
  GroundSpriteId,
  HeroId,
  SynergyDef,
  SynergyId,
} from '@shared/data/types';
import {
  WireEnemyFlag,
  WireHeroFlag,
  WirePlayerFlag,
  type BinaryCombatEvent,
  type MatchSummaryPlayer,
  type RoomStatePayload,
  type ServerControlMessage,
  type WireBossState,
  type WireEnemyTypeName,
  type WireSnapshot,
} from '@shared/protocol';
import type { SimEvent } from '@shared/sim/events';
import { tileHash } from '@shared/sim/math';
import { HOP_DURATION_SEC, canFlick, getSoftSpotSide } from '@shared/sim/shinobi';
import {
  buildComputedStats,
  ENDLESS_MASTERY_CARDS,
  formatFusionSlotStatus,
  getNextFusionUnlockLevel,
  getUnlockedFusionSlots,
} from '@shared/sim/progression';
import {
  DEFAULT_LOCAL_PLAYER_ID,
  GameSimulation,
  REVIVE_CIRCLE_RADIUS,
} from '@shared/sim/simulation';
import type {
  ActiveAbilitySlot,
  BossActiveInfo,
  ComputedPlayerStats,
  EnemyEntity,
  GameState,
  GlobalPassiveEntry,
  LevelUpChoice,
  ParticleBurstOptions,
  PendingChoiceSource,
  PlayerInput,
  PlayerState,
  RoomPaceMode,
  RunStatsSnapshot,
  UpgradeChoiceIndex,
} from '@shared/sim/types';
import {
  drawPixelShadow,
  drawPixelSprite,
  drawRotatedPixelSprite,
  drawTintedPixelRing,
  getEnemyVariantSprite,
  getTintedSprite,
  initSprites,
  type SpriteAtlas,
} from '../art/sprites';
import {
  isRu,
  trBossName,
  trBossTitle,
  trBranchName,
  trFloatingText,
  trSynergyName,
} from '../i18n';
import {
  NetClient,
  type InterpolatedPlayer,
  type InterpolatedWorldState,
  type NetConnectionState,
} from '../netClient';
import { AudioManager } from './audio';
import { RunTelemetry, downloadCsv, type TelemetrySnapshot, type TelemetryMeta } from './runTelemetry';
import { CoopVfxSystem } from './coopVfx';
import { InputManager } from './input';
import { AbilityRenderer } from './renderer/abilityRenderer';
import { BossRenderer } from './renderer/bossRenderer';
import {
  getGraphicsQualityPreference,
  getTeammateEffectsPreference,
  recordRunResult,
  setGraphicsQualityPreference,
  setTeammateEffectsPreference,
  type AimMode,
  type GraphicsQuality,
  type TeammateEffectsMode,
} from './storage';

export type {
  BossActiveInfo,
  GameState,
  LevelUpChoice,
  PlayerState,
  RunStatsSnapshot,
};

export type SessionMode = 'solo' | 'coop';

export interface FusionProgressInfo {
  active: number;
  unlocked: number;
  max: number;
  nextLevel: number | null;
  label: string;
}

export interface CoopUpgradeState {
  batchId: number;
  source: PendingChoiceSource;
  choices: LevelUpChoice[];
  pendingQueueCount: number;
  rerollsLeft: number;
  pickInFlight: boolean;
}

export interface CoopMatchEndSummary {
  victory: boolean;
  elapsedRunSec: number;
  kills: number;
  bossesDefeated: number;
  players: MatchSummaryPlayer[];
}

interface CoopLocalProgression {
  heroId: HeroId;
  activeSlots: ActiveAbilitySlot[];
  fusionSlots: ActiveAbilitySlot[];
  consumedAbilities: Set<AbilityId>;
  ownedSynergies: Set<SynergyId>;
  syncedActiveFusions: number;
  ownedArtifacts: ArtifactId[];
  globalPassives: GlobalPassiveEntry[];
  computedStats: ComputedPlayerStats;
  masteryCount: number;
}

export interface CameraState {
  x: number;
  y: number;
  smoothness: number;
  shakeIntensity: number;
  shakeTimeLeft: number;
  shakeOffsetX: number;
  shakeOffsetY: number;
}

export interface FloatingNumber {
  x: number;
  y: number;
  vx: number;
  vy: number;
  text: string;
  color: string;
  isCrit: boolean;
  life: number;
  maxLife: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  maxRadius?: number;
  color: string;
  shape: 'square' | 'circle' | 'spark' | 'ring' | 'puff' | 'debris' | 'trail';
  gravity: number;
  life: number;
  maxLife: number;
}

export interface GroundDecal {
  x: number;
  y: number;
  kind: 'scorch' | 'frosting';
  color: string;
  scale: number;
  rotation: number;
  life: number;
  maxLife: number;
}

export interface GameEngineCallbacks {
  onStateChange?: (state: GameState) => void;
  onAimModeChange?: (mode: AimMode) => void;
  onLevelUp?: (choices: LevelUpChoice[]) => void;
  onBossSpawned?: (boss: BossActiveInfo) => void;
  onBossDefeated?: (boss: BossActiveInfo) => void;
  onBossChestCollected?: (choices: ArtifactDef[]) => void;
  onGameOver?: (summary: RunStatsSnapshot) => void;

  // Online Co-op callbacks
  onCoopConnectionChange?: (state: NetConnectionState) => void;
  onCoopRoomState?: (roomState: RoomStatePayload) => void;
  onCoopUpgradeChoices?: (upgrade: CoopUpgradeState | null) => void;
  onCoopPauseToggle?: (open: boolean) => void;
  onCoopMatchEnd?: (summary: CoopMatchEndSummary) => void;
  onCoopError?: (code: string, message: string) => void;
  onCoopReconnectFailed?: (reason: string) => void;
}

const MAX_DT = 0.05;
const PIXEL_SCALE = 3;
/** Hero size relative to the original 2x (64px) frame: smaller hero = more dynamic, readable arena. */
const HERO_SIZE = 0.8;
/** Scale for 32x32 playable heroes (~51px pixel-art frame). */
const HERO_SCALE = 2 * HERO_SIZE;
/** Hero ground-shadow / ring offsets below the sprite center, scaled with the hero. */
const HERO_SHADOW_Y = Math.round(21 * HERO_SIZE);
const HERO_RING_Y = Math.round(19 * HERO_SIZE);
const TILE_PX = 16 * PIXEL_SCALE;
const CAMERA_SMOOTHNESS = 8.5;
const MAX_PARTICLES = 450;
const MAX_GROUND_DECALS = 48;
const MAX_FLOATING_NUMBERS = 140;

/** Graphics tier → particle cap & burst density multiplier (read via `getGraphicsQuality()`). */
const GRAPHICS_PARTICLE_CAP: Record<GraphicsQuality, number> = {
  low: 120,
  medium: MAX_PARTICLES,
  high: 760,
};
const GRAPHICS_PARTICLE_DENSITY: Record<GraphicsQuality, number> = {
  low: 0.35,
  medium: 1,
  high: 1.45,
};

const DECOR_KEYS: readonly GroundSpriteId[] = [
  'flower_pink',
  'flower_blue',
  'flower_yellow',
  'clover',
  'pebble',
  'tuft',
];

function isBossWireType(type: WireEnemyTypeName): type is BossId {
  return (
    type === 'king_mochi' ||
    type === 'lady_wisteria' ||
    type === 'aegis' ||
    type === 'twin_macaron_mint' ||
    type === 'twin_macaron_rose' ||
    type === 'countess_tiramisu'
  );
}

function getEnemyAccentColor(type: WireEnemyTypeName): string {
  if (isBossWireType(type)) return BOSSES[type].accentColor;
  if (type === 'golem') return PALETTE.babyBlue;
  if (type === 'wisp') return PALETTE.lavender;
  if (type === 'minislime') return PALETTE.rose;
  if (type === 'jellybean') return PALETTE.mint;
  return PALETTE.coral;
}

/** Read-only Cake Stack layer breakdown for the HUD streak pill & pause-menu panel. */
export interface CakeStackView {
  sugar: number;
  sweetnessMult: number;
  flavorPools: ComputedPlayerStats['flavorPools'];
  fusionTiers: number;
  goldenSpoons: number;
  cakeTierMult: number;
  streakBonus: number;
  critChance: number;
  critMultiplier: number;
  bossDamageMult: number;
}

/**
 * Cake Stack floating-number palette: cream normal hits, butter crits,
 * pink Double-Dip / Triple-Dip crits, icy blue shatters.
 */
function damageNumberColor(isCrit: boolean, critTier: number, shattered: boolean): string {
  if (shattered) return PALETTE.babyBlueLight;
  if (critTier >= 2) return PALETTE.rose;
  return isCrit ? PALETTE.butter : PALETTE.cream;
}

function createInitialCoopProgression(heroId: HeroId): CoopLocalProgression {
  const cls = CLASSES[heroId];
  const initialSlots: ActiveAbilitySlot[] = [
    {
      kind: 'ability',
      id: cls.startingAbilityId,
      level: 1,
      cooldownTimer: 0,
    },
  ];
  const prog: CoopLocalProgression = {
    heroId,
    activeSlots: initialSlots,
    fusionSlots: [],
    consumedAbilities: new Set<AbilityId>(),
    ownedSynergies: new Set<SynergyId>(),
    syncedActiveFusions: 0,
    ownedArtifacts: [],
    globalPassives: [],
    computedStats: buildComputedStats({
      heroId,
      activeSlots: initialSlots,
      globalPassives: [],
      ownedArtifacts: [],
      retributionBuffTimer: 0,
    }),
    masteryCount: 0,
  };
  return prog;
}

/**
 * Client-side GameEngine supporting:
 *  - Solo Offline mode: wraps local headless `GameSimulation` with zero network calls.
 *  - Online Co-op mode: connects via `NetClient`, streams inputs at 20-30 Hz, renders
 *    interpolated 60 FPS snapshots + client VFX with dimmed teammate attacks, live
 *    non-blocking upgrade strip, and non-pausing pause overlay.
 */
export class GameEngine {
  public readonly canvas: HTMLCanvasElement;
  public readonly ctx: CanvasRenderingContext2D;
  public readonly sprites: SpriteAtlas;
  public readonly audio: AudioManager;
  public readonly input: InputManager;
  public readonly sim: GameSimulation;
  public readonly net: NetClient;
  public readonly camera: CameraState;

  public floatingNumbers: FloatingNumber[] = [];
  public particles: Particle[] = [];
  private visualVampOrbs: Array<{
    targetKey: string | number;
    x: number;
    y: number;
    age: number;
  }> = [];
  private groundDecals: GroundDecal[] = [];
  private readonly heroAttackTimers = new Map<string | number, number>();
  private trailEmitAccum = 0;
  private graphicsQuality: GraphicsQuality = getGraphicsQualityPreference();

  private readonly abilityRenderer = new AbilityRenderer();
  private readonly bossRenderer = new BossRenderer();
  private readonly coopVfx = new CoopVfxSystem();
  private readonly telemetry = new RunTelemetry();
  private readonly callbacks: GameEngineCallbacks;

  private viewportWidth = 0;
  private viewportHeight = 0;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private lastReportedState: GameState = 'menu';

  // Boss spawn alert banner (client visual state)
  private bossAlertTimer = 0;
  private bossAlertTitle = '';
  private bossAlertSubtitle = '';
  private bossAlertColor: string = PALETTE.coral;

  // Reusable solo input map to avoid per-frame allocations
  private readonly localInputMap = new Map<string, PlayerInput>();

  // Online Co-op runtime state (untouched during Solo Offline)
  private sessionMode: SessionMode = 'solo';
  private coopState: GameState = 'menu';
  private coopPauseOpen = false;
  private coopWorld: InterpolatedWorldState | null = null;
  private coopPendingUpgrade: CoopUpgradeState | null = null;
  private coopProgression: CoopLocalProgression = createInitialCoopProgression('mage');
  private coopCakeCue = { bosses: 0, level: 1, sugar: 0 };
  private coopLastBossEnemyId = -1;
  private coopVisualTimeSec = 0;
  private coopLastAimAngle = 0;

  // Reusable boss Entity shim for reusing BossRenderer in Co-op
  private readonly coopBossShimList: EnemyEntity[] = [];

  constructor(canvas: HTMLCanvasElement, callbacks: GameEngineCallbacks = {}) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to initialize 2D canvas context');
    }

    this.canvas = canvas;
    this.ctx = ctx;
    this.callbacks = callbacks;
    this.sprites = initSprites();
    this.audio = new AudioManager();
    this.sim = new GameSimulation();
    this.coopVfx.setTeammateEffectsMode(getTeammateEffectsPreference());

    this.net = new NetClient({
      onConnectionStateChange: (st) => this.callbacks.onCoopConnectionChange?.(st),
      onRoomState: (rs) => this.callbacks.onCoopRoomState?.(rs),
      onMatchStarted: (msg) => this.handleCoopMatchStarted(msg),
      onSnapshot: (snap, prev) => this.handleCoopSnapshot(snap, prev),
      onBinaryEvents: (events) => this.handleCoopBinaryEvents(events),
      onUpgradeChoices: (msg) => this.handleCoopUpgradeChoices(msg),
      onUpgradeApplied: (msg) => this.handleCoopUpgradeApplied(msg),
      onGameOver: (msg) => this.handleCoopMatchEnd(false, msg),
      onVictory: (msg) => this.handleCoopMatchEnd(true, msg),
      onReconnected: (msg) => this.handleCoopReconnected(msg),
      onError: (code, message) => this.callbacks.onCoopError?.(code, message),
      onReconnectFailed: (reason) => this.callbacks.onCoopReconnectFailed?.(reason),
    });

    this.input = new InputManager(canvas, {
      onPauseToggle: () => this.togglePause(),
      onAimModeToggle: (mode) => {
        this.audio.playClick();
        this.callbacks.onAimModeChange?.(mode);
      },
      onUserGesture: () => this.audio.unlock(),
    });

    this.camera = {
      x: 0,
      y: 0,
      smoothness: CAMERA_SMOOTHNESS,
      shakeIntensity: 0,
      shakeTimeLeft: 0,
      shakeOffsetX: 0,
      shakeOffsetY: 0,
    };

    this.handleResize();
    window.addEventListener('resize', this.handleResize);
  }

  // ==========================================================================
  // MODE & CO-OP SESSION ACCESSORS
  // ==========================================================================

  public getSessionMode(): SessionMode {
    return this.sessionMode;
  }

  public isCoopMode(): boolean {
    return this.sessionMode === 'coop';
  }

  public isCoopPauseOpen(): boolean {
    return this.sessionMode === 'coop' && this.coopPauseOpen;
  }

  public getTeammateEffectsMode(): TeammateEffectsMode {
    return this.coopVfx.getTeammateEffectsMode();
  }

  public setTeammateEffectsMode(mode: TeammateEffectsMode): void {
    this.coopVfx.setTeammateEffectsMode(mode);
    setTeammateEffectsPreference(mode);
  }

  public cycleTeammateEffectsMode(): TeammateEffectsMode {
    const curr = this.coopVfx.getTeammateEffectsMode();
    const next: TeammateEffectsMode =
      curr === 'full' ? 'dimmed' : curr === 'dimmed' ? 'off' : 'full';
    this.setTeammateEffectsMode(next);
    return next;
  }

  /** Current canvas graphics tier (`low` / `medium` / `high`), persisted in `localStorage`. */
  public getGraphicsQuality(): GraphicsQuality {
    return this.graphicsQuality;
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    setGraphicsQualityPreference(quality);
    const cap = GRAPHICS_PARTICLE_CAP[quality];
    if (this.particles.length > cap) {
      this.particles.splice(0, this.particles.length - cap);
    }
    if (quality === 'low') {
      this.camera.shakeIntensity = 0;
      this.camera.shakeTimeLeft = 0;
      this.camera.shakeOffsetX = 0;
      this.camera.shakeOffsetY = 0;
    }
    if (quality !== 'high') {
      this.groundDecals.length = 0;
    }
  }

  public cycleGraphicsQuality(): GraphicsQuality {
    const curr = this.graphicsQuality;
    const next: GraphicsQuality = curr === 'low' ? 'medium' : curr === 'medium' ? 'high' : 'low';
    this.setGraphicsQuality(next);
    return next;
  }

  public getCoopConnectionState(): NetConnectionState {
    return this.net.getConnectionState();
  }

  public getCoopRoomState(): RoomStatePayload | null {
    return this.net.getRoomState();
  }

  public getCoopPendingUpgrade(): CoopUpgradeState | null {
    return this.coopPendingUpgrade;
  }

  public getCoopPlayers(): readonly InterpolatedPlayer[] {
    return this.coopWorld?.players ?? [];
  }

  public getCoopLocalPlayer(): InterpolatedPlayer | null {
    if (!this.coopWorld) return null;
    const selfId = this.coopWorld.selfSlotId;
    return this.coopWorld.players.find((p) => p.id === selfId) ?? null;
  }

  public createCoopRoom(opts: {
    heroId: HeroId;
    paceMode?: RoomPaceMode;
    name?: string;
    serverUrl?: string;
  }): void {
    this.sessionMode = 'coop';
    this.coopState = 'menu';
    this.coopPauseOpen = false;
    this.net.createRoom(opts);
  }

  public joinCoopRoom(opts: {
    roomCode: string;
    heroId: HeroId;
    name?: string;
    serverUrl?: string;
  }): boolean {
    this.sessionMode = 'coop';
    this.coopState = 'menu';
    this.coopPauseOpen = false;
    return this.net.joinRoom(opts);
  }

  public leaveCoopRoom(): void {
    this.net.disconnect();
    this.coopWorld = null;
    this.coopPendingUpgrade = null;
    this.coopPauseOpen = false;
    this.coopLastBossEnemyId = -1;
    this.coopVfx.reset();
    this.floatingNumbers.length = 0;
    this.particles.length = 0;
    this.groundDecals.length = 0;
    this.heroAttackTimers.clear();
    this.bossAlertTimer = 0;
    this.sessionMode = 'solo';
    this.coopState = 'menu';
    this.callbacks.onCoopUpgradeChoices?.(null);
    this.callbacks.onCoopPauseToggle?.(false);
    this.setState('menu');
  }

  public pickCoopUpgrade(choiceIndex: UpgradeChoiceIndex): boolean {
    if (this.sessionMode !== 'coop' || !this.coopPendingUpgrade) return false;
    if (this.coopPendingUpgrade.pickInFlight) return false;
    if (!this.coopPendingUpgrade.choices[choiceIndex]) return false;

    const sent = this.net.sendPickUpgrade(choiceIndex);
    if (sent) {
      this.coopPendingUpgrade.pickInFlight = true;
      this.audio.unlock();
      this.audio.playClick();
    }
    return sent;
  }

  public rerollCoopUpgrade(): boolean {
    if (this.sessionMode !== 'coop' || !this.coopPendingUpgrade) return false;
    if (this.coopPendingUpgrade.pickInFlight || this.coopPendingUpgrade.rerollsLeft <= 0) {
      return false;
    }
    const sent = this.net.sendRerollUpgrade();
    if (sent) {
      this.coopPendingUpgrade.pickInFlight = true;
      this.audio.unlock();
      this.audio.playClick();
    }
    return sent;
  }

  public rerollLevelUp(): boolean {
    if (this.sessionMode === 'coop') {
      return this.rerollCoopUpgrade();
    }
    if (this.sim.getRerollsLeftForPlayer() <= 0) return false;
    const events = this.sim.rerollUpgrade();
    this.audio.unlock();
    this.audio.playClick();
    this.processSimEvents(events);
    return true;
  }

  public getRerollsLeft(): number {
    if (this.sessionMode === 'coop') {
      return this.coopPendingUpgrade?.rerollsLeft ?? 0;
    }
    return this.sim.getRerollsLeftForPlayer();
  }

  // ==========================================================================
  // PUBLIC ACCESSORS (UNIFIED FOR SOLO OFFLINE & ONLINE CO-OP HUD/PAUSE)
  // ==========================================================================

  public get player(): PlayerState {
    return this.sim.getPrimaryPlayer();
  }

  public get enemies(): EnemyEntity[] {
    return this.sim.enemies;
  }

  public getState(): GameState {
    return this.sessionMode === 'coop' ? this.coopState : this.sim.getState();
  }

  public getLocalHeroId(): HeroId {
    if (this.sessionMode === 'coop') {
      const lp = this.getCoopLocalPlayer();
      return lp?.classId ?? this.coopProgression.heroId;
    }
    return this.player.heroId;
  }

  public getLocalLevel(): number {
    if (this.sessionMode === 'coop') {
      return this.getCoopLocalPlayer()?.level ?? 1;
    }
    return this.player.level;
  }

  public getFusionProgress(): FusionProgressInfo {
    const level = this.getLocalLevel();
    const active =
      this.sessionMode === 'coop'
        ? Math.max(this.coopProgression.ownedSynergies.size, this.coopProgression.syncedActiveFusions)
        : this.player.ownedSynergies.size;
    const clampedActive = Math.min(MAX_FUSION_SLOTS, Math.max(0, active));
    return {
      active: clampedActive,
      unlocked: getUnlockedFusionSlots(level),
      max: MAX_FUSION_SLOTS,
      nextLevel: getNextFusionUnlockLevel(level, clampedActive),
      label: formatFusionSlotStatus(level, clampedActive),
    };
  }

  public getLocalXp(): { xp: number; xpToNext: number } {
    if (this.sessionMode === 'coop') {
      if (this.coopWorld) {
        return {
          xp: this.coopWorld.selfXp,
          xpToNext: Math.max(1, this.coopWorld.selfXpToNext),
        };
      }
      return { xp: 0, xpToNext: xpNeeded(1) };
    }
    return { xp: this.player.xp, xpToNext: xpNeeded(this.player.level) };
  }

  public getLocalHp(): {
    hp: number;
    maxHp: number;
    hpPct: number;
    downed: boolean;
    revivePct: number;
  } {
    if (this.sessionMode === 'coop') {
      const lp = this.getCoopLocalPlayer();
      const maxHp = Math.max(1, Math.round(this.coopProgression.computedStats.maxHp));
      const hpPct = lp?.hpPct ?? 100;
      const downed = lp ? (lp.stateFlags & WirePlayerFlag.DOWNED) !== 0 : false;
      const hp = downed ? 0 : Math.round((hpPct / 100) * maxHp);
      return { hp, maxHp, hpPct, downed, revivePct: lp?.revivePct ?? 0 };
    }
    const maxHp = Math.max(1, Math.round(this.player.maxHp));
    return {
      hp: Math.max(0, Math.ceil(this.player.hp)),
      maxHp,
      hpPct: Math.round((this.player.hp / maxHp) * 100),
      downed: this.player.downed,
      revivePct: Math.round(this.player.revivePct * 100),
    };
  }

  public getLocalWalkState(): { isMoving: boolean; walkTime: number } {
    if (this.sessionMode === 'coop') {
      const lp = this.getCoopLocalPlayer();
      return { isMoving: lp?.isMoving ?? false, walkTime: lp?.walkTime ?? 0 };
    }
    return { isMoving: this.player.isMoving, walkTime: this.player.walkTime };
  }

  public getElapsedRunSec(): number {
    if (this.sessionMode === 'coop') {
      return this.coopWorld?.elapsedSec ?? 0;
    }
    return this.sim.getElapsedRunSec();
  }

  public getKills(): number {
    if (this.sessionMode === 'coop') {
      return this.coopWorld?.kills ?? 0;
    }
    return this.sim.getKills();
  }

  public getBossesDefeated(): number {
    if (this.sessionMode === 'coop') {
      return this.coopWorld?.bossesDefeated ?? 0;
    }
    return this.sim.getBossesDefeated();
  }

  public getViewportSize(): { width: number; height: number } {
    return { width: this.viewportWidth, height: this.viewportHeight };
  }

  public getActiveSlots(): readonly ActiveAbilitySlot[] {
    if (this.sessionMode === 'coop') {
      return this.coopProgression.activeSlots;
    }
    return this.player.activeSlots;
  }

  public getFusionSlots(): readonly ActiveAbilitySlot[] {
    if (this.sessionMode === 'coop') {
      return this.coopProgression.fusionSlots;
    }
    return this.player.fusionSlots;
  }

  public getConsumedAbilities(): ReadonlySet<AbilityId> {
    if (this.sessionMode === 'coop') {
      return this.coopProgression.consumedAbilities;
    }
    return this.player.consumedAbilities;
  }

  public getOwnedSynergies(): ReadonlySet<SynergyId> {
    if (this.sessionMode === 'coop') {
      return this.coopProgression.ownedSynergies;
    }
    return this.player.ownedSynergies;
  }

  public getOwnedArtifacts(): readonly ArtifactId[] {
    if (this.sessionMode === 'coop') {
      return this.coopProgression.ownedArtifacts;
    }
    return this.player.ownedArtifacts;
  }

  public getGlobalPassives(): readonly GlobalPassiveEntry[] {
    if (this.sessionMode === 'coop') {
      return this.coopProgression.globalPassives;
    }
    return this.player.globalPassives;
  }

  /**
   * Cake Stack layer values for the local hero. Solo reads the authoritative sim player;
   * Co-op rebuilds from synced progression + snapshot level / Sugar / Streak / bosses defeated.
   */
  public getCakeStackView(): CakeStackView {
    if (this.sessionMode === 'coop') {
      const prog = this.coopProgression;
      const lp = this.getCoopLocalPlayer();
      const stats = buildComputedStats({
        heroId: prog.heroId,
        activeSlots: prog.activeSlots,
        globalPassives: prog.globalPassives,
        ownedArtifacts: prog.ownedArtifacts,
        retributionBuffTimer: 0,
        level: lp?.level ?? 1,
        ownedSynergies: prog.ownedSynergies,
        goldenSpoons: this.coopWorld?.bossesDefeated ?? 0,
      });
      return {
        sugar: lp?.sugar ?? stats.sugar,
        sweetnessMult: stats.sweetnessMult,
        flavorPools: stats.flavorPools,
        fusionTiers: stats.fusionTiers,
        goldenSpoons: stats.goldenSpoons,
        cakeTierMult: stats.cakeTierMult,
        streakBonus: (lp?.streakPct ?? 0) / 100,
        critChance: stats.critChance,
        critMultiplier: stats.critMultiplier,
        bossDamageMult: stats.bossDamageMult,
      };
    }
    const st = this.player.computedStats;
    return {
      sugar: st.sugar,
      sweetnessMult: st.sweetnessMult,
      flavorPools: st.flavorPools,
      fusionTiers: st.fusionTiers,
      goldenSpoons: st.goldenSpoons,
      cakeTierMult: st.cakeTierMult,
      streakBonus: getSweetStreakBonus(this.player.sweetStreakKills),
      critChance: st.critChance,
      critMultiplier: st.critMultiplier,
      bossDamageMult: st.bossDamageMult,
    };
  }

  public getComputedStats(): ComputedPlayerStats {
    if (this.sessionMode === 'coop') {
      return this.coopProgression.computedStats;
    }
    return this.player.computedStats;
  }

  public getPendingLevelUpChoices(): readonly LevelUpChoice[] {
    return this.player.pendingChoices;
  }

  public getPendingLevelUps(): number {
    return this.player.pendingLevelUps;
  }

  public getPendingArtifactChoices(): readonly ArtifactDef[] {
    return this.player.pendingArtifactChoices;
  }

  public getActiveBoss(): EnemyEntity | null {
    return this.sim.getActiveBoss();
  }

  public getActiveBosses(): EnemyEntity[] {
    return this.sim.getActiveBosses();
  }

  public getActiveBossInfo(): BossActiveInfo | null {
    if (this.sessionMode === 'coop') {
      const b = this.coopWorld?.boss;
      if (!b) return null;
      const def = BOSSES[b.bossId];
      const attackSpec = b.attackId
        ? def.attacks.find((a) => a.id === b.attackId) ?? null
        : null;
      const playerCount = Math.max(1, this.coopWorld?.players.length ?? 1);
      const approxMaxHp = Math.round(
        def.baseHp * (1 + 0.85 * (playerCount - 1)) * (1 + b.cycle * 0.65)
      );
      return {
        enemyId: b.enemyId,
        bossId: b.bossId,
        name: def.name,
        title: def.title,
        hp: Math.round((b.hpPct / 100) * approxMaxHp),
        maxHp: approxMaxHp,
        accentColor: def.accentColor,
        cycle: b.cycle,
        encounterIndex: b.encounterIndex,
        enraged: b.enraged,
        state: b.phase,
        currentAttackName: attackSpec?.name ?? null,
      };
    }
    return this.sim.getActiveBossInfo();
  }

  public getNextBossCountdownSec(): number {
    if (this.sessionMode === 'coop') {
      return this.coopWorld?.nextBossSec ?? 0;
    }
    return this.sim.getNextBossCountdownSec();
  }

  public getRunStatsSnapshot(): RunStatsSnapshot {
    return this.sim.getRunStatsSnapshot();
  }

  public getAbilityLevel(abilityId: AbilityId): number {
    if (this.sessionMode === 'coop') {
      if (this.coopProgression.consumedAbilities.has(abilityId)) return 10;
      const slot = this.coopProgression.activeSlots.find(
        (s) => s.kind === 'ability' && s.id === abilityId
      );
      return slot ? slot.level : 0;
    }
    return this.sim.getAbilityLevel(abilityId);
  }

  public getAvailableSynergyEvolutions(): SynergyDef[] {
    return this.sim.getAvailableSynergyEvolutions();
  }

  // ==========================================================================
  // LIFECYCLE & RUN CONTROL (SOLO OFFLINE UNTOUCHED)
  // ==========================================================================

  public setState(next: GameState): void {
    if (this.sessionMode === 'coop') {
      const prev = this.coopState;
      this.coopState = next;
      if (next !== 'playing') {
        this.coopPauseOpen = false;
        this.input.reset();
      }
      if (prev !== next || this.lastReportedState !== next) {
        this.lastReportedState = next;
        this.callbacks.onStateChange?.(next);
      }
      return;
    }

    const prev = this.sim.getState();
    this.sim.setState(next);
    if (next !== 'playing') {
      this.input.reset();
    }
    if (prev !== next || this.lastReportedState !== next) {
      this.lastReportedState = next;
      this.callbacks.onStateChange?.(next);
    }
  }

  public startRun(heroId: HeroId = 'mage'): void {
    // Ensure Solo Offline never touches WebSocket / Co-op state
    if (this.sessionMode === 'coop') {
      this.net.disconnect();
      this.sessionMode = 'solo';
      this.coopWorld = null;
      this.coopPendingUpgrade = null;
      this.coopPauseOpen = false;
      this.coopVfx.reset();
      this.callbacks.onCoopUpgradeChoices?.(null);
      this.callbacks.onCoopPauseToggle?.(false);
    }

    this.camera.x = 0;
    this.camera.y = 0;
    this.camera.shakeIntensity = 0;
    this.camera.shakeTimeLeft = 0;
    this.camera.shakeOffsetX = 0;
    this.camera.shakeOffsetY = 0;

    this.floatingNumbers.length = 0;
    this.particles.length = 0;
    this.groundDecals.length = 0;
    this.heroAttackTimers.clear();
    this.bossAlertTimer = 0;

    this.sim.setArenaViewport(this.viewportWidth, this.viewportHeight);
    this.telemetry.reset({ mode: 'solo', heroId, players: 1, build: '' });
    const events = this.sim.startRun(heroId);
    this.processSimEvents(events);
    this.syncStateCallback();
  }

  public pause(): void {
    if (this.sessionMode === 'coop') {
      if (this.coopState === 'playing' && !this.coopPauseOpen) {
        this.coopPauseOpen = true;
        this.callbacks.onCoopPauseToggle?.(true);
      }
      return;
    }
    if (this.sim.getState() === 'playing') {
      this.setState('paused');
    }
  }

  public resume(): void {
    if (this.sessionMode === 'coop') {
      if (this.coopPauseOpen) {
        this.coopPauseOpen = false;
        this.callbacks.onCoopPauseToggle?.(false);
      }
      return;
    }
    const events = this.sim.resume();
    if (this.sim.getState() === 'playing') {
      this.lastTimestamp = performance.now();
    }
    this.processSimEvents(events);
    this.syncStateCallback();
  }

  public togglePause(): void {
    if (this.sessionMode === 'coop') {
      if (this.coopState !== 'playing') return;
      this.audio.playClick();
      this.coopPauseOpen = !this.coopPauseOpen;
      this.callbacks.onCoopPauseToggle?.(this.coopPauseOpen);
      return;
    }

    const st = this.sim.getState();
    if (st === 'playing') {
      this.audio.playClick();
      this.pause();
    } else if (st === 'paused') {
      this.audio.playClick();
      this.resume();
    }
  }

  public applyLevelUpChoice(choice: LevelUpChoice): void {
    const events = this.sim.applyLevelUpChoice(choice);
    if (this.sim.getState() === 'playing') {
      this.lastTimestamp = performance.now();
    }
    this.processSimEvents(events);
    this.syncStateCallback();
  }

  public grantArtifact(artifactId: ArtifactId): void {
    const events = this.sim.grantArtifact(artifactId);
    if (this.sim.getState() === 'playing') {
      this.lastTimestamp = performance.now();
    }
    this.processSimEvents(events);
    this.syncStateCallback();
  }

  public grantLevels(levels = 1): void {
    const events = this.sim.grantLevels(levels);
    this.processSimEvents(events);
    this.syncStateCallback();
  }

  public spawnBoss(bossId?: BossId, encounterIndexOverride?: number): EnemyEntity {
    const boss = this.sim.spawnBoss(bossId, encounterIndexOverride);
    this.processSimEvents(this.sim.drainEvents());
    return boss;
  }

  public addScreenShake(intensity: number, durationSec: number): void {
    if (this.graphicsQuality === 'low') return;
    const scaled = this.graphicsQuality === 'medium' ? intensity * 0.72 : intensity;
    if (scaled >= this.camera.shakeIntensity) {
      this.camera.shakeIntensity = scaled;
    }
    this.camera.shakeTimeLeft = Math.max(this.camera.shakeTimeLeft, durationSec);
  }

  public worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: wx - (this.camera.x + this.camera.shakeOffsetX) + this.viewportWidth / 2,
      y: wy - (this.camera.y + this.camera.shakeOffsetY) + this.viewportHeight / 2,
    };
  }

  public screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: sx - this.viewportWidth / 2 + this.camera.x,
      y: sy - this.viewportHeight / 2 + this.camera.y,
    };
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public destroy(): void {
    this.stop();
    this.net.disconnect();
    window.removeEventListener('resize', this.handleResize);
    this.input.destroy();
  }

  // ==========================================================================
  // CO-OP NETWORK EVENT HANDLERS
  // ==========================================================================

  private handleCoopMatchStarted(
    msg: Extract<ServerControlMessage, { type: 'MATCH_STARTED' }>
  ): void {
    this.sessionMode = 'coop';
    this.coopPauseOpen = false;
    this.coopPendingUpgrade = null;
    this.coopWorld = null;
    this.coopLastBossEnemyId = -1;
    this.coopCakeCue = { bosses: 0, level: 1, sugar: 0 };
    this.coopVisualTimeSec = 0;
    this.coopVfx.reset();
    this.floatingNumbers.length = 0;
    this.particles.length = 0;
    this.groundDecals.length = 0;
    this.heroAttackTimers.clear();
    this.bossAlertTimer = 0;

    this.camera.x = 0;
    this.camera.y = 0;
    this.camera.shakeIntensity = 0;
    this.camera.shakeTimeLeft = 0;
    this.camera.shakeOffsetX = 0;
    this.camera.shakeOffsetY = 0;

    const selfSlot = this.net.getSlotId();
    const myInfo = msg.roomState.players.find((p) => p.slotId === selfSlot);
    this.coopProgression = createInitialCoopProgression(myInfo?.heroId ?? 'mage');

    this.callbacks.onCoopUpgradeChoices?.(null);
    this.callbacks.onCoopPauseToggle?.(false);
    this.setState('playing');
  }

  private handleCoopReconnected(
    msg: Extract<ServerControlMessage, { type: 'RECONNECTED' }>
  ): void {
    if (msg.roomState.status === 'playing' && this.coopState !== 'playing') {
      this.sessionMode = 'coop';
      this.setState('playing');
    }
    if (typeof msg.activeFusions === 'number') {
      this.coopProgression.syncedActiveFusions = msg.activeFusions;
    }
    if (msg.personalUpgrade) {
      if (typeof msg.personalUpgrade.activeFusions === 'number') {
        this.coopProgression.syncedActiveFusions = msg.personalUpgrade.activeFusions;
      }
      this.coopPendingUpgrade = {
        batchId: msg.personalUpgrade.batchId,
        source: msg.personalUpgrade.source,
        choices: msg.personalUpgrade.choices,
        pendingQueueCount: msg.personalUpgrade.pendingQueueCount,
        rerollsLeft: msg.personalUpgrade.rerollsLeft ?? 0,
        pickInFlight: false,
      };
      this.callbacks.onCoopUpgradeChoices?.(this.coopPendingUpgrade);
    } else {
      this.coopPendingUpgrade = null;
      this.callbacks.onCoopUpgradeChoices?.(null);
    }
  }

  private handleCoopSnapshot(
    snap: WireSnapshot,
    prev: WireSnapshot | null
  ): void {
    const selfId = this.net.getSlotId() || snap.selfPlayerId;
    const currSelf = snap.players.find((p) => p.id === selfId);
    const prevSelf = prev?.players.find((p) => p.id === selfId);

    if (currSelf && prevSelf) {
      // Personal XP gain chime
      if (snap.selfXp > prev!.selfXp || currSelf.level > prevSelf.level) {
        this.audio.playXp(currSelf.level > prevSelf.level ? 3 : 1);
      }

      // Personal level-up burst
      if (currSelf.level > prevSelf.level) {
        this.audio.playLevelUp();
        this.spawnRingParticle(currSelf.x, currSelf.y, PALETTE.butter, 96, 0.42);
        this.spawnParticles(currSelf.x, currSelf.y, PALETTE.butter, 18, {
          speedMin: 70,
          speedMax: 190,
        });
        this.spawnFloatingText(
          currSelf.x,
          currSelf.y - 30,
          isRu() ? `УРОВЕНЬ ${currSelf.level}!` : `LEVEL ${currSelf.level}!`,
          PALETTE.butter,
          true
        );
      }

      // Local player damage feedback
      if (currSelf.hpPct < prevSelf.hpPct) {
        this.audio.playPlayerHit();
        this.addScreenShake(4.8, 0.16);
        this.net.triggerPlayerHitFlash(selfId, 0.16);
        this.spawnParticles(currSelf.x, currSelf.y, PALETTE.coral, 8, {
          speedMin: 50,
          speedMax: 140,
        });
      } else if (currSelf.hpPct >= prevSelf.hpPct + 8) {
        this.audio.playPickup();
        this.spawnParticles(currSelf.x, currSelf.y, PALETTE.mintLight, 8, {
          speedMin: 35,
          speedMax: 100,
        });
      }
    }

    // Detect newly spawned Boss for alert banner + siren SFX
    if (snap.boss && snap.boss.enemyId !== this.coopLastBossEnemyId) {
      this.coopLastBossEnemyId = snap.boss.enemyId;
      const bossDef = BOSSES[snap.boss.bossId];
      const bossEnemy = snap.enemies.find((e) => e.id === snap.boss!.enemyId);
      this.audio.playBossAlert();
      this.addScreenShake(5.5, 0.32);
      if (bossEnemy) {
        this.spawnRingParticle(bossEnemy.x, bossEnemy.y, bossDef.accentColor, 145, 0.55);
        this.spawnParticles(bossEnemy.x, bossEnemy.y, bossDef.accentColor, 26, {
          speedMin: 75,
          speedMax: 220,
          sizeMin: 4,
          sizeMax: 8,
        });
      }
      this.bossAlertTimer = 3.2;
      this.bossAlertTitle = trBossName(bossDef.id, bossDef.name).toUpperCase();
      this.bossAlertSubtitle = trBossTitle(bossDef.id, bossDef.title);
      this.bossAlertColor = bossDef.accentColor;
    } else if (!snap.boss) {
      this.coopLastBossEnemyId = -1;
    }
  }

  private handleCoopBinaryEvents(events: readonly BinaryCombatEvent[]): void {
    const players = this.coopWorld?.players ?? [];
    const enemies = this.coopWorld?.enemies ?? [];
    const selfPlayer = this.getCoopLocalPlayer();

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.type) {
        case 'AbilityFired': {
          const selfSlotId = this.coopWorld?.selfSlotId ?? this.net.getSlotId();
          if (ev.playerId > 0) {
            this.triggerHeroAttack(ev.playerId);
          }
          this.coopVfx.spawnFromAbilityFired(
            ev,
            players,
            enemies,
            ev.playerId === selfSlotId ? this.coopProgression.computedStats.areaMult : 1
          );
          if (
            ev.isDoubleCast &&
            (ev.playerId === selfSlotId || this.coopVfx.getTeammateEffectsMode() !== 'off')
          ) {
            this.spawnRingParticle(ev.x, ev.y, PALETTE.babyBlue, 38, 0.25);
          }
          if (
            this.graphicsQuality === 'high' &&
            (ev.abilityId === 'cataclysm' ||
              ev.abilityId === 'ground_slam' ||
              ev.abilityId === 'earth_spike' ||
              ev.abilityId === 'divine_judgment' ||
              ev.abilityId.includes('meteor'))
          ) {
            this.spawnGroundDecal(ev.x, ev.y, 'scorch', PALETTE.outline, 2.4, 4.8);
            this.addScreenShake(2.6, 0.14);
          }
          break;
        }

        case 'DamageNumber': {
          this.net.triggerEnemyHitFlash(ev.enemyId, 0.11);
          const selfSlotId = this.coopWorld?.selfSlotId ?? this.net.getSlotId();
          const isOwnHit =
            ev.playerId !== undefined && ev.playerId !== 0 && ev.playerId === selfSlotId;
          // Suppress floating damage numbers from teammates' hits to keep mobile FPS crisp
          if (isOwnHit) {
            this.telemetry.recordDamage('coop_unknown', ev.amount, ev.isCrit);
            this.spawnFloatingText(
              ev.x + (Math.random() - 0.5) * 14,
              ev.y - 16,
              ev.shattered ? `${formatBig(ev.amount)}!` : formatBig(ev.amount),
              damageNumberColor(ev.isCrit, ev.doubleDip ? 2 : ev.isCrit ? 1 : 0, ev.shattered),
              ev.isCrit || ev.shattered
            );
          }
          if (isOwnHit || this.coopVfx.getTeammateEffectsMode() !== 'off') {
            this.spawnHitBurst(
              ev.x,
              ev.y,
              ev.shattered ? PALETTE.babyBlueLight : PALETTE.cream,
              ev.isCrit || ev.shattered,
              isOwnHit
            );
          }
          if (!ev.silent) {
            // Only play hit SFX for impacts near our camera so far-off teammates stay clean
            const nearCam =
              !selfPlayer ||
              Math.hypot(ev.x - selfPlayer.x, ev.y - selfPlayer.y) <= 580;
            if (nearCam) {
              this.audio.playHit(ev.isCrit);
            }
          }
          break;
        }

        case 'EnemyKilled': {
          const accent = getEnemyAccentColor(ev.enemyType);
          if (ev.isBoss) {
            this.spawnRingParticle(ev.x, ev.y, accent, 165, 0.55);
            this.spawnRingParticle(ev.x, ev.y, PALETTE.butter, 115, 0.45);
            this.spawnDeathPuff(ev.x, ev.y, accent, 3);
            this.spawnParticles(ev.x, ev.y, accent, 24, {
              speedMin: 60,
              speedMax: 250,
              sizeMin: 5,
              sizeMax: 9,
              shape: 'spark',
            });
            this.spawnParticles(ev.x, ev.y, PALETTE.butter, 14, {
              speedMin: 50,
              speedMax: 190,
              sizeMin: 4,
              sizeMax: 7,
              shape: 'debris',
            });
            this.spawnGroundDecal(ev.x, ev.y, 'frosting', accent, 4.2, 6.5);
            this.spawnFloatingText(
              ev.x,
              ev.y - 44,
              isRu() ? 'БОСС ПОВЕРЖЕН!' : 'BOSS DEFEATED!',
              PALETTE.butter,
              true
            );
            this.addScreenShake(8.0, 0.4);
            this.audio.playPickup();
          } else {
            this.spawnDeathPuff(ev.x, ev.y, accent, 1);
            this.spawnParticles(ev.x, ev.y, accent, 7, {
              speedMin: 48,
              speedMax: 140,
              sizeMin: 4,
              sizeMax: 7,
              shape: 'debris',
            });
          }
          break;
        }

        case 'BossTelegraph': {
          this.coopVfx.recordBossTelegraphEvent(ev);
          if (
            this.graphicsQuality === 'high' &&
            (ev.attackId === 'mochi_leap_slam' || ev.attackId === 'macaron_mint_slam')
          ) {
            this.spawnGroundDecal(
              ev.x,
              ev.y,
              'frosting',
              ev.attackId === 'macaron_mint_slam' ? PALETTE.mint : PALETTE.rose,
              3.2,
              5.5
            );
            this.addScreenShake(3.2, 0.16);
          }
          break;
        }

        case 'BossHazard': {
          this.coopVfx.recordBossHazardEvent(ev);
          break;
        }

        case 'PlayerDowned': {
          this.audio.playPlayerHit();
          this.spawnRingParticle(ev.x, ev.y, PALETTE.lavenderLight, 76, 0.48);
          this.spawnParticles(ev.x, ev.y, PALETTE.lavender, 14, {
            speedMin: 45,
            speedMax: 135,
          });
          this.spawnFloatingText(ev.x, ev.y - 26, isRu() ? 'ПАЛ!' : 'DOWNED!', PALETTE.coral, true);
          break;
        }

        case 'VampOrb': {
          this.visualVampOrbs.push({
            targetKey: ev.playerId,
            x: ev.fromX,
            y: ev.fromY,
            age: 0,
          });
          break;
        }

        case 'PlayerRevived': {
          this.audio.playLevelUp();
          this.spawnRingParticle(ev.x, ev.y, PALETTE.mintLight, 96, 0.5);
          this.spawnParticles(ev.x, ev.y, PALETTE.mint, 16, {
            speedMin: 60,
            speedMax: 160,
          });
          this.spawnFloatingText(
            ev.x,
            ev.y - 30,
            ev.reason === 'boss_kill'
              ? isRu()
                ? 'ВОСКРЕШЕНИЕ БОССОМ!'
                : 'BOSS REVIVE!'
              : isRu()
              ? 'ВОСКРЕШЁН!'
              : 'REVIVED!',
            PALETTE.mint,
            true
          );
          break;
        }

        case 'ProjectileSpawned': {
          this.coopVfx.spawnReplicatedProjectile(ev);
          break;
        }

        case 'ProjectileMoved': {
          this.coopVfx.moveReplicatedProjectile(ev);
          break;
        }

        case 'ProjectileDespawned': {
          this.coopVfx.despawnReplicatedProjectile(ev);
          break;
        }
      }
    }
  }

  private handleCoopUpgradeChoices(
    msg: Extract<ServerControlMessage, { type: 'UpgradeChoices' }>
  ): void {
    const isNewBatch =
      !this.coopPendingUpgrade || this.coopPendingUpgrade.batchId !== msg.batchId;
    if (isNewBatch && msg.source === 'boss_chest') {
      this.audio.playSynergy();
      const lp = this.getCoopLocalPlayer();
      if (lp) {
        this.spawnRingParticle(lp.x, lp.y, PALETTE.butter, 125, 0.45);
        this.spawnFloatingText(lp.x, lp.y - 34, isRu() ? 'СУНДУК БОССА!' : 'BOSS CHEST!', PALETTE.butter, true);
      }
    }
    if (typeof msg.activeFusions === 'number') {
      this.coopProgression.syncedActiveFusions = msg.activeFusions;
    }
    this.coopPendingUpgrade = {
      batchId: msg.batchId,
      source: msg.source,
      choices: msg.choices,
      pendingQueueCount: msg.pendingQueueCount,
      rerollsLeft: msg.rerollsLeft ?? 0,
      pickInFlight: false,
    };
    this.callbacks.onCoopUpgradeChoices?.(this.coopPendingUpgrade);
  }

  private handleCoopUpgradeApplied(
    msg: Extract<ServerControlMessage, { type: 'UpgradeApplied' }>
  ): void {
    const selfSlot = this.net.getSlotId();
    if (msg.slotId !== selfSlot) {
      return;
    }

    const prog = this.coopProgression;
    const lp = this.getCoopLocalPlayer();

    if (typeof msg.activeFusions === 'number') {
      prog.syncedActiveFusions = msg.activeFusions;
    }

    if (msg.kind === 'ability' && msg.abilityId) {
      const ab = ABILITIES[msg.abilityId];
      const nextLv = msg.nextLevel ?? 1;
      const existing = prog.activeSlots.find(
        (s) => s.kind === 'ability' && s.id === msg.abilityId
      );
      if (existing) {
        existing.level = nextLv;
      } else {
        prog.activeSlots.push({
          kind: 'ability',
          id: msg.abilityId,
          level: nextLv,
          cooldownTimer: 0,
        });
      }
      if (nextLv === 5) {
        prog.globalPassives.push({
          id: ab.lv5Passive.id,
          sourceType: 'ability_lv5',
          sourceId: ab.id,
          sourceName: `${ab.name} Lv 5`,
          label: ab.lv5Passive.label,
          modifiers: ab.lv5Passive.modifiers,
        });
      } else if (nextLv === 10) {
        prog.globalPassives.push({
          id: ab.lv10Passive.id,
          sourceType: 'ability_lv10',
          sourceId: ab.id,
          sourceName: `${ab.name} Lv 10`,
          label: ab.lv10Passive.label,
          modifiers: ab.lv10Passive.modifiers,
        });
      }
    } else if (msg.kind === 'synergy' && msg.synergyId) {
      const syn = SYNERGIES[msg.synergyId];
      const branch = getEvolutionBranchDef(msg.branchId ?? msg.synergyId);
      for (const reqId of syn.requires) {
        prog.consumedAbilities.add(reqId);
      }
      prog.activeSlots = prog.activeSlots.filter(
        (s) => !(s.kind === 'ability' && syn.requires.includes(s.id as AbilityId))
      );
      prog.fusionSlots.push({
        kind: 'synergy',
        id: syn.id,
        branchId: branch.id,
        level: 1,
        cooldownTimer: 0,
      });
      prog.ownedSynergies.add(syn.id);
      prog.syncedActiveFusions = Math.max(prog.syncedActiveFusions, prog.ownedSynergies.size);
      prog.globalPassives.push({
        id: branch.bonusPassive.id,
        sourceType: 'synergy',
        sourceId: branch.id,
        sourceName: `${branch.name} (${branch.role})`,
        label: branch.bonusPassive.label,
        modifiers: branch.bonusPassive.modifiers,
      });
      this.audio.playSynergy();
      if (lp) {
        this.spawnRingParticle(lp.x, lp.y, branch.color, 130, 0.5);
        this.spawnParticles(lp.x, lp.y, branch.color, 24, { speedMin: 75, speedMax: 220 });
        this.spawnFloatingText(
          lp.x,
          lp.y - 34,
          `${trBranchName(branch.synergyId, branch.branch, branch.name).toUpperCase()}!`,
          branch.color,
          true
        );
      }
    } else if (msg.kind === 'artifact' && msg.artifactId) {
      const art = getArtifactDef(msg.artifactId as ArtifactId);
      if (!art.isFallback && !prog.ownedArtifacts.includes(art.id)) {
        prog.ownedArtifacts.push(art.id);
      }
      if (!art.isFallback) {
        prog.globalPassives.push({
          id: `${art.passive.id}_${prog.globalPassives.length}`,
          sourceType: 'artifact',
          sourceId: art.id,
          sourceName: art.name,
          label: art.passive.label,
          modifiers: art.passive.modifiers,
        });
      }
      this.audio.playSynergy();
      if (lp) {
        this.spawnRingParticle(lp.x, lp.y, art.color, 110, 0.45);
        this.spawnParticles(lp.x, lp.y, art.color, 20, { speedMin: 65, speedMax: 195 });
      }
    } else if (msg.kind === 'overcharge') {
      const slot = msg.synergyId
        ? prog.fusionSlots.find((s) => s.kind === 'synergy' && s.id === msg.synergyId)
        : prog.activeSlots.find((s) => s.kind === 'ability' && s.id === msg.abilityId);
      if (slot) {
        slot.overcharge = msg.nextLevel ?? (slot.overcharge ?? 0) + 1;
      }
      if (lp) {
        this.spawnRingParticle(lp.x, lp.y, PALETTE.lavender, 90, 0.35);
        this.spawnFloatingText(
          lp.x,
          lp.y - 34,
          `${isRu() ? 'ПЕРЕГРУЗКА' : 'OVERCHARGE'} ★${slot?.overcharge ?? 1}`,
          PALETTE.lavender,
          true
        );
      }
    } else if (msg.kind === 'mastery') {
      prog.masteryCount += 1;
      const card = ENDLESS_MASTERY_CARDS.find(
        (c) => c.title === msg.title || c.shortTitle === msg.shortTitle
      );
      if (card?.masteryModifiers) {
        prog.globalPassives.push({
          id: `mastery_${prog.masteryCount}`,
          sourceType: 'mastery',
          sourceId: card.masteryId ?? 'mastery',
          sourceName: card.title,
          label: card.shortTag,
          modifiers: card.masteryModifiers,
        });
      }
    }

    prog.computedStats = buildComputedStats({
      heroId: prog.heroId,
      activeSlots: prog.activeSlots,
      globalPassives: prog.globalPassives,
      ownedArtifacts: prog.ownedArtifacts,
      retributionBuffTimer: 0,
      level: lp?.level ?? 1,
      ownedSynergies: prog.ownedSynergies,
      goldenSpoons: this.coopWorld?.bossesDefeated ?? 0,
    });

    // Clear active strip immediately when no more queued batches remain
    if (msg.remainingQueueCount === 0) {
      this.coopPendingUpgrade = null;
      this.callbacks.onCoopUpgradeChoices?.(null);
    }
  }

  private handleCoopMatchEnd(
    victory: boolean,
    msg:
      | Extract<ServerControlMessage, { type: 'GameOver' }>
      | Extract<ServerControlMessage, { type: 'Victory' }>
  ): void {
    this.coopPendingUpgrade = null;
    this.coopPauseOpen = false;
    this.callbacks.onCoopUpgradeChoices?.(null);
    this.callbacks.onCoopPauseToggle?.(false);
    this.setState('gameover');
    this.callbacks.onCoopMatchEnd?.({
      victory,
      elapsedRunSec: msg.elapsedRunSec,
      kills: msg.kills,
      bossesDefeated: msg.bossesDefeated,
      players: msg.players,
    });
  }

  // ==========================================================================
  // SIMULATION EVENT CONSUMER (SOLO OFFLINE)
  // ==========================================================================

  private syncStateCallback(): void {
    const current = this.sim.getState();
    if (current !== this.lastReportedState) {
      this.lastReportedState = current;
      if (current !== 'playing') {
        this.input.reset();
      }
      this.callbacks.onStateChange?.(current);
    }
  }

  private processSimEvents(events: readonly SimEvent[]): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.type) {
        case 'AbilityFired': {
          this.triggerHeroAttack(ev.playerId);
          break;
        }

        case 'DamageDealt': {
          if (ev.playerId === DEFAULT_LOCAL_PLAYER_ID) {
            this.telemetry.recordDamage(ev.sourceId, ev.amount, ev.isCrit);
          }
          const critTier = ev.critTier ?? (ev.isCrit ? 1 : 0);
          this.spawnFloatingText(
            ev.x + (Math.random() - 0.5) * 14,
            ev.y - ev.radius - 4,
            ev.shattered
              ? `${formatBig(ev.amount)}!`
              : critTier >= 3
              ? `${formatBig(ev.amount)}!!`
              : formatBig(ev.amount),
            damageNumberColor(ev.isCrit, critTier, ev.shattered),
            ev.isCrit || ev.shattered
          );
          this.spawnHitBurst(ev.x, ev.y, ev.color, ev.isCrit || ev.shattered, true);
          if (!ev.silent) {
            this.audio.playHit(ev.isCrit);
          }
          break;
        }

        case 'EnemyKilled': {
          if (ev.isBoss) {
            this.spawnRingParticle(ev.x, ev.y, ev.accentColor, 165, 0.55);
            this.spawnRingParticle(ev.x, ev.y, PALETTE.butter, 115, 0.45);
            this.spawnDeathPuff(ev.x, ev.y, ev.accentColor, 3);
            this.spawnParticles(ev.x, ev.y, ev.accentColor, 24, {
              speedMin: 60,
              speedMax: 250,
              sizeMin: 5,
              sizeMax: 9,
              shape: 'spark',
            });
            this.spawnParticles(ev.x, ev.y, PALETTE.butter, 14, {
              speedMin: 50,
              speedMax: 190,
              sizeMin: 4,
              sizeMax: 7,
              shape: 'debris',
            });
            this.spawnGroundDecal(ev.x, ev.y, 'frosting', ev.accentColor, 4.2, 6.5);
            this.spawnFloatingText(
              ev.x,
              ev.y - ev.radius - 16,
              isRu() ? 'БОСС ПОВЕРЖЕН!' : 'BOSS DEFEATED!',
              PALETTE.butter,
              true
            );
            this.addScreenShake(8.0, 0.4);
            this.audio.playPickup();
          } else {
            this.spawnDeathPuff(ev.x, ev.y, ev.accentColor, 1);
            this.spawnParticles(ev.x, ev.y, ev.accentColor, 8, {
              speedMin: 50,
              speedMax: 145,
              sizeMin: 4,
              sizeMax: 7,
              shape: 'debris',
            });
          }
          break;
        }

        case 'PlayerDamaged': {
          this.telemetry.recordDamageTaken(ev.amount);
          this.audio.playPlayerHit();
          this.addScreenShake(5.5, 0.18);
          this.spawnFloatingText(ev.x, ev.y - 24, `-${ev.amount}`, PALETTE.coral, true);
          this.spawnParticles(ev.x, ev.y, PALETTE.coral, 10, {
            speedMin: 55,
            speedMax: 150,
          });
          break;
        }

        case 'PlayerHealed': {
          this.spawnFloatingText(ev.x, ev.y - 24, `+${ev.amount}`, PALETTE.mint, false);
          this.spawnParticles(ev.x, ev.y, PALETTE.mintLight, 6, {
            speedMin: 30,
            speedMax: 85,
          });
          break;
        }

        case 'PickupCollected': {
          if (ev.xpTier) {
            this.audio.playXp(ev.xpTier);
            this.spawnParticles(ev.x, ev.y, PALETTE.mintLight, 4, {
              speedMin: 25,
              speedMax: 75,
              sizeMin: 2,
              sizeMax: 4,
            });
          } else if (ev.kind === 'heart') {
            this.audio.playPickup();
            this.spawnParticles(ev.x, ev.y, PALETTE.rose, 12, {
              speedMin: 40,
              speedMax: 130,
            });
          } else if (ev.kind === 'magnet') {
            this.audio.playPickup();
            this.spawnRingParticle(ev.x, ev.y, PALETTE.periwinkle, 160, 0.45);
            this.spawnFloatingText(ev.x, ev.y - 28, isRu() ? 'МАГНИТ!' : 'MAGNET!', PALETTE.periwinkle, true);
          }
          break;
        }

        case 'LevelUpTriggered': {
          this.audio.playLevelUp();
          this.spawnRingParticle(ev.x, ev.y, PALETTE.butter, 96, 0.42);
          this.spawnParticles(ev.x, ev.y, PALETTE.butter, 18, {
            speedMin: 70,
            speedMax: 190,
          });
          this.spawnFloatingText(
            ev.x,
            ev.y - 30,
            isRu() ? `УРОВЕНЬ ${ev.newLevel}!` : `LEVEL ${ev.newLevel}!`,
            PALETTE.butter,
            true
          );
          if (ev.choices.length > 0 && this.callbacks.onLevelUp) {
            this.syncStateCallback();
            this.callbacks.onLevelUp(ev.choices);
          }
          break;
        }

        case 'SynergyEvolved': {
          this.audio.playSynergy();
          this.spawnRingParticle(ev.x, ev.y, ev.color, 130, 0.5);
          this.spawnParticles(ev.x, ev.y, ev.color, 26, {
            speedMin: 80,
            speedMax: 240,
          });
          const synLabel = ev.branchId
            ? (() => {
                const br = getEvolutionBranchDef(ev.branchId);
                return trBranchName(br.synergyId, br.branch, br.name);
              })()
            : trSynergyName(ev.synergyId, ev.name);
          this.spawnFloatingText(ev.x, ev.y - 34, `${synLabel.toUpperCase()}!`, ev.color, true);
          break;
        }

        case 'ArtifactGranted': {
          if (ev.fullHeal) {
            this.spawnFloatingText(ev.x, ev.y - 26, isRu() ? 'ПОЛНОЕ ЛЕЧЕНИЕ!' : 'FULL HEAL!', PALETTE.mint, true);
          }
          this.audio.playSynergy();
          this.spawnRingParticle(ev.x, ev.y, ev.color, 110, 0.45);
          this.spawnParticles(ev.x, ev.y, ev.color, 22, {
            speedMin: 70,
            speedMax: 210,
          });
          break;
        }

        case 'BossSpawned': {
          this.audio.playBossAlert();
          this.addScreenShake(5.5, 0.32);
          this.spawnRingParticle(ev.x, ev.y, ev.boss.accentColor, 145, 0.55);
          this.spawnParticles(ev.x, ev.y, ev.boss.accentColor, 26, {
            speedMin: 75,
            speedMax: 220,
            sizeMin: 4,
            sizeMax: 8,
          });

          this.bossAlertTimer = 3.2;
          this.bossAlertTitle = trBossName(ev.boss.bossId, ev.boss.name).toUpperCase();
          this.bossAlertSubtitle = trBossTitle(ev.boss.bossId, ev.boss.title);
          this.bossAlertColor = ev.boss.accentColor;

          this.callbacks.onBossSpawned?.(ev.boss);
          break;
        }

        case 'BossDefeated': {
          this.callbacks.onBossDefeated?.(ev.boss);
          break;
        }

        case 'BossTelegraph':
        case 'ChestSpawned':
          break;

        case 'BossChestOpened': {
          this.spawnRingParticle(ev.x, ev.y, PALETTE.butter, 130, 0.5);
          this.spawnParticles(ev.x, ev.y, PALETTE.butter, 22, {
            speedMin: 60,
            speedMax: 200,
          });
          this.spawnFloatingText(ev.x, ev.y - 36, isRu() ? 'СУНДУК БОССА!' : 'BOSS CHEST!', PALETTE.butter, true);

          if (this.callbacks.onBossChestCollected) {
            this.audio.playSynergy();
            this.syncStateCallback();
            this.callbacks.onBossChestCollected(ev.choices);
          } else if (ev.choices.length > 0) {
            this.grantArtifact(ev.choices[0].id);
          }
          break;
        }

        case 'VfxBurst': {
          this.spawnParticles(ev.x, ev.y, ev.color, ev.count, ev.opts);
          break;
        }

        case 'VfxRing': {
          this.spawnRingParticle(ev.x, ev.y, ev.color, ev.maxRadius, ev.duration);
          if (this.graphicsQuality === 'high' && ev.maxRadius >= 65) {
            const isWarm =
              ev.color === PALETTE.coral ||
              ev.color === PALETTE.peach ||
              ev.color === PALETTE.butter;
            this.spawnGroundDecal(
              ev.x,
              ev.y,
              isWarm ? 'scorch' : 'frosting',
              ev.color,
              Math.max(2, Math.min(4, ev.maxRadius / 38)),
              5.0
            );
            this.addScreenShake(2.8, 0.14);
          }
          break;
        }

        case 'VfxText': {
          this.spawnFloatingText(ev.x, ev.y, trFloatingText(ev.text), ev.color, ev.isCrit);
          break;
        }

        case 'ScreenShake': {
          this.addScreenShake(ev.intensity, ev.durationSec);
          break;
        }

        case 'PlayerDowned': {
          this.spawnRingParticle(ev.x, ev.y, PALETTE.lavenderLight, 72, 0.45);
          this.spawnFloatingText(ev.x, ev.y - 26, isRu() ? 'ПАЛ!' : 'DOWNED!', PALETTE.lavender, true);
          break;
        }

        case 'VampOrb': {
          this.visualVampOrbs.push({
            targetKey: ev.playerId,
            x: ev.fromX,
            y: ev.fromY,
            age: 0,
          });
          break;
        }

        case 'PlayerRevived': {
          this.audio.playLevelUp();
          this.spawnRingParticle(ev.x, ev.y, PALETTE.mintLight, 96, 0.5);
          this.spawnParticles(ev.x, ev.y, PALETTE.mint, 16, {
            speedMin: 60,
            speedMax: 160,
          });
          this.spawnFloatingText(ev.x, ev.y - 30, isRu() ? 'ВОСКРЕШЁН!' : 'REVIVED!', PALETTE.mint, true);
          break;
        }

        case 'EnemyTaunted':
        case 'UpgradeChoicesQueued':
        case 'UpgradePicked':
          break;

        case 'GameOverTriggered': {
          const { newBests } = recordRunResult(this.player.heroId, {
            timeSec: ev.snapshot.elapsedRunSec,
            level: ev.snapshot.level,
            kills: ev.snapshot.kills,
            bosses: ev.snapshot.bossesDefeated,
          });
          const summary: RunStatsSnapshot = {
            ...ev.snapshot,
            newBests,
          };
          this.syncStateCallback();
          this.callbacks.onGameOver?.(summary);
          break;
        }
      }
    }
  }

  // ==========================================================================
  // CLIENT VFX HELPERS (PARTICLES & FLOATING NUMBERS)
  // ==========================================================================

  public spawnParticles(
    x: number,
    y: number,
    color: string,
    count: number,
    opts: Omit<ParticleBurstOptions, 'shape'> & { shape?: Particle['shape'] } = {}
  ): void {
    const speedMin = opts.speedMin ?? 45;
    const speedMax = opts.speedMax ?? 145;
    const sizeMin = opts.sizeMin ?? 3;
    const sizeMax = opts.sizeMax ?? 6;
    const lifeMin = opts.lifeMin ?? 0.22;
    const lifeMax = opts.lifeMax ?? 0.48;
    const shape = opts.shape ?? 'square';
    const gravity = opts.gravity ?? 0;
    const cap = GRAPHICS_PARTICLE_CAP[this.graphicsQuality];
    const scaledCount =
      count <= 0 ? 0 : Math.max(1, Math.round(count * GRAPHICS_PARTICLE_DENSITY[this.graphicsQuality]));

    for (let i = 0; i < scaledCount; i++) {
      if (this.particles.length >= cap) {
        this.particles.shift();
      }
      const angle = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const life = lifeMin + Math.random() * (lifeMax - lifeMin);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        color,
        shape,
        gravity,
        life,
        maxLife: life,
      });
    }
  }

  public spawnRingParticle(
    x: number,
    y: number,
    color: string,
    maxRadius: number,
    duration = 0.3
  ): void {
    if (this.particles.length >= GRAPHICS_PARTICLE_CAP[this.graphicsQuality]) {
      this.particles.shift();
    }
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 6,
      maxRadius,
      color,
      shape: 'ring',
      gravity: 0,
      life: duration,
      maxLife: duration,
    });
  }

  public spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    isCrit = false
  ): void {
    if (this.floatingNumbers.length >= MAX_FLOATING_NUMBERS) {
      this.floatingNumbers.shift();
    }
    const maxLife = isCrit ? 0.78 : 0.62;
    this.floatingNumbers.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 26,
      vy: isCrit ? -66 : -48,
      text,
      color,
      isCrit,
      life: maxLife,
      maxLife,
    });
  }

  // ==========================================================================
  // CORE LOOP & UPDATE SUBSYSTEMS
  // ==========================================================================

  private readonly handleResize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewportWidth = window.innerWidth;
    this.viewportHeight = window.innerHeight;
    this.canvas.width = Math.floor(this.viewportWidth * dpr);
    this.canvas.height = Math.floor(this.viewportHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    this.sim.setArenaViewport(this.viewportWidth, this.viewportHeight);
  };

  private readonly loop = (now: number): void => {
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0), MAX_DT);

    const state = this.getState();
    if (this.sessionMode === 'coop') {
      if (state === 'playing') {
        this.updateCoop(dt, now);
      } else if (state === 'menu') {
        this.camera.x += dt * 16;
        this.camera.y += dt * 8;
      }
      this.renderCoop();
    } else {
      if (state === 'playing') {
        this.updateSolo(dt);
      } else if (state === 'menu') {
        this.camera.x += dt * 16;
        this.camera.y += dt * 8;
      }
      this.renderSolo();
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private buildLocalPlayerInput(): PlayerInput {
    const move = this.input.getMoveVector();
    const aimMode = this.input.getAimMode();
    const hasAimTarget = aimMode === 'mouse' && this.input.hasMousePosition();
    let aimTargetX: number | undefined;
    let aimTargetY: number | undefined;
    if (hasAimTarget) {
      const mouseWorld = this.input.getMouseWorld(
        this.camera.x,
        this.camera.y,
        this.viewportWidth,
        this.viewportHeight
      );
      aimTargetX = mouseWorld.x;
      aimTargetY = mouseWorld.y;
    }

    return {
      moveX: move.x,
      moveY: move.y,
      aimMode,
      hasAimTarget,
      aimTargetX,
      aimTargetY,
    };
  }

  private triggerHeroAttack(playerId: string | number): void {
    this.heroAttackTimers.set(playerId, 0.2);
  }

  private updateHeroAttackTimers(dt: number): void {
    for (const [id, remaining] of this.heroAttackTimers) {
      const next = remaining - dt;
      if (next <= 0) {
        this.heroAttackTimers.delete(id);
      } else {
        this.heroAttackTimers.set(id, next);
      }
    }
  }

  private spawnHitBurst(
    x: number,
    y: number,
    color: string,
    isCrit: boolean,
    isOwnHit: boolean
  ): void {
    if (this.graphicsQuality === 'low') {
      if (isOwnHit && isCrit) {
        this.spawnParticles(x, y, color, 2, {
          speedMin: 35,
          speedMax: 90,
          sizeMin: 4,
          sizeMax: 6,
          shape: 'spark',
        });
      }
      return;
    }

    if (this.graphicsQuality === 'medium') {
      this.spawnParticles(x, y, color, isOwnHit ? (isCrit ? 5 : 3) : 2, {
        speedMin: 35,
        speedMax: 115,
        sizeMin: 4,
        sizeMax: 6,
        shape: isCrit ? 'spark' : 'debris',
      });
      return;
    }

    // High: burst pixel sparks + debris on hit and crit
    this.spawnParticles(x, y, isCrit ? PALETTE.butter : color, isOwnHit ? (isCrit ? 7 : 4) : 2, {
      speedMin: 45,
      speedMax: isCrit ? 165 : 120,
      sizeMin: 5,
      sizeMax: isCrit ? 9 : 7,
      shape: 'spark',
    });
    this.spawnParticles(x, y, color, isOwnHit ? (isCrit ? 5 : 3) : 1, {
      speedMin: 35,
      speedMax: 135,
      sizeMin: 4,
      sizeMax: 7,
      gravity: 160,
      shape: 'debris',
    });
  }

  private spawnDeathPuff(x: number, y: number, color: string, count: number): void {
    if (this.graphicsQuality === 'low') return;
    const cap = GRAPHICS_PARTICLE_CAP[this.graphicsQuality];
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= cap) {
        this.particles.shift();
      }
      const ox = count > 1 ? (Math.random() - 0.5) * 28 : 0;
      const oy = count > 1 ? (Math.random() - 0.5) * 28 : 0;
      const life = 0.28 + Math.random() * 0.12;
      this.particles.push({
        x: x + ox,
        y: y + oy,
        vx: (Math.random() - 0.5) * 22,
        vy: -12 - Math.random() * 14,
        size: count > 1 ? 24 : 18,
        color,
        shape: 'puff',
        gravity: 0,
        life,
        maxLife: life,
      });
    }
  }

  private spawnGroundDecal(
    x: number,
    y: number,
    kind: 'scorch' | 'frosting',
    color: string,
    scale = 2.4,
    duration = 5.0
  ): void {
    if (this.graphicsQuality !== 'high') return;
    if (this.groundDecals.length >= MAX_GROUND_DECALS) {
      this.groundDecals.shift();
    }
    this.groundDecals.push({
      x,
      y,
      kind,
      color,
      scale,
      rotation: Math.floor(Math.random() * 4) * (Math.PI * 0.5),
      life: duration,
      maxLife: duration,
    });
  }

  private updateGroundDecals(dt: number): void {
    for (let i = this.groundDecals.length - 1; i >= 0; i--) {
      const d = this.groundDecals[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.groundDecals.splice(i, 1);
      }
    }
  }

  private emitProjectileTrails(
    dt: number,
    projectiles: ReadonlyArray<{ x: number; y: number; color: string }>
  ): void {
    if (this.graphicsQuality === 'low' || projectiles.length === 0) return;
    const interval = this.graphicsQuality === 'high' ? 0.038 : 0.075;
    this.trailEmitAccum += dt;
    if (this.trailEmitAccum < interval) return;
    this.trailEmitAccum = 0;

    const cap = GRAPHICS_PARTICLE_CAP[this.graphicsQuality];
    const maxPerStep = this.graphicsQuality === 'high' ? 18 : 8;
    const stride = Math.max(1, Math.ceil(projectiles.length / maxPerStep));
    const life = this.graphicsQuality === 'high' ? 0.22 : 0.14;

    for (let i = 0; i < projectiles.length; i += stride) {
      const p = projectiles[i];
      if (this.particles.length >= cap) {
        this.particles.shift();
      }
      this.particles.push({
        x: p.x + (Math.random() - 0.5) * 4,
        y: p.y + (Math.random() - 0.5) * 4,
        vx: 0,
        vy: 0,
        size: this.graphicsQuality === 'high' ? 12 : 9,
        color: p.color,
        shape: 'trail',
        gravity: 0,
        life,
        maxLife: life,
      });
    }
  }

  private updateSolo(dt: number): void {
    if (this.bossAlertTimer > 0) {
      this.bossAlertTimer = Math.max(0, this.bossAlertTimer - dt);
    }

    this.localInputMap.set(DEFAULT_LOCAL_PLAYER_ID, this.buildLocalPlayerInput());
    const events = this.sim.step(dt, this.localInputMap);
    this.processSimEvents(events);
    this.syncStateCallback();

    if (this.graphicsQuality !== 'low') {
      for (const runner of this.sim.abilityRunners.values()) {
        this.emitProjectileTrails(dt, runner.getRenderState().projectiles);
      }
    }

    this.updateHeroAttackTimers(dt);
    this.updateGroundDecals(dt);
    this.updateParticles(dt);
    this.updateFloatingNumbers(dt);
    this.updateCameraToward(this.player.x, this.player.y, dt);
    if (this.sim.getState() === 'playing') this.tickTelemetry();
  }

  // --------------------------------------------------------------------------
  // Run telemetry (CSV balance export)
  // --------------------------------------------------------------------------

  private buildTelemetrySnapshot(): TelemetrySnapshot {
    const view = this.getCakeStackView();
    const hp = this.getLocalHp();
    const coop = this.sessionMode === 'coop';
    const world = this.coopWorld;
    return {
      elapsedSec: this.getElapsedRunSec(),
      level: this.getLocalLevel(),
      kills: this.getKills(),
      aliveEnemies: coop ? world?.enemies.length ?? 0 : this.sim.enemies.length,
      hp: hp.hp,
      maxHp: hp.maxHp,
      sugar: view.sugar,
      sweetnessMult: view.sweetnessMult,
      cakeTierMult: view.cakeTierMult,
      fusions: view.fusionTiers,
      goldenSpoons: view.goldenSpoons,
      streakBonus: view.streakBonus,
      critChance: view.critChance,
      critMultiplier: view.critMultiplier,
      bossesDefeated: this.getBossesDefeated(),
      bossAlive: coop ? !!world?.boss : this.sim.enemies.some((e) => e.isBoss),
    };
  }

  private buildTelemetryMeta(): TelemetryMeta {
    const coop = this.sessionMode === 'coop';
    return {
      mode: coop ? 'coop' : 'solo',
      heroId: this.getLocalHeroId(),
      players: coop ? Math.max(1, this.coopWorld?.players.length ?? 1) : 1,
      build: '',
    };
  }

  private tickTelemetry(): void {
    if (this.sessionMode === 'coop') {
      const hp = this.getLocalHp();
      this.telemetry.trackHp(hp.hp, hp.downed);
    }
    this.telemetry.tick(this.buildTelemetrySnapshot(), this.buildTelemetryMeta());
  }

  public hasRunTelemetry(): boolean {
    return this.telemetry.hasData();
  }

  /** Downloads the current run's telemetry as CSV (pause menu / run-end screens). */
  public downloadRunTelemetryCsv(): boolean {
    if (!this.telemetry.hasData()) return false;
    downloadCsv(this.telemetry.buildFilename(), this.telemetry.buildCsv(this.buildTelemetrySnapshot()));
    return true;
  }

  private updateCoop(dt: number, nowMs: number): void {
    this.coopVisualTimeSec += dt;
    if (this.bossAlertTimer > 0) {
      this.bossAlertTimer = Math.max(0, this.bossAlertTimer - dt);
    }

    const move = this.input.getMoveVector();
    const aimMode = this.input.getAimMode();
    const manualAim = aimMode === 'mouse' && this.input.hasMousePosition();
    const selfPlayerPrev = this.getCoopLocalPlayer();

    let aimAngle = this.coopLastAimAngle;
    if (manualAim && selfPlayerPrev) {
      const mouseWorld = this.input.getMouseWorld(
        this.camera.x,
        this.camera.y,
        this.viewportWidth,
        this.viewportHeight
      );
      aimAngle = Math.atan2(mouseWorld.y - selfPlayerPrev.y, mouseWorld.x - selfPlayerPrev.x);
      this.coopLastAimAngle = aimAngle;
    } else if (move.x !== 0 || move.y !== 0) {
      aimAngle = Math.atan2(move.y, move.x);
      this.coopLastAimAngle = aimAngle;
    }

    // Stream binary input at 20-30 Hz (or immediately on change)
    this.net.sendInput(move.x, move.y, aimAngle, manualAim, nowMs);

    // Sample 60 FPS interpolated world with gentle local prediction/reconciliation
    const moveSpeed = this.coopProgression.computedStats.moveSpeed;
    this.coopWorld = this.net.sampleInterpolatedWorld(nowMs, dt, move.x, move.y, moveSpeed);
    if (this.coopWorld && this.coopState === 'playing') this.tickTelemetry();

    if (this.coopWorld) {
      const bossEnemy = this.coopWorld.boss
        ? this.coopWorld.enemies.find((e) => e.id === this.coopWorld!.boss!.enemyId)
        : undefined;
      this.coopVfx.syncBossState(this.coopWorld.boss, bossEnemy, dt);
      this.coopVfx.update(dt, this.coopWorld.players, this.coopWorld.enemies);
      this.emitProjectileTrails(dt, this.coopVfx.getActiveProjectiles());

      const selfPlayer = this.getCoopLocalPlayer();
      if (selfPlayer) {
        this.updateCameraToward(selfPlayer.x, selfPlayer.y, dt);
        this.syncCoopCakeStackCues(selfPlayer.x, selfPlayer.y, selfPlayer.level, selfPlayer.sugar);
      }
    }

    this.updateHeroAttackTimers(dt);
    this.updateGroundDecals(dt);
    this.updateParticles(dt);
    this.updateFloatingNumbers(dt);
  }

  /**
   * Co-op Cake Stack feedback: the server does not replicate VfxText, so derive
   * Golden Spoon (boss kill) and Sugar Cube (Sugar gained beyond level-ups) cues locally.
   */
  private syncCoopCakeStackCues(x: number, y: number, level: number, sugar: number): void {
    if (!this.coopWorld) return;
    const cue = this.coopCakeCue;
    const bosses = this.coopWorld.bossesDefeated;
    if (bosses > cue.bosses) {
      this.spawnFloatingText(
        x,
        y - 46,
        `${isRu() ? 'ЗОЛОТАЯ ЛОЖКА' : 'GOLDEN SPOON'} ${formatMult(getGoldenSpoonMult(bosses))}`,
        PALETTE.butter,
        true
      );
      this.spawnRingParticle(x, y, PALETTE.butter, 120, 0.45);
    }
    const levelSugar = Math.max(0, level - cue.level);
    const cubeSugar = sugar - cue.sugar - levelSugar;
    if (cue.sugar > 0 && cubeSugar > 0) {
      this.spawnFloatingText(
        x,
        y - 30,
        `+${cubeSugar} ${isRu() ? 'САХАРА' : 'SUGAR'}`,
        PALETTE.butterLight,
        false
      );
    }
    cue.bosses = bosses;
    cue.level = level;
    cue.sugar = sugar;
  }

  private updateParticles(dt: number): void {
    // Zip Mochi Brawler Berry Heal Orbs toward their owner
    for (let i = this.visualVampOrbs.length - 1; i >= 0; i--) {
      const orb = this.visualVampOrbs[i];
      orb.age += dt;
      let tx: number | null = null;
      let ty: number | null = null;
      if (this.isCoopMode() && this.coopWorld) {
        const p = this.coopWorld.players.find((pl) => pl.id === orb.targetKey);
        if (p) {
          tx = p.x;
          ty = p.y;
        }
      } else if (typeof orb.targetKey === 'string') {
        const p = this.sim.players.get(orb.targetKey);
        if (p) {
          tx = p.x;
          ty = p.y;
        }
      }
      if (tx === null || ty === null || orb.age >= 1.1) {
        this.visualVampOrbs.splice(i, 1);
        continue;
      }
      const dx = tx - orb.x;
      const dy = ty - orb.y;
      const dist = Math.hypot(dx, dy);
      const speed = 520 + orb.age * 380;
      if (dist <= 22) {
        this.spawnParticles(tx, ty, PALETTE.rose, 4, { speedMin: 25, speedMax: 75 });
        this.visualVampOrbs.splice(i, 1);
      } else {
        const stepDist = Math.min(dist, speed * dt);
        orb.x += (dx / dist) * stepDist;
        orb.y += (dy / dist) * stepDist;
      }
    }

    const drag = Math.exp(-4.5 * dt);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (pt.shape === 'ring' && pt.maxRadius !== undefined) {
        const progress = 1 - pt.life / pt.maxLife;
        pt.size = pt.maxRadius * (1 - (1 - progress) * (1 - progress));
      } else {
        pt.vy += pt.gravity * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= drag;
        pt.vy *= drag;
      }
    }
  }

  private updateFloatingNumbers(dt: number): void {
    for (let i = this.floatingNumbers.length - 1; i >= 0; i--) {
      const fn = this.floatingNumbers[i];
      fn.life -= dt;
      if (fn.life <= 0) {
        this.floatingNumbers.splice(i, 1);
        continue;
      }
      fn.x += fn.vx * dt;
      fn.y += fn.vy * dt;
      fn.vy *= Math.exp(-2.8 * dt);
    }
  }

  private updateCameraToward(targetX: number, targetY: number, dt: number): void {
    const cam = this.camera;
    const alpha = 1 - Math.exp(-cam.smoothness * dt);
    cam.x += (targetX - cam.x) * alpha;
    cam.y += (targetY - cam.y) * alpha;

    if (cam.shakeTimeLeft > 0) {
      cam.shakeTimeLeft = Math.max(0, cam.shakeTimeLeft - dt);
      const decay = cam.shakeTimeLeft > 0 ? cam.shakeIntensity : 0;
      cam.shakeOffsetX = (Math.random() * 2 - 1) * decay;
      cam.shakeOffsetY = (Math.random() * 2 - 1) * decay;
      if (cam.shakeTimeLeft === 0) {
        cam.shakeIntensity = 0;
        cam.shakeOffsetX = 0;
        cam.shakeOffsetY = 0;
      }
    }
  }

  // ==========================================================================
  // SOLO OFFLINE RENDERING PIPELINE (EXPLICIT 6-LAYER Z-ORDER)
  // ==========================================================================

  private renderSolo(): void {
    const ctx = this.ctx;
    const width = this.viewportWidth;
    const height = this.viewportHeight;
    const camX = this.camera.x + this.camera.shakeOffsetX;
    const camY = this.camera.y + this.camera.shakeOffsetY;
    const toScreen = (wx: number, wy: number) => this.worldToScreen(wx, wy);

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = PALETTE.groundBase;
    ctx.fillRect(0, 0, width, height);

    // Layer 1: Ground / arena floor, High-tier scorch/frosting decals & XP crystals / pickups
    this.renderGround(ctx, camX, camY, width, height);

    const state = this.sim.getState();
    if (state === 'menu') {
      return;
    }
    this.renderGroundDecals(ctx);
    this.renderPickups(ctx);

    // Layer 2: Player ground zones / auras (Healing Mist, pools, novas, trails, strike ground marks)
    for (const runner of this.sim.abilityRunners.values()) {
      this.abilityRenderer.renderPlayerGroundZones(
        runner.getRenderState(),
        ctx,
        toScreen,
        this.sprites
      );
    }

    // Layer 3: All player projectiles, beams, and player hit particles
    for (const p of this.sim.players.values()) {
      const runner = this.sim.abilityRunners.get(p.id);
      if (!runner) continue;
      this.abilityRenderer.renderPlayerProjectilesAndBeams(
        runner.getRenderState(),
        ctx,
        p.x,
        p.y,
        toScreen,
        this.sprites
      );
    }
    this.renderParticles(ctx);

    // Layer 4: Regular enemies, companion turrets/totems, players, and orbitals
    this.renderEnemies(ctx, 'regular');
    for (const runner of this.sim.abilityRunners.values()) {
      this.abilityRenderer.renderCompanions(runner.getRenderState(), ctx, toScreen, this.sprites);
    }
    for (const p of this.sim.players.values()) {
      if (p.alive) {
        this.renderPlayer(ctx, p);
      }
    }
    for (const p of this.sim.players.values()) {
      const runner = this.sim.abilityRunners.get(p.id);
      if (!runner) continue;
      this.abilityRenderer.renderOrbitals(
        runner.getRenderState(),
        ctx,
        p.x,
        p.y,
        toScreen,
        this.sprites
      );
    }

    // Layer 5: Bosses, boss warning telegraphs/AoE rings, boss beams, and ALL enemy/boss projectiles
    this.bossRenderer.renderGroundTelegraphs(
      ctx,
      this.sim.enemies,
      (id) => this.sim.bossAI.getRuntime(id),
      toScreen
    );
    this.renderEnemies(ctx, 'boss');
    this.bossRenderer.renderForegroundEffects(
      ctx,
      this.sim.enemies,
      (id) => this.sim.bossAI.getRuntime(id),
      toScreen
    );
    this.renderEnemyProjectiles(ctx);

    // Layer 6: Health bars, floating damage numbers, and HUD overlays
    this.renderShinobiSoftSpots(ctx);
    this.renderSoloHealthBars(ctx);
    for (const runner of this.sim.abilityRunners.values()) {
      this.abilityRenderer.renderCompanionBars(runner.getRenderState(), ctx, toScreen);
    }
    this.renderFloatingNumbers(ctx);
    this.renderOffscreenIndicators(ctx, width, height);
    if (this.bossAlertTimer > 0) {
      this.renderBossAlertBanner(ctx, width);
    }

    if (
      state === 'playing' &&
      this.input.getAimMode() === 'mouse' &&
      this.input.hasMousePosition()
    ) {
      this.renderMouseReticle(ctx);
    }

    if (state === 'playing') {
      this.input.renderJoystick(ctx);
    }
  }

  // ==========================================================================
  // ONLINE CO-OP RENDERING PIPELINE (EXPLICIT 6-LAYER Z-ORDER)
  // ==========================================================================

  private renderCoop(): void {
    const ctx = this.ctx;
    const width = this.viewportWidth;
    const height = this.viewportHeight;
    const camX = this.camera.x + this.camera.shakeOffsetX;
    const camY = this.camera.y + this.camera.shakeOffsetY;
    const toScreen = (wx: number, wy: number) => this.worldToScreen(wx, wy);

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = PALETTE.groundBase;
    ctx.fillRect(0, 0, width, height);

    // Layer 1: Ground / arena floor, High-tier scorch/frosting decals & XP crystals / pickups
    this.renderGround(ctx, camX, camY, width, height);

    if (this.coopState === 'menu' || !this.coopWorld) {
      return;
    }
    this.renderGroundDecals(ctx);

    const world = this.coopWorld;
    const selfSlotId = world.selfSlotId;

    // Prepare single-boss shim for BossRenderer
    this.coopBossShimList.length = 0;
    if (world.boss) {
      const bossEnemy = world.enemies.find((e) => e.id === world.boss!.enemyId);
      if (bossEnemy) {
        const def = BOSSES[world.boss.bossId];
        this.coopBossShimList.push({
          id: bossEnemy.id,
          archetypeId: 'slime',
          bossId: world.boss.bossId,
          isBoss: true,
          isElite: false,
          x: bossEnemy.x,
          y: bossEnemy.y,
          vx: 0,
          vy: 0,
          kbVx: 0,
          kbVy: 0,
          radius: def.radius,
          hp: world.boss.hpPct,
          maxHp: 100,
          speed: def.speed,
          damage: def.contactDamage,
          xpValue: 0,
          knockbackResist: 1,
          facingLeft: (bossEnemy.flags & WireEnemyFlag.FACING_LEFT) !== 0,
          walkTime: bossEnemy.walkTime,
          hitFlashTimer: bossEnemy.hitFlashTimer,
          slowTimer: 0,
          slowFactor: 1,
          chilled: (bossEnemy.flags & WireEnemyFlag.CHILLED) !== 0,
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
          stateFlags: 0,
          rangedCooldown: 0,
          alive: true,
        });
      }
    }

    this.renderCoopPickups(ctx, world);

    // Layer 2: Player ground zones / auras (Healing Mist, pools, novas, trails, strike ground marks)
    this.coopVfx.renderPlayerGroundZones(ctx, selfSlotId, toScreen);

    // Layer 3: All player projectiles, beams, and player hit particles
    this.coopVfx.renderPlayerProjectilesAndBeams(
      ctx,
      selfSlotId,
      world.players,
      toScreen,
      this.sprites
    );
    this.renderParticles(ctx);

    // Layer 4: Regular enemies, companion turrets/totems, players, and orbitals
    this.renderCoopEnemies(ctx, world, 'regular');
    this.coopVfx.renderCompanions(ctx, selfSlotId, toScreen);
    this.renderCoopPlayers(ctx, world);
    this.coopVfx.renderOrbitals(ctx, selfSlotId, world.players, toScreen, this.sprites);

    // Layer 5: Bosses, boss warning telegraphs/AoE rings/hazards, and ALL enemy/boss projectiles
    this.coopVfx.renderBossHazards(ctx, toScreen);
    if (this.coopBossShimList.length > 0) {
      this.bossRenderer.renderGroundTelegraphs(
        ctx,
        this.coopBossShimList,
        (id) => this.coopVfx.getBossRuntime(id),
        toScreen
      );
    }
    this.renderCoopEnemies(ctx, world, 'boss');
    if (this.coopBossShimList.length > 0) {
      this.bossRenderer.renderForegroundEffects(
        ctx,
        this.coopBossShimList,
        (id) => this.coopVfx.getBossRuntime(id),
        toScreen
      );
    }
    this.coopVfx.renderEnemyProjectiles(ctx, toScreen, this.sprites);

    // Layer 6: Health bars, revive rings, floating damage numbers, and HUD overlays
    this.renderCoopHealthBarsAndReviveRings(ctx, world);
    this.coopVfx.renderCompanionBars(ctx, selfSlotId, toScreen);
    this.renderFloatingNumbers(ctx);
    this.renderCoopOffscreenIndicators(ctx, world, width, height);

    if (this.bossAlertTimer > 0) {
      this.renderBossAlertBanner(ctx, width);
    }

    if (
      this.coopState === 'playing' &&
      this.input.getAimMode() === 'mouse' &&
      this.input.hasMousePosition()
    ) {
      this.renderMouseReticle(ctx);
    }

    if (this.coopState === 'playing') {
      this.input.renderJoystick(ctx);
    }
  }

  private renderCoopPickups(
    ctx: CanvasRenderingContext2D,
    world: InterpolatedWorldState
  ): void {
    const pad = 44;
    const pickups = world.pickups;
    const vfx = this.sprites.vfx;

    for (let i = 0; i < pickups.length; i++) {
      const item = pickups[i];
      const screen = this.worldToScreen(item.x, item.y);
      if (
        screen.x < -pad ||
        screen.x > this.viewportWidth + pad ||
        screen.y < -pad ||
        screen.y > this.viewportHeight + pad
      ) {
        continue;
      }

      const bob = Math.sin(item.age * 5.2 + i) * 2.5;
      const scale = item.kind === 'chest' ? 2.6 : item.kind === 'xp_large' ? 2.0 : 1.75;

      if (item.kind === 'chest' || item.kind === 'heart' || item.kind === 'magnet') {
        const pulse = 0.5 + 0.5 * Math.sin(item.age * 6.0);
        const glowColor =
          item.kind === 'chest'
            ? PALETTE.butter
            : item.kind === 'heart'
            ? PALETTE.rose
            : PALETTE.periwinkle;
        const glowR = item.kind === 'chest' ? 24 + pulse * 6 : 14 + pulse * 3;
        drawTintedPixelRing(
          ctx,
          vfx.pickupGlow,
          screen.x,
          screen.y + 2,
          glowR,
          glowColor,
          item.kind === 'chest' ? 0.36 + pulse * 0.18 : 0.28 + pulse * 0.14,
          item.age * 1.4
        );
        if (item.kind === 'chest') {
          drawTintedPixelRing(ctx, vfx.zoneRingSolid, screen.x, screen.y + 2, glowR + 2, PALETTE.cream, 0.78);
        }
      }

      drawPixelShadow(
        ctx,
        item.kind === 'chest' ? 'medium' : 'small',
        screen.x,
        screen.y + 10,
        item.kind === 'chest' ? 2.2 : 1.4,
        0.7
      );

      drawPixelSprite(
        ctx,
        this.sprites.pickups[item.kind],
        screen.x,
        screen.y + bob,
        scale,
        false,
        false
      );
    }
  }

  private renderCoopEnemies(
    ctx: CanvasRenderingContext2D,
    world: InterpolatedWorldState,
    filter: 'regular' | 'boss'
  ): void {
    const pad = 120;
    const enemies = world.enemies;
    const bossState: WireBossState | null = world.boss;
    const vfx = this.sprites.vfx;
    const allowFlash = this.graphicsQuality !== 'low';

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const isBoss = isBossWireType(e.type);
      if (filter === 'regular' && isBoss) continue;
      if (filter === 'boss' && !isBoss) continue;

      const screen = this.worldToScreen(e.x, e.y);
      if (
        screen.x < -pad ||
        screen.x > this.viewportWidth + pad ||
        screen.y < -pad ||
        screen.y > this.viewportHeight + pad
      ) {
        continue;
      }

      const isElite = (e.flags & WireEnemyFlag.ELITE) !== 0;
      const isChilled = (e.flags & WireEnemyFlag.CHILLED) !== 0;
      const isTaunted = (e.flags & WireEnemyFlag.TAUNTED) !== 0;
      const facingLeft = (e.flags & WireEnemyFlag.FACING_LEFT) !== 0;

      const radius = isBoss
        ? BOSSES[e.type as BossId].radius
        : ENEMIES[e.type as EnemySpriteId].radius;
      const walkFrame = (Math.floor(e.walkTime * 6) % 2) as 0 | 1;
      const bob = walkFrame === 1 ? -1.5 : 0;
      const scale = isBoss
        ? 3
        : e.type === 'jellybean'
        ? 1.9
        : e.type === 'minislime'
        ? 2.2
        : PIXEL_SCALE;

      const bossRt = isBoss ? this.coopVfx.getBossRuntime(e.id) : undefined;
      const bossAttacking =
        isBoss && bossRt !== undefined && (bossRt.state === 'telegraph' || bossRt.state === 'execute');
      const sprite = isBoss
        ? this.sprites.bosses[e.type as BossId][bossAttacking ? 2 : walkFrame]
        : getEnemyVariantSprite(this.sprites, e.type as EnemySpriteId, e.id, walkFrame);

      const jumpHeight = bossRt ? bossRt.jumpHeight : 0;
      const shadowScale = Math.max(0.45, 1 - jumpHeight / 220);

      // Pixel-art ground shadow
      drawPixelShadow(
        ctx,
        isBoss ? 'boss' : e.type === 'minislime' || e.type === 'jellybean' ? 'small' : 'medium',
        screen.x,
        screen.y + radius + 4,
        (radius * 0.13) * shadowScale,
        0.75 * shadowScale
      );

      // Boss enraged pulsing pixel aura
      if (isBoss && bossState && bossState.enemyId === e.id && bossState.enraged) {
        const pulse = 0.5 + 0.5 * Math.sin(this.coopVisualTimeSec * 8);
        drawTintedPixelRing(
          ctx,
          vfx.novaRing,
          screen.x,
          screen.y - jumpHeight,
          radius + 10 + pulse * 4,
          BOSSES[e.type as BossId].accentColor,
          0.32 + pulse * 0.18,
          this.coopVisualTimeSec * 1.6
        );
      }

      drawPixelSprite(
        ctx,
        sprite,
        screen.x,
        screen.y + bob - jumpHeight,
        scale,
        facingLeft,
        allowFlash && e.hitFlashTimer > 0
      );

      if (isElite && !isBoss) {
        drawTintedPixelRing(ctx, vfx.statusElite, screen.x, screen.y, radius + 4, PALETTE.butter, 0.72);
      }

      // Chilled enemy pastel pixel ice crystal overlay
      if (isChilled) {
        ctx.save();
        ctx.globalAlpha = 0.62;
        drawPixelSprite(
          ctx,
          vfx.statusFrost,
          screen.x,
          screen.y - jumpHeight,
          Math.max(1.6, (radius * 2) / 14)
        );
        ctx.restore();
      }

      if (isTaunted && !isBoss) {
        drawPixelSprite(ctx, vfx.statusTaunt, screen.x, screen.y - radius - 10, 1.25);
      }
    }
  }

  private renderCoopPlayers(
    ctx: CanvasRenderingContext2D,
    world: InterpolatedWorldState
  ): void {
    const vfx = this.sprites.vfx;
    const allowFlash = this.graphicsQuality !== 'low';
    // Draw teammates first, local player on top so local hero is always crystal clear
    const sorted = [...world.players].sort((a, b) => (a.isLocal ? 1 : 0) - (b.isLocal ? 1 : 0));

    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i];
      const screen = this.worldToScreen(p.x, p.y);
      const isDowned = (p.stateFlags & WirePlayerFlag.DOWNED) !== 0;
      const isInvuln = (p.stateFlags & WirePlayerFlag.INVULN) !== 0;
      const isDisconnected = (p.stateFlags & WirePlayerFlag.DISCONNECTED) !== 0;
      const facingLeft = (p.stateFlags & WirePlayerFlag.FACING_LEFT) !== 0;

      if (isDowned) {
        this.renderDownedGhostBody(ctx, p, screen.x, screen.y, facingLeft);
        continue;
      }

      const isAttacking = (this.heroAttackTimers.get(p.id) ?? 0) > 0;
      const walkStep = Math.floor(p.walkTime * 8) % 2;
      const heroFrame = isAttacking ? 3 : p.isMoving ? (walkStep === 0 ? 1 : 2) : 0;
      const hopping = (p.heroFlags & WireHeroFlag.HOPPING) !== 0;
      const shadowed = (p.heroFlags & WireHeroFlag.SHADOW) !== 0;
      const bobOffset = (p.isMoving && walkStep === 1 ? -1 : 0) + (hopping ? -4 : 0);
      const classColor = CLASSES[p.classId].accentColor;
      if (p.classId === 'shinobi') {
        this.renderShinobiUnderlay(
          ctx,
          screen.x,
          screen.y,
          (p.heroFlags & WireHeroFlag.FLICK_READY) !== 0,
          (p.heroFlags & WireHeroFlag.HIDDEN_BLADE) !== 0,
          this.coopVisualTimeSec
        );
      }

      // Pixel-art ground shadow
      drawPixelShadow(ctx, 'medium', screen.x, screen.y + HERO_SHADOW_Y, 2.2 * HERO_SIZE, 0.85);

      // Subtle class-colored pixel ring beneath teammates (and crisp ring under self)
      drawTintedPixelRing(
        ctx,
        vfx.zoneRingSolid,
        screen.x,
        screen.y + HERO_RING_Y,
        Math.round(16 * HERO_SIZE),
        p.isLocal ? PALETTE.cream : classColor,
        p.isLocal ? 0.55 : 0.42
      );

      // 32x32 Hero sprite (with invulnerability shimmer/flicker or disconnected fade)
      ctx.save();
      if (isDisconnected) {
        ctx.globalAlpha = 0.55;
      } else if (shadowed) {
        ctx.globalAlpha = 0.18;
      } else if (isInvuln) {
        ctx.globalAlpha = 0.58 + 0.36 * Math.sin(this.coopVisualTimeSec * 22);
      }
      drawPixelSprite(
        ctx,
        this.sprites.heroes[p.classId][heroFrame],
        screen.x,
        screen.y + bobOffset,
        HERO_SCALE,
        facingLeft,
        allowFlash && p.hitFlashTimer > 0
      );
      ctx.restore();

      // Clear translucent pastel pixel shield ring while invulnerable
      if (isInvuln && !isDisconnected) {
        this.renderPlayerInvulnShield(ctx, screen.x, screen.y, this.coopVisualTimeSec);
      }
      if (p.classId === 'shinobi' && p.isLocal) {
        this.renderShinobiComboLabel(ctx, screen.x, screen.y, p.combo);
      }
    }
  }

  /**
   * Layer 4: Renders a downed teammate's ethereal Pastel Ghost sprite & pixel halo.
   * The revive standing zone, progress ring, and label render on Layer 6 so they
   * are never obscured by enemies or projectiles.
   */
  private renderDownedGhostBody(
    ctx: CanvasRenderingContext2D,
    p: InterpolatedPlayer,
    sx: number,
    sy: number,
    facingLeft: boolean
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.coopVisualTimeSec * 5.2);
    const ghostBob = Math.sin(this.coopVisualTimeSec * 3.8) * 4;

    drawTintedPixelRing(
      ctx,
      this.sprites.vfx.ghostHalo,
      sx,
      sy + ghostBob,
      24,
      PALETTE.lavenderLight,
      0.35 + pulse * 0.15
    );

    ctx.save();
    ctx.globalAlpha = 0.62;
    drawPixelSprite(
      ctx,
      this.sprites.heroes[p.classId][0],
      sx,
      sy + ghostBob,
      HERO_SCALE,
      facingLeft,
      true
    );
    ctx.restore();
  }

  /**
   * Layer 6: Renders all Co-op health bars (enemies, bosses, players), teammate name tags,
   * upgrading badges, and downed player revive rings & labels strictly on top of combat.
   */
  private renderCoopHealthBarsAndReviveRings(
    ctx: CanvasRenderingContext2D,
    world: InterpolatedWorldState
  ): void {
    const pad = 120;
    const vfx = this.sprites.vfx;

    // 1. Enemy & Boss HP bars
    const enemies = world.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const screen = this.worldToScreen(e.x, e.y);
      if (
        screen.x < -pad ||
        screen.x > this.viewportWidth + pad ||
        screen.y < -pad ||
        screen.y > this.viewportHeight + pad
      ) {
        continue;
      }

      const isBoss = isBossWireType(e.type);
      const radius = isBoss
        ? BOSSES[e.type as BossId].radius
        : ENEMIES[e.type as EnemySpriteId].radius;

      if (isBoss) {
        const bossDef = BOSSES[e.type as BossId];
        const bw = 78;
        const bh = 7;
        const bx = Math.round(screen.x - bw / 2);
        const by = Math.round(screen.y + radius + 12);
        const ratio = Math.max(0, Math.min(1, e.hpPct / 100));
        ctx.fillStyle = PALETTE.outline;
        ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
        ctx.fillStyle = PALETTE.creamDark;
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = bossDef.accentColor;
        ctx.fillRect(bx, by, Math.round(bw * ratio), bh);
      } else if (e.hpPct < 100) {
        const bw = 26;
        const bh = 4;
        const bx = Math.round(screen.x - bw / 2);
        const by = Math.round(screen.y - radius - 12);
        const ratio = Math.max(0, Math.min(1, e.hpPct / 100));
        ctx.fillStyle = PALETTE.outline;
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        ctx.fillStyle = PALETTE.creamDark;
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = PALETTE.coral;
        ctx.fillRect(bx, by, Math.round(bw * ratio), bh);
      }
    }

    // 2. Squad Player HP bars, name tags, upgrading badges & downed revive rings
    const sorted = [...world.players].sort((a, b) => (a.isLocal ? 1 : 0) - (b.isLocal ? 1 : 0));
    const pulse = 0.5 + 0.5 * Math.sin(this.coopVisualTimeSec * 5.2);

    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i];
      const screen = this.worldToScreen(p.x, p.y);
      const isDowned = (p.stateFlags & WirePlayerFlag.DOWNED) !== 0;
      const isUpgrading = (p.stateFlags & WirePlayerFlag.UPGRADING) !== 0;
      const isBeingRevived = (p.stateFlags & WirePlayerFlag.BEING_REVIVED) !== 0;
      const isDisconnected = (p.stateFlags & WirePlayerFlag.DISCONNECTED) !== 0;

      if (isDowned) {
        const progress = Math.max(0, Math.min(1, p.revivePct / 100));
        const sx = screen.x;
        const sy = screen.y;
        const localHeroDef = CLASSES[this.getLocalHeroId()];
        const displayReviveRadius =
          REVIVE_CIRCLE_RADIUS * (localHeroDef.baseStats.reviveRadiusMult ?? 1);

        // Pixel revive standing zone circle (wider for Alchemist Support role)
        drawTintedPixelRing(
          ctx,
          vfx.zoneFill,
          sx,
          sy,
          displayReviveRadius,
          isBeingRevived ? PALETTE.mint : PALETTE.coral,
          isBeingRevived ? 0.24 + pulse * 0.1 : 0.14 + pulse * 0.08
        );
        drawTintedPixelRing(
          ctx,
          vfx.zoneRingDashed,
          sx,
          sy,
          displayReviveRadius,
          isBeingRevived ? PALETTE.mintDark : PALETTE.coral,
          0.88,
          this.coopVisualTimeSec * 0.6
        );

        // Pixel revive halo framing the Pastel Ghost + crisp pixel progress bar
        drawTintedPixelRing(
          ctx,
          vfx.novaRing,
          sx,
          sy,
          32,
          isBeingRevived ? PALETTE.mint : PALETTE.cream,
          0.75
        );
        if (progress > 0.005) {
          const bw = 48;
          const bh = 6;
          const bx = Math.round(sx - bw / 2);
          const by = Math.round(sy + 30);
          ctx.fillStyle = PALETTE.outline;
          ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
          ctx.fillStyle = PALETTE.creamDark;
          ctx.fillRect(bx, by, bw, bh);
          ctx.fillStyle = PALETTE.mint;
          ctx.fillRect(bx, by, Math.round(bw * progress), bh);
        }

        // Label above ghost
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.font = 'bold 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const ru = isRu();
        const label =
          progress > 0
            ? `${ru ? 'ВОСКРЕШЕНИЕ' : 'REVIVING'} ${p.revivePct}%`
            : p.isLocal
            ? ru
              ? 'ПАЛ — ЖДИТЕ ВОСКРЕШЕНИЯ'
              : 'DOWNED — WAIT FOR REVIVE'
            : `${ru ? 'ПОДНЯТЬ' : 'REVIVE'} ${p.name}`;
        ctx.lineWidth = 3;
        ctx.strokeStyle = PALETTE.outline;
        ctx.strokeText(label, Math.round(sx), Math.round(sy - 42));
        ctx.fillStyle = isBeingRevived ? PALETTE.mint : PALETTE.cream;
        ctx.fillText(label, Math.round(sx), Math.round(sy - 42));
        ctx.restore();
        continue;
      }

      const classColor = CLASSES[p.classId].accentColor;

      // Name tag above teammates
      if (!p.isLocal) {
        ctx.save();
        ctx.font = 'bold 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tag = isDisconnected ? `${p.name} (DC)` : p.name;
        ctx.lineWidth = 3;
        ctx.strokeStyle = PALETTE.outline;
        ctx.strokeText(tag, Math.round(screen.x), Math.round(screen.y - 34));
        ctx.fillStyle = classColor;
        ctx.fillText(tag, Math.round(screen.x), Math.round(screen.y - 34));
        ctx.restore();
      }

      // Floating scroll/up-arrow pixel icon above teammates currently picking an upgrade
      if (!p.isLocal && isUpgrading) {
        this.renderUpgradingBadge(ctx, screen.x, screen.y - 52);
      }

      // HP bar below hero
      const barW = p.isLocal ? 40 : 34;
      const barH = p.isLocal ? 6 : 5;
      const bx = Math.round(screen.x - barW / 2);
      const by = Math.round(screen.y + 30);
      const hpRatio = Math.max(0, Math.min(1, p.hpPct / 100));

      ctx.fillStyle = PALETTE.outline;
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      ctx.fillStyle = PALETTE.creamDark;
      ctx.fillRect(bx, by, barW, barH);
      ctx.fillStyle = hpRatio > 0.35 ? PALETTE.mintDark : PALETTE.coral;
      ctx.fillRect(bx, by, Math.round(barW * hpRatio), barH);
    }
  }

  /**
   * Draws a subtle floating 16x16 pixel scroll + up-arrow icon above a teammate
   * whose `upgrading` flag is active so allies know to cover them.
   */
  private renderUpgradingBadge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number
  ): void {
    const bob = Math.sin(this.coopVisualTimeSec * 5.5) * 3;
    drawPixelSprite(ctx, this.sprites.vfx.upgradeScroll, x, y + bob, 1.5);
  }

  /**
   * Edge-of-screen pixel directional arrows for Co-op:
   * - Living teammates (class-colored)
   * - Downed teammates (pulsing coral/white arrow + revive cross sprite)
   * - Active Bosses
   * - Unopened Boss Chests
   */
  private renderCoopOffscreenIndicators(
    ctx: CanvasRenderingContext2D,
    world: InterpolatedWorldState,
    width: number,
    height: number
  ): void {
    const margin = 30;
    const pulse = 0.5 + 0.5 * Math.sin(this.coopVisualTimeSec * 8);
    const vfx = this.sprites.vfx;

    const drawArrow = (
      wx: number,
      wy: number,
      fillColor: string,
      label: string,
      isRevive = false
    ): void => {
      const screen = this.worldToScreen(wx, wy);
      if (
        screen.x >= margin &&
        screen.x <= width - margin &&
        screen.y >= margin &&
        screen.y <= height - margin
      ) {
        return;
      }

      const cx = width * 0.5;
      const cy = height * 0.5;
      const angle = Math.atan2(screen.y - cy, screen.x - cx);
      const halfW = cx - margin;
      const halfH = cy - margin;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const tX = Math.abs(cos) > 0.001 ? halfW / Math.abs(cos) : Number.POSITIVE_INFINITY;
      const tY = Math.abs(sin) > 0.001 ? halfH / Math.abs(sin) : Number.POSITIVE_INFINITY;
      const t = Math.min(tX, tY);
      const px = cx + cos * t;
      const py = cy + sin * t;

      // Pulsing pixel halo for downed teammate revive arrows
      if (isRevive) {
        drawTintedPixelRing(ctx, vfx.zoneFill, px, py, 15 + pulse * 4, PALETTE.coral, 0.35 + pulse * 0.35);
      }

      const arrowColor = isRevive && pulse > 0.55 ? PALETTE.white : fillColor;
      drawRotatedPixelSprite(ctx, getTintedSprite(vfx.pointerArrow, arrowColor), px, py, angle, 1.6);

      if (isRevive) {
        const ix = px - cos * 18;
        const iy = py - sin * 18;
        drawPixelSprite(ctx, vfx.reviveCross, ix, iy, 1.25);
      }

      ctx.save();
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = PALETTE.outline;
      ctx.lineWidth = 3;
      const ly = py < 52 ? py + 18 : py - 17;
      ctx.strokeText(label, Math.round(px), Math.round(ly));
      ctx.fillStyle = isRevive ? PALETTE.coralLight : PALETTE.cream;
      ctx.fillText(label, Math.round(px), Math.round(ly));
      ctx.restore();
    };

    const ru = isRu();
    // 1. Living & Downed Teammates
    for (let i = 0; i < world.players.length; i++) {
      const p = world.players[i];
      if (p.isLocal) continue;
      const isDowned = (p.stateFlags & WirePlayerFlag.DOWNED) !== 0;
      if (isDowned) {
        drawArrow(p.x, p.y, PALETTE.coral, `${ru ? 'ПОДНЯТЬ' : 'REVIVE'} ${p.name.slice(0, 8)}`, true);
      } else {
        drawArrow(p.x, p.y, CLASSES[p.classId].accentColor, p.name.slice(0, 8), false);
      }
    }

    // 2. Active Bosses
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      if (isBossWireType(e.type)) {
        drawArrow(e.x, e.y, BOSSES[e.type].accentColor, ru ? 'БОСС' : 'BOSS', false);
      }
    }

    // 3. Unopened Boss Chests
    for (let i = 0; i < world.pickups.length; i++) {
      const item = world.pickups[i];
      if (item.kind === 'chest') {
        drawArrow(item.x, item.y, PALETTE.butter, ru ? 'СУНДУК' : 'CHEST', false);
      }
    }
  }

  // ==========================================================================
  // SHARED RENDERING PRIMITIVES
  // ==========================================================================

  private renderGround(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    width: number,
    height: number
  ): void {
    const startTx = Math.floor((camX - width / 2) / TILE_PX) - 1;
    const endTx = Math.ceil((camX + width / 2) / TILE_PX) + 1;
    const startTy = Math.floor((camY - height / 2) / TILE_PX) - 1;
    const endTy = Math.ceil((camY + height / 2) / TILE_PX) + 1;

    for (let ty = startTy; ty <= endTy; ty++) {
      for (let tx = startTx; tx <= endTx; tx++) {
        const sx = Math.round(tx * TILE_PX - camX + width / 2);
        const sy = Math.round(ty * TILE_PX - camY + height / 2);
        ctx.drawImage(this.sprites.ground.tile, sx, sy, TILE_PX, TILE_PX);

        const h = tileHash(tx, ty);
        if (h < 18) {
          const decor = this.sprites.ground[DECOR_KEYS[h % DECOR_KEYS.length]];
          ctx.drawImage(decor, sx, sy, TILE_PX, TILE_PX);
        }
      }
    }
  }

  /**
   * Layer 1 (High tier): Renders lingering 16x16 pixel scorch & frosting decals on heavy impacts.
   */
  private renderGroundDecals(ctx: CanvasRenderingContext2D): void {
    if (this.groundDecals.length === 0) return;
    const vfx = this.sprites.vfx;
    const pad = 96;

    for (let i = 0; i < this.groundDecals.length; i++) {
      const d = this.groundDecals[i];
      const screen = this.worldToScreen(d.x, d.y);
      if (
        screen.x < -pad ||
        screen.x > this.viewportWidth + pad ||
        screen.y < -pad ||
        screen.y > this.viewportHeight + pad
      ) {
        continue;
      }
      const alpha = Math.min(0.68, (d.life / d.maxLife) * 0.9);
      const sprite =
        d.kind === 'scorch'
          ? vfx.decalScorch
          : getTintedSprite(vfx.decalFrosting, d.color);
      ctx.save();
      ctx.globalAlpha = alpha;
      drawRotatedPixelSprite(ctx, sprite, screen.x, screen.y, d.rotation, d.scale);
      ctx.restore();
    }
  }

  private renderPickups(ctx: CanvasRenderingContext2D): void {
    const pad = 44;
    const pickups = this.sim.pickups;
    const vfx = this.sprites.vfx;

    for (let i = 0; i < pickups.length; i++) {
      const item = pickups[i];
      const screen = this.worldToScreen(item.x, item.y);
      if (
        screen.x < -pad ||
        screen.x > this.viewportWidth + pad ||
        screen.y < -pad ||
        screen.y > this.viewportHeight + pad
      ) {
        continue;
      }

      const bob = Math.sin(item.age * 5.2 + i) * 2.5;
      const scale = item.kind === 'chest' ? 2.6 : item.kind === 'xp_large' ? 2.0 : 1.75;

      if (item.kind === 'chest' || item.kind === 'heart' || item.kind === 'magnet') {
        const pulse = 0.5 + 0.5 * Math.sin(item.age * 6.0);
        const glowColor =
          item.kind === 'chest'
            ? PALETTE.butter
            : item.kind === 'heart'
            ? PALETTE.rose
            : PALETTE.periwinkle;
        const glowR = item.kind === 'chest' ? 24 + pulse * 6 : 14 + pulse * 3;
        drawTintedPixelRing(
          ctx,
          vfx.pickupGlow,
          screen.x,
          screen.y + 2,
          glowR,
          glowColor,
          item.kind === 'chest' ? 0.36 + pulse * 0.18 : 0.28 + pulse * 0.14,
          item.age * 1.4
        );
        if (item.kind === 'chest') {
          drawTintedPixelRing(ctx, vfx.zoneRingSolid, screen.x, screen.y + 2, glowR + 2, PALETTE.cream, 0.78);
        }
      }

      drawPixelShadow(
        ctx,
        item.kind === 'chest' ? 'medium' : 'small',
        screen.x,
        screen.y + 10,
        item.kind === 'chest' ? 2.2 : 1.4,
        0.7
      );

      drawPixelSprite(
        ctx,
        this.sprites.pickups[item.kind],
        screen.x,
        screen.y + bob,
        scale,
        false,
        false
      );
    }
  }

  private renderEnemies(
    ctx: CanvasRenderingContext2D,
    filter: 'regular' | 'boss'
  ): void {
    const pad = 120;
    const enemies = this.sim.enemies;
    const elapsedRunSec = this.sim.getElapsedRunSec();
    const vfx = this.sprites.vfx;
    const allowFlash = this.graphicsQuality !== 'low';

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive) continue;
      if (filter === 'regular' && e.isBoss) continue;
      if (filter === 'boss' && !e.isBoss) continue;

      const screen = this.worldToScreen(e.x, e.y);
      if (
        screen.x < -pad ||
        screen.x > this.viewportWidth + pad ||
        screen.y < -pad ||
        screen.y > this.viewportHeight + pad
      ) {
        continue;
      }

      const walkFrame = (Math.floor(e.walkTime * 6) % 2) as 0 | 1;
      const bob = walkFrame === 1 ? -1.5 : 0;
      const scale = e.isBoss
        ? 3
        : e.archetypeId === 'jellybean'
        ? 1.9
        : e.archetypeId === 'minislime'
        ? 2.2
        : PIXEL_SCALE;

      const bossRt = e.isBoss ? this.sim.bossAI.getRuntime(e.id) : undefined;
      const bossAttacking =
        e.isBoss && bossRt !== undefined && (bossRt.state === 'telegraph' || bossRt.state === 'execute');
      const sprite =
        e.isBoss && e.bossId
          ? this.sprites.bosses[e.bossId][bossAttacking ? 2 : walkFrame]
          : getEnemyVariantSprite(this.sprites, e.archetypeId, e.id, walkFrame);

      const bossVis = e.isBoss ? this.sim.bossAI.getVisualState(e.id) : null;
      const jumpHeight = bossVis ? bossVis.jumpHeight : 0;
      const shadowScale = Math.max(0.45, 1 - jumpHeight / 220);

      // Pixel-art ground shadow
      drawPixelShadow(
        ctx,
        e.isBoss ? 'boss' : e.archetypeId === 'minislime' || e.archetypeId === 'jellybean' ? 'small' : 'medium',
        screen.x,
        screen.y + e.radius + 4,
        (e.radius * 0.13) * shadowScale,
        0.75 * shadowScale
      );

      if (bossVis && bossVis.enraged) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsedRunSec * 8);
        drawTintedPixelRing(
          ctx,
          vfx.novaRing,
          screen.x,
          screen.y - jumpHeight,
          e.radius + 10 + pulse * 4,
          bossVis.accentColor,
          0.32 + pulse * 0.18,
          elapsedRunSec * 1.6
        );
      }

      if (!e.isBoss && e.aiState === 'windup') {
        drawTintedPixelRing(
          ctx,
          vfx.statusWindup,
          screen.x,
          screen.y,
          e.radius + 5,
          e.archetypeId === 'wisp' ? PALETTE.lavenderLight : PALETTE.peachLight,
          0.75
        );
      }

      const flash = allowFlash && e.hitFlashTimer > 0;
      if (bossVis && (bossVis.scaleX !== 1 || bossVis.scaleY !== 1)) {
        ctx.save();
        ctx.translate(Math.round(screen.x), Math.round(screen.y + bob - jumpHeight));
        ctx.scale(bossVis.scaleX, bossVis.scaleY);
        drawPixelSprite(ctx, sprite, 0, 0, scale, e.facingLeft, flash);
        ctx.restore();
      } else {
        drawPixelSprite(
          ctx,
          sprite,
          screen.x,
          screen.y + bob - jumpHeight,
          scale,
          e.facingLeft,
          flash
        );
      }

      if (e.isElite && !e.isBoss) {
        drawTintedPixelRing(ctx, vfx.statusElite, screen.x, screen.y, e.radius + 4, PALETTE.butter, 0.72);
      }

      if (e.freezeTimer > 0) {
        ctx.save();
        ctx.globalAlpha = 0.82;
        drawPixelSprite(ctx, vfx.statusFrost, screen.x, screen.y, Math.max(1.75, (e.radius * 2) / 14));
        ctx.restore();
      } else if (e.chilled || e.slowTimer > 0) {
        ctx.save();
        ctx.globalAlpha = 0.55;
        drawPixelSprite(ctx, vfx.statusFrost, screen.x, screen.y, Math.max(1.6, (e.radius * 2) / 14));
        ctx.restore();
      } else if (e.stunTimer > 0) {
        drawPixelSprite(ctx, vfx.statusStun, screen.x, screen.y - e.radius - 6, 1.4);
      }

      if (e.tauntTimer > 0 && !e.isBoss) {
        drawPixelSprite(ctx, vfx.statusTaunt, screen.x, screen.y - e.radius - 10, 1.25);
      }
    }
  }

  /**
   * Layer 6: Renders Solo Offline enemy, boss, and player health bars strictly on top of combat.
   */
  private renderSoloHealthBars(ctx: CanvasRenderingContext2D): void {
    const pad = 120;
    const enemies = this.sim.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive) continue;
      const screen = this.worldToScreen(e.x, e.y);
      if (
        screen.x < -pad ||
        screen.x > this.viewportWidth + pad ||
        screen.y < -pad ||
        screen.y > this.viewportHeight + pad
      ) {
        continue;
      }

      if (e.isBoss && e.bossId) {
        const bossDef = BOSSES[e.bossId];
        const bw = 78;
        const bh = 7;
        const bx = Math.round(screen.x - bw / 2);
        const by = Math.round(screen.y + e.radius + 12);
        const ratio = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));

        ctx.fillStyle = PALETTE.outline;
        ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
        ctx.fillStyle = PALETTE.creamDark;
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = bossDef.accentColor;
        ctx.fillRect(bx, by, Math.round(bw * ratio), bh);
      } else if (!e.isBoss && e.hp < e.maxHp) {
        const bw = 26;
        const bh = 4;
        const bx = Math.round(screen.x - bw / 2);
        const by = Math.round(screen.y - e.radius - 12);
        const ratio = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));
        ctx.fillStyle = PALETTE.outline;
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        ctx.fillStyle = PALETTE.creamDark;
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = PALETTE.coral;
        ctx.fillRect(bx, by, Math.round(bw * ratio), bh);
      }
    }

    for (const p of this.sim.players.values()) {
      if (!p.alive) continue;
      const screen = this.worldToScreen(p.x, p.y);
      const barW = 40;
      const barH = 6;
      const bx = Math.round(screen.x - barW / 2);
      const by = Math.round(screen.y + 30);
      const hpRatio = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));

      ctx.fillStyle = PALETTE.outline;
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      ctx.fillStyle = PALETTE.creamDark;
      ctx.fillRect(bx, by, barW, barH);
      ctx.fillStyle = hpRatio > 0.35 ? PALETTE.mintDark : PALETTE.coral;
      ctx.fillRect(bx, by, Math.round(barW * hpRatio), barH);
    }
  }

  private renderEnemyProjectiles(ctx: CanvasRenderingContext2D): void {
    const pad = 28;
    const projectiles = this.sim.enemyProjectiles;
    const vfx = this.sprites.vfx;

    for (let i = 0; i < projectiles.length; i++) {
      const proj = projectiles[i];
      const screen = this.worldToScreen(proj.x, proj.y);
      if (
        screen.x < -pad ||
        screen.x > this.viewportWidth + pad ||
        screen.y < -pad ||
        screen.y > this.viewportHeight + pad
      ) {
        continue;
      }

      drawTintedPixelRing(ctx, vfx.zoneFill, screen.x, screen.y, proj.radius + 4, proj.color, 0.42);

      const scale = Math.max(1.6, (proj.radius / 7) * 1.9);
      drawPixelSprite(
        ctx,
        this.sprites.projectiles.enemy_orb,
        screen.x,
        screen.y,
        scale,
        false,
        false
      );
    }
  }

  private renderOffscreenIndicators(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number
  ): void {
    const margin = 28;
    const vfx = this.sprites.vfx;

    const drawPointer = (wx: number, wy: number, color: string, label: string): void => {
      const screen = this.worldToScreen(wx, wy);
      if (
        screen.x >= margin &&
        screen.x <= width - margin &&
        screen.y >= margin &&
        screen.y <= height - margin
      ) {
        return;
      }

      const cx = width * 0.5;
      const cy = height * 0.5;
      const angle = Math.atan2(screen.y - cy, screen.x - cx);
      const halfW = cx - margin;
      const halfH = cy - margin;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const tX = Math.abs(cos) > 0.001 ? halfW / Math.abs(cos) : Number.POSITIVE_INFINITY;
      const tY = Math.abs(sin) > 0.001 ? halfH / Math.abs(sin) : Number.POSITIVE_INFINITY;
      const t = Math.min(tX, tY);
      const px = cx + cos * t;
      const py = cy + sin * t;

      drawRotatedPixelSprite(ctx, getTintedSprite(vfx.pointerArrow, color), px, py, angle, 1.5);

      ctx.save();
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = PALETTE.outline;
      ctx.lineWidth = 3;
      ctx.strokeText(label, Math.round(px), Math.round(py - 16));
      ctx.fillStyle = PALETTE.cream;
      ctx.fillText(label, Math.round(px), Math.round(py - 16));
      ctx.restore();
    };

    const ru = isRu();
    const enemies = this.sim.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.alive && e.isBoss && e.bossId) {
        drawPointer(e.x, e.y, BOSSES[e.bossId].accentColor, ru ? 'БОСС' : 'BOSS');
      }
    }

    const pickups = this.sim.pickups;
    for (let i = 0; i < pickups.length; i++) {
      const item = pickups[i];
      if (item.kind === 'chest') {
        drawPointer(item.x, item.y, PALETTE.butter, ru ? 'СУНДУК' : 'CHEST');
      }
    }
  }

  private renderBossAlertBanner(ctx: CanvasRenderingContext2D, width: number): void {
    const alpha = Math.min(1, this.bossAlertTimer / 0.55);
    const bw = Math.min(340, width - 32);
    const bh = 54;
    const bx = Math.round(width / 2 - bw / 2);
    const by = 72;

    ctx.save();
    ctx.globalAlpha = alpha * 0.94;
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(bx - 3, by - 3, bw + 6, bh + 6);
    ctx.fillStyle = PALETTE.cream;
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = this.bossAlertColor;
    ctx.fillRect(bx, by, bw, 6);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.outline;
    ctx.font = 'bold 16px ui-monospace, monospace';
    ctx.fillText(`${isRu() ? 'БОСС' : 'BOSS'}: ${this.bossAlertTitle}`, width / 2, by + 24);
    ctx.font = '11px ui-monospace, monospace';
    ctx.fillStyle = PALETTE.slateDark;
    ctx.fillText(this.bossAlertSubtitle, width / 2, by + 42);
    ctx.restore();
  }

  private renderPlayer(ctx: CanvasRenderingContext2D, p: PlayerState): void {
    const screen = this.worldToScreen(p.x, p.y);
    const isAttacking = (this.heroAttackTimers.get(p.id) ?? 0) > 0;
    const walkStep = Math.floor(p.walkTime * 8) % 2;
    const heroFrame = isAttacking ? 3 : p.isMoving ? (walkStep === 0 ? 1 : 2) : 0;
    const sh = p.shinobi;
    // Mochi Hop: a short arc while airborne
    const hopLift =
      sh && sh.hopTimer > 0
        ? -Math.round(Math.sin((1 - sh.hopTimer / (sh.isFlickHop ? 0.16 : HOP_DURATION_SEC)) * Math.PI) * (sh.isFlickHop ? 4 : 6))
        : 0;
    const bobOffset = (p.isMoving && walkStep === 1 ? -1 : 0) + hopLift;
    const nowSec = this.sim.getElapsedRunSec();
    const allowFlash = this.graphicsQuality !== 'low';

    if (sh) {
      this.renderShinobiUnderlay(ctx, screen.x, screen.y, canFlick(sh), sh.hiddenBladeTimer > 0, nowSec);
    }

    if (p.retributionBuffTimer > 0) {
      drawTintedPixelRing(ctx, this.sprites.vfx.novaRing, screen.x, screen.y, 26, PALETTE.coral, 0.42);
    }

    // Pixel-art ground shadow
    drawPixelShadow(ctx, 'medium', screen.x, screen.y + HERO_SHADOW_Y, 2.2 * HERO_SIZE, 0.85);

    ctx.save();
    if (sh && sh.shadowTimer > 0) {
      ctx.globalAlpha = 0.18;
    } else if (sh && sh.iframeTimer > 0) {
      ctx.globalAlpha = 0.45;
    } else if (p.invulnTimer > 0) {
      const flickerFreq = p.invulnTimer < 0.6 ? 34 : 20;
      ctx.globalAlpha = 0.6 + 0.35 * Math.sin(nowSec * flickerFreq);
    }
    drawPixelSprite(
      ctx,
      this.sprites.heroes[p.heroId][heroFrame],
      screen.x,
      screen.y + bobOffset,
      HERO_SCALE,
      p.facingLeft,
      allowFlash && p.hitFlashTimer > 0
    );
    ctx.restore();

    if (p.invulnTimer > 0) {
      this.renderPlayerInvulnShield(ctx, screen.x, screen.y, nowSec, p.invulnTimer);
    }
    if (sh) {
      this.renderShinobiComboLabel(ctx, screen.x, screen.y, sh.combo);
    }
  }

  /** Shinobi: dashed periwinkle ring when Flick Hop is ready, butter glow during Hidden Blade. */
  private renderShinobiUnderlay(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    flickReady: boolean,
    hiddenBlade: boolean,
    timeSec: number
  ): void {
    const vfx = this.sprites.vfx;
    if (flickReady) {
      drawTintedPixelRing(ctx, vfx.zoneRingDashed, sx, sy + HERO_RING_Y, Math.round(13 * HERO_SIZE), PALETTE.periwinkle, 0.7, timeSec * 2);
    }
    if (hiddenBlade) {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 16);
      drawTintedPixelRing(ctx, vfx.novaRing, sx, sy, 22 * HERO_SIZE + pulse * 2, PALETTE.butter, 0.55 + pulse * 0.3);
    }
  }

  /** Shinobi Hop Combo counter floating above the hero (tiers at 10 / 25 / 50). */
  private renderShinobiComboLabel(ctx: CanvasRenderingContext2D, sx: number, sy: number, combo: number): void {
    if (combo < 3) return;
    const c = Math.round(combo);
    const color = c >= 50 ? PALETTE.butter : c >= 25 ? PALETTE.coral : c >= 10 ? PALETTE.periwinkle : PALETTE.cream;
    ctx.save();
    ctx.font = `bold ${c >= 50 ? 13 : 11}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = `${c} ${isRu() ? 'КОМБО' : 'COMBO'}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = PALETTE.outline;
    const y = Math.round(sy - 30 * HERO_SIZE);
    ctx.strokeText(label, Math.round(sx), y);
    ctx.fillStyle = color;
    ctx.fillText(label, Math.round(sx), y);
    ctx.restore();
  }

  /**
   * Shinobi Soft Spots (solo, local Shinobi only): four pips around elites/bosses (hidden once
   * broken, glowing ring while Exposed) and a small pip on the back of nearby moving mobs.
   */
  private renderShinobiSoftSpots(ctx: CanvasRenderingContext2D): void {
    let ninja: PlayerState | undefined;
    for (const p of this.sim.players.values()) {
      if (p.shinobi && p.alive) {
        ninja = p;
        break;
      }
    }
    if (!ninja) return;
    const timeSec = this.sim.getElapsedRunSec();
    const vfx = this.sprites.vfx;
    for (const e of this.sim.enemies) {
      if (!e.alive) continue;
      const dx = e.x - ninja.x;
      const dy = e.y - ninja.y;
      if (e.isBoss || e.isElite) {
        if (dx * dx + dy * dy > 700 * 700) continue;
        const sc = this.worldToScreen(e.x, e.y);
        if ((e.exposedTimer ?? 0) > 0) {
          const pulse = 0.5 + 0.5 * Math.sin(timeSec * 12);
          drawTintedPixelRing(ctx, vfx.novaRing, sc.x, sc.y, e.radius + 10 + pulse * 3, PALETTE.coral, 0.6);
          continue;
        }
        const mask = e.softSpotMask ?? 0;
        const mySide = getSoftSpotSide(e, ninja.x, ninja.y);
        for (let side = 0; side < 4; side++) {
          if (mask & (1 << side)) continue;
          const a = (side * Math.PI) / 2;
          const r = e.radius + 9;
          const px = Math.round(sc.x + Math.cos(a) * r);
          const py = Math.round(sc.y + Math.sin(a) * r);
          const lit = side === mySide;
          ctx.fillStyle = PALETTE.outline;
          ctx.fillRect(px - 4, py - 4, 8, 8);
          ctx.fillStyle = lit ? PALETTE.butter : PALETTE.rose;
          ctx.fillRect(px - 3, py - 3, 6, 6);
          ctx.fillStyle = PALETTE.white;
          ctx.fillRect(px - 2, py - 2, 2, 2);
        }
      } else if (dx * dx + dy * dy < 240 * 240) {
        const sp = Math.hypot(e.vx, e.vy);
        if (sp < 4) continue;
        const sc = this.worldToScreen(e.x - (e.vx / sp) * (e.radius + 3), e.y - (e.vy / sp) * (e.radius + 3));
        ctx.fillStyle = PALETTE.outline;
        ctx.fillRect(Math.round(sc.x) - 2, Math.round(sc.y) - 2, 4, 4);
        ctx.fillStyle = PALETTE.rose;
        ctx.fillRect(Math.round(sc.x) - 1, Math.round(sc.y) - 1, 2, 2);
      }
    }
  }

  /**
   * Renders a soft pastel pixel-art shield bubble & rotating shimmer ring around an
   * invulnerable player (e.g., 2.0s post-level-up or revive grace period).
   */
  private renderPlayerInvulnShield(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    timeSec: number,
    remainingSec?: number
  ): void {
    const vfx = this.sprites.vfx;
    const expiringSoon = remainingSec !== undefined && remainingSec < 0.6;
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * (expiringSoon ? 24 : 10));
    const fade = remainingSec !== undefined ? Math.min(1, remainingSec / 0.25) : 1;
    const radius = 26 * HERO_SIZE + pulse * 2.5;

    drawTintedPixelRing(ctx, vfx.zoneFill, sx, sy, radius, PALETTE.babyBlueLight, (0.14 + pulse * 0.1) * fade);

    ctx.save();
    ctx.globalAlpha = (0.72 + pulse * 0.22) * fade;
    drawPixelSprite(ctx, vfx.shieldBubble, sx, sy, (radius * 2) / 16);
    ctx.restore();

    drawTintedPixelRing(
      ctx,
      vfx.zoneRingDashed,
      sx,
      sy,
      radius + 3,
      PALETTE.butter,
      (0.78 + pulse * 0.2) * fade,
      timeSec * 4.2
    );
  }

  private renderParticles(ctx: CanvasRenderingContext2D): void {
    const vfx = this.sprites.vfx;

    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i];
      const screen = this.worldToScreen(pt.x, pt.y);
      const alpha = Math.max(0, pt.life / pt.maxLife);
      const progress = 1 - alpha;

      if (pt.shape === 'ring') {
        drawTintedPixelRing(ctx, vfx.particleRing, screen.x, screen.y, pt.size, pt.color, alpha * 0.9);
      } else if (pt.shape === 'puff') {
        const frame = progress > 0.55 ? 1 : 0;
        const scale = Math.max(1, (pt.size / 16) * (0.85 + progress * 0.65));
        ctx.save();
        ctx.globalAlpha = alpha * 0.85;
        drawPixelSprite(ctx, getTintedSprite(vfx.particlePuff[frame], pt.color), screen.x, screen.y, scale);
        ctx.restore();
      } else if (pt.shape === 'trail') {
        const frame = this.graphicsQuality === 'high' && progress > 0.45 ? 1 : 0;
        const scale = Math.max(0.6, (pt.size / 16) * (0.5 + alpha * 0.6));
        ctx.save();
        ctx.globalAlpha = alpha * 0.72;
        drawPixelSprite(ctx, getTintedSprite(vfx.particleTrail[frame], pt.color), screen.x, screen.y, scale);
        ctx.restore();
      } else if (pt.shape === 'spark') {
        const scale = Math.max(0.5, (pt.size / 10) * (0.45 + 0.55 * alpha));
        ctx.save();
        ctx.globalAlpha = alpha;
        drawPixelSprite(ctx, getTintedSprite(vfx.particleSpark, pt.color), screen.x, screen.y, scale);
        ctx.restore();
      } else if (pt.shape === 'debris' || pt.shape === 'circle') {
        const scale = Math.max(0.45, (pt.size / 10) * (0.5 + 0.5 * alpha));
        ctx.save();
        ctx.globalAlpha = alpha;
        drawPixelSprite(ctx, getTintedSprite(vfx.particleDebris, pt.color), screen.x, screen.y, scale);
        ctx.restore();
      } else {
        // Crisp 16x16 pixel debris/square fallback
        const scale = Math.max(0.45, (pt.size / 10) * (0.45 + 0.55 * alpha));
        ctx.save();
        ctx.globalAlpha = alpha;
        drawPixelSprite(ctx, getTintedSprite(vfx.particleDebris, pt.color), screen.x, screen.y, scale);
        ctx.restore();
      }
    }

    // Zipping Mochi Brawler Berry Heal Orbs
    for (let i = 0; i < this.visualVampOrbs.length; i++) {
      const orb = this.visualVampOrbs[i];
      const screen = this.worldToScreen(orb.x, orb.y);
      const pulse = 1.25 + Math.sin(orb.age * 28) * 0.15;
      drawPixelSprite(ctx, vfx.vampOrb, screen.x, screen.y, pulse);
    }
  }

  private renderFloatingNumbers(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < this.floatingNumbers.length; i++) {
      const fn = this.floatingNumbers[i];
      const screen = this.worldToScreen(fn.x, fn.y);
      const ratio = Math.max(0, fn.life / fn.maxLife);
      const alpha = Math.min(1, ratio * 1.6);
      const size = fn.isCrit ? 16 : 13;

      ctx.globalAlpha = alpha;
      ctx.font = `bold ${size}px ui-monospace, monospace`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = PALETTE.outline;
      ctx.strokeText(fn.text, Math.round(screen.x), Math.round(screen.y));
      ctx.fillStyle = fn.color;
      ctx.fillText(fn.text, Math.round(screen.x), Math.round(screen.y));
    }

    ctx.restore();
  }

  private renderMouseReticle(ctx: CanvasRenderingContext2D): void {
    const { x, y } = this.input.getMouseScreen();
    drawPixelSprite(ctx, this.sprites.vfx.reticle, x, y, 1.5);
  }
}

export { ARTIFACTS, SYNERGIES };
