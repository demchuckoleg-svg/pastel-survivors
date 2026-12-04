/** Orbiting companions and blades. Free functions over AbilityRunner state, called from AbilityRunner.update. */
import { PALETTE } from '../../data/palette';
import { knockbackTaken } from '../math';
import type { AbilityRunner, CombatContext } from '../abilityRunner';

export function updateOrbits(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  const p = ctx.player;

  for (let i = r.orbits.length - 1; i >= 0; i--) {
    const orb = r.orbits[i];
    r.currentSourceId = orb.sourceId;
    orb.age += dt;
    if (orb.age >= orb.maxLife) {
      r.orbits.splice(i, 1);
      continue;
    }

    orb.baseAngle += orb.angularSpeed * dt;

    // Decay per-enemy hit cooldowns
    for (const [eid, cd] of orb.hitCooldowns) {
      const next = cd - dt;
      if (next <= 0) orb.hitCooldowns.delete(eid);
      else orb.hitCooldowns.set(eid, next);
    }

    // Protective Ward periodic shield pulse to self & nearby teammates
    if (orb.shieldPulseTimer !== undefined && orb.shieldAmount) {
      orb.shieldPulseTimer -= dt;
      if (orb.shieldPulseTimer <= 0) {
        orb.shieldPulseTimer = 1.6;
        const auraRadius = 145 * ctx.stats.areaMult * (ctx.stats.hasAuraRadiusBoost ? 1.25 : 1);
        ctx.grantShieldInRadius?.(p.x, p.y, auraRadius, orb.shieldAmount, 4.5);
        ctx.spawnRingParticle(p.x, p.y, PALETTE.butterLight, auraRadius * 0.55, 0.28);
      }
    }

    // Eclipse Singularity gravity_drag
    if (orb.gravityDragRadius) {
      const nearby = ctx.spatialHash.queryRadius(
        p.x,
        p.y,
        orb.orbitRadius + orb.gravityDragRadius,
        r.queryBuf
      );
      for (let k = 0; k < nearby.length; k++) {
        const e = nearby[k];
        if (!e.alive) continue;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > orb.orbitRadius + 8 && dist < orb.orbitRadius + orb.gravityDragRadius) {
          const pull = 46 * knockbackTaken(e, 0.7) * dt;
          e.x -= (dx / dist) * pull;
          e.y -= (dy / dist) * pull;
        }
      }
    }

    // Whirlwind Tempest 360_cleave_pulse
    if (orb.cleavePulseTimer !== undefined) {
      orb.cleavePulseTimer -= dt;
      if (orb.cleavePulseTimer <= 0) {
        orb.cleavePulseTimer = 0.65;
        // Credit the pulse to the orbit that fired it (it used to report every pulse as Knight's
        // `whirlwind_tempest`, hiding a third of Berry Blender's damage in telemetry).
        r.novas.push({
          sourceId: orb.sourceId,
          x: p.x,
          y: p.y,
          maxRadius: orb.cleavePulseRadius ?? orb.orbitRadius * 1.18,
          currentRadius: 18,
          color: orb.visualKind === 'fist' ? orb.color : PALETTE.peach,
          ringColor: PALETTE.cream,
          damage: orb.damage * 0.85,
          knockback: orb.knockback,
          age: 0,
          maxLife: 0.28,
          hitIds: new Set(),
          followPlayer: true,
          killsThisCast: 0,
          lifestealAwarded: false,
        });
      }
    }

    // Hit checks for every orbiting item
    for (let k = 0; k < orb.count; k++) {
      const a = orb.baseAngle + (k * Math.PI * 2) / orb.count;
      const ix = p.x + Math.cos(a) * orb.orbitRadius;
      const iy = p.y + Math.sin(a) * orb.orbitRadius;
      const hits = ctx.spatialHash.queryRadius(ix, iy, orb.itemRadius, r.queryBuf);

      for (let h = 0; h < hits.length; h++) {
        const enemy = hits[h];
        if (!enemy.alive || orb.hitCooldowns.has(enemy.id)) continue;
        orb.hitCooldowns.set(enemy.id, 0.28);
        ctx.damageEnemy(enemy, orb.damage, {
          knockback: orb.knockback,
          sourceX: p.x,
          sourceY: p.y,
          color: orb.color,
        });
      }
    }
  }
}
