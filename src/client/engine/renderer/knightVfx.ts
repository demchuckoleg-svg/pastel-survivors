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
  type MageProjectileView,
  type MageStrikeView,
} from './mageVfx';
import { type FusionRef, type TripwireView } from './rangerVfx';

/**
 * High-graphics-only Knight ability polish. Same contract as `mageVfx.ts`: stateless,
 * age-driven, screen-space, and only called on `high` graphics. Each `draw*` returns true
 * when it fully replaced the Medium visual, false to fall back to it.
 */

const CHOCOLATE = '#8a5a44';
const CARAMEL = '#d99a4e';
const GOLD = '#f5c84c';

const KNIGHT_SOURCES = new Set<string>([
  'greatsword_cleave',
  'orbiting_blades',
  'shield_bash',
  'shockwave_stomp',
  'spinning_axe',
  'chain_flail',
  'ground_slam',
  'holy_hammer',
  'spear_thrust',
  'blade_dash',
  'waffle_bulwark',
  'caramel_lance_volley',
  'gingerbread_sentry',
  'choco_bell_chime',
]);

const KNIGHT_FUSIONS = new Set<string>([
  'whirlwind_tempest',
  'bastion_quake',
  'reapers_pendulum',
  'divine_judgment',
  'valkyrie_blitz',
  'tiramisu_fortress',
  'royal_glaze_barrage',
  'biscuit_battalion',
]);

export function knightFusion(sourceId: string | undefined): FusionRef | null {
  if (!sourceId) return null;
  const m = /^(.*)_(a|b)$/.exec(sourceId);
  const base = m ? m[1] : sourceId;
  if (!KNIGHT_FUSIONS.has(base)) return null;
  return { base, branch: m && m[2] === 'b' ? 'B' : 'A', bare: !m };
}

export function isKnightVfxSource(sourceId: string | undefined): boolean {
  return sourceId !== undefined && (KNIGHT_SOURCES.has(sourceId) || knightFusion(sourceId) !== null);
}

/** Points on a circle arc, for drawing smears and shockwaves out of short segments. */
function arcPoints(cx: number, cy: number, r: number, a0: number, a1: number, n: number): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return pts;
}

function strokeArc(ctx: Ctx, sprites: SpriteAtlas, pts: Array<{ x: number; y: number }>, w: number, color: string, alpha: number): void {
  for (let i = 1; i < pts.length; i++) {
    drawPixelSegment(ctx, sprites.vfx.beamBody, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, w, color, alpha, 16);
  }
}

// ============================================================================
// MELEE ARCS (Choco-Mace Cleave, Wafer Aegis)
// ============================================================================

export interface MeleeArcView {
  sourceId: string;
  visualKind: string;
  angle: number;
  arcSpread: number;
  radius: number;
  color: string;
  age: number;
  maxLife: number;
  /** Screen-space swing origin (player position plus any forward offset). */
  x: number;
  y: number;
}

export function drawKnightMeleeArc(ctx: Ctx, sprites: SpriteAtlas, m: MeleeArcView): boolean {
  if (m.sourceId !== 'greatsword_cleave' && m.sourceId !== 'shield_bash') return false;
  const vfx = sprites.vfx;
  const k = clamp(m.age / Math.max(0.05, m.maxLife), 0, 1);
  const r = clamp(m.radius, 40, 140);

  if (m.sourceId === 'greatsword_cleave') {
    // The mace sweeps across the arc leaving a chocolate smear with a bright leading edge.
    const sweep = clamp(k / 0.55, 0, 1);
    const eased = 1 - (1 - sweep) * (1 - sweep);
    const half = m.arcSpread / 2;
    const a0 = m.angle - half;
    const lead = a0 + m.arcSpread * eased;
    const fade = clamp((1 - k) / 0.45, 0, 1);
    if (lead > a0 + 0.02) {
      const n = Math.max(3, Math.round(((lead - a0) / m.arcSpread) * 12));
      strokeArc(ctx, sprites, arcPoints(m.x, m.y, r * 0.72, a0, lead, n), r * 0.5 + 6, PALETTE.outline, fade * 0.55);
      strokeArc(ctx, sprites, arcPoints(m.x, m.y, r * 0.72, a0, lead, n), r * 0.5, CHOCOLATE, fade * 0.8);
      strokeArc(ctx, sprites, arcPoints(m.x, m.y, r * 0.82, a0 + (lead - a0) * 0.35, lead, n), r * 0.2, PALETTE.peach, fade);
      strokeArc(ctx, sprites, arcPoints(m.x, m.y, r * 0.95, a0 + (lead - a0) * 0.6, lead, n), 4, PALETTE.white, fade);
    }
    if (sweep < 1) {
      drawRotatedPixelSprite(ctx, vfx.orbitalGreatsword, m.x + Math.cos(lead) * r * 0.62, m.y + Math.sin(lead) * r * 0.62, lead + Math.PI / 2, 2.2);
    }
    // Chocolate crumbs fly off the end of the swing.
    if (sweep >= 1) {
      const t = (k - 0.55) / 0.45;
      for (let i = 0; i < 6; i++) {
        const a = m.angle + half * (0.4 + hash01(i * 1.7) * 0.6) * (i % 2 ? 1 : -1);
        const d = r * (0.8 + t * 0.5);
        withAlpha(ctx, 1 - t, () => {
          drawPixelSprite(ctx, getTintedSprite(vfx.particleDebris, i % 2 ? CHOCOLATE : PALETTE.peach), m.x + Math.cos(a) * d, m.y + Math.sin(a) * d + t * t * 20, 0.6);
        });
      }
    }
    return true;
  }

  // Wafer Aegis: the wafer shield thrusts out, then a shockwave arc rolls ahead of it.
  const thrust = clamp(k / 0.35, 0, 1);
  const out = easeOutBack(thrust) * r * 0.45;
  const sx = m.x + Math.cos(m.angle) * out;
  const sy = m.y + Math.sin(m.angle) * out;
  for (let w = 0; w < 2; w++) {
    const wk = clamp((k - 0.2 - w * 0.15) / 0.6, 0, 1);
    if (wk <= 0 || wk >= 1) continue;
    const pts = arcPoints(m.x, m.y, r * (0.55 + wk * 0.7), m.angle - 0.8, m.angle + 0.8, 8);
    strokeArc(ctx, sprites, pts, 9 * (1 - wk) + 3, PALETTE.outline, (1 - wk) * 0.6);
    strokeArc(ctx, sprites, pts, 7 * (1 - wk) + 2, w ? PALETTE.white : PALETTE.babyBlue, 1 - wk);
  }
  withAlpha(ctx, clamp((1 - k) / 0.3, 0, 1), () => {
    drawRotatedPixelSprite(ctx, vfx.knightShield, sx, sy, m.angle + Math.PI / 2, 2.2);
  });
  if (thrust < 1) drawSparkle(ctx, sprites, sx + Math.cos(m.angle) * 12, sy + Math.sin(m.angle) * 12, 1.2 * (1 - thrust), PALETTE.white, 1);
  return true;
}

