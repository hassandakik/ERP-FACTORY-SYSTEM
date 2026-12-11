import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { db, pool } from "../server/db";
import { getPartyBalances } from "../server/services/accounting/balances/ledgerBalanceEngine";
import * as schema from "../shared/schema";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const TEST_PREFIX = "phase33bmig";

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let destinationCompanyId: number;
let sequence = 0;

async function makeAccount(companyId: number, label: string): Promise<number> {
  sequence += 1;
  const [account] = await db
    .insert(schema.ledgerAccounts)
    .values({
      companyId,
      code: `P33B${label}${sequence}`.slice(0, 50),
      name: `${TEST_PREFIX} ${label} ${sequence}`,
      accountType: "Asset",
      subType: "Current Asset",
      openingBalance: "0",
      openingBalanceSide: "Dr",
    })
    .returning();
  return account.id;
}

async function makeVoucher(
  companyId: number,
  entries: Array<{ accountId: number; debit: string; credit: string }>,
  label: string
): Promise<number> {
  sequence += 1;
  const [voucher] = await db
    .insert(schema.vouchers)
    .values({
      companyId,
      voucherNumber: `P33B-${label}-${sequence}`,
      voucherType: "Journal",
      voucherDate: "2026-09-17",
      description: `${TEST_PREFIX} ${label}`,
      totalAmount: "100.00",
      currency: "USD",
      optional: false,
    })
    .returning();

  await db.insert(schema.voucherEntries).values(
    entries.map((entry) => ({
      voucherId: voucher.id,
      ledgerAccountId: entry.accountId,
      debitAmount: entry.debit,
      creditAmount: entry.credit,
      narration: `${TEST_PREFIX} ${label}`,
    }))
  );
  return voucher.id;
}

async function accountCompany(accountId: number): Promise<number | null> {
  const [row] = await db
    .select({ companyId: schema.ledgerAccounts.companyId })
    .from(schema.ledgerAccounts)
    .where(eq(schema.ledgerAccounts.id, accountId));
  return row?.companyId ?? null;
}

async function voucherCompany(voucherId: number): Promise<number | null> {
  const [row] = await db
    .select({ companyId: schema.vouchers.companyId })
    .from(schema.vouchers)
    .where(eq(schema.vouchers.id, voucherId));
  return row?.companyId ?? null;
}

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  agent = request.agent(ctx.app);

  const login = await agent.post("/api/auth/login").send({
    username: `${TEST_PREFIX}_testuser`,
    password: "testpassword123",
  });
  expect(login.status).toBe(200);

  const selected = await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId });
  expect(selected.status).toBe(200);

  const [destination] = await db
    .insert(schema.companies)
    .values({
      code: "P33BDEST",
      name: `${TEST_PREFIX}_Destination`,
      companyType: "erp",
      active: true,
      baseCurrency: "USD",
    })
    .returning();
  destinationCompanyId = destination.id;

  await db.insert(schema.userCompanyRoles).values({
    userId: ctx.userId,
    companyId: destinationCompanyId,
    role: "Admin",
  });
}, 120_000);

afterAll(async () => {
  await cleanupTestData(TEST_PREFIX);
  await closeTestServer();
}, 120_000);

