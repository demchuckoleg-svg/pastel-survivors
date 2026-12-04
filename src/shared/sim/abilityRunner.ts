import { ABILITIES, getAbilityStatsAtLevel } from '../data/abilities';
import {
  ABILITY_FLAVORS,
  bakeCakeStackIntoStats,
  getFlavorMult,
  getFusionFlavors,
  getFusionSugarRatio,
  getSugarRatio,
} from '../data/cakeStack';
import { PALETTE } from '../data/palette';
import { applyAbilityTempo } from '../data/tempo';
import { SYNERGIES, getEvolutionBranchDef } from '../data/synergies';
import type {
  AbilityId,
  AbilityStats,
  ClassId,
  CombatSourceId,
  EvolutionBranchDef,
  SynergyId,
} from '../data/types';
import { pointToSegmentDistSq } from './math';
import type { SpatialHash } from './spatialHash';
import type {
  AbilityRenderState,
  ActiveAbilitySlot,
  ActiveBeam,
  ActiveChainArc,
  ActiveCounterStance,
  ActiveDetonationMark,
  ActiveGroundTrail,
  ActiveMeleeArc,
  ActiveNova,
  ActiveOrbitGroup,
  ActivePrismRelay,
  ActiveProjectile,
  ActiveRallyBanner,
  ActiveRollingBoulder,
  ActiveStrikeOrRain,
  ActiveTetherLink,
  ActiveTotem,
  ActiveTripwireTrap,
  ActiveTurret,
  ActiveZone,
  AimMode,
  ComputedPlayerStats,
  DamageOptions,
  EnemyEntity,
  ParticleBurstOptions,
  PlayerId,
} from './types';
import { updateProjectiles } from './entities/projectiles';
import { updateBeams, updateNovas, updateChainArcs } from './entities/beams';
import { updateOrbits } from './entities/orbits';
import { updateMeleeArcs, updateStrikes, updateCounterStances, fireCounterShockwave } from './entities/melee';
import { updateTurrets, updateTotems, updatePrisms, updateBanners } from './entities/placed';
import { updateTrails, updateZones, updateMarks, updateTethers, updateTripwires, updateBoulders } from './entities/ground';
import { ABILITY_CASTS, FUSION_CASTS } from '../heroes/castRegistry';

export interface CombatContext {
  player: {
    id: PlayerId;
    heroId: ClassId;
    x: number;
    y: number;
    aimAngle: number;
    facingLeft: boolean;
    hp: number;
    maxHp: number;
  };
  stats: ComputedPlayerStats;
  aimMode: AimMode;
  spatialHash: SpatialHash<EnemyEntity>;
  enemies: readonly EnemyEntity[];
  viewportWidth: number;
  viewportHeight: number;
  damageEnemy: (enemy: EnemyEntity, rawDamage: number, opts?: DamageOptions) => boolean;
  tauntNearbyEnemies?: (
    x: number,
    y: number,
    radius: number,
    durationSec: number,
    toPoint?: boolean
  ) => number;
  healPlayer: (amount: number) => void;
  spawnVampOrb?: (fromX: number, fromY: number, healAmount: number) => void;
  getLowestHpAlly?: () => { id: PlayerId; x: number; y: number } | null;
  getAllyPosition?: (id: PlayerId) => { x: number; y: number } | null;
  healAlliesInRadius?: (
    x: number,
    y: number,
    radius: number,
    amount: number,
    allowOverhealShield?: boolean,
    /** Heal zones: one heal per player per `stackKey` per `stackWindowSec`, so overlapping pools of the same kind don't stack. */
    stackKey?: string,
    stackWindowSec?: number
  ) => number;
  grantShieldInRadius?: (
    x: number,
    y: number,
    radius: number,
    shieldAmount: number,
    durationSec: number
  ) => number;
  grantHasteInRadius?: (x: number, y: number, radius: number, durationSec: number) => number;
  grantStarlightInRadius?: (x: number, y: number, radius: number, durationSec: number) => number;
  grantTotemRegenInRadius?: (x: number, y: number, radius: number, durationSec: number) => number;
  spawnParticles: (
    x: number,
    y: number,
    color: string,
    count: number,
    opts?: ParticleBurstOptions
  ) => void;
  spawnRingParticle: (x: number, y: number, color: string, maxRadius: number, duration?: number) => void;
  spawnFloatingText: (
    x: number,
    y: number,
    text: string,
    color: string,
    isCrit?: boolean
  ) => void;
  addScreenShake: (intensity: number, durationSec: number) => void;
  onAbilityFired?: (
    abilityId: CombatSourceId,
    isSynergy: boolean,
    color: string,
    isDoubleCast: boolean,
    aimAngle: number
  ) => void;
  allocProjectileNetId?: () => number;
  onProjectileSpawned?: (proj: ActiveProjectile, netId: number) => void;
  onProjectileMoved?: (proj: ActiveProjectile, netId: number) => void;
  onProjectileDespawned?: (netId: number, x: number, y: number) => void;
}

