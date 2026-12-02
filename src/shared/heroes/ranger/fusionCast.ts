/** Ranger: what each fusion does when it fires. Branch A/B tweaks are stamped afterwards by AbilityRunner.executeSynergy. */
import { PALETTE } from '../../data/palette';
import type { SynergyId } from '../../data/types';
import { type FusionCastFn } from '../../sim/castTypes';
import { STANDARD_RANGED_MAX_RANGE, GUMMY_SWARM_BOSS_DAMAGE_MULT, GUMMY_SWARM_RETARGET_DECAY } from '../../sim/abilityConstants';

export const RANGER_FUSION_CASTS = {
  smart_bullets: (r, { stats, baseAngle, p, damage, area, kb, count, pierce, branch }) => {
    // Rapid curving auto-lock rounds: rapid_homing, retarget_on_pierce, crit_precision.
    // SWARM (Gummy Swarm Volley): light gummy rounds bounce off bosses (×0.6) and lose 25% damage
    // per retarget. BOSS (Hard Candy Hunters): +25% bonus crit and armor shred on hit.
    const isSwarmFork = branch.branch !== 'B';
    const spread = Math.min(1.1, (count - 1) * 0.16);
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'homing',
        sourceId: 'smart_bullets',
        spriteId: 'bullet',
        color: PALETTE.mint,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(10, area * 0.72),
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 2.0,
        hitIds: new Set(),
        turnRate: 11.5,
        retargetOnPierce: true,
        ...(isSwarmFork
          ? {
              bonusCritChance: 0.15,
              bossDamageMult: GUMMY_SWARM_BOSS_DAMAGE_MULT,
              retargetDamageDecay: GUMMY_SWARM_RETARGET_DECAY,
            }
          : { bonusCritChance: 0.25, armorShredDuration: 2.5, armorShredBonus: 0.2 }),
      });
    }
  },

  starlight_railgun: (r, { stats, ctx, baseAngle, p, damage, area, kb, count, branch }) => {
    // Synchronized viewport-edge starlight beams + bonus_crit_mult + starlight_afterglow
    const beamCount = Math.min(5, count);
    // Swarm fan (A) keeps a modest crit edge; the mega-crit package belongs to the boss lance (B).
    const isBossLance = branch.branch === 'B';
    const railLength = Math.min(
      STANDARD_RANGED_MAX_RANGE + 40,
      Math.max(840, Math.hypot(ctx.viewportWidth, ctx.viewportHeight) * 0.74)
    );
    for (let i = 0; i < beamCount; i++) {
      const angle =
        beamCount === 1
          ? baseAngle
          : baseAngle + (i - (beamCount - 1) / 2) * 0.13;
      r.beams.push({
        sourceId: 'starlight_railgun',
        x: p.x,
        y: p.y,
        angle,
        length: railLength,
        width: area,
        color: PALETTE.periwinkle,
        coreColor: PALETTE.white,
        damage,
        knockback: kb,
        age: 0,
        maxLife: stats.duration,
        hitIds: new Set(),
        secondTickDone: true,
        bonusCritChance: isBossLance ? 0.25 : 0.1,
        bonusCritMult: isBossLance ? 0.5 : 0.2,
        afterglowAt: 0.22,
        afterglowDone: false,
      });
    }
    ctx.addScreenShake(4.5, 0.16);
  },

  cluster_cannon: (r, { stats, ctx, baseAngle, p, damage, area, kb, count, pierce }) => {
    // Wide cone of explosive shrapnel shells: explosive_cone, cluster_shrapnel, heavy_knockback
    const coneRad = 0.78;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const angle = baseAngle - coneRad / 2 + coneRad * t;
      r.projectiles.push({
        kind: 'linear',
        sourceId: 'cluster_cannon',
        spriteId: 'fireball',
        color: PALETTE.coral,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: 14,
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 2.3,
        hitIds: new Set(),
        explosiveRadius: area,
        clusterShrapnelCount: 4,
      });
    }
    ctx.addScreenShake(3.8, 0.14);
  },

  glacial_ricochet: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    // Hyper-bouncing frost slugs: freeze_slow, splinter_on_bounce, high_ricochet
    const spread = count > 1 ? Math.min(0.75, (count - 1) * 0.16) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'ricochet',
        sourceId: 'glacial_ricochet',
        spriteId: 'ice',
        color: PALETTE.babyBlue,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(12, area * 0.65),
        damage,
        knockback: kb,
        pierceLeft: Math.max(2, pierce),
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 2.15,
        hitIds: new Set(),
        chillDuration: 2.5,
        chillFactor: 0.45,
        splinterOnBounce: true,
      });
    }
  },

  artillery_barrage: (r, { stats, ctx, baseAngle, p, damage, area, kb, count, pierce, branch }) => {
    // Up to 3 twin-barrel artillery turrets: turret_calls_arrow_rain, rapid_turret_fire, extended_range
    const maxTurrets = count;
    const existing = r.turrets.filter((t) => t.sourceId === 'artillery_barrage');
    if (existing.length >= maxTurrets) {
      const oldest = existing[0];
      const idx = r.turrets.indexOf(oldest);
      if (idx >= 0) r.turrets.splice(idx, 1);
    }
    const placeAngle = baseAngle + (existing.length * 2.1) + (r.rand() - 0.5) * 0.5;
    const tx = p.x + Math.cos(placeAngle) * 54;
    const ty = p.y + Math.sin(placeAngle) * 54;
    r.turrets.push({
      sourceId: 'artillery_barrage',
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
      fireTimer: 0.06,
      fireInterval: 0.21,
      barrageTimer: 0.9,
      isArtillery: true,
      visualBranch: branch.branch,
    });
    ctx.spawnRingParticle(tx, ty, PALETTE.mint, 42, 0.3);
  },

  frosted_sniper_burst: (r, { ctx, p, damage, area, kb, count, branch }) => {
    // Orbital Frost-Lock (detonation_mark): Branch A multi-target frost shatter; Branch B Boss execution reticle
    const isBossFork = branch.branch === 'B';
    const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 500, r.queryBuf).filter((e) => e.alive);
    const sorted = candidates.sort((a, b) => (b.isBoss ? 1e9 : b.hp) - (a.isBoss ? 1e9 : a.hp));
    const markCount = isBossFork ? 1 : Math.min(4, Math.max(3, count));
    for (let i = 0; i < markCount && i < sorted.length; i++) {
      const t = sorted[i];
      r.marks.push({
        sourceId: branch.id,
        variant: 'orbital_flare',
        enemyId: t.id,
        x: t.x,
        y: t.y,
        radius: isBossFork ? Math.max(76, area * 0.85) : Math.max(96, area * 1.05),
        color: branch.color,
        damage: isBossFork ? damage * 2.4 : damage,
        knockback: kb,
        age: 0,
        fuseDuration: isBossFork ? 0.95 : 1.15,
        detonated: false,
        lingerAge: 0,
        bonusCritChance: isBossFork ? 0.45 : 0.1,
        bonusCritMult: isBossFork ? 0.6 : 0.15,
        bossDamageMult: isBossFork ? 1.5 : 1.15,
        chillDuration: 2.4,
        chainOnPop: !isBossFork,
      });
      ctx.spawnRingParticle(t.x, t.y, branch.color, 40, 0.3);
    }
  },

  peppermint_claymore: (r, { baseAngle, p, damage, area, kb, branch }) => {
    // Peppermint Claymore (tripwire_trap): Branch A zig-zag laser web; Branch B directional shrapnel cone + pinball
    const isBossFork = branch.branch === 'B';
    const wires = isBossFork ? 2 : 3;
    const perp = baseAngle + Math.PI / 2;
    const halfSpan = Math.max(76, area * 1.1);
    for (let i = 0; i < wires; i++) {
      const dist = 85 + i * 48;
      const cx = p.x + Math.cos(baseAngle) * dist;
      const cy = p.y + Math.sin(baseAngle) * dist;
      const tilt = (i % 2 === 0 ? 1 : -1) * 0.25;
      r.tripwires.push({
        sourceId: branch.id,
        variant: 'tripwire',
        x1: cx - Math.cos(perp + tilt) * halfSpan,
        y1: cy - Math.sin(perp + tilt) * halfSpan,
        x2: cx + Math.cos(perp + tilt) * halfSpan,
        y2: cy + Math.sin(perp + tilt) * halfSpan,
        radius: Math.max(30, area * 0.48),
        color: branch.color,
        damage: isBossFork ? damage * 2.1 : damage * 1.65,
        knockback: kb * 1.35,
        age: 0,
        maxLife: 7.5,
        triggered: false,
        shrapnelCone: isBossFork,
        hitCooldowns: new Map(),
      });
    }
  },

  cinnamon_snare_net: (r, { ctx, p, damage, branch }) => {
    // Cinnamon Snare Web (tether_link): Branch A roots whole packs; Branch B shreds Boss armor + Ranger haste
    const isBossFork = branch.branch === 'B';
    const targets = r.pickTargetEnemies(ctx, isBossFork ? 2 : 4, 430);
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      r.tethers.push({
        sourceId: branch.id,
        variant: 'bola_snare',
        fromPlayer: false,
        fromEnemyId: t.id,
        toEnemyId: t.id,
        x1: t.x,
        y1: t.y,
        x2: t.x,
        y2: t.y,
        color: branch.color,
        damagePerTick: isBossFork ? damage * 1.1 : damage * 0.85,
        tickTimer: 0.08,
        tickInterval: 0.45,
        age: 0,
        maxLife: 2.8,
        pullStrength: isBossFork ? 95 : 210,
        rootEnemy: true,
        armorShredBonus: isBossFork ? 0.28 : 0.12,
      });
      ctx.spawnRingParticle(t.x, t.y, branch.color, 52, 0.28);
    }
    if (isBossFork) {
      ctx.grantHasteInRadius?.(p.x, p.y, 40, 2.5);
    }
  },
} satisfies Partial<Record<SynergyId, FusionCastFn>>;
