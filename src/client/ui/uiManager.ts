import { ABILITIES, getAbilitiesForClass, getAbilityDef } from '@shared/data/abilities';
import { getArtifactDef } from '@shared/data/artifacts';
import { formatBig, formatMult } from '@shared/bigNumber';
import {
  ABILITY_FLAVORS,
  FLAVOR_LIST,
  FLAVORS,
  getFusionFlavors,
  getSugarRatio,
  FUSION_TIER_MULT,
  GOLDEN_SPOON_MULT,
  MELT_PER_STATUS,
  MELT_PER_STATUS_HOURGLASS,
  OVERCHARGE_MULT,
} from '@shared/data/cakeStack';
import {
  CLASS_LIST,
  CLASSES,
  FUSION_UNLOCK_LEVELS,
  MAX_ABILITY_LEVEL,
  MAX_ACTIVE_ABILITY_SLOTS,
} from '@shared/data/classes';
import {
  findSynergyForAbility,
  getEvolutionBranchDef,
  getEvolutionBranchesForSynergy,
  getSynergiesForClass,
  SYNERGIES,
} from '@shared/data/synergies';
import type {
  AbilityId,
  ArtifactDef,
  FlavorTag,
  BossId,
  EvolutionBranchId,
  HeroId,
  SynergyDef,
  SynergyId,
} from '@shared/data/types';
import {
  MAX_ROOM_PLAYERS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  WirePlayerFlag,
  type RoomStatePayload,
} from '@shared/protocol';
import type { RoomPaceMode, UpgradeChoiceIndex } from '@shared/sim/types';
import type {
  CoopMatchEndSummary,
  CoopUpgradeState,
  GameEngine,
  GameState,
  LevelUpChoice,
  RunStatsSnapshot,
} from '../engine/game';
import {
  getAllBestRuns,
  getBestRun,
  getLanguagePreference,
  getNickname,
  getServerUrlOverride,
  resetSaveData,
  setLanguagePreference,
  setNickname,
  setServerUrlOverride,
  type AimMode,
  type GraphicsQuality,
  type Language,
  type TeammateEffectsMode,
} from '../engine/storage';
import {
  getLanguage,
  isRu,
  setLanguage,
  t,
  trAbilityDesc,
  trAbilityName,
  trAbilityPassive,
  trArtifactDesc,
  trArtifactName,
  trBossAttack,
  trBossName,
  trBossTitle,
  trBranchDesc,
  trBranchName,
  trCoopError,
  trFlavorBlurb,
  trFlavorName,
  trHeroDesc,
  trHeroName,
  trHeroRole,
  trHeroTitle,
  trPassiveSourceName,
  trStatLabel,
  trSynergyDesc,
  trSynergyName,
} from '../i18n';
import { resolveDefaultWsUrl, type NetConnectionState } from '../netClient';

/**
 * Responsive 16x16 pastel pixel-art UI Manager:
 *  - Main Menu (Title -> Solo Offline Class Select, Online Co-op Menu & Lobby, Records, Settings, How to Play)
 *  - In-game HUD (Personal XP bar, Squad HUD, Reconnecting badge, timer, kills, Boss HP, Hero HP, 6-slot strip + Artifacts)
 *  - Live Speed-Readable Upgrade Strip in Co-op (NO center modal) & Classic Level-Up / Artifact Modals in Solo
 *  - Pause Menu (Live stats, Global Passives, Synergy Reference Panel, non-pausing LIVE MATCH badge in Co-op)
 *  - Game Over & Co-op Match Summary Modals
 */

type PauseTab = 'stats' | 'synergies';
type MenuView =
  | 'title'
  | 'class_select'
  | 'coop_menu'
  | 'coop_lobby'
  | 'records'
  | 'settings'
  | 'howto';
type PauseConfirmAction = 'restart' | 'menu' | null;

