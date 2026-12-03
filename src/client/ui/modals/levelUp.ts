/** Level-up and boss artifact modals, plus the flavor chips / pips shown on upgrade cards. */
import { ABILITIES } from '@shared/data/abilities';
import {
  ABILITY_FLAVORS,
  FLAVORS,
  getFusionFlavors,
  OVERCHARGE_MULT,
} from '@shared/data/cakeStack';
import { MAX_ACTIVE_ABILITY_SLOTS } from '@shared/data/classes';
import { SHARED_ARTIFACTS } from '@shared/data/artifacts';
import { findSynergyForAbility, SYNERGIES } from '@shared/data/synergies';
import type { ArtifactDef, FlavorTag } from '@shared/data/types';
import type { LevelUpChoice } from '../../engine/game';
import {
  isRu,
  trAbilityDesc,
  trAbilityName,
  trAbilityPassive,
  trArtifactDesc,
  trArtifactName,
  trBranchDesc,
  trBranchName,
  trFlavorBlurb,
  trFlavorName,
  trPassiveSourceName,
  trStatLabel,
  trSynergyDesc,
  trSynergyName,
} from '../../i18n';
import type { UIManager } from '../uiManager';
import { escapeHtml } from '../uiHelpers';
import { formatFusionProgressLabel } from '../hud';

