/** Hero select screen and the hero detail modal (abilities grid, ability details, fusion branches). */
import { getAbilitiesForClass, getAbilityDef } from '@shared/data/abilities';
import { ABILITY_FLAVORS, getSugarRatio } from '@shared/data/cakeStack';
import { CLASS_LIST, CLASSES } from '@shared/data/classes';
import { getEvolutionBranchesForSynergy, getSynergiesForClass } from '@shared/data/synergies';
import type {
  AbilityId,
  EvolutionBranchId,
  HeroId,
  SynergyDef,
} from '@shared/data/types';
import { getBestRun } from '../../engine/storage';
import {
  isRu,
  t,
  trAbilityDesc,
  trAbilityName,
  trAbilityPassive,
  trBranchDesc,
  trBranchName,
  trHeroDesc,
  trHeroName,
  trHeroTitle,
  trStatLabel,
  trSynergyName,
} from '../../i18n';
import type { UIManager } from '../uiManager';
import { formatTime, escapeHtml, heroRoleBadgeHtml } from '../uiHelpers';
import { renderMainMenu, bindMenuPreviews, bindBackToTitle } from './menuViews';
import { resetHudCaches, updateAimButtons, updateMuteButtons } from '../hud';
import { renderFlavorChipsHtml, renderFlavorPipsHtml } from '../modals/levelUp';

