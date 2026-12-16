/**
 * Shipping container row documents and shipping-company invoices
 * (server/routes/factory/shipping-containers/documents.ts) over HTTP, one
 * rolled-back transaction per test.
 *
 * Pinned: uploads need a non-empty, named file on a row the company owns and
 * store the bytes in the database; files are served only to the owning
 * company, from the disk cache or the stored data; traversal names are
 * refused before any lookup; deletes are scoped to the company and remove the
 * disk cache. Every refusal leaves the documents and the row unchanged.
 */
import fs from "fs";
import path from "path";
import { afterAll, describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { defined } from "@shared/defined";

const ROWS = "/api/factory/shipping-container-rows";
const DOC_DIR = path.join(process.cwd(), "uploads", "shipping-container-docs");
const INVOICE_DIR = path.join(process.cwd(), "uploads", "shipping-invoice-docs");
const written: string[] = [];

afterAll(() => {
  for (const file of written) fs.rmSync(file, { force: true });
});

async function shippingRow(w: FactoryWorld, companyId = w.companyId) {
  const customerId = await w.one(
    `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Docs Client') RETURNING id`,
    [companyId, `${w.tag}D${companyId}`]
  );
  const orderId = await w.one(
    `INSERT INTO customer_orders (company_id, customer_id, order_date, status) VALUES ($1, $2, '2026-06-01', 'FINALIZED')
     RETURNING id`,
    [companyId, customerId]
  );
  return w.one(
    `INSERT INTO factory_shipping_container_rows (company_id, customer_order_id, order_date) VALUES ($1, $2, '2026-06-01')
     RETURNING id`,
    [companyId, orderId]
  );
}

const docs = (w: FactoryWorld, rowId: number) =>
  w.q<{ id: number; file_name: string; display_name: string; file_data: string | null }>(
    `SELECT id, file_name, display_name, file_data FROM factory_shipping_container_documents WHERE scr_id = $1 ORDER BY id`,
    [rowId]
  );

let other = 0;
const otherCompany = (w: FactoryWorld) =>
  w.one(`INSERT INTO companies (code, name) VALUES ($1, 'Other Docs Co') RETURNING id`, [`${w.tag}OD${++other}`]);

describe("shipping container row documents", () => {
  it("refuses missing, empty, unnamed and foreign uploads without writing", () =>
    withFactoryWorld(async (w) => {
      const rowId = await shippingRow(w);
      const foreignRow = await shippingRow(w, await otherCompany(w));
      const upload = (id: number) => w.agent.post(`${ROWS}/${id}/documents`);
      const noFile = await upload(rowId).field("displayName", "Bill");
      expect([noFile.status, noFile.body.message]).toEqual([400, "No file uploaded"]);
      const empty = await upload(rowId).attach("file", Buffer.alloc(0), {
        filename: "e.pdf",
        contentType: "application/pdf",
      });
      expect([empty.status, empty.body.message]).toEqual([400, "Uploaded file is empty"]);
      const blankName = await upload(rowId).attach("file", Buffer.from("%PDF"), {
        filename: "   ",
        contentType: "application/pdf",
      });
      expect([blankName.status, blankName.body.message]).toEqual([400, "File name is required"]);
      const foreign = await upload(foreignRow).attach("file", Buffer.from("%PDF"), {
        filename: "bl.pdf",
        contentType: "application/pdf",
      });
      expect([foreign.status, foreign.body.message]).toEqual([404, "Row not found"]);
      expect(await docs(w, rowId)).toEqual([]);
      expect(await docs(w, foreignRow)).toEqual([]);
    }));

  it("stores, serves and deletes a document for the owning company only", () =>
    withFactoryWorld(async (w) => {
      const rowId = await shippingRow(w);
      const bytes = Buffer.from("%PDF-1.4 shipping");
      const named = await w.agent
        .post(`${ROWS}/${rowId}/documents`)
        .field("displayName", "  Bill of Lading  ")
        .attach("file", bytes, { filename: "bl.final.pdf", contentType: "application/pdf" });
      expect(named.status).toBe(200);
      expect(named.body).toMatchObject({ displayName: "Bill of Lading", originalName: "bl.final.pdf", isGhost: false });
      const unnamed = await w.agent
        .post(`${ROWS}/${rowId}/documents`)
        .attach("file", Buffer.from("png"), { filename: "photo.png", contentType: "image/png" });
      expect(unnamed.body.displayName).toBe("photo");
      const stored = await docs(w, rowId);
      expect(stored.map((d) => d.file_data)).toEqual([bytes.toString("base64"), Buffer.from("png").toString("base64")]);
      written.push(...stored.map((d) => path.join(DOC_DIR, d.file_name)));

      // From disk, then from the database once the disk cache is gone.
      const fromDisk = await w.agent.get(`/api/factory/shipping-container-docs/${named.body.fileName}`);
      expect(fromDisk.status).toBe(200);
      fs.rmSync(path.join(DOC_DIR, named.body.fileName), { force: true });
      const fromDb = await w.agent.get(`/api/factory/shipping-container-docs/${named.body.fileName}`);
      expect([fromDb.status, fromDb.headers["content-type"]]).toEqual([200, "application/pdf"]);
      expect(fromDb.headers["content-disposition"]).toMatch(/^inline; filename="bl.final.pdf"/);

      // Another company cannot read it.
      await w.q(`UPDATE factory_shipping_container_documents SET company_id = $1 WHERE id = $2`, [
        await otherCompany(w),
        named.body.id,
      ]);
      expect((await w.agent.get(`/api/factory/shipping-container-docs/${named.body.fileName}`)).status).toBe(403);

      const del = await w.agent.delete(`${ROWS}/${rowId}/documents/${unnamed.body.id}`);
      expect(del.body).toEqual({ success: true, deletedId: unnamed.body.id });
      expect(fs.existsSync(path.join(DOC_DIR, unnamed.body.fileName))).toBe(false);
      const again = await w.agent.delete(`${ROWS}/${rowId}/documents/${unnamed.body.id}`);
      expect([again.status, again.body.message]).toEqual([404, "Document not found"]);
      expect((await docs(w, rowId)).map((d) => d.id)).toEqual([named.body.id]);
    }));

  it("serves legacy rows from stored data as attachments and refuses unknown or traversal names", () =>
    withFactoryWorld(async (w) => {
      const rowId = await shippingRow(w);
      const insert = (file: string, type: string | null, data: string | null) =>
        w.q(
          `INSERT INTO factory_shipping_container_documents (company_id, scr_id, display_name, file_name, file_url,
             original_name, file_type, file_data) VALUES ($1, $2, 'Legacy', $3, '/x', 'legacy.bin', $4, $5)`,
          [w.companyId, rowId, file, type, data]
        );
      await insert(`${w.tag}-raw.bin`, null, Buffer.from("raw").toString("base64"));
      await insert(`${w.tag}-gone.bin`, "application/zip", null);
      const raw = await w.agent.get(`/api/factory/shipping-container-docs/${w.tag}-raw.bin`);
      expect([raw.status, raw.headers["content-type"]]).toEqual([200, "application/octet-stream"]);
      expect(raw.headers["content-disposition"]).toMatch(/^attachment;/);
      const gone = await w.agent.get(`/api/factory/shipping-container-docs/${w.tag}-gone.bin`);
      expect(gone.status).toBe(404);
      expect(gone.body.message).toMatch(/not stored in the database/);
      expect((await w.agent.get(`/api/factory/shipping-container-docs/${w.tag}-none.pdf`)).status).toBe(404);
      expect((await w.agent.get(`/api/factory/shipping-container-docs/..%2Fsecret.pdf`)).status).toBe(400);
      // A ghost row (blank file name) deletes without touching the disk.
      const [{ id }] = await w.q<{ id: number }>(
        `INSERT INTO factory_shipping_container_documents (company_id, scr_id, display_name, file_name, file_url, original_name)
         VALUES ($1, $2, 'Ghost', '-', '/x', 'ghost.pdf') RETURNING id`,
        [w.companyId, rowId]
      );
      expect((await w.agent.delete(`${ROWS}/${rowId}/documents/${id}`)).status).toBe(200);
    }));
});

describe("shipping-company invoice", () => {
  it("uploads, serves and deletes the invoice of an owned row", () =>
    withFactoryWorld(async (w) => {
      const rowId = await shippingRow(w);
      const foreignRow = await shippingRow(w, await otherCompany(w));
      const invoiceOf = async (id: number) =>
        (
          await w.q<{ name: string | null; data: string | null }>(
            `SELECT shipping_invoice_file_name AS name, shipping_invoice_file_data AS data
               FROM factory_shipping_container_rows WHERE id = $1`,
            [id]
          )
        )[0];
      expect((await w.agent.post(`${ROWS}/${rowId}/shipping-invoice`)).status).toBe(400);
      const foreign = await w.agent
        .post(`${ROWS}/${foreignRow}/shipping-invoice`)
        .attach("file", Buffer.from("inv"), { filename: "inv.pdf", contentType: "application/pdf" });
      expect(foreign.status).toBe(404);
      expect(await invoiceOf(foreignRow)).toEqual({ name: null, data: null });
      expect((await w.agent.delete(`${ROWS}/${foreignRow}/shipping-invoice`)).status).toBe(404);

      const up = await w.agent
        .post(`${ROWS}/${rowId}/shipping-invoice`)
        .attach("file", Buffer.from("inv"), { filename: "inv.pdf", contentType: "application/pdf" });
      expect(up.body).toMatchObject({ originalName: "inv.pdf", fileType: "application/pdf" });
      const { name } = await invoiceOf(rowId);
      written.push(path.join(INVOICE_DIR, defined(name, "name")));
      const url = `/api/factory/shipping-invoice-docs/${name}`;
      expect((await w.agent.get(url)).status).toBe(200);
      fs.rmSync(path.join(INVOICE_DIR, defined(name, "name")), { force: true });
      const fromDb = await w.agent.get(url);
      expect([fromDb.status, fromDb.headers["content-type"]]).toEqual([200, "application/pdf"]);
      await w.q(`UPDATE factory_shipping_container_rows SET shipping_invoice_file_type = NULL WHERE id = $1`, [rowId]);
      expect((await w.agent.get(url)).status).toBe(200);
      await w.q(`UPDATE factory_shipping_container_rows SET shipping_invoice_file_data = NULL WHERE id = $1`, [rowId]);
      expect((await w.agent.get(url)).body.message).toBe("File data unavailable");
      expect((await w.agent.get(`/api/factory/shipping-invoice-docs/${w.tag}-x.pdf`)).status).toBe(404);
      expect((await w.agent.get(`/api/factory/shipping-invoice-docs/..%2Fx.pdf`)).status).toBe(400);
      await w.q(`UPDATE factory_shipping_container_rows SET company_id = $1 WHERE id = $2`, [
        await otherCompany(w),
        foreignRow,
      ]);
      await w.q(`UPDATE factory_shipping_container_rows SET shipping_invoice_file_name = $1 WHERE id = $2`, [
        `${w.tag}-theirs.pdf`,
        foreignRow,
      ]);
      expect((await w.agent.get(`/api/factory/shipping-invoice-docs/${w.tag}-theirs.pdf`)).status).toBe(403);

      expect((await w.agent.delete(`${ROWS}/${rowId}/shipping-invoice`)).body).toEqual({ ok: true });
      expect(await invoiceOf(rowId)).toEqual({ name: null, data: null });
      // A stored name that escapes the cache folder is refused and nothing is cleared.
      await w.q(
        `UPDATE factory_shipping_container_rows SET shipping_invoice_file_name = '../escape.pdf' WHERE id = $1`,
        [rowId]
      );
      const escape = await w.agent.delete(`${ROWS}/${rowId}/shipping-invoice`);
      expect([escape.status, escape.body.message]).toEqual([400, "Invalid file path"]);
      expect((await invoiceOf(rowId)).name).toBe("../escape.pdf");
    }));
});
