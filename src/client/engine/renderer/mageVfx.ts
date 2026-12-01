import { PALETTE } from '@shared/data/palette';
import type { CombatSourceId, ProjectileSpriteId } from '@shared/data/types';
import {
  drawPixelSegment,
  drawPixelShadow,
  drawPixelSprite,
  drawRotatedPixelSprite,
  drawTintedPixelRing,
  getTintedSprite,
  type SpriteAtlas,
} from '../../art/sprites';

/**
 * High-graphics-only Mage ability polish (wind-up, motion, impact beats).
 *
 * Every function here is stateless: animation is derived from the entity's own `age` / `elapsed`
 * timers (or wall-clock time for crackle jitter), so the same code drives Solo (`AbilityRenderer`),
 * Co-op (`CoopVfxSystem`) and the VFX showcase page. Callers only invoke these on `high` graphics;
 * Low/Medium keep the original visuals untouched.
 */

type Ctx = CanvasRenderingContext2D;

const TAU = Math.PI * 2;

export const GUMBALL_COLORS: readonly string[] = [
  PALETTE.rose,
  PALETTE.mint,
  PALETTE.butter,
  PALETTE.babyBlue,
  PALETTE.lavender,
  PALETTE.peach,
];

const RAINBOW: readonly string[] = [
  PALETTE.rose,
  PALETTE.peach,
  PALETTE.butter,
  PALETTE.mint,
  PALETTE.babyBlue,
  PALETTE.lavender,
];

/** Base Mage abilities that have a High-tier signature animation. */
const MAGE_SOURCES = new Set<string>([
  'fireball',
  'wind_blade',
  'ice_shard',
  'frost_nova',
  'chain_lightning',
  'plasma_beam',
  'arcane_orb',
  'shadow_bolt',
  'earth_spike',
  'meteor_rain',
  'boba_volley',
  'marshmallow_turret',
  'cotton_candy_mist',
  'licorice_whip',
]);

export function isMageVfxSource(sourceId: string | undefined): boolean {
  return sourceId !== undefined && MAGE_SOURCES.has(sourceId);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Deterministic 0..1 noise for frame-stable jitter. */
function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

function withAlpha(ctx: Ctx, alpha: number, draw: () => void): void {
  if (alpha <= 0.005) return;
  ctx.save();
  ctx.globalAlpha *= clamp(alpha, 0, 1);
  draw();
  ctx.restore();
}

/** Draws a sprite with independent X/Y scale (squash & stretch) around its center. */
function drawSquashedSprite(
  ctx: Ctx,
  img: HTMLCanvasElement,
  x: number,
  y: number,
  scaleX: number,
  scaleY: number,
  angle = 0
): void {
  const w = Math.max(1, Math.round(img.width * scaleX));
  const h = Math.max(1, Math.round(img.height * scaleY));
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(y));
  if (angle !== 0) ctx.rotate(angle);
  ctx.drawImage(img, Math.round(-w / 2), Math.round(-h / 2), w, h);
  ctx.restore();
}

/** Flat-tinted silhouette with a dark pixel outline (tinting alone flattens the outline away). */
function drawOutlinedTint(
  ctx: Ctx,
  sprite: HTMLCanvasElement,
  x: number,
  y: number,
  color: string,
  scaleX: number,
  scaleY = scaleX,
  angle = 0
): void {
  drawSquashedSprite(ctx, getTintedSprite(sprite, PALETTE.outline), x, y, scaleX * 1.14, scaleY * 1.14, angle);
  drawSquashedSprite(ctx, getTintedSprite(sprite, color), x, y, scaleX, scaleY, angle);
}

function drawSparkle(ctx: Ctx, sprites: SpriteAtlas, x: number, y: number, scale: number, color: string, alpha = 1): void {
  withAlpha(ctx, alpha, () => {
    drawPixelSprite(ctx, getTintedSprite(sprites.vfx.mageSparkle, color), x, y, scale);
  });
}

// ============================================================================
// PROJECTILES (Sugar Bolt, Sorbet Shard, Dark Cocoa Bolt, Cotton Candy Vortex)
// ============================================================================

