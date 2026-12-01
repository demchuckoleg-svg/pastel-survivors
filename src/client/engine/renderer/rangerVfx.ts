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
  RAINBOW,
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

/**
 * High-graphics-only Ranger ability polish. Same contract as `mageVfx.ts`: stateless,
 * age-driven, screen-space, and only called on `high` graphics. Each `draw*` returns true
 * when it fully replaced the Medium visual, false to fall back to it.
 */

const CHOCOLATE = '#8a5a44';
const CHOCOLATE_DARK = '#5e3a2e';
const SPRINKLES: readonly string[] = [PALETTE.rose, PALETTE.butter, PALETTE.mint, PALETTE.babyBlue, PALETTE.lavender, PALETTE.coral];

const RANGER_SOURCES = new Set<string>([
  'twin_pistols',
  'homing_arrow',
  'magic_longbow',
  'piercing_rail_bow',
  'shotgun_blast',
  'explosive_crossbow',
  'ricochet_revolver',
  'frost_quiver',
  'gatling_turret',
  'rain_of_arrows',
  'frosting_nova',
  'jawbreaker_sling',
  'pop_rocks_mine',
  'taffy_tether',
]);

const RANGER_FUSIONS = new Set<string>([
  'smart_bullets',
  'starlight_railgun',
  'cluster_cannon',
  'glacial_ricochet',
  'artillery_barrage',
  'frosted_sniper_burst',
  'peppermint_claymore',
  'cinnamon_snare_net',
]);

export interface FusionRef {
  base: string;
  /** A = swarm fork, B = boss / team fork. A bare synergy id (spawned helpers) reads as A. */
  branch: 'A' | 'B';
  /** True when the entity carried only the bare synergy id (shrapnel, splinters, turret shots). */
  bare: boolean;
}

export function rangerFusion(sourceId: string | undefined): FusionRef | null {
  if (!sourceId) return null;
  const m = /^(.*)_(a|b)$/.exec(sourceId);
  const base = m ? m[1] : sourceId;
  if (!RANGER_FUSIONS.has(base)) return null;
  return { base, branch: m && m[2] === 'b' ? 'B' : 'A', bare: !m };
}

export function isRangerVfxSource(sourceId: string | undefined): boolean {
  return sourceId !== undefined && (RANGER_SOURCES.has(sourceId) || rangerFusion(sourceId) !== null);
}

/** Muzzle flash where a straight shot left the barrel (origin is recovered from velocity × age). */
function muzzleFlash(ctx: Ctx, sprites: SpriteAtlas, p: MageProjectileView, color: string, window = 0.07): void {
  if (p.age >= window) return;
  const k = p.age / window;
  const ox = p.x - p.vx * p.age;
  const oy = p.y - p.vy * p.age;
  drawTintedPixelRing(ctx, sprites.vfx.zoneFill, ox, oy, 9 + k * 8, color, 0.6 * (1 - k));
  drawSparkle(ctx, sprites, ox, oy, 1.3 * (1 - k * 0.5), PALETTE.white, 1 - k);
}

function tracer(ctx: Ctx, sprites: SpriteAtlas, x: number, y: number, dirX: number, dirY: number, len: number, w: number, color: string, alpha: number): void {
  drawPixelSegment(ctx, sprites.vfx.beamCore, x - dirX * len, y - dirY * len, x, y, w + 2, color, alpha * 0.55);
  drawPixelSegment(ctx, sprites.vfx.beamCore, x - dirX * len * 0.6, y - dirY * len * 0.6, x, y, Math.max(2, w * 0.5), PALETTE.white, alpha * 0.8);
}

// ============================================================================
// PROJECTILES
// ============================================================================

