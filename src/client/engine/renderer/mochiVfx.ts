import { PALETTE } from '@shared/data/palette';
import {
  drawPixelSegment,
  drawPixelShadow,
  drawPixelSprite,
  drawRotatedPixelSprite,
  drawTintedPixelRing,
  getTintedSprite,
  type SpriteAtlas,
} from '../../art/sprites';
import {
  TAU,
  clamp,
  drawOutlinedTint,
  drawSparkle,
  drawSquashedSprite,
  easeOutBack,
  hash01,
  withAlpha,
  type Ctx,
  type HitSignature,
  type MageStrikeView,
} from './mageVfx';
import type { KnightProjectileView, MeleeArcView } from './knightVfx';
import type { FusionRef, MarkView } from './rangerVfx';

/**
 * High-graphics-only Mochi Brawler ability polish. Same contract as `mageVfx.ts`: stateless,
 * age-driven, screen-space, and only called on `high` graphics. Each `draw*` returns true
 * when it fully replaced the Medium visual, false to fall back to it.
 */

const MATCHA = '#8fc27a';
const BERRY = '#d9435f';
const CARAMEL = '#d9944a';
const GOLD = '#ffd23f';

const MOCHI_SOURCES = new Set<string>([
  'whipped_knuckles',
  'caramel_uppercut',
  'berry_dropkick',
  'tapioca_stomp',
  'dough_hook',
  'jam_knuckle_aura',
  'matcha_palm',
  'red_bean_smash',
  'sesame_flurry',
  'syrup_counter',
  'sprinkle_chakram',
  'lychee_haymaker_wave',
  'taro_seismic_line',
  'mango_salsa_ring',
]);

const MOCHI_FUSIONS = new Set<string>([
  'mochi_haymaker',
  'crimson_meteor_drop',
  'glazed_cyclone',
  'azuki_cataclysm',
  'sticky_ring_brawl',
  'shortcake_bastion',
  'citrus_combo_breaker',
  'tropical_brawl_pit',
]);

export function mochiFusion(sourceId: string | undefined): FusionRef | null {
  if (!sourceId) return null;
  const m = /^(.*)_(a|b)$/.exec(sourceId);
  const base = m ? m[1] : sourceId;
  if (!MOCHI_FUSIONS.has(base)) return null;
  return { base, branch: m && m[2] === 'b' ? 'B' : 'A', bare: !m };
}

export function isMochiVfxSource(sourceId: string | undefined): boolean {
  return sourceId !== undefined && (MOCHI_SOURCES.has(sourceId) || mochiFusion(sourceId) !== null);
}

/** A row of short speed lines trailing behind a point. */
function speedLines(ctx: Ctx, sprites: SpriteAtlas, x: number, y: number, ux: number, uy: number, n: number, len: number, spread: number, color: string, alpha: number, age: number): void {
  for (let i = 0; i < n; i++) {
    const side = (i - (n - 1) / 2) * spread;
    const jit = ((age * 30 + i * 7) % 1) * 6;
    const sx = x - ux * (10 + jit) - uy * side;
    const sy = y - uy * (10 + jit) + ux * side;
    drawPixelSegment(ctx, sprites.vfx.beamCore, sx - ux * len, sy - uy * len, sx, sy, 3, color, alpha);
  }
}

/** Squashy cream puffs that pop out of an impact and fade. */
function creamPuffs(ctx: Ctx, sprites: SpriteAtlas, x: number, y: number, k: number, n: number, reach: number, color: string, seed: number): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + hash01(seed + i) * 0.8;
    const d = reach * (0.3 + 0.7 * k) * (0.6 + hash01(seed + i * 2) * 0.4);
    drawTintedPixelRing(ctx, sprites.vfx.zoneFill, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8 - k * 6, (1 - k) * 7 + 2, i % 2 ? color : PALETTE.white, 1 - k);
  }
}

// ============================================================================
// MELEE (Whipped Knuckles, Caramel Uppercut, Mochi Haymaker)
// ============================================================================

