import Decimal from "decimal.js";
import type { DbTransaction } from "../../../db";
import { and, eq, sql } from "drizzle-orm";
import { reverseInventoryByExactValue } from "../../../inventoryHelper";
import * as schema from "@shared/schema";
import { retireVouchersTx } from "../../accounting/voucher-retirement/voucherRetirement";
import type { VoucherRetirementActor } from "../../accounting/voucher-retirement/voucherRetirement";
import { createDatabaseStockMovementAdapter } from "../../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../../inventory/stockMovementIntegrityService";

import { MoneyDecimal, toMoney } from "../../../lib/money";

import { offloadMovement } from "./offloadMovement";
import { buildItemMap } from "./types";
import { assertNoLinkedSupplierReturnsTx } from "./assertNoLinkedSupplierReturnsTx";
import { assertPropertiesLocalReceivingTx } from "./assertPropertiesLocalReceivingTx";
import { verifiedLocalOffloadChargeVoucherIdsTx } from "./verifiedLocalOffloadChargeVoucherIdsTx";

const canonicalStockMovementAdapter = createDatabaseStockMovementAdapter();

export interface ReverseExistingOffloadOptions {
  sourceType?: "container_offload_reverse" | "container-reverse-offload";
  actor?: VoucherRetirementActor;
  retirementReason?: string;
}

async function deleteVoucherWithEntries(
  tx: DbTransaction,
  companyId: number,
  voucherId: number,
  options: ReverseExistingOffloadOptions
): Promise<void> {
  // Wave 16 (A): retired — soft-deleted with its lines, audited, its number and
  // durable posting identity released together, so a later re-offload posts a
  // new identity generation instead of replaying the old marker.
  await retireVouchersTx(tx, {
    companyId,
    voucherIds: [voucherId],
    reason: options.retirementReason ?? "container-offload-reversed",
    actor: options.actor,
  });
}

/**
 * Reverses an offload's stock and removes its vouchers and record. Returns the
 * signed change of the stock sub-ledger it made (the sum of the reversals'
 * valueDelta), for the pre-cut-over movement journal (wave 15, C1).
 */
export async function reverseExistingOffload(
  tx: DbTransaction,
  container: typeof schema.containers.$inferSelect,
  existingOffload: typeof schema.containerOffloads.$inferSelect,
  lineItems: Array<{ stockItemId: number; quantity: string; rate: string }>,
  options: ReverseExistingOffloadOptions = {}
): Promise<Decimal> {
  const sourceType = options.sourceType ?? "container_offload_reverse";
  const legacySourceType =
    sourceType === "container-reverse-offload"
      ? "container-reverse-offload-legacy"
      : "container_offload_reverse_legacy";
  const exactValueSourceType =
    sourceType === "container-reverse-offload" ? "container-reverse-offload" : "container-offload-reverse";
  // Also protect edit/re-offload flows that reverse the original receipt.
  const receiptPolicy = await assertPropertiesLocalReceivingTx(tx, container.companyId, container.id);
  const verifiedChargeIds = receiptPolicy.enrolled
    ? await verifiedLocalOffloadChargeVoucherIdsTx(tx, container.companyId, container.id, container.containerNumber)
    : null;
  await assertNoLinkedSupplierReturnsTx(tx, container.companyId, existingOffload.id);
  let subLedgerDelta: Decimal;
  const storedItems = await tx
    .select()
    .from(schema.containerOffloadItems)
    .where(eq(schema.containerOffloadItems.offloadId, existingOffload.id));
  const occurredAt = new Date().toISOString();
  const details = { sourceType, legacySourceType, exactValueSourceType, occurredAt, options } as const;

  // The stock comes back out at exactly the value the offload moved into the
  // sub-ledger (value_moved; the line value on a legacy line), so the
  // sub-ledger and the stock-in journal (removed with the offload) agree.
  // The company is passed so a reversal that takes the row short records its
  // negative layer.
  if (storedItems.length > 0) {
    subLedgerDelta = await reverseStoredItems(tx, container, existingOffload, storedItems, details);
  } else {
    subLedgerDelta = await reverseLegacyItems(tx, container, existingOffload, lineItems, details);
  }

  await tx.delete(schema.containerOffloadItems).where(eq(schema.containerOffloadItems.offloadId, existingOffload.id));

  await retireOffloadVouchers(tx, container, options, verifiedChargeIds, receiptPolicy);
  await tx.delete(schema.containerOffloads).where(eq(schema.containerOffloads.id, existingOffload.id));
  return subLedgerDelta;
}

async function reverseStoredItems(
  tx: DbTransaction,
  container: typeof schema.containers.$inferSelect,
  existingOffload: typeof schema.containerOffloads.$inferSelect,
  storedItems: (typeof schema.containerOffloadItems.$inferSelect)[],
  details: ReversalDetails
) {
  let subLedgerDelta: Decimal = new MoneyDecimal(0);
  const { sourceType, exactValueSourceType, occurredAt, options } = details;
  for (const item of storedItems) {
    const quantity = toMoney(item.quantity);
    const totalValue = toMoney(item.valueMoved ?? item.totalValue);
    const reversed = await reverseInventoryByExactValue(
      tx,
      existingOffload.locationId,
      item.stockItemId,
      quantity.toNumber(),
      totalValue.toFixed(2),
      container.companyId,
      `${exactValueSourceType}:${existingOffload.id}`
    );
    if (reversed) subLedgerDelta = subLedgerDelta.plus(toMoney(reversed.valueDelta));
    await postStockMovementTx(
      tx,
      {
        companyId: container.companyId,
        stockItemId: item.stockItemId,
        ...offloadMovement("taken back", quantity, existingOffload.locationId),
        unitCost: !quantity.isZero()
          ? Decimal.max(totalValue.dividedBy(quantity), 0).toDecimalPlaces(6).toString()
          : "0",
        occurredAt,
        source: {
          sourceType,
          sourceId: String(existingOffload.id),
          idempotencyKey: `${sourceType}:${container.companyId}:${existingOffload.id}:${item.id}`,
        },
        actor: options.actor,
        allowNegativeStock: true,
      },
      canonicalStockMovementAdapter
    );
  }
  return subLedgerDelta;
}