export interface DelayedCast {
  timer: number;
  action: () => void;
}


export class AbilityRunner {
  /** Uniform [0, 1) source; the sim passes its seeded RNG so runs are reproducible. */
  /** @internal */ readonly rand: () => number;

  constructor(rand: () => number = Math.random) {
    this.rand = rand;
  }

  /** @internal */ projectiles: ActiveProjectile[] = [];
  /** @internal */ beams: ActiveBeam[] = [];
  /** @internal */ novas: ActiveNova[] = [];
  /** @internal */ orbits: ActiveOrbitGroup[] = [];
  /** @internal */ meleeArcs: ActiveMeleeArc[] = [];
  /** @internal */ strikes: ActiveStrikeOrRain[] = [];
  /** @internal */ chainArcs: ActiveChainArc[] = [];
  /** @internal */ turrets: ActiveTurret[] = [];
  /** @internal */ trails: ActiveGroundTrail[] = [];
  /** @internal */ zones: ActiveZone[] = [];
  /** @internal */ totems: ActiveTotem[] = [];
  /** @internal */ prisms: ActivePrismRelay[] = [];
  /** @internal */ marks: ActiveDetonationMark[] = [];
  /** @internal */ tethers: ActiveTetherLink[] = [];
  /** @internal */ tripwires: ActiveTripwireTrap[] = [];
  /** @internal */ boulders: ActiveRollingBoulder[] = [];
  /** @internal */ banners: ActiveRallyBanner[] = [];
  /** @internal */ counterStances: ActiveCounterStance[] = [];
  /** @internal */ delayedCasts: DelayedCast[] = [];

  /** Source tag for damage dealt right now (read by the sim's damageEnemy for telemetry). */
  public currentSourceId: string | undefined = undefined;

  private castCounter = 0;
  /** @internal */ knuckleToggle = 0;
  /** @internal */ readonly queryBuf: EnemyEntity[] = [];
  private readonly replicatedProjectiles = new Map<number, ActiveProjectile>();
  private readonly seenNetIdsBuf = new Set<number>();

  public reset(): void {
    this.projectiles.length = 0;
    this.beams.length = 0;
    this.novas.length = 0;
    this.orbits.length = 0;
    this.meleeArcs.length = 0;
    this.strikes.length = 0;
    this.chainArcs.length = 0;
    this.turrets.length = 0;
    this.trails.length = 0;
    this.zones.length = 0;
    this.totems.length = 0;
    this.prisms.length = 0;
    this.marks.length = 0;
    this.tethers.length = 0;
    this.tripwires.length = 0;
    this.boulders.length = 0;
    this.banners.length = 0;
    this.counterStances.length = 0;
    this.delayedCasts.length = 0;
    this.castCounter = 0;
    this.knuckleToggle = 0;
    this.replicatedProjectiles.clear();
    this.seenNetIdsBuf.clear();
  }

