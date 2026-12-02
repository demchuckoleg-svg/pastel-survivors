/** Melee arcs, strikes/rains and counter stances. Free functions over AbilityRunner state, called from AbilityRunner.update. */
import { PALETTE } from '../../data/palette';
import { getBrawlerPunchMetrics, normalizeAngle } from '../math';
import type { ActiveCounterStance, EnemyEntity } from '../types';
import type { AbilityRunner, CombatContext } from '../abilityRunner';

export function updateMeleeArcs(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  const p = ctx.player;
  for (let i = r.meleeArcs.length - 1; i >= 0; i--) {
    const arc = r.meleeArcs[i];
    r.currentSourceId = arc.sourceId;
    arc.age += dt;
    if (arc.age >= arc.maxLife) {
      r.meleeArcs.splice(i, 1);
      continue;
    }

    const isBrawlerPunch = arc.visualKind === 'knuckle' || arc.visualKind === 'uppercut';
    const hitPool: Array<{ enemy: EnemyEntity; distSq: number }> = [];
    if (isBrawlerPunch) {
      const { maxAlong, halfWidth } = getBrawlerPunchMetrics(arc.radius);
      const cosA = Math.cos(arc.angle);
      const sinA = Math.sin(arc.angle);
      const midAlong = maxAlong * 0.5;
      const qx = p.x + cosA * midAlong;
      const qy = p.y + sinA * midAlong;
      const queryR = Math.hypot(midAlong, halfWidth) + 40;
      const candidates = ctx.spatialHash.queryRadius(qx, qy, queryR, r.queryBuf);
      for (let c = 0; c < candidates.length; c++) {
        const enemy = candidates[c];
        if (!enemy.alive || arc.hitIds.has(enemy.id)) continue;

        const dx = enemy.x - p.x;
        const dy = enemy.y - p.y;
        const along = dx * cosA + dy * sinA;
        const across = -dx * sinA + dy * cosA;
        const clampedAlong = Math.max(0, Math.min(maxAlong, along));
        const clampedAcross = Math.max(-halfWidth, Math.min(halfWidth, across));
        const dAlong = along - clampedAlong;
        const dAcross = across - clampedAcross;
        if (dAlong * dAlong + dAcross * dAcross <= enemy.radius * enemy.radius) {
          hitPool.push({ enemy, distSq: dx * dx + dy * dy });
        }
      }
    } else {
      const halfSpread = arc.arcSpread * 0.5;
      const fwd = arc.forwardOffset ?? 0;
      const ox = p.x + Math.cos(arc.angle) * fwd;
      const oy = p.y + Math.sin(arc.angle) * fwd;
      const candidates = ctx.spatialHash.queryRadius(ox, oy, arc.radius, r.queryBuf);
      for (let c = 0; c < candidates.length; c++) {
        const enemy = candidates[c];
        if (!enemy.alive || arc.hitIds.has(enemy.id)) continue;

        const dx = enemy.x - p.x;
        const dy = enemy.y - p.y;
        const dist = Math.hypot(dx, dy);
        const angleDiff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - arc.angle));
        if (dist <= enemy.radius + 18 || angleDiff <= halfSpread + 0.18) {
          hitPool.push({ enemy, distSq: dx * dx + dy * dy });
        }
      }
    }

    if (hitPool.length > 1 && arc.maxTargets !== undefined) {
      hitPool.sort((a, b) => a.distSq - b.distSq);
    }
    for (let h = 0; h < hitPool.length; h++) {
      if (arc.maxTargets !== undefined && arc.hitIds.size >= arc.maxTargets) {
        break;
      }
      const enemy = hitPool[h].enemy;
      arc.hitIds.add(enemy.id);
      ctx.damageEnemy(enemy, arc.damage, {
        knockback: arc.knockback,
        sourceX: p.x,
        sourceY: p.y,
        color: arc.color,
        tauntDuration: arc.tauntDuration,
        extraHealOnHit: arc.healOnHit,
        extraHealOnKill: arc.healOnKill,
        bonusCritChance: arc.bonusCritChance,
        armorShredDuration: arc.armorShredDuration,
        armorShredBonus: arc.armorShredBonus,
      });
    }
  }
}

