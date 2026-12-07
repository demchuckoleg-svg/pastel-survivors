import { ABILITIES, bigAoeAreaMult } from '@shared/data/abilities';
import { BOSSES } from '@shared/data/enemies';
import { PALETTE } from '@shared/data/palette';
import {
  SYNERGIES,
  getEvolutionBranchDef,
  isEvolutionBranchId,
  parseSynergyIdFromSource,
} from '@shared/data/synergies';
import type {
  AbilityId,
  CombatSourceId,
  HeroId,
  ProjectileSpriteId,
  SynergyId,
} from '@shared/data/types';
import type {
  BinaryCombatEvent,
  WireBossState,
} from '@shared/protocol';
import { getBrawlerPunchMetrics } from '@shared/sim/math';
import type { BossRuntime } from '@shared/sim/types';
import { drawArenaOutsideShade } from './renderer/bossRenderer';
import {
  drawPixelSegment,
  drawPixelShadow,
  drawPixelSprite,
  drawRotatedPixelSprite,
  drawTintedPixelRing,
  getSprites,
  getTintedSprite,
  type SpriteAtlas,
} from '../art/sprites';
import type {
  InterpolatedEnemy,
  InterpolatedPlayer,
} from '../netClient';
import type { GraphicsQuality, TeammateEffectsMode } from './storage';
import {
  drawMageChain,
  mageOrbitRadius,
} from './renderer/mageVfx';
import {
  decorateHeroNova,
  decorateHeroStrikeGround,
  drawHeroBeam,
  drawHeroMeleeArc,
  drawHeroOrbitItem,
  drawHeroProjectile,
  drawHeroStrike,
  drawHeroTotemAura,
  drawHeroTotemBody,
  drawHeroZone,
  drawRangerTurret,
} from './renderer/heroVfx';

type WorldToScreenFn = (wx: number, wy: number) => { x: number; y: number };

const TEAMMATE_EFFECT_OPACITIES: Record<TeammateEffectsMode, number> = {
  full: 0.95,
  dimmed: 0.45,
  off: 0,
};
const MAX_LOCAL_PROJECTILES = 420;

interface VisualProjectile {
  netId?: number;
  ownerSlotId: number;
  sourceId: CombatSourceId;
  spriteId?: ProjectileSpriteId;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  spinSpeed: number;
  scale: number;
  age: number;
  maxLife: number;
  isBoomerang?: boolean;
  isEnemyOrb?: boolean;
}

interface VisualBeam {
  /** Ability / branch that spawned it (High-tier VFX styling). */
  sourceId?: string;
  ownerSlotId: number;
  x: number;
  y: number;
  angle: number;
  sweepSpeed?: number;
  length: number;
  width: number;
  color: string;
  coreColor: string;
  spriteId?: ProjectileSpriteId;
  age: number;
  maxLife: number;
}

interface VisualNova {
  /** Ability / branch that spawned it (High-tier VFX styling). */
  sourceId?: string;
  ownerSlotId: number;
  x: number;
  y: number;
  maxRadius: number;
  color: string;
  ringColor: string;
  age: number;
  maxLife: number;
  followOwner: boolean;
}

interface VisualMeleeArc {
  ownerSlotId: number;
  /** Ability / branch id, for the High-graphics hero visuals. */
  sourceId?: string;
  visualKind: 'greatsword' | 'shield' | 'knuckle' | 'uppercut';
  angle: number;
  arcSpread: number;
  radius: number;
  color: string;
  age: number;
  maxLife: number;
}

interface VisualOrbit {
  ownerSlotId: number;
  sourceId: CombatSourceId;
  visualKind: 'orb' | 'blade' | 'flail' | 'singularity' | 'greatsword' | 'ward' | 'fist';
  spriteId?: ProjectileSpriteId;
  color: string;
  count: number;
  orbitRadius: number;
  itemRadius: number;
  angularSpeed: number;
  baseAngle: number;
  age: number;
  maxLife: number;
}

interface VisualStrike {
  /** Ability / branch that spawned it (High-tier VFX styling). */
  sourceId?: string;
  ownerSlotId: number;
  visualKind:
    | 'earth_spike'
    | 'ground_slam'
    | 'meteor'
    | 'arrow_rain'
    | 'holy_hammer'
    | 'cataclysm_meteor'
    | 'divine_hammer';
  spriteId?: ProjectileSpriteId;
  x: number;
  y: number;
  radius: number;
  color: string;
  delay: number;
  lingerTime: number;
  elapsed: number;
  /** Caster `area` multiplier (exact for the local player, 1 for teammates). */
  areaScale: number;
}

interface VisualChain {
  /** Ability / branch that spawned it (High-tier VFX styling). */
  sourceId?: string;
  ownerSlotId: number;
  points: Array<{ x: number; y: number }>;
  color: string;
  lineWidth: number;
  age: number;
  maxLife: number;
}

interface VisualTurret {
  ownerSlotId: number;
  x: number;
  y: number;
  angle: number;
  isArtillery: boolean;
  fireTimer: number;
  age: number;
  maxLife: number;
}

interface VisualTrail {
  ownerSlotId: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  radius: number;
  color: string;
  heroId?: HeroId;
  facingLeft?: boolean;
  age: number;
  maxLife: number;
}

interface VisualZone {
  ownerSlotId: number;
  sourceId: CombatSourceId;
  x: number;
  y: number;
  radius: number;
  color: string;
  ringColor: string;
  isVortex: boolean;
  age: number;
  maxLife: number;
}

interface VisualTotem {
  ownerSlotId: number;
  sourceId: CombatSourceId;
  x: number;
  y: number;
  radius: number;
  isAegisLantern: boolean;
  age: number;
  maxLife: number;
}

interface VisualBossHazard {
  hazardKind: 'arena_ring' | 'meteor_mark' | 'tether_beam';
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  radius: number;
  age: number;
  maxLife: number;
  active: boolean;
}

/**
 * Client-side visual effects engine for Co-op mode.
 * Consumes compact server `AbilityFired`, `BossTelegraph`, & `BossHazard` events to spawn smooth 60 FPS
 * projectiles, AoEs, beams, orbits, chains, zones, totems, and boss telegraphs, dimming teammates'
 * attacks to 50% opacity so local attacks and boss telegraphs stay crisp and readable.
 */
export class CoopVfxSystem {
  private readonly projectiles: VisualProjectile[] = [];
  private readonly projectilesByNetId = new Map<number, VisualProjectile>();
  private readonly beams: VisualBeam[] = [];
  private readonly novas: VisualNova[] = [];
  private readonly meleeArcs: VisualMeleeArc[] = [];
  private readonly orbits: VisualOrbit[] = [];
  private readonly strikes: VisualStrike[] = [];
  private readonly chains: VisualChain[] = [];
  private readonly turrets: VisualTurret[] = [];
  private readonly trails: VisualTrail[] = [];
  private readonly zones: VisualZone[] = [];
  private readonly totems: VisualTotem[] = [];
  private readonly bossHazards: VisualBossHazard[] = [];

  // Reconstructed BossRuntime for feeding directly into BossRenderer
  private bossRuntime: BossRuntime | null = null;
  private lastBossEnemyId = -1;
  private lastBossPhase: WireBossState['phase'] | null = null;
  private lastBossAttackId: string | null = null;
  private telegraphStartPos = new Map<number, { x: number; y: number }>();
  private teammateEffectsMode: TeammateEffectsMode = 'full';

  /** Synced from the engine each frame; High unlocks per-ability signature animations. */
  public graphicsQuality: GraphicsQuality = 'medium';

  /** High-tier signature visuals only for effects drawn at (near) full opacity: self + Full teammates. */
  private hiFi(op: number): boolean {
    return this.graphicsQuality === 'high' && op >= 0.9;
  }

  public setTeammateEffectsMode(mode: TeammateEffectsMode): void {
    this.teammateEffectsMode = mode;
  }

  public getTeammateEffectsMode(): TeammateEffectsMode {
    return this.teammateEffectsMode;
  }

  public reset(): void {
    this.projectiles.length = 0;
    this.projectilesByNetId.clear();
    this.beams.length = 0;
    this.novas.length = 0;
    this.meleeArcs.length = 0;
    this.orbits.length = 0;
    this.strikes.length = 0;
    this.chains.length = 0;
    this.turrets.length = 0;
    this.trails.length = 0;
    this.zones.length = 0;
    this.totems.length = 0;
    this.bossHazards.length = 0;
    this.bossRuntime = null;
    this.lastBossEnemyId = -1;
    this.lastBossPhase = null;
    this.lastBossAttackId = null;
    this.telegraphStartPos.clear();
  }

  public getBossRuntime(enemyId: number): Readonly<BossRuntime> | undefined {
    if (this.bossRuntime && this.bossRuntime.enemyId === enemyId) {
      return this.bossRuntime;
    }
    return undefined;
  }

