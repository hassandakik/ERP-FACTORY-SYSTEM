/** Containers, their purchase orders and purchase vouchers: removal, cost plans and refused edits. */
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { vouchers } from "../shared/schema";
import { db } from "../server/db";
import { factoryBalesCostTx } from "../server/services/accounting/perpetualInventory/factoryPosCogs";
import { updatePurchaseVoucherTx } from "../server/services/accounting/purchaseVoucherEdit";
import { requireExternallyEditableVoucher } from "../server/services/accounting/requireExternallyEditableVoucher";
import { sumVoucherEntryNets } from "../server/services/accounting/balances/voucherEntryNets";
import { inspectMigrationVouchersTx } from "../server/services/admin/migrationVoucherPlan";
import { deleteContainerTx } from "../server/storage/containers-store/container-delete";
import { planContainerOffloadCosts } from "../server/storage/containers-store/planContainerOffloadCosts";
import { asStoredEvidence, ledgerOf, linesOf, voucherOf, type Line, type Row } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { whileChanging } from "./helpers/money99aRoute";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });
async function purchase(w: FactoryWorld, over: Row = {}) {
  const s = await stockRows(w);
  const supplier = await s.supplier();
  const container = await s.container({ supplier_id: supplier });
  const order = await s.insert("purchase_orders", {
    company_id: w.companyId,
    container_id: container,
    supplier_id: supplier,
    po_number: `${w.tag}PO`,
    currency: "USD",
    items_total: "100",
    ...over,
  });
  const line = (stock_item_id: number, quantity: string, rate: string) =>
    s.insert("po_line_items", {
      po_id: order,
      stock_item_id,
      item_name: "Bale",
      quantity,
      rate,
      line_total: String(Number(quantity) * Number(rate)),
    });
  return { s, supplier, container, order, line };
}

it("deleting a container retires its charge and sale vouchers and removes its offloads and freight", async () => {
  await erp(async (w) => {
    const { s, container } = await purchase(w);
    const [{ number }] = await w.q<{ number: string }>(
      "SELECT container_number AS number FROM containers WHERE id=$1",
      [container]
    );
    const cash = await ledgerOf(w, "TILL", "Cash");
    const cost = await ledgerOf(w, "COST", "Expense");
    const pair: Line[] = [
      [cost, "10", "0"],
      [cash, "0", "10"],
    ];
    await voucherOf(w, pair, { description: `Duty - Container ${number}` });
    const sold = await voucherOf(w, pair, { description: "Container sale" });
    const other = await voucherOf(w, pair, { description: "Rent" });
    const customer = await s.insert("customers", { company_id: w.companyId, code: `${w.tag}C`, legal_name: "Buyer" });
    const company_id = w.companyId;
    await s.insert("container_sales", {
      company_id,
      container_id: container,
      customer_id: customer,
      voucher_id: sold,
      commission: "1",
      container_cost: "9",
      total_amount: "10",
      sale_date: "2026-06-15",
    });
    const offload_id = await s.insert("container_offloads", {
      container_id: container,
      location_id: w.locationId,
      total_bales: "2",
      additional_cost_per_bale: "0",
    });
    const item = await s.item("Bale");
    await s.insert("container_offload_items", {
      offload_id,
      stock_item_id: item,
      quantity: "2",
      rate: "5",
      total_value: "10",
    });
    const freight = await s.insert("container_freight", { company_id, container_id: container, amount: "7" });
    await s.insert("container_freight_payments", {
      company_id,
      container_freight_id: freight,
      amount: "7",
      payment_date: "2026-06-15",
    });

    await db.transaction((tx) => deleteContainerTx(tx, container, { userId: w.userId, username: w.username }));

    const live = "SELECT id FROM vouchers WHERE company_id=$1 AND deleted_at IS NULL AND voucher_type='Journal'";
    expect(await w.q(live, [w.companyId])).toEqual([{ id: other }]);
    const [counts] = await w.q(
      `SELECT (SELECT count(*)::int FROM containers WHERE id=$1) AS containers,
              (SELECT count(*)::int FROM container_offload_items WHERE offload_id=$2) AS items,
              (SELECT count(*)::int FROM container_freight_payments WHERE container_freight_id=$3) AS payments`,
      [container, offload_id, freight]
    );
    expect(counts).toEqual({ containers: 0, items: 0, payments: 0 });
  });
});

