/**
 * Knight VFX showcase reels (abilities + both branches of all 8 fusions).
 * Built into dist-showcase/knight.html by `npm run build:showcase`.
 */
import { PALETTE } from '@shared/data/palette';
import { HERO, easeOut, fixed, proj, ring, runShowcase, type Enemy, type Loose, type Scene, type SceneState } from './showcaseCore';

function swing(s: SceneState, t: number, id: string, kind: 'greatsword' | 'shield', angle: number, radius: number, t0 = 0): void {
  const age = t - t0;
  if (age < 0 || age > 0.26) return;
  s.meleeArcs.push({ sourceId: id, visualKind: kind, angle, arcSpread: kind === 'shield' ? 2.25 : 2.65, radius, color: kind === 'shield' ? PALETTE.babyBlue : PALETTE.peach, age, maxLife: 0.26 } as Loose);
}

function nova(s: SceneState, t: number, id: string, maxR: number, life: number, t0 = 0): void {
  const age = t - t0;
  if (age < 0 || age > life) return;
  s.novas.push({ sourceId: id, x: HERO.x, y: HERO.y, maxRadius: maxR, currentRadius: 14 + (maxR - 14) * easeOut(age / life), color: PALETTE.butter, ringColor: PALETTE.cream, age, maxLife: life } as Loose);
}

function strikes(s: SceneState, t: number, id: string, kind: string, spots: Array<{ x: number; y: number; d: number }>, radius: number, linger: number, spriteId?: string): void {
  for (const p of spots) {
    if (t > p.d + linger) continue;
    s.strikes.push({ sourceId: id, visualKind: kind, spriteId, x: p.x, y: p.y, radius, color: PALETTE.peachDark, delay: p.d, elapsed: t, impacted: t >= p.d, lingerTime: linger } as Loose);
  }
}

function barricade(s: SceneState, t: number, id: string, x: number, cy: number, half: number, life: number): void {
  if (t > life) return;
  s.tripwires.push({ sourceId: id, variant: 'barricade', x1: x, y1: cy - half, x2: x, y2: cy + half, radius: 22, color: PALETTE.peachDark, age: t, maxLife: life } as Loose);
}

function boulder(s: SceneState, t: number, id: string, y: number, radius: number, speed: number, life: number): void {
  if (t > life) return;
  s.boulders.push({ sourceId: id, variant: 'boulder', x: HERO.x + 20 + speed * t, y, vx: speed, vy: 0, radius, color: PALETTE.butterDark, age: t, maxLife: life, rotation: 0 } as Loose);
}

function banner(s: SceneState, t: number, id: string, radius: number, interval: number): void {
  s.banners.push({ sourceId: id, variant: 'banner', x: 160, y: 140, radius, color: PALETTE.peachDark, age: t, maxLife: 9, pulseTimer: interval - (t % interval), pulseInterval: interval, orbitAngle: 0, count: 1 } as Loose);
}

