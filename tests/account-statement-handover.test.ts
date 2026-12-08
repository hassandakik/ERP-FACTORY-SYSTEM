import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray, sql } from "drizzle-orm";

import { db, pool } from "../server/db";
import { getPartyBalance } from "../server/services/accounting/balances/ledgerBalanceEngine";
import * as schema from "../shared/schema";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

/**
 * Real-database workflow for the audited statement handover (migration 0053):
 * shared protected vouchers, a customer opening, a CDF line, rollback,
 * replay rejection, the post-handover guards and a legacy PO freight edit.
 */
const P = "stmthandover";
const DIGEST = "a".repeat(64);
let ctx: TestContext;
let agent: request.SuperAgentTest;
let dest: number;
let srcClearing: number;
let destClearing: number;
let expense: number;
let seq = 0;

type Line = { accountId?: number | null; customerId?: number | null; debit?: string; credit?: string; cdf?: string };

async function account(companyId: number, label: string, accountType = "Asset", opening = "0", side = "Dr") {
  seq += 1;
  const [row] = await db.insert(schema.ledgerAccounts).values({
    companyId, code: `SH${label}${seq}`.slice(0, 50), name: `${P} ${label} ${seq}`, accountType,
    subType: accountType === "Liability" ? "Current Liability" : "Current Asset", openingBalance: opening, openingBalanceSide: side,
  }).returning();
  return row.id;
}

async function voucher(companyId: number, date: string, lines: Line[], opts: { currency?: string; rate?: string; deleted?: boolean } = {}) {
  seq += 1;
  const total = lines.reduce((sum, line) => sum + Number(line.debit ?? 0), 0).toFixed(2);
  const [row] = await db.insert(schema.vouchers).values({
    companyId, voucherNumber: `SH-${seq}`, voucherType: "Journal", voucherDate: date, description: `${P} original ${seq}`,
    totalAmount: total, currency: opts.currency ?? "USD", exchangeRate: opts.rate ?? null, optional: false,
    deletedAt: opts.deleted ? new Date() : null,
  }).returning();
  await db.insert(schema.voucherEntries).values(lines.map((line, index) => {
    const debit = line.debit ?? "0", credit = line.credit ?? "0";
    const native = line.cdf ? (Number(debit) > 0 ? { d: line.cdf, c: "0" } : { d: "0", c: line.cdf }) : null;
    return {
      voucherId: row.id, ledgerAccountId: line.accountId ?? null, customerId: line.customerId ?? null,
      debitAmount: debit, creditAmount: credit, narration: `${P} line ${seq}.${index}`,
      transactionCurrency: native ? "CDF" : "USD",
      transactionDebitAmount: native ? native.d : debit, transactionCreditAmount: native ? native.c : credit,
      baseDebitAmount: debit, baseCreditAmount: credit,
      historicalExchangeRate: native ? opts.rate : "1", rateConvention: "TRANSACTION_PER_BASE",
    };
  }));
  return row.id;
}

const protect = (companyId: number, voucherId: number) =>
  db.insert(schema.propertiesCutoverVoucherHistory).values({ voucherId, companyId, cutoverDigest: DIGEST });

const balance = async (companyId: number, kind: "ledger" | "customer", id: number) =>
  (await getPartyBalance(db as never, { companyId, kind, id }))?.closing;

async function entriesOf(voucherIds: number[]) {
  return db.select().from(schema.voucherEntries).where(inArray(schema.voucherEntries.voucherId, voucherIds)).orderBy(schema.voucherEntries.id);
}

const pair = () => ({ srcCompanyId: ctx.companyId, destCompanyId: dest });
const preview = (accountId: number) => agent.post("/api/admin/account-migration/statement-handover/preview").send({ ...pair(), accountId });
const execute = (accountId: number, expectedDigest: string) =>
  agent.post("/api/admin/account-migration/statement-handover/execute").send({ ...pair(), accountId, expectedDigest });

beforeAll(async () => {
  ctx = await seedTestData(P);
  agent = request.agent(ctx.app);
  expect((await agent.post("/api/auth/login").send({ username: `${P}_testuser`, password: "testpassword123" })).status).toBe(200);
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
  const [company] = await db.insert(schema.companies).values({ code: "SHDEST", name: `${P}_Properties`, companyType: "erp", active: true, baseCurrency: "USD" }).returning();
  dest = company.id;
  await db.insert(schema.userCompanyRoles).values({ userId: ctx.userId, companyId: dest, role: "Admin" });
  srcClearing = await account(ctx.companyId, "CLR", "Intercompany");
  destClearing = await account(dest, "CLR", "Intercompany");
  await db.insert(schema.intercompanyAccountLinks).values({ label: `${P} clearing`, sourceCompanyId: ctx.companyId, sourceLedgerAccountId: srcClearing, destCompanyId: dest, destLedgerAccountId: destClearing, active: true });
  expense = await account(ctx.companyId, "EXP", "Expense");
}, 120_000);

