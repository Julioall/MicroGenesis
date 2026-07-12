import type { Adaptation, CellRole } from './model';

export const WORLD = {
  width: 2400,
  height: 1600,
  padding: 24,
};

export const ROLE_CONFIG: Record<CellRole, {
  speed: number;
  followerSpeed: number;
  orbitRadius: number;
  radius: number;
  energyDrain: number;
  nutrientYield: number;
}> = {
  generalist: {
    speed: 160,
    followerSpeed: 128,
    orbitRadius: 78,
    radius: 18,
    energyDrain: 1,
    nutrientYield: 1,
  },
  explorer: {
    speed: 220,
    followerSpeed: 178,
    orbitRadius: 126,
    radius: 16,
    energyDrain: 1.28,
    nutrientYield: 1.15,
  },
  builder: {
    speed: 112,
    followerSpeed: 88,
    orbitRadius: 50,
    radius: 20,
    energyDrain: 1.12,
    nutrientYield: 0.88,
  },
};

export const ECONOMY = {
  maxEnergy: 220,
  divisionMatter: 18,
  divisionEnergy: 12,
  quorumBaseCost: 5,
  quorumCostPerCell: 0.9,
  biofilmMatterPerBuilderSecond: 0.22,
  baseEnergyDrainPerCellSecond: 0.27,
};

export const ADAPTATION_CONFIG: Record<Adaptation, {
  speed: number;
  energyDrain: number;
  nutrientYield: number;
  damageTaken: number;
  radius: number;
}> = {
  motile: { speed: 1.24, energyDrain: 1.3, nutrientYield: 0.95, damageTaken: 1.08, radius: 0.92 },
  efficient: { speed: 0.86, energyDrain: 0.78, nutrientYield: 1.28, damageTaken: 1, radius: 1 },
  resistant: { speed: 0.76, energyDrain: 1.12, nutrientYield: 0.9, damageTaken: 0.58, radius: 1.12 },
};
