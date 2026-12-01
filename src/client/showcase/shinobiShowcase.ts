/**
 * Matcha Shinobi ability showcase: every reel runs a real `GameSimulation` (Shinobi + one ability or
 * fusion, a handful of target dummies) driven by a scripted movement pattern that fires that ability's
 * move trigger, and draws it with the game's own `AbilityRenderer` and sprites.
 * Built into a standalone page by `node scripts/build-shinobi-showcase.mjs`.
 */
import { PALETTE } from '@shared/data/palette';
import { SHINOBI_ABILITIES } from '@shared/data/shinobiAbilities';
import { SYNERGIES, getEvolutionBranchDef } from '@shared/evolutions';
import { GameSimulation } from '@shared/sim/simulation';
import { HOP_DURATION_SEC, canFlick } from '@shared/sim/shinobi';
import type { AbilityId, EvolutionBranchId, SynergyId } from '@shared/data/types';
import type { EnemyEntity, PlayerInput } from '@shared/sim/types';
import {
  drawPixelShadow,
  drawPixelSprite,
  drawTintedPixelRing,
  getEnemyVariantSprite,
  getSprites,
  type SpriteAtlas,
} from '../art/sprites';
import { AbilityRenderer } from '../engine/renderer/abilityRenderer';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

type Move = 'sprint' | 'curve' | 'pivot' | 'flick' | 'loop' | 'stop' | 'trail' | 'brush' | 'still' | 'weave' | 'combo';

interface Scene {
  id: string;
  name: string;
  trigger: string;
  note: string;
  move: Move;
  fusion?: { synergy: SynergyId; branch: EvolutionBranchId };
  ability?: AbilityId;
  /** Spawn an elite target (boss branches) */
  elite?: boolean;
  keepKunai?: boolean;
}

const W = 360;
const H = 225;
const PID = 'p1';
const DT = 1 / 60;
const HERO_SIZE = 0.8;
const HERO_SCALE = 2 * HERO_SIZE;
const TILE = 48;

const MOVE_LABEL: Record<Move, string> = {
  sprint: 'Sprint',
  curve: 'Curve',
  pivot: 'Pivot',
  flick: 'Flick Hop',
  loop: 'Loop',
  stop: 'Stop after sprint',
  trail: 'Distance',
  brush: 'Brush past',
  still: 'Get hit',
  weave: 'Passive',
  combo: '50 Combo',
};

const ABILITY_MOVE: Record<string, Move> = {
  sakura_kunai: 'sprint',
  mint_wind_fan: 'sprint',
  licorice_kusarigama: 'curve',
  crescent_slash: 'pivot',
  smoke_bomb: 'flick',
  shadow_clone: 'flick',
  shadow_strike: 'flick',
  kawarimi_log: 'still',
  petal_storm: 'loop',
  paper_bomb: 'stop',
  caltrop_sprinkles: 'trail',
  slipstream_ribbon: 'trail',
  death_mark: 'brush',
  ink_snare: 'brush',
  silent_steps: 'flick',
  close_call: 'weave',
};

const BRANCH_MOVE: Record<string, Move> = {
  tailwind_barrage_a: 'sprint',
  tailwind_barrage_b: 'sprint',
  crescent_chain_dance_a: 'curve',
  crescent_chain_dance_b: 'pivot',
  vanishing_act_a: 'flick',
  vanishing_act_b: 'still',
  dango_shadow_army_a: 'flick',
  dango_shadow_army_b: 'flick',
  death_blossom_a: 'combo',
  death_blossom_b: 'combo',
  fortune_minefield_a: 'trail',
  fortune_minefield_b: 'stop',
  razor_slipstream_a: 'trail',
  razor_slipstream_b: 'trail',
  sakura_snare_storm_a: 'loop',
  sakura_snare_storm_b: 'brush',
};

const strip = (d: string) => d.replace(/^(MOVEMENT|FLICK): /, '').replace(/^./, (c) => c.toUpperCase());