afterAll(async () => {
  // Fixture teardown only: the handover and cutover history are immutable by
  // design, so the disposable rows are removed with triggers paused.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL session_replication_role = replica");
    const third = await client.query("SELECT id FROM companies WHERE code = 'SHFACT'");
    const ids = [ctx.companyId, dest, ...third.rows.map((row: { id: number }) => row.id)];
    for (const table of ["historical_po_freight_adjustments", "account_statement_handover_vouchers", "account_statement_handovers"]) {
      await client.query(`DELETE FROM ${table} WHERE ${table === "historical_po_freight_adjustments" ? "po_company_id" : "source_company_id"} = ANY($1)`, [ids]);
    }
    await client.query("DELETE FROM intercompany_audit_events WHERE source_company_id = ANY($1)", [ids]);
    await client.query("DELETE FROM intercompany_link_recipients WHERE link_id IN (SELECT id FROM intercompany_account_links WHERE source_company_id = ANY($1))", [ids]);
    await client.query("DELETE FROM intercompany_account_links WHERE source_company_id = ANY($1)", [ids]);
    await client.query("DELETE FROM properties_cutover_po_history WHERE company_id = ANY($1)", [ids]);
    await client.query("DELETE FROM properties_cutover_voucher_history WHERE company_id = ANY($1)", [ids]);
    await client.query("DELETE FROM purchase_orders WHERE company_id = ANY($1)", [ids]);
    await client.query("DELETE FROM voucher_entries WHERE voucher_id IN (SELECT id FROM vouchers WHERE company_id = ANY($1))", [ids]);
    await client.query("DELETE FROM vouchers WHERE company_id = ANY($1)", [ids]);
    await client.query("DELETE FROM customers WHERE company_id = ANY($1)", [ids]);
    await client.query("DELETE FROM containers WHERE company_id = ANY($1)", [ids]);
    await client.query("DELETE FROM suppliers WHERE company_id = ANY($1)", [ids]);
    await client.query("COMMIT");
  } finally {
    client.release();
  }
  await cleanupTestData(P);
  await closeTestServer();
}, 120_000);

