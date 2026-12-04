import type { AbilityId, ArtifactDef, HeroId } from '@shared/data/types';
import { type RoomStatePayload } from '@shared/protocol';
import type { UpgradeChoiceIndex } from '@shared/sim/types';
import type {
  CoopMatchEndSummary,
  CoopUpgradeState,
  GameEngine,
  GameState,
  LevelUpChoice,
  RunStatsSnapshot,
} from '../engine/game';
import { getNickname, getServerUrlOverride, type AimMode } from '../engine/storage';
import { trCoopError } from '../i18n';
import { type NetConnectionState } from '../netClient';
import { toggleDebugUnlocked, renderMainMenu, drawMenuHeroPreviews } from './views/menuViews';
import {
  buildHudDom,
  resetHudCaches,
  updateAimButtons,
  updateHud,
  renderLiveUpgradeStrip,
} from './hud';
import { renderLevelUpModal, renderArtifactModal } from './modals/levelUp';
import { renderPauseModal } from './modals/pause';
import { renderGameOverModal, renderCoopMatchEndModal } from './modals/runEnd';

/**
 * Responsive 16x16 pastel pixel-art UI Manager:
 *  - Main Menu (Title -> Solo Offline Class Select, Online Co-op Menu & Lobby, Records, Settings, How to Play)
 *  - In-game HUD (Personal XP bar, Squad HUD, Reconnecting badge, timer, kills, Boss HP, Hero HP, 6-slot strip + Artifacts)
 *  - Live Speed-Readable Upgrade Strip in Co-op (NO center modal) & Classic Level-Up / Artifact Modals in Solo
 *  - Pause Menu (Live stats, Global Passives, Synergy Reference Panel, non-pausing LIVE MATCH badge in Co-op)
 *  - Game Over & Co-op Match Summary Modals
 */

export type PauseTab = 'stats' | 'synergies' | 'options';
export type MenuView =
  | 'title'
  | 'class_select'
  | 'coop_menu'
  | 'coop_lobby'
  | 'records'
  | 'settings'
  | 'howto';
export type PauseConfirmAction = 'restart' | 'menu' | null;








export class UIManager {
  private readonly root: HTMLElement;
  /** @internal */ readonly game: GameEngine;

  // Top-level layer containers
  /** @internal */ readonly hudLayer: HTMLDivElement;
  /** @internal */ readonly liveUpgradeLayer: HTMLDivElement;
  /** @internal */ readonly menuLayer: HTMLDivElement;
  /** @internal */ readonly levelUpLayer: HTMLDivElement;
  /** @internal */ readonly artifactLayer: HTMLDivElement;
  /** @internal */ readonly pauseLayer: HTMLDivElement;
  /** @internal */ readonly gameOverLayer: HTMLDivElement;

  // Cached hero icon data URLs for lightweight Squad HUD / Match Summary rendering
  /** @internal */ readonly heroIconUrls: Record<HeroId, string>;

  // Cached HUD element references for zero-thrash updates
  /** @internal */ hudXpFill!: HTMLDivElement;
  /** @internal */ hudLevelBadge!: HTMLSpanElement;
  /** @internal */ hudXpText!: HTMLSpanElement;
  /** @internal */ hudHeroCanvas!: HTMLCanvasElement;
  /** @internal */ hudHeroName!: HTMLSpanElement;
  /** @internal */ hudHpNumbers!: HTMLSpanElement;
  /** @internal */ hudHpFill!: HTMLDivElement;
  /** @internal */ hudSquadList!: HTMLDivElement;
  /** @internal */ hudTimer!: HTMLSpanElement;
  /** @internal */ hudKills!: HTMLSpanElement;
  /** @internal */ hudNextBoss!: HTMLDivElement;
  /** @internal */ hudCoopMeta!: HTMLDivElement;
  /** @internal */ hudReconnectBadge!: HTMLDivElement;
  /** @internal */ hudPauseBtn!: HTMLButtonElement;
  /** @internal */ hudBossBar!: HTMLDivElement;
  /** @internal */ hudBossCanvas!: HTMLCanvasElement;
  /** @internal */ hudBossName!: HTMLSpanElement;
  /** @internal */ hudBossEnraged!: HTMLSpanElement;
  /** @internal */ hudBossAttack!: HTMLSpanElement;
  /** @internal */ hudBossFill!: HTMLDivElement;
  /** @internal */ hudBossHpText!: HTMLDivElement;
  /** @internal */ hudFusionBar!: HTMLDivElement;
  /** @internal */ hudStreakPill!: HTMLDivElement;
  /** @internal */ lastStreakPct = -1;
  /** @internal */ hudSpoonPill!: HTMLDivElement;
  /** @internal */ hudSpoonText!: HTMLSpanElement;
  /** @internal */ lastSpoons = -1;
  /** @internal */ hudSlotsStrip!: HTMLDivElement;
  /** @internal */ hudArtifactsStrip!: HTMLDivElement;