export function drawRangerProjectile(ctx: Ctx, sprites: SpriteAtlas, p: MageProjectileView & { seed?: number }): boolean {
  const vfx = sprites.vfx;
  const speed = Math.hypot(p.vx, p.vy);
  const dirX = speed > 1 ? p.vx / speed : Math.cos(p.rotation);
  const dirY = speed > 1 ? p.vy / speed : Math.sin(p.rotation);
  const heading = Math.atan2(dirY, dirX);
  const seed = p.seed ?? 0;

  const fu = rangerFusion(p.sourceId);
  if (fu) return drawRangerFusionProjectile(ctx, sprites, p, fu, dirX, dirY, heading, seed);

  switch (p.sourceId) {
    case 'twin_pistols': {
      // Peppermint Focus Fire: spinning peppermint with a hot tracer and a muzzle pop.
      muzzleFlash(ctx, sprites, p, PALETTE.mint);
      tracer(ctx, sprites, p.x, p.y, dirX, dirY, 30, 4, PALETTE.mint, 1);
      drawRotatedPixelSprite(ctx, vfx.rangerPeppermint, p.x, p.y, p.age * 22, 1.5);
      return true;
    }
    case 'shotgun_blast': {
      // Peppermint Volley: mini peppermints out of a puff of powdered-sugar smoke.
      if (p.age < 0.16) {
        const k = p.age / 0.16;
        const ox = p.x - p.vx * p.age;
        const oy = p.y - p.vy * p.age;
        drawTintedPixelRing(ctx, vfx.zoneFill, ox + dirX * 10 * k, oy + dirY * 10 * k - k * 6, 8 + k * 14, PALETTE.cream, 0.55 * (1 - k));
      }
      muzzleFlash(ctx, sprites, p, PALETTE.peach, 0.05);
      tracer(ctx, sprites, p.x, p.y, dirX, dirY, 16, 3, PALETTE.peach, 0.8);
      drawRotatedPixelSprite(ctx, vfx.rangerPeppermint, p.x, p.y, -p.age * 26, 0.95);
      return true;
    }
    case 'homing_arrow': {
      // Gummy Seeker: a wiggling gummy-worm tail that shows the homing curve.
      const cols = [PALETTE.rose, PALETTE.butter, PALETTE.mint];
      for (let g = 5; g >= 1; g--) {
        const wob = Math.sin(p.age * 20 - g * 1.1) * 3.5;
        drawTintedPixelRing(
          ctx,
          vfx.zoneFill,
          p.x - dirX * 6 * g - dirY * wob,
          p.y - dirY * 6 * g + dirX * wob,
          5.2 - g * 0.5,
          cols[g % 3],
          0.85
        );
      }
      drawRotatedPixelSprite(ctx, sprites.projectiles.arrow, p.x, p.y, heading, clamp(p.scale, 1.5, 2.1));
      return true;
    }
    case 'magic_longbow': {
      // Rock-Candy Piercers: faceted crystal ghosts and glints shed along the flight line.
      const img = sprites.projectiles.arrow;
      const scale = clamp(p.scale, 1.7, 2.4);
      const ghost = getTintedSprite(img, PALETTE.periwinkle);
      for (let g = 3; g >= 1; g--) {
        withAlpha(ctx, 0.5 - g * 0.12, () => {
          drawRotatedPixelSprite(ctx, ghost, p.x - dirX * 10 * g, p.y - dirY * 10 * g, heading, scale * (1 - g * 0.06));
        });
      }
      drawRotatedPixelSprite(ctx, img, p.x, p.y, heading, scale);
      for (let k = 0; k < 3; k++) {
        const ph = (p.age * 4 + k / 3) % 1;
        const d = 14 + ph * 46;
        drawSparkle(ctx, sprites, p.x - dirX * d, p.y - dirY * d + (hash01(k + seed) - 0.5) * 10, 0.7 * (1 - ph), k === 1 ? PALETTE.periwinkle : PALETTE.white, 1 - ph);
      }
      return true;
    }
    case 'explosive_crossbow': {
      // Popcorn Crossbow: a jittering popcorn kernel on the bolt tip with a sparking fuse.
      drawRotatedPixelSprite(ctx, sprites.projectiles.arrow, p.x, p.y, heading, clamp(p.scale, 1.7, 2.2));
      for (let k = 0; k < 3; k++) {
        const flick = hash01(Math.floor(p.age * 30) + k * 7 + seed);
        drawSparkle(ctx, sprites, p.x - dirX * (14 + k * 8) + (flick - 0.5) * 6, p.y - dirY * (14 + k * 8) + (hash01(flick * 9) - 0.5) * 6, 0.5 + flick * 0.4, k % 2 ? PALETTE.coral : PALETTE.butter, 0.9);
      }
      const jit = Math.sin(p.age * 70) * 1.2;
      drawTintedPixelRing(ctx, vfx.zoneFill, p.x + dirX * 12, p.y + dirY * 12, 10, PALETTE.butter, 0.35 + 0.2 * Math.sin(p.age * 30));
      drawRotatedPixelSprite(ctx, vfx.rangerPopcorn, p.x + dirX * 12 + jit, p.y + dirY * 12, Math.sin(p.age * 25) * 0.4, 1.4);
      return true;
    }
    case 'ricochet_revolver': {
      // Jawbreaker Revolver: layered jawbreaker with spin ghosts.
      for (let g = 3; g >= 1; g--) {
        withAlpha(ctx, 0.4 - g * 0.1, () => {
          drawRotatedPixelSprite(ctx, getTintedSprite(vfx.rangerJawbreaker, PALETTE.coralLight), p.x - dirX * 8 * g, p.y - dirY * 8 * g, 0, 1.4);
        });
      }
      drawRotatedPixelSprite(ctx, vfx.rangerJawbreaker, p.x, p.y, p.age * 14, 1.5);
      return true;
    }
    case 'frost_quiver': {
      // Slushie Quiver: icy arrow dripping blue-and-cherry slush that falls away behind it.
      const img = sprites.projectiles.ice;
      for (let k = 1; k <= 4; k++) {
        const dt = k * 0.05;
        if (dt > p.age) break;
        const fall = 0.5 * 1800 * dt * dt;
        drawTintedPixelRing(ctx, vfx.zoneFill, p.x - p.vx * dt, p.y - p.vy * dt + fall, 4.2 - k * 0.5, k % 2 ? PALETTE.babyBlue : PALETTE.coral, 0.9 - k * 0.15);
      }
      drawRotatedPixelSprite(ctx, getTintedSprite(img, PALETTE.babyBlueLight), p.x - dirX * 9, p.y - dirY * 9, heading, clamp(p.scale, 1.5, 2.1) * 0.9);
      drawRotatedPixelSprite(ctx, img, p.x, p.y, heading, clamp(p.scale, 1.6, 2.2));
      return true;
    }
    case 'gatling_turret': {
      // Gumdrop Turret rounds: colourful gumdrops with a short tracer.
      const ox = p.x - p.vx * p.age;
      const oy = p.y - p.vy * p.age;
      const col = SPRINKLES[Math.floor(hash01(Math.round(ox) * 0.37 + Math.round(oy) * 0.73 + seed) * SPRINKLES.length)];
      tracer(ctx, sprites, p.x, p.y, dirX, dirY, 18, 3, col, 0.8);
      drawOutlinedTint(ctx, vfx.rangerGumdrop, p.x, p.y, col, 0.85, 0.85, heading + Math.PI / 2);
      return true;
    }
    default:
      return false;
  }
}

