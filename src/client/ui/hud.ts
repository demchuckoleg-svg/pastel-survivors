/** In-run HUD: DOM build, per-frame updates, settings buttons and the live co-op upgrade strip. */
import { ABILITIES } from '@shared/data/abilities';
import { getArtifactDef } from '@shared/data/artifacts';
import { formatMult } from '@shared/bigNumber';
import { ABILITY_FLAVORS, getFusionFlavors, GOLDEN_SPOON_MULT } from '@shared/data/cakeStack';
import {
  CLASSES,
  FUSION_UNLOCK_LEVELS,
  MAX_ABILITY_LEVEL,
  MAX_ACTIVE_ABILITY_SLOTS,
} from '@shared/data/classes';
import { findSynergyForAbility, getEvolutionBranchDef, SYNERGIES } from '@shared/data/synergies';
import type { SynergyId } from '@shared/data/types';
import { WirePlayerFlag } from '@shared/protocol';
import type { UpgradeChoiceIndex } from '@shared/sim/types';
import type { GameEngine } from '../engine/game';
import { type AimMode, type GraphicsQuality, type TeammateEffectsMode } from '../engine/storage';
import {
  isRu,
  t,
  trAbilityName,
  trArtifactDesc,
  trArtifactName,
  trBossAttack,
  trBossName,
  trBossTitle,
  trBranchDesc,
  trBranchName,
  trHeroName,
  trPassiveSourceName,
  trStatLabel,
  trSynergyDesc,
  trSynergyName,
} from '../i18n';
import type { UIManager } from './uiManager';
import { formatTime, escapeHtml, formatGraphicsLabel } from './uiHelpers';
import { getChoiceFlavors, renderFlavorChipsHtml, renderFlavorPipsHtml } from './modals/levelUp';

