/** The server clock is authoritative for every timer (MASTER_PROMPT 6.2). */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/**
 * Simulated clock for tests and demos: real time plus an offset that only moves forward,
 * or a fixed time. Never enabled in production (config refuses it).
 */
export class SimClock implements Clock {
  #offsetMs = 0;
  #fixed: Date | null;

  constructor(fixed: Date | null = null) {
    this.#fixed = fixed;
  }

  now(): Date {
    const base = this.#fixed ?? new Date();
    return new Date(base.getTime() + this.#offsetMs);
  }

  advanceMinutes(minutes: number): Date {
    if (!(minutes > 0)) throw new RangeError('The simulated clock only moves forward');
    this.#offsetMs += minutes * 60_000;
    return this.now();
  }

  get offsetMinutes(): number {
    return this.#offsetMs / 60_000;
  }
}