function drawRangerFusionProjectile(
  ctx: Ctx,
  sprites: SpriteAtlas,
  p: MageProjectileView,
  fu: FusionRef,
  dirX: number,
  dirY: number,
  heading: number,
  seed: number
): boolean {
  const vfx = sprites.vfx;
  switch (fu.base) {
    case 'smart_bullets': {
      if (fu.branch === 'A') {
        // Gummy Swarm Volley: a swarm of jellybeans in every flavour, each with a dotted homing trail.
        const col = SPRINKLES[seed % SPRINKLES.length];
        for (let g = 4; g >= 1; g--) {
          drawTintedPixelRing(ctx, vfx.zoneFill, p.x - dirX * 7 * g, p.y - dirY * 7 * g, 3.4 - g * 0.4, col, 0.7 - g * 0.12);
        }
        drawOutlinedTint(ctx, vfx.projOrbGeneric, p.x, p.y, col, 1.35, 0.85, heading);
        drawSparkle(ctx, sprites, p.x - dirY * 3, p.y + dirX * -3, 0.45, PALETTE.white, 0.9);
        return true;
      }
      // Hard Candy Hunters: wrapped hard candies, twists flapping, with a lock-on glow.
      drawTintedPixelRing(ctx, vfx.zoneFill, p.x, p.y, 16, PALETTE.coral, 0.25 + 0.1 * Math.sin(p.age * 20));
      for (let g = 2; g >= 1; g--) {
        withAlpha(ctx, 0.3 / g, () => {
          drawRotatedPixelSprite(ctx, getTintedSprite(vfx.rangerWrappedCandy, PALETTE.coralLight), p.x - dirX * 10 * g, p.y - dirY * 10 * g, heading, 1.3);
        });
      }
      drawSquashedSprite(ctx, vfx.rangerWrappedCandy, p.x, p.y, 1.5, 1.5 * (0.85 + 0.15 * Math.sin(p.age * 30)), heading);
      return true;
    }
    case 'cluster_cannon': {
      if (fu.bare) {
        // Shrapnel: little popped kernels tumbling out of the blast.
        drawRotatedPixelSprite(ctx, vfx.rangerPopcorn, p.x, p.y, p.age * 18 + seed, 0.95);
        return true;
      }
      if (fu.branch === 'A') {
        // Kettle Corn Broadside: a spinning clump of kettle corn trailing butter smoke.
        for (let g = 3; g >= 1; g--) {
          drawTintedPixelRing(ctx, vfx.zoneFill, p.x - dirX * 11 * g, p.y - dirY * 11 * g - g * 2, 5 + g * 2, PALETTE.creamDark, 0.4 - g * 0.1);
        }
        drawTintedPixelRing(ctx, vfx.zoneFill, p.x, p.y, 17, PALETTE.butter, 0.35);
        for (let k = 0; k < 3; k++) {
          const a = p.age * 9 + (k * TAU) / 3;
          drawRotatedPixelSprite(ctx, vfx.rangerPopcorn, p.x + Math.cos(a) * 6, p.y + Math.sin(a) * 6, a, 1.3);
        }
        return true;
      }
      // Peanut Brittle Slug: a heavy brittle shard with a scorching heat trail.
      for (let g = 3; g >= 1; g--) {
        withAlpha(ctx, 0.45 - g * 0.12, () => {
          drawRotatedPixelSprite(ctx, getTintedSprite(vfx.rangerBrittle, PALETTE.coral), p.x - dirX * 9 * g, p.y - dirY * 9 * g, heading, 2.1 - g * 0.15);
        });
      }
      drawRotatedPixelSprite(ctx, vfx.rangerBrittle, p.x, p.y, heading, 2.3);
      if (hash01(Math.floor(p.age * 24) + seed) > 0.5) drawSparkle(ctx, sprites, p.x - dirX * 16, p.y - dirY * 16, 0.7, PALETTE.butter, 0.9);
      return true;
    }
    case 'glacial_ricochet': {
      if (fu.bare) {
        drawRotatedPixelSprite(ctx, getTintedSprite(sprites.projectiles.ice, PALETTE.babyBlueLight), p.x, p.y, heading, 1.1);
        drawSparkle(ctx, sprites, p.x, p.y, 0.45, PALETTE.white, 0.9);
        return true;
      }
      if (fu.branch === 'A') {
        // Gumball Pinball: frosted gumballs that leave a frosty ghost trail.
        for (let g = 3; g >= 1; g--) {
          withAlpha(ctx, 0.45 - g * 0.12, () => {
            drawPixelSprite(ctx, getTintedSprite(vfx.projOrbGeneric, PALETTE.babyBlueLight), p.x - dirX * 8 * g, p.y - dirY * 8 * g, 1.4);
          });
        }
        drawOutlinedTint(ctx, vfx.projOrbGeneric, p.x, p.y, PALETTE.babyBlue, 1.55);
        drawSparkle(ctx, sprites, p.x - 4, p.y - 4, 0.55, PALETTE.white, 1);
        return true;
      }
      // Ice Pop Magnum: a whole popsicle, stick trailing, wrapped in freezer mist.
      for (let g = 3; g >= 1; g--) {
        drawTintedPixelRing(ctx, vfx.zoneFill, p.x - dirX * 12 * g, p.y - dirY * 12 * g, 6 + g * 2, PALETTE.babyBlueLight, 0.4 - g * 0.1);
      }
      drawRotatedPixelSprite(ctx, vfx.rangerPopsicle, p.x, p.y, heading + Math.PI / 2, 1.9);
      return true;
    }
    case 'artillery_barrage': {
      // Turret arrows: candy-striped tracer arrows.
      tracer(ctx, sprites, p.x, p.y, dirX, dirY, 20, 3, PALETTE.mint, 0.8);
      drawRotatedPixelSprite(ctx, sprites.projectiles.arrow, p.x, p.y, heading, 1.6);
      return true;
    }
    default:
      return false;
  }
}

// ============================================================================
// BEAMS (Pocky Rail-Bow, Rainbow Rock Railgun)
// ============================================================================

