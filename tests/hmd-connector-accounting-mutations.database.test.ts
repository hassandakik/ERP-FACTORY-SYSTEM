import { withConcurrentExecution } from "./helpers/hmdConcurrentExecution";
import { requirePresent } from "../server/lib/requirePresent";
import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { createHmdAccountingBindings } from "../server/services/hmdConnector/accountingBindings";
import {
  accountingCashBankMatches,
  accountingCashBankStatementLines,
  accountingCashBankStatements,
  auditLog,
  companies,
  exchangeRates,
  ledgerAccounts,
  userCompanyRoles,
  users,
  voucherEntries,
  vouchers,
} from "../shared/schema";
import { createPhase8Accounting, ERP_COMMIT } from "hmd-system-connector/accounting";
import { buildMcpRegistry } from "hmd-system-connector/mcp/registry";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import type { Intent, Json } from "hmd-system-connector/security";
import { createOperationService } from "hmd-system-connector/security/operations";
import { createPostgresSecurityStore } from "hmd-system-connector/security/postgres";

const suffix = randomBytes(6).toString("hex");
const actorId = `hmd-accounting-write-${suffix}`;
const approverId = `hmd-accounting-approve-${suffix}`;
const today = new Date().toISOString().slice(0, 10);
let companyId = 0;
let otherCompanyId = 0;
let cashAccountId = 0;
let expenseAccountId = 0;
let incomeAccountId = 0;
let foreignAccountId = 0;
let isolated: Pool;

const actor = Object.freeze({
  employeeId: actorId,
  authEpoch: "accounting-write-auth-1",
  enrollmentEpoch: "accounting-write-enrollment-1",
  clientId: "hmd-accounting-write-client",
  familyId: "hmd-accounting-write-family",
  resource: "https://hmd-test.invalid/mcp",
});
const approver = Object.freeze({ ...actor, employeeId: approverId, authEpoch: "accounting-approve-auth-1" });

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD accounting mutation tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 12 });
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");
  const createdCompanies = await db
    .insert(companies)
    .values([
      { code: `hmd-accounting-write-${suffix}`, name: `HMD accounting write ${suffix}`, baseCurrency: "USD" },
      { code: `hmd-accounting-foreign-${suffix}`, name: `HMD accounting foreign ${suffix}`, baseCurrency: "USD" },
    ])
    .returning();
  companyId = createdCompanies[0].id;
  otherCompanyId = createdCompanies[1].id;
  const accounts = await db
    .insert(ledgerAccounts)
    .values([
      { companyId, code: `HMD-CASH-${suffix}`, name: "HMD cash", accountType: "Cash", openingBalanceSide: "Dr" },
      {
        companyId,
        code: `HMD-EXPENSE-${suffix}`,
        name: "HMD expense",
        accountType: "Expense",
        openingBalanceSide: "Dr",
      },
      {
        companyId,
        code: `HMD-INCOME-${suffix}`,
        name: "HMD income",
        accountType: "Income",
        openingBalanceSide: "Cr",
      },
      {
        companyId: otherCompanyId,
        code: `HMD-FOREIGN-${suffix}`,
        name: "HMD foreign",
        accountType: "Expense",
        openingBalanceSide: "Dr",
      },
    ])
    .returning();
  cashAccountId = accounts[0].id;
  expenseAccountId = accounts[1].id;
  incomeAccountId = accounts[2].id;
  foreignAccountId = accounts[3].id;
  await db.insert(users).values([
    { id: actorId, username: actorId, password: "synthetic-not-a-login", active: true },
    { id: approverId, username: approverId, password: "synthetic-not-a-login", active: true },
  ]);
  await db.insert(userCompanyRoles).values([
    { userId: actorId, companyId, role: "Admin" },
    { userId: approverId, companyId, role: "Admin" },
  ]);
});

afterAll(async () => {
  if (!isolated) return;
  await isolated.query("DROP TRIGGER IF EXISTS hmd_force_accounting_audit_failure ON hmd_connector_security_audit");
  await isolated.query("DROP FUNCTION IF EXISTS hmd_force_accounting_audit_failure() CASCADE");
  await isolated.end();
});

