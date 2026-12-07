/** Mage: what each fusion does when it fires. Branch A/B tweaks are stamped afterwards by AbilityRunner.executeSynergy. */
import { bigAoeAreaMult } from '../../data/abilities';
import { PALETTE } from '../../data/palette';
import type { SynergyId } from '../../data/types';
import { type FusionCastFn } from '../../sim/castTypes';
import { STANDARD_RANGED_MAX_RANGE, TOFFEE_TWISTER_TICK_DAMAGE_MULT } from '../../sim/abilityConstants';

export const MAGE_FUSION_CASTS = {
  firestorm: (r, { stats, baseAngle, p, damage, area, count, pierce, branch }) => {
    const isSwarmFork = branch.branch !== 'B';
    if (isSwarmFork) {
      // Toffee Twister: tornadoes pinwheel evenly around the hero and spiral OUTWARD (never back in),
      // with a tight pull (hitbox ×1.1) that carries caught enemies along with the tornado.
      const radius = Math.max(36, area * 0.72);
      for (let i = 0; i < count; i++) {
        const angle = baseAngle + (Math.PI * 2 * i) / count;
        const spawnOffset = 26;
        r.projectiles.push({
          kind: 'tornado',
          sourceId: 'firestorm',
          spriteId: 'fireball',
          color: PALETTE.coral,
          x: p.x + Math.cos(angle) * spawnOffset,
          y: p.y + Math.sin(angle) * spawnOffset,
          vx: Math.cos(angle) * stats.speed * 0.6,
          vy: Math.sin(angle) * stats.speed * 0.6,
          speed: stats.speed,
          radius,
          // Persistent carry tornado re-hits caught enemies every 0.28s, so each tick is light
          damage: damage * TOFFEE_TWISTER_TICK_DAMAGE_MULT,
          // Bosses are never carried, so they only catch 1-2 ticks as the tornado passes: make those count.
          bossDamageMult: 4.5,
          // Finish blast trimmed (0.8 -> 0.5, radius ×1.35 -> ×1.15): the carried clump made Toffee
          // Twister 60-76% of Mage's damage even after the base trim.
          finishDamage: damage * 0.5,
          knockback: 0,
          pierceLeft: Math.max(3, pierce),
          age: 0,
          maxLife: stats.duration,
          rotation: angle,
          spinSpeed: 14,
          scale: 3.5,
          hitIds: new Set(),
          hitCooldowns: new Map(),
          originX: p.x,
          originY: p.y,
          spiralOut: true,
          spiralDir: 1,
          pullRadius: radius * 1.1,
          pullStrength: 260,
          carryStrength: 0.95,
          burnDps: damage * 0.1,
          burnDuration: 2.5,
          burnColor: PALETTE.coral,
          explosiveRadius: area * 1.15,
          explosiveFinish: true,
        });
      }
      return;
    }
    // Crème Brûlée Lance: launch forward & stop, compact pull radius with very strong drag to end point
    const spread = count > 1 ? Math.min(1.3, (count - 1) * 0.28) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'tornado',
        sourceId: 'firestorm',
        spriteId: 'fireball',
        color: PALETTE.coral,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(36, area * (isSwarmFork ? 0.72 : 0.65)),
        damage,
        knockback: 0,
        pierceLeft: Math.max(3, pierce),
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 14,
        scale: isSwarmFork ? 3.5 : 3.1,
        hitIds: new Set(),
        hitCooldowns: new Map(),
        pullRadius: Math.min(125, Math.max(98, area * (isSwarmFork ? 1.4 : 1.5))),
        pullStrength: isSwarmFork ? 620 : 520,
        burnDps: damage * 0.28,
        burnDuration: 2.5,
        burnColor: PALETTE.coral,
        explosiveRadius: area * 1.35,
        explosiveFinish: true,
        spiralDir: i % 2 === 0 ? 1 : -1,
      });
    }
  },

  absolute_zero: (r, { stats, ctx, baseAngle, p, damage, kb, count, pierce }) => {
    // Massive frost nova (freeze_slow) + radial_ice_lances (shatter_bonus)
    r.novas.push({
      sourceId: 'absolute_zero',
      x: p.x,
      y: p.y,
      maxRadius: stats.area * bigAoeAreaMult(ctx.stats.areaMult),
      currentRadius: 16,
      color: PALETTE.babyBlueLight,
      ringColor: PALETTE.babyBlue,
      damage,
      knockback: kb,
      age: 0,
      maxLife: 0.55,
      hitIds: new Set(),
      chillDuration: 3.5,
      chillFactor: 0.4,
      freezeDuration: 1.65,
      followPlayer: true,
      killsThisCast: 0,
      lifestealAwarded: false,
    });

    for (let i = 0; i < count; i++) {
      const angle = baseAngle + (i * Math.PI * 2) / count;
      r.projectiles.push({
        kind: 'linear',
        sourceId: 'absolute_zero',
        spriteId: 'ice',
        color: PALETTE.babyBlue,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: 15,
        damage: damage * 0.85,
        knockback: kb * 0.7,
        pierceLeft: Math.max(3, pierce),
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 2.4,
        hitIds: new Set(),
        chillDuration: 2.8,
        chillFactor: 0.45,
        shatterBonus: true,
      });
    }
    ctx.spawnParticles(p.x, p.y, PALETTE.babyBlueLight, 22, {
      speedMin: 80,
      speedMax: 220,
    });
    ctx.addScreenShake(3.2, 0.16);
  },

  tempest_lance: (r, { stats, ctx, baseAngle, p, damage, area, kb, count }) => {
    // Dual high-voltage viewport-edge beams + chain_arc_on_hit + crit_surge
    const beamCount = Math.min(4, count);
    const beamLength = Math.min(
      STANDARD_RANGED_MAX_RANGE + 30,
      Math.max(820, Math.hypot(ctx.viewportWidth, ctx.viewportHeight) * 0.72)
    );
    for (let i = 0; i < beamCount; i++) {
      const angle =
        beamCount === 1
          ? baseAngle
          : baseAngle + (i - (beamCount - 1) / 2) * 0.24;
      r.beams.push({
        sourceId: 'tempest_lance',
        x: p.x,
        y: p.y,
        angle,
        length: beamLength,
        width: area,
        color: PALETTE.butter,
        coreColor: PALETTE.white,
        damage,
        knockback: kb,
        age: 0,
        maxLife: stats.duration,
        hitIds: new Set(),
        secondTickAt: stats.duration * 0.5,
        secondTickDone: false,
        chainArcCount: 4,
        chainArcRange: 145 * ctx.stats.areaMult,
        bonusCritChance: 0.2,
        afterglowDone: true,
      });
    }
    ctx.addScreenShake(4.0, 0.18);
  },

  eclipse_singularity: (r, { stats, ctx, baseAngle, p, damage, area, kb, count, branch }) => {
    if (branch.branch === 'B') {
      // Dark Truffle Barrage (BOSS): no orbiting cores, just a rapid volley of homing truffles from the
      // hero. Bolts are spawned in the cast so executeSynergy stamps the BOSS shred/crit on them.
      for (let i = 0; i < count; i++) {
        const a = baseAngle + (i - (count - 1) / 2) * 0.35;
        r.projectiles.push({
          kind: 'homing',
          sourceId: 'eclipse_singularity',
          spriteId: 'shadow',
          color: PALETTE.rose,
          x: p.x + Math.cos(a) * 18,
          y: p.y + Math.sin(a) * 18,
          vx: Math.cos(a) * stats.speed,
          vy: Math.sin(a) * stats.speed,
          speed: stats.speed,
          radius: 12,
          damage,
          knockback: kb * 0.5,
          pierceLeft: 1,
          age: 0,
          maxLife: stats.duration,
          rotation: a,
          spinSpeed: 6,
          scale: 2.0,
          hitIds: new Set(),
          turnRate: 9,
          retargetOnPierce: true,
        });
      }
      return;
    }
    // Glazed Donut Halo (SWARM): perpetual orbiting donuts + gravity_drag, no bolts.
    // Rings from earlier casts keep spinning until they expire (executeSynergy re-stamps them with the
    // branch id, so this filter never removes them): short cooldowns and the Mirage Bell echo stack
    // extra rings on purpose.
    const orbitRadius = 88 * Math.sqrt(ctx.stats.areaMult);
    const existing = r.orbits.find((o) => o.sourceId === 'eclipse_singularity');
    const startAngle = existing ? existing.baseAngle : r.rand() * Math.PI * 2;
    r.orbits = r.orbits.filter((o) => o.sourceId !== 'eclipse_singularity');
    r.orbits.push({
      sourceId: 'eclipse_singularity',
      visualKind: 'singularity',
      spriteId: 'shadow',
      color: PALETTE.lavenderDark,
      count,
      orbitRadius,
      itemRadius: Math.max(20, area * 0.8),
      angularSpeed: stats.speed / Math.max(30, orbitRadius),
      baseAngle: startAngle,
      damage,
      knockback: kb,
      age: 0,
      maxLife: Math.max(stats.duration, stats.cooldown * ctx.stats.cooldownMult + 0.35),
      hitCooldowns: existing ? existing.hitCooldowns : new Map(),
      gravityDragRadius: 115 * ctx.stats.areaMult,
    });
  },

  cataclysm: (r, { stats, ctx, p, damage, kb, count }) => {
    // Colossal meteors + radial_earth_spikes + heavy_screen_shake + seismic_knockback
    const targets = r.pickTargetEnemies(ctx, count, 480);
    for (let i = 0; i < count; i++) {
      const t = targets[i];
      const mx = t
        ? t.x + (r.rand() - 0.5) * 40
        : p.x + (r.rand() - 0.5) * 380;
      const my = t
        ? t.y + (r.rand() - 0.5) * 40
        : p.y + (r.rand() - 0.5) * 280;
      r.strikes.push({
        sourceId: 'cataclysm',
        visualKind: 'cataclysm_meteor',
        spriteId: 'fireball',
        x: mx,
        y: my,
        radius: stats.area * bigAoeAreaMult(ctx.stats.areaMult),
        color: PALETTE.peachDark,
        damage,
        knockback: kb,
        delay: 0.4 + i * 0.11,
        elapsed: 0,
        impacted: false,
        lingerTime: stats.duration,
        radialEarthSpikes: true,
        screenShake: 6.2,
        areaScale: bigAoeAreaMult(ctx.stats.areaMult),
      });
    }
  },

  bubble_tea_barrage: (r, { ctx, baseAngle, p, damage, area, kb, branch }) => {
    // Mirage Boba Nova (tripwire_trap decoy): Branch A twin explosive clones; Branch B sniper decoy firing crit volleys
    const isBossFork = branch.branch === 'B';
    const decoys = isBossFork ? 1 : 2;
    for (let i = 0; i < decoys; i++) {
      const a = baseAngle + (i - (decoys - 1) * 0.5) * 0.9;
      const dx = p.x + Math.cos(a) * 105;
      const dy = p.y + Math.sin(a) * 105;
      const decoyLife = isBossFork ? 3.2 : 2.4;
      const tauntRadius = 230;
      r.tripwires.push({
        sourceId: branch.id,
        variant: 'decoy',
        x1: dx,
        y1: dy,
        x2: dx,
        y2: dy,
        radius: Math.max(88, area * 1.6),
        color: branch.color,
        damage: damage * (isBossFork ? 1.85 : 1.55),
        knockback: kb * 1.25,
        age: 0,
        maxLife: decoyLife,
        triggered: false,
        // Branch A decoys also fire (slower) bolts so they still hurt bosses that ignore the taunt.
        fireVolleyTimer: isBossFork ? 0.45 : 1.0,
        tauntPulseTimer: 0.5,
        tauntRadius,
        hitCooldowns: new Map(),
      });
      ctx.tauntNearbyEnemies?.(dx, dy, tauntRadius, decoyLife, true);
      ctx.spawnRingParticle(dx, dy, branch.color, 50, 0.3);
    }
  },

  smores_foundry: (r, { stats, ctx, baseAngle, p, damage, area, kb, branch }) => {
    // Prism Lattice (prism_relay): Branch A 3-prism laser triangle; Branch B focuses all prism beams on Boss
    const isBossFork = branch.branch === 'B';
    const prismCount = isBossFork ? 2 : 3;
    while (r.prisms.filter((pr) => pr.variant === 'prism').length >= prismCount + 2) {
      const idx = r.prisms.findIndex((pr) => pr.variant === 'prism');
      if (idx >= 0) r.prisms.splice(idx, 1);
      else break;
    }
    for (let i = 0; i < prismCount; i++) {
      const a = baseAngle + (i * Math.PI * 2) / prismCount;
      const dist = isBossFork ? 88 : 112;
      const px = p.x + Math.cos(a) * dist;
      const py = p.y + Math.sin(a) * dist;
      r.prisms.push({
        sourceId: branch.id,
        variant: 'prism',
        x: px,
        y: py,
        radius: Math.max(28, area * 0.45),
        color: branch.color,
        damage: isBossFork ? damage * 1.45 : damage * 1.15,
        knockback: kb,
        age: 0,
        maxLife: Math.max(7.5, stats.duration || 8.5),
        pulseTimer: 0.2,
        pulseInterval: isBossFork ? 0.52 : 0.6,
        focusBoss: isBossFork,
      });
      ctx.spawnRingParticle(px, py, branch.color, 38, 0.28);
    }
  },

  prism_taffy_storm: (r, { ctx, damage, branch }) => {
    // Prism Taffy Storm (tether_link): Branch A 6-mob singularity web; Branch B Boss conduit sharing damage
    const isBossFork = branch.branch === 'B';
    const targets = r.pickTargetEnemies(ctx, isBossFork ? 4 : 6, 420);
    for (let i = 0; i + 1 < targets.length; i++) {
      const a = targets[i];
      const b = targets[i + 1];
      r.tethers.push({
        sourceId: branch.id,
        variant: 'enemy_link',
        fromPlayer: false,
        fromEnemyId: a.id,
        toEnemyId: b.id,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        color: branch.color,
        damagePerTick: isBossFork ? damage * 1.15 : damage * 0.8,
        tickTimer: 0.1,
        tickInterval: 0.4,
        age: 0,
        maxLife: 3.4,
        pullStrength: isBossFork ? 110 : 190,
        armorShredBonus: isBossFork ? 0.25 : undefined,
      });
    }
  },
} satisfies Partial<Record<SynergyId, FusionCastFn>>;
