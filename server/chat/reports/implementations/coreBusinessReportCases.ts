// Extracted from ./coreBusinessReportShard.ts: report query handlers.
import { db, sql, nonPartyAccountTypesSql, schema, eq, and, desc, isNull, ilike } from "./reportShardSupport";
import type { DataQueryContext } from "../types";
import { plusMoney, toMoney } from "../../../lib/money";
import { loadCashAndBankBalances, loadLastPostedDates, loadOutstandingParties } from "../chatPartyBalances";
export {
  runPhase1OutstandingSuppliers,
  runPhase1CustomerStatement,
  runPhase1PlSummary,
} from "./coreBusinessReportCasesHelpers";

export async function runPhase1WorkerAttendance({
  companyId,
  dateFrom,
  dateTo,
}: {
  companyId: DataQueryContext["companyId"];
  dateFrom: DataQueryContext["dateFrom"];
  dateTo: DataQueryContext["dateTo"];
}) {
  const rows = await db.execute<{ status: string; count: string; workers: string }>(sql`
        SELECT fa.status, COUNT(*) AS count, COUNT(DISTINCT fa.worker_id) AS workers
        FROM factory_attendance fa
        WHERE fa.company_id = ${companyId}
          AND fa.attendance_date BETWEEN ${dateFrom} AND ${dateTo}
        GROUP BY fa.status ORDER BY fa.status
      `);
  const totalRecords = rows.rows.reduce((s: number, r) => s + parseInt(r.count || "0"), 0);
  const stats = rows.rows.map((r) => ({
    label: r.status,
    value: `${r.count} records · ${r.workers} worker(s)`,
    highlight: r.status === "Present" ? "positive" : r.status === "Absent" ? "negative" : "muted",
  }));
  if (!stats.length)
    stats.push({ label: "No Data", value: "No attendance records for this period.", highlight: "muted" });
  return {
    queryType: "worker_attendance",
    title: "Worker Attendance",
    subtitle: `${dateFrom} to ${dateTo} — ${totalRecords} record(s)`,
    stats,
  };
}

export async function runPhase1TopCustomers({
  companyId,
  dateFrom,
  dateTo,
  rowLimit,
  fmt,
}: {
  companyId: DataQueryContext["companyId"];
  dateFrom: DataQueryContext["dateFrom"];
  dateTo: DataQueryContext["dateTo"];
  rowLimit: DataQueryContext["rowLimit"];
  fmt: DataQueryContext["fmt"];
}) {
  const rows = await db.execute<{ name: string; tx_count: string; total_received: string }>(sql`
        SELECT la.name,
          COUNT(DISTINCT v.id) AS tx_count,
          COALESCE(SUM(CAST(ve.credit_amount AS numeric)), 0) AS total_received
        FROM ledger_accounts la
        JOIN voucher_entries ve ON ve.ledger_account_id = la.id
        JOIN vouchers v ON v.id = ve.voucher_id AND v.optional = false AND v.deleted_at IS NULL AND v.voucher_type = 'Receipt'
        WHERE la.company_id = ${companyId} AND la.active = true
          AND COALESCE(v.effective_date, v.voucher_date) BETWEEN ${dateFrom} AND ${dateTo}
          AND LOWER(TRIM(la.account_type)) NOT IN (${nonPartyAccountTypesSql()})
          AND CAST(ve.credit_amount AS numeric) > 0
        GROUP BY la.id, la.name
        ORDER BY total_received DESC
        LIMIT ${rowLimit}
      `);
  const tableRows = rows.rows.map((r, i) => [
    String(i + 1),
    r.name,
    String(r.tx_count),
    fmt(toMoney(r.total_received).toNumber()),
  ]);
  return {
    queryType: "top_customers",
    title: `Top ${tableRows.length} Customers by Revenue`,
    subtitle: `${dateFrom} to ${dateTo}`,
    table: { headers: ["#", "Customer", "Transactions", "Amount Received"], rows: tableRows },
    noData: tableRows.length === 0,
  };
}

