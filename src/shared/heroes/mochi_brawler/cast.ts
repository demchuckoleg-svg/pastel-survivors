/** Mochi Brawler: what each ability does when it fires (spawns projectiles, zones, orbits...). */
import { PALETTE } from '../../data/palette';
import type { AbilityId } from '../../data/types';
import { PASSIVE_NO_CAST, type AbilityCastFn } from '../../sim/castTypes';

/**
 * Mochi Ice Guard now recasts every 20-30 s instead of ~2.5 s, so each counter blast hits
 * ~8x harder to keep roughly the same damage per minute. Heal on trigger is unchanged.
 */
export const MOCHI_GUARD_BLAST_MULT = 8;

export const MOCHI_BRAWLER_CASTS = {
  whipped_knuckles: (r, { stats, ctx, damage, area, kb, count }) => {
    const punches = Math.min(4, count);
    for (let i = 0; i < punches; i++) {
      const sideSign = (r.knuckleToggle + i) % 2 === 0 ? 1 : -1;
      const delay = i * 0.08;
      const spawnPunch = (): void => {
        const aimNow = r.getAimAngle(ctx);
        r.meleeArcs.push({
          sourceId: 'whipped_knuckles',
          visualKind: 'knuckle',
          angle: aimNow + sideSign * 0.14,
          arcSpread: 1.15, // narrower, forward-protruding jab hitbox
          radius: area * 1.12,
          forwardOffset: 24,
          color: sideSign > 0 ? PALETTE.rose : PALETTE.cream,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          hitIds: new Set(),
          maxTargets: 2 + Math.min(1, ctx.stats.pierceBonus),
          healOnHit: 1,
          healOnKill: 2,
        });
      };
      if (delay === 0) {
        spawnPunch();
      } else {
        r.delayedCasts.push({ timer: delay, action: spawnPunch });
      }
    }
    r.knuckleToggle = (r.knuckleToggle + 1) % 2;
  },

  caramel_uppercut: (r, { stats, ctx, damage, area, kb, count }) => {
    const swings = Math.min(3, count);
    // Pull reaches just past the hit radius (area × 1.08): was max(area × 1.45, 130), ~20% shorter now.
    const pullRadius = Math.max(area * 1.15, 105);
    for (let i = 0; i < swings; i++) {
      const delay = i * 0.14;
      const spawnUppercut = (): void => {
        const aimNow = r.getAimAngle(ctx);
        // Slightly pull nearby mobs into melee range before delivering the heavy uppercut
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
            const pullDist = Math.min(28, dist - 30) * (1 - enemy.knockbackResist * 0.6);
            enemy.x += (dx / dist) * pullDist;
            enemy.y += (dy / dist) * pullDist;
          }
        }
        r.meleeArcs.push({
          sourceId: 'caramel_uppercut',
          visualKind: 'uppercut',
          angle: aimNow,
          arcSpread: 1.35,
          radius: area * 1.08,
          forwardOffset: 20,
          color: PALETTE.peachDark,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          hitIds: new Set(),
          maxTargets: 3 + Math.min(1, ctx.stats.pierceBonus),
          healOnHit: 2,
          healOnKill: 3,
          bonusCritChance: 0.1,
        });
        ctx.spawnRingParticle(ctx.player.x, ctx.player.y, PALETTE.peachDark, area * 0.78, 0.22);
        ctx.addScreenShake(2.6, 0.11);
      };
      if (delay === 0) {
        spawnUppercut();
      } else {
        r.delayedCasts.push({ timer: delay, action: spawnUppercut });
      }
    }
  },

  berry_dropkick: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const kicks = Math.min(4, count);
    for (let i = 0; i < kicks; i++) {
      const angle =
        kicks === 1 ? baseAngle : baseAngle + (i - (kicks - 1) / 2) * 0.28;
      r.projectiles.push({
        kind: 'dash',
        sourceId: 'berry_dropkick',
        color: PALETTE.coral,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(18, area * 0.72),
        damage,
        knockback: kb,
        pierceLeft: Math.max(3, pierce),
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 2.0,
        hitIds: new Set(),
        leaveTrail: true,
        trailTimer: 0.03,
      });
    }
  },

  tapioca_stomp: (r, { stats, ctx, baseAngle, p, damage, area, kb, count }) => {
    // Mochi Wrecking Ball (rolling_boulder): slams forward, rebounds back to Brawler, crushes foes twice
    const balls = Math.min(3, Math.max(1, count));
    for (let i = 0; i < balls; i++) {
      const offset = balls > 1 ? (i - (balls - 1) * 0.5) * 0.35 : 0;
      const angle = baseAngle + offset;
      const speed = Math.max(300, stats.speed || 340);
      r.boulders.push({
        sourceId: 'tapioca_stomp',
        variant: 'wrecking_ball',
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        speed,
        radius: Math.max(20, area * 0.32),
        maxRadius: Math.max(32, area * 0.48),
        color: PALETTE.lavenderDark,
        damage: damage * 1.1,
        knockback: kb * 1.2,
        age: 0,
        maxLife: Math.max(1.8, stats.duration || 2.1),
        rotation: angle,
        bouncesLeft: 1,
        bounceDamageBonus: 0.25,
        splitCount: 0,
        returnToPlayer: true,
        returning: false,
        stunDuration: 0.5,
        hitCooldowns: new Map(),
      });
    }
    ctx.spawnParticles(p.x, p.y, PALETTE.rose, 10, { speedMin: 50, speedMax: 140 });
  },

  dough_hook: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(0.85, (count - 1) * 0.22) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'boomerang',
        sourceId: 'dough_hook',
        spriteId: 'hook',
        color: PALETTE.rose,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(15, area * 0.7),
        damage,
        knockback: kb,
        pierceLeft: Math.max(2, pierce),
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 2.1,
        hitIds: new Set(),
        hitCooldowns: new Map(),
        pullRadius: Math.max(70, area * 2.4),
        pullStrength: 135,
      });
    }
  },

  jam_knuckle_aura: (r, { stats, ctx, damage, area, kb, count }) => {
    const orbitRadius = 64 * Math.sqrt(ctx.stats.areaMult);
    r.orbits = r.orbits.filter((o) => o.sourceId !== 'jam_knuckle_aura');
    r.orbits.push({
      sourceId: 'jam_knuckle_aura',
      visualKind: 'fist',
      color: PALETTE.roseDark,
      count,
      orbitRadius,
      itemRadius: Math.max(15, area * 0.85),
      angularSpeed: stats.speed / Math.max(30, orbitRadius),
      baseAngle: r.rand() * Math.PI * 2,
      damage,
      knockback: kb,
      age: 0,
      maxLife: stats.duration,
      hitCooldowns: new Map(),
    });
  },

  matcha_palm: (r, { ctx, damage, area, kb, count }) => {
    // Pressure-Point Mark (detonation_mark): stamps nearby foes with delayed chi-marks that pop + drop Berry Orbs
    const targets = r.pickTargetEnemies(ctx, Math.max(2, count + 1), 290);
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      r.marks.push({
        sourceId: 'matcha_palm',
        variant: 'pressure_point',
        enemyId: t.id,
        x: t.x,
        y: t.y,
        radius: Math.max(46, area * 1.45),
        color: PALETTE.mint,
        damage: damage * 1.35,
        knockback: kb,
        age: 0,
        fuseDuration: 1.2,
        detonated: false,
        lingerAge: 0,
        spawnVampOrb: true,
      });
      ctx.spawnRingParticle(t.x, t.y, PALETTE.mint, 26, 0.28);
    }
  },

  red_bean_smash: (r, { ctx, baseAngle, p, damage, area, kb, count }) => {
    const targets = r.pickTargetEnemies(ctx, count, 280);
    for (let i = 0; i < count; i++) {
      const t = targets[i];
      const tx = t
        ? t.x + (r.rand() - 0.5) * 16
        : p.x + Math.cos(baseAngle + (i - (count - 1) / 2) * 0.45) * 95;
      const ty = t
        ? t.y + (r.rand() - 0.5) * 16
        : p.y + Math.sin(baseAngle + (i - (count - 1) / 2) * 0.45) * 95;
      r.strikes.push({
        sourceId: 'red_bean_smash',
        visualKind: 'ground_slam',
        x: tx,
        y: ty,
        radius: area,
        color: PALETTE.coralDark,
        damage,
        knockback: kb,
        delay: 0.18 + i * 0.06,
        elapsed: 0,
        impacted: false,
        lingerTime: 0.35,
        screenShake: 2.2,
      });
    }
  },

  sesame_flurry: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const coneRad = 0.58;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const angle = baseAngle - coneRad / 2 + coneRad * t;
      r.projectiles.push({
        kind: 'linear',
        sourceId: 'sesame_flurry',
        spriteId: 'sesame',
        color: PALETTE.butter,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(8, area * 0.72),
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        maxRange: 340,
        rotation: angle,
        spinSpeed: 0,
        scale: 1.65,
        hitIds: new Set(),
      });
    }
  },

  syrup_counter: (r, { ctx, p, damage, area, kb }) => {
    // Mochi Guard Counter (counter_stance): arms elastic vampiric guard; taking damage or expiring fires haymaker shockwave
    r.counterStances = r.counterStances.filter((c) => c.sourceId !== 'syrup_counter');
    r.counterStances.push({
      sourceId: 'syrup_counter',
      variant: 'mochi_guard',
      color: PALETTE.peach,
      radius: Math.max(96, area * 1.2),
      damage: damage * 2.2 * MOCHI_GUARD_BLAST_MULT,
      knockback: kb * 1.4,
      age: 0,
      maxLife: 1.5,
      consumed: false,
      stunDuration: 0.7,
      healOnTrigger: Math.max(2, Math.round(p.maxHp * 0.02)),
      pullStrength: 85,
    });
    ctx.spawnRingParticle(p.x, p.y, PALETTE.peach, 40, 0.25);
  },

  sprinkle_chakram: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(0.95, (count - 1) * 0.26) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'boomerang',
        sourceId: 'sprinkle_chakram',
        spriteId: 'chakram',
        color: PALETTE.mint,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(14, area * 0.72),
        damage,
        knockback: kb,
        pierceLeft: Math.max(2, pierce),
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 15,
        scale: 2.0,
        hitIds: new Set(),
        hitCooldowns: new Map(),
      });
    }
  },

  mango_salsa_ring: (r, { stats, ctx, p, damage, count }) => {
    // Blood-Berry Tether (tether_link): latches crimson berry tether onto nearest Boss/Elite -> drains HP + Berry Orbs
    const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 340, r.queryBuf);
    const sorted = candidates
      .filter((e) => e.alive)
      .sort((a, b) => (b.isBoss ? 1e9 : b.isElite ? 1e6 : b.hp) - (a.isBoss ? 1e9 : a.isElite ? 1e6 : a.hp));
    const links = Math.min(2, Math.max(1, count));
    for (let i = 0; i < links && i < sorted.length; i++) {
      const t = sorted[i];
      r.tethers.push({
        sourceId: 'mango_salsa_ring',
        variant: 'vamp_drain',
        fromPlayer: true,
        toEnemyId: t.id,
        x1: p.x,
        y1: p.y,
        x2: t.x,
        y2: t.y,
        color: PALETTE.coral,
        damagePerTick: damage * 0.95,
        tickTimer: 0.1,
        tickInterval: 0.42,
        age: 0,
        maxLife: Math.max(3.2, stats.duration * 0.75),
        spawnVampOrb: true,
      });
    }
  },

  lychee_haymaker_wave: (r, { baseAngle, p, damage, area, kb, count }) => {
    // Phantom Afterimage (prism_relay echo-clone): leaves glowing mochi clone that mimics melee punch 0.4s later
    const clones = Math.min(2, Math.max(1, count));
    for (let i = 0; i < clones; i++) {
      const offset = (i - (clones - 1) * 0.5) * 32;
      const cx = p.x - Math.cos(baseAngle) * 18 + Math.cos(baseAngle + Math.PI / 2) * offset;
      const cy = p.y - Math.sin(baseAngle) * 18 + Math.sin(baseAngle + Math.PI / 2) * offset;
      r.prisms.push({
        sourceId: 'lychee_haymaker_wave',
        variant: 'afterimage',
        x: cx,
        y: cy,
        radius: Math.max(76, area * 1.35),
        color: PALETTE.rose,
        damage: damage * 1.4,
        knockback: kb * 1.15,
        age: 0,
        maxLife: 1.0,
        pulseTimer: 0.38,
        pulseInterval: 0.45,
        mimicAngle: baseAngle,
        mimicCritBonus: 0.15,
      });
    }
  },

  taro_seismic_line: (r, { baseAngle, p, damage, area, kb, count }) => {
    // Taro Leech Bats (rally_banner vamp-swarm): swirling pastel taro-berry bats that bite nearby foes & spawn heal orbs
    r.banners = r.banners.filter((b) => b.sourceId !== 'taro_seismic_line');
    r.banners.push({
      sourceId: 'taro_seismic_line',
      variant: 'leech_bats',
      x: p.x,
      y: p.y,
      radius: Math.max(135, area * 0.95),
      color: PALETTE.lavender,
      damage: damage * 0.8,
      knockback: kb * 0.5,
      age: 0,
      maxLife: 3.4,
      pulseTimer: 0.15,
      pulseInterval: 0.55,
      interceptProjectiles: false,
      drBonus: 0,
      orbitAngle: baseAngle,
      count: Math.min(6, Math.max(3, count + 1)),
    });
  },

  mochi_glaze_wraps: PASSIVE_NO_CAST,

  yuzu_adrenaline: PASSIVE_NO_CAST,
} satisfies Partial<Record<AbilityId, AbilityCastFn>>;