  // Menu animated preview canvases
  /** @internal */ menuPreviewCanvases: Array<{ heroId: HeroId; canvas: HTMLCanvasElement }> = [];

  // Dirty-checking cache for HUD DOM updates
  /** @internal */ lastFusionKey = '';
  /** @internal */ lastSlotsKey = '';
  /** @internal */ lastArtifactsKey = '';
  /** @internal */ lastSquadKey = '';
  /** @internal */ lastCoopMetaText = '';
  /** @internal */ lastTimerText = '';
  /** @internal */ lastKillsCount = -1;
  /** @internal */ lastLevel = -1;
  /** @internal */ lastXpRatio = -1;
  /** @internal */ lastHpKey = '';
  /** @internal */ lastNextBossText = '';
  /** @internal */ hudTopRow!: HTMLDivElement;
  /** @internal */ hudMetaPills!: HTMLDivElement;
  /** @internal */ lastMetaPillsKey = '';
  /** @internal */ lastBossVisible = false;
  /** @internal */ lastBossKey = '';
  /** @internal */ lastHudHeroFrame = -1;
  /** @internal */ lastHudHeroId: HeroId | null = null;
  /** @internal */ lastBossSpriteKey = '';

  // Menu, Co-op, Pause & Debug UI state
  /** @internal */ menuView: MenuView = 'title';
  /** @internal */ selectedHeroDetail: HeroId | null = null;
  /** @internal */ selectedAbilityDetail: AbilityId | null = null;
  /** @internal */ confirmResetSave = false;
  /** @internal */ pauseTab: PauseTab = 'stats';
  /** @internal */ pauseConfirmAction: PauseConfirmAction = null;
  /** @internal */ debugUnlocked = false;

  // Co-op menu & lobby UI state
  /** @internal */ coopNickname = getNickname();
  /** @internal */ coopHeroId: HeroId = 'mage';
  /** @internal */ coopJoinCode = '';
  /** @internal */ coopServerOverride = getServerUrlOverride();
  /** @internal */ coopServerPanelOpen = getServerUrlOverride().length > 0;
  /** @internal */ coopErrorText = '';
  /** @internal */ coopCopyFeedbackTimer: ReturnType<typeof setTimeout> | null = null;
  /** @internal */ coopCodeCopied = false;
  /** @internal */ coopRoomState: RoomStatePayload | null = null;
  /** @internal */ coopConnectionState: NetConnectionState = 'disconnected';
  /** @internal */ coopUpgradeState: CoopUpgradeState | null = null;

  // UI animation loop
  private rafId: number | null = null;
  private lastAnimTime = 0;
  /** @internal */ previewAnimSec = 0;

