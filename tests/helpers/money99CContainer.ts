/** An ERP company that buys one container of ten bales, for the offload and closed-month correction suites. */
import { db } from "../../server/db";
import { postErpVoucherTx } from "../../server/services/accounting/erp-voucher-posting/erpVoucherPosting";
import { executeContainerOffloadLifecycle } from "../../server/services/containers/offload-lifecycle/execute";
import type { ContainerOffloadLifecycleInput } from "../../server/services/containers/offload-lifecycle/types";
import { defined } from "../../shared/defined";
import { rowInserter } from "./insertRow";
import type { FactoryWorld } from "./rolledBackFactoryApp";

export const DAY = "2026-01-15";

export async function containerWorld(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  await w.q("UPDATE companies SET company_type='erp' WHERE id=$1", [w.companyId]);
  const account = (code: string, type: string) =>
    insert("ledger_accounts", {
      company_id: w.companyId,
      code,
      name: `${code} account`,
      account_type: type,
      opening_balance: "0",
      opening_balance_side: "Dr",
      active: true,
    });
  const purchases = await account("PURCHASES", "Expense");
  const cash = await account(`${w.tag}CASH`, "Cash");
  const supplier = await insert("suppliers", {
    company_id: w.companyId,
    code: `${w.tag}SUP`,
    legal_name: "Bale supplier",
    email: "bales@example.test",
  });
  const stockItem = (code: string) =>
    insert("stock_items", { company_id: w.companyId, code: `${w.tag}${code}`, name: code, uom: "PCS" });
  const item = await stockItem("BALE");
  const container = (number: string, more: Record<string, unknown> = {}) =>
    insert("containers", {
      company_id: w.companyId,
      container_number: `${w.tag}${number}`,
      supplier_id: supplier,
      status: "OTW",
      import_date: "2026-01-01",
      ...more,
    });
  const order = (containerId: number, more: Record<string, unknown> = {}) =>
    insert("purchase_orders", {
      company_id: w.companyId,
      po_number: `${w.tag}PO${containerId}`,
      container_id: containerId,
      supplier_id: supplier,
      currency: "USD",
      ...more,
    });
  const line = (poId: number, quantity: number, rate: number, stockItemId = item) =>
    insert("po_line_items", {
      po_id: poId,
      stock_item_id: stockItemId,
      item_name: "Bales",
      quantity,
      rate,
      line_total: quantity * rate,
    });
  const offload = (containerId: number, over: Partial<ContainerOffloadLifecycleInput> = {}) =>
    executeContainerOffloadLifecycle({
      companyId: w.companyId,
      containerId,
      mode: "create-or-replace",
      locationId: w.locationId,
      offloadDate: DAY,
      duties: "0",
      officeCharges: "0",
      transferCharges: "0",
      transportFees: "0",
      ...over,
    });
  const stock = async (stockItemId = item) => {
    const [row] = await w.q<{ quantity: string; total_value: string }>(
      "SELECT quantity, total_value FROM inventory WHERE company_id=$1 AND location_id=$2 AND stock_item_id=$3",
      [w.companyId, w.locationId, stockItemId]
    );
    return row ? { quantity: Number(row.quantity), value: Number(row.total_value) } : { quantity: 0, value: 0 };
  };
  const status = async (containerId: number) =>
    defined(
      (
        await w.q<{ status: string; date: string | null }>(
          "SELECT status, offload_date::text AS date FROM containers WHERE id=$1",
          [containerId]
        )
      )[0],
      "container"
    );
  return {
    insert,
    account,
    purchases,
    cash,
    supplier,
    stockItem,
    item,
    container,
    order,
    line,
    offload,
    stock,
    status,
  };
}

export type ContainerWorld = Awaited<ReturnType<typeof containerWorld>>;

/** A container with one order of ten bales at 60. */
export async function tenBales(c: ContainerWorld, number = "CNT") {
  const containerId = await c.container(number);
  const poId = await c.order(containerId);
  const lineId = await c.line(poId, 10, 60);
  return { containerId, poId, lineId };
}

/** The same container received in January with a 100 duty, all booked, so that January can be closed over it. */
export async function receivedBales(w: FactoryWorld, options: { returned?: number } = {}) {
  const c = await containerWorld(w);
  const b = await tenBales(c);
  const number = `${w.tag}CNT`;
  const duty = await c.account(`${w.tag}DUTY`, "Expense");
  const post = async (type: string, date: string, voucherNumber: string | undefined, lines: [object, object]) =>
    (
      await db.transaction((tx) =>
        postErpVoucherTx(tx, {
          companyId: w.companyId,
          voucherNumber,
          voucherType: type,
          voucherDate: date,
          currency: "USD",
          lines,
          source: { type: `test-${type}`, id: `${w.companyId}:${number}` },
          actor: { userId: w.userId, username: w.username },
        })
      )
    ).voucher.id;
  const purchase = await post("Purchase", "2026-01-01", undefined, [
    { ledgerAccountId: c.purchases, debit: "600" },
    { supplierId: c.supplier, credit: "600" },
  ]);
  const charge = await post("Payment", DAY, `DUTY-${number}-1`, [
    { ledgerAccountId: duty, debit: "100" },
    { ledgerAccountId: c.cash, credit: "100" },
  ]);
  await w.q("UPDATE purchase_orders SET voucher_id=$1, items_total=600, status='Received' WHERE id=$2", [
    purchase,
    b.poId,
  ]);
  await w.q("UPDATE containers SET status='OFFLOADED', offload_date=$1 WHERE id=$2", [DAY, b.containerId]);
  const offloadId = await c.insert("container_offloads", {
    container_id: b.containerId,
    location_id: w.locationId,
    total_bales: 10,
    additional_cost_per_bale: 10,
    duties: 100,
    total_charges: 100,
    offloaded_at: DAY,
    optional: false,
  });
  const offloadItemId = await c.insert("container_offload_items", {
    offload_id: offloadId,
    stock_item_id: c.item,
    quantity: 10,
    rate: 70,
    total_value: 700,
    value_moved: 700,
    cogs_variance: 0,
  });
  const returned = options.returned ?? 0;
  if (returned > 0) {
    const batch = await c.insert("erp_supplier_return_batches", {
      company_id: w.companyId,
      request_key: `${w.tag}RET`,
      return_date: "2026-01-20",
      total_quantity: returned,
      supplier_credit_usd: returned * 60,
      inventory_reduction_usd: returned * 70,
    });
    await c.insert("erp_supplier_return_lines", {
      batch_id: batch,
      company_id: w.companyId,
      supplier_id: c.supplier,
      container_id: b.containerId,
      offload_id: offloadId,
      offload_item_id: offloadItemId,
      stock_item_id: c.item,
      location_id: w.locationId,
      article_code: "A",
      item_name: "Bales",
      quantity: returned,
      source_purchase_rate: 60,
      supplier_credit_usd: returned * 60,
      inventory_reduction_usd: returned * 70,
    });
  }
  const held = 6 - returned;
  if (held > 0)
    await c.insert("inventory", {
      company_id: w.companyId,
      location_id: w.locationId,
      stock_item_id: c.item,
      quantity: held,
      average_rate: 70,
      total_value: held * 70,
    });
  return { ...c, ...b, duty, purchase, charge, offloadId, offloadItemId, held };
}

export type ReceivedBales = Awaited<ReturnType<typeof receivedBales>>;