export interface MageProjectileView {
  sourceId: CombatSourceId | string;
  spriteId?: ProjectileSpriteId;
  /** Screen-space position. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  scale: number;
  age: number;
  maxLife: number;
}

/** Returns true when the projectile was fully drawn by the High-tier Mage path. */
export function drawMageProjectile(ctx: Ctx, sprites: SpriteAtlas, p: MageProjectileView): boolean {
  const vfx = sprites.vfx;
  const speed = Math.hypot(p.vx, p.vy);
  const dirX = speed > 1 ? p.vx / speed : Math.cos(p.rotation);
  const dirY = speed > 1 ? p.vy / speed : Math.sin(p.rotation);
  const heading = Math.atan2(dirY, dirX);

  switch (p.sourceId) {
    case 'fireball': {
      // Toasting marshmallow: flame flicker, smear ghosts, cream -> golden-brown over its flight.
      const scale = clamp((p.radius * 1.25) / 10, 1.7, 2.5);
      const frame = vfx.mageMarshmallow[Math.floor(p.age * 14) % 2];
      drawTintedPixelRing(ctx, vfx.zoneFill, p.x, p.y, 11 * scale, PALETTE.coral, 0.16);
      for (let g = 2; g >= 1; g--) {
        withAlpha(ctx, g === 1 ? 0.32 : 0.15, () => {
          drawRotatedPixelSprite(
            ctx,
            getTintedSprite(vfx.mageMarshmallow[0], PALETTE.peachLight),
            p.x - dirX * 7 * g,
            p.y - dirY * 7 * g,
            heading,
            scale * (1 - g * 0.08)
          );
        });
      }
      drawRotatedPixelSprite(ctx, frame, p.x, p.y, heading, scale);
      const toast = clamp((p.age / Math.max(0.05, p.maxLife)) * 0.9, 0, 0.6);
      withAlpha(ctx, toast, () => {
        drawRotatedPixelSprite(ctx, getTintedSprite(vfx.mageMarshmallowToast, PALETTE.peachDark), p.x, p.y, heading, scale);
      });
      return true;
    }

    case 'ice_shard': {
      // Crisp icicle: stretched smear ghosts + a periodic tip glint.
      const img = sprites.projectiles.ice;
      const scale = clamp(p.scale, 1.4, 2.2);
      const ghost = getTintedSprite(img, PALETTE.babyBlueLight);
      for (let g = 3; g >= 1; g--) {
        withAlpha(ctx, 0.5 - g * 0.13, () => {
          drawRotatedPixelSprite(ctx, ghost, p.x - dirX * 8 * g, p.y - dirY * 8 * g, heading, scale * (1 - g * 0.1));
        });
      }
      drawRotatedPixelSprite(ctx, img, p.x, p.y, heading, scale);
      const glintPhase = (p.age * 3.2) % 1;
      if (glintPhase < 0.22) {
        drawSparkle(ctx, sprites, p.x + dirX * 9, p.y + dirY * 9 - 2, 0.75, PALETTE.white, 1 - glintPhase / 0.22);
      }
      return true;
    }

    case 'shadow_bolt': {
      // Seeking cocoa truffle: tumbling body + cocoa-dust trail that shows its curve.
      const img = sprites.projectiles.shadow;
      const scale = clamp(p.scale, 1.4, 2.2);
      const dust = getTintedSprite(vfx.projOrbGeneric, PALETTE.lavenderDark);
      for (let g = 4; g >= 1; g--) {
        const wob = Math.sin(p.age * 18 - g * 0.9) * 3;
        withAlpha(ctx, 0.42 - g * 0.08, () => {
          drawPixelSprite(
            ctx,
            dust,
            p.x - dirX * 7 * g - dirY * wob,
            p.y - dirY * 7 * g + dirX * wob,
            scale * (0.7 - g * 0.09)
          );
        });
      }
      drawRotatedPixelSprite(ctx, img, p.x, p.y, p.age * 7, scale);
      return true;
    }

    case 'wind_blade': {
      // Cotton candy tornado: three stacked wisps spinning at different speeds + fluffy strands.
      const base = clamp((p.radius * 0.9) / 16, 1.6, 2.6);
      const sway = Math.sin(p.age * 16) * 0.16;
      for (let k = 0; k < 4; k++) {
        const a = p.age * 7 + (k * TAU) / 4;
        const r = 10 * base;
        withAlpha(ctx, 0.32, () => {
          drawTintedPixelRing(
            ctx,
            vfx.zoneFill,
            p.x + Math.cos(a) * r,
            p.y + Math.sin(a) * r * 0.55,
            4 * base,
            k % 2 === 0 ? PALETTE.coralLight : PALETTE.lavenderLight
          );
        });
      }
      drawRotatedPixelSprite(ctx, vfx.projWindBlade, p.x, p.y, sway, base);
      withAlpha(ctx, 0.7, () => {
        drawRotatedPixelSprite(
          ctx,
          getTintedSprite(vfx.projWindBlade, PALETTE.lavenderLight),
          p.x,
          p.y - 3 * base,
          -sway * 1.6 + Math.sin(p.age * 23) * 0.2,
          base * 0.72
        );
      });
      withAlpha(ctx, 0.85, () => {
        drawRotatedPixelSprite(
          ctx,
          getTintedSprite(vfx.projWindBlade, PALETTE.white),
          p.x,
          p.y - 6 * base,
          sway * 2.2 + Math.sin(p.age * 31) * 0.25,
          base * 0.44
        );
      });
      return true;
    }

    default:
      return false;
  }
}

// ============================================================================
// ORBITALS (Gumball Orb)
// ============================================================================

/** Orbit radius wobble so gumballs bounce in and out a little as they circle. */
export function mageOrbitRadius(sourceId: string, baseRadius: number, age: number, index: number): number {
  if (sourceId !== 'arcane_orb') return baseRadius;
  return baseRadius * (1 + Math.sin(age * 5 + index * 1.7) * 0.06);
}

export function drawMageOrbitItem(
  ctx: Ctx,
  sprites: SpriteAtlas,
  sourceId: string,
  x: number,
  y: number,
  itemRadius: number,
  age: number,
  index: number
): boolean {
  if (sourceId !== 'arcane_orb') return false;
  const color = GUMBALL_COLORS[index % GUMBALL_COLORS.length];
  const scale = clamp((itemRadius * 1.15) / 14, 1.3, 2.0);
  const squash = Math.sin(age * 10 + index * 2.1) * 0.08;
  drawPixelShadow(ctx, 'small', x, y + 9 * scale * 0.6, scale * 0.9, 0.55);
  drawOutlinedTint(ctx, sprites.vfx.projOrbGeneric, x, y, color, scale * (1 + squash), scale * (1 - squash));
  drawPixelSprite(ctx, getTintedSprite(sprites.vfx.particleDebris, PALETTE.white), x - 3 * scale, y - 3 * scale, scale * 0.38);
  return true;
}

// ============================================================================
// NOVAS (Brain-Freeze Blizzard)
// ============================================================================

/** Decorates a nova after its base ring is drawn. */
export function decorateMageNova(
  ctx: Ctx,
  sprites: SpriteAtlas,
  sourceId: string,
  x: number,
  y: number,
  radius: number,
  age: number,
  maxLife: number
): void {
  if (sourceId !== 'frost_nova') return;
  const alpha = clamp(1 - age / Math.max(0.05, maxLife), 0, 1);
  const flake = sprites.vfx.mageSnowflake;
  const shadow = getTintedSprite(flake, PALETTE.babyBlueDark);
  const outer = clamp(Math.round(radius / 22), 6, 16);
  for (let k = 0; k < outer; k++) {
    const a = (k / outer) * TAU + age * 1.6;
    const fx = x + Math.cos(a) * radius * 0.96;
    const fy = y + Math.sin(a) * radius * 0.96;
    const spin = age * 5 + k;
    const s = 1.0 + (k % 3) * 0.18;
    withAlpha(ctx, alpha, () => {
      drawRotatedPixelSprite(ctx, shadow, fx + 1, fy + 2, spin, s);
      drawRotatedPixelSprite(ctx, flake, fx, fy, spin, s);
    });
  }
  const inner = Math.max(4, Math.round(outer * 0.6));
  for (let k = 0; k < inner; k++) {
    const a = (k / inner) * TAU - age * 2.3;
    withAlpha(ctx, alpha * 0.55, () => {
      drawRotatedPixelSprite(
        ctx,
        flake,
        x + Math.cos(a) * radius * 0.58,
        y + Math.sin(a) * radius * 0.58,
        -age * 6 + k,
        0.75
      );
    });
  }
}

// ============================================================================
// BEAMS (Taffy Ray)
// ============================================================================

/** Returns true when the beam was fully drawn by the High-tier path. */
export function drawMageBeam(
  ctx: Ctx,
  sprites: SpriteAtlas,
  sourceId: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  color: string,
  age: number,
  maxLife: number
): boolean {
  if (sourceId !== 'plasma_beam') return false;
  const vfx = sprites.vfx;
  const alpha = clamp(1 - (age / Math.max(0.05, maxLife)) * 0.75, 0, 1);
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 2) return true;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const baseW = clamp(width, 8, 34);
  const step = 14;
  const n = Math.max(1, Math.ceil(len / step));
  const scroll = age * 220;

