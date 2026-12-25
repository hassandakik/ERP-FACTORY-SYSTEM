/** What the stock and inventory accounting screens report, repair and refuse. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { logger } from "../server/lib/logger";
import { erpInventoryAccountingAuditTx } from "../server/services/accounting/perpetualInventory/erpInventoryAccountingAudit";
import { db } from "../server/db";
import { startPerpetualInventory } from "./helpers/characterizationStock";
import { DAY, failStatements, stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok } from "./helpers/routeReplies";

afterEach(() => vi.restoreAllMocks());

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });
/** The same world, signed in as another role. */
const as = async (w: FactoryWorld, role: string) => ({ ...w, agent: await w.agentFor(role) });
const PLAN = "0".repeat(64);
const CLOSED = "ACCOUNTING_PERIOD_CLOSED";

describe("inventory accounting audit", () => {
  it("compares every kind of stock document with its posting", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Shirts");
      await startPerpetualInventory(w);
      const note = await s.voucher("Credit Note", { voucher_number: "CN-1" });
      await s.insert("credit_note_items", {
        voucher_id: note,
        location_id: w.locationId,
        stock_item_id: item,
        quantity: "2",
        rate: "9",
        total_value: "18",
        inventory_cost: "3",
      });
      const transfer = await s.voucher("Stock Transfer", { voucher_number: "ST-1" });
      await s.insert("stock_transfer_vouchers", { voucher_id: transfer, destination_location_id: w.locationId });
      const container_id = await s.container({ container_number: "C-1", offload_date: DAY });
      const offload_id = await s.insert("container_offloads", {
        container_id,
        location_id: w.locationId,
        additional_cost_per_bale: "0",
        total_bales: "2",
      });
      const line = { stock_item_id: item, quantity: "2", rate: "5", total_value: "10" };
      await s.insert("container_offload_items", { offload_id, ...line });
      const movement = { source_type: "test", source_id: "1", source_number: "INV-MOVE-1", movement_date: DAY };
      await s.insert("inventory_value_movements", { company_id: w.companyId, ...movement, value_delta: "4" });
      const audit = await ok(await as(w, "Developer"), "get", `/api/accounting/erp-inventory/audit?asOfDate=${DAY}`);
      expect(audit.accountingMode).toBe("PERPETUAL");
      const found = audit.journals.map((row: Record<string, unknown>) => [
        row.kind,
        row.documentNumber,
        row.expectedStockMovement,
        row.status,
      ]);
      expect(found).toEqual([
        ["offload", "C-1", "10.00", "missing"],
        ["inventory_movement", "INV-MOVE-1", "4.00", "missing"],
        ["credit_debit_note", "CN-1", "6.00", "cost_mismatch"],
        ["transfer", "ST-1", "0.00", "review"],
      ]);
      expect(audit.summary).toMatchObject({ sources: 4, posted: 0, missing: 2, mismatched: 1, review: 1 });
      const nobody = db.transaction((tx) => erpInventoryAccountingAuditTx(tx, { companyId: 0 }));
      await expect(nobody).rejects.toThrow("INVENTORY_AUDIT_INVALID_COMPANY");
    }));

  it("a company whose stock and ledger differ is not ready", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      await s.hold(w.locationId, await s.item("Shirts"), "2", "5", "10");
      await startPerpetualInventory(w);
      const report = await ok(await as(w, "Developer"), "get", "/api/accounting/erp-inventory/readiness");
      expect(report).toMatchObject({ ready: false, reconciliation: { reconciled: false } });
      expect(report.reconciliation.differences).toBeGreaterThan(0);
      expect(report.blockers.map((row: { code: string }) => row.code)).toContain("RECONCILIATION_DIFFERENCE");
    }));

  it("a retail company waits for its retail stock opening", () =>
    withFactoryWorld(
      async (w) => {
        const s = await stockRows(w);
        await s.account("RETAIL-INVENTORY", "Current Asset");
        const report = await ok(await as(w, "Developer"), "get", "/api/accounting/erp-inventory/readiness");
        const retail = report.blockers.find((row: { code: string }) => row.code === "RETAIL_INVENTORY_UNRECONCILED");
        expect(retail).toMatchObject({ count: 1, message: expect.stringContaining("opening has not been applied") });
      },
      { companyType: "retail" }
    ));
});

