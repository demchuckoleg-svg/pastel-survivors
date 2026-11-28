import { PALETTE, PIXEL_CHARS } from './palette';

/**
 * Dedicated offscreen `<canvas>` pixel-art sprite baker, symmetry helper,
 * tint/hit-flash cache, and integer-snapped Canvas 2D drawing primitives.
 *
 * Every offscreen canvas and draw call enforces `imageSmoothingEnabled = false`
 * so all 32x32 (heroes/bosses) and 16x16 (mobs/projectiles/VFX) sprites render
 * with razor-sharp integer pixels and zero vector anti-aliasing.
 */

export type ShadowSize = 'small' | 'medium' | 'large' | 'boss';

const flashCache = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
const tintCache = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();
const spriteUrlCache = new WeakMap<HTMLCanvasElement, string>();
let shadowCache: Record<ShadowSize, HTMLCanvasElement> | null = null;

/**
 * Creates a crisp offscreen pixel-art canvas with smoothing disabled.
 */
export function createPixelCanvas(
  width: number,
  height: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

/**
 * Mirrors a compact left-half pixel matrix horizontally into a full symmetrical grid.
 *
 * - For 32x32 heroes and bosses: pass a 16-column × 32-row half-grid (`halfWidth = 16`).
 * - For 16x16 mobs, pickups, and VFX: pass an 8-column × 16-row half-grid (`halfWidth = 8`).
 */
export function mirrorHorizontal(
  halfRows: readonly string[],
  halfWidth?: number
): string[] {
  const w = halfWidth ?? (halfRows[0]?.length ?? 8);
  const out: string[] = new Array(halfRows.length);
  for (let y = 0; y < halfRows.length; y++) {
    const padded = halfRows[y].padEnd(w, '.').slice(0, w);
    let mirrored = '';
    for (let x = w - 1; x >= 0; x--) {
      mirrored += padded[x];
    }
    out[y] = padded + mirrored;
  }
  return out;
}

/**
 * Bakes a character-grid pixel matrix onto an offscreen `<canvas>` at 1:1 integer pixels.
 */
export function bakeMatrix(
  rows: readonly string[],
  overrides?: Readonly<Record<string, string | null>>
): HTMLCanvasElement {
  const h = rows.length;
  const w = rows[0]?.length ?? 16;
  const { canvas, ctx } = createPixelCanvas(w, h);

  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const color =
        overrides && Object.prototype.hasOwnProperty.call(overrides, ch)
          ? overrides[ch]
          : PIXEL_CHARS[ch];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return canvas;
}

/**
 * Mirrors a half-width pixel matrix via `mirrorHorizontal()`, bakes it onto an offscreen
 * `<canvas>`, and applies optional asymmetric pixel overlays (e.g. held weapons, staves, bows).
 */
export function bakeMirrored(
  halfRows: readonly string[],
  halfWidth: number,
  overrides?: Readonly<Record<string, string | null>>,
  overlays?: ReadonlyArray<readonly [number, number, string]>
): HTMLCanvasElement {
  const fullRows = mirrorHorizontal(halfRows, halfWidth);
  const canvas = bakeMatrix(fullRows, overrides);
  if (overlays && overlays.length > 0) {
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < overlays.length; i++) {
      const [x, y, ch] = overlays[i];
      if (ch === '.' || ch === ' ') {
        ctx.clearRect(x, y, 1, 1);
        continue;
      }
      const color =
        overrides && Object.prototype.hasOwnProperty.call(overrides, ch)
          ? overrides[ch]
          : PIXEL_CHARS[ch];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return canvas;
}

/**
 * Auto-generates and caches a crisp 1-frame pure-white (`#FFFFFF`) silhouette
 * for damaged enemies and hit-flash feedback.
 */
export function getFlashSprite(src: HTMLCanvasElement): HTMLCanvasElement {
  const cached = flashCache.get(src);
  if (cached) return cached;
  const { canvas, ctx } = createPixelCanvas(src.width, src.height);
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = PALETTE.white;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  flashCache.set(src, canvas);
  return canvas;
}

/**
 * Auto-generates and caches a solid-color tinted copy of a grayscale/white 16x16 VFX sprite.
 * Preserves alpha and crisp pixel edges with zero per-frame allocations.
 */
export function getTintedSprite(
  src: HTMLCanvasElement,
  color: string
): HTMLCanvasElement {
  let byColor = tintCache.get(src);
  if (!byColor) {
    byColor = new Map<string, HTMLCanvasElement>();
    tintCache.set(src, byColor);
  }
  const cached = byColor.get(color);
  if (cached) return cached;

  const { canvas, ctx } = createPixelCanvas(src.width, src.height);
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  byColor.set(color, canvas);
  return canvas;
}

/**
 * Caches a PNG data URL for UI elements (class cards, icons, boss portraits).
 */
export function getSpriteDataUrl(canvas: HTMLCanvasElement): string {
  const cached = spriteUrlCache.get(canvas);
  if (cached) return cached;
  const url = canvas.toDataURL('image/png');
  spriteUrlCache.set(canvas, url);
  return url;
}

// ============================================================================
// PIXEL-ART GROUND SHADOWS (16x16 baked stepped ovals)
// ============================================================================

const SHADOW_SMALL_HALF = [
  '........',
  '........',
  '........',
  '........',
  '........',
  '......kk',
  '.....kkk',
  '....kkkk',
  '....kkkk',
  '.....kkk',
  '......kk',
  '........',
  '........',
  '........',
  '........',
  '........',
];

const SHADOW_MEDIUM_HALF = [
  '........',
  '........',
  '........',
  '........',
  '.....kkk',
  '...kkkkk',
  '..kkkkkk',
  '..kkkkkk',
  '..kkkkkk',
  '..kkkkkk',
  '...kkkkk',
  '.....kkk',
  '........',
  '........',
  '........',
  '........',
];

const SHADOW_LARGE_HALF = [
  '........',
  '........',
  '........',
  '....kkkk',
  '..kkkkkk',
  '.kkkkkkk',
  'kkkkkkkk',
  'kkkkkkkk',
  'kkkkkkkk',
  'kkkkkkkk',
  '.kkkkkkk',
  '..kkkkkk',
  '....kkkk',
  '........',
  '........',
  '........',
];

const SHADOW_BOSS_HALF = [
  '........',
  '........',
  '...kkkkk',
  '.kkkkkkk',
  'kkkkkkkk',
  'kkkkkkkk',
  'kkkkkkkk',
  'kkkkkkkk',
  'kkkkkkkk',
  'kkkkkkkk',
  'kkkkkkkk',
  'kkkkkkkk',
  '.kkkkkkk',
  '...kkkkk',
  '........',
  '........',
];

function getShadowAtlas(): Record<ShadowSize, HTMLCanvasElement> {
  if (shadowCache) return shadowCache;
  const shadowPalette = { k: PALETTE.shadow };
  shadowCache = {
    small: bakeMirrored(SHADOW_SMALL_HALF, 8, shadowPalette),
    medium: bakeMirrored(SHADOW_MEDIUM_HALF, 8, shadowPalette),
    large: bakeMirrored(SHADOW_LARGE_HALF, 8, shadowPalette),
    boss: bakeMirrored(SHADOW_BOSS_HALF, 8, shadowPalette),
  };
  return shadowCache;
}

/**
 * Draws a crisp pixel-art ground shadow centered at `(x, y)` without vector ellipses.
 */
export function drawPixelShadow(
  ctx: CanvasRenderingContext2D,
  size: ShadowSize,
  x: number,
  y: number,
  scaleX = 2,
  scaleY = 1
): void {
  const sprite = getShadowAtlas()[size];
  const w = Math.max(2, Math.round(sprite.width * scaleX));
  const h = Math.max(2, Math.round(sprite.height * scaleY));
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite, Math.round(x - w / 2), Math.round(y - h / 2), w, h);
}

// ============================================================================
// INTEGER-SNAPPED PIXEL SPRITE DRAW HELPERS
// ============================================================================

/**
 * Draws a pixel-art sprite centered at `(x, y)` with integer snapping,
 * optional horizontal flip, and optional 1-frame pure-white hit flash.
 */
export function drawPixelSprite(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  x: number,
  y: number,
  scale = 2,
  flipX = false,
  flash = false
): void {
  const img = flash ? getFlashSprite(sprite) : sprite;
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(y));
  if (flipX) {
    ctx.scale(-1, 1);
  }
  ctx.drawImage(img, Math.round(-w / 2), Math.round(-h / 2), w, h);
  ctx.restore();
}

