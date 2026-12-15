import { loadLinkedPeriodicSuspensionPlanTx } from "../../server/services/intercompany/loadLinkedPeriodicSuspensionPlanTx";
import { applyInitialLinkedReceiptCorrectionTx } from "../../server/services/intercompany/applyInitialLinkedReceiptCorrectionTx";
import { bindLinkedReceiptCorrectionAdapters } from "../../server/services/intercompany/linkedReceiptCorrectionAdapters";
import { restoreLinkedReceiptTx } from "../../server/services/intercompany/restoreLinkedReceiptTx";
import { expect } from "vitest";
import { and, eq } from "drizzle-orm";
import { intercompanyDestinationReceipts, intercompanyDestinationReceiptItems, inventory } from "@shared/schema";
import { collectCutoverCompanyControls } from "../../server/services/intercompany/payment-core/collectCutoverCompanyControls";
import { rehearseHistoricalLinkedReceiptTx } from "../../server/services/intercompany/receipt";
import { assertOriginalVoucherEvidence } from "../../server/services/intercompany/payment-core/assertOriginalVoucherEvidence";
import { assertTransactionCompanyScope } from "../../server/services/security/transactionCompanyScope";
import type { DbTransaction } from "../../server/db";
import {
  historicalReceiptInput,
  type HistoricalOtwContext,
  type HistoricalOtwOperation,
  type HistoricalOtwState,
} from "./historicalOtwRehearsalSetup";
import { rehearseHistoricalShortageHold } from "./historicalOtwRehearsalHold";
import { assertHistoricalLocalChargeSplit, rehearseHistoricalReceiptReversal } from "./historicalOtwRehearsalReversal";

