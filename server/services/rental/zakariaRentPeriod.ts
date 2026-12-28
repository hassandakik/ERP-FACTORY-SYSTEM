import type { RentSource } from "./maliBookedSchedule";

export const ZAKARIA_ORIGINAL_START = "2026-12-16";
export const ZAKARIA_CORRECTED_START = "2027-01-01";

// Only the reviewed original source snapshot may use the corrected date.
export function originalZakariaSnapshot(source: RentSource): RentSource {
  return source.contract === 56 && source.start === ZAKARIA_CORRECTED_START
    ? { ...source, start: ZAKARIA_ORIGINAL_START }
    : source;
}
