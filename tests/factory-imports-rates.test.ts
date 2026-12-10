/**
 * Phase 19 (C) — factory writers, imports, rates and intercompany transfer legs.
 *
 *   F2  POST /api/factory/raw-stock/update-cost is retired (410).
 *   F3  bale status / bulk-status / delete: Admin/Owner, value-neutral changes
 *       only (409 otherwise, nothing written), audited in the transaction.
 *   F7  bale Excel import, opening raw-stock import, company-data import:
 *       Admin/Owner, one transaction holding the cut-over lock, audited,
 *       refused after the cut-over; the reimport keeps only this company's
 *       costed mix ids; Excel-imported bales belong to an import batch.
 *   I2  location cost-price import: Admin/Owner, Decimal at 6dp, audited,
 *       refused after the cut-over.
 *
 *   M2, M3 and MC-2 (rates and intercompany transfer legs) live in
 *   tests/factory-rates-transfer-legs.test.ts; both share
 *   tests/helpers/factoryImportsRatesFixture.ts.
 */
import request from "supertest";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

import { db, pool } from "../server/db";
import { perpetualReadinessReport } from "../server/services/accounting/perpetualInventory/readiness";
import { assertStockImportAllowedTx } from "../server/services/factory/stockImportPolicy";
import { factoryStockValuation } from "../server/services/accounting/perpetualInventory/factoryValuation";
import { baleValueClass, isValueNeutralBaleStatusChange } from "../server/services/factory/baleStatusPolicy";
import { runWithDatabaseMaintenanceScope } from "../server/services/security/databaseScopeRuntimeContext";
import { type TestContext } from "./setup";
import { excel, insertId, setupFactoryImportsRatesFixture } from "./helpers/factoryImportsRatesFixture";

const PREFIX = "p19c";

const asMaintenance = <T>(work: () => Promise<T>) => runWithDatabaseMaintenanceScope("phase19c-test", work);

const fixture = setupFactoryImportsRatesFixture(PREFIX);
const { ids } = fixture;
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let companyB: number;
beforeAll(() => {
  ({ ctx, agent, companyB } = fixture);
});

async function setCutover(companyId: number, effectiveFrom: string | null) {
  await pool.query(`DELETE FROM gl_inventory_cutovers WHERE company_id = $1`, [companyId]);
  if (effectiveFrom) {
    await pool.query(
      `INSERT INTO gl_inventory_cutovers (company_id, effective_from, opening_plan, applied_by)
       VALUES ($1, $2, '{}'::jsonb, 'test')`,
      [companyId, effectiveFrom]
    );
  }
}

async function asRole<T>(role: string, work: (roleAgent: ReturnType<typeof request.agent>) => Promise<T>): Promise<T> {
  await pool.query(`UPDATE user_company_roles SET role = $3 WHERE user_id = $1 AND company_id = $2`, [
    ctx.userId,
    ctx.companyId,
    role,
  ]);
  try {
    const roleAgent = request.agent(ctx.app);
    await roleAgent.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
    await roleAgent.post("/api/auth/set-company").send({ companyId: ctx.companyId });
    return await work(roleAgent);
  } finally {
    await pool.query(`UPDATE user_company_roles SET role = 'Admin' WHERE user_id = $1 AND company_id = $2`, [
      ctx.userId,
      ctx.companyId,
    ]);
  }
}

async function bale(status: string, ref: string): Promise<number> {
  return insertId(
    `INSERT INTO factory_bales (company_id, bale_code, reference_number, weight_kg, cost_per_kg, total_cost, status)
     VALUES ($1, 'P19C', $2, 50, 2, 100, $3) RETURNING id`,
    [ctx.companyId, ref, status]
  );
}

async function baleStatus(id: number): Promise<{ status: string; deleted: boolean }> {
  const { rows } = await pool.query(`SELECT status, deleted_at FROM factory_bales WHERE id = $1`, [id]);
  return { status: rows[0].status, deleted: rows[0].deleted_at !== null };
}

