/**
 * ERP supplier-return lookup, preview and history routes
 * (server/routes/debug/erpSupplierReturnRoutes.ts) against PostgreSQL, one
 * rolled-back transaction per test.
 *
 * Pinned: only suppliers of offloaded containers are offered; every preview
 * refusal (supplier, row count, article code, offload item) is a 400 that
 * writes nothing; a preview maps each row to its candidates and is filtered by
 * the chosen supplier; history lists posted batches and their lines with the
 * requested workbook rows; and when the controlled return migrations are not
 * applied, history is empty and a batch is not found instead of a 500.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { returnSource } from "./helpers/supplierReturnFixture";

const BASE = "/api/erp/supplier-returns";
const preview = (w: FactoryWorld, body: Record<string, unknown>) => w.agent.post(`${BASE}/preview`).send(body);
const batchCount = async (w: FactoryWorld) =>
  (await w.q(`SELECT count(*)::int AS n FROM erp_supplier_return_batches WHERE company_id = $1`, [w.companyId]))[0].n;

describe("supplier return lookup and preview", () => {
  it("offers only the suppliers of offloaded containers", () =>
    withFactoryWorld(async (w) => {
      const offloaded = await returnSource(w);
      await returnSource(w, { containerStatus: "OTW" });
      const res = await w.agent.get(`${BASE}/suppliers`);
      expect(res.status).toBe(200);
      expect(res.body.rows).toEqual([{ id: offloaded.supplierId, name: expect.stringMatching(/^Supplier \d+$/) }]);
    }));

  it("refuses an invalid supplier, row count, article code or offload item and writes nothing", () =>
    withFactoryWorld(async (w) => {
      const row = { code: "A", quantity: 1 };
      const cases: [Record<string, unknown>, string, string][] = [
        [{ supplierId: "abc", rows: [row] }, "RETURN_SUPPLIER_INVALID", "Choose a valid supplier"],
        [{ supplierId: 0, rows: [row] }, "RETURN_SUPPLIER_INVALID", "Choose a valid supplier"],
        [{ supplierId: 1.5, rows: [row] }, "RETURN_SUPPLIER_INVALID", "Choose a valid supplier"],
        [{}, "RETURN_ROWS_INVALID", "Upload between 1 and 1000 rows"],
        [{ rows: [] }, "RETURN_ROWS_INVALID", "Upload between 1 and 1000 rows"],
        [{ rows: Array(1001).fill(row) }, "RETURN_ROWS_INVALID", "Upload between 1 and 1000 rows"],
        [
          { rows: [row, { code: "  ", quantity: 1 }] },
          "RETURN_CODE_INVALID",
          "Row 3: article code is required (max 50 characters)",
        ],
        [{ rows: [{ quantity: 1 }] }, "RETURN_CODE_INVALID", "Row 2: article code is required (max 50 characters)"],
        [
          { rows: [{ code: "X".repeat(51), quantity: 1 }] },
          "RETURN_CODE_INVALID",
          "Row 2: article code is required (max 50 characters)",
        ],
        [{ rows: [{ ...row, offloadItemId: "x" }] }, "RETURN_SOURCE_INVALID", "Row 2: invalid offload item"],
        [{ rows: [{ ...row, offloadItemId: -4 }] }, "RETURN_SOURCE_INVALID", "Row 2: invalid offload item"],
        [{ rows: [{ ...row, offloadItemId: 2.5 }] }, "RETURN_SOURCE_INVALID", "Row 2: invalid offload item"],
      ];
      for (const [body, code, message] of cases) {
        const res = await preview(w, body);
        expect([res.status, res.body], code).toEqual([400, { code, message }]);
      }
      expect(await batchCount(w)).toBe(0);
    }));

  it("maps each row to its candidate sources and filters them by the chosen supplier", () =>
    withFactoryWorld(async (w) => {
      const first = await returnSource(w);
      const second = await returnSource(w, { code: first.code, stockItemId: first.stockItemId, inventory: null });
      const rows = [{ code: ` ${first.code} `, quantity: "4", offloadItemId: "" }];

      const all = await preview(w, { rows, supplierId: null });
      expect(all.status).toBe(200);
      expect(all.body.supplierId).toBeNull();
      expect(all.body.rows[0]).toMatchObject({ row: 2, code: first.code, quantity: "4.000" });
      expect(all.body.rows[0].candidates.map((c: { supplierId: number }) => c.supplierId).sort()).toEqual(
        [first.supplierId, second.supplierId].sort()
      );

      const filtered = await preview(w, { rows, supplierId: String(first.supplierId) });
      expect(filtered.status).toBe(200);
      expect(filtered.body).toMatchObject({ supplierId: first.supplierId, ready: true });
      expect(filtered.body.rows[0]).toMatchObject({
        status: "matched",
        allocatedQty: "4.000",
        unallocatedQty: "0.000",
        allocations: [{ offloadItemId: first.offloadItemId, quantity: "4.000" }],
      });
      expect(filtered.body.rows[0].candidates).toHaveLength(1);

      // A numeric article code is read as text; an unknown one is not ready.
      const unknown = await preview(w, {
        rows: [{ code: 987654321, quantity: 1, offloadItemId: first.offloadItemId }],
      });
      expect(unknown.status).toBe(200);
      expect(unknown.body.ready).toBe(false);
      expect(unknown.body.rows[0]).toMatchObject({ code: "987654321", candidates: [] });
      expect(await batchCount(w)).toBe(0);
    }));
});

describe("supplier return history", () => {
  async function postReturn(w: FactoryWorld) {
    const src = await returnSource(w);
    const res = await w.agent.post(`${BASE}/commit`).send({
      requestKey: `hist-${w.tag}`,
      returnDate: "2026-06-01",
      reason: "damaged",
      fileName: "returns.xlsx",
      lines: [{ offloadItemId: src.offloadItemId, quantity: "3" }],
      requestedRows: [
        { code: src.code, quantity: "3", allocations: [{ offloadItemId: src.offloadItemId, quantity: "3" }] },
      ],
    });
    expect(res.status).toBe(200);
    return { src, batchId: Number(res.body.id) };
  }

  it("lists posted batches and their lines with the requested workbook rows", () =>
    withFactoryWorld(async (w) => {
      const { src, batchId } = await postReturn(w);
      const history = await w.agent.get(`${BASE}/history`);
      expect(history.status).toBe(200);
      expect(history.body.rows).toEqual([
        expect.objectContaining({
          id: String(batchId),
          fileName: "returns.xlsx",
          reason: "damaged",
          returnDate: "2026-06-01",
          totalQty: "3.000",
          supplierCreditUsd: "15.00",
          inventoryReductionUsd: "15.00",
          lineCount: 1,
        }),
      ]);

      const detail = await w.agent.get(`${BASE}/history/${batchId}`);
      expect(detail.status).toBe(200);
      expect(detail.body.rows).toEqual([
        expect.objectContaining({
          articleCode: src.code,
          quantity: "3.000",
          offloadItemId: src.offloadItemId,
          requestedRows: [
            { inputRow: 2, requestedArticleCode: src.code, requestedQuantity: "3.000", allocatedQuantity: "3.000" },
          ],
        }),
      ]);

      for (const bad of ["abc", "0", "1.5"]) {
        const res = await w.agent.get(`${BASE}/history/${bad}`);
        expect([res.status, res.body]).toEqual([400, { code: "RETURN_BATCH_ID_INVALID", message: "Invalid batch" }]);
      }
      expect((await w.agent.get(`${BASE}/history/2147483000`)).body).toEqual({ rows: [] });

      // Without the allocation-rows migration the lines still read, with no requested rows.
      await w.q(`ALTER TABLE erp_supplier_return_allocation_rows RENAME TO erp_supplier_return_allocation_rows_off`);
      const withoutMapping = await w.agent.get(`${BASE}/history/${batchId}`);
      expect(withoutMapping.status).toBe(200);
      expect(withoutMapping.body.rows[0].requestedRows).toEqual([]);
    }));

  it("reports no history and no batch when the return migrations are not applied", () =>
    withFactoryWorld(async (w) => {
      const { batchId } = await postReturn(w);
      await w.q(`ALTER TABLE erp_supplier_return_lines RENAME TO erp_supplier_return_lines_off`);
      expect((await w.agent.get(`${BASE}/history`)).body).toEqual({ rows: [] });
      const detail = await w.agent.get(`${BASE}/history/${batchId}`);
      expect([detail.status, detail.body]).toEqual([
        404,
        { code: "RETURN_BATCH_NOT_FOUND", message: "Return batch not found" },
      ]);
    }));
});
