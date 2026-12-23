import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { createHmdAccountingReadBindings } from "../server/services/hmdConnector/accountingReadBindings";
import {
  accountingCashBankMatches,
  accountingCashBankStatementLines,
  accountingCashBankStatements,
  companies,
  exchangeRates,
  ledgerAccounts,
  roleFeaturePermissions,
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
const actorId = `hmd-accounting-read-${suffix}`;
let companyId = 0;
let otherCompanyId = 0;
let cashAccountId = 0;
let expenseAccountId = 0;
let firstVoucherId = 0;
let otherVoucherId = 0;
let statementLineId = 0;
let isolated: Pool;

const actor = Object.freeze({
  employeeId: actorId,
  authEpoch: "accounting-read-auth-1",
  enrollmentEpoch: "accounting-read-enrollment-1",
  clientId: "hmd-accounting-read-client",
  familyId: "hmd-accounting-read-family",
  resource: "https://hmd-test.invalid/mcp",
});

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD accounting read tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 8 });
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");

  const createdCompanies = await db
    .insert(companies)
    .values([
      { code: `hmd-accounting-${suffix}`, name: `HMD accounting synthetic ${suffix}`, baseCurrency: "USD" },
      { code: `hmd-accounting-other-${suffix}`, name: `HMD accounting other ${suffix}`, baseCurrency: "USD" },
    ])
    .returning();
  companyId = createdCompanies[0].id;
  otherCompanyId = createdCompanies[1].id;
  const accounts = await db
    .insert(ledgerAccounts)
    .values([
      {
        companyId,
        code: `HMD-CASH-${suffix}`,
        name: "HMD synthetic cash",
        accountType: "Cash",
        openingBalance: "0.00",
        openingBalanceSide: "Dr",
      },
      {
        companyId,
        code: `HMD-EXP-${suffix}`,
        name: "HMD synthetic expense",
        accountType: "Expense",
        openingBalance: "0.00",
        openingBalanceSide: "Dr",
      },
    ])
    .returning();
  cashAccountId = accounts[0].id;
  expenseAccountId = accounts[1].id;

  const createdVouchers = await db
    .insert(vouchers)
    .values([
      {
        companyId,
        voucherNumber: `HMD-ACC-1-${suffix}`,
        voucherType: "Journal",
        voucherDate: "2026-02-10",
        effectiveDate: "2026-02-10",
        description: "Synthetic connector accounting evidence",
        totalAmount: "25.00",
        currency: "USD",
        sourceModule: "ERP",
      },
      {
        companyId,
        voucherNumber: `HMD-ACC-2-${suffix}`,
        voucherType: "Journal",
        voucherDate: "2026-02-11",
        effectiveDate: "2026-02-11",
        description: "Synthetic connector pagination evidence",
        totalAmount: "5.00",
        currency: "USD",
        sourceModule: "ERP",
      },
      {
        companyId: otherCompanyId,
        voucherNumber: `HMD-ACC-OTHER-${suffix}`,
        voucherType: "Journal",
        voucherDate: "2026-02-10",
        totalAmount: "9.00",
        currency: "USD",
        sourceModule: "ERP",
      },
    ])
    .returning();
  firstVoucherId = createdVouchers[0].id;
  otherVoucherId = createdVouchers[2].id;
  const entries = await db
    .insert(voucherEntries)
    .values([
      {
        voucherId: firstVoucherId,
        ledgerAccountId: cashAccountId,
        debitAmount: "25.00",
        creditAmount: "0.00",
        narration: "Cash evidence",
      },
      {
        voucherId: firstVoucherId,
        ledgerAccountId: expenseAccountId,
        debitAmount: "0.00",
        creditAmount: "25.00",
        narration: "Expense evidence",
      },
      {
        voucherId: createdVouchers[1].id,
        ledgerAccountId: cashAccountId,
        debitAmount: "5.00",
        creditAmount: "0.00",
        narration: "Cash page two",
      },
      {
        voucherId: createdVouchers[1].id,
        ledgerAccountId: expenseAccountId,
        debitAmount: "0.00",
        creditAmount: "5.00",
        narration: "Expense page two",
      },
    ])
    .returning();

  await db.insert(exchangeRates).values({
    companyId,
    fromCurrency: "USD",
    toCurrency: "EUR",
    rate: "0.920000",
    effectiveDate: "2026-02-01",
  });
  const pair = { companyId, fromCurrency: "EUR", toCurrency: "CDF", effectiveDate: "2026-02-10", rate: "3123.456789" };
  await db
    .insert(exchangeRates)
    .values([
      pair,
      { ...pair, companyId: otherCompanyId, rate: "99" },
      { ...pair, effectiveDate: "2026-03-01", rate: "3200" },
    ]);
  const [statement] = await db
    .insert(accountingCashBankStatements)
    .values({
      companyId,
      accountKind: "ledger",
      accountId: cashAccountId,
      currency: "USD",
      periodStart: "2026-02-01",
      periodEnd: "2026-02-10",
      openingBalance: "0.000000",
      closingBalance: "25.000000",
      fileHash: "a".repeat(64),
      fileName: "synthetic.csv",
      importedBy: actorId,
    })
    .returning();
  const [statementLine] = await db
    .insert(accountingCashBankStatementLines)
    .values({
      companyId,
      statementId: statement.id,
      rowNumber: 1,
      transactionDate: "2026-02-10",
      amount: "25.000000",
      runningBalance: "25.000000",
      reference: "HMD-SYNTHETIC",
      description: "Synthetic matched statement line",
    })
    .returning();
  statementLineId = statementLine.id;
  await db.insert(accountingCashBankMatches).values({
    companyId,
    statementLineId,
    voucherEntryId: entries[0].id,
    matchedOn: "2026-02-10",
    matchedBy: actorId,
    reason: "Synthetic connector read evidence",
  });

  await db.insert(users).values({ id: actorId, username: actorId, password: "synthetic-not-a-login", active: true });
  await db.insert(userCompanyRoles).values({ userId: actorId, companyId, role: "Normal User" });
  await db
    .insert(roleFeaturePermissions)
    .values(
      [
        "mod_accounting",
        "fld_account_balances",
        "fld_bank_balance",
        "fld_customer_balance",
        "fld_supplier_balance",
      ].map((featureKey) => ({ companyId, role: "Normal User", featureKey, enabled: true }))
    );
});

