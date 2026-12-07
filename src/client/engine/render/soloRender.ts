/** Solo frame rendering (local simulation state). */
import { renderWaveOverlay } from '../waveBanner';
import { BOSSES } from '@shared/data/enemies';
import { PALETTE } from '@shared/data/palette';
import {
  drawPixelShadow,
  drawPixelSprite,
  drawRotatedPixelSprite,
  drawTintedPixelRing,
  getEnemyVariantSprite,
  getTintedSprite,
} from '../../art/sprites';
import { isRu } from '../../i18n';
import type { GameEngine } from '../game';
import { PIXEL_SCALE } from '../gameConstants';
import {
  renderGround,
  renderGroundDecals,
  renderBossAlertBanner,
  renderBossFrostingShield,
  renderPlayer,
  renderParticles,
  renderFloatingNumbers,
  renderMouseReticle,
} from './worldRender';

export function renderSolo(g: GameEngine): void {
  const ctx = g.ctx;
  const width = g.viewportWidth;
  const height = g.viewportHeight;
  const camX = g.camera.x + g.camera.shakeOffsetX;
  const camY = g.camera.y + g.camera.shakeOffsetY;
  const toScreen = (wx: number, wy: number) => g.worldToScreen(wx, wy);

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = PALETTE.groundBase;
  ctx.fillRect(0, 0, width, height);

  // Layer 1: Ground / arena floor, High-tier scorch/frosting decals & XP crystals / pickups
  renderGround(g, ctx, camX, camY, width, height);

  const state = g.sim.getState();
  if (state === 'menu') {
    return;
  }
  renderGroundDecals(g, ctx);
  renderPickups(g, ctx);

  // Layer 2: Player ground zones / auras (Healing Mist, pools, novas, trails, strike ground marks)
  g.abilityRenderer.graphicsQuality = g.graphicsQuality;
  for (const runner of g.sim.abilityRunners.values()) {
    g.abilityRenderer.renderPlayerGroundZones(
      runner.getRenderState(),
      ctx,
      toScreen,
      g.sprites
    );
  }

  // Layer 3: All player projectiles, beams, and player hit particles
  for (const p of g.sim.players.values()) {
    const runner = g.sim.abilityRunners.get(p.id);
    if (!runner) continue;
    g.abilityRenderer.renderPlayerProjectilesAndBeams(
      runner.getRenderState(),
      ctx,
      p.x,
      p.y,
      toScreen,
      g.sprites
    );
  }
  renderParticles(g, ctx);

  // Layer 4: Regular enemies, companion turrets/totems, players, and orbitals
  renderEnemies(g, ctx, 'regular');
  for (const runner of g.sim.abilityRunners.values()) {
    g.abilityRenderer.renderCompanions(runner.getRenderState(), ctx, toScreen, g.sprites);
  }
  for (const p of g.sim.players.values()) {
    if (p.alive) {
      renderPlayer(g, ctx, p);
    }
  }
  for (const p of g.sim.players.values()) {
    const runner = g.sim.abilityRunners.get(p.id);
    if (!runner) continue;
    g.abilityRenderer.renderOrbitals(
      runner.getRenderState(),
      ctx,
      p.x,
      p.y,
      toScreen,
      g.sprites
    );
  }

  // Layer 5: Bosses, boss warning telegraphs/AoE rings, boss beams, and ALL enemy/boss projectiles
  g.bossRenderer.renderGroundTelegraphs(
    ctx,
    g.sim.enemies,
    (id) => g.sim.bossAI.getRuntime(id),
    toScreen
  );
  renderEnemies(g, ctx, 'boss');
  g.bossRenderer.renderForegroundEffects(
    ctx,
    g.sim.enemies,
    (id) => g.sim.bossAI.getRuntime(id),
    toScreen
  );
  renderWaveHazards(g, ctx);
  renderEnemyProjectiles(g, ctx);

  // Layer 6: Health bars, floating damage numbers, and HUD overlays
  renderSoloHealthBars(g, ctx);
  for (const runner of g.sim.abilityRunners.values()) {
    g.abilityRenderer.renderCompanionBars(runner.getRenderState(), ctx, toScreen);
  }
  renderFloatingNumbers(g, ctx);
  renderOffscreenIndicators(g, ctx, width, height);
  renderWaveOverlay(g, ctx, width, height);
  if (g.bossAlertTimer > 0) {
    renderBossAlertBanner(g, ctx, width);
  }

  if (
    state === 'playing' &&
    g.input.getAimMode() === 'mouse' &&
    g.input.hasMousePosition()
  ) {
    renderMouseReticle(g, ctx);
  }

  if (state === 'playing') {
    g.input.renderJoystick(ctx);
  }
}

