/** Raw stock after it arrived: duty, late charges, deductions, supplier rates and the supplier's stock history. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { rowInserter } from "./helpers/insertRow";
import { ledger } from "./helpers/dispatchFlowFixture";
import { MISSING_ID, expectReplies, factoryRate, ok } from "./helpers/routeReplies";

const RAW = "/api/factory/raw-stock";
const row = (w: FactoryWorld, table: string, values: object) =>
  rowInserter(w.one)(table, { company_id: w.companyId, ...values });
const read = async (w: FactoryWorld, table: string, columns: string, id: number) =>
  (await w.q(`SELECT ${columns} FROM ${table} WHERE id = $1`, [id]))[0];
let seq = 0;

/** A received container of 1,000 kg at 2 per kg with its raw stock row. */
async function received(w: FactoryWorld, supplierId: number, values: object = {}, stock: object = {}) {
  const container = await row(w, "factory_containers", {
    container_number: `RAW${++seq}`,
    supplier_id: supplierId,
    status: "OFFLOADED",
    total_kg: 1000,
    actual_received_kg: 1000,
    rate_per_kg: 2,
    rate_per_kg_usd: 2,
    duty_status: "PENDING",
    ...values,
  });
  const raw = await row(w, "factory_raw_stock", {
    container_id: container,
    received_kg: 1000,
    used_kg: 0,
    cost_per_kg: 2,
    cost_per_kg_usd: 2,
    offloaded_at: `2026-04-${String(10 + (seq % 15)).padStart(2, "0")}`,
    ...stock,
  });
  return { container, raw };
}

describe("confirming a container's duty", () => {
  it("adds the duty to the landed cost once and keeps the audit line", () =>
    withFactoryWorld(async (w) => {
      const supplier = await row(w, "factory_suppliers", { name: "Mill" });
      const { container, raw } = await received(w, supplier);
      const url = `/api/factory/containers/${container}/confirm-duty`;
      await expectReplies(w, [
        ["patch", url, { dutyAmount: "0" }, 400, "Valid duty amount is required"],
        ["patch", `/api/factory/containers/${MISSING_ID}/confirm-duty`, { dutyAmount: "5" }, 404],
      ]);
      const done = await ok(w, "patch", url, { dutyAmount: "500", dutyNotes: "Receipt 9", txDate: "2026-05-05" });
      expect(Number(done.newCostPerKg)).toBe(2.5);
      expect(await read(w, "factory_raw_stock", "cost_per_kg_usd::float AS cost", raw)).toEqual({ cost: 2.5 });
      expect(await read(w, "factory_containers", "duty_status AS status, duty_notes AS notes", container)).toEqual({
        status: "CONFIRMED",
        notes: "Receipt 9",
      });
      const log = await ok(w, "get", `/api/factory/containers/${container}/duty-audit-log`);
      expect(log).toHaveLength(1);
      expect(log[0]).toMatchObject({ newDutyStatus: "CONFIRMED", notes: "Receipt 9" });
      await expectReplies(w, [["patch", url, { dutyAmount: "1" }, 400, "Only containers with PENDING duty"]]);
    }));

  it("keeps earlier duty notes and refuses a container whose own rate is unknown", () =>
    withFactoryWorld(async (w) => {
      const supplier = await row(w, "factory_suppliers", { name: "Mill" });
      const noted = await received(w, supplier, { duty_notes: "Awaiting receipt" });
      await ok(w, "patch", `/api/factory/containers/${noted.container}/confirm-duty`, { dutyAmount: 100 });
      expect(await read(w, "factory_containers", "duty_notes AS notes", noted.container)).toEqual({
        notes: "Awaiting receipt",
      });
      const euro = await received(w, supplier, { currency_code: "EUR", fx_rate_confirmed: false, fx_rate_to_usd: 1 });
      await expectReplies(w, [
        ["patch", `/api/factory/containers/${euro.container}/confirm-duty`, { dutyAmount: 100 }, 400, /EUR/],
      ]);
      expect(await read(w, "factory_containers", "duty_status AS status", euro.container)).toEqual({
        status: "PENDING",
      });
    }));
});