  /**
   * Returns all currently replicated projectile netIds + last positions and clears the map
   * (used when a player is removed mid-match so clients cleanly despawn their projectiles).
   */
  public drainReplicatedProjectiles(): Array<{ netId: number; x: number; y: number }> {
    const out: Array<{ netId: number; x: number; y: number }> = [];
    for (const [netId, proj] of this.replicatedProjectiles) {
      out.push({ netId, x: proj.x, y: proj.y });
    }
    this.replicatedProjectiles.clear();
    return out;
  }

  public getActiveTotems(): readonly ActiveTotem[] {
    return this.totems;
  }

  /**
   * While the owner is downed the runner doesn't update, so placed totems would never expire.
   * Age them (no pulses or bolts) so a downed Alchemist's totems run out on schedule.
   */
  public ageTotemsWhileDowned(dt: number): void {
    for (let i = this.totems.length - 1; i >= 0; i--) {
      const t = this.totems[i];
      t.age += dt;
      if (t.age >= t.maxLife) this.totems.splice(i, 1);
    }
  }

  /**
   * Checks if the player has an active Counter Stance (Knight Riposte Parry / Mochi Guard Counter).
   * If so, consumes it, negates the incoming hit, and unleashes the counter shockwave immediately.
   */
  public tryTriggerCounterStance(ctx: CombatContext): boolean {
    for (let i = this.counterStances.length - 1; i >= 0; i--) {
      const c = this.counterStances[i];
      this.currentSourceId = c.sourceId;
      if (c.consumed) continue;
      c.consumed = true;
      this.counterStances.splice(i, 1);
      fireCounterShockwave(this, c, ctx, true);
      return true;
    }
    return false;
  }

  /**
   * Returns the highest active Rally Banner damage-reduction bonus (0..0.25) covering world position (x, y).
   */
  public getBannerDrBonusAt(x: number, y: number): number {
    let best = 0;
    for (let i = 0; i < this.banners.length; i++) {
      const b = this.banners[i];
      this.currentSourceId = b.sourceId;
      if (b.drBonus <= best) continue;
      const dx = x - b.x;
      const dy = y - b.y;
      if (dx * dx + dy * dy <= b.radius * b.radius) {
        best = b.drBonus;
      }
    }
    return best;
  }

  /**
   * Checks if an incoming enemy projectile at (x, y, radius) is intercepted by an active
   * Rally Banner or Candy Barricade. Boss projectiles always pass through; banners consume
   * one intercept charge per deleted shot.
   */
  public tryInterceptEnemyProjectile(
    x: number,
    y: number,
    projRadius: number,
    fromBoss = false
  ): boolean {
    if (fromBoss) return false;
    for (let i = 0; i < this.banners.length; i++) {
      const b = this.banners[i];
      this.currentSourceId = b.sourceId;
      if (!b.interceptProjectiles) continue;
      if (b.interceptsLeft !== undefined && b.interceptsLeft <= 0) continue;
      const dx = x - b.x;
      const dy = y - b.y;
      const r = b.radius + projRadius;
      if (dx * dx + dy * dy <= r * r) {
        if (b.interceptsLeft !== undefined) b.interceptsLeft--;
        return true;
      }
    }
    for (let i = 0; i < this.tripwires.length; i++) {
      const t = this.tripwires[i];
      if (t.variant !== 'barricade' || t.triggered) continue;
      const dSq = pointToSegmentDistSq(x, y, t.x1, t.y1, t.x2, t.y2);
      const r = t.radius + projRadius;
      if (dSq <= r * r) {
        return true;
      }
    }
    return false;
  }

  /**
   * Removes persistent orbit/turret/totem instances belonging to consumed base abilities
   * upon Synergy Evolution so the evolved effect replaces them cleanly.
   */
  public clearEffectsForAbility(abilityId: AbilityId): void {
    this.orbits = this.orbits.filter((o) => o.sourceId !== abilityId);
    this.turrets = this.turrets.filter((t) => t.sourceId !== abilityId);
    this.totems = this.totems.filter((t) => t.sourceId !== abilityId);
    this.prisms = this.prisms.filter((p) => p.sourceId !== abilityId);
    this.tethers = this.tethers.filter((t) => t.sourceId !== abilityId);
    this.tripwires = this.tripwires.filter((t) => t.sourceId !== abilityId);
    this.banners = this.banners.filter((b) => b.sourceId !== abilityId);
    this.counterStances = this.counterStances.filter((c) => c.sourceId !== abilityId);
  }

