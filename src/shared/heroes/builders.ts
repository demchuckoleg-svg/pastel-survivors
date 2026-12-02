/** Small builders shared by every hero's ability and fusion definitions. */
import type {
  AbilityId, AbilityLevelStep, AbilityStats, ClassId, EvolutionBranchDef, EvolutionBranchRole,
  GlobalPassive, ProjectileSpriteId, SynergyBehaviorSpec, SynergyDef, SynergyId,
} from '../data/types';

export function passive(
  id: string,
  label: string,
  modifiers: GlobalPassive['modifiers']
): GlobalPassive {
  return { id, label, modifiers };
}

export function step(
  level: AbilityLevelStep['level'],
  description: string,
  deltas: Partial<AbilityStats>
): AbilityLevelStep {
  return { level, description, deltas };
}


export interface BranchSeed {
  role: EvolutionBranchRole;
  name: string;
  shortTag: string;
  color: string;
  projectileSprite?: ProjectileSpriteId;
  description: string;
  evolvedSpec: SynergyBehaviorSpec;
  bonusPassive: GlobalPassive;
}

export interface SynergySeed {
  id: SynergyId;
  classId: ClassId | 'any';
  name: string;
  projectileSprite?: ProjectileSpriteId;
  color: string;
  requires: readonly [AbilityId, AbilityId];
  description: string;
  branchA: BranchSeed;
  branchB: BranchSeed;
}

export function buildSynergy(seed: SynergySeed): SynergyDef {
  const branchA: EvolutionBranchDef = {
    id: `${seed.id}_a`,
    synergyId: seed.id,
    branch: 'A',
    role: seed.branchA.role,
    name: seed.branchA.name,
    shortTitle: seed.branchA.name,
    shortTag: seed.branchA.shortTag,
    color: seed.branchA.color,
    projectileSprite: seed.branchA.projectileSprite ?? seed.projectileSprite,
    description: seed.branchA.description,
    evolvedSpec: seed.branchA.evolvedSpec,
    bonusPassive: seed.branchA.bonusPassive,
  };

  const branchB: EvolutionBranchDef = {
    id: `${seed.id}_b`,
    synergyId: seed.id,
    branch: 'B',
    role: seed.branchB.role,
    name: seed.branchB.name,
    shortTitle: seed.branchB.name,
    shortTag: seed.branchB.shortTag,
    color: seed.branchB.color,
    projectileSprite: seed.branchB.projectileSprite ?? seed.projectileSprite,
    description: seed.branchB.description,
    evolvedSpec: seed.branchB.evolvedSpec,
    bonusPassive: seed.branchB.bonusPassive,
  };

  return {
    id: seed.id,
    classId: seed.classId,
    name: seed.name,
    iconId: seed.id,
    projectileSprite: seed.projectileSprite,
    color: seed.color,
    requires: seed.requires,
    description: seed.description,
    evolvedSpec: branchA.evolvedSpec,
    bonusPassive: branchA.bonusPassive,
    branches: [branchA, branchB],
  };
}
