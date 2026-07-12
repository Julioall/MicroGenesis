import Phaser from 'phaser';
import { ROLE_CONFIG, WORLD } from '../domain/config';
import { Simulation } from '../domain/Simulation';
import type { Adaptation, CellRole, CellState, NutrientState, PredatorState, SimulationEvent } from '../domain/model';
import { HudController } from '../ui/HudController';

type CellView = {
  container: Phaser.GameObjects.Container;
  aura: Phaser.GameObjects.Arc;
  selection: Phaser.GameObjects.Arc;
  membrane: Phaser.GameObjects.Ellipse;
  cytoplasm: Phaser.GameObjects.Ellipse;
  core: Phaser.GameObjects.Arc;
  organelles: Phaser.GameObjects.Arc[];
  health: Phaser.GameObjects.Arc;
};

type NutrientView = {
  field: Phaser.GameObjects.Arc;
  glow: Phaser.GameObjects.Arc;
  core: Phaser.GameObjects.Arc;
  spark: Phaser.GameObjects.Arc;
};

type PredatorView = {
  aura: Phaser.GameObjects.Arc;
  body: Phaser.GameObjects.Arc;
  inner: Phaser.GameObjects.Arc;
  core: Phaser.GameObjects.Arc;
  eye: Phaser.GameObjects.Arc;
};

type RivalView = {
  aura: Phaser.GameObjects.Arc;
  body: Phaser.GameObjects.Arc;
  core: Phaser.GameObjects.Arc;
  marker: Phaser.GameObjects.Arc;
};

type ColonyView = {
  aura: Phaser.GameObjects.Arc;
  body: Phaser.GameObjects.Ellipse;
  core: Phaser.GameObjects.Arc;
  label: Phaser.GameObjects.Text;
};

type AmbientMote = {
  object: Phaser.GameObjects.Arc;
  vx: number;
  vy: number;
  phase: number;
};

const ROLE_COLORS: Record<CellRole, number> = {
  generalist: 0x7dffe2,
  explorer: 0x74cfff,
  builder: 0xff76bd,
};

const ADAPTATION_STROKES: Record<Adaptation, number> = {
  motile: 0x8ee8ff,
  efficient: 0xc8ff7a,
  resistant: 0xffca78,
};


export class GameScene extends Phaser.Scene {
  private simulation = new Simulation();
  private hud!: HudController;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private cellViews = new Map<number, CellView>();
  private nutrientViews = new Map<number, NutrientView>();
  private predatorViews = new Map<number, PredatorView>();
  private rivalViews = new Map<number, RivalView>();
  private colonyViews = new Map<number, ColonyView>();
  private matrixViews = new Map<number, Phaser.GameObjects.Arc>();
  private ambientMotes: AmbientMote[] = [];
  private environment!: Phaser.GameObjects.Graphics;
  private guidance!: Phaser.GameObjects.Graphics;
  private dangerField!: Phaser.GameObjects.Graphics;
  private policyField!: Phaser.GameObjects.Graphics;
  private memoryField!: Phaser.GameObjects.Graphics;
  private colonyNetwork!: Phaser.GameObjects.Graphics;
  private trailTimer = 0;

  constructor() {
    super('game');
  }


  create(): void {
    this.cameras.main.setBackgroundColor('#08242a');
    this.cameras.main.setBounds(0, 0, WORLD.width, WORLD.height);
    this.cameras.main.setZoom(1.52);
    this.cameras.main.setDeadzone(170, 110);

    this.environment = this.add.graphics().setDepth(-20);
    this.dangerField = this.add.graphics().setDepth(-2);
    this.policyField = this.add.graphics().setDepth(2);
    this.memoryField = this.add.graphics().setDepth(1.5);
    this.colonyNetwork = this.add.graphics().setDepth(1.2);
    this.guidance = this.add.graphics().setDepth(4);
    this.drawEnvironment();
    this.createAmbientMotes();

    this.cursors = this.input.keyboard!.createCursorKeys();
    this.keys = this.input.keyboard!.addKeys('W,A,S,D,Q,B,R,P,ONE,TWO,THREE,FOUR,FIVE,SIX,SPACE') as Record<string, Phaser.Input.Keyboard.Key>;

    this.hud = new HudController({
      onSelectRole: (role) => this.simulation.setSelectedRole(role),
      onSelectAdaptation: (adaptation) => this.simulation.setSelectedAdaptation(adaptation),
      onDivide: () => this.simulation.divide(),
      onQuorum: () => this.simulation.emitQuorum(),
      onBiofilm: () => this.simulation.toggleBiofilm(),
      onPause: () => this.simulation.togglePause(),
      onRestart: () => this.restartSimulation(),
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.simulation.paused || this.simulation.gameOver) return;
      const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.simulation.setMoveTarget(worldPoint.x, worldPoint.y);
      this.renderMoveTarget(worldPoint.x, worldPoint.y);
    });

