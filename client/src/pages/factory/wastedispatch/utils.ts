/**
 * Pure helpers and lookup tables for the WasteDispatch page.
 *
 * Extracted from WasteDispatch.tsx during the Phase 4 god-file split.
 */
import { toIsoLocalDate } from "@/lib/format/dates";

export function today() {
  return toIsoLocalDate(new Date());
}