async function reverseLegacyItems(
  tx: DbTransaction,
  container: typeof schema.containers.$inferSelect,
  existingOffload: typeof schema.containerOffloads.$inferSelect,
  lineItems: Parameters<typeof reverseExistingOffload>[3],
  details: ReversalDetails
) {
  let subLedgerDelta: Decimal = new MoneyDecimal(0);
  const { sourceType, legacySourceType, exactValueSourceType, occurredAt, options } = details;
  const legacyAdditionalCost = toMoney(existingOffload.additionalCostPerBale);
  const legacyItems = buildItemMap(lineItems);
  for (const [stockItemId, item] of legacyItems) {
    const estimatedValue = item.weightedRateSum.plus(item.totalQuantity.times(legacyAdditionalCost)).toDecimalPlaces(2);
    const reversed = await reverseInventoryByExactValue(
      tx,
      existingOffload.locationId,
      stockItemId,
      item.totalQuantity.toNumber(),
      estimatedValue.toFixed(2),
      container.companyId,
      `${exactValueSourceType}:${existingOffload.id}`
    );
    if (reversed) subLedgerDelta = subLedgerDelta.plus(toMoney(reversed.valueDelta));
    await postStockMovementTx(
      tx,
      {
        companyId: container.companyId,
        stockItemId,
        ...offloadMovement("taken back", item.totalQuantity, existingOffload.locationId),
        unitCost: !item.totalQuantity.isZero()
          ? Decimal.max(estimatedValue.dividedBy(item.totalQuantity), 0).toDecimalPlaces(6).toString()
          : "0",
        occurredAt,
        source: {
          sourceType: legacySourceType,
          sourceId: String(existingOffload.id),
          idempotencyKey: `${sourceType}:legacy:${container.companyId}:${existingOffload.id}:${stockItemId}`,
        },
        actor: options.actor,
        allowNegativeStock: true,
      },
      canonicalStockMovementAdapter
    );
  }
  return subLedgerDelta;
}

export async function retireOffloadVouchers(
  tx: DbTransaction,
  container: typeof schema.containers.$inferSelect,
  options: ReverseExistingOffloadOptions,
  verifiedChargeIds: Awaited<ReturnType<typeof verifiedLocalOffloadChargeVoucherIdsTx>> | null,
  receiptPolicy: Awaited<ReturnType<typeof assertPropertiesLocalReceivingTx>>
) {
  const containerPattern = `%container ${container.containerNumber}%`;
  const localVouchers =
    verifiedChargeIds !== null
      ? verifiedChargeIds.map((id) => ({ id }))
      : await tx
          .select({ id: schema.vouchers.id })
          .from(schema.vouchers)
          .where(
            and(
              eq(schema.vouchers.companyId, container.companyId),
              sql`(
          (
            LOWER(${schema.vouchers.description}) LIKE LOWER(${containerPattern})
            AND (
              ${schema.vouchers.voucherNumber} LIKE 'DUTY-%' OR
              ${schema.vouchers.voucherNumber} LIKE 'OFFICE-%' OR
              ${schema.vouchers.voucherNumber} LIKE 'TRANS-%' OR
              ${schema.vouchers.voucherNumber} LIKE 'CHG-%' OR
              ${schema.vouchers.voucherNumber} LIKE 'XFER-%'
            )
          )
          OR ${schema.vouchers.voucherNumber} LIKE ${`SP-OTW-REV-ERP-${container.id}-%`}
          OR ${schema.vouchers.voucherNumber} LIKE ${`SP-STOCK-ERP-${container.id}-%`}
          OR ${schema.vouchers.voucherNumber} LIKE ${`SP-AGENT-SETTLE-${container.id}-%`}
        )`
            )
          );

  for (const voucher of localVouchers) {
    await deleteVoucherWithEntries(tx, container.companyId, voucher.id, options);
  }

  // Verified local Factory receipts have no parent-agent posting. Never
  // inspect or retire the former parent's journals for this path.
  const parentAgentVouchers = receiptPolicy.enrolled
    ? []
    : await tx
        .select({ id: schema.vouchers.id })
        .from(schema.vouchers)
        .where(
          and(
            eq(schema.vouchers.companyId, 1),
            sql`${schema.vouchers.voucherNumber} LIKE ${`SP-AGENT-ERP-${container.id}-%`}`
          )
        );
  for (const voucher of parentAgentVouchers) {
    await deleteVoucherWithEntries(tx, 1, voucher.id, options);
  }
}

type ReversalDetails = {
  sourceType: NonNullable<ReverseExistingOffloadOptions["sourceType"]>;
  legacySourceType: "container-reverse-offload-legacy" | "container_offload_reverse_legacy";
  exactValueSourceType: string;
  occurredAt: string;
  options: ReverseExistingOffloadOptions;
};