  // 0.15 s charge bead before the ray fully stretches out.
  const reach = clamp(age / 0.12, 0, 1);
  const ex = x1 + ux * len * reach;
  const ey = y1 + uy * len * reach;

  // Wobbling taffy body (outline follows the wobble), then short white candy stripes scrolling along it.
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < n; j++) {
      const d0 = j * step;
      if (d0 > len * reach) break;
      const d1 = Math.min(len * reach, d0 + step + 1);
      const t = d0 / len;
      const w = baseW * (0.74 + 0.26 * Math.sin(t * 22 - age * 30));
      const ax = x1 + ux * d0;
      const ay = y1 + uy * d0;
      const bx = x1 + ux * d1;
      const by = y1 + uy * d1;
      if (pass === 0) {
        drawPixelSegment(ctx, vfx.beamBody, ax, ay, bx, by, w + 4, PALETTE.outline, alpha * 0.35);
      } else if (pass === 1) {
        drawPixelSegment(ctx, vfx.beamBody, ax, ay, bx, by, w, color, alpha * 0.95);
      } else if (Math.floor((d0 + scroll) / step) % 3 === 0) {
        drawPixelSegment(ctx, vfx.beamCore, ax, ay, bx - ux * 5, by - uy * 5, Math.max(3, w * 0.5), PALETTE.white, alpha);
      }
    }
  }

  const bead = 1 - clamp(age / 0.18, 0, 1);
  drawTintedPixelRing(ctx, vfx.zoneFill, x1, y1, 10 + bead * 14, color, alpha * (0.35 + bead * 0.4));
  drawSparkle(ctx, sprites, x1, y1, 1 + bead * 1.2, PALETTE.white, alpha);
  drawSparkle(ctx, sprites, ex, ey, 0.9 + Math.sin(age * 40) * 0.2, color, alpha);
  return true;
}

