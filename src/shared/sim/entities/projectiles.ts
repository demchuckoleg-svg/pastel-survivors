/** Projectile flight, hits, bounces and explosions. Free functions over AbilityRunner state, called from AbilityRunner.update. */
import { PALETTE } from '../../data/palette';
import { knockbackTaken, normalizeAngle } from '../math';
import type { AbilityRunner, CombatContext } from '../abilityRunner';
import { STANDARD_RANGED_MAX_RANGE, FALLOFF_START_DIST, MAX_RANGE_FALLOFF_PENALTY } from '../abilityConstants';

export function updateProjectiles(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  const p = ctx.player;

  for (let i = r.projectiles.length - 1; i >= 0; i--) {
    const proj = r.projectiles[i];
    r.currentSourceId = proj.sourceId;
    proj.age += dt;
    const expired = proj.age >= proj.maxLife;

    if (expired) {
      if (proj.explosiveFinish && proj.explosiveRadius) {
        triggerExplosion(r, 
          proj.x,
          proj.y,
          proj.explosiveRadius,
          proj.finishDamage ?? proj.damage * 1.15,
          proj.knockback * 1.4,
          proj.color,
          ctx,
          proj.burnDps,
          proj.burnDuration
        );
      }
      r.projectiles.splice(i, 1);
      continue;
    }

    // Tick per-enemy hit cooldowns if used
    if (proj.hitCooldowns) {
      for (const [eid, cd] of proj.hitCooldowns) {
        const next = cd - dt;
        if (next <= 0) proj.hitCooldowns.delete(eid);
        else proj.hitCooldowns.set(eid, next);
      }
    }

    // Motion behavior per projectile kind
    if (proj.kind === 'homing') {
      const target = ctx.spatialHash.findNearest(
        proj.x,
        proj.y,
        360,
        (e) => e.alive && !proj.hitIds.has(e.id)
      );
      if (target) {
        const curAngle = Math.atan2(proj.vy, proj.vx);
        const desired = Math.atan2(target.y - proj.y, target.x - proj.x);
        const diff = normalizeAngle(desired - curAngle);
        const maxTurn = (proj.turnRate ?? 7) * dt;
        const nextAngle = curAngle + Math.max(-maxTurn, Math.min(maxTurn, diff));
        proj.vx = Math.cos(nextAngle) * proj.speed;
        proj.vy = Math.sin(nextAngle) * proj.speed;
        if (proj.spinSpeed === 0) proj.rotation = nextAngle;
      }
    } else if (proj.kind === 'boomerang') {
      const t = proj.age / proj.maxLife;
      if (t > 0.38) {
        if (!proj.boomerangReturned) {
          proj.boomerangReturned = true;
          proj.hitIds.clear();
        }
        const dx = p.x - proj.x;
        const dy = p.y - proj.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1) {
          const accel = proj.speed * 3.4;
          proj.vx += (dx / dist) * accel * dt;
          proj.vy += (dy / dist) * accel * dt;
          const curSpd = Math.hypot(proj.vx, proj.vy);
          if (curSpd > proj.speed * 1.25) {
            proj.vx = (proj.vx / curSpd) * proj.speed * 1.25;
            proj.vy = (proj.vy / curSpd) * proj.speed * 1.25;
          }
        }
        if (t > 0.65 && dist < 24) {
          r.projectiles.splice(i, 1);
          continue;
        }
      } else {
        // Gentle outbound deceleration
        const drag = Math.max(0.25, 1 - 1.35 * dt);
        proj.vx *= drag;
        proj.vy *= drag;
      }
    } else if (proj.kind === 'spiral_boomerang') {
      const t = proj.age / proj.maxLife;
      const dir = proj.spiralDir ?? 1;
      const dx = p.x - proj.x;
      const dy = p.y - proj.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      // Combine radial pull back toward player after 0.35t with perpendicular swirl
      const radialWeight = t < 0.35 ? -0.35 : 1.75;
      const perpX = (-dy / dist) * dir;
      const perpY = (dx / dist) * dir;
      const ax = ((dx / dist) * radialWeight + perpX * 1.35) * proj.speed * 2.0;
      const ay = ((dy / dist) * radialWeight + perpY * 1.35) * proj.speed * 2.0;
      proj.vx += ax * dt;
      proj.vy += ay * dt;
      const curSpd = Math.hypot(proj.vx, proj.vy);
      if (curSpd > proj.speed * 1.2) {
        proj.vx = (proj.vx / curSpd) * proj.speed * 1.2;
        proj.vy = (proj.vy / curSpd) * proj.speed * 1.2;
      }
    } else if (proj.kind === 'tornado' && proj.spiralOut) {
      // Outward spiral around the fixed cast origin: constant positive radial speed (never returns),
      // tangential swirl that fades with distance so the path opens into a widening spiral.
      const t = proj.age / proj.maxLife;
      const ox = proj.originX ?? proj.x;
      const oy = proj.originY ?? proj.y;
      const rx = proj.x - ox;
      const ry = proj.y - oy;
      const r = Math.max(1, Math.hypot(rx, ry));
      const ux = rx / r;
      const uy = ry / r;
      const dir = proj.spiralDir ?? 1;
      const radialSpeed = proj.speed * 0.6 * (1 - 0.35 * t);
      const tangentialSpeed = proj.speed * 0.85 * Math.min(1, 90 / (r + 30));
      proj.vx = ux * radialSpeed + -uy * dir * tangentialSpeed;
      proj.vy = uy * radialSpeed + ux * dir * tangentialSpeed;
    } else if (proj.kind === 'tornado') {
      const t = proj.age / proj.maxLife;
      if (t < 0.58) {
        // Surge forward and smoothly decelerate toward end point
        const drag = Math.max(0.1, 1 - 1.45 * dt);
        proj.vx *= drag;
        proj.vy *= drag;
      } else {
        // Brake to a complete stop and spin in place at the end point until expiry
        const brake = Math.max(0, 1 - 8.5 * dt);
        proj.vx *= brake;
        proj.vy *= brake;
        if (proj.vx * proj.vx + proj.vy * proj.vy < 144) {
          proj.vx = 0;
          proj.vy = 0;
        }
      }
    } else if (proj.kind === 'dash' && proj.leaveTrail) {
      proj.trailTimer = (proj.trailTimer ?? 0) - dt;
      if (proj.trailTimer <= 0) {
        proj.trailTimer = 0.045;
        if (proj.sourceId === 'valkyrie_blitz') {
          // Piercing damage trail behind valkyrie spear phantoms
          const segLen = 36;
          const dir = Math.atan2(proj.vy, proj.vx);
          r.trails.push({
            kind: 'damage_lane',
            x: proj.x - Math.cos(dir) * segLen,
            y: proj.y - Math.sin(dir) * segLen,
            x2: proj.x,
            y2: proj.y,
            radius: proj.radius * 0.72,
            color: PALETTE.rose,
            damage: proj.damage * 0.35,
            knockback: proj.knockback * 0.4,
            age: 0,
            maxLife: 0.45,
            hitCooldowns: new Map(),
          });
        } else {
          // Blade dash visual phantom afterimage
          r.trails.push({
            kind: 'afterimage',
            x: proj.x,
            y: proj.y,
            x2: proj.x,
            y2: proj.y,
            radius: proj.radius,
            color: proj.color,
            damage: 0,
            knockback: 0,
            age: 0,
            maxLife: 0.24,
            hitCooldowns: new Map(),
            heroId: p.heroId,
            facingLeft: proj.vx < 0,
          });
        }
      }
    }

    // Advance position & rotation
    const stepDx = proj.vx * dt;
    const stepDy = proj.vy * dt;
    if (proj.originX === undefined || proj.originY === undefined) {
      proj.originX = proj.x;
      proj.originY = proj.y;
    }
    proj.x += stepDx;
    proj.y += stepDy;
    proj.distanceTraveled = (proj.distanceTraveled ?? 0) + Math.hypot(stepDx, stepDy);
    if (proj.spinSpeed !== 0) {
      proj.rotation += proj.spinSpeed * dt;
    }

    // Cap standard ranged projectile travel distance to ~viewport-edge range (~850-950 px)
    // so ranged builds cannot clear mobs off-screen before they appear.
    const isStandardRanged =
      proj.kind === 'linear' || proj.kind === 'homing' || proj.kind === 'ricochet';
    if (isStandardRanged) {
      const capRange = proj.maxRange ?? STANDARD_RANGED_MAX_RANGE;
      const distFromPlayerSq = (proj.x - p.x) * (proj.x - p.x) + (proj.y - p.y) * (proj.y - p.y);
      if (proj.distanceTraveled >= capRange || distFromPlayerSq >= (capRange + 45) * (capRange + 45)) {
        r.projectiles.splice(i, 1);
        continue;
      }
    }

    // Firestorm / Cotton Candy Vortex / Dough Hook pull_vortex mechanic
    if (proj.pullRadius && proj.pullStrength) {
      const pulled = ctx.spatialHash.queryRadius(
        proj.x,
        proj.y,
        proj.pullRadius,
        r.queryBuf
      );
      for (let k = 0; k < pulled.length; k++) {
        const enemy = pulled[k];
        if (!enemy.alive) continue;
        // Carry: caught non-boss enemies ride along with the tornado's own movement this tick
        if (proj.carryStrength && !enemy.isBoss) {
          const carry = proj.carryStrength * (1 - enemy.knockbackResist * 0.5);
          enemy.x += stepDx * carry;
          enemy.y += stepDy * carry;
        }
        const dx = proj.x - enemy.x;
        const dy = proj.y - enemy.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 8) {
          const rawPull = proj.pullStrength * knockbackTaken(enemy, 0.7) * dt;
          const pull = Math.min(dist - 6, rawPull);
          enemy.x += (dx / dist) * pull;
          enemy.y += (dy / dist) * pull;
        }
      }
    }

    // Collision check against spatial hash
    const hits = ctx.spatialHash.queryRadius(proj.x, proj.y, proj.radius, r.queryBuf);
    let destroyed = false;

    for (let h = 0; h < hits.length; h++) {
      const enemy = hits[h];
      if (!enemy.alive) continue;

      if (proj.hitCooldowns) {
        if (proj.hitCooldowns.has(enemy.id)) continue;
        proj.hitCooldowns.set(enemy.id, 0.28);
      } else {
        if (proj.hitIds.has(enemy.id)) continue;
        proj.hitIds.add(enemy.id);
      }

      // Apply slight long-range damage falloff (up to -20% between 450px and 900px) on ranged projectiles
      let hitDamage = proj.damage;
      if (isStandardRanged) {
        const hitDist = Math.hypot(enemy.x - p.x, enemy.y - p.y);
        if (hitDist > FALLOFF_START_DIST) {
          const falloffSpan = Math.max(1, (proj.maxRange ?? STANDARD_RANGED_MAX_RANGE) - FALLOFF_START_DIST);
          const falloffT = Math.min(1, (hitDist - FALLOFF_START_DIST) / falloffSpan);
          hitDamage *= 1 - falloffT * MAX_RANGE_FALLOFF_PENALTY;
        }
      }

      // Apply direct or explosive hit
      if (proj.explosiveRadius && !proj.explosiveFinish) {
        triggerExplosion(r, 
          proj.x,
          proj.y,
          proj.explosiveRadius,
          hitDamage,
          proj.knockback,
          proj.color,
          ctx,
          proj.burnDps,
          proj.burnDuration,
          proj.chillDuration,
          proj.chillFactor
        );
        if (proj.clusterShrapnelCount && proj.clusterShrapnelCount > 0) {
          spawnClusterShrapnel(r, 
            proj.x,
            proj.y,
            proj.clusterShrapnelCount,
            hitDamage * 0.45,
            proj.knockback * 0.5,
            ctx
          );
        }
      } else {
        ctx.damageEnemy(enemy, hitDamage, {
          knockback: proj.knockback,
          sourceX: proj.x - proj.vx * 0.05,
          sourceY: proj.y - proj.vy * 0.05,
          color: proj.color,
          chillDuration: proj.chillDuration,
          chillFactor: proj.chillFactor,
          burnDps: proj.burnDps,
          burnDuration: proj.burnDuration,
          burnColor: proj.burnColor,
          armorShredDuration: proj.armorShredDuration,
          armorShredBonus: proj.armorShredBonus,
          shatterBonus: proj.shatterBonus,
          bonusCritChance: proj.bonusCritChance,
          bonusCritMult: proj.bonusCritMult,
          bossDamageMult: proj.bossDamageMult,
        });
        if (proj.grantStarlightBuffOnHit) {
          const auraR = 190 * ctx.stats.areaMult * (ctx.stats.hasAuraRadiusBoost ? 1.25 : 1);
          ctx.grantStarlightInRadius?.(p.x, p.y, auraR, 2.6);
        }
      }

      // Valkyrie Blitz chain-dash retargeting
      if (proj.kind === 'dash' && proj.dashChainCount && proj.dashChainCount > 0) {
        const nextEnemy = ctx.spatialHash.findNearest(
          proj.x,
          proj.y,
          260,
          (e) => e.alive && !proj.hitIds.has(e.id)
        );
        if (nextEnemy) {
          proj.dashChainCount--;
          const na = Math.atan2(nextEnemy.y - proj.y, nextEnemy.x - proj.x);
          proj.vx = Math.cos(na) * proj.speed;
          proj.vy = Math.sin(na) * proj.speed;
          proj.rotation = na;
        }
      }

      // Ricochet bounce behavior
      if (proj.kind === 'ricochet') {
        if (proj.splinterOnBounce) {
          spawnFrostSplinters(r, proj.x, proj.y, proj.rotation, proj.damage * 0.45, ctx);
        }
        if (proj.pierceLeft > 0) {
          proj.pierceLeft--;
          const nextTarget = ctx.spatialHash.findNearest(
            proj.x,
            proj.y,
            290,
            (e) => e.alive && e.id !== enemy.id && !proj.hitIds.has(e.id)
          );
          if (nextTarget) {
            const na = Math.atan2(nextTarget.y - proj.y, nextTarget.x - proj.x);
            proj.vx = Math.cos(na) * proj.speed;
            proj.vy = Math.sin(na) * proj.speed;
            proj.rotation = na;
            ctx.spawnParticles(proj.x, proj.y, proj.color, 5, {
              speedMin: 40,
              speedMax: 120,
            });
          } else {
            // Reflect sharply if no un-hit neighbor
            const na = proj.rotation + Math.PI * 0.72 + (r.rand() - 0.5) * 0.5;
            proj.vx = Math.cos(na) * proj.speed;
            proj.vy = Math.sin(na) * proj.speed;
            proj.rotation = na;
            proj.hitIds.clear();
            proj.hitIds.add(enemy.id);
          }
          break; // Process 1 bounce per frame cleanly
        } else {
          destroyed = true;
          break;
        }
      }

      // Smart Bullets & Homing retarget on pierce
      if (proj.retargetOnPierce && proj.pierceLeft > 0) {
        const nextTarget = ctx.spatialHash.findNearest(
          proj.x,
          proj.y,
          300,
          (e) => e.alive && !proj.hitIds.has(e.id)
        );
        if (nextTarget) {
          const na = Math.atan2(nextTarget.y - proj.y, nextTarget.x - proj.x);
          proj.vx = Math.cos(na) * proj.speed;
          proj.vy = Math.sin(na) * proj.speed;
          proj.rotation = na;
          if (proj.retargetDamageDecay) {
            proj.damage *= proj.retargetDamageDecay;
          }
        }
      }

      // Outward-spiral carry tornadoes persist for their full duration (tick damage via hitCooldowns)
      if (proj.spiralOut) continue;

      // Decrement pierce on every hit (only beams remain always-piercing)
      if (proj.pierceLeft <= 0) {
        destroyed = true;
        break;
      }
      proj.pierceLeft--;
    }

    if (destroyed) {
      r.projectiles.splice(i, 1);
    }
  }
}

