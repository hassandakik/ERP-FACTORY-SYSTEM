import { postFactoryVoucherTx } from "../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { createDatabaseStockMovementAdapter } from "../../services/inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../../services/inventory/stockMovementIntegrityService";
import { eq, and, isNull } from "drizzle-orm";
import { inventoryMoney, inventoryQuantity, inventoryUnitCost, toInventoryDecimal } from "../../lib/inventoryMath";
import { db } from "../../db";
import * as schema from "@shared/schema";
import type { ContainerOffload } from "@shared/schema";
import { prepareContainerOffload } from "./prepareContainerOffload";
import { recordOffloadStockAndCharges } from "./recordOffloadStockAndCharges";

const canonicalStockMovementAdapter = createDatabaseStockMovementAdapter();

export async function offloadContainer(
  containerId: number,
  locationId: number,
  duties: string,
  dutiesAccountId: number | null | undefined,
  officeCharges: string,
  officeChargesAccountId: number | null | undefined,
  officeChargesCashAccountId: number | null | undefined,
  transferCharges: string,
  transportFees: string,
  transportAccountId: number | null | undefined,
  additionalCharges: Array<{ description: string; amount: number; ledgerAccountId: number }> = [],
  offloadDate?: string,
  inventoryCostCorrections: Array<{ stockItemId: number; correctRate: number }> = []
): Promise<ContainerOffload> {
  const offloadPlan = await prepareContainerOffload(
    containerId,
    additionalCharges,
    duties,
    officeCharges,
    transferCharges,
    transportFees
  );
  const { off1, container, totalCharges, totalBales, additionalCostPerBale, offloadItemsToStore } = offloadPlan;

  const offload = await db.transaction(async (tx) => {
    const offloadPosting = await recordOffloadStockAndCharges(
      { off1, container },
      inventoryCostCorrections,
      tx,
      locationId,
      offloadDate,
      duties,
      containerId,
      dutiesAccountId,
      officeChargesAccountId,
      officeChargesCashAccountId,
      officeCharges,
      transportFees,
      transportAccountId
    );
    const { location, voucherDate, findOrCreateExpenseAccount, importChargesParentId } = offloadPosting;

    if (toInventoryDecimal(transferCharges).isPositive()) {
      const transferExpenseAccountId = await findOrCreateExpenseAccount(
        "TRANSFER_CHARGES",
        "Transfer Charges",
        importChargesParentId
      );
      let transferPayableAccounts = await tx
        .select()
        .from(schema.ledgerAccounts)
        .where(
          and(
            eq(schema.ledgerAccounts.companyId, location.companyId),
            eq(schema.ledgerAccounts.code, "TRANSFER_PAYABLE"),
            isNull(schema.ledgerAccounts.deletedAt)
          )
        )
        .limit(1);
      if (!transferPayableAccounts.length) {
        const [newAccount] = await tx
          .insert(schema.ledgerAccounts)
          .values({
            companyId: location.companyId,
            code: "TRANSFER_PAYABLE",
            name: "Transfer Charges Payable",
            accountType: "Liability",
            subType: "Current Liability",
            openingBalance: "0",
            openingBalanceSide: "Cr",
          })
          .returning();
        transferPayableAccounts = [newAccount];
      }
      const amount = inventoryMoney(transferCharges);
      await postFactoryVoucherTx(tx, {
        companyId: location.companyId,
        voucherNumber: `XFER-${container.containerNumber}-${containerId}`,
        voucherType: "Payment",
        voucherDate,
        description: `Transfer charges for container ${container.containerNumber}`,
        sourceModule: "ERP",
        source: {
          sourceType: "container-offload",
          sourceId: String(location.companyId) + ":" + String(containerId),
          phase: "transfer",
        },
        lines: [
          {
            ledgerAccountId: transferExpenseAccountId,
            debit: amount,
            narration: `Transfer charges for container ${container.containerNumber}`,
          },
          {
            ledgerAccountId: transferPayableAccounts[0].id,
            credit: amount,
            narration: `Transfer charges for container ${container.containerNumber}`,
          },
        ],
      });
    }

    for (const [chargeIndex, charge] of additionalCharges.entries()) {
      if (!toInventoryDecimal(charge.amount).isPositive()) continue;
      const [creditAccount] = await tx
        .select({ accountType: schema.ledgerAccounts.accountType, name: schema.ledgerAccounts.name })
        .from(schema.ledgerAccounts)
        .where(and(eq(schema.ledgerAccounts.id, charge.ledgerAccountId), isNull(schema.ledgerAccounts.deletedAt)))
        .limit(1);
      if (!creditAccount) {
        throw new Error(
          `Additional charge "${charge.description}" references a deleted or non-existent ledger account (ID: ${charge.ledgerAccountId}).`
        );
      }
      if (["Direct Expense", "Indirect Expense"].includes(creditAccount.accountType)) {
        throw new Error(
          `Additional charge "${charge.description}" cannot credit the "${creditAccount.name}" account (type: ${creditAccount.accountType}).`
        );
      }
      const expenseAccountId = await findOrCreateExpenseAccount(
        "ADDITIONAL_CHARGES",
        "Additional Container Charges",
        importChargesParentId
      );
      const amount = inventoryMoney(charge.amount);
      await postFactoryVoucherTx(tx, {
        companyId: location.companyId,
        voucherNumber: `CHG-${container.containerNumber}-${containerId}-${chargeIndex}`,
        voucherType: "Payment",
        voucherDate,
        description: `${charge.description} for container ${container.containerNumber}`,
        sourceModule: "ERP",
        source: {
          sourceType: "container-offload",
          sourceId: String(location.companyId) + ":" + String(containerId) + ":" + String(chargeIndex),
          phase: "additional",
        },
        lines: [
          {
            ledgerAccountId: expenseAccountId,
            debit: amount,
            narration: `${charge.description} for container ${container.containerNumber}`,
          },
          {
            ledgerAccountId: charge.ledgerAccountId,
            credit: amount,
            narration: `${charge.description} for container ${container.containerNumber}`,
          },
        ],
      });
    }

    const [offloadRecord] = await tx
      .insert(schema.containerOffloads)
      .values({
        containerId,
        locationId,
        duties: inventoryMoney(duties),
        officeCharges: inventoryMoney(officeCharges),
        transferCharges: inventoryMoney(transferCharges),
        transportFees: inventoryMoney(transportFees),
        totalCharges: inventoryMoney(totalCharges),
        totalBales: inventoryQuantity(totalBales),
        additionalCostPerBale: inventoryUnitCost(additionalCostPerBale),
        offloadedAt: offloadDate ? new Date(offloadDate) : new Date(),
      })
      .returning();

    for (const item of offloadItemsToStore) {
      await tx.insert(schema.containerOffloadItems).values({
        offloadId: offloadRecord.id,
        stockItemId: item.stockItemId,
        quantity: inventoryQuantity(item.quantity),
        rate: inventoryUnitCost(item.rate),
        totalValue: inventoryMoney(item.totalValue),
      });

      if (!item.quantity.isZero()) {
        await postStockMovementTx(
          tx,
          {
            companyId: location.companyId,
            stockItemId: item.stockItemId,
            kind: "receipt",
            quantity: inventoryQuantity(item.quantity.abs()),
            unitCost: inventoryUnitCost(item.rate.abs()),
            toLocationId: locationId,
            occurredAt: offloadRecord.offloadedAt.toISOString(),
            source: {
              sourceType: "legacy-container-offload",
              sourceId: String(offloadRecord.id),
              idempotencyKey: `legacy-container-offload:${offloadRecord.id}:${item.stockItemId}`,
            },
            allowNegativeStock: true,
          },
          canonicalStockMovementAdapter
        );
      }
    }

    return offloadRecord;
  });

  return offload;
}
