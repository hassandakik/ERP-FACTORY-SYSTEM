import { companyHasRule } from "../../company-rules/companyRuleRegistry";
import { cashMovementCtes, historicalGuaranteeCtes, warehouseReceiptCtes } from "./propertiesRentCashCtes";
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { getPartyBalances } from "./ledgerBalanceEngine";

type HistoricalGuaranteeTransfer = {
  receiptId: number;
  transferId: number;
  cashId: number;
  destinationId: number;
};

export type RentCashPolicy = {
  incomeId: number;
  withdrawalId: number;
  aliCashId: number;
  wissamCashId?: number;
  depositId: number;
  cutoff: string;
  historicalGuaranteeTransfers?: readonly HistoricalGuaranteeTransfer[];
};

// Verified HP ledger IDs are stable when users rename accounts.
// The cutoff applies only to the legacy cash diagnostics.
export const HASSAN_PROPERTIES_RENT_CASH_POLICY: RentCashPolicy = {
  incomeId: 860,
  withdrawalId: 969,
  aliCashId: 4134,
  wissamCashId: 4133,
  depositId: 861,
  cutoff: "2026-10-26",
  // Reviewed, distinct Properties receipt/outbound pairs predating the rental
  // cash migration. Amounts are always read from the posted entries, never
  // stored here. These transfers reached HADI L'SHI's pooled cash accounts.
  historicalGuaranteeTransfers: [
    { receiptId: 6416, transferId: 6417, cashId: 863, destinationId: 866 },
    { receiptId: 6413, transferId: 6414, cashId: 875, destinationId: 866 },
    { receiptId: 7397, transferId: 7398, cashId: 859, destinationId: 866 },
  ],
};

type CashAccountRow = { id: number; name: string; accountType: string; closing: string };
type CashAccount = ReturnType<typeof readCashUse>["accounts"][number];

function cents(amount: unknown) {
  return Math.round(Number(amount) * 100);
}

/** What the ledger recognizes on the account; not ready when the account is missing, deleted or of another type. */
function recognizedBalance(
  parties: Awaited<ReturnType<typeof getPartyBalances>>["parties"],
  accountId: number,
  accountType: "Income" | "Liability"
) {
  const party = parties.find((candidate) => candidate.id === accountId);
  const balanceCents = party ? Math.round(-Number(party.closing) * 100) : NaN;
  const ready = party?.accountType === accountType && !party.deleted && Number.isSafeInteger(balanceCents);
  return { balanceCents, ready };
}

/** Never infers a balance from a missing account or an incomplete query: those amounts are NaN. */
function readCashUse(row: Record<string, unknown> | undefined) {
  const cashRows: CashAccountRow[] = Array.isArray(row?.cash_accounts) ? row.cash_accounts : [];
  return {
    accounts: cashRows.map((item) => ({
      id: item.id,
      name: item.name,
      accountType: item.accountType,
      balanceCents: item.closing == null ? NaN : cents(item.closing),
    })),
    moneyUsedCents: row?.money_used == null ? NaN : cents(row.money_used),
    historicalGuaranteesCents: row?.historical_guarantees == null ? NaN : cents(row.historical_guarantees),
  };
}

function cashAccountsAreUsable(accounts: CashAccount[], wissamCashId: number | undefined) {
  return (
    (wissamCashId === undefined || accounts.some((account) => account.id === wissamCashId)) &&
    accounts.every(
      (account) =>
        ["Cash", "Bank", "Asset"].includes(account.accountType) &&
        Number.isSafeInteger(account.id) &&
        Number.isSafeInteger(account.balanceCents)
    )
  );
}

function reconcileCash(
  cashAccounts: CashAccount[],
  { incomeId, depositId }: RentCashPolicy,
  amounts: {
    moneyUsedCents: number;
    otherCashCents: number;
    historicalGuaranteesCents: number;
    receivedCents: number;
  }
) {
  const accounts = cashAccounts.map(({ id, name, balanceCents }) => ({ id, name, balanceCents }));
  const accountedCents =
    accounts.reduce((sum, account) => sum + account.balanceCents, 0) +
    amounts.moneyUsedCents +
    amounts.otherCashCents +
    amounts.historicalGuaranteesCents;
  const differenceCents = amounts.receivedCents - accountedCents;
  if (![...Object.values(amounts), accountedCents, differenceCents].every(Number.isSafeInteger)) return null;
  return { accounts, incomeId, depositId, ...amounts, accountedCents, differenceCents };
}

/**
 * The live KPI reconciles to the all-time Rental Income ledger, using the same
 * balance engine as account statements. Subsequent transfers cannot change
 * recognized rent and guarantee receipts remain in their liability ledger.
 * Legacy cash diagnostics are retained for existing consumers.
 */
