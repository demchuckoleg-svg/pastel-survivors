/** Co-op frame rendering (interpolated world from the server). */
import { renderWaveOverlay } from '../waveBanner';
import { CLASSES } from '@shared/data/classes';
import { BOSSES, ENEMIES } from '@shared/data/enemies';
import { PALETTE } from '@shared/data/palette';
import type { BossId, EnemySpriteId } from '@shared/data/types';
import { WireEnemyFlag, WirePlayerFlag, type WireBossState } from '@shared/protocol';
import { REVIVE_CIRCLE_RADIUS } from '@shared/sim/simulation';
import {
  drawPixelShadow,
  drawPixelSprite,
  drawRotatedPixelSprite,
  drawTintedPixelRing,
  getEnemyVariantSprite,
  getTintedSprite,
} from '../../art/sprites';
import { isRu } from '../../i18n';
import { type InterpolatedPlayer, type InterpolatedWorldState } from '../../netClient';
import type { GameEngine } from '../game';
import {
  PIXEL_SCALE,
  HERO_SIZE,
  HERO_SCALE,
  HERO_SHADOW_Y,
  HERO_RING_Y,
  isBossWireType,
} from '../gameConstants';
import {
  renderGround,
  renderGroundDecals,
  renderBossAlertBanner,
  renderBossFrostingShield,
  renderPlayerInvulnShield,
  renderParticles,
  renderFloatingNumbers,
  renderMouseReticle,
} from './worldRender';

export function renderCoop(g: GameEngine): void {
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

  if (g.coopState === 'menu' || !g.coopWorld) {
    return;
  }
  renderGroundDecals(g, ctx);

  const world = g.coopWorld;
  const selfSlotId = world.selfSlotId;

  // Prepare single-boss shim for BossRenderer
  g.coopBossShimList.length = 0;
  if (world.boss) {
    const bossEnemy = world.enemies.find((e) => e.id === world.boss!.enemyId);
    if (bossEnemy) {
      const def = BOSSES[world.boss.bossId];
      g.coopBossShimList.push({
        id: bossEnemy.id,
        archetypeId: 'slime',
        bossId: world.boss.bossId,
        isBoss: true,
        isElite: false,
        x: bossEnemy.x,
        y: bossEnemy.y,
        vx: 0,
        vy: 0,
        kbVx: 0,
        kbVy: 0,
        radius: def.radius,
        hp: world.boss.hpPct,
        maxHp: 100,
        speed: def.speed,
        damage: def.contactDamage,
        xpValue: 0,
        knockbackResist: 1,
        facingLeft: (bossEnemy.flags & WireEnemyFlag.FACING_LEFT) !== 0,
        walkTime: bossEnemy.walkTime,
        hitFlashTimer: bossEnemy.hitFlashTimer,
        slowTimer: 0,
        slowFactor: 1,
        chilled: (bossEnemy.flags & WireEnemyFlag.CHILLED) !== 0,
        freezeTimer: 0,
        stunTimer: 0,
        burnTimer: 0,
        burnDps: 0,
        burnTickTimer: 0,
        burnColor: PALETTE.coral,
        armorShredTimer: 0,
        armorShredBonus: 0,
        tauntTimer: 0,
        tauntTargetId: null,
        tauntTargetX: null,
        tauntTargetY: null,
        stateFlags: 0,
        rangedCooldown: 0,
        alive: true,
      });
    }
  }

  renderCoopPickups(g, ctx, world);

  // Layer 2: Player ground zones / auras (Healing Mist, pools, novas, trails, strike ground marks)
  g.coopVfx.graphicsQuality = g.graphicsQuality;
  g.coopVfx.renderPlayerGroundZones(ctx, selfSlotId, toScreen);

  // Layer 3: All player projectiles, beams, and player hit particles
  g.coopVfx.renderPlayerProjectilesAndBeams(
    ctx,
    selfSlotId,
    world.players,
    toScreen,
    g.sprites
  );
  renderParticles(g, ctx);

  // Layer 4: Regular enemies, companion turrets/totems, players, and orbitals
  renderCoopEnemies(g, ctx, world, 'regular');
  g.coopVfx.renderCompanions(ctx, selfSlotId, toScreen);
  renderCoopPlayers(g, ctx, world);
  g.coopVfx.renderOrbitals(ctx, selfSlotId, world.players, toScreen, g.sprites);

  // Layer 5: Bosses, boss warning telegraphs/AoE rings/hazards, and ALL enemy/boss projectiles
  g.coopVfx.renderBossHazards(ctx, toScreen);
  if (g.coopBossShimList.length > 0) {
    g.bossRenderer.renderGroundTelegraphs(
      ctx,
      g.coopBossShimList,
      (id) => g.coopVfx.getBossRuntime(id),
      toScreen
    );
  }
  renderCoopEnemies(g, ctx, world, 'boss');
  if (g.coopBossShimList.length > 0) {
    g.bossRenderer.renderForegroundEffects(
      ctx,
      g.coopBossShimList,
      (id) => g.coopVfx.getBossRuntime(id),
      toScreen
    );
  }
  g.coopVfx.renderEnemyProjectiles(ctx, toScreen, g.sprites);

  // Layer 6: Health bars, revive rings, floating damage numbers, and HUD overlays
  renderCoopHealthBarsAndReviveRings(g, ctx, world);
  g.coopVfx.renderCompanionBars(ctx, selfSlotId, toScreen);
  renderFloatingNumbers(g, ctx);
  renderCoopOffscreenIndicators(g, ctx, world, width, height);

  renderWaveOverlay(g, ctx, width, height);
  if (g.bossAlertTimer > 0) {
    renderBossAlertBanner(g, ctx, width);
  }

  if (
    g.coopState === 'playing' &&
    g.input.getAimMode() === 'mouse' &&
    g.input.hasMousePosition()
  ) {
    renderMouseReticle(g, ctx);
  }

  if (g.coopState === 'playing') {
    g.input.renderJoystick(ctx);
  }
}