// ============================================================================
// NOVAS (Pudding Stomp, Pudding Quake)
// ============================================================================

/** Adds the pudding jiggle and splash on top of the base nova ring. */
export function decorateKnightNova(ctx: Ctx, sprites: SpriteAtlas, sourceId: string, x: number, y: number, radius: number, age: number, maxLife: number): void {
  const fu = knightFusion(sourceId);
  if (sourceId !== 'shockwave_stomp' && fu?.base !== 'bastion_quake') return;
  const vfx = sprites.vfx;
  const k = clamp(age / Math.max(0.05, maxLife), 0, 1);
  const fade = 1 - k;
  // Jiggling pudding ring: squashes horizontally and vertically out of phase.
  const wob = Math.sin(age * 38) * 0.08 * fade;
  const ringCol = fu?.branch === 'B' ? PALETTE.butter : CARAMEL;
  drawTintedPixelRing(ctx, vfx.novaRing, x, y, radius * (0.82 + wob), ringCol, fade * 0.9);
  drawTintedPixelRing(ctx, vfx.novaRing, x, y, radius * (0.6 - wob), PALETTE.cream, fade * 0.7);
  // Pudding and caramel droplets splash out from the ring and fall.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + hash01(i) * 0.5;
    const d = radius * (0.85 + hash01(i * 2.3) * 0.2);
    const hop = Math.sin(k * Math.PI) * (14 + hash01(i * 5) * 12);
    drawTintedPixelRing(ctx, vfx.zoneFill, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.62 - hop, 4, i % 3 === 0 ? CARAMEL : PALETTE.butter, fade);
  }
  if (fu?.branch === 'B') {
    // Wafer Rally Stomp: little wafer shields pop up around the ring for allies.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + age * 0.8;
      withAlpha(ctx, fade, () => {
        drawPixelSprite(ctx, vfx.knightShield, x + Math.cos(a) * radius * 0.7, y + Math.sin(a) * radius * 0.45 - 10 * Math.sin(k * Math.PI), 1.1);
      });
    }
  } else if (fu) {
    // Flan Tremor: a cracked caramel glaze across the ground.
    withAlpha(ctx, fade, () => drawPixelSprite(ctx, getTintedSprite(vfx.mageCrack, CARAMEL), x, y + 4, 2.2));
  }
}

// ============================================================================
// ORBITALS (Orbiting Churros, Licorice Flail, Churro Whirlwind)
// ============================================================================

