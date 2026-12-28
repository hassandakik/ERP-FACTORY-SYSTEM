/**
 * Transaction-owned submission of an already posted pending sack. Not exposed
 * until the batch stock read/write paths, sale guard and route access rules
 * are integrated. No supplier payable is posted by submission.
 */
import { MoneyDecimal } from "../../lib/money";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { companyClosedThroughTx } from "../accounting/voucherCorrectionHelpers";
import { assertSackPendingAssetTx } from "./retail-sack-custody/assertSackPendingAssetTx";
import { planSackSubmission } from "./planSackSubmission";
import { projectSackReceipt, reconcileSackReceipt } from "./retail-sack-custody/retailSackReceiptProjection.mjs";
import { readSubmittedSack } from "./retail-sack-custody/retailSackBatchModel";
import type Decimal from "decimal.js";
import { and, eq, isNull } from "drizzle-orm";
import { companies, locations, retailStockOperations } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { ensureRetailAccountingSettingsTx } from "./retail-accounting-settings/retailAccountingSettingsService";
import { addMovement, lockInventoryRowExact, setSackInventoryQuantity } from "./retailStockLedger";
import { writeRetailSupplierCatalogBatchTx } from "./retail-supplier-catalog-batch/retailSupplierCatalogBatch";
import { validateSackCatalogTx, validateSackContentMediaTx } from "./retail-sack-custody/validateSackContentsTx";
import { pendingSackStoredMetadata } from "./retail-sack-custody/retailPendingSackService";
import { postRetailJournalTx, type RetailJournalActor } from "./retail-sack-custody/retailLedgerPosting";
import { lockCompany } from "../../lib/companyLocks";

type Submission = {
  tx: DbTransaction;
  companyId: number;
  operationId: number;
  actor: RetailJournalActor;
  expectedVersion: number;
  allocationFingerprint: string;
};
type Operation = typeof retailStockOperations.$inferSelect;
type ReadySubmission = Submission & Awaited<ReturnType<typeof reviewSubmission>>;
async function lockPendingSack({ tx, companyId, operationId }: Submission) {
  await assertTransactionCompanyScope(tx, companyId);
  await lockCompany(tx, "sackReceipts", companyId);
  const [company] = await tx
    .select()
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.active, true)))
    .limit(1);
  if (!company || company.companyType !== "retail" || company.baseCurrency !== "USD")
    throw Error("Active USD Retail company required");
  const [operation] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, operationId),
        eq(retailStockOperations.operationType, "pending_sack")
      )
    )
    .limit(1)
    .for("update");
  if (!operation) throw new Error("Pending sack not found");
  return operation;
}

async function reviewSubmission(
  { tx, companyId, operationId, expectedVersion, allocationFingerprint }: Submission,
  operation: Operation
) {
  const meta = pendingSackStoredMetadata.parse(operation.metadata);
  if (meta.version !== expectedVersion) throw new Error("Sack contents changed; reload before submitting");
  const plan = planSackSubmission(companyId, operationId, operation.metadata);
  if (plan.fingerprint !== allocationFingerprint) throw Error("Sack allocation changed; review it again");
  const date = await companyBusinessDate(companyId, tx);
  const closedThrough = await companyClosedThroughTx(tx, companyId);
  if (closedThrough && date <= closedThrough) throw Error("Submission date is in a closed accounting period");
  if (date < meta.invoiceDate) throw Error("Submission cannot precede the sack receipt");
  await assertSackPendingAssetTx(tx, companyId, operationId, meta);
  await validateSackContentMediaTx(tx, companyId, meta.contents);
  await validateSackCatalogTx(tx, companyId, meta.contents);
  const [location] = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(
      and(
        eq(locations.companyId, companyId),
        eq(locations.id, meta.locationId),
        eq(locations.active, true),
        isNull(locations.deletedAt)
      )
    )
    .limit(1);
  if (!location) throw new Error("Receiving location is no longer active");
  const allocation = plan.allocation;
  const allocations = new Map(allocation.lines.map((line) => [line.rowNumber, line]));
  const baseTotal = new MoneyDecimal(meta.baseTotal);
  if (baseTotal.gt(0) && (!meta.voucherId || !meta.pendingAccountId)) {
    throw new Error("Missing confirmed supplier payable evidence");
  }
  return { operation, meta, date, allocation, allocations, baseTotal };
}

async function createReceivingBatches({ tx, companyId, meta, operationId, allocations }: ReadySubmission) {
  const catalog = await writeRetailSupplierCatalogBatchTx(
    tx,
    companyId,
    meta.contents.map((line) => {
      const cost = allocations.get(line.rowNumber);
      if (!cost) throw new Error("Incomplete sack allocation");
      return {
        ...line,
        costPrice: new MoneyDecimal(cost.totalCost).div(cost.quantity).toDecimalPlaces(6).toNumber(),
      };
    }),
    { sack: true }
  );
  const variants = new Map<number, { quantity: number; value: Decimal }>();
  const batches = meta.contents.map((line, index) => {
    const cost = allocations.get(line.rowNumber);
    const assigned = catalog.rows[index];
    if (!cost || !assigned || assigned.rowNumber !== line.rowNumber)
      throw new Error("Sack catalog allocation mismatch");
    const previous = variants.get(assigned.variantId) ?? { quantity: 0, value: new MoneyDecimal(0) };
    variants.set(assigned.variantId, {
      quantity: previous.quantity + cost.quantity,
      value: previous.value.plus(cost.totalCost),
    });
    return {
      sackId: operationId,
      rowNumber: line.rowNumber,
      variantId: assigned.variantId,
      barcode: assigned.barcode,
      locationId: meta.locationId,
      offset: 0,
      quantity: cost.quantity,
      status: "receiving" as const,
      originalQuantity: cost.quantity,
      unitCostFloor: cost.unitCostFloor,
      higherCostQuantity: cost.higherCostQuantity,
      totalCost: cost.totalCost,
    };
  });
  return { variants, batches };
}