  /**
   * Synchronizes reconstructed BossRuntime from the latest snapshot `WireBossState`
   * so `BossRenderer` renders accurate telegraphs and active beams in Co-op.
   */
  public syncBossState(
    boss: WireBossState | null,
    bossEnemy: InterpolatedEnemy | undefined,
    dt: number
  ): void {
    if (!boss || !bossEnemy) {
      this.bossRuntime = null;
      this.lastBossEnemyId = -1;
      this.lastBossPhase = null;
      this.lastBossAttackId = null;
      return;
    }

    const def = BOSSES[boss.bossId];
    const attackSpec = boss.attackId
      ? def.attacks.find((a) => a.id === boss.attackId) ?? null
      : null;

    const phaseChanged =
      boss.enemyId !== this.lastBossEnemyId ||
      boss.phase !== this.lastBossPhase ||
      boss.attackId !== this.lastBossAttackId;

    if (phaseChanged && boss.phase === 'telegraph') {
      this.telegraphStartPos.set(boss.enemyId, { x: bossEnemy.x, y: bossEnemy.y });
    }

    // Spawn visual boss projectile volley when transitioning from telegraph -> execute
    if (
      phaseChanged &&
      this.lastBossPhase === 'telegraph' &&
      boss.phase === 'execute' &&
      boss.attackId
    ) {
      this.spawnBossExecuteVisuals(boss, bossEnemy);
    }

    const startPos = this.telegraphStartPos.get(boss.enemyId) ?? {
      x: bossEnemy.x,
      y: bossEnemy.y,
    };

    const telegraphDuration = attackSpec?.telegraphSec ?? 0.9;
    const telegraphElapsed = (boss.telegraphPct / 100) * telegraphDuration;

    const prevElapsed =
      this.bossRuntime &&
      this.bossRuntime.enemyId === boss.enemyId &&
      this.bossRuntime.state === boss.phase &&
      this.bossRuntime.currentAttack?.id === boss.attackId
        ? this.bossRuntime.stateElapsed + dt
        : 0;

    const stateDuration =
      boss.phase === 'telegraph'
        ? telegraphDuration
        : boss.phase === 'execute'
        ? boss.attackId === 'aegis_prism_cross'
          ? 2.2
          : 1.25
        : 0.7;

    const stateElapsed = boss.phase === 'telegraph' ? telegraphElapsed : prevElapsed;

    const beamAngles: number[] = [];
    if (boss.attackId === 'wisteria_bloom_beam') {
      beamAngles.push(boss.baseAngle, boss.baseAngle + Math.PI * 0.5);
    } else if (boss.attackId === 'aegis_prism_cross') {
      const rot = boss.phase === 'execute' ? stateElapsed * 0.65 : 0;
      for (let k = 0; k < 4; k++) {
        beamAngles.push(boss.baseAngle + rot + (k * Math.PI) / 2);
      }
    }

    const summonSpots: Array<{ x: number; y: number }> = [];
    if (boss.attackId === 'mochi_summon_adds') {
      const r = Math.max(58, boss.radius || 72);
      for (let k = 0; k < 4; k++) {
        const a = boss.baseAngle + (k * Math.PI) / 2;
        summonSpots.push({
          x: bossEnemy.x + Math.cos(a) * r,
          y: bossEnemy.y + Math.sin(a) * r,
        });
      }
    }

    const jumpHeight =
      boss.attackId === 'mochi_leap_slam' && boss.phase === 'execute'
        ? Math.sin(Math.min(1, stateElapsed / 0.55) * Math.PI) * 140
        : 0;

    this.bossRuntime = {
      enemyId: boss.enemyId,
      bossId: boss.bossId,
      def,
      encounterIndex: boss.encounterIndex,
      cycle: boss.cycle,
      enraged: boss.enraged,
      shieldTriggered: boss.shielded,
      shieldSec: boss.shielded ? 1 : 0,
      state: boss.phase,
      currentAttack: attackSpec,
      stateElapsed,
      stateDuration,
      globalCooldown: 0,
      attackCooldowns: {},
      lastAttackId: boss.attackId,
      jumpHeight,
      scaleX: 1,
      scaleY: 1,
      airborne: jumpHeight > 4,
      orbitDir: 1,
      aliveSec: 0,
      data: {
        startX: startPos.x,
        startY: startPos.y,
        targetX: boss.targetX,
        targetY: boss.targetY,
        radius: boss.radius || 96,
        halfWidth: boss.attackId === 'aegis_lance_charge' ? 38 : 30,
        laneLength: Math.max(260, boss.radius || 420),
        baseAngle: boss.baseAngle,
        beamAngles,
        beamLength: 620,
        beamHalfWidth: boss.attackId === 'aegis_prism_cross' ? 20 : 22,
        rotSpeed: 0.65,
        rotDir: 1,
        innerDangerRadius: 112,
        outerSafeRadius: 210,
        outerDangerRadius: 340,
        tickTimer: 0,
        stepCount: 0,
        secondWaveFired: false,
        dashesRemaining: 0,
        summonSpots,
        meteors: [],
        tetherHalfWidth: boss.radius || 12,
        coneSpread: 1.05,
      },
    };

    this.lastBossEnemyId = boss.enemyId;
    this.lastBossPhase = boss.phase;
    this.lastBossAttackId = boss.attackId;
  }

  public recordBossTelegraphEvent(ev: Extract<BinaryCombatEvent, { type: 'BossTelegraph' }>): void {
    this.telegraphStartPos.set(ev.enemyId, { x: ev.x, y: ev.y });
  }

  public recordBossHazardEvent(ev: Extract<BinaryCombatEvent, { type: 'BossHazard' }>): void {
    const maxLife = Math.max(0.15, ev.durationMs / 1000);
    if (ev.hazardKind === 'arena_ring' || ev.hazardKind === 'tether_beam') {
      // Update existing hazard of same kind in-place for smooth shrinking / tracking
      const existing = this.bossHazards.find((h) => h.hazardKind === ev.hazardKind);
      if (existing) {
        existing.x = ev.x;
        existing.y = ev.y;
        existing.targetX = ev.targetX;
        existing.targetY = ev.targetY;
        existing.radius = ev.radius;
        existing.active = ev.active;
        existing.age = 0;
        existing.maxLife = maxLife;
        return;
      }
    }
    this.bossHazards.push({
      hazardKind: ev.hazardKind,
      x: ev.x,
      y: ev.y,
      targetX: ev.targetX,
      targetY: ev.targetY,
      radius: ev.radius,
      age: 0,
      maxLife,
      active: ev.active,
    });
  }

  private spawnBossExecuteVisuals(boss: WireBossState, bossEnemy: InterpolatedEnemy): void {
    // Boss projectiles (mochi_syrup_burst, wisteria_petal_spiral, macaron spirals, tiramisu volleys)
    // are replicated authoritatively via `ProjectileSpawned` / `ProjectileDespawned` events.
    if (boss.attackId === 'aegis_bastion_nova') {
      this.novas.push({
        ownerSlotId: 0,
        x: bossEnemy.x,
        y: bossEnemy.y,
        maxRadius: 340,
        color: PALETTE.babyBlue,
        ringColor: PALETTE.cream,
        age: 0,
        maxLife: 0.42,
        followOwner: false,
      });
    }
  }

  /**
   * Spawns an authoritative server projectile on the client so visuals match hitboxes 1:1.
   */
  public spawnReplicatedProjectile(
    ev: Extract<BinaryCombatEvent, { type: 'ProjectileSpawned' }>
  ): void {
    const isEnemyOrb = ev.playerId === 0 || ev.spriteId === 'enemy_orb';
    const branch = isEvolutionBranchId(ev.sourceId)
      ? getEvolutionBranchDef(ev.sourceId)
      : undefined;
    const syn = !branch ? SYNERGIES[ev.sourceId as SynergyId] : undefined;
    const ab = !branch && !syn ? ABILITIES[ev.sourceId as AbilityId] : undefined;
    const color = isEnemyOrb
      ? PALETTE.lavender
      : branch?.color ?? syn?.color ?? ab?.color ?? PALETTE.lavender;
    const angle = Math.atan2(ev.vy, ev.vx);
    // Keep a small lifetime cushion (+0.25s) so server `ProjectileDespawned` cleanly removes
    // the projectile on impact/expiry rather than vanishing early due to jitter.
    const maxLife = Math.max(0.15, ev.lifeMs / 1000 + 0.25);

    const existing = this.projectilesByNetId.get(ev.netId);
    if (existing) {
      existing.ownerSlotId = ev.playerId;
      existing.sourceId = ev.sourceId;
      existing.spriteId = ev.spriteId;
      existing.color = color;
      existing.x = ev.x;
      existing.y = ev.y;
      existing.vx = ev.vx;
      existing.vy = ev.vy;
      existing.radius = ev.radius;
      existing.rotation = angle;
      existing.spinSpeed = ev.spinSpeed;
      existing.scale = ev.scale;
      existing.age = 0;
      existing.maxLife = maxLife;
      existing.isEnemyOrb = isEnemyOrb;
      return;
    }

    const proj: VisualProjectile = {
      netId: ev.netId,
      ownerSlotId: ev.playerId,
      sourceId: ev.sourceId,
      spriteId: ev.spriteId,
      color,
      x: ev.x,
      y: ev.y,
      vx: ev.vx,
      vy: ev.vy,
      radius: ev.radius,
      rotation: angle,
      spinSpeed: ev.spinSpeed,
      scale: ev.scale,
      age: 0,
      maxLife,
      isEnemyOrb,
    };
    this.pushProjectile(proj);
    this.projectilesByNetId.set(ev.netId, proj);
  }

