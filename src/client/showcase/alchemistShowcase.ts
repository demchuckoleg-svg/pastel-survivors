/**
 * Alchemist VFX showcase reels (abilities + both branches of all 8 fusions).
 * Built into dist-showcase/alchemist.html by `npm run build:showcase`.
 */
import { PALETTE } from '@shared/data/palette';
import { HERO, easeOut, fixed, proj, ring, runShowcase, type Loose, type Scene, type SceneState } from './showcaseCore';

function zone(s: SceneState, t: number, id: string, kind: string, x: number, y: number, radius: number, color: string, ringColor: string, life: number): void {
  if (t > life) return;
  s.zones.push({ sourceId: id, visualKind: kind, x, y, radius, color, ringColor, age: t, maxLife: life } as Loose);
}

function nova(s: SceneState, t: number, id: string, maxR: number, life: number, color: string, ringColor: string, t0 = 0): void {
  const age = t - t0;
  if (age < 0 || age > life) return;
  s.novas.push({ sourceId: id, x: HERO.x, y: HERO.y, maxRadius: maxR, currentRadius: 14 + (maxR - 14) * easeOut(age / life), color, ringColor, age, maxLife: life } as Loose);
}

function vial(s: SceneState, t: number, id: string, kind: string, x: number, y: number, vx: number, vy: number, scale = 2): void {
  s.projectiles.push(proj({ kind, sourceId: id, spriteId: 'vial', color: PALETTE.coral, x, y, vx, vy, radius: 12, scale, age: t, maxLife: 3, rotation: Math.atan2(vy, vx) }));
}

function totem(s: SceneState, t: number, id: 'revive_totem' | 'aegis_lantern', x: number, y: number, radius: number, branch?: 'A' | 'B'): void {
  s.totems.push({ sourceId: id, x, y, radius, age: t, maxLife: 8, isAegisLantern: id === 'aegis_lantern', visualBranch: branch, color: PALETTE.butter } as Loose);
}

function mark(s: SceneState, t: number, id: string, x: number, y: number, radius: number, color: string, fuse: number): void {
  const det = t >= fuse;
  if (t > fuse + 0.35) return;
  s.marks.push({ sourceId: id, variant: 'catalyst', enemyId: 0, x, y, radius, color, age: t, fuseDuration: fuse, detonated: det, lingerAge: det ? t - fuse : 0 } as Loose);
}

function escort(s: SceneState, t: number, id: string, count: number, color: string): void {
  s.banners.push({ sourceId: id, variant: 'honeybee_escort', x: HERO.x, y: HERO.y, radius: 100, color, age: t, maxLife: 6.5, pulseTimer: 1, pulseInterval: 0.65, orbitAngle: t * 2.2, count } as Loose);
}

function syphon(s: SceneState, t: number, id: string, targets: Array<{ x: number; y: number }>, color: string, life: number): void {
  if (t > life) return;
  for (const e of targets) {
    s.tethers.push({ sourceId: id, variant: 'alch_syphon', fromPlayer: true, x1: HERO.x, y1: HERO.y, x2: e.x, y2: e.y, color, age: t, maxLife: life } as Loose);
  }
}

