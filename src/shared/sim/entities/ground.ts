/** Ground effects: trails, zones, detonation marks, tethers, tripwires and boulders. Free functions over AbilityRunner state, called from AbilityRunner.update. */
import { knockbackTaken, pointToSegmentDistSq } from '../math';
import type { EnemyEntity } from '../types';
import type { AbilityRunner, CombatContext } from '../abilityRunner';

export function updateTrails(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  for (let i = r.trails.length - 1; i >= 0; i--) {
    const tr = r.trails[i];
    r.currentSourceId = 'trail';
    tr.age += dt;
    if (tr.age >= tr.maxLife) {
      r.trails.splice(i, 1);
      continue;
    }

    if (tr.kind === 'afterimage' || tr.damage <= 0) continue;

    for (const [eid, cd] of tr.hitCooldowns) {
      const next = cd - dt;
      if (next <= 0) tr.hitCooldowns.delete(eid);
      else tr.hitCooldowns.set(eid, next);
    }

    const minX = Math.min(tr.x, tr.x2) - tr.radius - 20;
    const maxX = Math.max(tr.x, tr.x2) + tr.radius + 20;
    const minY = Math.min(tr.y, tr.y2) - tr.radius - 20;
    const maxY = Math.max(tr.y, tr.y2) + tr.radius + 20;
    const candidates = ctx.spatialHash.queryRect(minX, minY, maxX, maxY, r.queryBuf);

    for (let c = 0; c < candidates.length; c++) {
      const enemy = candidates[c];
      if (!enemy.alive || tr.hitCooldowns.has(enemy.id)) continue;
      const hitR = tr.radius + enemy.radius;
      if (pointToSegmentDistSq(enemy.x, enemy.y, tr.x, tr.y, tr.x2, tr.y2) <= hitR * hitR) {
        tr.hitCooldowns.set(enemy.id, 0.26);
        ctx.damageEnemy(enemy, tr.damage, {
          knockback: tr.knockback,
          sourceX: tr.x,
          sourceY: tr.y,
          color: tr.color,
        });
      }
    }
  }
}

/**
 * Per-runner damage stack guard for `noDamageStack` zones: last time (runner zone clock) each
 * `${sourceId}|${enemyId}` took a tick. Kept outside AbilityRunner so the runner's state is untouched.
 */
const zoneStackGuards = new WeakMap<AbilityRunner, { clock: number; last: Map<string, number>; sweep: number }>();

export function updateZones(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  let guard = zoneStackGuards.get(r);
  if (!guard) {
    guard = { clock: 0, last: new Map(), sweep: 0 };
    zoneStackGuards.set(r, guard);
  }
  guard.clock += dt;
  guard.sweep += dt;
  if (guard.sweep > 5) {
    // Drop stale entries (dead enemies) so the map can't grow without bound.
    guard.sweep = 0;
    for (const [k, t] of guard.last) if (guard.clock - t > 5) guard.last.delete(k);
  }
  for (let i = r.zones.length - 1; i >= 0; i--) {
    const z = r.zones[i];
    r.currentSourceId = z.sourceId;
    z.age += dt;
    if (z.age >= z.maxLife) {
      r.zones.splice(i, 1);
      continue;
    }

    // Continuous gravity vortex pull for Gravity Potion / Caustic Singularity
    if (z.pullStrength && z.pullStrength > 0) {
      const nearby = ctx.spatialHash.queryRadius(z.x, z.y, z.radius, r.queryBuf);
      for (let k = 0; k < nearby.length; k++) {
        const e = nearby[k];
        if (!e.alive) continue;
        const dx = z.x - e.x;
        const dy = z.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 8) {
          const pull = z.pullStrength * (e.isBoss ? 0.15 : knockbackTaken(e, 0.6)) * dt;
          e.x += (dx / dist) * pull;
          e.y += (dy / dist) * pull;
        }
      }
    }

    z.tickTimer -= dt;
    if (z.tickTimer <= 0) {
      z.tickTimer = z.tickInterval;

      // Ally support ticks (heal + haste)
      if (z.healPerTick && z.healPerTick > 0) {
        if (ctx.healAlliesInRadius) {
          ctx.healAlliesInRadius(
            z.x,
            z.y,
            z.radius,
            z.healPerTick,
            ctx.stats.hasOverhealToShield,
            z.sourceId,
            z.tickInterval
          );
        } else {
          const pd = Math.hypot(ctx.player.x - z.x, ctx.player.y - z.y);
          if (pd <= z.radius) {
            ctx.healPlayer(z.healPerTick);
          }
        }
      }
      if (z.grantHasteSec && z.grantHasteSec > 0) {
        ctx.grantHasteInRadius?.(z.x, z.y, z.radius, z.grantHasteSec);
      }

      // Enemy damage & armor shred ticks
      const victims = ctx.spatialHash.queryRadius(z.x, z.y, z.radius, r.queryBuf);
      for (let v = 0; v < victims.length; v++) {
        const enemy = victims[v];
        if (!enemy.alive) continue;
        if (z.noDamageStack) {
          const key = `${z.sourceId}|${enemy.id}`;
          const lastHit = guard.last.get(key);
          if (lastHit !== undefined && guard.clock - lastHit < z.tickInterval * 0.9) continue;
          guard.last.set(key, guard.clock);
        }
        ctx.damageEnemy(enemy, z.damage, {
          knockback: z.knockback,
          sourceX: z.x,
          sourceY: z.y,
          color: z.color,
          armorShredBonus: z.armorShredBonus,
          armorShredDuration: z.armorShredDuration,
          chillDuration: z.chillDuration,
          chillFactor: z.chillFactor,
          burnDps: z.burnDps,
          burnDuration: z.burnDuration,
          burnColor: z.color,
          silent: true,
        });
      }
    }
  }
}

