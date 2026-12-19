import { createWaveBannerState, updateWaveBanner, type WaveBannerState } from './waveBanner';
import { getSweetStreakBonus } from '@shared/data/cakeStack';
import { ARTIFACTS } from '@shared/data/artifacts';
import { MAX_FUSION_SLOTS } from '@shared/data/classes';
import { BOSSES, xpNeeded } from '@shared/data/enemies';
import { PALETTE } from '@shared/data/palette';
import { SYNERGIES } from '@shared/data/synergies';
import type {
  AbilityId,
  ArtifactDef,
  ArtifactId,
  BossId,
  HeroId,
  SynergyDef,
  SynergyId,
} from '@shared/data/types';
import { WireEnemyFlag, WirePlayerFlag, type MatchSummaryPlayer, type RoomStatePayload } from '@shared/protocol';
import {
  buildComputedStats,
  formatFusionSlotStatus,
  getNextFusionUnlockLevel,
  getUnlockedFusionSlots,
} from '@shared/sim/progression';
import { DEFAULT_LOCAL_PLAYER_ID, GameSimulation } from '@shared/sim/simulation';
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
import { initSprites, type SpriteAtlas } from '../art/sprites';
import {
  NetClient,
  type InterpolatedPlayer,
  type InterpolatedWorldState,
  type NetConnectionState,
} from '../netClient';
import { AudioManager } from './audio';
import { RunTelemetry, downloadCsv, type TelemetrySnapshot, type TelemetryMeta, type TelemetryWorld } from './runTelemetry';
import { CoopVfxSystem } from './coopVfx';
import { InputManager } from './input';
import { AbilityRenderer } from './renderer/abilityRenderer';
import { BossRenderer } from './renderer/bossRenderer';
import {
  getGraphicsQualityPreference,
  getScreenShakePreference,
  getTeammateEffectsPreference,
  setGraphicsQualityPreference,
  setScreenShakePreference,
  setTeammateEffectsPreference,
  type AimMode,
  type GraphicsQuality,
  type TeammateEffectsMode,
} from './storage';
import {
  handleCoopMatchStarted,
  handleCoopReconnected,
  handleCoopSnapshot,
  handleCoopBinaryEvents,
  handleCoopUpgradeChoices,
  handleCoopUpgradeApplied,
  handleCoopMatchEnd,
  updateCoop,
} from './coopSync';
import { processSimEvents } from './simEvents';
import {
  updateGroundDecals,
  emitProjectileTrails,
  updateParticles,
  updateFloatingNumbers,
} from './effects';
import { renderCoop } from './render/coopRender';
import { renderSolo } from './render/soloRender';
import {
  MAX_DT,
  CAMERA_SMOOTHNESS,
  MAX_FLOATING_NUMBERS,
  GRAPHICS_PARTICLE_CAP,
  GRAPHICS_PARTICLE_DENSITY,
  createInitialCoopProgression,
} from './gameConstants';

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

export interface CoopLocalProgression {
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
  /** @internal */ visualVampOrbs: Array<{
    targetKey: string | number;
    x: number;
    y: number;
    age: number;
  }> = [];
  /** @internal */ groundDecals: GroundDecal[] = [];
  /** @internal */ readonly heroAttackTimers = new Map<string | number, number>();
  /** @internal */ trailEmitAccum = 0;
  /** @internal */ graphicsQuality: GraphicsQuality = getGraphicsQualityPreference();
  /** @internal */ screenShakeEnabled: boolean = getScreenShakePreference();

  /** @internal */ readonly abilityRenderer = new AbilityRenderer();
  /** @internal */ readonly bossRenderer = new BossRenderer();
  /** @internal */ readonly coopVfx = new CoopVfxSystem();
  /** @internal */ readonly telemetry = new RunTelemetry();
  /** @internal */ readonly callbacks: GameEngineCallbacks;

  /** @internal */ viewportWidth = 0;
  /** @internal */ viewportHeight = 0;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private lastReportedState: GameState = 'menu';

