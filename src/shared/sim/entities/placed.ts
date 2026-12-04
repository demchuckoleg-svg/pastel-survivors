/** Placed entities: turrets, totems, prism relays and rally banners. Free functions over AbilityRunner state, called from AbilityRunner.update. */
import { PALETTE } from '../../data/palette';
import { pointToSegmentDistSq } from '../math';
import type { ActivePrismRelay } from '../types';
import type { AbilityRunner, CombatContext } from '../abilityRunner';

export function updateTurrets(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  for (let i = r.turrets.length - 1; i >= 0; i--) {
    const t = r.turrets[i];
    r.currentSourceId = t.sourceId;
    t.age += dt;
    if (t.age >= t.maxLife) {
      ctx.spawnParticles(t.x, t.y, t.color, 8, { speedMin: 35, speedMax: 95 });
      r.turrets.splice(i, 1);
      continue;
    }

    const target = ctx.spatialHash.findNearest(t.x, t.y, t.range, (e) => e.alive);
    if (target) {
      t.angle = Math.atan2(target.y - t.y, target.x - t.x);
    }

    t.fireTimer -= dt;
    if (t.fireTimer <= 0 && target) {
      t.fireTimer = t.fireInterval;
      const barrels = t.isArtillery ? 2 : 1;
      const perpX = -Math.sin(t.angle);
      const perpY = Math.cos(t.angle);

      for (let b = 0; b < barrels; b++) {
        const offset = barrels === 1 ? 0 : (b === 0 ? -5 : 5);
        r.projectiles.push({
          kind: 'linear',
          sourceId: t.sourceId,
          spriteId: t.isArtillery ? 'arrow' : 'bullet',
          color: t.isArtillery ? PALETTE.mint : PALETTE.butter,
          x: t.x + Math.cos(t.angle) * 12 + perpX * offset,
          y: t.y + Math.sin(t.angle) * 12 + perpY * offset,
          vx: Math.cos(t.angle) * t.speed,
          vy: Math.sin(t.angle) * t.speed,
          speed: t.speed,
          radius: 9,
          damage: t.damage,
          knockback: t.knockback,
          pierceLeft: t.pierce,
          age: 0,
          maxLife: 1.2,
          rotation: t.angle,
          spinSpeed: 0,
          scale: 1.6,
          hitIds: new Set(),
        });
      }
    }

    // Artillery Barrage: turret_calls_arrow_rain
    if (t.isArtillery) {
      t.barrageTimer -= dt;
      if (t.barrageTimer <= 0 && target) {
        t.barrageTimer = 1.65;
        for (let w = 0; w < 2; w++) {
          r.strikes.push({
            sourceId: 'artillery_barrage',
            visualKind: 'arrow_rain',
            spriteId: 'arrow',
            x: target.x + (r.rand() - 0.5) * 36,
            y: target.y + (r.rand() - 0.5) * 36,
            radius: 72 * ctx.stats.areaMult,
            color: PALETTE.mintDark,
            damage: t.damage * 1.15,
            knockback: t.knockback * 1.1,
            delay: 0.22 + w * 0.14,
            elapsed: 0,
            impacted: false,
            lingerTime: 0.3,
          });
        }
      }
    }
  }
}

export function updateTotems(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  for (let i = r.totems.length - 1; i >= 0; i--) {
    const t = r.totems[i];
    r.currentSourceId = t.sourceId;
    t.age += dt;
    if (t.age >= t.maxLife) {
      r.totems.splice(i, 1);
      continue;
    }

    // Periodic ally regen & shield pulse
    t.pulseTimer -= dt;
    if (t.pulseTimer <= 0) {
      t.pulseTimer = 2.0;
      ctx.grantTotemRegenInRadius?.(t.x, t.y, t.radius, 2.2);
      if (t.isAegisLantern) {
        const pulseShield = t.shieldAmount ?? Math.max(3, Math.round(t.damage * 0.08));
        ctx.grantShieldInRadius?.(t.x, t.y, t.radius, pulseShield, 3.0);
      }
    }

    // Gentle light bolts at nearest threat so Revive Totem is impactful in Solo too
    t.fireTimer -= dt;
    if (t.fireTimer <= 0) {
      const target = ctx.spatialHash.findNearest(t.x, t.y, t.radius * 1.45, (e) => e.alive);
      if (target) {
        t.fireTimer = t.isAegisLantern ? 0.55 : 0.8;
        const angle = Math.atan2(target.y - t.y, target.x - t.x);
        r.projectiles.push({
          kind: 'homing',
          sourceId: t.sourceId,
          spriteId: 'arcane',
          color: t.isAegisLantern ? PALETTE.butter : PALETTE.mintLight,
          x: t.x,
          y: t.y,
          vx: Math.cos(angle) * t.speed,
          vy: Math.sin(angle) * t.speed,
          speed: t.speed,
          radius: t.isAegisLantern ? 12 : 9,
          damage: t.damage,
          knockback: t.knockback,
          pierceLeft: t.pierce,
          age: 0,
          maxLife: 1.5,
          rotation: angle,
          spinSpeed: 6,
          scale: t.isAegisLantern ? 2.0 : 1.7,
          hitIds: new Set(),
          turnRate: 6.5,
        });
      } else {
        t.fireTimer = 0.25;
      }
    }
  }
}

