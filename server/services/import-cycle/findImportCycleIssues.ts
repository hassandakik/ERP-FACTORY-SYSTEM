// Extracted from server/routes/import-cycle/diagnostics.ts
import { db } from "../../db";
import { inventory, containers, vouchers, voucherEntries, locations } from "@shared/schema";
import { eq, and, or, sql, isNull, isNotNull } from "drizzle-orm";
import { sumMoney, toMoney } from "../../lib/money";

interface DiagnosticIssue {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  description: string;
  impact: number;
  howToFix: string;
  category: string;
}

export async function findImportCycleIssues(companyId: number) {
  const issues: DiagnosticIssue[] = [];

  // 1. Check for orphaned inventory at deleted locations
  const orphanedInventory = await db
    .select({
      id: inventory.id,
      stockItemId: inventory.stockItemId,
      locationId: inventory.locationId,
      quantity: inventory.quantity,
      totalValue: inventory.totalValue,
    })
    .from(inventory)
    .leftJoin(locations, eq(inventory.locationId, locations.id))
    .where(and(eq(inventory.companyId, companyId), or(isNotNull(locations.deletedAt), isNull(locations.id))));

  if (orphanedInventory.length > 0) {
    const totalOrphanedValue = sumMoney(orphanedInventory.map((inv) => inv.totalValue));

    if (totalOrphanedValue.gt(0)) {
      issues.push({
        id: "orphaned-inventory",
        severity: "critical",
        title: "Orphaned Inventory at Deleted Locations",
        description: `You have ${orphanedInventory.length} inventory records worth $${totalOrphanedValue.toFixed(2)} at locations that have been deleted. This inventory is counted as an asset but doesn't exist in any active location.`,
        impact: totalOrphanedValue.toNumber(),
        howToFix:
          "Go to Settings > System Tools > View Deleted Items > Locations. Either restore the deleted location(s) and transfer the inventory elsewhere, or permanently delete the location which will also remove the orphaned inventory.",
        category: "Orphaned Data",
      });
    }
  }

  // 2. Check for negative inventory (should never happen)
  const negativeInventory = await db
    .select({
      id: inventory.id,
      stockItemId: inventory.stockItemId,
      locationId: inventory.locationId,
      quantity: inventory.quantity,
      totalValue: inventory.totalValue,
    })
    .from(inventory)
    .innerJoin(locations, eq(inventory.locationId, locations.id))
    .where(
      and(
        eq(inventory.companyId, companyId),
        isNull(locations.deletedAt),
        sql`CAST(${inventory.quantity} AS DECIMAL) < 0`
      )
    );

  if (negativeInventory.length > 0) {
    const totalNegativeValue = sumMoney(negativeInventory.map((inv) => toMoney(inv.totalValue).abs()));

    issues.push({
      id: "negative-inventory",
      severity: "critical",
      title: "Negative Inventory Quantities",
      description: `You have ${negativeInventory.length} items with negative quantities. This shouldn't happen and indicates a data issue.`,
      impact: totalNegativeValue.toNumber(),
      howToFix:
        "Create a Production voucher to add the missing quantity back, or review recent Consumption/Sales vouchers that may have removed more than available.",
      category: "Data Integrity",
    });
  }

  // 3. Check for stale OTW containers (in transit for too long)
  const staleContainers = await db
    .select({
      id: containers.id,
      containerNumber: containers.containerNumber,
      grandTotal: containers.grandTotal,
      createdAt: containers.createdAt,
    })
    .from(containers)
    .where(
      and(
        eq(containers.companyId, companyId),
        eq(containers.status, "OTW"),
        sql`${containers.createdAt} < NOW() - INTERVAL '90 days'`
      )
    );

  if (staleContainers.length > 0) {
    const totalStaleValue = sumMoney(staleContainers.map((c) => c.grandTotal));

    issues.push({
      id: "stale-containers",
      severity: "warning",
      title: "Containers In Transit for Over 90 Days",
      description: `You have ${staleContainers.length} container(s) worth $${totalStaleValue.toFixed(2)} that have been "On The Way" for more than 90 days. These may need to be offloaded or marked as lost.`,
      impact: totalStaleValue.toNumber(),
      howToFix:
        "Go to Containers, find the stale containers, and either Offload them to a location if they've arrived, or cancel them if they're lost.",
      category: "Pending Transactions",
    });
  }

  // 4. Check for unbalanced vouchers (debits != credits)
  const unbalancedVouchers = await db
    .select({
      id: vouchers.id,
      voucherNumber: vouchers.voucherNumber,
      voucherType: vouchers.voucherType,
      totalDebits: sql<string>`COALESCE(SUM(CAST(${voucherEntries.debitAmount} AS DECIMAL)), 0)`,
      totalCredits: sql<string>`COALESCE(SUM(CAST(${voucherEntries.creditAmount} AS DECIMAL)), 0)`,
    })
    .from(vouchers)
    .leftJoin(voucherEntries, eq(vouchers.id, voucherEntries.voucherId))
    .where(and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false)))
    .groupBy(vouchers.id, vouchers.voucherNumber, vouchers.voucherType)
    .having(
      sql`ABS(COALESCE(SUM(CAST(${voucherEntries.debitAmount} AS DECIMAL)), 0) - COALESCE(SUM(CAST(${voucherEntries.creditAmount} AS DECIMAL)), 0)) > 0.01`
    );

  if (unbalancedVouchers.length > 0) {
    const totalImbalance = sumMoney(
      unbalancedVouchers.map((v) => toMoney(v.totalDebits).minus(toMoney(v.totalCredits)).abs())
    );

    // Create detailed list of unbalanced vouchers
    const voucherDetails = unbalancedVouchers
      .slice(0, 10)
      .map((v) => {
        const debits = toMoney(v.totalDebits);
        const credits = toMoney(v.totalCredits);
        const diff = debits.minus(credits);
        return `${v.voucherNumber} (${v.voucherType}): DR ${debits.toFixed(2)} - CR ${credits.toFixed(2)} = ${diff.toFixed(2)}`;
      })
      .join("; ");

    issues.push({
      id: "unbalanced-vouchers",
      severity: "critical",
      title: `Unbalanced Voucher Entries (${unbalancedVouchers.length})`,
      description: `${unbalancedVouchers.length} voucher(s) where debits don't equal credits. Total imbalance: ${totalImbalance.toFixed(2)}. Details: ${voucherDetails}${unbalancedVouchers.length > 10 ? "..." : ""}`,
      impact: totalImbalance.toNumber(),
      howToFix:
        "Edit these vouchers in the Daybook to correct the imbalance, ensuring total debits equal total credits.",
      category: "Data Integrity",
    });
  }
  return { issues };
}
