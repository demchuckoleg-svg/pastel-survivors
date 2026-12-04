/** Alchemist: what each fusion does when it fires. Branch A/B tweaks are stamped afterwards by AbilityRunner.executeSynergy. */
import { PALETTE } from '../../data/palette';
import type { SynergyId } from '../../data/types';
import { type FusionCastFn } from '../../sim/castTypes';

export const ALCHEMIST_FUSION_CASTS = {
  sanctuary_choir: (r, { stats, ctx, baseAngle, p, damage, area, kb, count }) => {
    const auraBoost = ctx.stats.hasAuraRadiusBoost ? 1.25 : 1;
    const zoneRadius = area * auraBoost;
    for (let i = 0; i < count; i++) {
      const offsetAngle = baseAngle + (i * Math.PI * 2) / Math.max(1, count);
      const dist = i === 0 ? 12 : 68;
      const zx = p.x + Math.cos(offsetAngle) * dist;
      const zy = p.y + Math.sin(offsetAngle) * dist;
      r.zones.push({
        sourceId: 'sanctuary_choir',
        visualKind: 'sanctuary_choir',
        x: zx,
        y: zy,
        radius: zoneRadius,
        color: PALETTE.mint,
        ringColor: PALETTE.butter,
        damage,
        knockback: kb,
        age: 0,
        maxLife: stats.duration,
        tickTimer: 0.1,
        tickInterval: 0.8,
        // Heals scale off recipe damage, not the Cake-Stack-inflated cast damage (AGENTS.md invariant).
        healPerTick: Math.max(2, Math.round(2 + (stats.recipeDamage ?? stats.damage) * 0.05)),
        grantHasteSec: 2.2,
      });
      ctx.spawnRingParticle(zx, zy, PALETTE.butter, zoneRadius, 0.4);
    }
  },

  caustic_singularity: (r, { stats, ctx, baseAngle, p, damage, area, count }) => {
    const targets = r.pickTargetEnemies(ctx, count, 400);
    for (let i = 0; i < count; i++) {
      const t = targets[i];
      const tx = t
        ? t.x
        : p.x + Math.cos(baseAngle + (i - (count - 1) / 2) * 0.5) * 145;
      const ty = t
        ? t.y
        : p.y + Math.sin(baseAngle + (i - (count - 1) / 2) * 0.5) * 145;
      r.zones.push({
        sourceId: 'caustic_singularity',
        visualKind: 'caustic_singularity',
        x: tx,
        y: ty,
        radius: area,
        color: PALETTE.butterDark,
        ringColor: PALETTE.lavender,
        damage,
        knockback: 0,
        age: 0,
        maxLife: stats.duration,
        tickTimer: 0.04,
        tickInterval: 0.38,
        armorShredBonus: 0.45,
        armorShredDuration: 4.5,
        pullStrength: 155,
        burnDps: Math.max(14, damage * 0.5),
        burnDuration: 3.0,
      });
      ctx.spawnRingParticle(tx, ty, PALETTE.butterDark, area, 0.38);
      ctx.spawnParticles(tx, ty, PALETTE.butter, 12, { speedMin: 45, speedMax: 140 });
    }
  },

  aegis_lantern: (r, { stats, ctx, baseAngle, p, damage, area, kb, count, pierce, branch }) => {
    const auraBoost = ctx.stats.hasAuraRadiusBoost ? 1.25 : 1;
    const maxLanterns = Math.min(3, count);
    const existing = r.totems.filter((t) => t.sourceId === 'aegis_lantern');
    while (existing.length >= maxLanterns) {
      const oldest = existing.shift();
      if (oldest) {
        const idx = r.totems.indexOf(oldest);
        if (idx >= 0) r.totems.splice(idx, 1);
      }
    }
    const tx = p.x + Math.cos(baseAngle) * 38;
    const ty = p.y + Math.sin(baseAngle) * 38;
    const lanternRadius = area * auraBoost;
    const recipeDmg = stats.recipeDamage ?? stats.damage;
    r.totems.push({
      sourceId: 'aegis_lantern',
      x: tx,
      y: ty,
      radius: lanternRadius,
      damage,
      speed: stats.speed,
      pierce,
      knockback: kb,
      color: PALETTE.butter,
      age: 0,
      maxLife: stats.duration,
      pulseTimer: 0.08,
      fireTimer: 0.25,
      isAegisLantern: true,
      shieldAmount: Math.max(3, Math.round(recipeDmg * 0.08)),
      visualBranch: branch.branch,
      reviveBoostMult: 2.5,
      soloReviveRate: 0.75,
    });
    ctx.grantShieldInRadius?.(tx, ty, lanternRadius, Math.max(18, Math.round(recipeDmg * 0.4)), 6.0);
    ctx.spawnRingParticle(tx, ty, PALETTE.butter, lanternRadius * 0.7, 0.42);
  },

  plague_glacier: (r, { stats, ctx, p, damage, area, kb }) => {
    r.novas.push({
      sourceId: 'plague_glacier',
      x: p.x,
      y: p.y,
      maxRadius: area,
      currentRadius: 14,
      color: PALETTE.babyBlue,
      ringColor: PALETTE.mint,
      damage,
      knockback: kb,
      age: 0,
      maxLife: stats.duration,
      hitIds: new Set(),
      chillDuration: 3.6,
      chillFactor: 0.35,
      freezeDuration: 1.4,
      burnDps: Math.max(18, damage * 0.55),
      burnDuration: 4.0,
      burnColor: PALETTE.sage,
      shatterBonus: true,
      followPlayer: true,
      killsThisCast: 0,
      lifestealAwarded: false,
    });
    ctx.spawnParticles(p.x, p.y, PALETTE.babyBlueLight, 18, { speedMin: 70, speedMax: 195 });
  },

  celestial_panacea: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(0.75, (count - 1) * 0.16) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'ricochet',
        sourceId: 'celestial_panacea',
        spriteId: 'vial',
        color: PALETTE.coral,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(13, area * 0.55),
        damage,
        knockback: kb,
        pierceLeft: Math.max(2, pierce),
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 12,
        scale: 2.15,
        hitIds: new Set(),
        grantStarlightBuffOnHit: true,
        bonusCritChance: 0.12,
      });
    }
  },

  kaleidoscope_sugar_beam: (r, { ctx, p, damage, area, kb, count, branch }) => {
    // Kaleidoscope Catalyst (detonation_mark): Branch A chain-detonates slowed packs; Branch B melts Bosses with debuff bursts
    const isBossFork = branch.branch === 'B';
    const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 440, r.queryBuf).filter((e) => e.alive);
    const targets = isBossFork
      ? candidates.sort((a, b) => (b.isBoss ? 1e9 : b.hp) - (a.isBoss ? 1e9 : a.hp)).slice(0, 2)
      : r.pickTargetEnemies(ctx, Math.max(5, count + 2), 420);
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      r.marks.push({
        sourceId: branch.id,
        variant: 'catalyst',
        enemyId: t.id,
        x: t.x,
        y: t.y,
        radius: Math.max(82, area * 2.2),
        color: branch.color,
        damage: isBossFork ? damage * 1.9 : damage * 1.25,
        knockback: kb,
        age: 0,
        fuseDuration: isBossFork ? 0.9 : 1.1,
        detonated: false,
        lingerAge: 0,
        bonusCritChance: isBossFork ? 0.25 : 0.1,
        bossDamageMult: isBossFork ? 1.4 : 1.0,
        consumeDebuffs: true,
        chainOnPop: !isBossFork,
      });
      ctx.spawnRingParticle(t.x, t.y, branch.color, 34, 0.28);
    }
    ctx.addScreenShake(2.6, 0.12);
  },

  soda_fountain_coil: (r, { stats, ctx, p, damage, count, branch }) => {
    // Alchemical Syphon Coil (tether_link): Branch A 3-enemy squad-regen syphon; Branch B Boss +20% vuln conduit
    const isBossFork = branch.branch === 'B';
    const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 440, r.queryBuf).filter((e) => e.alive);
    const sorted = candidates.sort(
      (a, b) => (b.isBoss ? 1e9 : b.isElite ? 1e6 : b.hp) - (a.isBoss ? 1e9 : a.isElite ? 1e6 : a.hp)
    );
    const links = isBossFork ? 1 : Math.min(3, Math.max(2, count));
    for (let i = 0; i < links && i < sorted.length; i++) {
      const t = sorted[i];
      r.tethers.push({
        sourceId: branch.id,
        variant: 'alch_syphon',
        fromPlayer: true,
        toEnemyId: t.id,
        x1: p.x,
        y1: p.y,
        x2: t.x,
        y2: t.y,
        color: branch.color,
        damagePerTick: isBossFork ? damage * 1.35 : damage * 0.9,
        tickTimer: 0.1,
        tickInterval: 0.4,
        age: 0,
        maxLife: 4.5,
        healPerTick: Math.max(4, Math.round((stats.recipeDamage ?? stats.damage) * 0.28)),
        armorShredBonus: isBossFork ? 0.22 : undefined,
      });
    }
  },

  royal_jelly_swarm: (r, { stats, ctx, p, damage, kb, branch }) => {
    // Royal Jelly Escort (rally_banner ally-escort): Branch A squad honeybee guard; Branch B haste nectar escort (+20% haste)
    const isTeamFork = branch.branch === 'B';
    const escortTarget = ctx.getLowestHpAlly?.() ?? { id: p.id, x: p.x, y: p.y };
    r.banners = r.banners.filter((b) => b.variant !== 'honeybee_escort');
    r.banners.push({
      sourceId: branch.id,
      variant: 'honeybee_escort',
      x: escortTarget.x,
      y: escortTarget.y,
      radius: isTeamFork ? 120 : 100,
      color: branch.color,
      damage: damage * 1.15,
      knockback: kb * 1.2,
      age: 0,
      maxLife: 6.5,
      pulseTimer: 0.15,
      pulseInterval: 0.65,
      interceptProjectiles: false,
      drBonus: isTeamFork ? 0.14 : 0.1,
      shieldAmount: Math.max(10, Math.round((stats.recipeDamage ?? stats.damage) * 0.5)),
      escortTargetPlayerId: escortTarget.id,
      attackSpeedBoost: isTeamFork,
      orbitAngle: 0,
      count: isTeamFork ? 5 : 6,
    });
    ctx.healAlliesInRadius?.(escortTarget.x, escortTarget.y, 180, isTeamFork ? 8 : 5);
    ctx.spawnRingParticle(escortTarget.x, escortTarget.y, branch.color, 64, 0.32);
  },
} satisfies Partial<Record<SynergyId, FusionCastFn>>;
