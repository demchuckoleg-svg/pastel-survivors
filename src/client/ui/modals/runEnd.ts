/** Run-end screens: solo game over and co-op match summary. */
import { ABILITIES } from '@shared/data/abilities';
import { getArtifactDef } from '@shared/data/artifacts';
import { CLASSES, MAX_ABILITY_LEVEL } from '@shared/data/classes';
import { SYNERGIES } from '@shared/data/synergies';
import type { CoopMatchEndSummary, RunStatsSnapshot } from '../../engine/game';
import {
  isRu,
  trAbilityName,
  trArtifactName,
  trHeroName,
  trHeroTitle,
  trSynergyName,
} from '../../i18n';
import type { UIManager } from '../uiManager';
import { formatTime, escapeHtml } from '../uiHelpers';
import { resetHudCaches } from '../hud';
import { renderRunCsvButtonHtml, bindRunCsvButton } from './pause';

export function renderGameOverModal(ui: UIManager, summary: RunStatsSnapshot): void {
  const ru = isRu();
  const heroId = ui.game.player.heroId;
  const classDef = CLASSES[heroId];
  const heroName = trHeroName(heroId, classDef.name);
  const heroTitle = trHeroTitle(heroId, classDef.title);
  const heroDataUrl = ui.heroIconUrls[heroId];
  const nb = summary.newBests;

  const slotsHtml = [...ui.game.getFusionSlots(), ...ui.game.getActiveSlots()]
    .map((slot) => {
      if (slot.kind === 'synergy') {
        const syn = SYNERGIES[slot.id as keyof typeof SYNERGIES];
        const sName = trSynergyName(syn.id, syn.name);
        return `
          <div class="hud-ability-slot synergy" title="${escapeHtml(sName)}">
            <img class="pixel-art" src="${ui.game.sprites.iconUrls[syn.iconId]}" alt="${escapeHtml(sName)}" />
            <span class="hud-slot-lv syn">★</span>
          </div>
        `;
      }
      const ab = ABILITIES[slot.id as keyof typeof ABILITIES];
      const abName = trAbilityName(ab.id, ab.name);
      return `
        <div class="hud-ability-slot" title="${escapeHtml(abName)} ${ru ? 'Ур.' : 'Lv'} ${slot.level}">
          <img class="pixel-art" src="${ui.game.sprites.iconUrls[ab.iconId]}" alt="${escapeHtml(abName)}" />
          <span class="hud-slot-lv ${slot.level >= MAX_ABILITY_LEVEL ? 'max' : ''}">
            ${slot.level >= MAX_ABILITY_LEVEL ? (ru ? 'МАКС' : 'MAX') : `${ru ? 'У' : 'L'}${slot.level}`}
          </span>
        </div>
      `;
    })
    .join('');

  const artifactsHtml = ui.game
    .getOwnedArtifacts()
    .map((artId) => {
      const art = getArtifactDef(artId);
      const artName = trArtifactName(art.id, art.name);
      return `
        <div class="hud-artifact-chip" style="background:${art.color}" title="${escapeHtml(artName)}">
          <img class="pixel-art" src="${ui.game.sprites.iconUrls[art.iconId]}" alt="${escapeHtml(artName)}" />
        </div>
      `;
    })
    .join('');

  ui.gameOverLayer.innerHTML = `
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
        ${renderRunCsvButtonHtml(ui)}
      </div>
    </div>
  `;

  bindRunCsvButton(ui, ui.gameOverLayer);

  ui.gameOverLayer.querySelector('[data-gameover-retry]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    resetHudCaches(ui);
    ui.game.startRun(ui.game.player.heroId);
  });

  ui.gameOverLayer.querySelector('[data-gameover-menu]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.game.setState('menu');
  });
}

export function renderCoopMatchEndModal(ui: UIManager, summary: CoopMatchEndSummary): void {
  const ru = isRu();
  const mySlotId = ui.game.net.getSlotId();

  const rosterHtml = summary.players
    .map((pl) => {
      const cls = CLASSES[pl.heroId];
      const heroName = trHeroName(pl.heroId, cls.name);
      const isMe = pl.slotId === mySlotId;
      return `
        <div class="coop-summary-player ${isMe ? 'is-me' : ''}">
          <div class="squad-icon-box" style="background:${cls.accentColor}">
            <img class="pixel-art" src="${ui.heroIconUrls[pl.heroId]}" alt="${escapeHtml(heroName)}" />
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

  const slotsHtml = [...ui.game.getFusionSlots(), ...ui.game.getActiveSlots()]
    .map((slot) => {
      if (slot.kind === 'synergy') {
        const syn = SYNERGIES[slot.id as keyof typeof SYNERGIES];
        const sName = trSynergyName(syn.id, syn.name);
        return `
          <div class="hud-ability-slot synergy" title="${escapeHtml(sName)}">
            <img class="pixel-art" src="${ui.game.sprites.iconUrls[syn.iconId]}" alt="${escapeHtml(sName)}" />
            <span class="hud-slot-lv syn">★</span>
          </div>
        `;
      }
      const ab = ABILITIES[slot.id as keyof typeof ABILITIES];
      const abName = trAbilityName(ab.id, ab.name);
      return `
        <div class="hud-ability-slot" title="${escapeHtml(abName)} ${ru ? 'Ур.' : 'Lv'} ${slot.level}">
          <img class="pixel-art" src="${ui.game.sprites.iconUrls[ab.iconId]}" alt="${escapeHtml(abName)}" />
          <span class="hud-slot-lv ${slot.level >= MAX_ABILITY_LEVEL ? 'max' : ''}">
            ${slot.level >= MAX_ABILITY_LEVEL ? (ru ? 'МАКС' : 'MAX') : `${ru ? 'У' : 'L'}${slot.level}`}
          </span>
        </div>
      `;
    })
    .join('');

  ui.gameOverLayer.innerHTML = `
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
        ${renderRunCsvButtonHtml(ui)}
      </div>
    </div>
  `;

  bindRunCsvButton(ui, ui.gameOverLayer);

  ui.gameOverLayer.querySelector('[data-coop-end-menu]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.coopRoomState = null;
    ui.game.leaveCoopRoom();
  });
}
