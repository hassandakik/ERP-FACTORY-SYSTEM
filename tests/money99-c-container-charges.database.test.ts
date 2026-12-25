/**
 * Charges and corrected journals of factory containers, and freight charges on
 * a stock transfer order, sent through the real routes. Everything is rolled back.
 */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { getOrCreateInventoryControlAccount } from "../server/services/accounting/inventoryControlAccount";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ok } from "./helpers/routeReplies";

const BASE = "/api/factory/containers";
describe("goods value of a container whose supplier credit was already corrected", () => {
  async function corrected(w: FactoryWorld) {
    const insert = rowInserter(w.one);
    const supplier = await insert("factory_suppliers", { company_id: w.companyId, name: "Goods House" });
    const { id } = await ok(w, "post", BASE, {
      containerNumber: "FIXED1",
      supplierId: supplier,
      totalKg: "100",
      ratePerKg: "1",
      arrivalDate: "2026-05-04",
    });
    const journal = (number: string) =>
      insert("vouchers", {
        company_id: w.companyId,
        voucher_number: `${number}-${id}`,
        voucher_type: "Journal",
        voucher_date: "2026-05-05",
        total_amount: 100,
      });
    const correction = await journal("FACTORY-PAYABLE-RECLASS-20261015");
    const goods = async () => {
      const [row] = await w.q<{ kg: number; amount: number }>(
        `SELECT c.total_kg::float8 AS kg, v.total_amount::float8 AS amount
           FROM factory_containers c JOIN vouchers v ON v.voucher_number LIKE 'FACTORY-IMPORT-' || c.id || '-%'
          WHERE c.id=$1 AND v.deleted_at IS NULL`,
        [id]
      );
      return row;
    };
    return { url: `${BASE}/${id}`, correction, journal, goods };
  }

  it("cannot change until the correction is undone, while other fields can", () =>
    withFactoryWorld(async (w) => {
      const c = await corrected(w);
      const refused = await w.agent.patch(c.url).send({ totalKg: "120" });
      expect(refused.status, refused.text).toBe(409);
      expect(refused.body).toMatchObject({
        code: "FACTORY_IMPORT_RECLASS_REVIEW_REQUIRED",
        correctionVoucherId: c.correction,
      });
      await ok(w, "patch", c.url, { totalKg: "100", ratePerKg: "1", notes: "Seal checked" });
      expect(await c.goods()).toEqual({ kg: 100, amount: 100 });
      await c.journal("FACTORY-PAYABLE-RECLASS-REV-20261015");
      await ok(w, "patch", c.url, { totalKg: "120" });
      expect(await c.goods()).toEqual({ kg: 120, amount: 120 });
    }));

  it("keeps its freight while two live freight journals exist", () =>
    withFactoryWorld(async (w) => {
      const c = await corrected(w);
      await c.journal("FACTORY-FREIGHT");
      const [{ id, supplier }] = await w.q<{ id: number; supplier: number }>(
        "SELECT id, supplier_id AS supplier FROM factory_containers WHERE company_id=$1",
        [w.companyId]
      );
      await rowInserter(w.one)("vouchers", {
        company_id: w.companyId,
        voucher_number: `FACTORY-FREIGHT-${id}-2`,
        voucher_type: "Journal",
        voucher_date: "2026-05-05",
        total_amount: 5,
      });
      const refused = await w.agent.patch(c.url).send({ freight: "10", freightSupplierId: supplier });
      expect(refused.status, refused.text).toBe(409);
      expect(refused.body.code).toBe("FACTORY_FREIGHT_DUPLICATE_JOURNALS");
    }));
});

describe("a late container charge saved without a journal", () => {
  it("cannot be edited, because its original records must be reconciled first", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const company_id = w.companyId;
      const supplier = await insert("factory_suppliers", {
        company_id,
        name: "Haulier",
        current_raw_material_cost_per_kg_usd: 2,
      });
      const container = await insert("factory_containers", {
        company_id,
        container_number: "LATE1",
        supplier_id: supplier,
        status: "OFFLOADED",
        total_kg: 1000,
        actual_received_kg: 1000,
        rate_per_kg: 2,
        rate_per_kg_usd: 2,
        final_payable_amount: "2000",
      });
      await insert("factory_raw_stock", {
        company_id,
        container_id: container,
        received_kg: 1000,
        used_kg: 0,
        cost_per_kg: 2,
        cost_per_kg_usd: 2,
        offloaded_at: "2026-04-10",
      });
      const url = `${BASE}/${container}/post-offload-charges`;
      await ok(w, "post", url, {
        txDate: "2026-05-05",
        charges: [{ amount: "50", description: "Truck", supplierId: supplier }],
      });
      const [charge] = await ok(w, "get", url);
      await w.q("UPDATE vouchers SET deleted_at=now() WHERE id=$1", [charge.voucherId]);
      await w.q("UPDATE factory_offload_additional_charges SET voucher_id=NULL WHERE id=$1", [charge.id]);
      const refused = await w.agent.patch(`${url}/${charge.id}`).send({
        description: "Truck",
        amount: "60",
        currencyCode: "USD",
        supplierId: supplier,
        txDate: "2026-05-06",
      });
      expect(refused.status).toBeGreaterThanOrEqual(400);
      expect(refused.body.message).toContain("missing historical voucher/daybook links");
      const [after] = await ok(w, "get", url);
      expect(Number(after.amount)).toBe(50);
    }));
});

