/**
 * Audit 3.8: ERP net position reads its ledger-account balances from the
 * balance engine and its account rules from the one net-position rule set
 * (server/services/accounting/netPositionRules.ts).
 *
 * The figures below were captured from the pre-change report code (own SQL
 * per report, four copies of the account rules) on this seed, and pinned in
 * tests/snapshots/net-position-rules-parity.json. The switch must not move a
 * single number. Regenerate only after a deliberate behaviour change:
 *   UPDATE_NET_POSITION_PARITY=1 node node_modules/vitest/vitest.mjs run tests/net-position-rules-parity.test.ts
 */
import fs from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { calculateNetPositionAsOf } from "../server/helpers/calculateNetPositionAsOf";
import { computeNetPositionFigures } from "../server/routes/stats/computeNetPositionFigures";
import { registerStatsNetProfitRoutes } from "../server/routes/stats/statsNetProfitRoutes";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import { deleteAuditLogRowsForTests } from "./helpers/auditLogCleanup";
import { withFixtureTransaction } from "./helpers/voucherFixtureTransaction";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";
import type { Request, Response } from "express";

const PREFIX = "np38par";
const PIN_PATH = path.join(process.cwd(), "tests/snapshots/net-position-rules-parity.json");
const shouldUpdate = process.env.UPDATE_NET_POSITION_PARITY === "1";

type Line = { ledger?: number; supplier?: number; customer?: number; debit: string; credit: string };
let sequence = 0;
const companies: Record<string, number> = {};

async function insertId(query: string, params: unknown[]): Promise<number> {
  return (await pool.query<{ id: number }>(query, params)).rows[0].id;
}

async function ledger(companyId: number, code: string, type: string, extra: Record<string, string> = {}) {
  return insertId(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, sub_type, opening_balance, opening_balance_side)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      companyId,
      `${PREFIX}-${code}`,
      extra.name ?? `${PREFIX} ${code}`,
      type,
      extra.subType ?? null,
      extra.opening ?? "0",
      extra.side ?? "Dr",
    ]
  );
}