export function renderCoopPickups(
  g: GameEngine,
  ctx: CanvasRenderingContext2D,
  world: InterpolatedWorldState
): void {
  const pad = 44;
  const pickups = world.pickups;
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

export function renderCoopEnemies(
  g: GameEngine,
  ctx: CanvasRenderingContext2D,
  world: InterpolatedWorldState,
  filter: 'regular' | 'boss'
): void {
  const pad = 120;
  const enemies = world.enemies;
  const bossState: WireBossState | null = world.boss;
  const vfx = g.sprites.vfx;
  const allowFlash = g.graphicsQuality !== 'low';

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    const isBoss = isBossWireType(e.type);
    if (filter === 'regular' && isBoss) continue;
    if (filter === 'boss' && !isBoss) continue;

    const screen = g.worldToScreen(e.x, e.y);
    if (
      screen.x < -pad ||
      screen.x > g.viewportWidth + pad ||
      screen.y < -pad ||
      screen.y > g.viewportHeight + pad
    ) {
      continue;
    }

    const isElite = (e.flags & WireEnemyFlag.ELITE) !== 0;
    const isChilled = (e.flags & WireEnemyFlag.CHILLED) !== 0;
    const isTaunted = (e.flags & WireEnemyFlag.TAUNTED) !== 0;
    const facingLeft = (e.flags & WireEnemyFlag.FACING_LEFT) !== 0;

    const radius = isBoss
      ? BOSSES[e.type as BossId].radius
      : ENEMIES[e.type as EnemySpriteId].radius;
    const walkFrame = (Math.floor(e.walkTime * 6) % 2) as 0 | 1;
    const bob = walkFrame === 1 ? -1.5 : 0;
    const scale = isBoss
      ? 3
      : e.type === 'jellybean'
      ? 1.9
      : e.type === 'minislime'
      ? 2.2
      : PIXEL_SCALE;

    const bossRt = isBoss ? g.coopVfx.getBossRuntime(e.id) : undefined;
    const bossAttacking =
      isBoss && bossRt !== undefined && (bossRt.state === 'telegraph' || bossRt.state === 'execute');
    const sprite = isBoss
      ? g.sprites.bosses[e.type as BossId][bossAttacking ? 2 : walkFrame]
      : getEnemyVariantSprite(g.sprites, e.type as EnemySpriteId, e.id, walkFrame);

    const jumpHeight = bossRt ? bossRt.jumpHeight : 0;
    const shadowScale = Math.max(0.45, 1 - jumpHeight / 220);

    // Pixel-art ground shadow
    drawPixelShadow(
      ctx,
      isBoss ? 'boss' : e.type === 'minislime' || e.type === 'jellybean' ? 'small' : 'medium',
      screen.x,
      screen.y + radius + 4,
      (radius * 0.13) * shadowScale,
      0.75 * shadowScale
    );

    // Boss enraged pulsing pixel aura
    if (isBoss && bossState && bossState.enemyId === e.id && bossState.enraged) {
      const pulse = 0.5 + 0.5 * Math.sin(g.coopVisualTimeSec * 8);
      drawTintedPixelRing(
        ctx,
        vfx.novaRing,
        screen.x,
        screen.y - jumpHeight,
        radius + 10 + pulse * 4,
        BOSSES[e.type as BossId].accentColor,
        0.32 + pulse * 0.18,
        g.coopVisualTimeSec * 1.6
      );
    }

    drawPixelSprite(
      ctx,
      sprite,
      screen.x,
      screen.y + bob - jumpHeight,
      scale,
      facingLeft,
      allowFlash && e.hitFlashTimer > 0
    );

    if (isBoss && bossState && bossState.enemyId === e.id && bossState.shielded) {
      renderBossFrostingShield(g, ctx, screen.x, screen.y - jumpHeight, radius, g.coopVisualTimeSec);
    }

    if (isElite && !isBoss) {
      drawTintedPixelRing(ctx, vfx.statusElite, screen.x, screen.y, radius + 4, PALETTE.butter, 0.72);
    }

    // Chilled enemy pastel pixel ice crystal overlay
    if (isChilled) {
      ctx.save();
      ctx.globalAlpha = 0.62;
      drawPixelSprite(
        ctx,
        vfx.statusFrost,
        screen.x,
        screen.y - jumpHeight,
        Math.max(1.6, (radius * 2) / 14)
      );
      ctx.restore();
    }

    if (isTaunted && !isBoss) {
      drawPixelSprite(ctx, vfx.statusTaunt, screen.x, screen.y - radius - 10, 1.25);
    }
  }
}

