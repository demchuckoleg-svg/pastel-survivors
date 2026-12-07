/**
 * The headless balance bot shared by `sim-balance.ts` and `sim-suite.ts`: fusion-pair-aware
 * upgrade picks and a simple kite + gem-collect movement. Keep its behaviour stable: changing it
 * shifts every harness baseline.
 */
import { MAX_ACTIVE_ABILITY_SLOTS, MAX_FUSION_SLOTS } from '../shared/data/classes';
import { SYNERGIES } from '../shared/data/synergies';
import type { HeroId } from '../shared/data/types';
import type { SimEvent } from '../shared/sim/events';
import { SeededRng } from '../shared/sim/rng';
import type { GameSimulation } from '../shared/sim/simulation';
import type { LevelUpChoice, PlayerInput } from '../shared/sim/types';

const PARTNER = new Map<string, string>();
for (const syn of Object.values(SYNERGIES)) {
  PARTNER.set(syn.requires[0], syn.requires[1]);
  PARTNER.set(syn.requires[1], syn.requires[0]);
}

export interface SimBot {
  /**
   * Picks any pending upgrade, then writes this tick's movement into `input`. Returns the events
   * the pick emitted (`UpgradePicked`...), which `sim.step` won't return again.
   */
  act(dt: number): SimEvent[];
  readonly input: PlayerInput;
}

export interface SimBotOptions {
  /**
   * Keep a weak pull toward the nearest gem even when it is out of reach. Without it the bot can
   * flee in a straight line from a capped horde forever, leaving every gem behind (a stall no
   * human would hit). Off by default so `sim:balance` baselines stay byte-for-byte stable.
   */
  returnToGems?: boolean;
  /**
   * Stay within fighting range of a live boss (as a player would) instead of kiting away from
   * it forever. Without it a fast hero can outrun a slow boss for minutes, standing outside
   * Countess Tiramisu's arena ring and taking its ticks while its own short-range AoE never
   * reaches the boss. Off by default so `sim:balance` baselines stay byte-for-byte stable.
   */
  engageBoss?: boolean;
  /**
   * Abilities a human would rush (e.g. Mage's Mirage Macaron decoys): taken and levelled ahead of
   * anything but fusions and artifacts.
   */
  preferAbilities?: readonly string[];
  /** Steer picks toward this fusion's two abilities so a specific fusion can be measured. */
  focusFusion?: string;
  /** Which fork to take on a fusion card (default `A`, the historical bot behaviour). */
  branch?: 'A' | 'B';
  /**
   * Human-like movement & pickup AI: dodges enemy/boss projectiles, respects Countess's arena ring
   * and ground telegraphs/meteors, orbits bosses at a hero-appropriate range, threads gaps using
   * directional clearance, prioritizes chests/magnets/needed hearts (and avoids wasting hearts at
   * full HP), and spends rerolls on weak unpaired rolls. Off by default so baselines stay stable.
   */
  smart?: boolean;
  /**
   * Human-like skill preset for `smart` mode (reaction delay, perception lag, heading noise,
   * projectile threat cap, viewport vision, and fusion branch choice). Ignored unless `smart` is
   * true; when undefined, `smart` mode is byte-for-byte identical to the uncapped smart bot.
   */
  skill?: SimBotSkill;
}

export type SimBotSkill = 'casual' | 'mid' | 'skilled';

export interface SmartSkillPreset {
  /** Re-evaluate movement direction only every N seconds (holds previous heading in between). */
  decisionHoldSec: number;
  /** Ignore enemy projectiles, wave hazards, and boss telegraphs/meteors younger than this (s). */
  perceptionLagSec: number;
  /** Uniform angular noise ±deg added to the chosen movement heading. */
  headingNoiseDeg: number;
  /** Maximum number of nearest enemy/boss projectiles considered per decision. */
  projectileThreatCap: number;
  /** Half-width (px) of the player's viewport vision box (entities outside are ignored). */
  viewportHalfW: number;
  /** Half-height (px) of the player's viewport vision box (entities outside are ignored). */
  viewportHalfH: number;
  /** On fusion slots 2 & 3, prefer Branch B (BOSS/TEAM) unless `opts.branch` is forced. */
  branchBOnLaterFusions: boolean;
}

