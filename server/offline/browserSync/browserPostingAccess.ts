import type { PoolClient } from "pg";
import { COMPANY_ROLE_NAMES, hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { PHASE9_POS_SALE_KIND } from "../../edge/posSaleEnvelope.mjs";
import { PHASE9_JOURNAL_KIND } from "../../edge/journalEnvelope.mjs";
import { PHASE9_RECEIVING_KIND } from "../../edge/receivingEnvelope.mjs";
import { PHASE9_FACTORY_REQUEST_KIND } from "../../edge/factoryRequestEnvelope.mjs";
import { BROWSER_RENT_RECEIPT_KIND } from "@shared/browserTransactionInput";
import { PHASE9_CUSTOMER_CREATE_KIND } from "../../edge/customerCreateEnvelope.mjs";
import { PHASE9_SUPPLIER_CREATE_KIND } from "../../edge/supplierEnvelope.mjs";
import { assertBrowserJournalAccounts } from "./browserJournalAccess";
import { PHASE9_STOCK_TRANSFER_KIND } from "../../edge/stockEnvelope.mjs";
import { getCompanyBusinessDate } from "../../lib/dateUtils";
import { BrowserSyncRefusal, type PreparedOperation } from "./browserSyncApplyTypes";

type Event = PreparedOperation["event"];

export interface BrowserRole {
  company_type: string;
  role: string;
  assigned_location_id: number | null;
  cash_account_id: number | null;
  daybook_edit_days: number;
  pos_view_only: boolean;
  timezone: string | null;
}

/**
 * The shared replay handler also serves a trusted LAN till. A browser does
 * not have that till's authority. Resolve assignments again before posting.
 */
export async function assertBrowserPostingAccess(client: PoolClient, access: BrowserRole, event: Event) {
  const { role } = access;
  const { factoryScan, rentalReceipt } = assertPostingRole(access, event);
  if (requiresAdminOnlyPosting(event, factoryScan, rentalReceipt)) {
    if (!hasRolePermission(role, "system.admin")) throw new BrowserSyncRefusal("OFFLINE_BROWSER_ACCESS_REVOKED", 403);
    return;
  }
  if (event.kind === PHASE9_JOURNAL_KIND) {
    if (!hasRolePermission(role, "system.admin")) throw new BrowserSyncRefusal("OFFLINE_BROWSER_ACCESS_REVOKED", 403);
    await assertBrowserJournalAccounts(client, event);
    return;
  }
  const cashier = hasRolePermission(role, "pos.terminal");
  const isSale = event.kind === PHASE9_POS_SALE_KIND;
  if (cashier && !isSale && event.kind !== PHASE9_STOCK_TRANSFER_KIND) {
    throw new BrowserSyncRefusal("OFFLINE_BROWSER_ACCESS_REVOKED", 403);
  }
  if (isSale) await assertSalePostingAccess(client, access, event, cashier);
  if (!cashier) return;
  await assertCashierAssignments(client, access, event, isSale);
}

function requiresAdminOnlyPosting(event: Event, factoryScan: boolean, rentalReceipt: boolean) {
  return (
    factoryScan ||
    rentalReceipt ||
    event.kind === PHASE9_RECEIVING_KIND ||
    event.kind === PHASE9_CUSTOMER_CREATE_KIND ||
    event.kind === PHASE9_SUPPLIER_CREATE_KIND
  );
}

async function assertSalePostingAccess(client: PoolClient, access: BrowserRole, event: Event, cashier: boolean) {
  const { role } = access;
  const { payload, actorUserId, companyId } = event;
  if (cashier || hasRolePermission(role, "company.dated_edit_window")) {
    const today = getCompanyBusinessDate(access.timezone);
    const age = (Date.parse(today) - Date.parse(String(payload.voucherDate))) / 86_400_000;
    if (!Number.isInteger(age) || age < 0 || age > (cashier ? 0 : access.daybook_edit_days)) {
      // A retry after midnight may need only the receipt for yesterday's
      // sale. Lock the existing voucher so the handler cannot create a new
      // one through this exception. verifyRecoveredSale checks its contents.
      const existing = await client.query(
        `SELECT id FROM vouchers WHERE company_id = $1 AND client_sale_id = $2
          AND created_by = $3 AND voucher_type = 'Sales' AND deleted_at IS NULL FOR SHARE`,
        [companyId, event.operationId, actorUserId]
      );
      if (existing.rows.length !== 1) throw new BrowserSyncRefusal("OFFLINE_BROWSER_DATE_RESTRICTED", 403);
    }
  }
  await assertSalePaymentAccount(client, event, cashier);
}

async function assertSalePaymentAccount(client: PoolClient, event: Event, cashier: boolean) {
  const { payload, companyId } = event;
  if (payload.paymentAccountType === "bank") {
    // The live sale resolver considers a ledger ID before a bank ID. A bank
    // request must never silently land in a same-numbered cash account.
    const ledger = await client.query("SELECT 1 FROM ledger_accounts WHERE company_id = $1 AND id = $2", [
      companyId,
      payload.paymentAccountId,
    ]);
    if (ledger.rows.length || cashier) throw new BrowserSyncRefusal("OFFLINE_BROWSER_ACCOUNT_AMBIGUOUS", 422);
  }
}

function assertPostingRole(access: BrowserRole, event: Event) {
  const { role } = access;
  const factoryScan = event.kind === PHASE9_FACTORY_REQUEST_KIND;
  const rentalReceipt = event.kind === BROWSER_RENT_RECEIPT_KIND;
  if (
    (factoryScan
      ? !["factory", "factory_v2"].includes(access.company_type)
      : rentalReceipt
        ? access.company_type !== "properties"
        : access.company_type !== "erp") ||
    !COMPANY_ROLE_NAMES.some((known) => known === role) ||
    access.pos_view_only ||
    hasRolePermission(role, "restricted.view_only") ||
    hasRolePermission(role, "restricted.create_only") ||
    hasRolePermission(role, "restricted.erp_tester")
  ) {
    throw new BrowserSyncRefusal("OFFLINE_BROWSER_ACCESS_REVOKED", 403);
  }
  return { factoryScan, rentalReceipt };
}

async function assertCashierAssignments(client: PoolClient, access: BrowserRole, event: Event, isSale: boolean) {
  const { payload, actorUserId, companyId } = event;
  const assigned = await client.query(
    "SELECT location_id FROM user_locations WHERE user_id = $1 AND company_id = $2 FOR SHARE",
    [actorUserId, companyId]
  );
  const locations = new Set(assigned.rows.map((row) => Number(row.location_id)));
  const sources = isSale
    ? [payload.locationId]
    : (payload.items as Array<{ sourceLocationId: number }>).map((line) => line.sourceLocationId);
  if (sources.some((id) => !locations.has(Number(id)))) {
    throw new BrowserSyncRefusal("OFFLINE_BROWSER_LOCATION_REVOKED", 403);
  }
  if (!isSale || payload.paymentAccountType !== "cash") return;
  const accounts = await client.query(
    `SELECT location_id, cash_account_id FROM user_location_cash_accounts
      WHERE user_id = $1 AND company_id = $2 FOR SHARE`,
    [actorUserId, companyId]
  );
  // As on the live route, the legacy role account applies only when there
  // are no location mappings at all.
  const legacy = access.assigned_location_id == null || access.assigned_location_id === payload.locationId;
  const account = accounts.rows.length
    ? accounts.rows.find((row) => Number(row.location_id) === payload.locationId)?.cash_account_id
    : legacy
      ? access.cash_account_id
      : null;
  if (!account || Number(account) !== payload.paymentAccountId) {
    throw new BrowserSyncRefusal("OFFLINE_BROWSER_TILL_CHANGED", 403);
  }
}

/**
 * An interrupted sale can leave a voucher without an offline receipt. A
 * matching total and location alone do not establish that it is the same
 * sale. Check the posted payment and the full multiset of sale lines.
 */
export async function verifyRecoveredSale(client: PoolClient, event: Event, voucherId: number) {
  if (event.kind !== PHASE9_POS_SALE_KIND) return;
  const p = event.payload;
  const match = await client.query(
    `WITH expected AS (
       SELECT "stockItemId", quantity, rate FROM jsonb_to_recordset($1::jsonb)
         AS x("stockItemId" int, quantity numeric, rate numeric)
     ), actual AS (
       SELECT stock_item_id, quantity, selling_price FROM sales_items WHERE voucher_id = $2
     )
     SELECT 1 FROM vouchers v
      WHERE v.id = $2 AND v.company_id = $3 AND v.voucher_date = $4::date AND v.deleted_at IS NULL
        AND v.voucher_type = 'Sales' AND v.shift_id IS NULL AND v.optional = false
        AND v.currency = $5 AND v.is_credit_sale = $6 AND v.created_by = $7
        AND ($8::numeric IS NULL OR v.exchange_rate = round($8::numeric, 6))
        AND EXISTS (
          SELECT 1 FROM voucher_entries e WHERE e.voucher_id = v.id AND e.company_id = v.company_id
            AND e.debit_amount > 0
            AND (CASE WHEN $9::boolean THEN e.bank_account_id ELSE e.ledger_account_id END) = $10
        )
        AND NOT EXISTS (SELECT * FROM expected EXCEPT ALL SELECT * FROM actual)
        AND NOT EXISTS (SELECT * FROM actual EXCEPT ALL SELECT * FROM expected)`,
    [
      JSON.stringify(p.items),
      voucherId,
      event.companyId,
      p.voucherDate,
      p.currency,
      p.paymentAccountType === "credit",
      event.actorUserId,
      p.exchangeRate,
      p.paymentAccountType === "bank",
      p.paymentAccountId,
    ]
  );
  if (match.rows.length !== 1) throw new BrowserSyncRefusal("OFFLINE_BROWSER_DIVERGENT_REPLAY", 409);
}
