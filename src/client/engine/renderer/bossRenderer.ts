import { PALETTE } from '@shared/data/palette';
import type { BossArenaRingState, BossRuntime, EnemyEntity } from '@shared/sim/types';
import {
  drawPixelSegment,
  drawRotatedPixelSprite,
  drawTintedPixelRing,
  getSprites,
  getTintedSprite,
} from '../../art/sprites';

type WorldToScreenFn = (wx: number, wy: number) => { x: number; y: number };

/**
 * Countess Tiramisu's Velvet Enclosure: tint everything OUTSIDE the arena ring so the hurt zone
 * reads as a zone, not as a stray circle. Drawn as stair-stepped pixel rows (no vector paths) so it
 * matches the rest of the pixel art. Shared by the Solo renderer and the Co-op hazard renderer.
 */
export function drawArenaOutsideShade(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  alpha: number
): void {
  if (alpha <= 0) return;
  const step = 6;
  const reach = radius + 1600;
  const left = Math.floor(cx - reach);
  const width = Math.ceil(reach * 2);
  const r2 = radius * radius;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  // Full-width slabs above and below the ring
  ctx.fillRect(left, Math.floor(cy - reach), width, Math.ceil(reach - radius));
  ctx.fillRect(left, Math.floor(cy + radius), width, Math.ceil(reach - radius));
  // Stepped rows beside the ring
  for (let y = -radius; y < radius; y += step) {
    const mid = y + step * 0.5;
    const half = Math.sqrt(Math.max(0, r2 - mid * mid));
    const rowY = Math.floor(cy + y);
    const xl = Math.round(cx - half);
    const xr = Math.round(cx + half);
    ctx.fillRect(left, rowY, xl - left, step);
    ctx.fillRect(xr, rowY, left + width - xr, step);
  }
  ctx.restore();
}

/**
 * Client-only Canvas 2D pixel-art renderer for Boss ground telegraphs and foreground effects.
 * Zero vector arcs, paths, strokes, or gradients.
 */
export class BossRenderer {
  // ==========================================================================
  // RENDERING: GROUND TELEGRAPHS & FOREGROUND ACTIVE EFFECTS
  // ==========================================================================

  /**
   * Renders crisp pastel pixel-art telegraph rings, warning lanes, concentric safe-zones,
   * and beam previews.
   */
  public renderGroundTelegraphs(
    ctx: CanvasRenderingContext2D,
    enemies: readonly EnemyEntity[],
    getRuntime: (enemyId: number) => Readonly<BossRuntime> | undefined,
    toScreen: WorldToScreenFn
  ): void {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || !e.isBoss) continue;
      const rt = getRuntime(e.id);
      if (!rt) continue;

      // Render Countess Tiramisu's persistent shrinking pastel arena ring (telegraphing or active)
      if (rt.arenaRing && (rt.arenaRing.telegraphing || rt.arenaRing.active)) {
        this.drawArenaRing(ctx, toScreen, rt.arenaRing);
      }

      if (!rt.currentAttack) continue;
      const atkId = rt.currentAttack.id;

      // Render Countess Tiramisu's delayed meteor marks during execute (tracking -> locked)
      if (atkId === 'tiramisu_meteor_marks' && rt.state === 'execute') {
        for (let mIdx = 0; mIdx < rt.data.meteors.length; mIdx++) {
          const m = rt.data.meteors[mIdx];
          if (m.impacted) continue;
          const total = m.locked ? m.lockDuration : m.trackDuration;
          const prog = Math.min(1, m.elapsed / Math.max(0.01, total));
          this.drawCircleTelegraph(
            ctx,
            toScreen,
            m.x,
            m.y,
            m.radius,
            m.locked ? prog : prog * 0.45,
            m.locked ? PALETTE.coral : PALETTE.peach,
            m.locked
          );
        }
        continue;
      }