export function renderCoopPlayers(
  g: GameEngine,
  ctx: CanvasRenderingContext2D,
  world: InterpolatedWorldState
): void {
  const vfx = g.sprites.vfx;
  const allowFlash = g.graphicsQuality !== 'low';
  // Draw teammates first, local player on top so local hero is always crystal clear
  const sorted = [...world.players].sort((a, b) => (a.isLocal ? 1 : 0) - (b.isLocal ? 1 : 0));

  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    const screen = g.worldToScreen(p.x, p.y);
    const isDowned = (p.stateFlags & WirePlayerFlag.DOWNED) !== 0;
    const isInvuln = (p.stateFlags & WirePlayerFlag.INVULN) !== 0;
    const isDisconnected = (p.stateFlags & WirePlayerFlag.DISCONNECTED) !== 0;
    const facingLeft = (p.stateFlags & WirePlayerFlag.FACING_LEFT) !== 0;

    if (isDowned) {
      renderDownedGhostBody(g, ctx, p, screen.x, screen.y, facingLeft);
      continue;
    }

    const isAttacking = (g.heroAttackTimers.get(p.id) ?? 0) > 0;
    const walkStep = Math.floor(p.walkTime * 8) % 2;
    const heroFrame = isAttacking ? 3 : p.isMoving ? (walkStep === 0 ? 1 : 2) : 0;
    const bobOffset = p.isMoving && walkStep === 1 ? -1 : 0;
    const classColor = CLASSES[p.classId].accentColor;

    // Pixel-art ground shadow
    drawPixelShadow(ctx, 'medium', screen.x, screen.y + HERO_SHADOW_Y, 2.2 * HERO_SIZE, 0.85);

    // Subtle class-colored pixel ring beneath teammates (and crisp ring under self)
    drawTintedPixelRing(
      ctx,
      vfx.zoneRingSolid,
      screen.x,
      screen.y + HERO_RING_Y,
      Math.round(16 * HERO_SIZE),
      p.isLocal ? PALETTE.cream : classColor,
      p.isLocal ? 0.55 : 0.42
    );

    // 32x32 Hero sprite (with invulnerability shimmer/flicker or disconnected fade)
    ctx.save();
    if (isDisconnected) {
      ctx.globalAlpha = 0.55;
    } else if (isInvuln) {
      ctx.globalAlpha = 0.58 + 0.36 * Math.sin(g.coopVisualTimeSec * 22);
    }
    drawPixelSprite(
      ctx,
      g.sprites.heroes[p.classId][heroFrame],
      screen.x,
      screen.y + bobOffset,
      HERO_SCALE,
      facingLeft,
      allowFlash && p.hitFlashTimer > 0
    );
    ctx.restore();

    // Clear translucent pastel pixel shield ring while invulnerable
    if (isInvuln && !isDisconnected) {
      renderPlayerInvulnShield(g, ctx, screen.x, screen.y, g.coopVisualTimeSec);
    }
  }
}

