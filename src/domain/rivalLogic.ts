export type RivalIntent = 'explore' | 'defend' | 'disperse';

export type RivalPoint = { x: number; y: number };

export type RivalWorld = { width: number; height: number; padding: number };

export function selectRivalTarget(
  origin: RivalPoint,
  rivals: RivalPoint[],
  nutrients: RivalPoint[],
  world: RivalWorld,
): RivalPoint {
  const threat = rivals.find((rival) => Math.hypot(rival.x - origin.x, rival.y - origin.y) < 180);
  if (threat) {
    const dx = origin.x - threat.x;
    const dy = origin.y - threat.y;
    const len = Math.max(Math.hypot(dx, dy), 1);
    return {
      x: clamp(origin.x + (dx / len) * 130, world.padding, world.width - world.padding),
      y: clamp(origin.y + (dy / len) * 130, world.padding, world.height - world.padding),
    };
  }

  const nearestNutrient = nutrients.reduce<RivalPoint | undefined>((best, nutrient) => {
    if (!best) return nutrient;
    return Math.hypot(nutrient.x - origin.x, nutrient.y - origin.y) < Math.hypot(best.x - origin.x, best.y - origin.y)
      ? nutrient
      : best;
  }, undefined);

  if (nearestNutrient) {
    return nearestNutrient;
  }

  return {
    x: clamp(origin.x + 40, world.padding, world.width - world.padding),
    y: clamp(origin.y + 20, world.padding, world.height - world.padding),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