  // Boss spawn alert banner (client visual state)
  /** @internal */ bossAlertTimer = 0;
  /** @internal */ bossAlertTitle = '';
  /** @internal */ bossAlertSubtitle = '';
  /** @internal */ bossAlertColor: string = PALETTE.coral;
  /** @internal */ waveBanner: WaveBannerState = createWaveBannerState();

  // Reusable solo input map to avoid per-frame allocations
  private readonly localInputMap = new Map<string, PlayerInput>();

  // Online Co-op runtime state (untouched during Solo Offline)
  /** @internal */ sessionMode: SessionMode = 'solo';
  /** @internal */ coopState: GameState = 'menu';
  /** @internal */ coopPauseOpen = false;
  /** @internal */ coopWorld: InterpolatedWorldState | null = null;
  /** @internal */ coopPendingUpgrade: CoopUpgradeState | null = null;
  /** @internal */ coopProgression: CoopLocalProgression = createInitialCoopProgression('mage');
  /** @internal */ coopCakeCue = { bosses: 0, level: 1, sugar: 0 };
  /** @internal */ coopLastBossEnemyId = -1;
  /** @internal */ coopVisualTimeSec = 0;
  /** @internal */ coopLastAimAngle = 0;

  // Reusable boss Entity shim for reusing BossRenderer in Co-op
  /** @internal */ readonly coopBossShimList: EnemyEntity[] = [];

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
      onMatchStarted: (msg) => handleCoopMatchStarted(this, msg),
      onSnapshot: (snap, prev) => handleCoopSnapshot(this, snap, prev),
      onBinaryEvents: (events) => handleCoopBinaryEvents(this, events),
      onUpgradeChoices: (msg) => handleCoopUpgradeChoices(this, msg),
      onUpgradeApplied: (msg) => handleCoopUpgradeApplied(this, msg),
      onGameOver: (msg) => handleCoopMatchEnd(this, false, msg),
      onVictory: (msg) => handleCoopMatchEnd(this, true, msg),
      onReconnected: (msg) => handleCoopReconnected(this, msg),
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
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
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

  /** Camera shake toggle (Options), persisted in `localStorage`. Low graphics also suppresses shake. */
  public isScreenShakeEnabled(): boolean {
    return this.screenShakeEnabled;
  }

  public toggleScreenShake(): boolean {
    this.screenShakeEnabled = !this.screenShakeEnabled;
    setScreenShakePreference(this.screenShakeEnabled);
    if (!this.screenShakeEnabled) {
      this.camera.shakeIntensity = 0;
      this.camera.shakeTimeLeft = 0;
      this.camera.shakeOffsetX = 0;
      this.camera.shakeOffsetY = 0;
    }
    return this.screenShakeEnabled;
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
    this.waveBanner = createWaveBannerState();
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
    processSimEvents(this, events);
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
        shielded: b.shielded,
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
    this.waveBanner = createWaveBannerState();

    this.sim.setArenaViewport(this.viewportWidth, this.viewportHeight);
    this.telemetry.reset({ mode: 'solo', heroId, players: 1, build: '' });
    const events = this.sim.startRun(heroId);
    processSimEvents(this, events);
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
    processSimEvents(this, events);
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
    processSimEvents(this, events);
    this.syncStateCallback();
  }

  public grantArtifact(artifactId: ArtifactId): void {
    const events = this.sim.grantArtifact(artifactId);
    if (this.sim.getState() === 'playing') {
      this.lastTimestamp = performance.now();
    }
    processSimEvents(this, events);
    this.syncStateCallback();
  }

  public grantLevels(levels = 1): void {
    const events = this.sim.grantLevels(levels);
    processSimEvents(this, events);
    this.syncStateCallback();
  }

  public spawnBoss(bossId?: BossId, encounterIndexOverride?: number): EnemyEntity {
    const boss = this.sim.spawnBoss(bossId, encounterIndexOverride);
    processSimEvents(this, this.sim.drainEvents());
    return boss;
  }

  public addScreenShake(intensity: number, durationSec: number): void {
    if (!this.screenShakeEnabled || this.graphicsQuality === 'low') return;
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
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.input.destroy();
  }

  // ==========================================================================
  // CO-OP NETWORK EVENT HANDLERS
  // ==========================================================================