describe("charges added after a container was received", () => {
  it("raise the landed cost, can be edited and undone, and pick the right rate", () =>
    withFactoryWorld(async (w) => {
      const supplier = await row(w, "factory_suppliers", { name: "Mill" });
      const haulier = await row(w, "factory_suppliers", { name: "Haulier" });
      const account = await ledger(w, "HANDLING", "Expense");
      const { container, raw } = await received(w, supplier, {
        currency_code: "EUR",
        fx_rate_to_usd: 1.5,
        fx_rate_confirmed: true,
        rate_per_kg: 2,
        rate_per_kg_usd: 3,
      });
      const url = `/api/factory/containers/${container}/post-offload-charges`;
      const cost = async () => (await read(w, "factory_raw_stock", "cost_per_kg_usd::float AS cost", raw)).cost;
      const added = await ok(w, "post", url, {
        txDate: "2026-05-05",
        charges: [
          { amount: "0", description: "Nothing", ledgerAccountId: account },
          { amount: "100", currencyCode: "EUR", ledgerAccountId: account },
          { amount: "50", description: "Truck", supplierId: haulier },
        ],
      });
      expect(added.rawStock ?? added).toBeTruthy();
      const list: { id: number; description: string; amount: string }[] = await ok(w, "get", url);
      expect(list.map((charge) => [charge.description, Number(charge.amount)]).sort()).toEqual([
        ["Post-offload charge", 100],
        ["Truck", 50],
      ]);
      // 1,000 kg at 3 USD, plus 100 EUR at 1.5 and 50 USD.
      expect(await cost()).toBeCloseTo(3.2, 6);
      const truck = list.find((charge) => charge.description === "Truck");
      const edit = `${url}/${truck?.id}`;
      await expectReplies(w, [
        ["patch", edit, { amount: "0", supplierId: haulier }, 400, "amount must be > 0"],
        ["patch", edit, { amount: "5" }, 400, "exactly one ledger account or supplier"],
        ["patch", edit, { amount: "5", supplierId: haulier, ledgerAccountId: account }, 400, "exactly one"],
        ["patch", edit, { amount: "5", supplierId: haulier, currencyCode: "GBP" }, 409],
        [
          "patch",
          `/api/factory/containers/${MISSING_ID}/post-offload-charges/1`,
          { amount: "5", supplierId: haulier },
          404,
        ],
        ["post", url, { charges: [] }, 400, "At least one charge is required"],
        ["post", url, { charges: [{ amount: "0" }] }, 400, "All charge amounts are zero"],
        ["post", url, { charges: [{ amount: "5", currencyCode: "GBP", supplierId: haulier }] }, 409],
      ]);
      await ok(w, "patch", edit, { amount: "150", description: "Truck", supplierId: haulier, txDate: "2026-05-06" });
      expect(await cost()).toBeCloseTo(3.3, 6);
      await ok(w, "patch", edit, { amount: "80", currencyCode: "EUR", ledgerAccountId: account });
      expect(await cost()).toBeCloseTo(3.27, 6);
      const undone = await ok(w, "delete", edit, { undoDate: "2026-05-07" });
      expect(undone).toMatchObject({ action: "UNDO", newContainerCostPerKgUsd: 3.15 });
      expect(await cost()).toBeCloseTo(3.15, 6);
      await expectReplies(w, [
        ["patch", `${edit}/legacy-rebuild`, {}, 400, "legacyBaselineRate is required"],
        [
          "patch",
          `/api/factory/containers/${MISSING_ID}/post-offload-charges/1/legacy-rebuild`,
          { legacyBaselineRate: 2 },
          404,
        ],
      ]);
      await w.q(
        `UPDATE factory_containers SET fx_rate_confirmed = false, fx_rate_to_usd = 1, fx_rate_to_usd_offload = NULL WHERE id = $1`,
        [container]
      );
      await expectReplies(w, [["patch", edit, { amount: "5", supplierId: haulier }, 400, /EUR/]]);
    }));
});

