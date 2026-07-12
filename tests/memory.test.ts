import assert from 'node:assert/strict';
import { resolveMemoryBias, resolveLongRangeBias } from '../src/domain/policies';

const resourceTrace = {
  x: 220,
  y: 120,
  kind: 'resource' as const,
  radius: 180,
  strength: 1.2,
  ttl: 5,
};

const bias = resolveMemoryBias(resourceTrace, { x: 100, y: 100 }, 'explorer');
assert.ok(bias.x > 0 && bias.y > 0, 'memórias de recurso devem atrair exploradoras');

const signal = {
  x: 320,
  y: 160,
  kind: 'gather' as const,
  radius: 360,
  strength: 1.1,
  ttl: 6,
};

const longRangeBias = resolveLongRangeBias(signal, { x: 100, y: 100 }, 'builder');
assert.ok(longRangeBias.x > 0 && longRangeBias.y > 0, 'sinais de longo alcance devem influenciar a colônia');

console.log('memory and long-range tests passed');