async function receiveStock(
  { tx, companyId, operationId, meta, actor }: ReadySubmission,
  variants: Awaited<ReturnType<typeof createReceivingBatches>>["variants"]
) {
  const deltas: string[] = [];
  for (const [variantId, addition] of [...variants].sort((a, b) => a[0] - b[0])) {
    const before = await lockInventoryRowExact(tx, companyId, variantId, meta.locationId);
    const projected = projectSackReceipt(
      before.quantity,
      before.averageCost,
      addition.quantity,
      addition.value.toFixed(6),
      before.exactValue
    );
    deltas.push(projected.valueDelta);
    await setSackInventoryQuantity(
      tx,
      { companyId, variantId, locationId: meta.locationId },
      projected.quantity,
      projected.averageCost,
      addition.value.toFixed(6)
    );
    await addMovement(tx, {
      companyId,
      variantId,
      locationId: meta.locationId,
      movementType: "receive",
      before: before.quantity,
      after: projected.quantity,
      quantityDelta: addition.quantity,
      eventKey: `pending-sack:${operationId}:submit:${variantId}`,
      referenceType: "pending_sack",
      referenceId: operationId,
      createdBy: actor.userId,
      metadata: { sackId: operationId, sackReference: meta.sackReference, baseValue: addition.value.toFixed(6) },
    });
  }
  // The current aggregate ledger is six-decimal average cost. Refuse a
  // receipt that cannot reconcile at ledger precision; replacing that
  // projection with the exact batch ledger is a separate required gate.
  const reconciliation = reconcileSackReceipt(deltas, meta.baseTotal);
  return reconciliation;
}

async function postReceivingJournal({ tx, companyId, operationId, meta, date, baseTotal, actor }: ReadySubmission) {
  const settings = await ensureRetailAccountingSettingsTx(tx, companyId, meta.locationId);
  let reclassificationVoucherId: number | null = null;
  if (baseTotal.gt(0)) {
    if (settings.inventoryAssetLedgerAccountId === meta.pendingAccountId)
      throw new Error("Pending and receiving accounts must differ");
    reclassificationVoucherId = await postRetailJournalTx(tx, {
      companyId,
      locationId: meta.locationId,
      voucherNumber: `RETAIL-SACK-SUB-${operationId}`,
      sourceType: "retail-sack-submission",
      sourceId: String(operationId),
      description: `Allocate pending sack ${meta.sackReference} to retail stock`,
      voucherDate: date,
      actor,
      reason: "Submit pending sack contents",
      lines: [
        {
          ledgerAccountId: settings.inventoryAssetLedgerAccountId,
          amount: baseTotal,
          narration: "Received retail stock",
        },
        {
          ledgerAccountId: meta.pendingAccountId,
          amount: baseTotal.negated(),
          narration: "Clear pending sack stock",
        },
      ],
    });
    if (!reclassificationVoucherId) throw new Error("Sack reclassification voucher missing");
  }
  return { settings, reclassificationVoucherId };
}

export async function submitPendingSack(
  companyId: number,
  operationId: number,
  expectedVersion: number,
  actor: RetailJournalActor,
  allocationFingerprint: string
) {
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) throw new Error("Invalid sack version");
  if (!/^[a-f0-9]{64}$/.test(allocationFingerprint)) throw Error("Review the exact sack allocation before submitting");
  return db.transaction(async (tx) => {
    const submission = { tx, companyId, operationId, actor, expectedVersion, allocationFingerprint };
    const operation = await lockPendingSack(submission);
    if (
      operation.metadata.status === "submitted" &&
      operation.metadata.submittedVersion === expectedVersion &&
      operation.metadata.allocationFingerprint === allocationFingerprint
    ) {
      return { operationId, replayed: true, ...operation.metadata };
    }

    const ready = { ...submission, ...(await reviewSubmission(submission, operation)) };
    const { meta, date, allocation } = ready;
    const { variants, batches } = await createReceivingBatches(ready);
    const reconciliation = await receiveStock(ready, variants);
    const { settings, reclassificationVoucherId } = await postReceivingJournal(ready);
    const metadata = {
      ...operation.metadata,
      status: "submitted",
      submittedVersion: meta.version,
      version: meta.version + 1,
      submittedAt: new Date().toISOString(),
      submittedBy: actor.userId,
      quantity: allocation.quantity,
      allocation,
      batches,
      reclassificationVoucherId,
      allocationFingerprint,
      reconciliation,
      submittedDate: date,
      receivingAccountId: settings.inventoryAssetLedgerAccountId,
    };
    readSubmittedSack(operationId, metadata);
    await tx
      .update(retailStockOperations)
      .set({ metadata })
      .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operationId)));
    return { operationId, replayed: false, ...metadata };
  });
}