export function drawRangerBeam(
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
  const vfx = sprites.vfx;
  const fu = rangerFusion(sourceId);
  if (sourceId !== 'piercing_rail_bow' && fu?.base !== 'starlight_railgun') return false;
  const k = clamp(age / Math.max(0.05, maxLife), 0, 1);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1) return true;
  const ux = dx / len;
  const uy = dy / len;
  const fade = 1 - k * 0.8;
  // Fires at full width with a white flash, then thins out.
  const w = clamp(width, 10, 40) * (1.35 - 0.55 * k);
  const flash = clamp(1 - age / 0.08, 0, 1);

  if (sourceId === 'piercing_rail_bow') {
    // Pocky Rail-Bow: a biscuit stick dipped in chocolate with a white drizzle.
    const dip = 0.18;
    const mx = x1 + dx * dip;
    const my = y1 + dy * dip;
    drawPixelSegment(ctx, vfx.beamBody, x1, y1, x2, y2, w + 6, PALETTE.outline, fade * 0.9);
    drawPixelSegment(ctx, vfx.beamBody, x1, y1, mx, my, w, PALETTE.butterDark, fade);
    drawPixelSegment(ctx, vfx.beamBody, mx, my, x2, y2, w, CHOCOLATE, fade);
    drawPixelSegment(ctx, vfx.beamBody, mx, my, x2, y2, Math.max(2, w * 0.3), CHOCOLATE_DARK, fade * 0.6);
    // Drizzle ticks scroll outward so the shot reads as fast.
    const step = 16;
    const off = (age * 260) % step;
    const nx = -uy;
    const ny = ux;
    for (let d = len * dip + off; d < len; d += step) {
      const cx = x1 + ux * d;
      const cy = y1 + uy * d;
      drawPixelSegment(ctx, vfx.beamCore, cx - nx * w * 0.42 - ux * 4, cy - ny * w * 0.42 - uy * 4, cx + nx * w * 0.42 + ux * 4, cy + ny * w * 0.42 + uy * 4, 3, PALETTE.white, fade * 0.85);
    }
    if (flash > 0) {
      drawPixelSegment(ctx, vfx.beamCore, x1, y1, x2, y2, w * 0.7, PALETTE.white, flash);
      drawTintedPixelRing(ctx, vfx.novaRing, x1, y1, 10 + (1 - flash) * 16, PALETTE.white, flash);
    }
    // Biscuit crumbs drift off the stick.
    for (let c = 0; c < 6; c++) {
      const d = len * (0.15 + hash01(c * 3.1) * 0.75);
      const drift = age * 40 * (0.5 + hash01(c));
      withAlpha(ctx, fade * 0.9, () => {
        drawPixelSprite(ctx, getTintedSprite(vfx.particleDebris, c % 2 ? PALETTE.butterDark : CHOCOLATE), x1 + ux * d, y1 + uy * d + drift + w * 0.5, 0.45);
      });
    }
    return true;
  }

  const boss = fu?.branch === 'B';
  if (!boss) {
    // Sprinkle Constellation: rainbow rail with stars twinkling along its length.
    drawPixelSegment(ctx, vfx.beamBody, x1, y1, x2, y2, w * 2, color, fade * 0.25);
    drawPixelSegment(ctx, vfx.beamBody, x1, y1, x2, y2, w + 5, PALETTE.outline, fade * 0.8);
    drawPixelSegment(ctx, vfx.beamBody, x1, y1, x2, y2, w, color, fade);
    drawPixelSegment(ctx, vfx.beamCore, x1, y1, x2, y2, Math.max(3, w * 0.4), PALETTE.white, fade);
    for (let s = 0; s < 9; s++) {
      const d = len * ((s + 0.5) / 9) + Math.sin(age * 3 + s) * 6;
      const tw = 0.5 + 0.5 * Math.sin(age * 18 + s * 2.3);
      const side = (hash01(s * 1.7) - 0.5) * w * 1.6;
      drawSparkle(ctx, sprites, x1 + ux * d - uy * side, y1 + uy * d + ux * side, 0.6 + tw * 0.6, SPRINKLES[s % SPRINKLES.length], fade * (0.5 + tw * 0.5));
    }
  } else {
    // Supernova Sugar Shot: white-hot converged rail with shock rings racing outward.
    drawPixelSegment(ctx, vfx.beamBody, x1, y1, x2, y2, w * 2.6, color, fade * 0.3);
    drawPixelSegment(ctx, vfx.beamBody, x1, y1, x2, y2, w * 1.3 + 6, PALETTE.outline, fade * 0.85);
    drawPixelSegment(ctx, vfx.beamBody, x1, y1, x2, y2, w * 1.3, color, fade);
    drawPixelSegment(ctx, vfx.beamBody, x1, y1, x2, y2, w * 0.7, PALETTE.white, fade);
    for (let r = 0; r < 3; r++) {
      const t = (age * 2.2 + r / 3) % 1;
      const d = len * t;
      drawTintedPixelRing(ctx, vfx.novaRing, x1 + ux * d, y1 + uy * d, w * (0.8 + t * 0.6), PALETTE.white, fade * (1 - t));
    }
    drawTintedPixelRing(ctx, vfx.zoneFill, x1, y1, 18 + Math.sin(age * 30) * 3, PALETTE.white, fade * 0.8);
    drawSparkle(ctx, sprites, x1, y1, 1.6, PALETTE.white, fade);
  }
  if (flash > 0) drawPixelSegment(ctx, vfx.beamCore, x1, y1, x2, y2, w, PALETTE.white, flash);
  return true;
}

// ============================================================================
// STRIKES (Sprinkle Shower, Gumdrop Barrage)
// ============================================================================

function isArrowRain(s: MageStrikeView): boolean {
  return s.sourceId === 'rain_of_arrows' || rangerFusion(s.sourceId)?.base === 'artillery_barrage';
}

/** Sprinkles stuck in the ground after the volley lands. */
export function decorateRangerStrikeGround(ctx: Ctx, sprites: SpriteAtlas, s: MageStrikeView): void {
  if (!isArrowRain(s) || s.elapsed < s.delay) return;
  const big = s.sourceId !== 'rain_of_arrows';
  const linger = clamp(1 - (s.elapsed - s.delay) / Math.max(0.01, s.lingerTime + 0.4), 0, 1);
  const n = big ? 12 : 8;
  const seed = Math.round(s.x) * 0.13 + Math.round(s.y) * 0.29;
  for (let i = 0; i < n; i++) {
    const a = hash01(seed + i) * TAU;
    const d = s.radius * 0.8 * Math.sqrt(hash01(seed + i * 3.3));
    withAlpha(ctx, linger, () => {
      drawRotatedPixelSprite(
        ctx,
        getTintedSprite(sprites.vfx.rangerSprinkle, SPRINKLES[i % SPRINKLES.length]),
        s.x + Math.cos(a) * d,
        s.y + Math.sin(a) * d * 0.7,
        (hash01(seed + i * 7) - 0.5) * 1.2,
        1.3
      );
    });
  }
}