  /**
   * Triggers a Retribution Aegis defensive shockwave centered on the player.
   */
  public triggerRetributionShockwave(ctx: CombatContext): void {
    const area = 132 * ctx.stats.areaMult;
    const damage = 36 * ctx.stats.damageMult;
    this.novas.push({
      sourceId: 'retribution_aegis',
      x: ctx.player.x,
      y: ctx.player.y,
      maxRadius: area,
      currentRadius: 12,
      color: PALETTE.coral,
      ringColor: PALETTE.cream,
      damage,
      knockback: 250 * ctx.stats.knockbackMult,
      age: 0,
      maxLife: 0.38,
      hitIds: new Set<number>(),
      followPlayer: true,
      killsThisCast: 0,
      lifestealAwarded: false,
    });
    ctx.spawnParticles(ctx.player.x, ctx.player.y, PALETTE.coral, 16, {
      speedMin: 90,
      speedMax: 210,
    });
    ctx.addScreenShake(4.5, 0.16);
  }

  public addChainArc(
    points: Array<{ x: number; y: number }>,
    color: string,
    maxLife = 0.24,
    lineWidth = 3.5
  ): void {
    if (points.length < 2) return;
    this.chainArcs.push({ sourceId: this.currentSourceId, points, color, age: 0, maxLife, lineWidth });
  }

  /**
   * Ticks all active ability slots and dedicated fusion slots, fires ready abilities/synergies,
   * and updates all active projectiles, beams, novas, orbits, melee arcs, strikes, turrets, trails, zones, and totems.
   */
  public update(
    dt: number,
    slots: ActiveAbilitySlot[],
    ctx: CombatContext,
    fusionSlots?: ActiveAbilitySlot[]
  ): void {
    this.currentSourceId = undefined;
    // 1. Tick slot cooldowns and execute ready casts (main abilities + dedicated fusion slots)
    const tickSlotList = (list: ActiveAbilitySlot[]): void => {
      for (let i = 0; i < list.length; i++) {
        const slot = list[i];
        if (slot.kind === 'ability') {
          const def = ABILITIES[slot.id as AbilityId];
          if (def.behavior === 'passive') continue;
        }
        slot.cooldownTimer -= dt;
        if (slot.cooldownTimer <= 0) {
          if (slot.kind === 'ability') {
            const def = ABILITIES[slot.id as AbilityId];
            // Cake Stack layers 1 & 3 + Overcharge baked into this cast's per-hit damage
            const stats = applyAbilityTempo(
              bakeCakeStackIntoStats(
                getAbilityStatsAtLevel(def, slot.level),
                ctx.stats.sugar,
                getSugarRatio(def),
                getFlavorMult(ctx.stats.flavorPools, [ABILITY_FLAVORS[def.id]]),
                slot.overcharge ?? 0
              )
            );
            const effectiveCd = Math.max(0.14, stats.cooldown * ctx.stats.cooldownMult);
            slot.cooldownTimer = effectiveCd;
            this.currentSourceId = def.id;
            this.castWithMirageBell(ctx, def.id, false, def.color, (aimAngle, runCtx) =>
              this.executeAbility(def.id, stats, runCtx, aimAngle, slot.level)
            );
          } else {
            const synId = slot.id as SynergyId;
            const branch = getEvolutionBranchDef(slot.branchId ?? synId);
            const [partA, partB] = SYNERGIES[synId].requires;
            const stats = applyAbilityTempo(
              bakeCakeStackIntoStats(
                branch.evolvedSpec.stats,
                ctx.stats.sugar,
                getFusionSugarRatio(ABILITIES[partA], ABILITIES[partB], branch.id),
                getFlavorMult(ctx.stats.flavorPools, getFusionFlavors([partA, partB])),
                slot.overcharge ?? 0
              )
            );
            const effectiveCd = Math.max(0.14, stats.cooldown * ctx.stats.cooldownMult);
            slot.cooldownTimer = effectiveCd;
            this.currentSourceId = branch.id;
            this.castWithMirageBell(ctx, branch.id, true, branch.color, (aimAngle, runCtx) =>
              this.executeSynergy(synId, branch, stats, runCtx, aimAngle)
            );
          }
        }
      }
    };
    tickSlotList(slots);
    if (fusionSlots && fusionSlots.length > 0) {
      tickSlotList(fusionSlots);
    }

    // 2. Tick delayed casts (double-casts, staggered follow-ups, multi-ring waves)
    for (let i = this.delayedCasts.length - 1; i >= 0; i--) {
      const d = this.delayedCasts[i];
      d.timer -= dt;
      if (d.timer <= 0) {
        this.delayedCasts.splice(i, 1);
        d.action();
      }
    }

    // 3. Update all active combat subsystems
    updateProjectiles(this, dt, ctx);
    updateBeams(this, dt, ctx);
    updateNovas(this, dt, ctx);
    updateOrbits(this, dt, ctx);
    updateMeleeArcs(this, dt, ctx);
    updateStrikes(this, dt, ctx);
    updateChainArcs(this, dt);
    updateTurrets(this, dt, ctx);
    updateTrails(this, dt, ctx);
    updateZones(this, dt, ctx);
    updateTotems(this, dt, ctx);
    updatePrisms(this, dt, ctx);
    updateMarks(this, dt, ctx);
    updateTethers(this, dt, ctx);
    updateTripwires(this, dt, ctx);
    updateBoulders(this, dt, ctx);
    updateBanners(this, dt, ctx);
    updateCounterStances(this, dt, ctx);

    this.currentSourceId = undefined;

    // 4. Reconcile authoritative projectile replication events (co-op server only)
    if (ctx.onProjectileSpawned && ctx.allocProjectileNetId) {
      this.reconcileReplicatedProjectiles(ctx);
    }
  }

