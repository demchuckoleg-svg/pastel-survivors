import type { AbilityId, FlavorTag, HeroId, SynergyId } from '@shared/data/types';
import { RU_UI } from './ruUi';
import { RU_ARTIFACTS, RU_BOSSES, RU_FLAVORS, RU_HEROES } from './ruData';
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
