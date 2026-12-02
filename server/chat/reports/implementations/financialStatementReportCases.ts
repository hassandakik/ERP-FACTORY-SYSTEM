// Extracted from ./financialStatementReportShard.ts: report query handlers.
import { db, sql } from "./reportShardSupport";
import type { DataQueryContext } from "../types";
import { toMoney } from "../../../lib/money";
export { runPhase5WorkerDocumentExpiry, runPhase5PurchaseOrderDetail } from "./financialStatementReportCasesHelpers";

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
  const rows = await db.execute<{
    name: string;
    account_type: string;
    code: string | null;
    total_dr: string;
    total_cr: string;
  }>(sql`
        SELECT la.name, la.account_type, la.code,
          COALESCE(SUM(CAST(ve.debit_amount AS numeric)), 0) AS total_dr,
          COALESCE(SUM(CAST(ve.credit_amount AS numeric)), 0) AS total_cr
        FROM ledger_accounts la
        -- Only lines of live, non-optional vouchers of this company dated in the
        -- range are summed. The voucher filters used to sit on a second LEFT
        -- JOIN, which kept every entry (deleted, optional and out-of-range
        -- vouchers included) and only dropped the voucher row.
        LEFT JOIN (
          voucher_entries ve
          JOIN vouchers v ON v.id = ve.voucher_id
            AND v.company_id = ${companyId}
            AND v.deleted_at IS NULL AND v.optional = false
            AND CAST(COALESCE(v.effective_date, v.voucher_date) AS text) BETWEEN ${dateFrom} AND ${dateTo}
        ) ON ve.ledger_account_id = la.id
        WHERE la.company_id = ${companyId}
          AND la.deleted_at IS NULL
          AND la.is_hidden = false
        GROUP BY la.id, la.name, la.account_type, la.code
        HAVING COALESCE(SUM(CAST(ve.debit_amount AS numeric)), 0) > 0
          OR COALESCE(SUM(CAST(ve.credit_amount AS numeric)), 0) > 0
        ORDER BY la.account_type, la.name
      `);
  let grandDrExact = toMoney(0),
    grandCrExact = toMoney(0);
  const tableRows5 = rows.rows.map((r) => {
    const drExact = toMoney(r.total_dr);
    const crExact = toMoney(r.total_cr);
    grandDrExact = grandDrExact.plus(drExact);
    grandCrExact = grandCrExact.plus(crExact);
    const dr = drExact.toNumber();
    const cr = crExact.toNumber();
    const net = drExact.minus(crExact).toNumber();
    return [
      r.code || "—",
      r.name,
      r.account_type,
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
