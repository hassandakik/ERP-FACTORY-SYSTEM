import { readFileSync } from "node:fs";
import {
  allocationByItem,
  postChargeCorrectionJournal,
  reverseChargedTransferInventoryTx,
} from "../server/services/inventory/stock-transfer-charges/chargeCorrectionEffects";
import {
  stockChargeState,
  writeChargeLifecycleState,
} from "../server/services/inventory/stockTransferChargeLifecycleState";
import { defined } from "@shared/defined";
import { and, eq, sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, type DbTransaction } from "../server/db";
import { createStockTransferTx } from "../server/services/inventory/createStockTransfer";
import { changeStockTransferChargeLifecycleTx } from "../server/services/inventory/stock-transfer-charges/stockTransferChargeLifecycle";
import { applyChargedTransferPostingTx } from "../server/services/inventory/stock-transfer-charges/chargedTransferCreation";
import {
  chargeJournalLines,
  normalizeStockTransferCharges,
  type NormalizedStockTransferCharges,
} from "../server/services/inventory/stockTransferChargePosting";
import { postErpVoucherTx } from "../server/services/accounting/erp-voucher-posting/erpVoucherPosting";
import { postPaymentReceiptVoucherTx } from "../server/services/accounting/payment-receipt-voucher-posting/paymentReceiptVoucherPosting";
import { calculateHistoricalLocationInventory } from "../server/routes/helpers/calculateHistoricalLocationInventory";
import { assertExactReversalAllowedTx } from "../server/services/accounting/voucherReversal";
import * as s from "../shared/schema";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

/** Lifecycle results carry `journalId` only for actions that post; absent means no journal. */
function journalIdOf(result: object): number | null | undefined {
  return "journalId" in result ? (result.journalId as number | null | undefined) : undefined;
}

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

/** Moves posted charges to a journal of their own, as older orders still have them. */
async function moveChargesToOwnJournal(
  tx: DbTransaction,
  transfer: { id: number; voucherId: number },
  charges: NormalizedStockTransferCharges
) {
  const { lines } = await chargeJournalLines(tx, ctx.companyId, charges);
  const [{ number }] = await tx
    .select({ number: s.vouchers.voucherNumber })
    .from(s.vouchers)
    .where(eq(s.vouchers.id, transfer.voucherId));
  const { voucher } = await postErpVoucherTx(tx, {
    companyId: ctx.companyId,
    voucherType: "Journal",
    voucherDate: date,
    locationId: ctx.location2Id,
    currency: "USD",
    exchangeRate: "1",
    description: "Charges posted before they moved to the transfer",
    source: { type: "stock-transfer-order-charges", id: transfer.id },
    actor: { userId: ctx.userId, username: prefix },
    lines,
  });
  // The guard rightly refuses this step backwards, so it is off for this fixture only.
  await tx.execute(sql`SET LOCAL session_replication_role = replica`);
  await tx.delete(s.voucherEntries).where(eq(s.voucherEntries.voucherId, transfer.voucherId));
  await tx
    .update(s.vouchers)
    .set({ sourceModule: "STOCK_TRANSFER_ORDER_CHARGES" })
    .where(eq(s.vouchers.id, voucher.id));
  await tx.execute(sql`
    UPDATE stock_transfer_vouchers SET charge_voucher_id = ${voucher.id},
      charge_lifecycle = charge_lifecycle || jsonb_build_object('lastJournalId', ${voucher.id}::int)
    WHERE id = ${transfer.id}`);
  await tx.execute(sql`
    UPDATE inventory_value_movements SET source_number = ${voucher.voucherNumber}
    WHERE company_id = ${ctx.companyId} AND source_number = ${number} AND quantity_delta = 0`);
  await tx.execute(sql`SET LOCAL session_replication_role = origin`);
  return voucher;
}

