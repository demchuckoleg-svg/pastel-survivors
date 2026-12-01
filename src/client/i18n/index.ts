import type { AbilityId, FlavorTag, HeroId, SynergyId } from '@shared/data/types';
import { ABILITIES } from '@shared/data/abilities';
import { SHARED_ARTIFACTS, ASCENDED_RELIC } from '@shared/data/artifacts';
import { SYNERGIES, EVOLUTION_BRANCHES } from '@shared/evolutions';
import { RU_UI } from './ruUi';
import { RU_ARTIFACTS, RU_BOSSES, RU_BOSS_ATTACKS, RU_FLAVORS, RU_HEROES } from './ruData';
import { RU_ABILITIES } from './ruAbilities';
import { RU_EVOLUTIONS } from './ruEvolutions';

export type Language = 'en' | 'ru';
export type BranchKey = 'A' | 'B';

let currentLang: Language = 'en';

export function detectDefaultLanguage(): Language {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
      if (navigator.language.toLowerCase().startsWith('ru')) {
        return 'ru';
      }
    }
  } catch {
    // Ignore navigator errors in non-browser contexts
  }
  return 'en';
}

export function getLanguage(): Language {
  return currentLang;
}

export function setLanguage(lang: Language): void {
  currentLang = lang;
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = lang;
    }
  } catch {
    // Ignore DOM errors
  }
}

export function isRu(): boolean {
  return currentLang === 'ru';
}

/**
 * Translate a UI string by key. In English mode, returns `enFallback` (or `key` if omitted).
 * Supports `{var}` placeholder substitution.
 */
