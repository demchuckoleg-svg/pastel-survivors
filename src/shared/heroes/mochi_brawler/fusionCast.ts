/** Mochi Brawler: what each fusion does when it fires. Branch A/B tweaks are stamped afterwards by AbilityRunner.executeSynergy. */
import { bigAoeAreaMult } from '../../data/abilities';
import type { SynergyId } from '../../data/types';
import { type FusionCastFn } from '../../sim/castTypes';

export const MOCHI_BRAWLER_FUSION_CASTS = {
  mochi_haymaker: (r, { stats, ctx, damage, kb, count, branch }) => {
    const area = stats.area * bigAoeAreaMult(ctx.stats.areaMult);
    const isBossFork = branch.branch === 'B';
    const swings = Math.min(5, count);
    const pullRadius = Math.max(area * 1.45, 165);
    for (let i = 0; i < swings; i++) {
      const delay = i * (isBossFork ? 0.12 : 0.08);
      const sideSign = i % 2 === 0 ? 1 : -1;
      const spawnHaymaker = (): void => {
        const aimNow = r.getAimAngle(ctx);
        const nearby = ctx.spatialHash.queryRadius(
          ctx.player.x,
          ctx.player.y,
          pullRadius,
          r.queryBuf
        );
        for (let k = 0; k < nearby.length; k++) {
          const enemy = nearby[k];
          if (!enemy.alive || enemy.isBoss) continue;
          const dx = ctx.player.x - enemy.x;
          const dy = ctx.player.y - enemy.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 34) {
            const pullDist = Math.min(34, dist - 28) * (1 - enemy.knockbackResist * 0.55);
            enemy.x += (dx / dist) * pullDist;
            enemy.y += (dy / dist) * pullDist;
          }
        }
        r.meleeArcs.push({
          sourceId: branch.id,
          visualKind: isBossFork ? 'uppercut' : 'knuckle',
          angle: isBossFork ? aimNow : aimNow + sideSign * (i >= 2 ? Math.PI : 0.14),
          arcSpread: isBossFork ? 1.45 : 1.6,
          radius: area * 1.08,
          forwardOffset: 24,
          color: branch.color,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          hitIds: new Set(),
          maxTargets: 4 + Math.min(2, ctx.stats.pierceBonus),
          healOnHit: isBossFork ? 3 : 2,
          healOnKill: isBossFork ? 4 : 2,
          bonusCritChance: isBossFork ? 0.25 : 0.1,
          armorShredDuration: isBossFork ? 3.5 : undefined,
          armorShredBonus: isBossFork ? 0.25 : undefined,
        });
        ctx.spawnRingParticle(ctx.player.x, ctx.player.y, branch.color, area * 0.78, 0.22);
      };
      if (delay === 0) spawnHaymaker();
      else r.delayedCasts.push({ timer: delay, action: spawnHaymaker });
    }
    ctx.addScreenShake(3.0, 0.14);
  },

  crimson_meteor_drop: (r, { ctx, baseAngle, p, damage, area, kb, branch }) => {
    const isBossFork = branch.branch === 'B';
    const balls = isBossFork ? 1 : 3;
    for (let i = 0; i < balls; i++) {
      const offset = balls > 1 ? (i - (balls - 1) * 0.5) * 0.42 : 0;
      const angle = baseAngle + offset;
      const speed = isBossFork ? 390 : 350;
      r.boulders.push({
        sourceId: branch.id,
        variant: 'wrecking_ball',
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        speed,
        radius: isBossFork ? Math.max(36, area * 0.4) : Math.max(24, area * 0.28),
        maxRadius: isBossFork ? Math.max(52, area * 0.56) : Math.max(34, area * 0.38),
        color: branch.color,
        // Swarm fork trimmed (0.9 -> 0.5): its 3 rebounding balls were 45-67% of Mochi's 40m damage.
        damage: isBossFork ? damage * 1.45 : damage * 0.5,
        knockback: kb * 1.35,
        age: 0,
        maxLife: 2.3,
        rotation: angle,
        bouncesLeft: isBossFork ? 2 : 3,
        bounceDamageBonus: 0.25,
        splitCount: 0,
        returnToPlayer: true,
        returning: false,
        stunDuration: isBossFork ? 1.0 : 0.5,
        vampHeal: isBossFork ? Math.max(2, Math.round(p.maxHp * 0.015)) : 1,
        armorShredBonus: isBossFork ? 0.25 : undefined,
        hitCooldowns: new Map(),
      });
    }
    ctx.addScreenShake(3.2, 0.14);
  },

  glazed_cyclone: (r, { ctx, stats, damage, area, kb, count, branch }) => {
    // Tight, overlapping ring: the old ring sat at ~115 px with 20 px fists, so anything that reached
    // the Brawler stood in a hole the fists never touched. Now the fists hug the body (orbit grows with
    // √Area like Jam Knuckle Orbit) and grow with Area, so neighbouring fists overlap into one band.
    const isSwarm = branch.branch === 'A';
    const orbitRadius = (isSwarm ? 58 : 54) * Math.sqrt(ctx.stats.areaMult);
    const itemRadius = Math.max(22, area * (isSwarm ? 0.28 : 0.26));
    r.orbits = r.orbits.filter((o) => o.sourceId !== branch.id && o.sourceId !== 'glazed_cyclone');
    r.orbits.push({
      sourceId: branch.id,
      visualKind: 'fist',
      color: branch.color,
      count,
      orbitRadius,
      itemRadius,
      angularSpeed: stats.speed / Math.max(36, orbitRadius),
      baseAngle: r.rand() * Math.PI * 2,
      damage,
      knockback: kb,
      age: 0,
      maxLife: stats.duration,
      hitCooldowns: new Map(),
      gravityDragRadius: isSwarm ? 150 : 90,
      cleavePulseTimer: 0.75,
      // Swarm pulse reaches past the fists; the boss fork's pulse stays inside its ring.
      cleavePulseRadius: (orbitRadius + itemRadius) * (isSwarm ? 1.15 : 0.9),
    });
  },

  azuki_cataclysm: (r, { ctx, stats, p, damage, kb, count, branch }) => {
    const area = stats.area * bigAoeAreaMult(ctx.stats.areaMult);
    const isBossFork = branch.branch === 'B';
    const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 380, r.queryBuf).filter((e) => e.alive);
    const targets = isBossFork
      ? candidates.sort((a, b) => (b.isBoss ? 1e9 : b.hp) - (a.isBoss ? 1e9 : a.hp)).slice(0, 2)
      : r.pickTargetEnemies(ctx, Math.max(4, count + 1), 360);
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      r.marks.push({
        sourceId: branch.id,
        variant: 'pressure_point',
        enemyId: t.id,
        x: t.x,
        y: t.y,
        radius: Math.max(66, area * 1.15),
        color: branch.color,
        // Swarm fork trimmed (1.35 -> 0.9 -> 0.75): chain marks still carried up to 96% of Mochi's
        // damage on some sim seeds.
        damage: isBossFork ? damage * 2.1 : damage * 0.75,
        knockback: kb,
        age: 0,
        fuseDuration: isBossFork ? 0.95 : 1.15,
        detonated: false,
        lingerAge: 0,
        bonusCritChance: isBossFork ? 0.25 : 0.1,
        bossDamageMult: isBossFork ? 1.45 : 1.0,
        spawnVampOrb: true,
        chainOnPop: !isBossFork,
      });
      ctx.spawnRingParticle(t.x, t.y, branch.color, 30, 0.25);
    }
  },

  sticky_ring_brawl: (r, { ctx, p, damage, area, kb, branch }) => {
    const isBossFork = branch.branch === 'B';
    r.counterStances = r.counterStances.filter(
      (c) => c.sourceId !== branch.id && c.sourceId !== 'sticky_ring_brawl'
    );
    r.counterStances.push({
      sourceId: branch.id,
      variant: 'mochi_guard',
      color: branch.color,
      radius: Math.max(125, area * 1.25),
      damage: isBossFork ? damage * 2.8 : damage * 2.0,
      knockback: kb * 1.5,
      age: 0,
      maxLife: 1.65,
      consumed: false,
      stunDuration: isBossFork ? 1.1 : 0.9,
      healOnTrigger: Math.max(3, Math.round(p.maxHp * (isBossFork ? 0.025 : 0.018))),
      pullStrength: isBossFork ? 60 : 180,
      bossTrueDamageMult: isBossFork ? 1.5 : 1.0,
    });
    ctx.spawnRingParticle(p.x, p.y, branch.color, 46, 0.28);
  },

  shortcake_bastion: (r, { stats, p, damage, area, kb, count, branch }) => {
    const isTeamFork = branch.branch === 'B';
    const orbitRadius = Math.max(76, area * 0.85);
    r.orbits = r.orbits.filter(
      (o) => o.sourceId !== branch.id && o.sourceId !== 'shortcake_bastion'
    );
    r.orbits.push({
      sourceId: branch.id,
      visualKind: 'ward',
      spriteId: 'axe',
      color: branch.color,
      count,
      orbitRadius,
      itemRadius: 19,
      angularSpeed: stats.speed / Math.max(36, orbitRadius),
      baseAngle: r.rand() * Math.PI * 2,
      damage,
      knockback: kb,
      age: 0,
      maxLife: stats.duration,
      hitCooldowns: new Map(),
      cleavePulseTimer: isTeamFork ? undefined : 0.85,
      shieldPulseTimer: isTeamFork ? 1.5 : undefined,
      shieldAmount: isTeamFork ? Math.max(8, Math.round(p.maxHp * 0.1)) : undefined,
    });
  },

  citrus_combo_breaker: (r, { baseAngle, p, damage, area, kb, branch }) => {
    // Citrus Phantom Combo (prism_relay echo-clone): Branch A 2 rapid-punching echo clones; Branch B +40% crit Boss finisher
    const isBossFork = branch.branch === 'B';
    const clones = isBossFork ? 1 : 2;
    for (let i = 0; i < clones; i++) {
      const offset = (i - (clones - 1) * 0.5) * 44;
      const cx = p.x - Math.cos(baseAngle) * 14 + Math.cos(baseAngle + Math.PI / 2) * offset;
      const cy = p.y - Math.sin(baseAngle) * 14 + Math.sin(baseAngle + Math.PI / 2) * offset;
      r.prisms.push({
        sourceId: branch.id,
        variant: 'afterimage',
        x: cx,
        y: cy,
        radius: Math.max(96, area * 1.3),
        color: branch.color,
        damage: isBossFork ? damage * 1.85 : damage * 1.35,
        knockback: kb * 1.2,
        age: 0,
        maxLife: 1.45,
        pulseTimer: 0.28,
        pulseInterval: 0.36,
        focusBoss: isBossFork,
        mimicAngle: baseAngle,
        mimicCritBonus: isBossFork ? 0.4 : 0.18,
      });
    }
  },

  tropical_brawl_pit: (r, { ctx, p, damage, branch }) => {
    // Crimson Leech Tether (tether_link): Branch A 3-foe vampiric tethers; Branch B 2x Boss drain + melee amp
    const isBossFork = branch.branch === 'B';
    const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 380, r.queryBuf).filter((e) => e.alive);
    const sorted = candidates.sort(
      (a, b) => (b.isBoss ? 1e9 : b.isElite ? 1e6 : b.hp) - (a.isBoss ? 1e9 : a.isElite ? 1e6 : a.hp)
    );
    const links = isBossFork ? 1 : 3;
    for (let i = 0; i < links && i < sorted.length; i++) {
      const t = sorted[i];
      r.tethers.push({
        sourceId: branch.id,
        variant: 'vamp_drain',
        fromPlayer: true,
        toEnemyId: t.id,
        x1: p.x,
        y1: p.y,
        x2: t.x,
        y2: t.y,
        color: branch.color,
        damagePerTick: isBossFork ? damage * 1.55 : damage * 0.95,
        tickTimer: 0.1,
        tickInterval: isBossFork ? 0.3 : 0.42,
        age: 0,
        maxLife: 4.2,
        armorShredBonus: isBossFork ? 0.25 : undefined,
        spawnVampOrb: true,
      });
    }
  },
} satisfies Partial<Record<SynergyId, FusionCastFn>>;