  private reconcileReplicatedProjectiles(ctx: CombatContext): void {
    const allocNetId = ctx.allocProjectileNetId!;
    const onSpawned = ctx.onProjectileSpawned!;
    const onMoved = ctx.onProjectileMoved;
    const onDespawned = ctx.onProjectileDespawned;

    this.seenNetIdsBuf.clear();

    for (let i = 0; i < this.projectiles.length; i++) {
      const proj = this.projectiles[i];
      this.currentSourceId = proj.sourceId;
      if (proj.netId === undefined) {
        const netId = allocNetId();
        proj.netId = netId;
        proj.netX = proj.x;
        proj.netY = proj.y;
        proj.netVx = proj.vx;
        proj.netVy = proj.vy;
        proj.netAge = proj.age;
        this.replicatedProjectiles.set(netId, proj);
        this.seenNetIdsBuf.add(netId);
        onSpawned(proj, netId);
      } else {
        this.seenNetIdsBuf.add(proj.netId);
        if (onMoved) {
          const elapsed = proj.age - (proj.netAge ?? proj.age);
          const expectedX = (proj.netX ?? proj.x) + (proj.netVx ?? proj.vx) * elapsed;
          const expectedY = (proj.netY ?? proj.y) + (proj.netVy ?? proj.vy) * elapsed;
          const posErrSq = (proj.x - expectedX) ** 2 + (proj.y - expectedY) ** 2;
          const velErrSq =
            (proj.vx - (proj.netVx ?? proj.vx)) ** 2 + (proj.vy - (proj.netVy ?? proj.vy)) ** 2;

          // Emit a compact trajectory correction when a homing/boomerang/ricochet/dash projectile
          // deviates by > 8px from linear extrapolation or changes velocity by > 15 px/s.
          if (posErrSq > 64 || velErrSq > 225) {
            proj.netX = proj.x;
            proj.netY = proj.y;
            proj.netVx = proj.vx;
            proj.netVy = proj.vy;
            proj.netAge = proj.age;
            onMoved(proj, proj.netId);
          }
        }
      }
    }

    for (const [netId, proj] of this.replicatedProjectiles) {
      if (!this.seenNetIdsBuf.has(netId)) {
        this.replicatedProjectiles.delete(netId);
        onDespawned?.(netId, proj.x, proj.y);
      }
    }
  }

