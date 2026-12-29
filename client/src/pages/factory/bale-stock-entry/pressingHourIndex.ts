import type { PressingHourlySnapshot } from "../pressing-scanner/pressingHourlyKpi";

type Hours = PressingHourlySnapshot["hours"];
type HourIndex = Map<string, Map<string, Hours[number]>>;

// Query snapshots are immutable. The table and export share an index until the hours change.
const indexes = new WeakMap<Hours, HourIndex>();

export function pressingHourRow(hours: Hours | undefined, hour: string, userId: string) {
  if (!hours) return undefined;
  let index = indexes.get(hours);
  if (!index) {
    index = new Map();
    for (const row of hours) {
      const workers = index.get(row.hourStart) ?? new Map<string, Hours[number]>();
      if (!workers.has(row.userId)) workers.set(row.userId, row);
      index.set(row.hourStart, workers);
    }
    indexes.set(hours, index);
  }
  return index.get(hour)?.get(userId);
}