export function renderPickups(g: GameEngine, ctx: CanvasRenderingContext2D): void {
  const pad = 44;
  const pickups = g.sim.pickups;
  const vfx = g.sprites.vfx;

  for (let i = 0; i < pickups.length; i++) {
    const item = pickups[i];
    const screen = g.worldToScreen(item.x, item.y);
    if (
      screen.x < -pad ||
      screen.x > g.viewportWidth + pad ||
      screen.y < -pad ||
      screen.y > g.viewportHeight + pad
    ) {
      continue;
    }

    const bob = Math.sin(item.age * 5.2 + i) * 2.5;
    const scale =
      item.kind === 'chest'
        ? 2.6
        : item.kind === 'xp_cluster'
        ? 2.6
        : item.kind === 'xp_large'
        ? 2.0
        : 1.75;

    if (
      item.kind === 'chest' ||
      item.kind === 'heart' ||
      item.kind === 'magnet' ||
      item.kind === 'xp_cluster'
    ) {
      const pulse = 0.5 + 0.5 * Math.sin(item.age * 6.0);
      const glowColor =
        item.kind === 'chest'
          ? PALETTE.butter
          : item.kind === 'heart' || item.kind === 'xp_cluster'
          ? PALETTE.rose
          : PALETTE.periwinkle;
      const glowR = item.kind === 'chest' ? 24 + pulse * 6 : 14 + pulse * 3;
      drawTintedPixelRing(
        ctx,
        vfx.pickupGlow,
        screen.x,
        screen.y + 2,
        glowR,
        glowColor,
        item.kind === 'chest' ? 0.36 + pulse * 0.18 : 0.28 + pulse * 0.14,
        item.age * 1.4
      );
      if (item.kind === 'chest') {
        drawTintedPixelRing(ctx, vfx.zoneRingSolid, screen.x, screen.y + 2, glowR + 2, PALETTE.cream, 0.78);
      }
    }

    drawPixelShadow(
      ctx,
      item.kind === 'chest' ? 'medium' : 'small',
      screen.x,
      screen.y + 10,
      item.kind === 'chest' ? 2.2 : 1.4,
      0.7
    );

    drawPixelSprite(
      ctx,
      g.sprites.pickups[item.kind],
      screen.x,
      screen.y + bob,
      scale,
      false,
      false
    );
  }
}

