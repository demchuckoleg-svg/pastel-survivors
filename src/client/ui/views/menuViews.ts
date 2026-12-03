/** Main menu shell and simple sub-views: title, records, settings, how to play, debug unlock. */
import { FUSION_TIER_MULT, GOLDEN_SPOON_MULT, OVERCHARGE_MULT } from '@shared/data/cakeStack';
import {
  CLASS_LIST,
  FUSION_UNLOCK_LEVELS,
  MAX_ABILITY_LEVEL,
  MAX_ACTIVE_ABILITY_SLOTS,
} from '@shared/data/classes';
import type { HeroId } from '@shared/data/types';
import {
  getAllBestRuns,
  getLanguagePreference,
  resetSaveData,
  setLanguagePreference,
  type Language,
} from '../../engine/storage';
import {
  getLanguage,
  isRu,
  setLanguage,
  t,
  trHeroName,
} from '../../i18n';
import type { UIManager, MenuView } from '../uiManager';
import {
  formatTime,
  escapeHtml,
  formatGraphicsLabel,
  graphicsBtnClass,
} from '../uiHelpers';
import { renderCoopMenuView, renderCoopLobbyView } from './coopViews';
import { renderClassSelectView } from './heroSelect';
import {
  resetHudCaches,
  updateAimButtons,
  updateMuteButtons,
  updateGraphicsButtons,
} from '../hud';
import { renderPauseModal } from '../modals/pause';

export function toggleDebugUnlocked(ui: UIManager): void {
  ui.debugUnlocked = !ui.debugUnlocked;
  const state = ui.game.getState();
  if (state === 'paused' || ui.game.isCoopPauseOpen()) {
    renderPauseModal(ui);
  } else if (state === 'menu' && ui.menuView === 'howto') {
    renderMainMenu(ui);
  }
}

export function renderMainMenu(ui: UIManager): void {
  ui.menuPreviewCanvases = [];
  switch (ui.menuView) {
    case 'title':
      renderTitleView(ui);
      break;
    case 'class_select':
      renderClassSelectView(ui);
      break;
    case 'coop_menu':
      renderCoopMenuView(ui);
      break;
    case 'coop_lobby':
      renderCoopLobbyView(ui);
      break;
    case 'records':
      renderRecordsView(ui);
      break;
    case 'settings':
      renderSettingsView(ui);
      break;
    case 'howto':
      renderHowToPlayView(ui);
      break;
  }
}

export function bindMenuPreviews(ui: UIManager): void {
  const previewNodes = ui.menuLayer.querySelectorAll<HTMLCanvasElement>('[data-hero-preview]');
  previewNodes.forEach((canvas) => {
    const heroId = canvas.dataset.heroPreview as HeroId;
    ui.menuPreviewCanvases.push({ heroId, canvas });
  });
  drawMenuHeroPreviews(ui, 0);
}

export function bindBackToTitle(ui: UIManager): void {
  ui.menuLayer.querySelector('[data-menu-back]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.confirmResetSave = false;
    ui.selectedHeroDetail = null;
    ui.selectedAbilityDetail = null;
    ui.coopErrorText = '';
    if (ui.game.isCoopMode()) {
      ui.game.leaveCoopRoom();
    }
    ui.menuView = 'title';
    renderMainMenu(ui);
  });
}

export function renderTitleView(ui: UIManager): void {
  const muted = ui.game.audio.isMuted();
  const aimMode = ui.game.input.getAimMode();
  const lang = getLanguage();

  ui.menuLayer.innerHTML = `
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

  const navBtns = ui.menuLayer.querySelectorAll<HTMLButtonElement>('[data-menu-nav]');
  navBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.menuNav as MenuView;
      ui.game.audio.unlock();
      ui.game.audio.playClick();
      ui.confirmResetSave = false;
      ui.selectedHeroDetail = null;
      ui.selectedAbilityDetail = null;
      ui.coopErrorText = '';
      ui.menuView = target;
      renderMainMenu(ui);
    });
  });

  const langBtn = ui.menuLayer.querySelector<HTMLButtonElement>('[data-toggle-lang]');
  langBtn?.addEventListener('click', () => {
    const next: Language = getLanguage() === 'ru' ? 'en' : 'ru';
    setLanguage(next);
    setLanguagePreference(next);
    updateAimButtons(ui, ui.game.input.getAimMode());
    updateMuteButtons(ui, ui.game.audio.isMuted());
    updateGraphicsButtons(ui, ui.game.getGraphicsQuality());
    resetHudCaches(ui);
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    renderMainMenu(ui);
  });
}

export function renderRecordsView(ui: UIManager): void {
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

  ui.menuLayer.innerHTML = `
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

  bindMenuPreviews(ui);
  bindBackToTitle(ui);
}

