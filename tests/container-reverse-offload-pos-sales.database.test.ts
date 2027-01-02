/** Reversing a container's offload parks the POS sales of its items; offloading it again posts them back at the new cost. */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { auditPhase3Accounting } from "../server/services/accounting/accounting-audit/accountingAudit";
import { loadDatabasePhase3AccountingAudit } from "../server/services/accounting/scheduled-convergence-reconciliation/databaseAccountingAudit";
import { startPerpetualInventory } from "./helpers/characterizationStock";
import { containerWorld, DAY, tenBales, type ContainerWorld } from "./helpers/money99CContainer";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

/** An ERP company on perpetual inventory, so every sale also carries its cost-of-goods journal. */
const erp = <T>(work: (w: FactoryWorld, c: ContainerWorld) => Promise<T>) =>
  withFactoryWorld(
    async (w) => {
      await startPerpetualInventory(w);
      return work(w, await containerWorld(w));
    },
    { companyType: "erp" }
  );

async function sell(w: FactoryWorld, c: ContainerWorld, quantity: number, more: Record<string, unknown> = {}) {
  const response = await w.agent.post("/api/pos/sales").send({
    locationId: w.locationId,
    items: [{ stockItemId: c.item, quantity, rate: 100 }],
    paymentAccountType: "ledger",
    paymentAccountId: c.cash,
    voucherDate: DAY,
    clientSaleId: randomUUID(),
    ...more,
  });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return Number(response.body.voucher.id);
}

async function reverse(w: FactoryWorld, containerId: number) {
  const response = await w.agent.post(`/api/containers/${containerId}/reverse-offload`).send({});
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body.heldSales as { suspended: number; leftPosted: number };
}

const sale = async (w: FactoryWorld, voucherId: number) =>
  (
    await w.q<{ optional: boolean; cost: string; profit: string; unit: string }>(
      `SELECT v.optional, i.total_cost AS cost, i.profit, i.cost_price AS unit
         FROM vouchers v JOIN sales_items i ON i.voucher_id = v.id WHERE v.id = $1`,
      [voucherId]
    )
  )[0];

/** The cost of goods the ledger carries for the sale: its live COGS journal, or none. */
const cogs = async (w: FactoryWorld, voucherId: number) =>
  (
    await w.q<{ total: string }>(
      "SELECT total_amount AS total FROM vouchers WHERE voucher_number = $1 AND deleted_at IS NULL AND NOT optional",
      [`COGS-${voucherId}`]
    )
  ).map((row) => row.total);

/** What the ledger's Inventory account carries, to compare with the stock on the shelf. */
const ledgerInventory = async (w: FactoryWorld) =>
  Number(
    (
      await w.q<{ net: string }>(
        `SELECT COALESCE(SUM(e.debit_amount - e.credit_amount), 0) AS net
           FROM voucher_entries e
           JOIN vouchers v ON v.id = e.voucher_id AND v.deleted_at IS NULL AND NOT v.optional
           JOIN ledger_accounts a ON a.id = e.ledger_account_id AND a.code = 'INVENTORY'
          WHERE v.company_id = $1`,
        [w.companyId]
      )
    )[0].net
  );

/** What the scheduled accounting reconciliation reports about the sale. */
async function saleAuditIssues(w: FactoryWorld, voucherId: number) {
  const input = await db.transaction((tx) => loadDatabasePhase3AccountingAudit({ tx, companyId: w.companyId }));
  return auditPhase3Accounting(input)
    .issues.filter((issue) => issue.identity === `sale:${voucherId}`)
    .map((issue) => issue.code);
}

/** The sale's stock history, oldest first: where each movement came from, its quantity and its unit cost. */
async function stockHistory(w: FactoryWorld, voucherId: number) {
  const rows = await w.q(
    `SELECT source_type, quantity_delta::float8 AS quantity, unit_cost::float8 AS cost
       FROM canonical_stock_movements WHERE company_id = $1 AND source_id = $2 ORDER BY id`,
    [w.companyId, String(voucherId)]
  );
  return rows.map((row) => `${row.source_type} ${row.quantity} @ ${row.cost}`);
}

const holds = (w: FactoryWorld, containerId: number) =>
  w.q<{ voucher_id: number; open: boolean }>(
    "SELECT voucher_id, restored_at IS NULL AS open FROM container_offload_suspended_sales WHERE container_id = $1 ORDER BY id",
    [containerId]
  );