  private castWithMirageBell(
    ctx: CombatContext,
    abilityId: CombatSourceId,
    isSynergy: boolean,
    color: string,
    castFn: (aimAngle: number, runCtx: CombatContext) => void
  ): void {
    const aimAngle = this.getAimAngle(ctx);
    castFn(aimAngle, ctx);
    ctx.onAbilityFired?.(abilityId, isSynergy, color, false, aimAngle);
    this.castCounter++;
    // Whipped Mirage Bell: every 6th weapon activation triggers a non-recursive echo cast at 60% damage.
    if (ctx.stats.hasWhippedMirageBell && this.castCounter % 6 === 0) {
      this.delayedCasts.push({
        timer: 0.14,
        action: () => {
          const echoAimAngle = this.getAimAngle(ctx);
          const echoCtx: CombatContext = {
            ...ctx,
            stats: {
              ...ctx.stats,
              damageMult: ctx.stats.damageMult * 0.6,
            },
          };
          castFn(echoAimAngle, echoCtx);
          ctx.onAbilityFired?.(abilityId, isSynergy, color, true, echoAimAngle);
          ctx.spawnRingParticle(ctx.player.x, ctx.player.y, PALETTE.creamDark, 38, 0.25);
        },
      });
    }
  }

  // ==========================================================================
  // TARGETING HELPERS
  // ==========================================================================

  /** @internal */ getAimAngle(ctx: CombatContext, maxRange = 460): number {
    if (ctx.aimMode === 'mouse') {
      return ctx.player.aimAngle;
    }
    const nearest = ctx.spatialHash.findNearest(
      ctx.player.x,
      ctx.player.y,
      maxRange,
      (e) => e.alive
    );
    if (nearest) {
      return Math.atan2(nearest.y - ctx.player.y, nearest.x - ctx.player.x);
    }
    return ctx.player.aimAngle;
  }

  /** @internal */ pickTargetEnemies(
    ctx: CombatContext,
    count: number,
    maxRange = 420
  ): EnemyEntity[] {
    const candidates = ctx.spatialHash.queryRadius(
      ctx.player.x,
      ctx.player.y,
      maxRange,
      this.queryBuf
    );
    const alive: EnemyEntity[] = [];
    for (let i = 0; i < candidates.length; i++) {
      if (candidates[i].alive) alive.push(candidates[i]);
    }
    if (alive.length === 0) return [];

    // Sort by distance ascending so nearest threats are prioritized, with variety
    alive.sort((a, b) => {
      const da = (a.x - ctx.player.x) ** 2 + (a.y - ctx.player.y) ** 2;
      const db = (b.x - ctx.player.x) ** 2 + (b.y - ctx.player.y) ** 2;
      return da - db;
    });

    const picked: EnemyEntity[] = [];
    for (let i = 0; i < count; i++) {
      picked.push(alive[i % alive.length]);
    }
    return picked;
  }

  // ==========================================================================
  // EXECUTION FOR ALL 30 BASE ABILITIES (EXHAUSTIVE)
  // ==========================================================================

  private executeAbility(
    id: AbilityId,
    stats: AbilityStats,
    ctx: CombatContext,
    baseAngle: number,
    level: number
  ): void {
    const p = ctx.player;
    const damage = stats.damage * ctx.stats.damageMult;
    const area = stats.area * ctx.stats.areaMult;
    const kb = (stats.knockback ?? 0) * ctx.stats.knockbackMult;
    const count = Math.max(1, stats.count + Math.min(1, Math.max(0, ctx.stats.projectileBonus)));
    const pierceBonus = Math.min(2, Math.max(0, ctx.stats.pierceBonus));
    const rawPierce = stats.pierce >= 999 ? 3 : Math.max(0, Math.floor(stats.pierce * 0.65));
    const pierce =
      ctx.player.heroId === 'ranger'
        ? Math.min(2, Math.max(0, Math.floor(rawPierce * 0.65) + Math.min(1, pierceBonus)))
        : rawPierce + pierceBonus;

    // Per-hero cast code lives in src/shared/heroes/<hero>/cast.ts / fusionCast.ts.
    ABILITY_CASTS[id](this, { id, level, stats, ctx, baseAngle, p, damage, area, kb, count, pierce, pierceBonus, rawPierce });
  }

