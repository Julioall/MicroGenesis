import type { Adaptation, CellRole, SimulationSnapshot } from '../domain/model';
import { ADAPTATION_LABELS, ROLE_LABELS } from '../domain/model';

export type HudActions = {
  onSelectRole: (role: CellRole) => void;
  onSelectAdaptation: (adaptation: Adaptation) => void;
  onDivide: () => void;
  onQuorum: () => void;
  onBiofilm: () => void;
  onPause: () => void;
  onRestart: () => void;
};

const byId = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Elemento #${id} não encontrado.`);
  return element as T;
};

export class HudController {
  private readonly energy = byId<HTMLElement>('energy');
  private readonly matter = byId<HTMLElement>('matter');
  private readonly cells = byId<HTMLElement>('cells');
  private readonly phase = byId<HTMLElement>('phase');
  private readonly generalists = byId<HTMLElement>('role-generalist-count');
  private readonly explorers = byId<HTMLElement>('role-explorer-count');
  private readonly builders = byId<HTMLElement>('role-builder-count');
  private readonly objectiveTitle = byId<HTMLElement>('objective-title');
  private readonly objectiveProgress = byId<HTMLElement>('objective-progress');
  private readonly objectiveBar = byId<HTMLElement>('objective-bar');
  private readonly statusBiofilm = byId<HTMLElement>('status-biofilm');
  private readonly statusQuorum = byId<HTMLElement>('status-quorum');
  private readonly message = byId<HTMLElement>('message');
  private readonly endPanel = byId<HTMLElement>('end-panel');
  private readonly endTitle = byId<HTMLElement>('end-title');
  private readonly endDescription = byId<HTMLElement>('end-description');
  private readonly pauseButton = byId<HTMLButtonElement>('action-pause');
  private readonly divideButton = byId<HTMLButtonElement>('action-divide');
  private readonly biofilmButton = byId<HTMLButtonElement>('action-biofilm');
  private readonly quorumButton = byId<HTMLButtonElement>('action-quorum');
  private readonly roleButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-role]')];
  private readonly adaptationButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-adaptation]')];
  private messageTimer?: number;

  constructor(actions: HudActions) {
    this.roleButtons.forEach((button) => {
      button.addEventListener('click', () => actions.onSelectRole(button.dataset.role as CellRole));
    });
    this.adaptationButtons.forEach((button) => {
      button.addEventListener('click', () => actions.onSelectAdaptation(button.dataset.adaptation as Adaptation));
    });
    this.divideButton.addEventListener('click', actions.onDivide);
    this.quorumButton.addEventListener('click', actions.onQuorum);
    this.biofilmButton.addEventListener('click', actions.onBiofilm);
    this.pauseButton.addEventListener('click', actions.onPause);
    byId<HTMLButtonElement>('action-restart').addEventListener('click', actions.onRestart);
    byId<HTMLButtonElement>('end-restart').addEventListener('click', actions.onRestart);
  }

  update(snapshot: SimulationSnapshot): void {
    this.energy.textContent = Math.round(snapshot.energy).toString();
    this.matter.textContent = Math.floor(snapshot.matter).toString();
    this.cells.textContent = snapshot.cells.toString();
    this.phase.textContent = snapshot.phase;
    this.generalists.textContent = snapshot.roleCounts.generalist.toString();
    this.explorers.textContent = snapshot.roleCounts.explorer.toString();
    this.builders.textContent = snapshot.roleCounts.builder.toString();
    this.objectiveTitle.textContent = snapshot.objective.title;
    this.objectiveProgress.textContent = snapshot.objective.progress;
    this.objectiveBar.style.transform = `scaleX(${snapshot.objective.ratio})`;

    this.statusBiofilm.classList.toggle('active', snapshot.biofilm);
    this.statusBiofilm.textContent = snapshot.biofilm ? 'Biofilme ativo' : 'Biofilme inativo';
    this.statusQuorum.classList.toggle('active', snapshot.quorumActive);
    this.statusQuorum.textContent = snapshot.quorumActive ? 'Quorum ativo' : 'Quorum inativo';

    const pauseLabel = this.pauseButton.querySelector<HTMLElement>(':scope > span');
    if (pauseLabel) pauseLabel.textContent = snapshot.paused ? 'Retomar' : 'Pausar';
    this.biofilmButton.classList.toggle('active', snapshot.biofilm);
    this.quorumButton.classList.toggle('active', snapshot.quorumActive);

    this.divideButton.disabled = snapshot.matter < 18 || snapshot.energy < 12 || snapshot.gameOver;
    this.quorumButton.disabled = snapshot.cells < 3 || snapshot.gameOver;
    this.biofilmButton.disabled = !snapshot.biofilm && ((snapshot.phase !== 'Colônia' && snapshot.phase !== 'Rede') || snapshot.roleCounts.builder < 2);

    this.roleButtons.forEach((button) => {
      const role = button.dataset.role as CellRole;
      button.classList.toggle('selected', role === snapshot.selectedRole);
      button.setAttribute('aria-pressed', String(role === snapshot.selectedRole));
      button.title = `${ROLE_LABELS[role]} — próxima divisão`;
    });
    this.adaptationButtons.forEach((button) => {
      const adaptation = button.dataset.adaptation as Adaptation;
      button.classList.toggle('selected', adaptation === snapshot.selectedAdaptation);
      button.setAttribute('aria-pressed', String(adaptation === snapshot.selectedAdaptation));
      button.title = `${ADAPTATION_LABELS[adaptation]} — pressão favorecida na próxima divisão`;
    });
  }

  showMessage(text: string, duration = 2500): void {
    this.message.textContent = text;
    this.message.classList.add('show');
    if (this.messageTimer) window.clearTimeout(this.messageTimer);
    this.messageTimer = window.setTimeout(() => this.message.classList.remove('show'), duration);
  }

  showEndState(title: string, description: string): void {
    this.endTitle.textContent = title;
    this.endDescription.textContent = description;
    this.endPanel.classList.add('show');
  }

  hideEndState(): void {
    this.endPanel.classList.remove('show');
  }
}
