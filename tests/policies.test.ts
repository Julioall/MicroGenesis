import assert from 'node:assert/strict';
import { resolveSignalBias } from '../src/domain/policies';

const signal = {
  x: 240,
  y: 120,
  kind: 'explore' as const,
  radius: 220,
  strength: 1.2,
};

const bias = resolveSignalBias(signal, { x: 200, y: 110 }, 'explorer');
assert.ok(bias.x > 0 && bias.y > 0, 'exploradoras devem ser puxadas ao sinal de exploração');

const builderBias = resolveSignalBias(signal, { x: 200, y: 110 }, 'builder');
assert.ok(builderBias.x === 0 && builderBias.y === 0, 'construtoras não devem responder ao sinal de exploração');

console.log('policy tests passed');
