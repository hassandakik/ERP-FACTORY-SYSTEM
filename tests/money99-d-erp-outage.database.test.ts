/** Trading-company pages and saves met by a failing query: the caller hears about it and nothing is stored. */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { ledgerOf, voucherOf } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { expectFailures, rowCounts } from "./helpers/money99dOutage";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function shop(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const s = await stockRows(w);
  const till = await ledgerOf(w, "TILL", "Cash");
  const cost = await ledgerOf(w, "COST", "Expense");
  const voucher = await voucherOf(w, [
    [cost, "5", "0"],
    [till, "0", "5"],
  ]);
  const item = await s.item("Bale");
  const twin = await s.item("Bale twin");
  await s.hold(w.locationId, item, "3", "10", "30");
  const container = await s.container();
  return { ...s, insert, till, cost, voucher, item, twin, container };
}

describe("a page whose query fails", () => {
  it("is not shown as an empty list", () =>
    withFactoryWorld(
      async (w) => {
        const s = await shop(w);
        const at = `/api/locations/${w.locationId}`;
        await expectFailures(w, [
          { request: `get /api/accounts/ledger/${s.till}/deleted-vouchers`, statement: /"voucher_entries"/ },
          { request: `get /api/accounts/ledger/${s.till}/statement-pdf`, statement: /voucher_entries/ },
          { request: `get ${at}/inventory`, statement: /from inventory|"inventory"\."quantity"|total_value/i },
          { request: `get ${at}/inventory-rates?stockItemIds=${s.item}`, statement: /from "inventory"/i },
          { request: `get ${at}/inventory/pdf`, statement: /from "?inventory"?/i },
          { request: `get ${at}/inventory/pdf/stock-group/none`, statement: /from "?inventory"?/i },
          { request: `get ${at}/vouchers/today`, statement: /vouchers/ },
          { request: `get /api/stock-items?page=1`, statement: /stock_items/ },
          { request: `get /api/stock-items?profile=offline-pages&pageSize=100`, statement: /stock_items/ },
          { request: `get /api/offline-reports/stock-query-page?page=1&pageSize=100`, statement: /stock_items/ },
          { request: `get /api/offline-reports/offload-search?q=bale`, statement: /po_line_items/ },
          {
            request: `get /api/offline-reports/location-stock-movements/${w.locationId}/stock-items/${s.item}/vouchers/2026/5`,
            statement: /vouchers/,
          },
          { request: `get /api/offload-item-search?q=bale`, statement: /po_line_items/ },
          { request: `get /api/stock-items/${s.item}`, statement: /from "stock_items"/ },
          { request: `get /api/stock-items/${s.item}/location-prices`, statement: /stock_item_location_prices/ },
          { request: `get /api/stock-items/${s.item}/merge-preview?duplicateId=${s.twin}`, statement: /stock_items/ },
          { request: `get /api/pos/price-list?locationId=${w.locationId}`, statement: /stock_items/ },
          { request: `get /api/pos-transfer-detail?voucherId=${s.voucher}`, statement: /stock_transfer_vouchers/ },
          { request: `get /api/vouchers/${s.voucher}/entries`, statement: /voucher_entries/ },
          { request: `get /api/vouchers/${s.voucher}/view-entries`, statement: /voucher_entries/ },
          { request: `get /api/vouchers?page=1&pageSize=50`, statement: /from "vouchers"/ },
          { request: `get /api/containers?page=1&pageSize=50`, statement: /containers/ },
          { request: `get /api/containers/${s.container}`, statement: /purchase_orders/ },
          { request: `get /api/container-tracking/${s.container}/events`, statement: /container_tracking_events/ },
          { request: `get /api/ledger-accounts?page=1&pageSize=50`, statement: /ledger_accounts/ },
          { request: `get /api/ledger-accounts/${s.till}`, statement: /ledger_accounts/ },
        ]);
      },
      { companyType: "erp" }
    ));
});

