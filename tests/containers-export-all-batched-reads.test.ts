/**
 * GET /api/containers/export-all against the real database in one rolled-back
 * transaction: each container's sheet still lists its supplier, purchase
 * orders, PO lines, first offload and offload items, while the lookups take
 * one query per table however many containers, orders and lines there are.
 */
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { defined } from "@shared/defined";

let seq = 0;

function binary(res: { on: (e: string, cb: (c?: Buffer) => void) => void }, cb: (e: Error | null, b: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on("data", (c) => chunks.push(defined(c, "c")));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
}

async function seed(w: FactoryWorld) {
  const code = () => `${w.tag}${++seq}`;
  const item = (name: string) =>
    w.one(`INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, $3, 'KG') RETURNING id`, [
      w.companyId,
      `${w.tag}-${name}`,
      name,
    ]);
  const cream = await item("Cream");
  const shirts = await item("Shirts");
  const supplier = (name: string, deleted = false) =>
    w.one(
      `INSERT INTO suppliers (company_id, code, legal_name, email, deleted_at) VALUES ($1, $2, $3, '', $4) RETURNING id`,
      [w.companyId, code(), name, deleted ? new Date() : null]
    );
  const acme = await supplier("Acme Ltd");
  const gone = await supplier("Gone Ltd", true);
  const container = (n: string, supplierId: number) =>
    w.one(
      `INSERT INTO containers (company_id, container_number, import_date, supplier_id, status)
       VALUES ($1, $2, '2026-01-01', $3, 'Received') RETURNING id`,
      [w.companyId, `${w.tag}${n}`, supplierId]
    );
  const po = (containerId: number, number: string, supplierId: number) =>
    w.one(
      `INSERT INTO purchase_orders (company_id, container_id, po_number, supplier_id) VALUES ($1, $2, $3, $4) RETURNING id`,
      [w.companyId, containerId, `${w.tag}${number}`, supplierId]
    );
  const line = (poId: number, stockItemId: number, name: string, qty: number) =>
    w.q(
      `INSERT INTO po_line_items (po_id, stock_item_id, item_name, quantity, rate, line_total) VALUES ($1, $2, $3, $4::numeric, 2, $4::numeric * 2)`,
      [poId, stockItemId, name, qty]
    );
  const c1 = await container("C1", acme);
  const p1 = await po(c1, "PO1", acme);
  await line(p1, cream, "ignored name", 10);
  await line(p1, shirts, "Shirts", 3);
  const p2 = await po(c1, "PO2", acme);
  await line(p2, shirts, "Shirts", 4);
  const offload = await w.one(
    `INSERT INTO container_offloads (container_id, location_id, additional_cost_per_bale, total_bales)
     VALUES ($1, $2, 0, 7) RETURNING id`,
    [c1, w.locationId]
  );
  await w.q(
    `INSERT INTO container_offload_items (offload_id, stock_item_id, quantity, rate, total_value)
     VALUES ($1, $2, 100, 2, 200), ($1, $3, 5, 1, 5)`,
    [offload, shirts, cream]
  );
  const c2 = await container("C2", gone);
  await line(await po(c2, "PO3", gone), cream, "Cream", 1);
}

async function exportSheets(w: FactoryWorld) {
  const res = await w.agent.get("/api/containers/export-all").buffer(true).parse(binary);
  expect([res.status, res.status === 200 ? "" : String(res.body)]).toEqual([200, ""]);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(res.body as ExcelJS.Buffer);
  const sheets: Record<string, string[]> = {};
  for (const sheet of workbook.worksheets) {
    const lines: string[] = [];
    sheet.eachRow((row) =>
      lines.push(
        (row.values as unknown[])
          .slice(1)
          .map((v) => String(v ?? ""))
          .join("|")
      )
    );
    sheets[sheet.name] = lines;
  }
  return sheets;
}

describe("all-containers export", () => {
  it("prints every container's orders, lines and offload with one query per table", () =>
    withFactoryWorld(async (w) => {
      await seed(w);
      let sheets: Record<string, string[]> = {};
      const issued = await recordWorldQueries(w.client, async () => {
        sheets = await exportSheets(w);
      });
      const c1 = sheets[`${w.tag}C1`];
      const c2 = sheets[`${w.tag}C2`];
      const offloadedAt = (line: string) => line.replace(/^Offloaded At\|.+$/, "Offloaded At|<time>");
      expect(c1.map(offloadedAt)).toEqual([
        "CONTAINER DETAILS",
        `Container Number|${w.tag}C1`,
        "Supplier|Acme Ltd",
        "Status|Received",
        "Import Date|2026-01-01",
        "Items Total|0.00",
        "Charges Total|0.00",
        "Grand Total|0.00",
        `PURCHASE ORDER: ${w.tag}PO1`,
        "Currency|USD",
        "Items Total|0.00",
        "Freight|0.00",
        "Surcharge|0.00",
        "Fumigation|0.00",
        "Document Charges|0.00",
        "Discount|0.00",
        "Other Charges|0.00",
        "Stock Code|Item Name|Quantity|Rate|Line Total",
        `${w.tag}-Cream|Cream|10.000|2.00|20.00`,
        `${w.tag}-Shirts|Shirts|3.000|2.00|6.00`,
        `PURCHASE ORDER: ${w.tag}PO2`,
        "Currency|USD",
        "Items Total|0.00",
        "Freight|0.00",
        "Surcharge|0.00",
        "Fumigation|0.00",
        "Document Charges|0.00",
        "Discount|0.00",
        "Other Charges|0.00",
        "Stock Code|Item Name|Quantity|Rate|Line Total",
        `${w.tag}-Shirts|Shirts|4.000|2.00|8.00`,
        "OFFLOAD DETAILS",
        "Location|Yard",
        "Duties|0.00",
        "Office Charges|0.00",
        "Transfer Charges|0.00",
        "Transport Fees|0.00",
        "Total Charges|0.00",
        "Total Bales|7.000",
        "Additional Cost/Bale|0.00",
        "Offloaded At|<time>",
        "OFFLOAD ITEMS",
        "Stock Code|Item Name|Quantity|Rate|Total Value",
        `${w.tag}-Shirts|Shirts|100.000|2.00|200.00`,
        `${w.tag}-Cream|Cream|5.000|1.00|5.00`,
      ]);
      expect(c2).toEqual([
        "CONTAINER DETAILS",
        `Container Number|${w.tag}C2`,
        "Supplier|",
        "Status|Received",
        "Import Date|2026-01-01",
        "Items Total|0.00",
        "Charges Total|0.00",
        "Grand Total|0.00",
        `PURCHASE ORDER: ${w.tag}PO3`,
        "Currency|USD",
        "Items Total|0.00",
        "Freight|0.00",
        "Surcharge|0.00",
        "Fumigation|0.00",
        "Document Charges|0.00",
        "Discount|0.00",
        "Other Charges|0.00",
        "Stock Code|Item Name|Quantity|Rate|Line Total",
        `${w.tag}-Cream|Cream|1.000|2.00|2.00`,
      ]);

      const count = (table: string) => issued.filter((sql) => new RegExp(`from "${table}"`, "i").test(sql)).length;
      expect(count("po_line_items")).toBe(1);
      expect(count("stock_items")).toBe(1);
      expect(count("container_offloads")).toBe(1);
      expect(count("container_offload_items")).toBe(1);
      expect(count("purchase_orders")).toBe(1);
    }));
});
