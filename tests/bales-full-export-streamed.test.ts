/**
 * GET /api/factory/bales/export-full.xlsx streams the day's bales from
 * id-keyset batches instead of loading every bale and buffering a finished
 * workbook (system audit BP-18). Against the real database in one rolled-back
 * transaction: the workbook still lists every bale of the date in id order
 * with its location label and cost columns, the header keeps the Factory
 * look, and the bales are read with a LIMIT per batch. The stock register
 * (every live bale) streams the same way from (created_at, id) batches.
 */
import ExcelJS from "exceljs";
import type request from "supertest";
import { describe, expect, it } from "vitest";

import { resolveUniversalExcelAppearance } from "../shared/universal-excel/design";
import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { defined } from "@shared/defined";

function binary(test: request.Test): request.Test {
  return test.buffer(true).parse((res, done) => {
    const chunks: Buffer[] = [];
    res.on("data", (chunk: Buffer) => chunks.push(chunk));
    res.on("end", () => done(null, Buffer.concat(chunks)));
  });
}

describe("GET /api/factory/bales/export-full.xlsx", () => {
  it("streams every bale of the date in keyset batches with the same columns", () =>
    withFactoryWorld(async (w) => {
      const total = 1005;
      await w.q(
        `INSERT INTO factory_bales (company_id, bale_code, reference_number, status, weight_kg, cost_per_kg, total_cost,
                                    erp_location_id, finalized_at)
         SELECT $1, $2 || '-' || lpad(n::text, 4, '0'), $2 || 'R' || lpad(n::text, 4, '0'), 'IN_STOCK', 10 + n, 2, 2 * (10 + n),
                CASE WHEN n % 2 = 0 THEN $3::int END, timestamp '2026-05-04 08:00' + n * interval '1 second'
           FROM generate_series(1, $4::int) n`,
        [w.companyId, w.tag, w.locationId, total]
      );
      // A bale finalized on another day stays out.
      await w.q(
        `INSERT INTO factory_bales (company_id, bale_code, reference_number, status, finalized_at)
         VALUES ($1, $2 || '-other', $2 || 'R-other', 'IN_STOCK', '2026-05-05 09:00')`,
        [w.companyId, w.tag]
      );
      const [yard] = await w.q<{ code: string }>(`SELECT code FROM locations WHERE id = $1`, [w.locationId]);

      let res: request.Response | undefined;
      const issued = await recordWorldQueries(w.client, async () => {
        res = await binary(w.agent.get("/api/factory/bales/export-full.xlsx").query({ date: "2026-05-04" })).expect(
          200
        );
      });
      expect(defined(res, "res").headers["content-disposition"]).toBe(
        "attachment; filename=\"bales_export_2026-05-04.xlsx\"; filename*=UTF-8''bales_export_2026-05-04.xlsx"
      );

      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(defined(res, "res").body as ArrayBuffer);
      const sheet = defined(workbook.getWorksheet("Bales"), "Bales worksheet");
      const header = (sheet.getRow(1).values as unknown[]).slice(1);
      expect(header).toEqual([
        "Reference Number",
        "Article Code",
        "Product Name",
        "Category",
        "Weight (kg)",
        "Cost Per Kg",
        "Total Cost",
        "Location Code",
        "Location ID",
        "Status",
        "Mix Batch ID",
        "Bale Code",
        "Grade",
        "Finalized At",
      ]);
      const headerFill = sheet.getRow(1).getCell(1).fill as ExcelJS.FillPattern;
      expect(headerFill.fgColor?.argb).toBe(resolveUniversalExcelAppearance().palette.primary);

      const refs: string[] = [];
      sheet.eachRow((row, n) => {
        if (n > 1) refs.push(String(row.getCell(1).value));
      });
      expect(refs).toHaveLength(total);
      expect(refs[0]).toBe(`${w.tag}R0001`);
      expect(refs[total - 1]).toBe(`${w.tag}R1005`);
      expect(refs).toEqual([...refs].sort());

      const second = sheet.getRow(3);
      expect([second.getCell(5).value, second.getCell(6).value, second.getCell(7).value]).toEqual([12, 2, 24]);
      expect([second.getCell(8).value, second.getCell(9).value]).toEqual([`${yard.code} - Yard`, w.locationId]);
      // A bale without a location leaves both cells blank.
      const first = sheet.getRow(2);
      expect([first.getCell(8).value ?? "", first.getCell(9).value ?? ""]).toEqual(["", ""]);
      expect(second.getCell(14).value).toBe(new Date("2026-05-04T08:00:02").toISOString());

      const baleReads = issued.filter((sql) => /^select .* from "factory_bales"/i.test(sql));
      expect(baleReads.filter((sql) => / limit \$\d+$/i.test(sql)).length).toBe(baleReads.length);
      expect(baleReads.length).toBeGreaterThanOrEqual(3);
      expect(issued.filter((sql) => /from "locations"/i.test(sql))).toHaveLength(1);
    }));

  it("still answers 404 before any workbook bytes when the date has no bales", () =>
    withFactoryWorld(async (w) => {
      const res = await w.agent.get("/api/factory/bales/export-full.xlsx").query({ date: "1999-01-01" }).expect(404);
      expect(res.body.message).toBe("No bales found for date 1999-01-01");
    }));
});

