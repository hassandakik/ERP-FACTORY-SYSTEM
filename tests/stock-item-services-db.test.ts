/**
 * The stock item services (server/services/stockItems) called directly
 * against the real database, without a request: grade/category writes and
 * their audit rows, the bulk delete/assign/rename refusals and outcomes, and
 * the bulk merge refusals and per-pair skips.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { StockItemServiceError } from "../server/services/stockItems/stockItemServiceError";
import {
  STOCK_CATEGORIES,
  STOCK_GRADES,
  createStockTaxonomyEntry,
  deactivateStockTaxonomyEntry,
  listStockTaxonomy,
  updateStockTaxonomyEntry,
} from "../server/services/stockItems/stockTaxonomy";
import {
  bulkAssignStockItemCategory,
  bulkDeleteStockItems,
  bulkRenameStockItems,
} from "../server/services/stockItems/stockItemBulkWrites";
import { bulkMergeStockItems } from "../server/services/stockItems/stockItemBulkMerge";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { otherCompanyLocation } from "./helpers/routeCoverageSession";

const PREFIX = "stocksvc";
const actor = { userId: "", username: "stocksvc-tester" };
const captureSource = { session: {}, headers: {}, query: {}, body: {} } as Parameters<
  typeof bulkRenameStockItems
>[0]["captureSource"];
let ctx: TestContext;
let otherCompanyId: number;
let codeSeq = 0;

async function refusal(work: Promise<unknown>) {
  const error = await work.then(
    () => null,
    (caught: unknown) => caught
  );
  expect(error).toBeInstanceOf(StockItemServiceError);
  const refused = error as StockItemServiceError;
  return { status: refused.statusCode, body: refused.body() };
}

async function newItem(name: string, companyId = ctx.companyId, uom = "PCS") {
  codeSeq += 1;
  const code = `SVC${codeSeq}-${Date.now() % 100000}`;
  const { rows } = await pool.query<{ id: number }>(
    "INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, $3, $4) RETURNING id",
    [companyId, code, name, uom]
  );
  return { id: rows[0].id, code };
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  actor.userId = ctx.userId;
  otherCompanyId = (await otherCompanyLocation(PREFIX)).companyId;
}, 60000);

afterAll(async () => {
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60000);

describe("stock grades and categories", () => {
  it("creates, lists, renames and deactivates with audit rows; refuses missing and foreign entries", async () => {
    const grade = await createStockTaxonomyEntry(STOCK_GRADES, {
      companyId: ctx.companyId,
      body: { name: "Svc Grade" },
      actor,
    });
    expect(grade).toMatchObject({ companyId: ctx.companyId, name: "Svc Grade", active: true });
    const created = await pool.query(
      "SELECT username FROM audit_log WHERE table_name='stock_grades' AND action='create' AND record_id=$1",
      [grade.id]
    );
    expect(created.rows).toEqual([{ username: "stocksvc-tester" }]);

    const update = (idParam: string, body: { name?: unknown; active?: boolean }) =>
      updateStockTaxonomyEntry(STOCK_GRADES, { companyId: ctx.companyId, idParam, body, actor });
    expect(await refusal(update(String(grade.id), { name: "  " }))).toEqual({
      status: 400,
      body: { message: "Name is required" },
    });
    expect(await refusal(update("x", {}))).toEqual({ status: 400, body: { message: "Invalid ID" } });
    expect((await update(String(grade.id), { name: " Svc Grade A " })).name).toBe("Svc Grade A");

    const category = await createStockTaxonomyEntry(STOCK_CATEGORIES, {
      companyId: ctx.companyId,
      body: { name: "Svc Category" },
      actor,
    });
    expect(
      await refusal(
        deactivateStockTaxonomyEntry(STOCK_CATEGORIES, {
          companyId: otherCompanyId,
          idParam: String(category.id),
          actor,
        })
      )
    ).toEqual({ status: 404, body: { message: "Stock category not found" } });
    expect(
      await deactivateStockTaxonomyEntry(STOCK_CATEGORIES, {
        companyId: ctx.companyId,
        idParam: String(category.id),
        actor,
      })
    ).toEqual({ message: "Stock category deactivated", code: "STOCK_CATEGORY_DEACTIVATED" });

    const active = await listStockTaxonomy(STOCK_CATEGORIES, { companyId: ctx.companyId, includeInactive: false });
    const all = await listStockTaxonomy(STOCK_CATEGORIES, { companyId: ctx.companyId, includeInactive: true });
    expect(active.some((row) => row.id === category.id)).toBe(false);
    expect(all.find((row) => row.id === category.id)).toMatchObject({ active: false });
    expect(await refusal(listStockTaxonomy(STOCK_GRADES, { companyId: undefined, includeInactive: false }))).toEqual({
      status: 400,
      body: { message: "No company selected" },
    });
  });
});

describe("bulk writes", () => {
  it("refuses a bulk delete without company, ids or own items, and when an item has inventory", async () => {
    const remove = (companyId: number | undefined, rawIds: unknown) =>
      bulkDeleteStockItems({ companyId, rawIds, actor });
    expect((await refusal(remove(undefined, [1]))).body).toEqual({ message: "No company selected" });
    expect((await refusal(remove(ctx.companyId, []))).body).toEqual({ message: "Invalid or empty ids array" });
    expect((await refusal(remove(ctx.companyId, ["x", -1]))).body).toEqual({
      message: "No valid numeric IDs provided",
    });
    const foreign = await newItem("Foreign", otherCompanyId);
    expect(await refusal(remove(ctx.companyId, [foreign.id]))).toEqual({
      status: 404,
      body: { message: "No valid stock items found to delete" },
    });

    const stocked = await newItem("Stocked");
    await pool.query(
      "INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value) VALUES ($1,$2,$3,'0','0','0')",
      [ctx.companyId, ctx.locationId, stocked.id]
    );
    expect((await refusal(remove(ctx.companyId, [stocked.id]))).body.message).toBe(
      `Cannot delete 1 item(s) — they have existing inventory records: ${stocked.code}. Please clear all inventory first.`
    );
  });

  it("deletes own items with an audit row each and reports the skipped ones", async () => {
    const item = await newItem("Delete Me");
    const foreign = await newItem("Not Mine", otherCompanyId);
    expect(
      await bulkDeleteStockItems({ companyId: ctx.companyId, rawIds: [String(item.id), foreign.id], actor })
    ).toEqual({
      message: "Successfully deleted 1 stock item(s). 1 item(s) were skipped (not found or belong to another company).",
      deleted: 1,
      skipped: 1,
    });
    const audit = await pool.query(
      "SELECT changes FROM audit_log WHERE table_name='stock_items' AND action='delete' AND record_id=$1",
      [item.id]
    );
    expect(audit.rows[0].changes).toMatchObject({ name: { old: "Delete Me" }, code: { old: item.code } });
  });

  it("assigns and clears a category, and renames by pattern with per-item outcomes", async () => {
    const { rows } = await pool.query<{ id: number }>(
      "INSERT INTO stock_categories (company_id, name) VALUES ($1, 'Svc Assign') RETURNING id",
      [ctx.companyId]
    );
    const item = await newItem("Blue Shirt");
    const assign = (rawCategoryId: unknown) =>
      bulkAssignStockItemCategory({ companyId: ctx.companyId, rawIds: [item.id], rawCategoryId, captureSource });
    expect(await assign(String(rows[0].id))).toEqual({ message: "Category updated for 1 item(s)", updated: 1 });
    expect((await pool.query("SELECT category_id FROM stock_items WHERE id=$1", [item.id])).rows[0].category_id).toBe(
      rows[0].id
    );
    await assign(null);
    expect(
      (await pool.query("SELECT category_id FROM stock_items WHERE id=$1", [item.id])).rows[0].category_id
    ).toBeNull();

    const rename = (body: Record<string, unknown>) =>
      bulkRenameStockItems({ companyId: ctx.companyId, body, captureSource });
    expect((await refusal(rename({ findText: " ", replaceWith: "x", itemIds: [item.id] }))).body).toEqual({
      message: "findText is required",
    });
    expect((await refusal(rename({ findText: "Blue", itemIds: [item.id] }))).body).toEqual({
      message: "replaceWith is required",
    });
    const renamed = await rename({ findText: "blue", replaceWith: "Navy", itemIds: [item.id], wholeWordOnly: true });
    expect(renamed).toMatchObject({
      updated: 1,
      results: [{ id: item.id, oldName: "Blue Shirt", newName: "Navy Shirt" }],
      failures: [],
    });
    const emptied = await rename({ findText: "Navy Shirt", replaceWith: "", itemIds: [item.id] });
    expect(emptied.failures).toEqual([{ id: item.id, name: "Navy Shirt", reason: "Resulting name would be empty" }]);
  });
});

describe("bulk merge", () => {
  it("refuses a request without company or pairs, and reports each pair it cannot merge", async () => {
    const merge = (companyId: number | undefined, pairs: { oldCode?: string | null; keepCode?: string | null }[]) =>
      bulkMergeStockItems({ companyId, userId: actor.userId, pairs });
    expect((await refusal(merge(undefined, [{ oldCode: "A", keepCode: "B" }]))).body).toEqual({
      message: "No company selected",
    });
    expect((await refusal(merge(ctx.companyId, []))).body).toEqual({
      message: "pairs array is required and must not be empty",
    });
    const tooMany = Array.from({ length: 501 }, () => ({ oldCode: "A", keepCode: "B" }));
    expect((await refusal(merge(ctx.companyId, tooMany))).body).toEqual({ message: "Maximum 500 pairs per request" });

    const kept = await newItem("Kept", ctx.companyId, "PCS");
    const other = await newItem("Other Uom", ctx.companyId, "KG");
    const { results } = await merge(ctx.companyId, [
      { oldCode: null, keepCode: kept.code },
      { oldCode: "NOPE-OLD", keepCode: kept.code },
      { oldCode: kept.code.toLowerCase(), keepCode: kept.code },
      { oldCode: other.code, keepCode: kept.code },
    ]);
    expect(results).toEqual([
      { oldCode: "", keepCode: kept.code, status: "skipped", reason: "Missing code" },
      { oldCode: "NOPE-OLD", keepCode: kept.code, status: "skipped", reason: 'Old code "NOPE-OLD" not found' },
      {
        oldCode: kept.code.toLowerCase(),
        keepCode: kept.code,
        status: "skipped",
        reason: "Old and keep codes resolve to the same item",
        keptItemName: "Kept",
        oldItemName: "Kept",
      },
      {
        oldCode: other.code,
        keepCode: kept.code,
        status: "skipped",
        reason: 'UOM mismatch: "PCS" vs "KG"',
        keptItemName: "Kept",
        oldItemName: "Other Uom",
      },
    ]);
  });

  it("merges a duplicate into the kept item, moving its code to an alias", async () => {
    const kept = await newItem("Merge Keep");
    const duplicate = await newItem("Merge Dup");
    const { results } = await bulkMergeStockItems({
      companyId: ctx.companyId,
      userId: actor.userId,
      pairs: [{ oldCode: duplicate.code, keepCode: kept.code }],
    });
    expect(results).toEqual([
      {
        oldCode: duplicate.code,
        keepCode: kept.code,
        status: "success",
        keptItemName: "Merge Keep",
        oldItemName: "Merge Dup",
        keptItemId: kept.id,
        mergedItemId: duplicate.id,
      },
    ]);
    const dup = await pool.query("SELECT active, deleted_at, name FROM stock_items WHERE id=$1", [duplicate.id]);
    expect(dup.rows[0]).toMatchObject({ active: false, name: "[MERGED] Merge Dup" });
    const alias = await pool.query("SELECT stock_item_id FROM stock_item_code_aliases WHERE alias_code=$1", [
      duplicate.code,
    ]);
    expect(alias.rows).toEqual([{ stock_item_id: kept.id }]);
    const log = await pool.query("SELECT notes FROM stock_item_merge_logs WHERE merged_item_id=$1", [duplicate.id]);
    expect(log.rows).toEqual([{ notes: "Bulk merge via Excel" }]);
  });
});