export function drawMochiMeleeArc(ctx: Ctx, sprites: SpriteAtlas, m: MeleeArcView): boolean {
  const fu = mochiFusion(m.sourceId);
  if (m.sourceId !== 'whipped_knuckles' && m.sourceId !== 'caramel_uppercut' && fu?.base !== 'mochi_haymaker') return false;
  const vfx = sprites.vfx;
  const k = clamp(m.age / Math.max(0.05, m.maxLife), 0, 1);
  const ux = Math.cos(m.angle);
  const uy = Math.sin(m.angle);
  const reach = clamp(m.radius, 40, 120);
  const uppercut = m.visualKind === 'uppercut';
  const knockout = fu?.branch === 'B';
  const barrage = fu?.branch === 'A';

  if (!uppercut) {
    // Jab: the fist snaps out fast, holds, then pulls back; cream bursts at full extension.
    const ext = k < 0.35 ? easeOutBack(k / 0.35) : 1 - (k - 0.35) * 0.9;
    const fx = m.x - ux * 18 + ux * reach * 0.55 * ext;
    const fy = m.y - uy * 18 + uy * reach * 0.55 * ext;
    if (k < 0.4) speedLines(ctx, sprites, fx, fy, ux, uy, 3, 14 + reach * 0.15, 7, PALETTE.white, 0.9 * (1 - k / 0.4), m.age);
    const fistCol = barrage ? PALETTE.rose : m.color;
    drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalFist, PALETTE.outline), fx, fy, m.angle + Math.PI / 2, 2.05);
    drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalFist, fistCol), fx, fy, m.angle + Math.PI / 2, 1.85);
    drawRotatedPixelSprite(ctx, vfx.orbitalFist, fx, fy, m.angle + Math.PI / 2, 1.85 * 0.6);
    if (k > 0.2) {
      const pk = clamp((k - 0.2) / 0.6, 0, 1);
      const ix = fx + ux * 14;
      const iy = fy + uy * 14;
      drawTintedPixelRing(ctx, vfx.novaRing, ix, iy, 8 + pk * 22, PALETTE.white, 1 - pk);
      creamPuffs(ctx, sprites, ix, iy, pk, barrage ? 7 : 5, 22, barrage ? PALETTE.coralLight : PALETTE.cream, m.angle * 3);
    }
    return true;
  }

  // Uppercut: a rising caramel ribbon swoosh under the fist, then a big impact star.
  const sweep = easeOutBack(clamp(k / 0.45, 0, 1));
  const segs = 10;
  const pts: Array<{ x: number; y: number }> = [];
  for (let s = 0; s <= segs; s++) {
    const t = (s / segs) * sweep;
    const along = reach * (0.15 + 0.55 * t);
    const lift = Math.sin(t * Math.PI * 0.9) * reach * 0.45;
    pts.push({ x: m.x - ux * 14 + ux * along, y: m.y - uy * 14 + uy * along - lift });
  }
  const fade = 1 - clamp((k - 0.55) / 0.45, 0, 1);
  const ribbon = knockout ? GOLD : CARAMEL;
  for (let s = 1; s < pts.length; s++) {
    const w = 4 + (s / segs) * (knockout ? 12 : 9);
    drawPixelSegment(ctx, vfx.beamBody, pts[s - 1].x, pts[s - 1].y, pts[s].x, pts[s].y, w + 3, PALETTE.outline, fade);
  }
  for (let s = 1; s < pts.length; s++) {
    const w = 4 + (s / segs) * (knockout ? 12 : 9);
    drawPixelSegment(ctx, vfx.beamBody, pts[s - 1].x, pts[s - 1].y, pts[s].x, pts[s].y, w, ribbon, fade);
    drawPixelSegment(ctx, vfx.beamCore, pts[s - 1].x, pts[s - 1].y - w * 0.2, pts[s].x, pts[s].y - w * 0.2, Math.max(2, w * 0.3), PALETTE.cream, fade);
  }
  const tip = pts[pts.length - 1];
  drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalFist, PALETTE.outline), tip.x, tip.y, -0.2, 2.15);
  drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalFist, knockout ? PALETTE.butter : m.color), tip.x, tip.y, -0.2, 1.95);
  if (k > 0.35) {
    const pk = clamp((k - 0.35) / 0.5, 0, 1);
    const sc = (knockout ? 2.6 : 1.7) * easeOutBack(clamp(pk * 2, 0, 1)) * (1 - pk * 0.4);
    withAlpha(ctx, 1 - pk, () => drawRotatedPixelSprite(ctx, vfx.mochiStar, tip.x + 6, tip.y - 14, pk * 1.5, sc));
    if (knockout) drawTintedPixelRing(ctx, vfx.novaRing, tip.x, tip.y - 10, 12 + pk * 40, GOLD, 1 - pk);
    // Caramel drips fall off the ribbon.
    for (let d = 0; d < 4; d++) {
      const p = pts[2 + d * 2];
      drawTintedPixelRing(ctx, vfx.zoneFill, p.x, p.y + pk * pk * 30, 3, CARAMEL, 1 - pk);
    }
  }
  return true;
}

// ============================================================================
// PROJECTILES (Berry Dropkick, Dough Hook, Sesame Flurry, Sprinkle Chakram)
// ============================================================================

