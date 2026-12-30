// Extracted from ./financialStatementReportShard.ts: report query handlers.
import { db } from "./reportShardSupport";
import type { DataQueryContext } from "../types";
import { toMoney } from "../../../lib/money";
import { loadBalanceRows, type BalanceRow } from "../../../services/accounting/balances/ledgerBalanceEngine";
export { runPhase5WorkerDocumentExpiry, runPhase5PurchaseOrderDetail } from "./financialStatementReportCasesHelpers";

const typeName = (row: BalanceRow) => row.accountType ?? "Unassigned";

export async function runPhase5TrialBalance({
  companyId,
  dateFrom,
  dateTo,
  fmt,
}: {
  companyId: DataQueryContext["companyId"];
  dateFrom: DataQueryContext["dateFrom"];
  dateTo: DataQueryContext["dateTo"];
  fmt: DataQueryContext["fmt"];
}) {
  // Every account and party with movement in the range, so debits equal credits.
  const balances = await loadBalanceRows(db, { companyId, from: dateFrom, asOf: dateTo });
  const rows = balances
    .filter((row) => !row.periodDebit.isZero() || !row.periodCredit.isZero())
    .sort((a, b) => typeName(a).localeCompare(typeName(b)) || a.name.localeCompare(b.name));
  let grandDrExact = toMoney(0),
    grandCrExact = toMoney(0);
  const tableRows5 = rows.map((r) => {
    const drExact = r.periodDebit;
    const crExact = r.periodCredit;
    grandDrExact = grandDrExact.plus(drExact);
    grandCrExact = grandCrExact.plus(crExact);
    const dr = drExact.toNumber();
    const cr = crExact.toNumber();
    const net = drExact.minus(crExact).toNumber();
    return [
      r.code || "—",
      r.name,
      typeName(r),
      fmt(dr),
      fmt(cr),
      net >= 0 ? fmt(net) : "—",
      net < 0 ? fmt(Math.abs(net)) : "—",
    ];
  });
  const grandDr = grandDrExact.toNumber();
  const grandCr = grandCrExact.toNumber();
  tableRows5.push([
    "",
    "GRAND TOTAL",
    "",
    fmt(grandDr),
    fmt(grandCr),
    grandDr >= grandCr ? fmt(grandDr - grandCr) : "—",
    grandCr > grandDr ? fmt(grandCr - grandDr) : "—",
  ]);
  const stats5 = [
    { label: "Total Accounts", value: String(tableRows5.length - 1) },
    { label: "Total Debits", value: fmt(grandDr) },
    { label: "Total Credits", value: fmt(grandCr) },
    {
      label: "Net",
      value: fmt(Math.abs(grandDr - grandCr)),
      highlight: Math.abs(grandDr - grandCr) < 0.01 ? "positive" : "negative",
    },
  ];
  return {
    queryType: "trial_balance",
    title: "Trial Balance",
    subtitle: `${dateFrom} → ${dateTo}`,
    stats: stats5,
    table: {
      headers: ["Code", "Account", "Type", "Debit", "Credit", "Dr Balance", "Cr Balance"],
      rows: tableRows5,
    },
    noData: tableRows5.length <= 1,
  };
}