it("an offload plan averages an item bought on two lines and leaves out a line without an item", async () => {
  await erp(async (w) => {
    const { s, container, line } = await purchase(w);
    const item = await s.item("Bale");
    await line(item, "2", "10");
    await line(item, "6", "20");
    await asStoredEvidence(w, () => line(0, "5", "99"));
    const plan = await planContainerOffloadCosts({
      containerId: container,
      additionalCharges: [],
      duties: "8",
      officeCharges: "0",
      transferCharges: "0",
      transportFees: "0",
    });
    expect(plan.totalBales.toString()).toBe("8");
    expect(plan.additionalCostPerBale.toString()).toBe("1");
    expect(
      plan.itemsArray.map(([id, row]) => [id, row.totalQuantity.toString(), row.weightedRateSum.toString()])
    ).toEqual([[item, "8", "140"]]);
  });
});

describe("an edit of a purchase voucher", () => {
  async function voucherOfOrder(w: FactoryWorld, side: (goods: number, supplier: number) => Line[], over: Row = {}) {
    const made = await purchase(w, over);
    const goods = await ledgerOf(w, "GOODS", "Expense");
    const creditor = await ledgerOf(w, "CREDITOR", "Liability");
    const id = await voucherOf(w, side(goods, creditor), { voucher_type: "Purchase" });
    await w.q("UPDATE purchase_orders SET voucher_id=$2 WHERE id=$1", [made.order, id]);
    const item = await made.s.item("Bale");
    await made.line(item, "10", "10");
    const [existingVoucher] = await db.select().from(vouchers).where(eq(vouchers.id, id));
    const edit = (rate: string) =>
      db.transaction((tx) =>
        updatePurchaseVoucherTx(tx, {
          voucherId: id,
          existingVoucher,
          voucherDate: "2026-06-15",
          description: undefined,
          items: [{ stockItemId: item, itemName: "Bale", quantity: "10", rate }],
          actor: { userId: w.userId, username: w.username },
        })
      );
    const stored = async () => ({
      order: await w.q("SELECT items_total::float8 AS total FROM purchase_orders WHERE id=$1", [made.order]),
      line: await w.q("SELECT rate::float8 AS rate FROM po_line_items WHERE po_id=$1", [made.order]),
      entries: (await linesOf(w, id)).map(([, debit, credit]) => [debit, credit]),
    });
    return { ...made, id, edit, stored };
  }
  const plain = (goods: number, supplier: number): Line[] => [
    [goods, "100", "0"],
    [supplier, "0", "100"],
  ];
  const untouched = {
    order: [{ total: 100 }],
    line: [{ rate: 10 }],
    entries: [
      ["100.00", "0.00"],
      ["0.00", "100.00"],
    ],
  };

  it("moves the goods lines with the order", async () => {
    await erp(async (w) => {
      const { edit, stored } = await voucherOfOrder(w, plain);
      await edit("12");
      expect(await stored()).toEqual({
        order: [{ total: 120 }],
        line: [{ rate: 12 }],
        entries: [
          ["120.00", "0.00"],
          ["0.00", "120.00"],
        ],
      });
    });
  });

  it("is refused when the voucher only carries freight", async () => {
    await erp(async (w) => {
      const { edit, stored } = await voucherOfOrder(w, (goods, supplier) => [
        [goods, "100", "0", { narration: "Freight in" }],
        [supplier, "0", "100", { narration: "Freight owed" }],
      ]);
      await expect(edit("12")).rejects.toThrow(/has no goods lines to adjust/);
      expect(await stored()).toEqual(untouched);
    });
  });

  it("is refused when the new total falls below the voucher's other lines", async () => {
    await erp(async (w) => {
      const { edit, stored } = await voucherOfOrder(w, (goods, supplier) => [
        [goods, "40", "0"],
        [goods, "60", "0", { narration: "Freight in" }],
        [supplier, "0", "40"],
        [supplier, "0", "60", { narration: "Freight owed" }],
      ]);
      const before = await stored();
      await expect(edit("1")).rejects.toThrow(/below the purchase voucher's other lines/);
      expect(await stored()).toEqual(before);
    });
  });

  it("is refused when another user moved the order to a different voucher meanwhile", async () => {
    await erp(async (w) => {
      const { edit, stored, order } = await voucherOfOrder(w, plain);
      await whileChanging(
        w,
        /from "containers" where .* for update/i,
        ["UPDATE purchase_orders SET voucher_id=NULL WHERE id=$1", [order]],
        () => expect(edit("12")).rejects.toThrow("Purchase order changed concurrently. Reload and try again.")
      );
      expect(await stored()).toEqual(untouched);
    });
  });
});

it("a voucher another workflow owns is corrected only there", async () => {
  await erp(async (w) => {
    const cash = await ledgerOf(w, "TILL", "Cash");
    const cost = await ledgerOf(w, "COST", "Expense");
    const lines: Line[] = [
      [cost, "10", "0"],
      [cash, "0", "10"],
    ];
    const code = async (over: Row) => {
      const id = await voucherOf(w, lines, over);
      const [voucher] = await db.select().from(vouchers).where(eq(vouchers.id, id));
      return db
        .transaction((tx) => requireExternallyEditableVoucher(tx, voucher, id))
        .then(
          () => "editable",
          (error: { code?: string }) => error.code
        );
    };
    expect(await code({})).toBe("editable");
    expect(await code({ source_module: "ERP_MANAGEMENT_REVERSAL" })).toBe("MANAGEMENT_REVERSAL_IMMUTABLE");
    expect(await code({ source_module: "RETAIL", voucher_number: "RETAIL-SACK-SUB-77" })).toBe(
      "RETAIL_SACK_VOUCHER_LOCKED"
    );
    expect(await code({ source_module: "INTERCOMPANY_CONTAINER" })).toBe("IC_VOUCHER_IMMUTABLE");
  });
});

it("an account is not moved between companies while its history is missing, foreign or protected", async () => {
  await erp(async (w) => {
    const other = await w.one(
      "INSERT INTO companies(code,name,company_type) VALUES($1::varchar,$1::text,'erp') RETURNING id",
      [`${w.tag}O`]
    );
    const cash = await ledgerOf(w, "TILL", "Cash");
    const cost = await ledgerOf(w, "COST", "Expense");
    const lines: Line[] = [
      [cost, "10", "0"],
      [cash, "0", "10"],
    ];
    const id = await voucherOf(w, lines);
    const guarded = await voucherOf(w, lines, { voucher_number: "GC-2026-1" });
    const inspect = (ids: number[], source = w.companyId) =>
      db.transaction((tx) => inspectMigrationVouchersTx(tx, ids, source, other, new Set([cash, cost])));
    await expect(inspect([id, 2147483000])).rejects.toThrow("One or more historical vouchers no longer exist.");
    await expect(inspect([id], other)).rejects.toThrow(/belongs to another company/);
    await expect(inspect([guarded])).rejects.toThrow(/GC-2026-1 is controlled by the Golden Coast/);
  });
});

it("nets and bale costs are summed for one company only", async () => {
  await withFactoryWorld(async (w) => {
    const cash = await ledgerOf(w, "TILL", "Cash");
    const cost = await ledgerOf(w, "COST", "Expense");
    const spend = (amount: string) =>
      voucherOf(w, [
        [cost, amount, "0"],
        [cash, "0", amount],
      ]);
    const ids = [await spend("10.25"), await spend("4.50")];
    const query = { companyId: w.companyId, voucherIds: sql`${ids[0]}, ${ids[1]}`, accountIds: [cash] };
    expect(Number(await sumVoucherEntryNets(db, query))).toBe(-14.75);
    expect(Number(await sumVoucherEntryNets(db, { ...query, companyId: w.companyId + 1 }))).toBe(0);
    const s = await stockRows(w);
    const bale = (n: number, total_cost: string) =>
      s.insert("factory_bales", { company_id: w.companyId, reference_number: `${w.tag}${n}`, total_cost });
    const bales = [await bale(1, "8.5"), await bale(2, "1.25")];
    await db.transaction(async (tx) => {
      expect((await factoryBalesCostTx(tx, w.companyId, bales)).toNumber()).toBe(9.75);
      expect((await factoryBalesCostTx(tx, w.companyId + 1, bales)).toNumber()).toBe(0);
      expect((await factoryBalesCostTx(tx, w.companyId, [])).toNumber()).toBe(0);
    });
  });
});
