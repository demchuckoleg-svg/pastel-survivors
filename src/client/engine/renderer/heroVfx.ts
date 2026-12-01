import type { SpriteAtlas } from '../../art/sprites';
import {
  drawMageBeam,
  drawMageProjectile,
  drawMageStrike,
  decorateMageNova,
  decorateMageStrikeGround,
  drawMageOrbitItem,
  getMageHitSignature,
  isMageVfxSource,
  type Ctx,
  type HitSignature,
  type MageStrikeView,
} from './mageVfx';
import {
  decorateKnightNova,
  decorateKnightStrikeGround,
  drawKnightBanner,
  drawKnightBarricade,
  drawKnightBeam,
  drawKnightBoulder,
  drawKnightCounterStance,
  drawKnightMeleeArc,
  drawKnightOrbitItem,
  drawKnightProjectile,
  drawKnightStrike,
  getKnightHitSignature,
  isKnightVfxSource,
  type KnightProjectileView,
} from './knightVfx';
import {
  decorateRangerStrikeGround,
  drawRangerBeam,
  drawRangerProjectile,
  drawRangerStrike,
  drawRangerBoulder,
  drawRangerTripwire,
  getRangerHitSignature,
  isRangerVfxSource,
  type TripwireView,
  drawRangerMark,
  type MarkView,
} from './rangerVfx';
import {
  decorateAlchemistNova,
  drawAlchemistBoulder,
  drawAlchemistEscortItem,
  drawAlchemistMark,
  drawAlchemistOrbitItem,
  drawAlchemistProjectile,
  drawAlchemistTether,
  drawAlchemistTotemAura,
  drawAlchemistTotemBody,
  drawAlchemistZone,
  getAlchemistHitSignature,
  isAlchemistVfxSource,
} from './alchemistVfx';

/**
 * One entry point per render category for the High-graphics hero polish, so the Solo and
 * Co-op renderers stay hero-agnostic. Each hero module owns its own abilities and fusions
 * and returns false for anything that isn't its own.
 */

export function drawHeroProjectile(ctx: Ctx, sprites: SpriteAtlas, p: KnightProjectileView & { seed?: number }): boolean {
  if (isMageVfxSource(p.sourceId)) return drawMageProjectile(ctx, sprites, p);
  if (isRangerVfxSource(p.sourceId)) return drawRangerProjectile(ctx, sprites, p);
  if (isKnightVfxSource(p.sourceId)) return drawKnightProjectile(ctx, sprites, p);
  if (isAlchemistVfxSource(p.sourceId)) return drawAlchemistProjectile(ctx, sprites, p);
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
    drawRangerBeam(ctx, sprites, sourceId, x1, y1, x2, y2, width, color, age, maxLife) ||
    drawKnightBeam(ctx, sprites, sourceId, x1, y1, x2, y2, width, color, age, maxLife)
  );
}

export function decorateHeroStrikeGround(ctx: Ctx, sprites: SpriteAtlas, s: MageStrikeView): void {
  if (isMageVfxSource(s.sourceId)) decorateMageStrikeGround(ctx, sprites, s);
  else if (isRangerVfxSource(s.sourceId)) decorateRangerStrikeGround(ctx, sprites, s);
  else if (isKnightVfxSource(s.sourceId)) decorateKnightStrikeGround(ctx, sprites, s);
}

export function drawHeroStrike(ctx: Ctx, sprites: SpriteAtlas, s: MageStrikeView): boolean {
  if (isMageVfxSource(s.sourceId)) return drawMageStrike(ctx, sprites, s);
  if (isRangerVfxSource(s.sourceId)) return drawRangerStrike(ctx, sprites, s);
  if (isKnightVfxSource(s.sourceId)) return drawKnightStrike(ctx, sprites, s);
  return false;
}

export function getHeroHitSignature(sourceId: string | undefined): HitSignature | undefined {
  return getMageHitSignature(sourceId) ?? getRangerHitSignature(sourceId) ?? getKnightHitSignature(sourceId) ?? getAlchemistHitSignature(sourceId);
}

export function decorateHeroNova(ctx: Ctx, sprites: SpriteAtlas, sourceId: string, x: number, y: number, radius: number, age: number, maxLife: number): void {
  decorateMageNova(ctx, sprites, sourceId, x, y, radius, age, maxLife);
  decorateKnightNova(ctx, sprites, sourceId, x, y, radius, age, maxLife);
  decorateAlchemistNova(ctx, sprites, sourceId, x, y, radius, age, maxLife);
}

export function drawHeroOrbitItem(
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
  return (
    drawMageOrbitItem(ctx, sprites, sourceId, x, y, itemRadius, age, index) ||
    drawKnightOrbitItem(ctx, sprites, sourceId, x, y, itemRadius, age, index, angle, cx, cy) ||
    drawAlchemistOrbitItem(ctx, sprites, sourceId, x, y, itemRadius, age, index)
  );
}

export function drawHeroTripwire(ctx: Ctx, sprites: SpriteAtlas, tr: TripwireView): boolean {
  return drawRangerTripwire(ctx, sprites, tr) || drawKnightBarricade(ctx, sprites, tr);
}

export function drawHeroBoulder(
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
  return (
    drawRangerBoulder(ctx, sprites, sourceId, x, y, vx, vy, radius, rotation, age) ||
    drawKnightBoulder(ctx, sprites, sourceId, x, y, vx, vy, radius, rotation, age) ||
    drawAlchemistBoulder(ctx, sprites, sourceId, x, y, vx, vy, radius, age)
  );
}

export { drawKnightBanner as drawHeroBanner, drawKnightCounterStance as drawHeroCounterStance, drawKnightMeleeArc as drawHeroMeleeArc };
export { drawRangerTether, drawRangerTurret } from './rangerVfx';

export function drawHeroMark(ctx: Ctx, sprites: SpriteAtlas, m: MarkView): boolean {
  return drawRangerMark(ctx, sprites, m) || drawAlchemistMark(ctx, sprites, m);
}

export {
  drawAlchemistZone as drawHeroZone,
  drawAlchemistTotemAura as drawHeroTotemAura,
  drawAlchemistTotemBody as drawHeroTotemBody,
  drawAlchemistEscortItem as drawHeroEscortItem,
  drawAlchemistTether as drawHeroLinkTether,
};
