import { expect } from "vitest";
import { defined } from "@shared/defined";
import { and, eq, sql } from "drizzle-orm";
import { intercompanyDestinationReceipts, intercompanyDestinationReceiptItems, inventory } from "@shared/schema";
import { reversePeriodicLinkedReceiptTx } from "../../../server/services/intercompany/reversePeriodicLinkedReceiptTx";
import { holdLinkedReceiptTx } from "../../../server/services/intercompany/holdLinkedReceiptTx";
import { loadLinkedPeriodicSuspensionPlanTx } from "../../../server/services/intercompany/loadLinkedPeriodicSuspensionPlanTx";
import { applyInitialLinkedReceiptCorrectionTx } from "../../../server/services/intercompany/applyInitialLinkedReceiptCorrectionTx";
import { bindLinkedReceiptCorrectionAdapters } from "../../../server/services/intercompany/linkedReceiptCorrectionAdapters";
import { restoreLinkedReceiptTx } from "../../../server/services/intercompany/restoreLinkedReceiptTx";
import { collectCutoverCompanyControls } from "../../../server/services/intercompany/payment-core/collectCutoverCompanyControls";
import { rehearseHistoricalLinkedReceiptTx } from "../../../server/services/intercompany/receipt";
import { assertOriginalVoucherEvidence } from "../../../server/services/intercompany/payment-core/assertOriginalVoucherEvidence";
import { assertTransactionCompanyScope } from "../../../server/services/security/transactionCompanyScope";
import { adjustInventory } from "../../../server/inventoryHelper";
import { createDatabaseStockMovementAdapter } from "../../../server/services/inventory/databaseStockMovementAdapter";
import { canonicalStockMovements } from "../../../server/services/inventory/canonicalStockMovementTables";
import { postStockMovementTx } from "../../../server/services/inventory/stockMovementIntegrityService";
import { readPostedStockMovements } from "../../../server/routes/inventory-movement/readPostedStockMovements";
import type { HistoricalOtwOperation, RehearsalContext, RehearsalState } from "./context";

/** Receipt request used by the shortage, receipt and reverse-receipt phases. */
export async function buildHistoricalReceipt(
  ctx: RehearsalContext,
  state: RehearsalState,
  operation: HistoricalOtwOperation
) {
  const { w, erp, mode, locationId, inventoryAccountId, trade } = ctx;
  const { verifiedTrade, expectedCost } = state;
  const shortageTest = operation === "shortage-plan" || operation === "old-hold-stock";
  const withLocalCharges = operation === "local-receive" || operation === "reverse-receive" || shortageTest;
  const localCharge = withLocalCharges ? "20.00" : "0.00";
  const finalInventory = (Number(expectedCost) + Number(localCharge)).toFixed(2);
  // Subsidiary duties/transporter agents use Loans ledgers in production.
  const localAccount = withLocalCharges
    ? await w.ledger(erp, "OTW-LOCAL-AGENT", mode === "periodic-supplier" ? "Loans" : "Liability")
    : null;
  const receiptInput = {
    tradeId: trade.tradeId,
    expectedVersion: verifiedTrade.version,
    requestKey: w.tag + "-receipt",
    postingDate: "2026-06-20",
    locationId,
    inventoryAccountId,
    arrivalEvidence: "Verified physical arrival for historical receipt test",
    reason: "Verified stock receipt",
    confirmPhysicalArrival: true,
    confirmNoAdditionalUnpostedCharges: true,
    ...(localAccount === null
      ? {}
      : {
          localCharges: [
            { kind: "duties" as const, description: "Duties", amount: "8.50", creditAccountId: localAccount },
            {
              kind: "transport" as const,
              description: "Transport",
              amount: "11.50",
              creditAccountId: localAccount,
            },
          ],
        }),
  };
  const receiver = w.identity(erp, "Developer");
  return { shortageTest, localCharge, finalInventory, localAccount, receiptInput, receiver };
}
export type HistoricalReceipt = Awaited<ReturnType<typeof buildHistoricalReceipt>>;