// ============================================================================
// CHAIN ARCS (Sour-Pop Chain Lightning, Sugar-Glass Prism laser links)
// ============================================================================

/** Returns true when the chain was fully drawn by the High-tier path. */
export function drawMageChain(
  ctx: Ctx,
  sprites: SpriteAtlas,
  sourceId: string | undefined,
  points: ReadonlyArray<{ x: number; y: number }>,
  color: string,
  lineWidth: number,
  age: number,
  maxLife: number,
  nowSec: number
): boolean {
  if (sourceId !== 'chain_lightning' && sourceId !== 'marshmallow_turret') return false;
  const vfx = sprites.vfx;
  const alpha = clamp(1 - age / Math.max(0.05, maxLife), 0, 1);

  if (sourceId === 'marshmallow_turret') {
    // Prism laser link: scrolling rainbow body + a sparkle racing along it.
    const w = clamp(lineWidth * 2.4, 6, 12);
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const c = RAINBOW[(Math.floor(age * 24) + i) % RAINBOW.length];
      drawPixelSegment(ctx, vfx.beamBody, a.x, a.y, b.x, b.y, w + 4, PALETTE.outline, alpha * 0.5);
      drawPixelSegment(ctx, vfx.beamBody, a.x, a.y, b.x, b.y, w, c, alpha * 0.9);
      drawPixelSegment(ctx, vfx.beamCore, a.x, a.y, b.x, b.y, Math.max(3, w * 0.4), PALETTE.white, alpha);
      const t = clamp(age / Math.max(0.05, maxLife), 0, 1);
      drawSparkle(ctx, sprites, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 0.9, PALETTE.white, alpha);
    }
    return true;
  }

  // Sour-pop lightning: re-jitters every ~33 ms so it crackles, with fizz pops at each jump.
  const thickness = clamp(lineWidth * 2.6, 8, 16);
  const tick = Math.floor(nowSec * 30);
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;
    const nx = -dy / len;
    const ny = dx / len;
    const amp = Math.min(14, len * 0.16);
    let px = a.x;
    let py = a.y;
    const subdiv = 3;
    for (let s = 1; s <= subdiv; s++) {
      const t = s / subdiv;
      const off = s === subdiv ? 0 : (hash01(tick * 7 + i * 13 + s) - 0.5) * 2 * amp;
      const qx = a.x + dx * t + nx * off;
      const qy = a.y + dy * t + ny * off;
      drawPixelSegment(ctx, vfx.lightningSegment, px, py, qx, qy, thickness + 2, color, alpha * 0.9, 18);
      drawPixelSegment(ctx, vfx.lightningSegment, px, py, qx, qy, thickness * 0.6, PALETTE.white, alpha, 18);
      px = qx;
      py = qy;
    }
    const pop = 0.8 + hash01(tick + i * 3) * 0.6;
    drawTintedPixelRing(ctx, vfx.zoneFill, b.x, b.y, 9 * pop, color, alpha * 0.45);
    drawSparkle(ctx, sprites, b.x, b.y, pop, PALETTE.white, alpha);
  }
  if (points.length > 0) {
    drawSparkle(ctx, sprites, points[0].x, points[0].y, 1.1, color, alpha);
  }
  return true;
}

