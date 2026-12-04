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
  easeOutBack,
  hash01,
  withAlpha,
  type Ctx,
  type HitSignature,
  type MageProjectileView,
} from './mageVfx';
import { type FusionRef, type MarkView } from './rangerVfx';

/**
 * High-graphics-only Alchemist ability polish. Same contract as `mageVfx.ts`: stateless,
 * age-driven, screen-space, and only called on `high` graphics. Each `draw*` returns true
 * when it fully replaced the Medium visual, false to fall back to it.
 */

const ESPRESSO = '#7a5240';
const APPLE = '#9fd86b';

const ALCHEMIST_SOURCES = new Set<string>([
  'healing_mist',
  'acid_flask',
  'haste_aura',
  'protective_ward',
  'venom_nova',
  'frost_tonic',
  'bouncing_vial',
  'revive_totem',
  'gravity_potion',
  'starlight_elixir',
  'caramel_beam',
  'honeycomb_drones',
  'fizzy_soda_arc',
  'gelatin_dispenser',
]);

const ALCHEMIST_FUSIONS = new Set<string>([
  'sanctuary_choir',
  'caustic_singularity',
  'aegis_lantern',
  'plague_glacier',
  'celestial_panacea',
  'kaleidoscope_sugar_beam',
  'royal_jelly_swarm',
  'soda_fountain_coil',
]);

export function alchemistFusion(sourceId: string | undefined): FusionRef | null {
  if (!sourceId) return null;
  const m = /^(.*)_(a|b)$/.exec(sourceId);
  const base = m ? m[1] : sourceId;
  if (!ALCHEMIST_FUSIONS.has(base)) return null;
  return { base, branch: m && m[2] === 'b' ? 'B' : 'A', bare: !m };
}

export function isAlchemistVfxSource(sourceId: string | undefined): boolean {
  return sourceId !== undefined && (ALCHEMIST_SOURCES.has(sourceId) || alchemistFusion(sourceId) !== null);
}

/** Bubbles that rise from random spots inside a radius, grow, and pop. */
function bubbles(ctx: Ctx, sprites: SpriteAtlas, x: number, y: number, r: number, age: number, n: number, color: string, alpha: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const period = 0.9 + hash01(seed + i * 1.3) * 0.7;
    const ph = ((age + hash01(seed + i) * period) % period) / period;
    const a = hash01(seed + i * 2.1 + Math.floor((age + hash01(seed + i) * period) / period) * 0.37) * TAU;
    const d = r * Math.sqrt(hash01(seed + i * 3.7 + Math.floor((age + hash01(seed + i) * period) / period) * 0.53));
    const bx = x + Math.cos(a) * d;
    const by = y + Math.sin(a) * d * 0.7 - ph * 10;
    if (ph < 0.85) {
      withAlpha(ctx, alpha, () => drawPixelSprite(ctx, getTintedSprite(sprites.vfx.alchemistBubble, color), bx, by, 0.8 + ph * 1.2));
      withAlpha(ctx, alpha, () => drawPixelSprite(ctx, sprites.vfx.alchemistBubble, bx, by, 0.8 + ph * 1.2));
    } else {
      drawTintedPixelRing(ctx, sprites.vfx.novaRing, bx, by, 6 + (ph - 0.85) * 40, PALETTE.white, alpha * (1 - (ph - 0.85) / 0.15));
    }
  }
}

// ============================================================================
// ZONES (Strawberry Heal Pools, Acid Glaze Flasks, Gravity Truffle, Soda Fountain Choir, Sour Apple Vortex)
// ============================================================================

export interface ZoneView {
  sourceId: string;
  visualKind: string;
  x: number;
  y: number;
  radius: number;
  color: string;
  ringColor: string;
  age: number;
  maxLife: number;
  /**
   * Frame-stable noise seed from the zone's world position. x / y above are screen space and
   * shift with the camera, so seeding from them re-rolls every scattered particle each frame.
   */
  seed?: number;
}

/** Pool heal tick timing (mirrors the sim's healing_mist zone: first tick at 0.12 s, then every 0.72 s). */
const HEAL_POOL_FIRST_TICK = 0.12;
const HEAL_POOL_TICK = 0.72;

/**
 * Strawberry Heal Pools (the Alchemist's signature): a jam splash on landing, a glossy
 * strawberry pool with bobbing seeds and berries, a mint heal pulse on every heal tick,
 * and outlined plus signs floating up.
 */
