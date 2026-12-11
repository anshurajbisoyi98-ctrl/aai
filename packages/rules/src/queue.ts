import type { Tier } from '@hosp/shared/enums';

export interface QueueItem {
  tier: Tier;
  priorityScore: number;
  /** When the patient joined this queue (registration or transfer). */
  queuedAt: Date;
}

const RANK: Record<Tier, number> = { RED: 0, AMBER: 1, GREEN: 2 };

/**
 * Queue order (Section 8.5): RED first, then AMBER, then GREEN; within a tier, higher
 * priority score first; equal scores keep arrival order (first come, first served).
 */
export function compareQueue(a: QueueItem, b: QueueItem): number {
  return (
    RANK[a.tier] - RANK[b.tier] ||
    b.priorityScore - a.priorityScore ||
    a.queuedAt.getTime() - b.queuedAt.getTime()
  );
}

export function orderQueue<T extends QueueItem>(items: readonly T[]): T[] {
  return [...items].sort(compareQueue);
}
