/**
 * Pure 2D math, geometry, and collision utilities shared across client and server simulation.
 * Zero browser/DOM dependencies.
 */

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function distSq(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return dx * dx + dy * dy;
}

export function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function circleIntersects(
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const combined = r1 + r2;
  return dx * dx + dy * dy <= combined * combined;
}

export function pointToSegmentDistSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) {
    const ox = px - x1;
    const oy = py - y1;
    return ox * ox + oy * oy;
  }
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  const ox = px - cx;
  const oy = py - cy;
  return ox * ox + oy * oy;
}

/**
 * Deterministic integer tile hash in [0, 99] for procedural pastel meadow decoration.
 */
export function tileHash(tx: number, ty: number): number {
  let h = (tx * 374761393 + ty * 668265263) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) % 100;
}

/**
 * Shared visual & hitbox geometry for Mochi Brawler forward-protruding punches
 * (`whipped_knuckles`, `caramel_uppercut`, `mochi_haymaker`).
 * Guarantees the 16x16 `SLASH_ARC` sprite (crescent pixels in x ∈ [-3, +7.5], y ∈ [-7, +7])
 * and the authoritative oriented-box hitbox align 1:1 in both Solo and Co-op.
 */
export function getBrawlerPunchMetrics(radius: number): {
  forwardOffset: number;
  slashScale: number;
  maxAlong: number;
  halfWidth: number;
} {
  const slashScale = clamp(radius / 22, 1.8, 4.2);
  const forwardOffset = Math.round(radius * 0.44);
  const maxAlong = forwardOffset + 7.5 * slashScale;
  const halfWidth = 7.0 * slashScale;
  return { forwardOffset, slashScale, maxAlong, halfWidth };
}

/**
 * Bosses resist at least this share of every knockback, pull, drag and shove:
 * no player source moves a boss by more than 20% of what it does to a 0-resist mob.
 */
export const BOSS_KNOCKBACK_RESIST = 0.8;

/**
 * Fraction of a knockback / pull an enemy actually takes. `softening` < 1 is for pulls
 * that let regular mobs partly ignore their resist (e.g. 0.7); bosses always get the
 * smaller of that and `1 - BOSS_KNOCKBACK_RESIST`.
 */
export function knockbackTaken(
  e: { knockbackResist: number; isBoss: boolean },
  softening = 1
): number {
  const taken = 1 - clamp(e.knockbackResist, 0, 1) * softening;
  return e.isBoss ? Math.min(taken, 1 - BOSS_KNOCKBACK_RESIST) : taken;
}
