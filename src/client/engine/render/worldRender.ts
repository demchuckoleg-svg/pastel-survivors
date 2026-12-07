/** Rendering shared by solo and co-op: ground, decals, player, particles, numbers, reticle, boss banner. */
import { PALETTE } from '@shared/data/palette';
import { tileHash } from '@shared/sim/math';
import type { PlayerState } from '@shared/sim/types';
import {
  drawPixelShadow,
  drawPixelSprite,
  drawRotatedPixelSprite,
  drawTintedPixelRing,
  getTintedSprite,
} from '../../art/sprites';
import { isRu } from '../../i18n';
import type { GameEngine } from '../game';
import {
  HERO_SIZE,
  HERO_SCALE,
  HERO_SHADOW_Y,
  TILE_PX,
  DECOR_KEYS,
} from '../gameConstants';

export function renderGround(
  g: GameEngine,
  ctx: CanvasRenderingContext2D,
  camX: number,
  camY: number,
  width: number,
  height: number
): void {
  const startTx = Math.floor((camX - width / 2) / TILE_PX) - 1;
  const endTx = Math.ceil((camX + width / 2) / TILE_PX) + 1;
  const startTy = Math.floor((camY - height / 2) / TILE_PX) - 1;
  const endTy = Math.ceil((camY + height / 2) / TILE_PX) + 1;

  for (let ty = startTy; ty <= endTy; ty++) {
    for (let tx = startTx; tx <= endTx; tx++) {
      const sx = Math.round(tx * TILE_PX - camX + width / 2);
      const sy = Math.round(ty * TILE_PX - camY + height / 2);
      ctx.drawImage(g.sprites.ground.tile, sx, sy, TILE_PX, TILE_PX);

      const h = tileHash(tx, ty);
      if (h < 18) {
        const decor = g.sprites.ground[DECOR_KEYS[h % DECOR_KEYS.length]];
        ctx.drawImage(decor, sx, sy, TILE_PX, TILE_PX);
      }
    }
  }
}

/**
 * Layer 1 (High tier): Renders lingering 16x16 pixel scorch & frosting decals on heavy impacts.
 */
export function renderGroundDecals(g: GameEngine, ctx: CanvasRenderingContext2D): void {
  if (g.groundDecals.length === 0) return;
  const vfx = g.sprites.vfx;
  const pad = 96;

  for (let i = 0; i < g.groundDecals.length; i++) {
    const d = g.groundDecals[i];
    const screen = g.worldToScreen(d.x, d.y);
    if (
      screen.x < -pad ||
      screen.x > g.viewportWidth + pad ||
      screen.y < -pad ||
      screen.y > g.viewportHeight + pad
    ) {
      continue;
    }
    const alpha = Math.min(0.68, (d.life / d.maxLife) * 0.9);
    const sprite =
      d.kind === 'scorch'
        ? vfx.decalScorch
        : getTintedSprite(vfx.decalFrosting, d.color);
    ctx.save();
    ctx.globalAlpha = alpha;
    drawRotatedPixelSprite(ctx, sprite, screen.x, screen.y, d.rotation, d.scale);
    ctx.restore();
  }
}

export function renderBossAlertBanner(g: GameEngine, ctx: CanvasRenderingContext2D, width: number): void {
  const alpha = Math.min(1, g.bossAlertTimer / 0.55);
  const bw = Math.min(340, width - 32);
  const bh = 54;
  const bx = Math.round(width / 2 - bw / 2);
  const by = 72;

  ctx.save();
  ctx.globalAlpha = alpha * 0.94;
  ctx.fillStyle = PALETTE.outline;
  ctx.fillRect(bx - 3, by - 3, bw + 6, bh + 6);
  ctx.fillStyle = PALETTE.cream;
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = g.bossAlertColor;
  ctx.fillRect(bx, by, bw, 6);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.outline;
  ctx.font = 'bold 16px ui-monospace, monospace';
  ctx.fillText(`${isRu() ? 'БОСС' : 'BOSS'}: ${g.bossAlertTitle}`, width / 2, by + 24);
  ctx.font = '11px ui-monospace, monospace';
  ctx.fillStyle = PALETTE.slateDark;
  ctx.fillText(g.bossAlertSubtitle, width / 2, by + 42);
  ctx.restore();
}