export function localizeChoice(_ui: UIManager, choice: LevelUpChoice): {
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

export function renderLevelUpModal(ui: UIManager, choices: readonly LevelUpChoice[]): void {
  const ru = isRu();
  const queued = ui.game.getPendingLevelUps();
  const rerollsLeft = ui.game.getRerollsLeft();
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
      const loc = localizeChoice(ui, choice);
      const isSynergy = choice.kind === 'synergy' && choice.synergyId;
      const isMilestone = choice.nextLevel === 5 || choice.nextLevel === 10;

      let iconUrl = '';
      let recipeHtml = '';
      let badgeHtml = '';

      if (isSynergy && choice.synergyId) {
        const syn = SYNERGIES[choice.synergyId];
        iconUrl = ui.game.sprites.iconUrls[syn.iconId];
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
            <img class="pixel-art" src="${ui.game.sprites.iconUrls[abA.iconId]}" alt="${escapeHtml(trAbilityName(reqA, abA.name))}" />
            <span>+</span>
            <img class="pixel-art" src="${ui.game.sprites.iconUrls[abB.iconId]}" alt="${escapeHtml(trAbilityName(reqB, abB.name))}" />
            <span>=</span>
            <img class="pixel-art" src="${iconUrl}" alt="${escapeHtml(trSynergyName(syn.id, syn.name))}" />
          </div>
        `;
      } else if (choice.kind === 'ability' && choice.abilityId) {
        const ab = ABILITIES[choice.abilityId];
        iconUrl = ui.game.sprites.iconUrls[ab.iconId];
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
          const partnerLv = ui.game.getAbilityLevel(partnerId);
          recipeHtml = `
            <div class="choice-recipe-hint ${partnerLv > 0 ? 'partner-owned' : ''}">
              <span class="choice-recipe-hint-tag">${ru ? 'СЛИЯНИЕ С' : 'FUSES W/'}</span>
              <img class="pixel-art" src="${ui.game.sprites.iconUrls[partner.iconId]}" alt="${escapeHtml(trAbilityName(partnerId, partner.name))}" />
              <span class="choice-recipe-hint-text">${escapeHtml(trAbilityName(partnerId, partner.name))}</span>
              <span>→</span>
              <img class="pixel-art" src="${ui.game.sprites.iconUrls[pairSyn.iconId]}" alt="${escapeHtml(trSynergyName(pairSyn.id, pairSyn.name))}" />
              <span class="choice-recipe-hint-text">${escapeHtml(trSynergyName(pairSyn.id, pairSyn.name))}</span>
            </div>
          `;
        }
      } else if (choice.kind === 'overcharge') {
        // Cake Stack Overcharge: endless ×1.06 per-weapon damage tiers
        iconUrl = ui.game.sprites.iconUrls[choice.iconId];
        badgeHtml = `<span class="px-pill" style="background:var(--lavender)">${
          ru ? '★ ПЕРЕГРУЗКА' : '★ OVERCHARGE'
        } ${escapeHtml(`★${choice.nextLevel ?? 1}`)}</span>`;
      } else {
        // Endless Mastery fallback
        iconUrl = ui.game.sprites.iconUrls.ascended_relic;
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
            ${renderFlavorChipsHtml(ui, getChoiceFlavors(ui, choice))}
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

  ui.levelUpLayer.innerHTML = `
    <div class="modal-card">
      <div class="modal-header-center">
        <h2 class="modal-banner">${
          isEvolutionFork
            ? ru
              ? 'ЭВОЛЮЦИЯ СЛИЯНИЯ! — ВЫБЕРИТЕ ВЕТКУ'
              : 'SYNERGY EVOLUTION! — CHOOSE YOUR PATH'
            : ru
            ? `НОВЫЙ УРОВЕНЬ! — УР. ${ui.game.player.level}`
            : `LEVEL UP! — LV ${ui.game.player.level}`
        }</h2>
        <p class="modal-sub">${
          isEvolutionFork
            ? ru
              ? 'Выберите 1 из 2 тактических веток (РОЙ для толпы или БОСС / КОМАНДА)'
              : 'Pick 1 of 2 tactical evolution branches (SWARM wave clear vs BOSS / TEAM)'
            : ru
            ? `Выберите 1 улучшение (занято ${ui.game.getActiveSlots().length}/${MAX_ACTIVE_ABILITY_SLOTS} слотов)`
            : `Choose 1 upgrade (${ui.game.getActiveSlots().length}/${MAX_ACTIVE_ABILITY_SLOTS} active slots used)`
        }</p>
        <div class="modal-header-pills">
          <span class="px-pill fusion-progress-pill">${escapeHtml(formatFusionProgressLabel(ui, ui.game.getFusionProgress()))}</span>
          ${queuePill}
          ${rerollBtnHtml}
        </div>
      </div>

      <div class="choices-grid ${colsClass}">
        ${cardsHtml}
      </div>
    </div>
  `;

  const rerollBtn = ui.levelUpLayer.querySelector<HTMLButtonElement>('[data-modal-reroll]');
  if (rerollBtn) {
    rerollBtn.addEventListener('click', () => {
      ui.game.rerollLevelUp();
    });
  }

  const buttons = ui.levelUpLayer.querySelectorAll<HTMLButtonElement>('[data-levelup-idx]');
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.levelupIdx);
      const choice = choices[idx];
      if (!choice) return;
      ui.game.audio.unlock();
      ui.game.audio.playClick();
      ui.game.applyLevelUpChoice(choice);
    });
  });
}

export function renderArtifactModal(ui: UIManager, choices: readonly ArtifactDef[]): void {
  const ru = isRu();
  const chestDataUrl = ui.game.sprites.pickups.chest.toDataURL();

  const cardsHtml = choices
    .map((art, idx) => {
      const iconUrl = ui.game.sprites.iconUrls[art.iconId];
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
              <div class="choice-subtitle">${ru ? `Общий пул артефактов (всего ${SHARED_ARTIFACTS.length})` : `Shared Artifact Pool (${SHARED_ARTIFACTS.length} Total)`}</div>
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

  ui.artifactLayer.innerHTML = `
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

  const buttons = ui.artifactLayer.querySelectorAll<HTMLButtonElement>('[data-artifact-idx]');
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.artifactIdx);
      const art = choices[idx];
      if (!art) return;
      ui.game.audio.unlock();
      ui.game.audio.playClick();
      ui.game.grantArtifact(art.id);
    });
  });
}

/** Cake Stack flavors carried by a level-up choice (abilities: 1, fusions/fusion overcharge: 1–2). */
export function getChoiceFlavors(_ui: UIManager, choice: LevelUpChoice): FlavorTag[] {
  if (choice.synergyId) return getFusionFlavors(SYNERGIES[choice.synergyId].requires);
  if (choice.abilityId) return [ABILITY_FLAVORS[choice.abilityId]];
  return [];
}

/** Pastel flavor chips (e.g. `TOASTY`, `FIZZY`) for cards, recipes and tooltips. */
export function renderFlavorChipsHtml(_ui: UIManager, flavors: readonly FlavorTag[], compact = false): string {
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
export function renderFlavorPipsHtml(_ui: UIManager, flavors: readonly FlavorTag[]): string {
  return `<span class="flavor-pips">${flavors
    .map((f) => `<span class="flavor-pip" style="background:${FLAVORS[f].color}"></span>`)
    .join('')}</span>`;
}
