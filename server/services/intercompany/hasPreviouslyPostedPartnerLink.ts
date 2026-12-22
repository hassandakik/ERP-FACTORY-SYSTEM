import { isJnahTradingPair, matchesTradingSupplierIdentity } from "./trading-provisioning/tradingProvisioningPlan";
// Extracted from ./resolveIntercompanyImportLines.ts
import { sql } from "drizzle-orm";
import { intercompanyRelationshipPolicies } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { type DbTransaction } from "../../db";
import {
  assert,
  type IntercompanyImportInput,
  normalizedName,
  validateWorkbookSelections,
  type WorkbookPreview,
} from "./container-trading-workbook/containerTradingWorkbook";

export type Policy = typeof intercompanyRelationshipPolicies.$inferSelect;

export type IntercompanyImportTxContext = {
  sourceCompanyId: number;
  userId: string;
  username: string;
  preview: WorkbookPreview;
  input: IntercompanyImportInput;
  ids: number[];
  destinations: number[];
  plans: ReturnType<typeof validateWorkbookSelections>;
  policies: (typeof intercompanyRelationshipPolicies.$inferSelect)[];
  requireExistingStockMappings?: boolean;
};

/** The coordinated Properties cutover registers the exact resale creditor and
 * receivable in an immutable reporting pair. This is identity evidence even
 * before the first Excel import, and does not depend on company display names.
 * Require the same enrolled relationship, both companies, both account IDs
 * and the cutover provenance; never accept a merely company-local supplier. */
async function hasRegisteredResalePartnerLink(tx: DbTransaction, policy: Policy, supplierId: number) {
  const result = await tx.execute<{ verified: boolean }>(sql`
    SELECT EXISTS (
      SELECT 1
      FROM public.properties_purchasing_enrollments e
      JOIN public.properties_cutover_reporting_pairs p ON p.erp_company_id=e.erp_company_id
        AND p.cutover_digest=e.cutover_digest AND p.effective_date=e.effective_date
      WHERE e.relationship_id=${policy.id}
        AND e.properties_company_id=${policy.sourceCompanyId}
        AND e.erp_company_id=${policy.destinationCompanyId}
        AND p.pair_kind='resale'
        AND p.left_company_id=${policy.sourceCompanyId}
        AND p.right_company_id=${policy.destinationCompanyId}
        AND p.left_ledger_account_id=${policy.sourceReceivableAccountId}
        AND p.right_supplier_id=${supplierId}
    ) AS verified
  `);
  return result.rows[0]?.verified === true;
}

/** Outside the registered cutover, a renamed partner may also be established
 * by a previously confirmed, engine-posted import proving the same relationship,
 * two companies, and exact credited supplier. Unverified mappings still need
 * the normal setup/name validation. */
async function hasPreviouslyPostedPartnerLink(tx: DbTransaction, policy: Policy, supplierId: number) {
  const result = await tx.execute<{ verified: boolean }>(sql`
    SELECT EXISTS (
      SELECT 1
      FROM public.intercompany_trades t
      JOIN public.intercompany_import_batch_containers item ON item.trade_id=t.id
        AND item.physical_container_id=t.physical_container_id AND item.destination_company_id=t.destination_company_id
      JOIN public.intercompany_import_batches b ON b.id=item.batch_id AND b.source_company_id=t.source_company_id
        AND b.origin_kind='excel' AND b.state='confirmed'
      JOIN public.purchase_orders d ON d.id=t.destination_po_id AND d.company_id=t.destination_company_id
        AND d.container_id=t.physical_container_id AND d.supplier_id=${supplierId}
      JOIN public.vouchers v ON v.id=d.voucher_id AND v.company_id=d.company_id
        AND v.voucher_type='Purchase' AND v.posted_by_engine AND NOT v.optional AND v.deleted_at IS NULL
      JOIN public.accounting_posting_requests p ON p.voucher_id=v.id AND p.company_id=v.company_id
        AND p.source_type='ic-container-destination' AND p.source_id=b.id::text||':'||t.physical_container_id::text
      WHERE t.relationship_id=${policy.id} AND t.source_company_id=${policy.sourceCompanyId}
        AND t.destination_company_id=${policy.destinationCompanyId} AND t.state='active'
        AND EXISTS (SELECT 1 FROM public.voucher_entries ve WHERE ve.voucher_id=v.id AND ve.company_id=v.company_id
          AND ve.supplier_id=${supplierId} AND ve.credit_amount>0)
    ) AS verified
  `);
  return result.rows[0]?.verified === true;
}

/** Registered cutover identity first, then a previously posted import. */
export async function hasVerifiedPartnerLink(tx: DbTransaction, policy: Policy, supplierId: number) {
  return (
    (await hasRegisteredResalePartnerLink(tx, policy, supplierId)) ||
    (await hasPreviouslyPostedPartnerLink(tx, policy, supplierId))
  );
}

const postingKeys = [
  "sourceReceivableAccountId",
  "destinationPayableAccountId",
  "sourceSalesAccountId",
  "sourcePurchaseAccountId",
  "sourceCostAccountId",
  "sourceChargeAccrualAccountId",
  "destinationGitAccountId",
  "destinationSupplierId",
] as const;

/** Partner settings may have changed while the request awaited the source lock.
 * Never post under a stale account map or a now-disabled relationship. */
export function assertPoliciesUnchanged(policies: readonly Policy[], freshPolicies: Policy[], sourceCompanyId: number) {
  for (const selected of policies) {
    const current = freshPolicies.find((p) => p.id === selected.id);
    assert(
      current &&
        current.tradeEnabled &&
        current.version === selected.version &&
        current.sourceCompanyId === sourceCompanyId &&
        current.destinationCompanyId === selected.destinationCompanyId &&
        postingKeys.every((key) => current[key] === selected[key]),
      "Partner account mapping changed during import. Preview again before confirming."
    );
  }
}

export function assertSheetSupplierCodes(
  preview: WorkbookPreview,
  external: Pick<typeof companyScopedSuppliers.$inferSelect, "code" | "legalName">
) {
  for (const container of preview.containers) {
    const sheetCode = container.supplierCode?.trim();
    if (sheetCode) {
      assert(
        normalizedName(sheetCode) === normalizedName(external.code) ||
          normalizedName(sheetCode) === normalizedName(external.legalName),
        "External supplier code in container " +
          container.containerNumber +
          " does not match the selected Properties supplier"
      );
    }
  }
}

export async function verifiesDestinationPartner(
  tx: DbTransaction,
  policy: Policy,
  partner: typeof companyScopedSuppliers.$inferSelect,
  sourceName: string
): Promise<boolean> {
  if (matchesTradingSupplierIdentity(partner, sourceName, policy)) return true;
  if (isJnahTradingPair(sourceName, policy)) return false;
  return hasVerifiedPartnerLink(tx, policy, partner.id);
}