describe("a save the database fails", () => {
  it("is reported and leaves no rows", () =>
    withFactoryWorld(
      async (w) => {
        const s = await shop(w);
        const other = await s.place("Shop");
        const supplier = await s.supplier();
        await s.insert("purchase_orders", {
          company_id: w.companyId,
          po_number: `${w.tag}PO`,
          container_id: s.container,
          supplier_id: supplier,
          currency: "USD",
          items_total: 50,
        });
        await ledgerOf(w, "PURCHASES", "Expense");
        const employee = await s.insert("employees", {
          company_id: w.companyId,
          code: `${w.tag}E`,
          first_name: "Ada",
          last_name: "B",
          join_date: "2026-01-01",
          monthly_salary: "100",
          employee_type: "Employee",
        });
        const tables = ["vouchers", "stock_items", "stock_item_merge_logs", "erp_payroll_runs", "inventory"] as const;
        const before = await rowCounts(w, tables);
        const pair = { sourceLocationId: w.locationId, destinationLocationId: other };
        const code = `${w.tag}1`;
        await expectFailures(w, [
          { request: "post /api/containers/sync-all-vouchers", statement: /from "purchase_orders"/ },
          { request: "post /api/po-import/backfill", statement: /insert into "vouchers"/ },
          {
            request: "post /api/voucher-entries",
            body: { voucherId: s.voucher, ledgerAccountId: s.cost, debitAmount: "1", creditAmount: "0" },
            statement: /insert into "voucher_entries"/,
          },
          { request: "post /api/admin/repair-inventory-values", statement: /FROM inventory/ },
          { request: "post /api/admin/rebuild-inventory", body: { dryRun: true }, statement: /stock_transfer/ },
          {
            request: "post /api/stock-items/bulk-assign-category",
            body: { ids: [s.item], categoryId: null },
            statement: /stock_items/,
          },
          {
            request: "post /api/stock-items/bulk-rename",
            body: { itemIds: [s.item], findText: "Bale", replaceWith: "Sack" },
            statement: /stock_items/,
          },
          {
            request: `post /api/stock-items/${s.item}/location-prices`,
            body: { locationId: w.locationId, sellingPrice: "5" },
            statement: /stock_item_location_prices/,
          },
          {
            request: "post /api/stock-items/bulk-update-prices",
            body: { prices: [{ barcode: code, locationId: w.locationId, sellingPrice: "5" }] },
            statement: /stock_item/,
          },
          {
            request: "post /api/stock-items/import-opening-balances",
            body: { openingBalances: [{ barcode: code, openingQty: 1, openingRate: 1, openingValue: 1 }] },
            statement: /stock_items/,
          },
          {
            request: "post /api/stock-items/update-categories",
            body: { rows: [{ itemCode: code, categoryName: "A" }] },
            statement: /stock_categories/,
          },
          { request: "post /api/stock-items/reconcile-otw-names", statement: /stock_item_merge_logs/ },
          { request: "put /api/location-price-groups", body: { groups: [] }, statement: /location_price_groups/ },
          {
            request: "post /api/stock-transfer-import/validate-multi-source",
            body: { destinationLocationId: other, items: [{ barcode: code, sourceLocation: "Yard", quantity: 1 }] },
            statement: /from "locations"|stock_items/,
          },
          {
            request: "post /api/inventory/silent-transfer/apply",
            body: { ...pair, items: [{ stockItemId: s.item, quantity: 1 }] },
            statement: /inventory/,
          },
          {
            request: `post /api/locations/${w.locationId}/import-inventory`,
            body: { items: [{ Item_barcode: code, quantity: 1, rate: 1 }] },
            statement: /stock_items|inventory/,
          },
          {
            request: "post /api/supplier-profit-check/add-stock-item",
            body: { code: `${w.tag}N`, name: "New", supplierId: supplier, dubaiPrice: 1, avgSellPrice: 1 },
            statement: /insert into stock_items/i,
          },
          { request: "post /api/tracking-defaults/backfill", statement: /containers|suppliers/ },
          { request: "post /api/salary-advances/reconcile", statement: /salary_advances/ },
          {
            request: "post /api/payroll/runs",
            body: {
              date: "2026-05-31",
              items: [{ employeeId: employee, employeeName: "Ada", baseSalary: "100", netPay: "100" }],
            },
            statement: /insert into "erp_payroll_runs"/,
          },
          {
            request: "post /api/payroll/bulk-deposit-employees",
            body: { date: "2026-05-31", deposits: [{ employeeId: employee, amount: "5" }] },
            statement: /insert into "vouchers"/,
          },
          { request: `delete /api/stock-items/${s.twin}`, statement: /stock_items/ },
        ]);
        expect(await rowCounts(w, tables)).toEqual(before);
        const owner = await w.agentFor("Owner");
        await expectFailures(w, [
          {
            request: "post /api/ledger-accounts/zero-balances",
            body: { accountIds: [s.till] },
            statement: /ledger_accounts/,
            agent: owner,
            reply: "refused",
          },
        ]);
      },
      { companyType: "erp" }
    ));
});