function drawStrawberryHealPool(ctx: Ctx, sprites: SpriteAtlas, z: ZoneView, r: number, alpha: number, seed: number): void {
  const vfx = sprites.vfx;

  // Landing splash: a white shock ring and jam droplets flung out in an arc.
  if (z.age < 0.4) {
    const k = z.age / 0.4;
    drawTintedPixelRing(ctx, vfx.novaRing, z.x, z.y, z.radius * (0.3 + 0.85 * Math.sqrt(k)), PALETTE.white, (1 - k) * 0.9);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + hash01(seed + i) * 0.5;
      const d = z.radius * (0.25 + 0.75 * k) * (0.8 + hash01(seed + i * 2.3) * 0.4);
      const hop = Math.sin(k * Math.PI) * (10 + hash01(seed + i * 3.1) * 10);
      const size = (3.5 + hash01(seed + i * 1.7) * 2) * (1 - k * 0.5);
      drawTintedPixelRing(ctx, vfx.zoneFill, z.x + Math.cos(a) * d, z.y + Math.sin(a) * d * 0.7 - hop, size, i % 3 === 0 ? PALETTE.roseDark : PALETTE.coral, 1 - k * 0.6);
    }
  }

  // Pool body: jam fill, a brighter core, and a glossy highlight.
  drawTintedPixelRing(ctx, vfx.zoneFill, z.x, z.y, r, PALETTE.rose, alpha * 0.38);
  drawTintedPixelRing(ctx, vfx.zoneFill, z.x, z.y + r * 0.05, r * 0.68, PALETTE.coral, alpha * 0.28);
  drawTintedPixelRing(ctx, vfx.zoneFill, z.x - r * 0.32, z.y - r * 0.28, r * 0.22, PALETTE.white, alpha * 0.4);

  // Swirling syrup puffs.
  for (let i = 0; i < 5; i++) {
    const a = z.age * 0.7 + (i * TAU) / 5;
    const d = r * (0.42 + 0.2 * Math.sin(z.age * 1.4 + i));
    drawTintedPixelRing(ctx, vfx.zoneFill, z.x + Math.cos(a) * d, z.y + Math.sin(a) * d * 0.7, r * 0.22, PALETTE.coralLight, alpha * 0.45);
  }

  // Strawberry seeds speckled through the pool.
  withAlpha(ctx, alpha * 0.9, () => {
    for (let i = 0; i < 14; i++) {
      const a = hash01(seed + i * 6.1) * TAU;
      const d = r * 0.85 * Math.sqrt(hash01(seed + i * 7.3));
      const bob = Math.sin(z.age * 3 + i) * 1.5;
      const sx = Math.round(z.x + Math.cos(a) * d);
      const sy = Math.round(z.y + Math.sin(a) * d * 0.7 + bob);
      ctx.fillStyle = PALETTE.butterDark;
      ctx.fillRect(sx - 1, sy - 2, 2, 3);
      ctx.fillStyle = PALETTE.butterLight;
      ctx.fillRect(sx - 1, sy - 2, 1, 1);
    }
  });

  // Heal pulse: a mint ring rolls out from the centre on every heal tick.
  if (z.age >= HEAL_POOL_FIRST_TICK) {
    const ph = ((z.age - HEAL_POOL_FIRST_TICK) % HEAL_POOL_TICK) / HEAL_POOL_TICK;
    if (ph < 0.6) {
      const k = ph / 0.6;
      const pr = r * (0.15 + 0.85 * (1 - (1 - k) * (1 - k)));
      drawTintedPixelRing(ctx, vfx.novaRing, z.x, z.y, pr, PALETTE.mint, alpha * (1 - k) * 0.9);
      drawTintedPixelRing(ctx, vfx.novaRing, z.x, z.y, pr * 0.8, PALETTE.white, alpha * (1 - k) * 0.6);
    }
  }

  // Little strawberries bobbing on the surface.
  const berries = 3;
  for (let i = 0; i < berries; i++) {
    const a = z.age * 0.45 + (i * TAU) / berries + seed;
    const d = r * 0.58;
    const bob = Math.sin(z.age * 3.2 + i * 2) * 2.5;
    const bx = z.x + Math.cos(a) * d;
    const by = z.y + Math.sin(a) * d * 0.7 + bob;
    drawTintedPixelRing(ctx, vfx.zoneFill, bx, by + 7, 7, PALETTE.roseDark, alpha * 0.35);
    withAlpha(ctx, alpha, () => {
      drawRotatedPixelSprite(ctx, vfx.alchemistStrawberry, bx, by, Math.sin(z.age * 2.4 + i) * 0.25, 1.6);
    });
  }

  // Plus signs float up and fade (mint and white).
  for (let i = 0; i < 6; i++) {
    const ph = (z.age * 0.75 + i / 6) % 1;
    const cycle = Math.floor(z.age * 0.75 + i / 6);
    const a = hash01(seed + i * 4.4 + cycle * 0.71) * TAU;
    const d = r * 0.7 * Math.sqrt(hash01(seed + i * 5.1 + cycle * 0.29));
    // Plain baked sprites at a whole-pixel scale: a tinted fill over a scaled outline turned grey and smeary as it faded.
    withAlpha(ctx, alpha * Math.min(1, Math.sin(ph * Math.PI) * 1.6), () => {
      drawPixelSprite(ctx, i % 2 ? vfx.alchemistPlus : vfx.alchemistPlusMint, z.x + Math.cos(a) * d, z.y + Math.sin(a) * d * 0.6 - ph * 30, 2);
    });
  }

  // Twinkles on the rim.
  for (let i = 0; i < 3; i++) {
    const ph = (z.age * 1.1 + i / 3) % 1;
    const a = hash01(seed + i * 9.7 + Math.floor(z.age * 1.1 + i / 3)) * TAU;
    drawSparkle(ctx, sprites, z.x + Math.cos(a) * r * 0.92, z.y + Math.sin(a) * r * 0.92 * 0.75, 1.2, PALETTE.white, alpha * Math.sin(ph * Math.PI));
  }

  drawTintedPixelRing(ctx, vfx.zoneRingSolid, z.x, z.y, r * 0.98, PALETTE.roseDark, alpha * 0.35);
  drawTintedPixelRing(ctx, vfx.zoneRingDashed, z.x, z.y, r, z.ringColor, alpha * 0.95, z.age * 0.35);
}