export function triggerExplosion(
  r: AbilityRunner,
  x: number,
  y: number,
  radius: number,
  damage: number,
  knockback: number,
  color: string,
  ctx: CombatContext,
  burnDps?: number,
  burnDuration?: number,
  chillDuration?: number,
  chillFactor?: number
): void {
  const victims = ctx.spatialHash.queryRadius(x, y, radius, r.queryBuf);
  for (let i = 0; i < victims.length; i++) {
    const e = victims[i];
    if (!e.alive) continue;
    ctx.damageEnemy(e, damage, {
      knockback,
      sourceX: x,
      sourceY: y,
      color,
      burnDps,
      burnDuration,
      burnColor: color,
      chillDuration,
      chillFactor,
    });
  }
  ctx.spawnRingParticle(x, y, color, radius, 0.28);
  ctx.spawnParticles(x, y, color, 10, { speedMin: 55, speedMax: 165 });
}

export function spawnClusterShrapnel(
  r: AbilityRunner,
  x: number,
  y: number,
  count: number,
  damage: number,
  knockback: number,
  ctx: CombatContext
): void {
  const base = r.rand() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const a = base + (i * Math.PI * 2) / count;
    r.projectiles.push({
      kind: 'linear',
      sourceId: 'cluster_cannon',
      spriteId: 'bullet',
      color: PALETTE.peach,
      x,
      y,
      vx: Math.cos(a) * 380,
      vy: Math.sin(a) * 380,
      speed: 380,
      radius: 9,
      damage,
      knockback,
      pierceLeft: 2,
      age: 0,
      maxLife: 0.42,
      rotation: a,
      spinSpeed: 0,
      scale: 1.4,
      hitIds: new Set(),
    });
  }
  ctx.spawnParticles(x, y, PALETTE.butter, 6, { speedMin: 70, speedMax: 170 });
}

export function spawnFrostSplinters(
  r: AbilityRunner,
  x: number,
  y: number,
  baseAngle: number,
  damage: number,
  ctx: CombatContext
): void {
  const offsets = [-0.62, 0.62];
  for (const off of offsets) {
    const a = baseAngle + off;
    r.projectiles.push({
      kind: 'linear',
      sourceId: 'glacial_ricochet',
      spriteId: 'ice',
      color: PALETTE.babyBlueLight,
      x,
      y,
      vx: Math.cos(a) * 410,
      vy: Math.sin(a) * 410,
      speed: 410,
      radius: 8,
      damage,
      knockback: 25,
      pierceLeft: 1,
      age: 0,
      maxLife: 0.45,
      rotation: a,
      spinSpeed: 0,
      scale: 1.35,
      hitIds: new Set(),
      chillDuration: 1.6,
      chillFactor: 0.55,
    });
  }
  ctx.spawnParticles(x, y, PALETTE.babyBlueLight, 5, { speedMin: 40, speedMax: 110 });
}
