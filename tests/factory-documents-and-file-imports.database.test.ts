/**
 * Files people hand to the system: papers of a container, a spreadsheet staged
 * for import, and the opening raw stock list with rows that cannot be used.
 */
import fs from "node:fs";
import path from "node:path";

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { expectReplies, MISSING_ID, ok, type Reply } from "./helpers/routeReplies";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function container(w: FactoryWorld, company_id = w.companyId) {
  const insert = rowInserter(w.one);
  const supplier_id = await insert("suppliers", {
    company_id,
    code: `S${company_id}`,
    legal_name: "Harbour",
    email: "h@example.com",
  });
  return insert("containers", {
    company_id,
    supplier_id,
    container_number: `MSKU${company_id}`,
    import_date: "2026-05-01",
  });
}
const onDisk = (storageKey: string) => path.join(process.cwd(), "uploads", storageKey);

describe("the papers of a container", () => {
  it("are kept in the database, opened by their owner only, and complete once every required type is there", async () => {
    await withFactoryWorld(async (w) => {
      const id = await container(w);
      const url = `/api/factory/containers/${id}/documents`;
      await w.q("UPDATE container_document_types SET is_required = false");
      const type = async (code: string, isRequired: boolean) =>
        (await ok(w, "post", "/api/factory/container-doc-types", { code: `${w.tag}${code}`, label: code, isRequired }))
          .id as number;
      const [bill, packing] = [await type("Bill of lading", true), await type("Packing list", true)];
      const upload = (docTypeId: string, name: string, contentType: string, to = url) =>
        w.agent
          .post(to)
          .field("docTypeId", docTypeId)
          .attach("file", Buffer.from(`content of ${name}`), { filename: name, contentType });
      const received = async () =>
        (await w.q<{ doc_received: boolean }>("SELECT doc_received FROM containers WHERE id = $1", [id]))[0]
          .doc_received;
      const first = await upload(String(bill), "bill.pdf", "application/pdf");
      expect(first.status, first.text).toBe(200);
      expect(first.body).toMatchObject({ containerId: id, fileName: "bill.pdf", uploadedBy: w.userId });
      expect(await received()).toBe(false);
      const second = await upload(String(packing), "list.csv", "text/csv");
      expect(await received()).toBe(true);
      const refused = async (sent: ReturnType<typeof upload>) => {
        const res = await sent;
        return [res.status, res.body.message];
      };
      expect(await refused(upload("0", "x.pdf", "application/pdf"))).toEqual([400, "Missing companyId or docTypeId"]);
      const elsewhere = `/api/factory/containers/${MISSING_ID}/documents`;
      expect(await refused(upload(String(bill), "x.pdf", "application/pdf", elsewhere))).toEqual([
        403,
        "Access denied",
      ]);

      const files = "/api/factory/uploads";
      for (const doc of [first.body, second.body]) {
        const cached = onDisk(doc.storageKey);
        expect((await w.agent.get(`${files}/${doc.storageKey}`)).status).toBe(200);
        fs.rmSync(cached);
        const stored = await w.agent.get(`${files}/${doc.storageKey}`).buffer();
        expect(stored.headers["content-type"]).toContain(doc.mimeType);
        expect(stored.headers["content-disposition"]).toContain("attachment");
        expect(Buffer.from(stored.text ?? stored.body).toString()).toBe(`content of ${doc.fileName}`);
      }
      const old = first.body;
      await w.q("UPDATE container_documents SET file_data = NULL WHERE id = $1", [old.id]);
      await expectReplies(w, [
        ["get", `${files}/${old.storageKey}`, null, 404, "Not found"],
        ["get", `${files}/container-docs/unknown.pdf`, null, 404, "Not found"],
        ["get", `${files}/container-docs/..%2Fsecret`, null, 404, "Not found"],
        ["delete", `${url}/${MISSING_ID}`, {}, 404, "Document not found"],
      ]);
      fs.writeFileSync(onDisk(old.storageKey), "cached again");
      await ok(w, "delete", `${url}/${old.id}`, { txDate: "2026-05-02" });
      expect(fs.existsSync(onDisk(old.storageKey))).toBe(false);
      expect(await received()).toBe(false);
      const book = await w.q(
        "SELECT tx_type, description FROM factory_daybook_entries WHERE company_id = $1 AND reference_id = $2 ORDER BY id",
        [w.companyId, id]
      );
      expect(book).toEqual([
        { tx_type: "DOC_UPLOAD", description: `Uploaded Bill of lading: bill.pdf for container #${id}` },
        { tx_type: "DOC_UPLOAD", description: `Uploaded Packing list: list.csv for container #${id}` },
        { tx_type: "DOC_DELETE", description: `Deleted document: bill.pdf from container #${id}` },
      ]);
    });
  });
});

