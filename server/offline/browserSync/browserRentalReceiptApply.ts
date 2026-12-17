import type { PoolClient } from "pg";
import { clientTransaction } from "../../lib/clientTransaction";
import { and, eq } from "drizzle-orm";
import * as schema from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { BrowserRentalReceiptInput } from "@shared/browserTransactionInput";
import { Phase9EventConflict } from "../../edge/cloudEventStore.mjs";
import { throwIfClosedPeriod } from "../../edge/closedPeriod";
import { companyBusinessDate } from "../../services/accounting/companyBusinessDate";
import { RENTAL_MODULE_ACCOUNTS } from "../../services/accounting/unifiedAccountingFoundation";
import { allocateRentalPaymentGroup } from "../../services/rental/allocateRentalPaymentGroup";
import { rentalPaymentGroupIdentity } from "../../services/rental/rentalPostingIdentity";
import { runWithPinnedDbClient } from "../../lib/pinnedDbClient";
import { validateBrowserRentalReceiptEvent } from "./browserRentalReceiptProtocol";
import { ordinaryBrowserRental, loadBrowserRentalReceiptFingerprint } from "./browserRentalReceiptSnapshot";
import { BrowserSyncRefusal, type PreparedOperation } from "./browserSyncApplyTypes";

type Event = PreparedOperation["event"];
type Result = { outcome: "cloud-applied" | "already-present"; cloudRef: number; businessDate: string };
const held = (reason: string) => new Phase9EventConflict("PHASE9_BROWSER_RENT_RECEIPT_REVIEW_REQUIRED", { reason });
function groupIdentity(p: BrowserRentalReceiptInput) {
  return rentalPaymentGroupIdentity({
    companyId: p.companyId,
    module: "PROPERTIES",
    contractId: p.contractId,
    requestId: p.clientRequestId,
    financialPayload: {
      contractCompanyId: p.companyId,
      cashAccountId: p.cashAccountId,
      amount: p.amount.trim(),
      paymentDate: p.paymentDate,
      currency: "USD",
      scheduleFuturePayment: false,
      notes: p.notes,
      isSharedPayment: false,
    },
  });
}
async function authorize(client: PoolClient, event: Event) {
  const found = await client.query(
    "SELECT r.role,r.pos_view_only FROM user_company_roles r JOIN users u ON u.id=r.user_id JOIN companies c ON c.id=r.company_id WHERE r.user_id=$1 AND r.company_id=$2 AND u.active=true AND c.active=true AND c.company_type='properties' FOR SHARE OF r,u,c",
    [event.actorUserId, event.companyId]
  );
  if (found.rows.length !== 1 || found.rows[0].pos_view_only || !hasRolePermission(found.rows[0].role, "system.admin"))
    throw held("access_revoked");
}
/** Locks the lease and refuses it unless the unit, payment history and rent cashbox are as prepared. */
async function lockUnchangedLease(client: PoolClient, p: ReturnType<typeof validateBrowserRentalReceiptEvent>) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`rental-contract:${p.companyId}:${p.contractId}`]);
  const tx = clientTransaction(client);
  const [contract] = await tx
    .select()
    .from(schema.propertyContracts)
    .where(and(eq(schema.propertyContracts.id, p.contractId), eq(schema.propertyContracts.companyId, p.companyId)))
    .for("update");
  const [unit] = await tx
    .select()
    .from(schema.propertyUnits)
    .where(and(eq(schema.propertyUnits.id, p.unitId), eq(schema.propertyUnits.companyId, p.companyId)))
    .for("share");
  if (!contract || !unit || !ordinaryBrowserRental(p.companyId, contract, unit)) throw held("lease_changed");
  const fingerprint = await loadBrowserRentalReceiptFingerprint(tx, p.companyId, contract, unit, true);
  if (!fingerprint || fingerprint !== p.contractFingerprint) throw held("lease_or_payment_history_changed");
  const cash = await client.query(
    "SELECT id FROM ledger_accounts WHERE id=$1 AND company_id=$2 AND code='PROP-RENT-CASH' AND account_type='Cash' AND active=true AND deleted_at IS NULL AND is_hidden=false FOR SHARE",
    [p.cashAccountId, p.companyId]
  );
  if (cash.rows.length !== 1) throw held("rent_cashbox_changed");
  return { tx, contract, unit };
}