export function renderEnemies(
  g: GameEngine,
  ctx: CanvasRenderingContext2D,
  filter: 'regular' | 'boss'
): void {
  const pad = 120;
  const enemies = g.sim.enemies;
  const elapsedRunSec = g.sim.getElapsedRunSec();
  const vfx = g.sprites.vfx;
  const allowFlash = g.graphicsQuality !== 'low';

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e.alive) continue;
    if (filter === 'regular' && e.isBoss) continue;
    if (filter === 'boss' && !e.isBoss) continue;

    const screen = g.worldToScreen(e.x, e.y);
    if (
      screen.x < -pad ||
      screen.x > g.viewportWidth + pad ||
      screen.y < -pad ||
      screen.y > g.viewportHeight + pad
    ) {
      continue;
    }

    const walkFrame = (Math.floor(e.walkTime * 6) % 2) as 0 | 1;
    const bob = walkFrame === 1 ? -1.5 : 0;
    const scale = e.isBoss
      ? 3
      : e.archetypeId === 'jellybean'
      ? 1.9
      : e.archetypeId === 'minislime'
      ? 2.2
      : PIXEL_SCALE;

    const bossRt = e.isBoss ? g.sim.bossAI.getRuntime(e.id) : undefined;
    const bossAttacking =
      e.isBoss && bossRt !== undefined && (bossRt.state === 'telegraph' || bossRt.state === 'execute');
    const sprite =
      e.isBoss && e.bossId
        ? g.sprites.bosses[e.bossId][bossAttacking ? 2 : walkFrame]
        : getEnemyVariantSprite(g.sprites, e.archetypeId, e.id, walkFrame);

    const bossVis = e.isBoss ? g.sim.bossAI.getVisualState(e.id) : null;
    const jumpHeight = bossVis ? bossVis.jumpHeight : 0;
    const shadowScale = Math.max(0.45, 1 - jumpHeight / 220);

    // Pixel-art ground shadow
    drawPixelShadow(
      ctx,
      e.isBoss ? 'boss' : e.archetypeId === 'minislime' || e.archetypeId === 'jellybean' ? 'small' : 'medium',
      screen.x,
      screen.y + e.radius + 4,
      (e.radius * 0.13) * shadowScale,
      0.75 * shadowScale
    );

    if (bossVis && bossVis.enraged) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsedRunSec * 8);
      drawTintedPixelRing(
        ctx,
        vfx.novaRing,
        screen.x,
        screen.y - jumpHeight,
        e.radius + 10 + pulse * 4,
        bossVis.accentColor,
        0.32 + pulse * 0.18,
        elapsedRunSec * 1.6
      );
    }

    if (bossVis && bossVis.shielded) {
      renderBossFrostingShield(g, ctx, screen.x, screen.y - jumpHeight, e.radius, elapsedRunSec);
    }

    if (!e.isBoss && e.aiState === 'windup') {
      drawTintedPixelRing(
        ctx,
        vfx.statusWindup,
        screen.x,
        screen.y,
        e.radius + 5,
        e.archetypeId === 'wisp' ? PALETTE.lavenderLight : PALETTE.peachLight,
        0.75
      );
    }

    const flash = allowFlash && e.hitFlashTimer > 0;
    if (bossVis && (bossVis.scaleX !== 1 || bossVis.scaleY !== 1)) {
      ctx.save();
      ctx.translate(Math.round(screen.x), Math.round(screen.y + bob - jumpHeight));
      ctx.scale(bossVis.scaleX, bossVis.scaleY);
      drawPixelSprite(ctx, sprite, 0, 0, scale, e.facingLeft, flash);
      ctx.restore();
    } else {
      drawPixelSprite(
        ctx,
        sprite,
        screen.x,
        screen.y + bob - jumpHeight,
        scale,
        e.facingLeft,
        flash
      );
    }

    if (e.isElite && !e.isBoss) {
      drawTintedPixelRing(ctx, vfx.statusElite, screen.x, screen.y, e.radius + 4, PALETTE.butter, 0.72);
    }

    if (e.freezeTimer > 0) {
      ctx.save();
      ctx.globalAlpha = 0.82;
      drawPixelSprite(ctx, vfx.statusFrost, screen.x, screen.y, Math.max(1.75, (e.radius * 2) / 14));
      ctx.restore();
    } else if (e.chilled || e.slowTimer > 0) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      drawPixelSprite(ctx, vfx.statusFrost, screen.x, screen.y, Math.max(1.6, (e.radius * 2) / 14));
      ctx.restore();
    } else if (e.stunTimer > 0) {
      drawPixelSprite(ctx, vfx.statusStun, screen.x, screen.y - e.radius - 6, 1.4);
    }

    if (e.tauntTimer > 0 && !e.isBoss) {
      drawPixelSprite(ctx, vfx.statusTaunt, screen.x, screen.y - e.radius - 10, 1.25);
    }
  }
}

/**
 * Layer 6: Renders Solo Offline enemy, boss, and player health bars strictly on top of combat.
 */
export function renderSoloHealthBars(g: GameEngine, ctx: CanvasRenderingContext2D): void {
  const pad = 120;
  const enemies = g.sim.enemies;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e.alive) continue;
    const screen = g.worldToScreen(e.x, e.y);
    if (
      screen.x < -pad ||
      screen.x > g.viewportWidth + pad ||
      screen.y < -pad ||
      screen.y > g.viewportHeight + pad
    ) {
      continue;
    }

    if (e.isBoss && e.bossId) {
      const bossDef = BOSSES[e.bossId];
      const bw = 78;
      const bh = 7;
      const bx = Math.round(screen.x - bw / 2);
      const by = Math.round(screen.y + e.radius + 12);
      const ratio = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));

      ctx.fillStyle = PALETTE.outline;
      ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
      ctx.fillStyle = PALETTE.creamDark;
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = bossDef.accentColor;
      ctx.fillRect(bx, by, Math.round(bw * ratio), bh);
    } else if (!e.isBoss && e.hp < e.maxHp) {
      const bw = 26;
      const bh = 4;
      const bx = Math.round(screen.x - bw / 2);
      const by = Math.round(screen.y - e.radius - 12);
      const ratio = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));
      ctx.fillStyle = PALETTE.outline;
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = PALETTE.creamDark;
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = PALETTE.coral;
      ctx.fillRect(bx, by, Math.round(bw * ratio), bh);
    }
  }

  for (const p of g.sim.players.values()) {
    if (!p.alive) continue;
    const screen = g.worldToScreen(p.x, p.y);
    const barW = 40;
    const barH = 6;
    const bx = Math.round(screen.x - barW / 2);
    const by = Math.round(screen.y + 30);
    const hpRatio = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));

    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = PALETTE.creamDark;
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = hpRatio > 0.35 ? PALETTE.mintDark : PALETTE.coral;
    ctx.fillRect(bx, by, Math.round(barW * hpRatio), barH);
  }
}