export function buildHudDom(ui: UIManager): void {
  ui.hudLayer.innerHTML = `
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
          <button type="button" class="px-btn px-btn-lavender hud-icon-btn" data-hud-pause title="Pause / Build / Options (ESC / P)">II</button>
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

  ui.hudXpFill = ui.hudLayer.querySelector('[data-hud-xp-fill]')!;
  ui.hudLevelBadge = ui.hudLayer.querySelector('[data-hud-lv]')!;
  ui.hudXpText = ui.hudLayer.querySelector('[data-hud-xp-text]')!;
  ui.hudHeroCanvas = ui.hudLayer.querySelector('[data-hud-hero-canvas]')!;
  ui.hudHeroName = ui.hudLayer.querySelector('[data-hud-hero-name]')!;
  ui.hudHpNumbers = ui.hudLayer.querySelector('[data-hud-hp-num]')!;
  ui.hudHpFill = ui.hudLayer.querySelector('[data-hud-hp-fill]')!;
  ui.hudSquadList = ui.hudLayer.querySelector('[data-hud-squad]')!;
  ui.hudTimer = ui.hudLayer.querySelector('[data-hud-timer]')!;
  ui.hudKills = ui.hudLayer.querySelector('[data-hud-kills]')!;
  ui.hudNextBoss = ui.hudLayer.querySelector('[data-hud-next-boss]')!;
  ui.hudCoopMeta = ui.hudLayer.querySelector('[data-hud-coop-meta]')!;
  ui.hudReconnectBadge = ui.hudLayer.querySelector('[data-hud-reconnect]')!;
  ui.hudTopRow = ui.hudLayer.querySelector('.hud-top-row')!;
  ui.hudMetaPills = ui.hudLayer.querySelector('.hud-meta-pills')!;
  ui.hudPauseBtn = ui.hudLayer.querySelector('[data-hud-pause]')!;
  ui.hudBossBar = ui.hudLayer.querySelector('[data-hud-boss-bar]')!;
  ui.hudBossCanvas = ui.hudLayer.querySelector('[data-hud-boss-canvas]')!;
  ui.hudBossName = ui.hudLayer.querySelector('[data-hud-boss-name]')!;
  ui.hudBossEnraged = ui.hudLayer.querySelector('[data-hud-boss-enraged]')!;
  ui.hudBossAttack = ui.hudLayer.querySelector('[data-hud-boss-attack]')!;
  ui.hudBossFill = ui.hudLayer.querySelector('[data-hud-boss-fill]')!;
  ui.hudBossHpText = ui.hudLayer.querySelector('[data-hud-boss-hp-text]')!;
  ui.hudFusionBar = ui.hudLayer.querySelector('[data-hud-fusion]')!;
  ui.hudStreakPill = ui.hudLayer.querySelector('[data-hud-streak]')!;
  ui.hudSpoonPill = ui.hudLayer.querySelector('[data-hud-spoons]')!;
  ui.hudSpoonText = ui.hudLayer.querySelector('[data-hud-spoons-text]')!;
  ui.hudSlotsStrip = ui.hudLayer.querySelector('[data-hud-slots]')!;
  ui.hudArtifactsStrip = ui.hudLayer.querySelector('[data-hud-artifacts]')!;

  ui.hudPauseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    ui.game.audio.unlock();
    ui.game.togglePause();
  });

  updateAimButtons(ui, ui.game.input.getAimMode());
  updateMuteButtons(ui, ui.game.audio.isMuted());
  syncHudStaticLabels(ui);
}

export function syncHudStaticLabels(ui: UIManager): void {
  const ru = isRu();
  if (ui.hudSpoonPill) {
    ui.hudSpoonPill.title = ru
      ? `Золотые ложки: каждый побеждённый босс даёт всей команде постоянный множитель урона ×${GOLDEN_SPOON_MULT.toFixed(2)}`
      : `Golden Spoons: every boss kill grants the whole party a permanent ×${GOLDEN_SPOON_MULT.toFixed(2)} damage tier`;
  }
  if (ui.hudStreakPill) {
    ui.hudStreakPill.title = ru
      ? 'Сладкая серия: +1% урона за каждые 10 недавних убийств (макс. +60%)'
      : 'Sweet Streak: +1% damage per 10 recent kills (max +60%)';
  }
  if (ui.hudPauseBtn) {
    ui.hudPauseBtn.title = ru ? 'Пауза / Сборка / Настройки (ESC / P)' : 'Pause / Build / Options (ESC / P)';
  }
}

export function formatFusionProgressLabel(_ui: UIManager, fp: ReturnType<GameEngine['getFusionProgress']>): string {
  if (!isRu()) return fp.label;
  if (fp.active >= fp.max) return `СЛИЯНИЯ ${fp.active}/${fp.max} МАКС`;
  if (fp.nextLevel !== null) return `СЛИЯНИЯ ${fp.active}/${fp.unlocked} (СЛЕД. УР.${fp.nextLevel})`;
  return `СЛИЯНИЯ ${fp.active}/${fp.unlocked}`;
}

export function resetHudCaches(ui: UIManager): void {
  ui.lastFusionKey = '';
  ui.lastSlotsKey = '';
  ui.lastArtifactsKey = '';
  ui.lastSquadKey = '';
  ui.lastCoopMetaText = '';
  ui.lastTimerText = '';
  ui.lastKillsCount = -1;
  ui.lastLevel = -1;
  ui.lastXpRatio = -1;
  ui.lastHpKey = '';
  ui.lastNextBossText = '';
  ui.lastMetaPillsKey = '';
  ui.lastBossVisible = false;
  ui.lastBossKey = '';
  ui.lastHudHeroFrame = -1;
  ui.lastHudHeroId = null;
  ui.lastBossSpriteKey = '';
  syncHudStaticLabels(ui);
}

export function updateAimButtons(ui: UIManager, mode: AimMode): void {
  const isMouse = mode === 'mouse';
  const aimText = isMouse
    ? t('hud.aimMouse', 'AIM: MOUSE')
    : t('hud.aimAuto', 'AIM: AUTO');

  const menuAim = ui.menuLayer.querySelector<HTMLButtonElement>('[data-menu-aim]');
  if (menuAim) {
    menuAim.textContent = aimText;
    menuAim.classList.toggle('px-btn-blue', isMouse);
  }

  const pauseAim = ui.pauseLayer.querySelector<HTMLButtonElement>('[data-pause-aim]');
  if (pauseAim) {
    pauseAim.textContent = aimText;
    pauseAim.classList.toggle('px-btn-blue', isMouse);
  }
}

export function updateMuteButtons(ui: UIManager, muted: boolean): void {
  const muteText = muted
    ? t('settings.soundOff', 'SFX: OFF')
    : t('settings.soundOn', 'SFX: ON');

  const menuMute = ui.menuLayer.querySelector<HTMLButtonElement>('[data-menu-mute]');
  if (menuMute) {
    menuMute.textContent = muteText;
    menuMute.classList.toggle('px-btn-coral', muted);
    menuMute.classList.toggle('px-btn-butter', !muted);
  }

  const pauseMute = ui.pauseLayer.querySelector<HTMLButtonElement>('[data-pause-mute]');
  if (pauseMute) {
    pauseMute.textContent = muteText;
    pauseMute.classList.toggle('px-btn-coral', muted);
    pauseMute.classList.toggle('px-btn-butter', !muted);
  }
}

export function formatTeammateEffectsLabel(_ui: UIManager, mode: TeammateEffectsMode): string {
  if (isRu()) {
    return mode === 'full' ? 'ПОЛНЫЕ' : mode === 'dimmed' ? 'ПРИГЛУШ.' : 'ВЫКЛ';
  }
  return mode === 'full' ? 'FULL' : mode === 'dimmed' ? 'DIMMED' : 'OFF';
}

export function updateTeammateEffectsButton(ui: UIManager, mode: TeammateEffectsMode): void {
  const btn = ui.pauseLayer.querySelector<HTMLButtonElement>('[data-pause-teammate-fx]');
  if (!btn) return;
  btn.textContent = `${isRu() ? 'ЭФФЕКТЫ СОЮЗНИКОВ' : 'TEAMMATE EFFECTS'}: ${formatTeammateEffectsLabel(ui, mode)}`;
  btn.classList.toggle('px-btn-mint', mode === 'full');
  btn.classList.toggle('px-btn-lavender', mode === 'dimmed');
  btn.classList.toggle('px-btn-coral', mode === 'off');
}

export function updateGraphicsButtons(ui: UIManager, quality: GraphicsQuality): void {
  const label = `${t('settings.graphicsShort', 'GRAPHICS')}: ${formatGraphicsLabel(quality)}`;
  const btns = [
    ui.pauseLayer.querySelector<HTMLButtonElement>('[data-pause-graphics]'),
    ui.menuLayer.querySelector<HTMLButtonElement>('[data-menu-graphics]'),
  ];
  for (const btn of btns) {
    if (!btn) continue;
    btn.textContent = label;
    btn.classList.toggle('px-btn-coral', quality === 'low');
    btn.classList.toggle('px-btn-lavender', quality === 'medium');
    btn.classList.toggle('px-btn-mint', quality === 'high');
  }
}

export function updateHud(ui: UIManager, force = false): void {
  const ru = isRu();
  const isCoop = ui.game.isCoopMode();
  const heroId = ui.game.getLocalHeroId();
  const level = ui.game.getLocalLevel();
  const xpState = ui.game.getLocalXp();
  const xpRatio = Math.max(0, Math.min(1, xpState.xp / Math.max(1, xpState.xpToNext)));
  const xpPctRounded = Math.round(xpRatio * 1000) / 10;

  if (force || level !== ui.lastLevel || xpPctRounded !== ui.lastXpRatio) {
    ui.lastLevel = level;
    ui.lastXpRatio = xpPctRounded;
    ui.hudLevelBadge.textContent = `${ru ? 'УР.' : 'LV'} ${level}`;
    ui.hudXpFill.style.width = `${xpPctRounded}%`;
    ui.hudXpText.textContent = `${Math.floor(xpState.xp)} / ${xpState.xpToNext} XP`;
  }

  const cakeView = ui.game.getCakeStackView();

  // Cake Stack Golden Spoon counter (party-wide boss-kill damage tiers)
  const spoons = cakeView.goldenSpoons;
  if (force || spoons !== ui.lastSpoons) {
    const gained = ui.lastSpoons >= 0 && spoons > ui.lastSpoons;
    ui.lastSpoons = spoons;
    ui.hudSpoonPill.classList.toggle('hidden', spoons <= 0);
    ui.hudSpoonText.innerHTML = `×${spoons} · ${formatMult(
      Math.pow(GOLDEN_SPOON_MULT, spoons)
    )}<span class="hud-pill-long"> ${ru ? 'УРН' : 'DMG'}</span>`;
    if (gained) {
      ui.hudSpoonPill.classList.remove('is-new');
      void ui.hudSpoonPill.offsetWidth;
      ui.hudSpoonPill.classList.add('is-new');
    }
  }

  // Cake Stack Sweet Streak momentum pill
  const streakPct = Math.round(cakeView.streakBonus * 100);
  if (force || streakPct !== ui.lastStreakPct) {
    ui.lastStreakPct = streakPct;
    ui.hudStreakPill.classList.toggle('hidden', streakPct <= 0);
    ui.hudStreakPill.classList.toggle('is-maxed', streakPct >= 60);
    ui.hudStreakPill.innerHTML = `<span class="hud-pill-long">${ru ? 'СЛАДКАЯ ' : 'SWEET '}</span>${ru ? 'СЕРИЯ' : 'STREAK'} ${formatMult(
      1 + streakPct / 100
    )}`;
  }

  // Hero HP & mini portrait
  const hpState = ui.game.getLocalHp();
  const hpKey = `${heroId}:${hpState.hp}/${hpState.maxHp}:${hpState.downed}:${hpState.revivePct}`;
  if (force || hpKey !== ui.lastHpKey) {
    ui.lastHpKey = hpKey;
    const ratio = hpState.downed ? 0 : Math.max(0, Math.min(1, hpState.hpPct / 100));
    ui.hudHeroName.textContent = trHeroName(heroId, CLASSES[heroId].name).toUpperCase();
    ui.hudHpNumbers.textContent = hpState.downed
      ? hpState.revivePct > 0
        ? `${ru ? 'ПОДЪЁМ' : 'REV'} ${hpState.revivePct}%`
        : ru
        ? 'ПАЛ'
        : 'DOWNED'
      : `${hpState.hp}/${hpState.maxHp}`;
    ui.hudHpFill.style.width = `${Math.round(ratio * 100)}%`;
    ui.hudHpFill.classList.toggle('low', ratio <= 0.35);
  }

  const walk = ui.game.getLocalWalkState();
  const walkFrame = walk.isMoving ? (Math.floor(walk.walkTime * 8) % 2 === 0 ? 1 : 2) : 0;
  if (force || walkFrame !== ui.lastHudHeroFrame || heroId !== ui.lastHudHeroId) {
    ui.lastHudHeroFrame = walkFrame;
    ui.lastHudHeroId = heroId;
    const hctx = ui.hudHeroCanvas.getContext('2d');
    if (hctx) {
      hctx.imageSmoothingEnabled = false;
      hctx.clearRect(0, 0, ui.hudHeroCanvas.width, ui.hudHeroCanvas.height);
      hctx.drawImage(
        ui.game.sprites.heroes[heroId][walkFrame],
        0,
        0,
        ui.hudHeroCanvas.width,
        ui.hudHeroCanvas.height
      );
    }
  }

  // Compact Co-op Squad HUD (teammates' class icons, levels, mini HP bars, downed/upgrading status)
  if (isCoop) {
    const teammates = ui.game.getCoopPlayers().filter((p) => !p.isLocal);
    const squadKey = teammates
      .map(
        (t) =>
          `${t.id}:${t.classId}:${t.name}:${t.level}:${t.hpPct}:${t.stateFlags}:${t.revivePct}`
      )
      .join('|');
    if (force || squadKey !== ui.lastSquadKey) {
      ui.lastSquadKey = squadKey;
      ui.hudSquadList.classList.toggle('hidden', teammates.length === 0);
      if (teammates.length > 0) {
        ui.hudSquadList.innerHTML = teammates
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
                  <img class="pixel-art" src="${ui.heroIconUrls[tm.classId]}" alt="${escapeHtml(trHeroName(tm.classId, cls.name))}" />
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
        ui.hudSquadList.innerHTML = '';
      }
    }

    const roomCode = ui.game.net.getRoomCode();
    const rtt = ui.game.net.getRttMs();
    const metaText = roomCode ? (rtt > 0 ? `${roomCode} · ${rtt}ms` : roomCode) : '';
    if (force || metaText !== ui.lastCoopMetaText) {
      ui.lastCoopMetaText = metaText;
      ui.hudCoopMeta.classList.toggle('hidden', !metaText);
      ui.hudCoopMeta.textContent = metaText;
    }

    ui.hudReconnectBadge.textContent = ru ? 'ПЕРЕПОДКЛЮЧЕНИЕ...' : 'RECONNECTING...';
    ui.hudReconnectBadge.classList.toggle(
      'hidden',
      ui.game.getCoopConnectionState() !== 'reconnecting'
    );
  } else {
    if (force || ui.lastSquadKey !== 'SOLO') {
      ui.lastSquadKey = 'SOLO';
      ui.hudSquadList.classList.add('hidden');
      ui.hudSquadList.innerHTML = '';
      ui.hudCoopMeta.classList.add('hidden');
      ui.hudReconnectBadge.classList.add('hidden');
    }
  }

  // Timer & kills
  const timerText = formatTime(ui.game.getElapsedRunSec());
  if (force || timerText !== ui.lastTimerText) {
    ui.lastTimerText = timerText;
    ui.hudTimer.textContent = timerText;
  }

  const kills = ui.game.getKills();
  if (force || kills !== ui.lastKillsCount) {
    ui.lastKillsCount = kills;
    ui.hudKills.textContent = `${kills} ${ru ? 'УБИЙСТВ' : 'KILLS'}`;
  }

  // Boss HP Bar & Next Boss countdown
  const bossInfo = ui.game.getActiveBossInfo();
  const bossVisible = bossInfo !== null;
  if (force || bossVisible !== ui.lastBossVisible) {
    ui.lastBossVisible = bossVisible;
    ui.hudBossBar.classList.toggle('hidden', !bossVisible);
  }

  const nextBossText = bossInfo
    ? ru
      ? 'БОСС АКТИВЕН'
      : 'BOSS ACTIVE'
    : `${ru ? 'БОСС ЧЕРЕЗ' : 'NEXT BOSS'} ${formatTime(ui.game.getNextBossCountdownSec())}`;
  if (force || nextBossText !== ui.lastNextBossText) {
    ui.lastNextBossText = nextBossText;
    ui.hudNextBoss.textContent = nextBossText;
  }

  if (bossInfo) {
    const hpInt = Math.max(0, Math.ceil(bossInfo.hp));
    const maxInt = Math.max(1, Math.round(bossInfo.maxHp));
    const bossKey = `${bossInfo.enemyId}:${hpInt}/${maxInt}:${bossInfo.enraged}:${bossInfo.shielded}:${bossInfo.currentAttackName ?? ''}`;
    if (force || bossKey !== ui.lastBossKey) {
      ui.lastBossKey = bossKey;
      const cycleLabel = bossInfo.cycle > 1 ? ` (${ru ? 'Цикл' : 'Cycle'} ${bossInfo.cycle})` : '';
      const bossName = trBossName(bossInfo.bossId, bossInfo.name);
      const bossTitle = trBossTitle(bossInfo.bossId, bossInfo.title);
      ui.hudBossName.textContent = `${bossName} — ${bossTitle}${cycleLabel}`;
      ui.hudBossEnraged.textContent = bossInfo.shielded
        ? ru ? 'ГЛАЗУРНЫЙ ЩИТ' : 'FROSTING SHIELD'
        : ru ? 'ЯРОСТЬ' : 'ENRAGED';
      ui.hudBossEnraged.classList.toggle('hud-boss-shielded', bossInfo.shielded);
      ui.hudBossEnraged.classList.toggle('hidden', !bossInfo.enraged && !bossInfo.shielded);
      ui.hudBossAttack.textContent = bossInfo.currentAttackName ? trBossAttack(bossInfo.currentAttackName) : '';
      const pct = Math.max(0, Math.min(100, (bossInfo.hp / maxInt) * 100));
      ui.hudBossFill.style.width = `${pct.toFixed(1)}%`;
      ui.hudBossFill.style.backgroundColor = bossInfo.accentColor;
      ui.hudBossHpText.textContent = isCoop
        ? `${Math.round(pct)}%`
        : `${hpInt} / ${maxInt}`;
    }

    const bossFrame = Math.floor(ui.previewAnimSec * 3) % 2;
    const spriteKey = `${bossInfo.bossId}:${bossFrame}`;
    if (force || spriteKey !== ui.lastBossSpriteKey) {
      ui.lastBossSpriteKey = spriteKey;
      const bctx = ui.hudBossCanvas.getContext('2d');
      if (bctx) {
        bctx.imageSmoothingEnabled = false;
        bctx.clearRect(0, 0, 32, 32);
        bctx.drawImage(ui.game.sprites.bosses[bossInfo.bossId][bossFrame], 0, 0, 32, 32);
      }
    }
  }

  // 3-Slot Dedicated Fusion Bar (FUSION_UNLOCK_LEVELS)
  const fp = ui.game.getFusionProgress();
  const fusionSlots = ui.game.getFusionSlots();
  const fusionIdsKey = fusionSlots
    .map((s) => `${s.id}:${s.branchId ?? ''}:${s.overcharge ?? 0}`)
    .join(',');
  const fusionKey = `${fp.active}/${fp.unlocked}/${fp.max}:${fp.nextLevel ?? 'max'}|${fusionIdsKey}`;
  if (force || fusionKey !== ui.lastFusionKey) {
    ui.lastFusionKey = fusionKey;
    const fusionSlotHtml: string[] = [];
    for (let i = 0; i < fp.max; i++) {
      const fSlot = fusionSlots[i];
      if (fSlot) {
        const syn = SYNERGIES[fSlot.id as SynergyId];
        const branch = getEvolutionBranchDef(fSlot.branchId ?? syn.id);
        const bName = trBranchName(syn.id, branch.branch, branch.name);
        const sName = trSynergyName(syn.id, syn.name);
        const iconUrl = ui.game.sprites.iconUrls[syn.iconId];
        fusionSlotHtml.push(`
          <div class="hud-fusion-slot filled" title="${escapeHtml(bName)} (${escapeHtml(branch.role)}) — ${escapeHtml(sName)}${
            (fSlot.overcharge ?? 0) > 0 ? ` · ${ru ? 'Перегрузка' : 'Overcharge'} ★${fSlot.overcharge}` : ''
          }">
            <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(bName)}" />
            ${renderFlavorPipsHtml(ui, getFusionFlavors(syn.requires))}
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
    ui.hudFusionBar.classList.toggle('is-capped', fp.active >= fp.max);
    ui.hudFusionBar.classList.toggle('has-open', fp.active < fp.unlocked);
    const fusionLabel = ru
      ? fp.active >= fp.max
        ? `СЛИЯНИЯ ${fp.active}/${fp.max} МАКС`
        : fp.nextLevel !== null
        ? `СЛИЯНИЯ ${fp.active}/${fp.unlocked} (СЛЕД. УР.${fp.nextLevel})`
        : `СЛИЯНИЯ ${fp.active}/${fp.unlocked}`
      : fp.label;
    ui.hudFusionBar.innerHTML = `
      <div class="hud-fusion-slots">${fusionSlotHtml.join('')}</div>
      <span class="hud-fusion-text">${escapeHtml(fusionLabel)}</span>
    `;
  }

  // 6-slot Ability Strip
  const slots = ui.game.getActiveSlots();
  const slotsKey = slots.map((s) => `${s.kind}:${s.id}:${s.level}:${s.overcharge ?? 0}`).join('|');
  if (force || slotsKey !== ui.lastSlotsKey) {
    ui.lastSlotsKey = slotsKey;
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
        const iconUrl = ui.game.sprites.iconUrls[syn.iconId];
        htmlParts.push(`
          <div class="hud-ability-slot synergy" title="${escapeHtml(sName)} (${ru ? 'Слияние' : 'Evolved Synergy'})">
            <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(sName)}" />
            <span class="hud-slot-lv syn">★</span>
          </div>
        `);
      } else {
        const ab = ABILITIES[slot.id as keyof typeof ABILITIES];
        const abName = trAbilityName(ab.id, ab.name);
        const iconUrl = ui.game.sprites.iconUrls[ab.iconId];
        const isMax = slot.level >= MAX_ABILITY_LEVEL;
        const oc = slot.overcharge ?? 0;
        const lvText = isMax ? (oc > 0 ? `★${oc}` : ru ? 'МАКС' : 'MAX') : `${ru ? 'У' : 'L'}${slot.level}`;
        htmlParts.push(`
          <div class="hud-ability-slot" title="${escapeHtml(abName)} (${ru ? 'Ур.' : 'Lv'} ${slot.level}/${MAX_ABILITY_LEVEL}${
            oc > 0 ? ` · ${ru ? 'Перегрузка' : 'Overcharge'} ★${oc}` : ''
          })">
            <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(abName)}" />
            ${renderFlavorPipsHtml(ui, [ABILITY_FLAVORS[ab.id]])}
            <span class="hud-slot-lv ${isMax ? 'max' : ''}">${lvText}</span>
          </div>
        `);
      }
    }
    ui.hudSlotsStrip.innerHTML = htmlParts.join('');
  }

  // Owned Artifacts Strip
  const artifacts = ui.game.getOwnedArtifacts();
  const artKey = artifacts.join('|');
  if (force || artKey !== ui.lastArtifactsKey) {
    ui.lastArtifactsKey = artKey;
    ui.hudArtifactsStrip.classList.toggle('hidden', artifacts.length === 0);
    if (artifacts.length > 0) {
      ui.hudArtifactsStrip.innerHTML = artifacts
        .map((artId) => {
          const def = getArtifactDef(artId);
          const artName = trArtifactName(def.id, def.name);
          const artDesc = trArtifactDesc(def.id, def.description);
          const iconUrl = ui.game.sprites.iconUrls[def.iconId];
          return `
            <div class="hud-artifact-chip" style="background:${def.color}" title="${escapeHtml(artName)}: ${escapeHtml(artDesc)}">
              <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(artName)}" />
            </div>
          `;
        })
        .join('');
    } else {
      ui.hudArtifactsStrip.innerHTML = '';
    }
  }

  keepMetaPillsOnScreen(ui, force);
}