/**
 * Layer 4: Renders a downed teammate's ethereal Pastel Ghost sprite & pixel halo.
 * The revive standing zone, progress ring, and label render on Layer 6 so they
 * are never obscured by enemies or projectiles.
 */
export function renderDownedGhostBody(
  g: GameEngine,
  ctx: CanvasRenderingContext2D,
  p: InterpolatedPlayer,
  sx: number,
  sy: number,
  facingLeft: boolean
): void {
  const pulse = 0.5 + 0.5 * Math.sin(g.coopVisualTimeSec * 5.2);
  const ghostBob = Math.sin(g.coopVisualTimeSec * 3.8) * 4;

  drawTintedPixelRing(
    ctx,
    g.sprites.vfx.ghostHalo,
    sx,
    sy + ghostBob,
    24,
    PALETTE.lavenderLight,
    0.35 + pulse * 0.15
  );

  ctx.save();
  ctx.globalAlpha = 0.62;
  drawPixelSprite(
    ctx,
    g.sprites.heroes[p.classId][0],
    sx,
    sy + ghostBob,
    HERO_SCALE,
    facingLeft,
    true
  );
  ctx.restore();
}

/**
 * Layer 6: Renders all Co-op health bars (enemies, bosses, players), teammate name tags,
 * upgrading badges, and downed player revive rings & labels strictly on top of combat.
 */
