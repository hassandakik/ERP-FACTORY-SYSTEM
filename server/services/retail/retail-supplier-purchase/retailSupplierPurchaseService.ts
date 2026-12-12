import { writeOrdinarySackStockTx } from "../ordinarySackStockTx";
import { lockSackPosCompanyTx } from "../retailSackPosStockTx";
import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { retailStockOperations } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { postBalancedVoucherTx } from "../../accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../../accounting/database-posting-dependencies/databasePostingDependencies";
import { ensureRetailAccountingSettingsTx } from "../retail-accounting-settings/retailAccountingSettingsService";
import { addMovement, lockInventoryRow, setInventoryQuantity } from "../retailStockLedger";
import { writeRetailSupplierCatalogBatchTx } from "../retail-supplier-catalog-batch/retailSupplierCatalogBatch";
import type { RetailSupplierPurchaseItem } from "../retailSupplierPurchaseHistory";
import { parseRetailSupplierPurchase } from "./parseRetailSupplierPurchase";
export {
  retailSupplierPurchaseSchema,
  retailSupplierPurchaseFingerprint,
  type RetailSupplierPurchaseInput,
} from "./parseRetailSupplierPurchase";
import { beginRetailSupplierPurchaseOperation, responseOf } from "./beginRetailSupplierPurchaseOperation";

const postingDependencies = createDatabasePostingDependencies();

type Prepared = ReturnType<typeof parseRetailSupplierPurchase>;
type Scope = Prepared & {
  tx: DbTransaction;
  companyId: number;
  actor: { userId: string; username?: string | null };
  operation: { id: number };
};
type Line = Prepared["input"]["lines"][number];
type Assigned = Awaited<ReturnType<typeof writeRetailSupplierCatalogBatchTx>>["rows"][number];
async function writePurchaseLine(
  { tx, companyId, input, actor, rate, currency, operation }: Scope,
  line: Line,
  assigned: Assigned
) {
  const stock = await lockInventoryRow(tx, companyId, assigned.variantId, input.locationId);
  const beforeQty = new Decimal(stock.quantity),
    beforeAvg = new Decimal(stock.averageCost);
  const addedQty = new Decimal(line.quantity),
    unitCost = new Decimal(line.costPrice).div(rate);
  const totalQty = beforeQty.plus(addedQty),
    basis = Decimal.max(0, beforeQty);
  const nextAverage = basis.lte(0)
    ? unitCost
    : basis.times(beforeAvg).plus(addedQty.times(unitCost)).div(basis.plus(addedQty));
  const avgStored = nextAverage.toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
  const traced = await writeOrdinarySackStockTx(tx, {
    companyId,
    locationId: input.locationId,
    variantId: assigned.variantId,
    actor,
    kind: "adjust",
    target: totalQty.toNumber(),
    gainCost: unitCost.toFixed(12),
    eventKey: "supplier-purchase:" + operation.id + ":" + line.rowNumber,
  });
  if (!traced)
    await setInventoryQuantity(
      tx,
      companyId,
      assigned.variantId,
      input.locationId,
      totalQty.toNumber(),
      avgStored.toNumber()
    );
  await addMovement(tx, {
    companyId,
    variantId: assigned.variantId,
    locationId: input.locationId,
    movementType: "receive",
    before: stock.quantity,
    after: totalQty.toNumber(),
    quantityDelta: line.quantity,
    eventKey: `supplier-purchase:${operation.id}:${line.rowNumber}`,
    referenceType: "supplier_purchase",
    referenceId: operation.id,
    createdBy: actor.userId,
    metadata: {
      ...(traced ? { sackStock: traced.allocation } : {}),
      supplierId: input.supplierId,
      invoiceReference: input.invoiceReference,
      invoiceCurrency: currency,
      invoiceUnitCost: line.costPrice,
      unitCostBase: unitCost.toDecimalPlaces(6).toFixed(6),
      barcode: assigned.barcode,
    },
  });
  return addedQty.times(unitCost);
}

function purchaseItem(line: Line, assigned: Assigned) {
  return {
    rowNumber: line.rowNumber,
    variantId: assigned.variantId,
    barcode: assigned.barcode,
    quantity: line.quantity,
    name: line.name,
    brand: line.brand,
    category: line.category,
    color: line.color,
    size: line.size,
    unitCost: new Decimal(line.costPrice).toFixed(4),
    sellingPrice: new Decimal(line.sellingPrice).toFixed(4),
  };
}