const SCENES: Scene[] = [
  ...Object.values(SHINOBI_ABILITIES).map((a) => ({
    id: a.id,
    name: a.name,
    trigger: MOVE_LABEL[ABILITY_MOVE[a.id]],
    note: strip(a.description) + (a.id === 'kawarimi_log' ? ' (Cooldown shortened to 3s in this reel.)' : ''),
    move: ABILITY_MOVE[a.id],
    ability: a.id as AbilityId,
    keepKunai: a.id === 'sakura_kunai' || a.id === 'silent_steps' || a.id === 'close_call',
  })),
  ...Object.values(SYNERGIES)
    .filter((s) => s.classId === 'shinobi')
    .flatMap((s) =>
      (['a', 'b'] as const).map((k) => {
        const branchId = `${s.id}_${k}` as EvolutionBranchId;
        const b = getEvolutionBranchDef(branchId);
        return {
          id: branchId,
          name: b.name,
          trigger: branchId === 'death_blossom_b' ? 'Expose' : MOVE_LABEL[BRANCH_MOVE[branchId]],
          note: `${k === 'a' ? 'A · Swarm' : 'B · Boss'}: ${b.description}${branchId === 'vanishing_act_b' ? ' (Cooldown shortened to 3s in this reel.)' : ''}`,
          move: BRANCH_MOVE[branchId],
          fusion: { synergy: s.id as SynergyId, branch: branchId },
          elite: k === 'b',
          keepKunai: (s.requires as readonly string[]).includes('sakura_kunai'),
        };
      })
    ),
];

/** Scripted stick input for each movement pattern. Returns [mx, my]. */
function moveInput(m: Move, t: number): [number, number] {
  const dir = (a: number): [number, number] => [Math.cos(a), Math.sin(a)];
  switch (m) {
    case 'sprint':
      return [Math.floor(t / 1.4) % 2 === 0 ? 1 : -1, Math.sin(t * 0.9) * 0.25];
    case 'curve':
      return dir(t * 1.7);
    case 'pivot':
      return dir(Math.floor(t / 0.75) * ((Math.PI * 2) / 3));
    case 'flick': {
      const seg = Math.floor(t / 0.55);
      return dir(seg * Math.PI * 0.85 + Math.floor(seg / 2) * 0.6);
    }
    case 'loop':
      return dir(t * 2.4);
    case 'stop': {
      const k = t % 2.4;
      if (k > 1.3) return [0, 0];
      return dir(Math.floor(t / 2.4) * Math.PI * 0.9);
    }
    case 'trail':
      return dir(t * 1.1);
    case 'brush':
      return dir(Math.floor(t / 1.1) * Math.PI + 0.35 * Math.sin(t * 2));
    case 'still':
      return t % 3 < 0.3 ? dir(t) : [0, 0];
    case 'weave':
      return dir(Math.sin(t * 1.3) * 2.4);
    case 'combo':
      return dir(t * 2.2 + Math.sin(t * 3) * 0.6);
  }
}

interface Reel {
  scene: Scene;
  sim: GameSimulation;
  t: number;
  acc: number;
  camX: number;
  camY: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  renderer: AbilityRenderer;
  visible: boolean;
  cssWidth: number;
}

function maxOut(sim: GameSimulation, id: AbilityId, levels: number): void {
  for (let i = 0; i < levels; i++) if (!sim.acquireOrUpgradeAbility(id, PID)) break;
}

function makeSim(scene: Scene): GameSimulation {
  const sim = new GameSimulation();
  // Showcase: no wave spawner, no level-up pauses, scripted dummies only.
  (sim as Loose).updateWaveSpawner = () => {};
  sim.startRun([{ id: PID, heroId: 'shinobi' }], { seed: 7, mode: 'solo' });
  if (scene.fusion) {
    const syn = SYNERGIES[scene.fusion.synergy];
    for (const r of syn.requires) maxOut(sim, r as AbilityId, 12);
    sim.evolveSynergy(scene.fusion.synergy, PID, scene.fusion.branch);
  } else if (scene.ability) {
    maxOut(sim, scene.ability, 5);
  }
  const p = sim.getPlayer(PID)!;
  if (!scene.keepKunai) {
    p.activeSlots = p.activeSlots.filter((s) => !(s.kind === 'ability' && s.id === 'sakura_kunai'));
  }
  return sim;
}

function topUpEnemies(sim: GameSimulation, scene: Scene, t: number): void {
  const p = sim.getPlayer(PID)!;
  const alive = sim.enemies.filter((e) => e.alive);
  const want = scene.elite ? 4 : 7;
  for (let i = alive.length; i < want; i++) {
    const a = t * 1.7 + i * 2.4;
    const r = 120 + (i % 3) * 30;
    const elite = scene.elite && !alive.some((e) => e.isElite);
    const e: EnemyEntity = sim.spawnEnemy(
      elite ? 'golem' : i % 3 === 0 ? 'jellybean' : 'slime',
      p.x + Math.cos(a) * r,
      p.y + Math.sin(a) * r * 0.7,
      elite ? 30000 : 420,
      { forceElite: !!elite, skipOverflow: true }
    );
    if (elite) e.speed *= 0.5;
  }
}

