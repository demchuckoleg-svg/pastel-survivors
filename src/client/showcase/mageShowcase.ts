/**
 * Mage VFX showcase: plays each Mage ability on a loop through the real `AbilityRenderer`,
 * so the page shows exactly what the game draws on Medium (today) vs High (new polish).
 * Built into a standalone page by `npm run build:showcase`.
 */
import { PALETTE } from '@shared/data/palette';
import type { AbilityRenderState } from '@shared/sim/types';
import { drawPixelShadow, drawPixelSprite, getSprites, type SpriteAtlas } from '../art/sprites';
import { AbilityRenderer } from '../engine/renderer/abilityRenderer';

type Mutable<T> = { -readonly [K in keyof T]: T[K] extends readonly (infer U)[] ? U[] : T[K] };
type SceneState = Mutable<AbilityRenderState>;
// Showcase entities only fill the fields the renderer reads.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

interface Enemy {
  x: number;
  y: number;
}

interface Scene {
  id: string;
  name: string;
  note: string;
  period: number;
  enemies: (t: number) => Enemy[];
  build: (t: number, s: SceneState) => void;
}

const W = 360;
const H = 225;
const HERO = { x: 84, y: 118 };

function emptyState(): SceneState {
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

const easeOut = (k: number): number => 1 - (1 - k) * (1 - k);
const fixed = (pts: Enemy[]) => () => pts;

function proj(p: Loose): Loose {
  return { kind: 'linear', rotation: 0, spinSpeed: 0, scale: 2, radius: 10, hitIds: new Set(), ...p };
}

const SCENES: Scene[] = [
  {
    id: 'fireball',
    name: 'Sugar Bolt',
    note: 'Marshmallow toasts golden-brown in flight, flame flickers, smear ghosts behind it.',
    period: 1.3,
    enemies: fixed([{ x: 318, y: 112 }, { x: 300, y: 160 }]),
    build: (t, s) => {
      if (t > 0.88) return;
      s.projectiles.push(proj({ sourceId: 'fireball', spriteId: 'fireball', color: PALETTE.coral, x: HERO.x + 20 + t * 250, y: HERO.y - 4, vx: 250, vy: 0, age: t, maxLife: 0.9 }));
    },
  },
  {
    id: 'wind_blade',
    name: 'Cotton Candy Vortex',
    note: 'Three stacked wisps spin at different speeds with fluffy candy strands around them.',
    period: 2.2,
    enemies: fixed([{ x: 250, y: 90 }, { x: 290, y: 150 }]),
    build: (t, s) => {
      const k = Math.sin((t / 2.2) * Math.PI);
      const vx = Math.cos((t / 2.2) * Math.PI) * 210 * (Math.PI / 2.2);
      s.projectiles.push(proj({ kind: 'boomerang', sourceId: 'wind_blade', color: PALETTE.rose, x: HERO.x + 30 + k * 200, y: HERO.y, vx, vy: 0, radius: 28, age: t, maxLife: 2.2 }));
    },
  },
  {
    id: 'ice_shard',
    name: 'Sorbet Shard',
    note: 'Stretched frost smear behind each icicle and a glint that flashes on the tip.',
    period: 1.1,
    enemies: fixed([{ x: 320, y: 70 }, { x: 330, y: 118 }, { x: 320, y: 168 }]),
    build: (t, s) => {
      if (t > 0.8) return;
      for (const a of [-0.2, 0, 0.2]) {
        const vx = Math.cos(a) * 320;
        const vy = Math.sin(a) * 320;
        s.projectiles.push(proj({ sourceId: 'ice_shard', spriteId: 'ice', color: PALETTE.babyBlue, x: HERO.x + 18 + vx * t, y: HERO.y + vy * t, vx, vy, rotation: a, age: t, maxLife: 0.8 }));
      }
    },
  },
  {
    id: 'frost_nova',
    name: 'Brain-Freeze Blizzard',
    note: 'Snowflakes tumble along the expanding ring, with a slower inner flurry.',
    period: 1.5,
    enemies: fixed([{ x: 190, y: 70 }, { x: 200, y: 160 }, { x: 40, y: 60 }]),
    build: (t, s) => {
      if (t > 0.75) return;
      s.novas.push({ sourceId: 'frost_nova', x: HERO.x + 40, y: HERO.y, maxRadius: 140, currentRadius: 140 * easeOut(t / 0.75), color: PALETTE.babyBlueLight, ringColor: PALETTE.babyBlue, age: t, maxLife: 0.75 } as Loose);
    },
  },
  {
    id: 'chain_lightning',
    name: 'Sour-Pop Chain Lightning',
    note: 'Bolts re-jitter every frame so they crackle, with a fizz pop at each jump.',
    period: 0.8,
    enemies: fixed([{ x: 190, y: 78 }, { x: 258, y: 150 }, { x: 322, y: 92 }]),
    build: (t, s) => {
      if (t > 0.36) return;
      s.chains.push({ sourceId: 'chain_lightning', points: [{ x: HERO.x + 14, y: HERO.y - 10 }, { x: 190, y: 74 }, { x: 258, y: 146 }, { x: 322, y: 88 }], color: PALETTE.butter, age: t, maxLife: 0.36, lineWidth: 3.5 });
    },
  },
  {
    id: 'plasma_beam',
    name: 'Taffy Ray',
    note: 'Charge bead at the hand, then a wobbling ray with a scrolling candy stripe.',
    period: 1.3,
    enemies: fixed([{ x: 220, y: 116 }, { x: 300, y: 122 }]),
    build: (t, s) => {
      if (t > 0.65) return;
      s.beams.push({ sourceId: 'plasma_beam', x: HERO.x + 16, y: HERO.y - 4, angle: 0, length: 260, width: 18, color: PALETTE.rose, coreColor: PALETTE.white, age: t, maxLife: 0.65 } as Loose);
    },
  },
  {
    id: 'arcane_orb',
    name: 'Gumball Orb',
    note: 'Each gumball its own colour, squashing and bobbing in and out of the orbit.',
    period: 4,
    enemies: fixed([{ x: 175, y: 60 }, { x: 165, y: 175 }]),
    build: (t, s) => {
      s.orbiters.push({ sourceId: 'arcane_orb', visualKind: 'orb', spriteId: 'arcane', color: PALETTE.lavender, count: 4, orbitRadius: 64, itemRadius: 14, angularSpeed: 2.6, baseAngle: t * 2.6, age: t } as Loose);
    },
  },
  {
    id: 'shadow_bolt',
    name: 'Dark Cocoa Bolt',
    note: 'Tumbling truffle leaves a wobbling cocoa-dust trail that shows its homing curve.',
    period: 1.5,
    enemies: fixed([{ x: 310, y: 70 }]),
    build: (t, s) => {
      if (t > 1.1) return;
      const k = t / 1.1;
      const bez = (a: number, b: number, c: number) => (1 - k) * (1 - k) * a + 2 * (1 - k) * k * b + k * k * c;
      const x = bez(HERO.x + 16, 230, 306);
      const y = bez(HERO.y, 230, 76);
      const vx = 2 * (1 - k) * (230 - HERO.x - 16) + 2 * k * (306 - 230);
      const vy = 2 * (1 - k) * (230 - HERO.y) + 2 * k * (76 - 230);
      s.projectiles.push(proj({ kind: 'homing', sourceId: 'shadow_bolt', spriteId: 'shadow', color: PALETTE.lavenderDark, x, y, vx, vy, age: t, maxLife: 1.1 }));
    },
  },
  {
    id: 'earth_spike',
    name: 'Rock Candy Spike',
    note: 'Ground cracks first, spires erupt with overshoot and a tip sparkle, then shatter.',
    period: 1.6,
    enemies: fixed([{ x: 200, y: 96 }, { x: 262, y: 150 }, { x: 310, y: 92 }]),
    build: (t, s) => {
      [{ x: 200, y: 104 }, { x: 262, y: 158 }, { x: 310, y: 100 }].forEach((p, k) => {
        const delay = 0.35 + k * 0.1;
        if (t > delay + 0.7) return;
        s.strikes.push({ sourceId: 'earth_spike', visualKind: 'earth_spike', x: p.x, y: p.y, radius: 34, color: PALETTE.sage, delay, elapsed: t, impacted: t >= delay, lingerTime: 0.7 } as Loose);
      });
    },
  },
  {
    id: 'meteor_rain',
    name: 'Caramel Meteor',
    note: 'Growing ground shadow, caramel drip trail, white impact ring and a caramel crater.',
    period: 2.4,
    enemies: fixed([{ x: 210, y: 120 }, { x: 300, y: 92 }]),
    build: (t, s) => {
      [{ x: 214, y: 132, d: 0.7 }, { x: 298, y: 100, d: 0.95 }].forEach((p) => {
        if (t > p.d + 1.1) return;
        s.strikes.push({ sourceId: 'meteor_rain', visualKind: 'meteor', spriteId: 'fireball', x: p.x, y: p.y, radius: 60, color: PALETTE.peachDark, delay: p.d, elapsed: t, impacted: t >= p.d, lingerTime: 1.1, areaScale: 1 } as Loose);
      });
    },
  },
  {
    id: 'boba_volley',
    name: 'Mirage Macaron',
    note: 'The decoy macaron hops to taunt, cracks as its timer runs out, then shivers and pops.',
    period: 3.4,
    enemies: (t) => [{ x: 300 - Math.min(t, 3) * 12, y: 80 }, { x: 310 - Math.min(t, 3) * 14, y: 160 }],
    build: (t, s) => {
      if (t < 3) {
        s.tripwires.push({ sourceId: 'boba_volley', variant: 'decoy', x1: 220, y1: 118, x2: 220, y2: 118, radius: 90, color: PALETTE.lavenderDark, age: t, maxLife: 3 } as Loose);
      } else {
        const k = (t - 3) / 0.4;
        s.novas.push({ sourceId: 'boba_volley', x: 220, y: 118, maxRadius: 70, currentRadius: 70 * easeOut(k), color: PALETTE.lavender, ringColor: PALETTE.lavenderDark, age: t - 3, maxLife: 0.4 } as Loose);
      }
    },
  },
  {
    id: 'marshmallow_turret',
    name: 'Sugar-Glass Prism',
    note: 'Prisms spin in with a rainbow rim; laser links scroll through the rainbow.',
    period: 3.2,
    enemies: fixed([{ x: 230, y: 112 }]),
    build: (t, s) => {
      const pts = [{ x: 160, y: 66 }, { x: 304, y: 78 }, { x: 236, y: 178 }];
      pts.forEach((p, k) => {
        const age = t - k * 0.25;
        if (age < 0) return;
        s.prisms.push({ sourceId: 'marshmallow_turret', variant: 'prism', x: p.x, y: p.y, radius: 18, color: PALETTE.cream, age, maxLife: 3.2 - k * 0.25 } as Loose);
      });
      if (t > 0.8 && t < 3) {
        const age = (t - 0.8) % 0.45;
        if (age < 0.22) {
          const k = Math.floor((t - 0.8) / 0.45) % 3;
          const a = pts[k];
          const b = pts[(k + 1) % 3];
          s.chains.push({ sourceId: 'marshmallow_turret', points: [a, b], color: PALETTE.cream, age, maxLife: 0.22, lineWidth: 3.2 });
        }
      }
    },
  },
  {
    id: 'cotton_candy_mist',
    name: 'Pop-Rock Hex',
    note: 'Crackling pips speed up as the fuse runs out, then a burst of pop-rock confetti.',
    period: 2.2,
    enemies: fixed([{ x: 200, y: 90 }, { x: 290, y: 140 }]),
    build: (t, s) => {
      for (const e of [{ x: 200, y: 90 }, { x: 290, y: 140 }]) {
        const det = t >= 1.6;
        if (det && t - 1.6 > 0.24) continue;
        s.marks.push({ sourceId: 'cotton_candy_mist', variant: 'hex', enemyId: 0, x: e.x, y: e.y, radius: 46, color: PALETTE.rose, age: t, fuseDuration: 1.6, detonated: det, lingerAge: det ? t - 1.6 : 0 } as Loose);
      }
    },
  },
  {
    id: 'licorice_whip',
    name: 'Taffy Singularity Link',
    note: 'Striped taffy ropes sag, breathe and thin in the middle as they pull enemies together.',
    period: 3,
    enemies: (t) => {
      const k = Math.min(1, t / 2.8) * 0.35;
      const c = { x: 236, y: 118 };
      return [{ x: 160, y: 64 }, { x: 320, y: 86 }, { x: 228, y: 186 }].map((p) => ({ x: p.x + (c.x - p.x) * k, y: p.y + (c.y - p.y) * k }));
    },
    build: () => undefined,
  },
];

// Licorice tethers follow the moving enemies, so they're built from the enemy list.
function buildTethers(scene: Scene, t: number, s: SceneState, enemies: Enemy[]): void {
  if (scene.id !== 'licorice_whip' || t > 2.8) return;
  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i];
    const b = enemies[(i + 1) % enemies.length];
    s.tethers.push({ sourceId: 'licorice_whip', variant: 'enemy_link', x1: a.x, y1: a.y, x2: b.x, y2: b.y, color: PALETTE.lavender, age: t, maxLife: 2.8 } as Loose);
  }
}