export function drawAlchemistZone(ctx: Ctx, sprites: SpriteAtlas, z: ZoneView): boolean {
  if (!isAlchemistVfxSource(z.sourceId)) return false;
  const vfx = sprites.vfx;
  const fu = alchemistFusion(z.sourceId);
  const alpha = clamp(Math.min(z.age / 0.2, (z.maxLife - z.age) / 0.35), 0, 1);
  const seed = z.seed ?? Math.round(z.x) * 0.11 + Math.round(z.y) * 0.17;
  const grow = easeOutBack(clamp(z.age / 0.3, 0, 1));
  const r = z.radius * (0.4 + 0.6 * grow) * (1 + Math.sin(z.age * 5.2) * 0.03);

  // A flask arcs in and smashes where a thrown pool lands.
  const thrown = z.sourceId === 'acid_flask' || z.sourceId === 'gravity_potion' || fu?.base === 'caustic_singularity';
  if (thrown && z.age < 0.3) {
    const k = z.age / 0.3;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + seed;
      drawRotatedPixelSprite(ctx, getTintedSprite(vfx.particleDebris, PALETTE.babyBlueLight), z.x + Math.cos(a) * 30 * k, z.y + Math.sin(a) * 18 * k - Math.sin(k * Math.PI) * 14, a + k * 6, 0.6);
    }
    drawTintedPixelRing(ctx, vfx.novaRing, z.x, z.y, 10 + k * 30, PALETTE.white, 1 - k);
  }

  if (z.sourceId === 'healing_mist') {
    drawStrawberryHealPool(ctx, sprites, z, r, alpha, seed);
    return true;
  }

  if (fu?.base === 'sanctuary_choir') {
    const espresso = fu?.branch === 'B';
    const soda = fu?.branch === 'A';
    const base = espresso ? ESPRESSO : soda ? PALETTE.babyBlue : PALETTE.rose;
    drawTintedPixelRing(ctx, vfx.zoneFill, z.x, z.y, r, base, alpha * 0.22);
    // Drifting mist puffs inside the pool.
    for (let i = 0; i < 6; i++) {
      const a = z.age * 0.6 + (i * TAU) / 6;
      const d = r * (0.35 + 0.25 * Math.sin(z.age * 1.3 + i));
      drawTintedPixelRing(ctx, vfx.zoneFill, z.x + Math.cos(a) * d, z.y + Math.sin(a) * d * 0.7, r * 0.3, espresso ? PALETTE.cream : PALETTE.coralLight, alpha * 0.3);
    }
    if (soda) bubbles(ctx, sprites, z.x, z.y, r * 0.8, z.age, 7, PALETTE.babyBlueLight, alpha, seed);
    // Little plus signs (healing) float up and fade.
    for (let i = 0; i < 4; i++) {
      const ph = (z.age * 0.7 + i / 4) % 1;
      const a = hash01(seed + i * 4.4 + Math.floor(z.age * 0.7 + i / 4)) * TAU;
      const d = r * 0.6 * hash01(seed + i * 5.1);
      withAlpha(ctx, alpha * Math.sin(ph * Math.PI), () => {
        drawOutlinedTint(ctx, vfx.alchemistPlus, z.x + Math.cos(a) * d, z.y + Math.sin(a) * d * 0.6 - ph * 24, espresso ? PALETTE.cream : PALETTE.white, 2);
      });
    }
    if (espresso) {
      // Espresso Basilica: steam curls rising off a coffee pool with a cream ring.
      drawTintedPixelRing(ctx, vfx.zoneRingSolid, z.x, z.y, r * 0.55, PALETTE.cream, alpha * 0.8, z.age * 0.4);
      for (let s = 0; s < 3; s++) {
        const ph = (z.age * 0.5 + s / 3) % 1;
        drawTintedPixelRing(ctx, vfx.zoneFill, z.x + Math.sin(ph * 6 + s) * 8 + (s - 1) * 18, z.y - ph * 40, 6 + ph * 6, PALETTE.white, alpha * 0.5 * (1 - ph));
      }
    }
    drawTintedPixelRing(ctx, vfx.zoneRingDashed, z.x, z.y, r, z.ringColor, alpha * 0.85, z.age * 0.35);
    return true;
  }

  if (z.sourceId === 'acid_flask') {
    // Acid glaze pool: bubbles that grow and pop.
    drawTintedPixelRing(ctx, vfx.zoneFill, z.x, z.y, r, z.color, alpha * 0.32);
    drawTintedPixelRing(ctx, vfx.zoneFill, z.x - r * 0.15, z.y - r * 0.1, r * 0.55, PALETTE.butter, alpha * 0.35);
    bubbles(ctx, sprites, z.x, z.y, r * 0.75, z.age, 6, PALETTE.butterDark, alpha, seed);
    drawTintedPixelRing(ctx, vfx.zoneRingDashed, z.x, z.y, r, z.ringColor, alpha * 0.85, z.age * 0.35);
    return true;
  }

  if (z.sourceId === 'gravity_potion' || fu?.base === 'caustic_singularity') {
    // Vortex: spiral arms of sugar spiralling into a dark truffle centre.
    const apple = fu?.branch === 'A';
    const crucible = fu?.branch === 'B';
    const arm = apple ? APPLE : crucible ? PALETTE.coral : PALETTE.lavender;
    drawTintedPixelRing(ctx, vfx.zoneFill, z.x, z.y, r, z.color, alpha * 0.25);
    for (let armI = 0; armI < 3; armI++) {
      for (let s = 0; s < 7; s++) {
        const ph = ((z.age * 0.8 + s / 7) % 1);
        const d = r * (1 - ph) * 0.95;
        const a = armI * (TAU / 3) + ph * 4.2 + z.age * 2.4;
        drawTintedPixelRing(ctx, vfx.zoneFill, z.x + Math.cos(a) * d, z.y + Math.sin(a) * d * 0.75, 3 + (1 - ph) * 3, s % 2 ? arm : PALETTE.white, alpha * (0.4 + ph * 0.6));
      }
    }
    if (crucible) {
      // Candy Melt Crucible: molten candy bubbling in a pot rim.
      drawTintedPixelRing(ctx, vfx.zoneRingSolid, z.x, z.y, r * 0.7, PALETTE.slateDark, alpha);
      bubbles(ctx, sprites, z.x, z.y, r * 0.55, z.age, 6, PALETTE.coral, alpha, seed);
    }
    drawOutlinedTint(ctx, vfx.projOrbGeneric, z.x, z.y, apple ? PALETTE.sageDark : PALETTE.slateDark, 1.2 + Math.sin(z.age * 6) * 0.1);
    drawTintedPixelRing(ctx, vfx.zoneRingDashed, z.x, z.y, r, z.ringColor, alpha * 0.85, -z.age * 0.6);
    return true;
  }
  return false;
}