export function drawKnightOrbitItem(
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
  const vfx = sprites.vfx;
  const fu = knightFusion(sourceId);
  const tx = -Math.sin(angle);
  const ty = Math.cos(angle);
  if (sourceId === 'orbiting_blades') {
    // Churros with a cinnamon-sugar trail along the orbit.
    for (let g = 3; g >= 1; g--) {
      drawTintedPixelRing(ctx, vfx.zoneFill, x - tx * 9 * g, y - ty * 9 * g, 6 - g, g % 2 ? PALETTE.peachDark : PALETTE.cream, 0.55 - g * 0.12);
    }
    drawRotatedPixelSprite(ctx, vfx.knightChurro, x, y, angle + Math.PI / 2, clamp((itemRadius * 2.2) / 16, 1.6, 2.4));
    return true;
  }
  if (sourceId === 'chain_flail') {
    // Twisted licorice rope from the knight to a spiked candy flail with a motion smear.
    drawPixelSegment(ctx, vfx.beamBody, cx, cy, x, y, 7, PALETTE.outline, 0.95, 12);
    drawPixelSegment(ctx, vfx.mageTaffySegment, cx, cy, x, y, 6, PALETTE.lavenderDark, 1, 8);
    for (let g = 3; g >= 1; g--) {
      withAlpha(ctx, 0.35 - g * 0.08, () => {
        drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalFlail, PALETTE.lavender), x - tx * 10 * g, y - ty * 10 * g, angle * 2, 1.8);
      });
    }
    drawRotatedPixelSprite(ctx, vfx.orbitalFlail, x, y, angle * 2, clamp((itemRadius * 1.3) / 16, 1.6, 2.4));
    return true;
  }
  if (fu?.base === 'whirlwind_tempest') {
    // Churro Whirlwind. A: cinnamon wind streaks behind every greatsword. B: crunch sparks off fewer, bigger blades.
    const big = fu.branch === 'B';
    for (let g = 4; g >= 1; g--) {
      const gx = x - tx * 10 * g;
      const gy = y - ty * 10 * g;
      drawPixelSegment(ctx, vfx.beamCore, gx, gy, gx - tx * 10, gy - ty * 10, 4, big ? PALETTE.butter : PALETTE.peachDark, 0.5 - g * 0.1);
    }
    drawRotatedPixelSprite(ctx, getTintedSprite(vfx.orbitalGreatsword, big ? PALETTE.butterDark : PALETTE.peach), x + 2, y + 2, angle + Math.PI / 2, big ? 2.5 : 2.1);
    drawRotatedPixelSprite(ctx, vfx.orbitalGreatsword, x, y, angle + Math.PI / 2, big ? 2.4 : 2.0);
    if (big && hash01(Math.floor(age * 16) + index) > 0.6) drawSparkle(ctx, sprites, x + tx * 10, y + ty * 10, 0.8, PALETTE.white, 1);
    return true;
  }
  return false;
}

// ============================================================================
// PROJECTILES (Pretzel Axe, Shortbread Dash, Pretzel Pendulum, Biscotti Blitz)
// ============================================================================

export interface KnightProjectileView extends MageProjectileView {
  kind?: string;
  color?: string;
  /** Screen-space owner position, for tethered projectiles. */
  ownerX?: number;
  ownerY?: number;
}

export function drawKnightProjectile(ctx: Ctx, sprites: SpriteAtlas, p: KnightProjectileView): boolean {
  const vfx = sprites.vfx;
  const speed = Math.hypot(p.vx, p.vy);
  const dirX = speed > 1 ? p.vx / speed : Math.cos(p.rotation);
  const dirY = speed > 1 ? p.vy / speed : Math.sin(p.rotation);
  const heading = Math.atan2(dirY, dirX);
  const fu = knightFusion(p.sourceId);

  if (p.sourceId === 'spinning_axe' || fu?.base === 'reapers_pendulum') {
    // Pretzel Axe: rotational ghosts and salt specks; the pendulum forks add a licorice tether.
    const pend = fu?.base === 'reapers_pendulum';
    const cake = fu?.branch === 'B';
    if (pend && p.ownerX !== undefined && p.ownerY !== undefined) {
      drawPixelSegment(ctx, vfx.beamBody, p.ownerX, p.ownerY, p.x, p.y, 7, PALETTE.outline, 0.9, 12);
      drawPixelSegment(ctx, vfx.mageTaffySegment, p.ownerX, p.ownerY, p.x, p.y, 6, undefined, 0.95, 8);
    }
    const spin = p.age * (cake ? 12 : 16);
    const scale = cake ? 3 : clamp(p.scale, 2, 2.6);
    const img = sprites.projectiles.axe;
    for (let g = 3; g >= 1; g--) {
      withAlpha(ctx, 0.4 - g * 0.1, () => {
        drawRotatedPixelSprite(ctx, getTintedSprite(img, cake ? PALETTE.rose : PALETTE.peachDark), p.x, p.y, spin - g * 0.45, scale);
      });
    }
    drawRotatedPixelSprite(ctx, img, p.x, p.y, spin, scale);
    if (cake) {
      // Layer Cake Cleaver: frosting layers ring the blade.
      drawTintedPixelRing(ctx, vfx.zoneRingSolid, p.x, p.y, 20 * scale * 0.5, PALETTE.rose, 0.7, spin * 0.5);
      drawTintedPixelRing(ctx, vfx.zoneRingDashed, p.x, p.y, 14 * scale * 0.5, PALETTE.cream, 0.8, -spin * 0.5);
    }
    for (let s = 0; s < 3; s++) {
      const a = spin + (s * TAU) / 3;
      withAlpha(ctx, 0.9, () => drawPixelSprite(ctx, getTintedSprite(vfx.particleDebris, PALETTE.white), p.x + Math.cos(a) * 18, p.y + Math.sin(a) * 18, 0.35));
    }
    return true;
  }

  if (p.sourceId === 'blade_dash') {
    // Shortbread Dash: a shortbread cookie slash with afterimages and crumbs.
    const scale = clamp((p.radius * 1.0) / 16, 1.6, 2.6);
    for (let g = 3; g >= 1; g--) {
      withAlpha(ctx, 0.45 - g * 0.1, () => {
        drawRotatedPixelSprite(ctx, getTintedSprite(vfx.projDashSlash, PALETTE.butter), p.x - dirX * 14 * g, p.y - dirY * 14 * g, heading, scale * (1 - g * 0.08));
      });
    }
    drawRotatedPixelSprite(ctx, getTintedSprite(vfx.projDashSlash, PALETTE.rose), p.x, p.y, heading, scale);
    drawRotatedPixelSprite(ctx, vfx.knightShortbread, p.x + dirX * 6, p.y + dirY * 6, p.age * 10, 1.6);
    for (let c = 0; c < 4; c++) {
      const back = 18 + c * 12;
      const side = (hash01(c * 3.7) - 0.5) * 18;
      drawPixelSprite(ctx, getTintedSprite(vfx.particleDebris, PALETTE.butterDark), p.x - dirX * back - dirY * side, p.y - dirY * back + dirX * side + c * 2, 0.45);
    }
    return true;
  }

  if (fu?.base === 'valkyrie_blitz') {
    const img = sprites.projectiles.spear;
    if (fu.branch === 'A') {
      // Fruit Skewer Tempest: a biscotti skewer threaded with berries and a glaze streak.
      drawPixelSegment(ctx, vfx.beamBody, p.x - dirX * 60, p.y - dirY * 60, p.x, p.y, 10, PALETTE.rose, 0.35);
      drawPixelSegment(ctx, vfx.beamCore, p.x - dirX * 40, p.y - dirY * 40, p.x, p.y, 4, PALETTE.white, 0.6);
      drawRotatedPixelSprite(ctx, img, p.x, p.y, heading, 2.3);
      const fruit = [PALETTE.coral, PALETTE.mint, PALETTE.butter];
      for (let f = 0; f < 3; f++) {
        drawOutlinedTint(ctx, vfx.projOrbGeneric, p.x - dirX * (6 + f * 9), p.y - dirY * (6 + f * 9), fruit[f], 0.6);
      }
      return true;
    }
    // Golden Wafer Lance: a gilded lance with a long light streak and a glinting tip.
    drawPixelSegment(ctx, vfx.beamBody, p.x - dirX * 90, p.y - dirY * 90, p.x, p.y, 16, GOLD, 0.3);
    drawPixelSegment(ctx, vfx.beamCore, p.x - dirX * 70, p.y - dirY * 70, p.x, p.y, 6, PALETTE.white, 0.75);
    drawRotatedPixelSprite(ctx, getTintedSprite(img, GOLD), p.x, p.y, heading, 2.8);
    drawSparkle(ctx, sprites, p.x + dirX * 16, p.y + dirY * 16, 1 + 0.4 * Math.sin(p.age * 30), PALETTE.white, 1);
    return true;
  }
  return false;
}