let quality: 'medium' | 'high' = 'high';
let speed = 1;
let zoom = 1.3;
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

function renderScene(ctx: CanvasRenderingContext2D, scene: Scene, time: number, sprites: SpriteAtlas, renderer: AbilityRenderer): void {
  const t = time % scene.period;
  const state = emptyState();
  const enemies = scene.enemies(t);
  scene.build(t, state);
  buildTethers(scene, t, state, enemies);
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
  const enemyFrame = Math.floor(time * 4) % 2;
  for (const e of enemies) {
    drawPixelShadow(ctx, 'small', e.x, e.y + 16, 2, 1);
    drawPixelSprite(ctx, sprites.enemies.slime[enemyFrame], e.x, e.y, 2.5);
  }
  drawPixelShadow(ctx, 'medium', HERO.x, HERO.y + 28, 2, 1);
  drawPixelSprite(ctx, sprites.heroes.mage[Math.floor(time * 3) % 2], HERO.x, HERO.y, 1.8);
  renderer.renderOrbitals(state, ctx, HERO.x, HERO.y, toScreen, sprites);
  ctx.restore();
}

function start(): void {
  const sprites = getSprites();
  const grid = document.getElementById('grid')!;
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
    grid.appendChild(card);
    return { scene, canvas, ctx: canvas.getContext('2d')!, renderer: new AbilityRenderer(), visible: true };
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
      const scale = (w / W) * dpr;
      c.canvas.width = Math.round(W * scale);
      c.canvas.height = Math.round(H * scale);
      c.ctx.setTransform(scale, 0, 0, scale, 0, 0);
      c.ctx.imageSmoothingEnabled = false;
    }
  };
  const ro = new ResizeObserver(fit);
  ro.observe(grid);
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
      zoom = Number(btn.dataset.z) || 1;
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
      if (c.visible) renderScene(c.ctx, c.scene, time, sprites, c.renderer);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

start();
