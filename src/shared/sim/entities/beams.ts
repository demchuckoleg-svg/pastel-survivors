/** Beams, novas and chain lightning. Free functions over AbilityRunner state, called from AbilityRunner.update. */
import { PALETTE } from '../../data/palette';
import { pointToSegmentDistSq } from '../math';
import type { AbilityRunner, CombatContext } from '../abilityRunner';

export function updateBeams(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  for (let i = r.beams.length - 1; i >= 0; i--) {
    const b = r.beams[i];
    r.currentSourceId = b.sourceId;
    b.age += dt;
    if (b.age >= b.maxLife) {
      r.beams.splice(i, 1);
      continue;
    }

    // Keep beams anchored to player for snappy tracking + optional angular sweep (Kaleidoscope Sugar Beam)
    b.x = ctx.player.x;
    b.y = ctx.player.y;
    if (b.sweepSpeed) {
      b.angle += b.sweepSpeed * dt;
    }
    const x2 = b.x + Math.cos(b.angle) * b.length;
    const y2 = b.y + Math.sin(b.angle) * b.length;

    // Second sear tick for sustained beams (plasma_beam, tempest_lance, kaleidoscope_sugar_beam)
    let dmgMultiplier = 1;
    if (!b.secondTickDone && b.secondTickAt !== undefined && b.age >= b.secondTickAt) {
      b.secondTickDone = true;
      b.hitIds.clear();
      dmgMultiplier = 0.5;
    }

    // Starlight Railgun afterglow secondary pulse
    if (!b.afterglowDone && b.afterglowAt !== undefined && b.age >= b.afterglowAt) {
      b.afterglowDone = true;
      r.trails.push({
        kind: 'starlight_pulse',
        x: b.x,
        y: b.y,
        x2,
        y2,
        radius: b.width * 0.85,
        color: PALETTE.periwinkle,
        damage: b.damage * 0.4,
        knockback: b.knockback * 0.45,
        age: 0,
        maxLife: 0.35,
        hitCooldowns: new Map(),
      });
      for (let s = 1; s <= 6; s++) {
        const frac = s / 7;
        ctx.spawnParticles(
          b.x + (x2 - b.x) * frac,
          b.y + (y2 - b.y) * frac,
          PALETTE.butterLight,
          4,
          { speedMin: 30, speedMax: 90 }
        );
      }
    }

    // Query spatial hash within beam AABB
    const halfW = b.width * 0.5;
    const minX = Math.min(b.x, x2) - halfW - 24;
    const maxX = Math.max(b.x, x2) + halfW + 24;
    const minY = Math.min(b.y, y2) - halfW - 24;
    const maxY = Math.max(b.y, y2) + halfW + 24;
    const candidates = ctx.spatialHash.queryRect(minX, minY, maxX, maxY, r.queryBuf);

    for (let c = 0; c < candidates.length; c++) {
      const enemy = candidates[c];
      if (!enemy.alive || b.hitIds.has(enemy.id)) continue;

      const hitRadius = halfW + enemy.radius;
      const distSq = pointToSegmentDistSq(enemy.x, enemy.y, b.x, b.y, x2, y2);
      if (distSq <= hitRadius * hitRadius) {
        b.hitIds.add(enemy.id);
        ctx.damageEnemy(enemy, b.damage * dmgMultiplier, {
          knockback: b.knockback,
          sourceX: b.x,
          sourceY: b.y,
          color: b.color,
          bonusCritChance: b.bonusCritChance,
          bonusCritMult: b.bonusCritMult,
          bossDamageMult: b.bossDamageMult,
          armorShredDuration: b.armorShredDuration,
          armorShredBonus: b.armorShredBonus,
          chillDuration: b.chillDuration,
          chillFactor: b.chillFactor,
        });

        // Tempest Lance chain_arc_on_hit mechanic
        if (b.chainArcCount && b.chainArcRange) {
          castChainLightning(r, 
            enemy.x,
            enemy.y,
            b.chainArcCount,
            b.chainArcRange,
            b.damage * 0.55,
            b.knockback * 0.4,
            0.2,
            PALETTE.butter,
            ctx,
            enemy.id
          );
        }
      }
    }
  }
}