describe("GET /api/factory/bales/stock-register.xlsx", () => {
  it("streams every live bale in created order and still sums the status summary", () =>
    withFactoryWorld(async (w) => {
      // Ten bales share each microsecond timestamp, so batch edges fall inside ties.
      const total = 1012;
      await w.q(
        `INSERT INTO factory_bales (company_id, bale_code, reference_number, status, weight_kg, created_at)
         SELECT $1, $2 || '-' || lpad(n::text, 4, '0'), $2 || 'R' || lpad(n::text, 4, '0'),
                CASE WHEN n % 3 = 0 THEN 'SOLD' ELSE 'IN_STOCK' END, 1.5,
                timestamp '2026-02-01 10:00:00.000001' + (n / 10) * interval '1 microsecond'
           FROM generate_series(1, $3::int) n`,
        [w.companyId, w.tag, total]
      );
      await w.q(
        `INSERT INTO factory_bales (company_id, bale_code, reference_number, status, weight_kg)
         VALUES ($1, $2 || '-gone', $2 || 'R-gone', 'DELETED', 9)`,
        [w.companyId, w.tag]
      );

      let res: request.Response | undefined;
      const issued = await recordWorldQueries(w.client, async () => {
        res = await binary(w.agent.get("/api/factory/bales/stock-register.xlsx")).expect(200);
      });
      expect(defined(res, "res").headers["content-disposition"]).toBe(
        "attachment; filename=\"stock_register_all.xlsx\"; filename*=UTF-8''stock_register_all.xlsx"
      );

      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(defined(res, "res").body as ArrayBuffer);
      const sheet = defined(workbook.getWorksheet("Stock Register"), "Stock Register worksheet");
      const refs: string[] = [];
      sheet.eachRow((row, n) => {
        if (n > 1) refs.push(String(row.getCell(1).value));
      });
      expect(refs).toEqual(Array.from({ length: total }, (_, i) => `${w.tag}R${String(i + 1).padStart(4, "0")}`));

      const sold = sheet.getRow(4);
      expect([sold.getCell(7).value, sold.getCell(8).value]).toEqual([1.5, "SOLD"]);
      expect((sold.getCell(1).fill as ExcelJS.FillPattern).fgColor?.argb).toBe("FFDBEAFE");
      expect(sold.getCell(7).numFmt).toBe("#,##0.000");
      expect((sheet.getRow(1).getCell(1).fill as ExcelJS.FillPattern).fgColor?.argb).toBe(
        resolveUniversalExcelAppearance().palette.primary
      );

      const summary = defined(workbook.getWorksheet("Summary"), "Summary worksheet");
      const summaryRows: unknown[][] = [];
      summary.eachRow((row, n) => {
        if (n > 1) summaryRows.push((row.values as unknown[]).slice(1));
      });
      expect(summaryRows).toEqual([
        ["IN_STOCK", 675, 1012.5],
        ["SOLD", 337, 505.5],
        ["TOTAL", total, 1518],
      ]);

      const baleReads = issued.filter((sql) => /^select .* from "factory_bales"/i.test(sql));
      expect(baleReads.length).toBeGreaterThanOrEqual(2);
      expect(baleReads.every((sql) => / limit \$\d+$/i.test(sql))).toBe(true);
    }));
});

describe("GET /api/factory/bales/export-names.xlsx", () => {
  it("streams only this company's bales in id order with the protected ID column", () =>
    withFactoryWorld(async (w) => {
      const total = 1003;
      await w.q(
        `INSERT INTO factory_bales (company_id, bale_code, reference_number, status, category, product_name)
         SELECT $1, $2 || '-' || lpad(n::text, 4, '0'), $2 || 'R' || lpad(n::text, 4, '0'), 'IN_STOCK',
                CASE WHEN n % 2 = 0 THEN 'Shirts' END, 'Name ' || n
           FROM generate_series(1, $3::int) n`,
        [w.companyId, w.tag, total]
      );
      const otherCompanyId = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency)
         VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
        [`${w.tag}-other`]
      );
      await w.q(
        `INSERT INTO factory_bales (company_id, bale_code, reference_number, status)
         VALUES ($1, $2 || '-foreign', $2 || 'R-foreign', 'IN_STOCK')`,
        [otherCompanyId, w.tag]
      );

      let res: request.Response | undefined;
      const issued = await recordWorldQueries(w.client, async () => {
        res = await binary(w.agent.get("/api/factory/bales/export-names.xlsx")).expect(200);
      });
      expect(defined(res, "res").headers["content-disposition"]).toBe(
        `attachment; filename="bale_names_${w.companyId}.xlsx"; filename*=UTF-8''bale_names_${w.companyId}.xlsx`
      );

      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(defined(res, "res").body as ArrayBuffer);
      const sheet = defined(workbook.getWorksheet("Bales"), "Bales worksheet");
      expect((sheet.getRow(1).values as unknown[]).slice(1)).toEqual([
        "ID (do not edit)",
        "Bale Code",
        "Reference Number",
        "Category",
        "Grade",
        "Product Name",
      ]);
      const codes: string[] = [];
      const ids: number[] = [];
      sheet.eachRow((row, n) => {
        if (n === 1) return;
        ids.push(Number(row.getCell(1).value));
        codes.push(String(row.getCell(2).value));
      });
      expect(codes).toEqual(Array.from({ length: total }, (_, i) => `${w.tag}-${String(i + 1).padStart(4, "0")}`));
      expect(ids).toEqual([...ids].sort((a, b) => a - b));
      const second = sheet.getRow(3);
      expect([second.getCell(4).value, second.getCell(6).value]).toEqual(["Shirts", "Name 2"]);
      expect((second.getCell(1).fill as ExcelJS.FillPattern).fgColor?.argb).toBe("FFF3F4F6");
      // ExcelJS keeps the protection settings on the worksheet but does not type them.
      expect(Reflect.get(sheet, "sheetProtection")).toMatchObject({ sheet: true });

      const baleReads = issued.filter((sql) => /^select .* from "factory_bales"/i.test(sql));
      expect(baleReads.length).toBe(2);
      expect(baleReads.every((sql) => / limit \$\d+$/i.test(sql))).toBe(true);
    }));
});