export function t(
  key: string,
  enFallback: string,
  vars?: Record<string, string | number>
): string {
  let text = currentLang === 'ru' ? (RU_UI[key] ?? enFallback) : enFallback;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export function trHeroName(id: HeroId, fallback: string): string {
  return currentLang === 'ru' ? (RU_HEROES[id]?.name ?? fallback) : fallback;
}

export function trHeroTitle(id: HeroId, fallback: string): string {
  return currentLang === 'ru' ? (RU_HEROES[id]?.title ?? fallback) : fallback;
}

export function trHeroDesc(id: HeroId, fallback: string): string {
  return currentLang === 'ru' ? (RU_HEROES[id]?.description ?? fallback) : fallback;
}

export function trHeroRole(role: string): string {
  if (currentLang !== 'ru') return role;
  const map: Record<string, string> = {
    'CC / AOE': 'КОНТРОЛЬ / AOE',
    BURST: 'ВЗРЫВНОЙ УРОН',
    TANK: 'ТАНК',
    SUPPORT: 'ПОДДЕРЖКА',
    VAMP: 'ВАМПИРИЗМ',
  };
  return map[role] ?? role;
}

export function trArtifactName(id: string, fallback: string): string {
  return currentLang === 'ru' ? (RU_ARTIFACTS[id]?.name ?? fallback) : fallback;
}

export function trArtifactDesc(id: string, fallback: string): string {
  return currentLang === 'ru' ? (RU_ARTIFACTS[id]?.description ?? fallback) : fallback;
}

export function trBossName(id: string, fallback: string): string {
  return currentLang === 'ru' ? (RU_BOSSES[id]?.name ?? fallback) : fallback;
}

export function trBossTitle(id: string, fallback: string): string {
  return currentLang === 'ru' ? (RU_BOSSES[id]?.title ?? fallback) : fallback;
}

export function trFlavorName(id: FlavorTag, fallback: string): string {
  return currentLang === 'ru' ? (RU_FLAVORS[id]?.name ?? fallback) : fallback;
}

export function trFlavorBlurb(id: FlavorTag, fallback: string): string {
  return currentLang === 'ru' ? (RU_FLAVORS[id]?.blurb ?? fallback) : fallback;
}

export function trFlavorList(flavors: readonly FlavorTag[], fallback: string): string {
  if (currentLang !== 'ru') return fallback;
  return flavors.map((f) => RU_FLAVORS[f]?.name ?? f).join(' + ');
}

export function trAbilityName(id: AbilityId, fallback: string): string {
  return currentLang === 'ru' ? (RU_ABILITIES[id]?.name ?? fallback) : fallback;
}

export function trAbilityDesc(id: AbilityId, fallback: string): string {
  return currentLang === 'ru' ? (RU_ABILITIES[id]?.description ?? fallback) : fallback;
}

export function trAbilityPassive(
  id: AbilityId,
  tier: 'lv5' | 'lv10',
  fallback: string
): string {
  if (currentLang !== 'ru') return fallback;
  return RU_ABILITIES[id]?.[tier] ?? fallback;
}

export function trSynergyName(id: SynergyId, fallback: string): string {
  return currentLang === 'ru' ? (RU_EVOLUTIONS[id]?.name ?? fallback) : fallback;
}

export function trSynergyDesc(id: SynergyId, fallback: string): string {
  return currentLang === 'ru' ? (RU_EVOLUTIONS[id]?.description ?? fallback) : fallback;
}

export function trBranchName(
  synergyId: SynergyId,
  branchKey: BranchKey,
  fallback: string
): string {
  return currentLang === 'ru'
    ? (RU_EVOLUTIONS[synergyId]?.branches?.[branchKey]?.name ?? fallback)
    : fallback;
}

export function trBranchDesc(
  synergyId: SynergyId,
  branchKey: BranchKey,
  fallback: string
): string {
  return currentLang === 'ru'
    ? (RU_EVOLUTIONS[synergyId]?.branches?.[branchKey]?.description ?? fallback)
    : fallback;
}

export function trBossAttack(name: string): string {
  if (currentLang !== 'ru') return name;
  return RU_BOSS_ATTACKS[name] ?? name;
}

/**
 * Translate structured stat / passive labels (e.g. "+15% All Area, +10% All Damage",
 * "+18% Crit Chance, +0.4x Crit Mult", Endless Mastery descriptions, etc.) into Russian.
 */
export function trStatLabel(label: string): string {
  if (currentLang !== 'ru' || !label) return label;
  // Already contains Cyrillic -> leave as-is
  if (/[а-яА-ЯёЁ]/.test(label)) return label;

  let out = label;
  const replacements: [RegExp, string][] = [
    [/\bAll Cooldowns\b/gi, 'перезарядки'],
    [/\bAll Damage\b/gi, 'к урону'],
    [/\bAll Area\b/gi, 'к области'],
    [/\bToasty Damage\b/gi, 'к Пряному урону'],
    [/\bFrosty Damage\b/gi, 'к Морозному урону'],
    [/\bFizzy Damage\b/gi, 'к Шипучему урону'],
    [/\bFruity Damage\b/gi, 'к Фруктовому урону'],
    [/\bChewy Damage\b/gi, 'к Тягучему урону'],
    [/\bCrit Chance\b/gi, 'к шансу крита'],
    [/\bCrit Mult\b/gi, 'к крит. урону'],
    [/\bCrit Damage\b/gi, 'к крит. урону'],
    [/\bContact Resist\b/gi, 'к защите от контакта'],
    [/\bPickup Radius\b/gi, 'к радиусу подбора'],
    [/\bMove Speed\b/gi, 'к скорости'],
    [/\bXP Gain\b/gi, 'к опыту'],
    [/\bHP\/s Regen\b/gi, 'HP/с регена'],
    [/\bMax HP\b/gi, 'к макс. HP'],
    [/\bArmor\b/gi, 'к броне'],
    [/\bPierce to All\b/gi, 'к пробитию всего'],
    [/\bPierce\b/gi, 'к пробитию'],
    [/\bKnockback\b/gi, 'к отбрасыванию'],
    [/\bProjectiles?\b/gi, 'снаряд'],
    [/\bSugar\b/gi, 'Сахара'],
    [/\bpermanently \(diminishing\)\./gi, 'навсегда (с убыванием).'],
    [/\b\(diminishing\)\./gi, '(с убыванием).'],
    [/\band heal (\d+) HP\b/gi, 'и лечит $1 HP'],
    [/\bDamage\b/gi, 'к урону'],
    [/\bArea\b/gi, 'к области'],
    [/\bCooldowns?\b/gi, 'перезарядки'],
  ];

  for (const [re, rep] of replacements) {
    out = out.replace(re, rep);
  }
  return out;
}

/** Translate floating combat text emitted by simulation.ts into Russian. */
export function trFloatingText(text: string): string {
  if (currentLang !== 'ru' || !text) return text;
  if (text === 'PARTNER FALLEN! ENRAGED!') return 'НАПАРНИК ПАЛ! ЯРОСТЬ!';
  const sugarMatch = text.match(/^\+(\d+)\s+SUGAR$/i);
  if (sugarMatch) return `+${sugarMatch[1]} САХАРА`;
  const spoonMatch = text.match(/^GOLDEN SPOON x([\d.]+)$/i);
  if (spoonMatch) return `ЗОЛОТАЯ ЛОЖКА ×${spoonMatch[1]}`;
  return text;
}

/** Translate co-op network/room error codes & messages into Russian. */
export function trCoopError(code: string, message: string): string {
  if (currentLang !== 'ru') return message;
  switch (code) {
    case 'INVALID_ROOM_CODE':
      return 'Введите корректный 4-буквенный код комнаты.';
    case 'ROOM_NOT_FOUND':
      return 'Комната не найдена. Проверьте 4-буквенный код.';
    case 'ROOM_FULL':
      return 'Комната заполнена (макс. 4 игрока).';
    case 'MATCH_IN_PROGRESS':
      return 'Матч в этой комнате уже начался.';
    case 'CONNECTION_FAILED':
      return 'Не удалось подключиться к серверу. Проверьте соединение или URL.';
    case 'DISCONNECTED':
      return 'Соединение с сервером комнаты потеряно.';
    case 'VERSION_MISMATCH':
      return 'Вышло обновление игры — пожалуйста, перезагрузите страницу (Ctrl+F5).';
    case 'NOT_HOST':
      return 'Только хост может выполнить это действие.';
    case 'NOT_ALL_READY':
      return 'Все игроки должны нажать «Готов» перед началом матча.';
    default:
      if (/reconnect grace period expired/i.test(message)) {
        return 'Соединение потеряно — время на переподключение истекло.';
      }
      return message;
  }
}

let reverseNameMap: Map<string, string> | null = null;

function getReverseNameMap(): Map<string, string> {
  if (reverseNameMap) return reverseNameMap;
  const map = new Map<string, string>();
  map.set('Pastel Might', 'Пастельная мощь');
  map.set('Pastel Haste', 'Пастельная спешка');
  map.set('Pastel Vitality', 'Пастельная живучесть');
  for (const ab of Object.values(ABILITIES)) {
    const ru = RU_ABILITIES[ab.id]?.name;
    if (ru) map.set(ab.name, ru);
  }
  for (const syn of Object.values(SYNERGIES)) {
    const ru = RU_EVOLUTIONS[syn.id]?.name;
    if (ru) map.set(syn.name, ru);
  }
  for (const br of Object.values(EVOLUTION_BRANCHES)) {
    const ru = RU_EVOLUTIONS[br.synergyId]?.branches?.[br.branch]?.name;
    if (ru) map.set(br.name, ru);
  }
  for (const art of [...SHARED_ARTIFACTS, ASCENDED_RELIC]) {
    const ru = RU_ARTIFACTS[art.id]?.name;
    if (ru) map.set(art.name, ru);
  }
  reverseNameMap = map;
  return map;
}

/** Translate a GlobalPassive's English sourceName (ability, fusion, branch, artifact, or mastery) into Russian. */
export function trPassiveSourceName(sourceName: string): string {
  if (currentLang !== 'ru' || !sourceName) return sourceName;
  return getReverseNameMap().get(sourceName) ?? sourceName;
}