export function renderSynergyBranchesHtml(_ui: UIManager, syn: SynergyDef, activeBranchId?: EvolutionBranchId): string {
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

export function renderAbilityDetailHtml(ui: UIManager, heroId: HeroId): string {
  const ru = isRu();
  const cls = CLASSES[heroId];
  if (!ui.selectedAbilityDetail) {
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

  const ab = getAbilityDef(ui.selectedAbilityDetail);
  const abName = trAbilityName(ab.id, ab.name);
  const abDesc = trAbilityDesc(ab.id, ab.description);
  const abLv5 = trAbilityPassive(ab.id, 'lv5', ab.lv5Passive.label);
  const abLv10 = trAbilityPassive(ab.id, 'lv10', ab.lv10Passive.label);
  const abIcon = ui.game.sprites.iconUrls[ab.iconId];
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
              <img class="pixel-art" src="${ui.game.sprites.iconUrls[partner.iconId]}" alt="${escapeHtml(partnerName)}" />
              <span>${escapeHtml(partnerName)}</span>
            </span>
            <span class="syn-op">=</span>
            <span class="syn-part result">
              <img class="pixel-art" src="${ui.game.sprites.iconUrls[syn.iconId]}" alt="${escapeHtml(synName)}" />
              <span>${escapeHtml(synName)}</span>
            </span>
          </div>
          ${renderSynergyBranchesHtml(ui, syn)}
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
            ${renderFlavorChipsHtml(ui, [ABILITY_FLAVORS[ab.id]])}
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

export function renderHeroDetailModalHtml(ui: UIManager, heroId: HeroId): string {
  const ru = isRu();
  const cls = CLASSES[heroId];
  const heroName = trHeroName(cls.id, cls.name);
  const heroTitle = trHeroTitle(cls.id, cls.title);
  const sig = getAbilityDef(cls.startingAbilityId);
  const sigName = trAbilityName(sig.id, sig.name);
  const sigDesc = trAbilityDesc(sig.id, sig.description);
  const sigIcon = ui.game.sprites.iconUrls[sig.iconId];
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
      const iconUrl = ui.game.sprites.iconUrls[ab.iconId];
      const isSelected = ui.selectedAbilityDetail === ab.id;
      const isSig = ab.id === cls.startingAbilityId;
      return `
        <button
          type="button"
          class="hero-ability-tile ${isSelected ? 'selected' : ''} ${isSig ? 'signature' : ''}"
          data-inspect-ability="${ab.id}"
          title="${escapeHtml(abName)}"
        >
          ${isSig ? `<span class="hero-ability-sig-dot" title="${ru ? 'Стартовая способность' : 'Signature Ability'}">★</span>` : ''}
          ${renderFlavorPipsHtml(ui, [ABILITY_FLAVORS[ab.id]])}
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
            ${renderAbilityDetailHtml(ui, cls.id)}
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

export function renderClassSelectView(ui: UIManager): void {
  const ru = isRu();
  const muted = ui.game.audio.isMuted();
  const aimMode = ui.game.input.getAimMode();

  const tilesHtml = CLASS_LIST.map((cls) => {
    const best = getBestRun(cls.id);
    const isSelected = ui.selectedHeroDetail === cls.id;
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

  const detailModalHtml = ui.selectedHeroDetail
    ? renderHeroDetailModalHtml(ui, ui.selectedHeroDetail)
    : '';

  ui.menuLayer.innerHTML = `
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

  bindMenuPreviews(ui);
  bindBackToTitle(ui);

  // Bind Hero Tile taps to open Hero Detail Window
  const tileBtns = ui.menuLayer.querySelectorAll<HTMLButtonElement>('[data-select-hero]');
  tileBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const heroId = btn.dataset.selectHero as HeroId;
      ui.game.audio.unlock();
      ui.game.audio.playClick();
      ui.selectedHeroDetail = heroId;
      ui.selectedAbilityDetail = null;
      renderMainMenu(ui);
    });
  });

  // Bind Close Hero Detail buttons & backdrop click
  const closeBtns = ui.menuLayer.querySelectorAll<HTMLButtonElement>('[data-close-hero-detail]');
  closeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.game.audio.playClick();
      ui.selectedHeroDetail = null;
      ui.selectedAbilityDetail = null;
      renderMainMenu(ui);
    });
  });

  const detailBackdrop = ui.menuLayer.querySelector<HTMLDivElement>('[data-hero-detail-modal]');
  detailBackdrop?.addEventListener('click', (e) => {
    if (e.target === detailBackdrop) {
      ui.game.audio.playClick();
      ui.selectedHeroDetail = null;
      ui.selectedAbilityDetail = null;
      renderMainMenu(ui);
    }
  });

  // Bind 5x2 Ability icon taps (update in-place so modal scroll position never snaps back)
  const abilityBtns = ui.menuLayer.querySelectorAll<HTMLButtonElement>('[data-inspect-ability]');
  const detailContainer = ui.menuLayer.querySelector<HTMLDivElement>('[data-ability-detail-container]');
  abilityBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const abId = btn.dataset.inspectAbility as AbilityId;
      ui.game.audio.unlock();
      ui.game.audio.playClick();
      ui.selectedAbilityDetail = ui.selectedAbilityDetail === abId ? null : abId;

      abilityBtns.forEach((b) => {
        b.classList.toggle('selected', b.dataset.inspectAbility === ui.selectedAbilityDetail);
      });
      if (detailContainer && ui.selectedHeroDetail) {
        detailContainer.innerHTML = renderAbilityDetailHtml(ui, ui.selectedHeroDetail);
      }
    });
  });

  // Bind Start Class button inside Hero Detail Window
  const startBtns = ui.menuLayer.querySelectorAll<HTMLButtonElement>('[data-start-hero]');
  startBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const heroId = btn.dataset.startHero as HeroId;
      ui.game.audio.unlock();
      ui.game.audio.playClick();
      ui.selectedHeroDetail = null;
      ui.selectedAbilityDetail = null;
      resetHudCaches(ui);
      ui.game.startRun(heroId);
    });
  });

  // Bind Menu Aim & Mute toggles
  const aimBtn = ui.menuLayer.querySelector<HTMLButtonElement>('[data-menu-aim]');
  aimBtn?.addEventListener('click', () => {
    ui.game.audio.unlock();
    const next = ui.game.input.toggleAimMode();
    updateAimButtons(ui, next);
  });

  const muteBtn = ui.menuLayer.querySelector<HTMLButtonElement>('[data-menu-mute]');
  muteBtn?.addEventListener('click', () => {
    ui.game.audio.toggleMute();
    updateMuteButtons(ui, ui.game.audio.isMuted());
  });
}
