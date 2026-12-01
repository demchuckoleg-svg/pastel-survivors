/**
 * Shinobi (ASSASSIN) core mechanics — pure helpers used by `GameSimulation`.
 *
 * - Mochi Hop: the Shinobi never walks. Holding a direction chains short hop-dashes whose
 *   average speed equals the hero's move speed. A hop that snaps ≥110° away from the previous
 *   hop (shortly after it) becomes a Flick Hop: longer, with i-frames and its own cooldown.
 *   Getting hit during Flick Hop i-frames is a Perfect Dodge (cooldown refund + Hidden Blade).
 * - Soft Spots: regular mobs have one on their back; elites/bosses have four fixed sides.
 *   Hitting a foe from a Soft Spot side deals bonus damage. Breaking all four sides of an
 *   elite/boss Exposes it (+30% damage taken from everyone for a few seconds).
 * - Hop Combo: risky hops (landing next to enemies), Soft Spot hits and perfect dodges build a
 *   streak that decays after a short idle window and resets when you take damage. Combo grants
 *   damage, crit and hop distance.
 */
import type { EnemyEntity } from './types';

export const HOP_DURATION_SEC = 0.13;
export const HOP_REST_SEC = 0.13;
/** Fraction of move speed allowed while resting between hops (keeps steering responsive). */
export const HOP_REST_DRIFT = 0.25;

export const FLICK_MIN_TURN_RAD = (110 * Math.PI) / 180;
/** A flick must start within this long after the previous hop landed. */
export const FLICK_WINDOW_SEC = 0.4;
export const FLICK_DISTANCE_MULT = 2.4;
export const FLICK_DURATION_SEC = 0.16;
export const FLICK_IFRAME_SEC = 0.3;
export const FLICK_BASE_COOLDOWN_SEC = 2.4;
/** Perfect Dodge refunds half of the remaining Flick cooldown (never below the hard floor). */
export const PERFECT_DODGE_REFUND_FRACTION = 0.5;
/** Hard floor between two i-frame Flick Hops, so i-frame uptime stays ≤ ~25%. */
export const FLICK_MIN_INTERVAL_SEC = 1.2;
export const HIDDEN_BLADE_SEC = 2.0;
export const HIDDEN_BLADE_CRIT = 1.0;

export const SOFT_SPOT_BONUS = 0.5;
/** Back soft spot of regular mobs: max angle (rad) between "attacker side" and the mob's back. */
export const SOFT_SPOT_BACK_ARC = (55 * Math.PI) / 180;
export const EXPOSE_DURATION_SEC = 6.0;
export const EXPOSE_DAMAGE_BONUS = 0.3;
/** Per-enemy minimum time between Soft Spot combo credits (stops multi-hit weapons farming). */
export const SOFT_SPOT_COMBO_ICD_SEC = 0.35;

export const COMBO_WINDOW_SEC = 1.6;
export const COMBO_MAX = 60;
export const COMBO_SHADOW_THRESHOLD = 50;
export const RISKY_HOP_RADIUS = 90;

export interface ShinobiState {
  /** Seconds left in the current hop (0 = not hopping). */
  hopTimer: number;
  /** Seconds left in the rest beat after a hop. */
  restTimer: number;
  hopDirX: number;
  hopDirY: number;
  hopSpeed: number;
  isFlickHop: boolean;
  /** Angle of the last hop and time since it landed (for flick detection). */
  lastHopAngle: number;
  sinceLastHop: number;
  hopCount: number;
  flickCount: number;
  flickCooldown: number;
  flickCooldownMax: number;
  /** Seconds since the last Flick Hop started (enforces FLICK_MIN_INTERVAL_SEC). */
  sinceLastFlick: number;
  /** Telemetry: total seconds spent with i-frames / vanished. */
  iframeSeconds: number;
  iframeTimer: number;
  perfectDodgeUsed: boolean;
  hiddenBladeTimer: number;
  combo: number;
  comboTimer: number;
  peakCombo: number;
  /** Hundred Sprinkle Waltz: untargetable vanish timer. */
  shadowTimer: number;
  /** Position where the last Flick Hop started / ended (runner triggers). */
  flickFromX: number;
  flickFromY: number;
  perfectDodges: number;
  softSpotHits: number;
  exposes: number;
}

export function createShinobiState(): ShinobiState {
  return {
    hopTimer: 0,
    restTimer: 0,
    hopDirX: 0,
    hopDirY: 0,
    hopSpeed: 0,
    isFlickHop: false,
    lastHopAngle: 0,
    sinceLastHop: 99,
    hopCount: 0,
    flickCount: 0,
    flickCooldown: 0,
    flickCooldownMax: FLICK_BASE_COOLDOWN_SEC,
    sinceLastFlick: 99,
    iframeSeconds: 0,
    iframeTimer: 0,
    perfectDodgeUsed: false,
    hiddenBladeTimer: 0,
    combo: 0,
    comboTimer: 0,
    peakCombo: 0,
    shadowTimer: 0,
    flickFromX: 0,
    flickFromY: 0,
    perfectDodges: 0,
    softSpotHits: 0,
    exposes: 0,
  };
}

function angleDiff(a: number, b: number): number {
  let d = Math.abs(a - b) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return d;
}

/** Combo → bonuses. Linear up to COMBO_MAX. */
export function getComboDamageBonus(combo: number): number {
  return Math.min(COMBO_MAX, combo) * 0.005;
}
export function getComboCritBonus(combo: number): number {
  return Math.min(COMBO_MAX, combo) * 0.003;
}
export function getComboHopDistanceMult(combo: number): number {
  return 1 + Math.min(COMBO_MAX, combo) * 0.004;
}

