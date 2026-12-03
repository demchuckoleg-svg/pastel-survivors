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
   * Steer the build toward one fusion branch (e.g. `eclipse_singularity_a`): its two component
   * abilities are picked and levelled first, and that fusion (and branch) wins its card. Lets a
   * suite test every fusion branch instead of whatever the bot drifts into. Off by default.
   */
  targetFusion?: string;
}

/** Every fusion branch id for a hero (`<synergy>_a` / `<synergy>_b`), for `--fusions all`. */
export function fusionBranchIds(heroId: string): string[] {
  return Object.values(SYNERGIES)
    .filter((s) => s.classId === heroId)
    .flatMap((s) => [`${s.id}_a`, `${s.id}_b`]);
}

export function createSimBot(sim: GameSimulation, playerId: string, opts: SimBotOptions = {}): SimBot {
  const p = sim.getPlayer(playerId)!;
  const owns = (id: string): boolean => p.activeSlots.some((s) => s.id === id);
  const target = opts.targetFusion
    ? Object.values(SYNERGIES).find((s) => opts.targetFusion === `${s.id}_a` || opts.targetFusion === `${s.id}_b`)
    : undefined;
  if (opts.targetFusion && !target) throw new Error(`unknown fusion branch ${opts.targetFusion}`);
  const targetKey = opts.targetFusion?.endsWith('_b') ? 'B' : 'A';
  const targetOwned = (): boolean => !!target && p.ownedSynergies.has(target.id);

  const score = (c: LevelUpChoice): number => {
    if (target && !targetOwned()) {
      if (c.kind === 'synergy') {
        if (c.synergyId === target.id) return 1100 - (c.branchKey === targetKey ? 0 : 1);
        return 250 - (c.branchKey === 'A' ? 0 : 1); // keep the first slot for the target fusion
      }
      if (c.kind === 'ability' && c.abilityId && target.requires.includes(c.abilityId)) return 800 + (c.nextLevel ?? 0);
      // Keep ability slots free for the components still missing.
      const missing = target.requires.filter((id) => !owns(id)).length;
      if (c.kind === 'ability' && c.isNew && MAX_ACTIVE_ABILITY_SLOTS - p.activeSlots.length <= missing) return 50;
    }
    if (c.kind === 'synergy') return 1000 - (c.branchKey === 'A' ? 0 : 1);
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
    // Targeted builds reroll (when the run has rerolls) a card set with nothing toward the fusion.
    if (pay && target && !targetOwned() && sim.getRerollsLeftForPlayer(playerId) > 0) {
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
    const mlen = Math.hypot(mx, my) || 1;
    input.moveX = mx / Math.max(1, mlen);
    input.moveY = my / Math.max(1, mlen);
    return picked;
  };

  return { act, input };
}