export function drawMochiProjectile(ctx: Ctx, sprites: SpriteAtlas, p: KnightProjectileView & { seed?: number }): boolean {
  if (!isMochiVfxSource(p.sourceId)) return false;
  const vfx = sprites.vfx;
  const speed = Math.hypot(p.vx, p.vy);
  const ux = speed > 1 ? p.vx / speed : Math.cos(p.rotation);
  const uy = speed > 1 ? p.vy / speed : Math.sin(p.rotation);
  const ang = Math.atan2(uy, ux);
  const seed = p.seed ?? 0;

  if (p.sourceId === 'berry_dropkick') {
    // A berry-red flying kick: juice streaks, the slash sprite, and berry seeds flicking off.
    speedLines(ctx, sprites, p.x, p.y, ux, uy, 4, 22, 8, PALETTE.coralLight, 0.9, p.age);
    for (let g = 3; g >= 1; g--) {
      withAlpha(ctx, 0.5 - g * 0.12, () => drawRotatedPixelSprite(ctx, getTintedSprite(vfx.projDashSlash, BERRY), p.x - ux * 12 * g, p.y - uy * 12 * g, ang, 2.1));
    }
    drawRotatedPixelSprite(ctx, getTintedSprite(vfx.projDashSlash, PALETTE.outline), p.x, p.y, ang, 2.45);
    drawRotatedPixelSprite(ctx, getTintedSprite(vfx.projDashSlash, BERRY), p.x, p.y, ang, 2.25);
    drawRotatedPixelSprite(ctx, vfx.projDashSlash, p.x + ux * 3, p.y + uy * 3, ang, 1.3);
    for (let i = 0; i < 3; i++) {
      const ph = (p.age * 4 + i / 3) % 1;
      const side = (hash01(seed + i) - 0.5) * 24;
      drawTintedPixelRing(ctx, vfx.zoneFill, p.x - ux * ph * 40 - uy * side, p.y - uy * ph * 40 + ux * side + ph * ph * 14, 2, PALETTE.butter, 1 - ph);
    }
    return true;
  }

  if (p.sourceId === 'dough_hook') {
    // A stretchy dough rope back to the brawler; it thins as it stretches.
    if (p.ownerX !== undefined && p.ownerY !== undefined) {
      const len = Math.hypot(p.x - p.ownerX, p.y - p.ownerY);
      const w = clamp(12 - len / 30, 4, 10);
      const sag = Math.sin(p.age * 6) * 6;
      const mx = (p.x + p.ownerX) / 2 + sag;
      const my = (p.y + p.ownerY) / 2 + Math.abs(sag) + 6;
      drawPixelSegment(ctx, vfx.beamBody, p.ownerX, p.ownerY, mx, my, w + 3, PALETTE.outline, 1);
      drawPixelSegment(ctx, vfx.beamBody, mx, my, p.x, p.y, w + 3, PALETTE.outline, 1);
      drawPixelSegment(ctx, vfx.beamBody, p.ownerX, p.ownerY, mx, my, w, PALETTE.cream, 1);
      drawPixelSegment(ctx, vfx.beamBody, mx, my, p.x, p.y, w, PALETTE.cream, 1);
      drawPixelSegment(ctx, vfx.beamCore, p.ownerX, p.ownerY - 1, mx, my - 1, 2, PALETTE.white, 0.9);
    }
    drawRotatedPixelSprite(ctx, sprites.projectiles.hook, p.x, p.y, p.rotation + p.age * 4, clamp(p.scale, 1.8, 2.4));
    return true;
  }

  if (p.sourceId === 'sesame_flurry') {
    // Sesame seeds zip out with a short streak and a glint.
    drawPixelSegment(ctx, vfx.beamCore, p.x - ux * 20, p.y - uy * 20, p.x, p.y, 3, PALETTE.butterLight, 0.7);
    drawRotatedPixelSprite(ctx, sprites.projectiles.sesame, p.x, p.y, ang, 1.9);
    if ((p.age * 6 + seed * 0.3) % 1 < 0.25) drawSparkle(ctx, sprites, p.x + 3, p.y - 4, 0.6, PALETTE.white, 1);
    return true;
  }

  if (p.sourceId === 'sprinkle_chakram') {
    // Spinning chakram with rotation ghosts flinging rainbow sprinkles.
    const spin = p.age * 16;
    for (let g = 2; g >= 1; g--) {
      withAlpha(ctx, 0.35, () => drawRotatedPixelSprite(ctx, sprites.projectiles.chakram, p.x - ux * 8 * g, p.y - uy * 8 * g, spin - g * 0.5, 2));
    }
    drawRotatedPixelSprite(ctx, sprites.projectiles.chakram, p.x, p.y, spin, 2.1);
    const cols = [PALETTE.rose, PALETTE.mint, PALETTE.butter, PALETTE.babyBlue];
    for (let i = 0; i < 5; i++) {
      const ph = (p.age * 3 + i / 5) % 1;
      const a = spin * 0.3 + (i * TAU) / 5;
      const d = 14 + ph * 22;
      drawPixelSegment(ctx, vfx.beamCore, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, p.x + Math.cos(a) * (d + 4), p.y + Math.sin(a) * (d + 4), 3, cols[i % cols.length], 1 - ph);
    }
    return true;
  }
  return false;
}

// ============================================================================
// BOULDERS (Mochi Wrecking Ball, Crimson Wrecking Drop)
// ============================================================================