function stepReel(r: Reel, dt: number): void {
  const { sim, scene } = r;
  r.acc += dt;
  while (r.acc >= DT) {
    r.acc -= DT;
    r.t += DT;
    const p = sim.getPlayer(PID)!;
    topUpEnemies(sim, scene, r.t);
    const [mx, my] = moveInput(scene.move, r.t);
    const input: PlayerInput = { moveX: mx, moveY: my, aimMode: 'auto' };
    sim.step(DT, { [PID]: input });
    sim.pickups.length = 0;
    if (sim.getState() !== 'playing') sim.resume(PID);
    p.hp = p.maxHp;
    if (p.shinobi) {
      if (scene.id === 'death_blossom_a') p.shinobi.combo = Math.max(p.shinobi.combo, 52);
      if (scene.move === 'still') {
        // Reel only: the log's real 30s / 20s cooldown is shortened so it shows every few seconds
        for (const s of [...p.activeSlots, ...p.fusionSlots]) s.cooldownTimer = Math.min(s.cooldownTimer, 3);
      }
      if (scene.id === 'death_blossom_b') {
        for (const e of sim.enemies) if (e.isElite && !((e.exposedTimer ?? 0) > 0)) e.softSpotMask = 0b0111;
      }
    }
    // Keep the hero near the origin so reels never drift away
    if (Math.hypot(p.x, p.y) > 600) {
      for (const e of sim.enemies) e.alive = false;
      p.x = 0;
      p.y = 0;
    }
  }
}

let speed = 1;
let viewMode: 'game' | 'close' = 'close';