export function renderPlayer(g: GameEngine, ctx: CanvasRenderingContext2D, p: PlayerState): void {
  const screen = g.worldToScreen(p.x, p.y);
  const isAttacking = (g.heroAttackTimers.get(p.id) ?? 0) > 0;
  const walkStep = Math.floor(p.walkTime * 8) % 2;
  const heroFrame = isAttacking ? 3 : p.isMoving ? (walkStep === 0 ? 1 : 2) : 0;
  const bobOffset = p.isMoving && walkStep === 1 ? -1 : 0;
  const nowSec = g.sim.getElapsedRunSec();
  const allowFlash = g.graphicsQuality !== 'low';

  if (p.retributionBuffTimer > 0) {
    drawTintedPixelRing(ctx, g.sprites.vfx.novaRing, screen.x, screen.y, 26, PALETTE.coral, 0.42);
  }

  // Pixel-art ground shadow
  drawPixelShadow(ctx, 'medium', screen.x, screen.y + HERO_SHADOW_Y, 2.2 * HERO_SIZE, 0.85);

  ctx.save();
  if (p.invulnTimer > 0) {
    const flickerFreq = p.invulnTimer < 0.6 ? 34 : 20;
    ctx.globalAlpha = 0.6 + 0.35 * Math.sin(nowSec * flickerFreq);
  }
  drawPixelSprite(
    ctx,
    g.sprites.heroes[p.heroId][heroFrame],
    screen.x,
    screen.y + bobOffset,
    HERO_SCALE,
    p.facingLeft,
    allowFlash && p.hitFlashTimer > 0
  );
  ctx.restore();

  if (p.invulnTimer > 0) {
    renderPlayerInvulnShield(g, ctx, screen.x, screen.y, nowSec, p.invulnTimer);
  }
}

/**
 * Renders a soft pastel pixel-art shield bubble & rotating shimmer ring around an
 * invulnerable player (e.g., 2.0s post-level-up or revive grace period).
 */
/** Boss Frosting Shield (50% HP damage-reduction phase): frosted bubble + spinning dashed ring. Solo & co-op. */
export function renderBossFrostingShield(
  g: GameEngine,
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  bossRadius: number,
  timeSec: number
): void {
  const vfx = g.sprites.vfx;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 6);
  const radius = bossRadius + 18 + pulse * 3;
  drawTintedPixelRing(ctx, vfx.zoneFill, sx, sy, radius, PALETTE.babyBlueLight, 0.22 + pulse * 0.1);
  ctx.save();
  ctx.globalAlpha = 0.55 + pulse * 0.2;
  drawPixelSprite(ctx, vfx.shieldBubble, sx, sy, (radius * 2) / 16);
  ctx.restore();
  drawTintedPixelRing(ctx, vfx.zoneRingDashed, sx, sy, radius + 4, PALETTE.babyBlue, 0.85, timeSec * 2.4);
}

export function renderPlayerInvulnShield(
  g: GameEngine,
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  timeSec: number,
  remainingSec?: number
): void {
  const vfx = g.sprites.vfx;
  const expiringSoon = remainingSec !== undefined && remainingSec < 0.6;
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * (expiringSoon ? 24 : 10));
  const fade = remainingSec !== undefined ? Math.min(1, remainingSec / 0.25) : 1;
  const radius = 26 * HERO_SIZE + pulse * 2.5;

  drawTintedPixelRing(ctx, vfx.zoneFill, sx, sy, radius, PALETTE.babyBlueLight, (0.14 + pulse * 0.1) * fade);

  ctx.save();
  ctx.globalAlpha = (0.72 + pulse * 0.22) * fade;
  drawPixelSprite(ctx, vfx.shieldBubble, sx, sy, (radius * 2) / 16);
  ctx.restore();

  drawTintedPixelRing(
    ctx,
    vfx.zoneRingDashed,
    sx,
    sy,
    radius + 3,
    PALETTE.butter,
    (0.78 + pulse * 0.2) * fade,
    timeSec * 4.2
  );
}

