/** Pause / build menu: stat sheet, fusions tab, options tab, run CSV download. */
import { ABILITIES } from '@shared/data/abilities';
import { getArtifactDef, SHARED_ARTIFACTS } from '@shared/data/artifacts';
import { formatBig, formatMult } from '@shared/bigNumber';
import {
  FLAVOR_LIST,
  FLAVORS,
  getFusionFlavors,
  FUSION_TIER_MULT,
  GOLDEN_SPOON_MULT,
  MELT_PER_STATUS,
  MELT_PER_STATUS_HOURGLASS,
} from '@shared/data/cakeStack';
import { CLASSES, MAX_ABILITY_LEVEL } from '@shared/data/classes';
import { getSynergiesForClass } from '@shared/data/synergies';
import type {
  BossId,
  EvolutionBranchId,
  HeroId,
  SynergyId,
} from '@shared/data/types';
import type { GameEngine } from '../../engine/game';
import {
  getLanguage,
  isRu,
  setLanguage,
  t,
  trAbilityName,
  trArtifactDesc,
  trArtifactName,
  trFlavorBlurb,
  trFlavorName,
  trHeroName,
  trPassiveSourceName,
  trStatLabel,
  trSynergyDesc,
  trSynergyName,
} from '../../i18n';
import type { UIManager, PauseTab } from '../uiManager';
import {
  formatTime,
  escapeHtml,
  formatPercent,
  formatGraphicsLabel,
  graphicsBtnClass,
} from '../uiHelpers';
import { renderSynergyBranchesHtml } from '../views/heroSelect';
import {
  resetHudCaches,
  updateAimButtons,
  updateMuteButtons,
  formatTeammateEffectsLabel,
  updateTeammateEffectsButton,
  updateGraphicsButtons,
  syncHudStaticLabels,
} from '../hud';
import { setLanguagePreference } from '../../engine/storage';
import type { Language } from '../../i18n';
import { renderFlavorChipsHtml } from './levelUp';

/**
 * Magic-Survival-style overall stat sheet for the pause / build menu: flat damage, damage
 * increase, every multiplicative amplifier, crit, flavors, then offense / defense / utility.
 */