export function updateMarks(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  const enemyById = new Map<number, EnemyEntity>();
  for (let i = 0; i < ctx.enemies.length; i++) {
    const e = ctx.enemies[i];
    if (e.alive) enemyById.set(e.id, e);
  }

  for (let i = r.marks.length - 1; i >= 0; i--) {
    const m = r.marks[i];
    r.currentSourceId = m.sourceId;
    if (m.detonated) {
      m.lingerAge += dt;
      if (m.lingerAge >= 0.24) r.marks.splice(i, 1);
      continue;
    }

    m.age += dt;
    const host = enemyById.get(m.enemyId);
    if (host) {
      m.x = host.x;
      m.y = host.y;
    }

    // Detonate when fuse expires OR immediately if host died
    if (m.age >= m.fuseDuration || !host) {
      m.detonated = true;
      let bonusMult = 1.0;
      if (m.consumeDebuffs && host) {
        if (host.slowTimer > 0) bonusMult += 0.35;
        if (host.armorShredTimer > 0) bonusMult += 0.4;
        if (host.burnTimer > 0) bonusMult += 0.35;
      }
      const finalDmg = m.damage * bonusMult;
      const nearby = ctx.spatialHash.queryRadius(m.x, m.y, m.radius, r.queryBuf);
      for (let k = 0; k < nearby.length; k++) {
        const e = nearby[k];
        if (!e.alive) continue;
        ctx.damageEnemy(e, finalDmg, {
          knockback: m.knockback,
          sourceX: m.x,
          sourceY: m.y,
          color: m.color,
          bonusCritChance: m.bonusCritChance,
          bonusCritMult: m.bonusCritMult,
          bossDamageMult: m.bossDamageMult,
          chillDuration: m.chillDuration,
          chillFactor: m.chillDuration ? 0.55 : undefined,
        });
      }
      if (m.spawnVampOrb) {
        ctx.spawnVampOrb?.(m.x, m.y, Math.max(1, Math.round(ctx.player.maxHp * 0.012)));
      }
      if (m.chainOnPop && r.marks.length < 18) {
        const next = ctx.spatialHash.findNearest(
          m.x,
          m.y,
          m.radius * 1.4,
          (e) => e.alive && e.id !== m.enemyId
        );
        if (next) {
          r.marks.push({
            ...m,
            enemyId: next.id,
            x: next.x,
            y: next.y,
            age: 0,
            fuseDuration: 0.45,
            detonated: false,
            lingerAge: 0,
            damage: m.damage * 0.72,
            chainOnPop: false,
          });
        }
      }
      ctx.spawnRingParticle(m.x, m.y, m.color, m.radius, 0.28);
      ctx.spawnParticles(m.x, m.y, m.color, 10, { speedMin: 55, speedMax: 165 });
    }
  }
}