export function drawMochiBoulder(ctx: Ctx, sprites: SpriteAtlas, sourceId: string, x: number, y: number, vx: number, vy: number, radius: number, age: number): boolean {
  const fu = mochiFusion(sourceId);
  if (sourceId !== 'tapioca_stomp' && fu?.base !== 'crimson_meteor_drop') return false;
  const vfx = sprites.vfx;
  const speed = Math.hypot(vx, vy) || 1;
  const ux = vx / speed;
  const uy = vy / speed;
  const meteor = fu?.branch === 'B';
  const orbs = fu?.branch === 'A';
  // Tapioca orbs hop; the mochi ball and the meteor roll.
  const hop = orbs ? Math.abs(Math.sin(age * 9)) * 16 : 0;
  const sc = clamp(radius / 7, 2.4, meteor ? 5.2 : 4);
  drawPixelShadow(ctx, radius > 30 ? 'large' : 'medium', x, y + radius * 0.7, (sc / 2) * (1 - hop / 40), 0.7);
  if (meteor) {
    // A blazing berry meteor tail.
    for (let g = 6; g >= 1; g--) {
      drawTintedPixelRing(ctx, vfx.zoneFill, x - ux * radius * 0.45 * g, y - uy * radius * 0.45 * g, radius * (1 - g * 0.11), g % 2 ? PALETTE.coral : PALETTE.butter, 0.6 - g * 0.07);
    }
  } else {
    // Dust puffs kicked up behind.
    for (let i = 0; i < 3; i++) {
      const ph = (age * 3 + i / 3) % 1;
      drawTintedPixelRing(ctx, vfx.zoneFill, x - ux * (radius + ph * 26), y + radius * 0.5 - ph * 8, 4 + ph * 7, PALETTE.cream, 0.6 * (1 - ph));
    }
  }
  // Squash on each hop landing, stretch along the roll.
  const squash = orbs ? 1 + (hop < 3 ? 0.18 : 0) : 1 + 0.06 * Math.sin(age * 20);
  const img = orbs ? vfx.mochiPearl : vfx.mochiBall;
  const tint = meteor ? PALETTE.coralLight : sourceId === 'tapioca_stomp' ? PALETTE.lavenderLight : undefined;
  if (tint) drawSquashedSprite(ctx, getTintedSprite(img, tint), x, y - hop, sc * squash * 1.08, (sc / squash) * 1.08, 0);
  drawSquashedSprite(ctx, img, x, y - hop, sc * squash, sc / squash, 0);
  // A rolling dot of blush so the spin reads.
  const rollA = age * (speed / Math.max(10, radius));
  drawTintedPixelRing(ctx, vfx.zoneFill, x + Math.cos(rollA) * radius * 0.45, y - hop + Math.sin(rollA) * radius * 0.3, Math.max(2, radius * 0.12), meteor ? PALETTE.coral : PALETTE.rose, 0.8);
  return true;
}

// ============================================================================
// ORBITS (Jam Knuckle Orbit, Glazed Cyclone, Shortcake Bastion)
// ============================================================================

export function drawMochiOrbitItem(
  ctx: Ctx,
  sprites: SpriteAtlas,
  sourceId: string,
  x: number,
  y: number,
  itemRadius: number,
  age: number,
  index: number,
  angle: number,
  cx: number,
  cy: number
): boolean {
  const fu = mochiFusion(sourceId);
  if (sourceId !== 'jam_knuckle_aura' && fu?.base !== 'glazed_cyclone' && fu?.base !== 'shortcake_bastion') return false;
  const vfx = sprites.vfx;
  const tx = -Math.sin(angle);
  const ty = Math.cos(angle);
  const orbitR = Math.hypot(x - cx, y - cy);

  if (fu?.base === 'shortcake_bastion') {
    // Chakrams: a frosted ring (A) or a glazed saw throwing sparks (B).
    const saw = fu.branch === 'B';
    const spin = age * (saw ? 20 : 12);
    drawTintedPixelRing(ctx, vfx.zoneFill, x, y, 15, saw ? PALETTE.butterLight : PALETTE.white, 0.45);
    drawRotatedPixelSprite(ctx, sprites.projectiles.chakram, x, y, spin, saw ? 2.5 : 2.2);
    if (saw) {
      for (let s = 0; s < 3; s++) {
        const ph = (age * 5 + s / 3 + index * 0.2) % 1;
        drawPixelSegment(ctx, vfx.beamCore, x - tx * 10, y - ty * 10, x - tx * (14 + ph * 16) + (s - 1) * 4, y - ty * (14 + ph * 16) + ph * 6, 2, GOLD, 1 - ph);
      }
    } else {
      drawTintedPixelRing(ctx, vfx.zoneRingDashed, x, y, 19, PALETTE.coralLight, 0.85, spin * 0.2);
    }
    return true;
  }

  // Fists swing round; a jam smear trails each one.
  const blender = fu?.branch === 'A';
  const crush = fu?.branch === 'B';
  const trail = blender ? PALETTE.babyBlue : crush ? PALETTE.lavender : BERRY;
  for (let g = 4; g >= 1; g--) {
    const ga = angle - g * 0.13;
    drawTintedPixelRing(ctx, vfx.zoneFill, cx + Math.cos(ga) * orbitR, cy + Math.sin(ga) * orbitR, 9 - g * 1.3, trail, 0.55 - g * 0.1);
  }
  const sc = clamp((itemRadius * 1.3) / 16, 1.6, 2.4);
  drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalFist, PALETTE.outline), x, y, angle + Math.PI, sc * 1.12);
  drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalFist, crush ? PALETTE.lavenderLight : PALETTE.roseDark), x, y, angle + Math.PI, sc);
  drawRotatedPixelSprite(ctx, vfx.orbitalFist, x, y, angle + Math.PI, sc * 0.55);
  if (blender && index === 0) {
    // Berry Blender: a whirl of wind around the whole ring.
    for (let w = 0; w < 3; w++) {
      const a = age * 5 + (w * TAU) / 3;
      drawPixelSegment(ctx, vfx.beamCore, cx + Math.cos(a) * orbitR * 1.25, cy + Math.sin(a) * orbitR * 1.25, cx + Math.cos(a + 0.5) * orbitR * 1.25, cy + Math.sin(a + 0.5) * orbitR * 1.25, 3, PALETTE.white, 0.7);
    }
  }
  if (crush && (age * 3 + index * 0.37) % 1 < 0.3) drawSparkle(ctx, sprites, x + 6, y - 8, 1, PALETTE.white, 1);
  // Jam drops flick off.
  const ph = (age * 2 + index * 0.31) % 1;
  drawTintedPixelRing(ctx, vfx.zoneFill, x - tx * 6 + ph * 4, y - ty * 6 + ph * ph * 16, 2.5, trail, 1 - ph);
  return true;
}

