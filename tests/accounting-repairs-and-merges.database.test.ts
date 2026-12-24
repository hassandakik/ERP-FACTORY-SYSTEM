/** Repairs an administrator runs: missing charge vouchers, undoing a supplier reconciliation, merged item names, account moves and the stock cut-over. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const erp = (w: FactoryWorld) => w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
const account = (w: FactoryWorld, code: string, type = "Asset", company = w.companyId) =>
  w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2::text, $2::text, $3) RETURNING id`,
    [company, `${w.tag}${code}`, type]
  );
const item = (w: FactoryWorld, code: string, more = "PCS") =>
  w.one(`INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, $3, $4) RETURNING id`, [
    w.companyId,
    `${w.tag}${code}`,
    code,
    more,
  ]);
const voucher = async (
  w: FactoryWorld,
  number: string,
  lines: { account: number; supplier?: number; debit: number; credit: number; note?: string }[]
) => {
  const id = await w.one(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount) VALUES ($1, $2, 'Journal', '2026-05-01', 10) RETURNING id`,
    [w.companyId, number]
  );
  for (const line of lines)
    await w.q(
      `INSERT INTO voucher_entries (voucher_id, ledger_account_id, supplier_id, debit_amount, credit_amount, narration) VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, line.supplier ? null : line.account, line.supplier ?? null, line.debit, line.credit, line.note ?? null]
    );
  return id;
};
const supplier = (w: FactoryWorld) =>
  w.one(`INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Mill', 'a@b.c') RETURNING id`, [
    w.companyId,
    `${w.tag}M`,
  ]);

describe("charges added after offload that never got a voucher", () => {
  it("get one each at their confirmed rate, once, and the ones that cannot be posted are listed", () =>
    withFactoryWorld(async (w) => {
      const maker = await w.one(`INSERT INTO factory_suppliers (company_id, name) VALUES ($1, 'Maker') RETURNING id`, [
        w.companyId,
      ]);
      const container = await w.one(
        `INSERT INTO factory_containers (company_id, supplier_id, container_number, status) VALUES ($1, $2, 'LATE1', 'OFFLOADED') RETURNING id`,
        [w.companyId, maker]
      );
      const bank = await account(w, "BANK");
      const other = await w.one(
        `INSERT INTO companies (name, code, company_type) VALUES ('Else', $1, 'erp') RETURNING id`,
        [`${w.tag}E`]
      );
      const foreign = await account(w, "FOREIGN", "Asset", other);
      const charge = (amount: number, currency: string, ledger: number, rate: number | null = null) =>
        w.one(
          `INSERT INTO factory_offload_additional_charges (company_id, container_id, description, amount, currency_code, ledger_account_id, fx_rate_to_usd, fx_rate_confirmed, created_at)
           VALUES ($1, $2, 'Crane', $3, $4, $5, $6, $7, '2026-05-03') RETURNING id`,
          [w.companyId, container, amount, currency, ledger, rate, rate !== null]
        );
      const usd = await charge(30, "USD", bank);
      await w.q(
        `INSERT INTO factory_fx_rates (company_id, currency_code, rate_to_usd, effective_date, source) VALUES ($1, 'EUR', 1.1, '2026-05-01', 'manual')`,
        [w.companyId]
      );
      const euro = await charge(10, "EUR", bank, 1.2);
      const unrated = await charge(5, "GBP", bank);
      const misplaced = await charge(5, "USD", foreign);
      await charge(0, "USD", bank);
      const run = () => w.agent.post("/api/admin/backfill-postoffload-vouchers").send({});
      const first = await run();
      expect(first.status, first.text).toBe(200);
      expect(first.body).toMatchObject({ scanned: 5, created: 2, skippedExisting: 1, errors: 1, refusedNoRate: 1 });
      const details = first.body.errorDetails.join("\n");
      expect(details).toContain(`chargeId=${unrated}: `);
      expect(details).toContain(`chargeId=${misplaced}: ledger account missing or belongs to another company`);
      const posted = await w.q(
        `SELECT v.voucher_number AS number, v.voucher_date::text AS day, e.debit_amount::float AS debit, e.credit_amount::float AS credit
           FROM vouchers v JOIN voucher_entries e ON e.voucher_id = v.id WHERE v.company_id = $1 AND e.ledger_account_id = $2 ORDER BY v.id`,
        [w.companyId, bank]
      );
      expect(posted).toEqual([
        { number: `FACTORY-POC-BACKFILL-${container}-${usd}`, day: "2026-05-03", debit: 0, credit: 30 },
        { number: `FACTORY-POC-BACKFILL-${container}-${euro}`, day: "2026-05-03", debit: 0, credit: 12 },
      ]);
      expect((await run()).body).toMatchObject({ created: 0, skippedExisting: 3 });
    }));
});

describe("undoing a supplier reconciliation", () => {
  it("shows what would go, then retires its vouchers and takes back only the lines it added", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const [cost, mill] = [await account(w, "COST", "Expense"), await supplier(w)];
      const made = await voucher(w, `RECON-PO-${w.tag}`, [
        { account: cost, debit: 10, credit: 0 },
        { account: cost, supplier: mill, debit: 0, credit: 10 },
      ]);
      const edited = await voucher(w, `PO-${w.tag}`, [
        { account: cost, debit: 7, credit: 0 },
        { account: cost, credit: 7, debit: 0 },
        { account: cost, supplier: mill, debit: 0, credit: 4, note: "PO 9 - Supplier reconciliation" },
        { account: cost, supplier: mill, debit: 4, credit: 0, note: "PO 9 - Supplier reconciliation" },
      ]);
      const rollback = (body: object) => w.agent.post("/api/admin/po-supplier-reconciliation/rollback").send(body);
      expect((await rollback({ companyId: 999999999 })).status).toBe(403);
      const look = await rollback({});
      expect(look.status, look.text).toBe(200);
      expect(look.body).toMatchObject({
        dryRun: true,
        generatedVouchers: 1,
        insertedReconciliationEntries: 2,
        removedGeneratedVouchers: 0,
      });
      expect(
        look.body.impactBySupplier.map((row: { balance_increase: string }) => Number(row.balance_increase))
      ).toEqual([10]);
      const alive = (id: number) => w.q(`SELECT id FROM vouchers WHERE id = $1 AND deleted_at IS NULL`, [id]);
      expect(await alive(made)).toHaveLength(1);
      const done = await rollback({ apply: true });
      expect(done.status, done.text).toBe(200);
      expect(done.body).toMatchObject({ dryRun: false, removedGeneratedVouchers: 1, removedInsertedEntries: 2 });
      expect(await alive(made)).toEqual([]);
      expect(await alive(edited)).toHaveLength(1);
      expect(
        await w.q(
          `SELECT debit_amount::float AS debit, credit_amount::float AS credit FROM voucher_entries WHERE voucher_id = $1 ORDER BY id`,
          [edited]
        )
      ).toEqual([
        { debit: 7, credit: 0 },
        { debit: 0, credit: 7 },
      ]);
      expect(
        await w.q(`SELECT action FROM audit_log WHERE company_id = $1 AND table_name = 'po_supplier_payables'`, [
          w.companyId,
        ])
      ).toEqual([{ action: "rollback" }]);
      expect((await rollback({})).body).toMatchObject({ generatedVouchers: 0, insertedReconciliationEntries: 0 });
    }));
});

describe("two stock items that are the same thing", () => {
  it("are compared location by location before a merge, and orders for the old one can be renamed", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const [kept, twin, alone] = [await item(w, "KEPT"), await item(w, "TWIN", "KG"), await item(w, "ALONE")];
      const shop = await w.one(`INSERT INTO locations (company_id, name, code) VALUES ($1, 'Shop', $2) RETURNING id`, [
        w.companyId,
        `${w.tag}S`,
      ]);
      const stock = (id: number, at: number, quantity: number, value: number) =>
        w.q(
          `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value) VALUES ($1, $2, $3, $4, 1, $5)`,
          [w.companyId, at, id, quantity, value]
        );
      await stock(kept, w.locationId, 4, 8);
      await stock(twin, w.locationId, 6, 32);
      await stock(kept, shop, 1, 2);
      const compare = (duplicateId: unknown, id = kept) =>
        w.agent.get(`/api/stock-items/${id}/merge-preview`).query({ duplicateId });
      expect((await compare("x")).body.message).toBe("Invalid item IDs");
      expect((await compare(kept)).body.message).toBe("Cannot merge an item into itself");
      expect((await compare(twin, 999999999)).status).toBe(404);
      expect((await compare(999999999)).status).toBe(404);
      const alias = (id: number, code: string) =>
        w.q(`INSERT INTO stock_item_code_aliases (company_id, stock_item_id, alias_code) VALUES ($1, $2, $3)`, [
          w.companyId,
          id,
          code,
        ]);
      await alias(kept, `${w.tag}TWIN`);
      const seen = await compare(twin);
      expect(seen.status, seen.text).toBe(200);
      expect(seen.text).toContain('UOM mismatch: kept item is \\"PCS\\", duplicate is \\"KG\\"');
      expect(seen.text).toContain("1 alias code(s) conflict");
      expect(seen.text).toContain('"combinedQty":10,"combinedValue":40,"combinedRate":4');
      expect(seen.text).toContain('"locationName":"Shop"');
      const mill = await supplier(w);
      const box = await w.one(
        `INSERT INTO containers (company_id, container_number, supplier_id, import_date) VALUES ($1, $2, $3, '2026-05-02') RETURNING id`,
        [w.companyId, `${w.tag}C`, mill]
      );
      const order = await w.one(
        `INSERT INTO purchase_orders (company_id, container_id, supplier_id, po_number) VALUES ($1, $2, $3, 'P') RETURNING id`,
        [w.companyId, box, mill]
      );
      const line = (id: number) =>
        w.q(
          `INSERT INTO po_line_items (po_id, stock_item_id, item_name, quantity, rate, line_total) VALUES ($1, $2, 'Old name', 1, 1, 1)`,
          [order, id]
        );
      const logged = await item(w, "LOGGED");
      for (const id of [twin, alone, logged]) await line(id);
      await w.q(`UPDATE stock_items SET deleted_at = now() WHERE id = ANY($1)`, [[twin, alone, logged]]);
      await w.q(
        `INSERT INTO stock_item_merge_logs (company_id, kept_item_id, kept_item_code, kept_item_name, merged_item_id, merged_item_code, merged_item_name, merged_by_user_id)
         VALUES ($1, $2, 'K', 'KEPT', $3, 'L', 'LOGGED', $4)`,
        [w.companyId, kept, logged, w.userId]
      );
      expect((await compare(twin)).body.message).toBe("Duplicate item is already deleted or merged");
      const renamed = await w.agent.post("/api/stock-items/reconcile-otw-names").send({});
      expect(renamed.body).toEqual({ fixed: 2, mergesChecked: 1, aliasesChecked: 2 });
      expect(
        await w.q(`SELECT stock_item_id AS item, item_name AS name FROM po_line_items WHERE po_id = $1 ORDER BY id`, [
          order,
        ])
      ).toEqual([
        { item: kept, name: "KEPT" },
        { item: alone, name: "Old name" },
        { item: kept, name: "KEPT" },
      ]);
    }));
});

describe("moving accounts between companies", () => {
  it("refuses an incomplete or impossible request before anything moves", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const cash = await account(w, "CASH");
      const sister = await w.one(
        `INSERT INTO companies (name, code, company_type) VALUES ('Sister', $1, 'erp') RETURNING id`,
        [`${w.tag}S`]
      );
      const preview = (body: object) =>
        w.agent
          .post("/api/admin/account-migration/preview")
          .send({ accountIds: [cash], srcCompanyId: w.companyId, destCompanyId: sister, ...body });
      expect((await preview({ destCompanyId: w.companyId })).body.message).toBe(
        "Source and destination must be different companies"
      );
      expect((await preview({ mode: "properties-freight-handover" })).status).toBe(403);
      expect((await preview({})).status).toBe(403);
      await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [
        w.userId,
        sister,
      ]);
      expect((await preview({ accountIds: [999999999] })).body.message).toBe(
        "Account 999999999 is no longer in the source company."
      );
      const ready = await preview({});
      expect(ready.status, ready.text).toBe(200);
      expect(ready.body.accounts).toHaveLength(1);
      expect(ready.body).toMatchObject({ grandTotalEntries: 0, grandClosing: 0 });
      const undo = (body: object) => w.agent.post("/api/admin/account-migration/undo").send(body);
      expect((await undo({})).body.message).toBe("Invalid migration undo payload.");
      const early = await undo({
        accounts: [{ accountId: cash, originalCode: "C" }],
        movedVoucherIds: [],
        srcCompanyId: w.companyId,
        destCompanyId: sister,
      });
      expect(early.status).toBe(404);
      expect(early.body.message).toContain("not found in destination company");
    }));
});

describe("the stock accounting cut-over", () => {
  it("needs the owner, a confirmation and a date, and refuses when documents already follow the date", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const base = "/api/accounting/perpetual-inventory";
      expect((await w.agent.post(`${base}/apply`).send({ confirm: true })).status).toBe(403);
      expect((await w.agent.get(`${base}/opening-plan`).query({ effectiveFrom: "soon" })).body.message).toBe(
        "Invalid date"
      );
      expect((await w.agent.get(`${base}/opening-plan`).query({ effectiveFrom: "2026-05-01" })).status).toBe(200);
      const owner = await w.agentFor("Owner");
      const apply = (body: object) => owner.post(`${base}/apply`).send(body);
      expect((await apply({})).body.message).toBe("Confirmation is required");
      expect((await apply({ confirm: true, effectiveFrom: "x" })).body.message).toBe("Invalid date");
      const cash = await account(w, "CASH");
      await voucher(w, `J${w.tag}`, [
        { account: cash, debit: 1, credit: 0 },
        { account: cash, debit: 0, credit: 1 },
      ]);
      expect((await apply({ confirm: true, effectiveFrom: "2999-01-01" })).status).toBe(409);
      const refused = await apply({ confirm: true, effectiveFrom: "2026-04-01" });
      expect(refused.status, refused.text).toBe(409);
      expect(await w.q(`SELECT company_id FROM gl_inventory_cutovers WHERE company_id = $1`, [w.companyId])).toEqual(
        []
      );
      const stale = await w.agent
        .post("/api/accounting/factory-fx-repair/apply")
        .send({ confirm: true, planHash: "a".repeat(64) });
      expect(stale.status).toBeGreaterThanOrEqual(400);
    }));
});