// ============================================================================
// BEAMS (Biscotti Spear)
// ============================================================================

export function drawKnightBeam(
  ctx: Ctx,
  sprites: SpriteAtlas,
  sourceId: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  _color: string,
  age: number,
  maxLife: number
): boolean {
  if (sourceId !== 'spear_thrust') return false;
  const vfx = sprites.vfx;
  const k = clamp(age / Math.max(0.05, maxLife), 0, 1);
  // Lunge out fast with a little overshoot, then pull back.
  const reach = k < 0.45 ? easeOutBack(k / 0.45) : 1 - ((k - 0.45) / 0.55) * 0.35;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const tx = x1 + dx * reach;
  const ty = y1 + dy * reach;
  const fade = clamp((1 - k) / 0.3, 0, 1);
  const w = clamp(width, 10, 30);
  // Wind-cut wedge and speed lines along the thrust.
  drawPixelSegment(ctx, vfx.beamBody, x1, y1, tx, ty, w * 1.4, PALETTE.mintLight, fade * 0.35);
  for (let s = -1; s <= 1; s += 2) {
    const o = s * w * 0.6;
    drawPixelSegment(ctx, vfx.beamCore, x1 - uy * o + ux * len * 0.2, y1 + ux * o + uy * len * 0.2, tx - uy * o - ux * 12, ty + ux * o - uy * 12, 2, PALETTE.white, fade * 0.8);
  }
  // Biscotti shaft with almond specks.
  drawPixelSegment(ctx, vfx.beamBody, x1, y1, tx - ux * 10, ty - uy * 10, 9, PALETTE.outline, fade);
  drawPixelSegment(ctx, vfx.beamBody, x1, y1, tx - ux * 10, ty - uy * 10, 6, PALETTE.butterDark, fade);
  for (let d = 10; d < len * reach - 16; d += 13) {
    drawPixelSprite(ctx, getTintedSprite(vfx.particleDebris, PALETTE.peachDark), x1 + ux * d, y1 + uy * d, 0.3);
  }
  withAlpha(ctx, fade, () => drawRotatedPixelSprite(ctx, sprites.projectiles.spear, tx, ty, Math.atan2(uy, ux), 2.2));
  if (k < 0.5) drawSparkle(ctx, sprites, tx + ux * 10, ty + uy * 10, 1.2 * (1 - k * 2), PALETTE.white, 1);
  return true;
}

// ============================================================================
// STRIKES (Fudge Slam, Meringue Hammer, Divine Meringue)
// ============================================================================

function isHammer(s: MageStrikeView): boolean {
  return s.sourceId === 'holy_hammer' || knightFusion(s.sourceId)?.base === 'divine_judgment';
}

