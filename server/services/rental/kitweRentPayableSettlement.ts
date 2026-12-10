import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { sumMoney, toMoney } from "../../lib/money";
import { buildErpVoucherEntries, type ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { ensureSystemAccounts } from "../accounting/system-accounts/systemAccounts";

export type KitwePayableAllocation = { ledgerRowId: number; amount: string };
export type RentalPayableSettlementScope = { companyId: number; contractId: number; currency: string };

/** Due liability is settled at its own audited booking rate, never the cash payment rate. */
export async function loadKitwePayableLines(
  tx: DbTransaction,
  accountId: number,
  allocations: KitwePayableAllocation[],
  narration: string,
  scope: RentalPayableSettlementScope = { companyId: 19, contractId: 52, currency: "ZMW" }
): Promise<ErpVoucherLine[]> {
  const ids = allocations.map((a) => a.ledgerRowId);
  if (!ids.length || new Set(ids).size !== ids.length) throw new Error("KITWE_RENT_SETTLEMENT_ROWS_INVALID");
  const found = await tx.execute(sql`
    SELECT m.id, e.historical_exchange_rate::text AS rate,
      m.year, m.month
    FROM property_monthly_ledger m
    JOIN vouchers v ON v.id=m.accrual_voucher_id AND v.company_id=m.company_id
    JOIN voucher_entries e ON e.voucher_id=v.id AND e.company_id=m.company_id
    WHERE m.company_id=${scope.companyId} AND m.contract_id=${scope.contractId} AND m.module='ERP'
      AND v.deleted_at IS NULL AND v.optional=FALSE AND v.currency=${scope.currency}
      AND e.ledger_account_id=${accountId} AND e.transaction_currency=${scope.currency}
      AND e.rate_convention='TRANSACTION_PER_BASE' AND e.transaction_credit_amount>0
      AND m.id IN (${sql.join(
        ids.map((id) => sql`${id}`),
        sql`,`
      )})
  `);
  const rates = new Map(found.rows.map((r) => [Number(r.id), r]));
  if (found.rows.length !== ids.length || rates.size !== ids.length)
    throw new Error("KITWE_RENT_SETTLEMENT_NO_UNIQUE_PAYABLE");
  return allocations.map((a) => {
    const row = rates.get(a.ledgerRowId);
    const rate = row?.rate;
    if (typeof rate !== "string" || !toMoney(rate).gt(0)) throw new Error("KITWE_RENT_SETTLEMENT_NO_BOOKED_RATE");
    return {
      ledgerAccountId: accountId,
      debit: a.amount,
      narration: `${narration}; accrued rent ${row?.year}-${String(row?.month).padStart(2, "0")}`,
      transaction: { currency: scope.currency, amount: a.amount, rate },
    };
  });
}

export async function priceKitwePaymentWithRealizedFx(
  tx: DbTransaction,
  lines: ErpVoucherLine[],
  scope: Pick<RentalPayableSettlementScope, "companyId" | "currency"> = { companyId: 19, currency: "ZMW" }
) {
  const entries = buildErpVoucherEntries(lines);
  const nativeNet = sumMoney(entries.map((e) => e.transactionDebitAmount ?? 0)).minus(
    sumMoney(entries.map((e) => e.transactionCreditAmount ?? 0))
  );
  if (!nativeNet.isZero() || entries.some((e) => e.transactionCurrency !== scope.currency)) {
    throw new Error("KITWE_RENT_SETTLEMENT_NATIVE_UNBALANCED");
  }
  const difference = sumMoney(entries.map((e) => e.debitAmount ?? 0)).minus(
    sumMoney(entries.map((e) => e.creditAmount ?? 0))
  );
  if (difference.isZero()) return entries;
  const [status] = await ensureSystemAccounts(tx, scope.companyId, ["FX-REALIZED"]);
  if (!status || !("accountId" in status) || !["ok", "created", "reused_by_name"].includes(status.state)) {
    throw new Error("KITWE_RENT_SETTLEMENT_FX_ACCOUNT_REQUIRED");
  }
  // The P&L difference is in the USD reporting base, not another ZMW payment.
  // Keep it in the same voucher so reversal/retirement always includes it.
  const dr = difference.lt(0) ? difference.abs().toFixed(6) : "0";
  const cr = difference.gt(0) ? difference.toFixed(6) : "0";
  return [
    ...entries,
    {
      ledgerAccountId: status.accountId,
      debitAmount: dr,
      creditAmount: cr,
      transactionCurrency: "USD",
      transactionDebitAmount: dr,
      transactionCreditAmount: cr,
      baseDebitAmount: dr,
      baseCreditAmount: cr,
      historicalExchangeRate: "1",
      rateConvention: "IDENTITY",
      narration: `Realized FX on ${scope.currency} rent payable (USD base only)`,
    },
  ];
}