export function renderSettingsView(ui: UIManager): void {
  const muted = ui.game.audio.isMuted();
  const aimMode = ui.game.input.getAimMode();
  const graphics = ui.game.getGraphicsQuality();
  const lang = getLanguage();

  const resetSection = ui.confirmResetSave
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

  ui.menuLayer.innerHTML = `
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

        <div class="settings-row">
          <div class="settings-row-text">
            <div class="settings-row-title">${t('settings.screenShake', 'Screen Shake')}</div>
            <div class="settings-row-desc">${t('settings.screenShakeDesc', 'Camera shake on big hits, boss slams and knockdowns. Low graphics also turns it off.')}</div>
          </div>
          <button type="button" class="px-btn ${ui.game.isScreenShakeEnabled() ? 'px-btn-mint' : 'px-btn-coral'}" data-menu-shake>
            ${ui.game.isScreenShakeEnabled() ? t('settings.shakeOn', 'SHAKE: ON') : t('settings.shakeOff', 'SHAKE: OFF')}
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

  bindBackToTitle(ui);

  ui.menuLayer.querySelector<HTMLButtonElement>('[data-menu-lang]')?.addEventListener('click', () => {
    const next: Language = getLanguage() === 'ru' ? 'en' : 'ru';
    setLanguage(next);
    setLanguagePreference(next);
    updateAimButtons(ui, ui.game.input.getAimMode());
    updateMuteButtons(ui, ui.game.audio.isMuted());
    updateGraphicsButtons(ui, ui.game.getGraphicsQuality());
    resetHudCaches(ui);
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    renderMainMenu(ui);
  });

  ui.menuLayer.querySelector<HTMLButtonElement>('[data-menu-aim]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    const next = ui.game.input.toggleAimMode();
    updateAimButtons(ui, next);
  });

  ui.menuLayer.querySelector<HTMLButtonElement>('[data-menu-graphics]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    const next = ui.game.cycleGraphicsQuality();
    updateGraphicsButtons(ui, next);
  });

  ui.menuLayer.querySelector<HTMLButtonElement>('[data-menu-mute]')?.addEventListener('click', () => {
    ui.game.audio.toggleMute();
    updateMuteButtons(ui, ui.game.audio.isMuted());
  });

  ui.menuLayer.querySelector<HTMLButtonElement>('[data-menu-shake]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.game.toggleScreenShake();
    renderMainMenu(ui);
  });

  ui.menuLayer.querySelector('[data-settings-reset]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.confirmResetSave = true;
    renderMainMenu(ui);
  });

  ui.menuLayer.querySelector('[data-settings-reset-cancel]')?.addEventListener('click', () => {
    ui.game.audio.playClick();
    ui.confirmResetSave = false;
    renderMainMenu(ui);
  });

  ui.menuLayer.querySelector('[data-settings-reset-confirm]')?.addEventListener('click', () => {
    ui.game.audio.playClick();
    resetSaveData();
    setLanguage(getLanguagePreference());
    ui.game.audio.setMuted(false);
    ui.game.input.setAimMode('auto');
    ui.game.setGraphicsQuality('medium');
    if (!ui.game.isScreenShakeEnabled()) ui.game.toggleScreenShake();
    updateMuteButtons(ui, false);
    updateAimButtons(ui, 'auto');
    updateGraphicsButtons(ui, 'medium');
    ui.confirmResetSave = false;
    renderMainMenu(ui);
  });
}

export function renderHowToPlayView(ui: UIManager): void {
  const ru = isRu();
  ui.menuLayer.innerHTML = `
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
                ? `<li>Первый Босс появляется на <strong>10:00</strong>, далее каждые <strong>5:00</strong> (в коопе — каждые 5:00) — <em>Король Моти</em>, <em>Близнецы Макарон</em>, <em>Леди Глициния</em>, <em>Графиня Тирамису</em>, <em>Эгида</em> — с телеграфируемыми атаками.</li>
                   <li>За победу над боссом выпадает <strong>Сундук босса</strong> с выбором <strong>Артефакта</strong> и командная <strong>Золотая ложка</strong>.</li>
                   <li>Подбирайте редкие <strong>Пастельные сердца</strong> (лечение) и <strong>Магниты</strong> (притягивают весь опыт).</li>`
                : `<li>The first Boss arrives at <strong>10:00</strong>, then every <strong>5:00</strong> (every 5:00 in Co-op pace) — <em>King Mochi</em>, <em>The Twin Macarons</em>, <em>Lady Wisteria</em>, <em>Countess Tiramisu</em>, <em>Aegis</em> — with telegraphed attacks.</li>
                   <li>Defeating a Boss drops a <strong>Boss Chest</strong> with a choice of shared-pool <strong>Artifacts</strong> and awards a party-wide <strong>Golden Spoon</strong>.</li>
                   <li>Watch for rare <strong>Pastel Hearts</strong> (healing) and <strong>Magnet Orbs</strong> (pull all XP gems).</li>`
            }
          </ul>
        </div>
      </div>

      <div class="howto-debug-footer">
        <button type="button" class="px-btn ${ui.debugUnlocked ? 'px-btn-peach' : ''} howto-debug-btn" data-howto-debug-toggle>
          ${ru ? 'РЕЖИМ ОТЛАДКИ' : 'DEBUG MODE'}: ${ui.debugUnlocked ? t('common.on', 'ON') : t('common.off', 'OFF')}
        </button>
      </div>
    </div>
  `;

  bindBackToTitle(ui);

  ui.menuLayer.querySelector('[data-howto-debug-toggle]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    toggleDebugUnlocked(ui);
  });
}

export function drawMenuHeroPreviews(ui: UIManager, frame: 0 | 1): void {
  for (const { heroId, canvas } of ui.menuPreviewCanvases) {
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const sprite = ui.game.sprites.heroes[heroId][frame === 0 ? 1 : 2];
    ctx.drawImage(sprite, 0, frame === 1 ? -1 : 0, canvas.width, canvas.height);
  }
}
