/**
 * The downloaded stock workbook must contain the same available physical
 * bales as Location Inventory. Draft allocations are committed stock; retained
 * links on deleted loadings are history. Exercise both workbook endpoints over
 * HTTP with real XLSX parsing inside a rolled-back PostgreSQL transaction.
 */
import type { Stream } from "node:stream";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { defined } from "@shared/defined";

const PRODUCT_NAME = "Export status cream 25KG";

function binary(response: Stream, callback: (error: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  response.on("data", (chunk: Buffer) => chunks.push(chunk));
  response.on("end", () => callback(null, Buffer.concat(chunks)));
}

function worksheetRows(book: ExcelJS.Workbook, name: string): Array<Record<string, ExcelJS.CellValue>> {
  const sheet = book.getWorksheet(name);
  expect(sheet, name).toBeDefined();
  const headers = new Map<number, string>();
  defined(sheet, "sheet")
    .getRow(1)
    .eachCell((cell, column) => headers.set(column, cell.text));
  const records: Array<Record<string, ExcelJS.CellValue>> = [];
  defined(sheet, "sheet").eachRow((row, number) => {
    if (number === 1) return;
    records.push(Object.fromEntries([...headers].map(([column, header]) => [header, row.getCell(column).value])));
  });
  return records;
}

async function seed(w: FactoryWorld) {
  const productId = await w.one(
    `INSERT INTO factory_bale_products
       (company_id, code, name, article_code, production_price, selling_price)
     VALUES ($1, $2, $3, 'HMD10022', 10, 30) RETURNING id`,
    [w.companyId, `${w.tag}P`, PRODUCT_NAME]
  );
  const customerId = await w.one(
    `INSERT INTO customers (company_id, code, legal_name)
     VALUES ($1, $2, 'Export status customer') RETURNING id`,
    [w.companyId, `${w.tag}C`]
  );
  const bale = async (suffix: string, deleted = false) => {
    const reference = `${w.tag}-${suffix}`;
    const id = await w.one(
      `INSERT INTO factory_bales
         (company_id, bale_code, reference_number, product_id, product_name, article_code,
          quantity, weight_kg, total_cost, status, erp_location_id, deleted_at)
       VALUES ($1, $2, $2, $3, $4, 'HMD10022', 1, 25, 10, 'IN_STOCK', $5, $6) RETURNING id`,
      [w.companyId, reference, productId, PRODUCT_NAME, w.locationId, deleted ? new Date() : null]
    );
    return { id, reference };
  };
  const attach = async (physical: { id: number; reference: string }, status: string, deleted: boolean) => {
    const orderId = await w.one(
      `INSERT INTO customer_orders (company_id, customer_id, order_date, status, location_id, deleted_at)
       VALUES ($1, $2, '2026-06-15', $3, $4, $5) RETURNING id`,
      [w.companyId, customerId, status, w.locationId, deleted ? new Date() : null]
    );
    await w.q(
      `INSERT INTO customer_order_bales
         (order_id, bale_id, bale_reference, article_code, bale_name, location_id, weight, price_used)
       VALUES ($1, $2, $3, 'HMD10022', $4, $5, 25, 30)`,
      [orderId, physical.id, physical.reference, PRODUCT_NAME, w.locationId]
    );
  };

  const free = await bale("FREE");
  const draft = await bale("DRAFT");
  await attach(draft, "DRAFT", false);
  const released = await bale("RELEASED");
  await attach(released, "LOADING", true);
  await bale("DELETED-PHYSICAL", true);
  return { productId, free, released };
}

describe("location inventory export current-stock parity", () => {
  it.each([
    { name: "one location", path: (id: number) => `/api/factory/location-inventory/${id}/export/excel` },
    { name: "all locations", path: (_id: number) => "/api/factory/location-inventory/export/all" },
  ])("exports available bales for $name while ignoring historical loading links", async ({ path }) => {
    await withFactoryWorld(async (w) => {
      const { productId, free, released } = await seed(w);
      const expectedReferences = [free.reference, released.reference].sort();
      const page = await w.agent.get(`/api/factory/location-inventory/${w.locationId}`);
      expect(page.status, page.text).toBe(200);
      const product = page.body.find((row: { productId: number }) => row.productId === productId);
      expect(product).toMatchObject({ baleCount: 2, loadingCount: 0, totalWeight: 50 });
      expect([...product.referenceNumbers].sort()).toEqual(expectedReferences);

      const response = await w.agent.get(path(w.locationId)).buffer(true).parse(binary);
      expect(response.status, response.text).toBe(200);
      expect(response.headers["content-type"]).toContain("spreadsheetml.sheet");
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(toArrayBuffer(response.body));

      const summary = worksheetRows(book, "Stock Summary").filter((row) => row["Product Name"] === PRODUCT_NAME);
      expect.soft(summary).toHaveLength(1);
      expect.soft(summary[0], "downloaded product totals").toMatchObject({ Bales: 2, "Total KG": 50 });
      const details = worksheetRows(book, "Bale Details").filter((row) => row["Product Name"] === PRODUCT_NAME);
      expect
        .soft(details.map((row) => row["Bale Ref #"]).sort(), "downloaded physical references")
        .toEqual(expectedReferences);
      expect
        .soft(
          details.reduce((sum, row) => sum + Number(row["Weight (kg)"]), 0),
          "downloaded physical weight"
        )
        .toBe(50);
    });
  });
});
