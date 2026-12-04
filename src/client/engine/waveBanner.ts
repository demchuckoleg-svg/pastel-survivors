/** Themed wave telegraph (solo & co-op): a short banner when a wave starts plus a soft screen-edge tint while it lasts. */
import { WAVE_THEMES, type WaveThemeId } from '@shared/data/waves';
import { PALETTE } from '@shared/data/palette';
import { t } from '../i18n';
import type { GameEngine } from './game';

export interface WaveBannerState {
  theme: WaveThemeId;
  alertTimer: number;
  /** 0..1 eased edge-tint strength, follows whether a themed wave is active. */
  tint: number;
  tintColor: string;
}

const ALERT_SEC = 2.8;
const TINT_FADE_PER_SEC = 1.5;

export function createWaveBannerState(): WaveBannerState {
  return { theme: 'mixed', alertTimer: 0, tint: 0, tintColor: '#ffffff' };
}

function waveTitle(theme: WaveThemeId): { title: string; subtitle: string } {
  switch (theme) {
    case 'elite':
      return {
        title: t('wave.eliteTitle', 'PORCELAIN PARADE'),
        subtitle: t('wave.eliteSub', 'Fewer foes, all heavy golems'),
      };
    case 'swarm':
      return {
        title: t('wave.swarmTitle', 'SUGAR RUSH'),
        subtitle: t('wave.swarmSub', 'A flood of fast jellybeans'),
      };
    case 'ranged':
      return {
        title: t('wave.rangedTitle', 'WISTERIA VOLLEY'),
        subtitle: t('wave.rangedSub', 'Ranged wisps incoming, keep moving'),
      };
    case 'stampede':
      return {
        title: t('wave.stampedeTitle', 'GUMDROP STAMPEDE'),
        subtitle: t('wave.stampedeSub', 'Charging lanes, step aside'),
      };
    case 'shower':
      return {
        title: t('wave.showerTitle', 'SPRINKLE SHOWER'),
        subtitle: t('wave.showerSub', 'Meteors fall where you stand'),
      };
    case 'siege':
      return {
        title: t('wave.siegeTitle', 'PORCELAIN SIEGE'),
        subtitle: t('wave.siegeSub', 'Golem rings close in, break out'),
      };
    default:
      return { title: '', subtitle: '' };
  }
}

/** Feeds the current wave theme (sim in solo, snapshot in co-op) and advances timers. */
export function updateWaveBanner(g: GameEngine, theme: WaveThemeId, dt: number): void {
  const s = g.waveBanner;
  if (theme !== s.theme) {
    s.theme = theme;
    if (theme !== 'mixed') {
      s.alertTimer = ALERT_SEC;
      s.tintColor = WAVE_THEMES[theme].color;
      g.audio.playSynergy();
    }
  }
  if (s.alertTimer > 0) s.alertTimer = Math.max(0, s.alertTimer - dt);
  const target = theme === 'mixed' ? 0 : 1;
  const step = TINT_FADE_PER_SEC * dt;
  s.tint = s.tint < target ? Math.min(target, s.tint + step) : Math.max(target, s.tint - step);
}

/** HUD layer: edge tint while a themed wave runs, plus the start banner (hidden under a boss banner). */
export function renderWaveOverlay(
  g: GameEngine,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  const s = g.waveBanner;
  if (s.tint > 0) {
    const edge = Math.min(width, height) * 0.18;
    ctx.save();
    ctx.globalAlpha = 0.22 * s.tint;
    const sides: Array<[number, number, number, number, number, number, number, number]> = [
      [0, 0, 0, edge, 0, 0, width, edge],
      [0, height, 0, height - edge, 0, height - edge, width, edge],
      [0, 0, edge, 0, 0, 0, edge, height],
      [width, 0, width - edge, 0, width - edge, 0, edge, height],
    ];
    for (const [x0, y0, x1, y1, rx, ry, rw, rh] of sides) {
      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, s.tintColor);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(rx, ry, rw, rh);
    }
    ctx.restore();
  }

  if (s.alertTimer <= 0 || s.theme === 'mixed' || g.bossAlertTimer > 0) return;
  const { title, subtitle } = waveTitle(s.theme);
  const alpha = Math.min(1, s.alertTimer / 0.5, (ALERT_SEC - s.alertTimer) / 0.2);
  const bw = Math.min(320, width - 32);
  const bh = 50;
  const bx = Math.round(width / 2 - bw / 2);
  const by = 72;

  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha) * 0.94;
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(bx - 3, by - 3, bw + 6, bh + 6);
  ctx.fillStyle = PALETTE.cream;
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = s.tintColor;
  ctx.fillRect(bx, by, bw, 6);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.outline;
  ctx.font = 'bold 15px ui-monospace, monospace';
  ctx.fillText(title, width / 2, by + 22);
  ctx.font = '11px ui-monospace, monospace';
  ctx.fillStyle = PALETTE.slateDark;
  ctx.fillText(subtitle, width / 2, by + 39);
  ctx.restore();
}
