/** Knight: what each fusion does when it fires. Branch A/B tweaks are stamped afterwards by AbilityRunner.executeSynergy. */
import { bigAoeAreaMult } from '../../data/abilities';
import { PALETTE } from '../../data/palette';
import type { SynergyId } from '../../data/types';
import { type FusionCastFn } from '../../sim/castTypes';

export const KNIGHT_FUSION_CASTS = {
  whirlwind_tempest: (r, { stats, ctx, baseAngle, damage, area, kb, count }) => {
    // 6 giant orbiting porcelain greatswords + 360_cleave_pulse + perpetual_orbit
    const orbitRadius = Math.max(82, area * 0.88);
    const existing = r.orbits.find((o) => o.sourceId === 'whirlwind_tempest');
    const startAngle = existing ? existing.baseAngle : baseAngle;
    r.orbits = r.orbits.filter((o) => o.sourceId !== 'whirlwind_tempest');
    r.orbits.push({
      sourceId: 'whirlwind_tempest',
      visualKind: 'greatsword',
      color: PALETTE.peach,
      count,
      orbitRadius,
      itemRadius: Math.max(24, area * 0.28),
      angularSpeed: stats.speed / Math.max(36, orbitRadius),
      baseAngle: startAngle,
      damage,
      knockback: kb,
      age: 0,
      maxLife: Math.max(stats.duration, stats.cooldown * ctx.stats.cooldownMult + 0.35),
      hitCooldowns: existing ? existing.hitCooldowns : new Map(),
      cleavePulseTimer: 0.05,
    });
  },

  bastion_quake: (r, { stats, ctx, damage, kb }) => {
    // Double-ringed porcelain bastion quake: double_shockwave_ring, massive_knockback, micro_stun, 2.5s aggro peel
    const area = stats.area * bigAoeAreaMult(ctx.stats.areaMult);
    const rings = Math.max(2, stats.count);
    const tauntRadius = Math.max(area * 1.25, 220);
    for (let i = 0; i < rings; i++) {
      const delay = i * 0.22;
      const spawnRing = (): void => {
        r.novas.push({
          sourceId: 'bastion_quake',
          x: ctx.player.x,
          y: ctx.player.y,
          maxRadius: area * (i === 0 ? 0.88 : 1.08),
          currentRadius: 16,
          color: PALETTE.babyBlue,
          ringColor: PALETTE.cream,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          hitIds: new Set(),
          stunDuration: 0.55,
          tauntDuration: 2.5,
          followPlayer: true,
          killsThisCast: 0,
          lifestealAwarded: false,
        });
        ctx.tauntNearbyEnemies?.(ctx.player.x, ctx.player.y, tauntRadius, 2.5);
        ctx.addScreenShake(5.0, 0.2);
        ctx.spawnParticles(ctx.player.x, ctx.player.y, PALETTE.babyBlueLight, 18, {
          speedMin: 90,
          speedMax: 230,
        });
      };
      if (delay === 0) {
        spawnRing();
      } else {
        r.delayedCasts.push({ timer: delay, action: spawnRing });
      }
    }
  },

  reapers_pendulum: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    // Heavy spiraling boomerang flail-axes: spiral_boomerang, bleed_bonus_crit, infinite_pierce
    for (let i = 0; i < count; i++) {
      const angle = baseAngle + (i * Math.PI * 2) / count;
      r.projectiles.push({
        kind: 'spiral_boomerang',
        sourceId: 'reapers_pendulum',
        spriteId: 'axe',
        color: PALETTE.coralDark,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(22, area * 0.72),
        damage,
        knockback: kb,
        pierceLeft: Math.max(3, pierce),
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 18,
        scale: 2.6,
        hitIds: new Set(),
        hitCooldowns: new Map(),
        tetherToPlayer: true,
        bonusCritChance: 0.2,
        burnDps: damage * 0.2,
        burnDuration: 2.0,
        burnColor: PALETTE.coralDark,
        spiralDir: i % 2 === 0 ? 1 : -1,
      });
    }
  },

  divine_judgment: (r, { stats, ctx, baseAngle, p, damage, kb, count }) => {
    // Towering holy hammers + seismic_aftershock + holy_crater + minor_lifesteal
    const area = stats.area * bigAoeAreaMult(ctx.stats.areaMult);
    const targets = r.pickTargetEnemies(ctx, count, 450);
    for (let i = 0; i < count; i++) {
      const t = targets[i];
      const hx = t
        ? t.x + (r.rand() - 0.5) * 28
        : p.x + Math.cos(baseAngle + i * 1.25) * 145;
      const hy = t
        ? t.y + (r.rand() - 0.5) * 28
        : p.y + Math.sin(baseAngle + i * 1.25) * 145;
      r.strikes.push({
        sourceId: 'divine_judgment',
        visualKind: 'divine_hammer',
        spriteId: 'hammer',
        x: hx,
        y: hy,
        radius: area,
        color: PALETTE.butter,
        damage,
        knockback: kb,
        delay: 0.36 + i * 0.1,
        elapsed: 0,
        impacted: false,
        lingerTime: stats.duration,
        seismicAftershock: true,
        lifestealOnMultiKill: true,
        screenShake: 5.5,
      });
    }
  },

  valkyrie_blitz: (r, { stats, ctx, baseAngle, p, damage, area, kb, count, pierce }) => {
    // 4 high-speed valkyrie spear phantoms: multi_phantom_dash, piercing_trail, high_speed_blitz
    const targets = r.pickTargetEnemies(ctx, count, 460);
    for (let i = 0; i < count; i++) {
      const t = targets[i];
      const angle = t
        ? Math.atan2(t.y - p.y, t.x - p.x) + (i - (count - 1) / 2) * 0.08
        : baseAngle + (i - (count - 1) / 2) * 0.35;
      r.projectiles.push({
        kind: 'dash',
        sourceId: 'valkyrie_blitz',
        spriteId: 'spear',
        color: PALETTE.rose,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(24, area * 0.72),
        damage,
        knockback: kb,
        pierceLeft: Math.max(3, pierce),
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 2.5,
        hitIds: new Set(),
        leaveTrail: true,
        trailTimer: 0,
        dashChainCount: 2,
      });
    }
  },

  biscuit_battalion: (r, { stats, ctx, baseAngle, p, damage, area, kb, branch }) => {
    // Royal Aegis Banner (rally_banner): Branch A taunt shockwave standard; Branch B wide projectile-deleting Aegis dome
    const isTeamFork = branch.branch === 'B';
    r.banners = r.banners.filter((b) => b.variant !== 'banner');
    const bx = p.x + Math.cos(baseAngle) * 28;
    const by = p.y + Math.sin(baseAngle) * 28;
    r.banners.push({
      sourceId: branch.id,
      variant: 'banner',
      x: bx,
      y: by,
      radius: isTeamFork ? Math.max(175, area * 2.4) : Math.max(140, area * 2.0),
      color: branch.color,
      damage: damage * 1.15,
      knockback: kb * 1.35,
      age: 0,
      maxLife: Math.max(9.0, stats.duration || 10.0),
      pulseTimer: 0.2,
      pulseInterval: isTeamFork ? 1.2 : 0.85,
      interceptProjectiles: true,
      interceptsLeft: isTeamFork ? 18 : 12,
      drBonus: isTeamFork ? 0.22 : 0.16,
      tauntPulse: !isTeamFork,
      shieldAmount: isTeamFork ? Math.max(10, Math.round(p.maxHp * 0.1)) : undefined,
      orbitAngle: 0,
      count: 1,
    });
    ctx.spawnRingParticle(bx, by, branch.color, 95, 0.36);
  },

  tiramisu_fortress: (r, { ctx, baseAngle, p, damage, area, kb, branch }) => {
    // Tiramisu Fortress (tripwire_trap barricade): Branch A twin spiked barricades; Branch B reflective mirror bulwark
    const isBossFork = branch.branch === 'B';
    const walls = isBossFork ? 1 : 2;
    const halfSpan = Math.max(72, area * 0.9);
    r.tripwires = r.tripwires.filter((t) => t.sourceId !== branch.id && t.sourceId !== 'tiramisu_fortress');
    for (let i = 0; i < walls; i++) {
      const a = baseAngle + (i === 0 ? 0 : Math.PI);
      const perp = a + Math.PI / 2;
      const cx = p.x + Math.cos(a) * 76;
      const cy = p.y + Math.sin(a) * 76;
      r.tripwires.push({
        sourceId: branch.id,
        variant: 'barricade',
        x1: cx - Math.cos(perp) * halfSpan,
        y1: cy - Math.sin(perp) * halfSpan,
        x2: cx + Math.cos(perp) * halfSpan,
        y2: cy + Math.sin(perp) * halfSpan,
        radius: 26,
        color: branch.color,
        damage: isBossFork ? damage * 1.65 : damage * 1.25,
        knockback: Math.max(260, kb * 1.8),
        age: 0,
        maxLife: 6.2,
        triggered: false,
        reflectDamage: isBossFork,
        hitCooldowns: new Map(),
      });
      ctx.spawnRingParticle(cx, cy, branch.color, 52, 0.3);
    }
  },

  royal_glaze_barrage: (r, { ctx, baseAngle, p, damage, kb, branch }) => {
    // Royal Siege Boulder (rolling_boulder): Branch A 3 lane-clearing boulders; Branch B colossal armor-cracking siege boulder
    const isBossFork = branch.branch === 'B';
    const bouldersToRoll = isBossFork ? 1 : 3;
    for (let i = 0; i < bouldersToRoll; i++) {
      const offset = bouldersToRoll > 1 ? (i - (bouldersToRoll - 1) * 0.5) * 0.36 : 0;
      const angle = baseAngle + offset;
      const speed = isBossFork ? 250 : 300;
      r.boulders.push({
        sourceId: branch.id,
        variant: 'boulder',
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        speed,
        radius: isBossFork ? 44 : 26,
        maxRadius: isBossFork ? 66 : 48,
        color: branch.color,
        // Swarm fork trimmed (×1.25 -> ×0.85, growth +10% -> +4% per flattened foe): growth compounded
        // to ×2.6 per boulder and the fork did 85-91% of Knight's damage in the sim.
        damage: isBossFork ? damage * 2.1 : damage * 0.85,
        knockback: Math.max(250, kb * 1.8),
        age: 0,
        maxLife: 3.1,
        rotation: angle,
        bouncesLeft: 0,
        bounceDamageBonus: isBossFork ? 0.1 : 0.04,
        splitCount: 0,
        armorShredBonus: isBossFork ? 0.3 : 0.15,
        stunDuration: isBossFork ? 1.1 : 0.45,
        hitCooldowns: new Map(),
      });
    }
    ctx.addScreenShake(3.2, 0.16);
  },
} satisfies Partial<Record<SynergyId, FusionCastFn>>;
