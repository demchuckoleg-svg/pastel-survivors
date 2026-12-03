/**
 * Mochi Brawler VFX showcase reels (abilities + both branches of all 8 fusions).
 * Built into dist-showcase/mochi_brawler.html by `npm run build:showcase`.
 */
import { PALETTE } from '@shared/data/palette';
import { HERO, fixed, proj, ring, runShowcase, type Loose, type Scene, type SceneState } from './showcaseCore';

function punch(s: SceneState, t: number, id: string, kind: 'knuckle' | 'uppercut', angle: number, radius: number, life: number, color: string, t0 = 0): void {
  const age = t - t0;
  if (age < 0 || age > life) return;
  s.meleeArcs.push({ sourceId: id, visualKind: kind, angle, arcSpread: 1.2, radius, forwardOffset: 22, color, age, maxLife: life } as Loose);
}

function boomerang(s: SceneState, t: number, id: string, spriteId: string, angle: number, dist: number, life: number): void {
  if (t > life) return;
  const k = t / life;
  const d = Math.sin(k * Math.PI) * dist;
  const dir = k < 0.5 ? 1 : -1;
  s.projectiles.push(proj({ kind: 'boomerang', sourceId: id, spriteId, color: PALETTE.rose, x: HERO.x + Math.cos(angle) * d, y: HERO.y + Math.sin(angle) * d, vx: Math.cos(angle) * 300 * dir, vy: Math.sin(angle) * 300 * dir, radius: 15, scale: 2.1, age: t, maxLife: life, rotation: angle }));
}

function wrecking(s: SceneState, t: number, id: string, y: number, radius: number, speed: number, life: number): void {
  if (t > life) return;
  s.boulders.push({ sourceId: id, variant: 'wrecking_ball', x: HERO.x + 24 + speed * t, y, vx: speed, vy: 0, radius, color: PALETTE.lavenderDark, age: t, maxLife: life, rotation: 0 } as Loose);
}

function fists(s: SceneState, t: number, id: string, count: number, orbitRadius: number, kind = 'fist'): void {
  s.orbiters.push({ sourceId: id, visualKind: kind, color: PALETTE.roseDark, count, orbitRadius, itemRadius: 18, angularSpeed: 3, baseAngle: t * 3, age: t, maxLife: 4 } as Loose);
}

function mark(s: SceneState, t: number, id: string, x: number, y: number, radius: number, fuse: number): void {
  const det = t >= fuse;
  if (t > fuse + 0.4) return;
  s.marks.push({ sourceId: id, variant: 'pressure_point', enemyId: 0, x, y, radius, color: PALETTE.mint, age: t, fuseDuration: fuse, detonated: det, lingerAge: det ? t - fuse : 0 } as Loose);
}

function stance(s: SceneState, t: number, id: string, life: number): void {
  if (t > life) return;
  s.counterStances.push({ sourceId: id, variant: 'mochi_guard', color: PALETTE.peach, radius: 110, age: t, maxLife: life, consumed: false } as Loose);
}

function clones(s: SceneState, t: number, id: string, pts: Array<{ x: number; y: number }>, life: number): void {
  if (t > life) return;
  for (const p of pts) {
    s.prisms.push({ sourceId: id, variant: 'afterimage', x: p.x, y: p.y, radius: 100, color: PALETTE.rose, age: t, maxLife: life, pulseTimer: 0.3, pulseInterval: 0.45, mimicAngle: 0 } as Loose);
  }
}

function vines(s: SceneState, t: number, id: string, targets: Array<{ x: number; y: number }>, life: number): void {
  if (t > life) return;
  for (const e of targets) {
    s.tethers.push({ sourceId: id, variant: 'vamp_drain', fromPlayer: true, x1: HERO.x, y1: HERO.y, x2: e.x, y2: e.y, color: PALETTE.coral, age: t, maxLife: life } as Loose);
  }
}

