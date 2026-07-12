import assert from 'node:assert/strict';
import { selectRivalTarget } from '../src/domain/rivalLogic';

const world = { width: 1000, height: 1000, padding: 24 };

const avoidTarget = selectRivalTarget(
  { x: 100, y: 100 },
  [{ x: 110, y: 100 }],
  [{ x: 600, y: 600 }],
  world,
);
assert.ok(avoidTarget.x < 100, 'o alvo deve fugir da célula rival quando estiver perto');

const nutrientTarget = selectRivalTarget(
  { x: 100, y: 100 },
  [],
  [{ x: 220, y: 110 }],
  world,
);
assert.deepEqual(nutrientTarget, { x: 220, y: 110 }, 'deve seguir o nutriente mais próximo quando não há ameaça');

console.log('rival logic tests passed');