const SCENES: Scene[] = [
  {
    id: 'healing_mist',
    name: 'Strawberry Heal Pools',
    note: 'A jam splash lands under the alchemist, then a glossy strawberry pool with bobbing berries and seeds sends a mint heal pulse out on every heal tick while plus signs float up.',
    period: 3.4,
    enemies: fixed([{ x: 230, y: 80 }, { x: 250, y: 160 }]),
    build: (t, s) => zone(s, t, 'healing_mist', 'healing_mist', HERO.x, HERO.y, 70, PALETTE.rose, PALETTE.coral, 3.2),
  },
  {
    id: 'acid_flask',
    name: 'Acid Glaze Flasks',
    note: 'A flask smashes into glass shards, then a lemon glaze pool bubbles and pops.',
    period: 3,
    enemies: fixed([{ x: 230, y: 108 }, { x: 260, y: 140 }, { x: 214, y: 140 }]),
    build: (t, s) => zone(s, t, 'acid_flask', 'acid_pool', 236, 124, 62, PALETTE.butterDark, PALETTE.butter, 2.8),
  },
  {
    id: 'haste_aura',
    name: 'Sugar-Rush Aura',
    note: 'A buttery ring rushes out with speed chevrons racing along it.',
    period: 1.2,
    enemies: fixed([{ x: 250, y: 90 }]),
    build: (t, s) => nova(s, t, 'haste_aura', 110, 0.55, PALETTE.butterLight, PALETTE.butter),
  },
  {
    id: 'protective_ward',
    name: 'Marzipan Ward',
    note: 'Marzipan shields bob around the alchemist in a soft glow, with a shimmer running across each in turn.',
    period: 4,
    enemies: fixed([{ x: 200, y: 70 }, { x: 190, y: 170 }]),
    build: (t, s) => {
      s.orbiters.push({ sourceId: 'protective_ward', visualKind: 'ward', color: PALETTE.butter, count: 3, orbitRadius: 58, itemRadius: 16, angularSpeed: 1.6, baseAngle: t * 1.6, age: t, maxLife: 4 } as Loose);
    },
  },
  {
    id: 'venom_nova',
    name: 'Sour Gummy Nova',
    note: 'A sour green ring bursts out, spraying hopping gummies in four flavours.',
    period: 1.3,
    enemies: fixed(ring(5, 90, HERO.x + 20)),
    build: (t, s) => nova(s, t, 'venom_nova', 112, 0.55, PALETTE.mint, PALETTE.mintLight),
  },
  {
    id: 'frost_tonic',
    name: 'Frozen Mint Tonic',
    note: 'The tonic vial tumbles forward with a frosty trail and glints as it flies.',
    period: 1.3,
    enemies: fixed([{ x: 300, y: 118 }]),
    build: (t, s) => {
      const k = t / 1.1;
      if (k <= 1) vial(s, t, 'frost_tonic', 'straight', HERO.x + 20 + k * 200, HERO.y - Math.sin(k * Math.PI) * 30, 200, 0);
    },
  },
  {
    id: 'bouncing_vial',
    name: 'Bouncy Boba',
    note: 'A milk tea bottle ricochets between enemies with a wobbling string of boba pearls behind it.',
    period: 2.2,
    enemies: fixed([{ x: 200, y: 70 }, { x: 290, y: 150 }, { x: 180, y: 180 }]),
    build: (t, s) => {
      const pts = [{ x: HERO.x, y: HERO.y }, { x: 200, y: 70 }, { x: 290, y: 150 }, { x: 180, y: 180 }];
      const seg = Math.min(2.999, (t / 2.2) * 3);
      const i = Math.floor(seg);
      const f = seg - i;
      const a = pts[i];
      const b = pts[i + 1];
      vial(s, t, 'bouncing_vial', 'ricochet', a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, (b.x - a.x) * 3, (b.y - a.y) * 3);
    },
  },
  {
    id: 'revive_totem',
    name: 'Cupcake Totem',
    note: 'The cupcake totem drops in with a bounce, its candle flickers, pulses ripple out and mint hearts rise.',
    period: 3,
    enemies: fixed([{ x: 290, y: 70 }]),
    build: (t, s) => totem(s, t, 'revive_totem', 170, 124, 88),
  },
  {
    id: 'gravity_potion',
    name: 'Gravity Truffle',
    note: 'A flask shatters into a vortex. Three sugar spiral arms are pulled into a dark truffle centre.',
    period: 3,
    enemies: (t) => ring(5, 64 - Math.min(1, t / 2.5) * 34, 236, 118),
    build: (t, s) => zone(s, t, 'gravity_potion', 'gravity_vortex', 236, 118, 74, PALETTE.lavenderDark, PALETTE.lavender, 2.8),
  },
  {
    id: 'starlight_elixir',
    name: 'Starlight Soda',
    note: 'The soda flask flies with stars peeling off behind it.',
    period: 1.3,
    enemies: fixed([{ x: 300, y: 118 }]),
    build: (t, s) => {
      const k = t / 1.1;
      if (k <= 1) vial(s, t, 'starlight_elixir', 'straight', HERO.x + 20 + k * 200, HERO.y, 220, 0);
    },
  },
  {
    id: 'caramel_beam',
    name: 'Catalyst Pop',
    note: 'A reaction brews on the enemy: the ring tightens and bubbles fizz faster until it pops into foam.',
    period: 1.8,
    enemies: fixed([{ x: 236, y: 118 }]),
    build: (t, s) => mark(s, t, 'caramel_beam', 236, 124, 70, PALETTE.peachDark, 1.2),
  },
  {
    id: 'honeycomb_drones',
    name: 'Honeybee Escort',
    note: 'Flapping bees circle the alchemist, facing their flight path with dotted trails.',
    period: 3,
    enemies: fixed([{ x: 230, y: 80 }, { x: 250, y: 160 }]),
    build: (t, s) => escort(s, t, 'honeycomb_drones', 4, PALETTE.butter),
  },
  {
    id: 'fizzy_soda_arc',
    name: 'Fizzy Chain-Flask',
    note: 'A spinning soda flask rolls forward, spraying fizz bubbles behind it.',
    period: 1.6,
    enemies: fixed([{ x: 300, y: 118 }]),
    build: (t, s) => {
      const k = t / 1.4;
      if (k <= 1) s.boulders.push({ sourceId: 'fizzy_soda_arc', variant: 'flask', x: HERO.x + 20 + k * 220, y: HERO.y + 6, vx: 160, vy: 0, radius: 12, color: PALETTE.mint, age: t, maxLife: 1.4, rotation: t * 8 } as Loose);
    },
  },
  {
    id: 'gelatin_dispenser',
    name: 'Alchemical Syphon',
    note: 'A wobbling jelly tube drains enemies, with drops flowing back to the alchemist.',
    period: 2.6,
    enemies: fixed([{ x: 240, y: 80 }, { x: 250, y: 160 }]),
    build: (t, s) => syphon(s, t, 'gelatin_dispenser', [{ x: 240, y: 80 }], PALETTE.mint, 2.4),
  },
];

