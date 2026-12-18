/**
 * The all-containers workbook (/api/containers/export-all) against the real
 * database in one rolled-back transaction: a user whose ERP export fields hide
 * cost prices or container costs gets no cost figure anywhere in the sheet,
 * while a permitted user and an Admin (whatever their fields say) keep them.
 */
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { defined } from "@shared/defined";

type Agent = FactoryWorld["agent"];

function binary(res: { on: (e: string, cb: (c?: Buffer) => void) => void }, cb: (e: Error | null, b: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on("data", (c) => chunks.push(defined(c, "c")));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
}

async function seed(w: FactoryWorld) {
  const item = await w.one(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Offloaded stock', 'KG') RETURNING id`,
    [w.companyId, `${w.tag}-B1`]
  );
  const supplier = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Supplier', '') RETURNING id`,
    [w.companyId, `${w.tag}S`]
  );
  const container = await w.one(
    `INSERT INTO containers (company_id, container_number, import_date, supplier_id, status, item_name, total_kg,
                             items_total, charges_total, grand_total, rate_per_kg)
     VALUES ($1, $2, '2026-11-12', $3, 'OFFLOADED', 'Manual stock', 19, 117.23, 119.34, 120.45, 121.56) RETURNING id`,
    [w.companyId, `${w.tag}C`, supplier]
  );
  const po = await w.one(
    `INSERT INTO purchase_orders (company_id, container_id, po_number, supplier_id, currency, items_total, freight,
                                  surcharge, fumigation, document_charges, discount, other_charges)
     VALUES ($1, $2, $3, $4, 'USD', 122.67, 123.78, 124.89, 125.91, 126.12, 127.13, 128.14) RETURNING id`,
    [w.companyId, container, `${w.tag}PO`, supplier]
  );
  await w.q(
    `INSERT INTO po_line_items (po_id, stock_item_id, item_name, quantity, rate, line_total)
     VALUES ($1, $2, 'PO stock', 5, 129.15, 129.16)`,
    [po, item]
  );
  const offload = await w.one(
    `INSERT INTO container_offloads (container_id, location_id, duties, office_charges, transfer_charges, transport_fees,
                                     total_charges, additional_cost_per_bale, total_bales)
     VALUES ($1, $2, 130.11, 130.12, 130.13, 130.14, 130.15, 130.16, 9) RETURNING id`,
    [container, w.locationId]
  );
  await w.q(
    `INSERT INTO container_offload_items (offload_id, stock_item_id, quantity, rate, total_value)
     VALUES ($1, $2, 9, 130.18, 130.19)`,
    [offload, item]
  );
}

async function exportedRows(w: FactoryWorld, agent: Agent) {
  const res = await agent.get("/api/containers/export-all?hideCost=false&includeCosts=true").buffer(true).parse(binary);
  expect(res.status).toBe(200);
  expect(res.headers["content-type"]).toMatch(/spreadsheetml/);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(res.body as ExcelJS.Buffer);
  const sheet = defined(workbook.getWorksheet(`${w.tag}C`), "workbook.getWorksheet(`${w.tag}C`)");
  const rows: ExcelJS.CellValue[][] = [];
  sheet.eachRow((row) => {
    const data: ExcelJS.CellValue[] = [];
    row.eachCell((cell) => data.push(cell.value));
    rows.push(data);
  });
  return rows;
}

/** A second user of the world's company with the given role and ERP export fields. */
async function userWith(w: FactoryWorld, role: string, fields: string[]) {
  const agent = await w.agentFor(role);
  await w.q(
    `UPDATE users SET hidden_erp_cost_fields = $1
      WHERE id = (SELECT user_id FROM user_company_roles WHERE company_id = $2 AND role = $3 ORDER BY id DESC LIMIT 1)`,
    [fields, w.companyId, role]
  );
  return agent;
}

describe("full Containers workbook route", () => {
  it.each(["hide_export_cost_price", "container_costs"])(
    "omits all costs for %s regardless of query options",
    (field) =>
      withFactoryWorld(async (w) => {
        await seed(w);
        const rows = await exportedRows(w, await userWith(w, "Manager", [field]));
        expect(rows).toEqual(
          expect.arrayContaining([
            ["Container Number", `${w.tag}C`],
            ["Import Date", "2026-11-12"],
            ["Total Kg", "19.00"],
            [`PURCHASE ORDER: ${w.tag}PO`],
            ["Stock Code", "Item Name", "Quantity"],
            [`${w.tag}-B1`, "Offloaded stock", "5.000"],
            ["Location", "Yard"],
            ["Total Bales", "9.000"],
            [`${w.tag}-B1`, "Offloaded stock", "9.000"],
          ])
        );
        expect(rows.flat().join(" ")).not.toMatch(
          /Total (Items|Charges)|Items Total|Grand Total|Rate|Freight|Surcharge|Fumigation|Charges|Discount|Duties|Transport Fees|Additional Cost|Total Value|\b1[123][0-9]\.\d{2}\b/
        );
      })
  );

  it.each([
    ["Manager", []],
    ["Admin", ["hide_export_cost_price", "container_costs"]],
  ])("retains original financial detail for permitted %s", (role, fields) =>
    withFactoryWorld(async (w) => {
      await seed(w);
      const rows = await exportedRows(w, await userWith(w, role as string, fields as string[]));
      expect(rows).toEqual(
        expect.arrayContaining([
          ["Grand Total", "120.45"],
          ["Rate/Kg", "121.56"],
          ["Freight", "123.78"],
          ["Additional Cost/Bale", "130.16"],
          [`${w.tag}-B1`, "Offloaded stock", "5.000", "129.15", "129.16"],
          [`${w.tag}-B1`, "Offloaded stock", "9.000", "130.18", "130.19"],
        ])
      );
    })
  );
});