export function drawRangerStrike(ctx: Ctx, sprites: SpriteAtlas, s: MageStrikeView): boolean {
  if (!isArrowRain(s)) return false;
  const vfx = sprites.vfx;
  const big = s.sourceId !== 'rain_of_arrows';
  const seed = Math.round(s.x) * 0.13 + Math.round(s.y) * 0.29;
  if (s.elapsed < s.delay) {
    const progress = clamp(s.elapsed / Math.max(0.01, s.delay), 0, 1);
    const n = big ? 7 : 5;
    for (let i = 0; i < n; i++) {
      // Staggered arrows, each a different sprinkle colour, with a speed streak above.
      const lag = hash01(seed + i * 1.9) * 0.25;
      const pk = clamp((progress - lag) / (1 - lag), 0, 1);
      const drop = (1 - pk) * 190;
      const ox = (hash01(seed + i * 4.1) - 0.5) * s.radius * 1.2 + (1 - pk) * 30;
      const oy = (hash01(seed + i * 5.3) - 0.5) * s.radius * 0.7;
      const x = s.x + ox;
      const y = s.y + oy - drop;
      drawPixelSegment(ctx, vfx.beamCore, x - 10, y - 34, x, y, 3, PALETTE.white, 0.5 * pk);
      drawOutlinedTint(ctx, sprites.projectiles.arrow, x, y, SPRINKLES[i % SPRINKLES.length], big ? 1.6 : 1.4, big ? 1.6 : 1.4, Math.PI * 0.6);
    }
    return true;
  }
  // Impact: dust kick ring and a quick sprinkle burst.
  const t = s.elapsed - s.delay;
  const k = clamp(t / 0.25, 0, 1);
  if (k < 1) {
    drawTintedPixelRing(ctx, vfx.novaRing, s.x, s.y, s.radius * (0.4 + 0.6 * k), PALETTE.white, 1 - k);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + hash01(seed + i);
      const d = s.radius * (0.2 + 0.8 * k);
      withAlpha(ctx, 1 - k, () => {
        drawRotatedPixelSprite(ctx, getTintedSprite(vfx.rangerSprinkle, SPRINKLES[i % SPRINKLES.length]), s.x + Math.cos(a) * d, s.y + Math.sin(a) * d * 0.7 - Math.sin(k * Math.PI) * 14, a + k * 8, 1.1);
      });
    }
  }
  return true;
}

// ============================================================================
// TURRETS (Gumdrop Turret, Gumdrop Barrage)
// ============================================================================

export interface TurretView {
  sourceId: string;
  x: number;
  y: number;
  angle: number;
  isArtillery: boolean;
  age: number;
  maxLife: number;
  fireTimer?: number;
  fireInterval?: number;
  barrageTimer?: number;
  visualBranch?: 'A' | 'B';
}

export function drawRangerTurret(ctx: Ctx, sprites: SpriteAtlas, t: TurretView): boolean {
  if (t.sourceId !== 'gatling_turret' && rangerFusion(t.sourceId)?.base !== 'artillery_barrage') return false;
  const vfx = sprites.vfx;
  // Deploy: drop in with a squash, then settle.
  const land = clamp(t.age / 0.3, 0, 1);
  const dropY = (1 - easeOutBack(land)) * -30;
  const squash = land < 1 ? 1 : 1 + Math.max(0, 0.12 - (t.age - 0.3)) * 1.5;
  // Recoil right after a shot (fire timer counts down from the interval).
  const sinceShot = t.fireInterval !== undefined && t.fireTimer !== undefined ? t.fireInterval - t.fireTimer : 1;
  const recoil = clamp(1 - sinceShot / 0.09, 0, 1);
  const kx = -Math.cos(t.angle) * recoil * 3;
  const ky = -Math.sin(t.angle) * recoil * 3;
  const y = t.y + dropY;

  drawPixelShadow(ctx, 'medium', t.x, t.y + 11, 2 * (0.6 + 0.4 * land), 0.75);
  drawSquashedSprite(ctx, t.isArtillery ? vfx.turretArtillery : vfx.turretBase, t.x, y + (1 - 1 / squash) * 8, 2 * squash, 2 / squash);
  drawRotatedPixelSprite(ctx, t.isArtillery ? vfx.turretBarrelDual : vfx.turretBarrel, t.x + kx, y + ky, t.angle, 2);

  if (t.isArtillery) {
    // Candy beacon: a gumdrop light that spins and flares when it calls a barrage.
    // B (Candy Beacon Turret) is a taller butter beacon with a haste aura for nearby allies.
    const beacon = t.visualBranch === 'B';
    const call = t.barrageTimer !== undefined ? clamp(1 - (1.65 - t.barrageTimer) / 0.3, 0, 1) : 0;
    if (beacon) {
      const pulse = (t.age * 0.8) % 1;
      drawTintedPixelRing(ctx, vfx.zoneRingDashed, t.x, t.y, 40 + pulse * 30, PALETTE.butter, 0.7 * (1 - pulse), t.age);
    }
    drawOutlinedTint(ctx, vfx.rangerGumdrop, t.x, y - 14, beacon ? PALETTE.butter : PALETTE.mint, beacon ? 1.3 : 1.1, beacon ? 1.6 : 1.1);
    const a = t.age * 5;
    drawSparkle(ctx, sprites, t.x + Math.cos(a) * 9, y - 16 + Math.sin(a) * 3, 0.7, PALETTE.white, 0.9);
    if (call > 0) {
      drawTintedPixelRing(ctx, vfx.novaRing, t.x, y - 14, 12 + (1 - call) * 26, PALETTE.mint, call);
      drawPixelSegment(ctx, vfx.beamCore, t.x, y - 18, t.x, y - 90, 4, PALETTE.mintLight, call * 0.8);
    }
  } else {
    // Gumdrop on top bounces with each shot.
    const col = SPRINKLES[Math.floor(t.age * 0.5) % SPRINKLES.length];
    drawOutlinedTint(ctx, vfx.rangerGumdrop, t.x, y - 12 - recoil * 2, col, 0.95, 0.95 * (1 - recoil * 0.15));
    drawSparkle(ctx, sprites, t.x - 3, y - 15 - recoil * 2, 0.4, PALETTE.white, 0.9);
  }
  if (recoil > 0) {
    const mx = t.x + Math.cos(t.angle) * 24;
    const my = y + Math.sin(t.angle) * 24;
    drawTintedPixelRing(ctx, vfx.zoneFill, mx, my, 8 + recoil * 4, PALETTE.butter, recoil * 0.8);
    drawSparkle(ctx, sprites, mx, my, 1.0 * recoil, PALETTE.white, recoil);
  }
  return true;
}

