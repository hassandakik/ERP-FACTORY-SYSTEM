/**
 * All Daybook (`/transaction-journal`) server-side header rules against a real,
 * migrated PostgreSQL: rules and facets run before COUNT/LIMIT, the per-company
 * summary keeps the toolbar scope, and amounts are never a rule field.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { getGlobalDaybookFeed } from "../server/routes/global/globalDaybookFeed";
import { globalJournalColumnContract } from "@shared/globalJournalColumnHeaders";

const hasDatabase = Boolean(process.env.DATABASE_URL);
const tag = `GJH${Date.now().toString(36).toUpperCase()}`;
let companyA = 0;
let companyB = 0;

async function company(name: string): Promise<number> {
  const { rows } = await pool.query(`INSERT INTO companies (code, name) VALUES ($1, $2) RETURNING id`, [
    `${tag}-${name}`,
    `${tag} ${name}`,
  ]);
  return rows[0].id;
}

async function voucher(companyId: number, number: string, type: string, date: string, currency: string) {
  await pool.query(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, currency, description)
     VALUES ($1, $2, $3, $4::date, 100, $5, $6)`,
    [companyId, `${tag}-${number}`, type, date, currency, `${type} ${number}`]
  );
}

const feed = (extra: Partial<Parameters<typeof getGlobalDaybookFeed>[0]> = {}) =>
  getGlobalDaybookFeed({ targetCompanyIds: [companyA, companyB], optional: "all", page: 1, limit: 50, ...extra });
/** A journal page (no facet), typed as one. */
const journal = (extra: Omit<Partial<Parameters<typeof getGlobalDaybookFeed>[0]>, "facet"> = {}) =>
  getGlobalDaybookFeed({ targetCompanyIds: [companyA, companyB], optional: "all", page: 1, limit: 50, ...extra });

describe.skipIf(!hasDatabase)("All Daybook header rules on PostgreSQL", () => {
  beforeAll(async () => {
    companyA = await company("Alpha");
    companyB = await company("Beta");
    await voucher(companyA, "P1", "Payment", "2026-03-01", "USD");
    await voucher(companyA, "P2", "Payment", "2026-03-05", "CFA");
    await voucher(companyA, "S1", "Sales", "2026-03-03", "USD");
    await voucher(companyB, "P3", "Payment", "2026-03-04", "USD");
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM vouchers WHERE company_id = ANY($1::int[])`, [[companyA, companyB]]);
    await pool.query(`DELETE FROM companies WHERE id = ANY($1::int[])`, [[companyA, companyB]]);
  });

  it("filters before the count and page, and keeps the summary on the toolbar scope", async () => {
    const all = await journal();
    expect(all.total).toBe(4);
    const result = await feed({
      headers: {
        filters: { type: { mode: "include", values: ["Payment"] }, currency: { mode: "include", values: ["USD"] } },
      },
    });
    if (!("total" in result)) throw new Error("expected rows");
    expect(result.total).toBe(2);
    expect(result.vouchers.map((row: { voucherNumber: string }) => row.voucherNumber).sort()).toEqual([
      `${tag}-P1`,
      `${tag}-P3`,
    ]);
    // Posted summary counts are not narrowed by header rules.
    const counts = result.summary.reduce((sum: number, row: { voucherCount: number }) => sum + row.voucherCount, 0);
    expect(counts).toBe(4);
  });

  it("supports date and text conditions, and pages the filtered set", async () => {
    const headers = {
      filters: {},
      conditions: {
        date: { operator: "between" as const, value: "2026-03-02", end: "2026-03-05" },
        voucherNumber: { operator: "contains" as const, value: "-p" },
      },
    };
    const first = await feed({ headers, limit: 1 });
    const second = await feed({ headers, limit: 1, page: 2 });
    if (!("total" in first) || !("total" in second)) throw new Error("expected rows");
    expect(first.total).toBe(2);
    expect(first.totalPages).toBe(2);
    const seen = [...first.vouchers, ...second.vouchers].map((row: { voucherNumber: string }) => row.voucherNumber);
    expect(seen.sort()).toEqual([`${tag}-P2`, `${tag}-P3`]);
  });

  it("lists facet values over the other rules, ignoring the field's own rule", async () => {
    const facet = await feed({
      headers: {
        filters: {
          type: { mode: "include", values: ["Sales"] },
          company: { mode: "include", values: [`${tag} Alpha`] },
        },
      },
      facet: { field: "type", search: "", offset: 0 },
    });
    expect(facet).toEqual({ values: ["Payment", "Sales"], nextOffset: null });
    const currencies = await feed({ facet: { field: "currency", search: "cf", offset: 0 } });
    expect(currencies).toEqual({ values: ["CFA"], nextOffset: null });
  });

  it("orders by a header sort before the journal grouping", async () => {
    const result = await feed({ headers: { filters: {}, sort: { field: "date", direction: "asc" } } });
    if (!("total" in result)) throw new Error("expected rows");
    expect(result.vouchers.map((row: { voucherNumber: string }) => row.voucherNumber)).toEqual([
      `${tag}-P1`,
      `${tag}-S1`,
      `${tag}-P3`,
      `${tag}-P2`,
    ]);
  });
});

describe("All Daybook header contract", () => {
  it("offers no amount field and rejects unknown fields", () => {
    expect(globalJournalColumnContract.isField("amount")).toBe(false);
    expect(globalJournalColumnContract.isField("totalAmount")).toBe(false);
    expect(
      globalJournalColumnContract.parse(JSON.stringify({ filters: { amount: { mode: "include", values: ["1"] } } }))
    ).toBeNull();
    expect(
      globalJournalColumnContract.parse(JSON.stringify({ filters: { currency: { mode: "include", values: ["USD"] } } }))
    ).toEqual({
      filters: { currency: { mode: "include", values: ["USD"] } },
    });
  });
});