export async function rehearseHistoricalOtwReceipt(
  tx: DbTransaction,
  c: HistoricalOtwContext,
  state: HistoricalOtwState,
  operation: HistoricalOtwOperation
) {
  const {
    w,
    erp,
    external,
    cash,
    locationId,
    inventoryAccountId,
    purchaseAccount,
    freightAccount,
    ids,
    baseline,
    trade,
    mode,
  } = c;
  const verifiedTrade = state.verifiedTrade;
  const expectedCost = state.expectedCost;
  const expectedQty = state.expectedQty;
  const expectedStockItemId = state.expectedStockItemId;
  const shortageTest = operation === "shortage-plan" || operation === "old-hold-stock";
  const withLocalCharges = operation === "local-receive" || operation === "reverse-receive" || shortageTest;
  const localCharge = withLocalCharges ? "20.00" : "0.00";
  const finalInventory = (Number(expectedCost) + Number(localCharge)).toFixed(2);
  // Subsidiary duties/transporter agents use Loans ledgers in production.
  const localAccount = withLocalCharges
    ? await w.ledger(erp, "OTW-LOCAL-AGENT", mode === "periodic-supplier" ? "Loans" : "Liability")
    : null;
  const receiptInput = historicalReceiptInput(c, state, localAccount);
  const receiver = w.identity(erp, "Developer");
  if (shortageTest) {
    await rehearseHistoricalShortageHold(tx, c, state, operation, receiptInput, receiver);
    return;
  }
  const posted = await rehearseHistoricalLinkedReceiptTx(
    tx,
    operation === "reverse-receive" ? { ...receiptInput, allowStockVariance: true } : receiptInput,
    receiver,
    verifiedTrade
  );
  expect(posted).toMatchObject({
    tradeId: trade.tradeId,
    landedCost: expectedCost,
    localChargeTotal: localCharge,
    inventoryValue: finalInventory,
    replayed: false,
  });
  await assertTransactionCompanyScope(tx, erp);
  const [receipt] = await tx
    .select()
    .from(intercompanyDestinationReceipts)
    .where(eq(intercompanyDestinationReceipts.id, posted.receiptId));
  expect(receipt.accountingBasis).toBe(mode === "direct-git" ? "git" : "historical-periodic");
  expect(receipt.localChargeTotal).toBe(localCharge);
  if (localAccount !== null) expect(receipt.localChargeVoucherId).not.toBeNull();
  else expect(receipt.localChargeVoucherId).toBeNull();
  if (localAccount !== null) await assertHistoricalLocalChargeSplit(tx, receipt);
  if (mode === "direct-git") expect(receipt.receiptVoucherId).not.toBeNull();
  else expect(receipt.receiptVoucherId).toBeNull();
  const items = await tx
    .select()
    .from(intercompanyDestinationReceiptItems)
    .where(eq(intercompanyDestinationReceiptItems.receiptId, receipt.id));
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({
    stockItemId: expectedStockItemId,
    quantity: expectedQty.toFixed(3),
    landedValue: finalInventory,
    valueMoved: finalInventory,
  });
  const [receivedStock] = await tx
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, erp),
        eq(inventory.locationId, locationId),
        eq(inventory.stockItemId, expectedStockItemId)
      )
    );
  expect(Number(receivedStock.quantity)).toBe(expectedQty);
  expect(Number(receivedStock.totalValue)).toBe(Number(finalInventory));
  if (mode !== "direct-git") {
    const { plan } = await loadLinkedPeriodicSuspensionPlanTx(tx, { companyId: erp, receiptId: receipt.id });
    expect(plan).toMatchObject([
      {
        stockItemId: expectedStockItemId,
        quantity: expectedQty.toFixed(3),
        inventoryValue: finalInventory,
        after: { quantity: "0.000", totalValue: "0.00" },
      },
    ]);
    const [unchanged] = await tx.select().from(inventory).where(eq(inventory.id, receivedStock.id));
    expect(unchanged).toEqual(receivedStock);
  }
  await w.q("SET CONSTRAINTS ic_destination_receipt_sum, ic_destination_receipt_item_sum IMMEDIATE");
  const final = await collectCutoverCompanyControls(tx, erp, "2026-06-20");
  const finalBalance = (kind: string, id: number) =>
    final.ledger.find((l) => l.kind === kind && l.id === id)?.historicalBaseClosing ?? "0.00";
  expect(finalBalance("ledger", purchaseAccount)).toBe(mode === "direct-git" ? "0.00" : expectedCost);
  expect(finalBalance("ledger", inventoryAccountId)).toBe(mode === "direct-git" ? finalInventory : "0.00");
  if (localAccount !== null) expect(finalBalance("ledger", localAccount)).toBe("-20.00");
  expect(finalBalance("ledger", cash)).toBe("-70.00");
  expect(finalBalance("supplier", external)).toBe("0.00");
  expect(finalBalance("supplier", w.partnerSupplierId)).toBe("-" + expectedCost);
  if (freightAccount !== null) expect(finalBalance("ledger", freightAccount)).toBe("-20.00");
  if (operation === "reverse-receive") {
    await rehearseHistoricalReceiptReversal(tx, c, state, {
      posted,
      receivedStock,
      receiptInput,
      receiver,
      localAccount,
    });
    return;
  }
  expect(await rehearseHistoricalLinkedReceiptTx(tx, receiptInput, receiver, verifiedTrade)).toMatchObject({
    receiptId: posted.receiptId,
    replayed: true,
  });
  await expect(
    rehearseHistoricalLinkedReceiptTx(
      tx,
      { ...receiptInput, reason: "Changed receipt reason" },
      receiver,
      verifiedTrade
    )
  ).rejects.toThrow();
  if (localAccount !== null)
    await expect(
      rehearseHistoricalLinkedReceiptTx(
        tx,
        {
          ...receiptInput,
          localCharges: [{ kind: "duties", description: "Changed", amount: "21.00", creditAccountId: localAccount }],
        },
        receiver,
        verifiedTrade
      )
    ).rejects.toThrow();
  const dependencies = bindLinkedReceiptCorrectionAdapters(tx);
  const correctionActor = { userId: w.userId, reason: "Disposable verified linked receipt correction" };
  const suspended = await applyInitialLinkedReceiptCorrectionTx(
    tx,
    {
      companyId: erp,
      receiptId: receipt.id,
      expectedVersion: 1,
      expectedPostingDate: "2026-06-20",
      action: "suspend",
      correctionDate: "2026-06-21",
      actor: correctionActor,
    },
    dependencies
  );
  expect(suspended).toMatchObject({ state: "suspended", version: 2 });
  expect(suspended.journals).toHaveLength(Number(mode === "direct-git") + (localAccount !== null ? 2 : 0));
  const afterSuspend = await tx
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, erp),
        eq(inventory.locationId, locationId),
        eq(inventory.stockItemId, expectedStockItemId)
      )
    );
  expect(afterSuspend).toHaveLength(0);
  const restored = await restoreLinkedReceiptTx(
    tx,
    {
      companyId: erp,
      receiptId: receipt.id,
      expectedVersion: 2,
      postingDate: "2026-06-22",
      actor: correctionActor,
    },
    dependencies
  );
  expect(restored).toMatchObject({ state: "active", postingDate: "2026-06-22" });
  expect(restored.journals).toHaveLength(suspended.journals.length);
  const afterRestore = await tx
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, erp),
        eq(inventory.locationId, locationId),
        eq(inventory.stockItemId, expectedStockItemId)
      )
    );
  expect(afterRestore[0]).toMatchObject({
    quantity: receivedStock.quantity,
    totalValue: receivedStock.totalValue,
    averageRate: receivedStock.averageRate,
  });
  await assertOriginalVoucherEvidence(tx, baseline, ids);
}