export function renderParticles(g: GameEngine, ctx: CanvasRenderingContext2D): void {
  const vfx = g.sprites.vfx;

  for (let i = 0; i < g.particles.length; i++) {
    const pt = g.particles[i];
    const screen = g.worldToScreen(pt.x, pt.y);
    const alpha = Math.max(0, pt.life / pt.maxLife);
    const progress = 1 - alpha;

    if (pt.shape === 'ring') {
      drawTintedPixelRing(ctx, vfx.particleRing, screen.x, screen.y, pt.size, pt.color, alpha * 0.9);
    } else if (pt.shape === 'puff') {
      const frame = progress > 0.55 ? 1 : 0;
      const scale = Math.max(1, (pt.size / 16) * (0.85 + progress * 0.65));
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      drawPixelSprite(ctx, getTintedSprite(vfx.particlePuff[frame], pt.color), screen.x, screen.y, scale);
      ctx.restore();
    } else if (pt.shape === 'trail') {
      const frame = g.graphicsQuality === 'high' && progress > 0.45 ? 1 : 0;
      const scale = Math.max(0.6, (pt.size / 16) * (0.5 + alpha * 0.6));
      ctx.save();
      ctx.globalAlpha = alpha * 0.72;
      drawPixelSprite(ctx, getTintedSprite(vfx.particleTrail[frame], pt.color), screen.x, screen.y, scale);
      ctx.restore();
    } else if (pt.shape === 'spark') {
      const scale = Math.max(0.5, (pt.size / 10) * (0.45 + 0.55 * alpha));
      ctx.save();
      ctx.globalAlpha = alpha;
      drawPixelSprite(ctx, getTintedSprite(vfx.particleSpark, pt.color), screen.x, screen.y, scale);
      ctx.restore();
    } else if (pt.shape === 'debris' || pt.shape === 'circle') {
      const scale = Math.max(0.45, (pt.size / 10) * (0.5 + 0.5 * alpha));
      ctx.save();
      ctx.globalAlpha = alpha;
      drawPixelSprite(ctx, getTintedSprite(vfx.particleDebris, pt.color), screen.x, screen.y, scale);
      ctx.restore();
    } else {
      // Crisp 16x16 pixel debris/square fallback
      const scale = Math.max(0.45, (pt.size / 10) * (0.45 + 0.55 * alpha));
      ctx.save();
      ctx.globalAlpha = alpha;
      drawPixelSprite(ctx, getTintedSprite(vfx.particleDebris, pt.color), screen.x, screen.y, scale);
      ctx.restore();
    }
  }

  // Zipping Mochi Brawler Berry Heal Orbs
  for (let i = 0; i < g.visualVampOrbs.length; i++) {
    const orb = g.visualVampOrbs[i];
    const screen = g.worldToScreen(orb.x, orb.y);
    const pulse = 1.25 + Math.sin(orb.age * 28) * 0.15;
    drawPixelSprite(ctx, vfx.vampOrb, screen.x, screen.y, pulse);
  }
}

export function renderFloatingNumbers(g: GameEngine, ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < g.floatingNumbers.length; i++) {
    const fn = g.floatingNumbers[i];
    const screen = g.worldToScreen(fn.x, fn.y);
    const ratio = Math.max(0, fn.life / fn.maxLife);
    const alpha = Math.min(1, ratio * 1.6);
    const size = fn.isCrit ? 16 : 13;

    ctx.globalAlpha = alpha;
    ctx.font = `bold ${size}px ui-monospace, monospace`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = PALETTE.outline;
    ctx.strokeText(fn.text, Math.round(screen.x), Math.round(screen.y));
    ctx.fillStyle = fn.color;
    ctx.fillText(fn.text, Math.round(screen.x), Math.round(screen.y));
  }

  ctx.restore();
}

export function renderMouseReticle(g: GameEngine, ctx: CanvasRenderingContext2D): void {
  const { x, y } = g.input.getMouseScreen();
  drawPixelSprite(ctx, g.sprites.vfx.reticle, x, y, 1.5);
}
