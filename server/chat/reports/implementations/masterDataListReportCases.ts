// Extracted from ./masterDataListReportShard.ts: report query handlers.
import { db, sql } from "./reportShardSupport";
import { toMoney } from "../../../lib/money";
import type { DataQueryContext } from "../types";
export { runPhase6CustomerProformas, runPhase6FactoryMixBatches } from "./masterDataListReportCasesHelpers";

export async function runPhase6SupplierProformas({
  params,
  companyId,
  rowLimit,
  fmt,
}: {
  params: DataQueryContext["params"];
  companyId: DataQueryContext["companyId"];
  rowLimit: DataQueryContext["rowLimit"];
  fmt: DataQueryContext["fmt"];
}) {
  const suppFilter6 = params.entityName;
  const rows = await db.execute<{
    id: number;
    reference: string;
    supplier: string | null;
    notes: string | null;
    created_at: Date;
    line_count: string;
    total_qty: string;
    total_value: string;
  }>(sql`
        SELECT sp.id, sp.reference, s.legal_name AS supplier, sp.notes, sp.created_at,
          COUNT(spl.id) AS line_count,
          COALESCE(SUM(spl.qty), 0) AS total_qty,
          COALESCE(SUM(CAST(spl.price_per_bale AS numeric) * spl.qty), 0) AS total_value
        FROM supplier_proformas sp
        JOIN suppliers s ON s.id = sp.supplier_id
        LEFT JOIN supplier_proforma_lines spl ON spl.proforma_id = sp.id
        WHERE sp.company_id = ${companyId}
          ${suppFilter6 ? sql`AND s.legal_name ILIKE ${"%" + suppFilter6 + "%"}` : sql``}
        GROUP BY sp.id, sp.reference, s.legal_name, sp.notes, sp.created_at
        ORDER BY sp.created_at DESC
        LIMIT ${rowLimit}
      `);
  const tableRows6 = rows.rows.map((r) => [
    r.reference,
    r.supplier,
    String(r.line_count),
    String(r.total_qty),
    fmt(toMoney(r.total_value).toNumber()),
    String(r.created_at).slice(0, 10),
    (r.notes || "").slice(0, 40),
  ]);
  return {
    queryType: "supplier_proformas",
    title: suppFilter6 ? `Supplier Proformas: ${suppFilter6}` : "Supplier Proformas",
    subtitle: `${tableRows6.length} proforma(s)`,
    table: {
      headers: ["Reference", "Supplier", "Items", "Total Qty", "Total Value", "Date", "Notes"],
      rows: tableRows6,
    },
    noData: tableRows6.length === 0,
  };
}

export async function runPhase6SupplierList({
  params,
  companyId,
  rowLimit,
  fmt,
}: {
  params: DataQueryContext["params"];
  companyId: DataQueryContext["companyId"];
  rowLimit: DataQueryContext["rowLimit"];
  fmt: DataQueryContext["fmt"];
}) {
  const nameFilter6 = params.entityName;
  const rows = await db.execute<{
    code: string;
    legal_name: string;
    email: string | null;
    phone: string | null;
    payment_terms: string | null;
    active: boolean;
    po_count: string;
    total_ordered: string;
  }>(sql`
        SELECT s.code, s.legal_name, s.email, s.phone, s.payment_terms, s.active,
          COUNT(DISTINCT po.id) AS po_count,
          COALESCE(SUM(CAST(po.items_total AS numeric)), 0) AS total_ordered
        FROM suppliers s
        JOIN purchase_orders po ON po.supplier_id = s.id AND po.company_id = ${companyId}
        WHERE s.deleted_at IS NULL
          ${nameFilter6 ? sql`AND s.legal_name ILIKE ${"%" + nameFilter6 + "%"}` : sql``}
        GROUP BY s.id, s.code, s.legal_name, s.email, s.phone, s.payment_terms, s.active
        ORDER BY total_ordered DESC
        LIMIT ${rowLimit}
      `);
  const tableRows6 = rows.rows.map((r) => [
    r.code || "—",
    r.legal_name,
    r.email || "—",
    r.phone || "—",
    r.payment_terms || "—",
    String(r.po_count),
    fmt(toMoney(r.total_ordered).toNumber()),
    r.active ? "Active" : "Inactive",
  ]);
  const stats6 = [
    { label: "Suppliers", value: String(tableRows6.length) },
    { label: "Total POs", value: String(tableRows6.reduce((s, r) => s + parseInt(r[5]), 0)) },
  ];
  return {
    queryType: "supplier_list",
    title: nameFilter6 ? `Suppliers: ${nameFilter6}` : "Supplier List",
    subtitle: `${tableRows6.length} supplier(s) · ranked by total ordered`,
    stats: stats6,
    table: {
      headers: ["Code", "Name", "Email", "Phone", "Terms", "POs", "Total Ordered", "Status"],
      rows: tableRows6,
    },
    noData: tableRows6.length === 0,
  };
}