// ============================================================================
// NOVAS (Sugar-Rush Aura, Sour Gummy Nova, Sour Slushie Glacier)
// ============================================================================

export function decorateAlchemistNova(ctx: Ctx, sprites: SpriteAtlas, sourceId: string, x: number, y: number, radius: number, age: number, maxLife: number): void {
  const fu = alchemistFusion(sourceId);
  if (sourceId !== 'haste_aura' && sourceId !== 'venom_nova' && fu?.base !== 'plague_glacier') return;
  const vfx = sprites.vfx;
  const k = clamp(age / Math.max(0.05, maxLife), 0, 1);
  const fade = 1 - k;
  if (sourceId === 'haste_aura') {
    // Speed chevrons race outward with the ring.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const d = radius + 8;
      const cx = x + Math.cos(a) * d;
      const cy = y + Math.sin(a) * d;
      for (const s of [-0.6, 0.6]) {
        drawPixelSegment(ctx, vfx.beamBody, cx - Math.cos(a + s) * 15, cy - Math.sin(a + s) * 15, cx, cy, 7, PALETTE.outline, fade);
      }
      for (const s of [-0.6, 0.6]) {
        drawPixelSegment(ctx, vfx.beamBody, cx - Math.cos(a + s) * 14, cy - Math.sin(a + s) * 14, cx, cy, 4, PALETTE.white, fade);
      }
    }
    return;
  }
  // Sour gummies spray out; the glacier forks add frost shards.
  const glacier = !!fu;
  const warhead = fu?.branch === 'B';
  const gummies = [PALETTE.mint, APPLE, PALETTE.butter, PALETTE.coral];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + hash01(i) * 0.5;
    const d = radius * (0.7 + hash01(i * 3) * 0.3);
    const hop = Math.sin(k * Math.PI) * 10;
    drawOutlinedTint(ctx, vfx.projOrbGeneric, x + Math.cos(a) * d, y + Math.sin(a) * d - hop, gummies[i % gummies.length], 0.9 * fade + 0.4, 0.75 * fade + 0.35, a);
  }
  if (glacier) {
    for (let i = 0; i < (warhead ? 12 : 8); i++) {
      const a = (i / (warhead ? 12 : 8)) * TAU + 0.2;
      const d = radius * (0.85 + 0.15 * Math.sin(age * 10 + i));
      withAlpha(ctx, fade, () => drawRotatedPixelSprite(ctx, sprites.projectiles.ice, x + Math.cos(a) * d, y + Math.sin(a) * d, a, warhead ? 1.6 : 1.2));
    }
    if (warhead && k < 0.3) drawTintedPixelRing(ctx, vfx.novaRing, x, y, radius * (0.3 + k * 2), PALETTE.white, 1 - k / 0.3);
  }
}

// ============================================================================
// ORBITALS (Marzipan Ward)
// ============================================================================

