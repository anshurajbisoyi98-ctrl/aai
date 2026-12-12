import { describe, expect, it } from 'vitest';
import { orderQueue } from '../src/index.ts';

const at = (m: number) => new Date(Date.UTC(2026, 11, 3, 4, m));

describe('queue order', () => {
  it('RED before AMBER before GREEN, then score, then arrival', () => {
    const items = [
      { id: 'g-early', tier: 'GREEN' as const, priorityScore: 10, queuedAt: at(1) },
      { id: 'a-low', tier: 'AMBER' as const, priorityScore: 40, queuedAt: at(2) },
      { id: 'r-late', tier: 'RED' as const, priorityScore: 30, queuedAt: at(9) },
      { id: 'a-high', tier: 'AMBER' as const, priorityScore: 60, queuedAt: at(8) },
      { id: 'g-late-same', tier: 'GREEN' as const, priorityScore: 10, queuedAt: at(5) },
      { id: 'r-high', tier: 'RED' as const, priorityScore: 80, queuedAt: at(10) },
    ];
    expect(orderQueue(items).map((i) => i.id)).toEqual([
      'r-high',
      'r-late',
      'a-high',
      'a-low',
      'g-early',
      'g-late-same',
    ]);
  });

  it('does not mutate its input', () => {
    const items = [
      { tier: 'GREEN' as const, priorityScore: 0, queuedAt: at(2) },
      { tier: 'RED' as const, priorityScore: 0, queuedAt: at(1) },
    ];
    orderQueue(items);
    expect(items[0]?.tier).toBe('GREEN');
  });
});