export function updateStrikes(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  for (let i = r.strikes.length - 1; i >= 0; i--) {
    const s = r.strikes[i];
    r.currentSourceId = s.sourceId;
    s.elapsed += dt;

    if (!s.impacted && s.elapsed >= s.delay) {
      s.impacted = true;
      const victims = ctx.spatialHash.queryRadius(s.x, s.y, s.radius, r.queryBuf);
      let kills = 0;

      for (let v = 0; v < victims.length; v++) {
        const enemy = victims[v];
        if (!enemy.alive) continue;
        const died = ctx.damageEnemy(enemy, s.damage, {
          knockback: s.knockback,
          sourceX: s.x,
          sourceY: s.y,
          color: s.color,
          armorShredDuration: s.armorShredDuration,
          armorShredBonus: s.armorShredBonus,
          bonusCritChance: s.bonusCritChance,
        });
        if (died) kills++;
      }

      if (s.lifestealOnMultiKill && kills >= 2) {
        ctx.healPlayer(2);
      }

      ctx.spawnRingParticle(s.x, s.y, s.color, s.radius, 0.3);
      ctx.spawnParticles(s.x, s.y, s.color, 12, { speedMin: 60, speedMax: 185 });

      if (s.screenShake && s.screenShake > 0) {
        ctx.addScreenShake(s.screenShake, 0.16);
      }

      // Cataclysm: radial_earth_spikes around meteor crater
      if (s.radialEarthSpikes) {
        const spikeCount = 5;
        const ringDist = s.radius * 0.78;
        for (let k = 0; k < spikeCount; k++) {
          const a = (k * Math.PI * 2) / spikeCount + r.rand() * 0.2;
          r.strikes.push({
            sourceId: 'cataclysm',
            visualKind: 'earth_spike',
            x: s.x + Math.cos(a) * ringDist,
            y: s.y + Math.sin(a) * ringDist,
            radius: s.radius * 0.45,
            color: PALETTE.sage,
            damage: s.damage * 0.55,
            knockback: s.knockback * 0.65,
            delay: 0.12 + k * 0.03,
            elapsed: 0,
            impacted: false,
            lingerTime: 0.35,
          });
        }
      }

      // Divine Judgment: seismic_aftershock
      if (s.seismicAftershock) {
        const cx = s.x;
        const cy = s.y;
        const rad = s.radius * 1.35;
        const dmg = s.damage * 0.55;
        const kb = s.knockback * 0.85;
        r.delayedCasts.push({
          timer: 0.24,
          action: () => {
            r.novas.push({
              sourceId: 'divine_judgment',
              x: cx,
              y: cy,
              maxRadius: rad,
              currentRadius: 16,
              color: PALETTE.butter,
              ringColor: PALETTE.cream,
              damage: dmg,
              knockback: kb,
              age: 0,
              maxLife: 0.38,
              hitIds: new Set(),
              followPlayer: false,
              lifestealOnMultiKill: true,
              killsThisCast: 0,
              lifestealAwarded: false,
            });
          },
        });
      }
    }

    if (s.impacted && s.elapsed >= s.delay + s.lingerTime) {
      r.strikes.splice(i, 1);
    }
  }
}

export function updateCounterStances(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  for (let i = r.counterStances.length - 1; i >= 0; i--) {
    const c = r.counterStances[i];
    r.currentSourceId = c.sourceId;
    if (c.consumed) {
      r.counterStances.splice(i, 1);
      continue;
    }
    c.age += dt;
    if (c.age >= c.maxLife) {
      c.consumed = true;
      r.counterStances.splice(i, 1);
      fireCounterShockwave(r, c, ctx, false);
    }
  }
}

export function fireCounterShockwave(
  r: AbilityRunner,
  c: ActiveCounterStance,
  ctx: CombatContext,
  perfectParry: boolean
): void {
  const p = ctx.player;
  const mult = perfectParry ? 1.45 : 1.0;
  const nearby = ctx.spatialHash.queryRadius(p.x, p.y, c.radius, r.queryBuf);
  for (let k = 0; k < nearby.length; k++) {
    const e = nearby[k];
    if (!e.alive) continue;
    if (c.pullStrength && !e.isBoss) {
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 34) {
        const pull = Math.min(dist - 32, c.pullStrength * 0.4);
        e.x += (dx / dist) * pull;
        e.y += (dy / dist) * pull;
      }
    }
    ctx.damageEnemy(e, c.damage * mult, {
      knockback: c.knockback * mult,
      sourceX: p.x,
      sourceY: p.y,
      color: c.color,
      stunDuration: c.stunDuration,
      bossDamageMult: c.bossTrueDamageMult,
      bonusCritChance: perfectParry ? 0.45 : 0.15,
    });
  }
  if (c.healOnTrigger > 0) {
    ctx.healPlayer(Math.round(c.healOnTrigger * mult));
  }
  ctx.spawnRingParticle(p.x, p.y, c.color, c.radius, 0.34);
  ctx.spawnParticles(p.x, p.y, c.color, perfectParry ? 18 : 10, { speedMin: 80, speedMax: 220 });
  ctx.addScreenShake(perfectParry ? 4.8 : 2.6, 0.16);
}