export function updateTethers(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  const p = ctx.player;
  const enemyById = new Map<number, EnemyEntity>();
  for (let i = 0; i < ctx.enemies.length; i++) {
    const e = ctx.enemies[i];
    if (e.alive) enemyById.set(e.id, e);
  }

  for (let i = r.tethers.length - 1; i >= 0; i--) {
    const t = r.tethers[i];
    r.currentSourceId = t.sourceId;
    t.age += dt;
    const e2 = enemyById.get(t.toEnemyId);
    const e1 = t.fromPlayer ? null : t.fromEnemyId !== undefined ? enemyById.get(t.fromEnemyId) : null;
    if (t.age >= t.maxLife || !e2 || (!t.fromPlayer && !e1)) {
      r.tethers.splice(i, 1);
      continue;
    }

    if (t.fromPlayer) {
      t.x1 = p.x;
      t.y1 = p.y;
    } else if (e1) {
      t.x1 = e1.x;
      t.y1 = e1.y;
    }
    t.x2 = e2.x;
    t.y2 = e2.y;

    // Break player tethers if enemy gets too far (> 540px)
    if (t.fromPlayer && (t.x2 - t.x1) ** 2 + (t.y2 - t.y1) ** 2 > 540 * 540) {
      r.tethers.splice(i, 1);
      continue;
    }

    // Elastic pull for enemy_link & bola_snare
    if (t.variant === 'enemy_link' && e1 && e2 && t.pullStrength) {
      const dx = e2.x - e1.x;
      const dy = e2.y - e1.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 28) {
        const pull = t.pullStrength * dt * 0.5;
        const nx = dx / dist;
        const ny = dy / dist;
        if (!e1.isBoss) {
          e1.x += nx * pull;
          e1.y += ny * pull;
        }
        if (!e2.isBoss) {
          e2.x -= nx * pull;
          e2.y -= ny * pull;
        }
      }
    } else if (t.variant === 'bola_snare' && t.pullStrength) {
      if (t.rootEnemy && !e2.isBoss) {
        e2.slowTimer = Math.max(e2.slowTimer, 0.25);
        e2.slowFactor = Math.min(e2.slowFactor, 0.15);
      }
      const nearby = ctx.spatialHash.queryRadius(e2.x, e2.y, 130, r.queryBuf);
      for (let k = 0; k < nearby.length; k++) {
        const other = nearby[k];
        if (!other.alive || other.id === e2.id || other.isBoss) continue;
        const dx = e2.x - other.x;
        const dy = e2.y - other.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 18) {
          const pull = t.pullStrength * dt;
          other.x += (dx / dist) * pull;
          other.y += (dy / dist) * pull;
        }
      }
    }

    t.tickTimer -= dt;
    if (t.tickTimer <= 0) {
      t.tickTimer = t.tickInterval;
      ctx.damageEnemy(e2, t.damagePerTick, {
        sourceX: t.x1,
        sourceY: t.y1,
        color: t.color,
        armorShredDuration: t.armorShredBonus ? 2.5 : undefined,
        armorShredBonus: t.armorShredBonus,
      });
      if (e1 && e1.id !== e2.id) {
        ctx.damageEnemy(e1, t.damagePerTick * 0.85, {
          sourceX: t.x2,
          sourceY: t.y2,
          color: t.color,
        });
      }
      if (t.healPerTick) {
        ctx.healAlliesInRadius?.(p.x, p.y, 240, t.healPerTick, false);
      }
      if (t.spawnVampOrb) {
        ctx.spawnVampOrb?.(e2.x, e2.y, Math.max(1, Math.round(p.maxHp * 0.01)));
      }
    }
  }
}