  // ==========================================================================
  // EXECUTION FOR ALL 20 EVOLVED SYNERGIES (40 BRANCHING FORKS)
  // ==========================================================================

  private executeSynergy(
    id: SynergyId,
    branch: EvolutionBranchDef,
    stats: AbilityStats,
    ctx: CombatContext,
    baseAngle: number
  ): void {
    const projStart = this.projectiles.length;
    const beamStart = this.beams.length;
    const novaStart = this.novas.length;
    const orbitStart = this.orbits.length;
    const zoneStart = this.zones.length;
    const meleeStart = this.meleeArcs.length;
    const strikeStart = this.strikes.length;

    this.executeSynergyCore(id, branch, stats, ctx, baseAngle);

    // Stamp exact branchId & distinct branch color onto newly spawned effects
    // so co-op binary replication and client renderers display the chosen fork accurately.
    for (let i = projStart; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      pr.sourceId = branch.id;
      pr.color = branch.color;
      if (branch.branch === 'B' && branch.role === 'BOSS') {
        pr.armorShredDuration = Math.max(pr.armorShredDuration ?? 0, 3.5);
        pr.armorShredBonus = Math.max(pr.armorShredBonus ?? 0, 0.25);
        pr.bonusCritChance = Math.max(pr.bonusCritChance ?? 0, 0.18);
      }
    }
    for (let i = beamStart; i < this.beams.length; i++) {
      const bm = this.beams[i];
      bm.sourceId = branch.id;
      if (id !== 'kaleidoscope_sugar_beam') {
        bm.color = branch.color;
      }
      if (branch.branch === 'B' && branch.role === 'BOSS') {
        bm.bonusCritChance = Math.max(bm.bonusCritChance ?? 0, 0.25);
        bm.bonusCritMult = Math.max(bm.bonusCritMult ?? 0, 0.45);
        bm.armorShredDuration = Math.max(bm.armorShredDuration ?? 0, 3.5);
        bm.armorShredBonus = Math.max(bm.armorShredBonus ?? 0, 0.25);
      }
    }
    for (let i = novaStart; i < this.novas.length; i++) {
      const nv = this.novas[i];
      nv.sourceId = branch.id;
      nv.color = branch.color;
      if (branch.branch === 'B' && branch.role === 'BOSS') {
        nv.armorShredDuration = Math.max(nv.armorShredDuration ?? 0, 3.5);
        nv.armorShredBonus = Math.max(nv.armorShredBonus ?? 0, 0.25);
      }
    }
    for (let i = orbitStart; i < this.orbits.length; i++) {
      const orb = this.orbits[i];
      this.currentSourceId = orb.sourceId;
      orb.sourceId = branch.id;
      orb.color = branch.color;
    }
    for (let i = meleeStart; i < this.meleeArcs.length; i++) {
      const ma = this.meleeArcs[i];
      ma.sourceId = branch.id;
      ma.color = branch.color;
    }
    for (let i = strikeStart; i < this.strikes.length; i++) {
      const st = this.strikes[i];
      st.sourceId = branch.id;
      st.color = branch.color;
      if (branch.branch === 'B' && branch.role === 'BOSS') {
        st.armorShredDuration = Math.max(st.armorShredDuration ?? 0, 3.5);
        st.armorShredBonus = Math.max(st.armorShredBonus ?? 0, 0.3);
        st.bonusCritChance = Math.max(st.bonusCritChance ?? 0, 0.2);
      }
    }
    for (let i = zoneStart; i < this.zones.length; i++) {
      const zn = this.zones[i];
      zn.sourceId = branch.id;
      zn.color = branch.color;
      if (branch.branch === 'B') {
        if (branch.role === 'BOSS') {
          zn.armorShredDuration = Math.max(zn.armorShredDuration ?? 0, 4.0);
          zn.armorShredBonus = Math.max(zn.armorShredBonus ?? 0, 0.55);
        } else if (branch.role === 'TEAM') {
          if (zn.healPerTick) zn.healPerTick = Math.round(zn.healPerTick * 1.4);
          if (zn.grantHasteSec) zn.grantHasteSec *= 1.4;
        }
      }
    }

    // Branch B TEAM utility procs
    if (branch.branch === 'B' && branch.role === 'TEAM') {
      const p = ctx.player;
      const area = stats.area * ctx.stats.areaMult * (ctx.stats.hasAuraRadiusBoost ? 1.25 : 1);
      if (id === 'bastion_quake') {
        ctx.grantShieldInRadius?.(p.x, p.y, area * 1.15, Math.round(p.maxHp * 0.16), 4.0);
      } else if (id === 'artillery_barrage') {
        ctx.grantHasteInRadius?.(p.x, p.y, 260, 3.0);
      } else if (id === 'divine_judgment') {
        ctx.healAlliesInRadius?.(p.x, p.y, area * 1.35, 8, ctx.stats.hasOverhealToShield);
      } else if (id === 'aegis_lantern') {
        ctx.grantShieldInRadius?.(p.x, p.y, area * 1.2, Math.round(p.maxHp * 0.18), 4.5);
      } else if (id === 'celestial_panacea') {
        ctx.grantStarlightInRadius?.(p.x, p.y, 280, 4.0);
      } else if (id === 'sticky_ring_brawl') {
        ctx.grantHasteInRadius?.(p.x, p.y, area * 1.1, 3.0);
      } else if (id === 'shortcake_bastion') {
        ctx.grantShieldInRadius?.(p.x, p.y, 220, Math.round(p.maxHp * 0.14), 4.0);
      }
    }
  }