/**
 * On phones the meta pills (next boss / spoons / streak / co-op) hang centered under the timer
 * box, which sits in the middle grid column. That column is only centered on screen when the
 * hero bar and the pause column are the same width, and they never are (long hero names, one
 * pause button), so the pills spilled past the right edge. Measure only when something that
 * moves them changed, and nudge them back inside the top row.
 */
function keepMetaPillsOnScreen(ui: UIManager, force: boolean): void {
  const pills = ui.hudMetaPills;
  const row = ui.hudTopRow;
  if (!pills || !row) return;
  const key = [
    window.innerWidth,
    window.innerHeight,
    ui.hudHeroName.textContent,
    ui.hudHpNumbers.textContent?.length,
    ui.hudTimer.textContent?.length,
    ui.hudKills.textContent?.length,
    pills.textContent,
    ui.hudSpoonPill.className,
    ui.hudStreakPill.className,
    ui.hudCoopMeta.className,
    ui.hudReconnectBadge.className,
    ui.hudSquadList.className,
  ].join('|');
  if (!force && key === ui.lastMetaPillsKey) return;
  ui.lastMetaPillsKey = key;

  const current = parseFloat(pills.style.getPropertyValue('--pills-shift')) || 0;
  if (getComputedStyle(pills).position !== 'absolute') {
    if (current !== 0) pills.style.removeProperty('--pills-shift');
    return;
  }
  const rowRect = row.getBoundingClientRect();
  const rowStyle = getComputedStyle(row);
  const minX = rowRect.left + (parseFloat(rowStyle.paddingLeft) || 0);
  const maxX = rowRect.right - (parseFloat(rowStyle.paddingRight) || 0);
  const rect = pills.getBoundingClientRect();
  const left = rect.left - current;
  const right = rect.right - current;
  let shift = 0;
  if (right > maxX) shift = maxX - right;
  if (left + shift < minX) shift = minX - left;
  shift = Math.round(shift);
  if (shift !== current) {
    if (shift === 0) pills.style.removeProperty('--pills-shift');
    else pills.style.setProperty('--pills-shift', `${shift}px`);
  }
}

