/**
 * Phase 25: every Report Builder source query runs against the real migrated
 * PostgreSQL schema, so a wrong table or column name fails here instead of in
 * production. Fixtures live inside one rolled-back transaction.
 *
 * Financial checks use synthetic balanced vouchers only:
 *   opening + period debits - period credits = closing
 * and the posted statement reconciles to the canonical balance.
 */
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { db } from "../server/db";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import {
  executeReportSource,
  listReportSourceDescriptors,
} from "../server/services/reportBuilder/source-engine/sourceEngine";
import { readPickerAccounts, verifyPickerMembers } from "../server/services/reportBuilder/shared/accountPickerCatalog";
import {
  REPORT_ACCOUNT_KINDS,
  REPORT_SOURCE_IDS,
  ReportSourceError,
  reportSourceRequestSchema,
  type ReportAccountKind,
} from "../shared/reportBuilder/dataSources";
import { defined } from "@shared/defined";

function assertIsolatedTestDatabase(): void {
  const url = process.env.DATABASE_URL;
  if (process.env.NODE_ENV !== "test" || !url) throw new Error("Isolated test DB required");
  const parsed = new URL(url);
  if (!["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)) {
    throw new Error("Report Builder database tests may only run against a localhost test database");
  }
}

interface World {
  client: PoolClient;
  companyId: number;
  otherCompanyId: number;
  accounts: Record<ReportAccountKind, number>;
  cash: number;
  revenue: number;
  linkedLedger: number;
}

let seq = 0;
async function one(client: PoolClient, text: string, params: unknown[]): Promise<number> {
  const result = await client.query<{ id: number }>(text, params);
  return Number(result.rows[0].id);
}

async function company(client: PoolClient, tag: string): Promise<number> {
  return one(
    client,
    "INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id",
    [tag]
  );
}

async function voucher(
  client: PoolClient,
  companyId: number,
  date: string,
  lines: { ledger: number; debit: string; credit: string }[]
): Promise<number> {
  const total = lines.reduce((sum, line) => sum.plus(line.debit), new Decimal(0)).toString();
  const id = await one(
    client,
    "INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount) VALUES ($1, 'Journal', $2, $3, $4) RETURNING id",
    [companyId, `RBJ-${companyId}-${++seq}`, date, total]
  );
  for (const line of lines) {
    await client.query(
      "INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount, narration) VALUES ($1, $2, $3, $4, $5, 'synthetic')",
      [companyId, id, line.ledger, line.debit, line.credit]
    );
  }
  return id;
}

async function withSourceWorld<T>(work: (world: World) => Promise<T>): Promise<T> {
  assertIsolatedTestDatabase();
  return withRolledBackPool(async (client) => {
    const tag = `RBS${process.pid}${Date.now().toString(36)}${++seq}`.toUpperCase().slice(0, 18);
    const companyId = await company(client, tag);
    const otherCompanyId = await company(client, `${tag}X`);
    const ledger = (code: string, name: string, type: string) =>
      one(
        client,
        "INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, $3, $4) RETURNING id",
        [companyId, `${tag}${code}`, name, type]
      );
    const cash = await ledger("C", "Synthetic cash", "Asset");
    const revenue = await ledger("R", "Synthetic revenue", "Revenue");
    const linkedLedger = await ledger("L", "Synthetic customer control", "Asset");
    const accounts: Record<ReportAccountKind, number> = {
      ledger: cash,
      bank: await one(
        client,
        "INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number) VALUES ($1, $2, 'Synthetic bank', 'Bank', '0001') RETURNING id",
        [companyId, `${tag}B`]
      ),
      fixedAsset: await one(
        client,
        "INSERT INTO fixed_assets (company_id, code, name, category, purchase_amount, purchase_date) VALUES ($1, $2, 'Synthetic asset', 'Equipment', 100, '2026-01-01') RETURNING id",
        [companyId, `${tag}F`]
      ),
      supplier: await one(
        client,
        "INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Synthetic supplier', 'supplier@example.invalid') RETURNING id",
        [companyId, `${tag}S`]
      ),
      employee: await one(
        client,
        "INSERT INTO employees (company_id, code, first_name, last_name, join_date) VALUES ($1, $2, 'Synthetic', 'Employee', '2026-01-01') RETURNING id",
        [companyId, `${tag}E`]
      ),
      factorySupplier: await one(
        client,
        "INSERT INTO factory_suppliers (company_id, name) VALUES ($1, 'Synthetic factory supplier') RETURNING id",
        [companyId]
      ),
      customer: await one(
        client,
        "INSERT INTO customers (company_id, code, legal_name, ledger_account_id) VALUES ($1, $2, 'Synthetic customer', $3) RETURNING id",
        [companyId, `${tag}K`, linkedLedger]
      ),
    };
    return work({ client, companyId, otherCompanyId, accounts, cash, revenue, linkedLedger });
  });
}

const read = (input: unknown) =>
  db.transaction(async (tx) => executeReportSource(tx, reportSourceRequestSchema.parse(input)));

describe("Report Builder sources against the migrated schema", () => {
  it("runs every record source query and returns only the requested company", async () => {
    await withSourceWorld(async ({ companyId }) => {
      const special = new Set([
        "account-balances",
        "account-statement",
        "manual-inputs",
        "account-fx-closing",
        "intercompany-links",
      ]);
      const recordSources = REPORT_SOURCE_IDS.filter((id) => !special.has(id));
      expect(recordSources.length).toBeGreaterThan(10);
      const basis = new Map(listReportSourceDescriptors().map((descriptor) => [descriptor.id, descriptor.basis]));
      for (const source of recordSources) {
        const period = basis.get(source) === "current-state" ? {} : { from: "2026-01-01", asOf: "2026-12-31" };
        const result = await read({ source, companyIds: [companyId], ...period, maxRows: 50 });
        expect(result.source).toBe(source);
        expect(result.rows.every((row) => row.companyId === companyId)).toBe(true);
        expect(result.consistency).toBe("single-read-transaction");
      }
      const descriptors = new Set(listReportSourceDescriptors().map((descriptor) => descriptor.id));
      expect([...descriptors].sort()).toEqual([...REPORT_SOURCE_IDS].sort());
    });
  });

  it("reports an explicitly requested missing intercompany link instead of an empty result", async () => {
    await withSourceWorld(async ({ companyId, otherCompanyId }) => {
      const request = {
        source: "intercompany-links",
        companyIds: [companyId, otherCompanyId],
        recordIds: [2_000_000_000],
      };
      await expect(read(request)).rejects.toMatchObject({
        code: "MISSING_RECORD",
      });
    });
  });

  it("picks every account kind, hides customer-linked ledgers and enforces company ownership", async () => {
    await withSourceWorld(async ({ companyId, otherCompanyId, accounts, linkedLedger }) => {
      for (const kind of REPORT_ACCOUNT_KINDS) {
        const rows = await readPickerAccounts(db, companyId, kind, { limit: 50, includeInactive: true });
        expect(rows.map((row) => row.accountId)).toContain(accounts[kind]);
        expect(rows.every((row) => row.companyId === companyId && row.accountKind === kind)).toBe(true);
        const searched = await readPickerAccounts(db, companyId, kind, {
          limit: 50,
          includeInactive: true,
          query: "synthetic",
        });
        expect(searched.map((row) => row.accountId)).toContain(accounts[kind]);
      }
      const ledgers = await readPickerAccounts(db, companyId, "ledger", { limit: 50, includeInactive: true });
      expect(ledgers.map((row) => row.accountId)).not.toContain(linkedLedger);
      const [customer] = await readPickerAccounts(db, companyId, "customer", {
        ids: [accounts.customer],
        limit: 2,
        includeInactive: true,
      });
      expect(customer.linkedLedgerId).toBe(linkedLedger);
      await expect(
        verifyPickerMembers(db, [{ companyId: otherCompanyId, accountKind: "ledger", accountId: accounts.ledger }])
      ).rejects.toMatchObject({ code: "NOT_READY" });
      await expect(
        verifyPickerMembers(db, [{ companyId, accountKind: "ledger", accountId: linkedLedger }])
      ).rejects.toMatchObject({ code: "NOT_READY" });
      await verifyPickerMembers(db, [{ companyId, accountKind: "bank", accountId: accounts.bank }]);
    });
  });

  it("reconciles opening + debits - credits = closing and the statement to the canonical balance", async () => {
    await withSourceWorld(async ({ client, companyId, cash, revenue }) => {
      await voucher(client, companyId, "2026-01-15", [
        { ledger: cash, debit: "100.25", credit: "0" },
        { ledger: revenue, debit: "0", credit: "100.25" },
      ]);
      await voucher(client, companyId, "2026-02-10", [
        { ledger: cash, debit: "40.10", credit: "0" },
        { ledger: revenue, debit: "0", credit: "40.10" },
      ]);
      await voucher(client, companyId, "2026-02-20", [
        { ledger: revenue, debit: "15.05", credit: "0" },
        { ledger: cash, debit: "0", credit: "15.05" },
      ]);
      const range = { from: "2026-02-01", asOf: "2026-02-28" };
      const balances = await read({
        source: "account-balances",
        companyIds: [companyId],
        accountKind: "ledger",
        recordIds: [cash],
        ...range,
      });
      expect(balances.rows).toHaveLength(1);
      const row = balances.rows[0];
      const opening = new Decimal(String(row.opening));
      const closing = new Decimal(String(row.closing));
      expect(opening.eq("100.25")).toBe(true);
      expect(new Decimal(String(row.periodDebit)).eq("40.10")).toBe(true);
      expect(new Decimal(String(row.periodCredit)).eq("15.05")).toBe(true);
      expect(opening.plus(String(row.periodDebit)).minus(String(row.periodCredit)).eq(closing)).toBe(true);
      expect(closing.eq("125.30")).toBe(true);

      const statement = await read({
        source: "account-statement",
        companyIds: [companyId],
        accountKind: "ledger",
        recordIds: [cash],
        ...range,
      });
      const kinds = statement.rows.map((line) => line.rowKind);
      expect(kinds[0]).toBe("opening");
      expect(kinds.at(-1)).toBe("closing");
      expect(
        new Decimal(String(defined(statement.rows.at(-1), "statement.rows.at(-1)").runningBalance)).eq(closing)
      ).toBe(true);
      const movements = statement.rows.filter((line) => line.entryId !== null);
      expect(movements).toHaveLength(2);
      const debit = movements.reduce((sum, line) => sum.plus(String(line.debit)), new Decimal(0));
      const credit = movements.reduce((sum, line) => sum.plus(String(line.credit)), new Decimal(0));
      expect(debit.eq("40.10") && credit.eq("15.05")).toBe(true);

      // A balance request for an account of another company never borrows it.
      const otherCompany = await company(client, `RBO${++seq}${Date.now().toString(36)}`.toUpperCase().slice(0, 18));
      await expect(
        read({
          source: "account-balances",
          companyIds: [otherCompany],
          accountKind: "ledger",
          recordIds: [cash],
          ...range,
        })
      ).rejects.toBeInstanceOf(ReportSourceError);
    });
  });

  it("refuses customer-linked ledgers as independent balance rows (no double counting)", async () => {
    await withSourceWorld(async ({ companyId, linkedLedger, accounts }) => {
      const range = { from: "2026-01-01", asOf: "2026-12-31" };
      await expect(
        read({
          source: "account-balances",
          companyIds: [companyId],
          accountKind: "ledger",
          recordIds: [linkedLedger],
          ...range,
        })
      ).rejects.toMatchObject({ code: "MISSING_RECORD" });
      const customer = await read({
        source: "account-balances",
        companyIds: [companyId],
        accountKind: "customer",
        recordIds: [accounts.customer],
        ...range,
      });
      expect(customer.rows).toHaveLength(1);
      for (const kind of REPORT_ACCOUNT_KINDS) {
        const result = await read({
          source: "account-balances",
          companyIds: [companyId],
          accountKind: kind,
          recordIds: [accounts[kind]],
          ...range,
        });
        expect(result.rows[0]).toMatchObject({ companyId, recordId: accounts[kind], kind, currency: "USD" });
        const statement = await read({
          source: "account-statement",
          companyIds: [companyId],
          accountKind: kind,
          recordIds: [accounts[kind]],
          ...range,
        });
        expect(statement.rows.length).toBeGreaterThanOrEqual(2);
      }
    });
  });
});