export function decorateKnightStrikeGround(ctx: Ctx, sprites: SpriteAtlas, s: MageStrikeView): void {
  const vfx = sprites.vfx;
  if (s.sourceId === 'ground_slam' && s.elapsed >= s.delay) {
    // A fudge splat crater that cools and fades.
    const t = s.elapsed - s.delay;
    const linger = clamp(1 - t / Math.max(0.05, s.lingerTime + 0.3), 0, 1);
    const grow = easeOutBack(clamp(t / 0.15, 0, 1));
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, s.radius * 0.9 * grow, CHOCOLATE, linger * 0.55);
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x - 6, s.y - 4, s.radius * 0.4 * grow, PALETTE.peachDark, linger * 0.5);
    withAlpha(ctx, linger, () => drawPixelSprite(ctx, getTintedSprite(vfx.mageCrack, PALETTE.outline), s.x, s.y, 2.4));
    return;
  }
  if (isHammer(s) && s.elapsed < s.delay) {
    // A column of light marks where the hammer will land.
    const p = clamp(s.elapsed / Math.max(0.01, s.delay), 0, 1);
    const fu = knightFusion(s.sourceId);
    const col = fu?.branch === 'B' ? PALETTE.peachDark : GOLD;
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, s.radius * (0.3 + 0.5 * p), col, 0.25 + 0.2 * p);
  }
}

export function drawKnightStrike(ctx: Ctx, sprites: SpriteAtlas, s: MageStrikeView): boolean {
  const vfx = sprites.vfx;
  if (s.sourceId === 'ground_slam') {
    if (s.elapsed < s.delay) return true;
    // Fudge chunks fly up out of the impact and fall back.
    const t = s.elapsed - s.delay;
    const k = clamp(t / 0.5, 0, 1);
    if (k < 1) {
      drawTintedPixelRing(ctx, vfx.novaRing, s.x, s.y, s.radius * (0.5 + 0.6 * k), PALETTE.white, 1 - k);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + hash01(i * 1.3) * 0.4;
        const d = s.radius * (0.3 + 0.7 * k);
        const up = Math.sin(k * Math.PI) * (20 + hash01(i * 2.9) * 18);
        withAlpha(ctx, 1 - k * 0.6, () => {
          drawRotatedPixelSprite(ctx, getTintedSprite(vfx.particleDebris, i % 2 ? CHOCOLATE : PALETTE.peachDark), s.x + Math.cos(a) * d, s.y + Math.sin(a) * d * 0.6 - up, k * 8 + i, 0.9);
        });
      }
    }
    return true;
  }
  if (!isHammer(s)) return false;
  const fu = knightFusion(s.sourceId);
  const divine = !!fu;
  const cathedral = fu?.branch === 'B';
  const col = cathedral ? PALETTE.peachDark : GOLD;
  const img = sprites.projectiles.hammer;
  if (s.elapsed < s.delay) {
    const p = clamp(s.elapsed / Math.max(0.01, s.delay), 0, 1);
    const drop = (1 - p * p) * 240;
    const scale = divine ? 2.6 : 2.1;
    // Light pillar from the sky, hammer spinning down inside it with a meringue halo.
    drawPixelSegment(ctx, vfx.beamBody, s.x, s.y - 300, s.x, s.y, (divine ? 34 : 24) * (0.5 + p * 0.5), col, 0.18 + p * 0.2);
    drawTintedPixelRing(ctx, vfx.zoneRingDashed, s.x, s.y - drop, 18 * scale * 0.55, PALETTE.white, 0.8, p * 6);
    drawRotatedPixelSprite(ctx, img, s.x, s.y - drop, Math.sin(p * 9) * 0.4, scale);
    return true;
  }
  const t = s.elapsed - s.delay;
  const k = clamp(t / 0.45, 0, 1);
  if (k >= 1) return true;
  // Meringue puffs burst around the impact; the divine forks add wings or a gingerbread cross.
  drawTintedPixelRing(ctx, vfx.novaRing, s.x, s.y, s.radius * (0.4 + 0.8 * k), col, 1 - k);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const d = s.radius * (0.35 + 0.55 * k);
    drawTintedPixelRing(ctx, vfx.zoneFill, s.x + Math.cos(a) * d, s.y + Math.sin(a) * d * 0.7 - k * 8, 8 * (1 - k * 0.5), PALETTE.white, (1 - k) * 0.9);
  }
  withAlpha(ctx, 1 - k, () => drawRotatedPixelSprite(ctx, img, s.x, s.y - 8, 0, divine ? 2.6 : 2.1));
  if (fu && !cathedral) {
    for (const side of [-1, 1]) {
      for (let f = 0; f < 3; f++) {
        drawSparkle(ctx, sprites, s.x + side * (18 + f * 12 + k * 16), s.y - 20 - f * 6 - k * 10, 0.9 - f * 0.15, PALETTE.white, 1 - k);
      }
    }
  }
  if (cathedral) {
    drawPixelSegment(ctx, vfx.beamBody, s.x, s.y - 70, s.x, s.y + 20, 14 * (1 - k), PALETTE.butter, 1 - k);
    drawPixelSegment(ctx, vfx.beamBody, s.x - 36, s.y - 36, s.x + 36, s.y - 36, 14 * (1 - k), PALETTE.butter, 1 - k);
  }
  return true;
}

// ============================================================================
// BARRICADES (Nougat Barricade, Tiramisu Fortress)
// ============================================================================