export function drawAlchemistOrbitItem(ctx: Ctx, sprites: SpriteAtlas, sourceId: string, x: number, y: number, itemRadius: number, age: number, index: number): boolean {
  if (sourceId !== 'protective_ward') return false;
  const vfx = sprites.vfx;
  const bob = Math.sin(age * 4 + index * 1.7) * 3;
  const scale = clamp((itemRadius * 1.5) / 16, 1.9, 2.4);
  drawTintedPixelRing(ctx, vfx.zoneFill, x, y + bob, Math.min(26, itemRadius * 1.15), PALETTE.butterLight, 0.35 + 0.1 * Math.sin(age * 6 + index));
  drawPixelSprite(ctx, vfx.orbitalWard, x, y + bob, scale);
  // A shimmer runs across each ward in turn.
  const sh = (age * 0.8 + index * 0.3) % 1;
  if (sh < 0.25) drawSparkle(ctx, sprites, x - 6 + sh * 48, y + bob - 6, 0.8, PALETTE.white, 1 - sh / 0.25);
  return true;
}

// ============================================================================
// PROJECTILES (Frozen Mint Tonic, Bouncy Boba, Starlight Soda, Celestial Soda Pop)
// ============================================================================

export function drawAlchemistProjectile(ctx: Ctx, sprites: SpriteAtlas, p: MageProjectileView): boolean {
  const vfx = sprites.vfx;
  const fu = alchemistFusion(p.sourceId);
  const speed = Math.hypot(p.vx, p.vy);
  const dirX = speed > 1 ? p.vx / speed : Math.cos(p.rotation);
  const dirY = speed > 1 ? p.vy / speed : Math.sin(p.rotation);
  const img = sprites.projectiles.vial;
  const scale = clamp(p.scale, 1.6, 2.3);
  // Vials tumble end over end; liquid sloshes as a coloured glow.
  const spin = p.age * 9;

  if (p.sourceId === 'frost_tonic') {
    for (let g = 4; g >= 1; g--) {
      drawTintedPixelRing(ctx, vfx.zoneFill, p.x - dirX * 9 * g, p.y - dirY * 9 * g, 9 - g, g % 2 ? PALETTE.babyBlueLight : PALETTE.white, 0.85 - g * 0.15);
    }
    drawTintedPixelRing(ctx, vfx.zoneFill, p.x, p.y, 13, PALETTE.babyBlue, 0.45);
    drawRotatedPixelSprite(ctx, img, p.x, p.y, spin, scale);
    if ((p.age * 3) % 1 < 0.2) drawSparkle(ctx, sprites, p.x + 4, p.y - 6, 0.7, PALETTE.white, 1);
    return true;
  }
  if (p.sourceId === 'bouncing_vial') {
    // Bouncy Boba: boba pearls trail behind the bottle.
    for (let g = 4; g >= 1; g--) {
      const wob = Math.sin(p.age * 16 + g) * 3;
      drawOutlinedTint(ctx, vfx.projOrbGeneric, p.x - dirX * 11 * g - dirY * wob, p.y - dirY * 11 * g + dirX * wob, PALETTE.slateDark, 0.8 - g * 0.08);
    }
    drawTintedPixelRing(ctx, vfx.zoneFill, p.x, p.y, 12, PALETTE.peachLight, 0.5);
    drawRotatedPixelSprite(ctx, img, p.x, p.y, spin, scale);
    return true;
  }
  if (p.sourceId === 'starlight_elixir' || fu?.base === 'celestial_panacea') {
    const comet = fu?.branch === 'A';
    const astral = fu?.branch === 'B';
    if (comet) {
      // Comet Boba Splash: a long glowing comet tail.
      for (let g = 6; g >= 1; g--) {
        drawTintedPixelRing(ctx, vfx.zoneFill, p.x - dirX * 7 * g, p.y - dirY * 7 * g, 9 - g, g % 2 ? PALETTE.coralLight : PALETTE.butterLight, 0.75 - g * 0.1);
      }
    }
    // Star sparkles shed along the path; the astral fork links them like a constellation.
    const stars: Array<{ x: number; y: number }> = [];
    for (let s = 0; s < 4; s++) {
      const ph = (p.age * 2.5 + s / 4) % 1;
      const d = 12 + ph * 40;
      const side = (hash01(s + 3) - 0.5) * 16;
      const sx = p.x - dirX * d - dirY * side;
      const sy = p.y - dirY * d + dirX * side;
      stars.push({ x: sx, y: sy });
      drawSparkle(ctx, sprites, sx, sy, 1.4 * (1 - ph) + 0.3, s % 2 ? PALETTE.butter : PALETTE.white, 1 - ph * 0.7);
    }
    if (astral) {
      for (let s = 1; s < stars.length; s++) {
        drawPixelSegment(ctx, vfx.beamCore, stars[s - 1].x, stars[s - 1].y, stars[s].x, stars[s].y, 2, PALETTE.periwinkle, 0.6);
      }
      drawTintedPixelRing(ctx, vfx.zoneFill, p.x, p.y, 14, PALETTE.periwinkle, 0.4);
    }
    drawTintedPixelRing(ctx, vfx.zoneFill, p.x, p.y, 13, PALETTE.butterLight, 0.55);
    drawRotatedPixelSprite(ctx, img, p.x, p.y, spin, astral ? scale * 1.15 : scale);
    return true;
  }
  return false;
}

// ============================================================================
// TOTEMS (Cupcake Totem, Marzipan Lantern)
// ============================================================================

export interface TotemView {
  sourceId: string;
  x: number;
  y: number;
  radius: number;
  age: number;
  maxLife: number;
  isAegisLantern: boolean;
  visualBranch?: 'A' | 'B';
}