export function updatePrisms(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  const activePrisms: ActivePrismRelay[] = [];
  for (let i = r.prisms.length - 1; i >= 0; i--) {
    const pr = r.prisms[i];
    r.currentSourceId = pr.sourceId;
    pr.age += dt;
    if (pr.age >= pr.maxLife) {
      r.prisms.splice(i, 1);
      continue;
    }
    if (pr.variant === 'prism') activePrisms.push(pr);

    pr.pulseTimer -= dt;
    if (pr.pulseTimer > 0) continue;
    pr.pulseTimer = pr.pulseInterval;

    if (pr.variant === 'afterimage') {
      // Mochi Phantom Afterimage: mimics a melee shock-punch toward nearest foe or stored angle
      const target = pr.focusBoss
        ? ctx.enemies.find((e) => e.alive && e.isBoss) ??
          ctx.spatialHash.findNearest(pr.x, pr.y, pr.radius * 1.4, (e) => e.alive)
        : ctx.spatialHash.findNearest(pr.x, pr.y, pr.radius * 1.35, (e) => e.alive);
      const angle = target ? Math.atan2(target.y - pr.y, target.x - pr.x) : (pr.mimicAngle ?? 0);
      pr.mimicAngle = angle;
      const punchX = pr.x + Math.cos(angle) * (pr.radius * 0.45);
      const punchY = pr.y + Math.sin(angle) * (pr.radius * 0.45);
      const nearby = ctx.spatialHash.queryRadius(punchX, punchY, pr.radius * 0.72, r.queryBuf);
      for (let k = 0; k < nearby.length; k++) {
        const e = nearby[k];
        if (!e.alive) continue;
        ctx.damageEnemy(e, pr.damage, {
          knockback: pr.knockback,
          sourceX: pr.x,
          sourceY: pr.y,
          color: pr.color,
          bonusCritChance: pr.mimicCritBonus,
        });
      }
      ctx.spawnRingParticle(punchX, punchY, pr.color, pr.radius * 0.65, 0.2);
      continue;
    }

    // Mage Sugar-Glass Prism: focus Boss OR link to nearest other prism / enemy with slicing laser
    let targetX = pr.x;
    let targetY = pr.y;
    let fired = false;

    if (pr.focusBoss) {
      const boss =
        ctx.enemies.find((e) => e.alive && e.isBoss) ??
        ctx.spatialHash.findNearest(pr.x, pr.y, 440, (e) => e.alive);
      if (boss) {
        targetX = boss.x;
        targetY = boss.y;
        fired = true;
      }
    } else {
      // Link to another active prism within 380 px, else zap nearest enemy
      let bestPeer: ActivePrismRelay | null = null;
      let bestDistSq = 380 * 380;
      for (let j = 0; j < r.prisms.length; j++) {
        const other = r.prisms[j];
        if (other === pr || other.variant !== 'prism') continue;
        const dSq = (other.x - pr.x) ** 2 + (other.y - pr.y) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestPeer = other;
        }
      }
      if (bestPeer) {
        targetX = bestPeer.x;
        targetY = bestPeer.y;
        fired = true;
      } else {
        const near = ctx.spatialHash.findNearest(pr.x, pr.y, 340, (e) => e.alive);
        if (near) {
          targetX = near.x;
          targetY = near.y;
          fired = true;
        }
      }
    }

    if (fired) {
      const midX = (pr.x + targetX) * 0.5;
      const midY = (pr.y + targetY) * 0.5;
      const halfLen = Math.hypot(targetX - pr.x, targetY - pr.y) * 0.5 + 24;
      const nearby = ctx.spatialHash.queryRadius(midX, midY, halfLen, r.queryBuf);
      for (let k = 0; k < nearby.length; k++) {
        const e = nearby[k];
        if (!e.alive) continue;
        const dSq = pointToSegmentDistSq(e.x, e.y, pr.x, pr.y, targetX, targetY);
        const hitR = e.radius + 16;
        if (dSq <= hitR * hitR) {
          ctx.damageEnemy(e, pr.damage, {
            knockback: pr.knockback * 0.5,
            sourceX: pr.x,
            sourceY: pr.y,
            color: pr.color,
            bonusCritChance: pr.focusBoss ? 0.25 : 0.08,
          });
        }
      }
      r.chainArcs.push({
        sourceId: pr.sourceId,
        points: [
          { x: pr.x, y: pr.y },
          { x: targetX, y: targetY },
        ],
        color: pr.color,
        age: 0,
        maxLife: 0.22,
        lineWidth: pr.focusBoss ? 4.4 : 3.2,
      });
    }
  }
  void activePrisms;
}