async function receivePurchasedStock(scope: Scope) {
  const { tx, companyId, input, rate, debit } = scope;
  const catalog = await writeRetailSupplierCatalogBatchTx(
    tx,
    companyId,
    input.lines.map((line) => ({
      ...line,
      costPrice: new Decimal(line.costPrice).div(rate).toDecimalPlaces(6).toNumber(),
    }))
  );
  const items: RetailSupplierPurchaseItem[] = [];
  let receivedValue = new Decimal(0);
  for (const [index, line] of input.lines.entries()) {
    const assigned = catalog.rows[index];
    receivedValue = receivedValue.plus(await writePurchaseLine(scope, line, assigned));
    items.push(purchaseItem(line, assigned));
  }
  // Reconcile what this receipt adds, not the whole stock value change: a
  // receipt into oversold (negative) stock resets the average to the receipt
  // cost, which also revalues the oversold units and could never match.
  const baseTotal = debit?.baseDebitAmount ?? "0.000000";
  const bookedCost = new Decimal(baseTotal);
  if (!receivedValue.toDecimalPlaces(2).eq(bookedCost.toDecimalPlaces(2))) {
    throw new Error("Inventory valuation does not reconcile to supplier invoice; check stock cost/FX rate");
  }
  return { items, baseTotal };
}

async function postPurchaseJournal({
  tx,
  companyId,
  input,
  debit,
  credit,
  actor,
  currency,
  rateString,
  operation,
}: Scope) {
  let voucherId = 0;
  if (debit && credit) {
    const settings = await ensureRetailAccountingSettingsTx(tx, companyId, input.locationId);
    const posting = await postBalancedVoucherTx(
      tx,
      {
        voucher: {
          companyId,
          locationId: input.locationId,
          voucherNumber: `RETAIL-SUP-${operation.id}`,
          voucherType: "Journal",
          voucherDate: input.invoiceDate,
          totalAmount: debit.debitAmount,
          optional: false,
          currency,
          exchangeRate: rateString,
          sourceModule: "Retail",
          description: `Supplier purchase ${input.invoiceReference}`,
        },
        entries: [
          {
            ledgerAccountId: settings.inventoryAssetLedgerAccountId,
            ...debit,
            narration: `Retail stock received · ${input.invoiceReference}`,
          },
          {
            supplierId: input.supplierId,
            ...credit,
            narration: `Supplier credit for stock · ${input.invoiceReference}`,
          },
        ],
        source: {
          sourceType: "retail-supplier-purchase",
          sourceId: String(operation.id),
          idempotencyKey: `retail-supplier-purchase:${companyId}:${operation.id}`,
        },
        actor: { userId: actor.userId, username: actor.username ?? null, reason: "Retail supplier stock purchase" },
      },
      postingDependencies
    );
    if (posting.replayed) throw new Error("Unexpected accounting replay; receipt not applied");
    voucherId = posting.voucher.id;
  }
  return voucherId;
}

async function recordPurchase(
  { tx, companyId, input, operation, fingerprint, currency, rateString, transactionTotal }: Scope,
  { baseTotal, items }: Awaited<ReturnType<typeof receivePurchasedStock>>,
  voucherId: number
) {
  const responseMeta = {
    operationType: "supplier_purchase",
    operationId: operation.id,
    fingerprint,
    supplierId: input.supplierId,
    locationId: input.locationId,
    invoiceReference: input.invoiceReference,
    sackCode: input.sackReference === undefined ? null : `SACK-ID-${operation.id}`,
    sackReference: input.sackReference || null,
    invoiceDate: input.invoiceDate,
    partialReceipt: input.partialReceipt,
    deliveryReference: input.partialReceipt ? input.deliveryReference.trim() : "",
    invoiceFileId: input.invoiceFileId ?? null,
    currency,
    exchangeRate: rateString,
    voucherId,
    zeroValueUnposted: transactionTotal.isZero(),
    purchaseTotal: transactionTotal.toFixed(6),
    baseTotal,
    variantCount: new Set(items.map((line) => line.variantId)).size,
    unitsReceived: items.reduce((total, line) => total + line.quantity, 0),
    items,
  };
  await tx
    .update(retailStockOperations)
    .set({ metadata: responseMeta })
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operation.id)));
  return { replayed: false, ...responseOf(responseMeta) };
}

// Catalog, barcode, inventory, payable, and durable request key share one DB transaction.
export async function postRetailSupplierPurchase(
  companyId: number,
  actor: { userId: string; username?: string | null },
  raw: unknown
) {
  const retailSupplierPurchase = parseRetailSupplierPurchase(raw);
  const { input, currency, fingerprint } = retailSupplierPurchase;
  return db.transaction(async (tx) => {
    await lockSackPosCompanyTx(tx, companyId);
    const retailSupplierPurchaseOperation = await beginRetailSupplierPurchaseOperation(
      { input, fingerprint, currency },
      tx,
      companyId,
      actor
    );
    if (retailSupplierPurchaseOperation.done) return retailSupplierPurchaseOperation.value;
    const { operation } = retailSupplierPurchaseOperation;
    if (!operation) throw new Error("Cannot create supplier purchase receipt");

    const scope = { tx, companyId, actor, operation, ...retailSupplierPurchase };
    const receipt = await receivePurchasedStock(scope);
    const voucherId = await postPurchaseJournal(scope);
    return recordPurchase(scope, receipt, voucherId);
  });
}