export function updateNovas(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  for (let i = r.novas.length - 1; i >= 0; i--) {
    const n = r.novas[i];
    r.currentSourceId = n.sourceId;
    n.age += dt;
    if (n.age >= n.maxLife) {
      r.novas.splice(i, 1);
      continue;
    }

    if (n.followPlayer) {
      n.x = ctx.player.x;
      n.y = ctx.player.y;
    }

    const progress = Math.min(1, n.age / n.maxLife);
    // Ease-out expansion
    n.currentRadius = n.maxRadius * (1 - (1 - progress) * (1 - progress));

    const victims = ctx.spatialHash.queryRadius(n.x, n.y, n.currentRadius, r.queryBuf);
    for (let v = 0; v < victims.length; v++) {
      const enemy = victims[v];
      if (!enemy.alive || n.hitIds.has(enemy.id)) continue;
      n.hitIds.add(enemy.id);

      const died = ctx.damageEnemy(enemy, n.damage, {
        knockback: n.knockback,
        sourceX: n.x,
        sourceY: n.y,
        color: n.color,
        chillDuration: n.chillDuration,
        chillFactor: n.chillFactor,
        freezeDuration: n.freezeDuration,
        stunDuration: n.stunDuration,
        tauntDuration: n.tauntDuration,
        burnDps: n.burnDps,
        burnDuration: n.burnDuration,
        burnColor: n.burnColor,
        armorShredDuration: n.armorShredDuration,
        armorShredBonus: n.armorShredBonus,
        shatterBonus: n.shatterBonus,
      });
      if (died) {
        n.killsThisCast++;
        if (n.lifestealOnMultiKill && !n.lifestealAwarded && n.killsThisCast >= 2) {
          n.lifestealAwarded = true;
          ctx.healPlayer(2);
        }
      }
    }
  }
}

export function castChainLightning(
  r: AbilityRunner,
  startX: number,
  startY: number,
  jumps: number,
  arcRange: number,
  damage: number,
  knockback: number,
  duration: number,
  color: string,
  ctx: CombatContext,
  initialExcludeId?: number,
  stunDuration?: number
): void {
  const visited = new Set<number>();
  if (initialExcludeId !== undefined) visited.add(initialExcludeId);

  const points: Array<{ x: number; y: number }> = [{ x: startX, y: startY }];
  let curX = startX;
  let curY = startY;
  const firstRange = Math.max(arcRange * 1.6, 260);

  for (let j = 0; j < jumps; j++) {
    const searchR = j === 0 && initialExcludeId === undefined ? firstRange : arcRange;
    const target = ctx.spatialHash.findNearest(
      curX,
      curY,
      searchR,
      (e) => e.alive && !visited.has(e.id)
    );
    if (!target) break;

    visited.add(target.id);
    points.push({ x: target.x, y: target.y });
    ctx.damageEnemy(target, damage, {
      knockback,
      sourceX: curX,
      sourceY: curY,
      color,
      stunDuration,
    });
    ctx.spawnParticles(target.x, target.y, color, 5, { speedMin: 40, speedMax: 120 });
    curX = target.x;
    curY = target.y;
  }

  if (points.length >= 2) {
    r.chainArcs.push({
      sourceId: r.currentSourceId,
      points,
      color,
      age: 0,
      maxLife: Math.max(0.18, duration),
      lineWidth: initialExcludeId !== undefined ? 2.5 : 3.5,
    });
  }
}

export function updateChainArcs(r: AbilityRunner, dt: number): void {
  for (let i = r.chainArcs.length - 1; i >= 0; i--) {
    r.chainArcs[i].age += dt;
    if (r.chainArcs[i].age >= r.chainArcs[i].maxLife) {
      r.chainArcs.splice(i, 1);
    }
  }
}