export async function runPhase1SupplierStatement({
  params,
  companyId,
  rowLimit,
  fmtDec,
}: {
  params: DataQueryContext["params"];
  companyId: DataQueryContext["companyId"];
  rowLimit: DataQueryContext["rowLimit"];
  fmtDec: DataQueryContext["fmtDec"];
}) {
  const name = params.entityName;
  if (!name) {
    return {
      queryType: "supplier_statement",
      title: "Supplier Statement",
      summary: "Please specify a supplier name.",
    };
  }
  const accts = await db
    .select({ id: schema.ledgerAccounts.id, name: schema.ledgerAccounts.name })
    .from(schema.ledgerAccounts)
    .where(
      and(
        eq(schema.ledgerAccounts.companyId, companyId),
        ilike(schema.ledgerAccounts.name, `%${name}%`),
        isNull(schema.ledgerAccounts.deletedAt)
      )
    )
    .limit(3);
  if (!accts.length) {
    return {
      queryType: "supplier_statement",
      title: `Supplier: ${name}`,
      summary: "No account found matching that name.",
    };
  }
  const acct = accts[0];
  const txRows = await db
    .select({
      voucherDate: schema.vouchers.voucherDate,
      voucherType: schema.vouchers.voucherType,
      description: schema.vouchers.description,
      debitAmount: schema.voucherEntries.debitAmount,
      creditAmount: schema.voucherEntries.creditAmount,
    })
    .from(schema.voucherEntries)
    .innerJoin(
      schema.vouchers,
      and(
        eq(schema.voucherEntries.voucherId, schema.vouchers.id),
        eq(schema.vouchers.optional, false),
        isNull(schema.vouchers.deletedAt)
      )
    )
    .where(eq(schema.voucherEntries.ledgerAccountId, acct.id))
    .orderBy(desc(schema.vouchers.voucherDate))
    .limit(rowLimit);
  const tableRows = txRows.map((r) => [
    r.voucherDate || "—",
    r.voucherType || "—",
    (r.description || "").slice(0, 40),
    toMoney(r.debitAmount).toNumber() > 0 ? fmtDec(toMoney(r.debitAmount).toNumber()) : "—",
    toMoney(r.creditAmount).toNumber() > 0 ? fmtDec(toMoney(r.creditAmount).toNumber()) : "—",
  ]);
  return {
    queryType: "supplier_statement",
    title: `Supplier: ${acct.name}`,
    subtitle: `Last ${txRows.length} transaction(s)`,
    table: { headers: ["Date", "Type", "Description", "Debit", "Credit"], rows: tableRows },
    noData: tableRows.length === 0,
  };
}

export async function runPhase1OverduePayments({
  companyId,
  rowLimit,
  fmt,
}: {
  companyId: DataQueryContext["companyId"];
  rowLimit: DataQueryContext["rowLimit"];
  fmt: DataQueryContext["fmt"];
}) {
  const owing = await loadOutstandingParties(companyId, { owesUs: true, minimum: 100, limit: rowLimit });
  const parties = owing.map(({ party }) => party);
  const lastDates = await loadLastPostedDates(companyId, parties);
  const tableRows = owing.map(({ party, amount }) => [
    party.name,
    fmt(amount),
    lastDates.get(`${party.kind}:${party.id}`) ?? "—",
  ]);
  return {
    queryType: "overdue_payments",
    title: "Outstanding Receivables",
    subtitle: "Accounts with debit balance (they owe you)",
    table: { headers: ["Account", "Balance Owed", "Last Transaction"], rows: tableRows },
    noData: tableRows.length === 0,
  };
}

export async function runPhase1CashPosition({
  companyId,
  fmt,
  todayStr,
}: {
  companyId: DataQueryContext["companyId"];
  fmt: DataQueryContext["fmt"];
  todayStr: DataQueryContext["todayStr"];
}) {
  let grandTotal = 0;
  const stats = (await loadCashAndBankBalances(companyId)).map((party) => {
    const bal = toMoney(party.closing).toNumber();
    grandTotal = plusMoney(grandTotal, bal);
    return {
      label: `${party.name} (${party.accountType})`,
      value: fmt(bal),
      highlight: bal >= 0 ? "positive" : "negative",
    };
  });
  stats.push({
    label: "TOTAL CASH & BANK",
    value: fmt(grandTotal),
    highlight: grandTotal >= 0 ? "positive" : "negative",
  });
  return {
    queryType: "cash_position",
    title: "Cash & Bank Positions",
    subtitle: `As of ${todayStr}`,
    stats,
  };
}