  constructor(root: HTMLElement, game: GameEngine) {
    this.root = root;
    this.game = game;

    this.heroIconUrls = {
      mage: this.game.sprites.heroes.mage[0].toDataURL(),
      ranger: this.game.sprites.heroes.ranger[0].toDataURL(),
      knight: this.game.sprites.heroes.knight[0].toDataURL(),
      alchemist: this.game.sprites.heroes.alchemist[0].toDataURL(),
      mochi_brawler: this.game.sprites.heroes.mochi_brawler[0].toDataURL(),
    };

    this.root.innerHTML = '';

    this.hudLayer = document.createElement('div');
    this.hudLayer.className = 'hud-layer hidden';

    this.liveUpgradeLayer = document.createElement('div');
    this.liveUpgradeLayer.className = 'live-upgrade-layer hidden';

    this.menuLayer = document.createElement('div');
    this.menuLayer.className = 'modal-backdrop menu-backdrop hidden';

    this.levelUpLayer = document.createElement('div');
    this.levelUpLayer.className = 'modal-backdrop hidden';

    this.artifactLayer = document.createElement('div');
    this.artifactLayer.className = 'modal-backdrop hidden';

    this.pauseLayer = document.createElement('div');
    this.pauseLayer.className = 'modal-backdrop hidden';

    this.gameOverLayer = document.createElement('div');
    this.gameOverLayer.className = 'modal-backdrop hidden';

    this.root.append(
      this.hudLayer,
      this.liveUpgradeLayer,
      this.menuLayer,
      this.levelUpLayer,
      this.artifactLayer,
      this.pauseLayer,
      this.gameOverLayer
    );

    buildHudDom(this);
    renderMainMenu(this);
    this.syncStateVisibility(this.game.getState());

    window.addEventListener('keydown', this.handleModalKeyDown);
    this.lastAnimTime = performance.now();
    this.rafId = requestAnimationFrame(this.uiLoop);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.coopCopyFeedbackTimer) {
      clearTimeout(this.coopCopyFeedbackTimer);
      this.coopCopyFeedbackTimer = null;
    }
    window.removeEventListener('keydown', this.handleModalKeyDown);
    this.root.innerHTML = '';
  }

  // ==========================================================================
  // ENGINE CALLBACK HANDLERS
  // ==========================================================================

  public handleStateChange(state: GameState): void {
    if (state === 'menu') {
      if (!this.game.isCoopMode()) {
        this.menuView = 'title';
      }
      this.selectedHeroDetail = null;
      this.selectedAbilityDetail = null;
      this.confirmResetSave = false;
      this.pauseConfirmAction = null;
      this.coopUpgradeState = null;
      renderLiveUpgradeStrip(this);
      renderMainMenu(this);
    } else if (state === 'paused') {
      this.pauseConfirmAction = null;
      renderPauseModal(this);
    } else if (state === 'playing') {
      this.pauseConfirmAction = null;
      resetHudCaches(this);
      updateHud(this, true);
    }
    this.syncStateVisibility(state);
  }

  public handleAimModeChange(mode: AimMode): void {
    updateAimButtons(this, mode);
  }

  public handleLevelUp(choices: readonly LevelUpChoice[]): void {
    // Solo Offline center modal (never called in Co-op)
    renderLevelUpModal(this, choices);
    this.syncStateVisibility('levelup');
  }

  public handleBossChestCollected(choices: readonly ArtifactDef[]): void {
    // Solo Offline center modal (never called in Co-op)
    renderArtifactModal(this, choices);
    this.syncStateVisibility('artifact');
  }

  public handleGameOver(summary: RunStatsSnapshot): void {
    renderGameOverModal(this, summary);
    this.syncStateVisibility('gameover');
  }

  // Co-op callbacks
  public handleCoopConnectionChange(conn: NetConnectionState): void {
    this.coopConnectionState = conn;
    this.hudReconnectBadge?.classList.toggle(
      'hidden',
      !(this.game.isCoopMode() && conn === 'reconnecting')
    );

    if (this.game.getState() === 'menu' && (this.menuView === 'coop_menu' || this.menuView === 'coop_lobby')) {
      renderMainMenu(this);
    }
  }

  public handleCoopRoomState(roomState: RoomStatePayload): void {
    this.coopRoomState = roomState;
    this.coopErrorText = '';
    if (this.game.getState() === 'menu' && roomState.status === 'lobby') {
      this.menuView = 'coop_lobby';
      renderMainMenu(this);
    }
  }

  public handleCoopUpgradeChoices(upgrade: CoopUpgradeState | null): void {
    this.coopUpgradeState = upgrade;
    renderLiveUpgradeStrip(this);
    this.syncStateVisibility(this.game.getState());
  }

  public handleCoopPauseToggle(open: boolean): void {
    this.pauseConfirmAction = null;
    if (open) {
      renderPauseModal(this);
    }
    this.syncStateVisibility(this.game.getState());
  }

  public handleCoopMatchEnd(summary: CoopMatchEndSummary): void {
    this.coopUpgradeState = null;
    renderLiveUpgradeStrip(this);
    renderCoopMatchEndModal(this, summary);
    this.syncStateVisibility('gameover');
  }

  public handleCoopError(code: string, message: string): void {
    this.coopErrorText = trCoopError(code, message);
    if (this.game.getState() === 'menu') {
      renderMainMenu(this);
    }
  }

  public handleCoopReconnectFailed(reason: string): void {
    this.coopErrorText = trCoopError('RECONNECT_FAILED', reason);
    this.coopRoomState = null;
    this.coopUpgradeState = null;
    this.game.leaveCoopRoom();
    this.menuView = 'coop_menu';
    renderMainMenu(this);
  }

  // ==========================================================================
  // LAYER VISIBILITY & KEYBOARD SHORTCUTS
  // ==========================================================================

  private syncStateVisibility(state: GameState): void {
    const isCoop = this.game.isCoopMode();
    const showHud = state !== 'menu';
    const showLiveStrip =
      isCoop &&
      state === 'playing' &&
      this.coopUpgradeState !== null &&
      this.coopUpgradeState.choices.length > 0;
    const showPause =
      (!isCoop && state === 'paused') ||
      (isCoop && state === 'playing' && this.game.isCoopPauseOpen());

    this.hudLayer.classList.toggle('hidden', !showHud);
    this.liveUpgradeLayer.classList.toggle('hidden', !showLiveStrip);
    this.menuLayer.classList.toggle('hidden', state !== 'menu');
    this.levelUpLayer.classList.toggle('hidden', isCoop || state !== 'levelup');
    this.artifactLayer.classList.toggle('hidden', isCoop || state !== 'artifact');
    this.pauseLayer.classList.toggle('hidden', !showPause);
    this.gameOverLayer.classList.toggle('hidden', state !== 'gameover');
  }

  private readonly handleModalKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }

    const state = this.game.getState();

    // Hidden Debug Menu shortcut: Ctrl + Shift + D (or Cmd + Shift + D)
    if (!e.repeat && (e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyD') {
      e.preventDefault();
      this.game.audio.unlock();
      this.game.audio.playClick();
      toggleDebugUnlocked(this);
      return;
    }

    // Tab cycles the pause menu: Stats → Fusions → Options (Shift+Tab goes back)
    if (
      !e.repeat &&
      e.key === 'Tab' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !this.pauseConfirmAction &&
      ((!this.game.isCoopMode() && state === 'paused') ||
        (this.game.isCoopMode() && state === 'playing' && this.game.isCoopPauseOpen()))
    ) {
      e.preventDefault();
      const order: PauseTab[] = ['stats', 'synergies', 'options'];
      const idx = order.indexOf(this.pauseTab);
      this.pauseTab = order[(idx + (e.shiftKey ? order.length - 1 : 1)) % order.length];
      this.game.audio.playClick();
      renderPauseModal(this);
      return;
    }

    // Reroll hotkey (R) when Cursed Licorice Dice reroll is available
    if (!e.repeat && (e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (
        (this.game.isCoopMode() &&
          state === 'playing' &&
          this.coopUpgradeState &&
          this.coopUpgradeState.rerollsLeft > 0) ||
        (!this.game.isCoopMode() && state === 'levelup' && this.game.getRerollsLeft() > 0)
      ) {
        e.preventDefault();
        if (this.game.rerollLevelUp()) {
          if (this.game.isCoopMode()) {
            renderLiveUpgradeStrip(this);
          }
        }
        return;
      }
    }

    const idx: UpgradeChoiceIndex | null =
      e.key === '1' ? 0 : e.key === '2' ? 1 : e.key === '3' ? 2 : null;
    if (idx === null) return;

    // Co-op Live Speed-Readable Upgrade Strip hotkeys (1/2/3 without interrupting WASD!)
    if (
      this.game.isCoopMode() &&
      state === 'playing' &&
      !e.repeat &&
      this.coopUpgradeState &&
      this.coopUpgradeState.choices[idx]
    ) {
      e.preventDefault();
      this.game.pickCoopUpgrade(idx);
      renderLiveUpgradeStrip(this);
      return;
    }

    if (state !== 'levelup' && state !== 'artifact') return;

    if (state === 'levelup') {
      const choices = this.game.getPendingLevelUpChoices();
      if (choices[idx]) {
        e.preventDefault();
        this.game.audio.unlock();
        this.game.audio.playClick();
        this.game.applyLevelUpChoice(choices[idx]);
      }
    } else if (state === 'artifact') {
      const choices = this.game.getPendingArtifactChoices();
      if (choices[idx]) {
        e.preventDefault();
        this.game.audio.unlock();
        this.game.audio.playClick();
        this.game.grantArtifact(choices[idx].id);
      }
    }
  };

  // ==========================================================================
  // 1. MAIN MENU (TITLE, CLASS SELECT, RECORDS, SETTINGS, HOW TO PLAY)
  // ==========================================================================

  // ==========================================================================
  // 2. HUD CONSTRUCTION & LIVE SYNC
  // ==========================================================================

  // ==========================================================================
  // 2B. LIVE CO-OP SPEED-READABLE UPGRADE STRIP (NO CENTER MODAL!)
  // ==========================================================================

  // ==========================================================================
  // 3. LEVEL-UP & BOSS ARTIFACT MODALS
  // ==========================================================================

  // ==========================================================================
  // 4. PAUSE MENU + SYNERGY REFERENCE PANEL + DEBUG TOOLS
  // ==========================================================================

  // ==========================================================================
  // 5. GAME OVER & CO-OP MATCH SUMMARY MODALS
  // ==========================================================================

  // ==========================================================================
  // UI ANIMATION & HUD SYNC LOOP
  // ==========================================================================

  private readonly uiLoop = (now: number): void => {
    const dt = Math.min(Math.max((now - this.lastAnimTime) / 1000, 0), 0.1);
    this.lastAnimTime = now;
    this.previewAnimSec += dt;

    const state = this.game.getState();
    if (state === 'menu') {
      const frame: 0 | 1 = Math.floor(this.previewAnimSec * 3.5) % 2 === 0 ? 0 : 1;
      drawMenuHeroPreviews(this, frame);
    } else {
      updateHud(this, false);
    }

    this.rafId = requestAnimationFrame(this.uiLoop);
  };
}
