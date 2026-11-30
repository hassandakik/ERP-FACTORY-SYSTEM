import { sql } from "drizzle-orm";
export const HADI_UNLINK_CONTRACT_IDS = [2, 7, 8, 29, 30] as const;
export const RENTAL_HISTORY_STATUS = "HISTORICAL";
export const HISTORY_GROUP_PREFIX = "UNLINK-HISTORY:";

// The original June 2026 tenant vouchers belong to HADI company 1, but the
// old allocation rows are company 13 / ERP. Verified 2026-11-30. Only these
// exact immutable identities count towards detached source statement capacity.
const legacy = [
  [210,8,1887,8571,5000,1],[211,8,1888,8571,5000,2],[212,8,1889,8571,5000,3],
  [213,8,1890,8571,5000,4],[214,8,141495,8571,5000,5],[215,8,305685,8571,5000,6],
  [216,7,1329,8574,5000,1],[217,7,1330,8574,5000,2],[218,7,1331,8574,5000,3],
  [219,7,1332,8574,5000,4],[220,7,141490,8574,5000,5],[221,7,305679,8574,5000,6],
  [222,29,217221,8577,3000,1],[223,29,217222,8577,3000,2],[224,29,217223,8577,3000,3],
  [225,29,217224,8577,3000,4],[226,29,217225,8577,3000,5],[227,29,305691,8577,3000,6],
  [228,30,219974,8580,3000,5],[229,30,305699,8580,3000,6],
  [230,2,53,8583,2000,1],[231,2,54,8583,2000,2],[232,2,55,8583,2000,3],
  [233,2,56,8583,2000,4],[234,2,141500,8583,2000,5],[235,2,305697,8583,2000,6],
] as const;

type LegacyPayment = {
  id: number; contractId: number; ledgerRowId: number | null; voucherId: number | null;
  cashAccountId: number | null; amount: string; paymentDate: string; forYear: number;
  forMonth: number; currency: string; exchangeRate: string; companyId: number;
  module: string; postingStatus: string; paymentGroupId: string | null;
};
export function isReviewedHadiLegacyPayment(p: LegacyPayment): boolean {
  return p.companyId === 13 && p.module === "ERP" && p.postingStatus === "POSTED" &&
    p.cashAccountId === 439 && p.paymentDate === "2026-06-02" && p.forYear === 2026 &&
    p.currency === "USD" && Number(p.exchangeRate) === 1 && p.paymentGroupId === null &&
    legacy.some(([id,c,m,v,a,month]) => p.id === id && p.contractId === c &&
      p.ledgerRowId === m && p.voucherId === v && Number(p.amount) === a && p.forMonth === month);
}

export function historyGroupId(paymentId: number, voucherId: number): string {
  return HISTORY_GROUP_PREFIX + paymentId + ":" + voucherId;
}

// Alias p is required. Neither predicate represents a new posted cash receipt.
// Detached source eligibility does not depend on the new company's records.
export const approvedDetachedHadiSourcePayment = sql`
  p.company_id=13 AND p.module='ERP' AND p.posting_status='POSTED'
  AND p.cash_account_id=439 AND p.payment_date=DATE '2026-06-02'
  AND p.for_year=2026 AND p.currency='USD' AND p.exchange_rate=1 AND p.payment_group_id IS NULL
  AND (p.id,p.contract_id,p.ledger_row_id,p.voucher_id,p.amount::numeric,p.for_month) IN (
    ${sql.join(legacy.map(([id,c,m,v,a,month]) => sql`(${id},${c},${m},${v},${a},${month})`), sql`, `)}
  )
  AND EXISTS (SELECT 1 FROM property_contracts detached_source
    WHERE detached_source.id=p.contract_id AND detached_source.company_id=13
      AND detached_source.module='PROPERTIES' AND detached_source.linked_company_id IS NULL)
`;

export const inheritedRentalStatementPayment = sql`
  p.company_id=1 AND p.module='ERP' AND p.posting_status='HISTORICAL'
  AND p.voucher_id IS NULL AND p.cash_account_id IS NULL
  AND p.payment_group_id LIKE 'UNLINK-HISTORY:%'
`;

/** Fixed SQL for the parameterized pool.query reconciliation report. All values
 * come from the reviewed numeric tuples above, never a request or database row. */
export const approvedDetachedHadiSourcePaymentText = `
  p.company_id=13 AND p.module='ERP' AND p.posting_status='POSTED'
  AND p.cash_account_id=439 AND p.payment_date=DATE '2026-06-02'
  AND p.for_year=2026 AND p.currency='USD' AND p.exchange_rate=1 AND p.payment_group_id IS NULL
  AND (p.id,p.contract_id,p.ledger_row_id,p.voucher_id,p.amount::numeric,p.for_month) IN (
    ${legacy.map(row => "(" + row.join(",") + ")").join(", ")}
  )
  AND EXISTS (SELECT 1 FROM property_contracts detached_source
    WHERE detached_source.id=p.contract_id AND detached_source.company_id=13
      AND detached_source.module='PROPERTIES' AND detached_source.linked_company_id IS NULL)
`;