async function sheet(...rows: unknown[][]) {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("S").addRows(rows);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe("a spreadsheet staged for import", () => {
  it("is stored row by row and changes nothing until its rows are valid", async () => {
    await withFactoryWorld(
      async (w) => {
        const upload = async (importType: string, file: Buffer) =>
          w.agent.post("/api/ai-import/upload").field("importType", importType).attach("file", file, "items.xlsx");
        const good = await sheet(["legalName", "code"], ["Harbour", "H1"], ["Lake", "L1"]);
        const answer = async (importType: string, file: Buffer) => {
          const res = await upload(importType, file);
          return [res.status, res.body.message];
        };
        expect(await answer("recipes", good)).toEqual([
          400,
          "importType must be one of: stock_items, customers, suppliers, vouchers",
        ]);
        expect(await answer("suppliers", await sheet(["legalName"]))).toEqual([400, "Excel file has no data rows"]);
        const job = (await upload("suppliers", good)).body;
        expect(job).toMatchObject({ importType: "suppliers", originalFileName: "items.xlsx" });
        const url = `/api/ai-import/jobs/${job.jobId}`;
        expect(await ok(w, "get", `${url}/rows`)).toHaveLength(2);
        expect(await ok(w, "get", `${url}/rows?status=valid`)).toEqual([]);
        expect(await ok(w, "post", `${url}/validate`)).toMatchObject({
          validRows: 2,
          errorRows: 0,
          status: "validated",
          canConfirm: true,
        });
        const bad = (await upload("suppliers", await sheet(["legalName", "code"], ["A", "X"], ["B", "x"]))).body;
        expect(await ok(w, "post", `/api/ai-import/jobs/${bad.jobId}/validate`)).toMatchObject({
          validRows: 1,
          errorRows: 1,
          status: "has_errors",
          canConfirm: false,
          message: "1 row(s) have errors that must be fixed before confirming.",
        });
        expect(await w.q("SELECT 1 FROM suppliers WHERE company_id = $1", [w.companyId])).toEqual([]);
        await w.q("UPDATE ai_import_jobs SET status = 'posted' WHERE id = $1", [job.jobId]);
        await w.q("DELETE FROM ai_import_rows WHERE job_id = $1", [bad.jobId]);
        await expectReplies(w, [
          ["post", `${url}/validate`, null, 409, "Job is already posted"],
          ["post", `/api/ai-import/jobs/${bad.jobId}/validate`, null, 400, "Job has no rows"],
        ]);
      },
      { companyType: "erp" }
    );
  });
});

describe("the opening raw stock list", () => {
  it("imports the usable rows under the next opening number and names what is wrong with the others", async () => {
    await withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const company_id = w.companyId;
      await insert("factory_suppliers", { company_id, name: "Mill" });
      await insert("factory_containers", { company_id, container_number: "OB-0004" });
      const row = { supplier: "Mill", kg: "100", costPerKg: "2", openingDate: "2026-01-01" };
      const items = [
        { ...row },
        { ...row, currency: "EUR", fxRateToUsd: "1.1" },
        { ...row, supplier: " " },
        { ...row, kg: "0" },
        { ...row, costPerKg: "-1" },
        { ...row, currency: " " },
        { ...row, currency: "EUR" },
        { ...row, openingDate: "" },
        { ...row, supplier: "Nobody" },
      ];
      const done = await ok(w, "post", "/api/factory/import/opening-raw-stock", { items });
      expect(done).toMatchObject({
        imported: 2,
        errors: [
          "Row 3: supplier is required",
          "Row 4: kg must be > 0",
          "Row 5: costPerKg must be >= 0",
          "Row 6: currency is required",
          "Row 7: fxRateToUsd must be > 0",
          "Row 8: openingDate is required",
          'Row 9: supplier "Nobody" not found',
        ],
      });
      const made = await w.q(
        `SELECT c.container_number, r.cost_per_kg_usd::float8 AS usd FROM factory_containers c
           JOIN factory_raw_stock r ON r.container_id = c.id WHERE c.company_id = $1 ORDER BY 1`,
        [company_id]
      );
      expect(made).toEqual([
        { container_number: "OB-0005", usd: 2 },
        { container_number: "OB-0006", usd: 2.2 },
      ]);
    });
  });
});