  /**
   * Applies an authoritative trajectory update (homing turn, boomerang return, ricochet bounce, dash chain).
   */
  public moveReplicatedProjectile(
    ev: Extract<BinaryCombatEvent, { type: 'ProjectileMoved' }>
  ): void {
    const proj = this.projectilesByNetId.get(ev.netId);
    if (!proj) return;
    proj.x = ev.x;
    proj.y = ev.y;
    proj.vx = ev.vx;
    proj.vy = ev.vy;
    if (proj.spinSpeed === 0 && (ev.vx !== 0 || ev.vy !== 0)) {
      proj.rotation = Math.atan2(ev.vy, ev.vx);
    }
  }

  /**
   * Removes an authoritative projectile immediately when it hits an enemy, expires, or returns.
   */
  public despawnReplicatedProjectile(
    ev: Extract<BinaryCombatEvent, { type: 'ProjectileDespawned' }>
  ): void {
    const proj = this.projectilesByNetId.get(ev.netId);
    if (!proj) return;
    this.projectilesByNetId.delete(ev.netId);
    const idx = this.projectiles.indexOf(proj);
    if (idx >= 0) {
      this.projectiles.splice(idx, 1);
    }
  }

  /**
   * Spawns local visual combat effects from a server `AbilityFired` binary event.
   */
  public spawnFromAbilityFired(
    ev: Extract<BinaryCombatEvent, { type: 'AbilityFired' }>,
    players: readonly InterpolatedPlayer[],
    enemies: readonly InterpolatedEnemy[],
    ownerAreaMult = 1
  ): void {
    const ownerSlotId = ev.playerId;
    const owner = players.find((p) => p.id === ownerSlotId);
    const originX = owner ? owner.x : ev.x;
    const originY = owner ? owner.y : ev.y;

    const branch = isEvolutionBranchId(ev.abilityId)
      ? getEvolutionBranchDef(ev.abilityId)
      : undefined;
    const baseSynId = parseSynergyIdFromSource(ev.abilityId);
    const syn = ev.isSynergy && baseSynId ? SYNERGIES[baseSynId] : undefined;
    const ab = !ev.isSynergy ? ABILITIES[ev.abilityId as AbilityId] : undefined;

    const spec = branch?.evolvedSpec ?? syn?.evolvedSpec;
    const behavior = spec ? spec.behavior : ab?.behavior ?? 'projectile';
    const color = branch?.color ?? syn?.color ?? ab?.color ?? PALETTE.lavender;
    const spriteId = branch?.projectileSprite ?? syn?.projectileSprite ?? ab?.projectileSprite;
    const stats = spec ? spec.stats : ab?.baseStats;

    // Authoritative cast aim angle computed by the server's AbilityRunner
    const aimAngle = ev.aimAngle;

    switch (behavior) {
      case 'projectile':
      case 'homing':
      case 'boomerang':
      case 'ricochet': {
        // Authoritative projectiles arrive via `ProjectileSpawned` / `ProjectileMoved` / `ProjectileDespawned`
        // so visual trajectories and impacts match server damage 1:1.
        break;
      }

      case 'passive': {
        break;
      }

      case 'beam': {
        if (baseSynId === 'kaleidoscope_sugar_beam') {
          const isBossFork = branch?.branch === 'B';
          const beamLength = 900;
          const width = Math.max(16, Math.min(34, (stats?.area ?? 28) * 0.8));
          const pastelPalette = [
            PALETTE.rose,
            PALETTE.babyBlue,
            PALETTE.butter,
            PALETTE.mint,
            PALETTE.lavender,
          ];
          this.beams.push({
            sourceId: ev.abilityId,
            ownerSlotId,
            x: originX,
            y: originY,
            angle: aimAngle,
            sweepSpeed: 0,
            length: beamLength,
            width: width * 1.15,
            color: isBossFork ? PALETTE.peachDark : PALETTE.rose,
            coreColor: PALETTE.white,
            age: 0,
            maxLife: 0.56,
          });
          const flankOffsets = isBossFork ? [0.15] : [0.24, 0.52];
          for (let k = 0; k < flankOffsets.length; k++) {
            const offset = flankOffsets[k];
            const sweepMag = isBossFork ? -0.14 : 0.36 + k * 0.18;
            for (const dir of [-1, 1] as const) {
              const colorIdx = (k * 2 + (dir > 0 ? 1 : 2)) % pastelPalette.length;
              this.beams.push({
                sourceId: ev.abilityId,
                ownerSlotId,
                x: originX,
                y: originY,
                angle: aimAngle + dir * offset,
                sweepSpeed: dir * sweepMag,
                length: beamLength * 0.92,
                width: width * 0.8,
                color: pastelPalette[colorIdx],
                coreColor: PALETTE.white,
                age: 0,
                maxLife: 0.56,
              });
            }
          }
          break;
        }
        const isSpear = ev.abilityId === 'spear_thrust';
        const isPalm = ev.abilityId === 'matcha_palm';
        const beamCount = isSpear || isPalm ? Math.min(2, stats?.count ?? 1) : Math.min(3, stats?.count ?? 1);
        const width = Math.max(12, Math.min(34, (stats?.area ?? 20) * 0.7));
        const length = isSpear
          ? 165
          : isPalm
          ? 240
          : baseSynId === 'starlight_railgun'
          ? 930
          : baseSynId === 'tempest_lance'
          ? 920
          : ev.abilityId === 'piercing_rail_bow'
          ? 910
          : 860;
        const spreadStep =
          ev.abilityId === 'piercing_rail_bow'
            ? 0.09
            : baseSynId === 'starlight_railgun'
            ? 0.13
            : 0.24;
        for (let i = 0; i < beamCount; i++) {
          const offset =
            beamCount === 1
              ? 0
              : beamCount === 2 && (ev.abilityId === 'plasma_beam' || ev.abilityId === 'caramel_beam')
              ? i === 0
                ? -0.18
                : 0.18
              : (i - (beamCount - 1) / 2) * spreadStep;
          this.beams.push({
            sourceId: ev.abilityId,
            ownerSlotId,
            x: originX,
            y: originY,
            angle: aimAngle + offset,
            length,
            width,
            color,
            coreColor: PALETTE.white,
            spriteId: isSpear ? 'spear' : undefined,
            age: 0,
            maxLife: 0.3,
          });
        }
        break;
      }

      case 'nova': {
        this.novas.push({
          sourceId: ev.abilityId,
          ownerSlotId,
          x: originX,
          y: originY,
          maxRadius: Math.min(220, Math.max(90, stats?.area ?? 125)),
          color,
          ringColor: PALETTE.cream,
          age: 0,
          maxLife: 0.38,
          followOwner: true,
        });
        // Note: `absolute_zero` ice shards are replicated via `ProjectileSpawned`
        break;
      }

      case 'melee_arc': {
        const isKnuckle = ev.abilityId === 'whipped_knuckles' || baseSynId === 'mochi_haymaker';
        const isUppercut =
          ev.abilityId === 'caramel_uppercut' ||
          (baseSynId === 'mochi_haymaker' && branch?.branch === 'B');
        this.meleeArcs.push({
          ownerSlotId,
          sourceId: ev.abilityId,
          visualKind: isUppercut
            ? 'uppercut'
            : isKnuckle
            ? 'knuckle'
            : ev.abilityId === 'shield_bash'
            ? 'shield'
            : 'greatsword',
          angle: aimAngle,
          arcSpread: ev.abilityId === 'shield_bash' ? 2.25 : 2.55,
          radius: isUppercut
            ? (stats?.area ?? 64) * 1.08
            : isKnuckle
            ? (stats?.area ?? 58) * 1.12
            : Math.max(72, Math.min(130, stats?.area ?? 86)),
          color,
          age: 0,
          maxLife: 0.24,
        });
        break;
      }

      case 'orbit': {
        const existing = this.orbits.find(
          (o) => o.ownerSlotId === ownerSlotId && o.sourceId === ev.abilityId
        );
        if (existing) {
          existing.age = 0;
          existing.maxLife = Math.max(2.0, Math.min(4.2, stats?.duration ?? 3.0));
        } else {
          const visualKind: VisualOrbit['visualKind'] =
            ev.abilityId === 'chain_flail'
              ? 'flail'
              : ev.abilityId === 'jam_knuckle_aura' || baseSynId === 'glazed_cyclone'
              ? 'fist'
              : ev.abilityId === 'orbiting_blades'
              ? 'blade'
              : baseSynId === 'whirlwind_tempest'
              ? 'greatsword'
              : baseSynId === 'eclipse_singularity'
              ? 'singularity'
              : ev.abilityId === 'protective_ward' || baseSynId === 'shortcake_bastion'
              ? 'ward'
              : 'orb';
          this.orbits.push({
            ownerSlotId,
            sourceId: ev.abilityId,
            visualKind,
            spriteId,
            color,
            count: Math.min(6, Math.max(2, stats?.count ?? 2)),
            orbitRadius: Math.max(62, Math.min(115, stats?.area ?? 78)),
            itemRadius: ev.isSynergy ? 17 : 13,
            angularSpeed: visualKind === 'flail' ? 4.2 : 3.4,
            baseAngle: aimAngle,
            age: 0,
            maxLife: Math.max(2.0, Math.min(4.2, stats?.duration ?? 3.0)),
          });
        }
        break;
      }

      case 'strike':
      case 'rain': {
        const count = Math.min(3, Math.max(1, stats?.count ?? 1));
        const visualKind: VisualStrike['visualKind'] =
          ev.abilityId === 'earth_spike'
            ? 'earth_spike'
            : ev.abilityId === 'ground_slam'
            ? 'ground_slam'
            : ev.abilityId === 'holy_hammer'
            ? 'holy_hammer'
            : ev.abilityId === 'divine_judgment'
            ? 'divine_hammer'
            : ev.abilityId === 'rain_of_arrows'
            ? 'arrow_rain'
            : ev.abilityId === 'cataclysm'
            ? 'cataclysm_meteor'
            : 'meteor';

        const nearby = this.findNearestEnemies(originX, originY, enemies, count, 340);
        for (let i = 0; i < count; i++) {
          const target = nearby[i];
          const tx = target
            ? target.x
            : originX + Math.cos(aimAngle + (i - 0.5) * 0.5) * (95 + i * 35);
          const ty = target
            ? target.y
            : originY + Math.sin(aimAngle + (i - 0.5) * 0.5) * (95 + i * 35);
          const isMeteorKind = visualKind === 'meteor' || visualKind === 'cataclysm_meteor';
          const areaScale = isMeteorKind ? Math.max(0.5, bigAoeAreaMult(ownerAreaMult)) : 1;
          this.strikes.push({
            sourceId: ev.abilityId,
            ownerSlotId,
            visualKind,
            spriteId:
              visualKind === 'holy_hammer' || visualKind === 'divine_hammer'
                ? 'hammer'
                : visualKind === 'arrow_rain'
                ? 'arrow'
                : spriteId,
            x: tx,
            y: ty,
            radius: Math.max(30, Math.min(82, stats?.area ?? 44)) * areaScale,
            color,
            delay: visualKind === 'earth_spike' ? 0.18 : 0.34,
            lingerTime: 0.34,
            elapsed: 0,
            areaScale,
          });
        }
        break;
      }

      case 'chain': {
        const targets = this.findNearestEnemies(originX, originY, enemies, 4, 340);
        const points: Array<{ x: number; y: number }> = [{ x: originX, y: originY }];
        if (targets.length > 0) {
          for (const t of targets) {
            points.push({ x: t.x, y: t.y });
          }
        } else {
          points.push({
            x: originX + Math.cos(aimAngle) * 165,
            y: originY + Math.sin(aimAngle) * 165,
          });
        }
        this.chains.push({
          sourceId: ev.abilityId,
          ownerSlotId,
          points,
          color,
          lineWidth: ev.isSynergy ? 4.5 : 3.2,
          age: 0,
          maxLife: 0.24,
        });
        break;
      }

      case 'turret': {
        // Keep at most 2 visual turrets per player
        const sameOwner = this.turrets.filter((t) => t.ownerSlotId === ownerSlotId);
        if (sameOwner.length >= 2) {
          const idx = this.turrets.indexOf(sameOwner[0]);
          if (idx >= 0) this.turrets.splice(idx, 1);
        }
        this.turrets.push({
          ownerSlotId,
          x: originX + Math.cos(aimAngle) * 24,
          y: originY + Math.sin(aimAngle) * 24,
          angle: aimAngle,
          isArtillery: ev.abilityId === 'artillery_barrage',
          fireTimer: 0.2,
          age: 0,
          maxLife: Math.min(7, stats?.duration ?? 6),
        });
        break;
      }

      case 'dash': {
        const len = Math.max(120, stats?.area ? stats.area * 3.5 : 170);
        this.trails.push({
          ownerSlotId,
          x1: originX,
          y1: originY,
          x2: originX + Math.cos(aimAngle) * len,
          y2: originY + Math.sin(aimAngle) * len,
          radius: 16,
          color,
          heroId: owner?.classId,
          facingLeft: Math.cos(aimAngle) < 0,
          age: 0,
          maxLife: 0.36,
        });
        break;
      }

      case 'zone': {
        const isVortex =
          ev.abilityId === 'gravity_potion' || ev.abilityId === 'caustic_singularity';
        const isSelfCentered =
          ev.abilityId === 'healing_mist' || ev.abilityId === 'sanctuary_choir';
        const nearby = isSelfCentered
          ? []
          : this.findNearestEnemies(originX, originY, enemies, 1, 340);
        const zx = isSelfCentered
          ? originX
          : nearby[0]?.x ?? originX + Math.cos(aimAngle) * 125;
        const zy = isSelfCentered
          ? originY
          : nearby[0]?.y ?? originY + Math.sin(aimAngle) * 125;
        this.zones.push({
          ownerSlotId,
          sourceId: ev.abilityId,
          x: zx,
          y: zy,
          radius: Math.max(56, Math.min(160, stats?.area ?? 84)),
          color,
          ringColor:
            ev.abilityId === 'sanctuary_choir'
              ? PALETTE.butter
              : ev.abilityId === 'caustic_singularity'
              ? PALETTE.lavender
              : PALETTE.cream,
          isVortex,
          age: 0,
          maxLife: Math.min(5.2, stats?.duration ?? 3.4),
        });
        break;
      }

      case 'totem': {
        const sameOwner = this.totems.filter((t) => t.ownerSlotId === ownerSlotId);
        if (sameOwner.length >= 2) {
          const idx = this.totems.indexOf(sameOwner[0]);
          if (idx >= 0) this.totems.splice(idx, 1);
        }
        this.totems.push({
          ownerSlotId,
          sourceId: ev.abilityId,
          x: originX + Math.cos(aimAngle) * 32,
          y: originY + Math.sin(aimAngle) * 32,
          radius: Math.max(105, Math.min(185, stats?.area ?? 135)),
          isAegisLantern: ev.abilityId === 'aegis_lantern',
          age: 0,
          maxLife: Math.min(11, stats?.duration ?? 7.5),
        });
        break;
      }

      case 'prism_relay': {
        const px = originX + Math.cos(aimAngle) * 76;
        const py = originY + Math.sin(aimAngle) * 76;
        this.strikes.push({
          sourceId: ev.abilityId,
          ownerSlotId,
          visualKind: 'earth_spike',
          x: px,
          y: py,
          radius: 34,
          color,
          delay: 0.35,
          elapsed: 0,
          lingerTime: 0.4,
          areaScale: 1,
        });
        const nearest = this.findNearestEnemies(px, py, enemies, 1, 360)[0];
        if (nearest) {
          this.chains.push({
            sourceId: ev.abilityId,
            ownerSlotId,
            points: [
              { x: px, y: py },
              { x: nearest.x, y: nearest.y },
            ],
            color,
            age: 0,
            maxLife: 0.3,
            lineWidth: 3.4,
          });
        }
        break;
      }

      case 'detonation_mark': {
        const target = this.findNearestEnemies(originX, originY, enemies, 1, 440)[0];
        const mx = target ? target.x : originX + Math.cos(aimAngle) * 140;
        const my = target ? target.y : originY + Math.sin(aimAngle) * 140;
        this.strikes.push({
          sourceId: ev.abilityId,
          ownerSlotId,
          visualKind: 'meteor',
          x: mx,
          y: my,
          radius: Math.max(54, Math.min(115, stats?.area ?? 68)),
          color,
          delay: 1.15,
          elapsed: 0,
          lingerTime: 0.28,
          areaScale: 1,
        });
        break;
      }

      case 'tether_link': {
        const nearest = this.findNearestEnemies(originX, originY, enemies, 1, 420)[0];
        if (nearest) {
          this.chains.push({
            sourceId: ev.abilityId,
            ownerSlotId,
            points: [
              { x: originX, y: originY },
              { x: nearest.x, y: nearest.y },
            ],
            color,
            age: 0,
            maxLife: 0.55,
            lineWidth: 3.8,
          });
          this.novas.push({
            sourceId: ev.abilityId,
            ownerSlotId,
            x: nearest.x,
            y: nearest.y,
            maxRadius: 46,
            color,
            ringColor: PALETTE.cream,
            age: 0,
            maxLife: 0.35,
            followOwner: false,
          });
        }
        break;
      }

      case 'tripwire_trap': {
        const perp = aimAngle + Math.PI / 2;
        const cx = originX + Math.cos(aimAngle) * 86;
        const cy = originY + Math.sin(aimAngle) * 86;
        const halfSpan = Math.max(52, Math.min(90, stats?.area ?? 62));
        this.chains.push({
          sourceId: ev.abilityId,
          ownerSlotId,
          points: [
            { x: cx - Math.cos(perp) * halfSpan, y: cy - Math.sin(perp) * halfSpan },
            { x: cx + Math.cos(perp) * halfSpan, y: cy + Math.sin(perp) * halfSpan },
          ],
          color,
          age: 0,
          maxLife: 1.6,
          lineWidth: 4.2,
        });
        break;
      }

      case 'rolling_boulder': {
        const speed = Math.max(240, Math.min(420, stats?.speed ?? 310));
        this.projectiles.push({
          ownerSlotId,
          sourceId: ev.abilityId,
          color,
          x: originX,
          y: originY,
          vx: Math.cos(aimAngle) * speed,
          vy: Math.sin(aimAngle) * speed,
          radius: Math.max(18, Math.min(42, (stats?.area ?? 26) * 0.65)),
          scale: 2.3,
          rotation: aimAngle,
          spinSpeed: 8,
          age: 0,
          maxLife: 1.4,
        });
        break;
      }

      case 'rally_banner': {
        this.zones.push({
          ownerSlotId,
          sourceId: ev.abilityId,
          x: originX + Math.cos(aimAngle) * 28,
          y: originY + Math.sin(aimAngle) * 28,
          radius: Math.max(92, Math.min(175, (stats?.area ?? 70) * 1.6)),
          color,
          ringColor: PALETTE.butter,
          isVortex: false,
          age: 0,
          maxLife: 3.8,
        });
        break;
      }

      case 'counter_stance': {
        this.novas.push({
          sourceId: ev.abilityId,
          ownerSlotId,
          x: originX,
          y: originY,
          maxRadius: Math.max(46, Math.min(110, (stats?.area ?? 80) * 0.7)),
          color,
          ringColor: PALETTE.white,
          age: 0,
          maxLife: 0.42,
          followOwner: true,
        });
        break;
      }
    }
  }

