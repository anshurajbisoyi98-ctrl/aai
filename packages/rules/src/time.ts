/**
 * Time helpers. Store UTC; "today" for quotas and tokens is the Asia/Kolkata date.
 * Asia/Kolkata has had a fixed UTC+05:30 offset with no daylight saving since 1945,
 * so a fixed offset is exact and keeps this package free of timezone data.
 */
export const KOLKATA_OFFSET_MINUTES = 330;
const MS_PER_MINUTE = 60_000;

/** The Asia/Kolkata calendar date of an instant, as YYYY-MM-DD. */
export function kolkataDate(at: Date): string {
  return new Date(at.getTime() + KOLKATA_OFFSET_MINUTES * MS_PER_MINUTE).toISOString().slice(0, 10);
}

/** The Asia/Kolkata calendar year of an instant. */
export function kolkataYear(at: Date): number {
  return Number(kolkataDate(at).slice(0, 4));
}

/** The UTC instant of a wall-clock time (HH:MM) on an Asia/Kolkata date (YYYY-MM-DD). */
export function kolkataWallClockToUtc(date: string, hhmm: string): Date {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new RangeError(`Invalid Kolkata date/time: ${date} ${hhmm}`);
  }
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (hours > 23 || minutes > 59) throw new RangeError(`Invalid time: ${hhmm}`);
  const asIfUtc = Date.parse(`${date}T${hhmm}:00.000Z`);
  if (Number.isNaN(asIfUtc)) throw new RangeError(`Invalid date: ${date}`);
  return new Date(asIfUtc - KOLKATA_OFFSET_MINUTES * MS_PER_MINUTE);
}

export function addMinutes(at: Date, minutes: number): Date {
  return new Date(at.getTime() + minutes * MS_PER_MINUTE);
}

export function minutesBetween(from: Date, to: Date): number {
  return (to.getTime() - from.getTime()) / MS_PER_MINUTE;
}