/** Ground aura under a totem. */
export function drawAlchemistTotemAura(ctx: Ctx, sprites: SpriteAtlas, t: TotemView): boolean {
  if (t.sourceId !== 'revive_totem' && t.sourceId !== 'aegis_lantern') return false;
  const vfx = sprites.vfx;
  const col = t.isAegisLantern ? (t.visualBranch === 'B' ? PALETTE.rose : PALETTE.butter) : PALETTE.mint;
  const grow = easeOutBack(clamp(t.age / 0.4, 0, 1));
  const r = t.radius * grow;
  drawTintedPixelRing(ctx, vfx.zoneFill, t.x, t.y, r, col, 0.14);
  drawTintedPixelRing(ctx, vfx.zoneRingDashed, t.x, t.y, r, col, 0.78, t.age * 0.4);
  // A pulse ring flows outward every second.
  const ph = t.age % 1.2 / 1.2;
  drawTintedPixelRing(ctx, vfx.novaRing, t.x, t.y, r * (0.2 + ph * 0.8), PALETTE.white, 0.6 * (1 - ph));
  return true;
}

/** The totem body: bobbing, glowing, with a flickering candle or beacon on top. */
export function drawAlchemistTotemBody(ctx: Ctx, sprites: SpriteAtlas, t: TotemView): boolean {
  if (t.sourceId !== 'revive_totem' && t.sourceId !== 'aegis_lantern') return false;
  const vfx = sprites.vfx;
  const land = easeOutBack(clamp(t.age / 0.35, 0, 1));
  const bob = Math.round(Math.sin(t.age * 4.5) * 2);
  const y = t.y - 2 + bob - (1 - land) * 30;
  drawPixelShadow(ctx, 'medium', t.x, t.y + 12, 1.75 * (0.6 + 0.4 * land), 0.7);
  if (t.isAegisLantern && t.visualBranch === 'A') {
    // Sugar Glass Spire: a tall glassy spire with light running up it.
    drawPixelSegment(ctx, vfx.beamBody, t.x, t.y + 8, t.x, y - 62, 16, PALETTE.outline, 1);
    drawPixelSegment(ctx, vfx.beamBody, t.x, t.y + 8, t.x, y - 62, 11, PALETTE.babyBlueLight, 1);
    drawPixelSegment(ctx, vfx.beamBody, t.x - 2, t.y + 6, t.x - 2, y - 60, 3, PALETTE.white, 0.9);
    const run = (t.age * 1.5) % 1;
    drawSparkle(ctx, sprites, t.x, t.y + 6 - run * 70, 1.4, PALETTE.white, 1);
    drawSparkle(ctx, sprites, t.x, y - 64, 1 + 0.4 * Math.sin(t.age * 6), PALETTE.babyBlueLight, 1);
  }
  drawPixelSprite(ctx, t.isAegisLantern ? vfx.totemAegis : vfx.totemMint, t.x, y, 2);
  if (t.isAegisLantern && t.visualBranch === 'B') {
    // Cupcake Beacon: two sweeping light beams.
    for (const off of [0, Math.PI]) {
      const a = t.age * 2 + off;
      drawPixelSegment(ctx, vfx.beamBody, t.x, y - 14, t.x + Math.cos(a) * 60, y - 14 + Math.sin(a) * 26, 10, PALETTE.butterLight, 0.35);
    }
  }
  // Candle flame flicker on top.
  const flick = 0.8 + 0.3 * Math.sin(t.age * 23) + 0.15 * Math.sin(t.age * 37);
  drawTintedPixelRing(ctx, vfx.zoneFill, t.x, y - 18, 5 * flick, PALETTE.butter, 0.9);
  drawTintedPixelRing(ctx, vfx.zoneFill, t.x, y - 19, 2.5 * flick, PALETTE.white, 1);
  // Hearts of light float up for the revive totem.
  if (!t.isAegisLantern) {
    for (let i = 0; i < 2; i++) {
      const ph = (t.age * 0.6 + i * 0.5) % 1;
      withAlpha(ctx, Math.sin(ph * Math.PI), () => drawPixelSprite(ctx, getTintedSprite(vfx.alchemistPlus, PALETTE.mint), t.x + (i ? 12 : -12), y - 20 - ph * 26, 1.1));
    }
  }
  return true;
}

// ============================================================================
// MARKS (Catalyst Pop, Kaleidoscope Catalyst)
// ============================================================================