export function updateTripwires(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  for (let i = r.tripwires.length - 1; i >= 0; i--) {
    const tr = r.tripwires[i];
    r.currentSourceId = tr.sourceId;
    tr.age += dt;
    for (const [eid, cd] of tr.hitCooldowns) {
      if (cd - dt <= 0) tr.hitCooldowns.delete(eid);
      else tr.hitCooldowns.set(eid, cd - dt);
    }

    if (tr.variant === 'decoy') {
      if (tr.tauntPulseTimer !== undefined && tr.age < tr.maxLife) {
        tr.tauntPulseTimer -= dt;
        if (tr.tauntPulseTimer <= 0) {
          tr.tauntPulseTimer = 0.5;
          const remaining = Math.max(0.2, tr.maxLife - tr.age);
          ctx.tauntNearbyEnemies?.(
            tr.x1,
            tr.y1,
            tr.tauntRadius ?? Math.max(180, tr.radius * 2.4),
            remaining,
            true
          );
        }
      }
      if (tr.fireVolleyTimer !== undefined) {
        tr.fireVolleyTimer -= dt;
        if (tr.fireVolleyTimer <= 0) {
          tr.fireVolleyTimer = tr.sourceId === 'bubble_tea_barrage_a' ? 1.0 : 0.55;
          const target =
            ctx.enemies.find((e) => e.alive && e.isBoss) ??
            ctx.spatialHash.findNearest(tr.x1, tr.y1, 380, (e) => e.alive);
          if (target) {
            const a = Math.atan2(target.y - tr.y1, target.x - tr.x1);
            r.projectiles.push({
              kind: 'linear',
              sourceId: tr.sourceId,
              spriteId: 'boba',
              color: tr.color,
              x: tr.x1,
              y: tr.y1,
              vx: Math.cos(a) * 420,
              vy: Math.sin(a) * 420,
              speed: 420,
              radius: 10,
              damage: tr.damage * 0.5,
              knockback: tr.knockback * 0.5,
              pierceLeft: 1,
              age: 0,
              maxLife: 1.4,
              rotation: a,
              spinSpeed: 8,
              scale: 1.7,
              hitIds: new Set(),
              bonusCritChance: 0.3,
            });
          }
        }
      }
      if (tr.age >= tr.maxLife) {
        const nearby = ctx.spatialHash.queryRadius(tr.x1, tr.y1, tr.radius, r.queryBuf);
        for (let k = 0; k < nearby.length; k++) {
          const e = nearby[k];
          if (!e.alive) continue;
          ctx.damageEnemy(e, tr.damage, {
            knockback: tr.knockback,
            sourceX: tr.x1,
            sourceY: tr.y1,
            color: tr.color,
          });
        }
        ctx.spawnRingParticle(tr.x1, tr.y1, tr.color, tr.radius, 0.3);
        ctx.spawnParticles(tr.x1, tr.y1, tr.color, 14, { speedMin: 70, speedMax: 185 });
        r.tripwires.splice(i, 1);
      }
      continue;
    }

    if (tr.age >= tr.maxLife || tr.triggered) {
      r.tripwires.splice(i, 1);
      continue;
    }

    const midX = (tr.x1 + tr.x2) * 0.5;
    const midY = (tr.y1 + tr.y2) * 0.5;
    const halfSpan = Math.hypot(tr.x2 - tr.x1, tr.y2 - tr.y1) * 0.5 + tr.radius + 20;
    const nearby = ctx.spatialHash.queryRadius(midX, midY, halfSpan, r.queryBuf);

    if (tr.variant === 'tripwire') {
      let tripped = false;
      for (let k = 0; k < nearby.length; k++) {
        const e = nearby[k];
        if (!e.alive) continue;
        const dSq = pointToSegmentDistSq(e.x, e.y, tr.x1, tr.y1, tr.x2, tr.y2);
        if (dSq <= (e.radius + 14) ** 2) {
          tripped = true;
          break;
        }
      }
      if (tripped) {
        tr.triggered = true;
        const blast = ctx.spatialHash.queryRadius(midX, midY, halfSpan + 35, r.queryBuf);
        for (let k = 0; k < blast.length; k++) {
          const e = blast[k];
          if (!e.alive) continue;
          ctx.damageEnemy(e, tr.damage, {
            knockback: tr.knockback,
            sourceX: midX,
            sourceY: midY,
            color: tr.color,
            bonusCritChance: 0.22,
          });
        }
        if (tr.shrapnelCone) {
          const aim = Math.atan2(midY - ctx.player.y, midX - ctx.player.x);
          for (let s = -2; s <= 2; s++) {
            const a = aim + s * 0.16;
            r.projectiles.push({
              kind: 'linear',
              sourceId: tr.sourceId,
              spriteId: 'bullet',
              color: tr.color,
              x: midX,
              y: midY,
              vx: Math.cos(a) * 460,
              vy: Math.sin(a) * 460,
              speed: 460,
              radius: 9,
              damage: tr.damage * 0.45,
              knockback: tr.knockback * 0.6,
              pierceLeft: 2,
              age: 0,
              maxLife: 0.9,
              rotation: a,
              spinSpeed: 0,
              scale: 1.5,
              hitIds: new Set(),
            });
          }
        }
        ctx.spawnRingParticle(midX, midY, tr.color, halfSpan + 20, 0.28);
        ctx.spawnParticles(midX, midY, tr.color, 12, { speedMin: 70, speedMax: 180 });
        r.tripwires.splice(i, 1);
      }
    } else if (tr.variant === 'barricade') {
      for (let k = 0; k < nearby.length; k++) {
        const e = nearby[k];
        if (!e.alive || tr.hitCooldowns.has(e.id)) continue;
        const dSq = pointToSegmentDistSq(e.x, e.y, tr.x1, tr.y1, tr.x2, tr.y2);
        const hitR = e.radius + tr.radius;
        if (dSq <= hitR * hitR) {
          tr.hitCooldowns.set(e.id, 0.45);
          const bounceDmg = tr.reflectDamage ? tr.damage * 1.45 : tr.damage;
          ctx.damageEnemy(e, bounceDmg, {
            knockback: tr.knockback,
            sourceX: midX,
            sourceY: midY,
            color: tr.color,
          });
        }
      }
    }
  }
}

