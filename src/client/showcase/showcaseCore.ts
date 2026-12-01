/**
 * Shared runtime for the per-hero VFX showcase pages: plays each scene on a loop through the
 * real `AbilityRenderer`, so a page shows exactly what the game draws on Medium (today) vs
 * High (new polish). Each hero's `<hero>Showcase.ts` lists its scenes and calls `runShowcase`.
 * Built into standalone pages by `npm run build:showcase`.
 */
import { PALETTE } from '@shared/data/palette';
import type { HeroId } from '@shared/data/types';
import type { AbilityRenderState } from '@shared/sim/types';
import { drawPixelShadow, drawPixelSprite, getSprites, type SpriteAtlas } from '../art/sprites';
import { AbilityRenderer } from '../engine/renderer/abilityRenderer';

type Mutable<T> = { -readonly [K in keyof T]: T[K] extends readonly (infer U)[] ? U[] : T[K] };
export type SceneState = Mutable<AbilityRenderState>;
// Showcase entities only fill the fields the renderer reads.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Loose = any;

export interface Enemy {
  x: number;
  y: number;
  /** Drawn large, like an elite or boss. */
  boss?: boolean;
}

export interface Scene {
  id: string;
  name: string;
  note: string;
  period: number;
  enemies: (t: number) => Enemy[];
  build: (t: number, s: SceneState, enemies: Enemy[]) => void;
  /** Fusion reels are listed in their own section. */
  fusion?: boolean;
}

export const W = 360;
export const H = 225;
export const HERO = { x: 84, y: 118 };

export function emptyState(): SceneState {
  return {
    projectiles: [],
    beams: [],
    novas: [],
    orbiters: [],
    meleeArcs: [],
    strikes: [],
    chains: [],
    turrets: [],
    trails: [],
    zones: [],
    totems: [],
    prisms: [],
    marks: [],
    tethers: [],
    tripwires: [],
    boulders: [],
    banners: [],
    counterStances: [],
  };
}

export const easeOut = (k: number): number => 1 - (1 - k) * (1 - k);
export const fixed = (pts: Enemy[]) => () => pts;

export function proj(p: Loose): Loose {
  return { kind: 'linear', rotation: 0, spinSpeed: 0, scale: 2, radius: 10, hitIds: new Set(), ...p };
}

/** Enemies spread on an ellipse around a point (handy for swarm reels). */
export function ring(n: number, r: number, cx = 236, cy = 118): Enemy[] {
  return Array.from({ length: n }, (_, k) => ({
    x: cx + Math.cos((k / n) * Math.PI * 2 + 0.4) * r,
    y: cy + Math.sin((k / n) * Math.PI * 2 + 0.4) * r * 0.6,
  }));
}

let quality: 'medium' | 'high' = 'high';
let speed = 1;
/** 'game' = 1 world unit per CSS pixel (true in-game size); 'close' = fills the card, zoomed 1.3x. */
let viewMode: 'game' | 'close' = 'game';
/** Zoom keeps this world point fixed so the hero and targets stay framed. */
const ZOOM_FOCUS = { x: 206, y: 118 };

function drawGround(ctx: CanvasRenderingContext2D, sprites: SpriteAtlas): void {
  ctx.fillStyle = PALETTE.groundBase;
  ctx.fillRect(-W, -H, W * 3, H * 3);
  const tile = sprites.ground.tile;
  const size = 48;
  for (let y = -size; y < H + size; y += size) {
    for (let x = -size; x < W + size; x += size) {
      ctx.drawImage(tile, x, y, size, size);
    }
  }
}