export function renderCoopHealthBarsAndReviveRings(
  g: GameEngine,
  ctx: CanvasRenderingContext2D,
  world: InterpolatedWorldState
): void {
  const pad = 120;
  const vfx = g.sprites.vfx;

  // 1. Enemy & Boss HP bars
  const enemies = world.enemies;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    const screen = g.worldToScreen(e.x, e.y);
    if (
      screen.x < -pad ||
      screen.x > g.viewportWidth + pad ||
      screen.y < -pad ||
      screen.y > g.viewportHeight + pad
    ) {
      continue;
    }

    const isBoss = isBossWireType(e.type);
    const radius = isBoss
      ? BOSSES[e.type as BossId].radius
      : ENEMIES[e.type as EnemySpriteId].radius;

    if (isBoss) {
      const bossDef = BOSSES[e.type as BossId];
      const bw = 78;
      const bh = 7;
      const bx = Math.round(screen.x - bw / 2);
      const by = Math.round(screen.y + radius + 12);
      const ratio = Math.max(0, Math.min(1, e.hpPct / 100));
      ctx.fillStyle = PALETTE.outline;
      ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
      ctx.fillStyle = PALETTE.creamDark;
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = bossDef.accentColor;
      ctx.fillRect(bx, by, Math.round(bw * ratio), bh);
    } else if (e.hpPct < 100) {
      const bw = 26;
      const bh = 4;
      const bx = Math.round(screen.x - bw / 2);
      const by = Math.round(screen.y - radius - 12);
      const ratio = Math.max(0, Math.min(1, e.hpPct / 100));
      ctx.fillStyle = PALETTE.outline;
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = PALETTE.creamDark;
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = PALETTE.coral;
      ctx.fillRect(bx, by, Math.round(bw * ratio), bh);
    }
  }

  // 2. Squad Player HP bars, name tags, upgrading badges & downed revive rings
  const sorted = [...world.players].sort((a, b) => (a.isLocal ? 1 : 0) - (b.isLocal ? 1 : 0));
  const pulse = 0.5 + 0.5 * Math.sin(g.coopVisualTimeSec * 5.2);

  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    const screen = g.worldToScreen(p.x, p.y);
    const isDowned = (p.stateFlags & WirePlayerFlag.DOWNED) !== 0;
    const isUpgrading = (p.stateFlags & WirePlayerFlag.UPGRADING) !== 0;
    const isBeingRevived = (p.stateFlags & WirePlayerFlag.BEING_REVIVED) !== 0;
    const isDisconnected = (p.stateFlags & WirePlayerFlag.DISCONNECTED) !== 0;

    if (isDowned) {
      const progress = Math.max(0, Math.min(1, p.revivePct / 100));
      const sx = screen.x;
      const sy = screen.y;
      const localHeroDef = CLASSES[g.getLocalHeroId()];
      const displayReviveRadius =
        REVIVE_CIRCLE_RADIUS * (localHeroDef.baseStats.reviveRadiusMult ?? 1);

      // Pixel revive standing zone circle (wider for Alchemist Support role)
      drawTintedPixelRing(
        ctx,
        vfx.zoneFill,
        sx,
        sy,
        displayReviveRadius,
        isBeingRevived ? PALETTE.mint : PALETTE.coral,
        isBeingRevived ? 0.24 + pulse * 0.1 : 0.14 + pulse * 0.08
      );
      drawTintedPixelRing(
        ctx,
        vfx.zoneRingDashed,
        sx,
        sy,
        displayReviveRadius,
        isBeingRevived ? PALETTE.mintDark : PALETTE.coral,
        0.88,
        g.coopVisualTimeSec * 0.6
      );

      // Pixel revive halo framing the Pastel Ghost + crisp pixel progress bar
      drawTintedPixelRing(
        ctx,
        vfx.novaRing,
        sx,
        sy,
        32,
        isBeingRevived ? PALETTE.mint : PALETTE.cream,
        0.75
      );
      if (progress > 0.005) {
        const bw = 48;
        const bh = 6;
        const bx = Math.round(sx - bw / 2);
        const by = Math.round(sy + 30);
        ctx.fillStyle = PALETTE.outline;
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        ctx.fillStyle = PALETTE.creamDark;
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = PALETTE.mint;
        ctx.fillRect(bx, by, Math.round(bw * progress), bh);
      }

      // Label above ghost
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const ru = isRu();
      const label =
        progress > 0
          ? `${ru ? 'ВОСКРЕШЕНИЕ' : 'REVIVING'} ${p.revivePct}%`
          : p.isLocal
          ? ru
            ? 'ПАЛ — ЖДИТЕ ВОСКРЕШЕНИЯ'
            : 'DOWNED — WAIT FOR REVIVE'
          : `${ru ? 'ПОДНЯТЬ' : 'REVIVE'} ${p.name}`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = PALETTE.outline;
      ctx.strokeText(label, Math.round(sx), Math.round(sy - 42));
      ctx.fillStyle = isBeingRevived ? PALETTE.mint : PALETTE.cream;
      ctx.fillText(label, Math.round(sx), Math.round(sy - 42));
      ctx.restore();
      continue;
    }

    const classColor = CLASSES[p.classId].accentColor;

    // Name tag above teammates
    if (!p.isLocal) {
      ctx.save();
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tag = isDisconnected ? `${p.name} (DC)` : p.name;
      ctx.lineWidth = 3;
      ctx.strokeStyle = PALETTE.outline;
      ctx.strokeText(tag, Math.round(screen.x), Math.round(screen.y - 34));
      ctx.fillStyle = classColor;
      ctx.fillText(tag, Math.round(screen.x), Math.round(screen.y - 34));
      ctx.restore();
    }

    // Floating scroll/up-arrow pixel icon above teammates currently picking an upgrade
    if (!p.isLocal && isUpgrading) {
      renderUpgradingBadge(g, ctx, screen.x, screen.y - 52);
    }

    // HP bar below hero
    const barW = p.isLocal ? 40 : 34;
    const barH = p.isLocal ? 6 : 5;
    const bx = Math.round(screen.x - barW / 2);
    const by = Math.round(screen.y + 30);
    const hpRatio = Math.max(0, Math.min(1, p.hpPct / 100));

    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = PALETTE.creamDark;
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = hpRatio > 0.35 ? PALETTE.mintDark : PALETTE.coral;
    ctx.fillRect(bx, by, Math.round(barW * hpRatio), barH);
  }
}