function render(r: Reel, sprites: SpriteAtlas): void {
  const { ctx, sim } = r;
  const p = sim.getPlayer(PID)!;
  r.camX += (p.x - r.camX) * 0.12;
  r.camY += (p.y - r.camY) * 0.12;
  const zoom = viewMode === 'game' ? W / Math.max(1, r.cssWidth) : 1.25;
  const vw = W / zoom;
  const vh = H / zoom;
  const toScreen = (x: number, y: number) => ({ x: x - r.camX + vw / 2, y: y - r.camY + vh / 2 });
  ctx.save();
  ctx.scale(zoom, zoom);
  ctx.fillStyle = PALETTE.groundBase;
  ctx.fillRect(0, 0, vw, vh);
  const x0 = Math.floor((r.camX - vw / 2) / TILE) - 1;
  const y0 = Math.floor((r.camY - vh / 2) / TILE) - 1;
  for (let ty = y0; ty < y0 + vh / TILE + 3; ty++) {
    for (let tx = x0; tx < x0 + vw / TILE + 3; tx++) {
      const s = toScreen(tx * TILE, ty * TILE);
      ctx.drawImage(sprites.ground.tile, Math.round(s.x), Math.round(s.y), TILE, TILE);
    }
  }
  const runner = sim.abilityRunners.get(PID)!;
  const state = runner.getRenderState();
  r.renderer.renderPlayerGroundZones(state, ctx, toScreen, sprites);
  r.renderer.renderPlayerProjectilesAndBeams(state, ctx, p.x, p.y, toScreen, sprites);
  for (const e of sim.enemies) {
    if (!e.alive) continue;
    const s = toScreen(e.x, e.y);
    const frame = (Math.floor(e.walkTime * 6) % 2) as 0 | 1;
    const scale = e.archetypeId === 'jellybean' ? 1.9 : 3;
    drawPixelShadow(ctx, 'medium', s.x, s.y + e.radius + 4, e.radius * 0.13, 0.75);
    if ((e.exposedTimer ?? 0) > 0) {
      drawTintedPixelRing(ctx, sprites.vfx.novaRing, s.x, s.y, e.radius + 8, PALETTE.periwinkle, 0.8, r.t * 3);
    }
    drawPixelSprite(ctx, getEnemyVariantSprite(sprites, e.archetypeId, e.id, frame), s.x, s.y, scale, e.vx < 0, e.hitFlashTimer > 0);
  }
  r.renderer.renderCompanions(state, ctx, toScreen, sprites);
  const sh = p.shinobi!;
  const hs = toScreen(p.x, p.y);
  if (canFlick(sh)) {
    drawTintedPixelRing(ctx, sprites.vfx.zoneRingDashed, hs.x, hs.y + Math.round(19 * HERO_SIZE), Math.round(13 * HERO_SIZE), PALETTE.periwinkle, 0.7, r.t * 2);
  }
  if (sh.hiddenBladeTimer > 0) {
    drawTintedPixelRing(ctx, sprites.vfx.novaRing, hs.x, hs.y, 22 * HERO_SIZE + 2, PALETTE.butter, 0.7);
  }
  drawPixelShadow(ctx, 'medium', hs.x, hs.y + Math.round(21 * HERO_SIZE), 2.2 * HERO_SIZE, 0.85);
  const lift = sh.hopTimer > 0 ? -Math.round(Math.sin((1 - sh.hopTimer / (sh.isFlickHop ? 0.16 : HOP_DURATION_SEC)) * Math.PI) * (sh.isFlickHop ? 4 : 6)) : 0;
  const walk = Math.floor(p.walkTime * 8) % 2;
  ctx.save();
  if (sh.shadowTimer > 0) ctx.globalAlpha = 0.18;
  else if (sh.iframeTimer > 0) ctx.globalAlpha = 0.45;
  drawPixelSprite(ctx, sprites.heroes.shinobi[p.isMoving ? (walk === 0 ? 1 : 2) : 0], hs.x, hs.y + lift, HERO_SCALE, p.facingLeft, false);
  ctx.restore();
  r.renderer.renderOrbitals(state, ctx, p.x, p.y, toScreen, sprites);
  r.renderer.renderCompanionBars(state, ctx, toScreen);
  if (sh.combo >= 3) {
    const c = Math.round(sh.combo);
    ctx.font = `bold ${c >= 50 ? 13 : 11}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = PALETTE.outline;
    const y = Math.round(hs.y - 30 * HERO_SIZE);
    ctx.strokeText(`${c} COMBO`, hs.x, y);
    ctx.fillStyle = c >= 50 ? PALETTE.butter : c >= 25 ? PALETTE.coral : c >= 10 ? PALETTE.periwinkle : PALETTE.cream;
    ctx.fillText(`${c} COMBO`, hs.x, y);
  }
  ctx.restore();
}

function start(): void {
  const sprites = getSprites();
  const grid = document.getElementById('grid')!;
  const fusionGrid = document.getElementById('fusions')!;
  const reels: Reel[] = SCENES.map((scene) => {
    const card = document.createElement('article');
    card.className = 'card';
    card.id = scene.id;
    const stage = document.createElement('div');
    stage.className = 'stage';
    const canvas = document.createElement('canvas');
    stage.appendChild(canvas);
    const h = document.createElement('h2');
    h.textContent = scene.name;
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = scene.trigger;
    h.appendChild(tag);
    const p = document.createElement('p');
    p.textContent = scene.note;
    card.append(stage, h, p);
    (scene.fusion ? fusionGrid : grid).appendChild(card);
    const sim = makeSim(scene);
    const reel: Reel = { scene, sim, t: 0, acc: 0, camX: 0, camY: 0, canvas, ctx: canvas.getContext('2d')!, renderer: new AbilityRenderer(), visible: false, cssWidth: W };
    // Warm up so every reel opens mid-action
    stepReel(reel, 2.5);
    const pl = sim.getPlayer(PID)!;
    reel.camX = pl.x;
    reel.camY = pl.y;
    return reel;
  });

  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      const r = reels.find((x) => x.canvas === en.target);
      if (r) r.visible = en.isIntersecting;
    }
  });
  reels.forEach((r) => io.observe(r.canvas));

  const fit = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const r of reels) {
      const w = r.canvas.clientWidth || W;
      r.cssWidth = w;
      const scale = (w / W) * dpr;
      r.canvas.width = Math.round(W * scale);
      r.canvas.height = Math.round(H * scale);
      r.ctx.setTransform(scale, 0, 0, scale, 0, 0);
      r.ctx.imageSmoothingEnabled = false;
    }
  };
  const ro = new ResizeObserver(fit);
  ro.observe(grid);
  ro.observe(fusionGrid);
  fit();

  const seg = (attr: string, apply: (v: string) => void) => {
    for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>(`[${attr}]`))) {
      btn.addEventListener('click', () => {
        apply(btn.getAttribute(attr)!);
        document.querySelectorAll(`[${attr}]`).forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      });
    }
  };
  seg('data-s', (v) => (speed = Number(v) || 1));
  seg('data-z', (v) => (viewMode = v === 'game' ? 'game' : 'close'));

  let frozen = false;
  // Test hook: advance every reel by a fixed time and freeze (for screenshots).
  (window as unknown as { __advance?: (t: number) => void }).__advance = (t: number) => {
    frozen = true;
    for (const r of reels) {
      stepReel(r, t);
      const pl = r.sim.getPlayer(PID)!;
      r.camX = pl.x;
      r.camY = pl.y;
      render(r, sprites);
    }
  };
  let last = performance.now();
  const loop = (now: number): void => {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)) * speed;
    last = now;
    if (!frozen) {
      for (const r of reels) {
        if (!r.visible) continue;
        stepReel(r, dt);
        render(r, sprites);
      }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

start();
