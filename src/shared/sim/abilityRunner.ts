import { ABILITIES, getAbilityStatsAtLevel, bigAoeAreaMult } from '../data/abilities';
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
import { getBrawlerPunchMetrics, normalizeAngle, pointToSegmentDistSq } from './math';
import type { ShinobiState } from './shinobi';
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
    radius: number;
    /** Shinobi-only hop / combo state. */
    shinobi?: ShinobiState;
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
    allowOverhealShield?: boolean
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

interface DelayedCast {
  timer: number;
  action: () => void;
}

/** Standard ranged projectile/beam cap (~viewport edge) to prevent off-screen mob clearing. */
const STANDARD_RANGED_MAX_RANGE = 900;
const FALLOFF_START_DIST = 450;
const MAX_RANGE_FALLOFF_PENALTY = 0.2; // up to -20% damage at viewport edge

type ShinobiEventKind = 'pivot' | 'flick' | 'loop' | 'stop';
type ShinobiTrigger =
  | { kind: ShinobiEventKind }
  | { kind: 'distance'; px: number }
  | { kind: 'brush'; px: number }
  | { kind: 'manual' };

/** Move-triggered Shinobi abilities / fusion branches (anything absent auto-casts on cooldown). */
const SHINOBI_TRIGGERS: Readonly<Record<string, ShinobiTrigger>> = {
  crescent_slash: { kind: 'pivot' },
  smoke_bomb: { kind: 'flick' },
  shadow_clone: { kind: 'flick' },
  shadow_strike: { kind: 'flick' },
  caltrop_sprinkles: { kind: 'distance', px: 150 },
  paper_bomb: { kind: 'stop' },
  petal_storm: { kind: 'loop' },
  death_mark: { kind: 'brush', px: 70 },
  ink_snare: { kind: 'brush', px: 70 },
  crescent_chain_dance_b: { kind: 'pivot' },
  vanishing_act_a: { kind: 'flick' },
  dango_shadow_army_a: { kind: 'flick' },
  dango_shadow_army_b: { kind: 'flick' },
  death_blossom_a: { kind: 'manual' },
  death_blossom_b: { kind: 'manual' },
  fortune_minefield_a: { kind: 'distance', px: 100 },
  fortune_minefield_b: { kind: 'stop' },
  sakura_snare_storm_a: { kind: 'loop' },
  sakura_snare_storm_b: { kind: 'brush', px: 70 },
};

function assertNever(value: never): never {
  throw new Error(`Unhandled ability/synergy id: ${String(value)}`);
}

/** Gummy Swarm Volley (Smart Jellybeans SWARM): damage multiplier vs bosses & per-retarget decay. */
const GUMMY_SWARM_BOSS_DAMAGE_MULT = 0.6;
const GUMMY_SWARM_RETARGET_DECAY = 0.75;

/** Toffee Twister (Caramel Cyclone SWARM) per-tick damage vs. the old single-pass tornado hit. */
const TOFFEE_TWISTER_TICK_DAMAGE_MULT = 0.06;

export class AbilityRunner {
  private projectiles: ActiveProjectile[] = [];
  private beams: ActiveBeam[] = [];
  private novas: ActiveNova[] = [];
  private orbits: ActiveOrbitGroup[] = [];
  private meleeArcs: ActiveMeleeArc[] = [];
  private strikes: ActiveStrikeOrRain[] = [];
  private chainArcs: ActiveChainArc[] = [];
  private turrets: ActiveTurret[] = [];
  private trails: ActiveGroundTrail[] = [];
  private zones: ActiveZone[] = [];
  private totems: ActiveTotem[] = [];
  private prisms: ActivePrismRelay[] = [];
  private marks: ActiveDetonationMark[] = [];
  private tethers: ActiveTetherLink[] = [];
  private tripwires: ActiveTripwireTrap[] = [];
  private boulders: ActiveRollingBoulder[] = [];
  private banners: ActiveRallyBanner[] = [];
  private counterStances: ActiveCounterStance[] = [];
  private delayedCasts: DelayedCast[] = [];

  /** Source tag for damage dealt right now (read by the sim's damageEnemy for telemetry). */
  public currentSourceId: string | undefined = undefined;