export function drawAlchemistMark(ctx: Ctx, sprites: SpriteAtlas, m: MarkView): boolean {
  const fu = alchemistFusion(m.sourceId);
  if (m.sourceId !== 'caramel_beam' && fu?.base !== 'kaleidoscope_sugar_beam') return false;
  const vfx = sprites.vfx;
  const kaleido = !!fu;
  const boss = fu?.branch === 'B';
  if (!m.detonated) {
    const p = clamp(m.age / Math.max(0.05, m.fuseDuration), 0, 1);
    // A reaction brews: a shrinking ring, bubbles fizzing faster, rainbow facets for the kaleidoscope.
    const r = Math.max(boss ? 64 : 30, m.radius * (0.9 - p * 0.45));
    drawTintedPixelRing(ctx, vfx.zoneFill, m.x, m.y, r, m.color, 0.12 + p * 0.18);
    drawTintedPixelRing(ctx, vfx.zoneRingDashed, m.x, m.y, r, kaleido ? RAINBOW[Math.floor(m.age * 8) % RAINBOW.length] : m.color, 0.9, m.age * (2 + p * 6));
    bubbles(ctx, sprites, m.x, m.y, r * 0.8, m.age * (1 + p * 2), boss ? 8 : 5, m.color, 0.9, Math.round(m.x) * 0.3);
    if (kaleido) {
      const n = boss ? 8 : 6;
      for (let i = 0; i < n; i++) {
        const a = m.age * 1.5 + (i * TAU) / n;
        drawPixelSegment(ctx, vfx.beamCore, m.x, m.y, m.x + Math.cos(a) * r, m.y + Math.sin(a) * r, 2, RAINBOW[i % RAINBOW.length], 0.6);
      }
    }
    return true;
  }
  // Pop: a foam burst of coloured bubbles.
  const k = clamp(m.lingerAge / 0.3, 0, 1);
  drawTintedPixelRing(ctx, vfx.zoneFill, m.x, m.y, m.radius * (0.4 + 0.6 * k), m.color, (1 - k) * 0.5);
  drawTintedPixelRing(ctx, vfx.novaRing, m.x, m.y, m.radius * (0.3 + 0.9 * k), PALETTE.white, 1 - k);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + hash01(i) * 0.4;
    const d = m.radius * (0.2 + 0.8 * k) * (0.7 + hash01(i * 2) * 0.3);
    const col = kaleido ? RAINBOW[i % RAINBOW.length] : i % 2 ? m.color : PALETTE.cream;
    drawTintedPixelRing(ctx, vfx.zoneFill, m.x + Math.cos(a) * d, m.y + Math.sin(a) * d, 6 * (1 - k) + 2, col, 1 - k);
  }
  return true;
}

// ============================================================================
// ESCORTS (Honeybee Escort, Royal Jelly Escort)
// ============================================================================

export function drawAlchemistEscortItem(ctx: Ctx, sprites: SpriteAtlas, sourceId: string, x: number, y: number, angle: number, age: number, index: number): boolean {
  const fu = alchemistFusion(sourceId);
  if (sourceId !== 'honeycomb_drones' && fu?.base !== 'royal_jelly_swarm') return false;
  const vfx = sprites.vfx;
  const frame = vfx.alchemistBee[Math.floor(age * 20 + index) % 2];
  const bob = Math.sin(age * 9 + index * 1.3) * 3;
  // Bees face along their orbit and leave a dotted flight path.
  const tx = -Math.sin(angle);
  const ty = Math.cos(angle);
  for (let g = 3; g >= 1; g--) {
    drawTintedPixelRing(ctx, vfx.zoneFill, x - tx * 9 * g, y - ty * 9 * g + bob, 2.6, PALETTE.butterDark, 0.8 - g * 0.18);
  }
  const big = fu?.branch === 'B';
  drawRotatedPixelSprite(ctx, frame, x, y + bob, tx < 0 ? Math.PI : 0, big ? 3.2 : 2.7);
  if (fu) {
    // Royal jelly: a tiny crown (A) or a haste spark trail (B).
    if (fu.branch === 'A') drawOutlinedTint(ctx, vfx.projOrbGeneric, x, y + bob - 9, PALETTE.butterDark, 0.35, 0.25);
    else drawSparkle(ctx, sprites, x - tx * 12, y - ty * 12 + bob, 0.7, PALETTE.butter, 0.9);
  }
  return true;
}

// ============================================================================
// BOULDERS (Fizzy Chain-Flask)
// ============================================================================

export function drawAlchemistBoulder(ctx: Ctx, sprites: SpriteAtlas, sourceId: string, x: number, y: number, vx: number, vy: number, radius: number, age: number): boolean {
  if (sourceId !== 'fizzy_soda_arc') return false;
  const vfx = sprites.vfx;
  const speed = Math.hypot(vx, vy) || 1;
  const ux = vx / speed;
  const uy = vy / speed;
  const scale = clamp(radius / 6, 2.1, 2.8);
  drawPixelShadow(ctx, 'small', x, y + radius * 0.8, scale * 0.5, 0.6);
  // Fizz spraying out of the spinning soda flask.
  for (let i = 0; i < 5; i++) {
    const ph = (age * 3 + i / 5) % 1;
    const sx = x - ux * (8 + ph * 26) + Math.sin(age * 20 + i) * 4;
    const sy = y - uy * (8 + ph * 26) - ph * 6;
    withAlpha(ctx, 1 - ph, () => drawPixelSprite(ctx, getTintedSprite(vfx.alchemistBubble, PALETTE.mint), sx, sy, 1.2 + ph * 0.9));
  }
  drawRotatedPixelSprite(ctx, getTintedSprite(sprites.projectiles.vial, PALETTE.mint), x, y, age * 12, scale * 1.1);
  drawRotatedPixelSprite(ctx, sprites.projectiles.vial, x, y, age * 12, scale);
  return true;
}

// ============================================================================
// TETHERS (Alchemical Syphon, Alchemical Syphon Coil)
// ============================================================================

