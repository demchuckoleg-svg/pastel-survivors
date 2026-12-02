import type {
  AbilityId,
  ClassId,
  CombatSourceId,
  EvolutionBranchDef,
  EvolutionBranchId,
  EvolutionBranchKey,
  SynergyDef,
  SynergyId,
} from './data/types';

import { MAGE_FUSIONS, MAGE_SWEET_FUSIONS } from './heroes/mage/fusions';
import { RANGER_FUSIONS, RANGER_SWEET_FUSIONS } from './heroes/ranger/fusions';
import { KNIGHT_FUSIONS, KNIGHT_SWEET_FUSIONS } from './heroes/knight/fusions';
import { ALCHEMIST_FUSIONS, ALCHEMIST_SWEET_FUSIONS } from './heroes/alchemist/fusions';
import { MOCHI_BRAWLER_FUSIONS, MOCHI_BRAWLER_SWEET_FUSIONS } from './heroes/mochi_brawler/fusions';

/**
 * All 20 Evolved Synergies (5 per class), each offering 2 tactical branching forks:
 * - Branch A (`SWARM`): wide AoE, ricochet/chain, slow/knockback, or lingering puddles for wave clear.
 * - Branch B (`BOSS` or `TEAM`): focused pierce/ramp damage, armor shred, or squad utility for bosses.
 */
export const SYNERGIES: Record<SynergyId, SynergyDef> = {
  // Key order is a WIRE CONTRACT: EVOLUTION_BRANCH_IDS is derived from it and maps to
  // protocol ability codes 120..199. Keep this order; new heroes append at the end.
  ...MAGE_FUSIONS,
  ...RANGER_FUSIONS,
  ...KNIGHT_FUSIONS,
  ...ALCHEMIST_FUSIONS,
  ...MOCHI_BRAWLER_FUSIONS,
  ...MAGE_SWEET_FUSIONS,
  ...RANGER_SWEET_FUSIONS,
  ...KNIGHT_SWEET_FUSIONS,
  ...ALCHEMIST_SWEET_FUSIONS,
  ...MOCHI_BRAWLER_SWEET_FUSIONS,
};

export const SYNERGY_LIST: readonly SynergyDef[] = Object.values(SYNERGIES);

export const EVOLUTION_BRANCH_LIST: readonly EvolutionBranchDef[] = SYNERGY_LIST.flatMap(
  (syn) => syn.branches
);

export const EVOLUTION_BRANCHES: Record<EvolutionBranchId, EvolutionBranchDef> =
  EVOLUTION_BRANCH_LIST.reduce(
    (acc, branch) => {
      acc[branch.id] = branch;
      return acc;
    },
    {} as Record<EvolutionBranchId, EvolutionBranchDef>
  );

export const EVOLUTION_BRANCH_IDS: readonly EvolutionBranchId[] = EVOLUTION_BRANCH_LIST.map(
  (b) => b.id
);

export function getSynergyDef(id: SynergyId): SynergyDef {
  return SYNERGIES[id];
}

export function getSynergiesForClass(classId: ClassId): SynergyDef[] {
  return SYNERGY_LIST.filter((s) => s.classId === classId);
}

/**
 * Finds the synergy that uses a given ability, if any.
 */
export function findSynergyForAbility(abilityId: AbilityId): SynergyDef | undefined {
  return SYNERGY_LIST.find(
    (s) => s.requires[0] === abilityId || s.requires[1] === abilityId
  );
}

export function isEvolutionBranchId(id: string): id is EvolutionBranchId {
  return Object.prototype.hasOwnProperty.call(EVOLUTION_BRANCHES, id);
}

export function getEvolutionBranchDef(
  id: EvolutionBranchId | SynergyId
): EvolutionBranchDef {
  if (isEvolutionBranchId(id)) {
    return EVOLUTION_BRANCHES[id];
  }
  return SYNERGIES[id].branches[0];
}

export function getEvolutionBranchesForSynergy(
  synergyId: SynergyId
): readonly [EvolutionBranchDef, EvolutionBranchDef] {
  return SYNERGIES[synergyId].branches;
}

export function getBranchKeyFromId(id?: EvolutionBranchId): EvolutionBranchKey {
  return id?.endsWith('_b') ? 'B' : 'A';
}

export function parseSynergyIdFromSource(sourceId: CombatSourceId): SynergyId | null {
  if (isEvolutionBranchId(sourceId)) {
    return EVOLUTION_BRANCHES[sourceId].synergyId;
  }
  if (Object.prototype.hasOwnProperty.call(SYNERGIES, sourceId)) {
    return sourceId as SynergyId;
  }
  return null;
}
