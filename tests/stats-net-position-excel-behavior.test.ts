/**
 * GET /api/stats/net-position-excel for an ERP company, against PostgreSQL in
 * one rolled-back transaction per test (real auth, real HTTP, real modules):
 * ledger accounts, stock in hand, balance-engine parties and OTW containers are
 * consolidated into the linked Overview / Detailed workbook, the export is
 * audited, an as-of date leaves later activity out, ledger sums are exact and a
 * request without a company is rejected.
 */
import ExcelJS from "exceljs";
import type express from "express";
import { describe, expect, it } from "vitest";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";

import { registerStatsNetPositionRoutes } from "../server/routes/stats/statsNetPositionRoutes";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { defined } from "@shared/defined";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function erpWorld(w: FactoryWorld) {
  await w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
  const account = (name: string, type: string) =>
    w.one(`INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, $3, $4) RETURNING id`, [
      w.companyId,
      `${w.tag}${name}`,
      `${w.tag} ${name}`,
      type,
    ]);
  return { cash: await account("CASH", "Cash"), loan: await account("LOAN", "Loan") };
}

async function post(w: FactoryWorld, date: string, lines: Array<[number, number, number]>) {
  const voucher = await w.one(
    `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount)
     VALUES ($1, 'Journal', $2, $3, 0) RETURNING id`,
    [w.companyId, `${w.tag}V${Math.random().toString(36).slice(2, 8)}`, date]
  );
  for (const [account, debit, credit] of lines) {
    await w.q(
      `INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount)
       VALUES ($1, $2, $3, $4, $5)`,
      [w.companyId, voucher, account, debit, credit]
    );
  }
}