  private castCounter = 0;
  private knuckleToggle = 0;
  private readonly queryBuf: EnemyEntity[] = [];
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
    this.resetShinobi();
    this.shRibbonLast.clear();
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
      this.fireCounterShockwave(c, ctx, true);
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
   * Rally Banner or Candy Barricade. Returns true if the projectile should be destroyed.
   */
  public tryInterceptEnemyProjectile(x: number, y: number, projRadius: number): boolean {
    for (let i = 0; i < this.banners.length; i++) {
      const b = this.banners[i];
      this.currentSourceId = b.sourceId;
      if (!b.interceptProjectiles) continue;
      const dx = x - b.x;
      const dy = y - b.y;
      const r = b.radius + projRadius;
      if (dx * dx + dy * dy <= r * r) {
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
    this.chainArcs.push({ points, color, age: 0, maxLife, lineWidth });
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
    const isShinobi = ctx.player.shinobi !== undefined;
    if (isShinobi) {
      this.shSlots = slots;
      this.shFusionSlots = fusionSlots ?? [];
      this.trackShinobiMovement(dt, ctx);
    }
    // 1. Tick slot cooldowns and execute ready casts (main abilities + dedicated fusion slots)
    const tickSlotList = (list: ActiveAbilitySlot[]): void => {
      for (let i = 0; i < list.length; i++) {
        const slot = list[i];
        if (slot.kind === 'ability') {
          const def = ABILITIES[slot.id as AbilityId];
          if (def.behavior === 'passive') continue;
        }
        slot.cooldownTimer -= dt;
        if (isShinobi && slot.cooldownTimer <= 0) {
          const trig = SHINOBI_TRIGGERS[slot.kind === 'ability' ? slot.id : (slot.branchId ?? slot.id)];
          if (trig && !this.shinobiTriggerReady(slot, trig, ctx)) {
            slot.cooldownTimer = 0;
            continue;
          }
        }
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
              this.executeAbility(def.id, stats, runCtx, aimAngle)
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
    this.updateProjectiles(dt, ctx);
    this.updateBeams(dt, ctx);
    this.updateNovas(dt, ctx);
    this.updateOrbits(dt, ctx);
    this.updateMeleeArcs(dt, ctx);
    this.updateStrikes(dt, ctx);
    this.updateChainArcs(dt);
    this.updateTurrets(dt, ctx);
    this.updateTrails(dt, ctx);
    this.updateZones(dt, ctx);
    this.updateTotems(dt, ctx);
    this.updatePrisms(dt, ctx);
    this.updateMarks(dt, ctx);
    this.updateTethers(dt, ctx);
    this.updateTripwires(dt, ctx);
    this.updateBoulders(dt, ctx);
    this.updateBanners(dt, ctx);
    this.updateCounterStances(dt, ctx);

    this.currentSourceId = undefined;

    // 4. Reconcile authoritative projectile replication events (co-op server only)
    if (ctx.onProjectileSpawned && ctx.allocProjectileNetId) {
      this.reconcileReplicatedProjectiles(ctx);
    }
  }

  // ==========================================================================
  // SHINOBI: movement trackers, move-triggered abilities & Shadow Waltz
  // ==========================================================================

  private shTime = 0;
  private shPrevX = Number.NaN;
  private shPrevY = Number.NaN;
  private shSmoothSpeed = 0;
  private shSprintTime = 0;
  private shPeakSprint = 0;
  private shTurnRate = 0;
  private shPrevHopAngle: number | null = null;
  private shWinding = 0;
  private shLoopStart = 0;
  private readonly shLoopPts: Array<{ x: number; y: number }> = [];
  private readonly shSeq: Record<ShinobiEventKind, number> = { pivot: 0, flick: 0, loop: 0, stop: 0 };
  private readonly shEvtTime: Record<ShinobiEventKind, number> = {
    pivot: -99,
    flick: -99,
    loop: -99,
    stop: -99,
  };
  private readonly shSeen = new Map<string, number>();
  private readonly shDistAcc = new Map<string, number>();
  private shPivotAngle = 0;
  private readonly shFlick = { fromX: 0, fromY: 0, toX: 0, toY: 0, angle: 0 };
  private readonly shLoop = { cx: 0, cy: 0, r: 0 };
  private shStopPower = 1;
  private shLastHopX = 0;
  private shLastHopY = 0;

  private resetShinobi(): void {
    this.shTime = 0;
    this.shPrevX = Number.NaN;
    this.shPrevY = Number.NaN;
    this.shSmoothSpeed = 0;
    this.shSprintTime = 0;
    this.shPeakSprint = 0;
    this.shTurnRate = 0;
    this.shPrevHopAngle = null;
    this.shWinding = 0;
    this.shLoopStart = 0;
    this.shLoopPts.length = 0;
    for (const k of Object.keys(this.shSeq) as ShinobiEventKind[]) {
      this.shSeq[k] = 0;
      this.shEvtTime[k] = -99;
    }
    this.shSeen.clear();
    this.shDistAcc.clear();
  }

  private pushShinobiEvent(kind: ShinobiEventKind): void {
    this.shSeq[kind]++;
    this.shEvtTime[kind] = this.shTime;
  }

  /** Per-tick movement sampling: smoothed speed, travel distance, sprint → stop detection. */
  private trackShinobiMovement(dt: number, ctx: CombatContext): void {
    const p = ctx.player;
    this.shTime += dt;
    if (Number.isNaN(this.shPrevX)) {
      this.shPrevX = p.x;
      this.shPrevY = p.y;
      this.shLastHopX = p.x;
      this.shLastHopY = p.y;
    }
    const dist = Math.hypot(p.x - this.shPrevX, p.y - this.shPrevY);
    this.shPrevX = p.x;
    this.shPrevY = p.y;
    if (dist > 400) return; // teleport / respawn
    const inst = dt > 0 ? dist / dt : 0;
    this.shSmoothSpeed += (inst - this.shSmoothSpeed) * Math.min(1, dt / 0.3);
    for (const [k, v] of this.shDistAcc) this.shDistAcc.set(k, v + dist);

    const base = Math.max(1, ctx.stats.moveSpeed);
    if (this.shSmoothSpeed > base * 0.6) {
      this.shSprintTime += dt;
      this.shPeakSprint = Math.max(this.shPeakSprint, this.shSmoothSpeed);
    } else if (this.shSmoothSpeed < base * 0.2) {
      if (this.shSprintTime >= 0.5) {
        this.shStopPower = Math.min(1.6, Math.max(0.8, this.shPeakSprint / base)) *
          Math.min(1.25, 0.85 + this.shSprintTime * 0.15);
        this.pushShinobiEvent('stop');
      }
      this.shSprintTime = 0;
      this.shPeakSprint = 0;
    }
    this.shTurnRate *= Math.exp(-dt / 0.6);
    if (this.shTime - this.shLoopStart > 6) {
      this.shWinding = 0;
      this.shLoopStart = this.shTime;
      this.shLoopPts.length = 0;
    }
  }

  /** 0..1 how hard the Shinobi is currently curving (Licorice Kusarigama). */
  private getShinobiCurvature(): number {
    return Math.min(1, this.shTurnRate / 2.2);
  }

  /** Damage multiplier from run speed: ~0.75 standing, ~1.1 at base speed, up to 1.6. */
  private getShinobiSpeedMult(_ctx: CombatContext): number {
    const ref = 200;
    return Math.min(1.6, Math.max(0.75, 0.6 + 0.5 * (this.shSmoothSpeed / ref)));
  }

  private getShinobiHeading(ctx: CombatContext, fallback: number): number {
    const sh = ctx.player.shinobi;
    if (sh && this.shSmoothSpeed > 30) return sh.lastHopAngle;
    return fallback;
  }

  public onShinobiFlick(ctx: CombatContext, fromX: number, fromY: number): void {
    ctx.spawnParticles(fromX, fromY, PALETTE.periwinkle, 8, { speedMin: 40, speedMax: 120 });
    this.trails.push({
      kind: 'afterimage',
      x: fromX,
      y: fromY,
      x2: fromX,
      y2: fromY,
      radius: 0,
      color: PALETTE.periwinkle,
      damage: 0,
      knockback: 0,
      age: 0,
      maxLife: 0.35,
      hitCooldowns: new Map(),
      heroId: ctx.player.heroId,
      facingLeft: ctx.player.facingLeft,
    });
  }

  public onShinobiHopLanded(ctx: CombatContext, isFlick: boolean): void {
    const sh = ctx.player.shinobi;
    if (!sh) return;
    const p = ctx.player;
    const angle = sh.lastHopAngle;
    if (this.shPrevHopAngle !== null) {
      const d = normalizeAngle(angle - this.shPrevHopAngle);
      if (Math.abs(d) >= Math.PI / 2) {
        this.shPivotAngle = angle;
        this.pushShinobiEvent('pivot');
      }
      this.shTurnRate += Math.abs(d);
      // Loop detection: signed winding of the hop path; sign flips restart the loop
      if (Math.abs(d) < Math.PI * 0.75) {
        if (this.shWinding !== 0 && Math.sign(d) !== Math.sign(this.shWinding) && Math.abs(d) > 0.2) {
          this.shWinding = 0;
          this.shLoopStart = this.shTime;
          this.shLoopPts.length = 0;
        }
        this.shWinding += d;
        this.shLoopPts.push({ x: p.x, y: p.y });
        if (Math.abs(this.shWinding) >= (300 * Math.PI) / 180 && this.shLoopPts.length >= 4) {
          let cx = 0;
          let cy = 0;
          for (const pt of this.shLoopPts) {
            cx += pt.x;
            cy += pt.y;
          }
          cx /= this.shLoopPts.length;
          cy /= this.shLoopPts.length;
          let r = 0;
          for (const pt of this.shLoopPts) r += Math.hypot(pt.x - cx, pt.y - cy);
          r /= this.shLoopPts.length;
          this.shLoop.cx = cx;
          this.shLoop.cy = cy;
          this.shLoop.r = Math.max(60, Math.min(260, r));
          this.pushShinobiEvent('loop');
          this.shWinding = 0;
          this.shLoopStart = this.shTime;
          this.shLoopPts.length = 0;
        }
      }
    }
    this.shPrevHopAngle = angle;

    if (isFlick) {
      this.shFlick.fromX = sh.flickFromX;
      this.shFlick.fromY = sh.flickFromY;
      this.shFlick.toX = p.x;
      this.shFlick.toY = p.y;
      this.shFlick.angle = angle;
      this.pushShinobiEvent('flick');
    }

    // 50+ Hop Combo: every hop leaves a slashing afterimage along its path
    if (sh.combo >= 50) {
      const dmg = (10 + ctx.stats.sugar * 0.6) * ctx.stats.damageMult;
      this.currentSourceId = 'shinobi_afterimage';
      this.trails.push({
        kind: 'damage_lane',
        sourceId: 'shinobi_afterimage',
        x: this.shLastHopX,
        y: this.shLastHopY,
        x2: p.x,
        y2: p.y,
        radius: 16,
        color: PALETTE.periwinkle,
        damage: dmg,
        knockback: 0,
        age: 0,
        maxLife: 0.45,
        hitCooldowns: new Map(),
      });
      this.trails.push({
        kind: 'afterimage',
        x: this.shLastHopX,
        y: this.shLastHopY,
        x2: this.shLastHopX,
        y2: this.shLastHopY,
        radius: 0,
        color: PALETTE.periwinkle,
        damage: 0,
        knockback: 0,
        age: 0,
        maxLife: 0.3,
        hitCooldowns: new Map(),
        heroId: p.heroId,
        facingLeft: p.facingLeft,
      });
    }
    this.shLastHopX = p.x;
    this.shLastHopY = p.y;
  }

  /** Bakes a slot's current per-cast stats (same path as the cooldown tick). */
  private bakeSlotStats(ctx: CombatContext, slot: ActiveAbilitySlot): AbilityStats {
    if (slot.kind === 'ability') {
      const def = ABILITIES[slot.id as AbilityId];
      return applyAbilityTempo(
        bakeCakeStackIntoStats(
          getAbilityStatsAtLevel(def, slot.level),
          ctx.stats.sugar,
          getSugarRatio(def),
          getFlavorMult(ctx.stats.flavorPools, [ABILITY_FLAVORS[def.id]]),
          slot.overcharge ?? 0
        )
      );
    }
    const synId = slot.id as SynergyId;
    const branch = getEvolutionBranchDef(slot.branchId ?? synId);
    const [partA, partB] = SYNERGIES[synId].requires;
    return applyAbilityTempo(
      bakeCakeStackIntoStats(
        branch.evolvedSpec.stats,
        ctx.stats.sugar,
        getFusionSugarRatio(ABILITIES[partA], ABILITIES[partB], branch.id),
        getFlavorMult(ctx.stats.flavorPools, getFusionFlavors([partA, partB])),
        slot.overcharge ?? 0
      )
    );
  }

  private shSlots: ActiveAbilitySlot[] = [];
  private shFusionSlots: ActiveAbilitySlot[] = [];

  /** Perfect Dodge: Swiss Roll Swap swaps in a free log burst. */
  public onShinobiPerfectDodge(ctx: CombatContext): void {
    const slot = this.shSlots.find((s) => s.kind === 'ability' && s.id === 'kawarimi_log');
    if (!slot) return;
    const stats = this.bakeSlotStats(ctx, slot);
    this.currentSourceId = 'kawarimi_log';
    this.fireCounterShockwave(
      {
        sourceId: 'kawarimi_log',
        variant: 'riposte',
        color: PALETTE.peachDark,
        radius: stats.area * ctx.stats.areaMult,
        // Free log is a smaller burst than the real stance
        damage: stats.damage * ctx.stats.damageMult * 0.4,
        knockback: stats.knockback ?? 0,
        age: 0,
        maxLife: 0,
        consumed: true,
        stunDuration: 0.6,
        healOnTrigger: 0,
      },
      ctx,
      false
    );
    this.currentSourceId = undefined;
  }

  /**
   * Sakura Mochi Blossom: Hundred Sprinkle Waltz (A, 50 combo) / Yuzu Requiem (B, Expose).
   * Returns the untargetable duration (0 when not cast).
   */
  public tryShinobiShadowWaltz(ctx: CombatContext, exposedEnemy?: EnemyEntity): number {
    const slot = this.shFusionSlots.find((s) => s.id === 'death_blossom');
    if (!slot || slot.cooldownTimer > 0) return 0;
    const isB = slot.branchId === 'death_blossom_b';
    if (isB && !exposedEnemy) return 0;
    if (!isB && (ctx.player.shinobi?.combo ?? 0) < 50) return 0;
    const branch = getEvolutionBranchDef(slot.branchId ?? 'death_blossom');
    const stats = this.bakeSlotStats(ctx, slot);
    slot.cooldownTimer = Math.max(0.14, stats.cooldown * ctx.stats.cooldownMult);
    const sh = ctx.player.shinobi;
    if (sh && !isB) sh.combo = Math.max(0, sh.combo - 30);

    const cuts = stats.count;
    const dur = stats.duration;
    const range = stats.area;
    const dmg = stats.damage * ctx.stats.damageMult;
    const sourceId = branch.id;
    const color = branch.color;
    ctx.onAbilityFired?.(sourceId, true, color, false, ctx.player.aimAngle);
    ctx.spawnRingParticle(ctx.player.x, ctx.player.y, color, 40, 0.3);
    let lastX = ctx.player.x;
    let lastY = ctx.player.y;
    let rr = 0;
    for (let i = 0; i < cuts; i++) {
      this.delayedCasts.push({
        timer: 0.08 + (dur * 0.9 * i) / cuts,
        action: () => {
          const px = ctx.player.x;
          const py = ctx.player.y;
          let target: EnemyEntity | null = null;
          if (isB && exposedEnemy && exposedEnemy.alive) {
            target = exposedEnemy;
          } else {
            const list = ctx.spatialHash.queryRadius(px, py, range, this.queryBuf).filter((e) => e.alive);
            if (list.length > 0) {
              // Spread cuts round-robin: fewer foes → more cuts each
              list.sort((a, b) => a.id - b.id);
              target = list[rr++ % list.length];
            }
          }
          if (!target) return;
          this.currentSourceId = sourceId;
          const bonus = isB ? Math.min(target.hp * 0.004, dmg * 6) : 0;
          ctx.damageEnemy(target, dmg + bonus, {
            sourceId,
            color,
            bonusCritChance: 0.25,
            bonusCritMult: isB ? 0.3 : 0,
            executeBelowPct: isB ? undefined : 0.25,
            knockback: 0,
          });
          this.chainArcs.push({
            points: [
              { x: lastX, y: lastY },
              { x: target.x, y: target.y },
            ],
            color,
            age: 0,
            maxLife: 0.18,
            lineWidth: 3,
          });
          lastX = target.x;
          lastY = target.y;
          ctx.spawnParticles(target.x, target.y, color, 6, { speedMin: 60, speedMax: 180, shape: 'spark' });
          this.currentSourceId = undefined;
        },
      });
    }
    return dur;
  }

  /**
   * Move-triggered Shinobi slots wait at 0 cooldown until their move happens.
   * Returns true when the slot may cast this tick.
   */
  private shinobiTriggerReady(slot: ActiveAbilitySlot, trigger: ShinobiTrigger, ctx: CombatContext): boolean {
    const key = slot.kind + ':' + slot.id;
    switch (trigger.kind) {
      case 'manual':
        return false;
      case 'distance': {
        const acc = this.shDistAcc.get(key);
        if (acc === undefined) {
          this.shDistAcc.set(key, 0);
          return false;
        }
        if (acc < trigger.px) return false;
        this.shDistAcc.set(key, 0);
        return true;
      }
      case 'brush': {
        const r = trigger.px + ctx.player.radius;
        return ctx.spatialHash.findNearest(ctx.player.x, ctx.player.y, r, (e) => e.alive) !== null;
      }
      default: {
        const ev = trigger.kind;
        const seen = this.shSeen.get(key) ?? 0;
        const seq = this.shSeq[ev];
        this.shSeen.set(key, seq);
        return seq > seen && this.shTime - this.shEvtTime[ev] <= 0.5;
      }
    }
  }

  private pushShinobiKunai(
    _ctx: CombatContext,
    sourceId: CombatSourceId,
    x: number,
    y: number,
    angle: number,
    speed: number,
    damage: number,
    pierce: number,
    kb: number,
    color: string,
    extra?: Partial<ActiveProjectile>
  ): void {
    this.projectiles.push({
      kind: 'linear',
      sourceId,
      spriteId: 'kunai',
      color,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      speed,
      radius: 9,
      damage,
      knockback: kb,
      pierceLeft: pierce,
      age: 0,
      maxLife: 1.25,
      rotation: angle,
      spinSpeed: 0,
      scale: 1.8,
      hitIds: new Set(),
      ...extra,
    });
  }

  private executeShinobiAbility(
    id: AbilityId,
    stats: AbilityStats,
    ctx: CombatContext,
    baseAngle: number,
    damage: number,
    area: number,
    kb: number,
    count: number,
    pierce: number
  ): void {
    const p = ctx.player;
    switch (id) {
      case 'sakura_kunai': {
        const heading = baseAngle;
        const sm = this.getShinobiSpeedMult(ctx);
        const spread = count > 1 ? Math.min(0.5, (count - 1) * 0.12) : 0;
        for (let i = 0; i < count; i++) {
          const a = count === 1 ? heading : heading - spread / 2 + (spread * i) / (count - 1);
          this.pushShinobiKunai(ctx, 'sakura_kunai', p.x, p.y, a, stats.speed, damage * sm, pierce, kb, PALETTE.rose, {
            maxLife: stats.duration,
          });
        }
        return;
      }

      case 'slipstream_ribbon': {
        this.dropShinobiRibbon(ctx, 'slipstream_ribbon', damage, Math.max(10, area), stats.duration, PALETTE.lavender);
        return;
      }

      case 'licorice_kusarigama': {
        const curve = this.getShinobiCurvature();
        const whirls = Math.min(3, count);
        for (let i = 0; i < whirls; i++) {
          const spawn = (): void => {
            this.meleeArcs.push({
              sourceId: 'licorice_kusarigama',
              visualKind: 'greatsword',
              angle: baseAngle + i * Math.PI,
              arcSpread: Math.PI * 2,
              radius: area * (1 + 0.4 * curve),
              color: PALETTE.slate,
              damage: damage * (1 + 0.4 * curve),
              knockback: kb,
              age: 0,
              maxLife: stats.duration,
              hitIds: new Set(),
              maxTargets: 10,
            });
          };
          if (i === 0) spawn();
          else this.delayedCasts.push({ timer: i * 0.16, action: spawn });
        }
        return;
      }

      case 'crescent_slash': {
        const angle = this.shPivotAngle;
        for (let i = 0; i < Math.min(3, count); i++) {
          const spawn = (): void => {
            this.meleeArcs.push({
              sourceId: 'crescent_slash',
              visualKind: 'greatsword',
              angle: angle + (i % 2 === 0 ? 0 : 0.35),
              arcSpread: 2.3,
              radius: area,
              forwardOffset: 8,
              color: PALETTE.coral,
              damage,
              knockback: kb,
              age: 0,
              maxLife: stats.duration,
              hitIds: new Set(),
              maxTargets: 8,
              bonusCritChance: 0.15,
            });
          };
          if (i === 0) spawn();
          else this.delayedCasts.push({ timer: i * 0.1, action: spawn });
        }
        return;
      }

      case 'smoke_bomb': {
        for (let i = 0; i < Math.min(2, count); i++) {
          const x = i === 0 ? this.shFlick.fromX : this.shFlick.toX;
          const y = i === 0 ? this.shFlick.fromY : this.shFlick.toY;
          this.pushShinobiSmoke(ctx, 'smoke_bomb', x, y, area, damage, stats.duration, PALETTE.lavenderLight);
        }
        return;
      }

      case 'kawarimi_log': {
        this.counterStances = this.counterStances.filter((c) => c.sourceId !== 'kawarimi_log');
        this.counterStances.push({
          sourceId: 'kawarimi_log',
          variant: 'riposte',
          color: PALETTE.peachDark,
          radius: area,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          consumed: false,
          stunDuration: 0.6,
          healOnTrigger: 0,
        });
        return;
      }

      case 'shadow_clone': {
        this.spawnShinobiClones(ctx, 'shadow_clone', count, damage, stats, area, pierce, kb, false);
        return;
      }

      case 'death_mark': {
        this.markBrushedFoes(ctx, 'death_mark', count, damage, area, kb, 0.18, PALETTE.butterDark, false);
        return;
      }

      case 'shadow_strike': {
        const tx = this.shFlick.toX;
        const ty = this.shFlick.toY;
        const cands = ctx.spatialHash.queryRadius(tx, ty, 220, this.queryBuf).filter((e) => e.alive);
        cands.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
        for (let i = 0; i < Math.min(count, cands.length); i++) {
          const t = cands[i];
          this.strikes.push({
            sourceId: 'shadow_strike',
            visualKind: 'earth_spike',
            x: t.x,
            y: t.y,
            radius: area,
            color: PALETTE.mintDark,
            damage,
            knockback: kb,
            delay: 0.04 + i * 0.06,
            elapsed: 0,
            impacted: false,
            lingerTime: stats.duration,
            bonusCritChance: 0.2,
          });
          this.chainArcs.push({
            points: [
              { x: tx, y: ty },
              { x: t.x, y: t.y },
            ],
            color: PALETTE.mintDark,
            age: 0,
            maxLife: 0.16,
            lineWidth: 2,
          });
        }
        return;
      }

      case 'caltrop_sprinkles': {
        for (let i = 0; i < Math.min(3, count); i++) {
          const off = (i - (count - 1) / 2) * area * 0.9;
          const back = this.getShinobiHeading(ctx, baseAngle) + Math.PI;
          const perp = back + Math.PI / 2;
          this.zones.push({
            sourceId: 'caltrop_sprinkles',
            visualKind: 'syrup_ring',
            x: p.x + Math.cos(back) * 24 + Math.cos(perp) * off,
            y: p.y + Math.sin(back) * 24 + Math.sin(perp) * off,
            radius: area,
            color: PALETTE.rose,
            ringColor: PALETTE.roseDark,
            damage,
            knockback: 0,
            age: 0,
            maxLife: stats.duration,
            tickTimer: 0.05,
            tickInterval: 0.4,
            chillDuration: 0.6,
            chillFactor: 0.6,
          });
        }
        return;
      }

      case 'paper_bomb': {
        const power = this.shStopPower;
        for (let i = 0; i < Math.min(3, count); i++) {
          const a = baseAngle + (i - (count - 1) / 2) * 0.9;
          const ox = i === 0 && count === 1 ? 0 : Math.cos(a) * 34;
          const oy = i === 0 && count === 1 ? 0 : Math.sin(a) * 34;
          this.strikes.push({
            sourceId: 'paper_bomb',
            visualKind: 'meteor',
            x: p.x + ox,
            y: p.y + oy,
            radius: area * Math.sqrt(power),
            color: PALETTE.butter,
            damage: damage * power,
            knockback: kb,
            delay: 0.45 + i * 0.08,
            elapsed: 0,
            impacted: false,
            lingerTime: 0.3,
            screenShake: 2,
            areaScale: 0.6,
          });
        }
        return;
      }

      case 'mint_wind_fan': {
        const heading = baseAngle;
        const sm = this.getShinobiSpeedMult(ctx);
        const spd = stats.speed + this.shSmoothSpeed * 0.6;
        for (let i = 0; i < count; i++) {
          const a = heading + (i - (count - 1) / 2) * 0.4;
          this.projectiles.push({
            kind: 'boomerang',
            sourceId: 'mint_wind_fan',
            spriteId: 'shuriken',
            color: PALETTE.mint,
            x: p.x,
            y: p.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            speed: spd,
            radius: Math.max(14, area),
            damage: damage * Math.min(1.5, sm),
            knockback: kb,
            pierceLeft: 999,
            age: 0,
            maxLife: stats.duration,
            rotation: a,
            spinSpeed: 14,
            scale: 2.2,
            hitIds: new Set(),
            hitCooldowns: new Map(),
            originX: p.x,
            originY: p.y,
          });
        }
        return;
      }

      case 'petal_storm': {
        const { cx, cy, r } = this.shLoop;
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const d = Math.sqrt(Math.random()) * r * 0.85;
          this.strikes.push({
            sourceId: 'petal_storm',
            visualKind: 'arrow_rain',
            spriteId: 'kunai',
            x: cx + Math.cos(a) * d,
            y: cy + Math.sin(a) * d,
            radius: area,
            color: PALETTE.coralLight,
            damage,
            knockback: kb,
            delay: 0.15 + i * 0.07,
            elapsed: 0,
            impacted: false,
            lingerTime: 0.3,
          });
        }
        ctx.spawnRingParticle(cx, cy, PALETTE.coralLight, r, 0.4);
        return;
      }

      case 'ink_snare': {
        this.snareBrushedFoes(ctx, 'ink_snare', count, damage, stats.duration, PALETTE.slateDark, false);
        return;
      }

      case 'silent_steps':
      case 'close_call':
        return;

      default:
        return;
    }
  }

  private dropShinobiRibbon(
    ctx: CombatContext,
    sourceId: CombatSourceId,
    damage: number,
    width: number,
    life: number,
    color: string,
    chill?: boolean
  ): void {
    const p = ctx.player;
    const key = 'ribbon:' + sourceId;
    const last = this.shRibbonLast.get(key);
    this.shRibbonLast.set(key, { x: p.x, y: p.y });
    if (!last) return;
    const d = Math.hypot(p.x - last.x, p.y - last.y);
    if (d < 6 || d > 300) return;
    this.trails.push({
      kind: 'damage_lane',
      sourceId,
      x: last.x,
      y: last.y,
      x2: p.x,
      y2: p.y,
      radius: width,
      color,
      damage,
      knockback: 0,
      age: 0,
      maxLife: life,
      hitCooldowns: new Map(),
      chillDuration: chill ? 0.8 : undefined,
    });
  }

  private readonly shRibbonLast = new Map<string, { x: number; y: number }>();

  private pushShinobiSmoke(
    ctx: CombatContext,
    sourceId: CombatSourceId,
    x: number,
    y: number,
    area: number,
    damage: number,
    life: number,
    color: string
  ): void {
    this.zones.push({
      sourceId,
      visualKind: 'healing_mist',
      x,
      y,
      radius: area,
      color,
      ringColor: PALETTE.lavender,
      damage,
      knockback: 0,
      age: 0,
      maxLife: life,
      tickTimer: 0.05,
      tickInterval: 0.5,
      chillDuration: 0.7,
      chillFactor: 0.45,
      armorShredBonus: 0.15,
      armorShredDuration: 1.0,
    });
    ctx.spawnParticles(x, y, color, 14, { speedMin: 30, speedMax: 110, shape: 'circle' });
  }

  private spawnShinobiClones(
    ctx: CombatContext,
    sourceId: CombatSourceId,
    count: number,
    damage: number,
    stats: AbilityStats,
    range: number,
    pierce: number,
    kb: number,
    bossLock: boolean
  ): void {
    const maxClones = Math.max(2, count * 2);
    let mine = this.turrets.filter((t) => t.sourceId === sourceId);
    while (mine.length + count > maxClones && mine.length > 0) {
      const idx = this.turrets.indexOf(mine[0]);
      if (idx >= 0) this.turrets.splice(idx, 1);
      mine = mine.slice(1);
    }
    for (let i = 0; i < count; i++) {
      const a = this.shFlick.angle + Math.PI + (i - (count - 1) / 2) * 0.9;
      const off = count === 1 ? 0 : 26;
      const x = this.shFlick.fromX + Math.cos(a) * off;
      const y = this.shFlick.fromY + Math.sin(a) * off;
      this.turrets.push({
        sourceId,
        x,
        y,
        angle: this.shFlick.angle,
        range,
        damage,
        speed: stats.speed,
        pierce,
        knockback: kb,
        color: PALETTE.periwinkle,
        age: 0,
        maxLife: stats.duration,
        fireTimer: 0.12 + i * 0.05,
        fireInterval: bossLock ? 0.5 : 0.36,
        barrageTimer: 999,
        isArtillery: false,
        isShinobiClone: true,
        bossLock,
      });
      ctx.spawnRingParticle(x, y, PALETTE.periwinkle, 24, 0.22);
    }
  }

  private markBrushedFoes(
    ctx: CombatContext,
    sourceId: CombatSourceId,
    count: number,
    damage: number,
    area: number,
    kb: number,
    executePct: number,
    color: string,
    chain: boolean
  ): void {
    const p = ctx.player;
    const near = ctx.spatialHash
      .queryRadius(p.x, p.y, 70 + p.radius, this.queryBuf)
      .filter((e) => e.alive && !this.marks.some((m) => !m.detonated && m.enemyId === e.id));
    for (let i = 0; i < Math.min(count, near.length); i++) {
      const t = near[i];
      this.marks.push({
        sourceId,
        variant: 'pressure_point',
        enemyId: t.id,
        x: t.x,
        y: t.y,
        radius: area,
        color,
        damage,
        knockback: kb,
        age: 0,
        fuseDuration: 4.0,
        detonated: false,
        lingerAge: 0,
        detonateWhenFar: 200,
        executeBelowPct: executePct,
        chainOnPop: chain,
      });
    }
  }

  private snareBrushedFoes(
    ctx: CombatContext,
    sourceId: CombatSourceId,
    count: number,
    damagePerTick: number,
    life: number,
    color: string,
    heavy: boolean
  ): void {
    const p = ctx.player;
    const near = ctx.spatialHash
      .queryRadius(p.x, p.y, 70 + p.radius, this.queryBuf)
      .filter((e) => e.alive && !this.tethers.some((t) => t.toEnemyId === e.id));
    if (heavy) near.sort((a, b) => b.maxHp - a.maxHp);
    for (let i = 0; i < Math.min(count, near.length); i++) {
      const t = near[i];
      this.tethers.push({
        sourceId,
        variant: 'bola_snare',
        fromPlayer: true,
        toEnemyId: t.id,
        x1: p.x,
        y1: p.y,
        x2: t.x,
        y2: t.y,
        color,
        damagePerTick,
        tickTimer: 0.1,
        tickInterval: 0.4,
        age: 0,
        maxLife: life,
        dragBehindPlayer: 70,
        armorShredBonus: heavy ? 0.25 : undefined,
      });
    }
  }

  private executeShinobiSynergy(
    id: SynergyId,
    branch: EvolutionBranchDef,
    stats: AbilityStats,
    ctx: CombatContext,
    baseAngle: number,
    damage: number,
    area: number,
    kb: number,
    count: number,
    pierce: number
  ): void {
    const p = ctx.player;
    const isB = branch.branch === 'B';
    switch (id) {
      case 'tailwind_barrage': {
        const heading = baseAngle;
        const sm = this.getShinobiSpeedMult(ctx);
        if (!isB) {
          const spread = 1.1;
          for (let i = 0; i < count; i++) {
            const a = heading - spread / 2 + (spread * i) / Math.max(1, count - 1);
            this.pushShinobiKunai(ctx, branch.id, p.x, p.y, a, stats.speed, damage * sm, Math.max(2, pierce), kb, PALETTE.rose, {
              maxLife: stats.duration,
            });
          }
        } else {
          const spd = stats.speed + this.shSmoothSpeed * 0.6;
          for (let i = 0; i < count; i++) {
            const a = heading + (i - (count - 1) / 2) * 0.35;
            this.projectiles.push({
              kind: 'boomerang',
              sourceId: branch.id,
              spriteId: 'shuriken',
              color: PALETTE.mint,
              x: p.x,
              y: p.y,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              speed: spd,
              radius: Math.max(20, area),
              damage: damage * Math.min(1.5, sm),
              knockback: kb,
              pierceLeft: 999,
              age: 0,
              maxLife: stats.duration,
              rotation: a,
              spinSpeed: 16,
              scale: 3,
              hitIds: new Set(),
              hitCooldowns: new Map(),
              originX: p.x,
              originY: p.y,
            });
          }
        }
        return;
      }

      case 'crescent_chain_dance': {
        if (!isB) {
          const curve = this.getShinobiCurvature();
          for (let i = 0; i < Math.min(3, count); i++) {
            const spawn = (): void => {
              this.meleeArcs.push({
                sourceId: branch.id,
                visualKind: 'greatsword',
                angle: baseAngle + i * Math.PI,
                arcSpread: Math.PI * 2,
                radius: area * (1 + 0.4 * curve),
                color: PALETTE.slate,
                damage: damage * (1 + 0.4 * curve),
                knockback: kb,
                age: 0,
                maxLife: stats.duration,
                hitIds: new Set(),
                maxTargets: 14,
              });
            };
            if (i === 0) spawn();
            else this.delayedCasts.push({ timer: i * 0.14, action: spawn });
          }
        } else {
          const angle = this.shPivotAngle;
          for (let i = 0; i < Math.min(3, count); i++) {
            const spawn = (): void => {
              this.meleeArcs.push({
                sourceId: branch.id,
                visualKind: 'greatsword',
                angle: angle + (i - 1) * 0.3,
                arcSpread: 2.2,
                radius: area,
                forwardOffset: 10,
                color: PALETTE.coral,
                damage,
                knockback: kb,
                age: 0,
                maxLife: stats.duration,
                hitIds: new Set(),
                maxTargets: 10,
                bonusCritChance: 0.3,
                armorShredBonus: 0.25,
                armorShredDuration: 3,
              });
            };
            if (i === 0) spawn();
            else this.delayedCasts.push({ timer: i * 0.08, action: spawn });
          }
        }
        return;
      }

      case 'vanishing_act': {
        if (!isB) {
          this.pushShinobiSmoke(ctx, branch.id, this.shFlick.fromX, this.shFlick.fromY, area, damage, stats.duration, PALETTE.lavenderLight);
          this.pushShinobiSmoke(ctx, branch.id, this.shFlick.toX, this.shFlick.toY, area * 0.8, damage, stats.duration, PALETTE.lavenderLight);
        } else {
          this.counterStances = this.counterStances.filter((c) => c.sourceId !== branch.id);
          this.counterStances.push({
            sourceId: branch.id,
            variant: 'riposte',
            color: PALETTE.peachDark,
            radius: area,
            damage,
            knockback: kb,
            age: 0,
            maxLife: stats.duration,
            consumed: false,
            stunDuration: 0.8,
            healOnTrigger: 0,
            bossTrueDamageMult: 1.25,
          });
        }
        return;
      }

      case 'dango_shadow_army': {
        this.spawnShinobiClones(ctx, branch.id, count, damage, stats, area, pierce, kb, isB);
        return;
      }

      case 'death_blossom':
        // Cast only through tryShinobiShadowWaltz (50 combo / Expose).
        return;

      case 'fortune_minefield': {
        if (!isB) {
          const back = this.getShinobiHeading(ctx, baseAngle) + Math.PI;
          this.zones.push({
            sourceId: branch.id,
            visualKind: 'syrup_ring',
            x: p.x + Math.cos(back) * 20,
            y: p.y + Math.sin(back) * 20,
            radius: area * 0.45,
            color: PALETTE.rose,
            ringColor: PALETTE.butterDark,
            damage,
            knockback: kb,
            age: 0,
            maxLife: stats.duration,
            tickTimer: 0.25,
            tickInterval: 0.1,
            detonateOnContact: area,
          });
        } else {
          const power = this.shStopPower;
          this.strikes.push({
            sourceId: branch.id,
            visualKind: 'meteor',
            x: p.x,
            y: p.y,
            radius: area * Math.sqrt(power),
            color: PALETTE.butterDark,
            damage: damage * power,
            knockback: kb,
            delay: 0.5,
            elapsed: 0,
            impacted: false,
            lingerTime: 0.35,
            screenShake: 4,
            areaScale: 1,
            armorShredBonus: 0.25,
            armorShredDuration: 4,
          });
        }
        return;
      }

      case 'razor_slipstream': {
        let dmg = damage;
        if (isB) {
          const combo = p.shinobi?.combo ?? 0;
          dmg *= 1 + Math.min(10, combo / 5) * 0.12;
        }
        this.dropShinobiRibbon(ctx, branch.id, dmg, Math.max(12, area), stats.duration, branch.color, !isB);
        return;
      }

      case 'sakura_snare_storm': {
        if (!isB) {
          const { cx, cy, r } = this.shLoop;
          for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const d = Math.sqrt(Math.random()) * r * 0.9;
            this.strikes.push({
              sourceId: branch.id,
              visualKind: 'arrow_rain',
              spriteId: 'kunai',
              x: cx + Math.cos(a) * d,
              y: cy + Math.sin(a) * d,
              radius: area,
              color: PALETTE.coralLight,
              damage,
              knockback: kb,
              delay: 0.12 + i * 0.045,
              elapsed: 0,
              impacted: false,
              lingerTime: 0.3,
              chillDuration: 1.2,
              chillFactor: 0.15,
            });
          }
          ctx.spawnRingParticle(cx, cy, PALETTE.coralLight, r, 0.45);
        } else {
          this.snareBrushedFoes(ctx, branch.id, count, damage, stats.duration, PALETTE.slateDark, true);
        }
        return;
      }

      default:
        return;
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

  private getAimAngle(ctx: CombatContext, maxRange = 460): number {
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

  private pickTargetEnemies(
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
    baseAngle: number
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

    switch (id) {
      // ----------------------------------------------------------------------
      // MAGE (10)
      // ----------------------------------------------------------------------
      case 'fireball': {
        const spread = count > 1 ? Math.min(0.45, (count - 1) * 0.14) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'wind_blade': {
        const spread = count > 1 ? Math.min(0.95, (count - 1) * 0.24) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'ice_shard': {
        const spread = count > 1 ? Math.min(0.65, (count - 1) * 0.13) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'frost_nova': {
        this.novas.push({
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
        return;
      }

      case 'chain_lightning': {
        this.castChainLightning(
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
        return;
      }

      case 'plasma_beam': {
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
          this.beams.push({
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
        return;
      }

      case 'arcane_orb': {
        const orbitRadius = 74 * Math.sqrt(ctx.stats.areaMult);
        this.orbits = this.orbits.filter((o) => o.sourceId !== 'arcane_orb');
        this.orbits.push({
          sourceId: 'arcane_orb',
          visualKind: 'orb',
          spriteId: 'arcane',
          color: PALETTE.lavender,
          count,
          orbitRadius,
          itemRadius: Math.max(14, area * 0.85),
          angularSpeed: stats.speed / Math.max(30, orbitRadius),
          baseAngle: Math.random() * Math.PI * 2,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          hitCooldowns: new Map(),
        });
        return;
      }

      case 'shadow_bolt': {
        const spread = count > 1 ? Math.min(1.2, (count - 1) * 0.28) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'earth_spike': {
        const targets = this.pickTargetEnemies(ctx, count, 380);
        for (let i = 0; i < count; i++) {
          const t = targets[i];
          const tx = t
            ? t.x + (Math.random() - 0.5) * 16
            : p.x + Math.cos(baseAngle + i * 0.9) * (95 + i * 28);
          const ty = t
            ? t.y + (Math.random() - 0.5) * 16
            : p.y + Math.sin(baseAngle + i * 0.9) * (95 + i * 28);
          this.strikes.push({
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
        return;
      }

      case 'meteor_rain': {
        const targets = this.pickTargetEnemies(ctx, count, 430);
        for (let i = 0; i < count; i++) {
          const t = targets[i];
          const tx = t
            ? t.x + (Math.random() - 0.5) * 32
            : p.x + (Math.random() - 0.5) * 340;
          const ty = t
            ? t.y + (Math.random() - 0.5) * 32
            : p.y + (Math.random() - 0.5) * 260;
          this.strikes.push({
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
        return;
      }

      // ----------------------------------------------------------------------
      // RANGER (10)
      // ----------------------------------------------------------------------
      case 'twin_pistols': {
        const perpX = -Math.sin(baseAngle);
        const perpY = Math.cos(baseAngle);
        for (let i = 0; i < count; i++) {
          const offset = (i - (count - 1) / 2) * 6;
          const angle = baseAngle + (i - (count - 1) / 2) * 0.032;
          this.projectiles.push({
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
        return;
      }

      case 'homing_arrow': {
        const spread = count > 1 ? Math.min(1.0, (count - 1) * 0.22) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'magic_longbow': {
        const spread = count > 1 ? Math.min(0.18, (count - 1) * 0.065) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'piercing_rail_bow': {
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
          this.beams.push({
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
        return;
      }

      case 'shotgun_blast': {
        const coneRad = 0.66; // ~38 degrees
        for (let i = 0; i < count; i++) {
          const t = count === 1 ? 0.5 : i / (count - 1);
          const jitter = (Math.random() - 0.5) * 0.05;
          const angle = baseAngle - coneRad / 2 + coneRad * t + jitter;
          const spd = stats.speed * (0.92 + Math.random() * 0.16);
          this.projectiles.push({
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
        return;
      }

      case 'explosive_crossbow': {
        const spread = count > 1 ? Math.min(0.42, (count - 1) * 0.15) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'ricochet_revolver': {
        const spread = count > 1 ? Math.min(0.55, (count - 1) * 0.16) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'frost_quiver': {
        const spread = count > 1 ? Math.min(0.62, (count - 1) * 0.14) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'gatling_turret': {
        const maxTurrets = count;
        const existing = this.turrets.filter((t) => t.sourceId === 'gatling_turret');
        if (existing.length >= maxTurrets) {
          const oldest = existing[0];
          const idx = this.turrets.indexOf(oldest);
          if (idx >= 0) this.turrets.splice(idx, 1);
        }
        const placeAngle = baseAngle + (Math.random() - 0.5) * 0.9;
        const tx = p.x + Math.cos(placeAngle) * 44;
        const ty = p.y + Math.sin(placeAngle) * 44;
        this.turrets.push({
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
        return;
      }

      case 'rain_of_arrows': {
        const target = this.pickTargetEnemies(ctx, 1, 400)[0];
        const cx = target ? target.x : p.x + Math.cos(baseAngle) * 150;
        const cy = target ? target.y : p.y + Math.sin(baseAngle) * 150;
        for (let i = 0; i < count; i++) {
          const jx = (Math.random() - 0.5) * area * 0.5;
          const jy = (Math.random() - 0.5) * area * 0.5;
          this.strikes.push({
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
        return;
      }

      // ----------------------------------------------------------------------
      // KNIGHT (10)
      // ----------------------------------------------------------------------
      case 'greatsword_cleave': {
        const swings = Math.min(4, count);
        for (let i = 0; i < swings; i++) {
          const swingAngle = i % 2 === 0 ? baseAngle : baseAngle + Math.PI;
          const delay = i * 0.11;
          const spawnSwing = (): void => {
            this.meleeArcs.push({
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
            this.delayedCasts.push({ timer: delay, action: spawnSwing });
          }
        }
        return;
      }

      case 'orbiting_blades': {
        const orbitRadius = 78 * Math.sqrt(ctx.stats.areaMult);
        this.orbits = this.orbits.filter((o) => o.sourceId !== 'orbiting_blades');
        this.orbits.push({
          sourceId: 'orbiting_blades',
          visualKind: 'blade',
          color: PALETTE.periwinkle,
          count,
          orbitRadius,
          itemRadius: Math.max(16, area * 0.85),
          angularSpeed: stats.speed / Math.max(30, orbitRadius),
          baseAngle: Math.random() * Math.PI * 2,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          hitCooldowns: new Map(),
        });
        return;
      }

      case 'shield_bash': {
        const bashes = Math.min(4, count);
        const tauntRadius = Math.max(area * 1.5, 185);
        // Wafer Aegis bash refreshes a modest personal shield barrier on cast
        ctx.grantShieldInRadius?.(p.x, p.y, 28, Math.max(6, Math.round(6 + damage * 0.12)), 4.5);
        for (let i = 0; i < bashes; i++) {
          const delay = i * 0.14;
          const spawnBash = (): void => {
            const aimNow = this.getAimAngle(ctx);
            this.meleeArcs.push({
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
            this.delayedCasts.push({ timer: delay, action: spawnBash });
          }
        }
        return;
      }

      case 'shockwave_stomp': {
        this.novas.push({
          sourceId: 'shockwave_stomp',
          x: p.x,
          y: p.y,
          maxRadius: area,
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
        return;
      }

      case 'spinning_axe': {
        const spread = count > 1 ? Math.min(1.1, (count - 1) * 0.28) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'chain_flail': {
        const orbitRadius = 94 * Math.sqrt(ctx.stats.areaMult);
        this.orbits = this.orbits.filter((o) => o.sourceId !== 'chain_flail');
        this.orbits.push({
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
        return;
      }

      case 'ground_slam': {
        for (let i = 0; i < count; i++) {
          const dist = 76 + i * (area * 0.95);
          const sx = p.x + Math.cos(baseAngle) * dist;
          const sy = p.y + Math.sin(baseAngle) * dist;
          this.strikes.push({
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
        return;
      }

      case 'holy_hammer': {
        const targets = this.pickTargetEnemies(ctx, count, 380);
        for (let i = 0; i < count; i++) {
          const t = targets[i];
          const hx = t
            ? t.x + (Math.random() - 0.5) * 18
            : p.x + Math.cos(baseAngle + i * 1.2) * 120;
          const hy = t
            ? t.y + (Math.random() - 0.5) * 18
            : p.y + Math.sin(baseAngle + i * 1.2) * 120;
          this.strikes.push({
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
        return;
      }

      case 'spear_thrust': {
        const thrusts = Math.min(5, count);
        const reach = 175 * ctx.stats.areaMult;
        for (let i = 0; i < thrusts; i++) {
          const delay = i * 0.085;
          const angleOffset = thrusts === 1 ? 0 : (i - (thrusts - 1) / 2) * 0.16;
          const spawnThrust = (): void => {
            const aimNow = this.getAimAngle(ctx) + angleOffset;
            this.beams.push({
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
            this.delayedCasts.push({ timer: delay, action: spawnThrust });
          }
        }
        return;
      }

      case 'blade_dash': {
        const dashes = Math.min(5, count);
        const spread = dashes > 1 ? Math.min(0.85, (dashes - 1) * 0.28) : 0;
        for (let i = 0; i < dashes; i++) {
          const angle =
            dashes === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (dashes - 1);
          this.projectiles.push({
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
        return;
      }

      // ----------------------------------------------------------------------
      // ALCHEMIST (10)
      // ----------------------------------------------------------------------
      case 'healing_mist': {
        const auraBoost = ctx.stats.hasAuraRadiusBoost ? 1.25 : 1;
        const zoneRadius = area * auraBoost;
        for (let i = 0; i < count; i++) {
          const offsetAngle = baseAngle + (i * Math.PI * 2) / Math.max(1, count);
          const dist = i === 0 ? 18 : 54;
          const zx = p.x + Math.cos(offsetAngle) * dist;
          const zy = p.y + Math.sin(offsetAngle) * dist;
          this.zones.push({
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
        return;
      }

      case 'acid_flask': {
        const targets = this.pickTargetEnemies(ctx, count, 380);
        for (let i = 0; i < count; i++) {
          const t = targets[i];
          const tx = t
            ? t.x + (Math.random() - 0.5) * 18
            : p.x + Math.cos(baseAngle + (i - (count - 1) / 2) * 0.35) * (120 + i * 24);
          const ty = t
            ? t.y + (Math.random() - 0.5) * 18
            : p.y + Math.sin(baseAngle + (i - (count - 1) / 2) * 0.35) * (120 + i * 24);
          this.zones.push({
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
        return;
      }

      case 'haste_aura': {
        const auraRadius = area * (ctx.stats.hasAuraRadiusBoost ? 1.25 : 1);
        ctx.grantHasteInRadius?.(p.x, p.y, auraRadius, 2.8);
        this.novas.push({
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
        return;
      }

      case 'protective_ward': {
        const auraRadius = 135 * ctx.stats.areaMult * (ctx.stats.hasAuraRadiusBoost ? 1.25 : 1);
        const shieldAmount = Math.max(4, Math.round(4 + damage * 0.16));
        ctx.grantShieldInRadius?.(p.x, p.y, auraRadius, shieldAmount, 3.0);
        const orbitRadius = 68 * Math.sqrt(ctx.stats.areaMult);
        this.orbits = this.orbits.filter((o) => o.sourceId !== 'protective_ward');
        this.orbits.push({
          sourceId: 'protective_ward',
          visualKind: 'ward',
          color: PALETTE.butterLight,
          count,
          orbitRadius,
          itemRadius: Math.max(14, area * 0.8),
          angularSpeed: stats.speed / Math.max(32, orbitRadius),
          baseAngle: Math.random() * Math.PI * 2,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          hitCooldowns: new Map(),
          shieldPulseTimer: 2.8,
          shieldAmount: Math.max(2, Math.round(shieldAmount * 0.4)),
        });
        ctx.spawnRingParticle(p.x, p.y, PALETTE.butterLight, auraRadius * 0.7, 0.35);
        return;
      }

      case 'venom_nova': {
        this.novas.push({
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
        return;
      }

      case 'frost_tonic': {
        const spread = count > 1 ? Math.min(0.45, (count - 1) * 0.14) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'bouncing_vial': {
        const spread = count > 1 ? Math.min(0.55, (count - 1) * 0.16) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'revive_totem': {
        const auraBoost = ctx.stats.hasAuraRadiusBoost ? 1.25 : 1;
        const maxTotems = Math.min(3, count);
        const existing = this.totems.filter((t) => t.sourceId === 'revive_totem');
        while (existing.length >= maxTotems) {
          const oldest = existing.shift();
          if (oldest) {
            const idx = this.totems.indexOf(oldest);
            if (idx >= 0) this.totems.splice(idx, 1);
          }
        }
        const tx = p.x + Math.cos(baseAngle) * 34;
        const ty = p.y + Math.sin(baseAngle) * 34;
        this.totems.push({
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
        return;
      }

      case 'gravity_potion': {
        const targets = this.pickTargetEnemies(ctx, count, 380);
        for (let i = 0; i < count; i++) {
          const t = targets[i];
          const tx = t
            ? t.x
            : p.x + Math.cos(baseAngle + (i - (count - 1) / 2) * 0.45) * 140;
          const ty = t
            ? t.y
            : p.y + Math.sin(baseAngle + (i - (count - 1) / 2) * 0.45) * 140;
          this.zones.push({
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
          });
          ctx.spawnRingParticle(tx, ty, PALETTE.lavenderLight, area, 0.3);
        }
        return;
      }

      case 'starlight_elixir': {
        const spread = count > 1 ? Math.min(1.0, (count - 1) * 0.24) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      // ----------------------------------------------------------------------
      // MOCHI BRAWLER (10)
      // ----------------------------------------------------------------------
      case 'whipped_knuckles': {
        const punches = Math.min(4, count);
        for (let i = 0; i < punches; i++) {
          const sideSign = (this.knuckleToggle + i) % 2 === 0 ? 1 : -1;
          const delay = i * 0.08;
          const spawnPunch = (): void => {
            const aimNow = this.getAimAngle(ctx);
            this.meleeArcs.push({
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
            this.delayedCasts.push({ timer: delay, action: spawnPunch });
          }
        }
        this.knuckleToggle = (this.knuckleToggle + 1) % 2;
        return;
      }

      case 'caramel_uppercut': {
        const swings = Math.min(3, count);
        const pullRadius = Math.max(area * 1.45, 130);
        for (let i = 0; i < swings; i++) {
          const delay = i * 0.14;
          const spawnUppercut = (): void => {
            const aimNow = this.getAimAngle(ctx);
            // Slightly pull nearby mobs into melee range before delivering the heavy uppercut
            const nearby = ctx.spatialHash.queryRadius(
              ctx.player.x,
              ctx.player.y,
              pullRadius,
              this.queryBuf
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
            this.meleeArcs.push({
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
            this.delayedCasts.push({ timer: delay, action: spawnUppercut });
          }
        }
        return;
      }

      case 'berry_dropkick': {
        const kicks = Math.min(4, count);
        for (let i = 0; i < kicks; i++) {
          const angle =
            kicks === 1 ? baseAngle : baseAngle + (i - (kicks - 1) / 2) * 0.28;
          this.projectiles.push({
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
        return;
      }

      case 'tapioca_stomp': {
        // Mochi Wrecking Ball (rolling_boulder): slams forward, rebounds back to Brawler, crushes foes twice
        const balls = Math.min(3, Math.max(1, count));
        for (let i = 0; i < balls; i++) {
          const offset = balls > 1 ? (i - (balls - 1) * 0.5) * 0.35 : 0;
          const angle = baseAngle + offset;
          const speed = Math.max(300, stats.speed || 340);
          this.boulders.push({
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
        return;
      }

      case 'dough_hook': {
        const spread = count > 1 ? Math.min(0.85, (count - 1) * 0.22) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'jam_knuckle_aura': {
        const orbitRadius = 64 * Math.sqrt(ctx.stats.areaMult);
        this.orbits = this.orbits.filter((o) => o.sourceId !== 'jam_knuckle_aura');
        this.orbits.push({
          sourceId: 'jam_knuckle_aura',
          visualKind: 'fist',
          color: PALETTE.roseDark,
          count,
          orbitRadius,
          itemRadius: Math.max(15, area * 0.85),
          angularSpeed: stats.speed / Math.max(30, orbitRadius),
          baseAngle: Math.random() * Math.PI * 2,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          hitCooldowns: new Map(),
        });
        return;
      }

      case 'matcha_palm': {
        // Pressure-Point Mark (detonation_mark): stamps nearby foes with delayed chi-marks that pop + drop Berry Orbs
        const targets = this.pickTargetEnemies(ctx, Math.max(2, count + 1), 290);
        for (let i = 0; i < targets.length; i++) {
          const t = targets[i];
          this.marks.push({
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
        return;
      }

      case 'red_bean_smash': {
        const targets = this.pickTargetEnemies(ctx, count, 280);
        for (let i = 0; i < count; i++) {
          const t = targets[i];
          const tx = t
            ? t.x + (Math.random() - 0.5) * 16
            : p.x + Math.cos(baseAngle + (i - (count - 1) / 2) * 0.45) * 95;
          const ty = t
            ? t.y + (Math.random() - 0.5) * 16
            : p.y + Math.sin(baseAngle + (i - (count - 1) / 2) * 0.45) * 95;
          this.strikes.push({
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
        return;
      }

      case 'sesame_flurry': {
        const coneRad = 0.58;
        for (let i = 0; i < count; i++) {
          const t = count === 1 ? 0.5 : i / (count - 1);
          const angle = baseAngle - coneRad / 2 + coneRad * t;
          this.projectiles.push({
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
        return;
      }

      case 'syrup_counter': {
        // Mochi Guard Counter (counter_stance): arms elastic vampiric guard; taking damage or expiring fires haymaker shockwave
        this.counterStances = this.counterStances.filter((c) => c.sourceId !== 'syrup_counter');
        this.counterStances.push({
          sourceId: 'syrup_counter',
          variant: 'mochi_guard',
          color: PALETTE.peach,
          radius: Math.max(96, area * 1.2),
          damage: damage * 2.2,
          knockback: kb * 1.4,
          age: 0,
          maxLife: 1.5,
          consumed: false,
          stunDuration: 0.7,
          healOnTrigger: Math.max(2, Math.round(p.maxHp * 0.02)),
          pullStrength: 85,
        });
        ctx.spawnRingParticle(p.x, p.y, PALETTE.peach, 40, 0.25);
        return;
      }

      // ----------------------------------------------------------------------
      // CLASS-EXCLUSIVE UNIQUE MECHANICS (REPLACED OVERLAPS)
      // ----------------------------------------------------------------------
      case 'caramel_beam': {
        // Catalyst Pop (detonation_mark): marks enemies with volatile glaze that detonates active debuffs
        const targets = this.pickTargetEnemies(ctx, Math.max(2, count + 1), 390);
        for (let i = 0; i < targets.length; i++) {
          const t = targets[i];
          this.marks.push({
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
        return;
      }

      case 'frosting_nova': {
        // Target-Lock Flare (detonation_mark): paints highest-HP enemy with orbital laser reticle -> high-crit strike
        const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 460, this.queryBuf);
        const sorted = candidates
          .filter((e) => e.alive)
          .sort((a, b) => (b.isBoss ? 1e9 : b.hp) - (a.isBoss ? 1e9 : a.hp));
        const markCount = Math.min(3, Math.max(1, count));
        for (let i = 0; i < markCount && i < sorted.length; i++) {
          const t = sorted[i];
          this.marks.push({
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
        return;
      }

      case 'boba_volley': {
        // Mirage Macaron (tripwire_trap decoy): spawns taunting pastel decoy macaron that shatters into boba nova
        const decoys = Math.min(2, Math.max(1, Math.ceil(count / 2)));
        for (let i = 0; i < decoys; i++) {
          const a = baseAngle + (i - (decoys - 1) * 0.5) * 0.7;
          const dx = p.x + Math.cos(a) * 95;
          const dy = p.y + Math.sin(a) * 95;
          const tauntRadius = Math.max(180, area * 3.5);
          this.tripwires.push({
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
        return;
      }

      case 'sprinkle_chakram': {
        const spread = count > 1 ? Math.min(0.95, (count - 1) * 0.26) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'marshmallow_turret': {
        // Sugar-Glass Prism (prism_relay): deploys crystal prisms that link with slicing pastel lasers
        const maxPrisms = Math.min(4, Math.max(2, count + 1));
        while (this.prisms.filter((pr) => pr.variant === 'prism').length >= maxPrisms) {
          const idx = this.prisms.findIndex((pr) => pr.variant === 'prism');
          if (idx >= 0) this.prisms.splice(idx, 1);
          else break;
        }
        const a = baseAngle + (Math.random() - 0.5) * 1.4;
        const dist = 75 + Math.random() * 45;
        const px = p.x + Math.cos(a) * dist;
        const py = p.y + Math.sin(a) * dist;
        this.prisms.push({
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
        return;
      }

      case 'gingerbread_sentry': {
        // Waffle Rally Banner (rally_banner): intercepts enemy projectiles + grants nearby allies +15% DR
        const maxBanners = Math.min(2, Math.max(1, count));
        while (this.banners.filter((b) => b.variant === 'banner').length >= maxBanners) {
          const idx = this.banners.findIndex((b) => b.variant === 'banner');
          if (idx >= 0) this.banners.splice(idx, 1);
          else break;
        }
        const bx = p.x + Math.cos(baseAngle) * 34;
        const by = p.y + Math.sin(baseAngle) * 34;
        this.banners.push({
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
          drBonus: 0.15,
          orbitAngle: 0,
          count: 1,
        });
        ctx.spawnRingParticle(bx, by, PALETTE.butter, 65, 0.35);
        return;
      }

      case 'gelatin_dispenser': {
        // Alchemical Syphon (tether_link): links Alchemist to nearest elite/boss, draining HP to heal nearby allies
        const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 400, this.queryBuf);
        const sorted = candidates
          .filter((e) => e.alive)
          .sort((a, b) => (b.isBoss ? 1e9 : b.isElite ? 1e6 : b.hp) - (a.isBoss ? 1e9 : a.isElite ? 1e6 : a.hp));
        const links = Math.min(2, Math.max(1, count));
        for (let i = 0; i < links && i < sorted.length; i++) {
          const t = sorted[i];
          this.tethers.push({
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
        return;
      }

      case 'cotton_candy_mist': {
        // Pop-Rock Hex (detonation_mark): stamps delayed explosive marks onto clusters (1.6s or instant on kill)
        const targets = this.pickTargetEnemies(ctx, Math.max(2, count + 2), 380);
        for (let i = 0; i < targets.length; i++) {
          const t = targets[i];
          this.marks.push({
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
        return;
      }

      case 'pop_rocks_mine': {
        // Peppermint Tripwire (tripwire_trap): deploys two candy-cane stakes linked by a taut laser wire
        const wires = Math.min(3, Math.max(1, count));
        const perp = baseAngle + Math.PI / 2;
        const halfSpan = Math.max(58, area * 1.05);
        for (let i = 0; i < wires; i++) {
          const dist = 95 + i * 44;
          const cx = p.x + Math.cos(baseAngle) * dist;
          const cy = p.y + Math.sin(baseAngle) * dist;
          this.tripwires.push({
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
        return;
      }

      case 'waffle_bulwark': {
        // Nougat Barricade (tripwire_trap barricade): physical candy wall ahead of Knight blocking/bouncing mobs & shots
        const halfSpan = Math.max(56, area * 0.85);
        const perp = baseAngle + Math.PI / 2;
        const cx = p.x + Math.cos(baseAngle) * 72;
        const cy = p.y + Math.sin(baseAngle) * 72;
        this.tripwires = this.tripwires.filter((t) => t.sourceId !== 'waffle_bulwark');
        this.tripwires.push({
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
        return;
      }

      case 'mango_salsa_ring': {
        // Blood-Berry Tether (tether_link): latches crimson berry tether onto nearest Boss/Elite -> drains HP + Berry Orbs
        const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 340, this.queryBuf);
        const sorted = candidates
          .filter((e) => e.alive)
          .sort((a, b) => (b.isBoss ? 1e9 : b.isElite ? 1e6 : b.hp) - (a.isBoss ? 1e9 : a.isElite ? 1e6 : a.hp));
        const links = Math.min(2, Math.max(1, count));
        for (let i = 0; i < links && i < sorted.length; i++) {
          const t = sorted[i];
          this.tethers.push({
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
        return;
      }

      case 'licorice_whip': {
        // Taffy Singularity Link (tether_link): tethers up to 3 nearby enemies together, pulling inward & sharing damage
        const targets = this.pickTargetEnemies(ctx, Math.max(3, count + 2), 360);
        for (let i = 0; i + 1 < targets.length; i++) {
          const a = targets[i];
          const b = targets[i + 1];
          this.tethers.push({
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
        return;
      }

      case 'lychee_haymaker_wave': {
        // Phantom Afterimage (prism_relay echo-clone): leaves glowing mochi clone that mimics melee punch 0.4s later
        const clones = Math.min(2, Math.max(1, count));
        for (let i = 0; i < clones; i++) {
          const offset = (i - (clones - 1) * 0.5) * 32;
          const cx = p.x - Math.cos(baseAngle) * 18 + Math.cos(baseAngle + Math.PI / 2) * offset;
          const cy = p.y - Math.sin(baseAngle) * 18 + Math.sin(baseAngle + Math.PI / 2) * offset;
          this.prisms.push({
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
        return;
      }

      case 'jawbreaker_sling': {
        // Pinball Jawbreaker (rolling_boulder): rebounds off viewport edges & foes, gaining +15% dmg per bounce
        const balls = Math.min(3, Math.max(1, count));
        for (let i = 0; i < balls; i++) {
          const offset = balls > 1 ? (i - (balls - 1) * 0.5) * 0.3 : 0;
          const angle = baseAngle + offset;
          const speed = Math.max(380, stats.speed || 420);
          this.boulders.push({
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
        return;
      }

      case 'taffy_tether': {
        // Bola Snare (tether_link): wraps a target, rooting them and yanking nearby mobs into the knot
        const targets = this.pickTargetEnemies(ctx, Math.max(1, Math.min(3, count)), 380);
        for (let i = 0; i < targets.length; i++) {
          const t = targets[i];
          this.tethers.push({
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
        return;
      }

      case 'choco_bell_chime': {
        // Riposte Parry (counter_stance): golden wafer parry stance -> absorbing hit or expiring fires 360° golden counter-slash
        this.counterStances = this.counterStances.filter((c) => c.sourceId !== 'choco_bell_chime');
        this.counterStances.push({
          sourceId: 'choco_bell_chime',
          variant: 'riposte',
          color: PALETTE.butter,
          radius: Math.max(115, area * 0.8),
          damage: damage * 1.9,
          knockback: Math.max(220, kb * 1.5),
          age: 0,
          maxLife: 1.6,
          consumed: false,
          stunDuration: 0.85,
          healOnTrigger: 0,
        });
        ctx.spawnRingParticle(p.x, p.y, PALETTE.butter, 42, 0.25);
        return;
      }

      case 'fizzy_soda_arc': {
        // Fizzy Chain-Flask (rolling_boulder splitting_flask): throws pressurized flask splitting into 3 bouncing mini-vials
        const flasks = Math.min(2, Math.max(1, Math.ceil(count / 2)));
        for (let i = 0; i < flasks; i++) {
          const angle = baseAngle + (i - (flasks - 1) * 0.5) * 0.32;
          const speed = 320;
          this.boulders.push({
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
        return;
      }

      case 'taro_seismic_line': {
        // Taro Leech Bats (rally_banner vamp-swarm): swirling pastel taro-berry bats that bite nearby foes & spawn heal orbs
        this.banners = this.banners.filter((b) => b.sourceId !== 'taro_seismic_line');
        this.banners.push({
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
        return;
      }

      case 'caramel_lance_volley': {
        // Rolling Jawbreaker (rolling_boulder): gigantic caramel boulder crushing mobs & growing per hit
        const bouldersToRoll = Math.min(3, Math.max(1, Math.ceil(count / 2)));
        for (let i = 0; i < bouldersToRoll; i++) {
          const offset = bouldersToRoll > 1 ? (i - (bouldersToRoll - 1) * 0.5) * 0.34 : 0;
          const angle = baseAngle + offset;
          const speed = Math.max(250, (stats.speed || 280) * 0.85);
          this.boulders.push({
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
        return;
      }

      case 'honeycomb_drones': {
        // Honeybee Escort (rally_banner ally-escort): golden bees orbit lowest-HP ally, intercepting close mobs & granting shields
        const escortTarget = ctx.getLowestHpAlly?.() ?? { id: p.id, x: p.x, y: p.y };
        this.banners = this.banners.filter((b) => b.sourceId !== 'honeycomb_drones');
        this.banners.push({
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
        return;
      }

      case 'sakura_kunai':
      case 'slipstream_ribbon':
      case 'licorice_kusarigama':
      case 'crescent_slash':
      case 'smoke_bomb':
      case 'kawarimi_log':
      case 'shadow_clone':
      case 'silent_steps':
      case 'death_mark':
      case 'shadow_strike':
      case 'caltrop_sprinkles':
      case 'paper_bomb':
      case 'mint_wind_fan':
      case 'close_call':
      case 'petal_storm':
      case 'ink_snare':
        this.executeShinobiAbility(id, stats, ctx, baseAngle, damage, area, kb, count, pierce);
        return;

      case 'sour_candy_core':
      case 'rock_candy_prism':
      case 'wafer_scope':
      case 'cinnamon_boots':
      case 'sponge_cake_padding':
      case 'nougat_gauntlets':
      case 'sugar_glass_lens':
      case 'vanilla_censer':
      case 'mochi_glaze_wraps':
      case 'yuzu_adrenaline': {
        // Pure passive abilities apply continuous bonuses in buildComputedStats()
        return;
      }

      default:
        assertNever(id);
    }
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

    switch (id) {
      // ----------------------------------------------------------------------
      // MAGE SYNERGIES (5)
      // ----------------------------------------------------------------------
      case 'firestorm': {
        const isSwarmFork = branch.branch !== 'B';
        if (isSwarmFork) {
          // Toffee Twister: tornadoes pinwheel evenly around the hero and spiral OUTWARD (never back in),
          // with a tight pull (hitbox ×1.1) that carries caught enemies along with the tornado.
          const radius = Math.max(36, area * 0.72);
          for (let i = 0; i < count; i++) {
            const angle = baseAngle + (Math.PI * 2 * i) / count;
            const spawnOffset = 26;
            this.projectiles.push({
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
              finishDamage: damage * 0.8,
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
              explosiveRadius: area * 1.35,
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
          this.projectiles.push({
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
        return;
      }

      case 'absolute_zero': {
        // Massive frost nova (freeze_slow) + radial_ice_lances (shatter_bonus)
        this.novas.push({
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
          this.projectiles.push({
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
        return;
      }

      case 'tempest_lance': {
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
          this.beams.push({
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
        return;
      }

      case 'eclipse_singularity': {
        // Perpetual dark-arcane orbiting orbs + emit_homing_bolts + gravity_drag
        const orbitRadius = 88 * Math.sqrt(ctx.stats.areaMult);
        const existing = this.orbits.find((o) => o.sourceId === 'eclipse_singularity');
        const startAngle = existing ? existing.baseAngle : Math.random() * Math.PI * 2;
        this.orbits = this.orbits.filter((o) => o.sourceId !== 'eclipse_singularity');
        this.orbits.push({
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
          emitBoltTimer: 0.35,
          gravityDragRadius: 115 * ctx.stats.areaMult,
        });
        return;
      }

      case 'cataclysm': {
        // Colossal meteors + radial_earth_spikes + heavy_screen_shake + seismic_knockback
        const targets = this.pickTargetEnemies(ctx, count, 480);
        for (let i = 0; i < count; i++) {
          const t = targets[i];
          const mx = t
            ? t.x + (Math.random() - 0.5) * 40
            : p.x + (Math.random() - 0.5) * 380;
          const my = t
            ? t.y + (Math.random() - 0.5) * 40
            : p.y + (Math.random() - 0.5) * 280;
          this.strikes.push({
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
        return;
      }

      // ----------------------------------------------------------------------
      // RANGER SYNERGIES (5)
      // ----------------------------------------------------------------------
      case 'smart_bullets': {
        // Rapid curving auto-lock rounds: rapid_homing, retarget_on_pierce, crit_precision.
        // SWARM (Gummy Swarm Volley): light gummy rounds bounce off bosses (×0.6) and lose 25% damage
        // per retarget. BOSS (Hard Candy Hunters): +25% bonus crit and armor shred on hit.
        const isSwarmFork = branch.branch !== 'B';
        const spread = Math.min(1.1, (count - 1) * 0.16);
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'starlight_railgun': {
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
          this.beams.push({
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
        return;
      }

      case 'cluster_cannon': {
        // Wide cone of explosive shrapnel shells: explosive_cone, cluster_shrapnel, heavy_knockback
        const coneRad = 0.78;
        for (let i = 0; i < count; i++) {
          const t = count === 1 ? 0.5 : i / (count - 1);
          const angle = baseAngle - coneRad / 2 + coneRad * t;
          this.projectiles.push({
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
        return;
      }

      case 'glacial_ricochet': {
        // Hyper-bouncing frost slugs: freeze_slow, splinter_on_bounce, high_ricochet
        const spread = count > 1 ? Math.min(0.75, (count - 1) * 0.16) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      case 'artillery_barrage': {
        // Up to 3 twin-barrel artillery turrets: turret_calls_arrow_rain, rapid_turret_fire, extended_range
        const maxTurrets = count;
        const existing = this.turrets.filter((t) => t.sourceId === 'artillery_barrage');
        if (existing.length >= maxTurrets) {
          const oldest = existing[0];
          const idx = this.turrets.indexOf(oldest);
          if (idx >= 0) this.turrets.splice(idx, 1);
        }
        const placeAngle = baseAngle + (existing.length * 2.1) + (Math.random() - 0.5) * 0.5;
        const tx = p.x + Math.cos(placeAngle) * 54;
        const ty = p.y + Math.sin(placeAngle) * 54;
        this.turrets.push({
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
        });
        ctx.spawnRingParticle(tx, ty, PALETTE.mint, 42, 0.3);
        return;
      }

      // ----------------------------------------------------------------------
      // KNIGHT SYNERGIES (5)
      // ----------------------------------------------------------------------
      case 'whirlwind_tempest': {
        // 6 giant orbiting porcelain greatswords + 360_cleave_pulse + perpetual_orbit
        const orbitRadius = Math.max(82, area * 0.88);
        const existing = this.orbits.find((o) => o.sourceId === 'whirlwind_tempest');
        const startAngle = existing ? existing.baseAngle : baseAngle;
        this.orbits = this.orbits.filter((o) => o.sourceId !== 'whirlwind_tempest');
        this.orbits.push({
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
        return;
      }

      case 'bastion_quake': {
        // Double-ringed porcelain bastion quake: double_shockwave_ring, massive_knockback, micro_stun, 2.5s aggro peel
        const rings = Math.max(2, stats.count);
        const tauntRadius = Math.max(area * 1.25, 220);
        for (let i = 0; i < rings; i++) {
          const delay = i * 0.22;
          const spawnRing = (): void => {
            this.novas.push({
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
            this.delayedCasts.push({ timer: delay, action: spawnRing });
          }
        }
        return;
      }

      case 'reapers_pendulum': {
        // Heavy spiraling boomerang flail-axes: spiral_boomerang, bleed_bonus_crit, infinite_pierce
        for (let i = 0; i < count; i++) {
          const angle = baseAngle + (i * Math.PI * 2) / count;
          this.projectiles.push({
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
        return;
      }

      case 'divine_judgment': {
        // Towering holy hammers + seismic_aftershock + holy_crater + minor_lifesteal
        const targets = this.pickTargetEnemies(ctx, count, 450);
        for (let i = 0; i < count; i++) {
          const t = targets[i];
          const hx = t
            ? t.x + (Math.random() - 0.5) * 28
            : p.x + Math.cos(baseAngle + i * 1.25) * 145;
          const hy = t
            ? t.y + (Math.random() - 0.5) * 28
            : p.y + Math.sin(baseAngle + i * 1.25) * 145;
          this.strikes.push({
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
        return;
      }

      case 'valkyrie_blitz': {
        // 4 high-speed valkyrie spear phantoms: multi_phantom_dash, piercing_trail, high_speed_blitz
        const targets = this.pickTargetEnemies(ctx, count, 460);
        for (let i = 0; i < count; i++) {
          const t = targets[i];
          const angle = t
            ? Math.atan2(t.y - p.y, t.x - p.x) + (i - (count - 1) / 2) * 0.08
            : baseAngle + (i - (count - 1) / 2) * 0.35;
          this.projectiles.push({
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
        return;
      }

      // ----------------------------------------------------------------------
      // ALCHEMIST SYNERGIES (5)
      // ----------------------------------------------------------------------
      case 'sanctuary_choir': {
        const auraBoost = ctx.stats.hasAuraRadiusBoost ? 1.25 : 1;
        const zoneRadius = area * auraBoost;
        for (let i = 0; i < count; i++) {
          const offsetAngle = baseAngle + (i * Math.PI * 2) / Math.max(1, count);
          const dist = i === 0 ? 12 : 68;
          const zx = p.x + Math.cos(offsetAngle) * dist;
          const zy = p.y + Math.sin(offsetAngle) * dist;
          this.zones.push({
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
            healPerTick: Math.max(2, Math.round(2 + damage * 0.05)),
            grantHasteSec: 2.2,
          });
          ctx.spawnRingParticle(zx, zy, PALETTE.butter, zoneRadius, 0.4);
        }
        return;
      }

      case 'caustic_singularity': {
        const targets = this.pickTargetEnemies(ctx, count, 400);
        for (let i = 0; i < count; i++) {
          const t = targets[i];
          const tx = t
            ? t.x
            : p.x + Math.cos(baseAngle + (i - (count - 1) / 2) * 0.5) * 145;
          const ty = t
            ? t.y
            : p.y + Math.sin(baseAngle + (i - (count - 1) / 2) * 0.5) * 145;
          this.zones.push({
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
        return;
      }

      case 'aegis_lantern': {
        const auraBoost = ctx.stats.hasAuraRadiusBoost ? 1.25 : 1;
        const maxLanterns = Math.min(3, count);
        const existing = this.totems.filter((t) => t.sourceId === 'aegis_lantern');
        while (existing.length >= maxLanterns) {
          const oldest = existing.shift();
          if (oldest) {
            const idx = this.totems.indexOf(oldest);
            if (idx >= 0) this.totems.splice(idx, 1);
          }
        }
        const tx = p.x + Math.cos(baseAngle) * 38;
        const ty = p.y + Math.sin(baseAngle) * 38;
        const lanternRadius = area * auraBoost;
        this.totems.push({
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
          reviveBoostMult: 2.5,
          soloReviveRate: 0.75,
        });
        ctx.grantShieldInRadius?.(tx, ty, lanternRadius, Math.max(18, Math.round(damage * 0.4)), 6.0);
        ctx.spawnRingParticle(tx, ty, PALETTE.butter, lanternRadius * 0.7, 0.42);
        return;
      }

      case 'plague_glacier': {
        this.novas.push({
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
        return;
      }

      case 'celestial_panacea': {
        const spread = count > 1 ? Math.min(0.75, (count - 1) * 0.16) : 0;
        for (let i = 0; i < count; i++) {
          const angle =
            count === 1 ? baseAngle : baseAngle - spread / 2 + (spread * i) / (count - 1);
          this.projectiles.push({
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
        return;
      }

      // ----------------------------------------------------------------------
      // MOCHI BRAWLER SYNERGIES (5)
      // ----------------------------------------------------------------------
      case 'mochi_haymaker': {
        const isBossFork = branch.branch === 'B';
        const swings = Math.min(5, count);
        const pullRadius = Math.max(area * 1.45, 165);
        for (let i = 0; i < swings; i++) {
          const delay = i * (isBossFork ? 0.12 : 0.08);
          const sideSign = i % 2 === 0 ? 1 : -1;
          const spawnHaymaker = (): void => {
            const aimNow = this.getAimAngle(ctx);
            const nearby = ctx.spatialHash.queryRadius(
              ctx.player.x,
              ctx.player.y,
              pullRadius,
              this.queryBuf
            );
            for (let k = 0; k < nearby.length; k++) {
              const enemy = nearby[k];
              if (!enemy.alive || enemy.isBoss) continue;
              const dx = ctx.player.x - enemy.x;
              const dy = ctx.player.y - enemy.y;
              const dist = Math.hypot(dx, dy);
              if (dist > 34) {
                const pullDist = Math.min(34, dist - 28) * (1 - enemy.knockbackResist * 0.55);
                enemy.x += (dx / dist) * pullDist;
                enemy.y += (dy / dist) * pullDist;
              }
            }
            this.meleeArcs.push({
              sourceId: branch.id,
              visualKind: isBossFork ? 'uppercut' : 'knuckle',
              angle: isBossFork ? aimNow : aimNow + sideSign * (i >= 2 ? Math.PI : 0.14),
              arcSpread: isBossFork ? 1.45 : 1.6,
              radius: area * 1.08,
              forwardOffset: 24,
              color: branch.color,
              damage,
              knockback: kb,
              age: 0,
              maxLife: stats.duration,
              hitIds: new Set(),
              maxTargets: 4 + Math.min(2, ctx.stats.pierceBonus),
              healOnHit: isBossFork ? 3 : 2,
              healOnKill: isBossFork ? 4 : 2,
              bonusCritChance: isBossFork ? 0.25 : 0.1,
              armorShredDuration: isBossFork ? 3.5 : undefined,
              armorShredBonus: isBossFork ? 0.25 : undefined,
            });
            ctx.spawnRingParticle(ctx.player.x, ctx.player.y, branch.color, area * 0.78, 0.22);
          };
          if (delay === 0) spawnHaymaker();
          else this.delayedCasts.push({ timer: delay, action: spawnHaymaker });
        }
        ctx.addScreenShake(3.0, 0.14);
        return;
      }

      case 'crimson_meteor_drop': {
        const isBossFork = branch.branch === 'B';
        const balls = isBossFork ? 1 : 3;
        for (let i = 0; i < balls; i++) {
          const offset = balls > 1 ? (i - (balls - 1) * 0.5) * 0.42 : 0;
          const angle = baseAngle + offset;
          const speed = isBossFork ? 390 : 350;
          this.boulders.push({
            sourceId: branch.id,
            variant: 'wrecking_ball',
            x: p.x,
            y: p.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            speed,
            radius: isBossFork ? Math.max(36, area * 0.4) : Math.max(24, area * 0.28),
            maxRadius: isBossFork ? Math.max(52, area * 0.56) : Math.max(34, area * 0.38),
            color: branch.color,
            damage: isBossFork ? damage * 1.45 : damage * 0.9,
            knockback: kb * 1.35,
            age: 0,
            maxLife: 2.3,
            rotation: angle,
            bouncesLeft: isBossFork ? 2 : 3,
            bounceDamageBonus: 0.25,
            splitCount: 0,
            returnToPlayer: true,
            returning: false,
            stunDuration: isBossFork ? 1.0 : 0.5,
            vampHeal: isBossFork ? Math.max(2, Math.round(p.maxHp * 0.015)) : 1,
            armorShredBonus: isBossFork ? 0.25 : undefined,
            hitCooldowns: new Map(),
          });
        }
        ctx.addScreenShake(3.2, 0.14);
        return;
      }

      case 'glazed_cyclone': {
        const orbitRadius = Math.max(76, area * 0.82);
        this.orbits = this.orbits.filter((o) => o.sourceId !== branch.id && o.sourceId !== 'glazed_cyclone');
        this.orbits.push({
          sourceId: branch.id,
          visualKind: 'fist',
          color: branch.color,
          count,
          orbitRadius,
          itemRadius: 20,
          angularSpeed: stats.speed / Math.max(36, orbitRadius),
          baseAngle: Math.random() * Math.PI * 2,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          hitCooldowns: new Map(),
          gravityDragRadius: branch.branch === 'A' ? orbitRadius * 1.9 : orbitRadius * 1.35,
          cleavePulseTimer: 0.75,
        });
        return;
      }

      case 'azuki_cataclysm': {
        const isBossFork = branch.branch === 'B';
        const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 380, this.queryBuf).filter((e) => e.alive);
        const targets = isBossFork
          ? candidates.sort((a, b) => (b.isBoss ? 1e9 : b.hp) - (a.isBoss ? 1e9 : a.hp)).slice(0, 2)
          : this.pickTargetEnemies(ctx, Math.max(4, count + 1), 360);
        for (let i = 0; i < targets.length; i++) {
          const t = targets[i];
          this.marks.push({
            sourceId: branch.id,
            variant: 'pressure_point',
            enemyId: t.id,
            x: t.x,
            y: t.y,
            radius: Math.max(66, area * 1.15),
            color: branch.color,
            damage: isBossFork ? damage * 2.1 : damage * 1.35,
            knockback: kb,
            age: 0,
            fuseDuration: isBossFork ? 0.95 : 1.15,
            detonated: false,
            lingerAge: 0,
            bonusCritChance: isBossFork ? 0.25 : 0.1,
            bossDamageMult: isBossFork ? 1.45 : 1.0,
            spawnVampOrb: true,
            chainOnPop: !isBossFork,
          });
          ctx.spawnRingParticle(t.x, t.y, branch.color, 30, 0.25);
        }
        return;
      }

      case 'sticky_ring_brawl': {
        const isBossFork = branch.branch === 'B';
        this.counterStances = this.counterStances.filter(
          (c) => c.sourceId !== branch.id && c.sourceId !== 'sticky_ring_brawl'
        );
        this.counterStances.push({
          sourceId: branch.id,
          variant: 'mochi_guard',
          color: branch.color,
          radius: Math.max(125, area * 1.25),
          damage: isBossFork ? damage * 2.8 : damage * 2.0,
          knockback: kb * 1.5,
          age: 0,
          maxLife: 1.65,
          consumed: false,
          stunDuration: isBossFork ? 1.1 : 0.9,
          healOnTrigger: Math.max(3, Math.round(p.maxHp * (isBossFork ? 0.025 : 0.018))),
          pullStrength: isBossFork ? 60 : 180,
          bossTrueDamageMult: isBossFork ? 1.5 : 1.0,
        });
        ctx.spawnRingParticle(p.x, p.y, branch.color, 46, 0.28);
        return;
      }

      // ----------------------------------------------------------------------
      // SHARED SWEET POOL SYNERGIES (3 UNIVERSAL FUSIONS)
      // ----------------------------------------------------------------------
      case 'kaleidoscope_sugar_beam': {
        // Kaleidoscope Catalyst (detonation_mark): Branch A chain-detonates slowed packs; Branch B melts Bosses with debuff bursts
        const isBossFork = branch.branch === 'B';
        const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 440, this.queryBuf).filter((e) => e.alive);
        const targets = isBossFork
          ? candidates.sort((a, b) => (b.isBoss ? 1e9 : b.hp) - (a.isBoss ? 1e9 : a.hp)).slice(0, 2)
          : this.pickTargetEnemies(ctx, Math.max(5, count + 2), 420);
        for (let i = 0; i < targets.length; i++) {
          const t = targets[i];
          this.marks.push({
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
        return;
      }

      case 'bubble_tea_barrage': {
        // Mirage Boba Nova (tripwire_trap decoy): Branch A twin explosive clones; Branch B sniper decoy firing crit volleys
        const isBossFork = branch.branch === 'B';
        const decoys = isBossFork ? 1 : 2;
        for (let i = 0; i < decoys; i++) {
          const a = baseAngle + (i - (decoys - 1) * 0.5) * 0.9;
          const dx = p.x + Math.cos(a) * 105;
          const dy = p.y + Math.sin(a) * 105;
          const decoyLife = isBossFork ? 3.2 : 2.4;
          const tauntRadius = 230;
          this.tripwires.push({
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
            fireVolleyTimer: isBossFork ? 0.45 : undefined,
            tauntPulseTimer: 0.5,
            tauntRadius,
            hitCooldowns: new Map(),
          });
          ctx.tauntNearbyEnemies?.(dx, dy, tauntRadius, decoyLife, true);
          ctx.spawnRingParticle(dx, dy, branch.color, 50, 0.3);
        }
        return;
      }

      case 'shortcake_bastion': {
        const isTeamFork = branch.branch === 'B';
        const orbitRadius = Math.max(76, area * 0.85);
        this.orbits = this.orbits.filter(
          (o) => o.sourceId !== branch.id && o.sourceId !== 'shortcake_bastion'
        );
        this.orbits.push({
          sourceId: branch.id,
          visualKind: 'ward',
          spriteId: 'axe',
          color: branch.color,
          count,
          orbitRadius,
          itemRadius: 19,
          angularSpeed: stats.speed / Math.max(36, orbitRadius),
          baseAngle: Math.random() * Math.PI * 2,
          damage,
          knockback: kb,
          age: 0,
          maxLife: stats.duration,
          hitCooldowns: new Map(),
          cleavePulseTimer: isTeamFork ? undefined : 0.85,
          shieldPulseTimer: isTeamFork ? 1.5 : undefined,
          shieldAmount: isTeamFork ? Math.max(8, Math.round(p.maxHp * 0.1)) : undefined,
        });
        return;
      }

      case 'smores_foundry': {
        // Prism Lattice (prism_relay): Branch A 3-prism laser triangle; Branch B focuses all prism beams on Boss
        const isBossFork = branch.branch === 'B';
        const prismCount = isBossFork ? 2 : 3;
        while (this.prisms.filter((pr) => pr.variant === 'prism').length >= prismCount + 2) {
          const idx = this.prisms.findIndex((pr) => pr.variant === 'prism');
          if (idx >= 0) this.prisms.splice(idx, 1);
          else break;
        }
        for (let i = 0; i < prismCount; i++) {
          const a = baseAngle + (i * Math.PI * 2) / prismCount;
          const dist = isBossFork ? 88 : 112;
          const px = p.x + Math.cos(a) * dist;
          const py = p.y + Math.sin(a) * dist;
          this.prisms.push({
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
        return;
      }

      case 'biscuit_battalion': {
        // Royal Aegis Banner (rally_banner): Branch A taunt shockwave standard; Branch B wide projectile-deleting Aegis dome
        const isTeamFork = branch.branch === 'B';
        this.banners = this.banners.filter((b) => b.variant !== 'banner');
        const bx = p.x + Math.cos(baseAngle) * 28;
        const by = p.y + Math.sin(baseAngle) * 28;
        this.banners.push({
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
          drBonus: isTeamFork ? 0.22 : 0.16,
          tauntPulse: !isTeamFork,
          shieldAmount: isTeamFork ? Math.max(10, Math.round(p.maxHp * 0.1)) : undefined,
          orbitAngle: 0,
          count: 1,
        });
        ctx.spawnRingParticle(bx, by, branch.color, 95, 0.36);
        return;
      }

      case 'soda_fountain_coil': {
        // Alchemical Syphon Coil (tether_link): Branch A 3-enemy squad-regen syphon; Branch B Boss +20% vuln conduit
        const isBossFork = branch.branch === 'B';
        const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 440, this.queryBuf).filter((e) => e.alive);
        const sorted = candidates.sort(
          (a, b) => (b.isBoss ? 1e9 : b.isElite ? 1e6 : b.hp) - (a.isBoss ? 1e9 : a.isElite ? 1e6 : a.hp)
        );
        const links = isBossFork ? 1 : Math.min(3, Math.max(2, count));
        for (let i = 0; i < links && i < sorted.length; i++) {
          const t = sorted[i];
          this.tethers.push({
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
        return;
      }

      case 'prism_taffy_storm': {
        // Prism Taffy Storm (tether_link): Branch A 6-mob singularity web; Branch B Boss conduit sharing damage
        const isBossFork = branch.branch === 'B';
        const targets = this.pickTargetEnemies(ctx, isBossFork ? 4 : 6, 420);
        for (let i = 0; i + 1 < targets.length; i++) {
          const a = targets[i];
          const b = targets[i + 1];
          this.tethers.push({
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
        return;
      }

      case 'citrus_combo_breaker': {
        // Citrus Phantom Combo (prism_relay echo-clone): Branch A 2 rapid-punching echo clones; Branch B +40% crit Boss finisher
        const isBossFork = branch.branch === 'B';
        const clones = isBossFork ? 1 : 2;
        for (let i = 0; i < clones; i++) {
          const offset = (i - (clones - 1) * 0.5) * 44;
          const cx = p.x - Math.cos(baseAngle) * 14 + Math.cos(baseAngle + Math.PI / 2) * offset;
          const cy = p.y - Math.sin(baseAngle) * 14 + Math.sin(baseAngle + Math.PI / 2) * offset;
          this.prisms.push({
            sourceId: branch.id,
            variant: 'afterimage',
            x: cx,
            y: cy,
            radius: Math.max(96, area * 1.3),
            color: branch.color,
            damage: isBossFork ? damage * 1.85 : damage * 1.35,
            knockback: kb * 1.2,
            age: 0,
            maxLife: 1.45,
            pulseTimer: 0.28,
            pulseInterval: 0.36,
            focusBoss: isBossFork,
            mimicAngle: baseAngle,
            mimicCritBonus: isBossFork ? 0.4 : 0.18,
          });
        }
        return;
      }

      case 'frosted_sniper_burst': {
        // Orbital Frost-Lock (detonation_mark): Branch A multi-target frost shatter; Branch B Boss execution reticle
        const isBossFork = branch.branch === 'B';
        const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 500, this.queryBuf).filter((e) => e.alive);
        const sorted = candidates.sort((a, b) => (b.isBoss ? 1e9 : b.hp) - (a.isBoss ? 1e9 : a.hp));
        const markCount = isBossFork ? 1 : Math.min(4, Math.max(3, count));
        for (let i = 0; i < markCount && i < sorted.length; i++) {
          const t = sorted[i];
          this.marks.push({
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
        return;
      }

      case 'peppermint_claymore': {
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
          this.tripwires.push({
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
        return;
      }

      case 'cinnamon_snare_net': {
        // Cinnamon Snare Web (tether_link): Branch A roots whole packs; Branch B shreds Boss armor + Ranger haste
        const isBossFork = branch.branch === 'B';
        const targets = this.pickTargetEnemies(ctx, isBossFork ? 2 : 4, 430);
        for (let i = 0; i < targets.length; i++) {
          const t = targets[i];
          this.tethers.push({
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
        return;
      }

      case 'tiramisu_fortress': {
        // Tiramisu Fortress (tripwire_trap barricade): Branch A twin spiked barricades; Branch B reflective mirror bulwark
        const isBossFork = branch.branch === 'B';
        const walls = isBossFork ? 1 : 2;
        const halfSpan = Math.max(72, area * 0.9);
        this.tripwires = this.tripwires.filter((t) => t.sourceId !== branch.id && t.sourceId !== 'tiramisu_fortress');
        for (let i = 0; i < walls; i++) {
          const a = baseAngle + (i === 0 ? 0 : Math.PI);
          const perp = a + Math.PI / 2;
          const cx = p.x + Math.cos(a) * 76;
          const cy = p.y + Math.sin(a) * 76;
          this.tripwires.push({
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
        return;
      }

      case 'tropical_brawl_pit': {
        // Crimson Leech Tether (tether_link): Branch A 3-foe vampiric tethers; Branch B 2x Boss drain + melee amp
        const isBossFork = branch.branch === 'B';
        const candidates = ctx.spatialHash.queryRadius(p.x, p.y, 380, this.queryBuf).filter((e) => e.alive);
        const sorted = candidates.sort(
          (a, b) => (b.isBoss ? 1e9 : b.isElite ? 1e6 : b.hp) - (a.isBoss ? 1e9 : a.isElite ? 1e6 : a.hp)
        );
        const links = isBossFork ? 1 : 3;
        for (let i = 0; i < links && i < sorted.length; i++) {
          const t = sorted[i];
          this.tethers.push({
            sourceId: branch.id,
            variant: 'vamp_drain',
            fromPlayer: true,
            toEnemyId: t.id,
            x1: p.x,
            y1: p.y,
            x2: t.x,
            y2: t.y,
            color: branch.color,
            damagePerTick: isBossFork ? damage * 1.55 : damage * 0.95,
            tickTimer: 0.1,
            tickInterval: isBossFork ? 0.3 : 0.42,
            age: 0,
            maxLife: 4.2,
            armorShredBonus: isBossFork ? 0.25 : undefined,
            spawnVampOrb: true,
          });
        }
        return;
      }

      case 'royal_glaze_barrage': {
        // Royal Siege Boulder (rolling_boulder): Branch A 3 lane-clearing boulders; Branch B colossal armor-cracking siege boulder
        const isBossFork = branch.branch === 'B';
        const bouldersToRoll = isBossFork ? 1 : 3;
        for (let i = 0; i < bouldersToRoll; i++) {
          const offset = bouldersToRoll > 1 ? (i - (bouldersToRoll - 1) * 0.5) * 0.36 : 0;
          const angle = baseAngle + offset;
          const speed = isBossFork ? 250 : 300;
          this.boulders.push({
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
            damage: isBossFork ? damage * 2.1 : damage * 1.25,
            knockback: Math.max(250, kb * 1.8),
            age: 0,
            maxLife: 3.1,
            rotation: angle,
            bouncesLeft: 0,
            bounceDamageBonus: 0.1,
            splitCount: 0,
            armorShredBonus: isBossFork ? 0.3 : 0.15,
            stunDuration: isBossFork ? 1.1 : 0.45,
            hitCooldowns: new Map(),
          });
        }
        ctx.addScreenShake(3.2, 0.16);
        return;
      }

      case 'royal_jelly_swarm': {
        // Royal Jelly Escort (rally_banner ally-escort): Branch A squad honeybee guard; Branch B haste nectar escort (+20% haste)
        const isTeamFork = branch.branch === 'B';
        const escortTarget = ctx.getLowestHpAlly?.() ?? { id: p.id, x: p.x, y: p.y };
        this.banners = this.banners.filter((b) => b.variant !== 'honeybee_escort');
        this.banners.push({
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
        return;
      }

      case 'tailwind_barrage':
      case 'crescent_chain_dance':
      case 'vanishing_act':
      case 'dango_shadow_army':
      case 'death_blossom':
      case 'fortune_minefield':
      case 'razor_slipstream':
      case 'sakura_snare_storm':
        this.executeShinobiSynergy(id, branch, stats, ctx, baseAngle, damage, area, kb, count, pierce);
        return;

      default:
        assertNever(id);
    }
  }

  // ==========================================================================
  // SUBSYSTEM UPDATE LOOPS
  // ==========================================================================

  private updateProjectiles(dt: number, ctx: CombatContext): void {
    const p = ctx.player;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      this.currentSourceId = proj.sourceId;
      proj.age += dt;
      const expired = proj.age >= proj.maxLife;

      if (expired) {
        if (proj.explosiveFinish && proj.explosiveRadius) {
          this.triggerExplosion(
            proj.x,
            proj.y,
            proj.explosiveRadius,
            proj.finishDamage ?? proj.damage * 1.15,
            proj.knockback * 1.4,
            proj.color,
            ctx,
            proj.burnDps,
            proj.burnDuration
          );
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      // Tick per-enemy hit cooldowns if used
      if (proj.hitCooldowns) {
        for (const [eid, cd] of proj.hitCooldowns) {
          const next = cd - dt;
          if (next <= 0) proj.hitCooldowns.delete(eid);
          else proj.hitCooldowns.set(eid, next);
        }
      }

      // Motion behavior per projectile kind
      if (proj.kind === 'homing') {
        const target = ctx.spatialHash.findNearest(
          proj.x,
          proj.y,
          360,
          (e) => e.alive && !proj.hitIds.has(e.id)
        );
        if (target) {
          const curAngle = Math.atan2(proj.vy, proj.vx);
          const desired = Math.atan2(target.y - proj.y, target.x - proj.x);
          const diff = normalizeAngle(desired - curAngle);
          const maxTurn = (proj.turnRate ?? 7) * dt;
          const nextAngle = curAngle + Math.max(-maxTurn, Math.min(maxTurn, diff));
          proj.vx = Math.cos(nextAngle) * proj.speed;
          proj.vy = Math.sin(nextAngle) * proj.speed;
          if (proj.spinSpeed === 0) proj.rotation = nextAngle;
        }
      } else if (proj.kind === 'boomerang') {
        const t = proj.age / proj.maxLife;
        if (t > 0.38) {
          if (!proj.boomerangReturned) {
            proj.boomerangReturned = true;
            proj.hitIds.clear();
          }
          const dx = p.x - proj.x;
          const dy = p.y - proj.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 1) {
            const accel = proj.speed * 3.4;
            proj.vx += (dx / dist) * accel * dt;
            proj.vy += (dy / dist) * accel * dt;
            const curSpd = Math.hypot(proj.vx, proj.vy);
            if (curSpd > proj.speed * 1.25) {
              proj.vx = (proj.vx / curSpd) * proj.speed * 1.25;
              proj.vy = (proj.vy / curSpd) * proj.speed * 1.25;
            }
          }
          if (t > 0.65 && dist < 24) {
            this.projectiles.splice(i, 1);
            continue;
          }
        } else {
          // Gentle outbound deceleration
          const drag = Math.max(0.25, 1 - 1.35 * dt);
          proj.vx *= drag;
          proj.vy *= drag;
        }
      } else if (proj.kind === 'spiral_boomerang') {
        const t = proj.age / proj.maxLife;
        const dir = proj.spiralDir ?? 1;
        const dx = p.x - proj.x;
        const dy = p.y - proj.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        // Combine radial pull back toward player after 0.35t with perpendicular swirl
        const radialWeight = t < 0.35 ? -0.35 : 1.75;
        const perpX = (-dy / dist) * dir;
        const perpY = (dx / dist) * dir;
        const ax = ((dx / dist) * radialWeight + perpX * 1.35) * proj.speed * 2.0;
        const ay = ((dy / dist) * radialWeight + perpY * 1.35) * proj.speed * 2.0;
        proj.vx += ax * dt;
        proj.vy += ay * dt;
        const curSpd = Math.hypot(proj.vx, proj.vy);
        if (curSpd > proj.speed * 1.2) {
          proj.vx = (proj.vx / curSpd) * proj.speed * 1.2;
          proj.vy = (proj.vy / curSpd) * proj.speed * 1.2;
        }
      } else if (proj.kind === 'tornado' && proj.spiralOut) {
        // Outward spiral around the fixed cast origin: constant positive radial speed (never returns),
        // tangential swirl that fades with distance so the path opens into a widening spiral.
        const t = proj.age / proj.maxLife;
        const ox = proj.originX ?? proj.x;
        const oy = proj.originY ?? proj.y;
        const rx = proj.x - ox;
        const ry = proj.y - oy;
        const r = Math.max(1, Math.hypot(rx, ry));
        const ux = rx / r;
        const uy = ry / r;
        const dir = proj.spiralDir ?? 1;
        const radialSpeed = proj.speed * 0.6 * (1 - 0.35 * t);
        const tangentialSpeed = proj.speed * 0.85 * Math.min(1, 90 / (r + 30));
        proj.vx = ux * radialSpeed + -uy * dir * tangentialSpeed;
        proj.vy = uy * radialSpeed + ux * dir * tangentialSpeed;
      } else if (proj.kind === 'tornado') {
        const t = proj.age / proj.maxLife;
        if (t < 0.58) {
          // Surge forward and smoothly decelerate toward end point
          const drag = Math.max(0.1, 1 - 1.45 * dt);
          proj.vx *= drag;
          proj.vy *= drag;
        } else {
          // Brake to a complete stop and spin in place at the end point until expiry
          const brake = Math.max(0, 1 - 8.5 * dt);
          proj.vx *= brake;
          proj.vy *= brake;
          if (proj.vx * proj.vx + proj.vy * proj.vy < 144) {
            proj.vx = 0;
            proj.vy = 0;
          }
        }
      } else if (proj.kind === 'dash' && proj.leaveTrail) {
        proj.trailTimer = (proj.trailTimer ?? 0) - dt;
        if (proj.trailTimer <= 0) {
          proj.trailTimer = 0.045;
          if (proj.sourceId === 'valkyrie_blitz') {
            // Piercing damage trail behind valkyrie spear phantoms
            const segLen = 36;
            const dir = Math.atan2(proj.vy, proj.vx);
            this.trails.push({
              kind: 'damage_lane',
              x: proj.x - Math.cos(dir) * segLen,
              y: proj.y - Math.sin(dir) * segLen,
              x2: proj.x,
              y2: proj.y,
              radius: proj.radius * 0.72,
              color: PALETTE.rose,
              damage: proj.damage * 0.35,
              knockback: proj.knockback * 0.4,
              age: 0,
              maxLife: 0.45,
              hitCooldowns: new Map(),
            });
          } else {
            // Blade dash visual phantom afterimage
            this.trails.push({
              kind: 'afterimage',
              x: proj.x,
              y: proj.y,
              x2: proj.x,
              y2: proj.y,
              radius: proj.radius,
              color: proj.color,
              damage: 0,
              knockback: 0,
              age: 0,
              maxLife: 0.24,
              hitCooldowns: new Map(),
              heroId: p.heroId,
              facingLeft: proj.vx < 0,
            });
          }
        }
      }

      // Advance position & rotation
      const stepDx = proj.vx * dt;
      const stepDy = proj.vy * dt;
      if (proj.originX === undefined || proj.originY === undefined) {
        proj.originX = proj.x;
        proj.originY = proj.y;
      }
      proj.x += stepDx;
      proj.y += stepDy;
      proj.distanceTraveled = (proj.distanceTraveled ?? 0) + Math.hypot(stepDx, stepDy);
      if (proj.spinSpeed !== 0) {
        proj.rotation += proj.spinSpeed * dt;
      }

      // Cap standard ranged projectile travel distance to ~viewport-edge range (~850-950 px)
      // so ranged builds cannot clear mobs off-screen before they appear.
      const isStandardRanged =
        proj.kind === 'linear' || proj.kind === 'homing' || proj.kind === 'ricochet';
      if (isStandardRanged) {
        const capRange = proj.maxRange ?? STANDARD_RANGED_MAX_RANGE;
        const distFromPlayerSq = (proj.x - p.x) * (proj.x - p.x) + (proj.y - p.y) * (proj.y - p.y);
        if (proj.distanceTraveled >= capRange || distFromPlayerSq >= (capRange + 45) * (capRange + 45)) {
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      // Firestorm / Cotton Candy Vortex / Dough Hook pull_vortex mechanic
      if (proj.pullRadius && proj.pullStrength) {
        const pulled = ctx.spatialHash.queryRadius(
          proj.x,
          proj.y,
          proj.pullRadius,
          this.queryBuf
        );
        for (let k = 0; k < pulled.length; k++) {
          const enemy = pulled[k];
          if (!enemy.alive) continue;
          // Carry: caught non-boss enemies ride along with the tornado's own movement this tick
          if (proj.carryStrength && !enemy.isBoss) {
            const carry = proj.carryStrength * (1 - enemy.knockbackResist * 0.5);
            enemy.x += stepDx * carry;
            enemy.y += stepDy * carry;
          }
          const dx = proj.x - enemy.x;
          const dy = proj.y - enemy.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 8) {
            const rawPull = proj.pullStrength * (1 - enemy.knockbackResist * 0.7) * dt;
            const pull = Math.min(dist - 6, rawPull);
            enemy.x += (dx / dist) * pull;
            enemy.y += (dy / dist) * pull;
          }
        }
      }

      // Collision check against spatial hash
      const hits = ctx.spatialHash.queryRadius(proj.x, proj.y, proj.radius, this.queryBuf);
      let destroyed = false;

      for (let h = 0; h < hits.length; h++) {
        const enemy = hits[h];
        if (!enemy.alive) continue;

        if (proj.hitCooldowns) {
          if (proj.hitCooldowns.has(enemy.id)) continue;
          proj.hitCooldowns.set(enemy.id, 0.28);
        } else {
          if (proj.hitIds.has(enemy.id)) continue;
          proj.hitIds.add(enemy.id);
        }

        // Apply slight long-range damage falloff (up to -20% between 450px and 900px) on ranged projectiles
        let hitDamage = proj.damage;
        if (isStandardRanged) {
          const hitDist = Math.hypot(enemy.x - p.x, enemy.y - p.y);
          if (hitDist > FALLOFF_START_DIST) {
            const falloffSpan = Math.max(1, (proj.maxRange ?? STANDARD_RANGED_MAX_RANGE) - FALLOFF_START_DIST);
            const falloffT = Math.min(1, (hitDist - FALLOFF_START_DIST) / falloffSpan);
            hitDamage *= 1 - falloffT * MAX_RANGE_FALLOFF_PENALTY;
          }
        }

        // Apply direct or explosive hit
        if (proj.explosiveRadius && !proj.explosiveFinish) {
          this.triggerExplosion(
            proj.x,
            proj.y,
            proj.explosiveRadius,
            hitDamage,
            proj.knockback,
            proj.color,
            ctx,
            proj.burnDps,
            proj.burnDuration,
            proj.chillDuration,
            proj.chillFactor
          );
          if (proj.clusterShrapnelCount && proj.clusterShrapnelCount > 0) {
            this.spawnClusterShrapnel(
              proj.x,
              proj.y,
              proj.clusterShrapnelCount,
              hitDamage * 0.45,
              proj.knockback * 0.5,
              ctx
            );
          }
        } else {
          ctx.damageEnemy(enemy, hitDamage, {
            knockback: proj.knockback,
            sourceX: proj.x - proj.vx * 0.05,
            sourceY: proj.y - proj.vy * 0.05,
            color: proj.color,
            chillDuration: proj.chillDuration,
            chillFactor: proj.chillFactor,
            burnDps: proj.burnDps,
            burnDuration: proj.burnDuration,
            burnColor: proj.burnColor,
            armorShredDuration: proj.armorShredDuration,
            armorShredBonus: proj.armorShredBonus,
            shatterBonus: proj.shatterBonus,
            bonusCritChance: proj.bonusCritChance,
            bonusCritMult: proj.bonusCritMult,
            bossDamageMult: proj.bossDamageMult,
          });
          if (proj.grantStarlightBuffOnHit) {
            const auraR = 190 * ctx.stats.areaMult * (ctx.stats.hasAuraRadiusBoost ? 1.25 : 1);
            ctx.grantStarlightInRadius?.(p.x, p.y, auraR, 2.6);
          }
        }

        // Valkyrie Blitz chain-dash retargeting
        if (proj.kind === 'dash' && proj.dashChainCount && proj.dashChainCount > 0) {
          const nextEnemy = ctx.spatialHash.findNearest(
            proj.x,
            proj.y,
            260,
            (e) => e.alive && !proj.hitIds.has(e.id)
          );
          if (nextEnemy) {
            proj.dashChainCount--;
            const na = Math.atan2(nextEnemy.y - proj.y, nextEnemy.x - proj.x);
            proj.vx = Math.cos(na) * proj.speed;
            proj.vy = Math.sin(na) * proj.speed;
            proj.rotation = na;
          }
        }

        // Ricochet bounce behavior
        if (proj.kind === 'ricochet') {
          if (proj.splinterOnBounce) {
            this.spawnFrostSplinters(proj.x, proj.y, proj.rotation, proj.damage * 0.45, ctx);
          }
          if (proj.pierceLeft > 0) {
            proj.pierceLeft--;
            const nextTarget = ctx.spatialHash.findNearest(
              proj.x,
              proj.y,
              290,
              (e) => e.alive && e.id !== enemy.id && !proj.hitIds.has(e.id)
            );
            if (nextTarget) {
              const na = Math.atan2(nextTarget.y - proj.y, nextTarget.x - proj.x);
              proj.vx = Math.cos(na) * proj.speed;
              proj.vy = Math.sin(na) * proj.speed;
              proj.rotation = na;
              ctx.spawnParticles(proj.x, proj.y, proj.color, 5, {
                speedMin: 40,
                speedMax: 120,
              });
            } else {
              // Reflect sharply if no un-hit neighbor
              const na = proj.rotation + Math.PI * 0.72 + (Math.random() - 0.5) * 0.5;
              proj.vx = Math.cos(na) * proj.speed;
              proj.vy = Math.sin(na) * proj.speed;
              proj.rotation = na;
              proj.hitIds.clear();
              proj.hitIds.add(enemy.id);
            }
            break; // Process 1 bounce per frame cleanly
          } else {
            destroyed = true;
            break;
          }
        }

        // Smart Bullets & Homing retarget on pierce
        if (proj.retargetOnPierce && proj.pierceLeft > 0) {
          const nextTarget = ctx.spatialHash.findNearest(
            proj.x,
            proj.y,
            300,
            (e) => e.alive && !proj.hitIds.has(e.id)
          );
          if (nextTarget) {
            const na = Math.atan2(nextTarget.y - proj.y, nextTarget.x - proj.x);
            proj.vx = Math.cos(na) * proj.speed;
            proj.vy = Math.sin(na) * proj.speed;
            proj.rotation = na;
            if (proj.retargetDamageDecay) {
              proj.damage *= proj.retargetDamageDecay;
            }
          }
        }

        // Outward-spiral carry tornadoes persist for their full duration (tick damage via hitCooldowns)
        if (proj.spiralOut) continue;

        // Decrement pierce on every hit (only beams remain always-piercing)
        if (proj.pierceLeft <= 0) {
          destroyed = true;
          break;
        }
        proj.pierceLeft--;
      }

      if (destroyed) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private triggerExplosion(
    x: number,
    y: number,
    radius: number,
    damage: number,
    knockback: number,
    color: string,
    ctx: CombatContext,
    burnDps?: number,
    burnDuration?: number,
    chillDuration?: number,
    chillFactor?: number
  ): void {
    const victims = ctx.spatialHash.queryRadius(x, y, radius, this.queryBuf);
    for (let i = 0; i < victims.length; i++) {
      const e = victims[i];
      if (!e.alive) continue;
      ctx.damageEnemy(e, damage, {
        knockback,
        sourceX: x,
        sourceY: y,
        color,
        burnDps,
        burnDuration,
        burnColor: color,
        chillDuration,
        chillFactor,
      });
    }
    ctx.spawnRingParticle(x, y, color, radius, 0.28);
    ctx.spawnParticles(x, y, color, 10, { speedMin: 55, speedMax: 165 });
  }

  private spawnClusterShrapnel(
    x: number,
    y: number,
    count: number,
    damage: number,
    knockback: number,
    ctx: CombatContext
  ): void {
    const base = Math.random() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const a = base + (i * Math.PI * 2) / count;
      this.projectiles.push({
        kind: 'linear',
        sourceId: 'cluster_cannon',
        spriteId: 'bullet',
        color: PALETTE.peach,
        x,
        y,
        vx: Math.cos(a) * 380,
        vy: Math.sin(a) * 380,
        speed: 380,
        radius: 9,
        damage,
        knockback,
        pierceLeft: 2,
        age: 0,
        maxLife: 0.42,
        rotation: a,
        spinSpeed: 0,
        scale: 1.4,
        hitIds: new Set(),
      });
    }
    ctx.spawnParticles(x, y, PALETTE.butter, 6, { speedMin: 70, speedMax: 170 });
  }

  private spawnFrostSplinters(
    x: number,
    y: number,
    baseAngle: number,
    damage: number,
    ctx: CombatContext
  ): void {
    const offsets = [-0.62, 0.62];
    for (const off of offsets) {
      const a = baseAngle + off;
      this.projectiles.push({
        kind: 'linear',
        sourceId: 'glacial_ricochet',
        spriteId: 'ice',
        color: PALETTE.babyBlueLight,
        x,
        y,
        vx: Math.cos(a) * 410,
        vy: Math.sin(a) * 410,
        speed: 410,
        radius: 8,
        damage,
        knockback: 25,
        pierceLeft: 1,
        age: 0,
        maxLife: 0.45,
        rotation: a,
        spinSpeed: 0,
        scale: 1.35,
        hitIds: new Set(),
        chillDuration: 1.6,
        chillFactor: 0.55,
      });
    }
    ctx.spawnParticles(x, y, PALETTE.babyBlueLight, 5, { speedMin: 40, speedMax: 110 });
  }

  private updateBeams(dt: number, ctx: CombatContext): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      this.currentSourceId = b.sourceId;
      b.age += dt;
      if (b.age >= b.maxLife) {
        this.beams.splice(i, 1);
        continue;
      }

      // Keep beams anchored to player for snappy tracking + optional angular sweep (Kaleidoscope Sugar Beam)
      b.x = ctx.player.x;
      b.y = ctx.player.y;
      if (b.sweepSpeed) {
        b.angle += b.sweepSpeed * dt;
      }
      const x2 = b.x + Math.cos(b.angle) * b.length;
      const y2 = b.y + Math.sin(b.angle) * b.length;

      // Second sear tick for sustained beams (plasma_beam, tempest_lance, kaleidoscope_sugar_beam)
      let dmgMultiplier = 1;
      if (!b.secondTickDone && b.secondTickAt !== undefined && b.age >= b.secondTickAt) {
        b.secondTickDone = true;
        b.hitIds.clear();
        dmgMultiplier = 0.5;
      }

      // Starlight Railgun afterglow secondary pulse
      if (!b.afterglowDone && b.afterglowAt !== undefined && b.age >= b.afterglowAt) {
        b.afterglowDone = true;
        this.trails.push({
          kind: 'starlight_pulse',
          x: b.x,
          y: b.y,
          x2,
          y2,
          radius: b.width * 0.85,
          color: PALETTE.periwinkle,
          damage: b.damage * 0.4,
          knockback: b.knockback * 0.45,
          age: 0,
          maxLife: 0.35,
          hitCooldowns: new Map(),
        });
        for (let s = 1; s <= 6; s++) {
          const frac = s / 7;
          ctx.spawnParticles(
            b.x + (x2 - b.x) * frac,
            b.y + (y2 - b.y) * frac,
            PALETTE.butterLight,
            4,
            { speedMin: 30, speedMax: 90 }
          );
        }
      }

      // Query spatial hash within beam AABB
      const halfW = b.width * 0.5;
      const minX = Math.min(b.x, x2) - halfW - 24;
      const maxX = Math.max(b.x, x2) + halfW + 24;
      const minY = Math.min(b.y, y2) - halfW - 24;
      const maxY = Math.max(b.y, y2) + halfW + 24;
      const candidates = ctx.spatialHash.queryRect(minX, minY, maxX, maxY, this.queryBuf);

      for (let c = 0; c < candidates.length; c++) {
        const enemy = candidates[c];
        if (!enemy.alive || b.hitIds.has(enemy.id)) continue;

        const hitRadius = halfW + enemy.radius;
        const distSq = pointToSegmentDistSq(enemy.x, enemy.y, b.x, b.y, x2, y2);
        if (distSq <= hitRadius * hitRadius) {
          b.hitIds.add(enemy.id);
          ctx.damageEnemy(enemy, b.damage * dmgMultiplier, {
            knockback: b.knockback,
            sourceX: b.x,
            sourceY: b.y,
            color: b.color,
            bonusCritChance: b.bonusCritChance,
            bonusCritMult: b.bonusCritMult,
            bossDamageMult: b.bossDamageMult,
            armorShredDuration: b.armorShredDuration,
            armorShredBonus: b.armorShredBonus,
            chillDuration: b.chillDuration,
            chillFactor: b.chillFactor,
          });

          // Tempest Lance chain_arc_on_hit mechanic
          if (b.chainArcCount && b.chainArcRange) {
            this.castChainLightning(
              enemy.x,
              enemy.y,
              b.chainArcCount,
              b.chainArcRange,
              b.damage * 0.55,
              b.knockback * 0.4,
              0.2,
              PALETTE.butter,
              ctx,
              enemy.id
            );
          }
        }
      }
    }
  }

  private updateNovas(dt: number, ctx: CombatContext): void {
    for (let i = this.novas.length - 1; i >= 0; i--) {
      const n = this.novas[i];
      this.currentSourceId = n.sourceId;
      n.age += dt;
      if (n.age >= n.maxLife) {
        this.novas.splice(i, 1);
        continue;
      }

      if (n.followPlayer) {
        n.x = ctx.player.x;
        n.y = ctx.player.y;
      }

      const progress = Math.min(1, n.age / n.maxLife);
      // Ease-out expansion
      n.currentRadius = n.maxRadius * (1 - (1 - progress) * (1 - progress));

      const victims = ctx.spatialHash.queryRadius(n.x, n.y, n.currentRadius, this.queryBuf);
      for (let v = 0; v < victims.length; v++) {
        const enemy = victims[v];
        if (!enemy.alive || n.hitIds.has(enemy.id)) continue;
        n.hitIds.add(enemy.id);

        const died = ctx.damageEnemy(enemy, n.damage, {
          knockback: n.knockback,
          sourceX: n.x,
          sourceY: n.y,
          color: n.color,
          chillDuration: n.chillDuration,
          chillFactor: n.chillFactor,
          freezeDuration: n.freezeDuration,
          stunDuration: n.stunDuration,
          tauntDuration: n.tauntDuration,
          burnDps: n.burnDps,
          burnDuration: n.burnDuration,
          burnColor: n.burnColor,
          armorShredDuration: n.armorShredDuration,
          armorShredBonus: n.armorShredBonus,
          shatterBonus: n.shatterBonus,
        });
        if (died) {
          n.killsThisCast++;
          if (n.lifestealOnMultiKill && !n.lifestealAwarded && n.killsThisCast >= 2) {
            n.lifestealAwarded = true;
            ctx.healPlayer(2);
          }
        }
      }
    }
  }

  private updateOrbits(dt: number, ctx: CombatContext): void {
    const p = ctx.player;

    for (let i = this.orbits.length - 1; i >= 0; i--) {
      const orb = this.orbits[i];
      this.currentSourceId = orb.sourceId;
      orb.age += dt;
      if (orb.age >= orb.maxLife) {
        this.orbits.splice(i, 1);
        continue;
      }

      orb.baseAngle += orb.angularSpeed * dt;

      // Decay per-enemy hit cooldowns
      for (const [eid, cd] of orb.hitCooldowns) {
        const next = cd - dt;
        if (next <= 0) orb.hitCooldowns.delete(eid);
        else orb.hitCooldowns.set(eid, next);
      }

      // Protective Ward periodic shield pulse to self & nearby teammates
      if (orb.shieldPulseTimer !== undefined && orb.shieldAmount) {
        orb.shieldPulseTimer -= dt;
        if (orb.shieldPulseTimer <= 0) {
          orb.shieldPulseTimer = 1.6;
          const auraRadius = 145 * ctx.stats.areaMult * (ctx.stats.hasAuraRadiusBoost ? 1.25 : 1);
          ctx.grantShieldInRadius?.(p.x, p.y, auraRadius, orb.shieldAmount, 4.5);
          ctx.spawnRingParticle(p.x, p.y, PALETTE.butterLight, auraRadius * 0.55, 0.28);
        }
      }

      // Eclipse Singularity gravity_drag
      if (orb.gravityDragRadius) {
        const nearby = ctx.spatialHash.queryRadius(
          p.x,
          p.y,
          orb.orbitRadius + orb.gravityDragRadius,
          this.queryBuf
        );
        for (let k = 0; k < nearby.length; k++) {
          const e = nearby[k];
          if (!e.alive) continue;
          const dx = e.x - p.x;
          const dy = e.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist > orb.orbitRadius + 8 && dist < orb.orbitRadius + orb.gravityDragRadius) {
            const pull = 46 * (1 - e.knockbackResist * 0.7) * dt;
            e.x -= (dx / dist) * pull;
            e.y -= (dy / dist) * pull;
          }
        }
      }

      // Eclipse Singularity emit_homing_bolts
      if (orb.emitBoltTimer !== undefined) {
        orb.emitBoltTimer -= dt;
        if (orb.emitBoltTimer <= 0) {
          orb.emitBoltTimer = 0.65;
          const boltsToFire = Math.min(orb.count, 3);
          for (let b = 0; b < boltsToFire; b++) {
            const idx = Math.floor((b * orb.count) / boltsToFire);
            const a = orb.baseAngle + (idx * Math.PI * 2) / orb.count;
            const ox = p.x + Math.cos(a) * orb.orbitRadius;
            const oy = p.y + Math.sin(a) * orb.orbitRadius;
            this.projectiles.push({
              kind: 'homing',
              sourceId: 'eclipse_singularity',
              spriteId: 'shadow',
              color: PALETTE.lavenderDark,
              x: ox,
              y: oy,
              vx: Math.cos(a) * 340,
              vy: Math.sin(a) * 340,
              speed: 340,
              radius: 11,
              damage: orb.damage * 0.75,
              knockback: orb.knockback * 0.5,
              pierceLeft: 1,
              age: 0,
              maxLife: 2.0,
              rotation: a,
              spinSpeed: 6,
              scale: 1.85,
              hitIds: new Set(),
              turnRate: 8.5,
              retargetOnPierce: true,
            });
          }
        }
      }

      // Whirlwind Tempest 360_cleave_pulse
      if (orb.cleavePulseTimer !== undefined) {
        orb.cleavePulseTimer -= dt;
        if (orb.cleavePulseTimer <= 0) {
          orb.cleavePulseTimer = 0.65;
          this.novas.push({
            sourceId: 'whirlwind_tempest',
            x: p.x,
            y: p.y,
            maxRadius: orb.orbitRadius * 1.18,
            currentRadius: 18,
            color: PALETTE.peach,
            ringColor: PALETTE.cream,
            damage: orb.damage * 0.85,
            knockback: orb.knockback,
            age: 0,
            maxLife: 0.28,
            hitIds: new Set(),
            followPlayer: true,
            killsThisCast: 0,
            lifestealAwarded: false,
          });
        }
      }

      // Hit checks for every orbiting item
      for (let k = 0; k < orb.count; k++) {
        const a = orb.baseAngle + (k * Math.PI * 2) / orb.count;
        const ix = p.x + Math.cos(a) * orb.orbitRadius;
        const iy = p.y + Math.sin(a) * orb.orbitRadius;
        const hits = ctx.spatialHash.queryRadius(ix, iy, orb.itemRadius, this.queryBuf);

        for (let h = 0; h < hits.length; h++) {
          const enemy = hits[h];
          if (!enemy.alive || orb.hitCooldowns.has(enemy.id)) continue;
          orb.hitCooldowns.set(enemy.id, 0.28);
          ctx.damageEnemy(enemy, orb.damage, {
            knockback: orb.knockback,
            sourceX: p.x,
            sourceY: p.y,
            color: orb.color,
          });
        }
      }
    }
  }

  private updateMeleeArcs(dt: number, ctx: CombatContext): void {
    const p = ctx.player;
    for (let i = this.meleeArcs.length - 1; i >= 0; i--) {
      const arc = this.meleeArcs[i];
      this.currentSourceId = arc.sourceId;
      arc.age += dt;
      if (arc.age >= arc.maxLife) {
        this.meleeArcs.splice(i, 1);
        continue;
      }

      const isBrawlerPunch = arc.visualKind === 'knuckle' || arc.visualKind === 'uppercut';
      const hitPool: Array<{ enemy: EnemyEntity; distSq: number }> = [];
      if (isBrawlerPunch) {
        const { maxAlong, halfWidth } = getBrawlerPunchMetrics(arc.radius);
        const cosA = Math.cos(arc.angle);
        const sinA = Math.sin(arc.angle);
        const midAlong = maxAlong * 0.5;
        const qx = p.x + cosA * midAlong;
        const qy = p.y + sinA * midAlong;
        const queryR = Math.hypot(midAlong, halfWidth) + 40;
        const candidates = ctx.spatialHash.queryRadius(qx, qy, queryR, this.queryBuf);
        for (let c = 0; c < candidates.length; c++) {
          const enemy = candidates[c];
          if (!enemy.alive || arc.hitIds.has(enemy.id)) continue;

          const dx = enemy.x - p.x;
          const dy = enemy.y - p.y;
          const along = dx * cosA + dy * sinA;
          const across = -dx * sinA + dy * cosA;
          const clampedAlong = Math.max(0, Math.min(maxAlong, along));
          const clampedAcross = Math.max(-halfWidth, Math.min(halfWidth, across));
          const dAlong = along - clampedAlong;
          const dAcross = across - clampedAcross;
          if (dAlong * dAlong + dAcross * dAcross <= enemy.radius * enemy.radius) {
            hitPool.push({ enemy, distSq: dx * dx + dy * dy });
          }
        }
      } else {
        const halfSpread = arc.arcSpread * 0.5;
        const fwd = arc.forwardOffset ?? 0;
        const ox = p.x + Math.cos(arc.angle) * fwd;
        const oy = p.y + Math.sin(arc.angle) * fwd;
        const candidates = ctx.spatialHash.queryRadius(ox, oy, arc.radius, this.queryBuf);
        for (let c = 0; c < candidates.length; c++) {
          const enemy = candidates[c];
          if (!enemy.alive || arc.hitIds.has(enemy.id)) continue;

          const dx = enemy.x - p.x;
          const dy = enemy.y - p.y;
          const dist = Math.hypot(dx, dy);
          const angleDiff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - arc.angle));
          if (dist <= enemy.radius + 18 || angleDiff <= halfSpread + 0.18) {
            hitPool.push({ enemy, distSq: dx * dx + dy * dy });
          }
        }
      }

      if (hitPool.length > 1 && arc.maxTargets !== undefined) {
        hitPool.sort((a, b) => a.distSq - b.distSq);
      }
      for (let h = 0; h < hitPool.length; h++) {
        if (arc.maxTargets !== undefined && arc.hitIds.size >= arc.maxTargets) {
          break;
        }
        const enemy = hitPool[h].enemy;
        arc.hitIds.add(enemy.id);
        ctx.damageEnemy(enemy, arc.damage, {
          knockback: arc.knockback,
          sourceX: p.x,
          sourceY: p.y,
          color: arc.color,
          tauntDuration: arc.tauntDuration,
          extraHealOnHit: arc.healOnHit,
          extraHealOnKill: arc.healOnKill,
          bonusCritChance: arc.bonusCritChance,
          armorShredDuration: arc.armorShredDuration,
          armorShredBonus: arc.armorShredBonus,
        });
      }
    }
  }

  private updateStrikes(dt: number, ctx: CombatContext): void {
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i];
      this.currentSourceId = s.sourceId;
      s.elapsed += dt;

      if (!s.impacted && s.elapsed >= s.delay) {
        s.impacted = true;
        const victims = ctx.spatialHash.queryRadius(s.x, s.y, s.radius, this.queryBuf);
        let kills = 0;

        for (let v = 0; v < victims.length; v++) {
          const enemy = victims[v];
          if (!enemy.alive) continue;
          const died = ctx.damageEnemy(enemy, s.damage, {
            knockback: s.knockback,
            sourceX: s.x,
            sourceY: s.y,
            color: s.color,
            armorShredDuration: s.armorShredDuration,
            armorShredBonus: s.armorShredBonus,
            bonusCritChance: s.bonusCritChance,
            executeBelowPct: s.executeBelowPct,
            chillDuration: s.chillDuration,
            chillFactor: s.chillFactor,
          });
          if (died) kills++;
        }

        if (s.lifestealOnMultiKill && kills >= 2) {
          ctx.healPlayer(2);
        }

        ctx.spawnRingParticle(s.x, s.y, s.color, s.radius, 0.3);
        ctx.spawnParticles(s.x, s.y, s.color, 12, { speedMin: 60, speedMax: 185 });

        if (s.screenShake && s.screenShake > 0) {
          ctx.addScreenShake(s.screenShake, 0.16);
        }

        // Cataclysm: radial_earth_spikes around meteor crater
        if (s.radialEarthSpikes) {
          const spikeCount = 5;
          const ringDist = s.radius * 0.78;
          for (let k = 0; k < spikeCount; k++) {
            const a = (k * Math.PI * 2) / spikeCount + Math.random() * 0.2;
            this.strikes.push({
              sourceId: 'cataclysm',
              visualKind: 'earth_spike',
              x: s.x + Math.cos(a) * ringDist,
              y: s.y + Math.sin(a) * ringDist,
              radius: s.radius * 0.45,
              color: PALETTE.sage,
              damage: s.damage * 0.55,
              knockback: s.knockback * 0.65,
              delay: 0.12 + k * 0.03,
              elapsed: 0,
              impacted: false,
              lingerTime: 0.35,
            });
          }
        }

        // Divine Judgment: seismic_aftershock
        if (s.seismicAftershock) {
          const cx = s.x;
          const cy = s.y;
          const rad = s.radius * 1.35;
          const dmg = s.damage * 0.55;
          const kb = s.knockback * 0.85;
          this.delayedCasts.push({
            timer: 0.24,
            action: () => {
              this.novas.push({
                sourceId: 'divine_judgment',
                x: cx,
                y: cy,
                maxRadius: rad,
                currentRadius: 16,
                color: PALETTE.butter,
                ringColor: PALETTE.cream,
                damage: dmg,
                knockback: kb,
                age: 0,
                maxLife: 0.38,
                hitIds: new Set(),
                followPlayer: false,
                lifestealOnMultiKill: true,
                killsThisCast: 0,
                lifestealAwarded: false,
              });
            },
          });
        }
      }

      if (s.impacted && s.elapsed >= s.delay + s.lingerTime) {
        this.strikes.splice(i, 1);
      }
    }
  }

  private castChainLightning(
    startX: number,
    startY: number,
    jumps: number,
    arcRange: number,
    damage: number,
    knockback: number,
    duration: number,
    color: string,
    ctx: CombatContext,
    initialExcludeId?: number,
    stunDuration?: number
  ): void {
    const visited = new Set<number>();
    if (initialExcludeId !== undefined) visited.add(initialExcludeId);

    const points: Array<{ x: number; y: number }> = [{ x: startX, y: startY }];
    let curX = startX;
    let curY = startY;
    const firstRange = Math.max(arcRange * 1.6, 260);

    for (let j = 0; j < jumps; j++) {
      const searchR = j === 0 && initialExcludeId === undefined ? firstRange : arcRange;
      const target = ctx.spatialHash.findNearest(
        curX,
        curY,
        searchR,
        (e) => e.alive && !visited.has(e.id)
      );
      if (!target) break;

      visited.add(target.id);
      points.push({ x: target.x, y: target.y });
      ctx.damageEnemy(target, damage, {
        knockback,
        sourceX: curX,
        sourceY: curY,
        color,
        stunDuration,
      });
      ctx.spawnParticles(target.x, target.y, color, 5, { speedMin: 40, speedMax: 120 });
      curX = target.x;
      curY = target.y;
    }

    if (points.length >= 2) {
      this.chainArcs.push({
        points,
        color,
        age: 0,
        maxLife: Math.max(0.18, duration),
        lineWidth: initialExcludeId !== undefined ? 2.5 : 3.5,
      });
    }
  }

  private updateChainArcs(dt: number): void {
    for (let i = this.chainArcs.length - 1; i >= 0; i--) {
      this.chainArcs[i].age += dt;
      if (this.chainArcs[i].age >= this.chainArcs[i].maxLife) {
        this.chainArcs.splice(i, 1);
      }
    }
  }

  private updateTurrets(dt: number, ctx: CombatContext): void {
    for (let i = this.turrets.length - 1; i >= 0; i--) {
      const t = this.turrets[i];
      this.currentSourceId = t.sourceId;
      t.age += dt;
      if (t.age >= t.maxLife) {
        ctx.spawnParticles(t.x, t.y, t.color, 8, { speedMin: 35, speedMax: 95 });
        this.turrets.splice(i, 1);
        continue;
      }

      const target =
        (t.bossLock
          ? ctx.spatialHash.findNearest(t.x, t.y, t.range, (e) => e.alive && (e.isBoss || e.isElite))
          : null) ?? ctx.spatialHash.findNearest(t.x, t.y, t.range, (e) => e.alive);
      if (target) {
        t.angle = Math.atan2(target.y - t.y, target.x - t.x);
      }

      t.fireTimer -= dt;
      if (t.fireTimer <= 0 && target) {
        t.fireTimer = t.fireInterval;
        const barrels = t.isArtillery ? 2 : 1;
        const perpX = -Math.sin(t.angle);
        const perpY = Math.cos(t.angle);

        for (let b = 0; b < barrels; b++) {
          const offset = barrels === 1 ? 0 : (b === 0 ? -5 : 5);
          this.projectiles.push({
            kind: 'linear',
            sourceId: t.sourceId,
            spriteId: t.isShinobiClone ? 'kunai' : t.isArtillery ? 'arrow' : 'bullet',
            color: t.isShinobiClone ? t.color : t.isArtillery ? PALETTE.mint : PALETTE.butter,
            x: t.x + Math.cos(t.angle) * 12 + perpX * offset,
            y: t.y + Math.sin(t.angle) * 12 + perpY * offset,
            vx: Math.cos(t.angle) * t.speed,
            vy: Math.sin(t.angle) * t.speed,
            speed: t.speed,
            radius: 9,
            damage: t.damage,
            knockback: t.knockback,
            pierceLeft: t.pierce,
            age: 0,
            maxLife: 1.2,
            rotation: t.angle,
            spinSpeed: 0,
            scale: 1.6,
            hitIds: new Set(),
          });
        }
      }

      // Artillery Barrage: turret_calls_arrow_rain
      if (t.isArtillery) {
        t.barrageTimer -= dt;
        if (t.barrageTimer <= 0 && target) {
          t.barrageTimer = 1.65;
          for (let w = 0; w < 2; w++) {
            this.strikes.push({
              sourceId: 'artillery_barrage',
              visualKind: 'arrow_rain',
              spriteId: 'arrow',
              x: target.x + (Math.random() - 0.5) * 36,
              y: target.y + (Math.random() - 0.5) * 36,
              radius: 72 * ctx.stats.areaMult,
              color: PALETTE.mintDark,
              damage: t.damage * 1.15,
              knockback: t.knockback * 1.1,
              delay: 0.22 + w * 0.14,
              elapsed: 0,
              impacted: false,
              lingerTime: 0.3,
            });
          }
        }
      }
    }
  }

  private updateTrails(dt: number, ctx: CombatContext): void {
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const tr = this.trails[i];
      this.currentSourceId = tr.sourceId ?? 'trail';
      tr.age += dt;
      if (tr.age >= tr.maxLife) {
        this.trails.splice(i, 1);
        continue;
      }

      if (tr.kind === 'afterimage' || tr.damage <= 0) continue;

      for (const [eid, cd] of tr.hitCooldowns) {
        const next = cd - dt;
        if (next <= 0) tr.hitCooldowns.delete(eid);
        else tr.hitCooldowns.set(eid, next);
      }

      const minX = Math.min(tr.x, tr.x2) - tr.radius - 20;
      const maxX = Math.max(tr.x, tr.x2) + tr.radius + 20;
      const minY = Math.min(tr.y, tr.y2) - tr.radius - 20;
      const maxY = Math.max(tr.y, tr.y2) + tr.radius + 20;
      const candidates = ctx.spatialHash.queryRect(minX, minY, maxX, maxY, this.queryBuf);

      for (let c = 0; c < candidates.length; c++) {
        const enemy = candidates[c];
        if (!enemy.alive || tr.hitCooldowns.has(enemy.id)) continue;
        const hitR = tr.radius + enemy.radius;
        if (pointToSegmentDistSq(enemy.x, enemy.y, tr.x, tr.y, tr.x2, tr.y2) <= hitR * hitR) {
          tr.hitCooldowns.set(enemy.id, 0.26);
          ctx.damageEnemy(enemy, tr.damage, {
            knockback: tr.knockback,
            sourceX: tr.x,
            sourceY: tr.y,
            color: tr.color,
            chillDuration: tr.chillDuration,
            chillFactor: tr.chillDuration ? 0.5 : undefined,
            silent: tr.sourceId !== undefined ? true : undefined,
          });
        }
      }
    }
  }


  private updateZones(dt: number, ctx: CombatContext): void {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      this.currentSourceId = z.sourceId;
      z.age += dt;
      if (z.age >= z.maxLife) {
        this.zones.splice(i, 1);
        continue;
      }

      // Continuous gravity vortex pull for Gravity Potion / Caustic Singularity
      if (z.pullStrength && z.pullStrength > 0) {
        const nearby = ctx.spatialHash.queryRadius(z.x, z.y, z.radius, this.queryBuf);
        for (let k = 0; k < nearby.length; k++) {
          const e = nearby[k];
          if (!e.alive) continue;
          const dx = z.x - e.x;
          const dy = z.y - e.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 8) {
            const resist = e.isBoss ? 0.85 : e.knockbackResist * 0.6;
            const pull = z.pullStrength * (1 - resist) * dt;
            e.x += (dx / dist) * pull;
            e.y += (dy / dist) * pull;
          }
        }
      }

      z.tickTimer -= dt;
      if (z.tickTimer <= 0) {
        z.tickTimer = z.tickInterval;

        // Ally support ticks (heal + haste)
        if (z.healPerTick && z.healPerTick > 0) {
          if (ctx.healAlliesInRadius) {
            ctx.healAlliesInRadius(
              z.x,
              z.y,
              z.radius,
              z.healPerTick,
              ctx.stats.hasOverhealToShield
            );
          } else {
            const pd = Math.hypot(ctx.player.x - z.x, ctx.player.y - z.y);
            if (pd <= z.radius) {
              ctx.healPlayer(z.healPerTick);
            }
          }
        }
        if (z.grantHasteSec && z.grantHasteSec > 0) {
          ctx.grantHasteInRadius?.(z.x, z.y, z.radius, z.grantHasteSec);
        }

        // Mines: first contact blasts a wider radius, then the mine is spent
        if (z.detonateOnContact) {
          const trigger = ctx.spatialHash.findNearest(z.x, z.y, z.radius, (e) => e.alive);
          if (!trigger) continue;
          const blast = ctx.spatialHash.queryRadius(z.x, z.y, z.detonateOnContact, this.queryBuf);
          for (let v = 0; v < blast.length; v++) {
            if (!blast[v].alive) continue;
            ctx.damageEnemy(blast[v], z.damage, { knockback: z.knockback, sourceX: z.x, sourceY: z.y, color: z.color });
          }
          ctx.spawnRingParticle(z.x, z.y, z.ringColor, z.detonateOnContact, 0.3);
          ctx.spawnParticles(z.x, z.y, z.color, 10, { speedMin: 60, speedMax: 180 });
          z.age = z.maxLife;
          continue;
        }

        // Enemy damage & armor shred ticks
        const victims = ctx.spatialHash.queryRadius(z.x, z.y, z.radius, this.queryBuf);
        for (let v = 0; v < victims.length; v++) {
          const enemy = victims[v];
          if (!enemy.alive) continue;
          ctx.damageEnemy(enemy, z.damage, {
            knockback: z.knockback,
            sourceX: z.x,
            sourceY: z.y,
            color: z.color,
            armorShredBonus: z.armorShredBonus,
            armorShredDuration: z.armorShredDuration,
            chillDuration: z.chillDuration,
            chillFactor: z.chillFactor,
            burnDps: z.burnDps,
            burnDuration: z.burnDuration,
            burnColor: z.color,
            silent: true,
          });
        }
      }
    }
  }

  private updateTotems(dt: number, ctx: CombatContext): void {
    for (let i = this.totems.length - 1; i >= 0; i--) {
      const t = this.totems[i];
      this.currentSourceId = t.sourceId;
      t.age += dt;
      if (t.age >= t.maxLife) {
        this.totems.splice(i, 1);
        continue;
      }

      // Periodic ally regen & shield pulse
      t.pulseTimer -= dt;
      if (t.pulseTimer <= 0) {
        t.pulseTimer = 2.0;
        ctx.grantTotemRegenInRadius?.(t.x, t.y, t.radius, 2.2);
        if (t.isAegisLantern) {
          ctx.grantShieldInRadius?.(t.x, t.y, t.radius, Math.max(3, Math.round(t.damage * 0.08)), 3.0);
        }
      }

      // Gentle light bolts at nearest threat so Revive Totem is impactful in Solo too
      t.fireTimer -= dt;
      if (t.fireTimer <= 0) {
        const target = ctx.spatialHash.findNearest(t.x, t.y, t.radius * 1.45, (e) => e.alive);
        if (target) {
          t.fireTimer = t.isAegisLantern ? 0.55 : 0.8;
          const angle = Math.atan2(target.y - t.y, target.x - t.x);
          this.projectiles.push({
            kind: 'homing',
            sourceId: t.sourceId,
            spriteId: 'arcane',
            color: t.isAegisLantern ? PALETTE.butter : PALETTE.mintLight,
            x: t.x,
            y: t.y,
            vx: Math.cos(angle) * t.speed,
            vy: Math.sin(angle) * t.speed,
            speed: t.speed,
            radius: t.isAegisLantern ? 12 : 9,
            damage: t.damage,
            knockback: t.knockback,
            pierceLeft: t.pierce,
            age: 0,
            maxLife: 1.5,
            rotation: angle,
            spinSpeed: 6,
            scale: t.isAegisLantern ? 2.0 : 1.7,
            hitIds: new Set(),
            turnRate: 6.5,
          });
        } else {
          t.fireTimer = 0.25;
        }
      }
    }
  }

  private updatePrisms(dt: number, ctx: CombatContext): void {
    const activePrisms: ActivePrismRelay[] = [];
    for (let i = this.prisms.length - 1; i >= 0; i--) {
      const pr = this.prisms[i];
      this.currentSourceId = pr.sourceId;
      pr.age += dt;
      if (pr.age >= pr.maxLife) {
        this.prisms.splice(i, 1);
        continue;
      }
      if (pr.variant === 'prism') activePrisms.push(pr);

      pr.pulseTimer -= dt;
      if (pr.pulseTimer > 0) continue;
      pr.pulseTimer = pr.pulseInterval;

      if (pr.variant === 'afterimage') {
        // Mochi Phantom Afterimage: mimics a melee shock-punch toward nearest foe or stored angle
        const target = pr.focusBoss
          ? ctx.enemies.find((e) => e.alive && e.isBoss) ??
            ctx.spatialHash.findNearest(pr.x, pr.y, pr.radius * 1.4, (e) => e.alive)
          : ctx.spatialHash.findNearest(pr.x, pr.y, pr.radius * 1.35, (e) => e.alive);
        const angle = target ? Math.atan2(target.y - pr.y, target.x - pr.x) : (pr.mimicAngle ?? 0);
        pr.mimicAngle = angle;
        const punchX = pr.x + Math.cos(angle) * (pr.radius * 0.45);
        const punchY = pr.y + Math.sin(angle) * (pr.radius * 0.45);
        const nearby = ctx.spatialHash.queryRadius(punchX, punchY, pr.radius * 0.72, this.queryBuf);
        for (let k = 0; k < nearby.length; k++) {
          const e = nearby[k];
          if (!e.alive) continue;
          ctx.damageEnemy(e, pr.damage, {
            knockback: pr.knockback,
            sourceX: pr.x,
            sourceY: pr.y,
            color: pr.color,
            bonusCritChance: pr.mimicCritBonus,
          });
        }
        ctx.spawnRingParticle(punchX, punchY, pr.color, pr.radius * 0.65, 0.2);
        continue;
      }

      // Mage Sugar-Glass Prism: focus Boss OR link to nearest other prism / enemy with slicing laser
      let targetX = pr.x;
      let targetY = pr.y;
      let fired = false;

      if (pr.focusBoss) {
        const boss =
          ctx.enemies.find((e) => e.alive && e.isBoss) ??
          ctx.spatialHash.findNearest(pr.x, pr.y, 440, (e) => e.alive);
        if (boss) {
          targetX = boss.x;
          targetY = boss.y;
          fired = true;
        }
      } else {
        // Link to another active prism within 380 px, else zap nearest enemy
        let bestPeer: ActivePrismRelay | null = null;
        let bestDistSq = 380 * 380;
        for (let j = 0; j < this.prisms.length; j++) {
          const other = this.prisms[j];
          if (other === pr || other.variant !== 'prism') continue;
          const dSq = (other.x - pr.x) ** 2 + (other.y - pr.y) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestPeer = other;
          }
        }
        if (bestPeer) {
          targetX = bestPeer.x;
          targetY = bestPeer.y;
          fired = true;
        } else {
          const near = ctx.spatialHash.findNearest(pr.x, pr.y, 340, (e) => e.alive);
          if (near) {
            targetX = near.x;
            targetY = near.y;
            fired = true;
          }
        }
      }

      if (fired) {
        const midX = (pr.x + targetX) * 0.5;
        const midY = (pr.y + targetY) * 0.5;
        const halfLen = Math.hypot(targetX - pr.x, targetY - pr.y) * 0.5 + 24;
        const nearby = ctx.spatialHash.queryRadius(midX, midY, halfLen, this.queryBuf);
        for (let k = 0; k < nearby.length; k++) {
          const e = nearby[k];
          if (!e.alive) continue;
          const dSq = pointToSegmentDistSq(e.x, e.y, pr.x, pr.y, targetX, targetY);
          const hitR = e.radius + 16;
          if (dSq <= hitR * hitR) {
            ctx.damageEnemy(e, pr.damage, {
              knockback: pr.knockback * 0.5,
              sourceX: pr.x,
              sourceY: pr.y,
              color: pr.color,
              bonusCritChance: pr.focusBoss ? 0.25 : 0.08,
            });
          }
        }
        this.chainArcs.push({
          points: [
            { x: pr.x, y: pr.y },
            { x: targetX, y: targetY },
          ],
          color: pr.color,
          age: 0,
          maxLife: 0.22,
          lineWidth: pr.focusBoss ? 4.4 : 3.2,
        });
      }
    }
    void activePrisms;
  }

  private updateMarks(dt: number, ctx: CombatContext): void {
    const enemyById = new Map<number, EnemyEntity>();
    for (let i = 0; i < ctx.enemies.length; i++) {
      const e = ctx.enemies[i];
      if (e.alive) enemyById.set(e.id, e);
    }

    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      this.currentSourceId = m.sourceId;
      if (m.detonated) {
        m.lingerAge += dt;
        if (m.lingerAge >= 0.24) this.marks.splice(i, 1);
        continue;
      }

      m.age += dt;
      const host = enemyById.get(m.enemyId);
      if (host) {
        m.x = host.x;
        m.y = host.y;
      }

      const farAway =
        m.detonateWhenFar !== undefined &&
        (m.x - ctx.player.x) ** 2 + (m.y - ctx.player.y) ** 2 >= m.detonateWhenFar ** 2;
      // Detonate when fuse expires OR immediately if host died (or the Shinobi ran far enough away)
      if (m.age >= m.fuseDuration || !host || farAway) {
        m.detonated = true;
        let bonusMult = 1.0;
        if (m.consumeDebuffs && host) {
          if (host.slowTimer > 0) bonusMult += 0.35;
          if (host.armorShredTimer > 0) bonusMult += 0.4;
          if (host.burnTimer > 0) bonusMult += 0.35;
        }
        const finalDmg = m.damage * bonusMult;
        const nearby = ctx.spatialHash.queryRadius(m.x, m.y, m.radius, this.queryBuf);
        for (let k = 0; k < nearby.length; k++) {
          const e = nearby[k];
          if (!e.alive) continue;
          ctx.damageEnemy(e, finalDmg, {
            knockback: m.knockback,
            sourceX: m.x,
            sourceY: m.y,
            color: m.color,
            bonusCritChance: m.bonusCritChance,
            bonusCritMult: m.bonusCritMult,
            bossDamageMult: m.bossDamageMult,
            chillDuration: m.chillDuration,
            chillFactor: m.chillDuration ? 0.55 : undefined,
            executeBelowPct: m.executeBelowPct,
          });
        }
        if (m.spawnVampOrb) {
          ctx.spawnVampOrb?.(m.x, m.y, Math.max(1, Math.round(ctx.player.maxHp * 0.012)));
        }
        if (m.chainOnPop && this.marks.length < 18) {
          const next = ctx.spatialHash.findNearest(
            m.x,
            m.y,
            m.radius * 1.4,
            (e) => e.alive && e.id !== m.enemyId
          );
          if (next) {
            this.marks.push({
              ...m,
              enemyId: next.id,
              x: next.x,
              y: next.y,
              age: 0,
              fuseDuration: 0.45,
              detonated: false,
              lingerAge: 0,
              damage: m.damage * 0.72,
              chainOnPop: false,
            });
          }
        }
        ctx.spawnRingParticle(m.x, m.y, m.color, m.radius, 0.28);
        ctx.spawnParticles(m.x, m.y, m.color, 10, { speedMin: 55, speedMax: 165 });
      }
    }
  }

  private updateTethers(dt: number, ctx: CombatContext): void {
    const p = ctx.player;
    const enemyById = new Map<number, EnemyEntity>();
    for (let i = 0; i < ctx.enemies.length; i++) {
      const e = ctx.enemies[i];
      if (e.alive) enemyById.set(e.id, e);
    }

    for (let i = this.tethers.length - 1; i >= 0; i--) {
      const t = this.tethers[i];
      this.currentSourceId = t.sourceId;
      t.age += dt;
      const e2 = enemyById.get(t.toEnemyId);
      const e1 = t.fromPlayer ? null : t.fromEnemyId !== undefined ? enemyById.get(t.fromEnemyId) : null;
      if (t.age >= t.maxLife || !e2 || (!t.fromPlayer && !e1)) {
        this.tethers.splice(i, 1);
        continue;
      }

      if (t.fromPlayer) {
        t.x1 = p.x;
        t.y1 = p.y;
      } else if (e1) {
        t.x1 = e1.x;
        t.y1 = e1.y;
      }
      t.x2 = e2.x;
      t.y2 = e2.y;

      // Break player tethers if enemy gets too far (> 540px)
      if (t.fromPlayer && (t.x2 - t.x1) ** 2 + (t.y2 - t.y1) ** 2 > 540 * 540) {
        this.tethers.splice(i, 1);
        continue;
      }

      // Shinobi Ink Snare: drag the snared foe along behind the player
      if (t.dragBehindPlayer && !e2.isBoss) {
        const dx = e2.x - p.x;
        const dy = e2.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > t.dragBehindPlayer) {
          const pull = Math.min(dist - t.dragBehindPlayer, 900 * dt);
          e2.x -= (dx / dist) * pull;
          e2.y -= (dy / dist) * pull;
        }
        e2.slowTimer = Math.max(e2.slowTimer, 0.25);
        e2.slowFactor = Math.min(e2.slowFactor, 0.3);
      }

      // Elastic pull for enemy_link & bola_snare
      if (t.variant === 'enemy_link' && e1 && e2 && t.pullStrength) {
        const dx = e2.x - e1.x;
        const dy = e2.y - e1.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 28) {
          const pull = t.pullStrength * dt * 0.5;
          const nx = dx / dist;
          const ny = dy / dist;
          if (!e1.isBoss) {
            e1.x += nx * pull;
            e1.y += ny * pull;
          }
          if (!e2.isBoss) {
            e2.x -= nx * pull;
            e2.y -= ny * pull;
          }
        }
      } else if (t.variant === 'bola_snare' && t.pullStrength) {
        if (t.rootEnemy && !e2.isBoss) {
          e2.slowTimer = Math.max(e2.slowTimer, 0.25);
          e2.slowFactor = Math.min(e2.slowFactor, 0.15);
        }
        const nearby = ctx.spatialHash.queryRadius(e2.x, e2.y, 130, this.queryBuf);
        for (let k = 0; k < nearby.length; k++) {
          const other = nearby[k];
          if (!other.alive || other.id === e2.id || other.isBoss) continue;
          const dx = e2.x - other.x;
          const dy = e2.y - other.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 18) {
            const pull = t.pullStrength * dt;
            other.x += (dx / dist) * pull;
            other.y += (dy / dist) * pull;
          }
        }
      }

      t.tickTimer -= dt;
      if (t.tickTimer <= 0) {
        t.tickTimer = t.tickInterval;
        ctx.damageEnemy(e2, t.damagePerTick, {
          sourceX: t.x1,
          sourceY: t.y1,
          color: t.color,
          armorShredDuration: t.armorShredBonus ? 2.5 : undefined,
          armorShredBonus: t.armorShredBonus,
        });
        if (e1 && e1.id !== e2.id) {
          ctx.damageEnemy(e1, t.damagePerTick * 0.85, {
            sourceX: t.x2,
            sourceY: t.y2,
            color: t.color,
          });
        }
        if (t.healPerTick) {
          ctx.healAlliesInRadius?.(p.x, p.y, 240, t.healPerTick, false);
        }
        if (t.spawnVampOrb) {
          ctx.spawnVampOrb?.(e2.x, e2.y, Math.max(1, Math.round(p.maxHp * 0.01)));
        }
      }
    }
  }

  private updateTripwires(dt: number, ctx: CombatContext): void {
    for (let i = this.tripwires.length - 1; i >= 0; i--) {
      const tr = this.tripwires[i];
      this.currentSourceId = tr.sourceId;
      tr.age += dt;
      for (const [eid, cd] of tr.hitCooldowns) {
        if (cd - dt <= 0) tr.hitCooldowns.delete(eid);
        else tr.hitCooldowns.set(eid, cd - dt);
      }

      if (tr.variant === 'decoy') {
        if (tr.tauntPulseTimer !== undefined && tr.age < tr.maxLife) {
          tr.tauntPulseTimer -= dt;
          if (tr.tauntPulseTimer <= 0) {
            tr.tauntPulseTimer = 0.5;
            const remaining = Math.max(0.2, tr.maxLife - tr.age);
            ctx.tauntNearbyEnemies?.(
              tr.x1,
              tr.y1,
              tr.tauntRadius ?? Math.max(180, tr.radius * 2.4),
              remaining,
              true
            );
          }
        }
        if (tr.fireVolleyTimer !== undefined) {
          tr.fireVolleyTimer -= dt;
          if (tr.fireVolleyTimer <= 0) {
            tr.fireVolleyTimer = 0.55;
            const target =
              ctx.enemies.find((e) => e.alive && e.isBoss) ??
              ctx.spatialHash.findNearest(tr.x1, tr.y1, 380, (e) => e.alive);
            if (target) {
              const a = Math.atan2(target.y - tr.y1, target.x - tr.x1);
              this.projectiles.push({
                kind: 'linear',
                sourceId: tr.sourceId,
                spriteId: 'boba',
                color: tr.color,
                x: tr.x1,
                y: tr.y1,
                vx: Math.cos(a) * 420,
                vy: Math.sin(a) * 420,
                speed: 420,
                radius: 10,
                damage: tr.damage * 0.5,
                knockback: tr.knockback * 0.5,
                pierceLeft: 1,
                age: 0,
                maxLife: 1.4,
                rotation: a,
                spinSpeed: 8,
                scale: 1.7,
                hitIds: new Set(),
                bonusCritChance: 0.3,
              });
            }
          }
        }
        if (tr.age >= tr.maxLife) {
          const nearby = ctx.spatialHash.queryRadius(tr.x1, tr.y1, tr.radius, this.queryBuf);
          for (let k = 0; k < nearby.length; k++) {
            const e = nearby[k];
            if (!e.alive) continue;
            ctx.damageEnemy(e, tr.damage, {
              knockback: tr.knockback,
              sourceX: tr.x1,
              sourceY: tr.y1,
              color: tr.color,
            });
          }
          ctx.spawnRingParticle(tr.x1, tr.y1, tr.color, tr.radius, 0.3);
          ctx.spawnParticles(tr.x1, tr.y1, tr.color, 14, { speedMin: 70, speedMax: 185 });
          this.tripwires.splice(i, 1);
        }
        continue;
      }

      if (tr.age >= tr.maxLife || tr.triggered) {
        this.tripwires.splice(i, 1);
        continue;
      }

      const midX = (tr.x1 + tr.x2) * 0.5;
      const midY = (tr.y1 + tr.y2) * 0.5;
      const halfSpan = Math.hypot(tr.x2 - tr.x1, tr.y2 - tr.y1) * 0.5 + tr.radius + 20;
      const nearby = ctx.spatialHash.queryRadius(midX, midY, halfSpan, this.queryBuf);

      if (tr.variant === 'tripwire') {
        let tripped = false;
        for (let k = 0; k < nearby.length; k++) {
          const e = nearby[k];
          if (!e.alive) continue;
          const dSq = pointToSegmentDistSq(e.x, e.y, tr.x1, tr.y1, tr.x2, tr.y2);
          if (dSq <= (e.radius + 14) ** 2) {
            tripped = true;
            break;
          }
        }
        if (tripped) {
          tr.triggered = true;
          const blast = ctx.spatialHash.queryRadius(midX, midY, halfSpan + 35, this.queryBuf);
          for (let k = 0; k < blast.length; k++) {
            const e = blast[k];
            if (!e.alive) continue;
            ctx.damageEnemy(e, tr.damage, {
              knockback: tr.knockback,
              sourceX: midX,
              sourceY: midY,
              color: tr.color,
              bonusCritChance: 0.22,
            });
          }
          if (tr.shrapnelCone) {
            const aim = Math.atan2(midY - ctx.player.y, midX - ctx.player.x);
            for (let s = -2; s <= 2; s++) {
              const a = aim + s * 0.16;
              this.projectiles.push({
                kind: 'linear',
                sourceId: tr.sourceId,
                spriteId: 'bullet',
                color: tr.color,
                x: midX,
                y: midY,
                vx: Math.cos(a) * 460,
                vy: Math.sin(a) * 460,
                speed: 460,
                radius: 9,
                damage: tr.damage * 0.45,
                knockback: tr.knockback * 0.6,
                pierceLeft: 2,
                age: 0,
                maxLife: 0.9,
                rotation: a,
                spinSpeed: 0,
                scale: 1.5,
                hitIds: new Set(),
              });
            }
          }
          ctx.spawnRingParticle(midX, midY, tr.color, halfSpan + 20, 0.28);
          ctx.spawnParticles(midX, midY, tr.color, 12, { speedMin: 70, speedMax: 180 });
          this.tripwires.splice(i, 1);
        }
      } else if (tr.variant === 'barricade') {
        for (let k = 0; k < nearby.length; k++) {
          const e = nearby[k];
          if (!e.alive || tr.hitCooldowns.has(e.id)) continue;
          const dSq = pointToSegmentDistSq(e.x, e.y, tr.x1, tr.y1, tr.x2, tr.y2);
          const hitR = e.radius + tr.radius;
          if (dSq <= hitR * hitR) {
            tr.hitCooldowns.set(e.id, 0.45);
            const bounceDmg = tr.reflectDamage ? tr.damage * 1.45 : tr.damage;
            ctx.damageEnemy(e, bounceDmg, {
              knockback: tr.knockback,
              sourceX: midX,
              sourceY: midY,
              color: tr.color,
            });
          }
        }
      }
    }
  }

  private updateBoulders(dt: number, ctx: CombatContext): void {
    const p = ctx.player;
    const halfW = Math.max(380, ctx.viewportWidth * 0.48);
    const halfH = Math.max(280, ctx.viewportHeight * 0.48);

    for (let i = this.boulders.length - 1; i >= 0; i--) {
      const b = this.boulders[i];
      this.currentSourceId = b.sourceId;
      b.age += dt;
      b.rotation += dt * 7.5;
      for (const [eid, cd] of b.hitCooldowns) {
        if (cd - dt <= 0) b.hitCooldowns.delete(eid);
        else b.hitCooldowns.set(eid, cd - dt);
      }

      if (b.age >= b.maxLife) {
        this.boulders.splice(i, 1);
        continue;
      }

      // Wrecking Ball rebounds back to player halfway through its life
      if (b.returnToPlayer && !b.returning && b.age >= b.maxLife * 0.45) {
        b.returning = true;
        b.hitCooldowns.clear();
      }
      if (b.returning) {
        const dx = p.x - b.x;
        const dy = p.y - b.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 28) {
          this.boulders.splice(i, 1);
          continue;
        }
        b.vx = (dx / dist) * b.speed * 1.15;
        b.vy = (dy / dist) * b.speed * 1.15;
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Pinball Jawbreaker rebounds off viewport bounds around the player
      if (b.variant === 'pinball' && b.bouncesLeft > 0) {
        let bounced = false;
        if (Math.abs(b.x - p.x) > halfW) {
          b.vx = -b.vx;
          b.x = p.x + Math.sign(b.x - p.x) * halfW;
          bounced = true;
        }
        if (Math.abs(b.y - p.y) > halfH) {
          b.vy = -b.vy;
          b.y = p.y + Math.sign(b.y - p.y) * halfH;
          bounced = true;
        }
        if (bounced) {
          b.bouncesLeft--;
          b.damage *= 1 + b.bounceDamageBonus;
          ctx.spawnRingParticle(b.x, b.y, b.color, 26, 0.2);
        }
      }

      const nearby = ctx.spatialHash.queryRadius(b.x, b.y, b.radius + 24, this.queryBuf);
      for (let k = 0; k < nearby.length; k++) {
        const e = nearby[k];
        if (!e.alive || b.hitCooldowns.has(e.id)) continue;
        const dx = e.x - b.x;
        const dy = e.y - b.y;
        const hitR = e.radius + b.radius;
        if (dx * dx + dy * dy > hitR * hitR) continue;

        b.hitCooldowns.set(e.id, 0.28);
        ctx.damageEnemy(e, b.damage, {
          knockback: b.knockback,
          sourceX: b.x,
          sourceY: b.y,
          color: b.color,
          stunDuration: b.stunDuration,
          armorShredDuration: b.armorShredBonus ? 3.0 : undefined,
          armorShredBonus: b.armorShredBonus,
        });

        if (b.vampHeal) {
          ctx.spawnVampOrb?.(e.x, e.y, b.vampHeal);
        }

        if (b.variant === 'boulder' && b.radius < b.maxRadius) {
          b.radius = Math.min(b.maxRadius, b.radius + 2.2);
          b.damage *= 1 + b.bounceDamageBonus;
        } else if (b.variant === 'pinball' && b.bouncesLeft > 0) {
          b.bouncesLeft--;
          b.damage *= 1 + b.bounceDamageBonus;
          const reflect = Math.atan2(b.y - e.y, b.x - e.x) + (Math.random() - 0.5) * 0.4;
          b.vx = Math.cos(reflect) * b.speed;
          b.vy = Math.sin(reflect) * b.speed;
          break;
        } else if (b.variant === 'splitting_flask') {
          ctx.spawnRingParticle(b.x, b.y, b.color, 44, 0.25);
          if (b.splitCount > 0) {
            const baseA = Math.atan2(b.vy, b.vx);
            for (let s = 0; s < b.splitCount; s++) {
              const a = baseA + ((s - (b.splitCount - 1) * 0.5) * 1.15);
              this.boulders.push({
                ...b,
                x: b.x,
                y: b.y,
                vx: Math.cos(a) * (b.speed * 0.85),
                vy: Math.sin(a) * (b.speed * 0.85),
                radius: 11,
                damage: b.damage * 0.65,
                age: 0,
                maxLife: 0.75,
                splitCount: 0,
                hitCooldowns: new Map([[e.id, 0.4]]),
              });
            }
          }
          this.boulders.splice(i, 1);
          break;
        }
      }
    }
  }

  private updateBanners(dt: number, ctx: CombatContext): void {
    const p = ctx.player;
    for (let i = this.banners.length - 1; i >= 0; i--) {
      const b = this.banners[i];
      this.currentSourceId = b.sourceId;
      b.age += dt;
      b.orbitAngle += dt * 3.8;
      if (b.age >= b.maxLife) {
        this.banners.splice(i, 1);
        continue;
      }

      if (b.variant === 'honeybee_escort') {
        const pos =
          (b.escortTargetPlayerId ? ctx.getAllyPosition?.(b.escortTargetPlayerId) : null) ?? {
            x: p.x,
            y: p.y,
          };
        b.x = pos.x;
        b.y = pos.y;
      } else if (b.variant === 'leech_bats') {
        b.x = p.x;
        b.y = p.y;
      }

      b.pulseTimer -= dt;
      if (b.pulseTimer > 0) continue;
      b.pulseTimer = b.pulseInterval;

      if (b.variant === 'banner') {
        if (b.tauntPulse) {
          ctx.tauntNearbyEnemies?.(b.x, b.y, b.radius * 1.45, 2.2);
          ctx.spawnRingParticle(b.x, b.y, b.color, b.radius, 0.3);
        }
        if (b.shieldAmount) {
          ctx.grantShieldInRadius?.(b.x, b.y, b.radius, b.shieldAmount, 3.0);
        }
        const nearby = ctx.spatialHash.queryRadius(b.x, b.y, b.radius, this.queryBuf);
        for (let k = 0; k < nearby.length; k++) {
          const e = nearby[k];
          if (!e.alive) continue;
          ctx.damageEnemy(e, b.damage, {
            knockback: b.knockback,
            sourceX: b.x,
            sourceY: b.y,
            color: b.color,
          });
        }
      } else if (b.variant === 'honeybee_escort') {
        if (b.shieldAmount) {
          ctx.grantShieldInRadius?.(b.x, b.y, b.radius + 25, b.shieldAmount, 2.5);
        }
        if (b.attackSpeedBoost) {
          ctx.grantHasteInRadius?.(b.x, b.y, b.radius + 35, 1.8);
        }
        const nearby = ctx.spatialHash.queryRadius(b.x, b.y, b.radius + 20, this.queryBuf);
        for (let k = 0; k < nearby.length; k++) {
          const e = nearby[k];
          if (!e.alive) continue;
          ctx.damageEnemy(e, b.damage, {
            knockback: b.knockback,
            sourceX: b.x,
            sourceY: b.y,
            color: b.color,
          });
        }
      } else if (b.variant === 'leech_bats') {
        const nearby = ctx.spatialHash.queryRadius(b.x, b.y, b.radius, this.queryBuf);
        let hits = 0;
        for (let k = 0; k < nearby.length && hits < b.count; k++) {
          const e = nearby[k];
          if (!e.alive) continue;
          hits++;
          ctx.damageEnemy(e, b.damage, {
            knockback: b.knockback,
            sourceX: b.x,
            sourceY: b.y,
            color: b.color,
          });
          ctx.spawnVampOrb?.(e.x, e.y, Math.max(1, Math.round(p.maxHp * 0.008)));
        }
      }
    }
  }

  private updateCounterStances(dt: number, ctx: CombatContext): void {
    for (let i = this.counterStances.length - 1; i >= 0; i--) {
      const c = this.counterStances[i];
      this.currentSourceId = c.sourceId;
      if (c.consumed) {
        this.counterStances.splice(i, 1);
        continue;
      }
      c.age += dt;
      if (c.age >= c.maxLife) {
        c.consumed = true;
        this.counterStances.splice(i, 1);
        this.fireCounterShockwave(c, ctx, false);
      }
    }
  }

  private fireCounterShockwave(
    c: ActiveCounterStance,
    ctx: CombatContext,
    perfectParry: boolean
  ): void {
    const p = ctx.player;
    const mult = perfectParry ? 1.45 : 1.0;
    const nearby = ctx.spatialHash.queryRadius(p.x, p.y, c.radius, this.queryBuf);
    for (let k = 0; k < nearby.length; k++) {
      const e = nearby[k];
      if (!e.alive) continue;
      if (c.pullStrength && !e.isBoss) {
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 34) {
          const pull = Math.min(dist - 32, c.pullStrength * 0.4);
          e.x += (dx / dist) * pull;
          e.y += (dy / dist) * pull;
        }
      }
      ctx.damageEnemy(e, c.damage * mult, {
        knockback: c.knockback * mult,
        sourceX: p.x,
        sourceY: p.y,
        color: c.color,
        stunDuration: c.stunDuration,
        bossDamageMult: c.bossTrueDamageMult,
        bonusCritChance: perfectParry ? 0.45 : 0.15,
      });
    }
    if (c.healOnTrigger > 0) {
      ctx.healPlayer(Math.round(c.healOnTrigger * mult));
    }
    ctx.spawnRingParticle(p.x, p.y, c.color, c.radius, 0.34);
    ctx.spawnParticles(p.x, p.y, c.color, perfectParry ? 18 : 10, { speedMin: 80, speedMax: 220 });
    ctx.addScreenShake(perfectParry ? 4.8 : 2.6, 0.16);
  }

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