export function drawKnightBarricade(ctx: Ctx, sprites: SpriteAtlas, tr: TripwireView): boolean {
  const fu = knightFusion(tr.sourceId);
  if (tr.variant !== 'barricade' || (tr.sourceId !== 'waffle_bulwark' && fu?.base !== 'tiramisu_fortress')) return false;
  const vfx = sprites.vfx;
  const dx = tr.x2 - tr.x1;
  const dy = tr.y2 - tr.y1;
  const len = Math.hypot(dx, dy);
  if (len < 1) return true;
  const ux = dx / len;
  const uy = dy / len;
  const step = 20;
  const n = Math.max(2, Math.round(len / step));
  const fade = clamp((tr.maxLife - tr.age) / 0.4, 0, 1);
  const tiramisu = !!fu;
  const mirror = fu?.branch === 'B';
  // Facing side: the wall faces away from where it was built, roughly perpendicular.
  const nx = -uy;
  const ny = ux;
  for (let i = 0; i <= n; i++) {
    // Blocks pop up from the ground one after another.
    const rise = easeOutBack(clamp((tr.age - i * 0.03) / 0.22, 0, 1));
    if (rise <= 0) continue;
    const bx = tr.x1 + ux * (i * len) / n;
    const by = tr.y1 + uy * (i * len) / n;
    // The last moments: blocks crumble and sink.
    const sink = (1 - fade) * 10;
    withAlpha(ctx, fade, () => {
      drawPixelShadow(ctx, 'small', bx, by + 10, 1.2, 0.5);
      const img = tiramisu ? getTintedSprite(vfx.knightWaffle, mirror ? PALETTE.babyBlueLight : CHOCOLATE) : vfx.knightWaffle;
      if (tiramisu) drawSquashedSprite(ctx, getTintedSprite(vfx.knightWaffle, PALETTE.outline), bx, by - 8 * rise + sink, 2.1, 2.3 * rise);
      drawSquashedSprite(ctx, img, bx, by - 8 * rise + sink, 1.9, 2.1 * rise);
      if (tiramisu && !mirror) {
        // Cocoa-dusted cream layer on top.
        drawPixelSegment(ctx, vfx.beamBody, bx - 9, by - 18 * rise + sink, bx + 9, by - 18 * rise + sink, 5, PALETTE.cream, 1);
      }
    });
  }
  if (fu?.branch === 'A') {
    // Spiked Wafer Ring: wafer spikes on both faces.
    for (let i = 0; i < n; i++) {
      const bx = tr.x1 + ux * ((i + 0.5) * len) / n;
      const by = tr.y1 + uy * ((i + 0.5) * len) / n;
      for (const s of [-1, 1]) {
        withAlpha(ctx, fade, () => {
          drawRotatedPixelSprite(ctx, getTintedSprite(vfx.earthSpike, PALETTE.butterDark), bx + nx * s * 16, by + ny * s * 16 - 6, Math.atan2(ny * s, nx * s) + Math.PI / 2, 0.9);
        });
      }
    }
  }
  if (mirror) {
    // Mirror Bulwark: a glossy sheen sweeps along the wall.
    const t = (tr.age * 0.7) % 1;
    const sx = tr.x1 + dx * t;
    const sy = tr.y1 + dy * t;
    drawPixelSegment(ctx, vfx.beamCore, sx - nx * 4 - 6, sy - ny * 4 - 22, sx + nx * 4 + 6, sy + ny * 4 + 2, 6, PALETTE.white, fade * 0.85);
    drawSparkle(ctx, sprites, sx, sy - 18, 0.9, PALETTE.white, fade);
  }
  return true;
}

// ============================================================================
// BOULDERS (Rolling Jawbreaker, Royal Siege Boulder)
// ============================================================================

export function drawKnightBoulder(
  ctx: Ctx,
  sprites: SpriteAtlas,
  sourceId: string,
  x: number,
  y: number,
  vx: number,
  vy: number,
  radius: number,
  rotation: number,
  age: number
): boolean {
  const fu = knightFusion(sourceId);
  if (sourceId !== 'caramel_lance_volley' && fu?.base !== 'royal_glaze_barrage') return false;
  const vfx = sprites.vfx;
  const speed = Math.hypot(vx, vy) || 1;
  const ux = vx / speed;
  const uy = vy / speed;
  const scale = clamp((radius * 2) / 12, 2, 6);
  drawPixelShadow(ctx, radius >= 30 ? 'large' : 'medium', x, y + radius * 0.7, scale * 0.55, 0.75);
  // Dust puffs kicked up behind it.
  for (let d = 0; d < 4; d++) {
    const t = (age * 3 + d / 4) % 1;
    drawTintedPixelRing(ctx, vfx.zoneFill, x - ux * radius * (1 + t * 1.5) + (hash01(d) - 0.5) * 10, y - uy * radius * (1 + t * 1.5) + radius * 0.5 - t * 10, 6 + t * 10, PALETTE.creamDark, 0.5 * (1 - t));
  }
  // Rolling caramel ball: concentric caramel rings that spin as it rolls.
  const roll = rotation + age * (speed / Math.max(10, radius));
  const ball = getTintedSprite(vfx.rangerJawbreaker, CARAMEL);
  drawRotatedPixelSprite(ctx, getTintedSprite(vfx.rangerJawbreaker, PALETTE.outline), x, y, roll, scale * 1.08);
  drawRotatedPixelSprite(ctx, ball, x, y, roll, scale);
  withAlpha(ctx, 0.55, () => drawRotatedPixelSprite(ctx, getTintedSprite(vfx.zoneVortex, PALETTE.butter), x, y, roll, scale * 0.6));
  if (fu) {
    // Royal glaze: pink icing drips over the top, sprinkles on the boss fork.
    const g = fu.branch === 'B';
    for (let i = 0; i < 5; i++) {
      const a = Math.PI + (i / 4) * Math.PI;
      const drip = 4 + Math.sin(age * 4 + i) * 2;
      drawTintedPixelRing(ctx, vfx.zoneFill, x + Math.cos(a) * radius * 0.7, y + Math.sin(a) * radius * 0.6 + drip, radius * 0.22, PALETTE.rose, 1);
    }
    if (g) {
      for (let i = 0; i < 6; i++) {
        const a = roll + (i / 6) * TAU;
        drawPixelSprite(ctx, getTintedSprite(vfx.rangerSprinkle, [PALETTE.mint, PALETTE.butter, PALETTE.babyBlue][i % 3]), x + Math.cos(a) * radius * 0.45, y + Math.sin(a) * radius * 0.45, 1);
      }
      const r = (age * 1.5) % 1;
      drawTintedPixelRing(ctx, vfx.novaRing, x, y + radius * 0.6, radius * (1 + r), PALETTE.creamDark, 0.6 * (1 - r));
    }
  }
  drawSparkle(ctx, sprites, x - radius * 0.35, y - radius * 0.45, 0.8, PALETTE.white, 0.9);
  return true;
}