export const SMART_SKILL_PRESETS: Record<SimBotSkill, SmartSkillPreset> = {
  casual: {
    decisionHoldSec: 0.25,
    perceptionLagSec: 0.30,
    headingNoiseDeg: 25,
    projectileThreatCap: 4,
    viewportHalfW: 640,
    viewportHalfH: 360,
    branchBOnLaterFusions: false,
  },
  mid: {
    decisionHoldSec: 0.18,
    perceptionLagSec: 0.20,
    headingNoiseDeg: 15,
    projectileThreatCap: 6,
    viewportHalfW: 640,
    viewportHalfH: 360,
    branchBOnLaterFusions: false,
  },
  skilled: {
    decisionHoldSec: 0.12,
    perceptionLagSec: 0.12,
    headingNoiseDeg: 8,
    projectileThreatCap: 10,
    viewportHalfW: 640,
    viewportHalfH: 360,
    branchBOnLaterFusions: true,
  },
};

function hashSeed(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Every fusion branch id for a hero (`<synergy>_a` / `<synergy>_b`), for `--fusions all`. */
/** With `engageBoss`, the bot walks back toward a boss farther than this (px). */
const ENGAGE_BOSS_RANGE = 300;

/** Preferred boss orbit distance (px) per hero in `smart` mode. */
const SMART_BOSS_RANGE: Record<HeroId, number> = {
  ranger: 420,
  mage: 180,
  alchemist: 270,
  knight: 150,
  mochi_brawler: 135,
};

/**
 * `smart` mode: when no boss is up, step toward the nearest enemy if it is farther than this (px),
 * so heroes with short-range starters (Mage's Wind Blade, Alchemist's Healing Mist) keep killing.
 * 0 = never pull (Ranger's guns reach ~900 px).
 */
const SMART_ENGAGE_RANGE: Record<HeroId, number> = {
  ranger: 0,
  mage: 170,
  alchemist: 180,
  knight: 110,
  mochi_brawler: 110,
};

/** `smart` mode: outer radius (px) of the soft enemy-clearance penalty. */
const SMART_CLEARANCE_OUTER: Record<HeroId, number> = {
  ranger: 150,
  mage: 115,
  alchemist: 120,
  knight: 92,
  mochi_brawler: 92,
};

const IS_MELEE_HERO: Record<HeroId, boolean> = {
  ranger: false,
  mage: false,
  alchemist: false,
  knight: true,
  mochi_brawler: true,
};

const SMART_DIRS: readonly [number, number][] = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI * 2) / 12;
  return [Math.cos(a), Math.sin(a)] as const;
});

function distToSegmentSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  if (len2 < 1e-6) return (px - ax) ** 2 + (py - ay) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / len2));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return (px - cx) ** 2 + (py - cy) ** 2;
}

export function fusionBranchIds(heroId: string): string[] {
  return Object.values(SYNERGIES)
    .filter((s) => s.classId === heroId)
    .flatMap((s) => [`${s.id}_a`, `${s.id}_b`]);
}

