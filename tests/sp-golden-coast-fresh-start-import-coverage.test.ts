/**
 * Golden Coast Fresh Start Excel container import
 * (server/routes/sp/spGoldenCoastFreshStartImportRoute.ts) over HTTP
 * against PostgreSQL, one rolled-back supplier-partner company per test.
 *
 * Pinned refusals (nothing written): a non supplier-partner company, a body
 * that is not a parsed Excel container, a supplier link, a company without
 * Golden Coast setup, a missing or duplicated OTW clearing account, a foreign
 * stock item, a non-positive total or out-of-range discount, a negative fee,
 * and a total that does not reconcile. The success path posts a balanced
 * voucher and writes the container with its lines; the same idempotency key
 * replays it; a different key with the same container number is a duplicate;
 * a replayed voucher whose container vanished is reported as corrupt.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const URL = "/api/sp/golden-coast/phase8/containers/import-excel";

async function goldenCoast(w: FactoryWorld, opts: { clearing?: number; capital?: boolean } = {}) {
  await w.q(`UPDATE companies SET company_type = 'supplier_partner' WHERE id = $1`, [w.companyId]);
  const ledger = (code: string, type: string, subType: string) =>
    w.one(
      `INSERT INTO ledger_accounts (company_id, code, name, account_type, sub_type)
       VALUES ($1, $2::varchar, $2::text, $3, $4) RETURNING id`,
      [w.companyId, `${w.tag}${code}`, type, subType]
    );
  if (opts.capital !== false) {
    await ledger("PC", "Equity", "gc_partner_capital");
    await ledger("OC", "Equity", "gc_owner_capital");
  }
  await ledger("SAV", "Loans", "gc_hassan_savings");
  const otw = await ledger("OTW", "Asset", "sp_goods_otw");
  await ledger("SIH", "Asset", "sp_stock");
  await ledger("RES", "Asset", "sp_prepaid_expenses");
  const clearing: number[] = [];
  for (let i = 0; i < (opts.clearing ?? 1); i += 1) {
    clearing.push(await ledger(`CLR${i}`, "Liability", "sp_otw_clearing"));
  }
  const item = await w.one(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Bales', 'pcs') RETURNING id`,
    [w.companyId, `${w.tag}SI`]
  );
  return { otw, clearing, item };
}

function body(item: number, extra: Record<string, unknown> = {}) {
  return {
    importSource: "excel",
    containerNumber: "FSCU1234567",
    invoiceNumber: "FS-INV-1",
    invoiceDate: "2026-09-05",
    invoiceTotalUsd: "190",
    discountPct: "10",
    freightEstimateUsd: "5",
    surchargeUsd: "3",
    fumigationUsd: "1",
    documentChargesUsd: "1",
    lines: [{ stockItemId: item, articleCode: "BAG", description: "Bag", qty: "10", unitRateUsd: "20" }],
    ...extra,
  };
}

const containers = (w: FactoryWorld) =>
  w.q(`SELECT id, container_number, supplier_id, goods_otw_voucher_id FROM sp_containers WHERE company_id = $1`, [
    w.companyId,
  ]);

let requestSeq = 0;
const post = (w: FactoryWorld, payload: string | object, key = `${w.tag}-R${++requestSeq}`) =>
  w.agent.post(URL).set("X-Idempotency-Key", key).send(payload);

/**
 * The voucher-path request boundary answers a repeated key from its own guard
 * row. Wait for that row to complete, then drop it so the repeated request
 * reaches the handler's own replay logic.
 */
