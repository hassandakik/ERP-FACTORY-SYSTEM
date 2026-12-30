// Extracted from ./registerVoucherListRoutes.ts
import { buildUnifiedSupplierLedger } from "../../services/vouchers/unifiedSupplierLedger";
import { resolveSupplierDestinations } from "../../services/intercompany/supplierDestinationRead";
import { resolveParentImportDestinations } from "../../services/intercompany/parentImportDestinationRead";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";

export async function attributeLedgerDestinations(
  result: Awaited<ReturnType<typeof buildUnifiedSupplierLedger>>,
  supplierId: number,
  companyIds: number[],
  accessibleCompanyIds: number[],
  activeCompanyId: number
) {
  // Attribute supplier transactions using actual intercompany PO links.
  // Unallocated payments and unrelated journals have no guessed destination.
  const destinations = await resolveSupplierDestinations({
    accessibleCompanyIds: companyIds,
    voucherIds: result.flatMap((row) => (row.voucherId == null ? [] : [row.voucherId])),
  });
  const journalIds = result.flatMap((row) =>
    row.voucherType === "Journal" && row.voucherId != null && !destinations.byVoucherId.has(row.voucherId)
      ? [row.voucherId]
      : []
  );
  const importedJournalDestinations = await runWithDatabaseScopeRuntimeContext(
    createTenantDatabaseScope(activeCompanyId, accessibleCompanyIds, "authorized-companies"),
    () => resolveParentImportDestinations({ voucherIds: journalIds, accessibleCompanyIds, supplierId })
  );
  for (const row of result) {
    if (row.type !== "voucher") continue;
    const destination =
      row.voucherId == null
        ? undefined
        : (destinations.byVoucherId.get(row.voucherId) ?? importedJournalDestinations.get(row.voucherId));
    const ordinaryPurchase = !destination && row.voucherType === "Purchase";
    if (destination?.destinationCustomerId) Object.assign(row, {destinationCustomerId: destination.destinationCustomerId});
    row.destinationCompanyId = destination?.destinationCompanyId ?? (ordinaryPurchase ? row.companyId : null);
    row.destinationCompanyName = destination?.destinationCompanyName ?? (ordinaryPurchase ? row.companyName : null);
  }
}