function formatTime(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatPercent(value: number, signed = false): string {
  const pct = Math.round(value * 100);
  if (signed && pct > 0) return `+${pct}%`;
  return `${pct}%`;
}

/** Concise class role badges shown on character select tiles & hero detail. */
const HERO_ROLE_BADGES: Record<HeroId, { text: string; cls: string }> = {
  knight: { text: 'TANK', cls: 'tank' },
  mage: { text: 'CC / AOE', cls: 'cc' },
  ranger: { text: 'BURST', cls: 'burst' },
  alchemist: { text: 'SUPPORT', cls: 'support' },
  mochi_brawler: { text: 'VAMP', cls: 'vamp' },
  shinobi: { text: 'ASSASSIN', cls: 'assassin' },
};

function heroRoleBadgeHtml(heroId: HeroId): string {
  const role = HERO_ROLE_BADGES[heroId];
  return `<span class="hero-role-badge role-${role.cls}">${trHeroRole(role.text)}</span>`;
}

function formatGraphicsLabel(quality: GraphicsQuality): string {
  if (isRu()) {
    return quality === 'low' ? 'НИЗК.' : quality === 'high' ? 'ВЫСОК.' : 'СРЕДН.';
  }
  return quality === 'low' ? 'LOW' : quality === 'high' ? 'HIGH' : 'MEDIUM';
}

function graphicsBtnClass(quality: GraphicsQuality): string {
  return quality === 'low' ? 'px-btn-coral' : quality === 'high' ? 'px-btn-mint' : 'px-btn-lavender';
}

export class UIManager {
  private readonly root: HTMLElement;
  private readonly game: GameEngine;

  // Top-level layer containers
  private readonly hudLayer: HTMLDivElement;
  private readonly liveUpgradeLayer: HTMLDivElement;
  private readonly menuLayer: HTMLDivElement;
  private readonly levelUpLayer: HTMLDivElement;
  private readonly artifactLayer: HTMLDivElement;
  private readonly pauseLayer: HTMLDivElement;
  private readonly gameOverLayer: HTMLDivElement;

  // Cached hero icon data URLs for lightweight Squad HUD / Match Summary rendering
  private readonly heroIconUrls: Record<HeroId, string>;

  // Cached HUD element references for zero-thrash updates
  private hudXpFill!: HTMLDivElement;
  private hudLevelBadge!: HTMLSpanElement;
  private hudXpText!: HTMLSpanElement;
  private hudHeroCanvas!: HTMLCanvasElement;
  private hudHeroName!: HTMLSpanElement;
  private hudHpNumbers!: HTMLSpanElement;
  private hudHpFill!: HTMLDivElement;
  private hudSquadList!: HTMLDivElement;
  private hudTimer!: HTMLSpanElement;
  private hudKills!: HTMLSpanElement;
  private hudNextBoss!: HTMLDivElement;
  private hudCoopMeta!: HTMLDivElement;
  private hudReconnectBadge!: HTMLDivElement;
  private hudAimBtn!: HTMLButtonElement;
  private hudMuteBtn!: HTMLButtonElement;
  private hudPauseBtn!: HTMLButtonElement;
  private hudBossBar!: HTMLDivElement;
  private hudBossCanvas!: HTMLCanvasElement;
  private hudBossName!: HTMLSpanElement;
  private hudBossEnraged!: HTMLSpanElement;
  private hudBossAttack!: HTMLSpanElement;
  private hudBossFill!: HTMLDivElement;
  private hudBossHpText!: HTMLDivElement;
  private hudFusionBar!: HTMLDivElement;
  private hudStreakPill!: HTMLDivElement;
  private lastStreakPct = -1;
  private hudSpoonPill!: HTMLDivElement;
  private hudSpoonText!: HTMLSpanElement;
  private lastSpoons = -1;
  private hudSlotsStrip!: HTMLDivElement;
  private hudArtifactsStrip!: HTMLDivElement;

  // Menu animated preview canvases
  private menuPreviewCanvases: Array<{ heroId: HeroId; canvas: HTMLCanvasElement }> = [];

  // Dirty-checking cache for HUD DOM updates
  private lastFusionKey = '';
  private lastSlotsKey = '';
  private lastArtifactsKey = '';
  private lastSquadKey = '';
  private lastCoopMetaText = '';
  private lastTimerText = '';
  private lastKillsCount = -1;
  private lastLevel = -1;
  private lastXpRatio = -1;
  private lastHpKey = '';
  private lastNextBossText = '';
  private lastBossVisible = false;
  private lastBossKey = '';
  private lastHudHeroFrame = -1;
  private lastHudHeroId: HeroId | null = null;
  private lastBossSpriteKey = '';

  // Menu, Co-op, Pause & Debug UI state
  private menuView: MenuView = 'title';
  private selectedHeroDetail: HeroId | null = null;
  private selectedAbilityDetail: AbilityId | null = null;
  private confirmResetSave = false;
  private pauseTab: PauseTab = 'stats';
  private pauseConfirmAction: PauseConfirmAction = null;
  private debugUnlocked = false;

  // Co-op menu & lobby UI state
  private coopNickname = getNickname();
  private coopHeroId: HeroId = 'mage';
  private coopJoinCode = '';
  private coopServerOverride = getServerUrlOverride();
  private coopServerPanelOpen = getServerUrlOverride().length > 0;
  private coopErrorText = '';
  private coopCopyFeedbackTimer: ReturnType<typeof setTimeout> | null = null;
  private coopCodeCopied = false;
  private coopRoomState: RoomStatePayload | null = null;
  private coopConnectionState: NetConnectionState = 'disconnected';
  private coopUpgradeState: CoopUpgradeState | null = null;

  // UI animation loop
  private rafId: number | null = null;
  private lastAnimTime = 0;
  private previewAnimSec = 0;

  constructor(root: HTMLElement, game: GameEngine) {
    this.root = root;
    this.game = game;

    this.heroIconUrls = {
      mage: this.game.sprites.heroes.mage[0].toDataURL(),
      ranger: this.game.sprites.heroes.ranger[0].toDataURL(),
      knight: this.game.sprites.heroes.knight[0].toDataURL(),
      alchemist: this.game.sprites.heroes.alchemist[0].toDataURL(),
      mochi_brawler: this.game.sprites.heroes.mochi_brawler[0].toDataURL(),
      shinobi: this.game.sprites.heroes.shinobi[0].toDataURL(),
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

    this.buildHudDom();
    this.renderMainMenu();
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
      this.renderLiveUpgradeStrip();
      this.renderMainMenu();
    } else if (state === 'paused') {
      this.pauseConfirmAction = null;
      this.renderPauseModal();
    } else if (state === 'playing') {
      this.pauseConfirmAction = null;
      this.resetHudCaches();
      this.updateHud(true);
    }
    this.syncStateVisibility(state);
  }

  public handleAimModeChange(mode: AimMode): void {
    this.updateAimButtons(mode);
  }

  public handleLevelUp(choices: readonly LevelUpChoice[]): void {
    // Solo Offline center modal (never called in Co-op)
    this.renderLevelUpModal(choices);
    this.syncStateVisibility('levelup');
  }

  public handleBossChestCollected(choices: readonly ArtifactDef[]): void {
    // Solo Offline center modal (never called in Co-op)
    this.renderArtifactModal(choices);
    this.syncStateVisibility('artifact');
  }

  public handleGameOver(summary: RunStatsSnapshot): void {
    this.renderGameOverModal(summary);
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
      this.renderMainMenu();
    }
  }

  public handleCoopRoomState(roomState: RoomStatePayload): void {
    this.coopRoomState = roomState;
    this.coopErrorText = '';
    if (this.game.getState() === 'menu' && roomState.status === 'lobby') {
      this.menuView = 'coop_lobby';
      this.renderMainMenu();
    }
  }

  public handleCoopUpgradeChoices(upgrade: CoopUpgradeState | null): void {
    this.coopUpgradeState = upgrade;
    this.renderLiveUpgradeStrip();
    this.syncStateVisibility(this.game.getState());
  }

  public handleCoopPauseToggle(open: boolean): void {
    this.pauseConfirmAction = null;
    if (open) {
      this.renderPauseModal();
    }
    this.syncStateVisibility(this.game.getState());
  }

  public handleCoopMatchEnd(summary: CoopMatchEndSummary): void {
    this.coopUpgradeState = null;
    this.renderLiveUpgradeStrip();
    this.renderCoopMatchEndModal(summary);
    this.syncStateVisibility('gameover');
  }

  public handleCoopError(code: string, message: string): void {
    this.coopErrorText = trCoopError(code, message);
    if (this.game.getState() === 'menu') {
      this.renderMainMenu();
    }
  }

  public handleCoopReconnectFailed(reason: string): void {
    this.coopErrorText = trCoopError('RECONNECT_FAILED', reason);
    this.coopRoomState = null;
    this.coopUpgradeState = null;
    this.game.leaveCoopRoom();
    this.menuView = 'coop_menu';
    this.renderMainMenu();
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

  private toggleDebugUnlocked(): void {
    this.debugUnlocked = !this.debugUnlocked;
    const state = this.game.getState();
    if (state === 'paused' || this.game.isCoopPauseOpen()) {
      this.renderPauseModal();
    } else if (state === 'menu' && this.menuView === 'howto') {
      this.renderMainMenu();
    }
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
      this.toggleDebugUnlocked();
      return;
    }

    // Tab switches the pause menu between Stats and Fusions (desktop)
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
      this.pauseTab = this.pauseTab === 'stats' ? 'synergies' : 'stats';
      this.game.audio.playClick();
      this.renderPauseModal();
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
            this.renderLiveUpgradeStrip();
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
      this.renderLiveUpgradeStrip();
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

  private renderMainMenu(): void {
    this.menuPreviewCanvases = [];
    switch (this.menuView) {
      case 'title':
        this.renderTitleView();
        break;
      case 'class_select':
        this.renderClassSelectView();
        break;
      case 'coop_menu':
        this.renderCoopMenuView();
        break;
      case 'coop_lobby':
        this.renderCoopLobbyView();
        break;
      case 'records':
        this.renderRecordsView();
        break;
      case 'settings':
        this.renderSettingsView();
        break;
      case 'howto':
        this.renderHowToPlayView();
        break;
    }
  }

  private bindMenuPreviews(): void {
    const previewNodes = this.menuLayer.querySelectorAll<HTMLCanvasElement>('[data-hero-preview]');
    previewNodes.forEach((canvas) => {
      const heroId = canvas.dataset.heroPreview as HeroId;
      this.menuPreviewCanvases.push({ heroId, canvas });
    });
    this.drawMenuHeroPreviews(0);
  }

  private bindBackToTitle(): void {
    this.menuLayer.querySelector('[data-menu-back]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.confirmResetSave = false;
      this.selectedHeroDetail = null;
      this.selectedAbilityDetail = null;
      this.coopErrorText = '';
      if (this.game.isCoopMode()) {
        this.game.leaveCoopRoom();
      }
      this.menuView = 'title';
      this.renderMainMenu();
    });
  }

  private renderTitleView(): void {
    const muted = this.game.audio.isMuted();
    const aimMode = this.game.input.getAimMode();
    const lang = getLanguage();

    this.menuLayer.innerHTML = `
      <div class="modal-card title-modal-card">
        <div class="title-screen">
          <div class="title-badge-pill">${t('title.badge', '16x16 PIXEL-ART ROGUELITE')}</div>
          <h1 class="menu-title title-main-heading">PASTEL SURVIVORS</h1>
          <p class="menu-subtitle">${t('title.subtitle', '5 Heroes • 80 Abilities • 3 Fusion Slots • 5 Bosses • 1–4P Co-op')}</p>

          <div class="title-nav-stack">
            <button type="button" class="px-btn px-btn-primary title-nav-btn title-play-btn" data-menu-nav="class_select">
              ${t('title.playSolo', 'SOLO OFFLINE')}
            </button>
            <button type="button" class="px-btn px-btn-lavender title-nav-btn title-play-btn" data-menu-nav="coop_menu">
              ${t('title.playCoop', 'ONLINE CO-OP (1–4P)')}
            </button>
            <div class="title-secondary-row">
              <button type="button" class="px-btn px-btn-butter title-nav-btn" data-menu-nav="records">
                ${t('title.records', 'RECORDS')}
              </button>
              <button type="button" class="px-btn px-btn-blue title-nav-btn" data-menu-nav="settings">
                ${t('title.settings', 'SETTINGS')}
              </button>
            </div>
            <button type="button" class="px-btn px-btn-peach title-nav-btn" data-menu-nav="howto">
              ${t('title.howToPlay', 'HOW TO PLAY')}
            </button>
          </div>

          <div class="title-status-strip">
            <span class="px-pill">${aimMode === 'mouse' ? t('hud.aimMouse', 'AIM: MOUSE') : t('hud.aimAuto', 'AIM: AUTO')}</span>
            <span class="px-pill">${muted ? t('settings.soundOff', 'SFX: OFF') : t('settings.soundOn', 'SFX: ON')}</span>
            <button type="button" class="px-pill px-pill-btn" data-toggle-lang="1" title="Switch language / Сменить язык">
              ${lang === 'ru' ? '🌐 RU' : '🌐 EN'}
            </button>
          </div>
        </div>
      </div>
    `;

    const navBtns = this.menuLayer.querySelectorAll<HTMLButtonElement>('[data-menu-nav]');
    navBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.menuNav as MenuView;
        this.game.audio.unlock();
        this.game.audio.playClick();
        this.confirmResetSave = false;
        this.selectedHeroDetail = null;
        this.selectedAbilityDetail = null;
        this.coopErrorText = '';
        this.menuView = target;
        this.renderMainMenu();
      });
    });

    const langBtn = this.menuLayer.querySelector<HTMLButtonElement>('[data-toggle-lang]');
    langBtn?.addEventListener('click', () => {
      const next: Language = getLanguage() === 'ru' ? 'en' : 'ru';
      setLanguage(next);
      setLanguagePreference(next);
      this.updateAimButtons(this.game.input.getAimMode());
      this.updateMuteButtons(this.game.audio.isMuted());
      this.updateGraphicsButtons(this.game.getGraphicsQuality());
      this.resetHudCaches();
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.renderMainMenu();
    });
  }

  private renderCoopMenuView(): void {
    const ru = isRu();
    const isConnecting = this.coopConnectionState === 'connecting';
    const defaultUrl = resolveDefaultWsUrl();

    const heroPillsHtml = CLASS_LIST.map((cls) => {
      const selected = this.coopHeroId === cls.id;
      return `
        <button
          type="button"
          class="coop-hero-pill ${selected ? 'selected' : ''}"
          data-coop-pick-hero="${cls.id}"
          style="--hero-accent:${cls.accentColor}"
        >
          <canvas class="coop-hero-pill-canvas pixel-art" width="32" height="32" data-hero-preview="${cls.id}"></canvas>
          <span>${escapeHtml(trHeroName(cls.id, cls.name))}</span>
        </button>
      `;
    }).join('');

    this.menuLayer.innerHTML = `
      <div class="modal-card subview-compact-card">
        <div class="menu-header">
          <div class="subview-title-row">
            <button type="button" class="px-btn" data-menu-back>← ${t('common.back', 'BACK')}</button>
            <div class="menu-title-block">
              <h1 class="menu-title">${t('coop.title', 'ONLINE CO-OP')}</h1>
              <p class="menu-subtitle">${
                ru
                  ? 'Играйте в команде до 4 друзей — улучшения на лету, общие боссы и воскрешения'
                  : 'Team up with up to 4 friends — live personal upgrades, shared bosses & revives'
              }</p>
            </div>
          </div>
        </div>

        ${
          this.coopErrorText
            ? `<div class="coop-error-banner" role="alert">${escapeHtml(this.coopErrorText)}</div>`
            : ''
        }

        <div class="coop-form-card">
          <div class="coop-field-row">
            <label class="coop-field-label" for="coop-nickname-input">${ru ? 'НИКНЕЙМ ИГРОКА' : 'PLAYER NICKNAME'}</label>
            <input
              id="coop-nickname-input"
              type="text"
              class="px-input"
              maxlength="20"
              placeholder="${ru ? 'напр. МотиМаг' : 'e.g. MochiMage'}"
              value="${escapeHtml(this.coopNickname)}"
              autocomplete="nickname"
              data-coop-nickname
            />
          </div>

          <div class="coop-field-row">
            <span class="coop-field-label">${ru ? 'СТАРТОВЫЙ ГЕРОЙ (МОЖНО СМЕНИТЬ В ЛОББИ)' : 'STARTING HERO (CAN CHANGE IN LOBBY)'}</span>
            <div class="coop-hero-strip">
              ${heroPillsHtml}
            </div>
          </div>
        </div>

        <div class="coop-actions-grid">
          <div class="coop-action-box">
            <h3 class="coop-action-title">${ru ? 'СОЗДАТЬ КОМНАТУ' : 'HOST A NEW ROOM'}</h3>
            <p class="coop-action-desc">${
              ru
                ? 'Сгенерируйте 4-буквенный код комнаты и выберите темп игры в лобби.'
                : 'Generate a 4-character Room Code and pick pace mode in the lobby.'
            }</p>
            <button
              type="button"
              class="px-btn px-btn-primary coop-big-btn"
              data-coop-create
              ${isConnecting ? 'disabled' : ''}
            >
              ${isConnecting ? (ru ? 'ПОДКЛЮЧЕНИЕ...' : 'CONNECTING...') : ru ? 'СОЗДАТЬ КОМНАТУ' : 'CREATE ROOM'}
            </button>
          </div>

          <div class="coop-action-box">
            <h3 class="coop-action-title">${ru ? 'ВОЙТИ ПО КОДУ' : 'JOIN BY ROOM CODE'}</h3>
            <p class="coop-action-desc">${
              ru ? 'Введите 4-буквенный код комнаты хоста, чтобы присоединиться.' : "Enter your host's 4-letter Room Code to join their squad."
            }</p>
            <div class="coop-join-row">
              <input
                type="text"
                class="px-input coop-code-input"
                maxlength="${ROOM_CODE_LENGTH}"
                placeholder="ABCD"
                value="${escapeHtml(this.coopJoinCode)}"
                spellcheck="false"
                autocapitalize="characters"
                data-coop-code-input
              />
              <button
                type="button"
                class="px-btn px-btn-lavender coop-big-btn"
                data-coop-join
                ${isConnecting ? 'disabled' : ''}
              >
                ${isConnecting ? '...' : ru ? 'ВОЙТИ' : 'JOIN ROOM'}
              </button>
            </div>
          </div>
        </div>

        <details class="coop-server-details" ${this.coopServerPanelOpen ? 'open' : ''} data-coop-server-details>
          <summary class="coop-server-summary">
            <span>${ru ? 'Свой URL сервера (необязательно)' : 'Server URL Override (Optional / Mobile Testing)'}</span>
            <span class="px-pill">${this.coopServerOverride ? (ru ? 'СВОЙ' : 'CUSTOM') : ru ? 'ПО УМОЛЧАНИЮ' : 'DEFAULT'}</span>
          </summary>
          <div class="coop-server-body">
            <div class="coop-server-default-hint">${ru ? 'По умолчанию:' : 'Default:'} <code>${escapeHtml(defaultUrl)}</code></div>
            <div class="coop-server-input-row">
              <input
                type="url"
                class="px-input"
                placeholder="${escapeHtml(defaultUrl)}"
                value="${escapeHtml(this.coopServerOverride)}"
                spellcheck="false"
                data-coop-server-input
              />
              <button type="button" class="px-btn" data-coop-server-reset>${ru ? 'СБРОС' : 'RESET'}</button>
            </div>
          </div>
        </details>
      </div>
    `;

    this.bindMenuPreviews();
    this.bindBackToTitle();

    const nickInput = this.menuLayer.querySelector<HTMLInputElement>('[data-coop-nickname]');
    nickInput?.addEventListener('input', () => {
      this.coopNickname = nickInput.value.slice(0, 20);
      setNickname(this.coopNickname);
    });

    const heroBtns = this.menuLayer.querySelectorAll<HTMLButtonElement>('[data-coop-pick-hero]');
    heroBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.audio.playClick();
        this.coopHeroId = btn.dataset.coopPickHero as HeroId;
        heroBtns.forEach((b) =>
          b.classList.toggle('selected', b.dataset.coopPickHero === this.coopHeroId)
        );
      });
    });

    const codeInput = this.menuLayer.querySelector<HTMLInputElement>('[data-coop-code-input]');
    codeInput?.addEventListener('input', () => {
      const cleaned = codeInput.value
        .toUpperCase()
        .split('')
        .filter((ch) => ROOM_CODE_ALPHABET.includes(ch))
        .join('')
        .slice(0, ROOM_CODE_LENGTH);
      codeInput.value = cleaned;
      this.coopJoinCode = cleaned;
    });
    codeInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && this.coopJoinCode.length === ROOM_CODE_LENGTH) {
        this.triggerJoinRoom();
      }
    });

    const detailsEl = this.menuLayer.querySelector<HTMLDetailsElement>('[data-coop-server-details]');
    detailsEl?.addEventListener('toggle', () => {
      this.coopServerPanelOpen = detailsEl.open;
    });

    const serverInput = this.menuLayer.querySelector<HTMLInputElement>('[data-coop-server-input]');
    serverInput?.addEventListener('input', () => {
      this.coopServerOverride = serverInput.value.trim();
      setServerUrlOverride(this.coopServerOverride);
    });

    this.menuLayer.querySelector('[data-coop-server-reset]')?.addEventListener('click', () => {
      this.game.audio.playClick();
      this.coopServerOverride = '';
      setServerUrlOverride('');
      if (serverInput) serverInput.value = '';
      this.renderMainMenu();
    });

    this.menuLayer.querySelector('[data-coop-create]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.coopErrorText = '';
      setNickname(this.coopNickname);
      this.game.createCoopRoom({
        heroId: this.coopHeroId,
        paceMode: 'coop_pace',
        name: this.coopNickname || undefined,
        serverUrl: this.coopServerOverride || undefined,
      });
    });

    this.menuLayer.querySelector('[data-coop-join]')?.addEventListener('click', () => {
      this.triggerJoinRoom();
    });
  }

  private triggerJoinRoom(): void {
    this.game.audio.unlock();
    this.game.audio.playClick();
    this.coopErrorText = '';
    setNickname(this.coopNickname);
    this.game.joinCoopRoom({
      roomCode: this.coopJoinCode,
      heroId: this.coopHeroId,
      name: this.coopNickname || undefined,
      serverUrl: this.coopServerOverride || undefined,
    });
  }

  private renderCoopLobbyView(): void {
    const ru = isRu();
    const room = this.coopRoomState ?? this.game.getCoopRoomState();
    if (!room) {
      this.menuView = 'coop_menu';
      this.renderCoopMenuView();
      return;
    }

    const myPlayerId = this.game.net.getPlayerId();
    const isHost = this.game.net.getIsHost();
    const myEntry = room.players.find((p) => p.playerId === myPlayerId);
    const myHeroId: HeroId = myEntry?.heroId ?? this.coopHeroId;
    const myReady = myEntry?.ready ?? false;

    const allOthersReady = room.players.every((p) => p.isHost || p.ready);
    const isSoloTestStart = room.players.length === 1;
    const canStartMatch = isHost && (isSoloTestStart || allOthersReady);

    const slotsHtml: string[] = [];
    for (let slotNum = 1; slotNum <= MAX_ROOM_PLAYERS; slotNum++) {
      const player = room.players.find((p) => p.slotId === slotNum);
      if (player) {
        const cls = CLASSES[player.heroId];
        const heroName = trHeroName(cls.id, cls.name);
        const heroTitle = trHeroTitle(cls.id, cls.title);
        const isMe = player.playerId === myPlayerId;
        const readyBadge = player.ready
          ? `<span class="lobby-ready-badge ready">${ru ? '✓ ГОТОВ' : '✓ READY'}</span>`
          : player.isHost && isSoloTestStart
          ? `<span class="lobby-ready-badge host-solo">${ru ? 'ГОТОВ К ТЕСТУ' : 'READY TO TEST'}</span>`
          : `<span class="lobby-ready-badge waiting">${ru ? 'НЕ ГОТОВ' : 'NOT READY'}</span>`;

        slotsHtml.push(`
          <div class="lobby-slot filled ${isMe ? 'is-me' : ''} ${player.ready ? 'is-ready' : ''}">
            <div class="lobby-slot-avatar" style="background:${cls.accentColor}">
              <canvas class="lobby-slot-canvas pixel-art" width="32" height="32" data-hero-preview="${player.heroId}"></canvas>
            </div>
            <div class="lobby-slot-info">
              <div class="lobby-slot-name-row">
                <span class="lobby-slot-name">${escapeHtml(player.name)}</span>
                ${isMe ? `<span class="px-pill lobby-you-pill">${ru ? 'ВЫ' : 'YOU'}</span>` : ''}
                ${player.isHost ? `<span class="px-pill lobby-host-pill">${ru ? '★ ХОСТ' : '★ HOST'}</span>` : ''}
              </div>
              <div class="lobby-slot-class">${escapeHtml(heroName)} — ${escapeHtml(heroTitle)}</div>
              <div class="lobby-slot-status-row">
                ${readyBadge}
                ${!player.connected ? '<span class="px-pill" style="background:var(--coral)">DC</span>' : ''}
              </div>
            </div>
          </div>
        `);
      } else {
        slotsHtml.push(`
          <div class="lobby-slot empty">
            <div class="lobby-slot-empty-num">P${slotNum}</div>
            <div class="lobby-slot-empty-text">${ru ? 'ОЖИДАНИЕ ИГРОКА...' : 'WAITING FOR PLAYER...'}</div>
          </div>
        `);
      }
    }

    const classPickerHtml = CLASS_LIST.map((cls) => {
      const selected = myHeroId === cls.id;
      return `
        <button
          type="button"
          class="coop-hero-pill ${selected ? 'selected' : ''}"
          data-lobby-class="${cls.id}"
          style="--hero-accent:${cls.accentColor}"
        >
          <canvas class="coop-hero-pill-canvas pixel-art" width="32" height="32" data-hero-preview="${cls.id}"></canvas>
          <span>${escapeHtml(trHeroName(cls.id, cls.name))}</span>
        </button>
      `;
    }).join('');

    const paceHtml = isHost
      ? `
        <div class="lobby-pace-toggle">
          <button
            type="button"
            class="px-btn ${room.paceMode === 'coop_pace' ? 'px-btn-primary' : ''}"
            data-lobby-pace="coop_pace"
          >
            ${ru ? 'КООП 20М' : 'CO-OP 20M'}
          </button>
          <button
            type="button"
            class="px-btn ${room.paceMode === 'standard' ? 'px-btn-blue' : ''}"
            data-lobby-pace="standard"
          >
            ${ru ? 'СТАНДАРТ 30М' : 'STANDARD 30M'}
          </button>
        </div>
      `
      : `
        <span class="px-pill" style="background:${room.paceMode === 'coop_pace' ? 'var(--mint)' : 'var(--baby-blue)'}">
          ${ru ? 'ТЕМП:' : 'PACE:'} ${room.paceMode === 'coop_pace' ? (ru ? 'КООП 20М' : 'CO-OP 20M') : ru ? 'СТАНДАРТ 30М' : 'STANDARD 30M'}
        </span>
      `;

    this.menuLayer.innerHTML = `
      <div class="modal-card subview-compact-card">
        <div class="menu-header">
          <div class="subview-title-row">
            <button type="button" class="px-btn px-btn-coral" data-lobby-leave>← ${ru ? 'ВЫЙТИ' : 'LEAVE'}</button>
            <div class="menu-title-block">
              <h1 class="menu-title">${ru ? 'ЛОББИ КООПА' : 'CO-OP LOBBY'}</h1>
              <p class="menu-subtitle">${room.players.length}/${MAX_ROOM_PLAYERS} ${ru ? 'игроков в комнате' : 'Players Joined'}</p>
            </div>
          </div>

          <div class="lobby-code-card">
            <span class="lobby-code-label">${ru ? 'КОД КОМНАТЫ' : 'ROOM CODE'}</span>
            <span class="lobby-code-value">${escapeHtml(room.roomCode)}</span>
            <button type="button" class="px-btn px-btn-butter lobby-copy-btn" data-lobby-copy>
              ${this.coopCodeCopied ? (ru ? '✓ СКОПИРОВАНО!' : '✓ COPIED!') : ru ? 'КОПИРОВАТЬ' : 'COPY CODE'}
            </button>
          </div>
        </div>

        ${
          this.coopErrorText
            ? `<div class="coop-error-banner" role="alert">${escapeHtml(this.coopErrorText)}</div>`
            : ''
        }

        <div class="lobby-slots-grid">
          ${slotsHtml.join('')}
        </div>

        <div class="lobby-controls-bar">
          <div class="lobby-control-group">
            <span class="coop-field-label">${ru ? 'ВАШ ГЕРОЙ' : 'YOUR HERO'}</span>
            <div class="coop-hero-strip">
              ${classPickerHtml}
            </div>
          </div>

          <div class="lobby-control-group">
            <span class="coop-field-label">${ru ? 'ТЕМП МАТЧА' : 'MATCH PACE'}</span>
            ${paceHtml}
          </div>
        </div>

        <div class="lobby-footer">
          <button
            type="button"
            class="px-btn ${myReady ? 'px-btn-primary' : 'px-btn-butter'} lobby-action-btn"
            data-lobby-ready
          >
            ${myReady ? (ru ? '✓ ГОТОВ (НАЖМИТЕ ДЛЯ ОТМЕНЫ)' : '✓ READY (TAP TO UNREADY)') : ru ? 'ГОТОВ' : 'READY UP'}
          </button>

          ${
            isHost
              ? `
            <button
              type="button"
              class="px-btn px-btn-lavender lobby-action-btn lobby-start-btn"
              data-lobby-start
              ${canStartMatch ? '' : 'disabled'}
            >
              ${isSoloTestStart ? (ru ? 'НАЧАТЬ СОЛО-ТЕСТ КООПА' : 'START SOLO CO-OP TEST') : ru ? 'НАЧАТЬ МАТЧ' : 'START MATCH'}
            </button>
          `
              : `<div class="lobby-wait-note">${ru ? 'Ожидание, пока хост начнёт матч...' : 'Waiting for Host to start the match...'}</div>`
          }
        </div>
        ${
          isHost && !canStartMatch
            ? `<div class="lobby-hint-line">${ru ? 'Все союзники должны нажать «Готов» перед началом.' : 'All joined teammates must click Ready before starting.'}</div>`
            : isHost && isSoloTestStart
            ? `<div class="lobby-hint-line">${ru ? `Поделитесь кодом <strong>${escapeHtml(room.roomCode)}</strong> (до 4 игроков) или начните сейчас для 1-игрового теста.` : `Share code <strong>${escapeHtml(room.roomCode)}</strong> for up to 4 players, or start now for 1-player online testing.`}</div>`
            : ''
        }
      </div>
    `;

    this.bindMenuPreviews();

    this.menuLayer.querySelector('[data-lobby-leave]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.coopRoomState = null;
      this.coopErrorText = '';
      this.game.leaveCoopRoom();
      this.menuView = 'coop_menu';
      this.renderMainMenu();
    });

    this.menuLayer.querySelector('[data-lobby-copy]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      const code = room.roomCode;
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(code).catch(() => {});
      } else {
        const temp = document.createElement('textarea');
        temp.value = code;
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        try {
          document.execCommand('copy');
        } catch {
          // Ignore fallback errors
        }
        document.body.removeChild(temp);
      }
      this.coopCodeCopied = true;
      if (this.coopCopyFeedbackTimer) clearTimeout(this.coopCopyFeedbackTimer);
      this.coopCopyFeedbackTimer = setTimeout(() => {
        this.coopCodeCopied = false;
        if (this.menuView === 'coop_lobby' && this.game.getState() === 'menu') {
          this.renderMainMenu();
        }
      }, 1800);
      this.renderMainMenu();
    });

    const classBtns = this.menuLayer.querySelectorAll<HTMLButtonElement>('[data-lobby-class]');
    classBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const heroId = btn.dataset.lobbyClass as HeroId;
        this.coopHeroId = heroId;
        this.game.audio.unlock();
        this.game.audio.playClick();
        this.game.net.selectClass(heroId);
      });
    });

    const paceBtns = this.menuLayer.querySelectorAll<HTMLButtonElement>('[data-lobby-pace]');
    paceBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const pace = btn.dataset.lobbyPace as RoomPaceMode;
        this.game.audio.unlock();
        this.game.audio.playClick();
        this.game.net.setPaceMode(pace);
      });
    });

    this.menuLayer.querySelector('[data-lobby-ready]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.game.net.toggleReady();
    });

    this.menuLayer.querySelector('[data-lobby-start]')?.addEventListener('click', () => {
      if (!canStartMatch) return;
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.coopErrorText = '';
      this.game.net.startMatch();
    });
  }

  private renderSynergyBranchesHtml(syn: SynergyDef, activeBranchId?: EvolutionBranchId): string {
    const ru = isRu();
    const [branchA, branchB] = getEvolutionBranchesForSynergy(syn.id);
    return `
      <div class="syn-branches-grid">
        ${[branchA, branchB]
          .map((br) => {
            const isPicked = activeBranchId === br.id;
            const bName = trBranchName(syn.id, br.branch, br.name);
            const bDesc = trBranchDesc(syn.id, br.branch, br.description);
            const roleLabel = ru
              ? br.role === 'SWARM'
                ? 'РОЙ'
                : br.role === 'BOSS'
                ? 'БОСС'
                : 'КОМАНДА'
              : br.role;
            return `
              <div class="syn-branch-card ${isPicked ? 'active-branch' : ''}">
                <div class="syn-branch-header">
                  <span class="syn-branch-letter">${ru ? 'ВЕТКА' : 'PATH'} ${br.branch}</span>
                  <span class="branch-role-badge role-${br.role.toLowerCase()}">${roleLabel}</span>
                  <span class="syn-branch-name">${escapeHtml(bName)}</span>
                </div>
                <div class="syn-branch-desc">${escapeHtml(bDesc)}</div>
                <div class="syn-branch-passive">★ ${escapeHtml(trStatLabel(br.bonusPassive.label))}</div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  private renderAbilityDetailHtml(heroId: HeroId): string {
    const ru = isRu();
    const cls = CLASSES[heroId];
    if (!this.selectedAbilityDetail) {
      return `
        <div class="ability-detail-hint">
          ${
            ru
              ? 'Нажмите на любую иконку способности выше, чтобы увидеть её описание, пассивки 5/10 ур. и ветки слияний.'
              : 'Tap any ability icon above to inspect its description, Lv 5 / Lv 10 passives, and branching synergies.'
          }
        </div>
      `;
    }

    const ab = getAbilityDef(this.selectedAbilityDetail);
    const abName = trAbilityName(ab.id, ab.name);
    const abDesc = trAbilityDesc(ab.id, ab.description);
    const abLv5 = trAbilityPassive(ab.id, 'lv5', ab.lv5Passive.label);
    const abLv10 = trAbilityPassive(ab.id, 'lv10', ab.lv10Passive.label);
    const abIcon = this.game.sprites.iconUrls[ab.iconId];
    const classSynergies = getSynergiesForClass(cls.id);
    const matchingSynergies = classSynergies.filter((s) => s.requires.includes(ab.id));

    const synergiesHtml = matchingSynergies
      .map((syn) => {
        const partnerId = syn.requires[0] === ab.id ? syn.requires[1] : syn.requires[0];
        const partner = getAbilityDef(partnerId);
        const partnerName = trAbilityName(partner.id, partner.name);
        const synName = trSynergyName(syn.id, syn.name);
        return `
          <div class="ability-detail-synergy-row">
            <div class="ability-detail-syn-formula">
              <span class="syn-part owned">
                <img class="pixel-art" src="${abIcon}" alt="${escapeHtml(abName)}" />
                <span>${escapeHtml(abName)}</span>
              </span>
              <span class="syn-op">+</span>
              <span class="syn-part">
                <img class="pixel-art" src="${this.game.sprites.iconUrls[partner.iconId]}" alt="${escapeHtml(partnerName)}" />
                <span>${escapeHtml(partnerName)}</span>
              </span>
              <span class="syn-op">=</span>
              <span class="syn-part result">
                <img class="pixel-art" src="${this.game.sprites.iconUrls[syn.iconId]}" alt="${escapeHtml(synName)}" />
                <span>${escapeHtml(synName)}</span>
              </span>
            </div>
            ${this.renderSynergyBranchesHtml(syn)}
          </div>
        `;
      })
      .join('');

    return `
      <div class="ability-detail-panel" data-ability-detail-panel>
        <div class="ability-detail-header">
          <div class="ability-detail-icon-box" style="background:${ab.color}">
            <img class="pixel-art" src="${abIcon}" alt="${escapeHtml(abName)}" />
          </div>
          <div class="ability-detail-heading">
            <div class="ability-detail-title-row">
              <h4>${escapeHtml(abName)}</h4>
              ${ab.id === cls.startingAbilityId ? `<span class="px-pill" style="background:var(--butter)">${ru ? 'СТАРТОВАЯ' : 'SIGNATURE'}</span>` : ''}
              ${this.renderFlavorChipsHtml([ABILITY_FLAVORS[ab.id]])}
              ${
                ab.behavior === 'passive'
                  ? ''
                  : `<span class="px-pill" title="${
                      ru
                        ? 'Доля вашего Сахара (плоского урона за удар), добавляемая к каждому попаданию'
                        : 'Share of your Sugar (flat per-hit damage) this ability adds to each hit'
                    }">${ru ? 'САХАР' : 'SUGAR'} ×${getSugarRatio(ab).toFixed(2)}</span>`
              }
            </div>
            <p class="ability-detail-desc">${escapeHtml(abDesc)}</p>
          </div>
        </div>

        <div class="ability-detail-passives">
          <div class="ability-passive-pill">
            <span class="ability-passive-lv">${ru ? 'ПАССИВКА УР. 5' : 'LV 5 PASSIVE'}</span>
            <span>${escapeHtml(abLv5)}</span>
          </div>
          <div class="ability-passive-pill">
            <span class="ability-passive-lv">${ru ? 'ПАССИВКА УР. 10' : 'LV 10 PASSIVE'}</span>
            <span>${escapeHtml(abLv10)}</span>
          </div>
        </div>

        <div class="ability-detail-synergies">
          <div class="ability-detail-section-label">${ru ? 'Возможные слияния (Ур. 10 + Ур. 10)' : 'Possible Synergies (Lv 10 + Lv 10)'}</div>
          ${synergiesHtml || `<div class="ability-detail-syn-desc">${ru ? 'Слияния недоступны.' : 'No synergies available.'}</div>`}
        </div>
      </div>
    `;
  }

  private renderHeroDetailModalHtml(heroId: HeroId): string {
    const ru = isRu();
    const cls = CLASSES[heroId];
    const heroName = trHeroName(cls.id, cls.name);
    const heroTitle = trHeroTitle(cls.id, cls.title);
    const sig = getAbilityDef(cls.startingAbilityId);
    const sigName = trAbilityName(sig.id, sig.name);
    const sigDesc = trAbilityDesc(sig.id, sig.description);
    const sigIcon = this.game.sprites.iconUrls[sig.iconId];
    const best = getBestRun(cls.id);
    const armorPct = Math.round(cls.baseStats.armor * 100);
    const critPct = Math.round(cls.baseStats.critChance * 100);
    const classAbilities = getAbilitiesForClass(cls.id);

    const bestSummary =
      best.runsPlayed > 0
        ? ru
          ? `Рекорд: ${formatTime(best.bestTimeSec)} • Ур. ${best.bestLevel} • ${best.bestKills} убийств • ${best.bestBosses} боссов`
          : `Best: ${formatTime(best.bestTimeSec)} • LV ${best.bestLevel} • ${best.bestKills} Kills • ${best.bestBosses} Bosses`
        : ru
        ? 'Забегов пока нет'
        : 'No runs recorded yet';

    const abilityTilesHtml = classAbilities
      .map((ab) => {
        const abName = trAbilityName(ab.id, ab.name);
        const iconUrl = this.game.sprites.iconUrls[ab.iconId];
        const isSelected = this.selectedAbilityDetail === ab.id;
        const isSig = ab.id === cls.startingAbilityId;
        return `
          <button
            type="button"
            class="hero-ability-tile ${isSelected ? 'selected' : ''} ${isSig ? 'signature' : ''}"
            data-inspect-ability="${ab.id}"
            title="${escapeHtml(abName)}"
          >
            ${isSig ? `<span class="hero-ability-sig-dot" title="${ru ? 'Стартовая способность' : 'Signature Ability'}">★</span>` : ''}
            ${this.renderFlavorPipsHtml([ABILITY_FLAVORS[ab.id]])}
            <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(abName)}" />
            <span class="hero-ability-tile-name">${escapeHtml(abName)}</span>
          </button>
        `;
      })
      .join('');

    return `
      <div class="hero-detail-backdrop" data-hero-detail-modal>
        <div class="hero-detail-window">
          <div class="hero-detail-header">
            <div class="class-card-top">
              <div class="class-preview-box" style="background:${cls.accentColor}">
                <canvas class="class-preview-canvas pixel-art" width="32" height="32" data-hero-preview="${cls.id}"></canvas>
              </div>
              <div class="class-name-wrap">
                <div class="class-name-row">
                  <h2 class="class-name">${escapeHtml(heroName)}</h2>
                  ${heroRoleBadgeHtml(cls.id)}
                </div>
                <div class="class-title">${escapeHtml(heroTitle)}</div>
                <div class="hero-detail-best-line">${bestSummary}</div>
              </div>
            </div>
            <button type="button" class="px-btn" data-close-hero-detail>✕ ${ru ? 'ЗАКРЫТЬ' : 'CLOSE'}</button>
          </div>

          <p class="class-desc">${escapeHtml(trHeroDesc(cls.id, cls.description))}</p>
          ${ru ? '' : `<div class="hero-role-summary-pill">${escapeHtml(cls.roleSummary)}</div>`}

          <div class="class-stats-grid">
            <div class="class-stat-pill"><span>HP</span><span>${cls.baseStats.maxHp}</span></div>
            <div class="class-stat-pill"><span>${ru ? 'СКОР' : 'SPD'}</span><span>${cls.baseStats.moveSpeed}</span></div>
            <div class="class-stat-pill"><span>${ru ? 'СБОР' : 'PCK'}</span><span>${cls.baseStats.pickupRadius}</span></div>
            <div class="class-stat-pill"><span>${ru ? 'БРОН' : 'ARM'}</span><span>${armorPct}%</span></div>
            <div class="class-stat-pill"><span>${ru ? 'КРИТ' : 'CRIT'}</span><span>${critPct}%</span></div>
            <div class="class-stat-pill"><span>${ru ? 'РЕГЕН' : 'REGEN'}</span><span>${cls.baseStats.hpRegen}/${ru ? 'с' : 's'}</span></div>
          </div>

          <div class="class-sig-box">
            <img class="pixel-art" src="${sigIcon}" alt="${escapeHtml(sigName)}" />
            <div class="class-sig-text">
              <span class="class-sig-label">${ru ? 'Стартовая способность' : 'Signature Starting Ability'}</span>
              <span class="class-sig-name">${escapeHtml(sigName)} — <span style="font-weight:600;color:var(--text-muted)">${escapeHtml(sigDesc)}</span></span>
            </div>
          </div>

          <div class="hero-abilities-section">
            <div class="hero-abilities-header">
              <span>${ru ? 'Способности' : 'Abilities'}</span>
              <span class="px-pill">${classAbilities.length} ${ru ? 'СПОСОБНОСТЕЙ' : 'ABILITIES'}</span>
            </div>
            <div class="hero-abilities-grid">
              ${abilityTilesHtml}
            </div>
            <div data-ability-detail-container>
              ${this.renderAbilityDetailHtml(cls.id)}
            </div>
          </div>

          <div class="hero-detail-footer">
            <button type="button" class="px-btn" data-close-hero-detail>${ru ? 'НАЗАД' : 'BACK'}</button>
            <button type="button" class="px-btn px-btn-primary hero-detail-play-btn" data-start-hero="${cls.id}">
              ${ru ? 'ИГРАТЬ:' : 'PLAY'} ${escapeHtml(heroName.toUpperCase())}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private renderClassSelectView(): void {
    const ru = isRu();
    const muted = this.game.audio.isMuted();
    const aimMode = this.game.input.getAimMode();

    const tilesHtml = CLASS_LIST.map((cls) => {
      const best = getBestRun(cls.id);
      const isSelected = this.selectedHeroDetail === cls.id;
      return `
        <button
          type="button"
          class="hero-select-tile ${isSelected ? 'selected' : ''}"
          data-select-hero="${cls.id}"
        >
          <div class="hero-tile-avatar" style="background:${cls.accentColor}">
            <canvas class="class-preview-canvas pixel-art" width="32" height="32" data-hero-preview="${cls.id}"></canvas>
          </div>
          <div class="hero-tile-name">${escapeHtml(trHeroName(cls.id, cls.name))}</div>
          ${heroRoleBadgeHtml(cls.id)}
          <div class="hero-tile-title">${escapeHtml(trHeroTitle(cls.id, cls.title))}</div>
          <div class="hero-tile-meta">
            ${
              best.runsPlayed > 0
                ? `${ru ? 'Лучш.' : 'Best'} ${formatTime(best.bestTimeSec)} • ${ru ? 'Ур.' : 'LV'} ${best.bestLevel}`
                : ru
                ? 'Нажмите для деталей'
                : 'Tap to inspect'
            }
          </div>
        </button>
      `;
    }).join('');

    const detailModalHtml = this.selectedHeroDetail
      ? this.renderHeroDetailModalHtml(this.selectedHeroDetail)
      : '';

    this.menuLayer.innerHTML = `
      <div class="modal-card subview-compact-card">
        <div class="menu-header">
          <div class="subview-title-row">
            <button type="button" class="px-btn" data-menu-back>← ${t('common.back', 'BACK')}</button>
            <div class="menu-title-block">
              <h1 class="menu-title">${t('heroSelect.title', 'CHOOSE YOUR HERO')}</h1>
              <p class="menu-subtitle">${
                ru
                  ? 'Нажмите на героя, чтобы увидеть характеристики, способности и слияния'
                  : 'Tap a hero to inspect stats, abilities, and synergies'
              }</p>
            </div>
          </div>
          <div class="menu-header-actions">
            <button type="button" class="px-btn ${aimMode === 'mouse' ? 'px-btn-blue' : ''}" data-menu-aim>
              ${aimMode === 'mouse' ? t('hud.aimMouse', 'AIM: MOUSE') : t('hud.aimAuto', 'AIM: AUTO')}
            </button>
            <button type="button" class="px-btn ${muted ? 'px-btn-coral' : 'px-btn-butter'}" data-menu-mute>
              ${muted ? t('settings.soundOff', 'SFX: OFF') : t('settings.soundOn', 'SFX: ON')}
            </button>
          </div>
        </div>

        <div class="hero-tile-grid">
          ${tilesHtml}
        </div>

        <div class="menu-footer-hint">
          ${
            ru
              ? 'ПК: WASD / Стрелки — движение • M — прицел • ESC / P — пауза &nbsp;|&nbsp; Мобильные: касайтесь и ведите для джойстика'
              : 'Desktop: WASD / Arrows to move • M Aim Mode • ESC / P Pause &nbsp;|&nbsp; Mobile: Touch & drag anywhere for floating joystick'
          }
        </div>

        ${detailModalHtml}
      </div>
    `;

    this.bindMenuPreviews();
    this.bindBackToTitle();

    // Bind Hero Tile taps to open Hero Detail Window
    const tileBtns = this.menuLayer.querySelectorAll<HTMLButtonElement>('[data-select-hero]');
    tileBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const heroId = btn.dataset.selectHero as HeroId;
        this.game.audio.unlock();
        this.game.audio.playClick();
        this.selectedHeroDetail = heroId;
        this.selectedAbilityDetail = null;
        this.renderMainMenu();
      });
    });

    // Bind Close Hero Detail buttons & backdrop click
    const closeBtns = this.menuLayer.querySelectorAll<HTMLButtonElement>('[data-close-hero-detail]');
    closeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.game.audio.playClick();
        this.selectedHeroDetail = null;
        this.selectedAbilityDetail = null;
        this.renderMainMenu();
      });
    });

    const detailBackdrop = this.menuLayer.querySelector<HTMLDivElement>('[data-hero-detail-modal]');
    detailBackdrop?.addEventListener('click', (e) => {
      if (e.target === detailBackdrop) {
        this.game.audio.playClick();
        this.selectedHeroDetail = null;
        this.selectedAbilityDetail = null;
        this.renderMainMenu();
      }
    });

    // Bind 5x2 Ability icon taps (update in-place so modal scroll position never snaps back)
    const abilityBtns = this.menuLayer.querySelectorAll<HTMLButtonElement>('[data-inspect-ability]');
    const detailContainer = this.menuLayer.querySelector<HTMLDivElement>('[data-ability-detail-container]');
    abilityBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const abId = btn.dataset.inspectAbility as AbilityId;
        this.game.audio.unlock();
        this.game.audio.playClick();
        this.selectedAbilityDetail = this.selectedAbilityDetail === abId ? null : abId;

        abilityBtns.forEach((b) => {
          b.classList.toggle('selected', b.dataset.inspectAbility === this.selectedAbilityDetail);
        });
        if (detailContainer && this.selectedHeroDetail) {
          detailContainer.innerHTML = this.renderAbilityDetailHtml(this.selectedHeroDetail);
        }
      });
    });

    // Bind Start Class button inside Hero Detail Window
    const startBtns = this.menuLayer.querySelectorAll<HTMLButtonElement>('[data-start-hero]');
    startBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const heroId = btn.dataset.startHero as HeroId;
        this.game.audio.unlock();
        this.game.audio.playClick();
        this.selectedHeroDetail = null;
        this.selectedAbilityDetail = null;
        this.resetHudCaches();
        this.game.startRun(heroId);
      });
    });

    // Bind Menu Aim & Mute toggles
    const aimBtn = this.menuLayer.querySelector<HTMLButtonElement>('[data-menu-aim]');
    aimBtn?.addEventListener('click', () => {
      this.game.audio.unlock();
      const next = this.game.input.toggleAimMode();
      this.updateAimButtons(next);
    });

    const muteBtn = this.menuLayer.querySelector<HTMLButtonElement>('[data-menu-mute]');
    muteBtn?.addEventListener('click', () => {
      this.game.audio.toggleMute();
      this.updateMuteButtons(this.game.audio.isMuted());
    });
  }

  private renderRecordsView(): void {
    const ru = isRu();
    const allRuns = getAllBestRuns();
    const totalRuns = CLASS_LIST.reduce((acc, cls) => acc + allRuns[cls.id].runsPlayed, 0);

    const rowsHtml = CLASS_LIST.map((cls) => {
      const rec = allRuns[cls.id];
      const heroName = trHeroName(cls.id, cls.name);
      return `
        <div class="record-card">
          <div class="class-card-top">
            <div class="class-preview-box" style="background:${cls.accentColor}">
              <canvas class="class-preview-canvas pixel-art" width="32" height="32" data-hero-preview="${cls.id}"></canvas>
            </div>
            <div class="class-name-wrap">
              <h2 class="class-name">${escapeHtml(heroName)}</h2>
              <div class="class-title">${ru ? `Забегов: ${rec.runsPlayed}` : `${rec.runsPlayed} ${rec.runsPlayed === 1 ? 'Run' : 'Runs'} Played`}</div>
            </div>
          </div>
          <div class="record-stats-grid">
            <div class="stat-row"><span class="stat-label">${ru ? 'Лучшее время' : 'Best Time'}</span><span class="stat-val">${formatTime(rec.bestTimeSec)}</span></div>
            <div class="stat-row"><span class="stat-label">${ru ? 'Макс. уровень' : 'Best Level'}</span><span class="stat-val">${ru ? 'Ур.' : 'LV'} ${rec.bestLevel}</span></div>
            <div class="stat-row"><span class="stat-label">${ru ? 'Макс. убийств' : 'Most Kills'}</span><span class="stat-val">${rec.bestKills}</span></div>
            <div class="stat-row"><span class="stat-label">${ru ? 'Боссов повержено' : 'Bosses Slain'}</span><span class="stat-val">${rec.bestBosses}</span></div>
          </div>
        </div>
      `;
    }).join('');

    this.menuLayer.innerHTML = `
      <div class="modal-card">
        <div class="menu-header">
          <div class="subview-title-row">
            <button type="button" class="px-btn" data-menu-back>← ${ru ? 'НАЗАД' : 'BACK'}</button>
            <div class="menu-title-block">
              <h1 class="menu-title">${ru ? 'ЛИЧНЫЕ РЕКОРДЫ' : 'BEST RECORDS'}</h1>
              <p class="menu-subtitle">${
                ru
                  ? `Лучшие забеги сохраняются локально (всего забегов: ${totalRuns})`
                  : `Personal bests saved locally (${totalRuns} total ${totalRuns === 1 ? 'run' : 'runs'})`
              }</p>
            </div>
          </div>
        </div>

        <div class="records-grid">
          ${rowsHtml}
        </div>
      </div>
    `;

    this.bindMenuPreviews();
    this.bindBackToTitle();
  }

  private renderSettingsView(): void {
    const muted = this.game.audio.isMuted();
    const aimMode = this.game.input.getAimMode();
    const graphics = this.game.getGraphicsQuality();
    const lang = getLanguage();

    const resetSection = this.confirmResetSave
      ? `
        <div class="settings-reset-confirm">
          <span>${t('records.resetConfirm', 'Erase all saved best runs and preferences?')}</span>
          <div class="settings-reset-actions">
            <button type="button" class="px-btn" data-settings-reset-cancel>${t('common.cancel', 'CANCEL')}</button>
            <button type="button" class="px-btn px-btn-coral" data-settings-reset-confirm>${t('records.resetYes', 'YES, RESET ALL')}</button>
          </div>
        </div>
      `
      : `
        <button type="button" class="px-btn px-btn-coral" data-settings-reset>${t('records.reset', 'RESET SAVE DATA')}</button>
      `;

    this.menuLayer.innerHTML = `
      <div class="modal-card subview-compact-card">
        <div class="menu-header">
          <div class="subview-title-row">
            <button type="button" class="px-btn" data-menu-back>← ${t('common.back', 'BACK')}</button>
            <div class="menu-title-block">
              <h1 class="menu-title">${t('settings.title', 'SETTINGS')}</h1>
              <p class="menu-subtitle">${t('settings.subtitle', 'Preferences are saved automatically')}</p>
            </div>
          </div>
        </div>

        <div class="settings-list">
          <div class="settings-row">
            <div class="settings-row-text">
              <div class="settings-row-title">${t('settings.language', 'Language / Язык')}</div>
              <div class="settings-row-desc">${t('settings.languageHint', 'Switches UI, abilities, fusions, and artifacts between English and Russian.')}</div>
            </div>
            <button type="button" class="px-btn px-btn-lavender" data-menu-lang>
              ${lang === 'ru' ? '🌐 РУССКИЙ' : '🌐 ENGLISH'}
            </button>
          </div>

          <div class="settings-row">
            <div class="settings-row-text">
              <div class="settings-row-title">${t('settings.aimMode', 'Aiming Mode')}</div>
              <div class="settings-row-desc">${t('settings.aimDesc', 'Auto-aim targets the nearest enemy; Mouse aims toward your cursor.')}</div>
            </div>
            <button type="button" class="px-btn ${aimMode === 'mouse' ? 'px-btn-blue' : ''}" data-menu-aim>
              ${aimMode === 'mouse' ? t('hud.aimMouse', 'AIM: MOUSE') : t('hud.aimAuto', 'AIM: AUTO')}
            </button>
          </div>

          <div class="settings-row">
            <div class="settings-row-text">
              <div class="settings-row-title">${t('settings.graphics', 'Graphics Quality')}</div>
              <div class="settings-row-desc">${t('settings.graphicsDesc', 'Adjusts canvas particle density & VFX budget (Low / Medium / High).')}</div>
            </div>
            <button type="button" class="px-btn ${graphicsBtnClass(graphics)}" data-menu-graphics>
              ${t('settings.graphicsShort', 'GRAPHICS')}: ${formatGraphicsLabel(graphics)}
            </button>
          </div>

          <div class="settings-row">
            <div class="settings-row-text">
              <div class="settings-row-title">${t('settings.sound', 'Sound Effects')}</div>
              <div class="settings-row-desc">${t('settings.soundDesc', 'Procedural Web Audio pastel chiptune SFX for hits, XP, and level-ups.')}</div>
            </div>
            <button type="button" class="px-btn ${muted ? 'px-btn-coral' : 'px-btn-butter'}" data-menu-mute>
              ${muted ? t('settings.soundOff', 'SFX: OFF') : t('settings.soundOn', 'SFX: ON')}
            </button>
          </div>

          <div class="settings-row settings-row-danger">
            <div class="settings-row-text">
              <div class="settings-row-title">${t('records.reset', 'Reset Save Data')}</div>
              <div class="settings-row-desc">${t('settings.resetDesc', 'Clears all per-class personal best records and restores default settings.')}</div>
            </div>
            ${resetSection}
          </div>
        </div>
      </div>
    `;

    this.bindBackToTitle();

    this.menuLayer.querySelector<HTMLButtonElement>('[data-menu-lang]')?.addEventListener('click', () => {
      const next: Language = getLanguage() === 'ru' ? 'en' : 'ru';
      setLanguage(next);
      setLanguagePreference(next);
      this.updateAimButtons(this.game.input.getAimMode());
      this.updateMuteButtons(this.game.audio.isMuted());
      this.updateGraphicsButtons(this.game.getGraphicsQuality());
      this.resetHudCaches();
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.renderMainMenu();
    });

    this.menuLayer.querySelector<HTMLButtonElement>('[data-menu-aim]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      const next = this.game.input.toggleAimMode();
      this.updateAimButtons(next);
    });

    this.menuLayer.querySelector<HTMLButtonElement>('[data-menu-graphics]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      const next = this.game.cycleGraphicsQuality();
      this.updateGraphicsButtons(next);
    });

    this.menuLayer.querySelector<HTMLButtonElement>('[data-menu-mute]')?.addEventListener('click', () => {
      this.game.audio.toggleMute();
      this.updateMuteButtons(this.game.audio.isMuted());
    });

    this.menuLayer.querySelector('[data-settings-reset]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.confirmResetSave = true;
      this.renderMainMenu();
    });

    this.menuLayer.querySelector('[data-settings-reset-cancel]')?.addEventListener('click', () => {
      this.game.audio.playClick();
      this.confirmResetSave = false;
      this.renderMainMenu();
    });

    this.menuLayer.querySelector('[data-settings-reset-confirm]')?.addEventListener('click', () => {
      this.game.audio.playClick();
      resetSaveData();
      setLanguage(getLanguagePreference());
      this.game.audio.setMuted(false);
      this.game.input.setAimMode('auto');
      this.game.setGraphicsQuality('medium');
      this.updateMuteButtons(false);
      this.updateAimButtons('auto');
      this.updateGraphicsButtons('medium');
      this.confirmResetSave = false;
      this.renderMainMenu();
    });
  }

  private renderHowToPlayView(): void {
    const ru = isRu();
    this.menuLayer.innerHTML = `
      <div class="modal-card subview-compact-card">
        <div class="menu-header">
          <div class="subview-title-row">
            <button type="button" class="px-btn" data-menu-back>← ${t('common.back', 'BACK')}</button>
            <div class="menu-title-block">
              <h1 class="menu-title">${t('htp.title', 'HOW TO PLAY')}</h1>
              <p class="menu-subtitle">${ru ? 'Переживите пастельный рой, открывайте слияния и собирайте артефакты боссов' : 'Survive the pastel swarm, evolve synergies, and claim Boss Artifacts'}</p>
            </div>
          </div>
        </div>

        <div class="howto-grid">
          <div class="howto-card">
            <h3>${t('htp.controlsTitle', 'Controls')}</h3>
            <ul>
              ${
                ru
                  ? `<li><strong>ПК:</strong> <code>WASD</code> или <code>Стрелки</code> — движение, <code>M</code> — переключить Авто/Мышь, <code>ESC</code> / <code>P</code> — пауза.</li>
                     <li><strong>Мобильные:</strong> коснитесь и ведите в любом месте арены, чтобы использовать джойстик.</li>
                     <li><strong>Улучшения:</strong> нажмите <code>1</code>, <code>2</code> или <code>3</code> (или кликните по карточке).</li>`
                  : `<li><strong>Desktop:</strong> <code>WASD</code> or <code>Arrow Keys</code> to move, <code>M</code> to toggle Auto/Mouse aim, <code>ESC</code> / <code>P</code> to pause.</li>
                     <li><strong>Mobile:</strong> Touch and drag anywhere on the arena to use the floating pastel joystick.</li>
                     <li><strong>Modals:</strong> Press <code>1</code>, <code>2</code>, or <code>3</code> (or tap a card) to pick upgrades.</li>`
              }
            </ul>
          </div>

          <div class="howto-card">
            <h3>${t('htp.fusionsTitle', 'Abilities & Synergies')}</h3>
            <ul>
              ${
                ru
                  ? `<li>До <strong>${MAX_ACTIVE_ABILITY_SLOTS} активных способностей</strong>. Каждая качается до <strong>${MAX_ABILITY_LEVEL} ур.</strong></li>
                     <li>На <strong>5</strong> и <strong>10 ур.</strong> открываются постоянные пассивки на весь забег.</li>
                     <li>Пара способностей <strong>10 + 10 ур.</strong> объединяется в <strong>Слияние</strong> (слоты на ур. ${FUSION_UNLOCK_LEVELS.join(' / ')}), освобождая 2 слота и сохраняя все пассивки!</li>
                     <li>Максимальные способности и слияния можно бесконечно <strong>Перегружать</strong>: каждая ★ даёт ×${OVERCHARGE_MULT.toFixed(2)} к урону этого оружия.</li>`
                  : `<li>Carry up to <strong>${MAX_ACTIVE_ABILITY_SLOTS} active abilities</strong>. Every ability levels up to <strong>Lv ${MAX_ABILITY_LEVEL}</strong>.</li>
                     <li>Reaching <strong>Lv 5</strong> and <strong>Lv 10</strong> unlocks permanent global passives that last the entire run.</li>
                     <li>Maxing a matching pair (<strong>Lv 10 + Lv 10</strong>) unlocks an evolved <strong>Fusion</strong> (slots open at Lv ${FUSION_UNLOCK_LEVELS.join(' / ')}), moving it to a Fusion slot and freeing 2 active slots while keeping all passives!</li>
                     <li>Maxed abilities and Fusions can be <strong>Overcharged</strong> forever: each ★ adds ×${OVERCHARGE_MULT.toFixed(2)} damage to that weapon.</li>`
              }
            </ul>
          </div>

          <div class="howto-card">
            <h3>${t('htp.cakeStackTitle', 'Cake Stack Damage')}</h3>
            <ul>
              ${
                ru
                  ? `<li>Каждый удар перемножает слои: <strong>Сахар</strong> (+1 за уровень) → <strong>Сладость %</strong> → <strong>Вкус %</strong> (Пряный, Морозный, Шипучий, Фруктовый, Тягучий) → <strong>Ярусы торта</strong>.</li>
                     <li>Ярусы торта: каждое Слияние ×${FUSION_TIER_MULT.toFixed(2)}, каждая <strong>Золотая ложка</strong> за босса ×${GOLDEN_SPOON_MULT.toFixed(2)} для всей команды, плюс Перегрузка.</li>
                     <li><strong>Сладкая серия</strong> (темп убийств), <strong>Двойной крит</strong> выше 100% шанса и <strong>Таяние</strong> от дебаффов разгоняют урон ещё выше. Откройте Паузу / Сборку, чтобы увидеть свой расчёт.</li>`
                  : `<li>Every hit stacks layers that <strong>multiply</strong>: <strong>Sugar</strong> (flat, +1 per level) → <strong>Sweetness %</strong> → <strong>Flavor %</strong> (Toasty, Frosty, Fizzy, Fruity, Chewy) → <strong>Cake Tiers</strong>.</li>
                     <li>Cake Tiers: each Fusion ×${FUSION_TIER_MULT.toFixed(2)}, each boss's <strong>Golden Spoon</strong> ×${GOLDEN_SPOON_MULT.toFixed(2)} for the whole party, plus Overcharge.</li>
                     <li><strong>Sweet Streak</strong> (kill momentum), <strong>Double-Dip</strong> crits past 100% chance, and enemy <strong>Melt</strong> from debuffs push numbers even higher. Open Pause / Build to see your stack.</li>`
              }
            </ul>
          </div>

          <div class="howto-card">
            <h3>${t('htp.coopTitle', 'Bosses & Artifacts')}</h3>
            <ul>
              ${
                ru
                  ? `<li>Каждые <strong>10:00</strong> (5:00 в коопе) появляется Босс — <em>Король Моти</em>, <em>Близнецы Макарон</em>, <em>Леди Глициния</em>, <em>Графиня Тирамису</em>, <em>Эгида</em> — с телеграфируемыми атаками.</li>
                     <li>За победу над боссом выпадает <strong>Сундук босса</strong> с выбором <strong>Артефакта</strong> и командная <strong>Золотая ложка</strong>.</li>
                     <li>Подбирайте редкие <strong>Пастельные сердца</strong> (лечение) и <strong>Магниты</strong> (притягивают весь опыт).</li>`
                  : `<li>Every <strong>10:00</strong> (5:00 in Co-op pace) a Boss arrives — <em>King Mochi</em>, <em>The Twin Macarons</em>, <em>Lady Wisteria</em>, <em>Countess Tiramisu</em>, <em>Aegis</em> — with telegraphed attacks.</li>
                     <li>Defeating a Boss drops a <strong>Boss Chest</strong> with a choice of shared-pool <strong>Artifacts</strong> and awards a party-wide <strong>Golden Spoon</strong>.</li>
                     <li>Watch for rare <strong>Pastel Hearts</strong> (healing) and <strong>Magnet Orbs</strong> (pull all XP gems).</li>`
              }
            </ul>
          </div>
        </div>

        <div class="howto-debug-footer">
          <button type="button" class="px-btn ${this.debugUnlocked ? 'px-btn-peach' : ''} howto-debug-btn" data-howto-debug-toggle>
            ${ru ? 'РЕЖИМ ОТЛАДКИ' : 'DEBUG MODE'}: ${this.debugUnlocked ? t('common.on', 'ON') : t('common.off', 'OFF')}
          </button>
        </div>
      </div>
    `;

    this.bindBackToTitle();

    this.menuLayer.querySelector('[data-howto-debug-toggle]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.toggleDebugUnlocked();
    });
  }

  private drawMenuHeroPreviews(frame: 0 | 1): void {
    for (const { heroId, canvas } of this.menuPreviewCanvases) {
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const sprite = this.game.sprites.heroes[heroId][frame === 0 ? 1 : 2];
      ctx.drawImage(sprite, 0, frame === 1 ? -1 : 0, canvas.width, canvas.height);
    }
  }

  // ==========================================================================
  // 2. HUD CONSTRUCTION & LIVE SYNC
  // ==========================================================================

  private buildHudDom(): void {
    this.hudLayer.innerHTML = `
      <div class="hud-top-wrap">
        <div class="hud-xp-bar">
          <div class="hud-xp-fill" data-hud-xp-fill></div>
          <div class="hud-xp-overlay">
            <span class="hud-level-badge" data-hud-lv>LV 1</span>
            <span data-hud-xp-text>0 / 22 XP</span>
          </div>
        </div>

        <div class="hud-top-row">
          <div class="hud-left-col">
            <div class="hud-hero-bar">
              <canvas class="hud-hero-canvas pixel-art" width="32" height="32" data-hud-hero-canvas></canvas>
              <div class="hud-hp-wrap">
                <div class="hud-hp-text">
                  <span data-hud-hero-name>MAGE</span>
                  <span data-hud-hp-num>85/85</span>
                </div>
                <div class="hud-hp-track">
                  <div class="hud-hp-fill" data-hud-hp-fill></div>
                </div>
              </div>
            </div>
            <div class="hud-squad-list hidden" data-hud-squad></div>
          </div>

          <div class="hud-center-col">
            <div class="hud-timer-box">
              <span class="hud-timer" data-hud-timer>00:00</span>
              <span class="hud-kills" data-hud-kills>0 KILLS</span>
            </div>
            <div class="hud-meta-pills">
              <div class="hud-next-boss" data-hud-next-boss>BOSS IN 10:00</div>
              <div class="hud-spoon-pill hidden" data-hud-spoons title="Golden Spoons: every boss kill grants the whole party a permanent ×${GOLDEN_SPOON_MULT.toFixed(
                2
              )} damage tier">
                <svg class="hud-spoon-icon" viewBox="0 0 7 14" width="7" height="14" shape-rendering="crispEdges" aria-hidden="true">
                  <path fill="#3a3245" d="M2 0h3v1h1v4h-1v1h-1v7h-1v1h-1v-1h-1V6h-1V5H0V1h1V0h1z" />
                  <path fill="#e2c973" d="M2 1h3v4H5v1H4v7H3V6H2V5H1V1h1z" />
                  <path fill="#fff7d6" d="M2 2h1v2H2z" />
                </svg>
                <span data-hud-spoons-text></span>
              </div>
              <div class="hud-streak-pill hidden" data-hud-streak title="Sweet Streak: +1% damage per 10 recent kills (max +60%)"></div>
              <div class="hud-coop-meta hidden" data-hud-coop-meta></div>
              <div class="hud-reconnect-badge hidden" data-hud-reconnect>RECONNECTING...</div>
            </div>
          </div>

          <div class="hud-right-col">
            <button type="button" class="px-btn hud-icon-btn" data-hud-aim title="Toggle Aim Mode (M)">AUTO</button>
            <button type="button" class="px-btn hud-icon-btn" data-hud-mute title="Toggle Sound">SFX</button>
            <button type="button" class="px-btn px-btn-lavender hud-icon-btn" data-hud-pause title="Pause / Build (ESC / P)">II</button>
          </div>
        </div>

        <div class="hud-boss-bar hidden" data-hud-boss-bar>
          <canvas class="hud-boss-portrait pixel-art" width="32" height="32" data-hud-boss-canvas></canvas>
          <div class="hud-boss-info">
            <div class="hud-boss-header">
              <div class="hud-boss-title-group">
                <span class="hud-boss-name" data-hud-boss-name>King Mochi</span>
                <span class="hud-boss-enraged hidden" data-hud-boss-enraged>ENRAGED</span>
              </div>
              <span class="hud-boss-attack" data-hud-boss-attack></span>
            </div>
            <div class="hud-boss-track">
              <div class="hud-boss-fill" data-hud-boss-fill></div>
              <div class="hud-boss-hp-text" data-hud-boss-hp-text>0 / 0</div>
            </div>
          </div>
        </div>
      </div>

      <div class="hud-bottom-dock">
        <div class="hud-loadout-col">
          <div class="hud-fusion-bar" data-hud-fusion></div>
          <div class="hud-slots-strip" data-hud-slots></div>
        </div>
        <div class="hud-artifacts-strip hidden" data-hud-artifacts></div>
      </div>
    `;

    this.hudXpFill = this.hudLayer.querySelector('[data-hud-xp-fill]')!;
    this.hudLevelBadge = this.hudLayer.querySelector('[data-hud-lv]')!;
    this.hudXpText = this.hudLayer.querySelector('[data-hud-xp-text]')!;
    this.hudHeroCanvas = this.hudLayer.querySelector('[data-hud-hero-canvas]')!;
    this.hudHeroName = this.hudLayer.querySelector('[data-hud-hero-name]')!;
    this.hudHpNumbers = this.hudLayer.querySelector('[data-hud-hp-num]')!;
    this.hudHpFill = this.hudLayer.querySelector('[data-hud-hp-fill]')!;
    this.hudSquadList = this.hudLayer.querySelector('[data-hud-squad]')!;
    this.hudTimer = this.hudLayer.querySelector('[data-hud-timer]')!;
    this.hudKills = this.hudLayer.querySelector('[data-hud-kills]')!;
    this.hudNextBoss = this.hudLayer.querySelector('[data-hud-next-boss]')!;
    this.hudCoopMeta = this.hudLayer.querySelector('[data-hud-coop-meta]')!;
    this.hudReconnectBadge = this.hudLayer.querySelector('[data-hud-reconnect]')!;
    this.hudAimBtn = this.hudLayer.querySelector('[data-hud-aim]')!;
    this.hudMuteBtn = this.hudLayer.querySelector('[data-hud-mute]')!;
    this.hudPauseBtn = this.hudLayer.querySelector('[data-hud-pause]')!;
    this.hudBossBar = this.hudLayer.querySelector('[data-hud-boss-bar]')!;
    this.hudBossCanvas = this.hudLayer.querySelector('[data-hud-boss-canvas]')!;
    this.hudBossName = this.hudLayer.querySelector('[data-hud-boss-name]')!;
    this.hudBossEnraged = this.hudLayer.querySelector('[data-hud-boss-enraged]')!;
    this.hudBossAttack = this.hudLayer.querySelector('[data-hud-boss-attack]')!;
    this.hudBossFill = this.hudLayer.querySelector('[data-hud-boss-fill]')!;
    this.hudBossHpText = this.hudLayer.querySelector('[data-hud-boss-hp-text]')!;
    this.hudFusionBar = this.hudLayer.querySelector('[data-hud-fusion]')!;
    this.hudStreakPill = this.hudLayer.querySelector('[data-hud-streak]')!;
    this.hudSpoonPill = this.hudLayer.querySelector('[data-hud-spoons]')!;
    this.hudSpoonText = this.hudLayer.querySelector('[data-hud-spoons-text]')!;
    this.hudSlotsStrip = this.hudLayer.querySelector('[data-hud-slots]')!;
    this.hudArtifactsStrip = this.hudLayer.querySelector('[data-hud-artifacts]')!;

    this.hudAimBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.game.audio.unlock();
      const next = this.game.input.toggleAimMode();
      this.updateAimButtons(next);
    });

    this.hudMuteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.game.audio.toggleMute();
      this.updateMuteButtons(this.game.audio.isMuted());
    });

    this.hudPauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.game.audio.unlock();
      this.game.togglePause();
    });

    this.updateAimButtons(this.game.input.getAimMode());
    this.updateMuteButtons(this.game.audio.isMuted());
    this.syncHudStaticLabels();
  }

  private syncHudStaticLabels(): void {
    const ru = isRu();
    if (this.hudSpoonPill) {
      this.hudSpoonPill.title = ru
        ? `Золотые ложки: каждый побеждённый босс даёт всей команде постоянный множитель урона ×${GOLDEN_SPOON_MULT.toFixed(2)}`
        : `Golden Spoons: every boss kill grants the whole party a permanent ×${GOLDEN_SPOON_MULT.toFixed(2)} damage tier`;
    }
    if (this.hudStreakPill) {
      this.hudStreakPill.title = ru
        ? 'Сладкая серия: +1% урона за каждые 10 недавних убийств (макс. +60%)'
        : 'Sweet Streak: +1% damage per 10 recent kills (max +60%)';
    }
    if (this.hudAimBtn) {
      this.hudAimBtn.title = ru ? 'Переключить прицеливание (M)' : 'Toggle Aim Mode (M)';
    }
    if (this.hudMuteBtn) {
      this.hudMuteBtn.title = ru ? 'Вкл/Выкл звук' : 'Toggle Sound';
    }
    if (this.hudPauseBtn) {
      this.hudPauseBtn.title = ru ? 'Пауза / Сборка (ESC / P)' : 'Pause / Build (ESC / P)';
    }
  }

  private formatFusionProgressLabel(fp: ReturnType<GameEngine['getFusionProgress']>): string {
    if (!isRu()) return fp.label;
    if (fp.active >= fp.max) return `СЛИЯНИЯ ${fp.active}/${fp.max} МАКС`;
    if (fp.nextLevel !== null) return `СЛИЯНИЯ ${fp.active}/${fp.unlocked} (СЛЕД. УР.${fp.nextLevel})`;
    return `СЛИЯНИЯ ${fp.active}/${fp.unlocked}`;
  }

  private resetHudCaches(): void {
    this.lastFusionKey = '';
    this.lastSlotsKey = '';
    this.lastArtifactsKey = '';
    this.lastSquadKey = '';
    this.lastCoopMetaText = '';
    this.lastTimerText = '';
    this.lastKillsCount = -1;
    this.lastLevel = -1;
    this.lastXpRatio = -1;
    this.lastHpKey = '';
    this.lastNextBossText = '';
    this.lastBossVisible = false;
    this.lastBossKey = '';
    this.lastHudHeroFrame = -1;
    this.lastHudHeroId = null;
    this.lastBossSpriteKey = '';
    this.syncHudStaticLabels();
  }

  private updateAimButtons(mode: AimMode): void {
    const ru = isRu();
    const isMouse = mode === 'mouse';
    this.hudAimBtn.textContent = isMouse ? (ru ? 'МЫШЬ' : 'MOUSE') : ru ? 'АВТО' : 'AUTO';
    this.hudAimBtn.classList.toggle('active-mouse', isMouse);

    const aimText = isMouse
      ? t('hud.aimMouse', 'AIM: MOUSE')
      : t('hud.aimAuto', 'AIM: AUTO');

    const menuAim = this.menuLayer.querySelector<HTMLButtonElement>('[data-menu-aim]');
    if (menuAim) {
      menuAim.textContent = aimText;
      menuAim.classList.toggle('px-btn-blue', isMouse);
    }

    const pauseAim = this.pauseLayer.querySelector<HTMLButtonElement>('[data-pause-aim]');
    if (pauseAim) {
      pauseAim.textContent = aimText;
      pauseAim.classList.toggle('px-btn-blue', isMouse);
    }
  }

  private updateMuteButtons(muted: boolean): void {
    const ru = isRu();
    this.hudMuteBtn.textContent = muted ? (ru ? 'ТИХО' : 'MUTE') : ru ? 'ЗВУК' : 'SFX';
    this.hudMuteBtn.classList.toggle('muted', muted);

    const muteText = muted
      ? t('settings.soundOff', 'SFX: OFF')
      : t('settings.soundOn', 'SFX: ON');

    const menuMute = this.menuLayer.querySelector<HTMLButtonElement>('[data-menu-mute]');
    if (menuMute) {
      menuMute.textContent = muteText;
      menuMute.classList.toggle('px-btn-coral', muted);
      menuMute.classList.toggle('px-btn-butter', !muted);
    }

    const pauseMute = this.pauseLayer.querySelector<HTMLButtonElement>('[data-pause-mute]');
    if (pauseMute) {
      pauseMute.textContent = muteText;
      pauseMute.classList.toggle('px-btn-coral', muted);
      pauseMute.classList.toggle('px-btn-butter', !muted);
    }
  }

  private formatTeammateEffectsLabel(mode: TeammateEffectsMode): string {
    if (isRu()) {
      return mode === 'full' ? 'ПОЛНЫЕ' : mode === 'dimmed' ? 'ПРИГЛУШ.' : 'ВЫКЛ';
    }
    return mode === 'full' ? 'FULL' : mode === 'dimmed' ? 'DIMMED' : 'OFF';
  }

  private updateTeammateEffectsButton(mode: TeammateEffectsMode): void {
    const btn = this.pauseLayer.querySelector<HTMLButtonElement>('[data-pause-teammate-fx]');
    if (!btn) return;
    btn.textContent = `${isRu() ? 'ЭФФЕКТЫ СОЮЗНИКОВ' : 'TEAMMATE EFFECTS'}: ${this.formatTeammateEffectsLabel(mode)}`;
    btn.classList.toggle('px-btn-mint', mode === 'full');
    btn.classList.toggle('px-btn-lavender', mode === 'dimmed');
    btn.classList.toggle('px-btn-coral', mode === 'off');
  }

  private updateGraphicsButtons(quality: GraphicsQuality): void {
    const label = `${t('settings.graphicsShort', 'GRAPHICS')}: ${formatGraphicsLabel(quality)}`;
    const btns = [
      this.pauseLayer.querySelector<HTMLButtonElement>('[data-pause-graphics]'),
      this.menuLayer.querySelector<HTMLButtonElement>('[data-menu-graphics]'),
    ];
    for (const btn of btns) {
      if (!btn) continue;
      btn.textContent = label;
      btn.classList.toggle('px-btn-coral', quality === 'low');
      btn.classList.toggle('px-btn-lavender', quality === 'medium');
      btn.classList.toggle('px-btn-mint', quality === 'high');
    }
  }

  private updateHud(force = false): void {
    const ru = isRu();
    const isCoop = this.game.isCoopMode();
    const heroId = this.game.getLocalHeroId();
    const level = this.game.getLocalLevel();
    const xpState = this.game.getLocalXp();
    const xpRatio = Math.max(0, Math.min(1, xpState.xp / Math.max(1, xpState.xpToNext)));
    const xpPctRounded = Math.round(xpRatio * 1000) / 10;

    if (force || level !== this.lastLevel || xpPctRounded !== this.lastXpRatio) {
      this.lastLevel = level;
      this.lastXpRatio = xpPctRounded;
      this.hudLevelBadge.textContent = `${ru ? 'УР.' : 'LV'} ${level}`;
      this.hudXpFill.style.width = `${xpPctRounded}%`;
      this.hudXpText.textContent = `${Math.floor(xpState.xp)} / ${xpState.xpToNext} XP`;
    }

    const cakeView = this.game.getCakeStackView();

    // Cake Stack Golden Spoon counter (party-wide boss-kill damage tiers)
    const spoons = cakeView.goldenSpoons;
    if (force || spoons !== this.lastSpoons) {
      const gained = this.lastSpoons >= 0 && spoons > this.lastSpoons;
      this.lastSpoons = spoons;
      this.hudSpoonPill.classList.toggle('hidden', spoons <= 0);
      this.hudSpoonText.innerHTML = `×${spoons} · ${formatMult(
        Math.pow(GOLDEN_SPOON_MULT, spoons)
      )}<span class="hud-pill-long"> ${ru ? 'УРН' : 'DMG'}</span>`;
      if (gained) {
        this.hudSpoonPill.classList.remove('is-new');
        void this.hudSpoonPill.offsetWidth;
        this.hudSpoonPill.classList.add('is-new');
      }
    }

    // Cake Stack Sweet Streak momentum pill
    const streakPct = Math.round(cakeView.streakBonus * 100);
    if (force || streakPct !== this.lastStreakPct) {
      this.lastStreakPct = streakPct;
      this.hudStreakPill.classList.toggle('hidden', streakPct <= 0);
      this.hudStreakPill.classList.toggle('is-maxed', streakPct >= 60);
      this.hudStreakPill.innerHTML = `<span class="hud-pill-long">${ru ? 'СЛАДКАЯ ' : 'SWEET '}</span>${ru ? 'СЕРИЯ' : 'STREAK'} ${formatMult(
        1 + streakPct / 100
      )}`;
    }

    // Hero HP & mini portrait
    const hpState = this.game.getLocalHp();
    const hpKey = `${heroId}:${hpState.hp}/${hpState.maxHp}:${hpState.downed}:${hpState.revivePct}`;
    if (force || hpKey !== this.lastHpKey) {
      this.lastHpKey = hpKey;
      const ratio = hpState.downed ? 0 : Math.max(0, Math.min(1, hpState.hpPct / 100));
      this.hudHeroName.textContent = trHeroName(heroId, CLASSES[heroId].name).toUpperCase();
      this.hudHpNumbers.textContent = hpState.downed
        ? hpState.revivePct > 0
          ? `${ru ? 'ПОДЪЁМ' : 'REV'} ${hpState.revivePct}%`
          : ru
          ? 'ПАЛ'
          : 'DOWNED'
        : `${hpState.hp}/${hpState.maxHp}`;
      this.hudHpFill.style.width = `${Math.round(ratio * 100)}%`;
      this.hudHpFill.classList.toggle('low', ratio <= 0.35);
    }

    const walk = this.game.getLocalWalkState();
    const walkFrame = walk.isMoving ? (Math.floor(walk.walkTime * 8) % 2 === 0 ? 1 : 2) : 0;
    if (force || walkFrame !== this.lastHudHeroFrame || heroId !== this.lastHudHeroId) {
      this.lastHudHeroFrame = walkFrame;
      this.lastHudHeroId = heroId;
      const hctx = this.hudHeroCanvas.getContext('2d');
      if (hctx) {
        hctx.imageSmoothingEnabled = false;
        hctx.clearRect(0, 0, this.hudHeroCanvas.width, this.hudHeroCanvas.height);
        hctx.drawImage(
          this.game.sprites.heroes[heroId][walkFrame],
          0,
          0,
          this.hudHeroCanvas.width,
          this.hudHeroCanvas.height
        );
      }
    }

    // Compact Co-op Squad HUD (teammates' class icons, levels, mini HP bars, downed/upgrading status)
    if (isCoop) {
      const teammates = this.game.getCoopPlayers().filter((p) => !p.isLocal);
      const squadKey = teammates
        .map(
          (t) =>
            `${t.id}:${t.classId}:${t.name}:${t.level}:${t.hpPct}:${t.stateFlags}:${t.revivePct}`
        )
        .join('|');
      if (force || squadKey !== this.lastSquadKey) {
        this.lastSquadKey = squadKey;
        this.hudSquadList.classList.toggle('hidden', teammates.length === 0);
        if (teammates.length > 0) {
          this.hudSquadList.innerHTML = teammates
            .map((tm) => {
              const isDowned = (tm.stateFlags & WirePlayerFlag.DOWNED) !== 0;
              const isUpgrading = (tm.stateFlags & WirePlayerFlag.UPGRADING) !== 0;
              const isDc = (tm.stateFlags & WirePlayerFlag.DISCONNECTED) !== 0;
              const cls = CLASSES[tm.classId];
              const fillPct = isDowned ? tm.revivePct : Math.max(0, Math.min(100, tm.hpPct));
              const fillClass = isDowned ? 'reviving' : tm.hpPct <= 35 ? 'low' : '';
              const statusPill = isDowned
                ? `<span class="squad-status downed">${tm.revivePct > 0 ? `${tm.revivePct}%` : ru ? 'ПРИЗРАК' : 'GHOST'}</span>`
                : isUpgrading
                ? `<span class="squad-status upgrading" title="${ru ? 'Выбирает улучшение' : 'Choosing Upgrade'}">▲</span>`
                : isDc
                ? `<span class="squad-status dc">DC</span>`
                : '';

              return `
                <div class="hud-squad-row ${isDowned ? 'downed' : ''}">
                  <div class="squad-icon-box" style="background:${cls.accentColor}">
                    <img class="pixel-art" src="${this.heroIconUrls[tm.classId]}" alt="${escapeHtml(trHeroName(tm.classId, cls.name))}" />
                  </div>
                  <div class="squad-info">
                    <div class="squad-top">
                      <span class="squad-name">${escapeHtml(tm.name.slice(0, 10))}</span>
                      <span class="squad-lv">${ru ? 'У' : 'L'}${tm.level}</span>
                      ${statusPill}
                    </div>
                    <div class="squad-hp-track">
                      <div class="squad-hp-fill ${fillClass}" style="width:${fillPct}%"></div>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('');
        } else {
          this.hudSquadList.innerHTML = '';
        }
      }

      const roomCode = this.game.net.getRoomCode();
      const rtt = this.game.net.getRttMs();
      const metaText = roomCode ? (rtt > 0 ? `${roomCode} · ${rtt}ms` : roomCode) : '';
      if (force || metaText !== this.lastCoopMetaText) {
        this.lastCoopMetaText = metaText;
        this.hudCoopMeta.classList.toggle('hidden', !metaText);
        this.hudCoopMeta.textContent = metaText;
      }

      this.hudReconnectBadge.textContent = ru ? 'ПЕРЕПОДКЛЮЧЕНИЕ...' : 'RECONNECTING...';
      this.hudReconnectBadge.classList.toggle(
        'hidden',
        this.game.getCoopConnectionState() !== 'reconnecting'
      );
    } else {
      if (force || this.lastSquadKey !== 'SOLO') {
        this.lastSquadKey = 'SOLO';
        this.hudSquadList.classList.add('hidden');
        this.hudSquadList.innerHTML = '';
        this.hudCoopMeta.classList.add('hidden');
        this.hudReconnectBadge.classList.add('hidden');
      }
    }

    // Timer & kills
    const timerText = formatTime(this.game.getElapsedRunSec());
    if (force || timerText !== this.lastTimerText) {
      this.lastTimerText = timerText;
      this.hudTimer.textContent = timerText;
    }

    const kills = this.game.getKills();
    if (force || kills !== this.lastKillsCount) {
      this.lastKillsCount = kills;
      this.hudKills.textContent = `${kills} ${ru ? 'УБИЙСТВ' : 'KILLS'}`;
    }

    // Boss HP Bar & Next Boss countdown
    const bossInfo = this.game.getActiveBossInfo();
    const bossVisible = bossInfo !== null;
    if (force || bossVisible !== this.lastBossVisible) {
      this.lastBossVisible = bossVisible;
      this.hudBossBar.classList.toggle('hidden', !bossVisible);
    }

    const nextBossText = bossInfo
      ? ru
        ? 'БОСС АКТИВЕН'
        : 'BOSS ACTIVE'
      : `${ru ? 'БОСС ЧЕРЕЗ' : 'NEXT BOSS'} ${formatTime(this.game.getNextBossCountdownSec())}`;
    if (force || nextBossText !== this.lastNextBossText) {
      this.lastNextBossText = nextBossText;
      this.hudNextBoss.textContent = nextBossText;
    }

    if (bossInfo) {
      const hpInt = Math.max(0, Math.ceil(bossInfo.hp));
      const maxInt = Math.max(1, Math.round(bossInfo.maxHp));
      const bossKey = `${bossInfo.enemyId}:${hpInt}/${maxInt}:${bossInfo.enraged}:${bossInfo.currentAttackName ?? ''}`;
      if (force || bossKey !== this.lastBossKey) {
        this.lastBossKey = bossKey;
        const cycleLabel = bossInfo.cycle > 1 ? ` (${ru ? 'Цикл' : 'Cycle'} ${bossInfo.cycle})` : '';
        const bossName = trBossName(bossInfo.bossId, bossInfo.name);
        const bossTitle = trBossTitle(bossInfo.bossId, bossInfo.title);
        this.hudBossName.textContent = `${bossName} — ${bossTitle}${cycleLabel}`;
        this.hudBossEnraged.textContent = ru ? 'ЯРОСТЬ' : 'ENRAGED';
        this.hudBossEnraged.classList.toggle('hidden', !bossInfo.enraged);
        this.hudBossAttack.textContent = bossInfo.currentAttackName ? trBossAttack(bossInfo.currentAttackName) : '';
        const pct = Math.max(0, Math.min(100, (bossInfo.hp / maxInt) * 100));
        this.hudBossFill.style.width = `${pct.toFixed(1)}%`;
        this.hudBossFill.style.backgroundColor = bossInfo.accentColor;
        this.hudBossHpText.textContent = isCoop
          ? `${Math.round(pct)}%`
          : `${hpInt} / ${maxInt}`;
      }

      const bossFrame = Math.floor(this.previewAnimSec * 3) % 2;
      const spriteKey = `${bossInfo.bossId}:${bossFrame}`;
      if (force || spriteKey !== this.lastBossSpriteKey) {
        this.lastBossSpriteKey = spriteKey;
        const bctx = this.hudBossCanvas.getContext('2d');
        if (bctx) {
          bctx.imageSmoothingEnabled = false;
          bctx.clearRect(0, 0, 32, 32);
          bctx.drawImage(this.game.sprites.bosses[bossInfo.bossId][bossFrame], 0, 0, 32, 32);
        }
      }
    }

    // 3-Slot Dedicated Fusion Bar (FUSION_UNLOCK_LEVELS)
    const fp = this.game.getFusionProgress();
    const fusionSlots = this.game.getFusionSlots();
    const fusionIdsKey = fusionSlots
      .map((s) => `${s.id}:${s.branchId ?? ''}:${s.overcharge ?? 0}`)
      .join(',');
    const fusionKey = `${fp.active}/${fp.unlocked}/${fp.max}:${fp.nextLevel ?? 'max'}|${fusionIdsKey}`;
    if (force || fusionKey !== this.lastFusionKey) {
      this.lastFusionKey = fusionKey;
      const fusionSlotHtml: string[] = [];
      for (let i = 0; i < fp.max; i++) {
        const fSlot = fusionSlots[i];
        if (fSlot) {
          const syn = SYNERGIES[fSlot.id as SynergyId];
          const branch = getEvolutionBranchDef(fSlot.branchId ?? syn.id);
          const bName = trBranchName(syn.id, branch.branch, branch.name);
          const sName = trSynergyName(syn.id, syn.name);
          const iconUrl = this.game.sprites.iconUrls[syn.iconId];
          fusionSlotHtml.push(`
            <div class="hud-fusion-slot filled" title="${escapeHtml(bName)} (${escapeHtml(branch.role)}) — ${escapeHtml(sName)}${
              (fSlot.overcharge ?? 0) > 0 ? ` · ${ru ? 'Перегрузка' : 'Overcharge'} ★${fSlot.overcharge}` : ''
            }">
              <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(bName)}" />
              ${this.renderFlavorPipsHtml(getFusionFlavors(syn.requires))}
              <span class="hud-slot-lv syn">★${(fSlot.overcharge ?? 0) > 0 ? fSlot.overcharge : ''}</span>
            </div>
          `);
        } else if (i < fp.unlocked) {
          fusionSlotHtml.push(
            `<div class="hud-fusion-slot open" title="${
              ru
                ? `Слот слияния ${i + 1} открыт — прокачайте пару способностей до 10 ур.`
                : `Fusion Slot ${i + 1} Ready — max 2 paired abilities to evolve`
            }">◇</div>`
          );
        } else {
          const unlockLv = FUSION_UNLOCK_LEVELS[i] ?? 75;
          fusionSlotHtml.push(
            `<div class="hud-fusion-slot locked" title="${
              ru
                ? `Слот слияния ${i + 1} откроется на ${unlockLv} ур.`
                : `Fusion Slot ${i + 1} unlocks at Level ${unlockLv}`
            }">${ru ? 'У' : 'L'}${unlockLv}</div>`
          );
        }
      }
      this.hudFusionBar.classList.toggle('is-capped', fp.active >= fp.max);
      this.hudFusionBar.classList.toggle('has-open', fp.active < fp.unlocked);
      const fusionLabel = ru
        ? fp.active >= fp.max
          ? `СЛИЯНИЯ ${fp.active}/${fp.max} МАКС`
          : fp.nextLevel !== null
          ? `СЛИЯНИЯ ${fp.active}/${fp.unlocked} (СЛЕД. УР.${fp.nextLevel})`
          : `СЛИЯНИЯ ${fp.active}/${fp.unlocked}`
        : fp.label;
      this.hudFusionBar.innerHTML = `
        <div class="hud-fusion-slots">${fusionSlotHtml.join('')}</div>
        <span class="hud-fusion-text">${escapeHtml(fusionLabel)}</span>
      `;
    }

    // 6-slot Ability Strip
    const slots = this.game.getActiveSlots();
    const slotsKey = slots.map((s) => `${s.kind}:${s.id}:${s.level}:${s.overcharge ?? 0}`).join('|');
    if (force || slotsKey !== this.lastSlotsKey) {
      this.lastSlotsKey = slotsKey;
      const htmlParts: string[] = [];
      for (let i = 0; i < MAX_ACTIVE_ABILITY_SLOTS; i++) {
        const slot = slots[i];
        if (!slot) {
          htmlParts.push(`<div class="hud-ability-slot empty" title="${ru ? 'Пустой слот способности' : 'Empty Ability Slot'}"></div>`);
          continue;
        }
        if (slot.kind === 'synergy') {
          const syn = SYNERGIES[slot.id as keyof typeof SYNERGIES];
          const sName = trSynergyName(syn.id, syn.name);
          const iconUrl = this.game.sprites.iconUrls[syn.iconId];
          htmlParts.push(`
            <div class="hud-ability-slot synergy" title="${escapeHtml(sName)} (${ru ? 'Слияние' : 'Evolved Synergy'})">
              <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(sName)}" />
              <span class="hud-slot-lv syn">★</span>
            </div>
          `);
        } else {
          const ab = ABILITIES[slot.id as keyof typeof ABILITIES];
          const abName = trAbilityName(ab.id, ab.name);
          const iconUrl = this.game.sprites.iconUrls[ab.iconId];
          const isMax = slot.level >= MAX_ABILITY_LEVEL;
          const oc = slot.overcharge ?? 0;
          const lvText = isMax ? (oc > 0 ? `★${oc}` : ru ? 'МАКС' : 'MAX') : `${ru ? 'У' : 'L'}${slot.level}`;
          htmlParts.push(`
            <div class="hud-ability-slot" title="${escapeHtml(abName)} (${ru ? 'Ур.' : 'Lv'} ${slot.level}/${MAX_ABILITY_LEVEL}${
              oc > 0 ? ` · ${ru ? 'Перегрузка' : 'Overcharge'} ★${oc}` : ''
            })">
              <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(abName)}" />
              ${this.renderFlavorPipsHtml([ABILITY_FLAVORS[ab.id]])}
              <span class="hud-slot-lv ${isMax ? 'max' : ''}">${lvText}</span>
            </div>
          `);
        }
      }
      this.hudSlotsStrip.innerHTML = htmlParts.join('');
    }

    // Owned Artifacts Strip
    const artifacts = this.game.getOwnedArtifacts();
    const artKey = artifacts.join('|');
    if (force || artKey !== this.lastArtifactsKey) {
      this.lastArtifactsKey = artKey;
      this.hudArtifactsStrip.classList.toggle('hidden', artifacts.length === 0);
      if (artifacts.length > 0) {
        this.hudArtifactsStrip.innerHTML = artifacts
          .map((artId) => {
            const def = getArtifactDef(artId);
            const artName = trArtifactName(def.id, def.name);
            const artDesc = trArtifactDesc(def.id, def.description);
            const iconUrl = this.game.sprites.iconUrls[def.iconId];
            return `
              <div class="hud-artifact-chip" style="background:${def.color}" title="${escapeHtml(artName)}: ${escapeHtml(artDesc)}">
                <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(artName)}" />
              </div>
            `;
          })
          .join('');
      } else {
        this.hudArtifactsStrip.innerHTML = '';
      }
    }
  }

  // ==========================================================================
  // 2B. LIVE CO-OP SPEED-READABLE UPGRADE STRIP (NO CENTER MODAL!)
  // ==========================================================================

  private renderLiveUpgradeStrip(): void {
    const up = this.coopUpgradeState;
    if (!up || up.choices.length === 0 || !this.game.isCoopMode()) {
      this.liveUpgradeLayer.innerHTML = '';
      this.liveUpgradeLayer.classList.add('hidden');
      return;
    }

    const isEvolutionFork =
      up.choices.length === 2 && up.choices.every((c) => c.kind === 'synergy');

    const ru = isRu();
    const overflowBadgeHtml =
      up.pendingQueueCount > 0
        ? `<div class="live-upgrade-overflow" title="${up.pendingQueueCount} ${ru ? 'улучшений в очереди' : 'additional level-up(s) queued'}">+${up.pendingQueueCount}</div>`
        : '';

    const rerollBtnHtml =
      up.rerollsLeft > 0
        ? `<button type="button" class="live-reroll-btn" data-live-reroll ${
            up.pickInFlight ? 'disabled' : ''
          } title="${ru ? 'Перебросить выбор (клавиша R)' : 'Reroll upgrade choices (Hotkey: R)'}">${
            ru ? `ПЕРЕБРОС (${up.rerollsLeft}) [R]` : `REROLL (${up.rerollsLeft}) [R]`
          }</button>`
        : '';

    const sourceTag = isEvolutionFork
      ? ru
        ? 'ВЕТКА СЛИЯНИЯ'
        : 'EVOLUTION FORK'
      : up.source === 'boss_chest'
      ? ru
        ? 'СУНДУК БОССА'
        : 'BOSS CHEST'
      : ru
      ? 'НОВЫЙ УРОВЕНЬ'
      : 'LEVEL UP';

    const cardsHtml = up.choices
      .slice(0, 3)
      .map((choice, idx) => {
        const iconUrl =
          this.game.sprites.iconUrls[choice.iconId] ?? this.game.sprites.iconUrls.ascended_relic;
        const tierClass =
          choice.tier === 'synergy' || choice.tier === 'artifact'
            ? 'tier-gold'
            : choice.tier === 'milestone'
            ? 'tier-milestone'
            : 'tier-standard';

        const roleLabel =
          choice.branchRole && ru
            ? choice.branchRole === 'BOSS'
              ? 'БОСС'
              : choice.branchRole === 'TEAM'
              ? 'КОМАНДА'
              : 'РОЙ'
            : choice.branchRole ?? '';

        const roleBadgeHtml = choice.branchRole
          ? `<span class="branch-role-badge role-${choice.branchRole.toLowerCase()}">${roleLabel}</span>`
          : '';

        let displayTitle = choice.shortTitle;
        let displayTag = choice.shortTag;
        let displayDesc = choice.description;
        if (ru) {
          if (choice.kind === 'ability' && choice.abilityId) {
            displayTitle = trAbilityName(choice.abilityId, choice.shortTitle);
            if (choice.shortTag.startsWith('NEW')) displayTag = 'НОВОЕ';
            else if (choice.shortTag.startsWith('LV ')) displayTag = choice.shortTag.replace('LV ', 'Ур. ');
          } else if (choice.kind === 'synergy' && choice.synergyId) {
            const bKey = choice.branchKey === 'B' ? 'B' : 'A';
            displayTitle = choice.branchKey
              ? trBranchName(choice.synergyId, bKey, choice.shortTitle)
              : trSynergyName(choice.synergyId, choice.shortTitle);
            displayDesc = choice.branchKey
              ? trBranchDesc(choice.synergyId, bKey, choice.description)
              : trSynergyDesc(choice.synergyId, choice.description);
            displayTag = 'СЛИЯНИЕ';
          } else if (choice.kind === 'artifact' && choice.artifactId) {
            displayTitle = trArtifactName(choice.artifactId, choice.shortTitle);
            displayTag = 'АРТЕФАКТ';
          } else if (choice.kind === 'overcharge') {
            const base = choice.synergyId
              ? trSynergyName(choice.synergyId, choice.shortTitle)
              : choice.abilityId
              ? trAbilityName(choice.abilityId, choice.shortTitle)
              : choice.shortTitle;
            displayTitle = base;
            displayTag = `★${choice.nextLevel ?? 1}`;
          } else if (choice.kind === 'mastery') {
            displayTitle = trPassiveSourceName(choice.shortTitle);
            displayTag = trStatLabel(choice.shortTag);
          }
        }

        const descHtml = isEvolutionFork
          ? `<span class="live-upgrade-desc">${escapeHtml(displayDesc)}</span>`
          : '';

        let recipeHintHtml = '';
        if (!isEvolutionFork && choice.kind === 'ability' && choice.abilityId) {
          const syn = findSynergyForAbility(choice.abilityId);
          if (syn) {
            const partnerId =
              syn.requires[0] === choice.abilityId ? syn.requires[1] : syn.requires[0];
            const partner = ABILITIES[partnerId];
            const partnerLv = this.game.getAbilityLevel(partnerId);
            recipeHintHtml = `
              <span class="live-upgrade-recipe-hint ${partnerLv > 0 ? 'partner-owned' : ''}">
                +${escapeHtml(trAbilityName(partnerId, partner.name))} → ${escapeHtml(trSynergyName(syn.id, syn.name))}
              </span>
            `;
          }
        }

        return `
          <button
            type="button"
            class="live-upgrade-card ${tierClass} ${isEvolutionFork ? 'evolution-fork-card' : ''} ${
              up.pickInFlight ? 'picking' : ''
            }"
            data-live-pick="${idx}"
            ${up.pickInFlight ? 'disabled' : ''}
          >
            <span class="live-upgrade-hotkey">${idx + 1}</span>
            <span class="live-upgrade-icon" style="background:${choice.color}">
              <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(displayTitle)}" />
            </span>
            <span class="live-upgrade-copy">
              <span class="live-upgrade-headline">
                ${roleBadgeHtml}
                <span class="live-upgrade-title">${escapeHtml(displayTitle)}</span>
                ${this.renderFlavorChipsHtml(this.getChoiceFlavors(choice), true)}
                ${
                  isEvolutionFork
                    ? ''
                    : `<span class="live-upgrade-sep">·</span><span class="live-upgrade-tag">${escapeHtml(
                        displayTag
                      )}</span>`
                }
              </span>
              ${recipeHintHtml}
              ${descHtml}
            </span>
          </button>
        `;
      })
      .join('');

    this.liveUpgradeLayer.innerHTML = `
      <div class="live-upgrade-dock ${isEvolutionFork ? 'evolution-fork' : ''}" data-source="${up.source}">
        <div class="live-upgrade-meta">
          <span class="live-upgrade-source-pill ${
            up.source === 'boss_chest' || isEvolutionFork ? 'chest' : ''
          }">${sourceTag}</span>
          <span class="live-fusion-pill">${escapeHtml(this.formatFusionProgressLabel(this.game.getFusionProgress()))}</span>
          ${rerollBtnHtml}
          ${overflowBadgeHtml}
        </div>
        <div class="live-upgrade-cards ${isEvolutionFork ? 'fork-cols-2' : ''}">
          ${cardsHtml}
        </div>
      </div>
    `;

    const rerollBtn = this.liveUpgradeLayer.querySelector<HTMLButtonElement>('[data-live-reroll]');
    if (rerollBtn) {
      rerollBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      rerollBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.game.rerollCoopUpgrade()) {
          this.renderLiveUpgradeStrip();
        }
      });
    }

    const buttons = this.liveUpgradeLayer.querySelectorAll<HTMLButtonElement>('[data-live-pick]');
    buttons.forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        // Prevent touch taps on upgrade strip from spawning the canvas virtual joystick
        e.stopPropagation();
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.livePick) as UpgradeChoiceIndex;
        if (idx === 0 || idx === 1 || idx === 2) {
          this.game.pickCoopUpgrade(idx);
          this.renderLiveUpgradeStrip();
        }
      });
    });
  }

  // ==========================================================================
  // 3. LEVEL-UP & BOSS ARTIFACT MODALS
  // ==========================================================================

  private localizeChoice(choice: LevelUpChoice): {
    title: string;
    subtitle: string;
    description: string;
    passivePreview: string;
  } {
    if (!isRu()) {
      return {
        title: choice.title,
        subtitle: choice.subtitle,
        description: choice.description,
        passivePreview: choice.passivePreview ?? '',
      };
    }

    if (choice.kind === 'synergy' && choice.synergyId) {
      const syn = SYNERGIES[choice.synergyId];
      const bKey = choice.branchKey === 'B' ? 'B' : 'A';
      const title = choice.branchKey
        ? trBranchName(choice.synergyId, bKey, choice.title)
        : trSynergyName(choice.synergyId, syn.name);
      const description = choice.branchKey
        ? trBranchDesc(choice.synergyId, bKey, choice.description)
        : trSynergyDesc(choice.synergyId, syn.description);
      const subtitle =
        choice.branchRole === 'BOSS'
          ? 'Ветка B · Босс'
          : choice.branchRole === 'TEAM'
          ? 'Ветка B · Команда'
          : 'Ветка A · Рой';
      return {
        title,
        subtitle,
        description,
        passivePreview: trStatLabel(choice.passivePreview ?? ''),
      };
    }

    if (choice.kind === 'ability' && choice.abilityId) {
      const ab = ABILITIES[choice.abilityId];
      const title = trAbilityName(choice.abilityId, ab.name);
      const description = trAbilityDesc(choice.abilityId, ab.description);
      const nextLv = choice.nextLevel ?? 1;
      const subtitle = choice.isNew ? 'Новая способность • Ур. 1' : `Ур. ${nextLv - 1} → Ур. ${nextLv}`;
      let passivePreview = choice.passivePreview ?? '';
      if (nextLv === 5) {
        passivePreview = trAbilityPassive(choice.abilityId, 'lv5', passivePreview);
      } else if (nextLv === 10) {
        passivePreview = trAbilityPassive(choice.abilityId, 'lv10', passivePreview);
      } else {
        passivePreview = trStatLabel(passivePreview);
      }
      return { title, subtitle, description, passivePreview };
    }

    if (choice.kind === 'overcharge') {
      const baseName = choice.synergyId
        ? trSynergyName(choice.synergyId, choice.title)
        : choice.abilityId
        ? trAbilityName(choice.abilityId, choice.title)
        : choice.title;
      const nextStar = choice.nextLevel ?? 1;
      return {
        title: `${baseName} ★${nextStar}`,
        subtitle: `Перегрузка ★${nextStar}`,
        description: `×${OVERCHARGE_MULT.toFixed(2)} урона для этого оружия (всего ×${Math.pow(
          OVERCHARGE_MULT,
          nextStar
        ).toFixed(2)}).`,
        passivePreview: trStatLabel(choice.passivePreview ?? ''),
      };
    }

    return {
      title: trPassiveSourceName(choice.title),
      subtitle: 'БЕСКОНЕЧНОЕ МАСТЕРСТВО',
      description: trStatLabel(choice.description),
      passivePreview: trStatLabel(choice.passivePreview ?? ''),
    };
  }

  private renderLevelUpModal(choices: readonly LevelUpChoice[]): void {
    const ru = isRu();
    const queued = this.game.getPendingLevelUps();
    const rerollsLeft = this.game.getRerollsLeft();
    const isEvolutionFork =
      choices.length === 2 && choices.every((c) => c.kind === 'synergy');

    const queuePill =
      queued > 0
        ? `<span class="px-pill" style="background:var(--butter)">${
            ru ? `+${queued} В ОЧЕРЕДИ` : `+${queued} MORE QUEUED`
          }</span>`
        : '';

    const rerollBtnHtml =
      rerollsLeft > 0
        ? `<button type="button" class="px-btn px-btn-lavender modal-reroll-btn" data-modal-reroll>
             ${ru ? `ПЕРЕБРОС (${rerollsLeft}) [R]` : `REROLL CHOICES (${rerollsLeft}) [R]`}
           </button>`
        : '';

    const cardsHtml = choices
      .map((choice, idx) => {
        const loc = this.localizeChoice(choice);
        const isSynergy = choice.kind === 'synergy' && choice.synergyId;
        const isMilestone = choice.nextLevel === 5 || choice.nextLevel === 10;

        let iconUrl = '';
        let recipeHtml = '';
        let badgeHtml = '';

        if (isSynergy && choice.synergyId) {
          const syn = SYNERGIES[choice.synergyId];
          iconUrl = this.game.sprites.iconUrls[syn.iconId];
          const [reqA, reqB] = syn.requires;
          const abA = ABILITIES[reqA];
          const abB = ABILITIES[reqB];
          const role = choice.branchRole ?? 'SWARM';
          const roleLabel = ru
            ? role === 'BOSS'
              ? 'БОСС'
              : role === 'TEAM'
              ? 'КОМАНДА'
              : 'РОЙ'
            : role;
          badgeHtml = `
            <span class="choice-badge-group">
              <span class="branch-role-badge role-${role.toLowerCase()}">${roleLabel}</span>
              <span class="px-pill" style="background:var(--butter)">${ru ? '★ СЛИЯНИЕ' : '★ EVOLUTION'}</span>
            </span>
          `;
          recipeHtml = `
            <div class="choice-synergy-recipe">
              <img class="pixel-art" src="${this.game.sprites.iconUrls[abA.iconId]}" alt="${escapeHtml(trAbilityName(reqA, abA.name))}" />
              <span>+</span>
              <img class="pixel-art" src="${this.game.sprites.iconUrls[abB.iconId]}" alt="${escapeHtml(trAbilityName(reqB, abB.name))}" />
              <span>=</span>
              <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(trSynergyName(syn.id, syn.name))}" />
            </div>
          `;
        } else if (choice.kind === 'ability' && choice.abilityId) {
          const ab = ABILITIES[choice.abilityId];
          iconUrl = this.game.sprites.iconUrls[ab.iconId];
          let badgeText = loc.subtitle;
          let badgeBg = 'var(--cream-dark)';
          if (choice.isNew) {
            badgeText = ru ? 'НОВОЕ • УР. 1' : 'NEW • LV 1';
            badgeBg = 'var(--mint)';
          } else if (choice.nextLevel === 10) {
            badgeText = ru ? 'МАКС • УР. 10' : 'MAX • LV 10';
            badgeBg = 'var(--butter)';
          } else if (choice.nextLevel === 5) {
            badgeText = ru ? 'ВЕХА • УР. 5' : 'MILESTONE • LV 5';
            badgeBg = 'var(--baby-blue)';
          }
          badgeHtml = `<span class="px-pill" style="background:${badgeBg}">${escapeHtml(badgeText)}</span>`;
          const pairSyn = findSynergyForAbility(choice.abilityId);
          if (pairSyn) {
            const partnerId =
              pairSyn.requires[0] === choice.abilityId ? pairSyn.requires[1] : pairSyn.requires[0];
            const partner = ABILITIES[partnerId];
            const partnerLv = this.game.getAbilityLevel(partnerId);
            recipeHtml = `
              <div class="choice-recipe-hint ${partnerLv > 0 ? 'partner-owned' : ''}">
                <span class="choice-recipe-hint-tag">${ru ? 'СЛИЯНИЕ С' : 'FUSES W/'}</span>
                <img class="pixel-art" src="${this.game.sprites.iconUrls[partner.iconId]}" alt="${escapeHtml(trAbilityName(partnerId, partner.name))}" />
                <span class="choice-recipe-hint-text">${escapeHtml(trAbilityName(partnerId, partner.name))} → ${escapeHtml(trSynergyName(pairSyn.id, pairSyn.name))}</span>
              </div>
            `;
          }
        } else if (choice.kind === 'overcharge') {
          // Cake Stack Overcharge: endless ×1.06 per-weapon damage tiers
          iconUrl = this.game.sprites.iconUrls[choice.iconId];
          badgeHtml = `<span class="px-pill" style="background:var(--lavender)">${
            ru ? '★ ПЕРЕГРУЗКА' : '★ OVERCHARGE'
          } ${escapeHtml(`★${choice.nextLevel ?? 1}`)}</span>`;
        } else {
          // Endless Mastery fallback
          iconUrl = this.game.sprites.iconUrls.ascended_relic;
          badgeHtml = `<span class="px-pill" style="background:var(--peach)">${
            ru ? 'МАСТЕРСТВО' : 'ENDLESS MASTERY'
          }</span>`;
        }

        const passiveHtml = loc.passivePreview
          ? `<div class="choice-passive-box ${isSynergy ? 'synergy-bonus' : isMilestone ? 'milestone' : ''}">
              ${isMilestone ? '★ ' : ''}${escapeHtml(loc.passivePreview)}
            </div>`
          : '';

        return `
          <button
            type="button"
            class="choice-card ${isSynergy ? 'synergy-card' : ''}"
            data-levelup-idx="${idx}"
          >
            <div class="choice-top-row">
              ${badgeHtml}
              ${this.renderFlavorChipsHtml(this.getChoiceFlavors(choice))}
              <span class="choice-key-hint">[${idx + 1}]</span>
            </div>

            <div class="choice-icon-row">
              <div class="choice-icon-frame" style="background:${choice.color}">
                <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(loc.title)}" />
              </div>
              <div class="choice-title-wrap">
                <h3 class="choice-title">${escapeHtml(loc.title)}</h3>
                <div class="choice-subtitle">${escapeHtml(loc.subtitle)}</div>
              </div>
            </div>

            ${recipeHtml}

            <p class="choice-desc">${escapeHtml(loc.description)}</p>

            ${passiveHtml}
          </button>
        `;
      })
      .join('');

    const colsClass = choices.length === 1 ? 'cols-1' : choices.length === 2 ? 'cols-2' : '';

    this.levelUpLayer.innerHTML = `
      <div class="modal-card">
        <div class="modal-header-center">
          <h2 class="modal-banner">${
            isEvolutionFork
              ? ru
                ? 'ЭВОЛЮЦИЯ СЛИЯНИЯ! — ВЫБЕРИТЕ ВЕТКУ'
                : 'SYNERGY EVOLUTION! — CHOOSE YOUR PATH'
              : ru
              ? `НОВЫЙ УРОВЕНЬ! — УР. ${this.game.player.level}`
              : `LEVEL UP! — LV ${this.game.player.level}`
          }</h2>
          <p class="modal-sub">${
            isEvolutionFork
              ? ru
                ? 'Выберите 1 из 2 тактических веток (РОЙ для толпы или БОСС / КОМАНДА)'
                : 'Pick 1 of 2 tactical evolution branches (SWARM wave clear vs BOSS / TEAM)'
              : ru
              ? `Выберите 1 улучшение (занято ${this.game.getActiveSlots().length}/${MAX_ACTIVE_ABILITY_SLOTS} слотов)`
              : `Choose 1 upgrade (${this.game.getActiveSlots().length}/${MAX_ACTIVE_ABILITY_SLOTS} active slots used)`
          }</p>
          <div class="modal-header-pills">
            <span class="px-pill fusion-progress-pill">${escapeHtml(this.formatFusionProgressLabel(this.game.getFusionProgress()))}</span>
            ${queuePill}
            ${rerollBtnHtml}
          </div>
        </div>

        <div class="choices-grid ${colsClass}">
          ${cardsHtml}
        </div>
      </div>
    `;

    const rerollBtn = this.levelUpLayer.querySelector<HTMLButtonElement>('[data-modal-reroll]');
    if (rerollBtn) {
      rerollBtn.addEventListener('click', () => {
        this.game.rerollLevelUp();
      });
    }

    const buttons = this.levelUpLayer.querySelectorAll<HTMLButtonElement>('[data-levelup-idx]');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.levelupIdx);
        const choice = choices[idx];
        if (!choice) return;
        this.game.audio.unlock();
        this.game.audio.playClick();
        this.game.applyLevelUpChoice(choice);
      });
    });
  }

  private renderArtifactModal(choices: readonly ArtifactDef[]): void {
    const ru = isRu();
    const chestDataUrl = this.game.sprites.pickups.chest.toDataURL();

    const cardsHtml = choices
      .map((art, idx) => {
        const iconUrl = this.game.sprites.iconUrls[art.iconId];
        const artName = trArtifactName(art.id, art.name);
        const artDesc = trArtifactDesc(art.id, art.description);
        return `
          <button type="button" class="choice-card artifact-card" data-artifact-idx="${idx}">
            <div class="choice-top-row">
              <span class="px-pill" style="background:var(--butter)">
                ${
                  art.isFallback
                    ? ru
                      ? 'ВОЗНЕСЁННЫЙ ПИР'
                      : 'ASCENDED FEAST'
                    : ru
                    ? 'АРТЕФАКТ БОССА'
                    : 'BOSS ARTIFACT'
                }
              </span>
              <span class="choice-key-hint">[${idx + 1}]</span>
            </div>

            <div class="choice-icon-row">
              <div class="choice-icon-frame" style="background:${art.color}">
                <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(artName)}" />
              </div>
              <div class="choice-title-wrap">
                <h3 class="choice-title">${escapeHtml(artName)}</h3>
                <div class="choice-subtitle">${ru ? 'Общий пул артефактов (всего 16)' : 'Shared Artifact Pool (16 Total)'}</div>
              </div>
            </div>

            <p class="choice-desc">${escapeHtml(artDesc)}</p>

            <div class="choice-passive-box milestone">
              ★ ${escapeHtml(artDesc)}
            </div>
          </button>
        `;
      })
      .join('');

    const colsClass = choices.length === 1 ? 'cols-1' : choices.length === 2 ? 'cols-2' : '';

    this.artifactLayer.innerHTML = `
      <div class="modal-card">
        <div class="modal-header-center">
          <img class="pixel-art" src="${chestDataUrl}" width="44" height="44" alt="Boss Chest" />
          <h2 class="modal-banner">${ru ? 'СУНДУК БОССА ОТКРЫТ!' : 'BOSS CHEST OPENED!'}</h2>
          <p class="modal-sub">${ru ? 'Выберите постоянный артефакт на этот забег' : 'Select a permanent Artifact for this run'}</p>
        </div>

        <div class="choices-grid ${colsClass}">
          ${cardsHtml}
        </div>
      </div>
    `;

    const buttons = this.artifactLayer.querySelectorAll<HTMLButtonElement>('[data-artifact-idx]');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.artifactIdx);
        const art = choices[idx];
        if (!art) return;
        this.game.audio.unlock();
        this.game.audio.playClick();
        this.game.grantArtifact(art.id);
      });
    });
  }

  // ==========================================================================
  // 4. PAUSE MENU + SYNERGY REFERENCE PANEL + DEBUG TOOLS
  // ==========================================================================

  /** Cake Stack flavors carried by a level-up choice (abilities: 1, fusions/fusion overcharge: 1–2). */
  private getChoiceFlavors(choice: LevelUpChoice): FlavorTag[] {
    if (choice.synergyId) return getFusionFlavors(SYNERGIES[choice.synergyId].requires);
    if (choice.abilityId) return [ABILITY_FLAVORS[choice.abilityId]];
    return [];
  }

  /** Pastel flavor chips (e.g. `TOASTY`, `FIZZY`) for cards, recipes and tooltips. */
  private renderFlavorChipsHtml(flavors: readonly FlavorTag[], compact = false): string {
    if (flavors.length === 0) return '';
    const ru = isRu();
    return `<span class="flavor-chip-group">${flavors
      .map((f) => {
        const meta = FLAVORS[f];
        const fName = trFlavorName(f, meta.name);
        const fBlurb = trFlavorBlurb(f, meta.blurb);
        const tip = ru
          ? `Вкус «${fName}»: ${fBlurb}. Усиливается бонусом +% к вкусу «${fName}».`
          : `${meta.name} flavor: ${meta.blurb}. Boosted by +% ${meta.name} Damage.`;
        return `<span class="flavor-chip ${compact ? 'compact' : ''}" style="background:${meta.color}" title="${escapeHtml(
          tip
        )}">${escapeHtml(compact ? fName.slice(0, 1).toUpperCase() : fName.toUpperCase())}</span>`;
      })
      .join('')}</span>`;
  }

  /** Tiny colored corner pips marking a HUD slot's flavor(s). */
  private renderFlavorPipsHtml(flavors: readonly FlavorTag[]): string {
    return `<span class="flavor-pips">${flavors
      .map((f) => `<span class="flavor-pip" style="background:${FLAVORS[f].color}"></span>`)
      .join('')}</span>`;
  }

  /**
   * Magic-Survival-style overall stat sheet for the pause / build menu: flat damage, damage
   * increase, every multiplicative amplifier, crit, flavors, then offense / defense / utility.
   */
  private renderStatSheetHtml(
    heroId: HeroId,
    stats: ReturnType<GameEngine['getComputedStats']>,
    hpState: { hp: number }
  ): string {
    const ru = isRu();
    const cake = this.game.getCakeStackView();
    const classMult = CLASSES[heroId].baseStats.baseDamageMult ?? 1;
    const increase = cake.sweetnessMult / classMult - 1;
    const fusionMult = Math.pow(FUSION_TIER_MULT, cake.fusionTiers);
    const spoonMult = Math.pow(GOLDEN_SPOON_MULT, cake.goldenSpoons);
    const streakMult = 1 + cake.streakBonus;
    const critChance = cake.critChance;
    const critMult = cake.critMultiplier;
    // Expected crit factor including Double-Dip (crit²) / Triple-Dip (crit³) tiers past 100%
    const guaranteed = Math.min(3, Math.floor(critChance));
    const frac = Math.min(3, critChance) - guaranteed;
    const tierMult = (t: number): number => (t <= 0 ? 1 : Math.pow(critMult, t));
    const avgCrit =
      guaranteed >= 3 ? tierMult(3) : (1 - frac) * tierMult(guaranteed) + frac * tierMult(guaranteed + 1);
    const ampMult = cake.cakeTierMult * streakMult;
    const totalMult = cake.sweetnessMult * ampMult * avgCrit;
    const meltPerStatus = Math.round(
      (stats.hasCaramelizedHourglass ? MELT_PER_STATUS_HOURGLASS : MELT_PER_STATUS) * 100
    );
    const signedPct = (v: number): string => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`;

    type Row = [label: string, value: string, hint: string, emphasis?: 'total' | 'sub'];
    const heroName = trHeroName(heroId, CLASSES[heroId].name);
    const damageRows: Row[] = ru
      ? [
          ['Сахар (плоск./удар)', `+${formatBig(cake.sugar)}`, 'Добавляется к каждому удару × коэффициент способности'],
          ['Прирост урона', signedPct(increase), 'Сумма Сладости %: пассивки, артефакты, бонусы слияний'],
        ]
      : [
          ['Sugar (flat / hit)', `+${formatBig(cake.sugar)}`, "Added to every hit × each ability's Sugar Ratio"],
          ['Damage Increase', signedPct(increase), 'Additive Sweetness %: passives, artifacts, fusion bonuses'],
        ];
    if (Math.abs(classMult - 1) > 0.001) {
      damageRows.push(
        ru
          ? ['Модификатор класса', formatMult(classMult), `Урон роли: ${heroName}`]
          : ['Class Modifier', formatMult(classMult), `${heroName} role damage`]
      );
    }
    if (ru) {
      damageRows.push(
        ['Усиление урона', formatMult(ampMult), 'Умножает всё: Слияния × Золотые ложки × Сладкая серия'],
        ['· Слияния', `${formatMult(fusionMult)} (${cake.fusionTiers})`, `×${FUSION_TIER_MULT.toFixed(2)} за каждое слияние`, 'sub'],
        ['· Золотые ложки', `${formatMult(spoonMult)} (${cake.goldenSpoons})`, `×${GOLDEN_SPOON_MULT.toFixed(2)} за каждого босса`, 'sub'],
        ['· Сладкая серия', formatMult(streakMult), '+1% за 10 недавних убийств (макс. +60%)', 'sub'],
        ['Шанс крита', `${Math.round(critChance * 100)}%`, '>100% — Двойной крит (крит²), >200% — Тройной крит (крит³)'],
        ['Крит. урон', formatMult(critMult), critChance >= 1 ? `Двойной крит ×${tierMult(2).toFixed(2)}` : 'Урон при крите'],
        ['Урон по боссам', formatMult(cake.bossDamageMult), 'Бонус класса по боссам (Стрелок также по элите)'],
        ['Таяние', `+${meltPerStatus}%/статус`, 'Замедление, заморозка, ожог, оглушение + срез брони усиливают ВЕСЬ урон команды'],
        ['Итоговый множитель', formatMult(totalMult), 'Прирост × Класс × Усиление × средний крит (до Сахара и Вкусов)', 'total']
      );
    } else {
      damageRows.push(
        ['Damage Amp', formatMult(ampMult), 'Multiplies everything: Fusions × Golden Spoons × Sweet Streak'],
        ['· Fusions', `${formatMult(fusionMult)} (${cake.fusionTiers})`, `×${FUSION_TIER_MULT.toFixed(2)} per active fusion`, 'sub'],
        ['· Golden Spoons', `${formatMult(spoonMult)} (${cake.goldenSpoons})`, `×${GOLDEN_SPOON_MULT.toFixed(2)} per boss killed`, 'sub'],
        ['· Sweet Streak', formatMult(streakMult), '+1% per 10 recent kills (max +60%)', 'sub'],
        ['Crit Chance', `${Math.round(critChance * 100)}%`, 'Past 100% rolls Double-Dip (crit²), past 200% Triple-Dip (crit³)'],
        ['Crit Damage', formatMult(critMult), critChance >= 1 ? `Double-Dip ×${tierMult(2).toFixed(2)}` : 'Damage on crit'],
        ['Boss Damage', formatMult(cake.bossDamageMult), 'Class role multiplier vs bosses (Ranger also vs elites)'],
        ['Melt', `+${meltPerStatus}%/status`, 'Chill, freeze, burn, stun + armor shred amplify ALL party damage'],
        ['Total Multiplier', formatMult(totalMult), 'Increase × Class × Amp × average crit (before Sugar & Flavor)', 'total']
      );
    }

    const flavorChips = FLAVOR_LIST.map((f) => {
      const meta = FLAVORS[f];
      const fName = trFlavorName(f, meta.name);
      const fBlurb = trFlavorBlurb(f, meta.blurb);
      const pct = Math.round((cake.flavorPools[f] ?? 0) * 100);
      return `<span class="cake-flavor-chip ${pct > 0 ? '' : 'empty'}" style="background:${meta.color}" title="${escapeHtml(
        `${fName}: ${fBlurb}`
      )}">${escapeHtml(fName)} +${pct}%</span>`;
    }).join('');

    const cdr = 1 - stats.cooldownMult;
    const offenseRows: Row[] = ru
      ? [
          ['Перезарядка', cdr > 0 ? `-${Math.round(cdr * 100)}%` : '0%', 'Ускорение атак (минимум ×0.42)'],
          ['Область', formatPercent(stats.areaMult), 'Размер зон, взрывов и дуг'],
          ['+Снаряды', `+${stats.projectileBonus}`, 'Доп. снаряды за выстрел (макс. +1)'],
          ['+Пробитие', `+${stats.pierceBonus}`, 'Доп. пробиваемые враги'],
          ['Отбрасывание', formatPercent(stats.knockbackMult), 'Сила отталкивания'],
        ]
      : [
          ['Cooldown', cdr > 0 ? `-${Math.round(cdr * 100)}%` : '0%', 'Faster casts (floor ×0.42)'],
          ['Area', formatPercent(stats.areaMult), 'Size of zones, explosions, arcs'],
          ['+Projectiles', `+${stats.projectileBonus}`, 'Extra projectiles per cast (max +1)'],
          ['+Pierce', `+${stats.pierceBonus}`, 'Extra enemies pierced'],
          ['Knockback', formatPercent(stats.knockbackMult), 'Push strength'],
        ];
    const defenseRows: Row[] = ru
      ? [
          ['Макс. HP', `${hpState.hp} / ${Math.round(stats.maxHp)}`, 'Текущее / максимальное здоровье'],
          ['Регенерация', `${stats.hpRegen.toFixed(1)}/с`, 'Здоровье в секунду'],
          ['Броня', formatPercent(stats.armor), 'Снижает весь получаемый урон'],
          ['Защ. от контакта', formatPercent(stats.contactDamageResist), 'Снижает урон от касания врагов'],
        ]
      : [
          ['Max HP', `${hpState.hp} / ${Math.round(stats.maxHp)}`, 'Current / maximum health'],
          ['HP Regen', `${stats.hpRegen.toFixed(1)}/s`, 'Health per second'],
          ['Armor', formatPercent(stats.armor), 'Reduces all damage taken'],
          ['Contact Resist', formatPercent(stats.contactDamageResist), 'Reduces body-contact damage'],
        ];
    if (stats.flatDamageReduction > 0) {
      defenseRows.push(
        ru
          ? ['Плоск. защита', `-${stats.flatDamageReduction}`, 'Вычитается из каждого удара']
          : ['Flat Reduction', `-${stats.flatDamageReduction}`, 'Subtracted from every hit']
      );
    }
    const special = [
      stats.hasWhippedMirageBell ? (ru ? 'Эхо 6-го' : '6th Echo') : '',
      stats.hasRetributionAegis ? (ru ? 'Эгида' : 'Aegis') : '',
      stats.hasSourLemonBattery ? (ru ? 'Молния 15%' : 'Arc 15%') : '',
      stats.hasMarshmallowCushion ? (ru ? 'Подушка' : 'Cushion') : '',
      stats.bonusRerolls > 0 ? (ru ? `+${stats.bonusRerolls} переброс` : `+${stats.bonusRerolls} Reroll`) : '',
    ]
      .filter(Boolean)
      .join(', ');
    const utilityRows: Row[] = ru
      ? [
          ['Скорость', `${Math.round(stats.moveSpeed)}`, 'Пикселей в секунду'],
          ['Подбор', `${Math.round(stats.pickupRadius)}px`, 'Радиус подбора опыта'],
          ['Опыт', formatPercent(stats.xpGainMult), 'Множитель опыта'],
        ]
      : [
          ['Move Speed', `${Math.round(stats.moveSpeed)}`, 'Pixels per second'],
          ['Pickup', `${Math.round(stats.pickupRadius)}px`, 'XP gem pickup radius'],
          ['XP Gain', formatPercent(stats.xpGainMult), 'XP from gems'],
        ];
    if (special) utilityRows.push([ru ? 'Особое' : 'Special', special, ru ? 'Эффекты артефактов' : 'Artifact effects']);

    const renderRows = (rows: Row[]): string =>
      rows
        .map(
          ([label, value, hint, emphasis]) => `
            <div class="sheet-row ${emphasis ?? ''}" title="${escapeHtml(hint)}">
              <span class="sheet-label">${escapeHtml(label)}</span>
              <span class="sheet-value">${escapeHtml(value)}</span>
            </div>
          `
        )
        .join('');
    const group = (title: string, rows: Row[], extra = ''): string => `
      <div class="sheet-group">
        <div class="sheet-group-title">${escapeHtml(title)}</div>
        ${renderRows(rows)}
        ${extra}
      </div>
    `;

    return `
      <h3 class="pause-section-title">
        <span>${ru ? 'Характеристики' : 'Stats'}</span>
        <span class="px-pill" style="background:var(--butter)" title="${
          ru
            ? 'Прирост урона × Класс × Усиление × средний крит'
            : 'Damage Increase × Class × Damage Amp × average crit'
        }">${ru ? 'УРОН' : 'DMG'} ${escapeHtml(formatMult(totalMult))}</span>
      </h3>
      <div class="stat-sheet">
        ${group(
          ru ? 'Урон' : 'Damage',
          damageRows,
          `<div class="sheet-row sheet-flavors"><span class="sheet-label">${
            ru ? 'Урон вкусов' : 'Flavor Damage'
          }</span><span class="cake-flavor-chips">${flavorChips}</span></div>`
        )}
        <div class="sheet-side">
          ${group(ru ? 'Атака' : 'Offense', offenseRows)}
          ${group(ru ? 'Защита' : 'Defense', defenseRows)}
          ${group(ru ? 'Утилита' : 'Utility', utilityRows)}
        </div>
      </div>
    `;
  }

  private renderPauseModal(): void {
    const ru = isRu();
    const isCoop = this.game.isCoopMode();
    const heroId = this.game.getLocalHeroId();
    const level = this.game.getLocalLevel();
    const hpState = this.game.getLocalHp();
    const classDef = CLASSES[heroId];
    const heroName = trHeroName(heroId, classDef.name);
    const stats = this.game.getComputedStats();
    const passives = this.game.getGlobalPassives();
    const synergies = getSynergiesForClass(heroId);
    const ownedSynergies = this.game.getOwnedSynergies();
    const muted = this.game.audio.isMuted();
    const aimMode = this.game.input.getAimMode();
    const teammateFx = this.game.getTeammateEffectsMode();
    const graphics = this.game.getGraphicsQuality();
    const fusionSlots = this.game.getFusionSlots();
    const activeBranchBySyn = new Map<SynergyId, EvolutionBranchId>();
    for (const slot of fusionSlots) {
      if (slot.kind === 'synergy' && slot.branchId) {
        activeBranchBySyn.set(slot.id as SynergyId, slot.branchId);
      }
    }

    const statSheetHtml = this.renderStatSheetHtml(heroId, stats, hpState);

    const passivesHtml =
      passives.length > 0
        ? passives
            .map((p) => {
              const tagMap: Record<typeof p.sourceType, { text: string; cls: string }> = {
                ability_lv5: { text: ru ? 'УР. 5' : 'LV 5', cls: 'lv5' },
                ability_lv10: { text: ru ? 'УР. 10' : 'LV 10', cls: 'lv10' },
                synergy: { text: ru ? 'СЛИЯН.' : 'SYN', cls: 'synergy' },
                artifact: { text: ru ? 'АРТ.' : 'ART', cls: 'artifact' },
                mastery: { text: ru ? 'МАСТ.' : 'MST', cls: 'mastery' },
              };
              const tag = tagMap[p.sourceType];
              return `
                <div class="passive-item">
                  <span><strong>${escapeHtml(trPassiveSourceName(p.sourceName))}:</strong> ${escapeHtml(trStatLabel(p.label))}</span>
                  <span class="passive-tag ${tag.cls}">${tag.text}</span>
                </div>
              `;
            })
            .join('')
        : `<div class="class-best-empty">${
            ru
              ? 'Прокачайте способности до 5 / 10 ур. или соберите артефакты боссов, чтобы накопить постоянные пассивки.'
              : 'Reach Ability Lv 5 / Lv 10 or collect Boss Artifacts to accumulate permanent global passives.'
          }</div>`;

    const synergyRowsHtml = synergies
      .map((syn) => {
        const [reqA, reqB] = syn.requires;
        const abA = ABILITIES[reqA];
        const abB = ABILITIES[reqB];
        const abAName = trAbilityName(abA.id, abA.name);
        const abBName = trAbilityName(abB.id, abB.name);
        const synName = trSynergyName(syn.id, syn.name);
        const synDesc = trSynergyDesc(syn.id, syn.description);
        const lvA = this.game.getAbilityLevel(reqA);
        const lvB = this.game.getAbilityLevel(reqB);
        const isUnlocked = ownedSynergies.has(syn.id);
        const isReady = !isUnlocked && lvA >= MAX_ABILITY_LEVEL && lvB >= MAX_ABILITY_LEVEL;
        const inProgress = !isUnlocked && !isReady && (lvA > 0 || lvB > 0);

        const rowClass = isUnlocked ? 'unlocked' : isReady ? 'ready' : '';
        const statusText = isUnlocked
          ? ru
            ? 'СОБРАНО ★'
            : 'EVOLVED ★'
          : isReady
          ? ru
            ? 'ГОТОВО НА УРОВНЕ!'
            : 'READY ON LV UP!'
          : inProgress
          ? ru
            ? 'В ПРОЦЕССЕ'
            : 'IN PROGRESS'
          : ru
          ? 'ЗАКРЫТО'
          : 'LOCKED';
        const statusClass = isUnlocked
          ? 'unlocked'
          : isReady
          ? 'ready'
          : inProgress
          ? 'progress'
          : '';

        const partAClass = lvA >= MAX_ABILITY_LEVEL ? 'maxed' : lvA > 0 ? 'owned' : '';
        const partBClass = lvB >= MAX_ABILITY_LEVEL ? 'maxed' : lvB > 0 ? 'owned' : '';

        return `
          <div class="synergy-ref-row ${rowClass}">
            <div class="synergy-formula">
              <span class="syn-part ${partAClass}">
                <img class="pixel-art" src="${this.game.sprites.iconUrls[abA.iconId]}" alt="${escapeHtml(abAName)}" />
                <span>${escapeHtml(abAName)} (${lvA}/${MAX_ABILITY_LEVEL})</span>
              </span>
              <span class="syn-op">+</span>
              <span class="syn-part ${partBClass}">
                <img class="pixel-art" src="${this.game.sprites.iconUrls[abB.iconId]}" alt="${escapeHtml(abBName)}" />
                <span>${escapeHtml(abBName)} (${lvB}/${MAX_ABILITY_LEVEL})</span>
              </span>
              <span class="syn-op">=</span>
              <span class="syn-part result">
                <img class="pixel-art" src="${this.game.sprites.iconUrls[syn.iconId]}" alt="${escapeHtml(synName)}" />
                <span>${escapeHtml(synName)}</span>
              </span>
            </div>
            <div class="syn-meta-row">
              <span>${escapeHtml(synDesc)}</span>
              ${this.renderFlavorChipsHtml(getFusionFlavors(syn.requires))}
              <span class="syn-status-badge ${statusClass}">${statusText}</span>
            </div>
            ${this.renderSynergyBranchesHtml(syn, activeBranchBySyn.get(syn.id))}
          </div>
        `;
      })
      .join('');

    const statsHidden = this.pauseTab !== 'stats' ? 'pause-panel-hidden' : '';
    const synHidden = this.pauseTab !== 'synergies' ? 'pause-panel-hidden' : '';

    this.pauseLayer.classList.toggle('coop-live-pause', isCoop);

    const fp = this.game.getFusionProgress();
    const fpLabel = ru
      ? fp.active >= fp.max
        ? `СЛИЯНИЯ ${fp.active}/${fp.max} МАКС`
        : fp.nextLevel !== null
        ? `СЛИЯНИЯ ${fp.active}/${fp.unlocked} (СЛЕД. УР.${fp.nextLevel})`
        : `СЛИЯНИЯ ${fp.active}/${fp.unlocked}`
      : fp.label;

    this.pauseLayer.innerHTML = `
      <div class="modal-card ${isCoop ? 'coop-live-pause-card' : ''}">
        <div class="pause-header">
          <div class="pause-title-group">
            <h2 class="modal-banner">${isCoop ? (ru ? 'СБОРКА И РЕЦЕПТЫ' : 'BUILD & RECIPES') : ru ? 'ПАУЗА' : 'PAUSED'}</h2>
            ${
              isCoop
                ? `<span class="live-match-badge" title="${
                    ru ? 'В коопе матч не ставится на паузу при просмотре рецептов' : 'Co-op matches never pause while viewing recipes'
                  }">● ${ru ? 'ИГРА ИДЁТ' : 'LIVE MATCH'}</span>`
                : ''
            }
            <span class="px-pill" style="background:${classDef.accentColor}">
              ${escapeHtml(heroName.toUpperCase())} • ${ru ? 'УР.' : 'LV'} ${level} • ${formatTime(this.game.getElapsedRunSec())}
            </span>
          </div>
          <div class="pause-actions">
            <button type="button" class="px-btn px-btn-primary" data-pause-resume>${isCoop ? (ru ? 'ЗАКРЫТЬ' : 'CLOSE') : ru ? 'ПРОДОЛЖИТЬ' : 'RESUME'}</button>
            ${
              isCoop
                ? `<button type="button" class="px-btn px-btn-coral" data-pause-menu>${ru ? 'ПОКИНУТЬ МАТЧ' : 'LEAVE MATCH'}</button>`
                : `
                  <button type="button" class="px-btn px-btn-peach" data-pause-restart>${ru ? 'ЗАНОВО' : 'RESTART'}</button>
                  <button type="button" class="px-btn" data-pause-menu>${ru ? 'В МЕНЮ' : 'MAIN MENU'}</button>
                `
            }
            ${this.renderRunCsvButtonHtml()}
            <button type="button" class="px-btn ${aimMode === 'mouse' ? 'px-btn-blue' : ''}" data-pause-aim>
              ${aimMode === 'mouse' ? t('hud.aimMouse', 'AIM: MOUSE') : t('hud.aimAuto', 'AIM: AUTO')}
            </button>
            <button type="button" class="px-btn ${
              teammateFx === 'full'
                ? 'px-btn-mint'
                : teammateFx === 'dimmed'
                ? 'px-btn-lavender'
                : 'px-btn-coral'
            }" data-pause-teammate-fx title="${
              ru
                ? 'Прозрачность эффектов и снарядов союзников (Полные / Приглуш. / Выкл)'
                : 'Toggle Co-op Teammate Projectile & Ability Opacity (Full / Dimmed / Off)'
            }">
              ${ru ? 'ЭФФЕКТЫ СОЮЗНИКОВ' : 'TEAMMATE EFFECTS'}: ${this.formatTeammateEffectsLabel(teammateFx)}
            </button>
            <button type="button" class="px-btn ${graphicsBtnClass(graphics)}" data-pause-graphics title="${
              ru ? 'Качество графики (Низк. / Средн. / Высок.)' : 'Toggle Canvas Graphics Tier (Low / Medium / High)'
            }">
              ${t('settings.graphicsShort', 'GRAPHICS')}: ${formatGraphicsLabel(graphics)}
            </button>
            <button type="button" class="px-btn ${muted ? 'px-btn-coral' : 'px-btn-butter'}" data-pause-mute>
              ${muted ? t('settings.soundOff', 'SFX: OFF') : t('settings.soundOn', 'SFX: ON')}
            </button>
          </div>
        </div>

        ${
          isCoop
            ? `<div class="live-match-warning">${
                ru
                  ? 'В коопе игра НЕ ставится на паузу — следите за боссами и волнами! Нажмите ESC / P, чтобы быстро закрыть.'
                  : 'Co-op stays LIVE while this menu is open — watch out for bosses & waves! Press ESC / P to close quickly.'
              }</div>`
            : ''
        }

        <div class="pause-tabs">
          <button type="button" class="px-btn pause-tab-btn ${this.pauseTab === 'stats' ? 'active' : ''}" data-pause-tab="stats" title="${ru ? 'Переключить: Tab' : 'Switch tabs: Tab'}">
            ${ru ? 'СТАТЫ И ПАССИВКИ' : 'STATS & PASSIVES'}
          </button>
          <button type="button" class="px-btn pause-tab-btn ${this.pauseTab === 'synergies' ? 'active' : ''}" data-pause-tab="synergies" title="${ru ? 'Переключить: Tab' : 'Switch tabs: Tab'}">
            ${ru ? 'СЛИЯНИЯ' : 'FUSIONS'} (${fp.active}/${fp.max})
          </button>
        </div>

        <div class="pause-grid">
          <div class="pause-section ${statsHidden}" data-pause-panel="stats">
            ${statSheetHtml}

            <h3 class="pause-section-title" style="margin-top:4px">
              <span>${ru ? 'Собранные артефакты' : 'Owned Artifacts'}</span>
              <span class="px-pill">${this.game.getOwnedArtifacts().length}/16</span>
            </h3>
            <div class="pause-artifacts-bar">
              ${
                this.game.getOwnedArtifacts().length > 0
                  ? this.game
                      .getOwnedArtifacts()
                      .map((artId) => {
                        const art = getArtifactDef(artId);
                        const artName = trArtifactName(art.id, art.name);
                        const artDesc = trArtifactDesc(art.id, art.description);
                        return `
                          <div class="hud-artifact-chip" style="background:${art.color}" title="${escapeHtml(artName)}: ${escapeHtml(artDesc)}">
                            <img class="pixel-art" src="${this.game.sprites.iconUrls[art.iconId]}" alt="${escapeHtml(artName)}" />
                          </div>
                        `;
                      })
                      .join('')
                  : `<span class="pause-artifacts-empty">${
                      ru
                        ? 'Побеждайте боссов и открывайте сундуки, чтобы собирать артефакты.'
                        : 'Defeat bosses & open chests to collect Artifacts.'
                    }</span>`
              }
            </div>

            <h3 class="pause-section-title" style="margin-top:4px">
              <span>${ru ? 'Глобальные пассивки' : 'Global Passives'}</span>
              <span class="px-pill">${passives.length} ${ru ? 'АКТИВНО' : 'ACTIVE'}</span>
            </h3>
            <div class="passives-list">
              ${passivesHtml}
            </div>
          </div>

          <div class="pause-section ${synHidden}" data-pause-panel="synergies">
            <h3 class="pause-section-title">
              <span>${escapeHtml(heroName)} — ${ru ? `Рецепты слияний (${synergies.length} веток • Макс. 3/забег)` : `Fusion Recipes (${synergies.length} Paths • Max 3/Run)`}</span>
              <span class="px-pill fusion-progress-pill">${escapeHtml(fpLabel)}</span>
            </h3>
            <div class="synergy-ref-list">
              ${synergyRowsHtml}
            </div>
          </div>
        </div>

        ${
          this.debugUnlocked && !isCoop
            ? `
        <div class="debug-bar">
          <h3 class="pause-section-title">
            <span>${ru ? 'Инструменты отладки' : 'Debug Tools'}</span>
            <span style="font-size:10px;color:var(--text-muted)">${ru ? 'Мгновенный спавн боссов и тест прогрессии' : 'Instant Boss & Progression Testing'}</span>
          </h3>
          <div class="debug-buttons">
            <button type="button" class="px-btn px-btn-peach" data-debug-boss="king_mochi">${ru ? 'Спавн: Король Моти' : 'Spawn King Mochi'}</button>
            <button type="button" class="px-btn px-btn-mint" data-debug-boss="twin_macaron_mint">${ru ? 'Спавн: Близнецы Макарон' : 'Spawn Twin Macarons'}</button>
            <button type="button" class="px-btn px-btn-lavender" data-debug-boss="lady_wisteria">${ru ? 'Спавн: Леди Глициния' : 'Spawn Lady Wisteria'}</button>
            <button type="button" class="px-btn px-btn-peach" data-debug-boss="countess_tiramisu">${ru ? 'Спавн: Графиня Тирамису' : 'Spawn Countess Tiramisu'}</button>
            <button type="button" class="px-btn px-btn-blue" data-debug-boss="aegis">${ru ? 'Спавн: Эгида' : 'Spawn Aegis'}</button>
            <button type="button" class="px-btn px-btn-butter" data-debug-levels="5">${ru ? '+5 уровней' : '+5 Levels'}</button>
          </div>
        </div>
        `
            : ''
        }

        ${
          this.pauseConfirmAction
            ? `
        <div class="pause-confirm-overlay" data-pause-confirm-overlay>
          <div class="pause-confirm-card">
            <h3 class="pause-confirm-title">
              ${
                this.pauseConfirmAction === 'restart'
                  ? ru
                    ? 'НАЧАТЬ ЗАБЕГ ЗАНОВО?'
                    : 'RESTART RUN?'
                  : isCoop
                  ? ru
                    ? 'ПОКИНУТЬ КООП-МАТЧ?'
                    : 'LEAVE CO-OP MATCH?'
                  : ru
                  ? 'ВЫЙТИ В ГЛАВНОЕ МЕНЮ?'
                  : 'EXIT TO MAIN MENU?'
              }
            </h3>
            <p class="pause-confirm-text">
              ${
                isCoop
                  ? ru
                    ? 'Отключиться от отряда и вернуться в главное меню?'
                    : 'Disconnect from your squad and return to the Main Menu?'
                  : ru
                  ? 'Завершить текущий забег? Текущий прогресс будет потерян.'
                  : 'Abandon current run? Current progress will be lost.'
              }
            </p>
            <div class="pause-confirm-actions">
              <button type="button" class="px-btn" data-pause-confirm-cancel>${ru ? 'ОТМЕНА' : 'CANCEL'}</button>
              <button type="button" class="px-btn px-btn-coral" data-pause-confirm-yes>
                ${
                  this.pauseConfirmAction === 'restart'
                    ? ru
                      ? 'НАЧАТЬ ЗАНОВО'
                      : 'CONFIRM RESTART'
                    : isCoop
                    ? ru
                      ? 'ПОКИНУТЬ МАТЧ'
                      : 'LEAVE MATCH'
                    : ru
                    ? 'ВЫЙТИ В МЕНЮ'
                    : 'EXIT TO MENU'
                }
              </button>
            </div>
          </div>
        </div>
        `
            : ''
        }
      </div>
    `;

    // Bind Pause Actions
    this.pauseLayer.querySelector('[data-pause-resume]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.pauseConfirmAction = null;
      this.game.resume();
    });

    this.bindRunCsvButton(this.pauseLayer);

    this.pauseLayer.querySelector('[data-pause-restart]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.pauseConfirmAction = 'restart';
      this.renderPauseModal();
    });

    this.pauseLayer.querySelector('[data-pause-menu]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.pauseConfirmAction = 'menu';
      this.renderPauseModal();
    });

    this.pauseLayer.querySelector('[data-pause-confirm-cancel]')?.addEventListener('click', () => {
      this.game.audio.playClick();
      this.pauseConfirmAction = null;
      this.renderPauseModal();
    });

    this.pauseLayer.querySelector('[data-pause-confirm-yes]')?.addEventListener('click', () => {
      const action = this.pauseConfirmAction;
      this.pauseConfirmAction = null;
      this.game.audio.unlock();
      this.game.audio.playClick();
      if (action === 'restart' && !isCoop) {
        this.resetHudCaches();
        this.game.startRun(this.game.player.heroId);
      } else if (action === 'menu') {
        if (isCoop) {
          this.coopRoomState = null;
          this.game.leaveCoopRoom();
        } else {
          this.game.setState('menu');
        }
      }
    });

    this.pauseLayer.querySelector('[data-pause-aim]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      const next = this.game.input.toggleAimMode();
      this.updateAimButtons(next);
    });

    this.pauseLayer.querySelector('[data-pause-teammate-fx]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      const next = this.game.cycleTeammateEffectsMode();
      this.updateTeammateEffectsButton(next);
    });

    this.pauseLayer.querySelector('[data-pause-graphics]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      const next = this.game.cycleGraphicsQuality();
      this.updateGraphicsButtons(next);
    });

    this.pauseLayer.querySelector('[data-pause-mute]')?.addEventListener('click', () => {
      this.game.audio.toggleMute();
      this.updateMuteButtons(this.game.audio.isMuted());
    });

    // Bind Pause Tabs (Stats / Fusions) — same on desktop and mobile
    const tabBtns = this.pauseLayer.querySelectorAll<HTMLButtonElement>('[data-pause-tab]');
    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.pauseTab = btn.dataset.pauseTab as PauseTab;
        this.game.audio.playClick();
        this.renderPauseModal();
      });
    });

    // Bind Debug Tools (Solo Offline only)
    const bossBtns = this.pauseLayer.querySelectorAll<HTMLButtonElement>('[data-debug-boss]');
    bossBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const bossId = btn.dataset.debugBoss as BossId;
        this.game.audio.unlock();
        this.game.audio.playClick();
        this.game.spawnBoss(bossId);
        this.game.resume();
      });
    });

    this.pauseLayer.querySelector('[data-debug-levels]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.grantLevels(5);
      this.game.resume();
    });
  }

  // ==========================================================================
  // 5. GAME OVER & CO-OP MATCH SUMMARY MODALS
  // ==========================================================================

  /** "Download run CSV" button (balance telemetry, sampled every 10s). Hidden until data exists. */
  private renderRunCsvButtonHtml(): string {
    if (!this.game.hasRunTelemetry()) return '';
    const label = isRu() ? 'СКАЧАТЬ CSV ЗАБЕГА' : 'DOWNLOAD RUN CSV';
    const title = isRu()
      ? 'Таблица баланса: каждые 10 с + урон по источникам'
      : 'Balance log: one row per 10s + damage by source';
    return `<button type="button" class="px-btn px-btn-butter" data-run-csv title="${title}">${label}</button>`;
  }

  private bindRunCsvButton(layer: HTMLElement): void {
    layer.querySelector('[data-run-csv]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.game.downloadRunTelemetryCsv();
    });
  }

  private renderGameOverModal(summary: RunStatsSnapshot): void {
    const ru = isRu();
    const heroId = this.game.player.heroId;
    const classDef = CLASSES[heroId];
    const heroName = trHeroName(heroId, classDef.name);
    const heroTitle = trHeroTitle(heroId, classDef.title);
    const heroDataUrl = this.heroIconUrls[heroId];
    const nb = summary.newBests;

    const slotsHtml = [...this.game.getFusionSlots(), ...this.game.getActiveSlots()]
      .map((slot) => {
        if (slot.kind === 'synergy') {
          const syn = SYNERGIES[slot.id as keyof typeof SYNERGIES];
          const sName = trSynergyName(syn.id, syn.name);
          return `
            <div class="hud-ability-slot synergy" title="${escapeHtml(sName)}">
              <img class="pixel-art" src="${this.game.sprites.iconUrls[syn.iconId]}" alt="${escapeHtml(sName)}" />
              <span class="hud-slot-lv syn">★</span>
            </div>
          `;
        }
        const ab = ABILITIES[slot.id as keyof typeof ABILITIES];
        const abName = trAbilityName(ab.id, ab.name);
        return `
          <div class="hud-ability-slot" title="${escapeHtml(abName)} ${ru ? 'Ур.' : 'Lv'} ${slot.level}">
            <img class="pixel-art" src="${this.game.sprites.iconUrls[ab.iconId]}" alt="${escapeHtml(abName)}" />
            <span class="hud-slot-lv ${slot.level >= MAX_ABILITY_LEVEL ? 'max' : ''}">
              ${slot.level >= MAX_ABILITY_LEVEL ? (ru ? 'МАКС' : 'MAX') : `${ru ? 'У' : 'L'}${slot.level}`}
            </span>
          </div>
        `;
      })
      .join('');

    const artifactsHtml = this.game
      .getOwnedArtifacts()
      .map((artId) => {
        const art = getArtifactDef(artId);
        const artName = trArtifactName(art.id, art.name);
        return `
          <div class="hud-artifact-chip" style="background:${art.color}" title="${escapeHtml(artName)}">
            <img class="pixel-art" src="${this.game.sprites.iconUrls[art.iconId]}" alt="${escapeHtml(artName)}" />
          </div>
        `;
      })
      .join('');

    this.gameOverLayer.innerHTML = `
      <div class="modal-card modal-card-narrow">
        <div class="modal-header-center">
          <div class="gameover-hero-row">
            <div class="class-preview-box" style="background:${classDef.accentColor};width:56px;height:56px">
              <img class="pixel-art" src="${heroDataUrl}" width="42" height="42" alt="${escapeHtml(heroName)}" />
            </div>
            <div style="text-align:left">
              <h2 class="modal-banner">${ru ? 'ЗАБЕГ ОКОНЧЕН' : 'RUN COMPLETE'}</h2>
              <p class="modal-sub">${escapeHtml(heroName)} — ${escapeHtml(heroTitle)}</p>
            </div>
          </div>
          ${nb?.any ? `<span class="new-best-badge">${ru ? '★ НОВЫЙ ЛИЧНЫЙ РЕКОРД! ★' : '★ NEW PERSONAL RECORD! ★'}</span>` : ''}
        </div>

        <div class="gameover-stats-grid">
          <div class="gameover-stat-tile">
            <span class="gameover-stat-label">${ru ? 'Время' : 'Time Survived'}</span>
            <span class="gameover-stat-value">${formatTime(summary.elapsedRunSec)}</span>
            ${nb?.time ? `<span class="new-best-badge">${ru ? 'РЕКОРД!' : 'NEW BEST!'}</span>` : ''}
          </div>
          <div class="gameover-stat-tile">
            <span class="gameover-stat-label">${ru ? 'Уровень' : 'Level Reached'}</span>
            <span class="gameover-stat-value">${ru ? 'УР.' : 'LV'} ${summary.level}</span>
            ${nb?.level ? `<span class="new-best-badge">${ru ? 'РЕКОРД!' : 'NEW BEST!'}</span>` : ''}
          </div>
          <div class="gameover-stat-tile">
            <span class="gameover-stat-label">${ru ? 'Врагов повержено' : 'Enemies Defeated'}</span>
            <span class="gameover-stat-value">${summary.kills}</span>
            ${nb?.kills ? `<span class="new-best-badge">${ru ? 'РЕКОРД!' : 'NEW BEST!'}</span>` : ''}
          </div>
          <div class="gameover-stat-tile">
            <span class="gameover-stat-label">${ru ? 'Боссов повержено' : 'Bosses Slain'}</span>
            <span class="gameover-stat-value">${summary.bossesDefeated}</span>
            ${nb?.bosses ? `<span class="new-best-badge">${ru ? 'РЕКОРД!' : 'NEW BEST!'}</span>` : ''}
          </div>
        </div>

        <div class="gameover-loadout">
          ${slotsHtml}
          ${artifactsHtml}
        </div>

        <div class="gameover-actions">
          <button type="button" class="px-btn px-btn-primary" data-gameover-retry>${ru ? 'ИГРАТЬ СНОВА' : 'PLAY AGAIN'}</button>
          <button type="button" class="px-btn px-btn-lavender" data-gameover-menu>${ru ? 'ГЛАВНОЕ МЕНЮ' : 'MAIN MENU'}</button>
          ${this.renderRunCsvButtonHtml()}
        </div>
      </div>
    `;

    this.bindRunCsvButton(this.gameOverLayer);

    this.gameOverLayer.querySelector('[data-gameover-retry]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.resetHudCaches();
      this.game.startRun(this.game.player.heroId);
    });

    this.gameOverLayer.querySelector('[data-gameover-menu]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.game.setState('menu');
    });
  }

  private renderCoopMatchEndModal(summary: CoopMatchEndSummary): void {
    const ru = isRu();
    const mySlotId = this.game.net.getSlotId();

    const rosterHtml = summary.players
      .map((pl) => {
        const cls = CLASSES[pl.heroId];
        const heroName = trHeroName(pl.heroId, cls.name);
        const isMe = pl.slotId === mySlotId;
        return `
          <div class="coop-summary-player ${isMe ? 'is-me' : ''}">
            <div class="squad-icon-box" style="background:${cls.accentColor}">
              <img class="pixel-art" src="${this.heroIconUrls[pl.heroId]}" alt="${escapeHtml(heroName)}" />
            </div>
            <div class="coop-summary-player-meta">
              <div class="coop-summary-player-name">
                ${escapeHtml(pl.name)} ${isMe ? `<span class="px-pill lobby-you-pill">${ru ? 'ВЫ' : 'YOU'}</span>` : ''}
              </div>
              <div class="coop-summary-player-sub">${escapeHtml(heroName)} • ${ru ? 'УР.' : 'LV'} ${pl.level}</div>
            </div>
          </div>
        `;
      })
      .join('');

    const slotsHtml = [...this.game.getFusionSlots(), ...this.game.getActiveSlots()]
      .map((slot) => {
        if (slot.kind === 'synergy') {
          const syn = SYNERGIES[slot.id as keyof typeof SYNERGIES];
          const sName = trSynergyName(syn.id, syn.name);
          return `
            <div class="hud-ability-slot synergy" title="${escapeHtml(sName)}">
              <img class="pixel-art" src="${this.game.sprites.iconUrls[syn.iconId]}" alt="${escapeHtml(sName)}" />
              <span class="hud-slot-lv syn">★</span>
            </div>
          `;
        }
        const ab = ABILITIES[slot.id as keyof typeof ABILITIES];
        const abName = trAbilityName(ab.id, ab.name);
        return `
          <div class="hud-ability-slot" title="${escapeHtml(abName)} ${ru ? 'Ур.' : 'Lv'} ${slot.level}">
            <img class="pixel-art" src="${this.game.sprites.iconUrls[ab.iconId]}" alt="${escapeHtml(abName)}" />
            <span class="hud-slot-lv ${slot.level >= MAX_ABILITY_LEVEL ? 'max' : ''}">
              ${slot.level >= MAX_ABILITY_LEVEL ? (ru ? 'МАКС' : 'MAX') : `${ru ? 'У' : 'L'}${slot.level}`}
            </span>
          </div>
        `;
      })
      .join('');

    this.gameOverLayer.innerHTML = `
      <div class="modal-card modal-card-narrow">
        <div class="modal-header-center">
          <span class="px-pill" style="background:${summary.victory ? 'var(--mint)' : 'var(--coral)'}">
            ${ru ? 'ОНЛАЙН КООП МАТЧ' : 'ONLINE CO-OP MATCH'}
          </span>
          <h2 class="modal-banner">${summary.victory ? (ru ? 'ПОБЕДА ОТРЯДА!' : 'SQUAD VICTORY!') : ru ? 'ОТРЯД ПАЛ' : 'SQUAD DEFEATED'}</h2>
          <p class="modal-sub">
            ${formatTime(summary.elapsedRunSec)} • ${summary.kills} ${ru ? 'убийств' : 'Kills'} • ${summary.bossesDefeated} ${ru ? 'боссов' : 'Bosses Slain'}
          </p>
        </div>

        <div class="coop-summary-roster">
          ${rosterHtml}
        </div>

        <div class="gameover-loadout">
          ${slotsHtml}
        </div>

        <div class="gameover-actions">
          <button type="button" class="px-btn px-btn-primary" data-coop-end-menu>${ru ? 'ГЛАВНОЕ МЕНЮ' : 'MAIN MENU'}</button>
          ${this.renderRunCsvButtonHtml()}
        </div>
      </div>
    `;

    this.bindRunCsvButton(this.gameOverLayer);

    this.gameOverLayer.querySelector('[data-coop-end-menu]')?.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.playClick();
      this.coopRoomState = null;
      this.game.leaveCoopRoom();
    });
  }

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
      this.drawMenuHeroPreviews(frame);
    } else {
      this.updateHud(false);
    }

    this.rafId = requestAnimationFrame(this.uiLoop);
  };
}