async function voucher(companyId: number, lines: Line[], date: string, opts: { effective?: string } = {}) {
  sequence += 1;
  return withFixtureTransaction(async (client) => {
    const created = await client.query<{ id: number }>(
      `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, effective_date, total_amount, currency)
       VALUES ($1, $2, 'Journal', $3, $4, 0, 'USD') RETURNING id`,
      [companyId, `${PREFIX}-${sequence}`, date, opts.effective ?? null]
    );
    for (const line of lines) {
      await client.query(
        `INSERT INTO voucher_entries (voucher_id, ledger_account_id, supplier_id, customer_id, debit_amount, credit_amount)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [created.rows[0].id, line.ledger ?? null, line.supplier ?? null, line.customer ?? null, line.debit, line.credit]
      );
    }
    return created.rows[0].id;
  });
}

async function cleanup() {
  const rows = await pool.query<{ id: number }>("SELECT id FROM companies WHERE name LIKE $1", [`${PREFIX}%`]);
  for (const { id } of rows.rows) {
    await withFixtureTransaction(async (client) => {
      await client.query("DELETE FROM vouchers WHERE company_id = $1", [id]);
    });
    await deleteAuditLogRowsForTests(pool, "company_id = $1", [id]).catch(() => undefined);
    await pool.query("DELETE FROM customers WHERE company_id = $1", [id]);
    await pool.query("DELETE FROM suppliers WHERE company_id = $1", [id]);
    await pool.query("DELETE FROM ledger_accounts WHERE company_id = $1", [id]);
    await pool.query("DELETE FROM company_settings WHERE company_id = $1", [id]).catch(() => undefined);
    await pool.query("DELETE FROM companies WHERE id = $1", [id]);
  }
}

/** Seed one company of the type with every account shape the rules treat differently. */
async function seedCompany(type: string, suffix: string) {
  const companyId = await insertId(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1, $2, $3, 'USD') RETURNING id`,
    [`${PREFIX.toUpperCase()}${suffix}`, `${PREFIX} ${type}`, type]
  );
  const cash = await ledger(companyId, `${suffix}CASH`, "Cash", { opening: "1000.10" });
  const loan = await ledger(companyId, `${suffix}LOAN`, "Loan", { opening: "300", side: "Cr" });
  const asset = await ledger(companyId, `${suffix}PREPAID`, "Asset");
  const insurance = await ledger(companyId, `${suffix}INS`, "Liability", { name: "Insurance payable" });
  const spStock = await ledger(companyId, `${suffix}SPSTK`, "Asset", { subType: "sp_stock" });
  const spPayable = await ledger(companyId, `${suffix}SPPAY`, "Liability", { subType: "sp_payable" });
  const spHadi = await ledger(companyId, `${suffix}SPHADI`, "Liability", { subType: "sp_hadi_intercompany" });
  await ledger(companyId, `${suffix}EQ`, "Equity", { opening: "700.10", side: "Cr" });
  const sales = await ledger(companyId, `${suffix}SALES`, "Income");
  const supplierType = await ledger(companyId, `${suffix}SUPP`, "Supplier");
  const custLedger = await ledger(companyId, `${suffix}CUSTL`, "Asset");
  const customer = await insertId(
    `INSERT INTO customers (company_id, code, legal_name, ledger_account_id, opening_balance, opening_balance_side)
     VALUES ($1, $2, $3, $4, 25, 'Dr') RETURNING id`,
    [companyId, `${PREFIX}${suffix}C`, `${PREFIX} customer ${suffix}`, custLedger]
  );
  const supplier = await insertId(
    `INSERT INTO suppliers (company_id, code, legal_name, email, opening_balance, opening_balance_side)
     VALUES ($1, $2, $3, $4, 40, 'Cr') RETURNING id`,
    [companyId, `${PREFIX}${suffix}S`, `${PREFIX} supplier ${suffix}`, `${PREFIX}${suffix}@example.test`]
  );
  await voucher(
    companyId,
    [
      { ledger: cash, debit: "500.55", credit: "0" },
      { ledger: sales, debit: "0", credit: "500.55" },
    ],
    "2026-03-01"
  );
  await voucher(
    companyId,
    [
      { ledger: asset, debit: "80", credit: "0" },
      { ledger: insurance, debit: "0", credit: "35" },
      { ledger: spPayable, debit: "0", credit: "45" },
    ],
    "2026-03-02"
  );
  await voucher(
    companyId,
    [
      { ledger: spStock, debit: "60", credit: "0" },
      { ledger: spHadi, debit: "0", credit: "22" },
      { ledger: supplierType, debit: "0", credit: "38" },
    ],
    "2026-03-03"
  );
  await voucher(
    companyId,
    [
      { ledger: custLedger, customer, debit: "90", credit: "0" },
      { ledger: sales, debit: "0", credit: "90" },
    ],
    "2026-03-04"
  );
  await voucher(
    companyId,
    [
      { supplier, debit: "15", credit: "0" },
      { ledger: cash, debit: "0", credit: "15" },
    ],
    "2026-03-05"
  );
  // Booked in April by its effective date: outside the March snapshot.
  await voucher(
    companyId,
    [
      { ledger: loan, debit: "0", credit: "120" },
      { ledger: cash, debit: "120", credit: "0" },
    ],
    "2026-03-06",
    { effective: "2026-04-10" }
  );
  // Optional and deleted vouchers never count.
  const optional = await voucher(
    companyId,
    [
      { ledger: cash, debit: "999", credit: "0" },
      { ledger: sales, debit: "0", credit: "999" },
    ],
    "2026-03-07"
  );
  const removed = await voucher(
    companyId,
    [
      { ledger: cash, debit: "777", credit: "0" },
      { ledger: sales, debit: "0", credit: "777" },
    ],
    "2026-03-08"
  );
  await withFixtureTransaction(async (client) => {
    await client.query("UPDATE vouchers SET optional = true WHERE id = $1", [optional]);
    await client.query("UPDATE vouchers SET deleted_at = now() WHERE id = $1", [removed]);
  });
  return companyId;
}

/** The part of Express's response the net position routes write to. */
interface JsonResponse {
  status(code: number): JsonResponse;
  json(body: unknown): JsonResponse;
  set(field: string, value?: string | string[]): JsonResponse;
  setHeader(name: string, value: number | string | readonly string[]): JsonResponse;
}

function fakeRes() {
  const out: { status: number; body: unknown } = { status: 200, body: undefined };
  const res: JsonResponse = {
    status(code: number) {
      out.status = code;
      return res;
    },
    json(value: unknown) {
      out.body = value;
      return res;
    },
    set: () => res,
    setHeader: () => res,
  };
  return { res: res as Response, out };
}

/** Drop ids and generated values that differ per seed. */
function normalize(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (key, v) => {
      if (["companyId", "id", "accountId", "partyId", "generatedAt", "ledgerAccountId", "periodMovement"].includes(key))
        return undefined;
      if (typeof v === "string") return v.replace(new RegExp(`${PREFIX.toUpperCase()}[A-Z]+`, "g"), "<code>");
      return v;
    })
  );
}

async function excelFigures(companyId: number, toDate: string | null) {
  const { res } = fakeRes();
  const req: RequestDouble = { session: { currentCompanyId: companyId }, query: toDate ? { toDate } : {} };
  const figures = await computeNetPositionFigures(req as Request, res);
  if (figures.done) throw new Error("excel figures stopped early");
  const { parties: _parties, companyId: _id, ...rest } = figures;
  return rest;
}

/** The route's own handler (the last one registered); auth middleware is not under test here. */
function liveHandler() {
  return routeHandler(appWithRoutes(registerStatsNetProfitRoutes), "GET /api/stats/net-profit");
}

async function liveFigures(companyId: number, toDate: string | null) {
  const { res, out } = fakeRes();
  const req: RequestDouble = {
    session: { currentCompanyId: companyId },
    query: toDate ? { toDate } : {},
    headers: {},
    params: {},
    body: {},
  };
  await liveHandler()(req as Request, res, () => undefined);
  const body = out.body as Record<string, unknown> | undefined;
  if (!body) throw new Error("live net profit gave no body");
  const { forUs, onUs, equity, netPosition, netWorth, totalIncome, totalExpenses } = body;
  return { forUs, onUs, equity, netPosition, netWorth, totalIncome, totalExpenses };
}

beforeAll(async () => {
  await cleanup();
  companies.erp = await seedCompany("erp", "E");
  companies.properties = await seedCompany("properties", "P");
  companies.sp = await seedCompany("supplier_partner", "S");
}, 60_000);

afterAll(async () => {
  await cleanup();
});

describe("ERP net position before/after the engine and rule-set switch", () => {
  it("produces the pinned historical, Excel and live figures for erp, properties and supplier-partner companies", async () => {
    const actual: Record<string, unknown> = {};
    for (const [label, companyId] of Object.entries(companies)) {
      await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId), async () => {
        if (label === "erp") {
          // Include insurance in every ERP profile, not only live.
          // Verify independently pinned financial amounts and all report paths.
          for (const [date, assets, liabilities] of [
            ["2026-03-31", 1680.65, 465],
            ["2026-04-30", 1800.65, 585],
            [null, 1800.65, 585],
          ] as const) {
            const live = await liveFigures(companyId, date);
            const excel = await excelFigures(companyId, date);
            expect(live.forUs).toMatchObject({ total: assets });
            expect(live.onUs).toMatchObject({ total: liabilities });
            expect(live.netPosition).toBe(1215.65);
            expect(excel).toMatchObject({ forUsTotal: assets, onUsTotal: liabilities, equityContribution: 0 });
            const sides = live as { forUs: { accounts: unknown[] }; onUs: { accounts: unknown[] } };
            expect(normalize(excel.forUsAccounts)).toEqual(normalize(sides.forUs.accounts));
            expect(normalize(excel.onUsAccounts)).toEqual(normalize(sides.onUs.accounts));
            if (date) {
              const historical = await calculateNetPositionAsOf(companyId, date);
              expect(historical).toMatchObject({ forUsTotal: assets, onUsTotal: liabilities, netPosition: 1215.65 });
              expect(historical.onUsLines).toEqual(
                expect.arrayContaining([expect.objectContaining({ label: "Insurance payable", value: 35 })])
              );
            }
          }
          return;
        }
        actual[`${label}:historical:2026-03-31`] = await calculateNetPositionAsOf(companyId, "2026-03-31");
        actual[`${label}:historical:2026-04-30`] = await calculateNetPositionAsOf(companyId, "2026-04-30");
        actual[`${label}:excel:2026-03-31`] = await excelFigures(companyId, "2026-03-31");
        actual[`${label}:excel:all`] = await excelFigures(companyId, null);
        actual[`${label}:live:2026-04-30`] = await liveFigures(companyId, "2026-04-30");
      });
    }
    const normalized = normalize(actual);
    const pinned = JSON.parse(fs.readFileSync(PIN_PATH, "utf8")) as Record<string, unknown>;
    if (shouldUpdate) {
      fs.writeFileSync(
        PIN_PATH,
        `${JSON.stringify({ ...pinned, ...(normalized as Record<string, unknown>) }, null, 2)}\n`
      );
    }
    const nonErp = Object.fromEntries(
      Object.entries(JSON.parse(fs.readFileSync(PIN_PATH, "utf8")) as Record<string, unknown>).filter(
        ([key]) => !key.startsWith("erp:")
      )
    );
    expect(normalized).toEqual(nonErp);
  }, 60_000);
});