describe("Phase 33B account migration accounting routes", () => {
  for (const postWhileAway of [false, true]) {
    it(`temporarily migrates a linked customer ledger and restores ownership (new activity: ${postWhileAway})`, async () => {
      const accountId = await makeAccount(ctx.companyId, "CUSTOMER");
      const [customer] = await db.insert(schema.customers).values({
        companyId: ctx.companyId,
        code: `P33B-CUSTOMER-${accountId}`,
        legalName: `${TEST_PREFIX} linked customer ${accountId}`,
        ledgerAccountId: accountId,
        openingBalance: "0",
      }).returning();
      const readCustomer = async () => (await db.select().from(schema.customers)
        .where(eq(schema.customers.id, customer.id)))[0];
      await makeVoucher(ctx.companyId, [
        { accountId, debit: "100.00", credit: "0" },
        { accountId: ctx.cashAccountId, debit: "0", credit: "100.00" },
      ], "linked-customer-history");
      const payload = { accountIds: [accountId], srcCompanyId: ctx.companyId, destCompanyId: destinationCompanyId };
      const preview = await agent.post("/api/admin/account-migration/preview").send(payload);
      expect(preview.status, preview.text).toBe(200);
      expect(preview.body.grandClosing).toBe(100);

      const execute = await agent.post("/api/admin/account-migration/execute").send(payload);
      expect(execute.status, execute.text).toBe(200);
      expect(execute.body.balances).toContainEqual({
        accountId, sourceClosing: "100.00", destinationClosing: "100.00",
      });
      expect(await readCustomer()).toMatchObject({ companyId: ctx.companyId, ledgerAccountId: null });
      if (postWhileAway) {
        const peer = await makeAccount(destinationCompanyId, "CUSTOMER-PEER");
        await makeVoucher(destinationCompanyId, [
          { accountId, debit: "25.00", credit: "0" },
          { accountId: peer, debit: "0", credit: "25.00" },
        ], "linked-customer-new-activity");
      }
      const undo = await agent.post("/api/admin/account-migration/undo").send({
        accounts: execute.body.accounts,
        movedVoucherIds: execute.body.movedVoucherIds,
        srcCompanyId: ctx.companyId,
        destCompanyId: destinationCompanyId,
      });
      expect(undo.status, undo.text).toBe(200);
      expect(await readCustomer()).toMatchObject({ companyId: ctx.companyId, ledgerAccountId: accountId });
      const restored = await getPartyBalances(db, { companyId: ctx.companyId, kind: "customer", ids: [customer.id] });
      expect(restored.parties[0]?.closing).toBe(postWhileAway ? "125.00" : "100.00");
    }, 60_000);
  }

  it("refuses to detach a customer ledger with an independent customer opening balance", async () => {
    const accountId = await makeAccount(ctx.companyId, "CUSTOMER-OPENING");
    const [customer] = await db.insert(schema.customers).values({
      companyId: ctx.companyId,
      code: `P33B-CUSTOMER-${accountId}`,
      legalName: `${TEST_PREFIX} customer opening ${accountId}`,
      ledgerAccountId: accountId,
      openingBalance: "20.00",
    }).returning();
    const payload = { accountIds: [accountId], srcCompanyId: ctx.companyId, destCompanyId: destinationCompanyId };
    expect((await agent.post("/api/admin/account-migration/preview").send(payload)).status).toBe(409);
    expect((await agent.post("/api/admin/account-migration/execute").send(payload)).status).toBe(409);
    expect(await accountCompany(accountId)).toBe(ctx.companyId);
    const [unchanged] = await db.select().from(schema.customers).where(eq(schema.customers.id, customer.id));
    expect(unchanged?.ledgerAccountId).toBe(accountId);
  }, 60_000);

  it("rejects malformed and same-company migrations before any accounting write", async () => {
    const invalid = await agent.post("/api/admin/account-migration/execute").send({
      accountIds: [],
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(invalid.status).toBe(400);

    const sameCompany = await agent.post("/api/admin/account-migration/execute").send({
      accountIds: [ctx.salesAccountId],
      srcCompanyId: ctx.companyId,
      destCompanyId: ctx.companyId,
    });
    expect(sameCompany.status).toBe(400);
  });

  it("moves an exclusive voucher intact and restores it on exact undo", async () => {
    const migratedAccountId = await makeAccount(ctx.companyId, "EXCLUSIVE");
    const sourceVoucherId = await makeVoucher(
      ctx.companyId,
      [
        { accountId: migratedAccountId, debit: "100.00", credit: "0" },
        { accountId: migratedAccountId, debit: "0", credit: "100.00" },
      ],
      "exclusive-history"
    );

    const execute = await agent.post("/api/admin/account-migration/execute").send({
      accountIds: [migratedAccountId],
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });

    expect(execute.status).toBe(200);
    expect(execute.body).toMatchObject({
      success: true,
      movedVoucherCount: 1,
      sharedVoucherCount: 0,
      splitVoucherCount: 0,
    });
    expect(execute.body.movedVoucherIds).toContain(sourceVoucherId);
    expect(await accountCompany(migratedAccountId)).toBe(destinationCompanyId);
    expect(await voucherCompany(sourceVoucherId)).toBe(destinationCompanyId);

    const undo = await agent.post("/api/admin/account-migration/undo").send({
      accounts: execute.body.accounts,
      movedVoucherIds: execute.body.movedVoucherIds,
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });

    expect(undo.status).toBe(200);
    expect(undo.body).toMatchObject({ success: true, restoredAccountCount: 1 });
    expect(undo.body.roundTrip).not.toBe(true);
    expect(await accountCompany(migratedAccountId)).toBe(ctx.companyId);
    expect(await voucherCompany(sourceVoucherId)).toBe(ctx.companyId);
  }, 60_000);

  it("detaches source-company POS cash-account mappings on execute and restores them on undo", async () => {
    const cashAccountId = await makeAccount(ctx.companyId, "POS-CASH");
    await pool.query(`UPDATE user_company_roles SET cash_account_id = $1 WHERE user_id = $2 AND company_id = $3`, [
      cashAccountId,
      ctx.userId,
      ctx.companyId,
    ]);
    await pool.query(
      `INSERT INTO user_location_cash_accounts (user_id, company_id, location_id, cash_account_id) VALUES ($1, $2, $3, $4)`,
      [ctx.userId, ctx.companyId, ctx.locationId, cashAccountId]
    );
    const controls = async () => ({
      role: (
        await pool.query(`SELECT cash_account_id FROM user_company_roles WHERE user_id = $1 AND company_id = $2`, [
          ctx.userId,
          ctx.companyId,
        ])
      ).rows[0].cash_account_id,
      locations: (
        await pool.query(
          `SELECT location_id FROM user_location_cash_accounts WHERE company_id = $1 AND cash_account_id = $2`,
          [ctx.companyId, cashAccountId]
        )
      ).rows.map((row) => row.location_id),
    });

    const execute = await agent.post("/api/admin/account-migration/execute").send({
      accountIds: [cashAccountId],
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(execute.status, execute.text).toBe(200);
    expect(await accountCompany(cashAccountId)).toBe(destinationCompanyId);
    expect(await controls()).toEqual({ role: null, locations: [] });

    const undo = await agent.post("/api/admin/account-migration/undo").send({
      accounts: execute.body.accounts,
      movedVoucherIds: execute.body.movedVoucherIds,
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(undo.status, undo.text).toBe(200);
    expect(await accountCompany(cashAccountId)).toBe(ctx.companyId);
    expect(await controls()).toEqual({ role: cashAccountId, locations: [ctx.locationId] });
    await pool.query(`UPDATE user_company_roles SET cash_account_id = NULL WHERE user_id = $1 AND company_id = $2`, [
      ctx.userId,
      ctx.companyId,
    ]);
    await pool.query(`DELETE FROM user_location_cash_accounts WHERE cash_account_id = $1`, [cashAccountId]);
  }, 60_000);

  it("refuses a destination company the user cannot access with the canonical access error", async () => {
    const [foreign] = await db
      .insert(schema.companies)
      .values({
        code: "P33BFRGN",
        name: `${TEST_PREFIX}_Foreign`,
        companyType: "erp",
        active: true,
        baseCurrency: "USD",
      })
      .returning();
    const accountId = await makeAccount(ctx.companyId, "NO-ACCESS");
    const refused = await agent.post("/api/admin/account-migration/execute").send({
      accountIds: [accountId],
      srcCompanyId: ctx.companyId,
      destCompanyId: foreign.id,
    });
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBeTruthy();
    expect(JSON.stringify(refused.body)).not.toMatch(/row-level security|violates/i);
    expect(await accountCompany(accountId)).toBe(ctx.companyId);
    await db.delete(schema.companies).where(eq(schema.companies.id, foreign.id));
  }, 60_000);

  it("splits shared history on execute and restores it exactly on ordinary undo", async () => {
    const migratedAccountId = await makeAccount(ctx.companyId, "SPLIT");
    const sourceVoucherId = await makeVoucher(
      ctx.companyId,
      [
        { accountId: migratedAccountId, debit: "100.00", credit: "0" },
        { accountId: ctx.cashAccountId, debit: "0", credit: "100.00" },
      ],
      "shared-history"
    );

    const execute = await agent.post("/api/admin/account-migration/execute").send({
      accountIds: [migratedAccountId],
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });

    expect(execute.status).toBe(200);
    expect(execute.body).toMatchObject({
      success: true,
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
      sharedVoucherCount: 1,
      splitVoucherCount: 1,
    });
    expect(await accountCompany(migratedAccountId)).toBe(destinationCompanyId);
    expect(await voucherCompany(sourceVoucherId)).toBe(ctx.companyId);

    const movedEntry = await pool.query<{ ledger_account_id: number | null }>(
      `SELECT ledger_account_id
         FROM voucher_entries
        WHERE voucher_id = $1
          AND narration = $2
        ORDER BY id
        LIMIT 1`,
      [sourceVoucherId, `${TEST_PREFIX} shared-history`]
    );
    expect(movedEntry.rows[0]?.ledger_account_id).not.toBe(migratedAccountId);

    const undo = await agent.post("/api/admin/account-migration/undo").send({
      accounts: execute.body.accounts,
      movedVoucherIds: execute.body.movedVoucherIds,
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });

    expect(undo.status).toBe(200);
    expect(undo.body).toMatchObject({ success: true, restoredAccountCount: 1 });
    expect(undo.body.roundTrip).not.toBe(true);
    expect(await accountCompany(migratedAccountId)).toBe(ctx.companyId);
    expect(await voucherCompany(sourceVoucherId)).toBe(ctx.companyId);

    const restored = await pool.query<{ ledger_account_id: number | null }>(
      `SELECT ledger_account_id
         FROM voucher_entries
        WHERE voucher_id = $1
          AND narration = $2
        ORDER BY id
        LIMIT 1`,
      [sourceVoucherId, `${TEST_PREFIX} shared-history`]
    );
    expect(restored.rows[0]?.ledger_account_id).toBe(migratedAccountId);
  }, 60_000);

  it("round-trips new exclusive destination-company accounting activity instead of orphaning it", async () => {
    const migratedAccountId = await makeAccount(ctx.companyId, "ROUND");

    const execute = await agent.post("/api/admin/account-migration/execute").send({
      accountIds: [migratedAccountId],
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(execute.status).toBe(200);
    expect(await accountCompany(migratedAccountId)).toBe(destinationCompanyId);

    const postMigrationVoucherId = await makeVoucher(
      destinationCompanyId,
      [
        { accountId: migratedAccountId, debit: "100.00", credit: "0" },
        { accountId: migratedAccountId, debit: "0", credit: "100.00" },
      ],
      "post-migration"
    );

    const undo = await agent.post("/api/admin/account-migration/undo").send({
      accounts: execute.body.accounts,
      movedVoucherIds: execute.body.movedVoucherIds,
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });

    expect(undo.status).toBe(200);
    expect(undo.body).toMatchObject({
      success: true,
      roundTrip: true,
      postMigrationVoucherCount: 1,
      restoredAccountCount: 1,
      movedBackVoucherCount: 1,
      splitBackVoucherCount: 0,
    });
    expect(await accountCompany(migratedAccountId)).toBe(ctx.companyId);
    expect(await voucherCompany(postMigrationVoucherId)).toBe(ctx.companyId);
  }, 60_000);

  it("moves an account back even while the destination company uses it as a POS cash account", async () => {
    const migratedAccountId = await makeAccount(ctx.companyId, "ROUND-POS");
    const execute = await agent.post("/api/admin/account-migration/execute").send({
      accountIds: [migratedAccountId],
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(execute.status, execute.text).toBe(200);
    await makeVoucher(
      destinationCompanyId,
      [
        { accountId: migratedAccountId, debit: "50.00", credit: "0" },
        { accountId: migratedAccountId, debit: "0", credit: "50.00" },
      ],
      "post-migration-pos"
    );
    await pool.query(`UPDATE user_company_roles SET cash_account_id = $1 WHERE user_id = $2 AND company_id = $3`, [
      migratedAccountId,
      ctx.userId,
      destinationCompanyId,
    ]);

    const undo = await agent.post("/api/admin/account-migration/undo").send({
      accounts: execute.body.accounts,
      movedVoucherIds: execute.body.movedVoucherIds,
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(undo.status, undo.text).toBe(200);
    expect(undo.body).toMatchObject({ success: true, roundTrip: true });
    expect(await accountCompany(migratedAccountId)).toBe(ctx.companyId);
    const [role] = (
      await pool.query(`SELECT cash_account_id FROM user_company_roles WHERE user_id = $1 AND company_id = $2`, [
        ctx.userId,
        destinationCompanyId,
      ])
    ).rows;
    expect(role.cash_account_id).toBeNull();
  }, 60_000);

  it("splits shared post-migration activity when moving the account back", async () => {
    const migratedAccountId = await makeAccount(ctx.companyId, "ROUND-SHARED");
    const destinationPeerAccountId = await makeAccount(destinationCompanyId, "DEST-PEER");

    const execute = await agent.post("/api/admin/account-migration/execute").send({
      accountIds: [migratedAccountId],
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(execute.status).toBe(200);

    const postMigrationVoucherId = await makeVoucher(
      destinationCompanyId,
      [
        { accountId: migratedAccountId, debit: "100.00", credit: "0" },
        { accountId: destinationPeerAccountId, debit: "0", credit: "100.00" },
      ],
      "post-migration-shared"
    );

    const undo = await agent.post("/api/admin/account-migration/undo").send({
      accounts: execute.body.accounts,
      movedVoucherIds: execute.body.movedVoucherIds,
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });

    expect(undo.status).toBe(200);
    expect(undo.body).toMatchObject({
      success: true,
      roundTrip: true,
      postMigrationVoucherCount: 1,
      restoredAccountCount: 1,
      movedBackVoucherCount: 0,
      splitBackVoucherCount: 1,
    });
    expect(await accountCompany(migratedAccountId)).toBe(ctx.companyId);
    expect(await voucherCompany(postMigrationVoucherId)).toBe(destinationCompanyId);

    const sourceRows = await pool.query<{ voucher_id: number; company_id: number }>(
      `SELECT ve.voucher_id, v.company_id
         FROM voucher_entries ve
         JOIN vouchers v ON v.id = ve.voucher_id
        WHERE ve.ledger_account_id = $1`,
      [migratedAccountId]
    );
    expect(sourceRows.rows.some((row) => row.company_id === ctx.companyId)).toBe(true);
    expect(sourceRows.rows.some((row) => row.voucher_id === postMigrationVoucherId)).toBe(false);
  }, 60_000);
  it("previews and transfers the exact posted Cr balance when deleted/optional history exists", async () => {
    const migratedAccountId = await makeAccount(ctx.companyId, "GUARANTEE");
    await db
      .update(schema.ledgerAccounts)
      .set({ accountType: "Liability", openingBalanceSide: "Cr" })
      .where(eq(schema.ledgerAccounts.id, migratedAccountId));

    await makeVoucher(
      ctx.companyId,
      [
        { accountId: migratedAccountId, debit: "0", credit: "23700.00" },
        { accountId: ctx.cashAccountId, debit: "23700.00", credit: "0" },
      ],
      "guarantee-23700"
    );
    await makeVoucher(
      ctx.companyId,
      [
        { accountId: migratedAccountId, debit: "0", credit: "1400.00" },
        { accountId: ctx.cashAccountId, debit: "1400.00", credit: "0" },
      ],
      "guarantee-1400"
    );
    const deletedVoucherId = await makeVoucher(
      ctx.companyId,
      [
        { accountId: migratedAccountId, debit: "19400.00", credit: "0" },
        { accountId: ctx.cashAccountId, debit: "0", credit: "19400.00" },
      ],
      "historical-deleted"
    );
    await db
      .update(schema.vouchers)
      .set({ deletedAt: new Date("2026-09-19T12:00:00.000Z") })
      .where(eq(schema.vouchers.id, deletedVoucherId));
    const optionalVoucherId = await makeVoucher(
      ctx.companyId,
      [
        { accountId: migratedAccountId, debit: "300.00", credit: "0" },
        { accountId: ctx.cashAccountId, debit: "0", credit: "300.00" },
      ],
      "historical-optional"
    );
    await db.update(schema.vouchers).set({ optional: true }).where(eq(schema.vouchers.id, optionalVoucherId));

    const source = await getPartyBalances(db, {
      companyId: ctx.companyId,
      kind: "ledger",
      ids: [migratedAccountId],
    });
    expect(source.parties[0]?.closing).toBe("-25100.00");

    const preview = await agent.post("/api/admin/account-migration/preview").send({
      accountIds: [migratedAccountId],
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({
      grandTotalEntries: 2,
      grandHistoryEntries: 4,
      grandClosing: -25100,
    });
    expect(preview.body.accounts[0]).toMatchObject({
      entryCount: 4,
      postedEntryCount: 2,
      closingBalance: -25100,
    });

    const execute = await agent.post("/api/admin/account-migration/execute").send({
      accountIds: [migratedAccountId],
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(execute.status).toBe(200);
    expect(execute.body.balances).toContainEqual({
      accountId: migratedAccountId,
      sourceClosing: "-25100.00",
      destinationClosing: "-25100.00",
    });

    const destination = await getPartyBalances(db, {
      companyId: destinationCompanyId,
      kind: "ledger",
      ids: [migratedAccountId],
    });
    expect(destination.parties[0]?.closing).toBe("-25100.00");

    const copiedHistorical = await pool.query<{
      deleted_at: Date | null;
      optional: boolean;
      debit_amount: string;
    }>(
      `SELECT v.deleted_at, v.optional, ve.debit_amount
         FROM vouchers v
         JOIN voucher_entries ve ON ve.voucher_id = v.id
        WHERE v.company_id = $1 AND ve.ledger_account_id = $2
          AND ve.debit_amount <> '0'`,
      [destinationCompanyId, migratedAccountId]
    );
    expect(copiedHistorical.rows).toHaveLength(2);
    expect(copiedHistorical.rows.some((row) => row.debit_amount === "19400.00" && row.deleted_at !== null)).toBe(true);
    expect(copiedHistorical.rows.some((row) => row.debit_amount === "300.00" && row.optional)).toBe(true);

    const undo = await agent.post("/api/admin/account-migration/undo").send({
      accounts: execute.body.accounts,
      movedVoucherIds: execute.body.movedVoucherIds,
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(undo.status).toBe(200);
    const restored = await getPartyBalances(db, {
      companyId: ctx.companyId,
      kind: "ledger",
      ids: [migratedAccountId],
    });
    expect(restored.parties[0]?.closing).toBe("-25100.00");
  }, 60_000);

  it("preserves opening-only credit balances during migration", async () => {
    const accountId = await makeAccount(ctx.companyId, "OPENING-CREDIT");
    await db
      .update(schema.ledgerAccounts)
      .set({ accountType: "Liability", openingBalance: "125.50", openingBalanceSide: "Cr" })
      .where(eq(schema.ledgerAccounts.id, accountId));

    const preview = await agent.post("/api/admin/account-migration/preview").send({
      accountIds: [accountId],
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({ grandTotalEntries: 0, grandClosing: -125.5 });

    const execute = await agent.post("/api/admin/account-migration/execute").send({
      accountIds: [accountId],
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(execute.status).toBe(200);
    expect(execute.body.balances).toContainEqual({
      accountId,
      sourceClosing: "-125.50",
      destinationClosing: "-125.50",
    });
  }, 60_000);
  it("lists an active migration for moving back until it is undone, and restores a renamed code", async () => {
    const migratedAccountId = await makeAccount(ctx.companyId, "PEND");
    const [{ code }] = await db
      .select({ code: schema.ledgerAccounts.code })
      .from(schema.ledgerAccounts)
      .where(eq(schema.ledgerAccounts.id, migratedAccountId));
    // The destination already uses the code, so the migrated account is renamed there.
    await db.insert(schema.ledgerAccounts).values({
      companyId: destinationCompanyId,
      code,
      name: `${TEST_PREFIX} destination owner of ${code}`,
      accountType: "Asset",
      openingBalance: "0",
      openingBalanceSide: "Dr",
    });

    const execute = await agent.post("/api/admin/account-migration/execute").send({
      accountIds: [migratedAccountId],
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(execute.status, execute.text).toBe(200);
    const [{ moved }] = await db
      .select({ moved: schema.ledgerAccounts.code })
      .from(schema.ledgerAccounts)
      .where(eq(schema.ledgerAccounts.id, migratedAccountId));
    expect(moved).not.toBe(code);

    const pending = await agent.get("/api/admin/account-migration/pending");
    expect(pending.status, pending.text).toBe(200);
    const entry = pending.body.find((row: { accountIds: number[] }) => row.accountIds.includes(migratedAccountId));
    expect(entry).toMatchObject({
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
      accounts: [{ accountId: migratedAccountId, originalCode: code, finalCode: moved }],
    });

    await makeVoucher(
      destinationCompanyId,
      [
        { accountId: migratedAccountId, debit: "10.00", credit: "0" },
        { accountId: migratedAccountId, debit: "0", credit: "10.00" },
      ],
      "pending-activity"
    );
    const undo = await agent.post("/api/admin/account-migration/undo").send({
      accounts: entry.accounts,
      movedVoucherIds: entry.movedVoucherIds,
      srcCompanyId: ctx.companyId,
      destCompanyId: destinationCompanyId,
    });
    expect(undo.status, undo.text).toBe(200);
    expect(undo.body).toMatchObject({ roundTrip: true });
    const [restored] = await db
      .select({ code: schema.ledgerAccounts.code, companyId: schema.ledgerAccounts.companyId })
      .from(schema.ledgerAccounts)
      .where(eq(schema.ledgerAccounts.id, migratedAccountId));
    expect(restored).toEqual({ code, companyId: ctx.companyId });
    const after = await agent.get("/api/admin/account-migration/pending");
    expect(after.body.some((row: { accountIds: number[] }) => row.accountIds.includes(migratedAccountId))).toBe(false);
  }, 60_000);

  it("reads another member company's live ledgers for an Admin, and refuses non-members", async () => {
    const live = await makeAccount(destinationCompanyId, "READ");
    const removed = await makeAccount(destinationCompanyId, "GONE");
    await db.update(schema.ledgerAccounts).set({ deletedAt: new Date() }).where(eq(schema.ledgerAccounts.id, removed));

    const read = await agent.get(`/api/admin/account-migration/accounts/${destinationCompanyId}`);
    expect(read.status, read.text).toBe(200);
    const ids = read.body.map((account: { id: number }) => account.id);
    expect(ids).toContain(live);
    expect(ids).not.toContain(removed);
    expect(read.body.every((account: { companyId: number }) => account.companyId === destinationCompanyId)).toBe(true);

    const [stranger] = await db
      .insert(schema.companies)
      .values({ code: "P33BSTRG", name: `${TEST_PREFIX}_Stranger`, companyType: "erp", active: true })
      .returning();
    const refused = await agent.get(`/api/admin/account-migration/accounts/${stranger.id}`);
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.status).toBeLessThan(500);
    expect((await agent.get("/api/admin/account-migration/accounts/abc")).status).toBe(400);
  });
});