describe("ledger account lists and message recipients", () => {
  it("narrow by type, words and visibility, and tell which accounts were never used", async () => {
    await withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const account = (code: string, account_type: string, extra: object = {}) =>
          insert("ledger_accounts", {
            company_id: w.companyId,
            code: `${w.tag}${code}`,
            name: `Till ${code}`,
            account_type,
            ...extra,
          });
        const url = "/api/ledger-accounts";
        expect(await ok(w, "get", `${url}/empty`)).toEqual([]);
        const parent = await account("A", "Cash");
        await account("B", "Cash", { is_hidden: true, parent_id: parent });
        await account("C", "Expense", { opening_balance: "5" });
        const names = async (query: string) =>
          (await ok(w, "get", `${url}${query}`)).map((row: { name: string }) => row.name).sort();
        expect(await names("?accountType=Cash")).toEqual(["Till A"]);
        expect(await names("?accountType=Cash&includeHidden=true")).toEqual(["Till A", "Till B"]);
        expect(await names("?search=till&includeHidden=true")).toEqual(["Till A", "Till B", "Till C"]);
        expect(await names("?profile=picker&accountType=Expense")).toEqual(["Till C"]);
        expect(await names("?profile=picker&search=till%20c")).toEqual(["Till C"]);
        expect(await names("/empty")).toEqual(["Till B"]);
        const [other] = await w.q<{ id: number }>(
          "INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'erp') RETURNING id",
          [`${w.tag}O`]
        );
        const foreign = await insert("ledger_accounts", {
          company_id: other.id,
          code: "F",
          name: "F",
          account_type: "Cash",
        });
        const people = "/api/whatsapp/recipients";
        const added = await ok(w, "post", people, { chatId: "243810000111" });
        expect(added).toMatchObject({ name: added.chatId, isGroup: false, active: true });
        await ok(w, "put", `${people}/${added.id}`, { active: false });
        const missing: Reply[] = [
          ["get", `${url}/${foreign}`, null, 404, "Record not found"],
          ["put", `${people}/${MISSING_ID}`, { name: "x" }, 404, "Recipient not found"],
          ["delete", `${people}/${MISSING_ID}`, {}, 404, "Recipient not found"],
        ];
        await expectReplies(w, missing);
        await expectReplies(
          w,
          ["stock-in-sales", "stock-in-sales/detail"].map((name): Reply => [
            "get",
            `/api/reports/${name}?startDate=2026-02-02&endDate=2026-02-01`,
            null,
            400,
            "Start date cannot be after end date",
          ])
        );
      },
      { companyType: "erp" }
    );
  });
});