describe("Stock Transfer Order charge posting", () => {
  it("adds first charges to an existing order once without reissuing the stock", async () => {
    await expect(
      db.transaction(async (tx) => {
        const { input, data, stockItemId } = await repopulate(tx);
        const created = await createStockTransferTx(tx, input);
        const requestData = {
          companyId: ctx.companyId,
          userId: ctx.userId,
          transferId: created.transfer.id,
          date,
          action: "attach" as const,
          expectedRevision: 0,
          keepDraft: false,
          expectedOrder: {
            voucherDate: date,
            destinationLocationId: ctx.location2Id,
            optional: false,
            lines: `${ctx.locationId}:${stockItemId}:3`,
          },
          requestId: "attach-test",
          digest: "attach-test",
          charges: data.charges,
        };
        await expect(
          changeStockTransferChargeLifecycleTx(tx, {
            ...requestData,
            expectedOrder: { ...requestData.expectedOrder, lines: "changed" },
          })
        ).rejects.toThrow(/order changed/i);
        const posted = await changeStockTransferChargeLifecycleTx(tx, requestData);
        expect(posted).toMatchObject({ status: "posted", revision: 1, journalId: expect.any(Number) });
        expect(await changeStockTransferChargeLifecycleTx(tx, requestData)).toMatchObject({ replayed: true });
        await expect(
          changeStockTransferChargeLifecycleTx(tx, {
            ...requestData,
            requestId: "second-writer",
          })
        ).rejects.toThrow(/order changed/i);
        const stock = await tx
          .select({ quantity: s.inventory.quantity, value: s.inventory.totalValue })
          .from(s.inventory)
          .where(and(eq(s.inventory.companyId, ctx.companyId), eq(s.inventory.stockItemId, stockItemId)))
          .orderBy(s.inventory.locationId);
        expect(stock).toEqual([
          { quantity: "7.000", value: "210.00" },
          { quantity: "5.000", value: "117.00" },
        ]);
        expect(await tx.select().from(s.vouchers).where(eq(s.vouchers.companyId, ctx.companyId))).toHaveLength(1);
        throw rolledBack;
      })
    ).rejects.toBe(rolledBack);
  });

  it("posts exact landed costs, then cancels posting after partial payment without another cash movement", async () => {
    await expect(
      db.transaction(async (tx) => {
        const { input, data, stockItemId, creditor, cash } = await repopulate(tx);
        const created = await createStockTransferTx(tx, input);
        const posted = await applyChargedTransferPostingTx(tx, created, data, date, ctx.location2Id);
        const journal = defined(posted.transfer.chargeVoucherId, "voucher holding the charges");
        expect(journal).toBe(created.newVoucher.id);
        const [stockInHand] = await tx
          .select()
          .from(s.ledgerAccounts)
          .where(and(eq(s.ledgerAccounts.companyId, ctx.companyId), eq(s.ledgerAccounts.code, "STOCK_IN_HAND")));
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
        const entries = await tx.select().from(s.voucherEntries).where(eq(s.voucherEntries.voucherId, journal));
        expect(
          entries.map((entry) => [entry.ledgerAccountId, Number(entry.debitAmount), Number(entry.creditAmount)])
        ).toEqual([
          [stockInHand.id, 7, 0],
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
        await expect(assertExactReversalAllowedTx(tx, ctx.companyId, journal)).rejects.toThrow("together");
        await expect(
          tx.transaction(async (nested) =>
            nested.execute(sql`UPDATE vouchers SET description='illicit' WHERE id=${journal}`)
          )
        ).rejects.toMatchObject({
          cause: expect.objectContaining({ constraint: "stock_transfer_charge_posting_locked" }),
        });
        const reverse = {
          action: "reverse" as const,
          companyId: ctx.companyId,
          userId: ctx.userId,
          transferId: posted.transfer.id,
          date,
          expectedRevision: 1,
          requestId: "reverse-after-partial-payment",
          digest: "reverse-after-partial-payment",
        };
        const reversed = await changeStockTransferChargeLifecycleTx(tx, reverse);
        expect(reversed).toMatchObject({ status: "draft", revision: 2 });
        expect(journalIdOf(reversed)).toBeUndefined();
        expect(await balances()).toMatchObject([
          { quantity: "10.000", value: "300.00", rate: "30.0000000" },
          { quantity: "2.000", value: "20.00", rate: "10.0000000" },
        ]);
        const companyVouchers = () =>
          tx.select().from(s.vouchers).where(eq(s.vouchers.companyId, ctx.companyId)).orderBy(s.vouchers.id);
        const ledgerEntries = () =>
          tx
            .select({ entry: s.voucherEntries })
            .from(s.voucherEntries)
            .innerJoin(s.vouchers, eq(s.vouchers.id, s.voucherEntries.voucherId))
            .where(eq(s.vouchers.companyId, ctx.companyId))
            .orderBy(s.voucherEntries.id);
        const headers = await companyVouchers();
        const ledger = await ledgerEntries();
        expect(headers).toHaveLength(2);
        expect(headers.find((v) => v.id === journal)).toMatchObject({ optional: true, deletedAt: null });
        expect(headers.filter((row) => row.voucherType === "Payment")).toEqual([paid.voucher]);
        expect(ledger.map(({ entry }) => entry).filter((row) => row.voucherId === paid.voucher.id)).toEqual(
          expect.arrayContaining(paid.entries)
        );
        expect(ledger.filter(({ entry }) => entry.voucherId === journal)).toEqual([]);
        const accountBalance = (accountId: number) =>
          ledger
            .filter(({ entry }) => headers.some((v) => v.id === entry.voucherId && !v.deletedAt && !v.optional))
            .reduce(
              (total, { entry }) =>
                entry.ledgerAccountId === accountId
                  ? total + Number(entry.debitAmount) - Number(entry.creditAmount)
                  : total,
              0
            );
        expect(accountBalance(creditor.id)).toBe(2.5);
        expect(accountBalance(cash.id)).toBe(-2.5);
        expect(accountBalance(stockInHand.id)).toBe(0);
        expect(ledger.filter(({ entry }) => entry.ledgerAccountId === cash.id)).toHaveLength(1);
        const stockAfterReversal = await balances();
        const movements = () =>
          tx
            .select()
            .from(s.inventoryValueMovements)
            .where(
              and(
                eq(s.inventoryValueMovements.companyId, ctx.companyId),
                eq(s.inventoryValueMovements.stockItemId, stockItemId)
              )
            )
            .orderBy(s.inventoryValueMovements.id);
        const evidenceAfterReversal = await movements();
        expect(evidenceAfterReversal).toHaveLength(0);
        expect(await changeStockTransferChargeLifecycleTx(tx, reverse)).toMatchObject({
          replayed: true,
          revision: 2,
          journalId: journalIdOf(reversed),
        });
        expect(await companyVouchers()).toEqual(headers);
        expect(await ledgerEntries()).toEqual(ledger);
        expect(await balances()).toEqual(stockAfterReversal);
        expect(await movements()).toEqual(evidenceAfterReversal);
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
  it("takes a revised order off the books without a reversal and reposts the same transfer exactly once", async () => {
    await expect(
      db.transaction(async (tx) => {
        const { input, data, stockItemId } = await repopulate(tx);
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
        const finalize = {
          ...context,
          action: "finalize" as const,
          expectedRevision: 1,
          requestId: "finalize",
          digest: "finalize",
        };
        await changeStockTransferChargeLifecycleTx(tx, finalize);
        await changeStockTransferChargeLifecycleTx(tx, {
          ...context,
          action: "revise",
          expectedRevision: 2,
          requestId: "revise",
          digest: "revise",
          charges: [{ ...data.charges[0], amount: "3.50" }],
        });
        const active = () =>
          tx
            .select()
            .from(s.vouchers)
            .where(and(eq(s.vouchers.companyId, ctx.companyId), sql`deleted_at IS NULL`));
        const before = await values();
        const optional = {
          ...context,
          action: "make-optional" as const,
          requestId: "optional",
          digest: "optional",
          expectedRevision: 3,
        };
        expect(await changeStockTransferChargeLifecycleTx(tx, optional)).toMatchObject({
          status: "draft",
          revision: 4,
        });
        expect(await changeStockTransferChargeLifecycleTx(tx, optional)).toMatchObject({ replayed: true });
        expect(await values()).toEqual(opening);
        expect(await active()).toMatchObject([
          { id: draft.newVoucher.id, voucherNumber: draft.newVoucher.voucherNumber, optional: true },
        ]);
        expect(await tx.select().from(s.vouchers).where(eq(s.vouchers.companyId, ctx.companyId))).toHaveLength(1);
        const resume = { ...finalize, requestId: "resume", digest: "resume", expectedRevision: 4 };
        expect(await changeStockTransferChargeLifecycleTx(tx, resume)).toMatchObject({ status: "posted" });
        expect(await changeStockTransferChargeLifecycleTx(tx, resume)).toMatchObject({ replayed: true });
        expect(await values()).toEqual(before);
        expect(await active()).toMatchObject([{ id: draft.newVoucher.id, optional: false }]);
        const repeat = { ...optional, requestId: "repeat", digest: "repeat", expectedRevision: 5 };
        await changeStockTransferChargeLifecycleTx(tx, repeat);
        expect(await values()).toEqual(opening);
        expect(await active()).toHaveLength(1);
        throw rolledBack;
      })
    ).rejects.toBe(rolledBack);
  });

  it("does not write lifecycle or audit evidence for a voucher outside the input company", async () => {
    await expect(
      db.transaction(async (tx) => {
        const { input, data } = await repopulate(tx);
        const created = await createStockTransferTx(tx, { ...input, optional: true });
        const draft = await applyChargedTransferPostingTx(tx, created, { ...data, draft: true }, date, ctx.location2Id);
        const restriction = {
          companyId: -1,
          transferId: draft.transfer.id,
          userId: ctx.userId,
          action: "foreign-guard-test",
        };
        await expect(
          writeChargeLifecycleState(tx, restriction, { status: "reversed", revision: 2, charges: [] })
        ).rejects.toThrow("not available for this company");
        const [stored] = await tx
          .select()
          .from(s.stockTransferVouchers)
          .where(eq(s.stockTransferVouchers.id, restriction.transferId));
        expect(stored.chargeLifecycle).toEqual(draft.transfer.chargeLifecycle);
        expect(await tx.select().from(s.auditLog).where(eq(s.auditLog.action, restriction.action))).toHaveLength(0);
        throw rolledBack;
      })
    ).rejects.toBe(rolledBack);
  });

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
        expect([journalIdOf(posted), journalIdOf(changed)]).toEqual([draft.newVoucher.id, draft.newVoucher.id]);
        const chargeEntries = await tx
          .select()
          .from(s.voucherEntries)
          .where(eq(s.voucherEntries.voucherId, draft.newVoucher.id));
        expect(
          chargeEntries.filter((entry) => entry.ledgerAccountId === creditor.id).map((row) => Number(row.creditAmount))
        ).toEqual([3.5]);
        // Reproduce an already reversed historical order, as written before 3.38.3.
        const [header] = await tx
          .select()
          .from(s.stockTransferVouchers)
          .where(eq(s.stockTransferVouchers.id, context.transferId));
        const priorState = defined(stockChargeState(header.chargeLifecycle), "posted state");
        await moveChargesToOwnJournal(tx, header, priorState.charges);
        const items = (
          await tx.select().from(s.stockTransferItems).where(eq(s.stockTransferItems.transferId, context.transferId))
        ).map((line) => ({
          ...line,
          valueMoved: defined(line.valueMoved, "cost"),
          sourceLocationId: defined(line.sourceLocationId, "source"),
        }));
        const effect = {
          ...context,
          action: "reverse" as const,
          revision: 4,
          reference: draft.newVoucher.voucherNumber,
          locationId: ctx.location2Id,
        };
        const reversed = await postChargeCorrectionJournal(tx, effect, priorState.charges, []);
        await reverseChargedTransferInventoryTx(tx, effect, {
          number: reversed.number,
          items,
          snapshot: defined(priorState.snapshot, "snapshot"),
          charges: allocationByItem(items, priorState.charges),
        });
        await writeChargeLifecycleState(tx, effect, {
          status: "reversed",
          revision: 4,
          lastJournalId: reversed.id,
          charges: [],
        });
        expect(await values()).toEqual(opening);
        const books = await tx.execute<{ account: string }>(sql`
        SELECT SUM(e.credit_amount-e.debit_amount)::text AS account
        FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
        WHERE v.company_id=${ctx.companyId} AND e.ledger_account_id=${creditor.id} AND v.deleted_at IS NULL
      `);
        expect(Number(books.rows[0]?.account)).toBe(0);
        const yesterday = await calculateHistoricalLocationInventory(ctx.location2Id, ctx.companyId, "2026-12-18", tx);
        expect(Number(yesterday.find((row) => row.stockItemId === stockItemId)?.totalValue)).toBe(20);
        const reopen = {
          ...context,
          action: "reopen" as const,
          expectedRevision: 4,
          requestId: "reopen",
          digest: "reopen",
          charges: data.charges,
        };
        await expect(
          tx.transaction(async (nested) => {
            const direct = { ...reopen, action: "repost" as const };
            expect(await changeStockTransferChargeLifecycleTx(nested, direct)).toMatchObject({ status: "posted" });
            expect(await changeStockTransferChargeLifecycleTx(nested, direct)).toMatchObject({ replayed: true });
            throw rolledBack;
          })
        ).rejects.toBe(rolledBack);
        expect(await changeStockTransferChargeLifecycleTx(tx, reopen)).toMatchObject({ status: "draft", revision: 5 });
        expect(await changeStockTransferChargeLifecycleTx(tx, reopen)).toMatchObject({ replayed: true });
        expect(await values()).toEqual(opening);
        const prior = await calculateHistoricalLocationInventory(ctx.location2Id, ctx.companyId, "2026-12-18", tx);
        expect(Number(prior.find((row) => row.stockItemId === stockItemId)?.totalValue)).toBe(20);
        const again = { ...finalize, expectedRevision: 5, requestId: "again", digest: "again" };
        expect(await changeStockTransferChargeLifecycleTx(tx, again)).toMatchObject({ status: "posted" });
        expect(await values()).toEqual([
          { quantity: "7.000", value: "210.00" },
          { quantity: "5.000", value: "117.00" },
        ]);
        await changeStockTransferChargeLifecycleTx(tx, {
          ...context,
          action: "make-optional",
          expectedRevision: 6,
          requestId: "optional-after-reopen",
          digest: "optional-after-reopen",
        });
        expect(await values()).toEqual(opening);
        const [oldCorrection] = await tx
          .select()
          .from(s.vouchers)
          .where(eq(s.vouchers.id, defined(reversed.id, "return")));
        expect(oldCorrection.deletedAt).toBeNull();
        throw rolledBack;
      })
    ).rejects.toBe(rolledBack);
  });

  it.each([false, true])(
    "keeps the original posting date when finalizing next month (period closed: %s)",
    async (closed) => {
      await expect(
        db.transaction(async (tx) => {
          const { input, data, stockItemId, control } = await repopulate(tx);
          const draft = await applyChargedTransferPostingTx(
            tx,
            await createStockTransferTx(tx, { ...input, optional: true }),
            { ...data, draft: true },
            date,
            ctx.location2Id
          );
          const actionDate = "2027-01-03";
          const finalize = {
            companyId: ctx.companyId,
            userId: ctx.userId,
            transferId: draft.transfer.id,
            date: actionDate,
            action: "finalize" as const,
            expectedRevision: 1,
            requestId: "finalize-next-month",
            digest: "finalize-next-month",
          };
          const stock = () =>
            tx
              .select()
              .from(s.inventory)
              .where(and(eq(s.inventory.companyId, ctx.companyId), eq(s.inventory.stockItemId, stockItemId)))
              .orderBy(s.inventory.locationId);
          const docs = () =>
            tx.select().from(s.vouchers).where(eq(s.vouchers.companyId, ctx.companyId)).orderBy(s.vouchers.id);
          expect(await docs()).toMatchObject([
            { id: draft.newVoucher.id, optional: true, voucherDate: date, totalAmount: "90.00" },
          ]);
          expect(await docs()).toHaveLength(1);

          if (closed) {
            const [closeVoucher] = await tx
              .insert(s.vouchers)
              .values({
                companyId: ctx.companyId,
                voucherNumber: "TEST-DEC-CLOSE",
                voucherType: "Journal",
                voucherDate: "2026-12-31",
                totalAmount: "0",
              })
              .returning();
            await tx.insert(s.fiscalPeriodClosures).values({
              companyId: ctx.companyId,
              periodStartDate: "2026-12-01",
              periodEndDate: "2026-12-31",
              closedByUserId: ctx.userId,
              closingVoucherId: closeVoucher.id,
              retainedEarningsAccountId: control.id,
              totalExpense: "0",
              totalIncome: "0",
              netIncome: "0",
            });
            const originalDocs = await docs();
            const originalStock = await stock();
            await expect(
              tx.transaction((savepoint) => changeStockTransferChargeLifecycleTx(savepoint, finalize))
            ).rejects.toMatchObject({ cause: expect.objectContaining({ code: "EPL01" }) });
            expect(await docs()).toEqual(originalDocs);
            expect(await stock()).toEqual(originalStock);
            const [parent] = await tx
              .select()
              .from(s.stockTransferVouchers)
              .where(eq(s.stockTransferVouchers.id, draft.transfer.id));
            expect(parent).toMatchObject({
              inventoryApplied: false,
              chargeVoucherId: null,
              chargeLifecycle: { status: "draft", revision: 1 },
            });
          } else {
            // A valuation change while the order was still a draft: finalization uses the locked stock value, not the old preview.
            await tx
              .update(s.inventory)
              .set({ averageRate: "36", totalValue: "360" })
              .where(
                and(
                  eq(s.inventory.companyId, ctx.companyId),
                  eq(s.inventory.stockItemId, stockItemId),
                  eq(s.inventory.locationId, ctx.locationId)
                )
              );
            const posted = await changeStockTransferChargeLifecycleTx(tx, finalize);
            expect(posted).toMatchObject({ status: "posted", revision: 2, journalId: expect.any(Number) });
            expect(await docs()).toMatchObject([
              {
                id: draft.newVoucher.id,
                voucherDate: date,
                voucherNumber: draft.newVoucher.voucherNumber,
                optional: false,
              },
            ]);
            expect(journalIdOf(posted)).toBe(draft.newVoucher.id);
            expect(await stock()).toMatchObject([
              { quantity: "7.000", totalValue: "252.00", averageRate: "36.0000000" },
              { quantity: "5.000", totalValue: "135.00", averageRate: "27.0000000" },
            ]);
            const [movement] = await tx
              .select()
              .from(s.inventoryValueMovements)
              .where(
                and(
                  eq(s.inventoryValueMovements.companyId, ctx.companyId),
                  eq(s.inventoryValueMovements.sourceType, "stock-transfer-order-charges"),
                  eq(s.inventoryValueMovements.sourceId, String(draft.transfer.id))
                )
              );
            expect(movement).toMatchObject({ movementDate: date, valueDelta: "7.00" });
            for (const [asOfDate, expectedValue] of [
              ["2026-12-18", 20],
              ["2026-12-31", 135],
              [actionDate, 135],
            ] as const) {
              const inventory = await calculateHistoricalLocationInventory(
                ctx.location2Id,
                ctx.companyId,
                asOfDate,
                tx
              );
              expect(Number(inventory.find((row) => row.stockItemId === stockItemId)?.totalValue)).toBe(expectedValue);
            }
            expect(await changeStockTransferChargeLifecycleTx(tx, finalize)).toMatchObject({
              replayed: true,
              revision: 2,
            });
            expect(await docs()).toHaveLength(1);
          }
          throw rolledBack;
        })
      ).rejects.toBe(rolledBack);
    }
  );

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
        expect(await tx.select().from(s.vouchers).where(eq(s.vouchers.companyId, ctx.companyId))).toHaveLength(1);
        throw rolledBack;
      })
    ).rejects.toBe(rolledBack);
  });
});

