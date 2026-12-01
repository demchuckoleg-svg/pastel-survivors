/**
 * Ranger VFX showcase reels (abilities + both branches of all 8 fusions).
 * Built into dist-showcase/ranger.html by `npm run build:showcase`.
 */
import { PALETTE } from '@shared/data/palette';
import { HERO, fixed, proj, ring, runShowcase, type Enemy, type Loose, type Scene, type SceneState } from './showcaseCore';

const MUZZLE = { x: HERO.x + 18, y: HERO.y - 4 };

/** Straight shots fired at `times`, each flying at `speed` along `angle` until `life`. */
function volley(s: SceneState, t: number, times: number[], angles: number[], speed: number, life: number, base: Loose): void {
  for (const t0 of times) {
    const age = t - t0;
    if (age < 0 || age > life) continue;
    for (const a of angles) {
      const vx = Math.cos(a) * speed;
      const vy = Math.sin(a) * speed;
      s.projectiles.push(proj({ ...base, x: MUZZLE.x + vx * age, y: MUZZLE.y + vy * age, vx, vy, rotation: a, age, maxLife: life }));
    }
  }
}

/** Position and velocity along a polyline at constant speed (for ricochets and pinballs). */
function along(pts: Array<{ x: number; y: number }>, dist: number): { x: number; y: number; vx: number; vy: number } | null {
  let d = dist;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (d <= len) {
      const u = d / len;
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, vx: (b.x - a.x) / len, vy: (b.y - a.y) / len };
    }
    d -= len;
  }
  return null;
}

/** Homing curve from the hero to a target (quadratic bezier through a bend point). */
function curve(k: number, bend: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number; vx: number; vy: number } {
  const f = (a: number, b: number, c: number) => (1 - k) * (1 - k) * a + 2 * (1 - k) * k * b + k * k * c;
  const d = (a: number, b: number, c: number) => 2 * (1 - k) * (b - a) + 2 * k * (c - b);
  return { x: f(MUZZLE.x, bend.x, to.x), y: f(MUZZLE.y, bend.y, to.y), vx: d(MUZZLE.x, bend.x, to.x), vy: d(MUZZLE.y, bend.y, to.y) };
}

function turretScene(s: SceneState, t: number, id: string, artillery: boolean, at: { x: number; y: number }, target: Enemy, branch?: 'A' | 'B'): void {
  const angle = Math.atan2(target.y - at.y, target.x - at.x);
  const interval = artillery ? 0.21 : 0.25;
  const since = t < 0.35 ? 1 : (t - 0.35) % interval;
  const barrage = artillery ? 1.65 - ((t + 0.75) % 1.65) : 0;
  s.turrets.push({ sourceId: id, x: at.x, y: at.y, angle, isArtillery: artillery, age: t, maxLife: 9, fireTimer: interval - since, fireInterval: interval, barrageTimer: barrage, visualBranch: branch } as Loose);
  if (t < 0.35) return;
  const speed = 420;
  for (let n = 0; n < 4; n++) {
    const age = since + n * interval;
    if (t - 0.35 < age) break;
    const dist = Math.hypot(target.x - at.x, target.y - at.y);
    if (age * speed > dist) continue;
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;
    s.projectiles.push(proj({ sourceId: id, spriteId: artillery ? 'arrow' : 'bullet', color: PALETTE.butter, x: at.x + Math.cos(angle) * 14 + vx * age, y: at.y + Math.sin(angle) * 14 + vy * age, vx, vy, rotation: angle, age, maxLife: 1.2, seed: n }));
  }
}

function arrowRain(s: SceneState, t: number, id: string, spots: Array<{ x: number; y: number; d: number }>, radius: number): void {
  for (const p of spots) {
    if (t > p.d + 0.7) continue;
    s.strikes.push({ sourceId: id, visualKind: 'arrow_rain', spriteId: 'arrow', x: p.x, y: p.y, radius, color: PALETTE.mintDark, delay: p.d, elapsed: t, impacted: t >= p.d, lingerTime: 0.3 } as Loose);
  }
}