// ============================================================================
// STRIKES (Rock Candy Spike, Caramel Meteor)
// ============================================================================

export interface MageStrikeView {
  sourceId: string;
  visualKind: string;
  spriteId?: ProjectileSpriteId;
  /** Screen-space ground position. */
  x: number;
  y: number;
  radius: number;
  color: string;
  delay: number;
  elapsed: number;
  lingerTime: number;
  areaScale?: number;
}

/** Ground-layer extras: crack telegraphs, meteor shadows, impact rings and caramel puddles. */
export function decorateMageStrikeGround(ctx: Ctx, sprites: SpriteAtlas, s: MageStrikeView): void {
  const vfx = sprites.vfx;
  const impacted = s.elapsed >= s.delay;
  if (s.visualKind === 'earth_spike' && s.sourceId === 'earth_spike') {
    if (!impacted) {
      const progress = clamp(s.elapsed / Math.max(0.01, s.delay), 0, 1);
      withAlpha(ctx, 0.4 + progress * 0.5, () => {
        drawRotatedPixelSprite(
          ctx,
          getTintedSprite(vfx.mageCrack, PALETTE.sageDark),
          s.x,
          s.y,
          (s.x * 0.013 + s.y * 0.007) % TAU,
          clamp((s.radius / 8) * (0.4 + progress * 0.6), 1.2, 4)
        );
      });
    }
    return;
  }
  if (s.visualKind === 'meteor' && s.sourceId === 'meteor_rain') {
    if (!impacted) {
      const progress = clamp(s.elapsed / Math.max(0.01, s.delay), 0, 1);
      const area = clamp(s.areaScale ?? 1, 0.65, 1.5);
      drawPixelShadow(ctx, 'large', s.x, s.y, (0.6 + progress * 1.6) * area, (0.3 + progress * 0.8) * area);
      return;
    }
    const t = s.elapsed - s.delay;
    const linger = clamp(1 - t / Math.max(0.01, s.lingerTime), 0, 1);
    // Caramel puddle that slowly soaks in, plus a cracked crater.
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, s.radius * 0.62, PALETTE.butterDark, linger * 0.42);
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x + 6, s.y - 4, s.radius * 0.34, PALETTE.peachDark, linger * 0.38);
    withAlpha(ctx, linger * 0.8, () => {
      drawRotatedPixelSprite(ctx, getTintedSprite(vfx.mageCrack, PALETTE.peachDark), s.x, s.y, 0.6, clamp(s.radius / 7, 2, 6));
    });
    if (t < 0.14) {
      const k = t / 0.14;
      drawTintedPixelRing(ctx, vfx.novaRing, s.x, s.y, s.radius * (0.5 + k * 0.7), PALETTE.white, 1 - k);
    }
  }
}

