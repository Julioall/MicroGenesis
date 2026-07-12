export type LocalSignalKind = 'explore' | 'defend' | 'gather';
export type MemoryTraceKind = 'resource' | 'danger' | 'support';

export type LocalSignal = {
  x: number;
  y: number;
  kind: LocalSignalKind;
  radius: number;
  strength: number;
  ttl?: number;
};

export type MemoryTrace = {
  x: number;
  y: number;
  kind: MemoryTraceKind;
  radius: number;
  strength: number;
  ttl: number;
};

export type CellRole = 'generalist' | 'explorer' | 'builder';
export type ColonyKind = 'host' | 'guest' | 'neutral';

export type ColonyState = {
  x: number;
  y: number;
  size: number;
  kind: ColonyKind;
};

export function resolveSignalBias(signal: LocalSignal, origin: { x: number; y: number }, role: CellRole): { x: number; y: number } {
  const dx = signal.x - origin.x;
  const dy = signal.y - origin.y;
  const distance = Math.max(Math.hypot(dx, dy), 1);
  const inside = distance <= signal.radius;
  if (!inside) return { x: 0, y: 0 };

  const intensity = (1 - distance / signal.radius) * signal.strength;
  const bias = role === 'explorer' && signal.kind === 'explore'
    ? 1.2
    : role === 'builder' && signal.kind === 'gather'
      ? 1.1
      : role === 'builder' && signal.kind === 'defend'
        ? 1.05
        : role === 'generalist' && signal.kind === 'gather'
          ? 0.85
          : 0;

  if (bias === 0) {
    return { x: 0, y: 0 };
  }

  return {
    x: (dx / distance) * intensity * bias,
    y: (dy / distance) * intensity * bias,
  };
}

export function resolveMemoryBias(trace: MemoryTrace, origin: { x: number; y: number }, role: CellRole): { x: number; y: number } {
  const dx = trace.x - origin.x;
  const dy = trace.y - origin.y;
  const distance = Math.max(Math.hypot(dx, dy), 1);
  const inside = distance <= trace.radius;
  if (!inside) return { x: 0, y: 0 };

  const intensity = (1 - distance / trace.radius) * trace.strength * Math.max(0.25, trace.ttl / 8);
  const bias = trace.kind === 'resource' && role === 'explorer'
    ? 1.15
    : trace.kind === 'danger' && role === 'builder'
      ? 0.95
      : trace.kind === 'support' && role === 'generalist'
        ? 0.8
        : 0;

  if (bias === 0) return { x: 0, y: 0 };
  return {
    x: (dx / distance) * intensity * bias,
    y: (dy / distance) * intensity * bias,
  };
}

export function resolveLongRangeBias(signal: LocalSignal, origin: { x: number; y: number }, role: CellRole): { x: number; y: number } {
  const dx = signal.x - origin.x;
  const dy = signal.y - origin.y;
  const distance = Math.max(Math.hypot(dx, dy), 1);
  const inside = distance <= signal.radius * 1.15;
  if (!inside) return { x: 0, y: 0 };

  const intensity = (1 - distance / (signal.radius * 1.15)) * signal.strength * Math.max(0.4, (signal.ttl ?? 1) / 6);
  const bias = role === 'builder' && signal.kind === 'gather'
    ? 1.05
    : role === 'explorer' && signal.kind === 'explore'
      ? 0.95
      : role === 'generalist' && signal.kind === 'defend'
        ? 0.75
        : 0;

  if (bias === 0) return { x: 0, y: 0 };
  return {
    x: (dx / distance) * intensity * bias,
    y: (dy / distance) * intensity * bias,
  };
}

export function resolveColonyInteraction(a: ColonyState, b: ColonyState): { bias: { x: number; y: number }; relation: 'cooperate' | 'compete' | 'ignore' } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = Math.max(Math.hypot(dx, dy), 1);
  const threshold = 260 + a.size * 8 + b.size * 8;
  if (distance > threshold) {
    return { bias: { x: 0, y: 0 }, relation: 'ignore' };
  }

  const intensity = Math.max(0.2, 1 - distance / threshold);
  if (a.kind === 'host' && b.kind === 'guest') {
    return {
      bias: { x: (dx / distance) * intensity * 0.6, y: (dy / distance) * intensity * 0.6 },
      relation: 'cooperate',
    };
  }

  if (a.kind === 'guest' && b.kind === 'host') {
    return {
      bias: { x: -(dx / distance) * intensity * 0.45, y: -(dy / distance) * intensity * 0.45 },
      relation: 'compete',
    };
  }

  return {
    bias: { x: (dx / distance) * intensity * 0.24, y: (dy / distance) * intensity * 0.24 },
    relation: 'ignore',
  };
}
