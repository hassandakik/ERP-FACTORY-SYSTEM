/**
 * Pure helpers and lookup tables for the FactoryAdvancesTab page.
 *
 * Extracted from FactoryAdvancesTab.tsx during the Phase 4 god-file split.
 */

import { formatUsd } from "@/lib/moneyDisplay";

export function fmt(val: string | number | null | undefined) {
  const n = parseFloat(String(val || 0));
  return isNaN(n) ? "$0.00" : formatUsd(n, 2);
}

/** Stops a change to an existing record the signed-in user may not make, with the reason. */
export function assertRecordChange({ allowed, reason }: { allowed: boolean; reason?: string | null }): void {
  if (!allowed) throw new Error(reason ?? "");
}