describe("other charges of a container kept in another currency", () => {
  it("are listed once per container, also when only its charge rows are foreign", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const container = await insert("factory_containers", { company_id: w.companyId, container_number: "EUR1" });
      const charge = (description: string) =>
        insert("factory_container_other_charges", {
          company_id: w.companyId,
          container_id: container,
          description,
          amount: "7",
          currency_code: "EUR",
        });
      const ids = [await charge("Port"), await charge("Scan")];
      const listed = await ok(w, "get", "/api/factory/admin/other-charges-currency-preview");
      expect(listed.containers).toMatchObject([
        { containerId: container, containerNumber: "EUR1", currentCurrency: "EUR", amount: "0" },
      ]);
      expect(listed.containers[0].charges.map((row: { id: number }) => row.id)).toEqual(expect.arrayContaining(ids));
      const refused = await w.agent.post("/api/factory/admin/fix-other-charges-currency").send({ containerIds: [-1] });
      expect(refused.status, refused.text).toBe(400);
      expect(refused.body.message).toBe("Invalid container ID");
    }));
});

describe("freight charges on a stock transfer order", () => {
  async function draftOrder(w: FactoryWorld) {
    const insert = rowInserter(w.one);
    const company_id = w.companyId;
    const shop = await insert("locations", { company_id, code: `${w.tag}S`, name: "Shop" });
    const item = await insert("stock_items", { company_id, code: `${w.tag}I`, name: "Shirts", uom: "BL" });
    await insert("inventory", {
      company_id,
      location_id: w.locationId,
      stock_item_id: item,
      quantity: 10,
      average_rate: 5,
      total_value: 50,
    });
    const voucherId = await insert("vouchers", {
      company_id,
      voucher_number: `${w.tag}ST`,
      voucher_type: "Stock Transfer",
      voucher_date: "2026-01-10",
      total_amount: 20,
      optional: true,
    });
    const transferId = await insert("stock_transfer_vouchers", {
      voucher_id: voucherId,
      source_location_id: w.locationId,
      destination_location_id: shop,
      workflow_origin: "stock_transfer_order",
      inventory_applied: false,
    });
    await insert("stock_transfer_items", {
      transfer_id: transferId,
      stock_item_id: item,
      source_location_id: w.locationId,
      quantity: 4,
      rate: 5,
      total_amount: 20,
    });
    const control = await db.transaction((tx) => getOrCreateInventoryControlAccount(tx, company_id));
    const carrier = await insert("ledger_accounts", {
      company_id,
      code: `${w.tag}CR`,
      name: "Carrier",
      account_type: "Liability",
    });
    const chargeLifecycle = {
      transferId,
      action: "attach",
      expectedRevision: 0,
      requestId: "attach-1",
      keepDraft: true,
      expectedOrder: {
        voucherDate: "2026-01-10",
        destinationLocationId: shop,
        optional: true,
        lines: `${w.locationId}:${item}:4`,
      },
      charges: [
        {
          description: "Freight",
          debitAccountId: control.id,
          creditAccountId: carrier,
          amount: "7",
          currency: "USD",
          fxRateToUsd: "1",
        },
      ],
    };
    return { voucherId, chargeLifecycle };
  }

  it("are kept with the draft, and shown only to a user who may see costs", () =>
    withFactoryWorld(
      async (w) => {
        const { voucherId, chargeLifecycle } = await draftOrder(w);
        const send = (path: string, body: object) => w.agent.post(path).send(body);
        const mixed = await send("/api/stock-transfer-orders", { chargeLifecycle, notes: "also this" });
        expect(mixed.status, mixed.text).toBe(400);
        expect(mixed.body.message).toContain("without unrelated fields");
        const read = (query = "") => ok(w, "get", `/api/stock-transfers?voucherId=${voucherId}${query}`);
        const before = await read("&chargeDetails=1");
        expect(before).not.toHaveProperty("charges");
        const saved = await send("/api/stock-transfer-orders", { chargeLifecycle });
        expect(saved.status, saved.text).toBe(200);
        const detail = await read("&chargeDetails=1");
        expect(detail).toMatchObject({ chargeLifecycleStatus: "draft", chargeRevision: 1 });
        expect(detail.charges).toMatchObject([{ description: "Freight", amount: expect.stringMatching(/^7(\.0+)?$/) }]);
        const plain = await read();
        expect(plain).toMatchObject({ chargeLifecycleStatus: "draft" });
        expect(plain).not.toHaveProperty("charges");
        await w.q("UPDATE users SET hidden_erp_cost_fields=ARRAY['stock_rates'] WHERE id=$1", [w.userId]);
        const hidden = await read("&chargeDetails=1");
        expect(hidden).toMatchObject({ chargeLifecycleStatus: "draft" });
        expect(hidden).not.toHaveProperty("charges");
      },
      { companyType: "erp" }
    ));
});
