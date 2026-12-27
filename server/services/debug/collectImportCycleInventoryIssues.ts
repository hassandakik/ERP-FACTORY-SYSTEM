// Extracted from server/services/debug/importCycleDiagnosticFoundation.ts
import { db } from "../../db";
import { containers, inventory, locations, stockItems, suppliers, voucherEntries, vouchers } from "@shared/schema";
import { and, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { toMoney } from "../../lib/money";
import type { DiagnosticIssue } from "./importCycleDiagnosticTypes";

export async function collectImportCycleInventoryIssues(companyId: number) {
  const issues: DiagnosticIssue[] = [];
  let issueCounter = 0;
  const generateIssueId = () => `issue-${++issueCounter}`;

  const negativeInventory = await db
    .select({
      id: inventory.id,
      stockItemId: inventory.stockItemId,
      stockItemCode: stockItems.code,
      stockItemName: stockItems.name,
      locationId: inventory.locationId,
      locationName: locations.name,
      quantity: inventory.quantity,
      averageRate: inventory.averageRate,
      totalValue: inventory.totalValue,
    })
    .from(inventory)
    .innerJoin(stockItems, eq(inventory.stockItemId, stockItems.id))
    .leftJoin(locations, eq(inventory.locationId, locations.id))
    .where(and(eq(inventory.companyId, companyId), sql`CAST(${inventory.quantity} AS DECIMAL) < 0`));

  for (const item of negativeInventory) {
    const qty = toMoney(item.quantity).toNumber();
    const rate = toMoney(item.averageRate).toNumber();
    // The shortage's provisional value as the sub-ledger holds it (wave 11
    // negative-stock policy). A short row written before wave 11 holds no
    // value, so its impact is estimated at the cost memory (display only).
    const heldValue = toMoney(item.totalValue);
    const impact = (heldValue.isZero() ? toMoney(item.quantity).times(toMoney(item.averageRate)) : heldValue)
      .abs()
      .toNumber();
    issues.push({
      id: generateIssueId(),
      type: "negative_inventory",
      severity: "critical",
      description: `Negative inventory: ${item.stockItemCode} at ${item.locationName || `Location ${item.locationId}`}`,
      impact,
      details: {
        stockItemId: item.stockItemId,
        stockItemCode: item.stockItemCode,
        stockItemName: item.stockItemName,
        locationId: item.locationId,
        locationName: item.locationName,
        quantity: qty,
        averageRate: rate,
      },
      fixGuidance:
        "Create a Production voucher to add missing inventory, or review sales/consumption vouchers for errors.",
    });
  }

  const orphanedInventory = await db
    .select({
      id: inventory.id,
      stockItemId: inventory.stockItemId,
      stockItemCode: stockItems.code,
      stockItemName: stockItems.name,
      locationId: inventory.locationId,
      quantity: inventory.quantity,
      averageRate: inventory.averageRate,
      totalValue: inventory.totalValue,
    })
    .from(inventory)
    .innerJoin(stockItems, eq(inventory.stockItemId, stockItems.id))
    .leftJoin(locations, eq(inventory.locationId, locations.id))
    .where(and(eq(inventory.companyId, companyId), or(isNull(locations.id), isNotNull(locations.deletedAt))));

  for (const item of orphanedInventory) {
    const qty = toMoney(item.quantity).toNumber();
    const rate = toMoney(item.averageRate).toNumber();
    // The value the sub-ledger holds on the row (total_value, wave 11).
    const exactImpact = toMoney(item.totalValue).abs();
    const impact = exactImpact.toNumber();
    if (exactImpact.greaterThan(0.01)) {
      issues.push({
        id: generateIssueId(),
        type: "orphaned_inventory",
        severity: "warning",
        description: `Orphaned inventory: ${item.stockItemCode} at deleted/missing location ${item.locationId}`,
        impact,
        details: {
          inventoryId: item.id,
          stockItemId: item.stockItemId,
          stockItemCode: item.stockItemCode,
          stockItemName: item.stockItemName,
          locationId: item.locationId,
          quantity: qty,
          averageRate: rate,
        },
        fixGuidance: "Restore the location or transfer inventory to an active location before deleting.",
      });
    }
  }

  const voucherBalances = await db
    .select({
      voucherId: vouchers.id,
      voucherNumber: vouchers.voucherNumber,
      voucherType: vouchers.voucherType,
      voucherDate: vouchers.voucherDate,
      totalDebit: sql<string>`COALESCE(SUM(CAST(${voucherEntries.debitAmount} AS DECIMAL)), 0)`,
      totalCredit: sql<string>`COALESCE(SUM(CAST(${voucherEntries.creditAmount} AS DECIMAL)), 0)`,
    })
    .from(vouchers)
    .leftJoin(voucherEntries, eq(voucherEntries.voucherId, vouchers.id))
    .where(and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false)))
    .groupBy(vouchers.id, vouchers.voucherNumber, vouchers.voucherType, vouchers.voucherDate);

  for (const voucher of voucherBalances) {
    const debit = toMoney(voucher.totalDebit);
    const credit = toMoney(voucher.totalCredit);
    const exactDifference = debit.minus(credit).abs();
    const difference = exactDifference.toNumber();
    if (exactDifference.greaterThan(0.01)) {
      issues.push({
        id: generateIssueId(),
        type: "unbalanced_voucher",
        severity: "critical",
        description: `Unbalanced voucher: ${voucher.voucherNumber} (${voucher.voucherType}) - Debits: $${debit.toFixed(2)}, Credits: $${credit.toFixed(2)}`,
        impact: difference,
        details: {
          voucherId: voucher.voucherId,
          voucherNumber: voucher.voucherNumber,
          voucherType: voucher.voucherType,
          voucherDate: voucher.voucherDate,
          totalDebit: debit.toNumber(),
          totalCredit: credit.toNumber(),
          difference,
        },
        fixGuidance: "Edit the voucher to ensure debits equal credits, or delete and recreate it.",
      });
    }
  }

  const ninetyDaysAgo = new Date();
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
  const staleContainers = await db
    .select({
      id: containers.id,
      containerNumber: containers.containerNumber,
      supplierName: suppliers.legalName,
      grandTotal: containers.grandTotal,
      createdAt: containers.createdAt,
    })
    .from(containers)
    .leftJoin(suppliers, eq(containers.supplierId, suppliers.id))
    .where(
      and(
        eq(containers.companyId, companyId),
        eq(containers.status, "OTW"),
        sql`${containers.createdAt} < ${ninetyDaysAgo.toISOString()}`
      )
    );

  for (const container of staleContainers) {
    const value = toMoney(container.grandTotal).toNumber();
    const daysSinceCreated = Math.floor(
      (Date.now() - new Date(container.createdAt || 0).getTime()) / (1000 * 60 * 60 * 24)
    );
    issues.push({
      id: generateIssueId(),
      type: "stale_otw_container",
      severity: "warning",
      description: `Stale OTW container: ${container.containerNumber} (${daysSinceCreated} days old) from ${container.supplierName || "Unknown Supplier"}`,
      impact: value,
      details: {
        containerId: container.id,
        containerNumber: container.containerNumber,
        supplierName: container.supplierName,
        grandTotal: value,
        daysSinceCreated,
        createdAt: container.createdAt,
      },
      fixGuidance: "Offload this container if goods have arrived, or cancel if the shipment was lost/cancelled.",
    });
  }

  const duplicateInventory = await db
    .select({
      stockItemId: inventory.stockItemId,
      locationId: inventory.locationId,
      count: sql<number>`COUNT(*)`,
    })
    .from(inventory)
    .where(eq(inventory.companyId, companyId))
    .groupBy(inventory.stockItemId, inventory.locationId)
    .having(sql`COUNT(*) > 1`);

  for (const duplicate of duplicateInventory) {
    issues.push({
      id: generateIssueId(),
      type: "duplicate_inventory",
      severity: "critical",
      description: `Duplicate inventory records: ${duplicate.count} records for same stock item at same location`,
      impact: 0,
      details: {
        stockItemId: duplicate.stockItemId,
        locationId: duplicate.locationId,
        duplicateCount: duplicate.count,
      },
      fixGuidance: "Merge duplicate records by summing quantities and recalculating average rate.",
    });
  }
  return { issues };
}