export function drawAlchemistTether(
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
  const fu = alchemistFusion(sourceId);
  if (sourceId !== 'gelatin_dispenser' && fu?.base !== 'soda_fountain_coil') return false;
  const vfx = sprites.vfx;
  const fade = clamp((maxLife - age) / 0.25, 0, 1);
  const reach = clamp(age / 0.2, 0, 1);
  const ex = x1 + (x2 - x1) * reach;
  const ey = y1 + (y2 - y1) * reach;
  const conduit = fu?.branch === 'B';
  const w = conduit ? 16 : 11;
  // A bendy candy straw from the alchemist to the target, liquid blobs flowing home.
  drawPixelSegment(ctx, vfx.beamBody, x1, y1, ex, ey, w + 4, PALETTE.outline, fade);
  drawPixelSegment(ctx, vfx.beamBody, x1, y1, ex, ey, w, PALETTE.white, fade);
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const stripe = 12;
  const off = (age * 40) % (stripe * 2);
  for (let d = off - stripe * 2; d < len * reach; d += stripe * 2) {
    const a = Math.max(0, d);
    const b = Math.min(len * reach, d + stripe);
    if (b <= a) continue;
    drawPixelSegment(ctx, vfx.beamBody, x1 + ((x2 - x1) * a) / len, y1 + ((y2 - y1) * a) / len, x1 + ((x2 - x1) * b) / len, y1 + ((y2 - y1) * b) / len, w - 3, conduit ? APPLE : color, fade);
  }
  if (reach >= 1) {
    for (let k = 0; k < 3; k++) {
      const t = 1 - ((age * 1.2 + k / 3) % 1);
      drawTintedPixelRing(ctx, vfx.zoneFill, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, conduit ? 8 : 5, conduit ? APPLE : PALETTE.mint, fade);
    }
    drawTintedPixelRing(ctx, vfx.novaRing, x2, y2, 14 + Math.sin(age * 8) * 3, conduit ? APPLE : color, fade * 0.8);
  }
  return true;
}

// ============================================================================
// HIT SIGNATURES
// ============================================================================

const ALCHEMIST_HIT_SIGNATURES: Readonly<Record<string, HitSignature>> = {
  healing_mist: { colors: [PALETTE.coral, PALETTE.roseDark, PALETTE.butter], shape: 'square', count: 2, gravity: 180, sizeMin: 2, sizeMax: 4 },
  acid_flask: { colors: [PALETTE.butterDark, PALETTE.butter], shape: 'puff', count: 1, gravity: -20, sizeMin: 6, sizeMax: 9 },
  venom_nova: { colors: [PALETTE.mint, APPLE, PALETTE.coral], shape: 'square', count: 2, gravity: 160, sizeMin: 3, sizeMax: 5 },
  frost_tonic: { colors: [PALETTE.babyBlueLight, PALETTE.white], shape: 'debris', count: 3, gravity: 220, sizeMin: 3, sizeMax: 5 },
  bouncing_vial: { colors: [PALETTE.slateDark, PALETTE.coralLight], shape: 'square', count: 2, gravity: 200, sizeMin: 3, sizeMax: 5 },
  gravity_potion: { colors: [PALETTE.lavender, PALETTE.white], shape: 'spark', count: 1, gravity: 0, sizeMin: 3, sizeMax: 5 },
  starlight_elixir: { colors: [PALETTE.butter, PALETTE.white], shape: 'spark', count: 2, gravity: 0, sizeMin: 3, sizeMax: 6 },
  caramel_beam: { colors: [PALETTE.peachDark, PALETTE.cream], shape: 'puff', count: 2, gravity: -30, sizeMin: 7, sizeMax: 11 },
  fizzy_soda_arc: { colors: [PALETTE.mint, PALETTE.white], shape: 'puff', count: 2, gravity: -40, sizeMin: 5, sizeMax: 8 },
  gelatin_dispenser: { colors: [PALETTE.mint, PALETTE.mintLight], shape: 'puff', count: 1, gravity: -30, sizeMin: 6, sizeMax: 9 },
  honeycomb_drones: { colors: [PALETTE.butter, PALETTE.butterDark], shape: 'square', count: 2, gravity: 140, sizeMin: 2, sizeMax: 4 },
  revive_totem: { colors: [PALETTE.mint, PALETTE.white], shape: 'spark', count: 1, gravity: 0, sizeMin: 3, sizeMax: 5 },
};

const ALCHEMIST_FUSION_HIT_SOURCE: Readonly<Record<string, string>> = {
  sanctuary_choir: 'gelatin_dispenser',
  caustic_singularity: 'acid_flask',
  aegis_lantern: 'starlight_elixir',
  plague_glacier: 'venom_nova',
  celestial_panacea: 'starlight_elixir',
  kaleidoscope_sugar_beam: 'caramel_beam',
  royal_jelly_swarm: 'honeycomb_drones',
  soda_fountain_coil: 'fizzy_soda_arc',
};

export function getAlchemistHitSignature(sourceId: string | undefined): HitSignature | undefined {
  if (!sourceId) return undefined;
  const fu = alchemistFusion(sourceId);
  return ALCHEMIST_HIT_SIGNATURES[fu ? ALCHEMIST_FUSION_HIT_SOURCE[fu.base] : sourceId];
}
