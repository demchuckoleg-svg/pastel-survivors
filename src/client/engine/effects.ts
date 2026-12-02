/** Client-only visual effects: hit bursts, death puffs, ground decals, projectile trails, particles and floating numbers. */
import { PALETTE } from '@shared/data/palette';
import { getHeroHitSignature } from './renderer/heroVfx';
import type { GameEngine } from './game';
import { MAX_GROUND_DECALS, GRAPHICS_PARTICLE_CAP } from './gameConstants';

export function spawnHitBurst(
  g: GameEngine,
  x: number,
  y: number,
  color: string,
  isCrit: boolean,
  isOwnHit: boolean,
  sourceId?: string
): void {
  if (g.graphicsQuality === 'low') {
    if (isOwnHit && isCrit) {
      g.spawnParticles(x, y, color, 2, {
        speedMin: 35,
        speedMax: 90,
        sizeMin: 4,
        sizeMax: 6,
        shape: 'spark',
      });
    }
    return;
  }

  if (g.graphicsQuality === 'medium') {
    g.spawnParticles(x, y, color, isOwnHit ? (isCrit ? 5 : 3) : 2, {
      speedMin: 35,
      speedMax: 115,
      sizeMin: 4,
      sizeMax: 6,
      shape: isCrit ? 'spark' : 'debris',
    });
    return;
  }

  // High: burst pixel sparks + debris on hit and crit
  g.spawnParticles(x, y, isCrit ? PALETTE.butter : color, isOwnHit ? (isCrit ? 7 : 4) : 2, {
    speedMin: 45,
    speedMax: isCrit ? 165 : 120,
    sizeMin: 5,
    sizeMax: isCrit ? 9 : 7,
    shape: 'spark',
  });
  g.spawnParticles(x, y, color, isOwnHit ? (isCrit ? 5 : 3) : 1, {
    speedMin: 35,
    speedMax: 135,
    sizeMin: 4,
    sizeMax: 7,
    gravity: 160,
    shape: 'debris',
  });

  // High: per-ability hit signature (marshmallow puffs, ice chips, gumball confetti, ...)
  const sig = isOwnHit ? getHeroHitSignature(sourceId) : undefined;
  if (sig) {
    g.spawnParticles(x, y, sig.colors[Math.floor(Math.random() * sig.colors.length)], sig.count, {
      speedMin: 40,
      speedMax: 140,
      sizeMin: sig.sizeMin,
      sizeMax: sig.sizeMax,
      gravity: sig.gravity,
      shape: sig.shape,
    });
  }
}

export function spawnDeathPuff(g: GameEngine, x: number, y: number, color: string, count: number): void {
  if (g.graphicsQuality === 'low') return;
  const cap = GRAPHICS_PARTICLE_CAP[g.graphicsQuality];
  for (let i = 0; i < count; i++) {
    if (g.particles.length >= cap) {
      g.particles.shift();
    }
    const ox = count > 1 ? (Math.random() - 0.5) * 28 : 0;
    const oy = count > 1 ? (Math.random() - 0.5) * 28 : 0;
    const life = 0.28 + Math.random() * 0.12;
    g.particles.push({
      x: x + ox,
      y: y + oy,
      vx: (Math.random() - 0.5) * 22,
      vy: -12 - Math.random() * 14,
      size: count > 1 ? 24 : 18,
      color,
      shape: 'puff',
      gravity: 0,
      life,
      maxLife: life,
    });
  }
}

export function spawnGroundDecal(
  g: GameEngine,
  x: number,
  y: number,
  kind: 'scorch' | 'frosting',
  color: string,
  scale = 2.4,
  duration = 5.0
): void {
  if (g.graphicsQuality !== 'high') return;
  if (g.groundDecals.length >= MAX_GROUND_DECALS) {
    g.groundDecals.shift();
  }
  g.groundDecals.push({
    x,
    y,
    kind,
    color,
    scale,
    rotation: Math.floor(Math.random() * 4) * (Math.PI * 0.5),
    life: duration,
    maxLife: duration,
  });
}

