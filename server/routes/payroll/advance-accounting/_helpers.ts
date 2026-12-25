/**
 * Shared state and helpers for the advanceAccountingRoutes routes.
 *
 * Extracted verbatim from the former single-file advanceAccountingRoutes.ts.
 */

import { and, eq, inArray } from "drizzle-orm";
import { ledgerAccounts } from "@shared/schema";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

/** Cash returned by a worker must land in an active cash or bank ledger. */
export function receiptAccountCondition() {
  return and(eq(ledgerAccounts.active, true), inArray(ledgerAccounts.accountType, ["Cash", "Bank"]));
}

/** Prefer the factory-pinned company ID so cross-tab ERP company switches don't corrupt factory writes. */
export function getFactoryCompanyId(req: import("express").Request): number | null {
  return resolveActiveCompanyId(req);
}

/** Write a single daybook entry (factory audit log). */
// Phase 19 C (M3): one shared daybook writer; a missing rate is stored unresolved (0), never 1.
export { writeDaybookEntry } from "../../../services/factory/factoryDaybookWriter";

// Helper: Compute monthly pay from actual attendance records.
// Monthly payroll uses attendance-based calculation (Present/Late = 1 day, Half Day = 0.5 day)
// rather than calendar-day proration to match actual work performed.