const SCENES: Scene[] = [
  {
    id: 'greatsword_cleave',
    name: 'Choco-Mace Cleave',
    note: 'The mace sweeps across, leaving a chocolate smear with a bright edge, then crumbs fly off.',
    period: 0.9,
    enemies: fixed([{ x: 150, y: 80 }, { x: 160, y: 150 }]),
    build: (t, s) => swing(s, t, 'greatsword_cleave', 'greatsword', 0, 76),
  },
  {
    id: 'orbiting_blades',
    name: 'Orbiting Churros',
    note: 'Ridged churros circle the knight, trailing cinnamon sugar.',
    period: 4,
    enemies: fixed([{ x: 175, y: 70 }, { x: 170, y: 170 }]),
    build: (t, s) => {
      s.orbiters.push({ sourceId: 'orbiting_blades', visualKind: 'blade', color: PALETTE.periwinkle, count: 2, orbitRadius: 78, itemRadius: 17, angularSpeed: 2.8, baseAngle: t * 2.8, age: t, maxLife: 4 } as Loose);
    },
  },
  {
    id: 'shield_bash',
    name: 'Wafer Aegis',
    note: 'The wafer shield thrusts out with a glint and a double shockwave rolls ahead.',
    period: 0.9,
    enemies: fixed([{ x: 160, y: 112 }, { x: 200, y: 130 }]),
    build: (t, s) => swing(s, t, 'shield_bash', 'shield', 0, 68),
  },
  {
    id: 'shockwave_stomp',
    name: 'Chilled Pudding Stomp',
    note: 'A jiggling caramel ring wobbles out while pudding droplets splash and fall.',
    period: 1.2,
    enemies: fixed([{ x: 150, y: 80 }, { x: 40, y: 160 }, { x: 150, y: 170 }]),
    build: (t, s) => nova(s, t, 'shockwave_stomp', 82, 0.4),
  },
  {
    id: 'spinning_axe',
    name: 'Pretzel Axe',
    note: 'The axe spins with motion ghosts and flings salt specks as it boomerangs.',
    period: 2,
    enemies: fixed([{ x: 240, y: 100 }]),
    build: (t, s) => {
      const k = Math.sin((t / 2) * Math.PI);
      s.projectiles.push(proj({ kind: 'boomerang', sourceId: 'spinning_axe', spriteId: 'axe', color: PALETTE.coral, x: HERO.x + 20 + k * 200, y: HERO.y - 10, vx: Math.cos((t / 2) * Math.PI) * 300, vy: 0, radius: 18, scale: 2.2, age: t, maxLife: 2 }));
    },
  },
  {
    id: 'chain_flail',
    name: 'Licorice Flail',
    note: 'A twisted licorice rope swings a spiked candy ball with a motion smear.',
    period: 2.4,
    enemies: fixed([{ x: 170, y: 70 }, { x: 165, y: 170 }]),
    build: (t, s) => {
      s.orbiters.push({ sourceId: 'chain_flail', visualKind: 'flail', color: PALETTE.slateLight, count: 1, orbitRadius: 82, itemRadius: 20, angularSpeed: 3.4, baseAngle: t * 3.4, age: t, maxLife: 2.4 } as Loose);
    },
  },
  {
    id: 'ground_slam',
    name: 'Fudge Slam',
    note: 'Fudge splats and cracks the ground, and chunks of fudge fly up and fall back.',
    period: 1.4,
    enemies: fixed([{ x: 170, y: 112 }, { x: 230, y: 126 }]),
    build: (t, s) => strikes(s, t, 'ground_slam', 'ground_slam', [{ x: 164, y: 122, d: 0.1 }, { x: 222, y: 122, d: 0.22 }], 54, 0.45),
  },
  {
    id: 'holy_hammer',
    name: 'Frozen Meringue Hammer',
    note: 'A light column marks the spot, the hammer spins down, and meringue puffs burst out.',
    period: 1.6,
    enemies: fixed([{ x: 240, y: 110 }]),
    build: (t, s) => strikes(s, t, 'holy_hammer', 'holy_hammer', [{ x: 240, y: 118, d: 0.55 }], 48, 0.55, 'hammer'),
  },
  {
    id: 'spear_thrust',
    name: 'Biscotti Spear',
    note: 'A biscotti spear lunges out with speed lines and a tip glint, then pulls back.',
    period: 0.8,
    enemies: fixed([{ x: 200, y: 114 }]),
    build: (t, s) => {
      if (t > 0.3) return;
      s.beams.push({ sourceId: 'spear_thrust', spriteId: 'spear', x: HERO.x + 12, y: HERO.y - 2, angle: 0, length: 140, width: 18, color: PALETTE.mint, coreColor: PALETTE.white, age: t, maxLife: 0.3 } as Loose);
    },
  },
  {
    id: 'blade_dash',
    name: 'Shortbread Dash',
    note: 'A shortbread slash streaks forward with afterimages and a trail of crumbs.',
    period: 1.1,
    enemies: fixed([{ x: 220, y: 100 }, { x: 280, y: 130 }]),
    build: (t, s) => {
      if (t > 0.5) return;
      s.projectiles.push(proj({ kind: 'dash', sourceId: 'blade_dash', color: PALETTE.rose, x: HERO.x + 20 + t * 520, y: HERO.y, vx: 520, vy: 0, radius: 26, scale: 2.2, age: t, maxLife: 0.5 }));
    },
  },
  {
    id: 'waffle_bulwark',
    name: 'Nougat Barricade',
    note: 'Waffle blocks pop up one by one into a wall, then crumble and sink when it expires.',
    period: 3.4,
    enemies: (t) => [{ x: 320 - Math.min(t, 1.6) * 60, y: 90 }, { x: 330 - Math.min(t, 1.7) * 60, y: 150 }],
    build: (t, s) => barricade(s, t, 'waffle_bulwark', 170, 118, 62, 3),
  },
  {
    id: 'caramel_lance_volley',
    name: 'Rolling Jawbreaker',
    note: 'A caramel boulder rolls through the pack, swirling as it turns and kicking up dust.',
    period: 1.6,
    enemies: fixed([{ x: 220, y: 100 }, { x: 290, y: 140 }]),
    build: (t, s) => boulder(s, t, 'caramel_lance_volley', 118, 26, 220, 1.4),
  },
  {
    id: 'gingerbread_sentry',
    name: 'Waffle Rally Banner',
    note: 'The banner drops in, its cloth waves, and a ring pulses out each time it rallies.',
    period: 4,
    enemies: fixed([{ x: 300, y: 80 }, { x: 310, y: 170 }]),
    build: (t, s) => banner(s, t, 'gingerbread_sentry', 110, 1),
  },
  {
    id: 'choco_bell_chime',
    name: 'Riposte Parry',
    note: 'Six wafer shields circle the knight, tighten, then a golden riposte ring flashes out.',
    period: 2,
    enemies: fixed([{ x: 170, y: 90 }, { x: 160, y: 160 }]),
    build: (t, s) => {
      if (t > 1.6) return;
      s.counterStances.push({ sourceId: 'choco_bell_chime', variant: 'riposte', color: PALETTE.butter, radius: 115, age: t, maxLife: 1.6 } as Loose);
    },
  },
  ...fusionScenes(),
];