describe("deducting received raw stock", () => {
  const url = `${RAW}/deduct-received`;
  it("takes the newest receipts first and books what is left over as a removal", () =>
    withFactoryWorld(async (w) => {
      await factoryRate(w, "EUR", "1.5");
      const supplier = await row(w, "factory_suppliers", { name: "Mill" });
      const older = await received(w, supplier, {}, { received_kg: 100, offloaded_at: "2026-01-01" });
      const empty = await received(w, supplier, {}, { received_kg: 0, offloaded_at: "2026-02-01" });
      const newest = await received(w, supplier, {}, { received_kg: 50, offloaded_at: "2026-03-01" });
      const kg = async (id: number) => (await read(w, "factory_raw_stock", "received_kg::float AS kg", id)).kg;
      expect(await ok(w, "post", url, { supplierId: supplier, kg: "30" })).toEqual({
        deducted: 30,
        rowsUpdated: 1,
        adjCreated: false,
      });
      expect([await kg(newest.raw), await kg(empty.raw), await kg(older.raw)]).toEqual([20, 0, 100]);
      const over = await ok(w, "post", url, {
        supplierId: supplier,
        kg: "130",
        costPerKg: "2",
        currencyCode: "EUR",
        notes: "Damp",
        reference: "D-1",
        txDate: "2026-05-05",
      });
      expect(over).toEqual({ deducted: 130, rowsUpdated: 2, adjCreated: true });
      expect([await kg(newest.raw), await kg(older.raw)]).toEqual([0, 0]);
      await ok(w, "post", url, { supplierId: supplier, kg: "5" });
      const adjustments = await w.q(
        `SELECT type, kg::float, cost_per_kg::float AS cost, notes, reference FROM factory_raw_material_adjustments WHERE company_id = $1 ORDER BY id`,
        [w.companyId]
      );
      expect(adjustments).toEqual([
        { type: "DEDUCT", kg: 30, cost: 0, notes: null, reference: null },
        { type: "DEDUCT", kg: 120, cost: 2, notes: "Damp", reference: "D-1" },
        { type: "REMOVE", kg: 10, cost: 2, notes: "Damp (auto-adj)", reference: "D-1" },
        { type: "REMOVE", kg: 5, cost: 0, notes: "Deduct from received (auto-adj)", reference: null },
      ]);
      const daybook = await w.q(
        `SELECT tx_date::text AS date, amount_currency::float AS amount, amount_usd::float AS usd FROM factory_daybook_entries
          WHERE company_id = $1 AND tx_type = 'RAW_DEDUCT_RECEIVED'`,
        [w.companyId]
      );
      expect(daybook).toEqual([{ date: "2026-05-05", amount: -260, usd: -390 }]);
      await expectReplies(w, [
        ["post", url, { kg: 1 }, 400, "supplierId is required"],
        ["post", url, { supplierId: supplier, kg: "x" }, 400, "kg must be > 0"],
        ["post", url, { supplierId: supplier, kg: 1, txDate: "5 May" }, 400, "YYYY-MM-DD"],
        ["post", url, { supplierId: supplier, kg: 1, costPerKg: 1, currencyCode: "GBP" }, 409],
      ]);
    }));

  it("lists everything that moved a supplier's stock with this supplier's own cost", () =>
    withFactoryWorld(async (w) => {
      const supplier = await row(w, "factory_suppliers", { name: "Mill" });
      const { container } = await received(w, supplier, { origin: "Poland" });
      await received(w, supplier, {}, { cost_per_kg_usd: null, cost_per_kg: 7 });
      const adjust = (type: string, extra: object = {}) =>
        row(w, "factory_raw_material_adjustments", {
          type,
          kg: 10,
          date: "2026-05-01",
          supplier_id: supplier,
          ...extra,
        });
      await adjust("ADD", { reference: "R-1", cost_per_kg: 3 });
      await adjust("DEDUCT");
      const removed = await adjust("REMOVE");
      const batch = await row(w, "factory_mix_batches", {
        batch_code: `${w.tag}M`,
        name: "Blend",
        batch_date: "2026-05-02",
      });
      const source = (weight: number, cost: number, total: number) =>
        rowInserter(w.one)("factory_mix_batch_sources", {
          mix_batch_id: batch,
          supplier_id: supplier,
          weight_kg: weight,
          cost_per_kg: cost,
          total_cost: total,
        });
      await source(10, 4, 0);
      await source(30, 2, 60);
      const zero = await row(w, "factory_mix_batches", { batch_code: `${w.tag}Z`, batch_number: "2" });
      await rowInserter(w.one)("factory_mix_batch_sources", {
        mix_batch_id: zero,
        supplier_id: supplier,
        weight_kg: 0,
      });
      const history: { label: string; ref: string }[] = await ok(w, "get", `${RAW}/history/${supplier}`);
      const by = (label: string) => history.find((line) => line.label === label);
      expect(by("Manual Addition")).toMatchObject({ ref: "R-1", costPerKg: 3 });
      expect(by("Deduct from Received")).toMatchObject({ kg: 10 });
      expect(by("Manual Deduction")).toMatchObject({ ref: `ADJ-${removed}` });
      expect(by("Mix Batch — Blend")).toMatchObject({ kg: 40, costPerKg: 2.5, type: "USED" });
      expect(by(`Mix Batch — ${w.tag}Z`)).toMatchObject({ kg: 0, costPerKg: 0 });
      const receipts = history.filter((line) => line.label.startsWith("Container Receipt"));
      expect(receipts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ costPerKg: 7, notes: null }),
          expect.objectContaining({ costPerKg: 2, notes: "Origin: Poland" }),
        ])
      );
      expect(container).toBeGreaterThan(0);
      await expectReplies(w, [["get", `${RAW}/history/abc`, null, 400, "Invalid id"]]);
    }));
});

describe("a supplier's locked raw-material rate", () => {
  it("is never recomputed in place, but an earlier rate can be restored", () =>
    withFactoryWorld(async (w) => {
      const supplier = await row(w, "factory_suppliers", { name: "Mill", current_raw_material_cost_per_kg_usd: 9 });
      await received(w, supplier);
      await expectReplies(w, [
        ["post", `${RAW}/supplier-rate/restore-from-audit`, { restorations: [] }, 400, "non-empty array"],
      ]);
      const restored = await ok(w, "post", `${RAW}/supplier-rate/restore-from-audit`, {
        restorations: [
          { supplierId: supplier, rate: "4.25" },
          { supplierId: MISSING_ID, rate: "1" },
          { supplierId: "x", rate: "abc" },
          { supplierId: supplier, rate: "-2" },
        ],
      });
      expect(restored.restored).toBe(1);
      expect(restored.results.map((line: { reason?: string }) => line.reason)).toEqual([
        undefined,
        "Supplier not found in this company",
        "Invalid supplierId or rate",
        "Invalid supplierId or rate",
      ]);
      expect(
        await read(w, "factory_suppliers", "current_raw_material_cost_per_kg_usd::float AS rate", supplier)
      ).toEqual({ rate: 4.25 });
      expect(await ok(w, "get", `${RAW}/supplier-rate/recompute-audit`)).toBeTruthy();
    }));
});