// ============================================================================
// BANNERS (Waffle Rally Banner, Royal Aegis Banner)
// ============================================================================

export interface BannerView {
  sourceId: string;
  variant: string;
  x: number;
  y: number;
  radius: number;
  color: string;
  age: number;
  maxLife: number;
  pulseTimer: number;
  pulseInterval: number;
}

export function drawKnightBanner(ctx: Ctx, sprites: SpriteAtlas, b: BannerView): boolean {
  const fu = knightFusion(b.sourceId);
  if (b.variant !== 'banner' || (b.sourceId !== 'gingerbread_sentry' && fu?.base !== 'biscuit_battalion')) return false;
  const vfx = sprites.vfx;
  const plant = easeOutBack(clamp(b.age / 0.3, 0, 1));
  const dome = fu?.branch === 'B';
  const taunt = fu?.branch === 'A';
  const col = dome ? PALETTE.babyBlue : taunt ? PALETTE.coral : PALETTE.peachDark;
  // Aura and a pulse ring each time it fires.
  const sincePulse = b.pulseInterval - b.pulseTimer;
  const pk = clamp(sincePulse / 0.45, 0, 1);
  drawTintedPixelRing(ctx, vfx.zoneFill, b.x, b.y, b.radius * plant, b.color, 0.14);
  drawTintedPixelRing(ctx, vfx.zoneRingDashed, b.x, b.y, b.radius * plant, PALETTE.butter, 0.75, b.age * 0.5);
  if (pk < 1) drawTintedPixelRing(ctx, vfx.novaRing, b.x, b.y, b.radius * (0.2 + 0.8 * pk), taunt ? PALETTE.coral : PALETTE.white, 1 - pk);
  if (dome) {
    // Aegis Sanctuary Dome: a shimmering bubble with a sheen.
    drawTintedPixelRing(ctx, vfx.zoneFill, b.x, b.y - 4, b.radius * 0.55 * plant, PALETTE.babyBlueLight, 0.22);
    drawTintedPixelRing(ctx, vfx.zoneRingSolid, b.x, b.y - 4, b.radius * 0.55 * plant, PALETTE.white, 0.55);
    const sa = b.age * 1.4;
    drawSparkle(ctx, sprites, b.x + Math.cos(sa) * b.radius * 0.4, b.y - 4 + Math.sin(sa) * b.radius * 0.25 - 20, 1, PALETTE.white, 0.9);
  }
  // Pole drops in; the cloth waves column by column.
  const poleTop = b.y - 52 * plant;
  drawPixelShadow(ctx, 'medium', b.x, b.y + 6, 1.4, 0.7);
  drawPixelSegment(ctx, vfx.beamBody, b.x, b.y + 4, b.x, poleTop - 4, 6, PALETTE.outline, 1);
  drawPixelSegment(ctx, vfx.beamBody, b.x, b.y + 4, b.x, poleTop - 4, 3, PALETTE.butterDark, 1);
  drawOutlinedTint(ctx, vfx.projOrbGeneric, b.x, poleTop - 6, GOLD, 0.45);
  const flag = vfx.knightFlag;
  const cols = 8;
  const cw = flag.width / cols;
  const sc = 2.4;
  for (let c = 0; c < cols; c++) {
    const wave = Math.sin(b.age * 7 - c * 0.8) * (1 + c * 0.35);
    const fx = b.x + 2 + c * cw * sc;
    const fy = poleTop + wave;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(flag, c * cw, 0, cw, flag.height, Math.round(fx), Math.round(fy), Math.ceil(cw * sc), Math.round(flag.height * sc));
    ctx.globalAlpha = 0.55;
    ctx.drawImage(getTintedSprite(flag, col), c * cw, 0, cw, flag.height, Math.round(fx), Math.round(fy), Math.ceil(cw * sc), Math.round(flag.height * sc));
    ctx.restore();
  }
  if (taunt && pk < 1) {
    // Taunt pulse: a "!" pops above the standard.
    drawPixelSegment(ctx, vfx.beamBody, b.x + 14, poleTop - 30 - pk * 8, b.x + 14, poleTop - 18 - pk * 8, 5, PALETTE.coralDark, 1 - pk);
    drawPixelSegment(ctx, vfx.beamBody, b.x + 14, poleTop - 14 - pk * 8, b.x + 14, poleTop - 11 - pk * 8, 5, PALETTE.coralDark, 1 - pk);
  }
  return true;
}