  private executeSynergyCore(
    id: SynergyId,
    branch: EvolutionBranchDef,
    stats: AbilityStats,
    ctx: CombatContext,
    baseAngle: number
  ): void {
    const p = ctx.player;
    const damage = stats.damage * ctx.stats.damageMult;
    const area = stats.area * ctx.stats.areaMult;
    const kb = (stats.knockback ?? 0) * ctx.stats.knockbackMult;
    const count = Math.max(1, stats.count + Math.min(1, Math.max(0, ctx.stats.projectileBonus)));
    const pierceBonus = Math.min(2, Math.max(0, ctx.stats.pierceBonus));
    const rawPierce = stats.pierce >= 999 ? 4 : Math.max(0, Math.floor(stats.pierce * 0.55));
    const pierce =
      ctx.player.heroId === 'ranger'
        ? Math.min(3, Math.max(0, Math.floor(rawPierce * 0.65) + Math.min(1, pierceBonus)))
        : rawPierce + pierceBonus;

    // Per-hero cast code lives in src/shared/heroes/<hero>/cast.ts / fusionCast.ts.
    FUSION_CASTS[id](this, { id, branch, stats, ctx, baseAngle, p, damage, area, kb, count, pierce, pierceBonus, rawPierce });
  }

  // ==========================================================================
  // SUBSYSTEM UPDATE LOOPS
  // ==========================================================================


  /**
   * Exposes read-only combat effect arrays for the client Canvas renderer.
   */
  public getRenderState(): AbilityRenderState {
    return {
      projectiles: this.projectiles,
      beams: this.beams,
      novas: this.novas,
      orbiters: this.orbits,
      meleeArcs: this.meleeArcs,
      strikes: this.strikes,
      chains: this.chainArcs,
      turrets: this.turrets,
      trails: this.trails,
      zones: this.zones,
      totems: this.totems,
      prisms: this.prisms,
      marks: this.marks,
      tethers: this.tethers,
      tripwires: this.tripwires,
      boulders: this.boulders,
      banners: this.banners,
      counterStances: this.counterStances,
    };
  }
}