/**
 * Draws a rotated pixel-art sprite centered at `(x, y)` with `imageSmoothingEnabled = false`.
 */
export function drawRotatedPixelSprite(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  x: number,
  y: number,
  angle: number,
  scale = 2,
  flipX = false,
  flash = false
): void {
  const img = flash ? getFlashSprite(sprite) : sprite;
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(angle);
  if (flipX) {
    ctx.scale(-1, 1);
  }
  ctx.drawImage(img, Math.round(-w / 2), Math.round(-h / 2), w, h);
  ctx.restore();
}

/**
 * Draws a tinted 16x16 pixel-art ring/zone/nova/halo sprite scaled to `radius * 2`.
 */
export function drawTintedPixelRing(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha = 1,
  rotation = 0
): void {
  if (radius <= 0.5 || alpha <= 0.005) return;
  const tinted = getTintedSprite(sprite, color);
  const d = Math.max(2, Math.round(radius * 2));
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = alpha;
  ctx.translate(Math.round(x), Math.round(y));
  if (rotation !== 0) {
    ctx.rotate(rotation);
  }
  ctx.drawImage(tinted, Math.round(-d / 2), Math.round(-d / 2), d, d);
  ctx.restore();
}

/**
 * Draws a pixel-art beam, tether, trail, or chain between `(x1, y1)` and `(x2, y2)`
 * by tiling a 16x16 pixel segment sprite along the axis — zero vector paths/strokes.
 */
export function drawPixelSegment(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
  color?: string,
  alpha = 1,
  tileStep?: number
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1 || alpha <= 0.005) return;

  const img = color ? getTintedSprite(sprite, color) : sprite;
  const angle = Math.atan2(dy, dx);
  const h = Math.max(2, Math.round(thickness));
  const step = tileStep ?? Math.max(8, Math.round(h));

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = alpha;
  ctx.translate(Math.round(x1), Math.round(y1));
  ctx.rotate(angle);

  if (len <= step * 1.25) {
    ctx.drawImage(img, 0, Math.round(-h / 2), Math.round(len), h);
  } else {
    let pos = 0;
    while (pos < len) {
      const segW = Math.min(step, len - pos);
      ctx.drawImage(img, Math.round(pos), Math.round(-h / 2), Math.ceil(segW), h);
      pos += step;
    }
  }
  ctx.restore();
}
