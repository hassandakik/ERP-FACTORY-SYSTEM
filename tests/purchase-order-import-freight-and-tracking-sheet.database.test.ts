/** Importing a purchase order from a sheet, who pays its freight, the tracking sheet with its undo, supplier proformas and corrected import rows. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { workbookFile } from "./helpers/workbookFile";

async function erpWorld(w: FactoryWorld) {
  await w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
  const supplier = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Mill', 'a@b.c') RETURNING id`,
    [w.companyId, `${w.tag}M`]
  );
  const item = await w.one(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Boot', 'PCS') RETURNING id`,
    [w.companyId, `${w.tag}BOOT`]
  );
  const account = (code: string, type = "Liability") =>
    w.one(
      `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2::text, $2::text, $3) RETURNING id`,
      [w.companyId, `${w.tag}${code}`, type]
    );
  return { supplier, item, account };
}
const entries = (w: FactoryWorld, number: string) =>
  w.q<{ supplier_id: number | null; account: number | null; debit: number; credit: number }>(
    `SELECT e.supplier_id, e.ledger_account_id AS account, e.debit_amount::float AS debit, e.credit_amount::float AS credit
       FROM voucher_entries e JOIN vouchers v ON v.id = e.voucher_id
      WHERE v.company_id = $1 AND v.voucher_number = $2 AND v.deleted_at IS NULL ORDER BY e.id`,
    [w.companyId, number]
  );

describe("a purchase order imported from a sheet", () => {
  const order = (w: FactoryWorld, supplierId: number, container: string, freight: number) => ({
    fileHash: `${w.tag}${container}`,
    fileName: "order.xlsx",
    containerNumber: container,
    supplierId,
    importDate: "2026-05-04",
    freightPaidBy: "supplier",
    preview: [
      {
        containerNumber: container,
        items: [
          {
            barcode: `${w.tag}BOOT`,
            itemName: "Boot",
            poNumber: `PO-${container}`,
            quantity: 10,
            rate: 4,
            lineTotal: 40,
            currency: "USD",
          },
        ],
        charges: { freight, surcharge: 0, fumigation: 0, documentCharges: 0, discount: 0, otherCharges: 0 },
        itemsTotal: 40,
        chargesTotal: freight,
        grandTotal: 40 + freight,
        itemsCount: 1,
      },
    ],
  });

  it("is checked before it is posted, and cannot be imported twice", () =>
    withFactoryWorld(async (w) => {
      const { supplier } = await erpWorld(w);
      const validate = (body: object) => w.agent.post("/api/po-import/validate").send(body);
      const body = order(w, supplier, `${w.tag}C1`, 6);
      expect((await validate({ supplierId: supplier })).body.message).toBe("Missing required fields");
      expect((await validate(body)).body).toMatchObject({
        valid: true,
        errors: [],
        resolvedItems: [{ index: 0, itemName: "Boot" }],
      });
      const unsure = await validate({
        ...body,
        supplierId: 999999999,
        freightPaidBy: "parent",
        freightParentAccountId: null,
      });
      expect(unsure.body).toMatchObject({ valid: false });
      expect(unsure.body.errors).toEqual([
        "Selected supplier not found",
        "A parent company freight account must be selected when freight is paid by parent company",
      ]);
      expect((await validate({ ...body, containerNumber: `${w.tag}ELSE` })).body.errors).toEqual([
        "Container data not found in preview",
      ]);
      const post = () => w.agent.post("/api/po-import/import").send(body);
      const done = await post();
      expect(done.status, done.text).toBe(200);
      const twice = `Container number "${w.tag}C1" already exists — it cannot be imported again`;
      expect((await validate(body)).body.errors).toEqual([twice]);
      await w.q(`UPDATE containers SET status = 'OFFLOADED' WHERE company_id = $1`, [w.companyId]);
      expect((await validate(body)).body.errors).toEqual([twice]);
      await w.q(`DELETE FROM import_logs WHERE file_hash = $1`, [body.fileHash]);
      expect((await post()).status).toBe(400);
      const unknown = order(w, supplier, `${w.tag}C2`, 0);
      unknown.preview[0].items[0] = { ...unknown.preview[0].items[0], barcode: "GHOST", itemName: "Ghost" };
      const refused = await w.agent.post("/api/po-import/import").send(unknown);
      expect(refused.status).toBe(400);
      expect(refused.body.errors).toEqual(["Item not found: code GHOST (Ghost)"]);
      expect(await w.q(`SELECT id FROM purchase_orders WHERE company_id = $1`, [w.companyId])).toHaveLength(1);
    }));

  it("imports zero-priced goods without writing invalid zero-dollar ledger entries", () =>
    withFactoryWorld(async (w) => {
      const { supplier } = await erpWorld(w);
      const body = order(w, supplier, `${w.tag}ZERO`, 0);
      Object.assign(body.preview[0].items[0], { rate: 0, lineTotal: 0 });
      Object.assign(body.preview[0], { itemsTotal: 0, grandTotal: 0 });
      const done = await w.agent.post("/api/po-import/import").send(body);
      expect(done.status, done.text).toBe(200);
      expect(
        await w.q(
          `SELECT po.items_total::float AS total, li.quantity::float AS quantity,
                  (SELECT count(*)::int FROM voucher_entries WHERE voucher_id = po.voucher_id) AS entries
             FROM purchase_orders po JOIN po_line_items li ON li.po_id=po.id
            WHERE po.company_id=$1`,
          [w.companyId]
        )
      ).toEqual([{ total: 0, quantity: 10, entries: 0 }]);
    }));

  it("books its freight to the company's own account while the company pays it, and drops that when the supplier pays", () =>
    withFactoryWorld(async (w) => {
      const { supplier, account } = await erpWorld(w);
      const [bank, other] = [await account("BANK", "Asset"), await account("BANK2", "Asset")];
      const done = await w.agent.post("/api/po-import/import").send(order(w, supplier, `${w.tag}F1`, 6));
      expect(done.status, done.text).toBe(200);
      const [po] = await w.q<{ id: number }>(`SELECT id FROM purchase_orders WHERE company_id = $1`, [w.companyId]);
      const patch = async (body: object) => {
        const res = await w.agent.patch(`/api/purchase-orders/${po.id}`).send(body);
        expect(res.status, res.text).toBe(200);
      };
      const voucher = `FREIGHT-${w.tag}F1-PO-${w.tag}F1`;
      expect(await entries(w, voucher)).toEqual([]);
      await patch({ freight: 6, freightPaidBy: "own", freightOwnAccountId: bank });
      const [debit, credit] = await entries(w, voucher);
      expect([debit.debit, credit.credit, credit.account]).toEqual([6, 6, bank]);
      await patch({ freight: 9, freightPaidBy: "own", freightOwnAccountId: other });
      const changed = await entries(w, voucher);
      expect(changed.map((row) => [row.debit, row.credit])).toEqual([
        [9, 0],
        [0, 9],
      ]);
      expect(changed[1].account).toBe(other);
      expect(
        await w.q(`SELECT grand_total::float AS total FROM containers WHERE company_id = $1`, [w.companyId])
      ).toEqual([{ total: 49 }]);
      await patch({ freight: 9, freightPaidBy: "supplier", freightOwnAccountId: null });
      expect(await entries(w, voucher)).toEqual([]);
      const sync = (id: number) => w.agent.post(`/api/purchase-orders/${id}/sync-parent-voucher`).send({});
      expect((await sync(999999999)).body.message).toBe("Purchase order not found");
    }));
});

describe("the tracking sheet", () => {
  it("updates containers by number, reports every row it could not use, and can be undone once by the same company", () =>
    withFactoryWorld(async (w) => {
      const { supplier } = await erpWorld(w);
      const container = (number: string) =>
        w.one(
          `INSERT INTO containers (company_id, container_number, supplier_id, import_date, status, transporter) VALUES ($1, $2, $3, '2026-05-02', 'OTW', 'Old') RETURNING id`,
          [w.companyId, number, supplier]
        );
      const [first, second] = [await container("TRK1"), await container("TRK2")];
      const upload = async (rows: (string | number)[][]) =>
        w.agent
          .post("/api/git/containers/import-excel")
          .attach(
            "file",
            await workbookFile([
              ["Container #", "Status", "ETA", "Transporter", "Duty Fee", "Docs Received", "Freight Status", "Shop"],
              ...rows,
            ]),
            "track.xlsx"
          );
      const undo = (body: object, who = w.agent) => who.post("/api/git/containers/import-excel/undo").send(body);
      expect((await w.agent.post("/api/git/containers/import-excel").send({})).body.message).toBe("No file uploaded");
      const done = await upload([
        ["TRK1", "at port", "2026-06-01", "Zed", "1,250.50", "yes", "Pending", "Main"],
        ["TRK2", "Lost", "", "", "", "", "", ""],
        ["GHOST", "OTW", "", "", "", "", "", ""],
        ["MSKU1234567", "OTW", "", "", "", "", "", ""],
        ["", "OTW", "", "", "", "", "", ""],
        ["TRK2", "", "", "", "12x", "", "", ""],
      ]);
      expect(done.status, done.text).toBe(200);
      expect(done.body).toMatchObject({ updated: 1, notFound: 1 });
      const errors = done.body.errors.join("\n");
      expect(errors).toContain('invalid status "Lost"');
      expect(errors).toContain('"GHOST" not found in system');
      expect(errors).toContain('invalid duty fee "12x"');
      const state = (id: number) =>
        w.q(
          `SELECT status, eta::text, transporter, duty_fee::float AS duty, doc_received AS docs, shop_name AS shop FROM containers WHERE id = $1`,
          [id]
        );
      expect(await state(first)).toEqual([
        { status: "At Port", eta: "2026-06-01", transporter: "Zed", duty: 1250.5, docs: true, shop: "Main" },
      ]);
      expect((await state(second))[0]).toMatchObject({ status: "OTW", transporter: "Old" });
      expect((await undo({})).body.message).toBe("importId required");
      expect((await undo({ importId: "nope" })).status).toBe(404);
      const back = await undo({ importId: done.body.importId });
      expect(back.status, back.text).toBe(200);
      expect(back.body).toEqual({ reverted: 1 });
      expect((await state(first))[0]).toMatchObject({ status: "OTW", eta: null, transporter: "Old", shop: null });
      expect((await undo({ importId: done.body.importId })).status).toBe(404);
    }));
});

describe("a supplier proforma", () => {
  it("takes its lines from a sheet all together or not at all", () =>
    withFactoryWorld(async (w) => {
      const { supplier } = await erpWorld(w);
      const id = await w.one(
        `INSERT INTO supplier_proformas (company_id, supplier_id, reference) VALUES ($1, $2, 'P1') RETURNING id`,
        [w.companyId, supplier]
      );
      const send = (lines: unknown, proforma = id) =>
        w.agent.post(`/api/suppliers/${supplier}/proformas/${proforma}/import-lines`).send({ lines });
      const line = (barcode: string, more: object = {}) => ({
        barcode,
        itemName: "Boot",
        qty: 5,
        weightPerBale: 45,
        pricePerBale: 12.5,
        ...more,
      });
      expect((await send([])).body.message).toBe("No lines to import");
      expect((await send([line("A")], 999999999)).status).toBe(404);
      const wrong = await send([
        line("A"),
        ...["B", "C", "D", "E", "F", "G"].map((code) => line(code, { pricePerBale: "x" })),
      ]);
      expect(wrong.status).toBe(400);
      expect(wrong.body.message).toContain("Import stopped: Row 3");
      expect(wrong.body.message).toContain("plus 1 more issue(s)");
      const lines = () =>
        w.q(
          `SELECT barcode, qty::float AS qty, price_per_bale::float AS price FROM supplier_proforma_lines WHERE proforma_id = $1 ORDER BY id`,
          [id]
        );
      expect(await lines()).toEqual([]);
      const done = await send([line("A"), line("B", { qty: 2 })]);
      expect(done.status, done.text).toBe(200);
      expect(done.body.imported).toBe(2);
      expect(await lines()).toEqual([
        { barcode: "A", qty: 5, price: 12.5 },
        { barcode: "B", qty: 2, price: 12.5 },
      ]);
    }));
});

describe("an import waiting for a person", () => {
  it("can be confirmed only when checked and clean, and a corrected row is checked again and remembered", () =>
    withFactoryWorld(async (w) => {
      await erpWorld(w);
      const job = await w.one(
        `INSERT INTO ai_import_jobs (company_id, user_id, import_type, status, error_rows, valid_rows) VALUES ($1, $2, 'ledger_accounts', 'uploaded', 1, 1) RETURNING id`,
        [w.companyId, w.userId]
      );
      const row = await w.one(
        `INSERT INTO ai_import_rows (job_id, row_number, raw_data) VALUES ($1, 2, '{"Name":"Fuel","Code":"F1"}') RETURNING id`,
        [job]
      );
      const confirm = (id: number | string = job) => w.agent.post(`/api/ai-import/jobs/${id}/confirm`).send({});
      const state = (status: string, errors: number) =>
        w.q(`UPDATE ai_import_jobs SET status = $2, error_rows = $3 WHERE id = $1`, [job, status, errors]);
      expect((await confirm("x")).body.message).toBe("Invalid job id");
      expect((await confirm(999999999)).status).toBe(404);
      expect((await confirm()).body.message).toBe("Job must be validated before confirming");
      await state("validated", 1);
      expect((await confirm()).body.message).toBe("Cannot confirm: 1 row(s) still have errors");
      const fix = (body: object, id: number | string = row) => w.agent.patch(`/api/ai-import/rows/${id}`).send(body);
      expect((await fix({}, "x")).body.message).toBe("Invalid row id");
      expect((await fix({}, 999999999)).body.message).toBe("Row not found");
      const fixed = await fix({
        corrections: [
          {
            memoryType: "ledger_alias",
            rawValue: "Fuel",
            resolvedValue: "Fuel account",
            resolvedType: "ledger_account",
          },
          { rawValue: "skip" },
        ],
        mappedData: { name: "Fuel and oil" },
      });
      expect(fixed.status, fixed.text).toBe(200);
      expect(fixed.body).toMatchObject({ id: row, correctionsApplied: 2, mappedData: { name: "Fuel and oil" } });
      expect(
        await w.q(
          `SELECT raw_value, resolved_value, confidence::float AS sure FROM ai_correction_memory WHERE company_id = $1`,
          [w.companyId]
        )
      ).toEqual([{ raw_value: "Fuel", resolved_value: "Fuel account", sure: 100 }]);
      await state("validated", 0);
      expect((await confirm()).body).toMatchObject({ jobId: job, status: "staged" });
      expect((await confirm()).body.message).toBe("Job is already confirmed");
      await state("posted", 0);
      expect((await confirm()).body.message).toBe("Job is already posted");
      expect((await fix({})).body.message).toBe("Job is already posted");
    }));
});