async function container(w: FactoryWorld, importDate: string, grandTotal: number) {
  const supplier = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2::varchar, $2::text, '') RETURNING id`,
    [w.companyId, `${w.tag}CS${Math.random().toString(36).slice(2, 6)}`]
  );
  await w.q(
    `INSERT INTO containers (company_id, container_number, import_date, supplier_id, status, grand_total)
     VALUES ($1, $2, $3, $4, 'OTW', $5)`,
    [w.companyId, `${w.tag}C${Math.random().toString(36).slice(2, 6)}`, importDate, supplier, grandTotal]
  );
}

async function exportWorkbook(w: FactoryWorld, query = "") {
  const res = await w.agent
    .get(`/api/stats/net-position-excel${query}`)
    .buffer(true)
    .parse((stream, done) => {
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("end", () => done(null, Buffer.concat(chunks)));
    });
  expect(res.status).toBe(200);
  expect(res.headers["content-type"]).toBe(XLSX);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(toArrayBuffer(res.body as Buffer));
  return workbook;
}

function column(workbook: ExcelJS.Workbook, sheet: string, index: number) {
  const values: unknown[] = [];
  defined(workbook.getWorksheet(sheet), "workbook.getWorksheet(sheet)").eachRow((row) => {
    values.push(row.getCell(index).value);
  });
  return values;
}

describe("net position Excel behavior", () => {
  it("builds the consolidated net position from accounts, stock, engine parties and OTW stock", () =>
    withFactoryWorld(async (w) => {
      const { cash, loan } = await erpWorld(w);
      await post(w, "2026-01-10", [
        [cash, 120, 0],
        [cash, 0, 20],
        [loan, 0, 50],
      ]);
      const item = await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2::varchar, $2::text, 'PCS') RETURNING id`,
        [w.companyId, `${w.tag}I`]
      );
      await w.q(
        `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
         VALUES ($1, $2, $3, 10, 4, 40)`,
        [w.companyId, w.locationId, item]
      );
      await w.q(
        `INSERT INTO suppliers (company_id, code, legal_name, email, opening_balance, opening_balance_side)
         VALUES ($1, $2, 'Supplier A', '', 30, 'Cr')`,
        [w.companyId, `${w.tag}SA`]
      );
      await container(w, "2026-01-05", 25);
      // The payroll page says we owe 15 that the ledger does not hold: owed as payroll, and memoed.
      await w.q(
        `INSERT INTO employees (company_id, code, first_name, last_name, join_date, current_balance)
         VALUES ($1, $2, 'Pay', 'Roll', '2026-01-01', 15)`,
        [w.companyId, `${w.tag}E`]
      );

      const workbook = await exportWorkbook(w);

      expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Overview", "Detailed"]);
      const overview = defined(workbook.getWorksheet("Overview"), '"Overview" worksheet');
      const detail = defined(workbook.getWorksheet("Detailed"), '"Detailed" worksheet');
      expect(overview.getCell("A3").value).toBe("WHAT WE HAVE");
      expect(overview.getCell("D3").value).toBe("WHAT WE OWE");
      // Have: cash 100 + stock 40 + OTW 25; owe: loan 50 + Supplier A 30. The export is the
      // screen's canonical report (7553fc52): the payroll 15 the ledger does not hold is
      // reported only in the "not yet in the ledger" memo, outside the net position.
      expect(overview.getCell("B4").value).toEqual({ formula: "Detailed!E4", result: 165 });
      expect(overview.getCell("E4").value).toEqual({ formula: "Detailed!M4", result: 80 });
      expect(overview.getCell("B6").value).toEqual({ formula: "ROUND(B4-E4+B5,2)", result: 85 });
      expect(detail.getCell("E4").value).toMatchObject({
        formula: expect.stringContaining("NPAssets[Balance USD]"),
        result: 165,
      });
      expect(detail.getCell("M4").value).toMatchObject({
        formula: expect.stringContaining("NPLiabilities[Balance USD]"),
        result: 80,
      });
      const labels = column(workbook, "Overview", 1);
      expect(labels).toContain("Not yet in the ledger (not included in the net position)");
      expect(labels).toContain("Payroll: the payroll page's current balance differs from the ledger");

      const audit = await w.q(
        `SELECT action, table_name FROM audit_log WHERE company_id = $1 AND record_identifier LIKE 'Net Position Excel%'`,
        [w.companyId]
      );
      expect(audit).toEqual([{ action: "export", table_name: "reports" }]);
    }));

  it("leaves activity after an as-of export date out", () =>
    withFactoryWorld(async (w) => {
      const { cash } = await erpWorld(w);
      await post(w, "2026-07-01", [[cash, 30, 0]]);
      await post(w, "2026-08-05", [[cash, 500, 0]]);
      await container(w, "2026-07-02", 10);
      await container(w, "2026-08-02", 700);

      const asOf = await exportWorkbook(w, "?toDate=2026-07-31");
      expect(defined(asOf.getWorksheet("Detailed"), '"Detailed" worksheet').getCell("E4").value).toMatchObject({
        result: 40,
      });
      const live = await exportWorkbook(w);
      expect(defined(live.getWorksheet("Detailed"), '"Detailed" worksheet').getCell("E4").value).toMatchObject({
        result: 1240,
      });
    }));

  it("sums account balances exactly before classifying", () =>
    withFactoryWorld(async (w) => {
      const { cash } = await erpWorld(w);
      await post(w, "2026-01-10", [
        [cash, 0.1, 0],
        [cash, 0.2, 0],
      ]);
      const workbook = await exportWorkbook(w);
      expect(column(workbook, "Detailed", 5)).toContain(0.3);
    }));

  it("rejects exports when no company is selected", async () => {
    const handlers: Array<(req: unknown, res: unknown) => unknown> = [];
    const app = {
      get: (path: string, ...chain: Array<(req: unknown, res: unknown) => unknown>) => {
        if (path === "/api/stats/net-position-excel") handlers.push(defined(chain.at(-1), "chain.at(-1)"));
      },
    } as express.Express;
    registerStatsNetPositionRoutes(app);
    const res = {
      statusCode: 200,
      body: undefined as unknown,
      headersSent: false,
      status(code: number) {
        res.statusCode = code;
        return res;
      },
      json(body: unknown) {
        res.body = body;
        return res;
      },
    };
    await handlers[0]({ session: {}, query: {} }, res);
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "No company selected" });
  });
});
