// Extracted from ./supplierProfitReconciliationRoutes.ts
import type { QueryResult } from "pg";

export const money = (value: unknown) => Number(Number(value ?? 0).toFixed(2));

type ItemRow = {
  id: number;
  code: string;
  name: string;
  group_name: string | null;
  qty_sold: string;
  revenue: string;
  cogs: string;
  stored_profit: string;
  received: string;
  quantity_received: string;
  stock: string;
  stock_qty: string;
  other_suppliers: number;
};

/** The report's response body, built from the seven read-only datasets. */
export function supplierProfitReconciliationReportBody(args: {
  companyId: number;
  owner: QueryResult;
  groupId: number | null;
  from: unknown;
  to: unknown;
  grouping: "daily" | "monthly" | "yearly";
  summary: QueryResult;
  periods: QueryResult;
  saleDetails: QueryResult;
  offloads: QueryResult;
  otw: QueryResult;
  inventory: QueryResult;
  itemBreakdown: QueryResult;
}) {
  const {
    companyId,
    owner,
    groupId,
    from,
    to,
    grouping,
    summary,
    periods,
    saleDetails,
    offloads,
    otw,
    inventory,
    itemBreakdown,
  } = args;
  const totals = summary.rows[0] ?? {};
  const inStock = inventory.rows[0] ?? {};
  const offloadRows = offloads.rows.map((r) => ({
    offloadId: r.offload_id,
    containerId: r.id,
    number: r.container_number,
    date: r.date,
    status: r.status,
    quantity: Number(r.quantity),
    landed: money(r.landed),
    offloadingCost: money(r.allocated_charges),
    baseCost: money(Number(r.landed) - Number(r.allocated_charges)),
    fullOffloadCharges: money(r.full_offload_charges),
  }));
  const landed = money(offloadRows.reduce((sum, r) => sum + r.landed, 0));
  const expenses = money(offloadRows.reduce((sum, r) => sum + r.offloadingCost, 0));
  const revenue = money(totals.revenue),
    cogs = money(totals.cogs),
    storedProfit = money(totals.stored_profit),
    stockValue = money(inStock.value);
  const itemRows = (itemBreakdown.rows as ItemRow[]).map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    group: r.group_name,
    soldQty: Number(r.qty_sold),
    revenue: money(r.revenue),
    cogs: money(r.cogs),
    storedProfit: money(r.stored_profit),
    receivedQty: Number(r.quantity_received),
    received: money(r.received),
    stockQty: Number(r.stock_qty),
    currentStockValue: money(r.stock),
    supplierCount: Number(r.other_suppliers) + 1,
    gap: money(Number(r.received) - Number(r.cogs) - Number(r.stock)),
  }));
  return {
    readOnly: true,
    companyId,
    supplier: owner.rows[0],
    groupId,
    dateRange: { from, to },
    grouping,
    sourceBasis: {
      sales: "Saved sales_items amounts with Sales Report voucher_date and current stock-item group mapping",
      offloads:
        "Saved container_offload_items.total_value; offloading charges exclude supplier PO charges and allocate by received-bale share",
      inventory: "Current inventory.total_value, never reconstructed as historical",
      otw: "Current containers.grand_total (or item plus PO charges) for OTW/PENDING; never included in realized profit",
      attribution:
        "Item appeared in receipts from this supplier; mixed-source SKUs cannot prove which supplier sold units came from",
    },
    totals: {
      salesRevenue: revenue,
      recordedCogs: cogs,
      storedProfit,
      salesReportProfit: money(revenue - cogs),
      roundingGap: money(revenue - cogs - storedProfit),
      quantitySold: Number(totals.quantity ?? 0),
      saleLines: Number(totals.lines ?? 0),
      offloadedLanded: landed,
      offloadingCharges: expenses,
      offloadedBase: money(landed - expenses),
      currentStock: stockValue,
      currentStockQuantity: Number(inStock.quantity ?? 0),
      otwBase: money(otw.rows.reduce((sum, r) => sum + Number(r.base_amount ?? 0), 0)),
      otwContainers: otw.rows.length,
      offloadedContainers: offloadRows.length,
      modeledProfit: money(revenue - landed + stockValue),
      modeledVsRecordedGap: money(revenue - landed + stockValue - storedProfit),
    },
    periods: periods.rows.map((r) => ({
      period: r.period,
      revenue: money(r.revenue),
      cogs: money(r.cogs),
      salesReportProfit: money(Number(r.revenue) - Number(r.cogs)),
      storedProfit: money(r.stored_profit),
      lines: Number(r.lines),
    })),
    saleDetails: saleDetails.rows.map((r) => ({
      id: r.id,
      voucherId: r.voucher_id,
      voucher: r.voucher_number,
      date: r.date,
      code: r.code,
      name: r.name,
      qty: Number(r.quantity),
      revenue: money(r.revenue),
      cogs: money(r.cogs),
      storedProfit: money(r.stored_profit),
    })),
    detailsTruncated: Number(totals.lines ?? 0) > 300,
    offloads: offloadRows,
    otw: otw.rows.map((r) => ({
      id: r.id,
      number: r.container_number,
      date: r.date,
      status: r.status,
      base: money(r.base_amount),
    })),
    items: itemRows,
    itemsTruncated: itemRows.length === 1000,
    warnings: [
      "Item-level supplier attribution is based on goods received, not traceable sale lots; profit is a comparison, not a certified supplier figure.",
      ...(itemRows.some((r) => r.supplierCount > 1)
        ? [
            "Some stock items have receipts from more than one supplier. Their sales cannot be attributed definitively without a historical lot link.",
          ]
        : []),
      ...(from || to
        ? [
            "Profit uses selected sale dates. Stock and OTW are current snapshots; modeled profit must NOT be compared to a filtered period.",
          ]
        : []),
      "The modeled all-time bridge excludes opening stock, transfers, returns, edits and non-supplier receipts; inspect item gaps before treating it as final.",
      "Supplier payable is an independent ledger balance, not the sum of OTW or container purchase amounts.",
    ],
  };
}