/** Projectile-layer strike visuals. Returns true when the High-tier path drew the strike. */
export function drawMageStrike(ctx: Ctx, sprites: SpriteAtlas, s: MageStrikeView): boolean {
  const vfx = sprites.vfx;
  const impacted = s.elapsed >= s.delay;

  if (s.visualKind === 'earth_spike' && s.sourceId === 'earth_spike') {
    if (!impacted) return true; // telegraph is drawn on the ground layer
    const t = s.elapsed - s.delay;
    const linger = clamp(1 - t / Math.max(0.01, s.lingerTime), 0, 1);
    const pop = easeOutBack(clamp(t / 0.14, 0, 1));
    const shrink = linger < 0.3 ? linger / 0.3 : 1;
    // Spires stand tall enough to read above the enemies they erupt under.
    const base = clamp((s.radius * 0.55) / 14, 1.3, 2.5) * 1.35;
    const tinted = getTintedSprite(vfx.earthSpike, s.color);
    const rise = base * 9 * pop * shrink;
    if (s.radius > 26) {
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU + 0.5;
        const sp = easeOutBack(clamp((t - 0.05 - k * 0.03) / 0.12, 0, 1)) * shrink;
        if (sp <= 0.01) continue;
        const sx = s.x + Math.cos(a) * s.radius * 0.55;
        const sy = s.y + Math.sin(a) * s.radius * 0.35;
        drawSquashedSprite(ctx, getTintedSprite(vfx.earthSpike, PALETTE.outline), sx, sy - base * 4 * sp, base * 0.7, base * 0.72 * sp);
        drawSquashedSprite(ctx, tinted, sx, sy - base * 4 * sp, base * 0.62, base * 0.62 * sp);
      }
    }
    drawSquashedSprite(ctx, getTintedSprite(vfx.earthSpike, PALETTE.outline), s.x, s.y - rise, base * 1.1, base * 1.12 * pop * shrink);
    drawSquashedSprite(ctx, tinted, s.x, s.y - rise, base, base * pop * shrink);
    drawSquashedSprite(ctx, getTintedSprite(vfx.earthSpike, PALETTE.white), s.x - base * 2, s.y - rise - base, base * 0.3, base * 0.5 * pop * shrink);
    if (t < 0.4) {
      drawSparkle(ctx, sprites, s.x + 2, s.y - rise - base * 8, 1.1, PALETTE.white, 1 - t / 0.4);
    }
    if (linger < 0.3) {
      // Shatter into shards on despawn.
      const k = 1 - linger / 0.3;
      const shard = getTintedSprite(vfx.particleDebris, s.color);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.3;
        withAlpha(ctx, 1 - k, () => {
          drawPixelSprite(ctx, shard, s.x + Math.cos(a) * k * 26, s.y - 10 + Math.sin(a) * k * 18 + k * k * 12, 0.9);
        });
      }
    }
    return true;
  }

  if (s.visualKind === 'meteor' && s.sourceId === 'meteor_rain') {
    if (impacted) return true; // crater handled on the ground layer
    const progress = clamp(s.elapsed / Math.max(0.01, s.delay), 0, 1);
    const area = clamp(s.areaScale ?? 1, 0.65, 1.5);
    const scale = 2.0 * area;
    const img = s.spriteId ? sprites.projectiles[s.spriteId] : sprites.projectiles.fireball;
    const mx = s.x + (1 - progress) * 90;
    const my = s.y - (1 - progress) * 240;
    // Caramel drip trail back along the fall path (up and to the right).
    const tx = 90 / Math.hypot(90, 240);
    const ty = -240 / Math.hypot(90, 240);
    const ghost = getTintedSprite(img, PALETTE.butterDark);
    for (let g = 3; g >= 1; g--) {
      withAlpha(ctx, 0.36 - g * 0.09, () => {
        drawRotatedPixelSprite(ctx, ghost, mx + tx * 12 * g * scale * 0.5, my + ty * 12 * g * scale * 0.5, Math.PI * 0.65, scale * (1 - g * 0.12));
      });
    }
    for (let d = 0; d < 3; d++) {
      const off = ((s.elapsed * 3 + d / 3) % 1) * 46;
      withAlpha(ctx, 0.75, () => {
        drawPixelSprite(ctx, getTintedSprite(vfx.particleDebris, PALETTE.butterDark), mx + tx * off + (d - 1) * 5, my + ty * off + off * 0.35, 0.7);
      });
    }
    drawTintedPixelRing(ctx, vfx.zoneFill, mx, my, 13 * scale, PALETTE.peach, 0.22);
    drawRotatedPixelSprite(ctx, img, mx, my, Math.PI * 0.65 + s.elapsed * 3, scale);
    return true;
  }

  return false;
}

// ============================================================================
// DECOYS, PRISMS, HEX MARKS, TAFFY LINKS
// ============================================================================