const SCENES: Scene[] = [
  {
    id: 'whipped_knuckles',
    name: 'Whipped Knuckles',
    note: 'Left-right jabs snap out with speed lines and burst into whipped cream puffs.',
    period: 0.8,
    enemies: fixed([{ x: 196, y: 100 }, { x: 212, y: 136 }]),
    build: (t, s) => {
      punch(s, t, 'whipped_knuckles', 'knuckle', 0.14, 65, 0.3, PALETTE.rose);
      punch(s, t, 'whipped_knuckles', 'knuckle', -0.14, 65, 0.3, PALETTE.cream, 0.32);
    },
  },
  {
    id: 'caramel_uppercut',
    name: 'Caramel Uppercut',
    note: 'A rising caramel ribbon lifts under the fist, then a star pops and caramel drips fall.',
    period: 1,
    enemies: fixed([{ x: 200, y: 112 }]),
    build: (t, s) => punch(s, t, 'caramel_uppercut', 'uppercut', 0, 90, 0.5, PALETTE.peachDark),
  },
  {
    id: 'berry_dropkick',
    name: 'Berry Dropkick',
    note: 'A berry-red flying kick with juice streaks, afterimages and seeds flicking off.',
    period: 1.2,
    enemies: fixed([{ x: 300, y: 118 }]),
    build: (t, s) => {
      const k = t / 0.7;
      if (k <= 1) s.projectiles.push(proj({ kind: 'dash', sourceId: 'berry_dropkick', color: PALETTE.coral, x: HERO.x + 20 + k * 220, y: HERO.y, vx: 540, vy: 0, radius: 24, scale: 2, age: t, maxLife: 0.7, rotation: 0 }));
    },
  },
  {
    id: 'tapioca_stomp',
    name: 'Mochi Wrecking Ball',
    note: 'A soft mochi ball rolls out with a rolling blush spot and dust puffs behind.',
    period: 1.6,
    enemies: fixed([{ x: 310, y: 118 }]),
    build: (t, s) => wrecking(s, t, 'tapioca_stomp', HERO.y + 4, 22, 160, 1.4),
  },
  {
    id: 'dough_hook',
    name: 'Dough Hook',
    note: 'The hook flies out on a stretchy dough rope that thins as it stretches, then reels back.',
    period: 1.8,
    enemies: fixed([{ x: 260, y: 118 }]),
    build: (t, s) => boomerang(s, t, 'dough_hook', 'hook', 0, 170, 1.6),
  },
  {
    id: 'jam_knuckle_aura',
    name: 'Jam Knuckle Orbit',
    note: 'Fists swing round the brawler, smearing jam and flicking jam drops.',
    period: 3,
    enemies: fixed([{ x: 190, y: 70 }, { x: 180, y: 170 }]),
    build: (t, s) => fists(s, t, 'jam_knuckle_aura', 3, 64),
  },
  {
    id: 'matcha_palm',
    name: 'Pressure-Point Mark',
    note: 'A matcha chi seal lights its pressure points one by one, then pops with a palm and flying leaves.',
    period: 1.8,
    enemies: fixed([{ x: 236, y: 118 }]),
    build: (t, s) => mark(s, t, 'matcha_palm', 236, 124, 70, 1.2),
  },
  {
    id: 'red_bean_smash',
    name: 'Red Bean Smash',
    note: 'A giant fist drops from the sky onto its shadow, squashes, and sprays red beans.',
    period: 1.2,
    enemies: fixed([{ x: 236, y: 118 }]),
    build: (t, s) => {
      if (t < 0.85) s.strikes.push({ sourceId: 'red_bean_smash', visualKind: 'ground_slam', x: 236, y: 124, radius: 70, color: PALETTE.coralDark, delay: 0.35, elapsed: t, impacted: t >= 0.35, lingerTime: 0.35 } as Loose);
    },
  },
  {
    id: 'sesame_flurry',
    name: 'Sesame Flurry',
    note: 'A fan of sesame seeds zips out with streaks and glints.',
    period: 0.9,
    enemies: fixed([{ x: 300, y: 100 }, { x: 300, y: 140 }]),
    build: (t, s) => {
      for (let i = 0; i < 5; i++) {
        const a = -0.29 + (0.58 * i) / 4;
        const d = 20 + t * 300;
        if (d < 260) s.projectiles.push(proj({ kind: 'linear', sourceId: 'sesame_flurry', spriteId: 'sesame', color: PALETTE.butter, x: HERO.x + Math.cos(a) * d, y: HERO.y + Math.sin(a) * d, vx: Math.cos(a) * 410, vy: Math.sin(a) * 410, radius: 8, scale: 1.65, age: t, maxLife: 0.58, rotation: a }));
      }
    },
  },
  {
    id: 'syrup_counter',
    name: 'Mochi Ice Guard',
    note: 'A wobbly mochi dough bubble with syrup drips; it tightens and flashes as the guard runs out.',
    period: 1.7,
    enemies: fixed([{ x: 180, y: 90 }, { x: 170, y: 160 }]),
    build: (t, s) => stance(s, t, 'syrup_counter', 1.5),
  },
  {
    id: 'sprinkle_chakram',
    name: 'Sprinkle Chakram',
    note: 'The chakram spins out with rotation ghosts, flinging rainbow sprinkles.',
    period: 2,
    enemies: fixed([{ x: 250, y: 90 }]),
    build: (t, s) => boomerang(s, t, 'sprinkle_chakram', 'chakram', -0.2, 180, 1.85),
  },
  {
    id: 'lychee_haymaker_wave',
    name: 'Lychee Sorbet Afterimage',
    note: 'A flickering rose ghost of the brawler throws its own punch on each pulse.',
    period: 1.2,
    enemies: fixed([{ x: 200, y: 118 }]),
    build: (t, s) => clones(s, t, 'lychee_haymaker_wave', [{ x: HERO.x + 40, y: HERO.y - 30 }], 1.0),
  },
  {
    id: 'taro_seismic_line',
    name: 'Taro Leech Bats',
    note: 'Flapping taro bats circle with dusky wisps, dripping berry red when they bite.',
    period: 3.4,
    enemies: fixed([{ x: 230, y: 80 }, { x: 250, y: 160 }]),
    build: (t, s) => {
      s.banners.push({ sourceId: 'taro_seismic_line', variant: 'leech_bats', x: HERO.x, y: HERO.y, radius: 135, color: PALETTE.lavender, age: t, maxLife: 3.4, pulseTimer: 1, pulseInterval: 0.55, orbitAngle: t * 2, count: 4 } as Loose);
    },
  },
  {
    id: 'mango_salsa_ring',
    name: 'Blood-Berry Tether',
    note: 'A wavy berry vine lashes onto the elite and berries of juice pulse back along it.',
    period: 3.4,
    enemies: fixed([{ x: 250, y: 100, boss: true }]),
    build: (t, s) => vines(s, t, 'mango_salsa_ring', [{ x: 250, y: 100 }], 3.2),
  },
];

