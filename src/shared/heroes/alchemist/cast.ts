/** Alchemist: what each ability does when it fires (spawns projectiles, zones, orbits...). */
import { PALETTE } from '../../data/palette';
import type { AbilityId } from '../../data/types';
import { PASSIVE_NO_CAST, type AbilityCastFn } from '../../sim/castTypes';

export const ALCHEMIST_CASTS = {
  healing_mist: (r, { stats, ctx, baseAngle, p, damage, area, kb, count }) => {
    const auraBoost = ctx.stats.hasAuraRadiusBoost ? 1.25 : 1;
    const zoneRadius = area * auraBoost;
    for (let i = 0; i < count; i++) {
      const offsetAngle = baseAngle + (i * Math.PI * 2) / Math.max(1, count);
      const dist = i === 0 ? 18 : 54;
      const zx = p.x + Math.cos(offsetAngle) * dist;
      const zy = p.y + Math.sin(offsetAngle) * dist;
      r.zones.push({
        sourceId: 'healing_mist',
        visualKind: 'healing_mist',
        x: zx,
        y: zy,
        radius: zoneRadius,
        color: PALETTE.rose,
        ringColor: PALETTE.coralLight,
        damage,
        knockback: kb,
        age: 0,
        maxLife: stats.duration,
        tickTimer: 0.12,
        tickInterval: 0.72,
        healPerTick: Math.max(2, Math.round(2 + (stats.recipeDamage ?? stats.damage) * 0.12)),
      });
      ctx.spawnRingParticle(zx, zy, PALETTE.coralLight, zoneRadius * 0.85, 0.35);
    }
  },

  acid_flask: (r, { stats, ctx, baseAngle, p, damage, area, kb, count }) => {
    const targets = r.pickTargetEnemies(ctx, count, 380);
    for (let i = 0; i < count; i++) {
      const t = targets[i];
      const tx = t
        ? t.x + (r.rand() - 0.5) * 18
        : p.x + Math.cos(baseAngle + (i - (count - 1) / 2) * 0.35) * (120 + i * 24);
      const ty = t
        ? t.y + (r.rand() - 0.5) * 18
        : p.y + Math.sin(baseAngle + (i - (count - 1) / 2) * 0.35) * (120 + i * 24);
      r.zones.push({
        sourceId: 'acid_flask',
        visualKind: 'acid_pool',
        x: tx,
        y: ty,
        radius: area,
        color: PALETTE.butterDark,
        ringColor: PALETTE.butter,
        damage,
        knockback: kb,
        age: 0,
        maxLife: stats.duration,
        tickTimer: 0.04,
        tickInterval: 0.45,
        armorShredBonus: 0.25 + Math.min(0.1, ((stats.recipeDamage ?? stats.damage) - 14) * 0.0025),
        armorShredDuration: 4.0,
      });
      ctx.spawnRingParticle(tx, ty, PALETTE.butter, area, 0.3);
      ctx.spawnParticles(tx, ty, PALETTE.butterDark, 8, { speedMin: 35, speedMax: 110 });
    }
  },

  haste_aura: (r, { stats, ctx, p, damage, area, kb }) => {
    const auraRadius = area * (ctx.stats.hasAuraRadiusBoost ? 1.25 : 1);
    ctx.grantHasteInRadius?.(p.x, p.y, auraRadius, 2.8);
    r.novas.push({
      sourceId: 'haste_aura',
      x: p.x,
      y: p.y,
      maxRadius: auraRadius,
      currentRadius: 16,
      color: PALETTE.butterLight,
      ringColor: PALETTE.butter,
      damage,
      knockback: kb,
      age: 0,
      maxLife: stats.duration,
      hitIds: new Set(),
      followPlayer: true,
      killsThisCast: 0,
      lifestealAwarded: false,
    });
    ctx.spawnParticles(p.x, p.y, PALETTE.butter, 12, { speedMin: 55, speedMax: 150 });
  },

  protective_ward: (r, { stats, ctx, p, damage, area, kb, count }) => {
    const auraRadius = 135 * ctx.stats.areaMult * (ctx.stats.hasAuraRadiusBoost ? 1.25 : 1);
    // Shields scale off recipe damage, not the Cake-Stack-inflated cast damage (AGENTS.md invariant).
    const shieldAmount = Math.max(4, Math.round(4 + (stats.recipeDamage ?? stats.damage) * 0.16));
    ctx.grantShieldInRadius?.(p.x, p.y, auraRadius, shieldAmount, 3.0);
    const orbitRadius = 68 * Math.sqrt(ctx.stats.areaMult);
    r.orbits = r.orbits.filter((o) => o.sourceId !== 'protective_ward');
    r.orbits.push({
      sourceId: 'protective_ward',
      visualKind: 'ward',
      color: PALETTE.butterLight,
      count,
      orbitRadius,
      itemRadius: Math.max(14, area * 0.8),
      angularSpeed: stats.speed / Math.max(32, orbitRadius),
      baseAngle: r.rand() * Math.PI * 2,
      damage,
      knockback: kb,
      age: 0,
      maxLife: stats.duration,
      hitCooldowns: new Map(),
      shieldPulseTimer: 2.8,
      shieldAmount: Math.max(2, Math.round(shieldAmount * 0.4)),
    });
    ctx.spawnRingParticle(p.x, p.y, PALETTE.butterLight, auraRadius * 0.7, 0.35);
  },

  venom_nova: (r, { stats, ctx, p, damage, area, kb }) => {
    r.novas.push({
      sourceId: 'venom_nova',
      x: p.x,
      y: p.y,
      maxRadius: area,
      currentRadius: 12,
      color: PALETTE.sage,
      ringColor: PALETTE.mintDark,
      damage,
      knockback: kb,
      age: 0,
      maxLife: stats.duration,
      hitIds: new Set(),
      burnDps: Math.max(8, damage * 0.55),
      burnDuration: 3.2,
      burnColor: PALETTE.sage,
      followPlayer: true,
      killsThisCast: 0,
      lifestealAwarded: false,
    });
    ctx.spawnParticles(p.x, p.y, PALETTE.sage, 14, { speedMin: 60, speedMax: 165 });
  },

  frost_tonic: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(0.45, (count - 1) * 0.14) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'linear',
        sourceId: 'frost_tonic',
        spriteId: 'vial',
        color: PALETTE.babyBlue,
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
        spinSpeed: 8,
        scale: 1.9,
        hitIds: new Set(),
        explosiveRadius: area,
        chillDuration: 2.8,
        chillFactor: 0.48,
      });
    }
  },

  bouncing_vial: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(0.55, (count - 1) * 0.16) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'ricochet',
        sourceId: 'bouncing_vial',
        spriteId: 'vial',
        color: PALETTE.coral,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(10, area * 0.72),
        damage,
        knockback: kb,
        pierceLeft: Math.max(1, pierce),
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 10,
        scale: 1.9,
        hitIds: new Set(),
      });
    }
  },

  revive_totem: (r, { stats, ctx, baseAngle, p, damage, area, kb, count, pierce }) => {
    const auraBoost = ctx.stats.hasAuraRadiusBoost ? 1.25 : 1;
    const maxTotems = Math.min(3, count);
    const existing = r.totems.filter((t) => t.sourceId === 'revive_totem');
    while (existing.length >= maxTotems) {
      const oldest = existing.shift();
      if (oldest) {
        const idx = r.totems.indexOf(oldest);
        if (idx >= 0) r.totems.splice(idx, 1);
      }
    }
    const tx = p.x + Math.cos(baseAngle) * 34;
    const ty = p.y + Math.sin(baseAngle) * 34;
    r.totems.push({
      sourceId: 'revive_totem',
      x: tx,
      y: ty,
      radius: area * auraBoost,
      damage,
      speed: stats.speed,
      pierce,
      knockback: kb,
      color: PALETTE.mintLight,
      age: 0,
      maxLife: stats.duration,
      pulseTimer: 0.1,
      fireTimer: 0.35,
      isAegisLantern: false,
      reviveBoostMult: 2.0,
      soloReviveRate: 0.45,
    });
    ctx.spawnRingParticle(tx, ty, PALETTE.mintLight, 56, 0.32);
  },

  gravity_potion: (r, { stats, ctx, baseAngle, p, damage, area, count }) => {
    const targets = r.pickTargetEnemies(ctx, count, 380);
    for (let i = 0; i < count; i++) {
      const t = targets[i];
      const tx = t
        ? t.x
        : p.x + Math.cos(baseAngle + (i - (count - 1) / 2) * 0.45) * 140;
      const ty = t
        ? t.y
        : p.y + Math.sin(baseAngle + (i - (count - 1) / 2) * 0.45) * 140;
      r.zones.push({
        sourceId: 'gravity_potion',
        visualKind: 'gravity_vortex',
        x: tx,
        y: ty,
        radius: area,
        color: PALETTE.lavender,
        ringColor: PALETTE.lavenderLight,
        damage,
        knockback: 0,
        age: 0,
        maxLife: stats.duration,
        tickTimer: 0.08,
        tickInterval: 0.45,
        pullStrength: 105,
        noDamageStack: true,
      });
      ctx.spawnRingParticle(tx, ty, PALETTE.lavenderLight, area, 0.3);
    }
  },

  starlight_elixir: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(1.0, (count - 1) * 0.24) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'homing',
        sourceId: 'starlight_elixir',
        spriteId: 'vial',
        color: PALETTE.coralLight,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(10, area * 0.75),
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 9,
        scale: 1.85,
        hitIds: new Set(),
        turnRate: 7.4,
        retargetOnPierce: true,
        grantStarlightBuffOnHit: true,
      });
    }
  },

  caramel_beam: (r, { ctx, damage, area, kb, count }) => {
    // Catalyst Pop (detonation_mark): marks enemies with volatile glaze that detonates active debuffs
    const targets = r.pickTargetEnemies(ctx, Math.max(2, count + 1), 390);
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      r.marks.push({
        sourceId: 'caramel_beam',
        variant: 'catalyst',
        enemyId: t.id,
        x: t.x,
        y: t.y,
        radius: Math.max(64, area * 2.4),
        color: PALETTE.peachDark,
        damage: damage * 1.25,
        knockback: kb,
        age: 0,
        fuseDuration: 1.15,
        detonated: false,
        lingerAge: 0,
        consumeDebuffs: true,
      });
      ctx.spawnRingParticle(t.x, t.y, PALETTE.peachDark, 28, 0.25);
    }
  },

  gelatin_dispenser: (r, { stats, ctx, p, damage, count }) => {
    // Alchemical Syphon (tether_link): links Alchemist to nearest elite/boss, draining HP to heal nearby allies
    const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 400, r.queryBuf);
    const sorted = candidates
      .filter((e) => e.alive)
      .sort((a, b) => (b.isBoss ? 1e9 : b.isElite ? 1e6 : b.hp) - (a.isBoss ? 1e9 : a.isElite ? 1e6 : a.hp));
    const links = Math.min(2, Math.max(1, count));
    for (let i = 0; i < links && i < sorted.length; i++) {
      const t = sorted[i];
      r.tethers.push({
        sourceId: 'gelatin_dispenser',
        variant: 'alch_syphon',
        fromPlayer: true,
        toEnemyId: t.id,
        x1: p.x,
        y1: p.y,
        x2: t.x,
        y2: t.y,
        color: PALETTE.mintLight,
        damagePerTick: damage * 0.85,
        tickTimer: 0.1,
        tickInterval: 0.45,
        age: 0,
        maxLife: Math.min(5.0, Math.max(3.2, stats.duration * 0.5)),
        healPerTick: Math.max(2, Math.round((stats.recipeDamage ?? stats.damage) * 0.22)),
      });
    }
  },

  fizzy_soda_arc: (r, { baseAngle, p, damage, kb, count }) => {
    // Fizzy Chain-Flask (rolling_boulder splitting_flask): throws pressurized flask splitting into 3 bouncing mini-vials
    const flasks = Math.min(2, Math.max(1, Math.ceil(count / 2)));
    for (let i = 0; i < flasks; i++) {
      const angle = baseAngle + (i - (flasks - 1) * 0.5) * 0.32;
      const speed = 320;
      r.boulders.push({
        sourceId: 'fizzy_soda_arc',
        variant: 'splitting_flask',
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        speed,
        radius: 15,
        maxRadius: 18,
        color: PALETTE.mint,
        damage: damage * 1.1,
        knockback: kb,
        age: 0,
        maxLife: 1.1,
        rotation: angle,
        bouncesLeft: 1,
        bounceDamageBonus: 0,
        splitCount: 3,
        armorShredBonus: 0.15,
        hitCooldowns: new Map(),
      });
    }
  },

  honeycomb_drones: (r, { stats, ctx, p, damage, kb, count }) => {
    // Honeybee Escort (rally_banner ally-escort): golden bees orbit lowest-HP ally, intercepting close mobs & granting shields
    const escortTarget = ctx.getLowestHpAlly?.() ?? { id: p.id, x: p.x, y: p.y };
    r.banners = r.banners.filter((b) => b.sourceId !== 'honeycomb_drones');
    r.banners.push({
      sourceId: 'honeycomb_drones',
      variant: 'honeybee_escort',
      x: escortTarget.x,
      y: escortTarget.y,
      radius: 82,
      color: PALETTE.butter,
      damage: damage * 0.85,
      knockback: kb,
      age: 0,
      maxLife: 5.2,
      pulseTimer: 0.2,
      pulseInterval: 0.75,
      interceptProjectiles: false,
      drBonus: 0.08,
      shieldAmount: Math.max(6, Math.round((stats.recipeDamage ?? stats.damage) * 0.4)),
      escortTargetPlayerId: escortTarget.id,
      orbitAngle: 0,
      count: Math.min(5, Math.max(3, count + 1)),
    });
    ctx.spawnRingParticle(escortTarget.x, escortTarget.y, PALETTE.butter, 48, 0.3);
  },

  sugar_glass_lens: PASSIVE_NO_CAST,

  vanilla_censer: PASSIVE_NO_CAST,
} satisfies Partial<Record<AbilityId, AbilityCastFn>>;
