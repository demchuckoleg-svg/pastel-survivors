/**
 * The headless balance bot shared by `sim-balance.ts` and `sim-suite.ts`: fusion-pair-aware
 * upgrade picks and a simple kite + gem-collect movement. Keep its behaviour stable: changing it
 * shifts every harness baseline.
 */
import { MAX_ACTIVE_ABILITY_SLOTS } from '../shared/data/classes';
import { SYNERGIES } from '../shared/data/synergies';
import type { SimEvent } from '../shared/sim/events';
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
}

/** Every fusion branch id for a hero (`<synergy>_a` / `<synergy>_b`), for `--fusions all`. */
/** With `engageBoss`, the bot walks back toward a boss farther than this (px). */
const ENGAGE_BOSS_RANGE = 300;

export function fusionBranchIds(heroId: string): string[] {
  return Object.values(SYNERGIES)
    .filter((s) => s.classId === heroId)
    .flatMap((s) => [`${s.id}_a`, `${s.id}_b`]);
}

export function createSimBot(sim: GameSimulation, playerId: string, opts: SimBotOptions = {}): SimBot {
  const p = sim.getPlayer(playerId)!;
  const owns = (id: string): boolean => p.activeSlots.some((s) => s.id === id);

  const preferB = opts.branch === 'B';
  const focus = opts.focusFusion ? SYNERGIES[opts.focusFusion as keyof typeof SYNERGIES] : undefined;
  if (opts.focusFusion && !focus) throw new Error(`unknown fusion ${opts.focusFusion}`);
  const focusIds = new Set<string>(focus ? focus.requires : []);
  const preferIds = new Set<string>(opts.preferAbilities ?? []);
  const focusOwned = (): boolean => !!focus && p.ownedSynergies.has(focus.id);

  const score = (c: LevelUpChoice): number => {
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
    return pairOwned ? 400 : 200;
  };

  const input: PlayerInput = { moveX: 0, moveY: 0, aimMode: 'auto' };
  let orbit = 0;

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
    }
    if (pay && pay.choices.length > 0) {
      let best = 0;
      for (let i = 1; i < pay.choices.length; i++) {
        if (score(pay.choices[i]) > score(pay.choices[best])) best = i;
      }
      picked = [...picked, ...sim.pickUpgrade(playerId, best as 0 | 1 | 2)];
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
