import { describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";

import { db } from "../server/db";
import * as schema from "../shared/schema";
import { createStatementHandoverFixture } from "./helpers/statementHandoverFixture";
import { defined } from "@shared/defined";

/**
 * Real-database workflow for the audited statement handover (migration 0053):
 * shared protected vouchers, a customer opening, a CDF line, intercompany
 * relinking, rollback, replay rejection and the post-handover guards.
 */
const P = "stmthandover";
const { f, account, voucher, protect, balance, entriesOf, pair, preview, execute } = createStatementHandoverFixture(
  P,
  "SHDEST"
);

describe("audited statement handover", () => {
  it("hands over a ledger with shared protected vouchers and a CDF line without touching the originals", async () => {
    const cash = f.ctx.cashAccountId;
    const a = await account(f.ctx.companyId, "SHAMAS", "Liability", "100.00", "Cr");
    const shared = await voucher(f.ctx.companyId, "2026-02-03", [
      { accountId: f.expense, debit: "500.00" },
      { accountId: a, credit: "300.00" },
      { accountId: cash, credit: "200.00" },
    ]);
    await protect(f.ctx.companyId, shared);
    const cdf = await voucher(
      f.ctx.companyId,
      "2026-03-04",
      [
        { accountId: a, debit: "100.00", cdf: "280000" },
        { accountId: cash, credit: "100.00", cdf: "280000" },
      ],
      { currency: "CDF", rate: "2800" }
    );
    const legacy = await voucher(
      f.ctx.companyId,
      "2026-03-20",
      [
        { accountId: a, credit: "40.00" },
        { accountId: cash, debit: "40.00" },
      ],
      { legacy: true }
    );
    const [legacyLine] = await entriesOf([legacy]);
    expect([legacyLine.transactionCurrency, legacyLine.baseCreditAmount, legacyLine.historicalExchangeRate]).toEqual([
      null,
      null,
      null,
    ]);
    const deleted = await voucher(
      f.ctx.companyId,
      "2026-03-05",
      [
        { accountId: a, debit: "9.00" },
        { accountId: cash, credit: "9.00" },
      ],
      { deleted: true }
    );
    const [third] = await db
      .insert(schema.companies)
      .values({ code: "SHDESTFACT", name: `${P}_Factory`, companyType: "erp", active: true, baseCurrency: "USD" })
      .returning();
    const factoryCredit = await account(third.id, "FCREDIT", "Liability", "0", "Cr");
    const [factoryLink] = await db
      .insert(schema.intercompanyAccountLinks)
      .values({
        label: `${P} factory`,
        sourceCompanyId: f.ctx.companyId,
        sourceLedgerAccountId: a,
        destCompanyId: third.id,
        destLedgerAccountId: factoryCredit,
        active: true,
      })
      .returning();
    await db.insert(schema.intercompanyLinkRecipients).values({ linkId: factoryLink.id, userId: f.ctx.userId });
    const originalsBefore = await entriesOf([shared, cdf, legacy, deleted]);
    const [cashBefore, expenseBefore, aBefore] = await Promise.all([
      balance(f.ctx.companyId, "ledger", cash),
      balance(f.ctx.companyId, "ledger", f.expense),
      balance(f.ctx.companyId, "ledger", a),
    ]);

    // The ordinary transfer now refuses clearly instead of failing with P0001.
    const ordinary = await f.agent.post("/api/admin/account-migration/execute").send({ accountIds: [a], ...pair() });
    expect(ordinary.status, ordinary.text).toBe(409);
    expect(ordinary.body.message).toContain("Statement handover");

    const reviewed = await preview(a);
    expect(reviewed.status, reviewed.text).toBe(200);
    expect(reviewed.body).toMatchObject({
      protectedVoucherCount: 1,
      skippedVoucherIds: [deleted],
      liveVoucherIds: [shared, cdf, legacy],
      lineCount: 3,
    });
    expect(reviewed.body.perCurrency).toBeDefined();
    expect((await execute(a, "b".repeat(64))).status).toBe(409);

    const posted = await execute(a, reviewed.body.digest);
    expect(posted.status, posted.text).toBe(200);
    const successor = posted.body.successorAccountId as number;

    // Originals untouched; source account closed to zero and inactive.
    expect(await entriesOf([shared, cdf, legacy, deleted])).toEqual(originalsBefore);
    expect(await balance(f.ctx.companyId, "ledger", a)).toBe("0.00");
    const [original] = await db.select().from(schema.ledgerAccounts).where(eq(schema.ledgerAccounts.id, a));
    expect(original.active).toBe(false);
    // Destination: full statement, same closing, same dates/narration/currency.
    expect(await balance(f.dest, "ledger", successor)).toBe(aBefore);
    const mirrored = await db
      .select({ e: schema.voucherEntries, v: schema.vouchers })
      .from(schema.voucherEntries)
      .innerJoin(schema.vouchers, eq(schema.vouchers.id, schema.voucherEntries.voucherId))
      .where(eq(schema.voucherEntries.ledgerAccountId, successor))
      .orderBy(schema.vouchers.voucherDate, schema.vouchers.id);
    expect(mirrored.map((row) => [row.v.voucherDate, row.e.creditAmount, row.e.debitAmount])).toEqual([
      ["2026-02-03", "100.00", "0.00"],
      ["2026-02-03", "300.00", "0.00"],
      ["2026-03-04", "0.00", "100.00"],
      ["2026-03-20", "40.00", "0.00"],
    ]);
    expect([mirrored[3].e.transactionCurrency, mirrored[3].e.rateConvention]).toEqual(["USD", "IDENTITY"]);
    const cdfLine = mirrored[2].e;
    expect([
      mirrored[2].v.currency,
      cdfLine.transactionCurrency,
      cdfLine.transactionDebitAmount,
      cdfLine.narration,
    ]).toEqual([
      "CDF",
      "CDF",
      defined(
        originalsBefore.find((e) => e.voucherId === cdf && e.ledgerAccountId === a),
        "originalsBefore entry with voucherId === cdf && ledgerAccountId === a"
      ).transactionDebitAmount,
      defined(
        originalsBefore.find((e) => e.voucherId === cdf && e.ledgerAccountId === a),
        "originalsBefore entry with voucherId === cdf && ledgerAccountId === a"
      ).narration,
    ]);
    // Consolidated position: only the account pair and the clearing pair moved.
    expect([
      await balance(f.ctx.companyId, "ledger", cash),
      await balance(f.ctx.companyId, "ledger", f.expense),
    ]).toEqual([cashBefore, expenseBefore]);
    const clearingNet =
      Number(await balance(f.ctx.companyId, "ledger", f.srcClearing)) +
      Number(await balance(f.dest, "ledger", f.destClearing));
    expect(clearingNet).toBe(0);

    // Future linked activity from the third company reaches the successor.
    expect(posted.body.relinked).toHaveLength(1);
    const [oldLink] = await db
      .select()
      .from(schema.intercompanyAccountLinks)
      .where(eq(schema.intercompanyAccountLinks.id, factoryLink.id));
    const [newLink] = await db
      .select()
      .from(schema.intercompanyAccountLinks)
      .where(eq(schema.intercompanyAccountLinks.id, posted.body.relinked[0].successorLinkId));
    expect(oldLink.active).toBe(false);
    expect(newLink).toMatchObject({
      active: true,
      sourceCompanyId: f.dest,
      sourceLedgerAccountId: successor,
      destCompanyId: third.id,
      destLedgerAccountId: factoryCredit,
    });
    expect(
      await db
        .select()
        .from(schema.intercompanyLinkRecipients)
        .where(eq(schema.intercompanyLinkRecipients.linkId, newLink.id))
    ).toHaveLength(1);

    // Replay and post-handover writes are refused.
    expect((await preview(a)).status).toBe(409);
    expect((await execute(a, reviewed.body.digest)).status).toBe(409);
    await expect(
      db
        .insert(schema.voucherEntries)
        .values({ voucherId: cdf, ledgerAccountId: a, debitAmount: "1.00", creditAmount: "0" })
    ).rejects.toThrow();
    await expect(
      db.update(schema.ledgerAccounts).set({ active: true }).where(eq(schema.ledgerAccounts.id, a))
    ).rejects.toThrow();
    await expect(
      db
        .update(schema.vouchers)
        .set({ description: "x" })
        .where(eq(schema.vouchers.id, posted.body.pairs[1].mirrorVoucherId))
    ).rejects.toThrow();
  });

  it("carries a customer opening once, customer-only lines and the customer link", async () => {
    const ledger = await account(f.ctx.companyId, "ANGOLA");
    const [customer] = await db
      .insert(schema.customers)
      .values({
        companyId: f.ctx.companyId,
        code: `SH-CUST-${ledger}`,
        legalName: `${P} Angola ${ledger}`,
        ledgerAccountId: ledger,
        openingBalance: "1000.00",
        openingBalanceSide: "Dr",
      })
      .returning();
    const sale = await voucher(f.ctx.companyId, "2026-04-01", [
      { accountId: ledger, customerId: customer.id, debit: "250.00" },
      { accountId: f.expense, credit: "250.00" },
    ]);
    await protect(f.ctx.companyId, sale);
    await voucher(f.ctx.companyId, "2026-04-09", [
      { customerId: customer.id, credit: "400.00" },
      { accountId: f.ctx.cashAccountId, debit: "400.00" },
    ]);
    const before = await balance(f.ctx.companyId, "customer", customer.id);
    expect(before).toBe("850.00");

    const reviewed = await preview(ledger);
    expect(reviewed.status, reviewed.text).toBe(200);
    expect(reviewed.body.balance).toMatchObject({ kind: "customer", masterOpening: "1000.00", closing: "850.00" });
    const posted = await execute(ledger, reviewed.body.digest);
    expect(posted.status, posted.text).toBe(200);

    const [successorCustomer] = await db
      .select()
      .from(schema.customers)
      .where(eq(schema.customers.id, posted.body.successorCustomerId));
    expect(successorCustomer).toMatchObject({
      companyId: f.dest,
      ledgerAccountId: posted.body.successorAccountId,
      openingBalance: "0.00",
      active: true,
    });
    expect(await balance(f.dest, "customer", successorCustomer.id)).toBe("850.00");
    expect(await balance(f.ctx.companyId, "customer", customer.id)).toBe("0.00");
    const openings = posted.body.pairs.filter((p: { role: string }) => p.role === "opening");
    expect(openings).toHaveLength(1);
    const [openingVoucher] = await db
      .select()
      .from(schema.vouchers)
      .where(eq(schema.vouchers.id, openings[0].mirrorVoucherId));
    expect(openingVoucher.voucherDate).toBe("2026-04-01");
    const [originalCustomer] = await db.select().from(schema.customers).where(eq(schema.customers.id, customer.id));
    expect(originalCustomer).toMatchObject({ active: false, openingBalance: "1000.00", ledgerAccountId: ledger });
  });

  it("rolls back every write when a destination period is closed", async () => {
    const b = await account(f.ctx.companyId, "ROLLBACK");
    await voucher(f.ctx.companyId, "2026-02-10", [
      { accountId: b, debit: "70.00" },
      { accountId: f.ctx.cashAccountId, credit: "70.00" },
    ]);
    const [closing] = await db
      .insert(schema.vouchers)
      .values({
        companyId: f.dest,
        voucherNumber: `SH-CLOSE`,
        voucherType: "Journal",
        voucherDate: "2026-02-28",
        totalAmount: "0",
      })
      .returning();
    const [closure] = await db
      .insert(schema.fiscalPeriodClosures)
      .values({
        companyId: f.dest,
        periodStartDate: "2026-02-01",
        periodEndDate: "2026-02-28",
        closedByUserId: f.ctx.userId,
        closingVoucherId: closing.id,
        retainedEarningsAccountId: f.destClearing,
        totalIncome: "0",
        totalExpense: "0",
        netIncome: "0",
      })
      .returning();
    const count = async () =>
      Number(
        (
          await db.execute<{ n: number }>(
            sql`SELECT count(*)::int AS n FROM vouchers WHERE company_id IN (${f.ctx.companyId}, ${f.dest})`
          )
        ).rows[0].n
      );
    const before = await count();
    try {
      const reviewed = await preview(b);
      expect(reviewed.status, reviewed.text).toBe(200);
      const posted = await execute(b, reviewed.body.digest);
      expect(posted.status).toBeGreaterThanOrEqual(400);
      expect(await count()).toBe(before);
      const [still] = await db.select().from(schema.ledgerAccounts).where(eq(schema.ledgerAccounts.id, b));
      expect(still.active).toBe(true);
      expect(
        await db
          .select()
          .from(schema.accountStatementHandovers)
          .where(eq(schema.accountStatementHandovers.originalAccountId, b))
      ).toHaveLength(0);
    } finally {
      await db.delete(schema.fiscalPeriodClosures).where(eq(schema.fiscalPeriodClosures.id, closure.id));
    }
  });
});