async function forgetRequestGuard(w: FactoryWorld, key: string) {
  for (let i = 0; i < 50; i += 1) {
    const [row] = await w.q(
      `SELECT state FROM voucher_path_request_guards WHERE company_id = $1 AND idempotency_key = $2`,
      [w.companyId, key]
    );
    if (row?.state === "completed") break;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await w.q(`DELETE FROM voucher_path_request_guards WHERE company_id = $1 AND idempotency_key = $2`, [
    w.companyId,
    key,
  ]);
}

describe("Fresh Start Excel import refusals", () => {
  it("refuses a company that is not a supplier partner", () =>
    withFactoryWorld(async (w) => {
      const res = await post(w, { importSource: "excel" });
      expect(res.status).toBe(403);
      expect(await containers(w)).toEqual([]);
    }));

  it("refuses a non-Excel body and a supplier link before touching the books", () =>
    withFactoryWorld(async (w) => {
      const { item } = await goldenCoast(w);
      const notExcel = await post(w, body(item, { importSource: "manual" }));
      expect(notExcel.status).toBe(400);
      expect(notExcel.body.message).toMatch(/parsed Excel container/);
      const supplier = await post(w, body(item, { supplierId: 7 }));
      expect(supplier.status).toBe(400);
      expect(supplier.body.message).toMatch(/must not have a supplier/);
      // An empty-string or zero supplier is treated as "no supplier".
      const blank = await post(w, body(item, { supplierId: "", invoiceTotalUsd: "0" }));
      expect(blank.status).toBe(400);
      expect(blank.body.message).toMatch(/Invalid invoice total/);
      const zero = await post(w, body(item, { supplierId: 0, discountPct: "101" }));
      expect(zero.status).toBe(400);
      expect(zero.body.message).toMatch(/Invalid invoice total or discount/);
      expect(await containers(w)).toEqual([]);
    }));

  it("refuses a company without Golden Coast capital accounts", () =>
    withFactoryWorld(async (w) => {
      const { item } = await goldenCoast(w, { capital: false });
      const res = await post(w, body(item));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("GC_PHASE8_NOT_CONFIGURED");
    }));

  it("refuses a missing or ambiguous OTW clearing account", () =>
    withFactoryWorld(async (w) => {
      const { item } = await goldenCoast(w, { clearing: 0 });
      const none = await post(w, body(item));
      expect(none.status).toBe(409);
      expect(none.body.code).toBe("GC_PHASE8_ROLES_INVALID");
      await w.q(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type, sub_type)
         VALUES ($1, $2::varchar, $2::text, 'Liability', 'sp_otw_clearing'),
                ($1, $3::varchar, $3::text, 'Liability', 'sp_otw_clearing')`,
        [w.companyId, `${w.tag}C1`, `${w.tag}C2`]
      );
      const two = await post(w, body(item));
      expect(two.status).toBe(409);
      expect(two.body.message).toMatch(/Exactly one active GC Goods OTW Clearing/);
      expect(await containers(w)).toEqual([]);
    }));

  it("refuses another company's stock item, bad fees and an unreconciled total", () =>
    withFactoryWorld(async (w) => {
      const { item } = await goldenCoast(w);
      const other = await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
        `${w.tag}O`,
      ]);
      const foreign = await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Foreign', 'pcs') RETURNING id`,
        [other, `${w.tag}FI`]
      );
      const foreignRes = await post(w, body(foreign));
      expect(foreignRes.status).toBe(400);
      expect(foreignRes.body.code).toBe("GC_PHASE8_STOCK_ITEM_INVALID");
      const negativePct = await post(w, body(item, { discountPct: "-1" }));
      expect(negativePct.status).toBe(400);
      const fee = await post(w, body(item, { surchargeUsd: "-2" }));
      expect(fee.status).toBe(400);
      expect(fee.body.message).toMatch(/fees cannot be negative/);
      const mismatch = await post(w, body(item, { invoiceTotalUsd: "250" }));
      expect(mismatch.status).toBe(409);
      expect(mismatch.body.code).toBe("GC_PHASE8_INVOICE_TOTAL_MISMATCH");
      const invalid = await post(w, body(item, { lines: [] }));
      expect(invalid.status).toBe(400);
      expect(await containers(w)).toEqual([]);
    }));
});

