import { and, eq, sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../server/db";
import { createStockTransferTx } from "../server/services/inventory/createStockTransfer";
import { changeStockTransferChargeLifecycleTx } from "../server/services/inventory/stock-transfer-charges/stockTransferChargeLifecycle";
import { applyChargedTransferPostingTx } from "../server/routes/fiscal-transfers/stockTransferChargeRequest";
import { normalizeStockTransferCharges } from "../server/services/inventory/stockTransferChargePosting";
import { postPaymentReceiptVoucherTx } from "../server/services/accounting/payment-receipt-voucher-posting/paymentReceiptVoucherPosting";
import { calculateHistoricalLocationInventory } from "../server/routes/helpers/calculateHistoricalLocationInventory";
import { assertExactReversalAllowedTx } from "../server/services/accounting/voucherReversal";
import * as s from "../shared/schema";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const prefix = "stchargephase3";
const date = "2026-12-19";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
const rolledBack = new Error("roll back the disposable test transaction");

beforeAll(async () => {
  ctx = await seedTestData(prefix);
  agent = request.agent(ctx.app);
  expect(
    (await agent.post("/api/auth/login").send({ username: `${prefix}_testuser`, password: "testpassword123" })).status
  ).toBe(200);
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
}, 120000);

afterAll(async () => {
  if (ctx) await cleanupTestData(prefix);
  closeTestServer();
});

function requestNumbers() {
  return {
    companyId: ctx.companyId,
    sourceLocationId: ctx.locationId,
    destinationLocationId: ctx.location2Id,
    resolvedHeaderSourceId: ctx.locationId,
    items: [{ sourceLocationId: ctx.locationId, stockItemId: ctx.stockItemIds[0], quantity: "3" }],
    requestId: "charge-posting-test",
    effectiveDate: date,
    notes: "Fixture transfer",
    optional: false,
    allowNegativeInventory: false,
    requireNonnegativeDestination: true,
    actorUserId: ctx.userId,
    workflowOrigin: "stock_transfer_order" as const,
  };
}

async function repopulate(tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) {
  const input = requestNumbers();
  const stockItemId = input.items[0].stockItemId;
  await tx.update(s.stockItems).set({ uom: "BL" }).where(eq(s.stockItems.id, stockItemId));
  await tx
    .delete(s.inventory)
    .where(and(eq(s.inventory.companyId, ctx.companyId), eq(s.inventory.stockItemId, stockItemId)));
  await tx.insert(s.inventory).values([
    {
      companyId: ctx.companyId,
      locationId: ctx.locationId,
      stockItemId,
      quantity: "10",
      averageRate: "30",
      totalValue: "300",
    },
    {
      companyId: ctx.companyId,
      locationId: ctx.location2Id,
      stockItemId,
      quantity: "2",
      averageRate: "10",
      totalValue: "20",
    },
  ]);
  const accounts = await tx
    .insert(s.ledgerAccounts)
    .values([
      { companyId: ctx.companyId, code: "INVENTORY", name: "Inventory", accountType: "Asset" },
      { companyId: ctx.companyId, code: "FREIGHT-LOAN", name: "Freight Loan", accountType: "Loans" },
      { companyId: ctx.companyId, code: "CASH-TEST", name: "Test Cash", accountType: "Cash" },
    ])
    .returning();
  const [control, creditor, cash] = accounts;
  const data = {
    actor: {
      userId: ctx.userId,
      companyId: ctx.companyId,
      role: "Admin",
      developerBypass: false,
      assignedLocationId: null,
      cashAccountId: null,
      posStation: null,
      canSellNegativeStock: false,
      posViewOnly: false,
      daybookEditDays: 30,
      canAccessCustomers: true,
      canDeleteRecords: false,
    },
    draft: false,
    sourceLines: input.items,
    fingerprint: "test-original-request",
    charges: normalizeStockTransferCharges([
      {
        description: "Transport",
        debitAccountId: control.id,
        creditAccountId: creditor.id,
        amount: "4",
        currency: "USD",
        fxRateToUsd: "1",
      },
      {
        description: "Loading",
        debitAccountId: control.id,
        creditAccountId: creditor.id,
        amount: "2",
        currency: "EUR",
        fxRateToUsd: "1.5",
      },
    ]),
  };
  return { input, data, stockItemId, control, creditor, cash };
}

describe("Stock Transfer Order charge posting", () => {
  it("posts conserved stock and cents-exact amounts owed, replays once, and leaves costs unchanged on partial payment", async () => {
    await expect(
      db.transaction(async (tx) => {
        const { input, data, stockItemId, control, creditor, cash } = await repopulate(tx);
        const created = await createStockTransferTx(tx, input);
        const posted = await applyChargedTransferPostingTx(tx, created, data, date, ctx.location2Id);
        const journal = posted.transfer.chargeVoucherId;
        expect(journal).toEqual(expect.any(Number));
        const balances = () =>
          tx
            .select({
              locationId: s.inventory.locationId,
              quantity: s.inventory.quantity,
              value: s.inventory.totalValue,
              rate: s.inventory.averageRate,
            })
            .from(s.inventory)
            .where(and(eq(s.inventory.companyId, ctx.companyId), eq(s.inventory.stockItemId, stockItemId)))
            .orderBy(s.inventory.locationId);
        expect(await balances()).toMatchObject([
          { quantity: "7.000", value: "210.00", rate: "30.0000000" },
          { quantity: "5.000", value: "117.00", rate: "23.4000000" },
        ]);
        const entries = await tx.select().from(s.voucherEntries).where(eq(s.voucherEntries.voucherId, journal!));
        expect(
          entries.map((entry) => [entry.ledgerAccountId, Number(entry.debitAmount), Number(entry.creditAmount)])
        ).toEqual([
          [control.id, 7, 0],
          [creditor.id, 0, 4],
          [creditor.id, 0, 3],
        ]);
        expect(
          (
            await tx
              .select()
              .from(s.inventoryValueMovements)
              .where(eq(s.inventoryValueMovements.sourceId, String(posted.transfer.id)))
          ).some((row) => row.sourceType === "stock-transfer-order-charges" && row.valueDelta === "7.00")
        ).toBe(true);
        const replay = await applyChargedTransferPostingTx(
          tx,
          await createStockTransferTx(tx, input),
          data,
          date,
          ctx.location2Id
        );
        expect(replay.replayed).toBe(true);
        expect(replay.transfer.chargeVoucherId).toBe(journal);
        await expect(
          applyChargedTransferPostingTx(tx, replay, { ...data, fingerprint: "changed" }, date, ctx.location2Id)
        ).rejects.toThrow("already used");
        const asOf = await calculateHistoricalLocationInventory(ctx.location2Id, ctx.companyId, "2026-12-18", tx);
        const earlier = asOf.find((item) => item.stockItemId === stockItemId);
        expect(Number(earlier?.quantity)).toBe(2);
        expect(Number(earlier?.totalValue)).toBe(20);
        const before = await balances();
        const paid = await postPaymentReceiptVoucherTx(tx, {
          companyId: ctx.companyId,
          voucherType: "Payment",
          voucherDate: date,
          paymentAccountType: "ledger",
          paymentAccountId: cash.id,
          entries: [{ accountType: "ledger", accountId: creditor.id, amount: "2.50" }],
          notes: "Partial payment of transfer charge",
          optional: false,
          currency: "USD",
          exchangeRate: null,
          effectiveDate: null,
          sourceId: "charge-test-payment",
          actor: { userId: ctx.userId, username: prefix },
          reason: "Test partial payment",
        });
        expect(
          paid.entries.map((entry) => [entry.ledgerAccountId, Number(entry.debitAmount), Number(entry.creditAmount)])
        ).toEqual(
          expect.arrayContaining([
            [creditor.id, 2.5, 0],
            [cash.id, 0, 2.5],
          ])
        );
        expect(await balances()).toEqual(before);
        await expect(assertExactReversalAllowedTx(tx, ctx.companyId, journal!)).rejects.toThrow("together");
        await expect(
          tx.transaction(async (nested) =>
            nested.execute(sql`UPDATE vouchers SET description='illicit' WHERE id=${journal}`)
          )
        ).rejects.toMatchObject({
          cause: expect.objectContaining({ constraint: "stock_transfer_charge_posting_locked" }),
        });
        throw rolledBack;
      })
    ).rejects.toBe(rolledBack);
  });

  it("rolls the stock and document back when an invalid creditor prevents the journal", async () => {
    await expect(
      db.transaction(async (tx) => {
        const { input, data, cash } = await repopulate(tx);
        const created = await createStockTransferTx(tx, input);
        await applyChargedTransferPostingTx(
          tx,
          created,
          { ...data, charges: data.charges.map((charge) => ({ ...charge, creditAccountId: cash.id })) },
          date,
          ctx.location2Id
        );
      })
    ).rejects.toThrow("active liability");
    expect(await db.select().from(s.vouchers).where(eq(s.vouchers.companyId, ctx.companyId))).toHaveLength(0);
  });

  it("refuses a charge on the ordinary or optional route before stock moves", async () => {
    const body = {
      ...requestNumbers(),
      charges: [
        {
          description: "Transport",
          debitAccountId: 1,
          creditAccountId: 2,
          amount: "4",
          currency: "USD",
          fxRateToUsd: "1",
        },
      ],
      clientRequestId: "phase3-api-test",
    };
    const { items, destinationLocationId, charges, clientRequestId } = body;
    const payload = { items, destinationLocationId, charges, clientRequestId };
    expect((await agent.post("/api/stock-transfers").send(payload)).status).toBe(400);
    expect((await agent.post("/api/stock-transfer-orders").send({ ...payload, optional: true })).status).toBe(400);
  });
});

describe("charged transfer lifecycle", () => {
  it("saves a durable optional order, finalizes it once, revises the charge and reverses stock and accounting", async () => {
    await expect(
      db.transaction(async (tx) => {
        const { input, data, stockItemId, creditor } = await repopulate(tx);
        const created = await createStockTransferTx(tx, { ...input, optional: true });
        const draft = await applyChargedTransferPostingTx(tx, created, { ...data, draft: true }, date, ctx.location2Id);
        expect(draft.transfer.chargeLifecycle).toMatchObject({ status: "draft", revision: 1 });
        const context = { companyId: ctx.companyId, userId: ctx.userId, transferId: draft.transfer.id, date };
        const values = async () =>
          await tx
            .select({ quantity: s.inventory.quantity, value: s.inventory.totalValue })
            .from(s.inventory)
            .where(and(eq(s.inventory.companyId, ctx.companyId), eq(s.inventory.stockItemId, stockItemId)))
            .orderBy(s.inventory.locationId);
        const opening = await values();
        expect(opening).toEqual([
          { quantity: "10.000", value: "300.00" },
          { quantity: "2.000", value: "20.00" },
        ]);
        expect(await tx.select().from(s.vouchers).where(eq(s.vouchers.companyId, ctx.companyId))).toHaveLength(1);
        await expect(
          tx.transaction(async (nested) =>
            nested.update(s.vouchers).set({ optional: false }).where(eq(s.vouchers.id, draft.newVoucher.id))
          )
        ).rejects.toThrow();
        const finalize = {
          ...context,
          action: "finalize" as const,
          expectedRevision: 1,
          requestId: "finalize",
          digest: "finalize",
        };
        const posted = await changeStockTransferChargeLifecycleTx(tx, finalize);
        expect(posted).toMatchObject({ status: "posted", revision: 2, journalId: expect.any(Number) });
        expect(await changeStockTransferChargeLifecycleTx(tx, finalize)).toMatchObject({ replayed: true, revision: 2 });
        expect(await values()).toEqual([
          { quantity: "7.000", value: "210.00" },
          { quantity: "5.000", value: "117.00" },
        ]);
        const changed = await changeStockTransferChargeLifecycleTx(tx, {
          ...context,
          action: "revise",
          expectedRevision: 2,
          requestId: "revise",
          digest: "revise",
          charges: [{ ...data.charges[0], amount: "3.50" }],
        });
        expect(changed).toMatchObject({ revision: 3, journalId: expect.any(Number) });
        expect(await values()).toEqual([
          { quantity: "7.000", value: "210.00" },
          { quantity: "5.000", value: "113.50" },
        ]);
        const originalJournal = await tx
          .select()
          .from(s.voucherEntries)
          .where(eq(s.voucherEntries.voucherId, posted.journalId!));
        expect(
          originalJournal
            .filter((entry) => entry.ledgerAccountId === creditor.id)
            .map((row) => Number(row.creditAmount))
        ).toEqual([4, 3]);
        const reverse = {
          ...context,
          action: "reverse" as const,
          expectedRevision: 3,
          requestId: "reverse",
          digest: "reverse",
        };
        const reversed = await changeStockTransferChargeLifecycleTx(tx, reverse);
        expect(reversed).toMatchObject({ status: "reversed", revision: 4 });
        expect(await values()).toEqual(opening);
        expect(await changeStockTransferChargeLifecycleTx(tx, reverse)).toMatchObject({ replayed: true, revision: 4 });
        const books = await tx.execute<{ account: string }>(sql`
        SELECT SUM(e.credit_amount-e.debit_amount)::text AS account
        FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
        WHERE v.company_id=${ctx.companyId} AND e.ledger_account_id=${creditor.id} AND v.deleted_at IS NULL
      `);
        expect(Number(books.rows[0]?.account)).toBe(0);
        const yesterday = await calculateHistoricalLocationInventory(ctx.location2Id, ctx.companyId, "2026-12-18", tx);
        expect(Number(yesterday.find((row) => row.stockItemId === stockItemId)?.totalValue)).toBe(20);
        throw rolledBack;
      })
    ).rejects.toBe(rolledBack);
  });

  it("refuses a reversal after destination stock changed and preserves its original journal", async () => {
    await expect(
      db.transaction(async (tx) => {
        const { input, data, stockItemId } = await repopulate(tx);
        const created = await createStockTransferTx(tx, input);
        const posted = await applyChargedTransferPostingTx(tx, created, data, date, ctx.location2Id);
        await tx
          .update(s.inventory)
          .set({ quantity: "4" })
          .where(and(eq(s.inventory.locationId, ctx.location2Id), eq(s.inventory.stockItemId, stockItemId)));
        await expect(
          changeStockTransferChargeLifecycleTx(tx, {
            companyId: ctx.companyId,
            userId: ctx.userId,
            transferId: posted.transfer.id,
            date,
            action: "reverse",
            expectedRevision: 1,
            requestId: "blocked",
            digest: "blocked",
          })
        ).rejects.toThrow("Destination stock changed");
        expect(await tx.select().from(s.vouchers).where(eq(s.vouchers.companyId, ctx.companyId))).toHaveLength(2);
        throw rolledBack;
      })
    ).rejects.toBe(rolledBack);
  });
});