// ============================================================================
// MARKS (Pressure-Point Mark, Azuki Pressure Cataclysm)
// ============================================================================

export function drawMochiMark(ctx: Ctx, sprites: SpriteAtlas, m: MarkView): boolean {
  const fu = mochiFusion(m.sourceId);
  if (m.sourceId !== 'matcha_palm' && fu?.base !== 'azuki_cataclysm') return false;
  const vfx = sprites.vfx;
  const bean = !!fu;
  const triple = fu?.branch === 'B';
  const col = bean ? PALETTE.coralDark : MATCHA;
  if (!m.detonated) {
    const p = clamp(m.age / Math.max(0.05, m.fuseDuration), 0, 1);
    const r = Math.max(triple ? 60 : 32, m.radius * 0.55);
    // A chi seal: a spinning ring with pressure points that light up one by one.
    drawTintedPixelRing(ctx, vfx.zoneFill, m.x, m.y, r, col, 0.15 + p * 0.2);
    drawTintedPixelRing(ctx, vfx.zoneRingSolid, m.x, m.y, r, col, 0.9, m.age * 1.5);
    const pips = 4;
    for (let i = 0; i < pips; i++) {
      const a = (i / pips) * TAU - Math.PI / 2 + m.age * 1.5;
      const lit = p * pips > i;
      const px = m.x + Math.cos(a) * r;
      const py = m.y + Math.sin(a) * r;
      drawTintedPixelRing(ctx, vfx.zoneFill, px, py, lit ? 6 : 4, PALETTE.outline, 1);
      drawTintedPixelRing(ctx, vfx.zoneFill, px, py, lit ? 4.5 : 2.5, lit ? PALETTE.white : col, 1);
    }
    if (triple) {
      // Triple-stack: three rings close in on the target.
      for (let s = 0; s < 3; s++) {
        const rr = r * (1.6 - p * 0.6) * (1 - s * 0.18);
        drawTintedPixelRing(ctx, vfx.novaRing, m.x, m.y, rr, s === 0 ? GOLD : col, 0.6 + p * 0.4);
      }
    }
    if (bean) {
      // Red beans orbit the seal.
      for (let i = 0; i < 5; i++) {
        const a = -m.age * 2.5 + (i * TAU) / 5;
        drawRotatedPixelSprite(ctx, vfx.mochiBean, m.x + Math.cos(a) * r * 0.7, m.y + Math.sin(a) * r * 0.7, a, 1.6);
      }
    }
    return true;
  }
  // Pop: a palm-print shockwave with leaves (matcha) or beans (azuki) flying out.
  const k = clamp(m.lingerAge / 0.35, 0, 1);
  drawTintedPixelRing(ctx, vfx.zoneFill, m.x, m.y, m.radius * (0.3 + 0.7 * k), col, (1 - k) * 0.45);
  drawTintedPixelRing(ctx, vfx.novaRing, m.x, m.y, m.radius * (0.2 + 0.9 * k), PALETTE.white, 1 - k);
  if (triple) drawTintedPixelRing(ctx, vfx.novaRing, m.x, m.y, m.radius * (0.1 + 0.6 * k), GOLD, 1 - k);
  withAlpha(ctx, 1 - k, () => drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalFist, col), m.x, m.y, 0, 2.2 + k * 0.8));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    const d = m.radius * (0.2 + 0.7 * k);
    const bx = m.x + Math.cos(a) * d;
    const by = m.y + Math.sin(a) * d - Math.sin(k * Math.PI) * 10;
    if (bean) withAlpha(ctx, 1 - k, () => drawRotatedPixelSprite(ctx, vfx.mochiBean, bx, by, a + k * 6, 1.5));
    else drawOutlinedTint(ctx, vfx.particleDebris, bx, by, i % 2 ? MATCHA : PALETTE.mintLight, 0.9 * (1 - k) + 0.2, 0.9 * (1 - k) + 0.2, a + k * 5);
  }
  return true;
}

// ============================================================================
// STRIKES (Red Bean Smash)
// ============================================================================

export function decorateMochiStrikeGround(ctx: Ctx, sprites: SpriteAtlas, s: MageStrikeView): void {
  if (s.sourceId !== 'red_bean_smash') return;
  const vfx = sprites.vfx;
  if (s.elapsed < s.delay) {
    // The fist's shadow grows where it will land.
    const p = clamp(s.elapsed / Math.max(0.05, s.delay), 0, 1);
    drawPixelShadow(ctx, 'large', s.x, s.y + 4, 0.8 + p * 1.6, 0.4 + p * 0.4);
    return;
  }
  // A crater with red bean paste splattered around it.
  const k = clamp((s.elapsed - s.delay) / Math.max(0.1, s.lingerTime + 0.2), 0, 1);
  const r = Math.min(56, s.radius * 0.6);
  drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y + 4, r * 0.75, PALETTE.coralDark, 0.35 * (1 - k));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + hash01(s.x + i) * 0.6;
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x + Math.cos(a) * r * 0.95, s.y + 4 + Math.sin(a) * r * 0.6, 5 + hash01(i * 3 + s.y) * 4, PALETTE.coralDark, 0.7 * (1 - k));
  }
}

