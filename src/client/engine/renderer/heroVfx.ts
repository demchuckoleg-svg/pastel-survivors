import type { SpriteAtlas } from '../../art/sprites';
import {
  drawMageBeam,
  drawMageProjectile,
  drawMageStrike,
  decorateMageStrikeGround,
  getMageHitSignature,
  isMageVfxSource,
  type Ctx,
  type HitSignature,
  type MageProjectileView,
  type MageStrikeView,
} from './mageVfx';
import {
  decorateRangerStrikeGround,
  drawRangerBeam,
  drawRangerProjectile,
  drawRangerStrike,
  getRangerHitSignature,
  isRangerVfxSource,
} from './rangerVfx';

/**
 * One entry point per render category for the High-graphics hero polish, so the Solo and
 * Co-op renderers stay hero-agnostic. Each hero module owns its own abilities and fusions
 * and returns false for anything that isn't its own.
 */

export function drawHeroProjectile(ctx: Ctx, sprites: SpriteAtlas, p: MageProjectileView & { seed?: number }): boolean {
  if (isMageVfxSource(p.sourceId)) return drawMageProjectile(ctx, sprites, p);
  if (isRangerVfxSource(p.sourceId)) return drawRangerProjectile(ctx, sprites, p);
  return false;
}

export function drawHeroBeam(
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
  return (
    drawMageBeam(ctx, sprites, sourceId, x1, y1, x2, y2, width, color, age, maxLife) ||
    drawRangerBeam(ctx, sprites, sourceId, x1, y1, x2, y2, width, color, age, maxLife)
  );
}

export function decorateHeroStrikeGround(ctx: Ctx, sprites: SpriteAtlas, s: MageStrikeView): void {
  if (isMageVfxSource(s.sourceId)) decorateMageStrikeGround(ctx, sprites, s);
  else if (isRangerVfxSource(s.sourceId)) decorateRangerStrikeGround(ctx, sprites, s);
}

export function drawHeroStrike(ctx: Ctx, sprites: SpriteAtlas, s: MageStrikeView): boolean {
  if (isMageVfxSource(s.sourceId)) return drawMageStrike(ctx, sprites, s);
  if (isRangerVfxSource(s.sourceId)) return drawRangerStrike(ctx, sprites, s);
  return false;
}

export function getHeroHitSignature(sourceId: string | undefined): HitSignature | undefined {
  return getMageHitSignature(sourceId) ?? getRangerHitSignature(sourceId);
}

export { drawRangerBoulder, drawRangerMark, drawRangerTether, drawRangerTripwire, drawRangerTurret } from './rangerVfx';