/** Mirage Macaron decoy: taunting bounce, cracks near the end, shiver right before the pop. */
export function drawMageDecoy(
  ctx: Ctx,
  sprites: SpriteAtlas,
  sourceId: string,
  x: number,
  y: number,
  radius: number,
  color: string,
  age: number,
  maxLife: number
): boolean {
  if (sourceId !== 'boba_volley') return false;
  const vfx = sprites.vfx;
  const life = clamp(age / Math.max(0.05, maxLife), 0, 1);
  const spawn = easeOutBack(clamp(age / 0.22, 0, 1));
  const hop = Math.abs(Math.sin(age * 7));
  const squash = 1 - hop;
  const sx = 2.3 * spawn * (1 + squash * 0.14);
  const sy = 2.3 * spawn * (1 - squash * 0.12);
  const shiver = life > 0.85 ? Math.sin(age * 90) * 2.5 : 0;
  const pulse = 1 + Math.sin(age * 9) * 0.08;
  drawTintedPixelRing(ctx, vfx.zoneRingDashed, x, y, radius * 0.55 * pulse, color, 0.72, age * 2);
  drawPixelShadow(ctx, 'medium', x, y + 14, 1.6 - hop * 0.4, 0.7);
  const dy = y - hop * 10;
  drawSquashedSprite(ctx, vfx.mageMacaron, x + shiver, dy, sx, sy);
  if (life > 0.55) {
    withAlpha(ctx, clamp((life - 0.55) / 0.3, 0, 1), () => {
      drawSquashedSprite(ctx, getTintedSprite(vfx.mageCrack, PALETTE.outline), x + shiver, dy, sx * 0.62, sy * 0.62);
    });
  }
  // Little "!" taunt sparkle above the decoy.
  if ((age * 2) % 1 < 0.5) {
    drawSparkle(ctx, sprites, x, dy - 26, 0.8, PALETTE.butter, 0.9);
  }
  return true;
}

/** Sugar-Glass Prism body: spin-in pop, rainbow refraction rim, orbiting glint. */
export function drawMagePrism(
  ctx: Ctx,
  sprites: SpriteAtlas,
  sourceId: string,
  x: number,
  y: number,
  color: string,
  age: number,
  maxLife: number
): boolean {
  if (sourceId !== 'marshmallow_turret') return false;
  const vfx = sprites.vfx;
  const spawn = easeOutBack(clamp(age / 0.28, 0, 1));
  const fade = clamp((maxLife - age) / 0.3, 0, 1);
  const scale = 1.85 * spawn * (0.6 + fade * 0.4);
  const rim = RAINBOW[Math.floor(age * 8) % RAINBOW.length];
  const spin = age * 2.4 + (1 - spawn) * 6;
  drawPixelShadow(ctx, 'medium', x, y + 16, 1.4, 0.6);
  drawTintedPixelRing(ctx, vfx.zoneFill, x, y, 20 * scale * 0.6, rim, 0.22 * fade);
  drawTintedPixelRing(ctx, vfx.zoneRingSolid, x, y, 18 * (1 + Math.sin(age * 7) * 0.08), rim, 0.85 * fade, age * 1.5);
  withAlpha(ctx, fade, () => {
    drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalSingularity, PALETTE.outline), x, y, spin, scale * 1.12);
    drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalSingularity, color), x, y, spin, scale);
  });
  const ga = age * 3.5;
  drawSparkle(ctx, sprites, x + Math.cos(ga) * 15, y + Math.sin(ga) * 15, 0.7, PALETTE.white, fade);
  return true;
}

/** Pop-Rock Hex: crackling pips speed up as the fuse runs out, then pop-rock confetti. */
export function decorateMageHexMark(
  ctx: Ctx,
  sprites: SpriteAtlas,
  sourceId: string,
  x: number,
  y: number,
  radius: number,
  color: string,
  age: number,
  fuseDuration: number,
  detonated: boolean,
  lingerAge: number
): void {
  if (sourceId !== 'cotton_candy_mist') return;
  const vfx = sprites.vfx;
  if (!detonated) {
    const progress = clamp(age / Math.max(0.05, fuseDuration), 0, 1);
    const shrinkR = Math.max(12, radius * (1 - progress * 0.65));
    const speed = 3 + progress * 12;
    const flickerRate = 8 + progress * 30;
    for (let k = 0; k < 5; k++) {
      if (hash01(Math.floor(age * flickerRate) * 5 + k) < 0.3) continue;
      const a = age * speed + (k * TAU) / 5;
      drawSparkle(
        ctx,
        sprites,
        x + Math.cos(a) * shrinkR,
        y + Math.sin(a) * shrinkR,
        0.55 + progress * 0.5,
        k % 2 === 0 ? PALETTE.butter : color,
        0.9
      );
    }
    return;
  }
  const k = clamp(lingerAge / 0.24, 0, 1);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + hash01(i) * 0.4;
    const d = radius * (0.25 + k * 0.85) * (0.7 + hash01(i * 3) * 0.3);
    withAlpha(ctx, 1 - k, () => {
      drawRotatedPixelSprite(
        ctx,
        getTintedSprite(vfx.particleDebris, RAINBOW[i % RAINBOW.length]),
        x + Math.cos(a) * d,
        y + Math.sin(a) * d,
        k * 6 + i,
        0.8
      );
    });
  }
}

