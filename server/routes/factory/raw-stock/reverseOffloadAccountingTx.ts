// Extracted from ./createReverseOffload.ts
import type { Request } from "express";
import Decimal from "decimal.js";
import { and, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import {
  factoryContainerCommissions,
  factoryContainerReceipts,
  factoryContainers,
  factoryDaybookEntries,
  factoryOffloadAdditionalCharges,
  factoryRawStock,
  factorySuppliers,
  vouchers,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import {
  getAuthoritativeSupplierRemainingKg,
  getLockedSupplierRate,
} from "../../../services/factory/rawStockLockedRate";
import { retireVouchersTx, sessionRetirementActor } from "../../../services/accounting/voucher-retirement/voucherRetirement";
import {
  REVERSAL_STATUS_MESSAGE,
  ReverseOffloadError,
  consumingMixBatchMessage,
  findConsumingMixBatchCodes,
  isReversibleStatus,
} from "./findConsumingMixBatchCodes";

export async function reverseOffloadAccountingTx(
  tx: DbTransaction,
  containerId: number,
  companyId: number,
  req: Request
) {
  // The container row is the reversal's ownership token. Locking it before
  // anything is read is what makes a double-submit safe: without it two
  // simultaneous reversals both saw OFFLOADED, both deleted the offload's
  // daybook and vouchers, both re-applied the supplier locked-rate
  // correction, and both re-posted the pre-offload freight voucher — one
  // reversal requested, two sets of financial effects committed.
  const [lockedContainer] = await tx
    .select()
    .from(factoryContainers)
    .where(and(eq(factoryContainers.id, containerId), eq(factoryContainers.companyId, companyId)))
    .for("update");

  if (!lockedContainer) throw new ReverseOffloadError("Container not found", 404);
  if (!isReversibleStatus(lockedContainer.status)) {
    // Already reversed by the request that held the lock first. Reported as
    // 400 rather than 409 on purpose: the client's accounting-identity guard
    // treats a codeless 409 as an uncertain outcome and would keep the
    // request identity pending forever, retrying a reversal that is
    // definitively finished.
    throw new ReverseOffloadError(REVERSAL_STATUS_MESSAGE, 400);
  }

  const blockedBy = await findConsumingMixBatchCodes(tx, companyId, containerId);
  if (blockedBy.length > 0) {
    throw new ReverseOffloadError(consumingMixBatchMessage(blockedBy), 400);
  }

  // A post-offload charge has independent cost adjustments and its own
  // FACTORY-POC voucher. Deleting the charge during reversal would orphan
  // that voucher and lose its cost history. Require an audited UNDO of
  // each charge first (in its own financial transaction).
  const activePostOffloadCharges = await tx
    .select({ id: factoryOffloadAdditionalCharges.id })
    .from(factoryOffloadAdditionalCharges)
    .where(
      and(
        eq(factoryOffloadAdditionalCharges.companyId, companyId),
        eq(factoryOffloadAdditionalCharges.containerId, containerId),
        isNull(factoryOffloadAdditionalCharges.deletedAt)
      )
    )
    .for("update");
  if (activePostOffloadCharges.length > 0) {
    throw new ReverseOffloadError(
      `Cannot reverse offload while ${activePostOffloadCharges.length} post-offload charge(s) remain active. Undo those charges first so their vouchers and supplier costing are reversed safely.`,
      400
    );
  }

  const container = lockedContainer;
  // 1. Find the raw stock entry for this container (fetch full cost fields
  //    so we can compute the supplier locked-rate correction below).
  const [rawStockRow] = await tx
    .select({
      id: factoryRawStock.id,
      receivedKg: factoryRawStock.receivedKg,
      usedKg: factoryRawStock.usedKg,
      costPerKgUsd: factoryRawStock.costPerKgUsd,
    })
    .from(factoryRawStock)
    .where(and(eq(factoryRawStock.companyId, companyId), eq(factoryRawStock.containerId, containerId)));

  // 2. Find commission records for this container
  const commissionRows = await tx
    .select({ id: factoryContainerCommissions.id })
    .from(factoryContainerCommissions)
    .where(
      and(
        eq(factoryContainerCommissions.companyId, companyId),
        eq(factoryContainerCommissions.containerId, containerId)
      )
    );
  const commissionIds = commissionRows.map((r) => r.id);

  // 3. Delete daybook entries tied to this offload:
  //    - OFFLOAD_RAW_STOCK referencing the raw stock row id
  //    - COMMISSION referencing each commission record id
  //    - FREIGHT / OTHER_CHARGE / DUTY referencing the container id
  if (rawStockRow) {
    await tx
      .delete(factoryDaybookEntries)
      .where(
        and(
          eq(factoryDaybookEntries.companyId, companyId),
          eq(factoryDaybookEntries.txType, "OFFLOAD_RAW_STOCK"),
          eq(factoryDaybookEntries.referenceId, rawStockRow.id)
        )
      );
  }
  if (commissionIds.length > 0) {
    await tx
      .delete(factoryDaybookEntries)
      .where(
        and(
          eq(factoryDaybookEntries.companyId, companyId),
          eq(factoryDaybookEntries.txType, "COMMISSION"),
          inArray(factoryDaybookEntries.referenceId, commissionIds)
        )
      );
  }
  // FREIGHT, OTHER_CHARGE, DUTY entries all reference containerId directly
  await tx
    .delete(factoryDaybookEntries)
    .where(
      and(
        eq(factoryDaybookEntries.companyId, companyId),
        inArray(factoryDaybookEntries.txType, ["FREIGHT", "OTHER_CHARGE", "DUTY"]),
        eq(factoryDaybookEntries.referenceId, containerId)
      )
    );

  // 4. Delete all double-entry accounting vouchers created at or after offload for this container:
  //    FACTORY-COMM-{id}-*   commission vouchers (from offload or pre-registration)
  //    FACTORY-FREIGHT-{id}-*  freight vouchers
  //    FACTORY-OC-{id}-*       other-charge and additional-charge vouchers
  //    (FACTORY-IMPORT-{id}-* and FACTORY-PAY-* are intentionally preserved)
  const containerVouchers = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.sourceModule, "FACTORY"),
        or(
          ilike(vouchers.voucherNumber, `FACTORY-COMM-${containerId}-%`),
          ilike(vouchers.voucherNumber, `FACTORY-FREIGHT-${containerId}-%`),
          ilike(vouchers.voucherNumber, `FACTORY-OC-${containerId}-%`),
          ilike(vouchers.voucherNumber, `FACTORY-DUTY-${containerId}-%`)
        )
      )
    );
  if (containerVouchers.length > 0) {
    const vIds = containerVouchers.map((v) => v.id);
    // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
    await retireVouchersTx(tx, {
      companyId,
      voucherIds: vIds,
      reason: "factory-raw-stock-offload-reverse",
      actor: sessionRetirementActor(req),
    });
  }
  // 4b. Correct the supplier's locked rate before removing this container's
  //     stock. The offload moving-average blended this container's cost/kg
  //     into the supplier rate; reversing the offload must undo that blend.
  //
  //     Formula:
  //       supplierRemainingKgBefore = authoritative remaining kg (includes this row)
  //       containerRemainingKg      = rawStock.receivedKg - rawStock.usedKg
  //       supplierValueBefore       = supplierRemainingKgBefore × currentLockedRate
  //       containerRemainingValue   = containerRemainingKg × rawStock.costPerKgUsd
  //       supplierRemainingKgAfter  = supplierRemainingKgBefore − containerRemainingKg
  //       newLockedRate             = (supplierValueBefore − containerRemainingValue)
  //                                    ÷ supplierRemainingKgAfter  (or 0 when denom ≤ 0)
  if (container.supplierId && rawStockRow) {
    const currentLockedRate = await getLockedSupplierRate(tx, companyId, container.supplierId, {
      forUpdate: true,
    });
    const supplierRemainingKgBefore = new Decimal(
      await getAuthoritativeSupplierRemainingKg(tx, companyId, container.supplierId)
    );
    const resolveContainerRemainingKg = () => new Decimal(rawStockRow.receivedKg || "0").minus(
      new Decimal(rawStockRow.usedKg || "0")
    );
    const containerRemainingKg = resolveContainerRemainingKg();
    const supplierValueBefore = supplierRemainingKgBefore.times(currentLockedRate);
    const containerRemainingValue = containerRemainingKg.times(new Decimal(rawStockRow.costPerKgUsd || "0"));
    const supplierRemainingKgAfter = supplierRemainingKgBefore.minus(containerRemainingKg);
    let newLockedRate: Decimal;
    if (supplierRemainingKgAfter.lte(0)) {
      newLockedRate = new Decimal(0);
    } else {
      newLockedRate = supplierValueBefore.minus(containerRemainingValue).div(supplierRemainingKgAfter);
      // Clamp tiny floating-point negatives caused by rounding
      if (newLockedRate.lt(0)) newLockedRate = new Decimal(0);
    }
    await tx
      .update(factorySuppliers)
      .set({
        currentRawMaterialCostPerKgUsd: newLockedRate.toDecimalPlaces(8).toFixed(8),
        updatedAt: new Date(),
      })
      .where(and(eq(factorySuppliers.id, container.supplierId), eq(factorySuppliers.companyId, companyId)));
  }

  // 4c. Soft-delete all receipt history for this container — marks every
  //     factoryContainerReceipts row as deleted so subsequent receipt queries
  //     (and the available-containers endpoint) see a clean slate. Hard-deletes
  //     of raw stock and commission follow below.
  await tx
    .update(factoryContainerReceipts)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(factoryContainerReceipts.companyId, companyId),
        eq(factoryContainerReceipts.containerId, containerId),
        isNull(factoryContainerReceipts.deletedAt)
      )
    );

  // 5. Delete offload records: raw stock, commission records, additional charges, mix-batch links
  await tx
    .delete(factoryRawStock)
    .where(and(eq(factoryRawStock.companyId, companyId), eq(factoryRawStock.containerId, containerId)));
  await tx
    .delete(factoryContainerCommissions)
    .where(
      and(
        eq(factoryContainerCommissions.companyId, companyId),
        eq(factoryContainerCommissions.containerId, containerId)
      )
    );
  return { container };
}