// ============================================================================
// MARKS (Target-Lock Flare, Frosted Sniper Burst)
// ============================================================================

export interface MarkView {
  sourceId: string;
  x: number;
  y: number;
  radius: number;
  color: string;
  age: number;
  fuseDuration: number;
  detonated: boolean;
  lingerAge: number;
}

export function drawRangerMark(ctx: Ctx, sprites: SpriteAtlas, m: MarkView): boolean {
  const fu = rangerFusion(m.sourceId);
  if (m.sourceId !== 'frosting_nova' && fu?.base !== 'frosted_sniper_burst') return false;
  const vfx = sprites.vfx;
  const frost = fu?.branch === 'A';
  const exec = fu?.branch === 'B';
  const col = frost ? PALETTE.babyBlue : exec ? PALETTE.coralDark : PALETTE.rose;
  if (!m.detonated) {
    const p = clamp(m.age / Math.max(0.05, m.fuseDuration), 0, 1);
    // Four corner brackets spin in and clamp onto the target as the lock completes.
    const half = m.radius * ((exec ? 1.3 : 1.05) - (exec ? 0.4 : 0.55) * easeOutBackClamped(p));
    const spin = (1 - p) * (1 - p) * 2.4;
    drawTintedPixelRing(ctx, vfx.zoneFill, m.x, m.y, half * 1.1, col, (exec ? 0.06 : 0.12) + p * 0.12);
    for (let c = 0; c < 4; c++) {
      const a = spin + (c * TAU) / 4 + Math.PI / 4;
      // Never clamp inside the target's body (bosses are big), or the brackets would hide under it.
      const d = Math.max(half * 1.2, exec ? 62 : 34);
      const bx = m.x + Math.cos(a) * d;
      const by = m.y + Math.sin(a) * d;
      drawRotatedPixelSprite(ctx, getTintedSprite(vfx.rangerBracket, PALETTE.outline), bx, by, a + Math.PI * 0.75, exec ? 2.6 : 2.2);
      drawRotatedPixelSprite(ctx, getTintedSprite(vfx.rangerBracket, col), bx, by, a + Math.PI * 0.75, exec ? 2.2 : 1.85);
    }
    // Crosshair hairlines with a gap over the target.
    const gap = 8;
    const arm = half * 0.9;
    for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      drawPixelSegment(ctx, vfx.beamCore, m.x + sx * gap, m.y + sy * gap, m.x + sx * arm, m.y + sy * arm, 3, col, 0.85);
    }
    // Centre pip blinks faster as the shot is about to land.
    const blink = Math.sin(m.age * (8 + p * 40)) > 0;
    if (blink) drawTintedPixelRing(ctx, vfx.zoneFill, m.x, m.y, 4, PALETTE.white, 1);
    if (frost) drawPixelSprite(ctx, getTintedSprite(vfx.mageSnowflake, PALETTE.white), m.x, m.y - half - 10, 0.9);
    if (exec) {
      // Execution countdown pips over the reticle.
      for (let i = 0; i < 3; i++) {
        const lit = p > (i + 1) / 4;
        drawTintedPixelRing(ctx, vfx.zoneFill, m.x - 12 + i * 12, m.y - half * 1.2 - 14, 4, lit ? PALETTE.coralDark : PALETTE.creamDark, 1);
      }
    }
    // Last instant: a thin targeting laser drops from the sky.
    if (p > 0.82) {
      const f = (p - 0.82) / 0.18;
      drawPixelSegment(ctx, vfx.beamCore, m.x, m.y - 260, m.x, m.y, 2 + f * 3, PALETTE.white, 0.4 + 0.5 * f);
    }
    return true;
  }
  // Orbital strike: a pillar of light slams down, then a ring and shards.
  const k = clamp(m.lingerAge / 0.24, 0, 1);
  const pw = (exec ? 44 : 30) * (1 - k * 0.7);
  drawPixelSegment(ctx, vfx.beamBody, m.x, m.y - 320, m.x, m.y, pw + 6, PALETTE.outline, (1 - k) * 0.6);
  drawPixelSegment(ctx, vfx.beamBody, m.x, m.y - 320, m.x, m.y, pw, col, 1 - k);
  drawPixelSegment(ctx, vfx.beamCore, m.x, m.y - 320, m.x, m.y, pw * 0.5, PALETTE.white, 1 - k);
  drawTintedPixelRing(ctx, vfx.zoneFill, m.x, m.y, m.radius * (0.5 + 0.5 * k), col, (1 - k) * 0.5);
  drawTintedPixelRing(ctx, vfx.novaRing, m.x, m.y, m.radius * (0.3 + 0.9 * k), PALETTE.white, 1 - k);
  if (frost) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const d = m.radius * (0.2 + k * 0.9);
      withAlpha(ctx, 1 - k, () => {
        drawRotatedPixelSprite(ctx, sprites.projectiles.ice, m.x + Math.cos(a) * d, m.y + Math.sin(a) * d, a, 1.1);
      });
    }
  }
  return true;
}

function easeOutBackClamped(t: number): number {
  return clamp(easeOutBack(t), 0, 1.15);
}

// ============================================================================
// TRIPWIRES (Peppermint Tripwire, Peppermint Claymore)
// ============================================================================

export interface TripwireView {
  sourceId: string;
  variant: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  age: number;
  maxLife: number;
}