afterAll(async () => {
  if (isolated) await isolated.end();
});

describe("HMD canonical accounting reads on PostgreSQL", () => {
  it("reads five canonical accounting surfaces through the public connector and fails closed on scope/revocation", async () => {
    const layer = createPhase8Accounting({
      environment: "isolated",
      productionEnabled: false,
      erpCommit: ERP_COMMIT,
      bindings: createHmdAccountingReadBindings({ erpCommit: ERP_COMMIT }),
      clock: { now: () => Date.now() },
      crypto: createNodeSecurityCrypto(),
    });
    const registry = buildMcpRegistry(layer.tools, "0.20.0");
    const store = createPostgresSecurityStore(isolated);
    const operationMap = new Map(registry.operations.map((operation: { id: string }) => [operation.id, operation]));
    const service = createOperationService({
      clock: { now: () => Date.now() },
      crypto: createNodeSecurityCrypto(),
      registry: operationMap,
      policy: {
        allowOperation: async (_context: unknown, current: typeof actor, intent: Intent) =>
          current.employeeId === actorId && layer.checkApprovalIntent(current, intent),
        projectRead: async (_context: unknown, _current: typeof actor, intent: Intent, value: unknown) =>
          layer.checkProjection(intent, value, value as Json),
        allowApproval: async () => false,
      },
      identityService: {
        assertEnabled: async () => undefined,
        verifyBrowser: async () => actor,
        active: async () => actor,
      },
      oauth: {
        authenticate: async (_tx: unknown, token: string) => {
          if (token !== "hmd-accounting-read-token") throw new Error("denied");
          return actor;
        },
        validateActor: async () => actor,
      },
      run: (_name: string, work: (tx: unknown) => Promise<unknown>) => store.transaction(work),
      ttl: { approvalMs: 900_000 },
      allowSelfApproval: false,
    });
    const read = (tool: string, targetCompanyId: number, input: Record<string, unknown>) =>
      registry.call(service, "hmd-accounting-read-token", tool, { companyId: targetCompanyId, input });

    const firstPage = await read("hmd_accounting_statement", companyId, {
      targetKind: "ledger",
      targetId: cashAccountId,
      from: "2026-02-01",
      to: "2026-02-28",
      offset: 0,
      limit: 1,
    });
    expect(firstPage.data).toMatchObject({
      pageOpening: "0.00",
      pageClosing: "25.00",
      hasMore: true,
      rows: [{ voucherId: firstVoucherId, debit: "25.00", credit: "0.00", runningBalance: "25.00" }],
    });
    const secondPage = await read("hmd_accounting_statement", companyId, {
      targetKind: "ledger",
      targetId: cashAccountId,
      from: "2026-02-01",
      to: "2026-02-28",
      offset: 1,
      limit: 1,
    });
    expect(secondPage.data).toMatchObject({
      pageOpening: "25.00",
      pageClosing: "30.00",
      hasMore: false,
      rows: [{ debit: "5.00", credit: "0.00", runningBalance: "30.00" }],
    });

    const trial = await read("hmd_accounting_trial_balance", companyId, { asOf: "2026-02-28" });
    expect(trial.data).toMatchObject({ complete: true, balanced: true, difference: "0.00" });
    expect(trial.data.totals).toMatchObject({ periodDebit: "30.00", periodCredit: "30.00" });

    const voucher = await read("hmd_accounting_voucher_read", companyId, { voucherId: firstVoucherId });
    expect(voucher.data).toMatchObject({
      voucherId: firstVoucherId,
      voucherType: "Journal",
      status: "posted",
      total: "25.00",
      lines: [
        { targetKind: "ledger", targetId: cashAccountId, side: "debit", amount: "25.00" },
        { targetKind: "ledger", targetId: expenseAccountId, side: "credit", amount: "25.00" },
      ],
    });
    await expect(read("hmd_accounting_voucher_read", companyId, { voucherId: otherVoucherId })).rejects.toThrow();
    await expect(read("hmd_accounting_voucher_read", otherCompanyId, { voucherId: otherVoucherId })).rejects.toThrow();

    const fx = await read("hmd_accounting_fx_rate_read", companyId, {
      fromCurrency: "USD",
      toCurrency: "EUR",
      asOf: "2026-02-28",
    });
    expect(fx.data).toMatchObject({ effectiveDate: "2026-02-01", rate: "0.92" });

    const cross = { fromCurrency: "EUR", toCurrency: "CDF", asOf: "2026-02-28" };
    const recorded = await read("hmd_accounting_fx_rate_read", companyId, cross);
    expect(recorded.data).toMatchObject({ ...cross, rate: "3123.456789", effectiveDate: "2026-02-10" });
    await expect(
      read("hmd_accounting_fx_rate_read", companyId, { ...cross, fromCurrency: "CDF", toCurrency: "EUR" })
    ).rejects.toThrow();
    await expect(read("hmd_accounting_fx_rate_read", companyId, { ...cross, asOf: "2026-02-09" })).rejects.toThrow();
    const reconciliation = await read("hmd_accounting_reconciliation_read", companyId, { statementLineId });
    expect(reconciliation.data).toMatchObject({
      statementLineId,
      accountKind: "ledger",
      accountId: cashAccountId,
      currency: "USD",
      statementAmount: "25.00",
      status: "matched",
      voucherId: firstVoucherId,
      entryAmount: "25.00",
      entryCurrency: "USD",
      entryLive: true,
    });

    await db
      .update(roleFeaturePermissions)
      .set({ enabled: false })
      .where(
        and(
          eq(roleFeaturePermissions.companyId, companyId),
          eq(roleFeaturePermissions.role, "Normal User"),
          eq(roleFeaturePermissions.featureKey, "fld_bank_balance")
        )
      );
    await expect(read("hmd_accounting_trial_balance", companyId, { asOf: "2026-02-28" })).rejects.toThrow();
    await expect(read("hmd_accounting_voucher_read", companyId, { voucherId: firstVoucherId })).rejects.toThrow();
    await expect(read("hmd_accounting_reconciliation_read", companyId, { statementLineId })).rejects.toThrow();
    await expect(
      read("hmd_accounting_statement", companyId, {
        targetKind: "ledger",
        targetId: cashAccountId,
        from: "2026-02-01",
        to: "2026-02-28",
        offset: 0,
        limit: 10,
      })
    ).resolves.toBeTruthy();
    await expect(
      read("hmd_accounting_fx_rate_read", companyId, {
        fromCurrency: "USD",
        toCurrency: "EUR",
        asOf: "2026-02-28",
      })
    ).resolves.toBeTruthy();
    await db
      .update(roleFeaturePermissions)
      .set({ enabled: true })
      .where(
        and(
          eq(roleFeaturePermissions.companyId, companyId),
          eq(roleFeaturePermissions.role, "Normal User"),
          eq(roleFeaturePermissions.featureKey, "fld_bank_balance")
        )
      );

    await db
      .update(roleFeaturePermissions)
      .set({ enabled: false })
      .where(
        and(
          eq(roleFeaturePermissions.companyId, companyId),
          eq(roleFeaturePermissions.role, "Normal User"),
          eq(roleFeaturePermissions.featureKey, "mod_accounting")
        )
      );
    await expect(
      read("hmd_accounting_statement", companyId, {
        targetKind: "ledger",
        targetId: cashAccountId,
        from: "2026-02-01",
        to: "2026-02-28",
        offset: 0,
        limit: 10,
      })
    ).rejects.toThrow();
    await expect(read("hmd_accounting_trial_balance", companyId, { asOf: "2026-02-28" })).rejects.toThrow();
    await expect(read("hmd_accounting_voucher_read", companyId, { voucherId: firstVoucherId })).rejects.toThrow();
    await expect(
      read("hmd_accounting_fx_rate_read", companyId, {
        fromCurrency: "USD",
        toCurrency: "EUR",
        asOf: "2026-02-28",
      })
    ).rejects.toThrow();
    await expect(read("hmd_accounting_reconciliation_read", companyId, { statementLineId })).rejects.toThrow();
  });
});
