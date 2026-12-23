import Decimal from "decimal.js";
import { sql } from "drizzle-orm";

import type { DbTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { cashBankStatementDetailTx } from "./cash-bank-reconciliation/cashBankReconciliationService";
import { buildTrialBalance } from "./integrity/trialBalance";
import { latestQuote, recordedCrossPair } from "../fx/exchangeRateService";

const Exact = Decimal.clone({ precision: 100 });

function money(value: unknown, signed = false): string {
  const amount = new Exact(String(value));
  if (!amount.isFinite() || amount.decimalPlaces() > 2 || (!signed && amount.isNegative())) {
    throw new Error("HMD accounting amount is not exactly representable");
  }
  return amount.toFixed(2);
}

export async function readConnectorTrialBalance(tx: DbTransaction, companyId: number, asOf: string) {
  const report = await buildTrialBalance(companyId, asOf, tx);
  if (!report.rows.length || report.rows.length > 200) throw new Error("HMD complete trial balance unavailable");
  const kind = (value: string) => {
    const mapped: Record<string, string> = {
      ledger: "ledger",
      bank: "bank",
      customer: "customer",
      supplier: "supplier",
      employee: "employee",
      fixedAsset: "fixed_asset",
      factorySupplier: "factory_supplier",
      missingAccount: "missing_account",
    };
    const result = mapped[value];
    if (!result) throw new Error("HMD unassigned trial-balance evidence unavailable");
    return result;
  };
  const rows = report.rows.map((row) => {
    if (!Number.isSafeInteger(row.id) || Number(row.id) <= 0) {
      throw new Error("HMD trial-balance target is not addressable");
    }
    return {
      targetKind: kind(row.kind),
      targetId: Number(row.id),
      openingDebit: money(row.openingDebit),
      openingCredit: money(row.openingCredit),
      periodDebit: money(row.periodDebit),
      periodCredit: money(row.periodCredit),
      closingDebit: money(row.closingDebit),
      closingCredit: money(row.closingCredit),
    };
  });
  return {
    companyId,
    asOf,
    currency: "USD" as const,
    complete: true as const,
    rows,
    totals: {
      openingDebit: money(report.totals.openingDebit),
      openingCredit: money(report.totals.openingCredit),
      periodDebit: money(report.totals.periodDebit),
      periodCredit: money(report.totals.periodCredit),
      closingDebit: money(report.totals.closingDebit),
      closingCredit: money(report.totals.closingCredit),
    },
    balanced: report.balanced,
    difference: money(report.unexplainedDifference, true),
  };
}

interface VoucherHeader extends Record<string, unknown> {
  id: number;
  voucher_type: string;
  voucher_date: string;
  effective_date: string;
  total_amount: string;
  currency: string;
  source_module: string | null;
  reversal_of_voucher_id: number | null;
}

interface VoucherLine extends Record<string, unknown> {
  id: number;
  target_kind: string | null;
  target_id: number | null;
  debit: string;
  credit: string;
  narration: string | null;
}

export async function readConnectorVoucher(tx: DbTransaction, companyId: number, voucherId: number) {
  const header = resultRows<VoucherHeader>(
    await tx.execute(sql`
      SELECT id,voucher_type,voucher_date::text,
        COALESCE(effective_date,voucher_date)::text AS effective_date,
        total_amount::text,currency,source_module,reversal_of_voucher_id
      FROM vouchers
      WHERE company_id=${companyId} AND id=${voucherId}
        AND deleted_at IS NULL AND optional=false
      LIMIT 1
    `)
  )[0];
  if (
    !header ||
    !["Journal", "Receipt", "Payment"].includes(header.voucher_type) ||
    header.currency !== "USD" ||
    (header.source_module ?? "ERP") !== "ERP"
  ) {
    throw new Error("HMD ordinary posted USD voucher unavailable");
  }
  const lines = await voucherLines(tx, companyId, voucherId);
  if (outsideVoucherLimit(lines.length)) throw new Error("HMD voucher line count unavailable");
  let debit = new Exact(0),
    credit = new Exact(0);
  const outputLines = lines.map((line) => {
    const { dr, cr, narration } = readPostingLine(line);
    debit = debit.plus(dr);
    credit = credit.plus(cr);
    return {
      targetKind: line.target_kind,
      targetId: Number(line.target_id),
      side: dr.gt(0) ? ("debit" as const) : ("credit" as const),
      amount: (dr.gt(0) ? dr : cr).toFixed(2),
      narration,
    };
  });
  const total = money(header.total_amount);
  if (!debit.eq(credit) || !debit.eq(total) || debit.lte(0)) throw new Error("HMD voucher is not exactly balanced");
  return {
    companyId,
    voucherId,
    voucherType: header.voucher_type,
    businessDate: header.voucher_date,
    currency: "USD" as const,
    status: "posted" as const,
    isReversal: header.reversal_of_voucher_id !== null,
    sourceModule: "ERP" as const,
    effectiveDate: header.effective_date,
    total,
    lines: outputLines,
  };
}

export async function readConnectorFxRate(
  tx: DbTransaction,
  companyId: number,
  input: { fromCurrency: string; toCurrency: string; asOf: string }
) {
  const fromUsd = input.fromCurrency === "USD";
  const toUsd = input.toCurrency === "USD";
  if (input.fromCurrency === input.toCurrency) throw new Error("HMD recorded FX pair unavailable");
  const quote =
    !fromUsd && !toUsd
      ? await recordedCrossPair(tx, companyId, input)
      : await latestQuote(tx, {
          companyId,
          store: "company",
          quotedCurrency: fromUsd ? input.toCurrency : input.fromCurrency,
          direction: fromUsd ? "UNITS_PER_USD" : "USD_PER_UNIT",
          onOrBefore: input.asOf,
          positiveOnly: true,
        });
  if (!quote || quote.effectiveDate > input.asOf || !usableRate(quote.storedRate)) {
    throw new Error("HMD recorded FX pair unavailable");
  }
  return {
    companyId,
    fromCurrency: input.fromCurrency,
    toCurrency: input.toCurrency,
    asOf: input.asOf,
    effectiveDate: quote.effectiveDate,
    rate: new Exact(quote.storedRate).toFixed(new Exact(quote.storedRate).decimalPlaces()),
  };
}

export async function readConnectorReconciliation(tx: DbTransaction, companyId: number, statementLineId: number) {
  const row = resultRows<{ statement_id: number } & Record<string, unknown>>(
    await tx.execute(sql`
      SELECT statement_id FROM accounting_cash_bank_statement_lines
      WHERE company_id=${companyId} AND id=${statementLineId} LIMIT 1
    `)
  )[0];
  if (!row) throw new Error("HMD reconciliation line unavailable");
  const detail = await cashBankStatementDetailTx(tx, companyId, Number(row.statement_id));
  const line = detail.lines.find((candidate) => candidate.id === statementLineId);
  if (!line || line.status === "stale") throw new Error("HMD reconciliation state unavailable");
  const output: Record<string, unknown> = {
    companyId,
    statementId: Number(row.statement_id),
    statementLineId,
    accountKind: detail.account.kind,
    accountId: detail.account.id,
    currency: detail.balances.currency,
    statementAmount: money(line.amount, true),
    status: line.status,
  };
  if (line.status === "matched") {
    const entry = detail.bookEntries.find((candidate) => candidate.entryId === line.matchedEntryId);
    if (!entry || !line.matchId || !entry.matched || entry.currency !== detail.balances.currency) {
      throw new Error("HMD reconciliation match evidence unavailable");
    }
    const entryAmount = money(entry.amount, true);
    if (entryAmount !== output.statementAmount) throw new Error("HMD reconciliation amount mismatch");
    Object.assign(output, {
      matchId: line.matchId,
      voucherEntryId: entry.entryId,
      voucherId: entry.voucherId,
      entryAmount,
      entryCurrency: entry.currency,
      entryLive: true,
    });
  }
  return output;
}

async function voucherLines(tx: DbTransaction, companyId: number, voucherId: number) {
  const lines = resultRows<VoucherLine>(
    await tx.execute(sql`
      WITH customer_links AS (
        SELECT c.ledger_account_id,c.id AS customer_id
        FROM customers c JOIN ledger_accounts la
          ON la.id=c.ledger_account_id AND la.company_id=c.company_id
        WHERE c.company_id=${companyId}
          AND NOT EXISTS (
            SELECT 1 FROM customers c2 WHERE c2.company_id=c.company_id
              AND c2.ledger_account_id=c.ledger_account_id AND c2.id<c.id
          )
      )
      SELECT ve.id,
        CASE
          WHEN ve.ledger_account_id IS NOT NULL AND la.id IS NULL THEN 'unsupported'
          WHEN ve.ledger_account_id IS NOT NULL AND cl.customer_id IS NOT NULL THEN 'customer'
          WHEN ve.ledger_account_id IS NOT NULL THEN 'ledger'
          WHEN ve.bank_account_id IS NOT NULL THEN 'bank'
          WHEN ve.fixed_asset_id IS NOT NULL THEN 'unsupported'
          WHEN ve.supplier_id IS NOT NULL THEN 'supplier'
          WHEN ve.employee_id IS NOT NULL OR ve.factory_supplier_id IS NOT NULL THEN 'unsupported'
          WHEN ve.customer_id IS NOT NULL THEN 'customer'
          ELSE NULL
        END AS target_kind,
        CASE WHEN cl.customer_id IS NOT NULL THEN cl.customer_id
          ELSE COALESCE(ve.ledger_account_id,ve.bank_account_id,ve.fixed_asset_id,ve.supplier_id,
            ve.employee_id,ve.factory_supplier_id,ve.customer_id) END AS target_id,
        GREATEST(COALESCE(ve.debit_amount,0)-COALESCE(ve.credit_amount,0),0)::text AS debit,
        GREATEST(COALESCE(ve.credit_amount,0)-COALESCE(ve.debit_amount,0),0)::text AS credit,
        ve.narration
      FROM voucher_entries ve
      LEFT JOIN ledger_accounts la ON la.id=ve.ledger_account_id AND la.company_id=${companyId}
      LEFT JOIN customer_links cl ON cl.ledger_account_id=la.id
      WHERE ve.company_id=${companyId} AND ve.voucher_id=${voucherId}
      ORDER BY ve.id
      LIMIT 101
    `)
  );
  return lines;
}

function readPostingLine(line: VoucherLine) {
  if (!line.target_id || !["ledger", "bank", "customer", "supplier"].includes(line.target_kind ?? "")) {
    throw new Error("HMD voucher contains an unsupported accounting target");
  }
  const dr = new Exact(line.debit),
    cr = new Exact(line.credit);
  if (!validAmount(dr) || !validAmount(cr) || dr.gt(0) === cr.gt(0)) {
    throw new Error("HMD voucher contains a non-canonical line");
  }
  const narration = line.narration ?? "";
  if (narration.length > 240 || narration !== narration.trim()) {
    throw new Error("HMD voucher narration is not connector-safe");
  }
  return { dr, cr, narration };
}

function validAmount(value: InstanceType<typeof Exact>) {
  return value.isFinite() && value.decimalPlaces() <= 2;
}
function outsideVoucherLimit(count: number) {
  return count < 2 || count > 100;
}

function usableRate(value: string) {
  const rate = new Exact(value);
  return rate.isFinite() && rate.gt(0) && rate.decimalPlaces() <= 10;
}
