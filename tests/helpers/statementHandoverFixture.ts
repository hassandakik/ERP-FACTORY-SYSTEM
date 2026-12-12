import request from "supertest";
import { afterAll, beforeAll, expect } from "vitest";
import { inArray } from "drizzle-orm";

import { db, pool } from "../../server/db";
import { getPartyBalance } from "../../server/services/accounting/balances/ledgerBalanceEngine";
import * as schema from "../../shared/schema";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "../setup";

export const DIGEST = "a".repeat(64);
export type HandoverLine = {
  accountId?: number | null;
  customerId?: number | null;
  debit?: string;
  credit?: string;
  cdf?: string;
};
type FixtureState = {
  ctx: TestContext;
  agent: ReturnType<typeof request.agent>;
  dest: number;
  srcClearing: number;
  destClearing: number;
  expense: number;
};

/**
 * Shared real-database fixture for the audited statement handover tests:
 * a source company and a destination company joined by one verified
 * Intercompany clearing link, plus helpers that write original history.
 * Teardown removes the immutable handover and cutover rows with triggers
 * paused; that is disposable-fixture cleanup only. Companies whose code
 * starts with `destCode` are removed too.
 */
export function createStatementHandoverFixture(P: string, destCode: string) {
  const f = {} as FixtureState;
  let seq = 0;

  async function account(companyId: number, label: string, accountType = "Asset", opening = "0", side = "Dr") {
    seq += 1;
    const [row] = await db
      .insert(schema.ledgerAccounts)
      .values({
        companyId,
        code: `${destCode}${label}${seq}`.slice(0, 50),
        name: `${P} ${label} ${seq}`,
        accountType,
        subType: accountType === "Liability" ? "Current Liability" : "Current Asset",
        openingBalance: opening,
        openingBalanceSide: side,
      })
      .returning();
    return row.id;
  }

  async function voucher(
    companyId: number,
    date: string,
    lines: HandoverLine[],
    opts: { currency?: string; rate?: string; deleted?: boolean; legacy?: boolean } = {}
  ) {
    seq += 1;
    const total = lines.reduce((sum, line) => sum + Number(line.debit ?? 0), 0).toFixed(2);
    const [row] = await db
      .insert(schema.vouchers)
      .values({
        companyId,
        voucherNumber: `${destCode}-${seq}`,
        voucherType: "Journal",
        voucherDate: date,
        description: `${P} original ${seq}`,
        totalAmount: total,
        currency: opts.currency ?? "USD",
        exchangeRate: opts.rate ?? null,
        optional: false,
        deletedAt: opts.deleted ? new Date() : null,
      })
      .returning();
    await db.insert(schema.voucherEntries).values(
      lines.map((line, index) => {
        const debit = line.debit ?? "0",
          credit = line.credit ?? "0";
        const native = line.cdf ? (Number(debit) > 0 ? { d: line.cdf, c: "0" } : { d: "0", c: line.cdf }) : null;
        return {
          voucherId: row.id,
          ledgerAccountId: line.accountId ?? null,
          customerId: line.customerId ?? null,
          debitAmount: debit,
          creditAmount: credit,
          narration: `${P} line ${seq}.${index}`,
          // A legacy line (as on most production history) has no currency fields.
          ...(opts.legacy
            ? {}
            : {
                transactionCurrency: native ? "CDF" : "USD",
                transactionDebitAmount: native ? native.d : debit,
                transactionCreditAmount: native ? native.c : credit,
                baseDebitAmount: debit,
                baseCreditAmount: credit,
                historicalExchangeRate: native ? opts.rate : "1",
                rateConvention: "TRANSACTION_PER_BASE",
              }),
        };
      })
    );
    if (opts.legacy) {
      // Production legacy lines predate the currency normalization trigger;
      // reproduce them by clearing the fields with triggers paused (fixture only).
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SET LOCAL session_replication_role = replica");
        await client.query(
          `UPDATE voucher_entries SET transaction_currency = NULL, transaction_debit_amount = NULL,
             transaction_credit_amount = NULL, base_debit_amount = NULL, base_credit_amount = NULL,
             historical_exchange_rate = NULL, rate_convention = NULL WHERE voucher_id = $1`,
          [row.id]
        );
        await client.query("COMMIT");
      } finally {
        client.release();
      }
    }
    return row.id;
  }

  const protect = (companyId: number, voucherId: number) =>
    db.insert(schema.propertiesCutoverVoucherHistory).values({ voucherId, companyId, cutoverDigest: DIGEST });

  const balance = async (companyId: number, kind: "ledger" | "customer", id: number) =>
    (await getPartyBalance(db as never, { companyId, kind, id }))?.closing;

  async function entriesOf(voucherIds: number[]) {
    return db
      .select()
      .from(schema.voucherEntries)
      .where(inArray(schema.voucherEntries.voucherId, voucherIds))
      .orderBy(schema.voucherEntries.id);
  }

  const pair = () => ({ srcCompanyId: f.ctx.companyId, destCompanyId: f.dest });
  const preview = (accountId: number) =>
    f.agent.post("/api/admin/account-migration/statement-handover/preview").send({ ...pair(), accountId });
  const execute = (accountId: number, expectedDigest: string) =>
    f.agent
      .post("/api/admin/account-migration/statement-handover/execute")
      .send({ ...pair(), accountId, expectedDigest });

  beforeAll(async () => {
    f.ctx = await seedTestData(P);
    f.agent = request.agent(f.ctx.app);
    const login = await f.agent
      .post("/api/auth/login")
      .send({ username: `${P}_testuser`, password: "testpassword123" });
    expect(login.status).toBe(200);
    expect((await f.agent.post("/api/auth/set-company").send({ companyId: f.ctx.companyId })).status).toBe(200);
    const [company] = await db
      .insert(schema.companies)
      .values({ code: destCode, name: `${P}_Properties`, companyType: "erp", active: true, baseCurrency: "USD" })
      .returning();
    f.dest = company.id;
    await db.insert(schema.userCompanyRoles).values({ userId: f.ctx.userId, companyId: f.dest, role: "Admin" });
    f.srcClearing = await account(f.ctx.companyId, "CLR", "Intercompany");
    f.destClearing = await account(f.dest, "CLR", "Intercompany");
    await db.insert(schema.intercompanyAccountLinks).values({
      label: `${P} clearing`,
      sourceCompanyId: f.ctx.companyId,
      sourceLedgerAccountId: f.srcClearing,
      destCompanyId: f.dest,
      destLedgerAccountId: f.destClearing,
      active: true,
    });
    f.expense = await account(f.ctx.companyId, "EXP", "Expense");
  }, 120_000);

  afterAll(async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL session_replication_role = replica");
      const extra = await client.query("SELECT id FROM companies WHERE code LIKE $1", [`${destCode}%`]);
      const ids = [f.ctx.companyId, ...extra.rows.map((row: { id: number }) => row.id)];
      await client.query("DELETE FROM historical_po_freight_adjustments WHERE po_company_id = ANY($1)", [ids]);
      await client.query("DELETE FROM account_statement_handover_vouchers WHERE source_company_id = ANY($1)", [ids]);
      await client.query("DELETE FROM account_statement_handovers WHERE source_company_id = ANY($1)", [ids]);
      await client.query("DELETE FROM intercompany_audit_events WHERE source_company_id = ANY($1)", [ids]);
      await client.query(
        "DELETE FROM intercompany_link_recipients WHERE link_id IN (SELECT id FROM intercompany_account_links WHERE source_company_id = ANY($1))",
        [ids]
      );
      for (const table of [
        "intercompany_account_links",
        "properties_cutover_po_history",
        "properties_cutover_voucher_history",
        "purchase_orders",
      ]) {
        const column = table === "intercompany_account_links" ? "source_company_id" : "company_id";
        await client.query(`DELETE FROM ${table} WHERE ${column} = ANY($1)`, [ids]);
      }
      await client.query(
        "DELETE FROM voucher_entries WHERE voucher_id IN (SELECT id FROM vouchers WHERE company_id = ANY($1))",
        [ids]
      );
      for (const table of ["vouchers", "customers", "containers", "suppliers"]) {
        await client.query(`DELETE FROM ${table} WHERE company_id = ANY($1)`, [ids]);
      }
      await client.query("COMMIT");
    } finally {
      client.release();
    }
    await cleanupTestData(P);
    await closeTestServer();
  }, 120_000);

  return { f, account, voucher, protect, balance, entriesOf, pair, preview, execute };
}
