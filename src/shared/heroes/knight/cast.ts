/** Knight: what each ability does when it fires (spawns projectiles, zones, orbits...). */
import { bigAoeAreaMult } from '../../data/abilities';
import { PALETTE } from '../../data/palette';
import type { AbilityId } from '../../data/types';
import { PASSIVE_NO_CAST, type AbilityCastFn } from '../../sim/castTypes';

export const KNIGHT_CASTS = {
  greatsword_cleave: (r, { stats, ctx, baseAngle, damage, area, kb, count }) => {
    const swings = Math.min(4, count);
    for (let i = 0; i < swings; i++) {
      const swingAngle = i % 2 === 0 ? baseAngle : baseAngle + Math.PI;
      const delay = i * 0.11;
      const spawnSwing = (): void => {
        r.meleeArcs.push({
          sourceId: 'greatsword_cleave',
          visualKind: 'greatsword',
          angle: swingAngle,
          arcSpread: 2.65, // ~152° wider melee arc
          radius: area,
          color: PALETTE.peach,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          hitIds: new Set(),
          maxTargets: 5 + Math.min(2, ctx.stats.pierceBonus),
        });
      };
      if (delay === 0) {
        spawnSwing();
      } else {
        r.delayedCasts.push({ timer: delay, action: spawnSwing });
      }
    }
  },

  orbiting_blades: (r, { stats, ctx, damage, area, kb, count }) => {
    const orbitRadius = 78 * Math.sqrt(ctx.stats.areaMult);
    r.orbits = r.orbits.filter((o) => o.sourceId !== 'orbiting_blades');
    r.orbits.push({
      sourceId: 'orbiting_blades',
      visualKind: 'blade',
      color: PALETTE.periwinkle,
      count,
      orbitRadius,
      itemRadius: Math.max(16, area * 0.85),
      angularSpeed: stats.speed / Math.max(30, orbitRadius),
      baseAngle: r.rand() * Math.PI * 2,
      damage,
      knockback: kb,
      age: 0,
      maxLife: stats.duration,
      hitCooldowns: new Map(),
    });
  },

  shield_bash: (r, { stats, ctx, p, damage, area, kb, count }) => {
    const bashes = Math.min(4, count);
    const tauntRadius = Math.max(area * 1.5, 185);
    // Wafer Aegis bash refreshes a modest personal shield barrier on cast (derived from recipe damage)
    const recipeDmg = stats.recipeDamage ?? stats.damage;
    ctx.grantShieldInRadius?.(p.x, p.y, 28, Math.max(6, Math.round(6 + recipeDmg * 0.12)), 4.5);
    for (let i = 0; i < bashes; i++) {
      const delay = i * 0.14;
      const spawnBash = (): void => {
        const aimNow = r.getAimAngle(ctx);
        r.meleeArcs.push({
          sourceId: 'shield_bash',
          visualKind: 'shield',
          angle: aimNow,
          arcSpread: 2.25, // ~129° wider frontline shield arc
          radius: area,
          color: PALETTE.babyBlue,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          hitIds: new Set(),
          maxTargets: 5 + Math.min(2, ctx.stats.pierceBonus),
          tauntDuration: 2.8,
        });
        ctx.tauntNearbyEnemies?.(ctx.player.x, ctx.player.y, tauntRadius, 2.8);
        ctx.addScreenShake(2.2, 0.1);
      };
      if (delay === 0) {
        spawnBash();
      } else {
        r.delayedCasts.push({ timer: delay, action: spawnBash });
      }
    }
  },

  shockwave_stomp: (r, { stats, ctx, p, damage, kb }) => {
    r.novas.push({
      sourceId: 'shockwave_stomp',
      x: p.x,
      y: p.y,
      maxRadius: stats.area * bigAoeAreaMult(ctx.stats.areaMult),
      currentRadius: 14,
      color: PALETTE.butter,
      ringColor: PALETTE.cream,
      damage,
      knockback: kb,
      age: 0,
      maxLife: stats.duration,
      hitIds: new Set(),
      followPlayer: true,
      killsThisCast: 0,
      lifestealAwarded: false,
    });
    ctx.addScreenShake(3.2, 0.14);
    ctx.spawnParticles(p.x, p.y, PALETTE.butter, 12, {
      speedMin: 70,
      speedMax: 165,
    });
  },

  spinning_axe: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const spread = count > 1 ? Math.min(1.1, (count - 1) * 0.28) : 0;
    for (let i = 0; i < count; i++) {
      const angle =
        count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
      r.projectiles.push({
        kind: 'boomerang',
        sourceId: 'spinning_axe',
        spriteId: 'axe',
        color: PALETTE.coral,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(16, area * 0.75),
        damage,
        knockback: kb,
        pierceLeft: pierce,
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 15,
        scale: 2.2,
        hitIds: new Set(),
        hitCooldowns: new Map(),
      });
    }
  },

  chain_flail: (r, { stats, ctx, baseAngle, damage, area, kb, count }) => {
    const orbitRadius = 94 * Math.sqrt(ctx.stats.areaMult);
    r.orbits = r.orbits.filter((o) => o.sourceId !== 'chain_flail');
    r.orbits.push({
      sourceId: 'chain_flail',
      visualKind: 'flail',
      color: PALETTE.slateLight,
      count,
      orbitRadius,
      itemRadius: Math.max(18, area * 0.8),
      angularSpeed: (stats.speed * 1.15) / Math.max(30, orbitRadius),
      baseAngle,
      damage,
      knockback: kb,
      age: 0,
      maxLife: stats.duration,
      hitCooldowns: new Map(),
    });
  },

  ground_slam: (r, { stats, baseAngle, p, damage, area, kb, count }) => {
    for (let i = 0; i < count; i++) {
      const dist = 76 + i * (area * 0.95);
      const sx = p.x + Math.cos(baseAngle) * dist;
      const sy = p.y + Math.sin(baseAngle) * dist;
      r.strikes.push({
        sourceId: 'ground_slam',
        visualKind: 'ground_slam',
        x: sx,
        y: sy,
        radius: area,
        color: PALETTE.peachDark,
        damage,
        knockback: kb,
        delay: 0.1 + i * 0.12,
        elapsed: 0,
        impacted: false,
        lingerTime: stats.duration,
        screenShake: 3.5,
      });
    }
  },

  holy_hammer: (r, { stats, ctx, baseAngle, p, damage, area, kb, count }) => {
    const targets = r.pickTargetEnemies(ctx, count, 380);
    for (let i = 0; i < count; i++) {
      const t = targets[i];
      const hx = t
        ? t.x + (r.rand() - 0.5) * 18
        : p.x + Math.cos(baseAngle + i * 1.2) * 120;
      const hy = t
        ? t.y + (r.rand() - 0.5) * 18
        : p.y + Math.sin(baseAngle + i * 1.2) * 120;
      r.strikes.push({
        sourceId: 'holy_hammer',
        visualKind: 'holy_hammer',
        spriteId: 'hammer',
        x: hx,
        y: hy,
        radius: area,
        color: PALETTE.butterLight,
        damage,
        knockback: kb,
        delay: 0.34 + i * 0.11,
        elapsed: 0,
        impacted: false,
        lingerTime: stats.duration,
        screenShake: 3.0,
      });
    }
  },

  spear_thrust: (r, { stats, ctx, damage, area, kb, count }) => {
    const thrusts = Math.min(5, count);
    const reach = 175 * ctx.stats.areaMult;
    for (let i = 0; i < thrusts; i++) {
      const delay = i * 0.085;
      const angleOffset = thrusts === 1 ? 0 : (i - (thrusts - 1) / 2) * 0.16;
      const spawnThrust = (): void => {
        const aimNow = r.getAimAngle(ctx) + angleOffset;
        r.beams.push({
          sourceId: 'spear_thrust',
          spriteId: 'spear',
          x: ctx.player.x,
          y: ctx.player.y,
          angle: aimNow,
          length: reach,
          width: area,
          color: PALETTE.mint,
          coreColor: PALETTE.cream,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          hitIds: new Set(),
          secondTickDone: true,
          afterglowDone: true,
        });
      };
      if (delay === 0) {
        spawnThrust();
      } else {
        r.delayedCasts.push({ timer: delay, action: spawnThrust });
      }
    }
  },

  blade_dash: (r, { stats, baseAngle, p, damage, area, kb, count, pierce }) => {
    const dashes = Math.min(5, count);
    const spread = dashes > 1 ? Math.min(0.85, (dashes - 1) * 0.28) : 0;
    for (let i = 0; i < dashes; i++) {
      const angle =
        dashes === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (dashes - 1);
      r.projectiles.push({
        kind: 'dash',
        sourceId: 'blade_dash',
        color: PALETTE.rose,
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * stats.speed,
        vy: Math.sin(angle) * stats.speed,
        speed: stats.speed,
        radius: Math.max(20, area * 0.8),
        damage,
        knockback: kb,
        pierceLeft: Math.max(3, pierce),
        age: 0,
        maxLife: stats.duration,
        rotation: angle,
        spinSpeed: 0,
        scale: 2.2,
        hitIds: new Set(),
        leaveTrail: true,
        trailTimer: 0,
      });
    }
  },

  gingerbread_sentry: (r, { stats, ctx, baseAngle, p, damage, area, kb, count, level }) => {
    // Waffle Rally Banner (rally_banner): intercepts enemy projectiles + grants nearby allies +15% DR
    const maxBanners = Math.min(2, Math.max(1, count));
    while (r.banners.filter((b) => b.variant === 'banner').length >= maxBanners) {
      const idx = r.banners.findIndex((b) => b.variant === 'banner');
      if (idx >= 0) r.banners.splice(idx, 1);
      else break;
    }
    const bx = p.x + Math.cos(baseAngle) * 34;
    const by = p.y + Math.sin(baseAngle) * 34;
    r.banners.push({
      sourceId: 'gingerbread_sentry',
      variant: 'banner',
      x: bx,
      y: by,
      radius: Math.max(110, area * 2.2),
      color: PALETTE.peachDark,
      damage: damage * 0.9,
      knockback: kb * 1.1,
      age: 0,
      maxLife: Math.max(7.5, stats.duration || 9.0),
      pulseTimer: 0.25,
      pulseInterval: 1.0,
      interceptProjectiles: true,
      interceptsLeft: 6 + level,
      drBonus: 0.15,
      orbitAngle: 0,
      count: 1,
    });
    ctx.spawnRingParticle(bx, by, PALETTE.butter, 65, 0.35);
  },

  waffle_bulwark: (r, { stats, ctx, baseAngle, p, damage, area, kb }) => {
    // Nougat Barricade (tripwire_trap barricade): physical candy wall ahead of Knight blocking/bouncing mobs & shots
    const halfSpan = Math.max(56, area * 0.85);
    const perp = baseAngle + Math.PI / 2;
    const cx = p.x + Math.cos(baseAngle) * 72;
    const cy = p.y + Math.sin(baseAngle) * 72;
    r.tripwires = r.tripwires.filter((t) => t.sourceId !== 'waffle_bulwark');
    r.tripwires.push({
      sourceId: 'waffle_bulwark',
      variant: 'barricade',
      x1: cx - Math.cos(perp) * halfSpan,
      y1: cy - Math.sin(perp) * halfSpan,
      x2: cx + Math.cos(perp) * halfSpan,
      y2: cy + Math.sin(perp) * halfSpan,
      radius: 22,
      color: PALETTE.peachDark,
      damage: damage * 1.1,
      knockback: Math.max(220, kb * 1.6),
      age: 0,
      maxLife: Math.max(4.5, stats.duration || 5.5),
      triggered: false,
      hitCooldowns: new Map(),
    });
    ctx.spawnRingParticle(cx, cy, PALETTE.butter, 42, 0.25);
  },

  choco_bell_chime: (r, { ctx, p, damage, area, kb }) => {
    // Riposte Parry (counter_stance): golden wafer parry stance -> absorbing hit or expiring fires 360° golden counter-slash
    r.counterStances = r.counterStances.filter((c) => c.sourceId !== 'choco_bell_chime');
    r.counterStances.push({
      sourceId: 'choco_bell_chime',
      variant: 'riposte',
      color: PALETTE.butter,
      radius: Math.max(115, area * 0.8),
      damage: damage * 1.9,
      knockback: Math.max(220, kb * 1.5),
      age: 0,
      maxLife: 0.6,
      consumed: false,
      stunDuration: 0.85,
      healOnTrigger: 0,
    });
    ctx.spawnRingParticle(p.x, p.y, PALETTE.butter, 42, 0.25);
  },

  caramel_lance_volley: (r, { stats, baseAngle, p, damage, area, kb, count }) => {
    // Rolling Jawbreaker (rolling_boulder): gigantic caramel boulder crushing mobs & growing per hit
    const bouldersToRoll = Math.min(3, Math.max(1, Math.ceil(count / 2)));
    for (let i = 0; i < bouldersToRoll; i++) {
      const offset = bouldersToRoll > 1 ? (i - (bouldersToRoll - 1) * 0.5) * 0.34 : 0;
      const angle = baseAngle + offset;
      const speed = Math.max(250, (stats.speed || 280) * 0.85);
      r.boulders.push({
        sourceId: 'caramel_lance_volley',
        variant: 'boulder',
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        speed,
        radius: Math.max(24, area * 1.15),
        maxRadius: Math.max(46, area * 2.1),
        color: PALETTE.butterDark,
        damage: damage * 1.35,
        knockback: Math.max(210, kb * 1.6),
        age: 0,
        maxLife: Math.max(2.4, stats.duration || 2.8),
        rotation: angle,
        bouncesLeft: 0,
        bounceDamageBonus: 0.08,
        splitCount: 0,
        hitCooldowns: new Map(),
      });
    }
  },

  sponge_cake_padding: PASSIVE_NO_CAST,

  nougat_gauntlets: PASSIVE_NO_CAST,
} satisfies Partial<Record<AbilityId, AbilityCastFn>>;