export function drawMochiStrike(ctx: Ctx, sprites: SpriteAtlas, s: MageStrikeView): boolean {
  if (s.sourceId !== 'red_bean_smash') return false;
  const vfx = sprites.vfx;
  if (s.elapsed < s.delay) {
    // A giant fist drops from above, speeding up.
    const p = clamp(s.elapsed / Math.max(0.05, s.delay), 0, 1);
    const fy = s.y - 90 * (1 - p * p);
    speedLines(ctx, sprites, s.x, fy - 10, 0, 1, 3, 18, 10, PALETTE.white, 0.8 * p, s.elapsed);
    drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalFist, PALETTE.outline), s.x, fy, Math.PI, 3.1);
    drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalFist, PALETTE.coral), s.x, fy, Math.PI, 2.85);
    drawRotatedPixelSprite(ctx, vfx.orbitalFist, s.x, fy, Math.PI, 1.6);
    return true;
  }
  const t = s.elapsed - s.delay;
  const k = clamp(t / 0.4, 0, 1);
  if (k >= 1) return true;
  // Impact: the fist squashes, a star pops and red beans fly.
  const sq = 1 - k;
  if (k < 0.5) drawSquashedSprite(ctx, getTintedSprite(vfx.orbitalFist, PALETTE.coral), s.x, s.y - 8, 2.85 * (1 + 0.3 * sq), 2.85 * (1 - 0.35 * sq), Math.PI);
  withAlpha(ctx, 1 - k, () => drawRotatedPixelSprite(ctx, vfx.mochiStar, s.x, s.y - 18, k, 1.6 + k * 1.4));
  drawTintedPixelRing(ctx, vfx.novaRing, s.x, s.y, 14 + k * Math.min(70, s.radius * 0.8), PALETTE.white, 1 - k);
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI * (0.1 + 0.8 * (i / 6));
    const d = 20 + k * 50;
    withAlpha(ctx, 1 - k, () =>
      drawRotatedPixelSprite(ctx, vfx.mochiBean, s.x + Math.cos(a) * d, s.y - 10 + Math.sin(a) * d * 0.9 + k * k * 50, a + k * 8, 1.6)
    );
  }
  return true;
}

// ============================================================================
// COUNTER STANCE (Mochi Guard Counter, Mochi Counter-Breaker)
// ============================================================================

export function drawMochiCounterStance(ctx: Ctx, sprites: SpriteAtlas, sourceId: string, x: number, y: number, color: string, age: number, maxLife: number): boolean {
  const fu = mochiFusion(sourceId);
  if (sourceId !== 'syrup_counter' && fu?.base !== 'sticky_ring_brawl') return false;
  const vfx = sprites.vfx;
  const k = clamp(age / Math.max(0.05, maxLife), 0, 1);
  const open = easeOutBack(clamp(age / 0.22, 0, 1));
  const vortex = fu?.branch === 'A';
  const trueHit = fu?.branch === 'B';
  // A squishy mochi dough bubble that wobbles around the brawler.
  const wob = Math.sin(age * 11) * 0.06;
  const r = 40 * open;
  drawTintedPixelRing(ctx, vfx.zoneFill, x, y, r * (1 + wob), PALETTE.cream, 0.32);
  drawTintedPixelRing(ctx, vfx.zoneRingSolid, x, y, r * (1 - wob), trueHit ? GOLD : color, 0.95, age * 2);
  drawTintedPixelRing(ctx, vfx.zoneRingDashed, x, y, r * 1.18, PALETTE.white, 0.6, -age * 3);
  // Syrup drips slide down the bubble.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * (0.15 + i * 0.23);
    const ph = (age * 0.9 + i * 0.27) % 1;
    drawTintedPixelRing(ctx, vfx.zoneFill, x + Math.cos(a + Math.PI) * r * 0.9, y - Math.abs(Math.sin(a)) * r * 0.6 + ph * r * 1.1, 3, CARAMEL, 1 - ph);
  }
  if (vortex) {
    // Vortex: chevrons spiral inward.
    for (let i = 0; i < 6; i++) {
      const ph = (age * 1.4 + i / 6) % 1;
      const a = (i * TAU) / 6 - ph * 2;
      const d = r * (2 - ph * 1.1);
      drawPixelSegment(ctx, vfx.beamCore, x + Math.cos(a) * d, y + Math.sin(a) * d, x + Math.cos(a + 0.25) * (d - 10), y + Math.sin(a + 0.25) * (d - 10), 3, PALETTE.lavender, 1 - ph);
    }
  }
  if (trueHit) {
    // True-impact: a golden star charges over the brawler's head.
    const pulse = 1 + Math.sin(age * 12) * 0.15;
    drawRotatedPixelSprite(ctx, vfx.mochiStar, x, y - r - 12, age * 2, 1.2 * pulse * open);
  }
  // As the stance runs out the bubble tightens and flashes.
  if (k > 0.8) drawTintedPixelRing(ctx, vfx.novaRing, x, y, r * (1 + (k - 0.8) * 4), PALETTE.white, 1 - (k - 0.8) * 5);
  return true;
}

// ============================================================================
// AFTERIMAGES (Phantom Afterimage, Citrus Phantom Combo)
// ============================================================================

export interface AfterimageView {
  sourceId: string;
  x: number;
  y: number;
  radius: number;
  color: string;
  age: number;
  maxLife: number;
  mimicAngle?: number;
}