describe("Fresh Start Excel import posting", () => {
  it("revises the open PO and funding once, retaining discounts, fees and duplicate products", () =>
    withFactoryWorld(async (w) => {
      const { item } = await goldenCoast(w);
      const imported = await post(w, body(item));
      const { container, lines } = imported.body;
      const { poSnapshot } = await import("../shared/freshStartPo");
      const replacement = await w.one(
        "INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'New', 'pcs') RETURNING id",
        [w.companyId, w.tag + "NEW"]
      );
      const edit = {
        action: "revise-po",
        containerId: container.id,
        expected: poSnapshot(container, lines),
        lines: [
          { id: lines[0].id, stockItemId: replacement, qty: "2", unitRateUsd: "25.3125" },
          { id: null, stockItemId: replacement, qty: "1", unitRateUsd: "10" },
        ],
      };
      const saved = await post(w, edit);
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body.invoiceTotalUsd).toBe("64.56");
      expect((await post(w, edit)).status).toBe(409);
      const entries = await w.q(
        "SELECT debit_amount AS dr, credit_amount AS cr FROM voucher_entries WHERE voucher_id = $1 ORDER BY debit_amount DESC",
        [container.goodsOtwVoucherId]
      );
      expect(entries.map((entry) => [Number(entry.dr), Number(entry.cr)])).toEqual([[64.56, 0], [0, 64.56]]);
      const result = await w.q("SELECT id, stock_item_id FROM sp_container_lines WHERE container_id = $1 ORDER BY id", [container.id]);
      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({ id: lines[0].id, stock_item_id: replacement });
    }));

  it("posts the funding voucher, replays the same key and refuses a duplicate container", () =>
    withFactoryWorld(async (w) => {
      const { item, otw, clearing } = await goldenCoast(w);
      const key = `${w.tag}-FIRST`;
      const res = await post(w, body(item), key);
      expect(res.status, res.text).toBe(200);
      expect(res.body.replayed).toBe(false);
      expect(res.body.container).toMatchObject({ supplierId: null, invoiceTotalUsd: "190.0000" });
      expect(res.body.lines).toHaveLength(1);
      const voucherId = Number(res.body.posting.voucher.id);
      const entries = await w.q(
        `SELECT ledger_account_id, debit_amount::numeric::text AS dr, credit_amount::numeric::text AS cr
           FROM voucher_entries WHERE voucher_id = $1 ORDER BY debit_amount DESC`,
        [voucherId]
      );
      expect(entries.map((e) => [e.ledger_account_id, Number(e.dr), Number(e.cr)])).toEqual([
        [otw, 190, 0],
        [clearing[0], 0, 190],
      ]);

      await forgetRequestGuard(w, key);
      const replay = await post(w, body(item), key);
      expect(replay.status).toBe(200);
      expect(replay.body.posting.replayed).toBe(true);
      expect(replay.body.replayed).toBe(true);
      expect(replay.body.container.id).toBe(res.body.container.id);

      const duplicate = await post(w, body(item, { invoiceNumber: "FS-INV-2" }));
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.code).toBe("GC_PHASE8_DUPLICATE_CONTAINER");
      expect(await containers(w)).toHaveLength(1);
    }));

  it("imports and offloads repeated stock items at their original rates as distinct FIFO lots", () =>
    withFactoryWorld(async (w) => {
      const { item } = await goldenCoast(w);
      const res = await post(
        w,
        body(item, {
          invoiceTotalUsd: "1375",
          discountPct: "0",
          freightEstimateUsd: "0",
          surchargeUsd: "0",
          fumigationUsd: "0",
          documentChargesUsd: "0",
          lines: [
            { stockItemId: item, articleCode: "BAG", qty: "30", unitRateUsd: "37.50" },
            { stockItemId: item, articleCode: "BAG", qty: "20", unitRateUsd: "12.50" },
          ],
        })
      );
      expect(res.status, res.text).toBe(200);
      const lines = res.body.lines;
      expect(
        lines.map((line: { qty: string; unitRateUsd: string }) => [Number(line.qty), Number(line.unitRateUsd)])
      ).toEqual([
        [30, 37.5],
        [20, 12.5],
      ]);
      const offloadKey = `${w.tag}-OFFLOAD`;
      const offload = await w.agent
        .post("/api/sp/golden-coast/phase8/offload")
        .set("X-Idempotency-Key", offloadKey)
        .send({
          clientRequestId: offloadKey,
          containerId: res.body.container.id,
          locationId: w.locationId,
          offloadDate: "2026-09-06",
          charges: [],
        });
      expect(offload.status, offload.text).toBe(200);
      expect(Number(offload.body.offload.totalQty)).toBe(50);
      expect(Number(offload.body.offload.totalFinalCostUsd)).toBe(1375);
      const lots = await w.q(
        `SELECT container_line_id, qty_in, final_unit_cost_usd FROM sp_stock_movements
          WHERE company_id = $1 AND container_id = $2 ORDER BY container_line_id`,
        [w.companyId, res.body.container.id]
      );
      expect(lots.map((lot) => [lot.container_line_id, Number(lot.qty_in), Number(lot.final_unit_cost_usd)])).toEqual([
        [lines[0].id, 30, 37.5],
        [lines[1].id, 20, 12.5],
      ]);
    }));

  it("reports a replayed voucher whose container document is gone as corrupt", () =>
    withFactoryWorld(async (w) => {
      const { item } = await goldenCoast(w);
      const key = `${w.tag}-GONE`;
      const first = await post(w, body(item, { containerNumber: "" }), key);
      expect(first.status, first.text).toBe(200);
      expect(first.body.container.containerNumber).toBeNull();
      await w.q(`DELETE FROM sp_container_lines WHERE company_id = $1`, [w.companyId]);
      await w.q(`DELETE FROM sp_containers WHERE company_id = $1`, [w.companyId]);
      expect(await containers(w)).toEqual([]);
      await forgetRequestGuard(w, key);
      const replay = await post(w, body(item, { containerNumber: "" }), key);
      expect(replay.status).toBe(409);
      expect(replay.body.code).toBe("GC_PHASE8_IDEMPOTENCY_CORRUPT");
    }));
});