const SCENES: Scene[] = [
  {
    id: 'twin_pistols',
    name: 'Peppermint Focus Fire',
    note: 'Spinning peppermints with a hot mint tracer and a muzzle pop on every shot.',
    period: 1,
    enemies: fixed([{ x: 312, y: 114 }]),
    build: (t, s) => volley(s, t, [0, 0.1, 0.45, 0.55], [0], 520, 0.45, { sourceId: 'twin_pistols', spriteId: 'bullet', color: PALETTE.mint, scale: 1.75 }),
  },
  {
    id: 'homing_arrow',
    name: 'Gummy Seeker',
    note: 'A wiggling gummy-worm tail traces the curve as the arrow hunts its target.',
    period: 1.5,
    enemies: fixed([{ x: 300, y: 64 }]),
    build: (t, s) => {
      if (t > 1.1) return;
      const c = curve(t / 1.1, { x: 210, y: 220 }, { x: 296, y: 70 });
      s.projectiles.push(proj({ kind: 'homing', sourceId: 'homing_arrow', spriteId: 'arrow', color: PALETTE.mint, ...c, rotation: Math.atan2(c.vy, c.vx), scale: 1.9, age: t, maxLife: 1.1 }));
    },
  },
  {
    id: 'magic_longbow',
    name: 'Rock-Candy Piercers',
    note: 'Crystal ghosts and glints shed along the line as the arrow pierces through.',
    period: 1.2,
    enemies: fixed([{ x: 210, y: 116 }, { x: 290, y: 120 }]),
    build: (t, s) => volley(s, t, [0], [0], 430, 0.75, { sourceId: 'magic_longbow', spriteId: 'arrow', color: PALETTE.periwinkle, scale: 2.25 }),
  },
  {
    id: 'piercing_rail_bow',
    name: 'Pocky Rail-Bow',
    note: 'A chocolate-dipped pocky rail fires with a white flash, drizzle racing down it, crumbs falling.',
    period: 1.3,
    enemies: fixed([{ x: 220, y: 112 }, { x: 300, y: 118 }]),
    build: (t, s) => {
      if (t > 0.5) return;
      s.beams.push({ sourceId: 'piercing_rail_bow', x: MUZZLE.x, y: MUZZLE.y, angle: 0, length: 300, width: 14, color: PALETTE.babyBlue, coreColor: PALETTE.white, age: t, maxLife: 0.5 } as Loose);
    },
  },
  {
    id: 'shotgun_blast',
    name: 'Peppermint Volley',
    note: 'Mini peppermints fan out of a puff of powdered-sugar smoke.',
    period: 1,
    enemies: fixed([{ x: 250, y: 70 }, { x: 270, y: 120 }, { x: 250, y: 170 }]),
    build: (t, s) => volley(s, t, [0], [-0.36, -0.18, 0, 0.18, 0.36], 400, 0.48, { sourceId: 'shotgun_blast', spriteId: 'bullet', color: PALETTE.peach, scale: 1.65 }),
  },
  {
    id: 'explosive_crossbow',
    name: 'Popcorn Crossbow',
    note: 'A jittering popcorn kernel rides the bolt tip with a sparking fuse behind it.',
    period: 1.1,
    enemies: fixed([{ x: 300, y: 112 }]),
    build: (t, s) => volley(s, t, [0], [0], 340, 0.6, { sourceId: 'explosive_crossbow', spriteId: 'arrow', color: PALETTE.coral, scale: 2.15, radius: 12 }),
  },
  {
    id: 'ricochet_revolver',
    name: 'Jawbreaker Revolver',
    note: 'A layered jawbreaker spins and leaves ghost copies as it ricochets between foes.',
    period: 1.4,
    enemies: fixed([{ x: 220, y: 80 }, { x: 300, y: 160 }, { x: 320, y: 70 }]),
    build: (t, s) => {
      const pts = [MUZZLE, { x: 220, y: 80 }, { x: 300, y: 160 }, { x: 320, y: 70 }, { x: 380, y: 40 }];
      const p = along(pts, t * 420);
      if (!p) return;
      s.projectiles.push(proj({ kind: 'ricochet', sourceId: 'ricochet_revolver', spriteId: 'bullet', color: PALETTE.rose, x: p.x, y: p.y, vx: p.vx * 420, vy: p.vy * 420, scale: 1.85, age: t, maxLife: 1.4 }));
    },
  },
  {
    id: 'frost_quiver',
    name: 'Slushie Quiver',
    note: 'Icy arrows drip blue and cherry slush that falls away behind them.',
    period: 1.1,
    enemies: fixed([{ x: 300, y: 80 }, { x: 310, y: 118 }, { x: 300, y: 156 }]),
    build: (t, s) => volley(s, t, [0], [-0.14, 0, 0.14], 360, 0.65, { sourceId: 'frost_quiver', spriteId: 'ice', color: PALETTE.babyBlue, scale: 2 }),
  },
  {
    id: 'gatling_turret',
    name: 'Gumdrop Turret',
    note: 'Drops in with a squash, gumdrop bobs on every shot, gumdrop rounds in every flavour.',
    period: 3,
    enemies: fixed([{ x: 310, y: 90 }]),
    build: (t, s, e) => turretScene(s, t, 'gatling_turret', false, { x: 170, y: 150 }, e[0]),
  },
  {
    id: 'rain_of_arrows',
    name: 'Sprinkle Shower',
    note: 'Arrows in sprinkle colours rain down staggered, then sprinkles stay stuck in the ground.',
    period: 1.8,
    enemies: fixed([{ x: 220, y: 110 }, { x: 300, y: 140 }]),
    build: (t, s) => arrowRain(s, t, 'rain_of_arrows', [{ x: 222, y: 118, d: 0.55 }, { x: 298, y: 146, d: 0.75 }], 46),
  },
  {
    id: 'frosting_nova',
    name: 'Target-Lock Flare',
    note: 'Brackets spin in and clamp on, the pip blinks faster, then an orbital pillar slams down.',
    period: 1.8,
    enemies: fixed([{ x: 250, y: 118 }, { x: 310, y: 170 }]),
    build: (t, s) => {
      const det = t >= 1.2;
      if (det && t - 1.2 > 0.24) return;
      s.marks.push({ sourceId: 'frosting_nova', variant: 'orbital_flare', enemyId: 0, x: 250, y: 124, radius: 54, color: PALETTE.rose, age: t, fuseDuration: 1.2, detonated: det, lingerAge: det ? t - 1.2 : 0 } as Loose);
    },
  },
  {
    id: 'jawbreaker_sling',
    name: 'Pinball Jawbreaker',
    note: 'A big jawbreaker pinballs between foes with speed lines and spin ghosts.',
    period: 2,
    enemies: fixed([{ x: 230, y: 70 }, { x: 300, y: 170 }]),
    build: (t, s) => {
      const pts = [MUZZLE, { x: 230, y: 76 }, { x: 300, y: 164 }, { x: 340, y: 40 }, { x: 200, y: 200 }];
      const p = along(pts, t * 380);
      if (!p) return;
      s.boulders.push({ sourceId: 'jawbreaker_sling', variant: 'pinball', x: p.x, y: p.y, vx: p.vx * 380, vy: p.vy * 380, radius: 14, color: PALETTE.coral, age: t, maxLife: 2, rotation: 0 } as Loose);
    },
  },
  {
    id: 'pop_rocks_mine',
    name: 'Peppermint Tripwire',
    note: 'Candy-cane stakes hammer in, the wire strings itself across, and candy stripes scroll along it.',
    period: 3.4,
    enemies: (t) => [{ x: 330 - t * 22, y: 80 }, { x: 340 - t * 24, y: 150 }],
    build: (t, s) => {
      for (const [x, d] of [[200, 0], [250, 0.15]] as const) {
        const age = t - d;
        if (age < 0 || age > 3.1) continue;
        s.tripwires.push({ sourceId: 'pop_rocks_mine', variant: 'tripwire', x1: x, y1: 60, x2: x, y2: 178, radius: 24, color: PALETTE.coral, age, maxLife: 3.1 } as Loose);
      }
    },
  },
  {
    id: 'taffy_tether',
    name: 'Bola Snare',
    note: 'Two peppermint weights whirl in and wrap the target while the pull ring yanks foes in.',
    period: 2.6,
    enemies: (t) => {
      const k = Math.min(1, t / 2.2) * 0.4;
      return [{ x: 250, y: 118 }, ...[{ x: 320, y: 60 }, { x: 320, y: 180 }].map((p) => ({ x: p.x + (250 - p.x) * k, y: p.y + (118 - p.y) * k }))];
    },
    build: (t, s) => {
      if (t > 2.2) return;
      s.tethers.push({ sourceId: 'taffy_tether', variant: 'bola_snare', x1: 250, y1: 118, x2: 250, y2: 118, color: PALETTE.mint, age: t, maxLife: 2.2 } as Loose);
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
      id: `smart_bullets_${br}`,
      name: br === 'a' ? 'Smart Jellybeans · Gummy Swarm Volley' : 'Smart Jellybeans · Hard Candy Hunters',
      note:
        br === 'a'
          ? 'A swarm of jellybeans in every flavour, each curving to its own target.'
          : 'Wrapped hard candies with flapping twists lock onto the boss.',
      period: 1.5,
      enemies: fixed(br === 'a' ? [{ x: 290, y: 60 }, { x: 320, y: 118 }, { x: 290, y: 176 }] : [{ x: 300, y: 118, boss: true }]),
      build: (t: number, s: SceneState, e: Enemy[]) => {
        const n = br === 'a' ? 6 : 4;
        for (let i = 0; i < n; i++) {
          const age = t - i * 0.06;
          if (age < 0 || age > 1) continue;
          const to = e[i % e.length];
          const bend = { x: 160 + i * 18, y: i % 2 ? 30 : 210 };
          const c = curve(age, bend, { x: to.x - 10, y: to.y + 4 });
          s.projectiles.push(proj({ kind: 'homing', sourceId: `smart_bullets_${br}`, spriteId: 'bullet', color: PALETTE.rose, ...c, rotation: Math.atan2(c.vy, c.vx), age, maxLife: 1, scale: 2 }));
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `starlight_railgun_${br}`,
      name: br === 'a' ? 'Rainbow Rock Railgun · Sprinkle Constellation' : 'Rainbow Rock Railgun · Supernova Sugar Shot',
      note:
        br === 'a'
          ? 'Four fanned rails with sprinkle stars twinkling along their length.'
          : 'Two rails converge into one white-hot shot with shock rings racing out.',
      period: 1.4,
      enemies: fixed(br === 'a' ? [{ x: 250, y: 60 }, { x: 290, y: 100 }, { x: 290, y: 150 }, { x: 250, y: 190 }] : [{ x: 280, y: 118, boss: true }]),
      build: (t: number, s: SceneState) => {
        if (t > 0.6) return;
        const angles = br === 'a' ? [-0.39, -0.13, 0.13, 0.39] : [-0.02, 0.02];
        for (const a of angles) {
          s.beams.push({ sourceId: `starlight_railgun_${br}`, x: MUZZLE.x, y: MUZZLE.y, angle: a, length: 320, width: br === 'a' ? 12 : 20, color: br === 'a' ? PALETTE.lavender : PALETTE.butter, coreColor: PALETTE.white, age: t, maxLife: 0.6 } as Loose);
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `cluster_cannon_${br}`,
      name: br === 'a' ? 'Popcorn Cannon · Kettle Corn Broadside' : 'Popcorn Cannon · Peanut Brittle Slug',
      note:
        br === 'a'
          ? 'Spinning kettle-corn clumps that burst into popped kernels.'
          : 'Heavy brittle slugs with a scorching heat trail and sparks.',
      period: 1.5,
      enemies: fixed(br === 'a' ? ring(4, 70, 270, 118) : [{ x: 300, y: 118, boss: true }]),
      build: (t: number, s: SceneState) => {
        const id = `cluster_cannon_${br}`;
        if (br === 'b') {
          volley(s, t, [0, 0.08], [-0.05, 0.05], 380, 0.55, { sourceId: id, spriteId: 'fireball', color: PALETTE.peach, radius: 14, scale: 2.3 });
          return;
        }
        const angles = [-0.3, -0.1, 0.1, 0.3];
        volley(s, t, [0], angles, 300, 0.55, { sourceId: id, spriteId: 'fireball', color: PALETTE.butter, radius: 14, scale: 2.3 });
        const pop = t - 0.55;
        if (pop < 0 || pop > 0.42) return;
        for (const a of angles) {
          const cx = MUZZLE.x + Math.cos(a) * 300 * 0.55;
          const cy = MUZZLE.y + Math.sin(a) * 300 * 0.55;
          for (let k = 0; k < 5; k++) {
            const b = (k / 5) * Math.PI * 2 + a;
            s.projectiles.push(proj({ sourceId: 'cluster_cannon', spriteId: 'bullet', color: PALETTE.peach, x: cx + Math.cos(b) * 380 * pop * 0.5, y: cy + Math.sin(b) * 380 * pop * 0.5, vx: Math.cos(b) * 380, vy: Math.sin(b) * 380, rotation: b, radius: 9, scale: 1.4, age: pop, maxLife: 0.42, seed: k }));
          }
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `glacial_ricochet_${br}`,
      name: br === 'a' ? 'Slushie Ricochet · Gumball Pinball' : 'Slushie Ricochet · Ice Pop Magnum',
      note:
        br === 'a'
          ? 'Frosted gumballs bounce through the pack shedding ice splinters.'
          : 'Whole popsicles fly stick-first in a cloud of freezer mist.',
      period: 1.6,
      enemies: fixed(br === 'a' ? [{ x: 210, y: 70 }, { x: 280, y: 160 }, { x: 320, y: 80 }] : [{ x: 290, y: 118, boss: true }]),
      build: (t: number, s: SceneState, e: Enemy[]) => {
        const id = `glacial_ricochet_${br}`;
        if (br === 'b') {
          volley(s, t, [0, 0.3], [-0.06, 0.06], 360, 0.6, { kind: 'ricochet', sourceId: id, spriteId: 'ice', color: PALETTE.babyBlue, scale: 2.15, radius: 14 });
          return;
        }
        for (let n = 0; n < 2; n++) {
          const pts = n === 0 ? [MUZZLE, e[0], e[1], e[2], { x: 380, y: 30 }] : [MUZZLE, e[1], e[0], e[2], { x: 380, y: 200 }];
          const p = along(pts, (t - n * 0.2) * 400);
          if (!p || t < n * 0.2) continue;
          s.projectiles.push(proj({ kind: 'ricochet', sourceId: id, spriteId: 'ice', color: PALETTE.babyBlue, x: p.x, y: p.y, vx: p.vx * 400, vy: p.vy * 400, scale: 2.15, age: t, maxLife: 1.6 }));
        }
        // Splinters shed off the first bounce.
        const sp = t - 0.36;
        if (sp > 0 && sp < 0.35) {
          for (const off of [-0.62, 0.62]) {
            const a = -0.9 + off;
            s.projectiles.push(proj({ sourceId: 'glacial_ricochet', spriteId: 'ice', color: PALETTE.babyBlueLight, x: e[0].x + Math.cos(a) * 410 * sp, y: e[0].y + Math.sin(a) * 410 * sp, vx: Math.cos(a) * 410, vy: Math.sin(a) * 410, rotation: a, radius: 8, scale: 1.2, age: sp, maxLife: 0.35 }));
          }
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `artillery_barrage_${br}`,
      name: br === 'a' ? 'Gumdrop Barrage · Sprinkle Battery' : 'Gumdrop Barrage · Candy Beacon Turret',
      note:
        br === 'a'
          ? 'Mint beacon turrets flare a signal beam, then sprinkle arrows rain on the pack.'
          : 'A taller butter beacon pulses a haste aura for allies while it calls the strikes.',
      period: 3.3,
      enemies: fixed(br === 'a' ? [{ x: 280, y: 90 }, { x: 310, y: 150 }] : [{ x: 300, y: 118, boss: true }]),
      build: (t: number, s: SceneState, e: Enemy[]) => {
        turretScene(s, t, 'artillery_barrage', true, { x: 170, y: 150 }, e[0], br === 'a' ? 'A' : 'B');
        const cycle = (t + 0.75) % 1.65;
        arrowRain(s, cycle, 'artillery_barrage', e.map((p, k) => ({ x: p.x + (k ? 8 : -6), y: p.y + 10, d: 0.22 + k * 0.14 })), 72);
      },
    })),
    ...both((br) => ({
      ...F,
      id: `frosted_sniper_burst_${br}`,
      name: br === 'a' ? 'Frosted Sniper Burst · Frost-Lock Shatter' : 'Frosted Sniper Burst · Boss Execution',
      note:
        br === 'a'
          ? 'Several frost reticles lock at once, then orbital pillars shatter into ice shards.'
          : 'One big execution reticle with countdown pips and an extra-wide pillar.',
      period: 2,
      enemies: fixed(br === 'a' ? [{ x: 200, y: 80 }, { x: 290, y: 100 }, { x: 240, y: 170 }] : [{ x: 260, y: 118, boss: true }]),
      build: (t: number, s: SceneState, e: Enemy[]) => {
        const fuse = br === 'a' ? 1.15 : 0.95;
        const det = t >= fuse;
        if (det && t - fuse > 0.24) return;
        for (const en of e) {
          s.marks.push({ sourceId: `frosted_sniper_burst_${br}`, variant: 'orbital_flare', enemyId: 0, x: en.x, y: en.y + 6, radius: br === 'a' ? 48 : 76, color: br === 'a' ? PALETTE.babyBlue : PALETTE.coral, age: t, fuseDuration: fuse, detonated: det, lingerAge: det ? t - fuse : 0 } as Loose);
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `peppermint_claymore_${br}`,
      name: br === 'a' ? 'Peppermint Claymore · Laser Web' : 'Peppermint Claymore · Shrapnel Charge',
      note:
        br === 'a'
          ? 'Three tilted candy-cane wires crackle with pop-rock sparks.'
          : 'Two wires, each with a wrapped-candy charge strapped to the middle.',
      period: 3.4,
      enemies: (t: number) => [{ x: 340 - t * 22, y: 90 }, { x: 350 - t * 24, y: 150 }],
      build: (t: number, s: SceneState) => {
        const n = br === 'a' ? 3 : 2;
        for (let i = 0; i < n; i++) {
          const age = t - i * 0.12;
          if (age < 0 || age > 3.1) continue;
          const cx = 180 + i * 46;
          const tilt = (i % 2 === 0 ? 1 : -1) * 0.25;
          const h = 64;
          s.tripwires.push({ sourceId: `peppermint_claymore_${br}`, variant: 'tripwire', x1: cx - Math.sin(tilt) * h, y1: 118 - Math.cos(tilt) * h, x2: cx + Math.sin(tilt) * h, y2: 118 + Math.cos(tilt) * h, radius: 30, color: PALETTE.coral, age, maxLife: 3.1 } as Loose);
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `cinnamon_snare_net_${br}`,
      name: br === 'a' ? 'Cinnamon Snare Net · Pack Snare' : 'Cinnamon Snare Net · Armor Shred Bola',
      note:
        br === 'a'
          ? 'Cinnamon-stick nets drop over several foes and pin the whole pack.'
          : 'Jawbreaker bolas wrap the boss and crack its armor.',
      period: 3.2,
      enemies: fixed(br === 'a' ? [{ x: 200, y: 80 }, { x: 290, y: 90 }, { x: 250, y: 170 }] : [{ x: 270, y: 118, boss: true }]),
      build: (t: number, s: SceneState, e: Enemy[]) => {
        if (t > 2.8) return;
        for (const en of e) {
          s.tethers.push({ sourceId: `cinnamon_snare_net_${br}`, variant: 'bola_snare', x1: en.x, y1: en.y, x2: en.x, y2: en.y + 4, color: br === 'a' ? PALETTE.peach : PALETTE.coral, age: t, maxLife: 2.8 } as Loose);
        }
      },
    })),
  ];
}

runShowcase('ranger', SCENES);