// ============================================================================
// COUNTER STANCE (Riposte Parry)
// ============================================================================

export function drawKnightCounterStance(
  ctx: Ctx,
  sprites: SpriteAtlas,
  sourceId: string,
  x: number,
  y: number,
  color: string,
  age: number,
  maxLife: number
): boolean {
  if (sourceId !== 'choco_bell_chime') return false;
  const vfx = sprites.vfx;
  const k = clamp(age / Math.max(0.05, maxLife), 0, 1);
  const open = easeOutBack(clamp(age / 0.2, 0, 1));
  // Six wafer shields circle the knight; a gleam runs around them; they tighten before the riposte.
  const r = 38 * open * (1 - Math.max(0, k - 0.8) * 1.5);
  drawTintedPixelRing(ctx, vfx.zoneFill, x, y, 40 * open, color, 0.18);
  for (let i = 0; i < 6; i++) {
    const a = age * 2.2 + (i * TAU) / 6;
    drawRotatedPixelSprite(ctx, vfx.knightShield, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, a + Math.PI / 2, 1.3);
  }
  const g = age * 6;
  drawSparkle(ctx, sprites, x + Math.cos(g) * r, y + Math.sin(g) * r * 0.8, 1.1, PALETTE.white, 1);
  if (k > 0.85) {
    // Riposte: a golden 360° slash ring flashes outward.
    const f = (k - 0.85) / 0.15;
    drawTintedPixelRing(ctx, vfx.novaRing, x, y, 40 + f * 60, GOLD, 1 - f);
    drawTintedPixelRing(ctx, vfx.novaRing, x, y, 34 + f * 50, PALETTE.white, 1 - f);
  }
  return true;
}

// ============================================================================
// HIT SIGNATURES
// ============================================================================

const KNIGHT_HIT_SIGNATURES: Readonly<Record<string, HitSignature>> = {
  greatsword_cleave: { colors: [CHOCOLATE, PALETTE.peach], shape: 'debris', count: 3, gravity: 260, sizeMin: 3, sizeMax: 6 },
  shield_bash: { colors: [PALETTE.butter, PALETTE.peachDark], shape: 'debris', count: 3, gravity: 240, sizeMin: 3, sizeMax: 5 },
  shockwave_stomp: { colors: [PALETTE.butter, CARAMEL], shape: 'puff', count: 2, gravity: 80, sizeMin: 7, sizeMax: 11 },
  spinning_axe: { colors: [PALETTE.peachDark, PALETTE.white], shape: 'debris', count: 2, gravity: 220, sizeMin: 3, sizeMax: 5 },
  orbiting_blades: { colors: [PALETTE.peachDark, PALETTE.cream], shape: 'square', count: 2, gravity: 160, sizeMin: 2, sizeMax: 4 },
  chain_flail: { colors: [PALETTE.lavenderDark, PALETTE.slateDark], shape: 'debris', count: 2, gravity: 240, sizeMin: 3, sizeMax: 5 },
  ground_slam: { colors: [CHOCOLATE, PALETTE.peachDark], shape: 'debris', count: 3, gravity: 280, sizeMin: 4, sizeMax: 7 },
  holy_hammer: { colors: [PALETTE.white, GOLD], shape: 'puff', count: 2, gravity: -30, sizeMin: 8, sizeMax: 12 },
  spear_thrust: { colors: [PALETTE.butterDark, PALETTE.white], shape: 'spark', count: 2, gravity: 0, sizeMin: 3, sizeMax: 5 },
  blade_dash: { colors: [PALETTE.butterDark, PALETTE.butter], shape: 'debris', count: 3, gravity: 240, sizeMin: 3, sizeMax: 5 },
  waffle_bulwark: { colors: [PALETTE.butter, PALETTE.butterDark], shape: 'square', count: 2, gravity: 220, sizeMin: 3, sizeMax: 5 },
  caramel_lance_volley: { colors: [CARAMEL, PALETTE.creamDark], shape: 'debris', count: 3, gravity: 260, sizeMin: 4, sizeMax: 6 },
  gingerbread_sentry: { colors: [PALETTE.peachDark, PALETTE.butter], shape: 'spark', count: 2, gravity: 0, sizeMin: 3, sizeMax: 5 },
  choco_bell_chime: { colors: [GOLD, PALETTE.white], shape: 'spark', count: 3, gravity: 0, sizeMin: 4, sizeMax: 6 },
};

const KNIGHT_FUSION_HIT_SOURCE: Readonly<Record<string, string>> = {
  whirlwind_tempest: 'orbiting_blades',
  bastion_quake: 'shockwave_stomp',
  reapers_pendulum: 'spinning_axe',
  divine_judgment: 'holy_hammer',
  valkyrie_blitz: 'spear_thrust',
  tiramisu_fortress: 'waffle_bulwark',
  royal_glaze_barrage: 'caramel_lance_volley',
  biscuit_battalion: 'choco_bell_chime',
};

export function getKnightHitSignature(sourceId: string | undefined): HitSignature | undefined {
  if (!sourceId) return undefined;
  const fu = knightFusion(sourceId);
  return KNIGHT_HIT_SIGNATURES[fu ? KNIGHT_FUSION_HIT_SOURCE[fu.base] : sourceId];
}