      // Render King Mochi's & Mint Macaron's landing circle during both telegraph and mid-air leap!
      if (
        (atkId === 'mochi_leap_slam' || atkId === 'macaron_mint_slam') &&
        (rt.state === 'telegraph' || rt.state === 'execute')
      ) {
        const progress =
          rt.state === 'telegraph'
            ? Math.min(1, rt.stateElapsed / Math.max(0.01, rt.stateDuration))
            : 1;
        this.drawCircleTelegraph(
          ctx,
          toScreen,
          rt.data.targetX,
          rt.data.targetY,
          rt.data.radius,
          progress,
          atkId === 'macaron_mint_slam' ? PALETTE.mint : PALETTE.coral,
          rt.state === 'execute'
        );
        continue;
      }

      if (rt.state !== 'telegraph') continue;
      const progress = Math.min(1, rt.stateElapsed / Math.max(0.01, rt.stateDuration));

      switch (atkId) {
        case 'mochi_syrup_burst': {
          this.drawRadialBurstTelegraph(
            ctx,
            toScreen,
            e.x,
            e.y,
            12,
            rt.data.baseAngle,
            rt.data.radius,
            progress,
            PALETTE.coral
          );
          break;
        }

        case 'mochi_summon_adds': {
          for (let s = 0; s < rt.data.summonSpots.length; s++) {
            const spot = rt.data.summonSpots[s];
            this.drawCircleTelegraph(ctx, toScreen, spot.x, spot.y, 20, progress, PALETTE.rose, false);
          }
          break;
        }

        case 'wisteria_petal_spiral': {
          this.drawRadialBurstTelegraph(
            ctx,
            toScreen,
            e.x,
            e.y,
            3 + Math.min(2, rt.cycle) + (rt.enraged ? 1 : 0),
            rt.data.baseAngle + progress * 0.9 * rt.data.rotDir,
            rt.data.radius,
            progress,
            PALETTE.lavender
          );
          break;
        }

        case 'wisteria_bloom_beam': {
          this.drawBeamTelegraphs(
            ctx,
            toScreen,
            e.x,
            e.y,
            rt.data.beamAngles,
            rt.data.beamLength,
            rt.data.beamHalfWidth,
            progress,
            PALETTE.lavender,
            0
          );
          break;
        }

        case 'wisteria_blink_dash': {
          this.drawLaneTelegraph(
            ctx,
            toScreen,
            rt.data.startX,
            rt.data.startY,
            rt.data.baseAngle,
            rt.data.laneLength,
            rt.data.halfWidth,
            progress,
            PALETTE.lavender
          );
          break;
        }

        case 'aegis_lance_charge': {
          this.drawLaneTelegraph(
            ctx,
            toScreen,
            rt.data.startX,
            rt.data.startY,
            rt.data.baseAngle,
            rt.data.laneLength,
            rt.data.halfWidth,
            progress,
            PALETTE.babyBlue
          );
          break;
        }

        case 'aegis_prism_cross': {
          this.drawBeamTelegraphs(
            ctx,
            toScreen,
            e.x,
            e.y,
            rt.data.beamAngles,
            rt.data.beamLength,
            rt.data.beamHalfWidth,
            progress,
            PALETTE.babyBlue,
            rt.data.rotDir
          );
          break;
        }

        case 'aegis_bastion_nova': {
          this.drawConcentricSafeZoneTelegraph(
            ctx,
            toScreen,
            e.x,
            e.y,
            rt.data.innerDangerRadius,
            rt.data.outerSafeRadius,
            rt.data.outerDangerRadius,
            progress
          );
          break;
        }

        case 'macaron_mint_dash': {
          this.drawLaneTelegraph(
            ctx,
            toScreen,
            rt.data.startX,
            rt.data.startY,
            rt.data.baseAngle,
            rt.data.laneLength,
            rt.data.halfWidth,
            progress,
            PALETTE.mint
          );
          break;
        }

        case 'macaron_rose_spiral': {
          this.drawRadialBurstTelegraph(
            ctx,
            toScreen,
            e.x,
            e.y,
            5,
            rt.data.baseAngle + progress * 0.8 * rt.data.rotDir,
            rt.data.radius,
            progress,
            PALETTE.rose
          );
          break;
        }

        case 'macaron_tether_surge': {
          const partner = e.linkedBossId
            ? enemies.find((other) => other.id === e.linkedBossId && other.alive)
            : undefined;
          const px = partner ? partner.x : rt.data.targetX;
          const py = partner ? partner.y : rt.data.targetY;
          this.drawTetherTelegraph(ctx, toScreen, px, py, e.x, e.y, rt.data.tetherHalfWidth, progress);
          break;
        }

        case 'tiramisu_cone_volley': {
          this.drawConeTelegraph(
            ctx,
            toScreen,
            e.x,
            e.y,
            rt.data.baseAngle,
            rt.data.coneSpread,
            240,
            progress,
            PALETTE.peach
          );
          break;
        }
      }
    }
  }

  /**
   * Renders active foreground boss effects (ignited Dusk Ray beams, rotating Porcelain Prism beams,
   * and Twin Macarons' ignited pastel laser tether).
   */
  public renderForegroundEffects(
    ctx: CanvasRenderingContext2D,
    enemies: readonly EnemyEntity[],
    getRuntime: (enemyId: number) => Readonly<BossRuntime> | undefined,
    toScreen: WorldToScreenFn
  ): void {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || !e.isBoss) continue;
      const rt = getRuntime(e.id);
      if (!rt || rt.state !== 'execute' || !rt.currentAttack) continue;

      const atkId = rt.currentAttack.id;
      if (atkId === 'wisteria_bloom_beam' || atkId === 'aegis_prism_cross') {
        const progress = Math.min(1, rt.stateElapsed / Math.max(0.01, rt.stateDuration));
        const fade = progress > 0.85 ? (1 - progress) / 0.15 : 1;
        const accent = atkId === 'wisteria_bloom_beam' ? PALETTE.lavender : PALETTE.babyBlue;
        const core = atkId === 'wisteria_bloom_beam' ? PALETTE.lavenderLight : PALETTE.babyBlueLight;
        this.drawActiveBeams(
          ctx,
          toScreen,
          e.x,
          e.y,
          rt.data.beamAngles,
          rt.data.beamLength,
          rt.data.beamHalfWidth,
          accent,
          core,
          fade,
          rt.stateElapsed
        );
      } else if (atkId === 'macaron_tether_surge') {
        const partner = e.linkedBossId
          ? enemies.find((other) => other.id === e.linkedBossId && other.alive)
          : undefined;
        if (partner) {
          const progress = Math.min(1, rt.stateElapsed / Math.max(0.01, rt.stateDuration));
          const fade = progress > 0.88 ? (1 - progress) / 0.12 : 1;
          this.drawActiveTether(
            ctx,
            toScreen,
            partner.x,
            partner.y,
            e.x,
            e.y,
            rt.data.tetherHalfWidth,
            fade,
            rt.stateElapsed
          );
        }
      }
    }
  }

  // ==========================================================================
  // PIXEL-ART TELEGRAPH & BEAM DRAWING PRIMITIVES (ZERO VECTOR SHAPES)
  // ==========================================================================

  private drawCircleTelegraph(
    ctx: CanvasRenderingContext2D,
    toScreen: WorldToScreenFn,
    wx: number,
    wy: number,
    radius: number,
    progress: number,
    accent: string,
    imminent: boolean
  ): void {
    const s = toScreen(wx, wy);
    const vfx = getSprites().vfx;
    const innerR = Math.max(4, radius * progress);

    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, radius, accent, imminent ? 0.34 : 0.16 + progress * 0.16);
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, innerR, PALETTE.coral, 0.28 + progress * 0.22);
    drawTintedPixelRing(ctx, vfx.zoneRingDashed, s.x, s.y, radius, PALETTE.outline, 0.85);
    drawTintedPixelRing(ctx, vfx.zoneRingSolid, s.x, s.y, innerR, PALETTE.cream, 0.85);
  }

  private drawRadialBurstTelegraph(
    ctx: CanvasRenderingContext2D,
    toScreen: WorldToScreenFn,
    wx: number,
    wy: number,
    rayCount: number,
    startAngle: number,
    radius: number,
    progress: number,
    accent: string
  ): void {
    const s = toScreen(wx, wy);
    const vfx = getSprites().vfx;

    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, radius * (0.65 + 0.35 * progress), accent, 0.18 + progress * 0.16);
    drawTintedPixelRing(ctx, vfx.zoneRingDashed, s.x, s.y, radius, PALETTE.outline, 0.82);

    // Pixel directional shot preview ticks
    for (let i = 0; i < rayCount; i++) {
      const a = startAngle + (Math.PI * 2 * i) / rayCount;
      const r0 = 26;
      const r1 = 26 + (radius - 22) * progress;
      drawPixelSegment(
        ctx,
        vfx.beamCore,
        s.x + Math.cos(a) * r0,
        s.y + Math.sin(a) * r0,
        s.x + Math.cos(a) * r1,
        s.y + Math.sin(a) * r1,
        6,
        PALETTE.cream,
        0.88
      );
    }
  }

  private drawLaneTelegraph(
    ctx: CanvasRenderingContext2D,
    toScreen: WorldToScreenFn,
    startX: number,
    startY: number,
    angle: number,
    length: number,
    halfWidth: number,
    progress: number,
    accent: string
  ): void {
    const s = toScreen(startX, startY);
    const vfx = getSprites().vfx;
    const endX = s.x + Math.cos(angle) * length;
    const endY = s.y + Math.sin(angle) * length;
    const progX = s.x + Math.cos(angle) * (length * progress);
    const progY = s.y + Math.sin(angle) * (length * progress);

    drawPixelSegment(ctx, vfx.beamBody, s.x, s.y, endX, endY, halfWidth * 2, accent, 0.18 + progress * 0.16);
    drawPixelSegment(ctx, vfx.beamBody, s.x, s.y, progX, progY, halfWidth * 1.64, PALETTE.coral, 0.28 + progress * 0.2);
    drawPixelSegment(ctx, vfx.telegraphLane, s.x, s.y, endX, endY, halfWidth * 2, PALETTE.outline, 0.85, 24);

    // Pixel directional chevrons showing rush direction
    const spacing = 56;
    const shift = (progress * spacing * 2) % spacing;
    const chevronSprite = getTintedSprite(vfx.telegraphChevron, PALETTE.cream);
    const chevronScale = Math.max(1.2, (halfWidth * 1.1) / 16);
    for (let dist = shift + 20; dist < length - 20; dist += spacing) {
      drawRotatedPixelSprite(
        ctx,
        chevronSprite,
        s.x + Math.cos(angle) * dist,
        s.y + Math.sin(angle) * dist,
        angle,
        chevronScale
      );
    }
  }

  private drawBeamTelegraphs(
    ctx: CanvasRenderingContext2D,
    toScreen: WorldToScreenFn,
    originX: number,
    originY: number,
    angles: readonly number[],
    length: number,
    halfWidth: number,
    progress: number,
    accent: string,
    rotDir: number
  ): void {
    const s = toScreen(originX, originY);
    const vfx = getSprites().vfx;

    for (let i = 0; i < angles.length; i++) {
      const a = angles[i];
      const ex = s.x + Math.cos(a) * length;
      const ey = s.y + Math.sin(a) * length;

      drawPixelSegment(ctx, vfx.beamBody, s.x, s.y, ex, ey, halfWidth * 2, accent, 0.18 + progress * 0.18);
      const innerH = Math.max(4, halfWidth * 2 * (1 - progress * 0.72));
      drawPixelSegment(ctx, vfx.beamCore, s.x, s.y, ex, ey, innerH, PALETTE.cream, 0.45 + progress * 0.45);
      drawPixelSegment(ctx, vfx.telegraphLane, s.x, s.y, ex, ey, halfWidth * 2, PALETTE.outline, 0.82, 24);
    }

    // Pixel rotation direction indicator for Aegis's Porcelain Prism
    if (rotDir !== 0) {
      ctx.save();
      ctx.globalAlpha = 0.88;
      drawRotatedPixelSprite(
        ctx,
        vfx.telegraphRotArrow,
        s.x,
        s.y - 64,
        0,
        2.5,
        rotDir < 0
      );
      ctx.restore();
    }
  }

  private drawConcentricSafeZoneTelegraph(
    ctx: CanvasRenderingContext2D,
    toScreen: WorldToScreenFn,
    wx: number,
    wy: number,
    innerDanger: number,
    outerSafe: number,
    outerDanger: number,
    progress: number
  ): void {
    const s = toScreen(wx, wy);
    const vfx = getSprites().vfx;

    // Outer danger fill, safe mint band, inner danger circle
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, outerDanger, PALETTE.coral, 0.18 + progress * 0.22);
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, outerSafe, PALETTE.mint, 0.26);
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, innerDanger, PALETTE.coral, 0.26 + progress * 0.22);

    // Crisp dashed outlines for all 3 rings
    drawTintedPixelRing(ctx, vfx.zoneRingDashed, s.x, s.y, innerDanger, PALETTE.outline, 0.85);
    drawTintedPixelRing(ctx, vfx.zoneRingDashed, s.x, s.y, outerSafe, PALETTE.outline, 0.85);
    drawTintedPixelRing(ctx, vfx.zoneRingDashed, s.x, s.y, outerDanger, PALETTE.outline, 0.85);

    // Expanding countdown pulse rings
    drawTintedPixelRing(ctx, vfx.zoneRingSolid, s.x, s.y, Math.max(4, innerDanger * progress), PALETTE.cream, 0.9);
    drawTintedPixelRing(
      ctx,
      vfx.zoneRingSolid,
      s.x,
      s.y,
      outerSafe + (outerDanger - outerSafe) * progress,
      PALETTE.cream,
      0.9
    );
  }

  private drawActiveBeams(
    ctx: CanvasRenderingContext2D,
    toScreen: WorldToScreenFn,
    originX: number,
    originY: number,
    angles: readonly number[],
    length: number,
    halfWidth: number,
    accent: string,
    core: string,
    fade: number,
    elapsed: number
  ): void {
    const s = toScreen(originX, originY);
    const vfx = getSprites().vfx;
    const pulse = 1 + Math.sin(elapsed * 32) * 0.08;
    const hw = Math.max(3, halfWidth * pulse * fade);

    for (let i = 0; i < angles.length; i++) {
      const a = angles[i];
      const ex = s.x + Math.cos(a) * length;
      const ey = s.y + Math.sin(a) * length;

      drawPixelSegment(ctx, vfx.beamBody, s.x, s.y, ex, ey, (hw + 3) * 2, PALETTE.outline, 0.78 * fade);
      drawPixelSegment(ctx, vfx.beamBody, s.x, s.y, ex, ey, hw * 2, accent, 0.92 * fade);
      drawPixelSegment(ctx, vfx.beamBody, s.x, s.y, ex, ey, hw * 1.16, core, 0.95 * fade);
      drawPixelSegment(ctx, vfx.beamCore, s.x, s.y, ex, ey, Math.max(4, hw * 0.65), PALETTE.white, fade);
    }

    // Center focal pixel orb
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, hw * 1.2 + 3, PALETTE.outline, 0.95 * fade);
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, hw * 1.2, accent, 0.95 * fade);
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, hw * 0.55, PALETTE.white, fade);
  }

  public drawArenaRing(
    ctx: CanvasRenderingContext2D,
    toScreen: WorldToScreenFn,
    ring: Pick<BossArenaRingState, 'centerX' | 'centerY' | 'radius' | 'telegraphing' | 'active' | 'elapsed' | 'telegraphDuration'>
  ): void {
    const s = toScreen(ring.centerX, ring.centerY);
    const vfx = getSprites().vfx;
    const r = Math.max(10, ring.radius);

    if (ring.active) {
      // Hurt zone: everything outside the shrinking safe arena
      drawArenaOutsideShade(ctx, s.x, s.y, r, PALETTE.coral, 0.2);
      // Layered pixel danger halo outside the safe arena boundary
      drawTintedPixelRing(ctx, vfx.novaRing, s.x, s.y, r + 26, PALETTE.coral, 0.24);
      drawTintedPixelRing(ctx, vfx.novaRing, s.x, s.y, r + 4, PALETTE.outline, 0.9);
      drawTintedPixelRing(ctx, vfx.zoneRingSolid, s.x, s.y, r, PALETTE.peach, 0.92);
    } else if (ring.telegraphing) {
      const progress = Math.min(1, ring.elapsed / Math.max(0.01, ring.telegraphDuration));
      drawArenaOutsideShade(ctx, s.x, s.y, r, PALETTE.coral, progress * 0.12);
      drawTintedPixelRing(ctx, vfx.novaRing, s.x, s.y, r + 16, PALETTE.peach, 0.16 + progress * 0.18);
      drawTintedPixelRing(ctx, vfx.zoneRingDashed, s.x, s.y, r, PALETTE.outline, 0.85);
    }
  }

  public drawTetherTelegraph(
    ctx: CanvasRenderingContext2D,
    toScreen: WorldToScreenFn,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    halfWidth: number,
    progress: number
  ): void {
    const s1 = toScreen(x1, y1);
    const s2 = toScreen(x2, y2);
    const vfx = getSprites().vfx;

    drawPixelSegment(ctx, vfx.beamBody, s1.x, s1.y, s2.x, s2.y, halfWidth * 2, PALETTE.rose, 0.25 + progress * 0.25);
    drawPixelSegment(ctx, vfx.telegraphLane, s1.x, s1.y, s2.x, s2.y, halfWidth * 2, PALETTE.outline, 0.85, 22);
    drawPixelSegment(ctx, vfx.beamCore, s1.x, s1.y, s2.x, s2.y, Math.max(4, halfWidth * 0.8 * progress), PALETTE.cream, 0.55 + progress * 0.4);
  }

  public drawActiveTether(
    ctx: CanvasRenderingContext2D,
    toScreen: WorldToScreenFn,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    halfWidth: number,
    fade: number,
    elapsed: number
  ): void {
    const s1 = toScreen(x1, y1);
    const s2 = toScreen(x2, y2);
    const vfx = getSprites().vfx;
    const pulse = 1 + Math.sin(elapsed * 30) * 0.1;
    const hw = Math.max(3, halfWidth * pulse * fade);

    // Mint-to-Rose baked pixel laser segment + bright white core
    drawPixelSegment(ctx, vfx.tetherSegment, s1.x, s1.y, s2.x, s2.y, (hw + 3) * 2, undefined, 0.94 * fade, 24);
    drawPixelSegment(ctx, vfx.beamCore, s1.x, s1.y, s2.x, s2.y, Math.max(4, hw * 0.7), PALETTE.white, fade);
  }

  private drawConeTelegraph(
    ctx: CanvasRenderingContext2D,
    toScreen: WorldToScreenFn,
    wx: number,
    wy: number,
    angle: number,
    spread: number,
    length: number,
    progress: number,
    accent: string
  ): void {
    const s = toScreen(wx, wy);
    const vfx = getSprites().vfx;
    const coneW = Math.max(16, Math.round(length));
    const coneH = Math.max(16, Math.round(2 * length * Math.sin(Math.min(Math.PI * 0.48, spread * 0.5))));

    const drawWedge = (tint: string, alpha: number, lenScale: number): void => {
      const sprite = getTintedSprite(vfx.telegraphCone, tint);
      const w = Math.max(8, Math.round(coneW * lenScale));
      const h = Math.max(8, Math.round(coneH * lenScale));
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = alpha;
      ctx.translate(Math.round(s.x), Math.round(s.y));
      ctx.rotate(angle);
      ctx.drawImage(sprite, 0, Math.round(-h / 2), w, h);
      ctx.restore();
    };

    drawWedge(accent, 0.18 + progress * 0.18, 1);
    drawWedge(PALETTE.coral, 0.25 + progress * 0.2, Math.max(0.1, progress));
  }
}
