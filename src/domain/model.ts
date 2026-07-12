export type CellRole = 'generalist' | 'explorer' | 'builder';
export type Adaptation = 'motile' | 'efficient' | 'resistant';
export type GamePhase = 'Célula' | 'Linhagem' | 'Colônia' | 'Rede';

export type Vec2 = { x: number; y: number };

export type CellState = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  health: number;
  role: CellRole;
  adaptation: Adaptation;
  isLeader: boolean;
  invulnerableUntil: number;
};

export type NutrientState = {
  id: number;
  x: number;
  y: number;
  radius: number;
  value: number;
};

export type PredatorState = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  attackCooldown: number;
};

export type RivalCellState = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  health: number;
  intent: 'explore' | 'defend' | 'disperse';
  cooldown: number;
};

export type MemoryTraceState = {
  id: number;
  x: number;
  y: number;
  kind: 'resource' | 'danger' | 'support';
  radius: number;
  strength: number;
  ttl: number;
};

export type ColonyState = {
  id: number;
  x: number;
  y: number;
  size: number;
  kind: 'host' | 'guest' | 'neutral';
  energy: number;
  radius: number;
};

export type ObjectiveSnapshot = {
  title: string;
  progress: string;
  ratio: number;
  complete: boolean;
};

export type SimulationSnapshot = {
  energy: number;
  matter: number;
  cells: number;
  phase: GamePhase;
  selectedRole: CellRole;
  selectedAdaptation: Adaptation;
  biofilm: boolean;
  quorumActive: boolean;
  paused: boolean;
  gameOver: boolean;
  victory: boolean;
  roleCounts: Record<CellRole, number>;
  adaptationCounts: Record<Adaptation, number>;
  objective: ObjectiveSnapshot;
};

export type SimulationEvent =
  | { type: 'message'; text: string; duration?: number }
  | { type: 'quorum'; x: number; y: number }
  | { type: 'cell-born'; x: number; y: number; role: CellRole; adaptation: Adaptation }
  | { type: 'nutrient-collected'; x: number; y: number; value: number }
  | { type: 'predator-attack'; x: number; y: number }
  | { type: 'cell-death'; x: number; y: number; role: CellRole }
  | { type: 'phase'; phase: GamePhase }
  | { type: 'policy'; x: number; y: number; kind: 'explore' | 'defend' | 'gather' }
  | { type: 'victory' }
  | { type: 'game-over'; reason: string };

export const ROLE_LABELS: Record<CellRole, string> = {
  generalist: 'Generalista',
  explorer: 'Exploradora',
  builder: 'Construtora',
};

export const ROLE_SHORT_LABELS: Record<CellRole, string> = {
  generalist: 'G',
  explorer: 'E',
  builder: 'C',
};

export const ADAPTATION_LABELS: Record<Adaptation, string> = {
  motile: 'Motilidade',
  efficient: 'Eficiência',
  resistant: 'Resistência',
};