export function updateBoulders(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  const p = ctx.player;
  const halfW = Math.max(380, ctx.viewportWidth * 0.48);
  const halfH = Math.max(280, ctx.viewportHeight * 0.48);

  for (let i = r.boulders.length - 1; i >= 0; i--) {
    const b = r.boulders[i];
    r.currentSourceId = b.sourceId;
    b.age += dt;
    b.rotation += dt * 7.5;
    for (const [eid, cd] of b.hitCooldowns) {
      if (cd - dt <= 0) b.hitCooldowns.delete(eid);
      else b.hitCooldowns.set(eid, cd - dt);
    }

    if (b.age >= b.maxLife) {
      r.boulders.splice(i, 1);
      continue;
    }

    // Wrecking Ball rebounds back to player halfway through its life
    if (b.returnToPlayer && !b.returning && b.age >= b.maxLife * 0.45) {
      b.returning = true;
      b.hitCooldowns.clear();
    }
    if (b.returning) {
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 28) {
        r.boulders.splice(i, 1);
        continue;
      }
      b.vx = (dx / dist) * b.speed * 1.15;
      b.vy = (dy / dist) * b.speed * 1.15;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // Pinball Jawbreaker rebounds off viewport bounds around the player
    if (b.variant === 'pinball' && b.bouncesLeft > 0) {
      let bounced = false;
      if (Math.abs(b.x - p.x) > halfW) {
        b.vx = -b.vx;
        b.x = p.x + Math.sign(b.x - p.x) * halfW;
        bounced = true;
      }
      if (Math.abs(b.y - p.y) > halfH) {
        b.vy = -b.vy;
        b.y = p.y + Math.sign(b.y - p.y) * halfH;
        bounced = true;
      }
      if (bounced) {
        b.bouncesLeft--;
        b.damage *= 1 + b.bounceDamageBonus;
        ctx.spawnRingParticle(b.x, b.y, b.color, 26, 0.2);
      }
    }

    const nearby = ctx.spatialHash.queryRadius(b.x, b.y, b.radius + 24, r.queryBuf);
    for (let k = 0; k < nearby.length; k++) {
      const e = nearby[k];
      if (!e.alive || b.hitCooldowns.has(e.id)) continue;
      const dx = e.x - b.x;
      const dy = e.y - b.y;
      const hitR = e.radius + b.radius;
      if (dx * dx + dy * dy > hitR * hitR) continue;

      b.hitCooldowns.set(e.id, 0.28);
      ctx.damageEnemy(e, b.damage, {
        knockback: b.knockback,
        sourceX: b.x,
        sourceY: b.y,
        color: b.color,
        stunDuration: b.stunDuration,
        armorShredDuration: b.armorShredBonus ? 3.0 : undefined,
        armorShredBonus: b.armorShredBonus,
      });

      if (b.vampHeal) {
        ctx.spawnVampOrb?.(e.x, e.y, b.vampHeal);
      }

      if (b.variant === 'boulder' && b.radius < b.maxRadius) {
        b.radius = Math.min(b.maxRadius, b.radius + 2.2);
        b.damage *= 1 + b.bounceDamageBonus;
      } else if (b.variant === 'pinball' && b.bouncesLeft > 0) {
        b.bouncesLeft--;
        b.damage *= 1 + b.bounceDamageBonus;
        const reflect = Math.atan2(b.y - e.y, b.x - e.x) + (r.rand() - 0.5) * 0.4;
        b.vx = Math.cos(reflect) * b.speed;
        b.vy = Math.sin(reflect) * b.speed;
        break;
      } else if (b.variant === 'splitting_flask') {
        ctx.spawnRingParticle(b.x, b.y, b.color, 44, 0.25);
        if (b.splitCount > 0) {
          const baseA = Math.atan2(b.vy, b.vx);
          for (let s = 0; s < b.splitCount; s++) {
            const a = baseA + ((s - (b.splitCount - 1) * 0.5) * 1.15);
            r.boulders.push({
              ...b,
              x: b.x,
              y: b.y,
              vx: Math.cos(a) * (b.speed * 0.85),
              vy: Math.sin(a) * (b.speed * 0.85),
              radius: 11,
              damage: b.damage * 0.65,
              age: 0,
              maxLife: 0.75,
              splitCount: 0,
              hitCooldowns: new Map([[e.id, 0.4]]),
            });
          }
        }
        r.boulders.splice(i, 1);
        break;
      }
    }
  }
}