function fusions(): Scene[] {
  const F = { fusion: true as const };
  const both = <T>(make: (br: 'a' | 'b') => T): T[] => [make('a'), make('b')];
  return [
    ...both((br) => ({
      ...F,
      id: `sanctuary_choir_${br}`,
      name: br === 'a' ? 'Soda Fountain Choir · Fizzy Float Field' : 'Soda Fountain Choir · Espresso Basilica',
      note: br === 'a' ? 'Blue soda pools fizz with rising bubbles and floating hearts.' : 'An espresso pool with a cream ring, steam curling off the top.',
      period: 3.4,
      enemies: fixed([{ x: 280, y: 80 }, { x: 290, y: 160 }]),
      build: (t: number, s: SceneState) => {
        zone(s, t, `sanctuary_choir_${br}`, 'sanctuary_choir', HERO.x + 8, HERO.y, 64, PALETTE.mint, PALETTE.butter, 3.2);
        zone(s, t, `sanctuary_choir_${br}`, 'sanctuary_choir', HERO.x + 100, HERO.y, 56, PALETTE.mint, PALETTE.butter, 3.2);
      },
    })),
    ...both((br) => ({
      ...F,
      id: `caustic_singularity_${br}`,
      name: br === 'a' ? 'Sour Apple Vortex · Sour Whirlpool' : 'Sour Apple Vortex · Candy Melt Crucible',
      note: br === 'a' ? 'Green apple spiral arms whirl the swarm into the centre.' : 'A dark pot rim holds bubbling coral candy while the vortex pulls.',
      period: 3,
      enemies: (t: number) => ring(6, 70 - Math.min(1, t / 2.5) * 36, 236, 118),
      build: (t: number, s: SceneState) => zone(s, t, `caustic_singularity_${br}`, 'caustic_singularity', 236, 118, 80, PALETTE.butterDark, PALETTE.lavender, 2.8),
    })),
    ...both((br) => ({
      ...F,
      id: `aegis_lantern_${br}`,
      name: br === 'a' ? 'Marzipan Lantern · Sugar Glass Spire' : 'Marzipan Lantern · Cupcake Beacon',
      note: br === 'a' ? 'A tall sugar glass spire with light running up it, over a butter aura.' : 'A rose aura and two sweeping beacon beams.',
      period: 3,
      enemies: fixed([{ x: 300, y: 70 }, { x: 290, y: 170 }]),
      build: (t: number, s: SceneState) => totem(s, t, 'aegis_lantern', 180, 128, 96, br === 'a' ? 'A' : 'B'),
    })),
    ...both((br) => ({
      ...F,
      id: `plague_glacier_${br}`,
      name: br === 'a' ? 'Sour Slushie Glacier · Frosty Sour Wave' : 'Sour Slushie Glacier · Warhead Shatter',
      note: br === 'a' ? 'Gummies and ice shards ride the frosty ring.' : 'Twelve bigger shards and a white shatter flash.',
      period: 1.4,
      enemies: fixed(ring(6, 96, HERO.x + 20)),
      build: (t: number, s: SceneState) => nova(s, t, `plague_glacier_${br}`, 124, 0.6, PALETTE.babyBlue, PALETTE.mint),
    })),
    ...both((br) => ({
      ...F,
      id: `celestial_panacea_${br}`,
      name: br === 'a' ? 'Celestial Soda Pop · Comet Boba Splash' : 'Celestial Soda Pop · Astral Soda Choir',
      note: br === 'a' ? 'The vial flies with a long glowing comet tail.' : 'A bigger vial sheds stars joined into a constellation.',
      period: 1.3,
      enemies: fixed([{ x: 300, y: 118 }]),
      build: (t: number, s: SceneState) => {
        const k = t / 1.1;
        if (k <= 1) vial(s, t, `celestial_panacea_${br}`, 'ricochet', HERO.x + 20 + k * 200, HERO.y, 220, 0, 2.15);
      },
    })),
    ...both((br) => ({
      ...F,
      id: `kaleidoscope_sugar_beam_${br}`,
      name: br === 'a' ? 'Kaleidoscope Catalyst · Chain Catalyst Cascade' : 'Kaleidoscope Catalyst · Prismatic Boss Melt',
      note: br === 'a' ? 'Rainbow reactions brew on a pack and pop one after another.' : 'One big rainbow reaction with more facets brews on the boss, then pops.',
      period: 2,
      enemies: fixed(br === 'a' ? [{ x: 200, y: 80 }, { x: 260, y: 120 }, { x: 210, y: 170 }] : [{ x: 240, y: 118, boss: true }]),
      build: (t: number, s: SceneState) => {
        if (br === 'a') {
          mark(s, t, 'kaleidoscope_sugar_beam_a', 200, 86, 60, PALETTE.lavender, 1.1);
          mark(s, t, 'kaleidoscope_sugar_beam_a', 260, 126, 60, PALETTE.lavender, 1.25);
          mark(s, t, 'kaleidoscope_sugar_beam_a', 210, 176, 60, PALETTE.lavender, 1.4);
        } else {
          mark(s, t, 'kaleidoscope_sugar_beam_b', 240, 130, 96, PALETTE.coral, 1.3);
        }
      },
    })),
    ...both((br) => ({
      ...F,
      id: `royal_jelly_swarm_${br}`,
      name: br === 'a' ? 'Royal Jelly Escort · Squad Honeybee Guard' : 'Royal Jelly Escort · Haste Nectar Escort',
      note: br === 'a' ? 'Six crowned bees guard the alchemist.' : 'Five bigger bees leave haste sparks behind them.',
      period: 3,
      enemies: fixed([{ x: 230, y: 80 }, { x: 250, y: 160 }]),
      build: (t: number, s: SceneState) => escort(s, t, `royal_jelly_swarm_${br}`, br === 'a' ? 6 : 5, PALETTE.butter),
    })),
    ...both((br) => ({
      ...F,
      id: `soda_fountain_coil_${br}`,
      name: br === 'a' ? 'Alchemical Syphon Coil · Tri-Syphon Fountain' : 'Alchemical Syphon Coil · Boss Acid Conduit',
      note: br === 'a' ? 'Three soda tubes drain three enemies at once.' : 'One thick acid conduit drains the boss.',
      period: 2.6,
      enemies: fixed(br === 'a' ? [{ x: 230, y: 60 }, { x: 270, y: 118 }, { x: 230, y: 176 }] : [{ x: 250, y: 118, boss: true }]),
      build: (t: number, s: SceneState) =>
        syphon(s, t, `soda_fountain_coil_${br}`, br === 'a' ? [{ x: 230, y: 60 }, { x: 270, y: 118 }, { x: 230, y: 176 }] : [{ x: 250, y: 118 }], br === 'a' ? PALETTE.babyBlue : PALETTE.butterDark, 2.4),
    })),
  ];
}

runShowcase('alchemist', [...SCENES, ...fusions()]);