export function drawRangerTripwire(ctx: Ctx, sprites: SpriteAtlas, tr: TripwireView): boolean {
  const fu = rangerFusion(tr.sourceId);
  if (tr.variant !== 'tripwire' || (tr.sourceId !== 'pop_rocks_mine' && fu?.base !== 'peppermint_claymore')) return false;
  const vfx = sprites.vfx;
  const plant = easeOutBack(clamp(tr.age / 0.25, 0, 1));
  const fade = clamp((tr.maxLife - tr.age) / 0.3, 0, 1);
  const dx = tr.x2 - tr.x1;
  const dy = tr.y2 - tr.y1;
  const len = Math.hypot(dx, dy);
  // The wire draws itself across once both stakes are planted.
  const reach = clamp((tr.age - 0.12) / 0.2, 0, 1);
  const ex = tr.x1 + dx * reach;
  const ey = tr.y1 + dy * reach;
  if (reach > 0 && len > 1) {
    const glow = 0.25 + 0.15 * Math.sin(tr.age * 8);
    drawPixelSegment(ctx, vfx.beamBody, tr.x1, tr.y1, ex, ey, 14, tr.color, glow * fade);
    drawPixelSegment(ctx, vfx.beamBody, tr.x1, tr.y1, ex, ey, 6, PALETTE.outline, 0.9 * fade);
    // Scrolling red/white candy-stripe dashes.
    const ux = dx / len;
    const uy = dy / len;
    const dash = 9;
    const off = (tr.age * 30) % (dash * 2);
    for (let d = -dash * 2 + off, n = 0; d < len * reach; d += dash, n++) {
      const a = Math.max(0, d);
      const b = Math.min(len * reach, d + dash);
      if (b <= a) continue;
      drawPixelSegment(ctx, vfx.beamCore, tr.x1 + ux * a, tr.y1 + uy * a, tr.x1 + ux * b, tr.y1 + uy * b, 3, n % 2 ? PALETTE.white : PALETTE.coralDark, fade);
    }
    if (fu?.branch === 'A') {
      // Zig-zag web: crackling pop-rock sparks hop along the wire.
      for (let s = 0; s < 3; s++) {
        const t = hash01(Math.floor(tr.age * 14) * 3 + s + Math.round(tr.x1));
        drawSparkle(ctx, sprites, tr.x1 + dx * t * reach, tr.y1 + dy * t * reach, 0.7, s % 2 ? PALETTE.butter : PALETTE.white, fade);
      }
    }
    if (fu?.branch === 'B') {
      // Shrapnel charge strapped to the middle of the wire.
      const mx = (tr.x1 + tr.x2) / 2;
      const my = (tr.y1 + tr.y2) / 2;
      drawTintedPixelRing(ctx, vfx.zoneFill, mx, my, 14 + Math.sin(tr.age * 10) * 2, PALETTE.coral, 0.4 * fade * reach);
      withAlpha(ctx, fade * reach, () => drawRotatedPixelSprite(ctx, vfx.rangerWrappedCandy, mx, my, Math.atan2(dy, dx), 1.3));
    }
  }
  // Candy-cane stakes hammered in with a bounce; the tip light blinks.
  for (const [sx, sy, ph] of [[tr.x1, tr.y1, 0], [tr.x2, tr.y2, 0.5]] as const) {
    withAlpha(ctx, fade, () => {
      drawPixelShadow(ctx, 'small', sx, sy + 12, 1.2, 0.6);
      drawSquashedSprite(ctx, vfx.rangerCandyCane, sx, sy - 6 * plant + 6, 1.6, 1.6 * plant);
    });
    if ((tr.age * 2 + ph) % 1 < 0.5) drawSparkle(ctx, sprites, sx, sy - 16 * plant, 0.6, PALETTE.coral, fade);
  }
  return true;
}

// ============================================================================
// TETHERS (Bola Snare, Cinnamon Snare Net)
// ============================================================================

export function drawRangerTether(
  ctx: Ctx,
  sprites: SpriteAtlas,
  sourceId: string,
  variant: string,
  x: number,
  y: number,
  color: string,
  age: number,
  maxLife: number
): boolean {
  const fu = rangerFusion(sourceId);
  if (variant !== 'bola_snare' || (sourceId !== 'taffy_tether' && fu?.base !== 'cinnamon_snare_net')) return false;
  const vfx = sprites.vfx;
  const fade = clamp((maxLife - age) / 0.25, 0, 1);
  const wrap = clamp(age / 0.35, 0, 1);
  // Pull ring sucks inward to show the yank on nearby mobs.
  const pull = (age * 1.6) % 1;
  drawTintedPixelRing(ctx, vfx.zoneRingDashed, x, y, 58 - pull * 30, color, fade * 0.6 * (1 - pull), -age * 3);

  if (fu?.branch === 'A') {
    // Snare net: a cinnamon-stick lattice drops over the pack.
    const drop = (1 - easeOutBack(wrap)) * -40;
    const R = 30;
    for (let i = -2; i <= 2; i++) {
      const o = i * 12;
      const h = Math.sqrt(Math.max(0, R * R - o * o));
      const cs = Math.cos(Math.PI / 4);
      const lines: Array<[number, number, number, number]> = [
        [o * cs - h * cs, o * cs + h * cs, o * cs + h * cs, o * cs - h * cs],
        [o * cs + h * cs, -o * cs + h * cs, o * cs - h * cs, -o * cs - h * cs],
      ];
      for (const [ax, ay, bx, by] of lines) {
        drawPixelSegment(ctx, vfx.beamBody, x + ax, y + ay + drop, x + bx, y + by + drop, 6, PALETTE.outline, fade);
        drawPixelSegment(ctx, vfx.beamBody, x + ax, y + ay + drop, x + bx, y + by + drop, 4, PALETTE.peachDark, fade);
      }
    }
    drawTintedPixelRing(ctx, vfx.zoneRingSolid, x, y + drop, R + 2, PALETTE.peachDark, fade);
    return true;
  }

  // Bola: two weighted candies whirl around the target, rope tightening as it wraps.
  // The boss fork wraps big targets, so its bola swings wider.
  const r = (fu?.branch === 'B' ? 60 : 40) - wrap * 10;
  const spin = age * 16 * (1 - wrap * 0.6);
  for (let l = 0; l < 3; l++) {
    const lr = r * (0.75 + l * 0.12);
    drawTintedPixelRing(ctx, vfx.zoneRingSolid, x, y + 4 - l * 5, lr * wrap, l % 2 ? PALETTE.white : color, fade * 0.85, spin * 0.2 + l);
  }
  const ax = x + Math.cos(spin) * r;
  const ay = y + Math.sin(spin) * r * 0.55;
  const bx = x - Math.cos(spin) * r;
  const by = y - Math.sin(spin) * r * 0.55;
  drawPixelSegment(ctx, vfx.beamCore, ax, ay, bx, by, 3, PALETTE.outline, fade);
  const ball = fu?.branch === 'B' ? vfx.rangerJawbreaker : vfx.rangerPeppermint;
  withAlpha(ctx, fade, () => {
    drawRotatedPixelSprite(ctx, ball, ax, ay, spin, 1.2);
    drawRotatedPixelSprite(ctx, ball, bx, by, spin, 1.2);
  });
  if (fu?.branch === 'B') {
    // Armor shred: cracks spread on the target.
    withAlpha(ctx, fade * wrap, () => drawPixelSprite(ctx, getTintedSprite(vfx.mageCrack, PALETTE.coralDark), x, y - 4, 1.6));
  }
  return true;
}