export async function readPropertiesRentCashBalance(
  companyId: number,
  policy: RentCashPolicy = HASSAN_PROPERTIES_RENT_CASH_POLICY
) {
  const { incomeId, withdrawalId, aliCashId, wissamCashId, depositId } = policy;
  // Only the reviewed company can use the production historical policy; fixture
  // policies can supply their own company-scoped evidence.
  const historicalPairs =
    policy === HASSAN_PROPERTIES_RENT_CASH_POLICY && !companyHasRule(companyId, "properties_rent_history")
      ? []
      : (policy.historicalGuaranteeTransfers ?? []);
  const { parties } = await getPartyBalances(db, { companyId, kind: "ledger", ids: [incomeId, depositId] });
  const income = recognizedBalance(parties, incomeId, "Income");
  const deposit = recognizedBalance(parties, depositId, "Liability");
  const result = await db.execute(sql`
    WITH tracked AS MATERIALIZED (
      SELECT id, code, name, account_type, opening_balance, opening_balance_side FROM ledger_accounts
      WHERE company_id = ${companyId} AND deleted_at IS NULL
        AND (id IN (${withdrawalId}, ${aliCashId}) OR id = ${wissamCashId ?? null} OR upper(btrim(code)) = 'PROP-RENT-CASH')
    ), warehouse_contracts AS MATERIALIZED (
      SELECT c.id FROM property_contracts c
      JOIN property_units u ON u.id = c.unit_id AND u.company_id = c.company_id
      WHERE c.company_id = ${companyId} AND c.module = 'PROPERTIES'
        AND u.module = 'PROPERTIES' AND u.unit_type = 'WAREHOUSE'
    ), posted AS MATERIALIZED (
      SELECT id, voucher_number, COALESCE(effective_date::date, voucher_date::date) AS booked_on,
        reversal_of_voucher_id, currency
      FROM vouchers
      WHERE company_id = ${companyId} AND deleted_at IS NULL AND optional = false
    ), ${historicalGuaranteeCtes(companyId, policy, historicalPairs)}    ), ${warehouseReceiptCtes(companyId, policy)}    ), tracked_balance AS (
      SELECT COALESCE(sum(e.debit_amount - e.credit_amount), 0) AS amount
      FROM posted v JOIN voucher_entries e ON e.voucher_id = v.id AND e.company_id = ${companyId}
      JOIN tracked t ON t.id = e.ledger_account_id
    ), other_receipts AS (
      SELECT COALESCE(sum(e.debit_amount - e.credit_amount), 0) AS amount
      FROM receipt_pairs p JOIN voucher_entries e
        ON e.voucher_id = p.voucher_id AND e.ledger_account_id = p.account_id AND e.company_id = ${companyId}
    ), ${cashMovementCtes(companyId, policy)}    ), used_total AS (
      SELECT COALESCE(sum(u.used - CASE WHEN u.net > 0
        THEN least(u.net, COALESCE(original.used, 0)) ELSE 0 END), 0) AS amount
      FROM cash_uses u LEFT JOIN cash_uses original ON original.id = u.reversal_of_voucher_id
    )
    SELECT
      (SELECT amount FROM tracked_balance) AS tracked,
      (SELECT amount FROM other_receipts) AS other_receipts,
      COALESCE((SELECT sum(other_net) FROM direct_transfers), 0) AS transfer_offset,
      (SELECT count(*) FROM tracked WHERE id IN (${withdrawalId}, ${aliCashId})) AS required_accounts,
      (SELECT count(*) FROM tracked WHERE upper(btrim(code)) = 'PROP-RENT-CASH') AS cashboxes,
      (SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name, 'accountType', account_type,
        'closing', closing::text) ORDER BY id) FROM cash_rows) AS cash_accounts,
      (SELECT amount FROM used_total) AS money_used,
      (SELECT amount FROM historical_guarantees) AS historical_guarantees
  `);
  const row = result.rows[0];
  const tracked = cents(row?.tracked);
  const otherReceipts = cents(row?.other_receipts);
  const transferOffset = cents(row?.transfer_offset);
  const ready =
    Number(row?.required_accounts) === 2 &&
    Number(row?.cashboxes) <= 1 &&
    [tracked, otherReceipts, transferOffset, tracked + otherReceipts + transferOffset].every(Number.isSafeInteger);
  const cash = readCashUse(row);
  const amounts = {
    moneyUsedCents: cash.moneyUsedCents,
    otherCashCents: otherReceipts + transferOffset,
    historicalGuaranteesCents: cash.historicalGuaranteesCents,
    receivedCents: income.balanceCents + deposit.balanceCents,
  };

  return {
    cashReconciliation:
      ready && income.ready && deposit.ready && cashAccountsAreUsable(cash.accounts, wissamCashId)
        ? reconcileCash(cash.accounts, policy, amounts)
        : null,
    rentAndCashBalance: income.ready ? income.balanceCents : null,
    depositBalance: deposit.ready ? deposit.balanceCents : null,
    tracked: ready ? tracked : null,
    otherReceipts: ready ? otherReceipts : null,
    transferOffset: ready ? transferOffset : null,
  };
}