/** Posts the linked receipt, checks books, then reverse-receive or replay/correction lifecycle. */
export async function rehearseLinkedReceipt(
  ctx: RehearsalContext,
  state: RehearsalState,
  operation: HistoricalOtwOperation,
  prepared: HistoricalReceipt
) {
  const {
    tx,
    w,
    mode,
    erp,
    properties,
    external,
    cash,
    locationId,
    inventoryAccountId,
    purchaseAccount,
    freightAccount,
    trade,
    baseline,
    ids,
  } = ctx;
  const { verifiedTrade, expectedCost, expectedQty, expectedStockItemId } = state;
  const { localCharge, finalInventory, localAccount, receiptInput, receiver } = prepared;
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
  if (localAccount !== null) {
    // One Payment per local charge, worded like the ordinary offload.
    const payments = async () =>
      (
        await tx.execute<{
          id: number;
          type: string;
          number: string;
          description: string;
          total: string;
          narrations: string[];
        }>(sql`
            SELECT v.id,v.voucher_type AS type,v.voucher_number AS number,v.description,v.total_amount::text AS total,
              (SELECT array_agg(DISTINCT e.narration) FROM voucher_entries e WHERE e.voucher_id=v.id) AS narrations
            FROM intercompany_receipt_local_charge_vouchers c JOIN vouchers v ON v.id=c.voucher_id
            WHERE c.trade_id=${receipt.tradeId} ORDER BY c.position`)
      ).rows;
    const containerNumber = (
      await tx.execute<{ n: string }>(sql`SELECT c.container_number AS n FROM intercompany_trades t
            JOIN containers c ON c.id=t.physical_container_id WHERE t.id=${receipt.tradeId}`)
    ).rows[0].n;
    const expected = [
      {
        type: "Payment",
        total: "8.50",
        description: "Duties paid for " + containerNumber,
        narrations: ["Duties paid for " + containerNumber],
      },
      {
        type: "Payment",
        total: "11.50",
        description: "Transport charges paid for " + containerNumber,
        narrations: ["Transport charges paid for " + containerNumber],
      },
    ];
    const posted = await payments();
    expect(posted).toMatchObject(expected);
    expect(posted[0].id).toBe(receipt.localChargeVoucherId);
    // Rebuild the former single-journal shape, then convert it like migration 0061 does.
    const ids = posted.map((row) => Number(row.id));
    await tx.execute(sql`SET LOCAL session_replication_role=replica`);
    await tx.execute(sql`UPDATE voucher_entries SET voucher_id=${ids[0]} WHERE voucher_id=${ids[1]}`);
    await tx.execute(sql`UPDATE voucher_entries e SET narration=CASE WHEN e.id IN (SELECT id FROM voucher_entries WHERE voucher_id=${ids[0]} ORDER BY id LIMIT 2)
            THEN ${"Duties for " + containerNumber} ELSE ${"Transport for " + containerNumber} END WHERE e.voucher_id=${ids[0]}`);
    await tx.execute(sql`UPDATE vouchers SET voucher_type='Journal',total_amount=20,voucher_number=${"JV-legacy-" + ids[0]},
            description=${"Local offload charges for " + containerNumber} WHERE id=${ids[0]}`);
    await tx.execute(sql`DELETE FROM accounting_posting_requests WHERE voucher_id IN (${ids[0]},${ids[1]})
            AND source_type='ic-linked-local-offload-charge'`);
    await tx.execute(sql`DELETE FROM intercompany_receipt_local_charge_vouchers WHERE trade_id=${receipt.tradeId}`);
    await tx.execute(sql`DELETE FROM vouchers WHERE id=${ids[1]}`);
    await tx.execute(sql`SET LOCAL session_replication_role=origin`);
    // Run the conversion as a deploy migration does: a role bound by the tenant row
    // policies, with no company context of its own.
    const scope = (
      await tx.execute<{
        company: string;
        ids: string;
      }>(sql`SELECT current_setting('app.current_company_id',true) AS company,
            current_setting('app.authorized_company_ids',true) AS ids`)
    ).rows[0];
    await tx.execute(sql`CREATE ROLE ic_split_migrator NOSUPERUSER NOBYPASSRLS`);
    await tx.execute(sql`GRANT USAGE ON SCHEMA public TO ic_split_migrator`);
    await tx.execute(sql`GRANT ALL ON ALL TABLES IN SCHEMA public TO ic_split_migrator`);
    await tx.execute(sql`GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO ic_split_migrator`);
    await tx.execute(
      sql`SELECT set_config('app.current_company_id','',true), set_config('app.authorized_company_ids','',true)`
    );
    await tx.execute(sql`SET LOCAL ROLE ic_split_migrator`);
    // As migration 0061 does before it converts.
    await tx.execute(sql`SELECT set_config('app.company_scope_maintenance','on',true)`);
    const converted = await tx.execute<{ n: number }>(sql`SELECT public.ic_split_linked_local_charge_journals() AS n`);
    // The migration commits in this same context, so its deferred guards run here too.
    await tx.execute(sql`SET CONSTRAINTS ALL IMMEDIATE`);
    await tx.execute(sql`RESET ROLE`);
    await tx.execute(sql`SELECT set_config('app.company_scope_maintenance','',true)`);
    await tx.execute(
      sql`SELECT set_config('app.current_company_id',${scope.company ?? ""},true), set_config('app.authorized_company_ids',${scope.ids ?? ""},true)`
    );
    expect(Number(converted.rows[0].n)).toBe(1);
    const after = await payments();
    expect(after).toMatchObject(expected);
    expect(after[0].id).toBe(ids[0]);
    expect(after.every((row) => /^PV-/.test(row.number))).toBe(true);
    expect(
      Number(
        (await tx.execute<{ n: number }>(sql`SELECT public.ic_split_linked_local_charge_journals() AS n`)).rows[0].n
      )
    ).toBe(0);
  }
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
    // Match the production committed historical lifecycle authority: both companies must be authorized.
    await tx.execute(
      sql`SELECT set_config('app.authorized_company_ids',${[properties, erp].sort((a, b) => a - b).join(",")},true)`
    );
    const actor = { userId: w.userId, reason: "Correct same-day omitted charges" };
    const day = receiptInput.postingDate;
    const hold = {
      companyId: erp,
      receiptId: posted.receiptId,
      expectedPostingDate: day,
      businessDate: day,
      actor,
    };
    const readReport = (loc: number | null) =>
      readPostedStockMovements(
        {
          companyId: erp,
          stockItemId: expectedStockItemId,
          locationId: loc,
          fromDate: day,
          toDate: day,
          toDateExclusive: false,
        },
        tx
      );
    await holdLinkedReceiptTx(tx, { ...hold, expectedVersion: 1, action: "suspend" });
    const heldReport = await readReport(locationId);
    // A temporary, restorable hold is not a permanent cancellation.
    expect(heldReport.map(({ inwardQty, outwardQty }) => [inwardQty, outwardQty])).toEqual([
      [expectedQty, 0],
      [0, expectedQty],
    ]);
    await holdLinkedReceiptTx(tx, { ...hold, expectedVersion: 2, action: "restore" });

    // Simulate later stock use that consumes more than the original receipt.
    // The reversal must preserve this issue and create an incremental shortage
    // instead of refusing or silently putting the consumed goods back in stock.
    const planBeforeConsumption = await loadLinkedPeriodicSuspensionPlanTx(tx, {
      companyId: erp,
      receiptId: posted.receiptId,
    });
    const originalCostMemory = planBeforeConsumption.evidence[0].before.costMemory;
    const [stockBeforeConsumption] = await tx.select().from(inventory).where(eq(inventory.id, receivedStock.id));
    const consumedQty = Number(expectedQty) + 2;
    await adjustInventory(tx, locationId, expectedStockItemId, -consumedQty, erp);
    const movement = await postStockMovementTx(
      tx,
      {
        companyId: erp,
        stockItemId: expectedStockItemId,
        kind: "adjustment",
        quantity: consumedQty.toFixed(3),
        unitCost: String(stockBeforeConsumption.averageRate),
        fromLocationId: locationId,
        occurredAt: day + "T13:00:00Z",
        allowNegativeStock: true,
        source: {
          sourceType: "test-linked-receipt-downstream-consumption",
          sourceId: String(posted.receiptId),
          idempotencyKey: "test-linked-receipt-downstream-consumption:" + posted.receiptId,
        },
        actor: { userId: w.userId, reason: "Exercise later stock consumption before receipt reversal" },
      },
      createDatabaseStockMovementAdapter()
    );
    expect(movement.movements).toHaveLength(1);
    const consumptionMovement = defined(movement.movements[0], "the later stock consumption movement");

    const reversal = {
      companyId: erp,
      receiptId: posted.receiptId,
      expectedVersion: 3,
      expectedPostingDate: day,
      businessDay: day,
      actor,
      confirmedErroneousCharges: true,
    };
    await expect(
      reversePeriodicLinkedReceiptTx(tx, { ...reversal, confirmedErroneousCharges: false })
    ).rejects.toThrow();
    expect(await reversePeriodicLinkedReceiptTx(tx, reversal)).toMatchObject({
      state: "reversed",
      reversed: true,
    });
    expect(await readReport(locationId)).toEqual([]);
    expect(await readReport(null)).toEqual([]);
    await expect(holdLinkedReceiptTx(tx, { ...hold, expectedVersion: 4, action: "restore" })).rejects.toThrow();
    const afterReverse = await tx.select().from(inventory).where(eq(inventory.id, receivedStock.id));
    expect(Number(afterReverse[0].quantity)).toBe(Number(receivedStock.quantity) - consumedQty - Number(expectedQty));
    expect(afterReverse[0].averageRate).toBe(originalCostMemory);
    expect(Number(afterReverse[0].quantity)).toBeLessThan(0);
    const reversedBooks = await collectCutoverCompanyControls(tx, erp, day);
    expect(
      reversedBooks.ledger.find((l) => l.kind === "ledger" && l.id === localAccount)?.historicalBaseClosing ?? "0.00"
    ).toBe("0.00");
    // A fresh posting transaction checks receipt totals at commit; the checks above made them immediate.
    await tx.execute(sql`SET CONSTRAINTS ALL DEFERRED`);
    const replacement = await rehearseHistoricalLinkedReceiptTx(
      tx,
      {
        ...receiptInput,
        requestKey: w.tag + "-corrected-receipt",
        allowStockVariance: true,
        localCharges: [
          ...(receiptInput.localCharges ?? []),
          {
            kind: "additional",
            description: "Missed handling",
            amount: "5.00",
            creditAccountId: defined(localAccount, "the local charge credit account"),
          },
        ],
      },
      receiver,
      verifiedTrade
    );
    expect(replacement.receiptId).not.toBe(posted.receiptId);
    expect(replacement).toMatchObject({
      localChargeTotal: "25.00",
      inventoryValue: (Number(expectedCost) + 25).toFixed(2),
    });
    await tx.execute(sql`SET CONSTRAINTS ALL IMMEDIATE`);
    await assertTransactionCompanyScope(tx, erp);
    const updated = await tx.select().from(inventory).where(eq(inventory.id, receivedStock.id));
    const inventoryAfterReplacement = defined(updated[0], "stock after the corrected receipt");
    // The replacement settles one unit of the shortage; it must not recreate
    // the units consumed after the original receipt. The originally-issued
    // carrying cost stays in the remaining shortage, not the new landed rate.
    const remainingQty = Number(receivedStock.quantity) - consumedQty;
    expect(inventoryAfterReplacement).toMatchObject({
      quantity: remainingQty.toFixed(3),
      totalValue: (remainingQty * Number(receivedStock.averageRate)).toFixed(2),
    });
    const [preservedConsumption] = await tx
      .select({ quantity: canonicalStockMovements.quantityDelta, cost: canonicalStockMovements.unitCost })
      .from(canonicalStockMovements)
      .where(and(eq(canonicalStockMovements.companyId, erp), eq(canonicalStockMovements.id, consumptionMovement.id)));
    expect(Number(preservedConsumption?.quantity)).toBe(-consumedQty);
    expect(Number(preservedConsumption?.cost)).toBe(Number(receivedStock.averageRate));
    for (const loc of [locationId, null]) {
      expect(await readReport(loc)).toEqual([
        expect.objectContaining({
          particulars: w.tag + "HIST",
          vchType: "Container Offload",
          inwardQty: expectedQty,
          // Movement reporting shows the net shortage value settled, while
          // the receipt itself retains the verified gross landed cost above.
          inwardValue: Number(receivedStock.totalValue),
          outwardQty: 0,
        }),
      ]);
    }
    const payments = await w.q<{ optional: boolean; generation: string }>(
      `SELECT v.optional,c.receipt_generation AS generation
            FROM intercompany_receipt_local_charge_vouchers c JOIN vouchers v ON v.id=c.voucher_id
            WHERE c.trade_id=$1 ORDER BY c.receipt_generation,c.position`,
      [trade.tradeId]
    );
    expect(payments).toEqual([
      { optional: true, generation: "" },
      { optional: true, generation: "" },
      ...Array(3).fill({ optional: false, generation: w.tag + "-corrected-receipt" }),
    ]);
    await assertOriginalVoucherEvidence(tx, baseline, ids);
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