function fusions(): Scene[] {
  const F = { fusion: true as const };
  const both = <T>(make: (br: 'a' | 'b') => T): T[] => [make('a'), make('b')];
  return [
    ...both((br) => ({
      ...F,
      id: `mochi_haymaker_${br}`,
      name: br === 'a' ? 'Mochi Haymaker · Whipped Barrage' : 'Mochi Haymaker · Caramel Knockout',
      note: br === 'a' ? 'Four rose jabs in a row, each bursting into pink cream.' : 'A golden uppercut ribbon ending in a huge KO star and ring.',
      period: br === 'a' ? 1 : 1.1,
      enemies: fixed([{ x: 196, y: 100 }, { x: 212, y: 136 }]),
      build: (t: number, s: SceneState) => {
        if (br === 'a') {
          for (let i = 0; i < 4; i++) punch(s, t, 'mochi_haymaker_a', 'knuckle', i % 2 ? -0.18 : 0.18, 70, 0.3, PALETTE.rose, i * 0.16);
        } else {
          punch(s, t, 'mochi_haymaker_b', 'uppercut', 0, 100, 0.6, PALETTE.butter);
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `crimson_meteor_drop_${br}`,
      name: br === 'a' ? 'Crimson Wrecking Drop · Bouncing Tapioca Orbs' : 'Crimson Wrecking Drop · Meteor Stun Wrecking Ball',
      note: br === 'a' ? 'Three glossy tapioca pearls hop forward, squashing on each landing.' : 'One huge mochi meteor with a blazing berry tail.',
      period: 1.6,
      enemies: fixed([{ x: 320, y: 118 }]),
      build: (t: number, s: SceneState) => {
        if (br === 'a') {
          wrecking(s, t, 'crimson_meteor_drop_a', HERO.y - 40, 16, 170, 1.4);
          wrecking(s, t, 'crimson_meteor_drop_a', HERO.y + 4, 16, 170, 1.4);
          wrecking(s, t, 'crimson_meteor_drop_a', HERO.y + 48, 16, 170, 1.4);
        } else {
          wrecking(s, t, 'crimson_meteor_drop_b', HERO.y + 4, 34, 170, 1.4);
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `glazed_cyclone_${br}`,
      name: br === 'a' ? 'Glazed Cyclone · Berry Blender' : 'Glazed Cyclone · Sugar Crush Guard',
      note: br === 'a' ? 'Fists whirl with blue smears inside a ring of wind streaks.' : 'Lavender sugar-armoured fists that sparkle as they pass.',
      period: 3,
      enemies: fixed(ring(5, 110, HERO.x + 30)),
      build: (t: number, s: SceneState) => fists(s, t, `glazed_cyclone_${br}`, 4, 70),
    })),
    ...both((br) => ({
      ...F,
      id: `azuki_cataclysm_${br}`,
      name: br === 'a' ? 'Azuki Pressure Cataclysm · Chain Chi Detonation' : 'Azuki Pressure Cataclysm · Triple-Stack Execution',
      note: br === 'a' ? 'Red bean seals brew on a pack and pop one after another, spraying beans.' : 'Three rings close in on the boss, then a gold-ringed pop.',
      period: 2,
      enemies: fixed(br === 'a' ? [{ x: 200, y: 80 }, { x: 270, y: 118 }, { x: 210, y: 170 }] : [{ x: 240, y: 118, boss: true }]),
      build: (t: number, s: SceneState) => {
        if (br === 'a') {
          mark(s, t, 'azuki_cataclysm_a', 200, 86, 66, 1.1);
          mark(s, t, 'azuki_cataclysm_a', 270, 124, 66, 1.25);
          mark(s, t, 'azuki_cataclysm_a', 210, 176, 66, 1.4);
        } else {
          mark(s, t, 'azuki_cataclysm_b', 240, 128, 96, 1.2);
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `sticky_ring_brawl_${br}`,
      name: br === 'a' ? 'Mochi Counter-Breaker · Vortex Counter-Slam' : 'Mochi Counter-Breaker · True-Impact Haymaker',
      note: br === 'a' ? 'Lavender chevrons spiral into the dough bubble, pulling foes in.' : 'A gold-rimmed bubble with a charging star overhead.',
      period: 1.7,
      enemies: fixed([{ x: 190, y: 80 }, { x: 180, y: 160 }]),
      build: (t: number, s: SceneState) => stance(s, t, `sticky_ring_brawl_${br}`, 1.5),
    })),
    ...both((br) => ({
      ...F,
      id: `shortcake_bastion_${br}`,
      name: br === 'a' ? 'Shortcake Bastion · Frosted Chakram Ring' : 'Shortcake Bastion · Glazed Chakram Saw',
      note: br === 'a' ? 'Chakrams circle inside frosting rings.' : 'Bigger, faster saws throwing gold sparks.',
      period: 3,
      enemies: fixed(ring(5, 110, HERO.x + 30)),
      build: (t: number, s: SceneState) => fists(s, t, `shortcake_bastion_${br}`, br === 'a' ? 4 : 3, 72, 'ward'),
    })),
    ...both((br) => ({
      ...F,
      id: `citrus_combo_breaker_${br}`,
      name: br === 'a' ? 'Citrus Phantom Combo · Twin Echo Brawlers' : 'Citrus Phantom Combo · Crit-Echo Finisher',
      note: br === 'a' ? 'Two peach echo clones with orbiting citrus slices punch together.' : 'One big golden clone whose punch lands with a star.',
      period: 1.2,
      enemies: fixed([{ x: 220, y: 118 }]),
      build: (t: number, s: SceneState) =>
        clones(s, t, `citrus_combo_breaker_${br}`, br === 'a' ? [{ x: HERO.x + 40, y: HERO.y - 36 }, { x: HERO.x + 40, y: HERO.y + 36 }] : [{ x: HERO.x + 50, y: HERO.y }], 1.0),
    })),
    ...both((br) => ({
      ...F,
      id: `tropical_brawl_pit_${br}`,
      name: br === 'a' ? 'Crimson Leech Tether · Tri-Vamp Tether Swarm' : 'Crimson Leech Tether · Crimson Boss Drain',
      note: br === 'a' ? 'Three berry vines drain three enemies at once.' : 'One thick vine with a ringed latch drains the boss.',
      period: 2.6,
      enemies: fixed(br === 'a' ? [{ x: 230, y: 60 }, { x: 270, y: 118 }, { x: 230, y: 176 }] : [{ x: 250, y: 118, boss: true }]),
      build: (t: number, s: SceneState) =>
        vines(s, t, `tropical_brawl_pit_${br}`, br === 'a' ? [{ x: 230, y: 60 }, { x: 270, y: 118 }, { x: 230, y: 176 }] : [{ x: 250, y: 118 }], 2.4),
    })),
  ];
}

runShowcase('mochi_brawler', [...SCENES, ...fusions()]);