/** Sprinkle Shower meteor marks (same look as co-op `meteor_mark` hazards in coopVfx). */
function renderWaveHazards(g: GameEngine, ctx: CanvasRenderingContext2D): void {
  const vfx = g.sprites.vfx;
  const hazards = g.sim.getWaveHazards();
  for (let i = 0; i < hazards.length; i++) {
    const h = hazards[i];
    const s = g.worldToScreen(h.x, h.y);
    const prog = Math.min(1, h.age / Math.max(0.01, h.fuse));
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, h.radius, PALETTE.coral, 0.2 + prog * 0.22);
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, Math.max(4, h.radius * prog), PALETTE.peach, 0.32 + prog * 0.28);
    drawTintedPixelRing(ctx, vfx.zoneRingDashed, s.x, s.y, h.radius, PALETTE.outline, 0.88);
  }
}

export function renderEnemyProjectiles(g: GameEngine, ctx: CanvasRenderingContext2D): void {
  const pad = 28;
  const projectiles = g.sim.enemyProjectiles;
  const vfx = g.sprites.vfx;

  for (let i = 0; i < projectiles.length; i++) {
    const proj = projectiles[i];
    const screen = g.worldToScreen(proj.x, proj.y);
    if (
      screen.x < -pad ||
      screen.x > g.viewportWidth + pad ||
      screen.y < -pad ||
      screen.y > g.viewportHeight + pad
    ) {
      continue;
    }

    drawTintedPixelRing(ctx, vfx.zoneFill, screen.x, screen.y, proj.radius + 4, proj.color, 0.42);

    const scale = Math.max(1.6, (proj.radius / 7) * 1.9);
    drawPixelSprite(
      ctx,
      g.sprites.projectiles.enemy_orb,
      screen.x,
      screen.y,
      scale,
      false,
      false
    );
  }
}

export function renderOffscreenIndicators(
  g: GameEngine,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  const margin = 28;
  const vfx = g.sprites.vfx;

  const drawPointer = (wx: number, wy: number, color: string, label: string): void => {
    const screen = g.worldToScreen(wx, wy);
    if (
      screen.x >= margin &&
      screen.x <= width - margin &&
      screen.y >= margin &&
      screen.y <= height - margin
    ) {
      return;
    }

    const cx = width * 0.5;
    const cy = height * 0.5;
    const angle = Math.atan2(screen.y - cy, screen.x - cx);
    const halfW = cx - margin;
    const halfH = cy - margin;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const tX = Math.abs(cos) > 0.001 ? halfW / Math.abs(cos) : Number.POSITIVE_INFINITY;
    const tY = Math.abs(sin) > 0.001 ? halfH / Math.abs(sin) : Number.POSITIVE_INFINITY;
    const t = Math.min(tX, tY);
    const px = cx + cos * t;
    const py = cy + sin * t;

    drawRotatedPixelSprite(ctx, getTintedSprite(vfx.pointerArrow, color), px, py, angle, 1.5);

    ctx.save();
    ctx.font = 'bold 10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = PALETTE.outline;
    ctx.lineWidth = 3;
    ctx.strokeText(label, Math.round(px), Math.round(py - 16));
    ctx.fillStyle = PALETTE.cream;
    ctx.fillText(label, Math.round(px), Math.round(py - 16));
    ctx.restore();
  };

  const ru = isRu();
  const enemies = g.sim.enemies;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.alive && e.isBoss && e.bossId) {
      drawPointer(e.x, e.y, BOSSES[e.bossId].accentColor, ru ? 'БОСС' : 'BOSS');
    }
  }

  const pickups = g.sim.pickups;
  for (let i = 0; i < pickups.length; i++) {
    const item = pickups[i];
    if (item.kind === 'chest') {
      drawPointer(item.x, item.y, PALETTE.butter, ru ? 'СУНДУК' : 'CHEST');
    }
  }
}