export function updateBanners(r: AbilityRunner, dt: number, ctx: CombatContext): void {
  const p = ctx.player;
  for (let i = r.banners.length - 1; i >= 0; i--) {
    const b = r.banners[i];
    r.currentSourceId = b.sourceId;
    b.age += dt;
    b.orbitAngle += dt * 3.8;
    if (b.age >= b.maxLife) {
      r.banners.splice(i, 1);
      continue;
    }

    if (b.variant === 'honeybee_escort') {
      const pos =
        (b.escortTargetPlayerId ? ctx.getAllyPosition?.(b.escortTargetPlayerId) : null) ?? {
          x: p.x,
          y: p.y,
        };
      b.x = pos.x;
      b.y = pos.y;
    } else if (b.variant === 'leech_bats') {
      b.x = p.x;
      b.y = p.y;
    }

    b.pulseTimer -= dt;
    if (b.pulseTimer > 0) continue;
    b.pulseTimer = b.pulseInterval;

    if (b.variant === 'banner') {
      if (b.tauntPulse) {
        ctx.tauntNearbyEnemies?.(b.x, b.y, b.radius * 1.45, 2.2);
        ctx.spawnRingParticle(b.x, b.y, b.color, b.radius, 0.3);
      }
      if (b.shieldAmount) {
        ctx.grantShieldInRadius?.(b.x, b.y, b.radius, b.shieldAmount, 3.0);
      }
      const nearby = ctx.spatialHash.queryRadius(b.x, b.y, b.radius, r.queryBuf);
      for (let k = 0; k < nearby.length; k++) {
        const e = nearby[k];
        if (!e.alive) continue;
        ctx.damageEnemy(e, b.damage, {
          knockback: b.knockback,
          sourceX: b.x,
          sourceY: b.y,
          color: b.color,
        });
      }
    } else if (b.variant === 'honeybee_escort') {
      if (b.shieldAmount) {
        ctx.grantShieldInRadius?.(b.x, b.y, b.radius + 25, b.shieldAmount, 2.5);
      }
      if (b.attackSpeedBoost) {
        ctx.grantHasteInRadius?.(b.x, b.y, b.radius + 35, 1.8);
      }
      const nearby = ctx.spatialHash.queryRadius(b.x, b.y, b.radius + 20, r.queryBuf);
      for (let k = 0; k < nearby.length; k++) {
        const e = nearby[k];
        if (!e.alive) continue;
        ctx.damageEnemy(e, b.damage, {
          knockback: b.knockback,
          sourceX: b.x,
          sourceY: b.y,
          color: b.color,
        });
      }
    } else if (b.variant === 'leech_bats') {
      const nearby = ctx.spatialHash.queryRadius(b.x, b.y, b.radius, r.queryBuf);
      let hits = 0;
      for (let k = 0; k < nearby.length && hits < b.count; k++) {
        const e = nearby[k];
        if (!e.alive) continue;
        hits++;
        ctx.damageEnemy(e, b.damage, {
          knockback: b.knockback,
          sourceX: b.x,
          sourceY: b.y,
          color: b.color,
        });
        ctx.spawnVampOrb?.(e.x, e.y, Math.max(1, Math.round(p.maxHp * 0.008)));
      }
    }
  }
}
