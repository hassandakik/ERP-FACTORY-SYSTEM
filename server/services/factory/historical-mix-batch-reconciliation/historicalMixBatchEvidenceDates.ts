import { datePrefix } from "./historicalMixBatchEvidenceHelpers";

/** Whether a dated row falls on or before the business date (an undated row never does). */
export function datedOnOrBefore(date: string | null, businessDate: string): boolean {
  const prefix = datePrefix(date);
  return prefix != null && prefix <= businessDate;
}
