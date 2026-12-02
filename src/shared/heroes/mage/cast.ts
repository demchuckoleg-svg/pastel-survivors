/** Mage: what each ability does when it fires (spawns projectiles, zones, orbits...). */
import { bigAoeAreaMult } from '../../data/abilities';
import { PALETTE } from '../../data/palette';
import type { AbilityId } from '../../data/types';
import { PASSIVE_NO_CAST, type AbilityCastFn } from '../../sim/castTypes';
import { STANDARD_RANGED_MAX_RANGE } from '../../sim/abilityConstants';
import { castChainLightning } from '../../sim/entities/beams';

export const MAGE_CASTS = {
  fireball: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(0.45, (count - 1) * 0.14) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'linear',
        sourceId: 'fireball',
        spriteId: 'fireball',
        color: PALETTE.coral,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: 13,
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 2.2,
        hitIds: new Set(),
        explosiveRadius: area,
      });
    }
  },

  wind_blade: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(0.95, (count - 1) * 0.24) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'tornado',
        sourceId: 'wind_blade',
        spriteId: 'arcane',
        color: PALETTE.rose,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(15, area * 0.72),
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 13,
        scale: 2.1,
        hitIds: new Set(),
        hitCooldowns: new Map(),
        pullRadius: Math.min(95, Math.max(68, area * 1.9)),
        pullStrength: 115,
      });
    }
  },

  ice_shard: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(0.65, (count - 1) * 0.13) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'linear',
        sourceId: 'ice_shard',
        spriteId: 'ice',
        color: PALETTE.babyBlue,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(10, area * 0.65),
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 1.9,
        hitIds: new Set(),
        chillDuration: 2.0,
        chillFactor: 0.55,
      });
    }
  },

  frost_nova: (r, { stats, ctx, p, damage, kb }) => {
    r.novas.push({
      sourceId: 'frost_nova',
      x: p.x,
      y: p.y,
      maxRadius: stats.area * bigAoeAreaMult(ctx.stats.areaMult),
      currentRadius: 12,
      color: PALETTE.babyBlueLight,
      ringColor: PALETTE.babyBlue,
      damage,
      knockback: kb,
      age: 0,
      maxLife: stats.duration,
      hitIds: new Set(),
      chillDuration: 3.0,
      chillFactor: 0.42,
      freezeDuration: 0.85,
      stunDuration: 0.55,
      followPlayer: true,
      killsThisCast: 0,
      lifestealAwarded: false,
    });
    ctx.spawnParticles(p.x, p.y, PALETTE.babyBlueLight, 14, {
      speedMin: 60,
      speedMax: 160,
    });
  },

  chain_lightning: (r, { stats, ctx, p, damage, area, kb, count }) => {
    castChainLightning(r, 
      p.x,
      p.y,
      count,
      area,
      damage,
      kb,
      stats.duration,
      PALETTE.butter,
      ctx,
      undefined,
      0.35
    );
  },

  plasma_beam: (r, { stats, ctx, baseAngle, p, damage, area, kb, count }) => {
    const beamCount = Math.min(5, count);
    const beamLength = Math.min(
      STANDARD_RANGED_MAX_RANGE,
      Math.max(760, Math.hypot(ctx.viewportWidth, ctx.viewportHeight) * 0.65)
    );
    for (let i = 0; i < beamCount; i++) {
      let angle = baseAngle;
      if (beamCount === 2) {
        angle = baseAngle + (i === 0 ? -0.18 : 0.18);
      } else if (beamCount > 2) {
        angle = baseAngle + ((i - (beamCount - 1) / 2) * 0.24);
      }
      r.beams.push({
        sourceId: 'plasma_beam',
        x: p.x,
        y: p.y,
        angle,
        length: beamLength,
        width: area,
        color: PALETTE.rose,
        coreColor: PALETTE.white,
        damage,
        knockback: kb,
        age: 0,
        maxLife: stats.duration,
        hitIds: new Set(),
        secondTickAt: stats.duration * 0.55,
        secondTickDone: false,
        afterglowDone: true,
      });
    }
  },

  arcane_orb: (r, { stats, ctx, damage, area, kb, count }) => {
    const orbitRadius = 74 * Math.sqrt(ctx.stats.areaMult);
    r.orbits = r.orbits.filter((o) => o.sourceId !== 'arcane_orb');
    r.orbits.push({
      sourceId: 'arcane_orb',
      visualKind: 'orb',
      spriteId: 'arcane',
      color: PALETTE.lavender,
      count,
      orbitRadius,
      itemRadius: Math.max(14, area * 0.85),
      angularSpeed: stats.speed / Math.max(30, orbitRadius),
      baseAngle: r.rand() * Math.PI * 2,
      damage,
      knockback: kb,
      age: 0,
      maxLife: stats.duration,
      hitCooldowns: new Map(),
    });
  },

  shadow_bolt: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(1.2, (count - 1) * 0.28) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'homing',
        sourceId: 'shadow_bolt',
        spriteId: 'shadow',
        color: PALETTE.lavenderDark,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(11, area * 0.72),
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 4,
        scale: 2.0,
        hitIds: new Set(),
        turnRate: 6.4,
        retargetOnPierce: true,
      });
    }
  },

  earth_spike: (r, { stats, ctx, baseAngle, p, damage, area, kb, count }) => {
    const targets = r.pickTargetEnemies(ctx, count, 380);
    for (let i = 0; i < count; i++) {
      const t = targets[i];
      const tx = t
        ? t.x + (r.rand() - 0.5) * 16
        : p.x + Math.cos(baseAngle + i * 0.9) * (95 + i * 28);
      const ty = t
        ? t.y + (r.rand() - 0.5) * 16
        : p.y + Math.sin(baseAngle + i * 0.9) * (95 + i * 28);
      r.strikes.push({
        sourceId: 'earth_spike',
        visualKind: 'earth_spike',
        x: tx,
        y: ty,
        radius: area,
        color: PALETTE.sage,
        damage,
        knockback: kb,
        delay: 0.14 + i * 0.06,
        elapsed: 0,
        impacted: false,
        lingerTime: stats.duration,
        screenShake: 2.0,
      });
    }
  },

  meteor_rain: (r, { stats, ctx, p, damage, kb, count }) => {
    const targets = r.pickTargetEnemies(ctx, count, 430);
    for (let i = 0; i < count; i++) {
      const t = targets[i];
      const tx = t
        ? t.x + (r.rand() - 0.5) * 32
        : p.x + (r.rand() - 0.5) * 340;
      const ty = t
        ? t.y + (r.rand() - 0.5) * 32
        : p.y + (r.rand() - 0.5) * 260;
      r.strikes.push({
        sourceId: 'meteor_rain',
        visualKind: 'meteor',
        spriteId: 'fireball',
        x: tx,
        y: ty,
        radius: stats.area * bigAoeAreaMult(ctx.stats.areaMult),
        color: PALETTE.peachDark,
        damage,
        knockback: kb,
        delay: 0.42 + i * 0.12,
        elapsed: 0,
        impacted: false,
        lingerTime: stats.duration,
        screenShake: 3.4,
        areaScale: bigAoeAreaMult(ctx.stats.areaMult),
      });
    }
  },

  boba_volley: (r, { ctx, baseAngle, p, damage, area, kb, count }) => {
    // Mirage Macaron (tripwire_trap decoy): spawns taunting pastel decoy macaron that shatters into boba nova
    const decoys = Math.min(2, Math.max(1, Math.ceil(count / 2)));
    for (let i = 0; i < decoys; i++) {
      const a = baseAngle + (i - (decoys - 1) * 0.5) * 0.7;
      const dx = p.x + Math.cos(a) * 95;
      const dy = p.y + Math.sin(a) * 95;
      const tauntRadius = Math.max(180, area * 3.5);
      r.tripwires.push({
        sourceId: 'boba_volley',
        variant: 'decoy',
        x1: dx,
        y1: dy,
        x2: dx,
        y2: dy,
        radius: Math.max(66, area * 1.65),
        color: PALETTE.lavenderDark,
        damage: damage * 1.6,
        knockback: kb * 1.2,
        age: 0,
        maxLife: 2.5,
        triggered: false,
        tauntPulseTimer: 0.5,
        tauntRadius,
        hitCooldowns: new Map(),
      });
      ctx.tauntNearbyEnemies?.(dx, dy, tauntRadius, 2.5, true);
      ctx.spawnRingParticle(dx, dy, PALETTE.lavenderDark, 44, 0.3);
    }
  },

  marshmallow_turret: (r, { stats, ctx, baseAngle, p, damage, area, kb, count }) => {
    // Sugar-Glass Prism (prism_relay): deploys crystal prisms that link with slicing pastel lasers
    const maxPrisms = Math.min(4, Math.max(2, count + 1));
    while (r.prisms.filter((pr) => pr.variant === 'prism').length >= maxPrisms) {
      const idx = r.prisms.findIndex((pr) => pr.variant === 'prism');
      if (idx >= 0) r.prisms.splice(idx, 1);
      else break;
    }
    const a = baseAngle + (r.rand() - 0.5) * 1.4;
    const dist = 75 + r.rand() * 45;
    const px = p.x + Math.cos(a) * dist;
    const py = p.y + Math.sin(a) * dist;
    r.prisms.push({
      sourceId: 'marshmallow_turret',
      variant: 'prism',
      x: px,
      y: py,
      radius: Math.max(24, area * 0.45),
      color: PALETTE.babyBlue,
      damage: damage * 1.15,
      knockback: kb,
      age: 0,
      maxLife: Math.max(6.5, stats.duration || 8.0),
      pulseTimer: 0.25,
      pulseInterval: 0.65,
    });
    ctx.spawnRingParticle(px, py, PALETTE.babyBlue, 36, 0.28);
  },

  cotton_candy_mist: (r, { ctx, damage, area, kb, count }) => {
    // Pop-Rock Hex (detonation_mark): stamps delayed explosive marks onto clusters (1.6s or instant on kill)
    const targets = r.pickTargetEnemies(ctx, Math.max(2, count + 2), 380);
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      r.marks.push({
        sourceId: 'cotton_candy_mist',
        variant: 'hex',
        enemyId: t.id,
        x: t.x,
        y: t.y,
        radius: Math.max(58, area * 0.85),
        color: PALETTE.rose,
        damage: damage * 1.75,
        knockback: kb,
        age: 0,
        fuseDuration: 1.6,
        detonated: false,
        lingerAge: 0,
        chainOnPop: true,
      });
      ctx.spawnRingParticle(t.x, t.y, PALETTE.rose, 24, 0.25);
    }
  },

  licorice_whip: (r, { ctx, damage, count }) => {
    // Taffy Singularity Link (tether_link): tethers up to 3 nearby enemies together, pulling inward & sharing damage
    const targets = r.pickTargetEnemies(ctx, Math.max(3, count + 2), 360);
    for (let i = 0; i + 1 < targets.length; i++) {
      const a = targets[i];
      const b = targets[i + 1];
      r.tethers.push({
        sourceId: 'licorice_whip',
        variant: 'enemy_link',
        fromPlayer: false,
        fromEnemyId: a.id,
        toEnemyId: b.id,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        color: PALETTE.lavender,
        damagePerTick: damage * 0.65,
        tickTimer: 0.12,
        tickInterval: 0.45,
        age: 0,
        maxLife: 2.8,
        pullStrength: 130,
      });
    }
  },

  sour_candy_core: PASSIVE_NO_CAST,

  rock_candy_prism: PASSIVE_NO_CAST,
} satisfies Partial<Record<AbilityId, AbilityCastFn>>;