    this.syncViews(0);
    this.followLeader();
    this.hud.update(this.simulation.snapshot());
    this.processEvents();
  }

  update(time: number, delta: number): void {
    this.handleKeyboard();
    const direction = this.readMovement();
    this.simulation.setMovement(direction.x, direction.y);
    this.simulation.update(delta / 1000, time / 1000);

    this.updateAmbientMotes(delta / 1000, time / 1000);
    this.updateCameraAndTrail(delta / 1000, time / 1000);
    this.syncViews(time / 1000);
    this.renderGuidance(time / 1000);
    this.renderDangerField(time / 1000);
    this.renderPolicyField(time / 1000);
    this.renderMemoryField(time / 1000);
    this.renderColonyNetwork(time / 1000);
    this.hud.update(this.simulation.snapshot());
    this.processEvents();
  }

  private handleKeyboard(): void {
    if (Phaser.Input.Keyboard.JustDown(this.keys.SPACE)) this.simulation.divide();
    if (Phaser.Input.Keyboard.JustDown(this.keys.Q)) this.simulation.emitQuorum();
    if (Phaser.Input.Keyboard.JustDown(this.keys.B)) this.simulation.toggleBiofilm();
    if (Phaser.Input.Keyboard.JustDown(this.keys.P)) this.simulation.togglePause();
    if (Phaser.Input.Keyboard.JustDown(this.keys.R)) this.restartSimulation();
    if (Phaser.Input.Keyboard.JustDown(this.keys.ONE)) this.simulation.setSelectedRole('generalist');
    if (Phaser.Input.Keyboard.JustDown(this.keys.TWO)) this.simulation.setSelectedRole('explorer');
    if (Phaser.Input.Keyboard.JustDown(this.keys.THREE)) this.simulation.setSelectedRole('builder');
    if (Phaser.Input.Keyboard.JustDown(this.keys.FOUR)) this.simulation.setSelectedAdaptation('motile');
    if (Phaser.Input.Keyboard.JustDown(this.keys.FIVE)) this.simulation.setSelectedAdaptation('efficient');
    if (Phaser.Input.Keyboard.JustDown(this.keys.SIX)) this.simulation.setSelectedAdaptation('resistant');
  }

  private readMovement(): { x: number; y: number } {
    return {
      x: Number(this.cursors.right.isDown || this.keys.D.isDown) - Number(this.cursors.left.isDown || this.keys.A.isDown),
      y: Number(this.cursors.down.isDown || this.keys.S.isDown) - Number(this.cursors.up.isDown || this.keys.W.isDown),
    };
  }

  private syncViews(time: number): void {
    this.syncCellViews(time);
    this.syncNutrientViews(time);
    this.syncPredatorViews(time);
    this.syncRivalViews(time);
    this.syncColonyViews(time);
    this.syncMatrixViews(time);
  }

  private syncCellViews(time: number): void {
    const activeIds = new Set(this.simulation.cells.map((cell) => cell.id));
    this.cellViews.forEach((view, id) => {
      if (!activeIds.has(id)) {
        view.container.destroy(true);
        this.cellViews.delete(id);
      }
    });

    this.simulation.cells.forEach((cell, index) => {
      const view = this.cellViews.get(cell.id) ?? this.createCellView(cell);
      const pulse = 1 + Math.sin(time * 2.4 + index * 0.7) * 0.03;
      const drift = Math.sin(time * 0.8 + cell.id * 0.18) * 0.035;

      view.container.setPosition(cell.x, cell.y);
      view.container.setRotation(drift);
      view.container.setScale(pulse, pulse);
      view.aura.setScale(0.9 + Math.sin(time * 1.6 + index) * 0.04);
      view.aura.setAlpha(cell.isLeader ? 0.18 : 0.09);
      view.selection.setVisible(cell.isLeader).setRotation(time * 0.18);
      view.membrane.setFillStyle(ROLE_COLORS[cell.role], cell.invulnerableUntil > time ? 0.2 : 0.32);
      view.membrane.setStrokeStyle(cell.isLeader ? 2.2 : 1.4, cell.isLeader ? 0xdffff3 : ADAPTATION_STROKES[cell.adaptation], cell.isLeader ? 0.55 : 0.42);
      view.cytoplasm.setFillStyle(0x0c1e24, cell.invulnerableUntil > time ? 0.16 : 0.24);
      view.core.setFillStyle(cell.isLeader ? 0x9fffe3 : 0x5aa989, cell.isLeader ? 0.9 : 0.7);
      view.organelles.forEach((organelle, organelleIndex) => {
        const orbit = time * (0.42 + organelleIndex * 0.11) + organelleIndex * 2.1 + cell.id;
        organelle.setPosition(Math.cos(orbit) * cell.radius * 0.48, Math.sin(orbit) * cell.radius * 0.3);
      });
      view.health.setVisible(cell.health < 99);
      view.health.setScale(Math.max(0.08, cell.health / 100), 1);
    });
  }

  private createCellView(cell: CellState): CellView {
    const roleShape = cell.role === 'explorer' ? { width: 2.72, height: 1.55 } : cell.role === 'builder' ? { width: 2.48, height: 2.02 } : { width: 2.55, height: 1.82 };
    const width = cell.radius * roleShape.width;
    const height = cell.radius * roleShape.height;
    const aura = this.add.circle(0, 0, cell.radius * 1.28, ROLE_COLORS[cell.role], 0.08)
      .setStrokeStyle(0.8, 0x7ff5d7, 0.16);
    const selection = this.add.circle(0, 0, cell.radius * 1.16, 0x000000, 0)
      .setStrokeStyle(0.9, 0xdffff3, 0.22);
    const membrane = this.add.ellipse(0, 0, width, height, ROLE_COLORS[cell.role], 0.56)
      .setStrokeStyle(cell.isLeader ? 2.2 : 1.4, 0xdffff3, 0.36);
    const cytoplasm = this.add.ellipse(0, 0, width * 0.72, height * 0.62, 0x0e2430, 0.36)
      .setStrokeStyle(1, 0x74f7d1, 0.12);
    const core = this.add.circle(0, 0, Math.max(2.6, cell.radius * 0.16), 0x5aa989, 0.9)
      .setStrokeStyle(0.8, 0xdffff3, 0.2);
    const organelleColor = cell.adaptation === 'resistant' ? 0xffca78 : cell.adaptation === 'motile' ? 0x74cfff : 0x9bd77a;
    const organelles = [
      this.add.circle(0, 0, Math.max(1.1, cell.radius * 0.08), organelleColor, 0.82),
      this.add.circle(0, 0, Math.max(0.9, cell.radius * 0.06), organelleColor, 0.62),
      this.add.circle(0, 0, Math.max(0.7, cell.radius * 0.04), 0xdffff3, 0.46),
    ];
    organelles.forEach((organelle) => organelle.setVisible(false));
    const health = this.add.circle(-width * 0.36, -height * 0.62, 2.2, 0xf4f4b7, 0.9).setOrigin(0, 0.5);
    const container = this.add.container(cell.x, cell.y, [aura, selection, membrane, cytoplasm, ...organelles, core, health]).setDepth(3);
    const view = { container, aura, selection, membrane, cytoplasm, core, organelles, health };
    this.cellViews.set(cell.id, view);
    return view;
  }

  private syncNutrientViews(time: number): void {
    const activeIds = new Set(this.simulation.nutrients.map((nutrient) => nutrient.id));
    this.nutrientViews.forEach((view, id) => {
      if (!activeIds.has(id)) {
        view.field.destroy();
        view.glow.destroy();
        view.core.destroy();
        view.spark.destroy();
        this.nutrientViews.delete(id);
      }
    });

    this.simulation.nutrients.forEach((nutrient, index) => {
      const view = this.nutrientViews.get(nutrient.id) ?? this.createNutrientView(nutrient);
      const pulse = 1 + Math.sin(time * 2.8 + index * 0.3) * 0.12;
      view.field.setPosition(nutrient.x, nutrient.y).setScale(1 + Math.sin(time * 0.9 + index) * 0.05);
      view.glow.setPosition(nutrient.x, nutrient.y).setScale(pulse);
      view.core.setPosition(nutrient.x, nutrient.y).setScale(1 + (pulse - 1) * 0.4);
      view.spark.setPosition(nutrient.x, nutrient.y).setRotation(time * 0.35 + index).setScale(0.86 + pulse * 0.12);
    });
  }

  private createNutrientView(nutrient: NutrientState): NutrientView {
    const field = this.add.circle(nutrient.x, nutrient.y, nutrient.radius * 5.8, 0x8dff77, 0.055)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(-3);
    const glow = this.add.circle(nutrient.x, nutrient.y, nutrient.radius * 2.8, 0xa4ff65, 0.2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(0);
    const core = this.add.circle(nutrient.x, nutrient.y, nutrient.radius * 1.26, 0xc3ff68, 0.98)
      .setStrokeStyle(1.2, 0xe8ffc9, 0.72)
      .setDepth(1);
    const spark = this.add.circle(nutrient.x, nutrient.y, nutrient.radius * 0.72, 0xffffff, 0.88)
      .setDepth(1.1);
    core.setVisible(false);
    spark.setVisible(false);
    const view = { field, glow, core, spark };
    this.nutrientViews.set(nutrient.id, view);
    return view;
  }

  private syncPredatorViews(time: number): void {
    const activeIds = new Set(this.simulation.predators.map((predator) => predator.id));
    this.predatorViews.forEach((view, id) => {
      if (!activeIds.has(id)) {
        view.aura.destroy();
        view.body.destroy();
        view.inner.destroy();
        view.core.destroy();
        view.eye.destroy();
        this.predatorViews.delete(id);
      }
    });

    this.simulation.predators.forEach((predator, index) => {
      const view = this.predatorViews.get(predator.id) ?? this.createPredatorView(predator);
      view.aura.setPosition(predator.x, predator.y).setScale(1 + Math.sin(time * 1.8 + index) * 0.05);
      view.body.setPosition(predator.x, predator.y).setRadius(predator.radius * 0.74).setFillStyle(0x1c2735, 0.9);
      view.inner.setPosition(predator.x, predator.y).setRadius(predator.radius * 0.38).setFillStyle(0x4e7a5f, 0.7);
      view.core.setPosition(predator.x, predator.y).setRadius(Math.max(2.4, predator.radius * 0.13)).setFillStyle(0x0c111a, 0.92);
      view.eye.setPosition(predator.x + Math.cos(Math.atan2(predator.vy, predator.vx)) * predator.radius * 0.28, predator.y + Math.sin(Math.atan2(predator.vy, predator.vx)) * predator.radius * 0.28);
      const pulse = 1 + Math.sin(time * 2.2 + index) * 0.05;
      view.body.setScale(pulse);
      view.inner.setScale(pulse * 0.92);
    });
  }

  private syncRivalViews(time: number): void {
    const activeIds = new Set(this.simulation.rivals.map((rival) => rival.id));
    this.rivalViews.forEach((view, id) => {
      if (!activeIds.has(id)) {
        view.aura.destroy();
        view.body.destroy();
        view.core.destroy();
        view.marker.destroy();
        this.rivalViews.delete(id);
      }
    });

    this.simulation.rivals.forEach((rival, index) => {
      const view = this.rivalViews.get(rival.id) ?? this.createRivalView(rival);
      const pulse = 1 + Math.sin(time * 3.5 + index) * 0.08;
      const hue = rival.intent === 'disperse' ? 0xff7b9d : rival.intent === 'defend' ? 0x4bc3ff : 0x9cdcff;
      view.aura.setPosition(rival.x, rival.y).setScale(pulse);
      view.body.setPosition(rival.x, rival.y).setRadius(rival.radius * 1.2 + Math.sin(time * 2.2 + index) * 1.4);
      view.body.setFillStyle(hue, 0.76);
      view.core.setPosition(rival.x, rival.y).setRadius(Math.max(4, rival.radius * 0.38));
      view.marker.setPosition(rival.x, rival.y).setScale(0.9 + pulse * 0.12);
      view.marker.setStrokeStyle(1.4, hue, 0.7);
    });
  }

  private createPredatorView(predator: PredatorState): PredatorView {
    const aura = this.add.circle(predator.x, predator.y, predator.radius * 1.95, 0x3d4f5d, 0.16)
      .setStrokeStyle(1, 0x6b8d8b, 0.12)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(1.7);
    const body = this.add.circle(predator.x, predator.y, predator.radius * 0.74, 0x1c2735, 0.9)
      .setStrokeStyle(1.4, 0x6c7f8f, 0.5)
      .setDepth(2);
    const inner = this.add.circle(predator.x, predator.y, predator.radius * 0.38, 0x4e7a5f, 0.7)
      .setStrokeStyle(0.8, 0x8bc9ab, 0.28)
      .setDepth(2.05);
    const core = this.add.circle(predator.x, predator.y, Math.max(2.4, predator.radius * 0.13), 0x0c111a, 0.92)
      .setStrokeStyle(0.8, 0x9edac4, 0.24)
      .setDepth(2.1);
    const eye = this.add.circle(predator.x, predator.y, Math.max(2.2, predator.radius * 0.09), 0xf0f4c3, 0.88)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(2.2);
    body.setVisible(false);
    inner.setVisible(false);
    core.setVisible(false);
    eye.setVisible(false);
    const view = { aura, body, inner, core, eye };
    this.predatorViews.set(predator.id, view);
    return view;
  }

  private createRivalView(rival: { id: number; x: number; y: number; radius: number }): RivalView {
    const aura = this.add.circle(rival.x, rival.y, rival.radius * 2.2, 0x5be0ff, 0.16)
      .setStrokeStyle(1.2, 0x8fe9ff, 0.22)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(1.7);
    const body = this.add.circle(rival.x, rival.y, rival.radius * 1.2, 0x4bc3ff, 0.7)
      .setStrokeStyle(2, 0xdcf7ff, 0.9)
      .setDepth(2);
    const core = this.add.circle(rival.x, rival.y, Math.max(4, rival.radius * 0.38), 0x0c2440, 0.95)
      .setStrokeStyle(1.2, 0xaef7ff, 0.45)
      .setDepth(2.1);
    const marker = this.add.circle(rival.x, rival.y, rival.radius * 1.35, 0x000000, 0)
      .setStrokeStyle(1.2, 0x9cdcff, 0.76)
      .setDepth(2.05);
    const view = { aura, body, core, marker };
    this.rivalViews.set(rival.id, view);
    return view;
  }

  private syncColonyViews(time: number): void {
    const activeIds = new Set(this.simulation.colonies.map((colony) => colony.id));
    this.colonyViews.forEach((view, id) => {
      if (!activeIds.has(id)) {
        view.aura.destroy();
        view.body.destroy();
        view.core.destroy();
        view.label.destroy();
        this.colonyViews.delete(id);
      }
    });

    this.simulation.colonies.forEach((colony, index) => {
      const view = this.colonyViews.get(colony.id) ?? this.createColonyView(colony);
      const pulse = 1 + Math.sin(time * 1.4 + index) * 0.08;
      const color = colony.kind === 'host' ? 0x4bc3ff : colony.kind === 'guest' ? 0xff7b9d : 0x8dff77;
      view.aura.setPosition(colony.x, colony.y).setScale(pulse);
      view.body.setPosition(colony.x, colony.y).setScale(colony.radius * 0.9 / 40).setFillStyle(color, 0.18).setStrokeStyle(2, color, 0.55);
      view.core.setPosition(colony.x, colony.y).setRadius(Math.max(6, colony.radius * 0.28)).setFillStyle(color, 0.9);
      view.label.setPosition(colony.x, colony.y - colony.radius * 1.12).setText(colony.kind === 'host' ? 'Hospedeira' : colony.kind === 'guest' ? 'Visitante' : 'Neutra');
      view.label.setAlpha(0.85);
    });
  }

  private createColonyView(colony: { id: number; x: number; y: number; radius: number; kind: string }): ColonyView {
    const color = colony.kind === 'host' ? 0x4bc3ff : colony.kind === 'guest' ? 0xff7b9d : 0x8dff77;
    const aura = this.add.circle(colony.x, colony.y, colony.radius * 1.45, color, 0.1)
      .setStrokeStyle(1.4, color, 0.22)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(1.4);
    const body = this.add.ellipse(colony.x, colony.y, colony.radius * 1.4, colony.radius * 0.8, color, 0.16)
      .setStrokeStyle(2.2, color, 0.55)
      .setDepth(1.6);
    const core = this.add.circle(colony.x, colony.y, Math.max(7, colony.radius * 0.28), color, 0.9)
      .setStrokeStyle(1.2, 0xffffff, 0.46)
      .setDepth(1.7);
    const label = this.add.text(colony.x, colony.y - colony.radius * 1.12, colony.kind === 'host' ? 'Hospedeira' : colony.kind === 'guest' ? 'Visitante' : 'Neutra', {
      fontFamily: 'Bahnschrift, Arial Narrow, sans-serif',
      fontSize: '11px',
      color: '#dffff3',
      stroke: '#07110b',
      strokeThickness: 3,
    }).setOrigin(0.5).setDepth(2.2);
    const view = { aura, body, core, label };
    this.colonyViews.set(colony.id, view);
    return view;
  }

  private syncMatrixViews(time: number): void {
    const builders = this.simulation.biofilm
      ? this.simulation.cells.filter((cell) => cell.role === 'builder')
      : [];
    const activeIds = new Set(builders.map((builder) => builder.id));

    this.matrixViews.forEach((view, id) => {
      if (!activeIds.has(id)) {
        view.destroy();
        this.matrixViews.delete(id);
      }
    });

    builders.forEach((builder, index) => {
      const matrix = this.matrixViews.get(builder.id) ?? this.add.circle(builder.x, builder.y, 68, 0xff5fa2, 0.055)
        .setStrokeStyle(2, 0xff9fc8, 0.17)
        .setDepth(1.5);
      matrix.setPosition(builder.x, builder.y);
      matrix.setScale(1 + Math.sin(time * 1.9 + index) * 0.06);
      this.matrixViews.set(builder.id, matrix);
    });
  }

  private renderGuidance(time: number): void {
    this.guidance.clear();
    const leader = this.simulation.leader;
    if (!leader) return;

    const nearest = this.simulation.nutrients.reduce<NutrientState | undefined>((best, nutrient) => {
      if (!best) return nutrient;
      const current = Phaser.Math.Distance.Between(leader.x, leader.y, nutrient.x, nutrient.y);
      const previous = Phaser.Math.Distance.Between(leader.x, leader.y, best.x, best.y);
      return current < previous ? nutrient : best;
    }, undefined);

    if (!nearest) return;
    const d = Phaser.Math.Distance.Between(leader.x, leader.y, nearest.x, nearest.y);
    if (d > 520 || d < 50) return;

    const dx = nearest.x - leader.x;
    const dy = nearest.y - leader.y;
    const nx = -dy / d;
    const ny = dx / d;
    const alpha = 0.26 + Math.sin(time * 4) * 0.06;
    const steps = Math.max(3, Math.floor(d / 34));
    for (let i = 2; i < steps; i += 1) {
      const progress = i / steps;
      const drift = Math.sin(progress * Math.PI * 3 + time * 2.1) * 9;
      const x = leader.x + dx * progress + nx * drift;
      const y = leader.y + dy * progress + ny * drift;
      const radius = 1.3 + progress * 1.8;
      this.guidance.fillStyle(0xc3ff68, alpha * (0.55 + progress * 0.45));
      this.guidance.fillCircle(x, y, radius);
    }
    this.guidance.lineStyle(1, 0xc3ff68, alpha * 0.34);
    this.guidance.strokeCircle(nearest.x, nearest.y, nearest.radius * 3.2 + Math.sin(time * 3) * 2);
  }

  private renderDangerField(time: number): void {
    this.dangerField.clear();
    const leader = this.simulation.leader;
    if (!leader) return;
    this.simulation.predators.forEach((predator, index) => {
      const distanceToLeader = Phaser.Math.Distance.Between(leader.x, leader.y, predator.x, predator.y);
      if (distanceToLeader > 620) return;
      const intensity = 1 - distanceToLeader / 620;
      const radius = predator.radius * (2.7 + Math.sin(time * 2.4 + index) * 0.16);
      this.dangerField.fillStyle(0xff3155, 0.025 + intensity * 0.05);
      this.dangerField.fillCircle(predator.x, predator.y, radius * 2.2);
      this.dangerField.lineStyle(1.2, 0xff6678, 0.1 + intensity * 0.2);
      this.dangerField.strokeCircle(predator.x, predator.y, radius);
    });
  }

  private renderPolicyField(time: number): void {
    this.policyField.clear();
    if (this.simulation.phase !== 'Colônia' && this.simulation.phase !== 'Rede') return;

    this.simulation['localSignals'].forEach((signal: { x: number; y: number; kind: string; radius: number; strength: number }, index: number) => {
      const alpha = 0.08 + signal.strength * 0.12;
      const color = signal.kind === 'defend' ? 0xff7b9d : signal.kind === 'gather' ? 0x8dff77 : 0x4bc3ff;
      this.policyField.lineStyle(1.2, color, alpha + Math.sin(time * 1.8 + index) * 0.03);
      this.policyField.strokeCircle(signal.x, signal.y, signal.radius * (0.7 + signal.strength * 0.16));
      this.policyField.fillStyle(color, alpha * 0.16);
      this.policyField.fillCircle(signal.x, signal.y, signal.radius * 0.36);
    });
  }

  private renderMemoryField(time: number): void {
    this.memoryField.clear();
    if (this.simulation.phase !== 'Colônia' && this.simulation.phase !== 'Rede') return;

    this.simulation['memoryTraces'].forEach((trace: { x: number; y: number; kind: string; radius: number; strength: number; ttl: number }, index: number) => {
      const alpha = 0.05 + trace.strength * 0.08;
      const color = trace.kind === 'danger' ? 0xff7b9d : trace.kind === 'support' ? 0xffb966 : 0x7dffe2;
      this.memoryField.lineStyle(1, color, alpha + Math.sin(time * 1.3 + index) * 0.02);
      this.memoryField.strokeCircle(trace.x, trace.y, trace.radius * (0.65 + trace.ttl * 0.01));
      this.memoryField.fillStyle(color, alpha * 0.1);
      this.memoryField.fillCircle(trace.x, trace.y, trace.radius * 0.24);
    });
  }

  private renderColonyNetwork(time: number): void {
    this.colonyNetwork.clear();
    if (this.simulation.colonies.length < 2) return;

    this.simulation.colonies.forEach((colony, index) => {
      this.simulation.colonies.slice(index + 1).forEach((other) => {
        const distanceBetween = Phaser.Math.Distance.Between(colony.x, colony.y, other.x, other.y);
        const threshold = 260 + colony.size * 8 + other.size * 8;
        if (distanceBetween > threshold) return;
        const alpha = 0.06 + (1 - distanceBetween / threshold) * 0.16;
        const color = colony.kind === 'host' || other.kind === 'host' ? 0x4bc3ff : 0xff7b9d;
        this.colonyNetwork.lineStyle(1.1, color, alpha + Math.sin(time * 1.1 + index) * 0.02);
        this.colonyNetwork.lineBetween(colony.x, colony.y, other.x, other.y);
      });
    });
  }

  private updateCameraAndTrail(dt: number, time: number): void {
    const phaseZoom = this.simulation.phase === 'Célula' ? 1.52 : this.simulation.phase === 'Linhagem' ? 1.36 : this.simulation.phase === 'Rede' ? 1.08 : 1.2;
    this.cameras.main.setZoom(Phaser.Math.Linear(this.cameras.main.zoom, phaseZoom, Math.min(1, dt * 0.8)));

    const leader = this.simulation.leader;
    if (!leader || this.simulation.paused) return;
    this.trailTimer -= dt;
    const speed = Math.hypot(leader.vx, leader.vy);
    if (speed < 22 || this.trailTimer > 0) return;
    this.trailTimer = 0.075;
    const color = ROLE_COLORS[leader.role];
    const wake = this.add.ellipse(leader.x, leader.y, leader.radius * 1.1, leader.radius * 0.56, color, 0.18)
      .setRotation(Math.atan2(leader.vy, leader.vx))
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(1.8);
    this.tweens.add({
      targets: wake,
      alpha: 0,
      scaleX: 1.8,
      scaleY: 0.45,
      duration: 430,
      ease: 'Sine.Out',
      onComplete: () => wake.destroy(),
    });
  }

  private createAmbientMotes(): void {
    const random = new Phaser.Math.RandomDataGenerator(['microgenesis-motes']);
    for (let i = 0; i < 96; i += 1) {
      const color = random.pick([0x8df7df, 0x71bfc7, 0xb6ff93, 0x8e7db8]);
      const mote = this.add.circle(
        random.between(0, WORLD.width),
        random.between(0, WORLD.height),
        random.realInRange(0.7, 2.1),
        color,
        random.realInRange(0.11, 0.34),
      ).setDepth(-5);
      this.ambientMotes.push({
        object: mote,
        vx: random.realInRange(-5, 8),
        vy: random.realInRange(-8, 4),
        phase: random.realInRange(0, Math.PI * 2),
      });
    }
  }

  private updateAmbientMotes(dt: number, time: number): void {
    this.ambientMotes.forEach((mote, index) => {
      mote.object.x += (mote.vx + Math.sin(time * 0.35 + mote.phase) * 3.5) * dt;
      mote.object.y += (mote.vy + Math.cos(time * 0.28 + mote.phase) * 2.2) * dt;
      if (mote.object.x < 0) mote.object.x += WORLD.width;
      if (mote.object.x > WORLD.width) mote.object.x -= WORLD.width;
      if (mote.object.y < 0) mote.object.y += WORLD.height;
      if (mote.object.y > WORLD.height) mote.object.y -= WORLD.height;
      mote.object.setAlpha(0.11 + (Math.sin(time * 0.8 + index) + 1) * 0.08);
    });
  }

  private renderMoveTarget(x: number, y: number): void {
    const marker = this.add.circle(x, y, 9, 0x000000, 0)
      .setStrokeStyle(1.2, 0x7fdcc6, 0.48)
      .setDepth(7);
    const core = this.add.circle(x, y, 1.8, 0x7fdcc6, 0.8).setDepth(7);
    this.tweens.add({
      targets: marker,
      radius: 26,
      alpha: 0,
      duration: 520,
      ease: 'Sine.Out',
      onComplete: () => marker.destroy(),
    });
    this.tweens.add({
      targets: core,
      alpha: 0,
      scale: 0.2,
      duration: 420,
      onComplete: () => core.destroy(),
    });
  }

  private processEvents(): void {
    this.simulation.drainEvents().forEach((event) => this.handleEvent(event));
  }

  private handleEvent(event: SimulationEvent): void {
    switch (event.type) {
      case 'message':
        this.hud.showMessage(event.text, event.duration);
        break;
      case 'quorum':
        this.renderQuorumPulse(event.x, event.y);
        break;
      case 'cell-born':
        this.renderCellBirth(event.x, event.y, ROLE_COLORS[event.role]);
        break;
      case 'nutrient-collected':
        this.renderNutrientCollection(event.x, event.y, event.value);
        break;
      case 'predator-attack':
        this.renderPredatorHit(event.x, event.y);
        break;
      case 'cell-death':
        this.renderCellDeath(event.x, event.y, ROLE_COLORS[event.role]);
        break;
      case 'phase':
        this.cameras.main.flash(260, 110, 247, 211, false);
        break;
      case 'victory':
        this.hud.showEndState('Primeira colônia estabilizada', 'A divisão de trabalho e a coordenação coletiva foram validadas. É possível continuar jogando ou reiniciar o experimento.');
        break;
      case 'game-over':
        this.hud.showEndState('Linhagem extinta', `${event.reason} Reinicie para tentar outra composição de castas.`);
        break;
    }
    this.followLeader();
  }

  private renderQuorumPulse(x: number, y: number): void {
    const ring = this.add.circle(x, y, 24).setStrokeStyle(4, 0xff70b7, 0.88).setDepth(6);
    this.tweens.add({
      targets: ring,
      radius: 320,
      alpha: 0,
      duration: 950,
      ease: 'Sine.Out',
      onComplete: () => ring.destroy(),
    });
    for (let i = 0; i < 18; i += 1) {
      const angle = (i / 18) * Math.PI * 2;
      const signal = this.add.circle(x, y, 2.2, 0xff9dca, 0.78).setDepth(6);
      this.tweens.add({
        targets: signal,
        x: x + Math.cos(angle) * 230,
        y: y + Math.sin(angle) * 230,
        alpha: 0,
        scale: 0.25,
        duration: 720 + i * 18,
        ease: 'Sine.Out',
        onComplete: () => signal.destroy(),
      });
    }
  }

  private renderCellBirth(x: number, y: number, color: number): void {
    const membrane = this.add.circle(x, y, 8, color, 0.18).setStrokeStyle(2.5, 0xffffff, 0.8).setDepth(7);
    this.tweens.add({
      targets: membrane,
      radius: 54,
      alpha: 0,
      duration: 620,
      ease: 'Back.Out',
      onComplete: () => membrane.destroy(),
    });
    this.cameras.main.flash(90, 145, 255, 210, false);
  }

  private renderNutrientCollection(x: number, y: number, value: number): void {
    for (let i = 0; i < 7; i += 1) {
      const angle = (i / 7) * Math.PI * 2 + Math.random() * 0.35;
      const particle = this.add.circle(x, y, Phaser.Math.FloatBetween(1.5, 3.2), 0xc3ff68, 0.9)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(6);
      this.tweens.add({
        targets: particle,
        x: x + Math.cos(angle) * Phaser.Math.Between(18, 42),
        y: y + Math.sin(angle) * Phaser.Math.Between(18, 42),
        alpha: 0,
        scale: 0.2,
        duration: Phaser.Math.Between(280, 470),
        onComplete: () => particle.destroy(),
      });
    }
    const gain = this.add.text(x, y - 18, `+${Math.max(1, Math.round(value))} ◆`, {
      fontFamily: 'Bahnschrift, Arial Narrow, sans-serif',
      fontSize: '11px',
      color: '#dfff9c',
      stroke: '#07110b',
      strokeThickness: 3,
    }).setOrigin(0.5).setDepth(8);
    this.tweens.add({
      targets: gain,
      y: y - 42,
      alpha: 0,
      duration: 760,
      ease: 'Sine.Out',
      onComplete: () => gain.destroy(),
    });
  }

  private renderPredatorHit(x: number, y: number): void {
    const impact = this.add.circle(x, y, 10, 0xff6678, 0.28).setStrokeStyle(3, 0xffb0bb, 0.92).setDepth(8);
    this.tweens.add({
      targets: impact,
      radius: 46,
      alpha: 0,
      duration: 310,
      onComplete: () => impact.destroy(),
    });
    this.cameras.main.shake(105, 0.0045);
  }

  private renderCellDeath(x: number, y: number, color: number): void {
    for (let i = 0; i < 8; i += 1) {
      const particle = this.add.circle(x, y, Phaser.Math.Between(2, 5), color, 0.8).setDepth(5);
      const angle = (i / 8) * Math.PI * 2;
      this.tweens.add({
        targets: particle,
        x: x + Math.cos(angle) * Phaser.Math.Between(22, 55),
        y: y + Math.sin(angle) * Phaser.Math.Between(22, 55),
        alpha: 0,
        duration: 500,
        onComplete: () => particle.destroy(),
      });
    }
  }

  private restartSimulation(): void {
    this.cellViews.forEach((view) => view.container.destroy(true));
    this.nutrientViews.forEach((view) => {
      view.field.destroy();
      view.glow.destroy();
      view.core.destroy();
      view.spark.destroy();
    });
    this.predatorViews.forEach((view) => {
      view.aura.destroy();
      view.body.destroy();
      view.inner.destroy();
      view.core.destroy();
      view.eye.destroy();
    });
    this.rivalViews.forEach((view) => {
      view.aura.destroy();
      view.body.destroy();
      view.core.destroy();
      view.marker.destroy();
    });
    this.colonyViews.forEach((view) => {
      view.aura.destroy();
      view.body.destroy();
      view.core.destroy();
      view.label.destroy();
    });
    this.matrixViews.forEach((view) => view.destroy());
    this.cellViews.clear();
    this.nutrientViews.clear();
    this.predatorViews.clear();
    this.rivalViews.clear();
    this.colonyViews.clear();
    this.matrixViews.clear();
    this.hud.hideEndState();
    this.simulation.reset();
    this.syncViews(0);
    this.followLeader();
    this.hud.update(this.simulation.snapshot());
    this.processEvents();
  }

  private followLeader(): void {
    const leader = this.simulation.leader;
    if (!leader) return;
    const view = this.cellViews.get(leader.id);
    if (view) {
      this.cameras.main.centerOn(leader.x, leader.y);
      this.cameras.main.startFollow(view.container, true, 0.1, 0.1);
    }
  }

  private drawEnvironment(): void {
    this.environment.clear();
    const random = new Phaser.Math.RandomDataGenerator(['microgenesis-world-v03']);
    this.environment.fillStyle(0x071a1f, 1);
    this.environment.fillRect(0, 0, WORLD.width, WORLD.height);

    for (let i = 0; i < 24; i += 1) {
      const x = random.between(0, WORLD.width);
      const y = random.between(0, WORLD.height);
      const radius = random.between(80, 220);
      const color = random.pick([0x0f2f35, 0x142e4a, 0x153b2c, 0x2f2338]);
      this.environment.fillStyle(color, random.realInRange(0.06, 0.13));
      this.environment.fillCircle(x, y, radius);
      this.environment.lineStyle(random.realInRange(0.8, 1.6), 0x5b9186, random.realInRange(0.03, 0.07));
      this.environment.strokeCircle(x, y, radius * random.realInRange(0.72, 0.94));
    }

    for (let i = 0; i < 180; i += 1) {
      const x = random.between(0, WORLD.width);
      const y = random.between(0, WORLD.height);
      const radius = random.realInRange(0.5, 2.4);
      const color = random.pick([0x6f8f8b, 0x7ca06f, 0x7f5d78, 0x5aa989]);
      this.environment.fillStyle(color, random.realInRange(0.08, 0.2));
      this.environment.fillCircle(x, y, radius);
    }

    for (let strand = 0; strand < 9; strand += 1) {
      const y = random.between(70, WORLD.height - 70);
      const amplitude = random.between(12, 32);
      const frequency = random.realInRange(0.003, 0.008);
      const phase = random.realInRange(0, Math.PI * 2);
      this.environment.lineStyle(random.realInRange(0.8, 1.6), random.pick([0x4ca78f, 0x6e8f99, 0x7b5a7c]), random.realInRange(0.05, 0.1));
      this.environment.beginPath();
      this.environment.moveTo(0, y);
      for (let x = 0; x <= WORLD.width; x += 48) {
        this.environment.lineTo(x, y + Math.sin(x * frequency + phase) * amplitude);
      }
      this.environment.strokePath();
    }

    this.environment.lineStyle(6, 0x0f2429, 0.75);
    this.environment.strokeRect(4, 4, WORLD.width - 8, WORLD.height - 8);
    this.environment.lineStyle(1.4, 0x6ac2a5, 0.12);
    this.environment.strokeRect(18, 18, WORLD.width - 36, WORLD.height - 36);
  }
}