function renderScene(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  time: number,
  sprites: SpriteAtlas,
  renderer: AbilityRenderer,
  cssWidth: number,
  heroId: HeroId
): void {
  const zoom = viewMode === 'game' ? W / Math.max(1, cssWidth) : 1.3;
  const t = time % scene.period;
  const state = emptyState();
  const enemies = scene.enemies(t);
  scene.build(t, state, enemies);
  const toScreen = (x: number, y: number) => ({ x, y });
  renderer.graphicsQuality = quality;

  ctx.save();
  if (zoom !== 1) {
    ctx.translate(ZOOM_FOCUS.x, ZOOM_FOCUS.y);
    ctx.scale(zoom, zoom);
    ctx.translate(-ZOOM_FOCUS.x, -ZOOM_FOCUS.y);
  }
  drawGround(ctx, sprites);
  renderer.renderPlayerGroundZones(state, ctx, toScreen, sprites);
  renderer.renderPlayerProjectilesAndBeams(state, ctx, HERO.x, HERO.y, toScreen, sprites);
  renderer.renderCompanions(state, ctx, toScreen, sprites);
  const enemyFrame = Math.floor(time * 4) % 2;
  for (const e of enemies) {
    // Same scales as GameEngine: mobs at PIXEL_SCALE 3, hero at HERO_SCALE 1.6 (~51px).
    const es = e.boss ? 5.5 : 3;
    drawPixelShadow(ctx, e.boss ? 'medium' : 'small', e.x, e.y + es * 6, e.boss ? 3 : 2.4, e.boss ? 1.4 : 1.1);
    drawPixelSprite(ctx, e.boss ? sprites.enemies.golem[enemyFrame] : sprites.enemies.slime[enemyFrame], e.x, e.y, es);
  }
  drawPixelShadow(ctx, 'medium', HERO.x, HERO.y + 17, 1.6, 0.8);
  drawPixelSprite(ctx, sprites.heroes[heroId][Math.floor(time * 3) % 2], HERO.x, HERO.y, 1.6);
  renderer.renderOrbitals(state, ctx, HERO.x, HERO.y, toScreen, sprites);
  ctx.restore();
}

export function runShowcase(heroId: HeroId, SCENES: Scene[]): void {
  const sprites = getSprites();
  const grid = document.getElementById('grid')!;
  const fusionGrid = document.getElementById('fusions') ?? grid;
  const cards = SCENES.map((scene) => {
    const card = document.createElement('article');
    card.className = 'card';
    card.id = scene.id;
    const canvas = document.createElement('canvas');
    const h = document.createElement('h2');
    h.textContent = scene.name;
    const p = document.createElement('p');
    p.textContent = scene.note;
    const stage = document.createElement('div');
    stage.className = 'stage';
    stage.appendChild(canvas);
    card.append(stage, h, p);
    (scene.fusion ? fusionGrid : grid).appendChild(card);
    return { scene, canvas, ctx: canvas.getContext('2d')!, renderer: new AbilityRenderer(), visible: true, cssWidth: W };
  });

  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      const c = cards.find((x) => x.canvas === en.target);
      if (c) c.visible = en.isIntersecting;
    }
  });
  cards.forEach((c) => io.observe(c.canvas));

  const fit = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const c of cards) {
      const w = c.canvas.clientWidth || W;
      c.cssWidth = w;
      const scale = (w / W) * dpr;
      c.canvas.width = Math.round(W * scale);
      c.canvas.height = Math.round(H * scale);
      c.ctx.setTransform(scale, 0, 0, scale, 0, 0);
      c.ctx.imageSmoothingEnabled = false;
    }
  };
  const ro = new ResizeObserver(fit);
  ro.observe(grid);
  ro.observe(fusionGrid);
  fit();

  for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-q]'))) {
    btn.addEventListener('click', () => {
      quality = btn.dataset.q === 'medium' ? 'medium' : 'high';
      document.querySelectorAll('[data-q]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    });
  }
  for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-s]'))) {
    btn.addEventListener('click', () => {
      speed = Number(btn.dataset.s) || 1;
      document.querySelectorAll('[data-s]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    });
  }

  for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-z]'))) {
    btn.addEventListener('click', () => {
      viewMode = btn.dataset.z === 'game' ? 'game' : 'close';
      document.querySelectorAll('[data-z]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    });
  }

  let time = 0;
  let frozen = false;
  // Test hook: freeze every reel at one time (used for frame-by-frame screenshots).
  (window as unknown as { __seek?: (t: number) => void }).__seek = (t: number) => {
    time = t;
    frozen = true;
  };
  let last = performance.now();
  const loop = (now: number): void => {
    if (!frozen) time += Math.max(0, Math.min(0.05, (now - last) / 1000)) * speed;
    last = now;
    for (const c of cards) {
      if (c.visible) renderScene(c.ctx, c.scene, time, sprites, c.renderer, c.cssWidth, heroId);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
