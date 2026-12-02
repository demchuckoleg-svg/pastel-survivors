/** Ranger: what each ability does when it fires (spawns projectiles, zones, orbits...). */
import { PALETTE } from '../../data/palette';
import type { AbilityId } from '../../data/types';
import { PASSIVE_NO_CAST, type AbilityCastFn } from '../../sim/castTypes';
import { STANDARD_RANGED_MAX_RANGE } from '../../sim/abilityConstants';

export const RANGER_CASTS = {
  twin_pistols: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const perpX = -Math.sin(baseAngle);
    const perpY = Math.cos(baseAngle);
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * 6;
      const angle = baseAngle + (i - (count - 1) / 2) * 0.032;
      r.projectiles.push({
        kind: 'linear',
        sourceId: 'twin_pistols',
        spriteId: 'bullet',
        color: PALETTE.mint,
        x: p.x + perpX * offset,
        y: p.y + perpY * offset,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(7, area * 0.72),
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 1.75,
        hitIds: new Set(),
        bonusCritChance: 0.08,
        bossDamageMult: 1.22,
      });
    }
  },

  homing_arrow: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(1.0, (count - 1) * 0.22) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'homing',
        sourceId: 'homing_arrow',
        spriteId: 'arrow',
        color: PALETTE.mint,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(9, area * 0.72),
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 1.9,
        hitIds: new Set(),
        turnRate: 7.8,
        retargetOnPierce: true,
      });
    }
  },

  magic_longbow: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(0.18, (count - 1) * 0.065) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'linear',
        sourceId: 'magic_longbow',
        spriteId: 'arrow',
        color: PALETTE.periwinkle,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(9, area * 0.65),
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 2.25,
        hitIds: new Set(),
        bonusCritChance: 0.12,
        bonusCritMult: 0.35,
        bossDamageMult: 1.3,
      });
    }
  },

  piercing_rail_bow: (r, { stats, ctx, baseAngle, p, damage, area, kb, count }) => {
    const beamCount = Math.min(4, count);
    const railLength = Math.min(
      STANDARD_RANGED_MAX_RANGE + 30,
      Math.max(820, Math.hypot(ctx.viewportWidth, ctx.viewportHeight) * 0.72)
    );
    for (let i = 0; i < beamCount; i++) {
      const angle =
        beamCount === 1
          ? baseAngle
          : baseAngle + (i - (beamCount - 1) / 2) * 0.09;
      r.beams.push({
        sourceId: 'piercing_rail_bow',
        x: p.x,
        y: p.y,
        angle,
        length: railLength,
        width: Math.max(12, area),
        color: PALETTE.babyBlue,
        coreColor: PALETTE.white,
        damage,
        knockback: kb,
        age: 0,
        maxLife: stats.duration,
        hitIds: new Set(),
        bonusCritChance: 0.1,
        bossDamageMult: 1.25,
        secondTickDone: true,
        afterglowDone: true,
      });
    }
    ctx.addScreenShake(2.2, 0.1);
  },

  shotgun_blast: (r, { stats, ctx, baseAngle, p, damage, area, kb, count, pierce }) => {
    const coneRad = 0.66; // ~38 degrees
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const jitter = (r.rand() - 0.5) * 0.05;
      const angle = baseAngle - coneRad / 2 + coneRad * t + jitter;
      const spd = stats.speed * (0.92 + r.rand() * 0.16);
      r.projectiles.push({
        kind: 'linear',
        sourceId: 'shotgun_blast',
        spriteId: 'bullet',
        color: PALETTE.peach,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        speed: spd,
        radius: Math.max(8, area * 0.72),
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 1.65,
        hitIds: new Set(),
      });
    }
    ctx.spawnParticles(
      p.x + Math.cos(baseAngle) * 18,
      p.y + Math.sin(baseAngle) * 18,
      PALETTE.peachLight,
      7,
      { speedMin: 70, speedMax: 160 }
    );
  },

  explosive_crossbow: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(0.42, (count - 1) * 0.15) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'linear',
        sourceId: 'explosive_crossbow',
        spriteId: 'arrow',
        color: PALETTE.coral,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: 12,
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 2.15,
        hitIds: new Set(),
        explosiveRadius: area,
      });
    }
  },

  ricochet_revolver: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(0.55, (count - 1) * 0.16) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'ricochet',
        sourceId: 'ricochet_revolver',
        spriteId: 'bullet',
        color: PALETTE.rose,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(9, area * 0.72),
        damage,
        knockback: kb,
        pierceLeft: Math.max(1, pierce),
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 1.85,
        hitIds: new Set(),
      });
    }
  },

  frost_quiver: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(0.62, (count - 1) * 0.14) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'linear',
        sourceId: 'frost_quiver',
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
        scale: 2.0,
        hitIds: new Set(),
        chillDuration: 2.2,
        chillFactor: 0.5,
      });
    }
  },

  gatling_turret: (r, { stats, ctx, baseAngle, p, damage, area, kb, count, pierce }) => {
    const maxTurrets = count;
    const existing = r.turrets.filter((t) => t.sourceId === 'gatling_turret');
    if (existing.length >= maxTurrets) {
      const oldest = existing[0];
      const idx = r.turrets.indexOf(oldest);
      if (idx >= 0) r.turrets.splice(idx, 1);
    }
    const placeAngle = baseAngle + (r.rand() - 0.5) * 0.9;
    const tx = p.x + Math.cos(placeAngle) * 44;
    const ty = p.y + Math.sin(placeAngle) * 44;
    r.turrets.push({
      sourceId: 'gatling_turret',
      x: tx,
      y: ty,
      angle: baseAngle,
      range: area,
      damage,
      speed: stats.speed,
      pierce,
      knockback: kb,
      color: PALETTE.sage,
      age: 0,
      maxLife: stats.duration,
      fireTimer: 0.08,
      fireInterval: 0.25,
      barrageTimer: 999,
      isArtillery: false,
    });
    ctx.spawnRingParticle(tx, ty, PALETTE.sage, 30, 0.25);
  },

  rain_of_arrows: (r, { ctx, baseAngle, p, damage, area, kb, count }) => {
    const target = r.pickTargetEnemies(ctx, 1, 400)[0];
    const cx = target ? target.x : p.x + Math.cos(baseAngle) * 150;
    const cy = target ? target.y : p.y + Math.sin(baseAngle) * 150;
    for (let i = 0; i < count; i++) {
      const jx = (r.rand() - 0.5) * area * 0.5;
      const jy = (r.rand() - 0.5) * area * 0.5;
      r.strikes.push({
        sourceId: 'rain_of_arrows',
        visualKind: 'arrow_rain',
        spriteId: 'arrow',
        x: cx + jx,
        y: cy + jy,
        radius: area,
        color: PALETTE.mintDark,
        damage,
        knockback: kb,
        delay: 0.22 + i * 0.13,
        elapsed: 0,
        impacted: false,
        lingerTime: 0.32,
      });
    }
  },

  frosting_nova: (r, { ctx, p, damage, area, kb, count }) => {
    // Target-Lock Flare (detonation_mark): paints highest-HP enemy with orbital laser reticle -> high-crit strike
    const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 460, r.queryBuf);
    const sorted = candidates
      .filter((e) => e.alive)
      .sort((a, b) => (b.isBoss ? 1e9 : b.hp) - (a.isBoss ? 1e9 : a.hp));
    const markCount = Math.min(3, Math.max(1, count));
    for (let i = 0; i < markCount && i < sorted.length; i++) {
      const t = sorted[i];
      r.marks.push({
        sourceId: 'frosting_nova',
        variant: 'orbital_flare',
        enemyId: t.id,
        x: t.x,
        y: t.y,
        radius: Math.max(54, area * 0.72),
        color: PALETTE.rose,
        damage: damage * 1.55,
        knockback: kb,
        age: 0,
        fuseDuration: 1.2,
        detonated: false,
        lingerAge: 0,
        bonusCritChance: 0.28,
        bonusCritMult: 0.35,
        bossDamageMult: 1.35,
        chillDuration: 1.8,
      });
      ctx.spawnRingParticle(t.x, t.y, PALETTE.rose, 34, 0.3);
    }
  },

  pop_rocks_mine: (r, { stats, baseAngle, p, damage, area, kb, count }) => {
    // Peppermint Tripwire (tripwire_trap): deploys two candy-cane stakes linked by a taut laser wire
    const wires = Math.min(3, Math.max(1, count));
    const perp = baseAngle + Math.PI / 2;
    const halfSpan = Math.max(58, area * 1.05);
    for (let i = 0; i < wires; i++) {
      const dist = 95 + i * 44;
      const cx = p.x + Math.cos(baseAngle) * dist;
      const cy = p.y + Math.sin(baseAngle) * dist;
      r.tripwires.push({
        sourceId: 'pop_rocks_mine',
        variant: 'tripwire',
        x1: cx - Math.cos(perp) * halfSpan,
        y1: cy - Math.sin(perp) * halfSpan,
        x2: cx + Math.cos(perp) * halfSpan,
        y2: cy + Math.sin(perp) * halfSpan,
        radius: Math.max(24, area * 0.42),
        color: PALETTE.coral,
        damage: damage * 1.95,
        knockback: kb * 1.25,
        age: 0,
        maxLife: Math.max(6.0, stats.duration || 7.5),
        triggered: false,
        hitCooldowns: new Map(),
      });
    }
  },

  jawbreaker_sling: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    // Pinball Jawbreaker (rolling_boulder): rebounds off viewport edges & foes, gaining +15% dmg per bounce
    const balls = Math.min(3, Math.max(1, count));
    for (let i = 0; i < balls; i++) {
      const offset = balls > 1 ? (i - (balls - 1) * 0.5) * 0.3 : 0;
      const angle = baseAngle + offset;
      const speed = Math.max(380, stats.speed || 420);
      r.boulders.push({
        sourceId: 'jawbreaker_sling',
        variant: 'pinball',
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        speed,
        radius: Math.max(14, area * 0.7),
        maxRadius: Math.max(20, area * 0.9),
        color: PALETTE.coral,
        damage,
        knockback: kb,
        age: 0,
        maxLife: Math.max(2.6, stats.duration || 3.0),
        rotation: angle,
        bouncesLeft: 5 + pierce,
        bounceDamageBonus: 0.15,
        splitCount: 0,
        hitCooldowns: new Map(),
      });
    }
  },

  taffy_tether: (r, { ctx, damage, count }) => {
    // Bola Snare (tether_link): wraps a target, rooting them and yanking nearby mobs into the knot
    const targets = r.pickTargetEnemies(ctx, Math.max(1, Math.min(3, count)), 380);
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      r.tethers.push({
        sourceId: 'taffy_tether',
        variant: 'bola_snare',
        fromPlayer: false,
        fromEnemyId: t.id,
        toEnemyId: t.id,
        x1: t.x,
        y1: t.y,
        x2: t.x,
        y2: t.y,
        color: PALETTE.mint,
        damagePerTick: damage * 0.7,
        tickTimer: 0.08,
        tickInterval: 0.5,
        age: 0,
        maxLife: 2.2,
        pullStrength: 165,
        rootEnemy: true,
      });
      ctx.spawnRingParticle(t.x, t.y, PALETTE.mint, 44, 0.25);
    }
  },

  wafer_scope: PASSIVE_NO_CAST,

  cinnamon_boots: PASSIVE_NO_CAST,
} satisfies Partial<Record<AbilityId, AbilityCastFn>>;