// ============================================================================
// BOULDERS (Pinball Jawbreaker)
// ============================================================================

export function drawRangerBoulder(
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
  if (sourceId !== 'jawbreaker_sling') return false;
  const vfx = sprites.vfx;
  const speed = Math.hypot(vx, vy) || 1;
  const ux = vx / speed;
  const uy = vy / speed;
  const scale = clamp((radius * 2) / 12, 1.8, 3.4);
  drawPixelShadow(ctx, 'medium', x, y + radius * 0.75, scale * 0.6, 0.7);
  for (let g = 3; g >= 1; g--) {
    withAlpha(ctx, 0.38 - g * 0.1, () => {
      drawRotatedPixelSprite(ctx, getTintedSprite(vfx.rangerJawbreaker, PALETTE.coralLight), x - ux * 11 * g, y - uy * 11 * g, 0, scale * (1 - g * 0.07));
    });
  }
  for (let l = 0; l < 2; l++) {
    const o = (l === 0 ? 1 : -1) * radius * 0.6;
    drawPixelSegment(ctx, vfx.beamCore, x - uy * o - ux * radius * 1.2, y + ux * o - uy * radius * 1.2, x - uy * o - ux * radius * 2.6, y + ux * o - uy * radius * 2.6, 2, PALETTE.white, 0.7);
  }
  drawRotatedPixelSprite(ctx, vfx.rangerJawbreaker, x, y, rotation + age * 9, scale);
  drawSparkle(ctx, sprites, x - radius * 0.35, y - radius * 0.4, 0.6, PALETTE.white, 0.9);
  return true;
}

// ============================================================================
// HIT SIGNATURES
// ============================================================================

const RANGER_HIT_SIGNATURES: Readonly<Record<string, HitSignature>> = {
  twin_pistols: { colors: [PALETTE.coralDark, PALETTE.white], shape: 'square', count: 2, gravity: 200, sizeMin: 3, sizeMax: 4 },
  shotgun_blast: { colors: [PALETTE.coralDark, PALETTE.white], shape: 'square', count: 2, gravity: 200, sizeMin: 3, sizeMax: 4 },
  homing_arrow: { colors: [PALETTE.rose, PALETTE.butter, PALETTE.mint], shape: 'puff', count: 1, gravity: -30, sizeMin: 7, sizeMax: 10 },
  magic_longbow: { colors: [PALETTE.periwinkle, PALETTE.white], shape: 'debris', count: 3, gravity: 220, sizeMin: 3, sizeMax: 5 },
  explosive_crossbow: { colors: [PALETTE.cream, PALETTE.butterLight], shape: 'puff', count: 3, gravity: -20, sizeMin: 9, sizeMax: 14 },
  ricochet_revolver: { colors: SPRINKLES, shape: 'square', count: 2, gravity: 160, sizeMin: 3, sizeMax: 5 },
  frost_quiver: { colors: [PALETTE.babyBlue, PALETTE.coral], shape: 'debris', count: 3, gravity: 260, sizeMin: 3, sizeMax: 5 },
  gatling_turret: { colors: SPRINKLES, shape: 'square', count: 1, gravity: 160, sizeMin: 3, sizeMax: 4 },
  rain_of_arrows: { colors: SPRINKLES, shape: 'square', count: 3, gravity: 200, sizeMin: 2, sizeMax: 4 },
  piercing_rail_bow: { colors: [PALETTE.butterDark, CHOCOLATE], shape: 'debris', count: 3, gravity: 240, sizeMin: 3, sizeMax: 5 },
  frosting_nova: { colors: [PALETTE.rose, PALETTE.white], shape: 'spark', count: 3, gravity: 0, sizeMin: 4, sizeMax: 6 },
  jawbreaker_sling: { colors: SPRINKLES, shape: 'square', count: 3, gravity: 180, sizeMin: 3, sizeMax: 5 },
  taffy_tether: { colors: [PALETTE.mint, PALETTE.white], shape: 'puff', count: 1, gravity: -20, sizeMin: 7, sizeMax: 10 },
  pop_rocks_mine: { colors: RAINBOW, shape: 'spark', count: 3, gravity: 60, sizeMin: 3, sizeMax: 5 },
};

const RANGER_FUSION_HIT_SOURCE: Readonly<Record<string, string>> = {
  smart_bullets: 'ricochet_revolver',
  starlight_railgun: 'frosting_nova',
  cluster_cannon: 'explosive_crossbow',
  glacial_ricochet: 'frost_quiver',
  artillery_barrage: 'rain_of_arrows',
  frosted_sniper_burst: 'frost_quiver',
  peppermint_claymore: 'pop_rocks_mine',
  cinnamon_snare_net: 'piercing_rail_bow',
};

export function getRangerHitSignature(sourceId: string | undefined): HitSignature | undefined {
  if (!sourceId) return undefined;
  const fu = rangerFusion(sourceId);
  return RANGER_HIT_SIGNATURES[fu ? RANGER_FUSION_HIT_SOURCE[fu.base] : sourceId];
}
