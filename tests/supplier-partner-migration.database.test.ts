/** Moving a company to a supplier partner company: preview, account plan and rollback, on real companies. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const MISSING = 2_147_481_900;
const BASE = "/api/sp/migration";

/** The world's company is the partner (the session's company); the ERP company it comes from is made here. */
async function pair(w: FactoryWorld) {
  const targetId = w.companyId;
  const sourceId = await w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
    [`${w.tag}E`]
  );
  const place = await w.one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Depot') RETURNING id`, [
    sourceId,
    `${w.tag}D`,
  ]);
  await w.q(`UPDATE companies SET company_type = 'supplier_partner', parent_company_id = $1 WHERE id = $2`, [
    sourceId,
    targetId,
  ]);
  const developer = await w.agentFor("Developer");
  let key = 0;
  const get = (path: string, query: object) => developer.get(`${BASE}/${path}`).query(query);
  const post = (path: string, body: object) =>
    developer
      .post(`${BASE}/${path}`)
      .set("Idempotency-Key", `${w.tag}-${++key}`)
      .send({ confirmation: "RUN SP MIGRATION", reason: "moving the shop", ...body });
  return { get, post, targetId, sourceId, place };
}
const goods = async (
  w: FactoryWorld,
  { sourceId, place }: { sourceId: number; place: number },
  code: string,
  quantity: string
) => {
  const grade = await w.one(`INSERT INTO stock_grades (company_id, name) VALUES ($1, $2) RETURNING id`, [
    sourceId,
    `G ${code}`,
  ]);
  const category = await w.one(`INSERT INTO stock_categories (company_id, name) VALUES ($1, $2) RETURNING id`, [
    sourceId,
    `C ${code}`,
  ]);
  const id = await w.one(
    `INSERT INTO stock_items (company_id, code, name, uom, grade_id, category_id) VALUES ($1, $2, $3, 'PCS', $4, $5) RETURNING id`,
    [sourceId, code, `Item ${code}`, grade, category]
  );
  await w.q(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value) VALUES ($1, $2, $3, $4::numeric, 4, $4::numeric * 4)`,
    [sourceId, place, id, quantity]
  );
  return id;
};

describe("the supplier partner migration", () => {
  it("previews what would move without writing anything", () =>
    withFactoryWorld(async (w) => {
      const { get, targetId, ...source } = await pair(w);
      const { sourceId } = source;
      const preview = (sourceCompanyId: unknown, targetCompanyId: unknown) =>
        get("gc-preview", { sourceCompanyId, targetCompanyId });
      expect((await preview("", targetId)).status).toBe(400);
      expect((await preview(targetId, targetId)).body.message).toBe("Source and target must be different");
      expect((await preview(MISSING, targetId)).status).toBe(403);
      expect((await preview(targetId, sourceId)).body.message).toBe("Source company must be type 'erp'");
      const bare = await preview(sourceId, targetId);
      expect(bare.status, bare.text).toBe(200);
      expect(bare.body.warnings).toContain("No stock items with positive inventory found in source company.");
      await goods(w, source, "BOOT", "10");
      const full = (await preview(sourceId, targetId)).body;
      expect(full.stockItems).toEqual([expect.objectContaining({ code: "BOOT", quantity: 10, totalValueUsd: 40 })]);
      expect(await w.q(`SELECT 1 FROM stock_items WHERE company_id = $1`, [targetId])).toEqual([]);
    }));

  it("proposes the partner's accounts and lists its cash accounts", () =>
    withFactoryWorld(async (w) => {
      const { get, targetId } = await pair(w);
      expect((await get("gc-account-plan", {})).status).toBe(400);
      expect((await get("cash-accounts", {})).status).toBe(400);
      const account = (code: string, type: string, sub: string | null) =>
        w.one(
          `INSERT INTO ledger_accounts (company_id, code, name, account_type, sub_type, active) VALUES ($1, $2::varchar, $2::text, $3, $4, true) RETURNING id`,
          [targetId, code, type, sub]
        );
      const plan = async () => (await get("gc-account-plan", { targetCompanyId: targetId })).body.accounts;
      const planned: { subType: string; exists: boolean }[] = await plan();
      expect(planned.length).toBeGreaterThan(5);
      expect(planned.some((row) => row.exists)).toBe(false);
      const till = await account("TILL", "Cash", null);
      await account("MYSALES", "Income", "sp_sales");
      const after: { subType: string; exists: boolean }[] = await plan();
      expect(after.filter((row) => row.exists).map((row) => row.subType)).toEqual(["sp_sales"]);
      const listed = (await get("cash-accounts", { targetCompanyId: targetId })).body.accounts;
      expect(listed.map((row: { id: number }) => row.id)).toEqual([till]);
    }));

  it("takes back a run: only the rows it recorded in the partner company, and only once", () =>
    withFactoryWorld(async (w) => {
      const { post, targetId, ...source } = await pair(w);
      const { sourceId } = source;
      await goods(w, source, "BOOT", "10");
      await w.q(`INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, 'BOOT', 'Boot', 'PCS')`, [targetId]);
      const rollback = (body: object) => post("rollback", { confirmation: "ROLLBACK", ...body });
      expect((await rollback({})).body.message).toBe("runId is required");
      expect((await rollback({ runId: "00000000-0000-4000-8000-000000000000" })).status).toBe(404);
      const run = async (rows: [string, number][], status = "completed") => {
        const [{ id }] = await w.q<{ id: string }>(
          `INSERT INTO sp_migration_rehearsal_runs (action, source_company_id, target_company_id, status) VALUES ('gc_sales_readonly', $1, $2, $3) RETURNING id`,
          [sourceId, targetId, status]
        );
        for (const [table, rowId] of rows)
          await w.q(`INSERT INTO sp_migration_run_rows (run_id, table_name, row_id) VALUES ($1, $2, $3)`, [
            id,
            table,
            rowId,
          ]);
        return id;
      };
      const sale = async (companyId: number) => {
        const voucherId = await w.one(
          `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount) VALUES ($1, $2, 'Sales', '2026-05-01', 5) RETURNING id`,
          [companyId, `${w.tag}-R${companyId}`]
        );
        const accountId = await w.one(
          `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, 'RB', 'RB', 'Cash') RETURNING id`,
          [companyId]
        );
        const entryId = await w.one(
          `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount) VALUES ($1, $2, 5, 0) RETURNING id`,
          [voucherId, accountId]
        );
        const itemId = await w.one(`SELECT id FROM stock_items WHERE company_id = $1 ORDER BY id LIMIT 1`, [companyId]);
        const lineId = await w.one(
          `INSERT INTO sales_items (voucher_id, stock_item_id, quantity, selling_price, cost_price, total_sales, total_cost, profit) VALUES ($1, $2, 1, 5, 4, 5, 4, 1) RETURNING id`,
          [voucherId, itemId]
        );
        return { voucherId, entryId, lineId };
      };
      const [mine, theirs] = [await sale(targetId), await sale(sourceId)];
      expect((await rollback({ runId: await run([], "running") })).status).toBe(409);
      const runId = await run([
        ["sales_items", mine.lineId],
        ["voucher_entries", mine.entryId],
        ["vouchers", mine.voucherId],
        ["sales_items", theirs.lineId],
        ["voucher_entries", theirs.entryId],
        ["vouchers", theirs.voucherId],
      ]);
      expect((await rollback({ runId, confirmation: "yes" })).body.message).toBe("Type exactly: ROLLBACK");
      const done = await rollback({ runId, confirmation: "ROLLBACK" });
      expect(done.body, done.text).toMatchObject({ success: true, rowsDeleted: 3 });
      expect(await w.q(`SELECT id FROM vouchers WHERE id = ANY($1)`, [[mine.voucherId, theirs.voucherId]])).toEqual([
        { id: theirs.voucherId },
      ]);
      expect((await rollback({ runId, confirmation: "ROLLBACK" })).body.message).toBe("Run is already rolled back");
    }));
});