/**
 * Draws a subtle floating 16x16 pixel scroll + up-arrow icon above a teammate
 * whose `upgrading` flag is active so allies know to cover them.
 */
export function renderUpgradingBadge(
  g: GameEngine,
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number
): void {
  const bob = Math.sin(g.coopVisualTimeSec * 5.5) * 3;
  drawPixelSprite(ctx, g.sprites.vfx.upgradeScroll, x, y + bob, 1.5);
}

/**
 * Edge-of-screen pixel directional arrows for Co-op:
 * - Living teammates (class-colored)
 * - Downed teammates (pulsing coral/white arrow + revive cross sprite)
 * - Active Bosses
 * - Unopened Boss Chests
 */
export function renderCoopOffscreenIndicators(
  g: GameEngine,
  ctx: CanvasRenderingContext2D,
  world: InterpolatedWorldState,
  width: number,
  height: number
): void {
  const margin = 30;
  const pulse = 0.5 + 0.5 * Math.sin(g.coopVisualTimeSec * 8);
  const vfx = g.sprites.vfx;

  const drawArrow = (
    wx: number,
    wy: number,
    fillColor: string,
    label: string,
    isRevive = false
  ): void => {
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

    // Pulsing pixel halo for downed teammate revive arrows
    if (isRevive) {
      drawTintedPixelRing(ctx, vfx.zoneFill, px, py, 15 + pulse * 4, PALETTE.coral, 0.35 + pulse * 0.35);
    }

    const arrowColor = isRevive && pulse > 0.55 ? PALETTE.white : fillColor;
    drawRotatedPixelSprite(ctx, getTintedSprite(vfx.pointerArrow, arrowColor), px, py, angle, 1.6);

    if (isRevive) {
      const ix = px - cos * 18;
      const iy = py - sin * 18;
      drawPixelSprite(ctx, vfx.reviveCross, ix, iy, 1.25);
    }

    ctx.save();
    ctx.font = 'bold 10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = PALETTE.outline;
    ctx.lineWidth = 3;
    const ly = py < 52 ? py + 18 : py - 17;
    ctx.strokeText(label, Math.round(px), Math.round(ly));
    ctx.fillStyle = isRevive ? PALETTE.coralLight : PALETTE.cream;
    ctx.fillText(label, Math.round(px), Math.round(ly));
    ctx.restore();
  };

  const ru = isRu();
  // 1. Living & Downed Teammates
  for (let i = 0; i < world.players.length; i++) {
    const p = world.players[i];
    if (p.isLocal) continue;
    const isDowned = (p.stateFlags & WirePlayerFlag.DOWNED) !== 0;
    if (isDowned) {
      drawArrow(p.x, p.y, PALETTE.coral, `${ru ? 'ПОДНЯТЬ' : 'REVIVE'} ${p.name.slice(0, 8)}`, true);
    } else {
      drawArrow(p.x, p.y, CLASSES[p.classId].accentColor, p.name.slice(0, 8), false);
    }
  }

  // 2. Active Bosses
  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i];
    if (isBossWireType(e.type)) {
      drawArrow(e.x, e.y, BOSSES[e.type].accentColor, ru ? 'БОСС' : 'BOSS', false);
    }
  }

  // 3. Unopened Boss Chests
  for (let i = 0; i < world.pickups.length; i++) {
    const item = world.pickups[i];
    if (item.kind === 'chest') {
      drawArrow(item.x, item.y, PALETTE.butter, ru ? 'СУНДУК' : 'CHEST', false);
    }
  }
}
