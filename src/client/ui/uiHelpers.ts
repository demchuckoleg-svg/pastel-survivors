/** Constants and small helpers shared by uiManager.ts and the modules split out of it. */
import type { HeroId } from '@shared/data/types';
import { type GraphicsQuality } from '../engine/storage';
import { isRu, trHeroRole } from '../i18n';

export function formatTime(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatPercent(value: number, signed = false): string {
  const pct = Math.round(value * 100);
  if (signed && pct > 0) return `+${pct}%`;
  return `${pct}%`;
}

/** Concise class role badges shown on character select tiles & hero detail. */
export const HERO_ROLE_BADGES: Record<HeroId, { text: string; cls: string }> = {
  knight: { text: 'TANK', cls: 'tank' },
  mage: { text: 'CC / AOE', cls: 'cc' },
  ranger: { text: 'BURST', cls: 'burst' },
  alchemist: { text: 'SUPPORT', cls: 'support' },
  mochi_brawler: { text: 'VAMP', cls: 'vamp' },
};

export function heroRoleBadgeHtml(heroId: HeroId): string {
  const role = HERO_ROLE_BADGES[heroId];
  return `<span class="hero-role-badge role-${role.cls}">${trHeroRole(role.text)}</span>`;
}

export function formatGraphicsLabel(quality: GraphicsQuality): string {
  if (isRu()) {
    return quality === 'low' ? 'НИЗК.' : quality === 'high' ? 'ВЫСОК.' : 'СРЕДН.';
  }
  return quality === 'low' ? 'LOW' : quality === 'high' ? 'HIGH' : 'MEDIUM';
}

export function graphicsBtnClass(quality: GraphicsQuality): string {
  return quality === 'low' ? 'px-btn-coral' : quality === 'high' ? 'px-btn-mint' : 'px-btn-lavender';
}