/** Taffy Singularity Link: a sagging, stretching striped taffy rope between two enemies. */
export function drawMageTether(
  ctx: Ctx,
  sprites: SpriteAtlas,
  sourceId: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  age: number,
  maxLife: number
): boolean {
  if (sourceId !== 'licorice_whip') return false;
  const vfx = sprites.vfx;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1) return true;
  const nx = -dy / len;
  const ny = dx / len;
  // Shorter links pull tighter (less sag); every link breathes slightly.
  const sag = Math.min(34, len * 0.16) * (0.65 + 0.35 * Math.sin(age * 6));
  const snapIn = easeOutBack(clamp(age / 0.18, 0, 1));
  const fade = clamp((maxLife - age) / 0.2, 0, 1);
  const segments = 8;
  let px = x1;
  let py = y1;
  for (let s = 1; s <= segments; s++) {
    const t = s / segments;
    const bulge = 4 * t * (1 - t) * sag * snapIn;
    const qx = x1 + dx * t + nx * bulge;
    const qy = y1 + dy * t + ny * bulge + bulge * 0.4;
    // Thinner in the middle, like stretched taffy.
    const thick = 24 - 9 * Math.sin(t * Math.PI);
    drawPixelSegment(ctx, vfx.mageTaffySegment, px, py, qx, qy, thick, undefined, fade, 12);
    px = qx;
    py = qy;
  }
  drawOutlinedTint(ctx, vfx.projOrbGeneric, x1, y1, color, 0.9);
  drawOutlinedTint(ctx, vfx.projOrbGeneric, x2, y2, color, 0.9);
  return true;
}

// ============================================================================
// HIT SIGNATURES (consumed by GameEngine.spawnHitBurst on High)
// ============================================================================

export interface HitSignature {
  colors: readonly string[];
  shape: 'square' | 'spark' | 'puff' | 'debris';
  count: number;
  gravity: number;
  sizeMin: number;
  sizeMax: number;
}

const MAGE_HIT_SIGNATURES: Readonly<Record<string, HitSignature>> = {
  fireball: { colors: [PALETTE.cream, PALETTE.peachLight], shape: 'puff', count: 2, gravity: -40, sizeMin: 10, sizeMax: 16 },
  ice_shard: { colors: [PALETTE.babyBlueLight, PALETTE.white], shape: 'debris', count: 3, gravity: 220, sizeMin: 3, sizeMax: 5 },
  shadow_bolt: { colors: [PALETTE.lavenderDark, PALETTE.slateDark], shape: 'debris', count: 3, gravity: 180, sizeMin: 3, sizeMax: 6 },
  arcane_orb: { colors: GUMBALL_COLORS, shape: 'square', count: 2, gravity: 120, sizeMin: 3, sizeMax: 5 },
  earth_spike: { colors: [PALETTE.sage, PALETTE.babyBlueLight], shape: 'debris', count: 3, gravity: 260, sizeMin: 3, sizeMax: 6 },
  meteor_rain: { colors: [PALETTE.butterDark, PALETTE.peach], shape: 'debris', count: 3, gravity: 260, sizeMin: 4, sizeMax: 7 },
  plasma_beam: { colors: [PALETTE.rose, PALETTE.white], shape: 'spark', count: 2, gravity: 0, sizeMin: 4, sizeMax: 6 },
  wind_blade: { colors: [PALETTE.rose, PALETTE.lavenderLight], shape: 'puff', count: 1, gravity: -30, sizeMin: 8, sizeMax: 12 },
  cotton_candy_mist: { colors: RAINBOW, shape: 'square', count: 3, gravity: 140, sizeMin: 3, sizeMax: 5 },
  boba_volley: { colors: [PALETTE.slateDark, PALETTE.lavender], shape: 'debris', count: 3, gravity: 240, sizeMin: 4, sizeMax: 6 },
};

export function getMageHitSignature(sourceId: string | undefined): HitSignature | undefined {
  return sourceId ? MAGE_HIT_SIGNATURES[sourceId] : undefined;
}