describe("audited statement handover", () => {
  it("hands over a ledger with shared protected vouchers and a CDF line without touching the originals", async () => {
    const cash = ctx.cashAccountId;
    const a = await account(ctx.companyId, "SHAMAS", "Liability", "100.00", "Cr");
    const shared = await voucher(ctx.companyId, "2026-02-03", [
      { accountId: expense, debit: "500.00" }, { accountId: a, credit: "300.00" }, { accountId: cash, credit: "200.00" },
    ]);
    await protect(ctx.companyId, shared);
    const cdf = await voucher(ctx.companyId, "2026-03-04", [{ accountId: a, debit: "100.00", cdf: "280000" }, { accountId: cash, credit: "100.00", cdf: "280000" }], { currency: "CDF", rate: "2800" });
    const deleted = await voucher(ctx.companyId, "2026-03-05", [{ accountId: a, debit: "9.00" }, { accountId: cash, credit: "9.00" }], { deleted: true });
    const [third] = await db.insert(schema.companies).values({ code: "SHFACT", name: `${P}_Factory`, companyType: "erp", active: true, baseCurrency: "USD" }).returning();
    const factoryCredit = await account(third.id, "FCREDIT", "Liability", "0", "Cr");
    const [factoryLink] = await db.insert(schema.intercompanyAccountLinks).values({ label: `${P} factory`, sourceCompanyId: ctx.companyId, sourceLedgerAccountId: a, destCompanyId: third.id, destLedgerAccountId: factoryCredit, active: true }).returning();
    await db.insert(schema.intercompanyLinkRecipients).values({ linkId: factoryLink.id, userId: ctx.userId });
    const originalsBefore = await entriesOf([shared, cdf, deleted]);
    const [cashBefore, expenseBefore, aBefore] = await Promise.all([balance(ctx.companyId, "ledger", cash), balance(ctx.companyId, "ledger", expense), balance(ctx.companyId, "ledger", a)]);

    // The ordinary transfer now refuses clearly instead of failing with P0001.
    const ordinary = await agent.post("/api/admin/account-migration/execute").send({ accountIds: [a], ...pair() });
    expect(ordinary.status, ordinary.text).toBe(409);
    expect(ordinary.body.message).toContain("Statement handover");

    const reviewed = await preview(a);
    expect(reviewed.status, reviewed.text).toBe(200);
    expect(reviewed.body).toMatchObject({ protectedVoucherCount: 1, skippedVoucherIds: [deleted], liveVoucherIds: [shared, cdf], lineCount: 2 });
    expect(reviewed.body.perCurrency).toBeDefined();
    expect((await execute(a, "b".repeat(64))).status).toBe(409);

    const posted = await execute(a, reviewed.body.digest);
    expect(posted.status, posted.text).toBe(200);
    const successor = posted.body.successorAccountId as number;

    // Originals untouched; source account closed to zero and inactive.
    expect(await entriesOf([shared, cdf, deleted])).toEqual(originalsBefore);
    expect(await balance(ctx.companyId, "ledger", a)).toBe("0.00");
    const [original] = await db.select().from(schema.ledgerAccounts).where(eq(schema.ledgerAccounts.id, a));
    expect(original.active).toBe(false);
    // Destination: full statement, same closing, same dates/narration/currency.
    expect(await balance(dest, "ledger", successor)).toBe(aBefore);
    const mirrored = await db.select({ e: schema.voucherEntries, v: schema.vouchers }).from(schema.voucherEntries)
      .innerJoin(schema.vouchers, eq(schema.vouchers.id, schema.voucherEntries.voucherId))
      .where(eq(schema.voucherEntries.ledgerAccountId, successor)).orderBy(schema.vouchers.voucherDate, schema.vouchers.id);
    expect(mirrored.map((row) => [row.v.voucherDate, row.e.creditAmount, row.e.debitAmount])).toEqual([
      ["2026-02-03", "100.00", "0.00"], ["2026-02-03", "300.00", "0.00"], ["2026-03-04", "0.00", "100.00"],
    ]);
    const cdfLine = mirrored[2].e;
    expect([mirrored[2].v.currency, cdfLine.transactionCurrency, cdfLine.transactionDebitAmount, cdfLine.narration])
      .toEqual(["CDF", "CDF", originalsBefore.find((e) => e.voucherId === cdf && e.ledgerAccountId === a)!.transactionDebitAmount, originalsBefore.find((e) => e.voucherId === cdf && e.ledgerAccountId === a)!.narration]);
    // Consolidated position: only the account pair and the clearing pair moved.
    expect([await balance(ctx.companyId, "ledger", cash), await balance(ctx.companyId, "ledger", expense)]).toEqual([cashBefore, expenseBefore]);
    const clearingNet = Number(await balance(ctx.companyId, "ledger", srcClearing)) + Number(await balance(dest, "ledger", destClearing));
    expect(clearingNet).toBe(0);

    // Future linked activity from the third company reaches the successor.
    expect(posted.body.relinked).toHaveLength(1);
    const [oldLink] = await db.select().from(schema.intercompanyAccountLinks).where(eq(schema.intercompanyAccountLinks.id, factoryLink.id));
    const [newLink] = await db.select().from(schema.intercompanyAccountLinks).where(eq(schema.intercompanyAccountLinks.id, posted.body.relinked[0].successorLinkId));
    expect(oldLink.active).toBe(false);
    expect(newLink).toMatchObject({ active: true, sourceCompanyId: dest, sourceLedgerAccountId: successor, destCompanyId: third.id, destLedgerAccountId: factoryCredit });
    expect(await db.select().from(schema.intercompanyLinkRecipients).where(eq(schema.intercompanyLinkRecipients.linkId, newLink.id))).toHaveLength(1);

    // Replay and post-handover writes are refused.
    expect((await preview(a)).status).toBe(409);
    expect((await execute(a, reviewed.body.digest)).status).toBe(409);
    await expect(db.insert(schema.voucherEntries).values({ voucherId: cdf, ledgerAccountId: a, debitAmount: "1.00", creditAmount: "0" })).rejects.toThrow();
    await expect(db.update(schema.ledgerAccounts).set({ active: true }).where(eq(schema.ledgerAccounts.id, a))).rejects.toThrow();
    await expect(db.update(schema.vouchers).set({ description: "x" }).where(eq(schema.vouchers.id, posted.body.pairs[1].mirrorVoucherId))).rejects.toThrow();
  });

  it("carries a customer opening once, customer-only lines and the customer link", async () => {
    const ledger = await account(ctx.companyId, "ANGOLA");
    const [customer] = await db.insert(schema.customers).values({
      companyId: ctx.companyId, code: `SH-CUST-${ledger}`, legalName: `${P} Angola ${ledger}`, ledgerAccountId: ledger, openingBalance: "1000.00", openingBalanceSide: "Dr",
    }).returning();
    const sale = await voucher(ctx.companyId, "2026-04-01", [{ accountId: ledger, customerId: customer.id, debit: "250.00" }, { accountId: expense, credit: "250.00" }]);
    await protect(ctx.companyId, sale);
    await voucher(ctx.companyId, "2026-04-09", [{ customerId: customer.id, credit: "400.00" }, { accountId: ctx.cashAccountId, debit: "400.00" }]);
    const before = await balance(ctx.companyId, "customer", customer.id);
    expect(before).toBe("850.00");

    const reviewed = await preview(ledger);
    expect(reviewed.status, reviewed.text).toBe(200);
    expect(reviewed.body.balance).toMatchObject({ kind: "customer", masterOpening: "1000.00", closing: "850.00" });
    const posted = await execute(ledger, reviewed.body.digest);
    expect(posted.status, posted.text).toBe(200);

    const [successorCustomer] = await db.select().from(schema.customers).where(eq(schema.customers.id, posted.body.successorCustomerId));
    expect(successorCustomer).toMatchObject({ companyId: dest, ledgerAccountId: posted.body.successorAccountId, openingBalance: "0.00", active: true });
    expect(await balance(dest, "customer", successorCustomer.id)).toBe("850.00");
    expect(await balance(ctx.companyId, "customer", customer.id)).toBe("0.00");
    const openings = posted.body.pairs.filter((p: { role: string }) => p.role === "opening");
    expect(openings).toHaveLength(1);
    const [openingVoucher] = await db.select().from(schema.vouchers).where(eq(schema.vouchers.id, openings[0].mirrorVoucherId));
    expect(openingVoucher.voucherDate).toBe("2026-04-01");
    const [originalCustomer] = await db.select().from(schema.customers).where(eq(schema.customers.id, customer.id));
    expect(originalCustomer).toMatchObject({ active: false, openingBalance: "1000.00", ledgerAccountId: ledger });
  });

  it("rolls back every write when a destination period is closed", async () => {
    const b = await account(ctx.companyId, "ROLLBACK");
    await voucher(ctx.companyId, "2026-02-10", [{ accountId: b, debit: "70.00" }, { accountId: ctx.cashAccountId, credit: "70.00" }]);
    const [closing] = await db.insert(schema.vouchers).values({ companyId: dest, voucherNumber: `SH-CLOSE`, voucherType: "Journal", voucherDate: "2026-02-28", totalAmount: "0" }).returning();
    const [closure] = await db.insert(schema.fiscalPeriodClosures).values({
      companyId: dest, periodStartDate: "2026-02-01", periodEndDate: "2026-02-28", closedByUserId: ctx.userId, closingVoucherId: closing.id, retainedEarningsAccountId: destClearing,
      totalIncome: "0", totalExpense: "0", netIncome: "0",
    }).returning();
    const count = async () => Number((await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM vouchers WHERE company_id IN (${ctx.companyId}, ${dest})`)).rows[0].n);
    const before = await count();
    try {
      const reviewed = await preview(b);
      expect(reviewed.status, reviewed.text).toBe(200);
      const posted = await execute(b, reviewed.body.digest);
      expect(posted.status).toBeGreaterThanOrEqual(400);
      expect(await count()).toBe(before);
      const [still] = await db.select().from(schema.ledgerAccounts).where(eq(schema.ledgerAccounts.id, b));
      expect(still.active).toBe(true);
      expect(await db.select().from(schema.accountStatementHandovers).where(eq(schema.accountStatementHandovers.originalAccountId, b))).toHaveLength(0);
    } finally {
      await db.delete(schema.fiscalPeriodClosures).where(eq(schema.fiscalPeriodClosures.id, closure.id));
    }
  });

  it("posts an authorized freight edit on a protected legacy PO as a paired adjustment", async () => {
    const freight = await account(ctx.companyId, "FREIGHT", "Liability", "0", "Cr");
    const purchases = await account(ctx.companyId, "PURCH", "Expense");
    const childCredit = await account(ctx.companyId, "PCREDIT", "Liability", "0", "Cr");
    const receivable = await account(dest, "RECV", "Asset");
    await db.insert(schema.intercompanyAccountLinks).values({ label: `${P} child credit`, sourceCompanyId: dest, sourceLedgerAccountId: receivable, destCompanyId: ctx.companyId, destLedgerAccountId: childCredit, active: true });
    await db.insert(schema.companySettings).values({ companyId: ctx.companyId, parentCreditAccountId: childCredit }).onConflictDoUpdate({ target: schema.companySettings.companyId, set: { parentCreditAccountId: childCredit } });
    const poVoucher = await voucher(ctx.companyId, "2026-05-02", [{ accountId: purchases, debit: "1000.00" }, { accountId: freight, credit: "150.00" }, { accountId: ctx.cashAccountId, credit: "850.00" }]);
    await protect(ctx.companyId, poVoucher);
    const [supplier] = await db.insert(schema.suppliers).values({ code: `${P}-SUP-${freight}`, legalName: `${P} supplier`, email: `${P}@example.test` }).returning();
    await pool.query("UPDATE suppliers SET company_id = $1 WHERE id = $2", [ctx.companyId, supplier.id]);
    const [container] = await db.insert(schema.containers).values({ companyId: ctx.companyId, containerNumber: `${P}-C1`, supplierId: supplier.id, importDate: "2026-05-01" }).returning();
    const [po] = await db.insert(schema.purchaseOrders).values({ containerId: container.id, supplierId: supplier.id, companyId: ctx.companyId, poNumber: `${P}-PO1`, voucherId: poVoucher, itemsTotal: "850.00", freight: "150.00", freightPaidBy: "parent", freightParentAccountId: freight }).returning();
    await db.insert(schema.propertiesCutoverPoHistory).values({ poId: po.id, companyId: ctx.companyId, originalPoNumber: po.poNumber, originalPurchaseVoucherId: poVoucher, status: "held-no-current-parent-lookup", cutoverDigest: DIGEST });

    // Ordinary PO edit refuses; handover the creditor first.
    const patch = await agent.patch(`/api/purchase-orders/${po.id}`).send({ freight: "175.00" });
    expect(patch.status, patch.text).toBe(409);
    const handover = await preview(freight);
    expect(handover.status, handover.text).toBe(200);
    expect((await execute(freight, handover.body.digest)).status).toBe(200);
    const successor = (await db.select().from(schema.accountStatementHandovers).where(eq(schema.accountStatementHandovers.originalAccountId, freight)))[0].successorAccountId;

    const body = { poCompanyId: ctx.companyId, propertiesCompanyId: dest, poId: po.id, freightAfter: "175.00" };
    const reviewed = await agent.post("/api/admin/account-migration/legacy-freight-adjustment/preview").send(body);
    expect(reviewed.status, reviewed.text).toBe(200);
    expect(reviewed.body).toMatchObject({ freightBefore: "150.00", delta: "25.00", purchaseAccountId: purchases, childCreditAccountId: childCredit, receivableAccountId: receivable });
    const adjust = { ...body, expectedDigest: reviewed.body.digest, reason: "Revised carrier invoice", documentEvidence: "Invoice FR-2026-77" };
    const posted = await agent.post("/api/admin/account-migration/legacy-freight-adjustment/execute").send(adjust);
    expect(posted.status, posted.text).toBe(200);
    expect(await balance(dest, "ledger", successor)).toBe("-175.00");
    expect(await balance(ctx.companyId, "ledger", freight)).toBe("0.00");
    expect((await entriesOf([poVoucher])).length).toBe(3);
    // Replaying the same reviewed request does not duplicate the charge.
    const replay = await agent.post("/api/admin/account-migration/legacy-freight-adjustment/execute").send(adjust);
    expect([400, 409]).toContain(replay.status);
    // The original PO voucher stays untouched; the successor carries the delta only.
    const [{ n }] = (await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM voucher_entries WHERE ledger_account_id = ${successor}`)).rows;
    expect(n).toBe(2);
    const rows = await db.select().from(schema.historicalPoFreightAdjustments).where(and(eq(schema.historicalPoFreightAdjustments.poId, po.id)));
    expect(rows).toHaveLength(1);
  });
});