async function apply(client: PoolClient, event: Event, _context?: unknown): Promise<Result> {
  const p = validateBrowserRentalReceiptEvent(event);
  const identity = groupIdentity(p);
  if (!identity.prefix || !identity.groupId) throw held("request_identity_missing");
  // Same lock order as live immediate payment creation.
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
    `rental-payment:${p.companyId}:${identity.prefix}`,
  ]);
  const previous = await client.query(
    "SELECT id FROM property_payments WHERE company_id=$1 AND module='PROPERTIES' AND payment_group_id LIKE $2 LIMIT 1",
    [p.companyId, identity.prefix + "%"]
  );
  // An independently submitted live request is not proven to belong to this
  // browser entry. A normal lost offline response recovers the atomic receipt.
  if (previous.rows.length) throw held("payment_request_already_exists");
  const { tx, contract, unit } = await lockUnchangedLease(client, p);
  const today = await companyBusinessDate(p.companyId, tx);
  if (
    p.paymentDate > today ||
    p.paymentDate < contract.startDate ||
    (contract.endDate && p.paymentDate > contract.endDate)
  )
    throw held("payment_date_changed");
  try {
    const result = await runWithPinnedDbClient(client, () =>
      allocateRentalPaymentGroup(
        {
          companyId: p.companyId,
          contractCompanyId: p.companyId,
          module: "PROPERTIES",
          contract,
          unit,
          cashAccountId: p.cashAccountId,
          amount: p.amount,
          paymentDate: p.paymentDate,
          clientDate: today,
          scheduleFuturePayment: false,
          clientRequestId: event.operationId,
          currency: "USD",
          exchangeRate: "1",
          notes: p.notes,
          shopExpenseAccountName: RENTAL_MODULE_ACCOUNTS.PROPERTIES.expense,
          incomeAccountName: RENTAL_MODULE_ACCOUNTS.PROPERTIES.income,
          isSharedPayment: false,
          audit: {
            actor: { userId: event.actorUserId, username: String(event.payload.actorUsername) },
            trigger: "offline-browser",
          },
        },
        tx
      )
    );
    if (
      result.replayed ||
      !result.postedNow ||
      result.paymentGroupId !== identity.groupId ||
      !result.scheduledRows.length
    )
      throw held("payment_not_posted");
    return { outcome: "cloud-applied", cloudRef: result.scheduledRows[0].id, businessDate: p.paymentDate };
  } catch (error) {
    throwIfClosedPeriod(error);
    if (error instanceof Phase9EventConflict) throw error;
    if ([400, 409].includes((error as { status?: number })?.status ?? 0)) throw held("live_rental_payment_refused");
    throw error;
  }
}
async function verify(client: PoolClient, event: Event, result: Result): Promise<boolean> {
  const p = validateBrowserRentalReceiptEvent(event);
  const identity = groupIdentity(p);
  const found = await client.query(
    `WITH payments AS (
      SELECT pp.* FROM property_payments pp WHERE pp.company_id=$1 AND pp.module='PROPERTIES' AND pp.payment_group_id=$2
    ), group_check AS (
      SELECT COUNT(*) AS count,COUNT(DISTINCT voucher_id) AS vouchers,MIN(voucher_id) AS voucher_id,
       SUM(amount) AS total,BOOL_OR(id=$3) AS has_ref,
       BOOL_AND(contract_id=$4 AND unit_id=$5 AND cash_account_id=$6 AND payment_date=$7::date
         AND posting_status='POSTED' AND currency='USD' AND exchange_rate=1 AND ledger_row_id IS NOT NULL
         AND amount>0 AND voucher_id IS NOT NULL) AS valid FROM payments
    )
    SELECT 1 FROM group_check g JOIN vouchers v ON v.id=g.voucher_id AND v.company_id=$1
    WHERE g.count>0 AND g.vouchers=1 AND g.has_ref AND g.valid AND g.total=$8::numeric
      AND v.voucher_type='Receipt' AND v.voucher_date=$7::date AND v.currency='USD'
      AND v.optional=false AND v.deleted_at IS NULL AND v.total_amount=$8::numeric
      AND NOT EXISTS (SELECT 1 FROM payments p LEFT JOIN property_monthly_ledger ml
        ON ml.id=p.ledger_row_id AND ml.company_id=$1 AND ml.module='PROPERTIES' AND ml.contract_id=$4
          AND ml.unit_id=$5 AND ml.year=p.for_year AND ml.month=p.for_month WHERE ml.id IS NULL)
      AND (SELECT COUNT(*) FROM voucher_entries e WHERE e.voucher_id=v.id AND e.company_id=$1)=2
      AND EXISTS(SELECT 1 FROM voucher_entries e WHERE e.voucher_id=v.id AND e.company_id=$1 AND e.ledger_account_id=$6 AND e.debit_amount=$8::numeric AND COALESCE(e.credit_amount,0)=0)
      AND EXISTS(SELECT 1 FROM voucher_entries e JOIN ledger_accounts a ON a.id=e.ledger_account_id AND a.company_id=$1
        WHERE e.voucher_id=v.id AND e.company_id=$1 AND a.name=$9 AND a.account_type='Income'
          AND e.credit_amount=$8::numeric AND COALESCE(e.debit_amount,0)=0)`,
    [
      p.companyId,
      identity.groupId,
      result.cloudRef,
      p.contractId,
      p.unitId,
      p.cashAccountId,
      p.paymentDate,
      p.amount,
      RENTAL_MODULE_ACCOUNTS.PROPERTIES.income,
    ]
  );
  if (found.rows.length !== 1) throw new BrowserSyncRefusal("OFFLINE_BROWSER_RENT_RECEIPT_MISMATCH", 500);
  return true;
}
export const browserRentalReceiptHandler = Object.freeze({ authorize, apply, verify });
