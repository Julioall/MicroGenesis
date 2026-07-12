import { ADAPTATION_CONFIG, ECONOMY, ROLE_CONFIG, WORLD } from './config';
import type {
  Adaptation,
  CellRole,
  CellState,
  GamePhase,
  NutrientState,
  ObjectiveSnapshot,
  PredatorState,
  RivalCellState,
  MemoryTraceState,
  ColonyState,
  SimulationEvent,
  SimulationSnapshot,
  Vec2,
} from './model';
import { selectRivalTarget } from './rivalLogic';
import { resolveColonyInteraction, resolveLongRangeBias, resolveMemoryBias, resolveSignalBias, type LocalSignal, type MemoryTrace } from './policies';

type ChemicalTrail = Vec2 & {
  intensity: number;
  ttl: number;
  radius: number;
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const length = (x: number, y: number) => Math.hypot(x, y);
const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

export class Simulation {
  readonly cells: CellState[] = [];
  readonly nutrients: NutrientState[] = [];
  readonly predators: PredatorState[] = [];
  readonly rivals: RivalCellState[] = [];
  readonly colonies: ColonyState[] = [];

  energy = 110;
  matter = 0;
  selectedRole: CellRole = 'generalist';
  selectedAdaptation: Adaptation = 'efficient';
  biofilm = false;
  quorumUntil = 0;
  paused = false;
  gameOver = false;
  victory = false;

  private nextId = 1;
  private events: SimulationEvent[] = [];
  private movement: Vec2 = { x: 0, y: 0 };
  private moveTarget: Vec2 | null = null;
  private nutrientSpawnTimer = 0;
  private predatorSpawnTimer = 0;
  private rivalSpawnTimer = 0;
  private previousPhase: GamePhase = 'Célula';
  private objectiveIndex = 0;
  private totalMatterCollected = 0;
  private stableColonyTime = 0;
  private chemicalTrails: ChemicalTrail[] = [];
  private localSignals: LocalSignal[] = [];
  private memoryTraces: MemoryTraceState[] = [];

  constructor() {
    this.reset();
  }

  reset(): void {
    this.cells.splice(0);
    this.nutrients.splice(0);
    this.predators.splice(0);
    this.rivals.splice(0);
    this.colonies.splice(0);
    this.events.splice(0);

    this.energy = 110;
    this.matter = 0;
    this.selectedRole = 'generalist';
    this.selectedAdaptation = 'efficient';
    this.biofilm = false;
    this.quorumUntil = 0;
    this.paused = false;
    this.gameOver = false;
    this.victory = false;
    this.nextId = 1;
    this.movement = { x: 0, y: 0 };
    this.moveTarget = null;
    this.nutrientSpawnTimer = 0;
    this.predatorSpawnTimer = 0;
    this.rivalSpawnTimer = 0;
    this.previousPhase = 'Célula';
    this.objectiveIndex = 0;
    this.totalMatterCollected = 0;
    this.stableColonyTime = 0;
    this.chemicalTrails.splice(0);
    this.localSignals.splice(0);
    this.memoryTraces.splice(0);

    this.spawnCell(WORLD.width / 2, WORLD.height / 2, 'generalist', 'efficient', true);
    for (let i = 0; i < 24; i += 1) this.spawnNutrientNear(WORLD.width / 2, WORLD.height / 2, 460);
    for (let i = 0; i < 52; i += 1) this.spawnNutrient();
    this.spawnPredatorNear(WORLD.width / 2, WORLD.height / 2, 510);
    for (let i = 0; i < 3; i += 1) this.spawnPredator();
    for (let i = 0; i < 2; i += 1) this.spawnRivalNear(WORLD.width / 2, WORLD.height / 2, 680);
    this.spawnColony(WORLD.width * 0.3, WORLD.height * 0.3, 10, 'host');
    this.spawnColony(WORLD.width * 0.7, WORLD.height * 0.7, 8, 'guest');

    this.pushMessage('Siga os gradientes verdes. Colete matéria e preserve energia.', 3600);
  }

  get phase(): GamePhase {
    if (this.cells.length >= 8 && this.colonies.length >= 2 && this.stableColonyTime >= 20) return 'Rede';
    if (this.cells.length >= 8) return 'Colônia';
    if (this.cells.length >= 3) return 'Linhagem';
    return 'Célula';
  }

  get leader(): CellState | undefined {
    return this.cells.find((cell) => cell.isLeader) ?? this.cells[0];
  }

  get quorumActive(): boolean {
    return this.quorumUntil > this.currentTime;
  }

  private currentTime = 0;

  setMovement(x: number, y: number): void {
    const magnitude = length(x, y);
    this.movement = magnitude > 1 ? { x: x / magnitude, y: y / magnitude } : { x, y };
    if (magnitude > 0.02) this.moveTarget = null;
  }

  setMoveTarget(x: number, y: number): void {
    this.moveTarget = {
      x: clamp(x, WORLD.padding, WORLD.width - WORLD.padding),
      y: clamp(y, WORLD.padding, WORLD.height - WORLD.padding),
    };
  }

  setSelectedRole(role: CellRole): void {
    this.selectedRole = role;
  }

  setSelectedAdaptation(adaptation: Adaptation): void {
    this.selectedAdaptation = adaptation;
  }

  togglePause(): void {
    if (this.gameOver) return;
    this.paused = !this.paused;
    this.pushMessage(this.paused ? 'Simulação pausada.' : 'Simulação retomada.', 1200);
  }

  divide(): void {
    if (this.gameOver || this.paused) return;
    if (this.cells.length >= 28) {
      this.pushMessage('Limite do MVP atingido: 28 células.');
      return;
    }
    if (this.matter < ECONOMY.divisionMatter || this.energy < ECONOMY.divisionEnergy) {
      this.pushMessage(`Divisão exige ${ECONOMY.divisionMatter} matéria e ${ECONOMY.divisionEnergy} energia.`);
      return;
    }

    const leader = this.leader;
    if (!leader) return;
    const adaptation = this.rollAdaptation(leader.adaptation);

    this.matter -= ECONOMY.divisionMatter;
    this.energy -= ECONOMY.divisionEnergy;
    const child = this.spawnCell(
      leader.x + this.randomRange(-38, 38),
      leader.y + this.randomRange(-38, 38),
      this.selectedRole,
      adaptation,
      false,
    );
    this.events.push({ type: 'cell-born', x: child.x, y: child.y, role: child.role, adaptation: child.adaptation });
    this.pushMessage(`Nova célula ${this.roleLabel(this.selectedRole)} com ${this.adaptationLabel(adaptation)}.`);
    this.checkPhaseChange();
    this.checkObjectives(0);
  }

  emitQuorum(): void {
    if (this.gameOver || this.paused) return;
    if (this.cells.length < 3) {
      this.pushMessage('Quorum exige uma linhagem com pelo menos 3 células.');
      return;
    }

    const cost = ECONOMY.quorumBaseCost + this.cells.length * ECONOMY.quorumCostPerCell;
    if (this.energy < cost) {
      this.pushMessage('Energia insuficiente para sinalização coletiva.');
      return;
    }

    this.energy -= cost;
    this.quorumUntil = this.currentTime + 4.5;
    const leader = this.leader;
    if (leader) this.events.push({ type: 'quorum', x: leader.x, y: leader.y });
    this.pushMessage('Pulso de quorum: resposta coletiva temporariamente acelerada.');
  }

  toggleBiofilm(): void {
    if (this.gameOver || this.paused) return;
    const builders = this.roleCounts.builder;
    if (!this.biofilm && ((this.phase !== 'Colônia' && this.phase !== 'Rede') || builders < 2)) {
      this.pushMessage('Biofilme exige fase Colônia e pelo menos 2 construtoras.');
      return;
    }

    this.biofilm = !this.biofilm;
    this.pushMessage(
      this.biofilm
        ? 'Biofilme ativo: proteção elevada, menor mobilidade e consumo contínuo de matéria.'
        : 'Biofilme disperso: mobilidade restaurada.',
      3300,
    );
  }

  update(deltaSeconds: number, nowSeconds: number): void {
    this.currentTime = nowSeconds;
    if (this.paused || this.gameOver) return;

    const dt = Math.min(deltaSeconds, 0.04);
    this.updateLeader(dt);
    this.updateFollowers(dt);
    this.updateChemicalTrails(dt);
    this.emitChemicalTrails();
    this.updatePredators(dt);
    this.updateRivals(dt);
    this.updateColonies(dt);
    this.updateLocalSignals(dt);
    this.resolveNutrientCollisions();
    this.resolvePredatorAttacks();
    this.resolveRivalContacts();
    this.updateEconomy(dt);
    this.updateSpawning(dt);
    this.checkPhaseChange();
    this.checkObjectives(dt);
  }

  get roleCounts(): Record<CellRole, number> {
    return this.cells.reduce<Record<CellRole, number>>(
      (counts, cell) => {
        counts[cell.role] += 1;
        return counts;
      },
      { generalist: 0, explorer: 0, builder: 0 },
    );
  }

  get adaptationCounts(): Record<Adaptation, number> {
    return this.cells.reduce<Record<Adaptation, number>>(
      (counts, cell) => {
        counts[cell.adaptation] += 1;
        return counts;
      },
      { motile: 0, efficient: 0, resistant: 0 },
    );
  }

  get objective(): ObjectiveSnapshot {
    if (this.objectiveIndex === 0) {
      return {
        title: 'Coletar 40 de matéria',
        progress: `${Math.floor(Math.min(this.totalMatterCollected, 40))} / 40`,
        ratio: clamp(this.totalMatterCollected / 40, 0, 1),
        complete: false,
      };
    }

    if (this.objectiveIndex === 1) {
      const counts = this.roleCounts;
      const explorerProgress = Math.min(counts.explorer, 2);
      const builderProgress = Math.min(counts.builder, 2);
      return {
        title: 'Criar divisão de trabalho',
        progress: `Exploradoras ${explorerProgress}/2 • Construtoras ${builderProgress}/2`,
        ratio: (explorerProgress + builderProgress) / 4,
        complete: false,
      };
    }

    if (this.objectiveIndex === 2) {
      return {
        title: 'Estabilizar 10 células por 20 segundos',
        progress: `${this.cells.length}/10 células • ${Math.floor(this.stableColonyTime)}/20 s`,
        ratio: clamp(Math.min(this.cells.length / 10, 1) * 0.45 + (this.stableColonyTime / 20) * 0.55, 0, 1),
        complete: false,
      };
    }

    return {
      title: 'Primeira colônia estabilizada',
      progress: 'Objetivo do MVP concluído',
      ratio: 1,
      complete: true,
    };
  }

  snapshot(): SimulationSnapshot {
    return {
      energy: this.energy,
      matter: this.matter,
      cells: this.cells.length,
      phase: this.phase,
      selectedRole: this.selectedRole,
      selectedAdaptation: this.selectedAdaptation,
      biofilm: this.biofilm,
      quorumActive: this.quorumActive,
      paused: this.paused,
      gameOver: this.gameOver,
      victory: this.victory,
      roleCounts: this.roleCounts,
      adaptationCounts: this.adaptationCounts,
      objective: this.objective,
    };
  }

  drainEvents(): SimulationEvent[] {
    const events = [...this.events];
    this.events.splice(0);
    return events;
  }

  private updateLeader(dt: number): void {
    const leader = this.leader;
    if (!leader) return;

    let direction = { ...this.movement };
    if (length(direction.x, direction.y) < 0.02 && this.moveTarget) {
      const dx = this.moveTarget.x - leader.x;
      const dy = this.moveTarget.y - leader.y;
      const targetDistance = length(dx, dy);
      if (targetDistance < 16) {
        this.moveTarget = null;
        direction = { x: 0, y: 0 };
      } else {
        direction = { x: dx / targetDistance, y: dy / targetDistance };
      }
    }

    const config = ROLE_CONFIG[leader.role];
    const adaptation = ADAPTATION_CONFIG[leader.adaptation];
    const quorumMultiplier = this.quorumActive ? 1.28 : 1;
    const biofilmMultiplier = this.biofilm ? 0.34 : 1;
    const desiredVx = direction.x * config.speed * adaptation.speed * quorumMultiplier * biofilmMultiplier;
    const desiredVy = direction.y * config.speed * adaptation.speed * quorumMultiplier * biofilmMultiplier;
    const response = 1 - Math.pow(0.002, dt);

    leader.vx += (desiredVx - leader.vx) * response;
    leader.vy += (desiredVy - leader.vy) * response;
    this.moveCell(leader, dt);
  }

  private updateFollowers(dt: number): void {
    const leader = this.leader;
    if (!leader) return;

    const followers = this.cells.filter((cell) => !cell.isLeader);
    followers.forEach((cell, index) => {
      const config = ROLE_CONFIG[cell.role];
      const adaptation = ADAPTATION_CONFIG[cell.adaptation];
      const phaseOffset = this.currentTime * (cell.role === 'explorer' ? 0.72 : 0.38);
      const angle = (index / Math.max(1, followers.length)) * Math.PI * 2 + phaseOffset;
      const biofilmRadius = cell.role === 'builder' ? 38 : 58;
      const orbitRadius = this.biofilm ? biofilmRadius : config.orbitRadius + (index % 3) * 14;
      let target: Vec2 = {
        x: leader.x + Math.cos(angle) * orbitRadius,
        y: leader.y + Math.sin(angle) * orbitRadius,
      };

      if (cell.role === 'explorer' && !this.biofilm) {
        const nutrient = this.closestNutrient(cell, 260);
        if (nutrient && distance(nutrient, leader) < 420) target = nutrient;
      }

      const dx = target.x - cell.x;
      const dy = target.y - cell.y;
      const targetDistance = Math.max(length(dx, dy), 0.001);
      const quorumMultiplier = this.quorumActive ? 1.35 : 1;
      const biofilmMultiplier = this.biofilm ? 0.55 : 1;
      const signalBias = this.localSignals.reduce(
        (sum, signal) => {
          const bias = resolveSignalBias(signal, cell, cell.role);
          return { x: sum.x + bias.x, y: sum.y + bias.y };
        },
        { x: 0, y: 0 },
      );
      const memoryBias = this.memoryTraces.reduce(
        (sum, trace) => {
          const bias = resolveMemoryBias(trace as MemoryTrace, cell, cell.role);
          return { x: sum.x + bias.x, y: sum.y + bias.y };
        },
        { x: 0, y: 0 },
      );
      const longRangeBias = this.localSignals.reduce(
        (sum, signal) => {
          const bias = resolveLongRangeBias(signal, cell, cell.role);
          return { x: sum.x + bias.x, y: sum.y + bias.y };
        },
        { x: 0, y: 0 },
      );
      const desiredVx = ((dx / targetDistance) * config.followerSpeed + signalBias.x * 0.55 + memoryBias.x * 0.38 + longRangeBias.x * 0.45) * adaptation.speed * quorumMultiplier * biofilmMultiplier;
      const desiredVy = ((dy / targetDistance) * config.followerSpeed + signalBias.y * 0.55 + memoryBias.y * 0.38 + longRangeBias.y * 0.45) * adaptation.speed * quorumMultiplier * biofilmMultiplier;
      const response = 1 - Math.pow(this.quorumActive ? 0.0005 : 0.02, dt);

      cell.vx += (desiredVx - cell.vx) * response;
      cell.vy += (desiredVy - cell.vy) * response;
      this.moveCell(cell, dt);
    });
  }

  private moveCell(cell: CellState, dt: number): void {
    cell.x = clamp(cell.x + cell.vx * dt, WORLD.padding, WORLD.width - WORLD.padding);
    cell.y = clamp(cell.y + cell.vy * dt, WORLD.padding, WORLD.height - WORLD.padding);
  }

  private updatePredators(dt: number): void {
    this.predators.forEach((predator) => {
      predator.attackCooldown = Math.max(0, predator.attackCooldown - dt);

      const scentDirection = this.sampleChemicalGradient(predator);
      const target = this.closestCell(predator, 260);
      let desiredVx = scentDirection.x * 74;
      let desiredVy = scentDirection.y * 74;

      if (target) {
        const dx = target.x - predator.x;
        const dy = target.y - predator.y;
        const targetDistance = Math.max(length(dx, dy), 0.001);
        if (targetDistance < 130) {
          const targetBias = clamp((130 - targetDistance) / 130, 0.05, 0.22);
          desiredVx += (dx / targetDistance) * 20 * targetBias;
          desiredVy += (dy / targetDistance) * 20 * targetBias;
        }
      }

      const drift = Math.sin(this.currentTime * 1.4 + predator.id * 0.8) * 8;
      const crossDrift = Math.cos(this.currentTime * 0.95 + predator.id * 0.6) * 7;
      desiredVx += drift;
      desiredVy += crossDrift;

      predator.vx += (desiredVx - predator.vx) * (1 - Math.pow(0.14, dt));
      predator.vy += (desiredVy - predator.vy) * (1 - Math.pow(0.14, dt));

      const speed = Math.min(length(predator.vx, predator.vy), 72);
      predator.vx = (predator.vx / Math.max(1, length(predator.vx, predator.vy))) * speed;
      predator.vy = (predator.vy / Math.max(1, length(predator.vx, predator.vy))) * speed;

      predator.x += predator.vx * dt;
      predator.y += predator.vy * dt;

      if (predator.x < 16 || predator.x > WORLD.width - 16) predator.vx *= -1;
      if (predator.y < 16 || predator.y > WORLD.height - 16) predator.vy *= -1;
      predator.x = clamp(predator.x, 16, WORLD.width - 16);
      predator.y = clamp(predator.y, 16, WORLD.height - 16);
    });
  }

  private resolveNutrientCollisions(): void {
    for (let nutrientIndex = this.nutrients.length - 1; nutrientIndex >= 0; nutrientIndex -= 1) {
      const nutrient = this.nutrients[nutrientIndex];
      const eater = this.cells.find((cell) => distance(cell, nutrient) < cell.radius + nutrient.radius + 3);
      if (!eater) continue;

      const yieldMultiplier = ROLE_CONFIG[eater.role].nutrientYield * ADAPTATION_CONFIG[eater.adaptation].nutrientYield;
      const gainedMatter = nutrient.value * yieldMultiplier;
      this.matter += gainedMatter;
      this.totalMatterCollected += gainedMatter;
      this.energy = Math.min(ECONOMY.maxEnergy, this.energy + nutrient.value * 2.35 * yieldMultiplier);
      this.events.push({ type: 'nutrient-collected', x: nutrient.x, y: nutrient.y, value: gainedMatter });
      this.nutrients.splice(nutrientIndex, 1);
    }
  }

  private resolvePredatorAttacks(): void {
    this.predators.forEach((predator) => {
      if (predator.attackCooldown > 0) return;
      const victim = this.cells.find((cell) => distance(cell, predator) < cell.radius + predator.radius - 1);
      if (!victim || victim.invulnerableUntil > this.currentTime) return;

      const builderProtection = this.biofilm ? this.buildersNear(victim, 118) : 0;
      const reduction = clamp(builderProtection * 0.22 + (this.biofilm ? 0.28 : 0), 0, 0.72);
      const damage = 58 * (1 - reduction) * ADAPTATION_CONFIG[victim.adaptation].damageTaken;
      victim.health -= damage;
      this.events.push({ type: 'predator-attack', x: victim.x, y: victim.y });
      victim.invulnerableUntil = this.currentTime + 0.65;
      predator.attackCooldown = 0.9;
      predator.vx *= -1.45;
      predator.vy *= -1.45;

      if (victim.health <= 0) {
        this.removeCell(victim, 'Uma célula foi consumida por um predador.');
      } else if (reduction >= 0.5) {
        this.pushMessage('A matriz do biofilme absorveu parte do ataque.', 1300);
      }
    });
  }

  private updateEconomy(dt: number): void {
    const roleDrain = this.cells.reduce(
      (sum, cell) => sum + ROLE_CONFIG[cell.role].energyDrain * ADAPTATION_CONFIG[cell.adaptation].energyDrain,
      0,
    );
    const movementCost = this.leader ? length(this.leader.vx, this.leader.vy) / 600 : 0;
    this.energy -= dt * (roleDrain * ECONOMY.baseEnergyDrainPerCellSecond + movementCost);

    if (this.biofilm) {
      const builderCount = this.roleCounts.builder;
      this.matter -= dt * builderCount * ECONOMY.biofilmMatterPerBuilderSecond;
      if (this.matter <= 0) {
        this.matter = 0;
        this.biofilm = false;
        this.pushMessage('O biofilme foi disperso por falta de matéria.', 2800);
      }
    }

    this.energy = Math.max(0, this.energy);
    if (this.energy <= 0) this.metabolicCollapse();
  }

  private updateSpawning(dt: number): void {
    this.nutrientSpawnTimer += dt;
    if (this.nutrientSpawnTimer >= 0.72 && this.nutrients.length < 96) {
      this.nutrientSpawnTimer = 0;
      this.spawnNutrient();
    }

    this.predatorSpawnTimer += dt;
    if (this.predatorSpawnTimer >= 14 && this.predators.length < 5) {
      this.predatorSpawnTimer = 0;
      this.spawnPredator();
    }

    if (this.phase === 'Célula') return;
    this.rivalSpawnTimer += dt;
    if (this.rivalSpawnTimer >= 11 && this.rivals.length < 4) {
      this.rivalSpawnTimer = 0;
      this.spawnRivalNear(WORLD.width / 2, WORLD.height / 2, 720);
      this.pushMessage('Uma segunda linhagem rival começou a explorar o ambiente.', 3400);
    }
  }

  private metabolicCollapse(): void {
    const victim = [...this.cells].reverse().find((cell) => !cell.isLeader) ?? this.leader;
    if (!victim) return;
    this.removeCell(victim, 'Colapso metabólico: a célula com menor suporte foi perdida.');
    if (!this.gameOver) this.energy = 22;
  }

  private removeCell(cell: CellState, message: string): void {
    const index = this.cells.findIndex((candidate) => candidate.id === cell.id);
    if (index < 0) return;

    this.cells.splice(index, 1);
    this.events.push({ type: 'cell-death', x: cell.x, y: cell.y, role: cell.role });
    this.pushMessage(message, 2100);

    if (cell.isLeader && this.cells.length > 0) this.cells[0].isLeader = true;
    if (this.cells.length === 0) {
      this.gameOver = true;
      this.biofilm = false;
      const reason = 'A linhagem foi extinta.';
      this.events.push({ type: 'game-over', reason });
    }
  }

  private checkPhaseChange(): void {
    const phase = this.phase;
    if (phase === this.previousPhase) return;
    this.previousPhase = phase;
    this.events.push({ type: 'phase', phase });

    if (phase === 'Linhagem') {
      this.pushMessage('Fase Linhagem: use 1, 2 e 3 para especializar novas células.', 3800);
    } else if (phase === 'Colônia') {
      this.pushMessage('Fase Colônia: construtoras podem sustentar um biofilme defensivo.', 4200);
    } else if (phase === 'Rede') {
      this.pushMessage('Fase Rede: múltiplas colônias passam a coordenar sinais, memória e competição.', 4600);
    }
  }

  private checkObjectives(dt: number): void {
    if (this.objectiveIndex === 0 && this.totalMatterCollected >= 40) {
      this.objectiveIndex = 1;
      this.pushMessage('Objetivo concluído. Agora crie 2 exploradoras e 2 construtoras.', 4000);
    }

    const counts = this.roleCounts;
    if (this.objectiveIndex === 1 && counts.explorer >= 2 && counts.builder >= 2) {
      this.objectiveIndex = 2;
      this.pushMessage('Divisão de trabalho estabelecida. Estabilize 10 células.', 4000);
    }

    if (this.objectiveIndex === 2) {
      if (this.cells.length >= 10 && this.energy >= 18) {
        this.stableColonyTime += dt;
      } else {
        this.stableColonyTime = Math.max(0, this.stableColonyTime - dt * 0.65);
      }

      if (this.stableColonyTime >= 20) {
        this.objectiveIndex = 3;
        this.victory = true;
        this.events.push({ type: 'victory' });
        this.pushMessage('Primeira colônia estabilizada. O ciclo pode continuar livremente.', 6000);
      }
    }
  }

  private spawnCell(x: number, y: number, role: CellRole, adaptation: Adaptation, isLeader: boolean): CellState {
    const config = ROLE_CONFIG[role];
    const cell: CellState = {
      id: this.nextId++,
      x: clamp(x, WORLD.padding, WORLD.width - WORLD.padding),
      y: clamp(y, WORLD.padding, WORLD.height - WORLD.padding),
      vx: 0,
      vy: 0,
      radius: config.radius * ADAPTATION_CONFIG[adaptation].radius,
      health: 100,
      role,
      adaptation,
      isLeader,
      invulnerableUntil: 0,
    };
    this.cells.push(cell);
    return cell;
  }

  private spawnNutrient(): void {
    const value = this.randomRange(3, 8);
    this.nutrients.push({
      id: this.nextId++,
      x: this.randomRange(50, WORLD.width - 50),
      y: this.randomRange(50, WORLD.height - 50),
      radius: 4 + value * 0.48,
      value,
    });
  }

  private spawnNutrientNear(x: number, y: number, maxDistance: number): void {
    const value = this.randomRange(3.5, 8.5);
    const angle = this.randomRange(0, Math.PI * 2);
    const distanceFromCenter = this.randomRange(90, maxDistance);
    this.nutrients.push({
      id: this.nextId++,
      x: clamp(x + Math.cos(angle) * distanceFromCenter, 50, WORLD.width - 50),
      y: clamp(y + Math.sin(angle) * distanceFromCenter, 50, WORLD.height - 50),
      radius: 5 + value * 0.58,
      value,
    });
  }

  private spawnPredator(): void {
    const angle = this.randomRange(0, Math.PI * 2);
    this.predators.push({
      id: this.nextId++,
      x: this.randomRange(100, WORLD.width - 100),
      y: this.randomRange(100, WORLD.height - 100),
      vx: Math.cos(angle) * this.randomRange(28, 52),
      vy: Math.sin(angle) * this.randomRange(28, 52),
      radius: 30,
      attackCooldown: this.randomRange(0, 0.8),
    });
  }

  private spawnPredatorNear(x: number, y: number, distanceFromCenter: number): void {
    const angle = this.randomRange(0, Math.PI * 2);
    const heading = angle + Math.PI + this.randomRange(-0.4, 0.4);
    this.predators.push({
      id: this.nextId++,
      x: clamp(x + Math.cos(angle) * distanceFromCenter, 80, WORLD.width - 80),
      y: clamp(y + Math.sin(angle) * distanceFromCenter, 80, WORLD.height - 80),
      vx: Math.cos(heading) * 42,
      vy: Math.sin(heading) * 42,
      radius: 32,
      attackCooldown: 1.4,
    });
  }

  private spawnRivalNear(x: number, y: number, distanceFromCenter: number): void {
    const angle = this.randomRange(0, Math.PI * 2);
    const heading = angle + this.randomRange(-0.15, 0.15);
    this.rivals.push({
      id: this.nextId++,
      x: clamp(x + Math.cos(angle) * distanceFromCenter, 80, WORLD.width - 80),
      y: clamp(y + Math.sin(angle) * distanceFromCenter, 80, WORLD.height - 80),
      vx: Math.cos(heading) * 42,
      vy: Math.sin(heading) * 42,
      radius: 18,
      health: 42,
      intent: 'explore',
      cooldown: 0,
    });
  }

  private removeRival(rival: RivalCellState): void {
    const index = this.rivals.findIndex((candidate) => candidate.id === rival.id);
    if (index < 0) return;
    this.rivals.splice(index, 1);
  }

  private spawnColony(x: number, y: number, size: number, kind: 'host' | 'guest' | 'neutral'): void {
    this.colonies.push({
      id: this.nextId++,
      x: clamp(x, WORLD.padding + 80, WORLD.width - WORLD.padding - 80),
      y: clamp(y, WORLD.padding + 80, WORLD.height - WORLD.padding - 80),
      size,
      kind,
      energy: 120,
      radius: 48 + size * 3.2,
    });
  }

  private updateRivals(dt: number): void {
    if (this.phase === 'Célula') {
      this.rivals.splice(0);
      return;
    }

    this.rivals.forEach((rival) => {
      rival.cooldown = Math.max(0, rival.cooldown - dt);
      const threats = this.cells.filter((cell) => distance(cell, rival) < 320);
      const target = selectRivalTarget(rival, threats, this.nutrients, {
        width: WORLD.width,
        height: WORLD.height,
        padding: WORLD.padding,
      });
      const dx = target.x - rival.x;
      const dy = target.y - rival.y;
      const distanceToTarget = Math.max(length(dx, dy), 0.001);
      const fear = threats.length > 0 ? 1.4 : 0.2;
      const desiredVx = (dx / distanceToTarget) * (72 + fear * 26);
      const desiredVy = (dy / distanceToTarget) * (72 + fear * 26);
      rival.vx += (desiredVx - rival.vx) * (1 - Math.pow(0.11, dt));
      rival.vy += (desiredVy - rival.vy) * (1 - Math.pow(0.11, dt));

      const speed = Math.min(length(rival.vx, rival.vy), 86);
      rival.vx = (rival.vx / Math.max(1, length(rival.vx, rival.vy))) * speed;
      rival.vy = (rival.vy / Math.max(1, length(rival.vx, rival.vy))) * speed;
      rival.x = clamp(rival.x + rival.vx * dt, WORLD.padding, WORLD.width - WORLD.padding);
      rival.y = clamp(rival.y + rival.vy * dt, WORLD.padding, WORLD.height - WORLD.padding);

      if (rival.x < 28 || rival.x > WORLD.width - 28) rival.vx *= -1;
      if (rival.y < 28 || rival.y > WORLD.height - 28) rival.vy *= -1;

      if (threats.length > 0) {
        rival.intent = 'disperse';
      } else if (distanceToTarget < 90) {
        rival.intent = 'defend';
      } else {
        rival.intent = 'explore';
      }
    });
  }

  private resolveRivalContacts(): void {
    this.rivals.forEach((rival) => {
      const contact = this.cells.find((cell) => distance(cell, rival) < cell.radius + rival.radius - 2);
      if (!contact || rival.cooldown > 0) return;
      contact.health -= 8 * ADAPTATION_CONFIG[contact.adaptation].damageTaken;
      rival.health -= 6;
      rival.cooldown = 0.85;
      if (contact.health <= 0) {
        this.removeCell(contact, 'Uma célula da linhagem foi perdida em competição com uma rival.');
      }
      if (rival.health <= 0) {
        this.removeRival(rival);
      }
    });
  }

  private updateColonies(dt: number): void {
    this.colonies.forEach((colony) => {
      colony.energy = Math.max(0, colony.energy - dt * 0.12);
      colony.radius = 48 + colony.size * 3.2;
      const otherColonies = this.colonies.filter((candidate) => candidate.id !== colony.id);
      otherColonies.forEach((other) => {
        const interaction = resolveColonyInteraction(colony, other);
        if (interaction.relation === 'ignore') return;
        colony.x += interaction.bias.x * dt * 24;
        colony.y += interaction.bias.y * dt * 24;
      });
      colony.x = clamp(colony.x, WORLD.padding + 80, WORLD.width - WORLD.padding - 80);
      colony.y = clamp(colony.y, WORLD.padding + 80, WORLD.height - WORLD.padding - 80);
    });
  }

  private updateLocalSignals(dt: number): void {
    this.localSignals.forEach((signal) => {
      signal.strength *= 0.985;
    });
    this.localSignals = this.localSignals.filter((signal) => signal.strength > 0.12);

    this.memoryTraces.forEach((trace) => {
      trace.ttl -= dt;
      trace.strength *= 0.992;
    });
    this.memoryTraces = this.memoryTraces.filter((trace) => trace.ttl > 0.12 && trace.strength > 0.12);

    if (this.phase !== 'Colônia' && this.phase !== 'Rede') return;
    if (Math.random() < 0.007) {
      const leader = this.leader;
      if (leader) {
        const kind = Math.random() < 0.5 ? 'explore' : 'gather';
        this.localSignals.push({
          x: leader.x + this.randomRange(-180, 180),
          y: leader.y + this.randomRange(-180, 180),
          kind,
          radius: 220,
          strength: 1.4,
          ttl: 5,
        });
        this.events.push({ type: 'policy', x: leader.x, y: leader.y, kind });
      }
    }

    if (Math.random() < 0.004 && this.nutrients.length > 0) {
      const nutrient = this.nutrients[Math.floor(Math.random() * this.nutrients.length)];
      this.memoryTraces.push({
        id: this.nextId++,
        x: nutrient.x,
        y: nutrient.y,
        kind: 'resource',
        radius: 180,
        strength: 1.2,
        ttl: 8,
      });
    }

    if (this.predators.length > 0 && Math.random() < 0.003) {
      const predator = this.predators[Math.floor(Math.random() * this.predators.length)];
      this.memoryTraces.push({
        id: this.nextId++,
        x: predator.x,
        y: predator.y,
        kind: 'danger',
        radius: 170,
        strength: 1.05,
        ttl: 6,
      });
    }
  }

  private updateChemicalTrails(dt: number): void {
    this.chemicalTrails.forEach((trail) => {
      trail.ttl -= dt * 1.45;
      trail.intensity *= 0.985;
    });
    this.chemicalTrails = this.chemicalTrails.filter((trail) => trail.ttl > 0 && trail.intensity > 0.08);
  }

  private emitChemicalTrails(): void {
    this.cells.forEach((cell) => {
      const isLeader = cell.isLeader;
      const baseIntensity = isLeader ? 2.4 : cell.role === 'explorer' ? 1.05 : cell.role === 'builder' ? 0.72 : 0.56;
      const puffCount = isLeader ? 4 : 2;
      const ttl = isLeader ? 2.1 : 1.2;
      const radius = isLeader ? 150 : 100;
      for (let i = 0; i < puffCount; i += 1) {
        this.chemicalTrails.push({
          x: cell.x + this.randomRange(-7, 7),
          y: cell.y + this.randomRange(-7, 7),
          intensity: baseIntensity + this.randomRange(0.04, 0.16),
          ttl,
          radius,
        });
      }
    });
  }

  private sampleChemicalGradient(predator: PredatorState): Vec2 {
    const heading = length(predator.vx, predator.vy) > 0.001 ? { x: predator.vx / length(predator.vx, predator.vy), y: predator.vy / length(predator.vx, predator.vy) } : { x: 1, y: 0 };
    const side = { x: -heading.y, y: heading.x };

    let bestTrail: ChemicalTrail | undefined;
    let bestScore = -1;
    this.chemicalTrails.forEach((trail) => {
      const dist = distance(predator, trail);
      if (dist > 260) return;
      const score = trail.intensity * (1 - dist / 260) * (0.5 + trail.ttl / 2.1);
      if (score > bestScore) {
        bestScore = score;
        bestTrail = trail;
      }
    });

    if (bestTrail) {
      const dx = bestTrail.x - predator.x;
      const dy = bestTrail.y - predator.y;
      const len = Math.max(length(dx, dy), 0.001);
      const follow = { x: dx / len, y: dy / len };
      const drift = Math.sin(this.currentTime * 1.2 + predator.id * 0.7) * 0.16;
      return {
        x: follow.x + side.x * drift + heading.x * 0.08,
        y: follow.y + side.y * drift + heading.y * 0.08,
      };
    }

    const wander = Math.sin(this.currentTime * 1.35 + predator.id) * 0.18;
    return {
      x: heading.x + side.x * wander,
      y: heading.y + side.y * wander,
    };
  }

  private closestNutrient(origin: Vec2, maxDistance: number): NutrientState | undefined {
    let result: NutrientState | undefined;
    let bestDistance = maxDistance;
    this.nutrients.forEach((nutrient) => {
      const currentDistance = distance(origin, nutrient);
      if (currentDistance < bestDistance) {
        bestDistance = currentDistance;
        result = nutrient;
      }
    });
    return result;
  }

  private closestCell(origin: Vec2, maxDistance: number): CellState | undefined {
    let result: CellState | undefined;
    let bestDistance = maxDistance;
    this.cells.forEach((cell) => {
      const currentDistance = distance(origin, cell);
      if (currentDistance < bestDistance) {
        bestDistance = currentDistance;
        result = cell;
      }
    });
    return result;
  }

  private buildersNear(origin: Vec2, radius: number): number {
    return this.cells.filter((cell) => cell.role === 'builder' && distance(cell, origin) <= radius).length;
  }

  private checkRole(role: CellRole): string {
    return role;
  }

  private roleLabel(role: CellRole): string {
    const labels: Record<CellRole, string> = {
      generalist: 'generalista',
      explorer: 'exploradora',
      builder: 'construtora',
    };
    return labels[this.checkRole(role) as CellRole];
  }

  private adaptationLabel(adaptation: Adaptation): string {
    const labels: Record<Adaptation, string> = {
      motile: 'motilidade alta',
      efficient: 'metabolismo eficiente',
      resistant: 'membrana resistente',
    };
    return labels[adaptation];
  }

  private rollAdaptation(parent: Adaptation): Adaptation {
    const roll = Math.random();
    if (roll < 0.62) return this.selectedAdaptation;
    if (roll < 0.88) return parent;
    const alternatives: Adaptation[] = ['motile', 'efficient', 'resistant'];
    return alternatives[Math.floor(Math.random() * alternatives.length)];
  }

  private pushMessage(text: string, duration = 2500): void {
    this.events.push({ type: 'message', text, duration });
  }

  private randomRange(min: number, max: number): number {
    return min + Math.random() * (max - min);
  }
}