export function addCombo(s: ShinobiState, amount: number, windowBonusSec = 0): void {
  s.combo = Math.min(COMBO_MAX + 40, s.combo + amount);
  s.comboTimer = COMBO_WINDOW_SEC + windowBonusSec;
  if (s.combo > s.peakCombo) s.peakCombo = s.combo;
}

export function canFlick(s: ShinobiState): boolean {
  return s.flickCooldown <= 0 && s.sinceLastFlick >= FLICK_MIN_INTERVAL_SEC;
}

export interface HopStepResult {
  /** Movement velocity to apply this tick. */
  vx: number;
  vy: number;
  hopStarted: boolean;
  hopLanded: boolean;
  flickStarted: boolean;
}

/**
 * Advances hop movement for one tick. `speed` is the hero's move speed (px/s),
 * `flickCdMult` scales the Flick Hop cooldown (Marshmallow Tabi).
 */
export function stepHopMovement(
  s: ShinobiState,
  mx: number,
  my: number,
  speed: number,
  dt: number,
  flickCdMult: number
): HopStepResult {
  const res: HopStepResult = { vx: 0, vy: 0, hopStarted: false, hopLanded: false, flickStarted: false };
  if (s.flickCooldown > 0) s.flickCooldown = Math.max(0, s.flickCooldown - dt);
  if (s.iframeTimer > 0) {
    s.iframeSeconds += Math.min(dt, s.iframeTimer);
    s.iframeTimer = Math.max(0, s.iframeTimer - dt);
  }
  s.sinceLastHop += dt;
  s.sinceLastFlick += dt;

  if (s.hopTimer > 0) {
    s.hopTimer -= dt;
    res.vx = s.hopDirX * s.hopSpeed;
    res.vy = s.hopDirY * s.hopSpeed;
    if (s.hopTimer <= 0) {
      s.hopTimer = 0;
      s.restTimer = HOP_REST_SEC;
      s.sinceLastHop = 0;
      res.hopLanded = true;
    }
    return res;
  }

  const moving = Math.abs(mx) > 0.01 || Math.abs(my) > 0.01;
  if (s.restTimer > 0) {
    s.restTimer -= dt;
    if (moving) {
      res.vx = mx * speed * HOP_REST_DRIFT;
      res.vy = my * speed * HOP_REST_DRIFT;
    }
    // A flick may cut the rest beat short: that's the skill window.
    if (!(moving && canFlick(s) && angleDiff(Math.atan2(my, mx), s.lastHopAngle) >= FLICK_MIN_TURN_RAD)) {
      return res;
    }
  }
  if (!moving) return res;

  const len = Math.hypot(mx, my) || 1;
  const dirX = mx / len;
  const dirY = my / len;
  const angle = Math.atan2(dirY, dirX);
  const comboDist = getComboHopDistanceMult(s.combo);
  // Hop distance chosen so hop + rest averages to the hero's move speed.
  const baseDist = speed * (HOP_DURATION_SEC + HOP_REST_SEC * (1 - HOP_REST_DRIFT)) * comboDist;

  const isFlick =
    canFlick(s) &&
    s.sinceLastHop <= FLICK_WINDOW_SEC &&
    angleDiff(angle, s.lastHopAngle) >= FLICK_MIN_TURN_RAD;

  s.hopDirX = dirX;
  s.hopDirY = dirY;
  s.lastHopAngle = angle;
  s.restTimer = 0;
  s.hopCount++;
  res.hopStarted = true;
  if (isFlick) {
    s.isFlickHop = true;
    s.hopTimer = FLICK_DURATION_SEC;
    s.hopSpeed = (baseDist * FLICK_DISTANCE_MULT) / FLICK_DURATION_SEC;
    s.iframeTimer = FLICK_IFRAME_SEC;
    s.perfectDodgeUsed = false;
    s.flickCooldownMax = FLICK_BASE_COOLDOWN_SEC * flickCdMult;
    s.flickCooldown = s.flickCooldownMax;
    s.flickCount++;
    s.sinceLastFlick = 0;
    res.flickStarted = true;
  } else {
    s.isFlickHop = false;
    s.hopTimer = HOP_DURATION_SEC;
    s.hopSpeed = baseDist / HOP_DURATION_SEC;
  }
  res.vx = dirX * s.hopSpeed;
  res.vy = dirY * s.hopSpeed;
  return res;
}

/**
 * Soft Spot check for a hit from a Shinobi standing at (ax, ay).
 * Returns the side index (0..3) for elites/bosses, 4 for a regular mob's back, or -1.
 */
export function getSoftSpotSide(enemy: EnemyEntity, ax: number, ay: number): number {
  const fromEnemy = Math.atan2(ay - enemy.y, ax - enemy.x);
  if (enemy.isBoss || enemy.isElite) {
    // Four fixed cardinal sides: 0 = east, 1 = south, 2 = west, 3 = north.
    const a = (fromEnemy + Math.PI * 2) % (Math.PI * 2);
    return Math.round(a / (Math.PI / 2)) % 4;
  }
  const sp = Math.hypot(enemy.vx, enemy.vy);
  if (sp < 4) return -1;
  const back = Math.atan2(-enemy.vy, -enemy.vx);
  return angleDiff(fromEnemy, back) <= SOFT_SPOT_BACK_ARC ? 4 : -1;
}