export async function runPhase6CustomerList({
  params,
  companyId,
  rowLimit,
  fmt,
}: {
  params: DataQueryContext["params"];
  companyId: DataQueryContext["companyId"];
  rowLimit: DataQueryContext["rowLimit"];
  fmt: DataQueryContext["fmt"];
}) {
  const nameFilter6 = params.entityName;
  const rows = await db.execute<{
    code: string;
    legal_name: string;
    phone: string | null;
    payment_terms_days: number | null;
    active: boolean;
    net_balance: string | null;
  }>(sql`
        SELECT c.code, c.legal_name, c.phone, c.payment_terms_days, c.active,
          COALESCE(
            CAST(c.opening_balance AS numeric) * CASE WHEN c.opening_balance_side = 'Dr' THEN 1 ELSE -1 END
            + COALESCE(SUM(CAST(ve.debit_amount AS numeric) - CAST(ve.credit_amount AS numeric))
                FILTER (WHERE v.id IS NOT NULL), 0),
            CAST(c.opening_balance AS numeric) * CASE WHEN c.opening_balance_side = 'Dr' THEN 1 ELSE -1 END
          ) AS net_balance
        FROM customers c
        LEFT JOIN ledger_accounts la ON la.id = c.ledger_account_id AND la.deleted_at IS NULL
        LEFT JOIN voucher_entries ve ON ve.ledger_account_id = la.id
        -- Entries of deleted or optional vouchers find no v row and are left
        -- out of the SUM by its FILTER; the customer itself is still listed.
        LEFT JOIN vouchers v ON v.id = ve.voucher_id AND v.deleted_at IS NULL AND v.optional = false
        WHERE c.company_id = ${companyId}
          AND c.deleted_at IS NULL
          ${nameFilter6 ? sql`AND c.legal_name ILIKE ${"%" + nameFilter6 + "%"}` : sql``}
        GROUP BY c.id, c.code, c.legal_name, c.phone, c.payment_terms_days, c.active, c.opening_balance, c.opening_balance_side
        ORDER BY c.legal_name
        LIMIT ${rowLimit}
      `);
  let totalBalance = 0;
  const tableRows6 = rows.rows.map((r) => {
    const bal = toMoney(r.net_balance).toNumber();
    totalBalance += Math.max(bal, 0);
    const balLabel = bal >= 0 ? fmt(bal) + " Dr" : fmt(Math.abs(bal)) + " Cr";
    return [
      r.code,
      r.legal_name,
      r.phone || "—",
      r.payment_terms_days ? `${r.payment_terms_days}d` : "—",
      balLabel,
      r.active ? "Active" : "Inactive",
    ];
  });
  const stats6 = [
    { label: "Total Customers", value: String(tableRows6.length) },
    { label: "Total Outstanding (Dr)", value: fmt(totalBalance), highlight: "positive" },
  ];
  return {
    queryType: "customer_list",
    title: nameFilter6 ? `Customers: ${nameFilter6}` : "Customer List",
    subtitle: `${tableRows6.length} customer(s)`,
    stats: stats6,
    table: { headers: ["Code", "Name", "Phone", "Terms", "Balance", "Status"], rows: tableRows6 },
    noData: tableRows6.length === 0,
  };
}