it("archives an exact historical charge pair without adding a journal or changing the transfer", async () => {
  await expect(
    db.transaction(async (tx) => {
      const { input, data, creditor } = await repopulate(tx);
      const created = await createStockTransferTx(tx, input);
      const charges = normalizeStockTransferCharges([{ ...data.charges[0], amount: "950" }]);
      const posted = await applyChargedTransferPostingTx(tx, created, { ...data, charges }, date, ctx.location2Id);
      await moveChargesToOwnJournal(tx, posted.transfer, charges);
      const { voucherNumber, id } = created.newVoucher;
      const effect = {
        companyId: ctx.companyId,
        userId: ctx.userId,
        transferId: posted.transfer.id,
        date,
        action: "reverse" as const,
        revision: 2,
        reference: voucherNumber,
        locationId: ctx.location2Id,
      };
      const correction = await postChargeCorrectionJournal(tx, effect, charges, []);
      await writeChargeLifecycleState(tx, effect, {
        status: "reversed",
        revision: 2,
        lastJournalId: correction.id,
        charges: [],
      });
      const repair = readFileSync("migrations/0107_cancel_matched_transfer_charges.sql", "utf8")
        .replaceAll("ST-1-2026-000046", voucherNumber)
        .replace("t.id=24082", "t.id=" + id)
        .replace("ledger_account_id=5000", "ledger_account_id=" + creditor.id)
        .replace("2026-12-23", date);
      const docs = () => tx.select().from(s.vouchers).where(eq(s.vouchers.companyId, ctx.companyId));
      await tx.execute(sql.raw(repair.replace("sum(e.credit_amount)=950", "sum(e.credit_amount)=951")));
      expect((await docs()).filter((v) => !v.deletedAt)).toHaveLength(3);
      await tx.execute(sql.raw(repair));
      expect((await docs()).filter((v) => !v.deletedAt)).toMatchObject([{ id }]);
      expect(await docs()).toHaveLength(3);
      throw rolledBack;
    })
  ).rejects.toBe(rolledBack);
});