export function drawMochiAfterimage(ctx: Ctx, sprites: SpriteAtlas, pr: AfterimageView): boolean {
  const fu = mochiFusion(pr.sourceId);
  if (pr.sourceId !== 'lychee_haymaker_wave' && fu?.base !== 'citrus_combo_breaker') return false;
  const vfx = sprites.vfx;
  const fade = clamp((pr.maxLife - pr.age) / 0.25, 0, 1) * clamp(pr.age / 0.1, 0, 1);
  const finisher = fu?.branch === 'B';
  const tint = fu ? (finisher ? PALETTE.butter : PALETTE.peach) : PALETTE.rose;
  const frame = sprites.heroes.mochi_brawler[Math.floor(pr.age * 6) % 2];
  const scale = finisher ? 2.4 : 1.9;
  const flick = 0.75 + 0.15 * Math.sin(pr.age * 30);
  // A see-through tinted clone with a slightly offset echo.
  withAlpha(ctx, fade * 0.35, () => drawPixelSprite(ctx, getTintedSprite(frame, tint), pr.x - 4, pr.y + 1, scale));
  withAlpha(ctx, fade * flick, () => drawPixelSprite(ctx, getTintedSprite(frame, tint), pr.x, pr.y, scale));
  withAlpha(ctx, fade * 0.35, () => drawPixelSprite(ctx, frame, pr.x, pr.y, scale));
  // The clone throws its punch on the pulse.
  const a = pr.mimicAngle ?? 0;
  const t = pr.age - 0.38;
  if (t >= 0) {
    const ph = (t % 0.45) / 0.45;
    if (ph < 0.5) {
      const k = ph / 0.5;
      const reach = Math.min(70, pr.radius * 0.6) * easeOutBack(k);
      const fx = pr.x + Math.cos(a) * reach;
      const fy = pr.y + Math.sin(a) * reach;
      withAlpha(ctx, fade * (1 - k * 0.5), () => {
        drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalFist, PALETTE.outline), fx, fy, a + Math.PI / 2, finisher ? 2.85 : 2.1);
        drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalFist, tint), fx, fy, a + Math.PI / 2, finisher ? 2.6 : 1.9);
        drawRotatedPixelSprite(ctx, vfx.orbitalFist, fx, fy, a + Math.PI / 2, finisher ? 1.5 : 1.1);
      });
      drawTintedPixelRing(ctx, vfx.novaRing, fx, fy, 10 + k * 26, PALETTE.white, fade * (1 - k));
      if (finisher && k > 0.3) withAlpha(ctx, fade * (1 - k), () => drawRotatedPixelSprite(ctx, vfx.mochiStar, fx, fy - 10, k, 2));
    }
  }
  // Citrus slices orbit the combo clones.
  if (fu) {
    for (let i = 0; i < 3; i++) {
      const oa = pr.age * 4 + (i * TAU) / 3;
      drawOutlinedTint(ctx, vfx.projOrbGeneric, pr.x + Math.cos(oa) * 24, pr.y - 6 + Math.sin(oa) * 12, finisher ? PALETTE.butter : PALETTE.peach, 0.45 * fade + 0.01);
    }
  }
  return true;
}

// ============================================================================
// ESCORTS (Taro Leech Bats)
// ============================================================================

export function drawMochiEscortItem(ctx: Ctx, sprites: SpriteAtlas, sourceId: string, x: number, y: number, angle: number, age: number, index: number): boolean {
  if (sourceId !== 'taro_seismic_line') return false;
  const vfx = sprites.vfx;
  const frame = vfx.mochiBat[Math.floor(age * 10 + index) % 2];
  const bob = Math.sin(age * 7 + index * 1.9) * 4;
  const tx = -Math.sin(angle);
  const ty = Math.cos(angle);
  // Dusky taro wisps trail behind each bat.
  for (let g = 3; g >= 1; g--) {
    drawTintedPixelRing(ctx, vfx.zoneFill, x - tx * 11 * g, y - ty * 11 * g + bob, 8 - g * 1.5, PALETTE.lavender, 0.7 - g * 0.15);
  }
  drawPixelSprite(ctx, getTintedSprite(frame, PALETTE.outline), x, y + bob + 1, 2.9);
  drawPixelSprite(ctx, frame, x, y + bob, 2.8);
  // A bite: little red heart drips fall now and then.
  const ph = (age * 1.3 + index * 0.41) % 1;
  if (ph < 0.5) drawTintedPixelRing(ctx, vfx.zoneFill, x, y + bob + 10 + ph * 24, 2.5, BERRY, 1 - ph * 2);
  return true;
}

// ============================================================================
// TETHERS (Blood-Berry Tether, Crimson Leech Tether)
// ============================================================================

