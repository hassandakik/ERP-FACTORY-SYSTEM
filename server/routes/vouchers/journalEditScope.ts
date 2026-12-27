// Extracted from ./updateActiveJournal.ts
import type { Request } from "express";
import { HttpError } from "../../lib/httpError";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import { findIntercompanyCounterpart } from "../../services/vouchers/intercompanyCounterpartRescale";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";

export async function journalEditScope(voucherId: number, companyId: number, userId: Request["session"]["userId"]) {
  const counterpart = await findIntercompanyCounterpart(voucherId, companyId);
  // The counterpart is the other company's posted voucher: the editor must
  // have access to that company too, or the edit is refused (it would
  // otherwise rewrite books the user cannot see).
  if (counterpart && counterpart.otherCompanyId !== companyId) {
    const accessible = userId ? await getAccessibleCompanyIds(String(userId)) : new Set<number>();
    if (!accessible.has(counterpart.otherCompanyId)) {
      throw new HttpError(
        403,
        "This journal has an intercompany counterpart in a company you cannot access; it cannot be edited here."
      );
    }
  }
  const inEditScope = <T>(work: () => Promise<T>): Promise<T> =>
    counterpart && counterpart.otherCompanyId !== companyId
      ? runWithDatabaseScopeRuntimeContext(
          createTenantDatabaseScope(companyId, [counterpart.otherCompanyId], "authorized-companies"),
          work
        )
      : work();
  return { counterpart, inEditScope };
}
