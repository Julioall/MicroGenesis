import assert from 'node:assert/strict';
import { resolveColonyInteraction, type ColonyState } from '../src/domain/policies';
import { Simulation } from '../src/domain/Simulation';

const colonyA: ColonyState = { x: 200, y: 180, size: 12, kind: 'host' };
const colonyB: ColonyState = { x: 320, y: 240, size: 8, kind: 'guest' };

const interaction = resolveColonyInteraction(colonyA, colonyB);
assert.ok(interaction.bias.x !== 0 || interaction.bias.y !== 0, 'deve haver influência entre colônias próximas');

const simulation = new Simulation();
for (let index = 0; index < 10; index += 1) {
  simulation.cells.push({
    id: index + 1,
    x: 120 + index * 8,
    y: 120,
    vx: 0,
    vy: 0,
    radius: 8,
    health: 100,
    role: 'generalist',
    adaptation: 'efficient',
    isLeader: index === 0,
    invulnerableUntil: 0,
  } as any);
}
simulation.colonies.push({ id: 1, x: 220, y: 180, size: 10, kind: 'host', energy: 120, radius: 48 } as any);
simulation.colonies.push({ id: 2, x: 360, y: 260, size: 8, kind: 'guest', energy: 110, radius: 42 } as any);
(simulation as any).stableColonyTime = 24;
assert.equal(simulation.phase, 'Rede', 'a fase deve avançar para rede quando a colônia demonstra conectividade e estabilidade');

console.log('network tests passed');