export function drawMochiTether(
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
  const fu = mochiFusion(sourceId);
  if (sourceId !== 'mango_salsa_ring' && fu?.base !== 'tropical_brawl_pit') return false;
  const vfx = sprites.vfx;
  const fade = clamp((maxLife - age) / 0.25, 0, 1);
  const reach = clamp(age / 0.18, 0, 1);
  const boss = fu?.branch === 'B';
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  // A wavy berry vine lashes out; berries of juice pulse back along it.
  const segs = 12;
  const amp = boss ? 5 : 7;
  const w = boss ? 9 : 6;
  const pt = (t: number): { x: number; y: number } => {
    const wave = Math.sin(t * 10 - age * 8) * amp * Math.sin(t * Math.PI);
    return { x: x1 + dx * t + nx * wave, y: y1 + dy * t + ny * wave };
  };
  for (const pass of [0, 1]) {
    let prev = pt(0);
    for (let s = 1; s <= segs; s++) {
      const t = (s / segs) * reach;
      const cur = pt(t);
      drawPixelSegment(ctx, vfx.beamBody, prev.x, prev.y, cur.x, cur.y, pass === 0 ? w + 3 : w, pass === 0 ? PALETTE.outline : boss ? PALETTE.coralDark : BERRY, fade);
      prev = cur;
    }
  }
  if (reach >= 1) {
    for (let b = 0; b < (boss ? 4 : 3); b++) {
      const t = 1 - ((age * 1.1 + b / (boss ? 4 : 3)) % 1);
      const p = pt(t);
      drawOutlinedTint(ctx, vfx.projOrbGeneric, p.x, p.y, BERRY, boss ? 0.75 : 0.55);
      drawTintedPixelRing(ctx, vfx.zoneFill, p.x - 1, p.y - 2, 1.5, PALETTE.white, fade);
    }
    // The latch on the enemy throbs.
    const throb = 1 + Math.sin(age * 10) * 0.2;
    drawTintedPixelRing(ctx, vfx.novaRing, x2, y2, (boss ? 24 : 15) * throb, color, fade * 0.85);
    if (boss) drawTintedPixelRing(ctx, vfx.zoneRingDashed, x2, y2, 34, PALETTE.coral, fade * 0.8, age * 2);
  }
  return true;
}

// ============================================================================
// HIT SIGNATURES
// ============================================================================

const MOCHI_HIT_SIGNATURES: Readonly<Record<string, HitSignature>> = {
  whipped_knuckles: { colors: [PALETTE.white, PALETTE.coralLight], shape: 'puff', count: 2, gravity: -30, sizeMin: 6, sizeMax: 10 },
  caramel_uppercut: { colors: [CARAMEL, PALETTE.cream], shape: 'square', count: 3, gravity: 200, sizeMin: 3, sizeMax: 5 },
  berry_dropkick: { colors: [BERRY, PALETTE.butter], shape: 'square', count: 2, gravity: 180, sizeMin: 3, sizeMax: 5 },
  tapioca_stomp: { colors: [PALETTE.slateDark, PALETTE.cream], shape: 'debris', count: 2, gravity: 220, sizeMin: 3, sizeMax: 6 },
  dough_hook: { colors: [PALETTE.cream, PALETTE.white], shape: 'puff', count: 1, gravity: -20, sizeMin: 6, sizeMax: 9 },
  jam_knuckle_aura: { colors: [BERRY, PALETTE.coralLight], shape: 'square', count: 2, gravity: 180, sizeMin: 3, sizeMax: 5 },
  matcha_palm: { colors: [MATCHA, PALETTE.mintLight], shape: 'debris', count: 2, gravity: 120, sizeMin: 3, sizeMax: 5 },
  red_bean_smash: { colors: [PALETTE.coralDark, PALETTE.coral], shape: 'debris', count: 3, gravity: 260, sizeMin: 3, sizeMax: 6 },
  sesame_flurry: { colors: [PALETTE.cream, PALETTE.slateDark], shape: 'square', count: 2, gravity: 200, sizeMin: 2, sizeMax: 3 },
  sprinkle_chakram: { colors: [PALETTE.rose, PALETTE.mint, PALETTE.butter, PALETTE.babyBlue], shape: 'square', count: 3, gravity: 160, sizeMin: 2, sizeMax: 4 },
  lychee_haymaker_wave: { colors: [PALETTE.rose, PALETTE.white], shape: 'spark', count: 2, gravity: 0, sizeMin: 3, sizeMax: 6 },
  taro_seismic_line: { colors: [PALETTE.lavender, BERRY], shape: 'square', count: 2, gravity: 140, sizeMin: 2, sizeMax: 4 },
  mango_salsa_ring: { colors: [BERRY, PALETTE.coralLight], shape: 'puff', count: 1, gravity: -20, sizeMin: 5, sizeMax: 8 },
  syrup_counter: { colors: [CARAMEL, PALETTE.butter], shape: 'puff', count: 2, gravity: -20, sizeMin: 6, sizeMax: 10 },
};

const MOCHI_FUSION_HIT_SOURCE: Readonly<Record<string, string>> = {
  mochi_haymaker: 'caramel_uppercut',
  crimson_meteor_drop: 'tapioca_stomp',
  glazed_cyclone: 'jam_knuckle_aura',
  azuki_cataclysm: 'red_bean_smash',
  sticky_ring_brawl: 'syrup_counter',
  shortcake_bastion: 'sprinkle_chakram',
  citrus_combo_breaker: 'lychee_haymaker_wave',
  tropical_brawl_pit: 'mango_salsa_ring',
};

export function getMochiHitSignature(sourceId: string | undefined): HitSignature | undefined {
  if (!sourceId) return undefined;
  const fu = mochiFusion(sourceId);
  return MOCHI_HIT_SIGNATURES[fu ? MOCHI_FUSION_HIT_SOURCE[fu.base] : sourceId];
}