async function auditCount(tableName: string, recordId: number): Promise<number> {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS n FROM audit_log WHERE company_id = $1 AND table_name = $2 AND record_id = $3`,
    [ctx.companyId, tableName, recordId]
  );
  return rows[0].n;
}

describe("F2: supplier cost update retired", () => {
  it("answers 410 and changes nothing", async () => {
    const response = await agent
      .post("/api/factory/raw-stock/update-cost")
      .send({ supplierId: ids.SUPPLIER, newCostPerKg: "0.5" });
    expect(response.status).toBe(410);
    expect(response.body.code).toBe("FACTORY_RAW_COST_UPDATE_RETIRED");
    expect(response.body.message).toContain("reviewed re-cost");
  });
});

describe("F3: bale status changes", () => {
  it("classifies value-neutral changes", () => {
    expect(isValueNeutralBaleStatusChange("IN_STOCK", "RESERVED_FOR_ORDER")).toBe(true);
    expect(isValueNeutralBaleStatusChange("RESERVED_FOR_DISPATCH", "IN_STOCK")).toBe(true);
    expect(isValueNeutralBaleStatusChange("LABEL_PRINTED", "PRESSED")).toBe(true);
    expect(isValueNeutralBaleStatusChange("IN_STOCK", "SOLD")).toBe(false);
    expect(isValueNeutralBaleStatusChange("SOLD", "IN_STOCK")).toBe(false);
    expect(isValueNeutralBaleStatusChange("DELETED", "IN_STOCK")).toBe(false);
    expect(isValueNeutralBaleStatusChange("PENDING_PRESSING", "IN_STOCK")).toBe(false);
    expect(isValueNeutralBaleStatusChange("PRESSED", "IN_STOCK")).toBe(false);
    expect(isValueNeutralBaleStatusChange("IN_STOCK", "REMOVED")).toBe(false);
    expect(isValueNeutralBaleStatusChange("IN_STOCK", "RESERVED_FOR_ORDER", new Date())).toBe(false);
  });

  it("retains the book value of a missing REF and restores it exactly once", async () => {
    expect(baleValueClass("LOST")).toBe("finished");
    expect(isValueNeutralBaleStatusChange("IN_STOCK", "LOST")).toBe(false);
    expect(isValueNeutralBaleStatusChange("LOST", "IN_STOCK")).toBe(false);

    const ref = "P19C-LOST-REF";
    const id = await bale("IN_STOCK", ref);
    await pool.query("UPDATE factory_bales SET erp_location_id = $2, quantity = 1 WHERE id = $1", [id, ctx.locationId]);
    const value = async () =>
      asMaintenance(async () => (await factoryStockValuation(db, ctx.companyId)).finished.toFixed(2));
    const before = await value();
    const input = { expectedCompanyId: ctx.companyId, references: [ref], requestId: randomUUID() };
    const bad = await agent.post("/api/factory/ref-stock-transfers/lost/confirm").send({
      ...input,
      references: [ref, "P19C-NOT-FOUND"],
    });
    expect(bad.status).toBe(409);
    expect((await baleStatus(id)).status).toBe("IN_STOCK");
    const preview = await agent.post("/api/factory/ref-stock-transfers/lost/preview").send({
      expectedCompanyId: ctx.companyId,
      references: [ref],
    });
    expect(preview.status).toBe(200);
    expect(preview.body[0]).toMatchObject({ reference: ref, status: "IN_STOCK", locationId: ctx.locationId });
    const lost = await agent.post("/api/factory/ref-stock-transfers/lost/confirm").send(input);
    expect(lost.status).toBe(200);
    expect((await baleStatus(id)).status).toBe("LOST");
    expect(await value()).toBe(before);
    const book = await agent.get(`/api/factory/location-inventory/${ctx.locationId}`).query({ view: "book" });
    expect(book.status).toBe(200);
    const bookRow = (book.body as Array<{ referenceNumbers: string[]; lostCount?: number }>).find((row) =>
      row.referenceNumbers.includes(ref)
    );
    expect(bookRow).toMatchObject({
      lostCount: 1,
      availableBaleCount: 0,
      lostWeight: 50,
      totalWeight: 50,
      baleCount: 1,
    });
    const available = await agent.get(`/api/factory/location-inventory/${ctx.locationId}`);
    expect(available.status).toBe(200);
    expect(
      (available.body as Array<{ referenceNumbers: string[] }>).some((row) => row.referenceNumbers.includes(ref))
    ).toBe(false);
    const proforma = await agent
      .get(`/api/factory/location-inventory/${ctx.locationId}/available`)
      .query({ view: "book" });
    expect(proforma.status).toBe(200);
    expect(
      (proforma.body as Array<{ articleCode: string; baleCount: number }>).some(
        (row) => row.articleCode === "P19C" && row.baleCount > 0
      )
    ).toBe(false);
    const repeated = await agent.post("/api/factory/ref-stock-transfers/lost/confirm").send(input);
    expect(repeated.status).toBe(200);
    expect(repeated.body).toEqual(lost.body);
    const recover = {
      expectedCompanyId: ctx.companyId,
      baleId: id,
      reference: ref,
      expectedStatus: "LOST",
      sourceLocationId: ctx.locationId,
      destinationLocationId: ctx.locationId,
      requestId: randomUUID(),
    };
    const restored = await agent.post("/api/factory/bales/lookup/stock-actions").send(recover);
    expect(restored.status).toBe(200);
    expect(restored.body).toMatchObject({ reference: ref, status: "IN_STOCK", locationId: ctx.locationId });
    expect((await baleStatus(id)).status).toBe("IN_STOCK");
    expect(await value()).toBe(before);
    expect((await agent.post("/api/factory/bales/lookup/stock-actions").send(recover)).body).toEqual(restored.body);
    expect(await value()).toBe(before);
  });

  it("is Admin/Owner only", async () => {
    const id = await bale("IN_STOCK", "P19C-ROLE");
    await asRole("Manager", async (manager) => {
      expect(
        (await manager.patch(`/api/factory/bales/${id}/status`).send({ status: "RESERVED_FOR_ORDER" })).status
      ).toBe(403);
      expect(
        (await manager.patch("/api/factory/bales/bulk-status").send({ ids: [id], status: "IN_STOCK" })).status
      ).toBe(403);
      expect((await manager.delete(`/api/factory/bales/${id}`)).status).toBe(403);
    });
    expect(await baleStatus(id)).toEqual({ status: "IN_STOCK", deleted: false });
  });

  it("allows a value-neutral change, audited, and refuses one that changes value", async () => {
    const id = await bale("IN_STOCK", "P19C-ONE");
    const ok = await agent.patch(`/api/factory/bales/${id}/status`).send({ status: "RESERVED_FOR_ORDER" });
    expect(ok.status).toBe(200);
    expect(await baleStatus(id)).toEqual({ status: "RESERVED_FOR_ORDER", deleted: false });
    expect(await auditCount("factory_bales", id)).toBe(1);

    for (const status of ["SOLD", "DELETED", "REMOVED", "PENDING_PRESSING", "PRESSED"]) {
      const refused = await agent.patch(`/api/factory/bales/${id}/status`).send({ status });
      expect(refused.status).toBe(409);
      expect(refused.body.code).toBe("FACTORY_BALE_STATUS_CHANGES_VALUE");
    }
    expect(await baleStatus(id)).toEqual({ status: "RESERVED_FOR_ORDER", deleted: false });

    const sold = await bale("SOLD", "P19C-SOLD");
    expect((await agent.patch(`/api/factory/bales/${sold}/status`).send({ status: "IN_STOCK" })).status).toBe(409);
    expect(await baleStatus(sold)).toEqual({ status: "SOLD", deleted: false });
    expect(await auditCount("factory_bales", sold)).toBe(0);
  });

  it("bulk: refuses the whole set when one change is not neutral; audits each bale changed", async () => {
    const a = await bale("IN_STOCK", "P19C-BULK-A");
    const b = await bale("RESERVED_FOR_DISPATCH", "P19C-BULK-B");
    const sold = await bale("SOLD", "P19C-BULK-S");
    const refused = await agent
      .patch("/api/factory/bales/bulk-status")
      .send({ ids: [a, b, sold], status: "RESERVED_FOR_ORDER" });
    expect(refused.status).toBe(409);
    expect(refused.body.refused).toEqual([{ id: sold, from: "SOLD", to: "RESERVED_FOR_ORDER" }]);
    expect((await baleStatus(a)).status).toBe("IN_STOCK");

    expect((await agent.patch("/api/factory/bales/bulk-status").send({ ids: [a], status: "SOLD" })).status).toBe(409);

    const ok = await agent.patch("/api/factory/bales/bulk-status").send({ ids: [a, b], status: "RESERVED_FOR_ORDER" });
    expect(ok.status).toBe(200);
    expect(ok.body.updated).toBe(2);
    expect(await auditCount("factory_bales", a)).toBe(1);
    expect(await auditCount("factory_bales", b)).toBe(1);
  });

  it("deletes only a pre-stock bale, audited", async () => {
    const stock = await bale("IN_STOCK", "P19C-DEL-STOCK");
    const refused = await agent.delete(`/api/factory/bales/${stock}`);
    expect(refused.status).toBe(409);
    expect(await baleStatus(stock)).toEqual({ status: "IN_STOCK", deleted: false });

    const label = await bale("LABEL_PRINTED", "P19C-DEL-LABEL");
    expect((await agent.delete(`/api/factory/bales/${label}`)).status).toBe(200);
    expect(await baleStatus(label)).toEqual({ status: "DELETED", deleted: true });
    expect(await auditCount("factory_bales", label)).toBe(1);
  });
});

describe("F7 / DI10: imports", () => {
  it("takes the cut-over apply's advisory lock", async () => {
    await setCutover(ctx.companyId, null);
    const other = await pool.connect();
    try {
      await asMaintenance(() =>
        db.transaction(async (tx) => {
          await assertStockImportAllowedTx(tx, ctx.companyId);
          await other.query("BEGIN");
          const { rows } = await other.query(
            `SELECT pg_try_advisory_xact_lock(hashtext('gl_inventory_cutover'), $1) AS got`,
            [ctx.companyId]
          );
          await other.query("ROLLBACK");
          expect(rows[0].got).toBe(false);
        })
      );
    } finally {
      other.release();
    }
  });

  it("bale Excel import: Admin/Owner, batched and audited before the cut-over, refused after", async () => {
    await pool.query(
      `INSERT INTO factory_bale_products (company_id, code, article_code, name, weight_per_bale_kg)
       VALUES ($1, 'P19C-P', 'P19C-ART', 'P19C product', 40)`,
      [ctx.companyId]
    );
    const file = await excel([
      ["ITEM BARCODE", "QUANTITY", "PRODUCTION DATE"],
      ["P19C-ART", 2, "2026-05-01"],
    ]);
    await asRole("Manager", async (manager) => {
      expect((await manager.post("/api/factory/bales/import-excel").attach("file", file, "b.xlsx")).status).toBe(403);
    });

    await setCutover(ctx.companyId, null);
    const ok = await agent.post("/api/factory/bales/import-excel").attach("file", file, "b.xlsx");
    expect(ok.status).toBe(200);
    expect(ok.body.totalBalesCreated).toBe(2);
    const batchId = ok.body.importBatchId;
    const bales = await pool.query(`SELECT status FROM factory_bales WHERE company_id = $1 AND import_batch_id = $2`, [
      ctx.companyId,
      batchId,
    ]);
    expect(bales.rows.map((row) => row.status)).toEqual(["IN_STOCK", "IN_STOCK"]);
    expect(await auditCount("factory_bale_import_batches", batchId)).toBe(1);
    const report = await asMaintenance(() => perpetualReadinessReport(ctx.companyId));
    expect(report.importedAtSpreadsheetCost.rows.filter((row) => row.importBatchId === batchId)).toHaveLength(2);

    await setCutover(ctx.companyId, "2026-01-01");
    const before = await pool.query(`SELECT COUNT(*)::int AS n FROM factory_bales WHERE company_id = $1`, [
      ctx.companyId,
    ]);
    const refused = await agent.post("/api/factory/bales/import-excel").attach("file", file, "b.xlsx");
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("FACTORY_STOCK_IMPORT_AFTER_CUTOVER");
    const after = await pool.query(`SELECT COUNT(*)::int AS n FROM factory_bales WHERE company_id = $1`, [
      ctx.companyId,
    ]);
    expect(after.rows[0].n).toBe(before.rows[0].n);
    await setCutover(ctx.companyId, null);
  }, 60_000);

  it("opening raw-stock import: Admin/Owner, audited per row, refused after the cut-over", async () => {
    const items = [
      { supplier: `${PREFIX} supplier`, kg: "100", costPerKg: "1.5", currency: "USD", openingDate: "2026-01-01" },
    ];
    await asRole("Manager", async (manager) => {
      expect((await manager.post("/api/factory/import/opening-raw-stock").send({ items })).status).toBe(403);
    });

    await setCutover(ctx.companyId, "2026-01-01");
    const refused = await agent.post("/api/factory/import/opening-raw-stock").send({ items });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("FACTORY_STOCK_IMPORT_AFTER_CUTOVER");
    const none = await pool.query(
      `SELECT 1 FROM factory_containers WHERE company_id = $1 AND status = 'OPENING_BALANCE'`,
      [ctx.companyId]
    );
    expect(none.rows).toEqual([]);

    await setCutover(ctx.companyId, null);
    const ok = await agent.post("/api/factory/import/opening-raw-stock").send({
      items: [...items, { supplier: "nobody", kg: "1", costPerKg: "1", currency: "USD", openingDate: "2026-01-01" }],
    });
    expect(ok.status).toBe(200);
    expect(ok.body.imported).toBe(1);
    expect(ok.body.errors).toEqual(['Row 2: supplier "nobody" not found']);
    const raw = await pool.query(
      `SELECT rs.id FROM factory_raw_stock rs JOIN factory_containers c ON c.id = rs.container_id
        WHERE rs.company_id = $1 AND c.status = 'OPENING_BALANCE'`,
      [ctx.companyId]
    );
    expect(raw.rows).toHaveLength(1);
    const audit = await pool.query(
      `SELECT 1 FROM audit_log WHERE company_id = $1 AND table_name = 'factory_raw_stock' AND action = 'import'
          AND record_id = $2`,
      [ctx.companyId, raw.rows[0].id]
    );
    expect(audit.rows).toHaveLength(1);
  }, 60_000);

  it("company-data import: Admin/Owner and refused after the cut-over", async () => {
    const payload = Buffer.from(JSON.stringify({ sourceCompanyId: 987654, tables: {} }));
    await asRole("Manager", async (manager) => {
      expect((await manager.post("/api/factory/import-company-data").attach("file", payload, "c.json")).status).toBe(
        403
      );
    });
    await pool.query(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [
      ctx.userId,
      companyB,
    ]);
    const bAgent = request.agent(ctx.app);
    await bAgent.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
    expect((await bAgent.post("/api/auth/set-company").send({ companyId: companyB })).status).toBe(200);
    await setCutover(companyB, "2026-01-01");
    const refused = await bAgent.post("/api/factory/import-company-data").attach("file", payload, "c.json");
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("FACTORY_STOCK_IMPORT_AFTER_CUTOVER");
    await setCutover(companyB, null);
  }, 60_000);

  it("reimport keeps only this company's costed mix ids", async () => {
    const costed = await insertId(
      `INSERT INTO factory_mix_batches (company_id, batch_code, batch_number, total_weight_kg, cost_per_kg, total_cost)
       VALUES ($1, 'P19C-MIX-OK', 'P19C-MIX-OK', 100, 2, 200) RETURNING id`,
      [ctx.companyId]
    );
    const zero = await insertId(
      `INSERT INTO factory_mix_batches (company_id, batch_code, batch_number, total_weight_kg, cost_per_kg, total_cost)
       VALUES ($1, 'P19C-MIX-ZERO', 'P19C-MIX-ZERO', 100, 0, 0) RETURNING id`,
      [ctx.companyId]
    );
    const foreign = await insertId(
      `INSERT INTO factory_mix_batches (company_id, batch_code, batch_number, total_weight_kg, cost_per_kg, total_cost)
       VALUES ($1, 'P19C-MIX-B', 'P19C-MIX-B', 100, 3, 300) RETURNING id`,
      [companyB]
    );
    const file = await excel([
      ["Reference Number", "Product Name", "Weight (kg)", "Cost per kg", "Mix Batch"],
      ["P19C-R-OK", "P19C reimport", 20, 1, costed],
      ["P19C-R-ZERO", "P19C reimport", 20, 1, zero],
      ["P19C-R-B", "P19C reimport", 20, 1, foreign],
    ]);
    const response = await agent.post("/api/factory/bales/reimport").attach("file", file, "r.xlsx");
    expect(response.status).toBe(200);
    const { rows } = await pool.query(
      `SELECT reference_number, mix_batch_id FROM factory_bales
        WHERE company_id = $1 AND reference_number LIKE 'P19C-R-%' ORDER BY reference_number`,
      [ctx.companyId]
    );
    expect(rows).toEqual([
      { reference_number: "P19C-R-B", mix_batch_id: null },
      { reference_number: "P19C-R-OK", mix_batch_id: costed },
      { reference_number: "P19C-R-ZERO", mix_batch_id: null },
    ]);
    const audit = await pool.query(
      `SELECT changes FROM audit_log WHERE company_id = $1 AND table_name = 'factory_bale_import_batches'
          AND record_id = $2`,
      [ctx.companyId, response.body.batchId]
    );
    expect(JSON.stringify(audit.rows[0].changes)).toContain(`${zero}`);
  }, 60_000);
});

describe("I2: location cost-price import", () => {
  it("is Admin/Owner, exact at 6dp, audited, refused after the cut-over", async () => {
    const url = `/api/locations/${ctx.locationId}/import-cost-prices`;
    const updates = [{ barcode: `${PREFIX}-ITEM1`, costPrice: "1.1234567" }];
    await asRole("Manager", async (manager) => {
      expect((await manager.post(url).send({ updates })).status).toBe(403);
    });

    await setCutover(ctx.companyId, "2026-01-01");
    const refused = await agent.post(url).send({ updates });
    expect(refused.status).toBe(409);
    const unchanged = await pool.query(
      `SELECT average_rate::text, total_value::text FROM inventory WHERE location_id = $1 AND stock_item_id = $2`,
      [ctx.locationId, ctx.stockItemIds[0]]
    );
    expect(unchanged.rows[0]).toEqual({ average_rate: "10.0000000", total_value: "1000.00" });

    await setCutover(ctx.companyId, null);
    const ok = await agent.post(url).send({ updates });
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ updated: 1, errors: [] });
    const { rows } = await pool.query(
      `SELECT id, average_rate::text, total_value::text FROM inventory WHERE location_id = $1 AND stock_item_id = $2`,
      [ctx.locationId, ctx.stockItemIds[0]]
    );
    expect(rows[0]).toMatchObject({ average_rate: "1.1234570", total_value: "112.35" });
    expect(await auditCount("inventory", rows[0].id)).toBe(1);
  }, 60_000);
});