describe("resolving stock at locations that no longer exist", () => {
  const URL = "/api/accounting/perpetual-inventory/readiness-resolution";
  const lost = 1_999_999;
  /** Rows left behind by a location that was removed before the database kept them together. */
  const orphan = async (w: FactoryWorld, work: () => Promise<unknown>) => {
    await w.q("SET LOCAL session_replication_role = replica");
    await work();
    await w.q("SET LOCAL session_replication_role = origin");
  };

  it("writes off exactly the reviewed rows, a shortage included, and journals the value", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      await startPerpetualInventory(w);
      const [shirts, hats] = [await s.item("Shirts"), await s.item("Hats")];
      await orphan(w, async () => {
        await s.hold(lost, shirts, "4", "2", "8");
        await s.hold(lost, hats, "-3", "2", "-6");
        const layer = { location_id: lost, stock_item_id: hats, qty: "3", provisional_rate: "2" };
        await s.insert("inventory_negative_layers", { company_id: w.companyId, ...layer, source_voucher_type: "sale" });
      });
      const { planHash, orphanedLocations } = await ok(w, "get", URL);
      expect(orphanedLocations).toEqual([expect.objectContaining({ locationId: lost, items: 2, value: "2.00" })]);
      const owner = await as(w, "Owner");
      const apply = (locationId: number, action: string, hash = planHash) => ({
        confirm: true,
        planHash: hash,
        actions: [{ locationId, action }],
      });
      await expectReplies(owner, [
        ["post", `${URL}/apply`, { confirm: false, planHash }, 400, "Confirmation is required"],
        ["post", `${URL}/apply`, { confirm: true, planHash: "x" }, 400, "The reviewed plan hash is required"],
        ["post", `${URL}/apply`, apply(lost, "writeOff", PLAN), 409],
        ["post", `${URL}/apply`, apply(w.locationId, "writeOff"), 400],
        ["post", `${URL}/apply`, { confirm: true, planHash, actions: [] }, 400],
      ]);
      const done = await ok(owner, "post", `${URL}/apply`, apply(lost, "writeOff"));
      expect(done).toMatchObject({ restored: [], writtenOff: [lost], journals: [expect.any(String)] });
      expect(await s.balance(lost, shirts)).toMatchObject({ quantity: 0, value: 0 });
      expect(await s.balance(lost, hats)).toMatchObject({ quantity: 0, value: 0 });
      expect(await w.q("SELECT id FROM inventory_negative_layers WHERE location_id = $1", [lost])).toEqual([]);
    }));

  it("leaves stock another company also keeps at that location alone", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const own = await s.item("Shirts");
      await orphan(w, () => s.hold(lost, own, "4", "2", "8"));
      const company_id = await s.insert("companies", { code: `${w.tag}O`, name: "Other" });
      const stock_item_id = await s.insert("stock_items", { company_id, code: "O1", name: "Other", uom: "PCS" });
      const row = { company_id, location_id: lost, stock_item_id, quantity: "1", average_rate: "1", total_value: "1" };
      await orphan(w, () => s.insert("inventory", row));
      const { planHash } = await ok(w, "get", URL);
      const owner = await as(w, "Owner");
      const body = { confirm: true, planHash, actions: [{ locationId: lost, action: "writeOff" }] };
      const refused = await ok(owner, "post", `${URL}/apply`, body, 409);
      expect(refused.code).toBe("LOCATION_SHARED");
    }));
});

describe("the inventory side of old stock adjustments", () => {
  it("is applied only from the reviewed plan, in an open period", () =>
    erp(async (w) => {
      const base = "/api/accounting/stock-adjustment-inventory-side";
      const owner = await as(w, "Owner");
      const body = { confirm: true, planHash: PLAN };
      const fault = failStatements(w, /pg_advisory|from vouchers|from "vouchers"|stock_adjustment/i);
      await expectReplies(owner, [
        ["get", `${base}/plan`, null, 500],
        ["post", `${base}/apply`, body, 500],
      ]);
      fault();
      const closed = failStatements(w, /pg_advisory|from vouchers|from "vouchers"|stock_adjustment/i, CLOSED);
      await expectReplies(owner, [["post", `${base}/apply`, body, 409, /Accounting period closed/]]);
      closed();
      await expectReplies(owner, [
        ["post", `${base}/apply`, { confirm: false }, 400, "Confirmation is required"],
        ["post", `${base}/apply`, { confirm: true, planHash: "x" }, 400, "The reviewed plan hash is required"],
      ]);
      const refused = await owner.agent.post(`${base}/apply`).send(body);
      expect([400, 409]).toContain(refused.status);
      expect(refused.body.code).toMatch(/NOTHING_TO_APPLY|PLAN_CHANGED/);
    }));
});

