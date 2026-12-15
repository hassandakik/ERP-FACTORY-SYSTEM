/**
 * GET /api/sp/migration/gc-reconciliation and the disabled cutover guard
 * (server/routes/sp-migration/spMigrationReconciliationRoutes.ts).
 *
 * Pinned: both company ids are required; an empty, fully posted pair passes
 * every area; an unlinked stock item, an unbalanced migrated voucher and the
 * unmigrated sales/containers/OTW vouchers are each reported (FAIL beats
 * WARN); a pair whose stock master passed but whose target holds no stock
 * after later steps ran gets the partial-migration recovery warning; and every
 * method on /api/sp/migration/cutover answers 403 CUTOVER_DISABLED.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { registerSpMigrationReconciliationRoutes } from "../server/routes/sp-migration/spMigrationReconciliationRoutes";
import {
  captureRouteHandlers,
  cleanupSpMigrationPair,
  createSpMigrationPair,
  insertAccount,
  insertInventory,
  insertLocation,
  insertRun,
  insertSaleItem,
  insertStockItem,
  insertSupplier,
  insertVoucher,
  linkRows,
  type SpMigrationPair,
} from "./helpers/spMigrationCoverageFixture";
import { defined } from "@shared/defined";

const PREFIX = "spmigcov_gcrecon";
const CLEAN = "spmigcov_gcreconok";
const PARTIAL = "spmigcov_gcreconpart";
let pair: SpMigrationPair;
let clean: SpMigrationPair;
let partial: SpMigrationPair;
const { call } = captureRouteHandlers((app) => registerSpMigrationReconciliationRoutes(app));
type Area = { area: string; status: string; detail: string; mismatches?: string[] };
interface ReconciliationBody {
  overall: string;
  partialMigrationWarning: string | null;
  areas: Area[];
}
const reconcile = async (p: SpMigrationPair) => {
  const result = await call("GET /api/sp/migration/gc-reconciliation", {
    query: { sourceCompanyId: String(p.sourceId), targetCompanyId: String(p.targetId) },
  });
  return { status: result.status, body: result.body as ReconciliationBody };
};
const area = (areas: Area[], name: string) =>
  defined(
    areas.find((a) => a.area === name),
    "areas.find(...)"
  );

async function container(p: SpMigrationPair, supplierId: number, number: string, status: string) {
  const result = await pool.query<{ id: number }>(
    `INSERT INTO containers (company_id, container_number, import_date, supplier_id, status, total_kg, items_total, rate_per_kg)
     VALUES ($1, $2, '2026-09-03', $3, $4, 4, 40, 10) RETURNING id`,
    [p.sourceId, `${p.code}-${number}`, supplierId, status]
  );
  return result.rows[0].id;
}

async function profitOpening(p: SpMigrationPair) {
  await insertVoucher({ companyId: p.targetId, number: `GC-PROFIT-OPN-${p.code}`, type: "Journal", total: "12.5" });
}

beforeAll(async () => {
  [pair, clean, partial] = [
    await createSpMigrationPair(PREFIX),
    await createSpMigrationPair(CLEAN),
    await createSpMigrationPair(PARTIAL),
  ];
  await profitOpening(clean);

  // Mismatched pair: every area has something to report.
  const location = await insertLocation(pair.sourceId, `${pair.code}-L`, "Main");
  const unlinked = await insertStockItem(pair.sourceId, `${pair.code}-UNL`);
  await insertInventory(pair.sourceId, location, unlinked, "3", "2", "6");
  await insertVoucher({ companyId: pair.sourceId, number: `${pair.code}-SALE-1` });
  const supplier = await insertSupplier(pair.sourceId, `${pair.code}SUP`, "Supplier");
  await container(pair, supplier, "NEW", "Delivered");
  const otw = await container(pair, supplier, "OTW", "OTW");
  const run = await insertRun(pair.sourceId, pair.targetId, "gc_containers");
  await linkRows(run, "containers", otw, "sp_containers", otw);
  const account = await insertAccount(pair.targetId, "T-ACC", "Asset", null);
  await insertVoucher({
    companyId: pair.targetId,
    number: `${pair.code}-UNBAL`,
    type: "Journal",
    sourceModule: "SP_MIGRATION",
    entries: [{ accountId: account, debit: "10.00", credit: "0" }],
    unbalanced: true,
  });

  // Partial pair: stock master linked, but stock opening never reached the target.
  const pLocation = await insertLocation(partial.sourceId, `${partial.code}-L`, "Main");
  const sourceItem = await insertStockItem(partial.sourceId, `${partial.code}-ITEM`);
  const targetItem = await insertStockItem(partial.targetId, `${partial.code}-ITEM`);
  await insertInventory(partial.sourceId, pLocation, sourceItem, "5", "1", "5");
  const master = await insertRun(partial.sourceId, partial.targetId, "gc_stock_master");
  await linkRows(master, "stock_items", sourceItem, "stock_items", targetItem);
  // A migrated sale with no item rows (accounting-only copy).
  await insertVoucher({
    companyId: partial.targetId,
    number: `${partial.code}-RO-1`,
    sourceModule: "SP_MIGRATION_READONLY",
  });
  await profitOpening(partial);
}, 120000);

afterAll(async () => {
  for (const prefix of [PREFIX, CLEAN, PARTIAL]) await cleanupSpMigrationPair(prefix);
}, 120000);

describe("gc-reconciliation", () => {
  it("requires both company ids", async () => {
    for (const query of [{}, { sourceCompanyId: String(pair.sourceId) }, { targetCompanyId: "x" }]) {
      expect(await call("GET /api/sp/migration/gc-reconciliation", { query })).toEqual({
        status: 400,
        body: { message: "sourceCompanyId and targetCompanyId are required" },
      });
    }
  });

  it("passes every area for an empty pair whose profit opening is posted", async () => {
    const { status, body } = await reconcile(clean);
    expect(status).toBe(200);
    expect(body.overall).toBe("PASS");
    expect(body.partialMigrationWarning).toBeNull();
    expect(body.areas.map((a) => [a.area, a.status])).toEqual([
      ["Stock master", "PASS"],
      ["Stock in hand", "PASS"],
      ["Historical sales", "PASS"],
      ["Containers", "PASS"],
      ["Container OTW accounting", "PASS"],
      ["Accounting", "PASS"],
      ["Profit opening", "PASS"],
    ]);
    expect(area(body.areas, "Stock master").detail).toBe("All source stock items are linked to target.");
    expect(area(body.areas, "Container OTW accounting").detail).toBe(
      "All migrated OTW containers have a Goods-OTW voucher posted."
    );
    expect(area(body.areas, "Accounting").detail).toBe("All migrated vouchers are balanced.");
    expect(area(body.areas, "Profit opening")).toMatchObject({
      detail: "1 profit-opening voucher(s) posted.",
      mismatches: [`GC-PROFIT-OPN-${clean.code} — 12.50`],
    });
  });

  it("reports every mismatch and lets a FAIL area decide the overall result", async () => {
    const { status, body } = await reconcile(pair);
    expect(status).toBe(200);
    expect(body.overall).toBe("FAIL");
    expect(area(body.areas, "Stock master")).toMatchObject({
      status: "FAIL",
      detail: "1 source item(s) have no target stock item link (showing up to 50).",
      mismatches: [`${pair.code}-UNL — ${pair.code}-UNL name`],
    });
    expect(area(body.areas, "Historical sales")).toMatchObject({
      status: "WARN",
      mismatches: [`Not migrated: ${pair.code}-SALE-1`],
    });
    expect(area(body.areas, "Containers")).toMatchObject({
      status: "WARN",
      mismatches: [`${pair.code}-NEW (Delivered)`],
    });
    expect(area(body.areas, "Container OTW accounting")).toMatchObject({
      status: "WARN",
      detail: "1 migrated OTW container(s) are missing their Goods-OTW voucher.",
      mismatches: [`${pair.code}-OTW`],
    });
    expect(area(body.areas, "Accounting")).toMatchObject({
      status: "FAIL",
      detail: "1 migrated voucher(s) are unbalanced.",
      mismatches: [`${pair.code}-UNBAL — Dr 10.00 vs Cr 0.00`],
    });
    expect(area(body.areas, "Profit opening")).toMatchObject({
      status: "WARN",
      detail: "No profit-share opening balance has been posted yet.",
    });
    // Stock master failed, so the partial-run diagnosis does not apply.
    expect(body.partialMigrationWarning).toBeNull();
  });

  it("warns about a partial migration when later steps ran on a target without stock", async () => {
    const { body } = await reconcile(partial);
    expect(body.overall).toBe("WARN");
    expect(area(body.areas, "Stock master").status).toBe("PASS");
    expect(area(body.areas, "Stock in hand")).toMatchObject({
      status: "WARN",
      mismatches: [`${partial.code}-ITEM — source 5.000 vs target 0.000`],
    });
    expect(area(body.areas, "Historical sales")).toMatchObject({
      status: "WARN",
      mismatches: [`No item rows: ${partial.code}-RO-1`],
    });
    expect(body.partialMigrationWarning).toMatch(/^This migration is partially applied\./);

    // Item rows on the read-only copy clear the sales warning; the recovery warning stays.
    const ro = await pool.query<{ id: number }>(`SELECT id FROM vouchers WHERE voucher_number = $1`, [
      `${partial.code}-RO-1`,
    ]);
    const targetItem = await pool.query<{ id: number }>(`SELECT id FROM stock_items WHERE company_id = $1`, [
      partial.targetId,
    ]);
    await insertSaleItem(ro.rows[0].id, targetItem.rows[0].id);
    const after = await reconcile(partial);
    expect(area(after.body.areas, "Historical sales").status).toBe("PASS");
    expect(after.body.partialMigrationWarning).toMatch(/partially applied/);
  });
});

describe("disabled cutover", () => {
  it("refuses every method with CUTOVER_DISABLED", async () => {
    expect(await call("ALL /api/sp/migration/cutover", { method: "DELETE" })).toEqual({
      status: 403,
      body: {
        message: "BLOCKED: Final production migration (cutover) is not available. Phase 5 is disabled.",
        code: "CUTOVER_DISABLED",
      },
    });
  });
});