function fusionScenes(): Scene[] {
  const F = { fusion: true as const };
  const both = <T>(make: (br: 'a' | 'b') => T): T[] => [make('a'), make('b')];
  return [
    ...both((br) => ({
      ...F,
      id: `whirlwind_tempest_${br}`,
      name: br === 'a' ? 'Churro Whirlwind · Cinnamon Cyclone' : 'Churro Whirlwind · Crunch Orbit',
      note: br === 'a' ? 'Seven greatswords whirl with cinnamon wind streaks behind them.' : 'Four bigger golden greatswords throw off crunch sparks.',
      period: 3,
      enemies: fixed(ring(5, 110, HERO.x + 30)),
      build: (t: number, s: SceneState) => {
        s.orbiters.push({ sourceId: `whirlwind_tempest_${br}`, visualKind: 'greatsword', color: PALETTE.peach, count: br === 'a' ? 7 : 4, orbitRadius: br === 'a' ? 88 : 78, itemRadius: 22, angularSpeed: 3, baseAngle: t * 3, age: t, maxLife: 3 } as Loose);
      },
    })),
    ...both((br) => ({
      ...F,
      id: `bastion_quake_${br}`,
      name: br === 'a' ? 'Pudding Quake · Flan Tremor' : 'Pudding Quake · Wafer Rally Stomp',
      note: br === 'a' ? 'Two flan shockwaves in a row crack a caramel glaze into the ground.' : 'Wafer shields pop up around the ring for nearby allies.',
      period: 1.6,
      enemies: fixed([{ x: 170, y: 70 }, { x: 40, y: 170 }, { x: 175, y: 170 }]),
      build: (t: number, s: SceneState) => {
        nova(s, t, `bastion_quake_${br}`, 120, 0.5);
        nova(s, t, `bastion_quake_${br}`, 120, 0.5, 0.3);
      },
    })),
    ...both((br) => ({
      ...F,
      id: `reapers_pendulum_${br}`,
      name: br === 'a' ? 'Pretzel Pendulum · Twisty Pretzel Ring' : 'Pretzel Pendulum · Layer Cake Cleaver',
      note: br === 'a' ? 'Licorice-tethered axes spiral outward through the swarm.' : 'One huge cleaver ringed with frosting layers swings on its licorice tether.',
      period: 2.4,
      enemies: fixed(ring(5, 95, HERO.x + 30)),
      build: (t: number, s: SceneState) => {
        const n = br === 'a' ? 3 : 1;
        for (let i = 0; i < n; i++) {
          const a = t * 3 + (i * Math.PI * 2) / n;
          const d = 30 + Math.sin((t / 2.4) * Math.PI) * 80;
          s.projectiles.push(proj({ kind: 'spiral_boomerang', sourceId: `reapers_pendulum_${br}`, spriteId: 'axe', color: PALETTE.coral, x: HERO.x + Math.cos(a) * d, y: HERO.y + Math.sin(a) * d * 0.8, vx: -Math.sin(a) * 200, vy: Math.cos(a) * 200, radius: 24, scale: 2.4, age: t, maxLife: 2.4, tetherToPlayer: true }));
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `divine_judgment_${br}`,
      name: br === 'a' ? 'Divine Meringue · Angel Cake Barrage' : 'Divine Meringue · Gingerbread Cathedral',
      note: br === 'a' ? 'Golden pillars drop mallets that burst into meringue with sparkling wings.' : 'A big hammer lands under a gingerbread-gold cross of light.',
      period: 1.9,
      enemies: fixed(br === 'a' ? [{ x: 180, y: 80 }, { x: 260, y: 120 }, { x: 200, y: 170 }] : [{ x: 250, y: 116, boss: true }]),
      build: (t: number, s: SceneState, e: Enemy[]) => {
        strikes(s, t, `divine_judgment_${br}`, 'divine_hammer', e.map((p, k) => ({ x: p.x, y: p.y + 8, d: 0.55 + k * 0.12 })), br === 'a' ? 48 : 64, 0.55, 'hammer');
      },
    })),
    ...both((br) => ({
      ...F,
      id: `valkyrie_blitz_${br}`,
      name: br === 'a' ? 'Biscotti Blitz · Fruit Skewer Tempest' : 'Biscotti Blitz · Golden Wafer Lance',
      note: br === 'a' ? 'Fruit skewers dash through the pack with a berry-glaze streak.' : 'One gilded lance streaks at the boss with a glinting tip.',
      period: 1.2,
      enemies: fixed(br === 'a' ? [{ x: 230, y: 70 }, { x: 260, y: 118 }, { x: 230, y: 170 }] : [{ x: 280, y: 118, boss: true }]),
      build: (t: number, s: SceneState) => {
        if (t > 0.6) return;
        const angles = br === 'a' ? [-0.35, 0, 0.35] : [0];
        for (const a of angles) {
          s.projectiles.push(proj({ kind: 'dash', sourceId: `valkyrie_blitz_${br}`, spriteId: 'spear', color: PALETTE.rose, x: HERO.x + 20 + Math.cos(a) * 420 * t, y: HERO.y + Math.sin(a) * 420 * t, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, rotation: a, radius: 26, scale: 2.2, age: t, maxLife: 0.6 }));
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `tiramisu_fortress_${br}`,
      name: br === 'a' ? 'Tiramisu Fortress · Spiked Wafer Ring' : 'Tiramisu Fortress · Mirror Bulwark Wall',
      note: br === 'a' ? 'Two cocoa-dusted tiramisu walls bristle with wafer spikes.' : 'One glassy wall with a sheen sweeping along it to reflect damage.',
      period: 3.4,
      enemies: (t: number) => [{ x: 320 - Math.min(t, 1.6) * 50, y: 90 }, { x: 330 - Math.min(t, 1.7) * 50, y: 150 }],
      build: (t: number, s: SceneState) => {
        if (br === 'a') {
          barricade(s, t, 'tiramisu_fortress_a', 170, 80, 40, 3);
          barricade(s, t, 'tiramisu_fortress_a', 190, 160, 40, 3);
        } else {
          barricade(s, t, 'tiramisu_fortress_b', 180, 118, 70, 3);
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `royal_glaze_barrage_${br}`,
      name: br === 'a' ? 'Royal Siege Boulder · Triple Bowling Glaze' : 'Royal Siege Boulder · Colossal Siege Boulder',
      note: br === 'a' ? 'Three pink-glazed caramel boulders bowl through the pack.' : 'One colossal sprinkle-glazed boulder rolls with ground-shake rings.',
      period: 1.8,
      enemies: fixed(br === 'a' ? [{ x: 230, y: 70 }, { x: 260, y: 120 }, { x: 230, y: 170 }] : [{ x: 290, y: 118, boss: true }]),
      build: (t: number, s: SceneState) => {
        if (br === 'a') {
          for (const y of [72, 118, 164]) boulder(s, t, 'royal_glaze_barrage_a', y, 24, 240, 1.5);
        } else {
          boulder(s, t, 'royal_glaze_barrage_b', 118, 42, 180, 1.6);
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `biscuit_battalion_${br}`,
      name: br === 'a' ? 'Royal Aegis Banner · Taunting War Standard' : 'Royal Aegis Banner · Aegis Sanctuary Dome',
      note: br === 'a' ? 'A coral war standard pulses taunts with a "!" every beat.' : 'A blue standard under a shimmering sanctuary dome.',
      period: 4,
      enemies: fixed([{ x: 310, y: 70 }, { x: 320, y: 170 }]),
      build: (t: number, s: SceneState) => banner(s, t, `biscuit_battalion_${br}`, br === 'a' ? 140 : 175, br === 'a' ? 0.85 : 1.2),
    })),
  ];
}

runShowcase('knight', SCENES);