export function updateGroundDecals(g: GameEngine, dt: number): void {
  for (let i = g.groundDecals.length - 1; i >= 0; i--) {
    const d = g.groundDecals[i];
    d.life -= dt;
    if (d.life <= 0) {
      g.groundDecals.splice(i, 1);
    }
  }
}

export function emitProjectileTrails(
  g: GameEngine,
  dt: number,
  projectiles: ReadonlyArray<{ x: number; y: number; color: string }>
): void {
  if (g.graphicsQuality === 'low' || projectiles.length === 0) return;
  const interval = g.graphicsQuality === 'high' ? 0.038 : 0.075;
  g.trailEmitAccum += dt;
  if (g.trailEmitAccum < interval) return;
  g.trailEmitAccum = 0;

  const cap = GRAPHICS_PARTICLE_CAP[g.graphicsQuality];
  const maxPerStep = g.graphicsQuality === 'high' ? 18 : 8;
  const stride = Math.max(1, Math.ceil(projectiles.length / maxPerStep));
  const life = g.graphicsQuality === 'high' ? 0.22 : 0.14;

  for (let i = 0; i < projectiles.length; i += stride) {
    const p = projectiles[i];
    if (g.particles.length >= cap) {
      g.particles.shift();
    }
    g.particles.push({
      x: p.x + (Math.random() - 0.5) * 4,
      y: p.y + (Math.random() - 0.5) * 4,
      vx: 0,
      vy: 0,
      size: g.graphicsQuality === 'high' ? 12 : 9,
      color: p.color,
      shape: 'trail',
      gravity: 0,
      life,
      maxLife: life,
    });
  }
}

export function updateParticles(g: GameEngine, dt: number): void {
  // Zip Mochi Brawler Berry Heal Orbs toward their owner
  for (let i = g.visualVampOrbs.length - 1; i >= 0; i--) {
    const orb = g.visualVampOrbs[i];
    orb.age += dt;
    let tx: number | null = null;
    let ty: number | null = null;
    if (g.isCoopMode() && g.coopWorld) {
      const p = g.coopWorld.players.find((pl) => pl.id === orb.targetKey);
      if (p) {
        tx = p.x;
        ty = p.y;
      }
    } else if (typeof orb.targetKey === 'string') {
      const p = g.sim.players.get(orb.targetKey);
      if (p) {
        tx = p.x;
        ty = p.y;
      }
    }
    if (tx === null || ty === null || orb.age >= 1.1) {
      g.visualVampOrbs.splice(i, 1);
      continue;
    }
    const dx = tx - orb.x;
    const dy = ty - orb.y;
    const dist = Math.hypot(dx, dy);
    const speed = 520 + orb.age * 380;
    if (dist <= 22) {
      g.spawnParticles(tx, ty, PALETTE.rose, 4, { speedMin: 25, speedMax: 75 });
      g.visualVampOrbs.splice(i, 1);
    } else {
      const stepDist = Math.min(dist, speed * dt);
      orb.x += (dx / dist) * stepDist;
      orb.y += (dy / dist) * stepDist;
    }
  }

  const drag = Math.exp(-4.5 * dt);
  for (let i = g.particles.length - 1; i >= 0; i--) {
    const pt = g.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      g.particles.splice(i, 1);
      continue;
    }
    if (pt.shape === 'ring' && pt.maxRadius !== undefined) {
      const progress = 1 - pt.life / pt.maxLife;
      pt.size = pt.maxRadius * (1 - (1 - progress) * (1 - progress));
    } else {
      pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= drag;
      pt.vy *= drag;
    }
  }
}

export function updateFloatingNumbers(g: GameEngine, dt: number): void {
  for (let i = g.floatingNumbers.length - 1; i >= 0; i--) {
    const fn = g.floatingNumbers[i];
    fn.life -= dt;
    if (fn.life <= 0) {
      g.floatingNumbers.splice(i, 1);
      continue;
    }
    fn.x += fn.vx * dt;
    fn.y += fn.vy * dt;
    fn.vy *= Math.exp(-2.8 * dt);
  }
}