export function renderLiveUpgradeStrip(ui: UIManager): void {
  const up = ui.coopUpgradeState;
  if (!up || up.choices.length === 0 || !ui.game.isCoopMode()) {
    ui.liveUpgradeLayer.innerHTML = '';
    ui.liveUpgradeLayer.classList.add('hidden');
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
        ui.game.sprites.iconUrls[choice.iconId] ?? ui.game.sprites.iconUrls.ascended_relic;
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
          const partnerLv = ui.game.getAbilityLevel(partnerId);
          recipeHintHtml = `
            <span class="live-upgrade-recipe-hint ${partnerLv > 0 ? 'partner-owned' : ''}">
              <span class="recipe-hint-part">+<img class="pixel-art recipe-hint-icon" src="${
                ui.game.sprites.iconUrls[partner.iconId]
              }" alt="" /><span class="recipe-hint-name">${escapeHtml(
                trAbilityName(partnerId, partner.name)
              )}</span></span>
              <span class="recipe-hint-part">→<img class="pixel-art recipe-hint-icon" src="${
                ui.game.sprites.iconUrls[syn.iconId]
              }" alt="" /><span class="recipe-hint-name">${escapeHtml(
                trSynergyName(syn.id, syn.name)
              )}</span></span>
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
              ${renderFlavorChipsHtml(ui, getChoiceFlavors(ui, choice), true)}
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

  ui.liveUpgradeLayer.innerHTML = `
    <div class="live-upgrade-dock ${isEvolutionFork ? 'evolution-fork' : ''}" data-source="${up.source}">
      <div class="live-upgrade-meta">
        <span class="live-upgrade-source-pill ${
          up.source === 'boss_chest' || isEvolutionFork ? 'chest' : ''
        }">${sourceTag}</span>
        <span class="live-fusion-pill">${escapeHtml(formatFusionProgressLabel(ui, ui.game.getFusionProgress()))}</span>
        ${rerollBtnHtml}
        ${overflowBadgeHtml}
      </div>
      <div class="live-upgrade-cards ${isEvolutionFork ? 'fork-cols-2' : ''}">
        ${cardsHtml}
      </div>
    </div>
  `;

  const rerollBtn = ui.liveUpgradeLayer.querySelector<HTMLButtonElement>('[data-live-reroll]');
  if (rerollBtn) {
    rerollBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    rerollBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (ui.game.rerollCoopUpgrade()) {
        renderLiveUpgradeStrip(ui);
      }
    });
  }

  const buttons = ui.liveUpgradeLayer.querySelectorAll<HTMLButtonElement>('[data-live-pick]');
  buttons.forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      // Prevent touch taps on upgrade strip from spawning the canvas virtual joystick
      e.stopPropagation();
    });
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.livePick) as UpgradeChoiceIndex;
      if (idx === 0 || idx === 1 || idx === 2) {
        ui.game.pickCoopUpgrade(idx);
        renderLiveUpgradeStrip(ui);
      }
    });
  });
}