describe("reversing an offload whose stock the tills already sold", () => {
  it("makes the sale optional, gives its stock back, and takes the container's stock out exactly", () =>
    erp(async (w, c) => {
      const { containerId } = await tenBales(c);
      await c.offload(containerId);
      const voucherId = await sell(w, c, 4);
      expect(await c.stock()).toEqual({ quantity: 6, value: 360 });

      expect(await reverse(w, containerId)).toEqual({ suspended: 1, leftPosted: 0 });

      expect((await sale(w, voucherId)).optional).toBe(true);
      expect(await cogs(w, voucherId)).toEqual([]);
      expect(await c.stock()).toEqual({ quantity: 0, value: 0 });
      expect(await ledgerInventory(w)).toBe(0);
      expect(await c.status(containerId)).toEqual({ status: "OTW", date: null });
      expect(await holds(w, containerId)).toEqual([{ voucher_id: voucherId, open: true }]);
    }));

  it("posts the sale again at the new cost when the container is offloaded again", () =>
    erp(async (w, c) => {
      const { containerId, lineId } = await tenBales(c);
      await c.offload(containerId);
      const voucherId = await sell(w, c, 4);
      expect(await sale(w, voucherId)).toMatchObject({ optional: false, cost: "240.00", profit: "160.00" });
      expect(await cogs(w, voucherId)).toEqual(["240.00"]);
      await reverse(w, containerId);

      // The correction the reversal was for: the bales cost 70, not 60.
      await w.q("UPDATE po_line_items SET rate = 70, line_total = 700 WHERE id = $1", [lineId]);
      const again = await w.agent.post(`/api/containers/${containerId}/offload`).send({
        locationId: w.locationId,
        offloadDate: DAY,
        duties: "0",
        officeCharges: "0",
        transferCharges: "0",
        transportFees: "0",
      });

      expect(again.status, JSON.stringify(again.body)).toBe(200);
      expect(again.body.restoredSales).toEqual({ restored: 1, stillOptional: 0 });
      expect(await sale(w, voucherId)).toEqual({ optional: false, cost: "280.00", profit: "120.00", unit: "70.00" });
      expect(await cogs(w, voucherId)).toEqual(["280.00"]);
      expect(await c.stock()).toEqual({ quantity: 6, value: 420 });
      expect(await ledgerInventory(w)).toBe(420);
      // Parked, posted again, then corrected from the old cost to the new one.
      expect(await stockHistory(w, voucherId)).toEqual([
        "pos-sale -4 @ 60",
        "voucher-optional-toggle-sale 4 @ 60",
        "voucher-optional-toggle-sale -4 @ 60",
        "pos-sale 4 @ 60",
        "pos-sale -4 @ 70",
      ]);
      expect(await saleAuditIssues(w, voucherId)).toEqual([]);
      expect(await holds(w, containerId)).toEqual([{ voucher_id: voucherId, open: false }]);
    }));

  it("posts the sale again when the offload is replayed with no signed-in user", () =>
    erp(async (w, c) => {
      const { containerId } = await tenBales(c);
      await c.offload(containerId);
      const voucherId = await sell(w, c, 4);
      await reverse(w, containerId);

      const again = await c.offload(containerId);

      expect(again.restoredSales).toEqual({ restored: 1, stillOptional: 0 });
      expect(await sale(w, voucherId)).toMatchObject({ optional: false, cost: "240.00", profit: "160.00" });
      expect(await c.stock()).toEqual({ quantity: 6, value: 360 });
    }));

  it("leaves alone a sale made before the container arrived and a sale of another item", () =>
    erp(async (w, c) => {
      const other = await c.stockItem("OTHER");
      for (const stockItemId of [c.item, other])
        await c.insert("inventory", {
          company_id: w.companyId,
          location_id: w.locationId,
          stock_item_id: stockItemId,
          quantity: 5,
          average_rate: 60,
          total_value: 300,
        });
      const before = await sell(w, c, 1, { voucherDate: "2026-01-10" });
      const { containerId } = await tenBales(c);
      await c.offload(containerId);
      const unrelated = await sell(w, c, 1, { items: [{ stockItemId: other, quantity: 1, rate: 100 }] });
      const after = await sell(w, c, 2);

      expect(await reverse(w, containerId)).toEqual({ suspended: 1, leftPosted: 0 });

      expect((await sale(w, before)).optional).toBe(false);
      expect((await sale(w, unrelated)).optional).toBe(false);
      expect((await sale(w, after)).optional).toBe(true);
      expect(await c.stock()).toEqual({ quantity: 4, value: 240 });
    }));

  it("keeps the sale optional and held when the container comes back without enough stock for it", () =>
    erp(async (w, c) => {
      const { containerId, lineId } = await tenBales(c);
      await c.offload(containerId);
      const voucherId = await sell(w, c, 4);
      await reverse(w, containerId);

      await w.q("UPDATE po_line_items SET quantity = 3, line_total = 180 WHERE id = $1", [lineId]);
      const again = await c.offload(containerId);

      expect(again.restoredSales).toEqual({ restored: 0, stillOptional: 1 });
      expect((await sale(w, voucherId)).optional).toBe(true);
      expect(await c.stock()).toEqual({ quantity: 3, value: 180 });
      expect(await holds(w, containerId)).toEqual([{ voucher_id: voucherId, open: true }]);
    }));

  it("drops the hold of a sale that was posted again by hand, and holds it anew on the next reversal", () =>
    erp(async (w, c) => {
      const { containerId } = await tenBales(c);
      await c.offload(containerId);
      const voucherId = await sell(w, c, 4);
      await reverse(w, containerId);
      // Stock found by other means lets the sale be posted again before the container is back.
      await w.q("UPDATE inventory SET quantity = 4, average_rate = 60, total_value = 240 WHERE stock_item_id = $1", [
        c.item,
      ]);
      const byHand = await w.agent.patch(`/api/vouchers/${voucherId}/optional`).send({ optional: false });
      expect(byHand.status, JSON.stringify(byHand.body)).toBe(200);

      const again = await c.offload(containerId);
      expect(again.restoredSales).toEqual({ restored: 0, stillOptional: 0 });
      expect(await holds(w, containerId)).toEqual([{ voucher_id: voucherId, open: false }]);

      expect(await reverse(w, containerId)).toEqual({ suspended: 1, leftPosted: 0 });
      expect(await holds(w, containerId)).toEqual([
        { voucher_id: voucherId, open: false },
        { voucher_id: voucherId, open: true },
      ]);
    }));

  it("refuses to delete the container while a sale waits for it, and deletes it once none does", () =>
    erp(async (w, c) => {
      const { containerId } = await tenBales(c);
      await c.offload(containerId);
      const voucherId = await sell(w, c, 4);
      await reverse(w, containerId);
      const [order] = await w.q<{ id: number }>("SELECT id FROM purchase_orders WHERE container_id = $1", [
        containerId,
      ]);

      // Directly, and by deleting its only purchase order: both would lose the list of waiting sales.
      for (const path of [`/api/containers/${containerId}`, `/api/purchase-orders/${order.id}`]) {
        const refused = await w.agent.delete(path);
        expect(refused.status, JSON.stringify(refused.body)).toBe(409);
        expect(refused.body).toMatchObject({ code: "CONTAINER_HAS_HELD_POS_SALES", params: { count: 1 } });
      }
      expect(await holds(w, containerId)).toEqual([{ voucher_id: voucherId, open: true }]);
      expect(await c.status(containerId)).toEqual({ status: "OTW", date: null });

      // Posted again by hand, the sale no longer waits for the container.
      await w.q("UPDATE inventory SET quantity = 4, average_rate = 60, total_value = 240 WHERE stock_item_id = $1", [
        c.item,
      ]);
      const byHand = await w.agent.patch(`/api/vouchers/${voucherId}/optional`).send({ optional: false });
      expect(byHand.status, JSON.stringify(byHand.body)).toBe(200);
      const deleted = await w.agent.delete(`/api/containers/${containerId}`);

      expect(deleted.status, JSON.stringify(deleted.body)).toBe(200);
      expect((await sale(w, voucherId)).optional).toBe(false);
      expect(await w.q("SELECT id FROM containers WHERE id = $1", [containerId])).toEqual([]);
    }));

  it("leaves posted a sale the books refuse to change, and still reverses the offload", () =>
    erp(async (w, c) => {
      const { containerId } = await tenBales(c);
      await c.offload(containerId);
      const voucherId = await sell(w, c, 4);
      // A supplier-partner sale carries linked settlements and cannot be made optional.
      await w.q("UPDATE companies SET company_type = 'supplier_partner' WHERE id = $1", [w.companyId]);

      expect(await reverse(w, containerId)).toEqual({ suspended: 0, leftPosted: 1 });

      expect((await sale(w, voucherId)).optional).toBe(false);
      expect(await c.status(containerId)).toEqual({ status: "OTW", date: null });
      expect(await holds(w, containerId)).toEqual([]);
    }));
});