  public update(
    dt: number,
    players: readonly InterpolatedPlayer[],
    enemies: readonly InterpolatedEnemy[]
  ): void {
    const playerBySlot = new Map<number, InterpolatedPlayer>();
    for (let i = 0; i < players.length; i++) {
      playerBySlot.set(players[i].id, players[i]);
    }

    // 1. Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      if (p.age >= p.maxLife) {
        if (p.netId !== undefined) {
          this.projectilesByNetId.delete(p.netId);
        }
        this.projectiles.splice(i, 1);
        continue;
      }
      if (p.netId === undefined && p.isBoomerang && p.age > p.maxLife * 0.45) {
        const owner = playerBySlot.get(p.ownerSlotId);
        if (owner) {
          const dx = owner.x - p.x;
          const dy = owner.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 6) {
            const spd = Math.hypot(p.vx, p.vy);
            p.vx = (dx / dist) * spd;
            p.vy = (dy / dist) * spd;
          }
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.spinSpeed !== 0) {
        p.rotation += p.spinSpeed * dt;
      }
    }

    // 2. Beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.age += dt;
      if (b.age >= b.maxLife) {
        this.beams.splice(i, 1);
        continue;
      }
      const owner = playerBySlot.get(b.ownerSlotId);
      if (owner) {
        b.x = owner.x;
        b.y = owner.y;
      }
      if (b.sweepSpeed) {
        b.angle += b.sweepSpeed * dt;
      }
    }

    // 3. Novas
    for (let i = this.novas.length - 1; i >= 0; i--) {
      const n = this.novas[i];
      n.age += dt;
      if (n.age >= n.maxLife) {
        this.novas.splice(i, 1);
        continue;
      }
      if (n.followOwner) {
        const owner = playerBySlot.get(n.ownerSlotId);
        if (owner) {
          n.x = owner.x;
          n.y = owner.y;
        }
      }
    }

    // 4. Melee arcs
    for (let i = this.meleeArcs.length - 1; i >= 0; i--) {
      this.meleeArcs[i].age += dt;
      if (this.meleeArcs[i].age >= this.meleeArcs[i].maxLife) {
        this.meleeArcs.splice(i, 1);
      }
    }

    // 5. Orbits
    for (let i = this.orbits.length - 1; i >= 0; i--) {
      const o = this.orbits[i];
      o.age += dt;
      if (o.age >= o.maxLife) {
        this.orbits.splice(i, 1);
        continue;
      }
      o.baseAngle += o.angularSpeed * dt;
    }

    // 6. Strikes
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i];
      s.elapsed += dt;
      if (s.elapsed >= s.delay + s.lingerTime) {
        this.strikes.splice(i, 1);
      }
    }

    // 7. Chains
    for (let i = this.chains.length - 1; i >= 0; i--) {
      this.chains[i].age += dt;
      if (this.chains[i].age >= this.chains[i].maxLife) {
        this.chains.splice(i, 1);
      }
    }

    // 8. Turrets (visual orientation only; authoritative turret shots arrive via ProjectileSpawned)
    for (let i = this.turrets.length - 1; i >= 0; i--) {
      const t = this.turrets[i];
      t.age += dt;
      if (t.age >= t.maxLife) {
        this.turrets.splice(i, 1);
        continue;
      }
      const target = this.findNearestEnemies(t.x, t.y, enemies, 1, 340)[0];
      if (target) {
        t.angle = Math.atan2(target.y - t.y, target.x - t.x);
      }
    }

    // 9. Trails
    for (let i = this.trails.length - 1; i >= 0; i--) {
      this.trails[i].age += dt;
      if (this.trails[i].age >= this.trails[i].maxLife) {
        this.trails.splice(i, 1);
      }
    }

    // 10. Alchemist Zones
    for (let i = this.zones.length - 1; i >= 0; i--) {
      this.zones[i].age += dt;
      if (this.zones[i].age >= this.zones[i].maxLife) {
        this.zones.splice(i, 1);
      }
    }

    // 11. Alchemist Totems
    for (let i = this.totems.length - 1; i >= 0; i--) {
      this.totems[i].age += dt;
      if (this.totems[i].age >= this.totems[i].maxLife) {
        this.totems.splice(i, 1);
      }
    }

    // 12. Co-op Boss Hazards (arena ring, meteor marks, twin macaron laser tether)
    const mintTwin = enemies.find((e) => e.type === 'twin_macaron_mint');
    const roseTwin = enemies.find((e) => e.type === 'twin_macaron_rose');
    for (let i = this.bossHazards.length - 1; i >= 0; i--) {
      const h = this.bossHazards[i];
      h.age += dt;
      if (h.age >= h.maxLife) {
        this.bossHazards.splice(i, 1);
        continue;
      }
      // Keep Twin Macarons' tether endpoints locked smoothly to interpolated twin positions!
      if (h.hazardKind === 'tether_beam' && mintTwin && roseTwin) {
        h.x = mintTwin.x;
        h.y = mintTwin.y;
        h.targetX = roseTwin.x;
        h.targetY = roseTwin.y;
      }
    }
  }

  // ==========================================================================
  // RENDERING (EXPLICIT Z-LAYERS + CONFIGURABLE TEAMMATE OPACITY)
  // ==========================================================================

  private getOpacityForOwner(ownerSlotId: number, selfSlotId: number): number {
    if (ownerSlotId === 0 || ownerSlotId === selfSlotId) return 1;
    return TEAMMATE_EFFECT_OPACITIES[this.teammateEffectsMode];
  }

  /**
   * Layer 2: Player ground zones / auras (Alchemist pools, totem aura rings,
   * player novas, ground trails, and player strike ground marks).
   */
  /** Read-only view of active client visual projectiles for Medium/High pixel trail emission. */
  public getActiveProjectiles(): readonly VisualProjectile[] {
    return this.projectiles;
  }

  public renderPlayerGroundZones(
    ctx: CanvasRenderingContext2D,
    selfSlotId: number,
    toScreen: WorldToScreenFn
  ): void {
    const vfx = getSprites().vfx;

    // 1. Alchemist Zones
    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i];
      const op = this.getOpacityForOwner(z.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      const pos = toScreen(z.x, z.y);
      if (this.hiFi(op) && drawHeroZone(ctx, getSprites(), { ...z, visualKind: z.isVortex ? 'gravity_vortex' : '', x: pos.x, y: pos.y, seed: Math.round(z.x) * 0.11 + Math.round(z.y) * 0.17 })) continue;
      const fadeIn = Math.min(1, z.age / 0.2);
      const fadeOut = Math.min(1, (z.maxLife - z.age) / 0.35);
      const alpha = Math.max(0, Math.min(fadeIn, fadeOut)) * op;
      const r = z.radius * (1 + Math.sin(z.age * 5 + i) * 0.04);

      drawTintedPixelRing(ctx, vfx.zoneFill, pos.x, pos.y, r, z.color, alpha * 0.26);
      if (z.isVortex) {
        drawTintedPixelRing(ctx, vfx.zoneVortex, pos.x, pos.y, r * 0.65, z.ringColor, alpha * 0.7, z.age * 3.8);
      }
      drawTintedPixelRing(ctx, vfx.zoneRingDashed, pos.x, pos.y, r, z.ringColor, alpha * 0.82, z.age * 0.35);
    }

    // 2. Alchemist Totem Support / Revive Ground Auras
    for (let i = 0; i < this.totems.length; i++) {
      const t = this.totems[i];
      const op = this.getOpacityForOwner(t.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      const pos = toScreen(t.x, t.y);
      if (this.hiFi(op) && drawHeroTotemAura(ctx, getSprites(), { ...t, x: pos.x, y: pos.y })) continue;
      const fillColor = t.isAegisLantern ? PALETTE.butter : PALETTE.mintLight;
      const ringColor = t.isAegisLantern ? PALETTE.butter : PALETTE.mint;

      drawTintedPixelRing(ctx, vfx.zoneFill, pos.x, pos.y, t.radius, fillColor, 0.14 * op);
      drawTintedPixelRing(ctx, vfx.zoneRingDashed, pos.x, pos.y, t.radius, ringColor, 0.75 * op, t.age * 0.4);
    }

    // 3. Player Expanding Novas (boss novas with ownerSlotId === 0 render on Layer 5)
    for (let i = 0; i < this.novas.length; i++) {
      const n = this.novas[i];
      if (n.ownerSlotId === 0) continue;
      const op = this.getOpacityForOwner(n.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      this.drawNova(ctx, n, op, toScreen);
    }

    // 4. Ground Trails
    for (let i = 0; i < this.trails.length; i++) {
      const tr = this.trails[i];
      const op = this.getOpacityForOwner(tr.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      const alpha = Math.max(0, 1 - tr.age / tr.maxLife);
      const s1 = toScreen(tr.x1, tr.y1);
      const s2 = toScreen(tr.x2, tr.y2);

      drawPixelSegment(ctx, vfx.trailSegment, s1.x, s1.y, s2.x, s2.y, tr.radius * 1.3, tr.color, alpha * 0.65 * op);
      drawPixelSegment(ctx, vfx.beamCore, s1.x, s1.y, s2.x, s2.y, Math.max(4, tr.radius * 0.55), PALETTE.white, alpha * 0.85 * op);
    }

    // 5. Strike Telegraphs & Craters
    for (let i = 0; i < this.strikes.length; i++) {
      const s = this.strikes[i];
      const op = this.getOpacityForOwner(s.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      const pos = toScreen(s.x, s.y);
      if (this.hiFi(op) && s.sourceId) {
        decorateHeroStrikeGround(ctx, getSprites(), { ...s, sourceId: s.sourceId, x: pos.x, y: pos.y });
      }

      if (s.elapsed < s.delay) {
        const progress = Math.min(1, s.elapsed / Math.max(0.01, s.delay));
        drawTintedPixelRing(ctx, vfx.zoneFill, pos.x, pos.y, Math.max(4, s.radius * progress), s.color, (0.24 + progress * 0.24) * op);
        drawTintedPixelRing(ctx, vfx.zoneRingDashed, pos.x, pos.y, s.radius, s.color, 0.8 * op);
      } else {
        const lingerAlpha = Math.max(
          0,
          1 - (s.elapsed - s.delay) / Math.max(0.01, s.lingerTime)
        );
        drawTintedPixelRing(ctx, vfx.zoneFill, pos.x, pos.y, s.radius, s.color, lingerAlpha * 0.42 * op);
        drawTintedPixelRing(ctx, vfx.zoneRingSolid, pos.x, pos.y, s.radius, PALETTE.outline, lingerAlpha * 0.85 * op);
      }
    }
  }

  /**
   * Layer 3: All player projectiles, beams, melee arcs, lightning chains, and falling strikes.
   * Enemy/boss projectiles (`proj.isEnemyOrb`) are excluded here and drawn on Layer 5.
   */
  public renderPlayerProjectilesAndBeams(
    ctx: CanvasRenderingContext2D,
    selfSlotId: number,
    players: readonly InterpolatedPlayer[],
    toScreen: WorldToScreenFn,
    sprites: SpriteAtlas
  ): void {
    const vfx = sprites.vfx;
    const playerBySlot = new Map<number, InterpolatedPlayer>();
    for (let i = 0; i < players.length; i++) {
      playerBySlot.set(players[i].id, players[i]);
    }

    // 1. Melee Arcs
    for (let i = 0; i < this.meleeArcs.length; i++) {
      const arc = this.meleeArcs[i];
      const op = this.getOpacityForOwner(arc.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      const owner = playerBySlot.get(arc.ownerSlotId);
      if (!owner) continue;
      const pScreen = toScreen(owner.x, owner.y);
      const progress = Math.min(1, arc.age / arc.maxLife);
      const alpha = Math.max(0, 1 - progress * 0.85) * op;
      const isBrawler = arc.visualKind === 'knuckle' || arc.visualKind === 'uppercut';
      const brawlerMetrics = isBrawler ? getBrawlerPunchMetrics(arc.radius) : null;
      const fwd = brawlerMetrics ? brawlerMetrics.forwardOffset : 0;
      const drawX = pScreen.x + Math.cos(arc.angle) * fwd;
      const drawY = pScreen.y + Math.sin(arc.angle) * fwd;
      if (this.hiFi(op) && arc.sourceId && drawHeroMeleeArc(ctx, sprites, { ...arc, sourceId: arc.sourceId, x: drawX, y: drawY })) {
        continue;
      }
      const slashScale = brawlerMetrics
        ? brawlerMetrics.slashScale
        : Math.min(3.4, Math.max(1.8, (arc.radius * 1.05) / 16));

      ctx.save();
      ctx.globalAlpha = alpha * 0.65;
      drawRotatedPixelSprite(
        ctx,
        getTintedSprite(vfx.slashArc, arc.color),
        drawX,
        drawY,
        arc.angle,
        slashScale
      );
      ctx.globalAlpha = alpha;
      drawRotatedPixelSprite(
        ctx,
        vfx.slashArc,
        drawX,
        drawY,
        arc.angle,
        slashScale * 0.92
      );
      ctx.restore();
    }

    // 2. Beams
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      const op = this.getOpacityForOwner(b.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      const alpha = Math.max(0, 1 - (b.age / b.maxLife) * 0.75) * op;
      const s1 = toScreen(b.x, b.y);
      const s2 = toScreen(
        b.x + Math.cos(b.angle) * b.length,
        b.y + Math.sin(b.angle) * b.length
      );
      if (
        this.hiFi(op) &&
        b.sourceId &&
        drawHeroBeam(ctx, sprites, b.sourceId, s1.x, s1.y, s2.x, s2.y, b.width, b.color, b.age, b.maxLife)
      ) {
        continue;
      }
      const pulseW = Math.max(6, Math.min(36, b.width * (0.82 + 0.22 * Math.sin(b.age * 40))));

      drawPixelSegment(ctx, vfx.beamBody, s1.x, s1.y, s2.x, s2.y, pulseW + 4, PALETTE.outline, alpha * 0.65);
      drawPixelSegment(ctx, vfx.beamBody, s1.x, s1.y, s2.x, s2.y, pulseW, b.color, alpha * 0.88);
      drawPixelSegment(ctx, vfx.beamCore, s1.x, s1.y, s2.x, s2.y, Math.max(4, pulseW * 0.58), b.coreColor, alpha);

      if (b.spriteId) {
        const tipFrac = Math.min(1, 0.4 + (b.age / b.maxLife) * 0.6);
        const tx = s1.x + (s2.x - s1.x) * tipFrac;
        const ty = s1.y + (s2.y - s1.y) * tipFrac;
        ctx.save();
        ctx.globalAlpha = alpha;
        drawRotatedPixelSprite(ctx, sprites.projectiles[b.spriteId], tx, ty, b.angle, 2.0);
        ctx.restore();
      }
    }

    // 3. Chain Lightning Arcs
    for (let i = 0; i < this.chains.length; i++) {
      const arc = this.chains[i];
      const op = this.getOpacityForOwner(arc.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      if (this.hiFi(op)) {
        const pts = arc.points.map((p) => toScreen(p.x, p.y));
        if (drawMageChain(ctx, sprites, arc.sourceId, pts, arc.color, arc.lineWidth, arc.age, arc.maxLife, performance.now() / 1000)) {
          continue;
        }
      }
      const alpha = Math.max(0, 1 - arc.age / arc.maxLife) * op;
      const thickness = Math.max(8, Math.min(16, arc.lineWidth * 2.6));

      for (let pIdx = 0; pIdx < arc.points.length - 1; pIdx++) {
        const a = toScreen(arc.points[pIdx].x, arc.points[pIdx].y);
        const b = toScreen(arc.points[pIdx + 1].x, arc.points[pIdx + 1].y);
        drawPixelSegment(ctx, vfx.lightningSegment, a.x, a.y, b.x, b.y, thickness + 2, arc.color, alpha * 0.9, 18);
        drawPixelSegment(ctx, vfx.lightningSegment, a.x, a.y, b.x, b.y, thickness * 0.65, PALETTE.white, alpha, 18);
      }
    }

    // 4. Falling Meteors / Hammers / Arrows / Erupting Spikes
    for (let i = 0; i < this.strikes.length; i++) {
      const s = this.strikes[i];
      const op = this.getOpacityForOwner(s.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      const pos = toScreen(s.x, s.y);
      if (this.hiFi(op) && s.sourceId && drawHeroStrike(ctx, sprites, { ...s, sourceId: s.sourceId, x: pos.x, y: pos.y })) {
        continue;
      }

      ctx.save();
      ctx.globalAlpha = op;
      if (s.elapsed < s.delay) {
        const progress = Math.min(1, s.elapsed / Math.max(0.01, s.delay));
        if (
          s.visualKind === 'meteor' ||
          s.visualKind === 'cataclysm_meteor' ||
          s.visualKind === 'holy_hammer' ||
          s.visualKind === 'divine_hammer'
        ) {
          const dropHeight = (1 - progress) * 220;
          const dropOffsetX =
            s.visualKind === 'meteor' || s.visualKind === 'cataclysm_meteor'
              ? (1 - progress) * 80
              : 0;
          const areaScale = Math.max(0.65, Math.min(1.5, s.areaScale));
          const scale =
            (s.visualKind === 'cataclysm_meteor' || s.visualKind === 'divine_hammer' ? 2.4 : 2.0) *
            areaScale;
          if (s.spriteId) {
            drawRotatedPixelSprite(
              ctx,
              sprites.projectiles[s.spriteId],
              pos.x + dropOffsetX,
              pos.y - dropHeight,
              s.visualKind.includes('hammer') ? 0 : Math.PI * 0.65,
              scale
            );
          }
        } else if (s.visualKind === 'arrow_rain') {
          const dropHeight = (1 - progress) * 165;
          for (let k = -1; k <= 1; k++) {
            drawRotatedPixelSprite(
              ctx,
              sprites.projectiles.arrow,
              pos.x + k * 14 + (1 - progress) * 24,
              pos.y - dropHeight + Math.abs(k) * 9,
              Math.PI * 0.55,
              1.5
            );
          }
        }
      } else if (s.visualKind === 'earth_spike' || s.visualKind === 'ground_slam') {
        const lingerRatio = Math.max(
          0,
          1 - (s.elapsed - s.delay) / Math.max(0.01, s.lingerTime)
        );
        const spikeScale = Math.min(2.5, Math.max(1.3, (s.radius * 0.55) / 14)) * Math.min(1, lingerRatio * 2);
        ctx.globalAlpha = lingerRatio * op;
        drawPixelSprite(
          ctx,
          getTintedSprite(vfx.earthSpike, s.color),
          pos.x,
          pos.y - spikeScale * 4,
          spikeScale
        );
      }
      ctx.restore();
    }

    // 5. Active Player Projectiles (Self 100%, Teammates Full/Dimmed/Off)
    for (let i = 0; i < this.projectiles.length; i++) {
      const proj = this.projectiles[i];
      if (proj.isEnemyOrb) continue;
      const op = this.getOpacityForOwner(proj.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      const pos = toScreen(proj.x, proj.y);
      const fade =
        proj.age > proj.maxLife * 0.8
          ? (proj.maxLife - proj.age) / (proj.maxLife * 0.2)
          : 1;
      const alpha = Math.max(0, Math.min(1, fade)) * op;
      if (this.hiFi(op) && fade >= 1 && drawHeroProjectile(ctx, sprites, { ...proj, x: pos.x, y: pos.y, seed: i })) {
        continue;
      }

      const isFirestorm =
        proj.sourceId === 'firestorm' ||
        proj.sourceId === 'firestorm_a' ||
        proj.sourceId === 'firestorm_b';
      if (isFirestorm) {
        drawTintedPixelRing(
          ctx,
          vfx.zoneFill,
          pos.x,
          pos.y,
          Math.min(60, proj.radius * 1.1),
          PALETTE.coral,
          0.32 * op
        );
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      if (isFirestorm) {
        const sway = Math.sin(proj.age * 18) * 0.18;
        drawRotatedPixelSprite(
          ctx,
          vfx.projFireTornado,
          pos.x,
          pos.y,
          sway,
          Math.min(4.2, Math.max(3.0, (proj.radius * 1.15) / 16))
        );
      } else if (proj.sourceId === 'wind_blade') {
        const sway = Math.sin(proj.age * 16) * 0.16;
        drawRotatedPixelSprite(
          ctx,
          vfx.projWindBlade,
          pos.x,
          pos.y,
          sway,
          Math.min(2.6, Math.max(1.6, (proj.radius * 0.9) / 16))
        );
      } else if (proj.spriteId) {
        drawRotatedPixelSprite(
          ctx,
          sprites.projectiles[proj.spriteId],
          pos.x,
          pos.y,
          proj.rotation,
          Math.min(2.4, proj.scale)
        );
      } else {
        drawPixelSprite(
          ctx,
          getTintedSprite(vfx.projOrbGeneric, proj.color),
          pos.x,
          pos.y,
          Math.min(2.2, Math.max(1.1, (proj.radius * 1.1) / 14))
        );
      }
      ctx.restore();
    }
  }

  /**
   * Layer 4: Companion turrets and Alchemist totem lantern bodies (16x16 sprites).
   */
  public renderCompanions(
    ctx: CanvasRenderingContext2D,
    selfSlotId: number,
    toScreen: WorldToScreenFn
  ): void {
    const vfx = getSprites().vfx;

    // 1. Turrets
    for (let i = 0; i < this.turrets.length; i++) {
      const t = this.turrets[i];
      const op = this.getOpacityForOwner(t.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      const pos = toScreen(t.x, t.y);
      if (
        this.hiFi(op) &&
        drawRangerTurret(ctx, getSprites(), {
          sourceId: t.isArtillery ? 'artillery_barrage' : 'gatling_turret',
          x: pos.x,
          y: pos.y,
          angle: t.angle,
          isArtillery: t.isArtillery,
          age: t.age,
          maxLife: t.maxLife,
        })
      ) {
        continue;
      }

      ctx.save();
      ctx.globalAlpha = op;
      drawPixelShadow(ctx, 'medium', pos.x, pos.y + 11, 2, 0.75);
      drawPixelSprite(ctx, t.isArtillery ? vfx.turretArtillery : vfx.turretBase, pos.x, pos.y, 2);
      drawRotatedPixelSprite(
        ctx,
        t.isArtillery ? vfx.turretBarrelDual : vfx.turretBarrel,
        pos.x,
        pos.y,
        t.angle,
        2
      );
      ctx.restore();
    }

    // 2. Alchemist Totem Lanterns
    for (let i = 0; i < this.totems.length; i++) {
      const t = this.totems[i];
      const op = this.getOpacityForOwner(t.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      const pos = toScreen(t.x, t.y);
      if (this.hiFi(op) && drawHeroTotemBody(ctx, getSprites(), { ...t, x: pos.x, y: pos.y })) continue;
      const bob = Math.round(Math.sin(t.age * 4.5 + i) * 1.5);

      ctx.save();
      ctx.globalAlpha = op;
      drawPixelShadow(ctx, 'medium', pos.x, pos.y + 12, 1.75, 0.7);
      drawPixelSprite(ctx, t.isAegisLantern ? vfx.totemAegis : vfx.totemMint, pos.x, pos.y - 2 + bob, 2);
      ctx.restore();
    }
  }

  /**
   * Layer 4: Player orbiting weapons (Gumball Orb, Orbiting Blades, Chain Flail,
   * Protective Ward, Eclipse Singularity, Whirlwind Tempest, Circling Fists) as 16x16 sprites.
   */
  public renderOrbitals(
    ctx: CanvasRenderingContext2D,
    selfSlotId: number,
    players: readonly InterpolatedPlayer[],
    toScreen: WorldToScreenFn,
    sprites: SpriteAtlas
  ): void {
    const vfx = sprites.vfx;
    const playerBySlot = new Map<number, InterpolatedPlayer>();
    for (let i = 0; i < players.length; i++) {
      playerBySlot.set(players[i].id, players[i]);
    }

    for (let i = 0; i < this.orbits.length; i++) {
      const orb = this.orbits[i];
      const op = this.getOpacityForOwner(orb.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      const owner = playerBySlot.get(orb.ownerSlotId);
      if (!owner) continue;
      const pScreen = toScreen(owner.x, owner.y);

      for (let k = 0; k < orb.count; k++) {
        const a = orb.baseAngle + (k * Math.PI * 2) / orb.count;
        const orbitR = this.hiFi(op) ? mageOrbitRadius(orb.sourceId, orb.orbitRadius, orb.age, k) : orb.orbitRadius;
        const ix = owner.x + Math.cos(a) * orbitR;
        const iy = owner.y + Math.sin(a) * orbitR;
        const pos = toScreen(ix, iy);
        if (this.hiFi(op) && drawHeroOrbitItem(ctx, sprites, orb.sourceId, pos.x, pos.y, orb.itemRadius, orb.age, k, a, pScreen.x, pScreen.y)) {
          continue;
        }

        ctx.save();
        ctx.globalAlpha = op;
        if (orb.visualKind === 'flail') {
          drawPixelSegment(ctx, vfx.chainLink, pScreen.x, pScreen.y, pos.x, pos.y, 10, undefined, 0.9 * op, 14);
          drawRotatedPixelSprite(
            ctx,
            vfx.orbitalFlail,
            pos.x,
            pos.y,
            a * 2,
            Math.min(2.1, Math.max(1.4, (orb.itemRadius * 1.2) / 16))
          );
        } else if (orb.visualKind === 'fist') {
          drawRotatedPixelSprite(
            ctx,
            vfx.orbitalFist,
            pos.x,
            pos.y,
            a + Math.PI / 2,
            Math.min(2.0, Math.max(1.4, (orb.itemRadius * 1.15) / 16))
          );
        } else if (orb.visualKind === 'blade' || orb.visualKind === 'greatsword') {
          const isGreat = orb.visualKind === 'greatsword';
          drawRotatedPixelSprite(
            ctx,
            isGreat ? vfx.orbitalGreatsword : vfx.orbitalBlade,
            pos.x,
            pos.y,
            a + Math.PI / 2,
            isGreat ? 2.0 : 1.6
          );
        } else if (orb.visualKind === 'ward') {
          drawTintedPixelRing(ctx, vfx.zoneFill, pos.x, pos.y, Math.min(26, orb.itemRadius * 1.1), PALETTE.butterLight, 0.32 * op);
          drawPixelSprite(
            ctx,
            vfx.orbitalWard,
            pos.x,
            pos.y,
            Math.min(2.0, Math.max(1.4, (orb.itemRadius * 1.2) / 16))
          );
        } else if (orb.visualKind === 'singularity') {
          drawTintedPixelRing(ctx, vfx.zoneFill, pos.x, pos.y, Math.min(26, orb.itemRadius * 1.1), PALETTE.lavender, 0.35 * op);
          drawRotatedPixelSprite(ctx, vfx.orbitalSingularity, pos.x, pos.y, a * 2, 2.0);
        } else if (orb.spriteId) {
          drawRotatedPixelSprite(
            ctx,
            sprites.projectiles[orb.spriteId],
            pos.x,
            pos.y,
            a * 2,
            1.9
          );
        } else {
          drawPixelSprite(
            ctx,
            getTintedSprite(vfx.projOrbGeneric, orb.color),
            pos.x,
            pos.y,
            Math.min(2.0, Math.max(1.3, (orb.itemRadius * 1.15) / 16))
          );
        }
        ctx.restore();
      }
    }
  }

  /**
   * Layer 5: Boss warning hazards (shrinking arena ring, meteor circles, laser tether),
   * boss novas, and ALL enemy/boss projectiles — always rendered at 100% opacity strictly
   * above all player projectiles, beams, and particles.
   */
  public renderBossHazards(
    ctx: CanvasRenderingContext2D,
    toScreen: WorldToScreenFn
  ): void {
    const vfx = getSprites().vfx;

    // 1. Co-op Boss Hazards (always 100% opacity)
    for (let i = 0; i < this.bossHazards.length; i++) {
      const h = this.bossHazards[i];
      const prog = Math.min(1, h.age / Math.max(0.01, h.maxLife));
      if (h.hazardKind === 'arena_ring') {
        const s = toScreen(h.x, h.y);
        const r = Math.max(10, h.radius);
        if (h.active) {
          drawArenaOutsideShade(ctx, s.x, s.y, r, PALETTE.coral, 0.2);
          drawTintedPixelRing(ctx, vfx.novaRing, s.x, s.y, r + 26, PALETTE.coral, 0.24);
          drawTintedPixelRing(ctx, vfx.novaRing, s.x, s.y, r + 4, PALETTE.outline, 0.9);
          drawTintedPixelRing(ctx, vfx.zoneRingSolid, s.x, s.y, r, PALETTE.peach, 0.92);
        } else {
          drawArenaOutsideShade(ctx, s.x, s.y, r, PALETTE.coral, prog * 0.12);
          drawTintedPixelRing(ctx, vfx.novaRing, s.x, s.y, r + 16, PALETTE.peach, 0.16 + prog * 0.16);
          drawTintedPixelRing(ctx, vfx.zoneRingDashed, s.x, s.y, r, PALETTE.outline, 0.88);
        }
      } else if (h.hazardKind === 'meteor_mark') {
        const s = toScreen(h.x, h.y);
        drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, h.radius, PALETTE.coral, 0.2 + prog * 0.22);
        drawTintedPixelRing(ctx, vfx.zoneFill, s.x, s.y, Math.max(4, h.radius * prog), PALETTE.peach, 0.32 + prog * 0.28);
        drawTintedPixelRing(ctx, vfx.zoneRingDashed, s.x, s.y, h.radius, PALETTE.outline, 0.88);
      } else if (h.hazardKind === 'tether_beam') {
        const s1 = toScreen(h.x, h.y);
        const s2 = toScreen(h.targetX, h.targetY);
        if (!h.active) {
          drawPixelSegment(ctx, vfx.beamBody, s1.x, s1.y, s2.x, s2.y, h.radius * 2, PALETTE.rose, 0.28 + prog * 0.24);
          drawPixelSegment(ctx, vfx.telegraphLane, s1.x, s1.y, s2.x, s2.y, h.radius * 2, PALETTE.outline, 0.85, 22);
        } else {
          const fade = prog > 0.88 ? (1 - prog) / 0.12 : 1;
          drawPixelSegment(ctx, vfx.tetherSegment, s1.x, s1.y, s2.x, s2.y, (h.radius + 3) * 2, undefined, 0.94 * fade, 24);
          drawPixelSegment(ctx, vfx.beamCore, s1.x, s1.y, s2.x, s2.y, Math.max(4, h.radius * 0.7), PALETTE.white, fade);
        }
      }
    }

    // 2. Boss Novas (ownerSlotId === 0, e.g., Aegis Bastion Nova)
    for (let i = 0; i < this.novas.length; i++) {
      const n = this.novas[i];
      if (n.ownerSlotId !== 0) continue;
      this.drawNova(ctx, n, 1, toScreen);
    }
  }

  /**
   * Layer 5: ALL enemy and boss projectiles — always 100% opacity and strictly above player effects.
   */
  public renderEnemyProjectiles(
    ctx: CanvasRenderingContext2D,
    toScreen: WorldToScreenFn,
    sprites: SpriteAtlas
  ): void {
    const vfx = sprites.vfx;
    for (let i = 0; i < this.projectiles.length; i++) {
      const proj = this.projectiles[i];
      if (!proj.isEnemyOrb) continue;
      const pos = toScreen(proj.x, proj.y);
      const fade =
        proj.age > proj.maxLife * 0.8
          ? (proj.maxLife - proj.age) / (proj.maxLife * 0.2)
          : 1;
      const alpha = Math.max(0, Math.min(1, fade));

      drawTintedPixelRing(ctx, vfx.zoneFill, pos.x, pos.y, proj.radius + 4, proj.color, 0.42 * alpha);

      ctx.save();
      ctx.globalAlpha = alpha;
      drawPixelSprite(
        ctx,
        sprites.projectiles.enemy_orb,
        pos.x,
        pos.y,
        proj.scale,
        false,
        false
      );
      ctx.restore();
    }
  }

  /**
   * Layer 6: Companion turret lifetime bars.
   */
  public renderCompanionBars(
    ctx: CanvasRenderingContext2D,
    selfSlotId: number,
    toScreen: WorldToScreenFn
  ): void {
    for (let i = 0; i < this.turrets.length; i++) {
      const t = this.turrets[i];
      const op = this.getOpacityForOwner(t.ownerSlotId, selfSlotId);
      if (op <= 0) continue;
      const pos = toScreen(t.x, t.y);
      const lifeRatio = Math.max(0, 1 - t.age / t.maxLife);
      const bw = 24;
      const bx = Math.round(pos.x - bw / 2);
      const by = Math.round(pos.y + 15);
      ctx.save();
      ctx.globalAlpha = op;
      ctx.fillStyle = PALETTE.outline;
      ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
      ctx.fillStyle = PALETTE.creamDark;
      ctx.fillRect(bx, by, bw, 3);
      ctx.fillStyle = t.isArtillery ? PALETTE.mint : PALETTE.butter;
      ctx.fillRect(bx, by, Math.round(bw * lifeRatio), 3);
      ctx.restore();
    }
  }

  private drawNova(
    ctx: CanvasRenderingContext2D,
    n: VisualNova,
    op: number,
    toScreen: WorldToScreenFn
  ): void {
    const pos = toScreen(n.x, n.y);
    const vfx = getSprites().vfx;
    const prog = Math.min(1, n.age / n.maxLife);
    const radius = n.maxRadius * (0.2 + 0.8 * (1 - (1 - prog) * (1 - prog)));
    const alpha = Math.max(0, 1 - prog) * op;

    drawTintedPixelRing(ctx, vfx.zoneFill, pos.x, pos.y, radius, n.color, alpha * 0.34);
    drawTintedPixelRing(ctx, vfx.novaRing, pos.x, pos.y, radius + 2, PALETTE.outline, alpha * 0.72);
    drawTintedPixelRing(ctx, vfx.novaRing, pos.x, pos.y, radius, n.ringColor, alpha * 0.9);
    if (this.hiFi(op) && n.sourceId) {
      decorateHeroNova(ctx, getSprites(), n.sourceId, pos.x, pos.y, radius, n.age, n.maxLife);
    }
  }

  private pushProjectile(p: VisualProjectile): void {
    if (this.projectiles.length >= MAX_LOCAL_PROJECTILES) {
      // Never evict enemy/boss projectiles if any player projectile can be evicted instead
      const evictIdx = this.projectiles.findIndex((existing) => !existing.isEnemyOrb);
      const idx = evictIdx >= 0 ? evictIdx : 0;
      const [evicted] = this.projectiles.splice(idx, 1);
      if (evicted?.netId !== undefined) {
        this.projectilesByNetId.delete(evicted.netId);
      }
    }
    this.projectiles.push(p);
  }

  private findNearestEnemies(
    x: number,
    y: number,
    enemies: readonly InterpolatedEnemy[],
    limit: number,
    maxDist: number
  ): InterpolatedEnemy[] {
    const maxDistSq = maxDist * maxDist;
    const scored: Array<{ enemy: InterpolatedEnemy; dSq: number }> = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const dx = e.x - x;
      const dy = e.y - y;
      const dSq = dx * dx + dy * dy;
      if (dSq <= maxDistSq) {
        scored.push({ enemy: e, dSq });
      }
    }
    scored.sort((a, b) => a.dSq - b.dSq);
    return scored.slice(0, limit).map((s) => s.enemy);
  }
}
