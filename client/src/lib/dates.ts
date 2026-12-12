// The API uses 'YYYY-MM-DD' strings; the date pickers use JS Dates. These convert between
// them using the local calendar day, so a date never shifts because of time zones.
import { format } from 'date-fns';

export function fromISODate(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export const toISODate = (date: Date): string => format(date, 'yyyy-MM-dd');

/** 'YYYY-MM-DD' -> 'Mar 14, 2026' */
export function formatDate(value: string): string {
  const date = fromISODate(value);
  return date ? format(date, 'MMM d, yyyy') : value;
}

/** Number of days a trip spans, counting both the start and end day. */
export function tripDays(t: { start_date: string; end_date: string }): number {
  const start = fromISODate(t.start_date);
  const end = fromISODate(t.end_date);
  if (!start || !end) return 0;
  return Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
}