describe("production raw stock", () => {
  it("a container is taken in once, with a weight and a cost", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const url = "/api/production-raw-stock/offload";
      const bare = await s.container();
      const full = await s.container({ total_kg: "100", rate_per_kg: "2" });
      await expectReplies(w, [
        ["post", url, {}, 400, "Missing required field: containerId"],
        ["post", url, { containerId: MISSING_ID }, 404, "Container not found"],
        ["post", url, { containerId: bare }, 400, /Received weight is required/],
        ["post", url, { containerId: bare, receivedKg: 5 }, 400, /Cost per kg is required/],
      ]);
      const recover = failStatements(w, /insert into "production_raw_stock"/i);
      await expectReplies(w, [["post", url, { containerId: full }, 400]]);
      recover();
      const stored = await ok(w, "post", url, { containerId: full, receivedKg: 90 });
      expect([Number(stored.receivedKg), Number(stored.costPerKg)]).toEqual([90, 2]);
      await expectReplies(w, [["post", url, { containerId: full }, 409, /already offloaded/]]);
      await expectReplies(w, [["post", "/api/mix-batches/abc/sources", {}, 400]]);
      const source = { weightKg: "1", costPerKg: "1", totalCost: "1" };
      await expectReplies(w, [
        ["post", `/api/mix-batches/${MISSING_ID}/sources`, source, 404, "Mix batch not found"],
        ["get", "/api/mix-batches/abc/sources", null, 400, "Invalid mix batch ID"],
      ]);
    }));
});

describe("stock count sessions", () => {
  it("a fault is reported and no session is opened for a location of another company", () =>
    withFactoryWorld(
      async (w) => {
        const url = "/api/pos/retail/stock-counts";
        await expectReplies(w, [["post", url, { locationId: MISSING_ID }, 400]]);
        const recover = failStatements(w, /retail_stock_count/);
        await expectReplies(w, [
          ["get", url, null, 400],
          ["get", `${url}/page`, null, 400],
          ["get", `${url}/report`, null, 400],
          ["get", `${url}/5`, null, 400],
          ["get", `${url}/5/variance`, null, 400],
        ]);
        recover();
        expect(await w.q("SELECT id FROM retail_stock_count_sessions WHERE company_id = $1", [w.companyId])).toEqual(
          []
        );
      },
      { companyType: "retail" }
    ));
});

describe("transfers entered at a point of sale", () => {
  it("a closed period refuses the transfer; a notice that cannot be sent does not undo it", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const [shop, item] = [await s.place("Shop"), await s.item("Shirts")];
      await s.hold(w.locationId, item, "10", "2", "20");
      const pos = await w.agentFor("POS");
      await w.q("UPDATE user_company_roles SET assigned_location_id = $1 WHERE company_id = $2 AND role = 'POS'", [
        w.locationId,
        w.companyId,
      ]);
      const body = {
        voucherId: await s.voucher("Stock Transfer"),
        destinationLocationId: shop,
        items: [{ sourceLocationId: w.locationId, stockItemId: item, quantity: "4", rate: "2" }],
      };
      const closed = failStatements(w, /insert into "stock_transfer_items"/i, CLOSED);
      const refused = await pos.post("/api/stock-transfers").send(body);
      closed();
      expect([refused.status, refused.body.code], refused.text).toEqual([409, CLOSED]);
      expect(await s.balance(w.locationId, item)).toMatchObject({ quantity: 10 });
      const logged = vi.spyOn(logger, "error");
      const recover = failStatements(w, /transfer_wa_group_chat_id" from "locations"/i);
      const saved = await pos.post("/api/stock-transfers").send(body);
      expect(saved.status, saved.text).toBe(201);
      await vi.waitFor(() =>
        expect(logged).toHaveBeenCalledWith(expect.stringContaining("[TransferWA]"), expect.anything())
      );
      recover();
      expect(await s.balance(shop, item)).toMatchObject({ quantity: 4, value: 8 });
    }));
});