export function renderStatSheetHtml(
  ui: UIManager,
  heroId: HeroId,
  stats: ReturnType<GameEngine['getComputedStats']>,
  hpState: { hp: number }
): string {
  const ru = isRu();
  const cake = ui.game.getCakeStackView();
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
  const areaRaw = stats.areaMultRaw ?? stats.areaMult;
  const areaLabel =
    areaRaw > stats.areaMult + 0.005
      ? `${formatPercent(stats.areaMult)} (${formatPercent(areaRaw)})`
      : formatPercent(stats.areaMult);
  const offenseRows: Row[] = ru
    ? [
        ['Перезарядка', cdr > 0 ? `-${Math.round(cdr * 100)}%` : '0%', 'Ускорение атак (минимум ×0.42)'],
        ['Область', areaLabel, 'Размер зон, взрывов и дуг (предел ×1.75, избыток → урон)'],
        ['+Снаряды', `+${stats.projectileBonus}`, 'Доп. снаряды за выстрел (макс. +1)'],
        ['+Пробитие', `+${stats.pierceBonus}`, 'Доп. пробиваемые враги'],
        ['Отбрасывание', formatPercent(stats.knockbackMult), 'Сила отталкивания'],
      ]
    : [
        ['Cooldown', cdr > 0 ? `-${Math.round(cdr * 100)}%` : '0%', 'Faster casts (floor ×0.42)'],
        ['Area', areaLabel, 'Size of zones, explosions, arcs (cap ×1.75, excess → damage)'],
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
  if (stats.evadeChance > 0) {
    defenseRows.push(
      ru
        ? ['Уклонение', formatPercent(stats.evadeChance), 'Шанс полностью избежать удара (макс. 25%)']
        : ['Evade', formatPercent(stats.evadeChance), 'Chance to completely evade an incoming hit (max 25%)']
    );
  }
  if (stats.frostWardCooldownSec > 0) {
    const wardVal = `-${Math.round(stats.frostWardDamageReduction * 100)}% / ${stats.frostWardCooldownSec.toFixed(1)}s`;
    defenseRows.push(
      ru
        ? ['Морозный щит', wardVal, `Снижает удар и отталкивает/замедляет врагов (${Math.round(stats.frostWardRadius)}px)`]
        : ['Frost Ward', wardVal, `Reduces triggering hit and emits a ${Math.round(stats.frostWardRadius)}px chill/pushback pulse`]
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

export function renderPauseModal(ui: UIManager): void {
  const ru = isRu();
  const isCoop = ui.game.isCoopMode();
  const heroId = ui.game.getLocalHeroId();
  const level = ui.game.getLocalLevel();
  const hpState = ui.game.getLocalHp();
  const classDef = CLASSES[heroId];
  const heroName = trHeroName(heroId, classDef.name);
  const stats = ui.game.getComputedStats();
  const passives = ui.game.getGlobalPassives();
  const synergies = getSynergiesForClass(heroId);
  const ownedSynergies = ui.game.getOwnedSynergies();
  const muted = ui.game.audio.isMuted();
  const aimMode = ui.game.input.getAimMode();
  const teammateFx = ui.game.getTeammateEffectsMode();
  const graphics = ui.game.getGraphicsQuality();
  const fusionSlots = ui.game.getFusionSlots();
  const activeBranchBySyn = new Map<SynergyId, EvolutionBranchId>();
  for (const slot of fusionSlots) {
    if (slot.kind === 'synergy' && slot.branchId) {
      activeBranchBySyn.set(slot.id as SynergyId, slot.branchId);
    }
  }

  const statSheetHtml = renderStatSheetHtml(ui, heroId, stats, hpState);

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
      const lvA = ui.game.getAbilityLevel(reqA);
      const lvB = ui.game.getAbilityLevel(reqB);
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
              <img class="pixel-art" src="${ui.game.sprites.iconUrls[abA.iconId]}" alt="${escapeHtml(abAName)}" />
              <span>${escapeHtml(abAName)} (${lvA}/${MAX_ABILITY_LEVEL})</span>
            </span>
            <span class="syn-op">+</span>
            <span class="syn-part ${partBClass}">
              <img class="pixel-art" src="${ui.game.sprites.iconUrls[abB.iconId]}" alt="${escapeHtml(abBName)}" />
              <span>${escapeHtml(abBName)} (${lvB}/${MAX_ABILITY_LEVEL})</span>
            </span>
            <span class="syn-op">=</span>
            <span class="syn-part result">
              <img class="pixel-art" src="${ui.game.sprites.iconUrls[syn.iconId]}" alt="${escapeHtml(synName)}" />
              <span>${escapeHtml(synName)}</span>
            </span>
          </div>
          <div class="syn-meta-row">
            <span>${escapeHtml(synDesc)}</span>
            ${renderFlavorChipsHtml(ui, getFusionFlavors(syn.requires))}
            <span class="syn-status-badge ${statusClass}">${statusText}</span>
          </div>
          ${renderSynergyBranchesHtml(ui, syn, activeBranchBySyn.get(syn.id))}
        </div>
      `;
    })
    .join('');

  const statsHidden = ui.pauseTab !== 'stats' ? 'pause-panel-hidden' : '';
  const synHidden = ui.pauseTab !== 'synergies' ? 'pause-panel-hidden' : '';
  const optionsHidden = ui.pauseTab !== 'options' ? 'pause-panel-hidden' : '';
  const shakeOn = ui.game.isScreenShakeEnabled();
  const lang = getLanguage();

  ui.pauseLayer.classList.toggle('coop-live-pause', isCoop);

  const fp = ui.game.getFusionProgress();
  const fpLabel = ru
    ? fp.active >= fp.max
      ? `СЛИЯНИЯ ${fp.active}/${fp.max} МАКС`
      : fp.nextLevel !== null
      ? `СЛИЯНИЯ ${fp.active}/${fp.unlocked} (СЛЕД. УР.${fp.nextLevel})`
      : `СЛИЯНИЯ ${fp.active}/${fp.unlocked}`
    : fp.label;

  ui.pauseLayer.innerHTML = `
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
            ${escapeHtml(heroName.toUpperCase())} • ${ru ? 'УР.' : 'LV'} ${level} • ${formatTime(ui.game.getElapsedRunSec())}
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
          ${renderRunCsvButtonHtml(ui)}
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
        <button type="button" class="px-btn pause-tab-btn ${ui.pauseTab === 'stats' ? 'active' : ''}" data-pause-tab="stats" title="${ru ? 'Переключить: Tab' : 'Switch tabs: Tab'}">
          ${ru ? 'СТАТЫ И ПАССИВКИ' : 'STATS & PASSIVES'}
        </button>
        <button type="button" class="px-btn pause-tab-btn ${ui.pauseTab === 'synergies' ? 'active' : ''}" data-pause-tab="synergies" title="${ru ? 'Переключить: Tab' : 'Switch tabs: Tab'}">
          ${ru ? 'СЛИЯНИЯ' : 'FUSIONS'} (${fp.active}/${fp.max})
        </button>
        <button type="button" class="px-btn pause-tab-btn ${ui.pauseTab === 'options' ? 'active' : ''}" data-pause-tab="options" title="${ru ? 'Переключить: Tab' : 'Switch tabs: Tab'}">
          ${ru ? 'НАСТРОЙКИ' : 'OPTIONS'}
        </button>
      </div>

      <div class="pause-grid">
        <div class="pause-section ${statsHidden}" data-pause-panel="stats">
          ${statSheetHtml}

          <h3 class="pause-section-title" style="margin-top:4px">
            <span>${ru ? 'Собранные артефакты' : 'Owned Artifacts'}</span>
            <span class="px-pill">${ui.game.getOwnedArtifacts().length}/${SHARED_ARTIFACTS.length}</span>
          </h3>
          <div class="pause-artifacts-bar">
            ${
              ui.game.getOwnedArtifacts().length > 0
                ? ui.game
                    .getOwnedArtifacts()
                    .map((artId) => {
                      const art = getArtifactDef(artId);
                      const artName = trArtifactName(art.id, art.name);
                      const artDesc = trArtifactDesc(art.id, art.description);
                      return `
                        <div class="hud-artifact-chip" style="background:${art.color}" title="${escapeHtml(artName)}: ${escapeHtml(artDesc)}">
                          <img class="pixel-art" src="${ui.game.sprites.iconUrls[art.iconId]}" alt="${escapeHtml(artName)}" />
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

        <div class="pause-section ${optionsHidden}" data-pause-panel="options">
          <h3 class="pause-section-title">
            <span>${t('settings.title', 'Settings')}</span>
            <span class="px-pill">${t('settings.subtitleShort', 'AUTO-SAVED')}</span>
          </h3>
          <div class="settings-list pause-options-list">
            <div class="settings-row">
              <div class="settings-row-text">
                <div class="settings-row-title">${t('settings.sound', 'Sound Effects')}</div>
                <div class="settings-row-desc">${t('settings.soundDesc', 'Procedural Web Audio pastel chiptune SFX for hits, XP, and level-ups.')}</div>
              </div>
              <button type="button" class="px-btn ${muted ? 'px-btn-coral' : 'px-btn-butter'}" data-pause-mute>
                ${muted ? t('settings.soundOff', 'SFX: OFF') : t('settings.soundOn', 'SFX: ON')}
              </button>
            </div>

            <div class="settings-row">
              <div class="settings-row-text">
                <div class="settings-row-title">${t('settings.screenShake', 'Screen Shake')}</div>
                <div class="settings-row-desc">${t('settings.screenShakeDesc', 'Camera shake on big hits, boss slams and knockdowns. Low graphics also turns it off.')}</div>
              </div>
              <button type="button" class="px-btn ${shakeOn ? 'px-btn-mint' : 'px-btn-coral'}" data-pause-shake>
                ${shakeOn ? t('settings.shakeOn', 'SHAKE: ON') : t('settings.shakeOff', 'SHAKE: OFF')}
              </button>
            </div>

            <div class="settings-row">
              <div class="settings-row-text">
                <div class="settings-row-title">${t('settings.graphics', 'Graphics Quality')}</div>
                <div class="settings-row-desc">${t('settings.graphicsDesc', 'Adjusts canvas particle density & VFX budget (Low / Medium / High).')}</div>
              </div>
              <button type="button" class="px-btn ${graphicsBtnClass(graphics)}" data-pause-graphics>
                ${t('settings.graphicsShort', 'GRAPHICS')}: ${formatGraphicsLabel(graphics)}
              </button>
            </div>

            <div class="settings-row">
              <div class="settings-row-text">
                <div class="settings-row-title">${t('settings.aimMode', 'Aiming Mode')}</div>
                <div class="settings-row-desc">${t('settings.aimDesc', 'Auto-aim targets the nearest enemy; Mouse aims toward your cursor.')} ${ru ? 'Клавиша M.' : 'Hotkey: M.'}</div>
              </div>
              <button type="button" class="px-btn ${aimMode === 'mouse' ? 'px-btn-blue' : ''}" data-pause-aim>
                ${aimMode === 'mouse' ? t('hud.aimMouse', 'AIM: MOUSE') : t('hud.aimAuto', 'AIM: AUTO')}
              </button>
            </div>

            <div class="settings-row">
              <div class="settings-row-text">
                <div class="settings-row-title">${t('settings.teammateEffects', 'Teammate Effects')}</div>
                <div class="settings-row-desc">${
                  ru
                    ? 'Прозрачность эффектов и снарядов союзников в коопе (Полные / Приглуш. / Выкл).'
                    : 'Co-op teammate projectile & ability opacity (Full / Dimmed / Off).'
                }</div>
              </div>
              <button type="button" class="px-btn ${
                teammateFx === 'full' ? 'px-btn-mint' : teammateFx === 'dimmed' ? 'px-btn-lavender' : 'px-btn-coral'
              }" data-pause-teammate-fx>
                ${ru ? 'ЭФФЕКТЫ СОЮЗНИКОВ' : 'TEAMMATE EFFECTS'}: ${formatTeammateEffectsLabel(ui, teammateFx)}
              </button>
            </div>

            <div class="settings-row">
              <div class="settings-row-text">
                <div class="settings-row-title">${t('settings.language', 'Language / Язык')}</div>
                <div class="settings-row-desc">${t('settings.languageHint', 'Switches UI, abilities, fusions, and artifacts between English and Russian.')}</div>
              </div>
              <button type="button" class="px-btn px-btn-lavender" data-pause-lang>
                ${lang === 'ru' ? '🌐 РУССКИЙ' : '🌐 ENGLISH'}
              </button>
            </div>
          </div>
        </div>
      </div>

      ${
        ui.debugUnlocked && !isCoop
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
        ui.pauseConfirmAction
          ? `
      <div class="pause-confirm-overlay" data-pause-confirm-overlay>
        <div class="pause-confirm-card">
          <h3 class="pause-confirm-title">
            ${
              ui.pauseConfirmAction === 'restart'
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
                ui.pauseConfirmAction === 'restart'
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
  ui.pauseLayer.querySelector('[data-pause-resume]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.pauseConfirmAction = null;
    ui.game.resume();
  });

  bindRunCsvButton(ui, ui.pauseLayer);

  ui.pauseLayer.querySelector('[data-pause-restart]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.pauseConfirmAction = 'restart';
    renderPauseModal(ui);
  });

  ui.pauseLayer.querySelector('[data-pause-menu]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.pauseConfirmAction = 'menu';
    renderPauseModal(ui);
  });

  ui.pauseLayer.querySelector('[data-pause-confirm-cancel]')?.addEventListener('click', () => {
    ui.game.audio.playClick();
    ui.pauseConfirmAction = null;
    renderPauseModal(ui);
  });

  ui.pauseLayer.querySelector('[data-pause-confirm-yes]')?.addEventListener('click', () => {
    const action = ui.pauseConfirmAction;
    ui.pauseConfirmAction = null;
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    if (action === 'restart' && !isCoop) {
      resetHudCaches(ui);
      ui.game.startRun(ui.game.player.heroId);
    } else if (action === 'menu') {
      if (isCoop) {
        ui.coopRoomState = null;
        ui.game.leaveCoopRoom();
      } else {
        ui.game.setState('menu');
      }
    }
  });

  ui.pauseLayer.querySelector('[data-pause-aim]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    const next = ui.game.input.toggleAimMode();
    updateAimButtons(ui, next);
  });

  ui.pauseLayer.querySelector('[data-pause-teammate-fx]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    const next = ui.game.cycleTeammateEffectsMode();
    updateTeammateEffectsButton(ui, next);
  });

  ui.pauseLayer.querySelector('[data-pause-graphics]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    const next = ui.game.cycleGraphicsQuality();
    updateGraphicsButtons(ui, next);
  });

  ui.pauseLayer.querySelector('[data-pause-mute]')?.addEventListener('click', () => {
    ui.game.audio.toggleMute();
    updateMuteButtons(ui, ui.game.audio.isMuted());
  });

  ui.pauseLayer.querySelector('[data-pause-shake]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.game.toggleScreenShake();
    renderPauseModal(ui);
  });

  ui.pauseLayer.querySelector('[data-pause-lang]')?.addEventListener('click', () => {
    const next: Language = getLanguage() === 'ru' ? 'en' : 'ru';
    setLanguage(next);
    setLanguagePreference(next);
    updateAimButtons(ui, ui.game.input.getAimMode());
    updateMuteButtons(ui, ui.game.audio.isMuted());
    resetHudCaches(ui);
    syncHudStaticLabels(ui);
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    renderPauseModal(ui);
  });

  // Bind Pause Tabs (Stats / Fusions / Options) — same on desktop and mobile
  const tabBtns = ui.pauseLayer.querySelectorAll<HTMLButtonElement>('[data-pause-tab]');
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.pauseTab = btn.dataset.pauseTab as PauseTab;
      ui.game.audio.playClick();
      renderPauseModal(ui);
    });
  });

  // Bind Debug Tools (Solo Offline only)
  const bossBtns = ui.pauseLayer.querySelectorAll<HTMLButtonElement>('[data-debug-boss]');
  bossBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const bossId = btn.dataset.debugBoss as BossId;
      ui.game.audio.unlock();
      ui.game.audio.playClick();
      ui.game.spawnBoss(bossId);
      ui.game.resume();
    });
  });

  ui.pauseLayer.querySelector('[data-debug-levels]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.grantLevels(5);
    ui.game.resume();
  });
}

/** "Download run CSV" button (balance telemetry, sampled every 10s). Hidden until data exists. */
export function renderRunCsvButtonHtml(ui: UIManager): string {
  if (!ui.game.hasRunTelemetry()) return '';
  const label = isRu() ? 'СКАЧАТЬ CSV ЗАБЕГА' : 'DOWNLOAD RUN CSV';
  const title = isRu()
    ? 'Таблица баланса: каждые 10 с + урон по источникам'
    : 'Balance log: one row per 10s + damage by source';
  return `<button type="button" class="px-btn px-btn-butter" data-run-csv title="${title}">${label}</button>`;
}

export function bindRunCsvButton(ui: UIManager, layer: HTMLElement): void {
  layer.querySelector('[data-run-csv]')?.addEventListener('click', () => {
    ui.game.audio.unlock();
    ui.game.audio.playClick();
    ui.game.downloadRunTelemetryCsv();
  });
}