describe("HMD canonical accounting mutations on PostgreSQL", () => {
  it("posts, reverses and reconciles through exact approval with rollback, replay and read-back", async () => {
    const layer = createPhase8Accounting({
      environment: "isolated",
      productionEnabled: false,
      erpCommit: ERP_COMMIT,
      bindings: createHmdAccountingBindings({ erpCommit: ERP_COMMIT }),
      clock: { now: () => Date.now() },
      crypto: createNodeSecurityCrypto(),
    });
    const registry = buildMcpRegistry(layer.tools, "0.21.0");
    const store = withConcurrentExecution(createPostgresSecurityStore(isolated));
    const operationMap = new Map(registry.operations.map((operation: { id: string }) => [operation.id, operation]));
    const service = createOperationService({
      clock: { now: () => Date.now() },
      crypto: createNodeSecurityCrypto(),
      registry: operationMap,
      policy: {
        allowOperation: async (_context: unknown, current: typeof actor, intent: Intent) =>
          current.employeeId === actorId &&
          intent.companyId === companyId &&
          layer.checkApprovalIntent(current, intent),
        projectRead: async (_context: unknown, _current: typeof actor, intent: Intent, value: unknown) =>
          layer.checkProjection(intent, value, value as Json),
        allowApproval: async (_context: unknown, approverUserId: string) => approverUserId === approverId,
      },
      identityService: {
        assertEnabled: async () => undefined,
        verifyBrowser: async () => approver,
        active: async (_tx: unknown, employeeId: string) => (employeeId === approverId ? approver : actor),
      },
      oauth: {
        authenticate: async (_tx: unknown, token: string) => {
          if (token !== "hmd-accounting-write-token") throw new Error("denied");
          return actor;
        },
        validateActor: async () => actor,
      },
      run: (_name: string, work: (tx: unknown) => Promise<unknown>) => store.transaction(work),
      ttl: { approvalMs: 900_000 },
      allowSelfApproval: false,
    });
    const call = (tool: string, input: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
      registry.call(service, "hmd-accounting-write-token", tool, { companyId, input, ...extra });
    const read = (key: string, input: Record<string, unknown>) => call(`hmd_accounting_${key}`, input);
    const approve = async (key: string, request: Record<string, unknown>, idempotencyKey: string) => {
      const preview = (await call(`hmd_accounting_${key}_preview`, request)).data as {
        previewId: string;
        plan: { request: Record<string, unknown>; effect: Record<string, unknown> };
      };
      const exact = { previewId: preview.previewId, plan: preview.plan };
      const pending = await call(`hmd_accounting_${key}_prepare`, exact, { idempotencyKey });
      const review = await service.reviewApproval(pending.approvalId, "verified-browser-proof");
      await service.decideApproval(
        { approvalId: pending.approvalId, fingerprint: review.fingerprint, decision: "approve" },
        "verified-browser-proof"
      );
      return { exact, approvalId: pending.approvalId, idempotencyKey };
    };
    const execute = (key: string, approved: Awaited<ReturnType<typeof approve>>) =>
      call(`hmd_accounting_${key}_execute`, approved.exact, {
        idempotencyKey: approved.idempotencyKey,
        approvalId: approved.approvalId,
      });
    const approveAndExecute = async (key: string, request: Record<string, unknown>, idempotencyKey: string) => {
      const approved = await approve(key, request, idempotencyKey);
      return execute(key, approved);
    };

    const journalRequest = {
      businessDate: today,
      currency: "USD",
      clientReference: `journal-${suffix}`,
      reason: "Synthetic exact journal approval",
      lines: [
        { targetKind: "ledger", targetId: cashAccountId, side: "debit", amount: "10.00", narration: "Cash" },
        { targetKind: "ledger", targetId: expenseAccountId, side: "credit", amount: "10.00", narration: "Expense" },
      ],
    };
    const foreign = await call("hmd_accounting_journal_post_preview", {
      ...journalRequest,
      clientReference: `foreign-${suffix}`,
      lines: [journalRequest.lines[0], { ...journalRequest.lines[1], targetId: foreignAccountId }],
    });
    expect(foreign.data).toEqual({ status: "blocked", code: "invalid_account" });

    const approvedJournal = await approve("journal_post", journalRequest, `journal-execute-${suffix}`);
    const altered = structuredClone(approvedJournal.exact);
    const alteredLines = altered.plan.request.lines as Array<{ amount: string }>;
    alteredLines[0].amount = "11.00";
    await expect(
      call("hmd_accounting_journal_post_execute", altered, {
        idempotencyKey: approvedJournal.idempotencyKey,
        approvalId: approvedJournal.approvalId,
      })
    ).rejects.toThrow();

    await db
      .update(userCompanyRoles)
      .set({ role: "View Only" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));
    await expect(execute("journal_post", approvedJournal)).rejects.toThrow();
    await db
      .update(userCompanyRoles)
      .set({ role: "Admin" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));

    await isolated.query(`CREATE FUNCTION hmd_force_accounting_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'forced HMD accounting security audit failure'; END $$`);
    await isolated.query(`CREATE TRIGGER hmd_force_accounting_audit_failure BEFORE INSERT ON hmd_connector_security_audit
      FOR EACH ROW EXECUTE FUNCTION hmd_force_accounting_audit_failure()`);
    await expect(execute("journal_post", approvedJournal)).rejects.toThrow(
      "forced HMD accounting security audit failure"
    );
    expect(await db.select().from(vouchers).where(eq(vouchers.companyId, companyId))).toHaveLength(0);
    await isolated.query("DROP TRIGGER hmd_force_accounting_audit_failure ON hmd_connector_security_audit");
    await isolated.query("DROP FUNCTION hmd_force_accounting_audit_failure()");

    const concurrent = await store.race(() => execute("journal_post", approvedJournal));
    expect(concurrent.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(concurrent.filter((result) => result.status === "rejected")).toHaveLength(1);
    const replay = await execute("journal_post", approvedJournal);
    expect(replay.replayed).toBe(true);
    expect(concurrent).toContainEqual(
      expect.objectContaining({
        status: "fulfilled",
        value: expect.objectContaining({ replayed: false, receiptId: replay.receiptId }),
      })
    );
    expect(await db.select({ id: vouchers.id }).from(vouchers).where(eq(vouchers.companyId, companyId))).toHaveLength(
      1
    );
    const [journal] = await db
      .select()
      .from(vouchers)
      .where(and(eq(vouchers.companyId, companyId), eq(vouchers.voucherType, "Journal")))
      .orderBy(desc(vouchers.id))
      .limit(1);
    const journalRead = await read("voucher_read", { voucherId: journal.id });
    expect(journalRead.data).toMatchObject({ total: "10.00", lines: journalRequest.lines });

    await approveAndExecute(
      "receipt_post",
      {
        businessDate: today,
        currency: "USD",
        clientReference: `receipt-${suffix}`,
        reason: "Synthetic exact receipt",
        cashAccountKind: "ledger",
        cashAccountId,
        counterpartKind: "ledger",
        counterpartId: incomeAccountId,
        amount: "20.00",
      },
      `receipt-execute-${suffix}`
    );
    await approveAndExecute(
      "payment_post",
      {
        businessDate: today,
        currency: "USD",
        clientReference: `payment-${suffix}`,
        reason: "Synthetic exact payment",
        cashAccountKind: "ledger",
        cashAccountId,
        counterpartKind: "ledger",
        counterpartId: expenseAccountId,
        amount: "5.00",
      },
      `payment-execute-${suffix}`
    );
    const postedCash = await db
      .select({
        voucherId: vouchers.id,
        voucherType: vouchers.voucherType,
        entryId: voucherEntries.id,
        debit: voucherEntries.debitAmount,
        credit: voucherEntries.creditAmount,
      })
      .from(voucherEntries)
      .innerJoin(vouchers, eq(vouchers.id, voucherEntries.voucherId))
      .where(and(eq(vouchers.companyId, companyId), eq(voucherEntries.ledgerAccountId, cashAccountId)));
    const receiptCash = postedCash.find((row) => row.voucherType === "Receipt");
    expect(receiptCash).toMatchObject({ debit: "20.00", credit: "0.00" });
    expect(postedCash.find((row) => row.voucherType === "Payment")).toMatchObject({
      debit: "0.00",
      credit: "5.00",
    });

    const [statement] = await db
      .insert(accountingCashBankStatements)
      .values({
        companyId,
        accountKind: "ledger",
        accountId: cashAccountId,
        currency: "USD",
        periodStart: today,
        periodEnd: today,
        openingBalance: "0.000000",
        closingBalance: "20.000000",
        fileHash: suffix.padEnd(64, "a"),
        fileName: "synthetic-accounting.csv",
        importedBy: actorId,
      })
      .returning();
    const [statementLine] = await db
      .insert(accountingCashBankStatementLines)
      .values({
        companyId,
        statementId: statement.id,
        rowNumber: 1,
        transactionDate: today,
        amount: "20.000000",
        runningBalance: "20.000000",
        reference: "HMD-MATCH",
        description: "Synthetic connector reconciliation",
      })
      .returning();
    const unmatched = await read("reconciliation_read", { statementLineId: statementLine.id });
    expect(unmatched.data.status).toBe("unmatched");
    await approveAndExecute(
      "reconciliation_match",
      {
        statementLineId: statementLine.id,
        voucherEntryId: requirePresent(receiptCash).entryId,
        expectedRevision: unmatched.data.revision,
        reason: "Synthetic exact reconciliation",
      },
      `match-execute-${suffix}`
    );
    const matched = await read("reconciliation_read", { statementLineId: statementLine.id });
    expect(matched.data).toMatchObject({
      status: "matched",
      voucherEntryId: requirePresent(receiptCash).entryId,
      statementAmount: "20.00",
      entryAmount: "20.00",
    });
    await approveAndExecute(
      "reconciliation_void",
      {
        statementLineId: statementLine.id,
        matchId: matched.data.matchId,
        expectedRevision: matched.data.revision,
        reason: "Synthetic exact reconciliation void",
      },
      `void-execute-${suffix}`
    );
    expect((await read("reconciliation_read", { statementLineId: statementLine.id })).data.status).toBe("unmatched");
    const [voided] = await db
      .select()
      .from(accountingCashBankMatches)
      .where(eq(accountingCashBankMatches.id, matched.data.matchId));
    expect(voided.voidedAt).not.toBeNull();

    await db
      .update(userCompanyRoles)
      .set({ role: "Developer" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));
    await expect(
      call("hmd_accounting_voucher_reverse_preview", {
        voucherId: journal.id,
        expectedRevision: journalRead.data.revision,
        businessDate: today,
        reason: "Developer cannot reverse an accounting voucher",
      })
    ).rejects.toThrow();
    await db
      .update(userCompanyRoles)
      .set({ role: "Admin" })
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actorId)));

    await approveAndExecute(
      "voucher_reverse",
      {
        voucherId: journal.id,
        expectedRevision: journalRead.data.revision,
        businessDate: today,
        reason: "Synthetic exact append-only reversal",
      },
      `reverse-execute-${suffix}`
    );
    const journalRows = await db.select().from(vouchers).where(eq(vouchers.companyId, companyId));
    expect(journalRows).toHaveLength(4);
    expect(journalRows.find((row) => row.id === journal.id)?.deletedAt).toBeNull();
    const reversal = journalRows.find((row) => row.voucherNumber === `REV-${journal.id}`);
    expect(reversal).toBeTruthy();
    const reversalRead = await read("voucher_read", { voucherId: requirePresent(reversal).id });
    expect(reversalRead.data.lines).toEqual([
      { ...journalRequest.lines[0], side: "credit" },
      { ...journalRequest.lines[1], side: "debit" },
    ]);

    const hmdAudits = await db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.companyId, companyId),
          inArray(auditLog.tableName, ["hmd_accounting_posting", "hmd_accounting_reversal"])
        )
      );
    expect(hmdAudits.filter((row) => row.tableName === "hmd_accounting_posting")).toHaveLength(3);
    expect(hmdAudits.filter((row) => row.tableName === "hmd_accounting_reversal")).toHaveLength(1);

    await db.update(companies).set({ displayCurrency: "ZMW" }).where(eq(companies.id, companyId));
    const rateSql =
      "insert into exchange_rates(company_id,from_currency,to_currency,rate,effective_date) values($1,'USD','ZMW',$2,$3) on conflict(company_id,effective_date,from_currency,to_currency) do update set rate=excluded.rate";
    await isolated.query(rateSql, [companyId, "25", today]);
    const fx = {
      businessDate: today,
      currency: "ZMW",
      exchangeRate: "25",
      clientReference: "native-" + suffix,
      reason: "Synthetic approved payment",
      cashAccountKind: "ledger",
      cashAccountId,
      counterpartKind: "ledger",
      counterpartId: expenseAccountId,
      amount: "125.00",
    };
    const approvedFx = await approve("payment_post", fx, "native-payment-" + suffix);
    expect(approvedFx.exact.plan.effect).toMatchObject({
      currency: "ZMW",
      total: "125.00",
      baseTotal: "5.000000",
      exchangeRate: "25",
    });
    await isolated.query(rateSql, [companyId, "26", today]);
    await expect(execute("payment_post", approvedFx)).rejects.toThrow();
    await isolated.query(rateSql, [companyId, "25", today]);
    await execute("payment_post", approvedFx);
    await approveAndExecute(
      "receipt_post",
      { ...fx, counterpartId: incomeAccountId, clientReference: "native-receipt-" + suffix },
      "native-receipt-" + suffix
    );
    const nativeRows = await isolated.query(
      "select transaction_debit_amount,transaction_credit_amount,base_debit_amount,base_credit_amount from voucher_entries where company_id=$1 and transaction_currency='ZMW' and ledger_account_id=$2 order by id",
      [companyId, cashAccountId]
    );
    expect(nativeRows.rows).toMatchObject([
      { transaction_credit_amount: "125.000000", base_credit_amount: "5.000000" },
      { transaction_debit_amount: "125.000000", base_debit_amount: "5.000000" },
    ]);
    for (const [currency, exchangeRate, amount] of [
      ["CDF", "2800", "14000.00"],
      ["CFA", "600", "3000.00"],
      ["XOF", "600", "3000.00"],
      ["EUR", "0.92", "4.60"],
      ["AUD", "1.5", "7.50"],
    ]) {
      await db.update(companies).set({ displayCurrency: currency }).where(eq(companies.id, companyId));
      await db
        .insert(exchangeRates)
        .values({ companyId, fromCurrency: "USD", toCurrency: currency, rate: exchangeRate, effectiveDate: today });
      for (const key of ["payment_post", "receipt_post"]) {
        const clientReference = [key, currency, suffix].join("-");
        const counterpartId = key === "payment_post" ? expenseAccountId : incomeAccountId;
        const request = { ...fx, currency, exchangeRate, amount, clientReference, counterpartId };
        const approved = await approve(key, request, clientReference);
        expect(approved.exact.plan.effect).toMatchObject({
          currency,
          exchangeRate,
          total: amount,
          baseTotal: "5.000000",
        });
        await execute(key, approved);
      }
    }
    await isolated.query(
      `INSERT INTO erp_management_period_events(company_id,revision,locked_through,baseline,snapshot_hash,actor_id,reason)
       VALUES ($1,1,$2,$3::jsonb,$4,$5,'synthetic HMD lock')`,
      [companyId, today, JSON.stringify({ netPosition: "0.00", forUs: "0.00", onUs: "0.00" }), "a".repeat(64), actorId]
    );
    const closed = await call("hmd_accounting_journal_post_preview", {
      ...journalRequest,
      clientReference: `closed-${suffix}`,
    });
    expect(closed.data).toEqual({ status: "blocked", code: "closed_period" });
  });
});