export function createSimBot(sim: GameSimulation, playerId: string, opts: SimBotOptions = {}): SimBot {
  const p = sim.getPlayer(playerId)!;
  const owns = (id: string): boolean => p.activeSlots.some((s) => s.id === id);

  const preset = opts.smart && opts.skill ? SMART_SKILL_PRESETS[opts.skill] : null;
  const noiseRng = preset ? new SeededRng(hashSeed(`${playerId}:${p.heroId}:${opts.skill}`)) : null;

  const wantBranchB = (): boolean =>
    opts.branch !== undefined
      ? opts.branch === 'B'
      : Boolean(preset?.branchBOnLaterFusions && p.fusionSlots.length >= 1);
  const focus = opts.focusFusion ? SYNERGIES[opts.focusFusion as keyof typeof SYNERGIES] : undefined;
  if (opts.focusFusion && !focus) throw new Error(`unknown fusion ${opts.focusFusion}`);
  const focusIds = new Set<string>(focus ? focus.requires : []);
  const preferIds = new Set<string>(opts.preferAbilities ?? []);
  const focusOwned = (): boolean => !!focus && p.ownedSynergies.has(focus.id);

  const score = (c: LevelUpChoice): number => {
    const preferB = wantBranchB();
    if (focus && !focusOwned()) {
      // Until the focus fusion is built: don't spend the first fusion slot on another fusion, and
      // keep ability slots free for its components that are still missing.
      if (c.kind === 'synergy' && c.synergyId !== focus.id) return 250 - ((c.branchKey === 'A') !== preferB ? 0 : 1);
      const missing = focus.requires.filter((id) => !owns(id)).length;
      if (c.kind === 'ability' && c.isNew && !(c.abilityId && focusIds.has(c.abilityId)) && MAX_ACTIVE_ABILITY_SLOTS - p.activeSlots.length <= missing) return 50;
    }
    if (c.kind === 'synergy') {
      const focusBonus = focus && c.synergyId === focus.id ? 50 : 0;
      return 1000 + focusBonus - ((c.branchKey === 'A') !== preferB ? 0 : 1);
    }
    if (c.abilityId && focusIds.has(c.abilityId)) return 800 + (c.nextLevel ?? 0);
    if (c.abilityId && preferIds.has(c.abilityId)) return 700 + (c.nextLevel ?? 0);
    if (c.kind === 'artifact') return 900;
    if (c.kind === 'overcharge') return 150 + (c.synergyId ? 20 : 0);
    if (c.kind === 'mastery') return 1;
    const partner = c.abilityId ? PARTNER.get(c.abilityId) : undefined;
    const pairOwned = partner !== undefined && owns(partner);
    if (!c.isNew) return (pairOwned ? 500 : 300) + (c.nextLevel ?? 0);
    if (opts.smart && !pairOwned && p.activeSlots.length >= 4 && p.fusionSlots.length < MAX_FUSION_SLOTS) {
      return 120;
    }
    return pairOwned ? 400 : 200;
  };

  const input: PlayerInput = { moveX: 0, moveY: 0, aimMode: 'auto' };
  let orbit = 0;
  let prevDirX = 1;
  let prevDirY = 0;
  let decisionHoldTimer = 0;

  const computeSmartMove = (dt: number): void => {
    orbit += dt * 0.35;
    if (preset) {
      decisionHoldTimer -= dt;
      if (decisionHoldTimer > 0) return;
      decisionHoldTimer = Math.max(0, decisionHoldTimer + preset.decisionHoldSec);
    }
    const hpRatio = p.maxHp > 0 ? p.hp / p.maxHp : 1;
    const wantHeart = hpRatio < 0.72;
    const avoidHeart = hpRatio > 0.9;
    const isMelee = IS_MELEE_HERO[p.heroId] ?? false;
    const idealBossRange = SMART_BOSS_RANGE[p.heroId] ?? 260;
    const lookaheadSec = 0.25;
    const stepDist = Math.max(24, p.speed * lookaheadSec);

    // Collect nearby enemies once per tick.
    const nearEnemies: typeof sim.enemies = [];
    let nearestBoss: (typeof sim.enemies)[number] | null = null;
    let nearestBossD2 = Infinity;
    let nearestEnemy: (typeof sim.enemies)[number] | null = null;
    let nearestEnemyD2 = Infinity;
    for (const e of sim.enemies) {
      if (!e.alive) continue;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      if (preset && (Math.abs(dx) > preset.viewportHalfW || Math.abs(dy) > preset.viewportHalfH)) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < nearestEnemyD2) {
        nearestEnemyD2 = d2;
        nearestEnemy = e;
      }
      if (e.isBoss && d2 < nearestBossD2) {
        nearestBossD2 = d2;
        nearestBoss = e;
      }
      if (d2 < 320 * 320) nearEnemies.push(e);
    }

    // Collect nearby enemy/boss projectiles once per tick.
    const nearProjs: typeof sim.enemyProjectiles = [];
    for (const proj of sim.enemyProjectiles) {
      if (preset && proj.life < preset.perceptionLagSec) continue;
      const dx = proj.x - p.x;
      const dy = proj.y - p.y;
      if (preset && (Math.abs(dx) > preset.viewportHalfW || Math.abs(dy) > preset.viewportHalfH)) continue;
      if (dx * dx + dy * dy < 340 * 340) nearProjs.push(proj);
    }
    if (preset && nearProjs.length > preset.projectileThreatCap) {
      nearProjs.sort((a, b) => ((a.x - p.x) ** 2 + (a.y - p.y) ** 2) - ((b.x - p.x) ** 2 + (b.y - p.y) ** 2));
      nearProjs.length = preset.projectileThreatCap;
    }

    // Collect boss hazards & active telegraphs.
    const bossRuntimes = [];
    for (const e of sim.enemies) {
      if (!e.isBoss || !e.alive) continue;
      const rt = sim.bossAI.getRuntime(e.id);
      if (rt) bossRuntimes.push({ e, rt });
    }
    const waveHazards = sim.getWaveHazards();

    // Find highest-priority pickup target + nearby hearts to avoid when full HP.
    let targetPickupX = 0;
    let targetPickupY = 0;
    let targetPickupWeight = 0;
    const avoidHearts: Array<{ x: number; y: number; r: number }> = [];
    for (const g of sim.pickups) {
      const dx = g.x - p.x;
      const dy = g.y - p.y;
      if (preset && (Math.abs(dx) > preset.viewportHalfW || Math.abs(dy) > preset.viewportHalfH)) continue;
      const d2 = dx * dx + dy * dy;
      if (g.kind === 'heart' && avoidHeart) {
        if (d2 < 120 * 120) avoidHearts.push({ x: g.x, y: g.y, r: g.radius + p.radius + 26 });
        continue;
      }
      let prio = 0;
      if (g.kind === 'chest') {
        prio = 10.0 / (Math.sqrt(d2) + 80);
      } else if (g.kind === 'magnet' && d2 < 750 * 750) {
        prio = 6.0 / (Math.sqrt(d2) + 80);
      } else if (g.kind === 'heart' && wantHeart && d2 < 600 * 600) {
        prio = (hpRatio < 0.45 ? 9.0 : 5.0) / (Math.sqrt(d2) + 80);
      } else if (d2 < 520 * 520) {
        const valBoost = g.kind === 'xp_cluster' ? 2.4 : g.kind === 'xp_large' ? 1.8 : g.kind === 'xp_medium' ? 1.3 : 1.0;
        prio = (1.6 * valBoost) / (Math.sqrt(d2) + 120);
      } else if (opts.returnToGems && targetPickupWeight === 0 && d2 < Infinity) {
        prio = 0.4 / (Math.sqrt(d2) + 400);
      }
      if (prio > targetPickupWeight) {
        targetPickupWeight = prio;
        targetPickupX = dx;
        targetPickupY = dy;
      }
    }

    let bestScore = -Infinity;
    let bestUx = prevDirX;
    let bestUy = prevDirY;

    for (let i = 0; i < SMART_DIRS.length; i++) {
      const [ux, uy] = SMART_DIRS[i];
      const tx = p.x + ux * stepDist;
      const ty = p.y + uy * stepDist;
      let sc = (ux * prevDirX + uy * prevDirY) * 0.45; // smooth heading continuity

      // 1. Enemy clearance (weighted by threat + predicted position; melee heroes play closer).
      const padR = isMelee ? 10 : 24;
      const outerR = SMART_CLEARANCE_OUTER[p.heroId] ?? (isMelee ? 92 : 150);
      const repelScale = isMelee ? 0.55 : 1.0;
      for (let j = 0; j < nearEnemies.length; j++) {
        const e = nearEnemies[j];
        const ex = e.x + e.vx * 0.2;
        const ey = e.y + e.vy * 0.2;
        const d = Math.hypot(tx - ex, ty - ey);
        const safeR = e.radius + p.radius + padR;
        const weight = (e.isBoss ? 2.6 : e.aiState === 'charge' ? 2.4 : e.isElite ? 1.6 : 1.0) * repelScale;
        if (d < safeR) {
          sc -= weight * (18 + (safeR - d) * 0.65);
        } else if (d < outerR) {
          const frac = 1 - (d - safeR) / Math.max(1, outerR - safeR);
          sc -= weight * frac * frac * 5.5;
        }
        // Extra sidestep penalty for Stampede chargers' forward lane.
        if (e.aiState === 'charge' && (e.lungeDirX || e.lungeDirY)) {
          const ldx = e.lungeDirX ?? 0;
          const ldy = e.lungeDirY ?? 0;
          const segD2 = distToSegmentSq(tx, ty, e.x, e.y, e.x + ldx * 220, e.y + ldy * 220);
          const laneR = e.radius + p.radius + 22;
          if (segD2 < laneR * laneR) sc -= 16;
        }
      }

      // 2. Dodge incoming enemy/boss projectiles via closest-approach in [0, 0.7s].
      for (let j = 0; j < nearProjs.length; j++) {
        const proj = nearProjs[j];
        const v2 = proj.vx * proj.vx + proj.vy * proj.vy;
        if (v2 < 1) continue;
        const rx = tx - proj.x;
        const ry = ty - proj.y;
        const tClosest = Math.max(0, Math.min(0.7, (rx * proj.vx + ry * proj.vy) / v2));
        const cx = proj.x + proj.vx * tClosest;
        const cy = proj.y + proj.vy * tClosest;
        const d = Math.hypot(tx - cx, ty - cy);
        const hitR = proj.radius + p.radius + 22;
        if (d < hitR) {
          const urgency = 1 / (tClosest + 0.15);
          sc -= (proj.fromBoss ? 26 : 18) * urgency * (1 - d / hitR + 0.35);
        }
      }

      // 3. Sprinkle Shower meteors (themed wave hazards).
      for (let j = 0; j < waveHazards.length; j++) {
        const h = waveHazards[j];
        if (preset && h.age < preset.perceptionLagSec) continue;
        const d = Math.hypot(tx - h.x, ty - h.y);
        const dangerR = h.radius + p.radius + 18;
        if (d < dangerR) {
          const urgency = 1 + (h.age / Math.max(0.2, h.fuse));
          sc -= 30 * urgency * (1 - d / dangerR + 0.4);
        }
      }

      // 4. Boss arena rings, meteor marks, and active telegraphs.
      for (let j = 0; j < bossRuntimes.length; j++) {
        const { e, rt } = bossRuntimes[j];
        const ring = rt.arenaRing;
        if (ring && (ring.telegraphing || ring.active) && !(preset && ring.telegraphing && ring.elapsed < preset.perceptionLagSec)) {
          const dCenter = Math.hypot(tx - ring.centerX, ty - ring.centerY);
          const safeRingR = Math.max(40, ring.radius - p.radius - 28);
          if (dCenter > safeRingR) {
            sc -= 45 + (dCenter - safeRingR) * 0.4;
          }
        }
        for (let m = 0; m < rt.data.meteors.length; m++) {
          const met = rt.data.meteors[m];
          if (met.impacted) continue;
          if (preset && met.elapsed < preset.perceptionLagSec) continue;
          const d = Math.hypot(tx - met.x, ty - met.y);
          const dangerR = met.radius + p.radius + 18;
          if (d < dangerR) sc -= 32 * (1 - d / dangerR + 0.4);
        }
        if (rt.currentAttack && (rt.state === 'telegraph' || rt.state === 'execute') && !(preset && rt.state === 'telegraph' && rt.stateElapsed < preset.perceptionLagSec)) {
          const id = rt.currentAttack.id;
          if (id === 'mochi_leap_slam' || id === 'macaron_mint_slam') {
            const d = Math.hypot(tx - rt.data.targetX, ty - rt.data.targetY);
            const dangerR = (rt.data.radius || 90) + p.radius + 20;
            if (d < dangerR) sc -= 34 * (1 - d / dangerR + 0.4);
          } else if (id === 'aegis_lance_charge' || id === 'macaron_mint_dash' || id === 'wisteria_blink_dash') {
            const segD2 = distToSegmentSq(tx, ty, rt.data.startX, rt.data.startY, rt.data.targetX, rt.data.targetY);
            const laneR = (rt.data.halfWidth || 36) + p.radius + 22;
            if (segD2 < laneR * laneR) sc -= 30;
          } else if (id === 'aegis_bastion_nova') {
            const d = Math.hypot(tx - e.x, ty - e.y);
            if (d < rt.data.innerDangerRadius + p.radius + 12) sc -= 28;
            else if (d > rt.data.outerSafeRadius - p.radius && d < rt.data.outerDangerRadius + p.radius + 12) sc -= 26;
          }
        }
      }

      // 5. Avoid wasting hearts when near full HP.
      for (let j = 0; j < avoidHearts.length; j++) {
        const ah = avoidHearts[j];
        if (Math.hypot(tx - ah.x, ty - ah.y) < ah.r) sc -= 14;
      }

      // 6. Hero-appropriate boss orbiting & tangential strafing.
      if (nearestBoss) {
        const bx = nearestBoss.x - p.x;
        const by = nearestBoss.y - p.y;
        const bd = Math.hypot(bx, by) || 1;
        const bnx = bx / bd;
        const bny = by / bd;
        const radialDot = ux * bnx + uy * bny;
        if (bd > idealBossRange + 50) {
          sc += radialDot * Math.min(11.0, 4.5 + (bd - idealBossRange) / 90);
        } else if (bd < idealBossRange - 45) {
          sc -= radialDot * 3.0;
        }
        // Tangential strafe around the boss.
        const tangDot = ux * -bny + uy * bnx;
        sc += tangDot * 2.4;
      } else {
        // Short-range heroes step into weapon range when the nearest enemy is out of reach.
        const engageR = SMART_ENGAGE_RANGE[p.heroId] ?? 0;
        if (engageR > 0 && nearestEnemy && nearestEnemyD2 > engageR * engageR) {
          const edx = nearestEnemy.x - p.x;
          const edy = nearestEnemy.y - p.y;
          const ed = Math.hypot(edx, edy) || 1;
          sc += ((ux * edx + uy * edy) / ed) * (isMelee ? 3.0 : 2.4);
        }
        // Gentle wandering orbit when no boss is active.
        sc += (ux * Math.cos(orbit) + uy * Math.sin(orbit)) * 0.9;
      }

      // 7. Pickup attraction (boss chests, magnets, needed hearts, high-value XP).
      if (targetPickupWeight > 0) {
        const plen = Math.hypot(targetPickupX, targetPickupY) || 1;
        const pDot = (ux * targetPickupX + uy * targetPickupY) / plen;
        sc += pDot * Math.min(9.5, targetPickupWeight * 160);
      }

      if (sc > bestScore) {
        bestScore = sc;
        bestUx = ux;
        bestUy = uy;
      }
    }

    if (preset && noiseRng && preset.headingNoiseDeg > 0) {
      const noiseRad = noiseRng.range(-preset.headingNoiseDeg, preset.headingNoiseDeg) * (Math.PI / 180);
      const cosN = Math.cos(noiseRad);
      const sinN = Math.sin(noiseRad);
      const nx = bestUx * cosN - bestUy * sinN;
      const ny = bestUx * sinN + bestUy * cosN;
      bestUx = nx;
      bestUy = ny;
    }

    prevDirX = bestUx;
    prevDirY = bestUy;
    input.moveX = bestUx;
    input.moveY = bestUy;
  };

  const act = (dt: number): SimEvent[] => {
    let picked: SimEvent[] = [];
    let pay = sim.getPersonalUpgradePayload(playerId);
    // Focused builds reroll (when the run has rerolls) a card set with nothing toward the fusion.
    if (pay && focus && !focusOwned() && sim.getRerollsLeftForPlayer(playerId) > 0) {
      const useful = pay.choices.some((c) => score(c) >= 800);
      if (!useful && pay.choices.every((c) => c.kind === 'ability' || c.kind === 'mastery' || c.kind === 'overcharge')) {
        picked = sim.rerollUpgrade(playerId);
        pay = sim.getPersonalUpgradePayload(playerId);
      }
    } else if (opts.smart && pay && sim.getRerollsLeftForPlayer(playerId) > 0) {
      // In smart mode, reroll weak level-up rolls (no fusion, artifact, preferred ability, or owned upgrade).
      const bestScore = Math.max(...pay.choices.map(score));
      if (bestScore < 300 && pay.choices.every((c) => c.kind === 'ability' || c.kind === 'mastery' || c.kind === 'overcharge')) {
        picked = sim.rerollUpgrade(playerId);
        pay = sim.getPersonalUpgradePayload(playerId);
      }
    }
    if (pay && pay.choices.length > 0) {
      let best = 0;
      for (let i = 1; i < pay.choices.length; i++) {
        if (score(pay.choices[i]) > score(pay.choices[best])) best = i;
      }
      picked = [...picked, ...sim.pickUpgrade(playerId, best as 0 | 1 | 2)];
    }

    if (opts.smart) {
      computeSmartMove(dt);
      return picked;
    }

    // Kite away from nearby enemies; collect gems when it's calm; slow orbit otherwise.
    let ax = 0;
    let ay = 0;
    let threats = 0;
    for (const e of sim.enemies) {
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 260 * 260 && d2 > 1) {
        ax += dx / d2;
        ay += dy / d2;
        threats++;
      }
    }
    orbit += dt * 0.4;
    let mx = Math.cos(orbit) * 0.5;
    let my = Math.sin(orbit) * 0.5;
    if (threats > 0) {
      const len = Math.hypot(ax, ay) || 1;
      mx += (ax / len) * 0.8;
      my += (ay / len) * 0.8;
    }
    // Always drift toward gems like a human weaving through the horde: strongly when it's
    // calm, more gently (and only for close gems) while kiting a crowd.
    {
      const calm = threats < 4;
      let best = Infinity;
      let gx = 0;
      let gy = 0;
      for (const g of sim.pickups) {
        const d2 = (g.x - p.x) ** 2 + (g.y - p.y) ** 2;
        if (d2 < best) {
          best = d2;
          gx = g.x - p.x;
          gy = g.y - p.y;
        }
      }
      const reach = calm ? 600 : 320;
      if (best < reach * reach) {
        const len = Math.hypot(gx, gy) || 1;
        const pull = calm ? 0.9 : 0.6;
        mx += (gx / len) * pull;
        my += (gy / len) * pull;
      } else if (opts.returnToGems && best < Infinity) {
        const len = Math.hypot(gx, gy) || 1;
        mx += (gx / len) * 0.7;
        my += (gy / len) * 0.7;
      }
    }
    if (opts.engageBoss) {
      let bd2 = Infinity;
      let bx = 0;
      let by = 0;
      for (const e of sim.enemies) {
        if (!e.isBoss || !e.alive) continue;
        const d2 = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
        if (d2 < bd2) {
          bd2 = d2;
          bx = e.x - p.x;
          by = e.y - p.y;
        }
      }
      if (bd2 > ENGAGE_BOSS_RANGE * ENGAGE_BOSS_RANGE && bd2 < Infinity) {
        const len = Math.hypot(bx, by) || 1;
        mx += (bx / len) * 1.6;
        my += (by / len) * 1.6;
      }
    }
    const mlen = Math.hypot(mx, my) || 1;
    input.moveX = mx / Math.max(1, mlen);
    input.moveY = my / Math.max(1, mlen);
    return picked;
  };

  return { act, input };
}