  // ==========================================================================
  // SIMULATION EVENT CONSUMER (SOLO OFFLINE)
  // ==========================================================================

  /** @internal */ syncStateCallback(): void {
    const current = this.sim.getState();
    if (current !== this.lastReportedState) {
      this.lastReportedState = current;
      if (current !== 'playing') {
        this.input.reset();
      }
      this.callbacks.onStateChange?.(current);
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

  /**
   * Tab hidden (phone app switch, notification, tab change): release held input and,
   * in solo, open the pause menu so the run doesn't continue unattended on return.
   * Co-op keeps running on the server, so only input is released there.
   */
  private readonly handleVisibilityChange = (): void => {
    if (!document.hidden) return;
    this.input.reset();
    if (this.sessionMode !== 'coop' && this.sim.getState() === 'playing') {
      this.pause();
    }
  };

  private readonly loop = (now: number): void => {
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0), MAX_DT);

    const state = this.getState();
    if (this.sessionMode === 'coop') {
      if (state === 'playing') {
        updateCoop(this, dt, now);
      } else if (state === 'menu') {
        this.camera.x += dt * 16;
        this.camera.y += dt * 8;
      }
      renderCoop(this);
    } else {
      if (state === 'playing') {
        this.updateSolo(dt);
      } else if (state === 'menu') {
        this.camera.x += dt * 16;
        this.camera.y += dt * 8;
      }
      renderSolo(this);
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

  /** @internal */ triggerHeroAttack(playerId: string | number): void {
    this.heroAttackTimers.set(playerId, 0.2);
  }

  /** @internal */ updateHeroAttackTimers(dt: number): void {
    for (const [id, remaining] of this.heroAttackTimers) {
      const next = remaining - dt;
      if (next <= 0) {
        this.heroAttackTimers.delete(id);
      } else {
        this.heroAttackTimers.set(id, next);
      }
    }
  }

  private updateSolo(dt: number): void {
    if (this.bossAlertTimer > 0) {
      this.bossAlertTimer = Math.max(0, this.bossAlertTimer - dt);
    }
    updateWaveBanner(this, this.sim.getWaveTheme(), dt);

    this.localInputMap.set(DEFAULT_LOCAL_PLAYER_ID, this.buildLocalPlayerInput());
    const events = this.sim.step(dt, this.localInputMap);
    processSimEvents(this, events);
    this.syncStateCallback();

    if (this.graphicsQuality !== 'low') {
      for (const runner of this.sim.abilityRunners.values()) {
        emitProjectileTrails(this, dt, runner.getRenderState().projectiles);
      }
    }

    this.updateHeroAttackTimers(dt);
    updateGroundDecals(this, dt);
    updateParticles(this, dt);
    updateFloatingNumbers(this, dt);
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

  /** @internal */ tickTelemetry(): void {
    if (this.sessionMode === 'coop') {
      const hp = this.getLocalHp();
      this.telemetry.trackHp(hp.hp, hp.downed);
    }
    this.telemetry.tick(this.buildTelemetrySnapshot(), this.buildTelemetryMeta(), this.buildTelemetryWorld());
  }

  private buildTelemetryWorld(): TelemetryWorld | undefined {
    if (this.sessionMode === 'coop') {
      const world = this.coopWorld;
      const lp = this.getCoopLocalPlayer();
      if (!world || !lp) return undefined;
      const enemies = world.enemies.map((e) => ({
        x: e.x,
        y: e.y,
        id: e.id,
        archetypeId: e.type,
        isElite: (e.flags & WireEnemyFlag.ELITE) !== 0,
      }));
      return { x: lp.x, y: lp.y, enemies, pickups: world.pickups };
    }
    return { x: this.player.x, y: this.player.y, enemies: this.sim.enemies, pickups: this.sim.pickups };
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

  /** @internal */ updateCameraToward(targetX: number, targetY: number, dt: number): void {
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

  // ==========================================================================
  // ONLINE CO-OP RENDERING PIPELINE (EXPLICIT 6-LAYER Z-ORDER)
  // ==========================================================================

  // ==========================================================================
  // SHARED RENDERING PRIMITIVES
  // ==========================================================================

}

export { ARTIFACTS, SYNERGIES };
