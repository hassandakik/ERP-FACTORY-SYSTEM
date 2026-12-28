// Extracted from ./recalculate.ts
import type { Request, Response } from "express";
import { requireSessionUserId } from "../../../../lib/sessionUser";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { db } from "../../../../db";
import { checkFactoryAdmin } from "../../helpers/_helpers";
import { logAudit } from "../../../../services/helpers/auditHelpers";
import {
  factorySuppliers,
  factoryContainers,
  factoryRawStock,
  factoryMixBatches,
  factoryMixBatchSources,
} from "@shared/schema";
import { eq, and, or, sql, inArray, ne, isNull } from "drizzle-orm";
import Decimal from "decimal.js";
import { toMoney } from "../../../../lib/money";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import { setFactoryRawStockUsedKg } from "../../../../services/factory/factory-stock-writes/factoryRawStockWrites";

export async function recalculateOpeningBalanceUsedKg(req: Request, res: Response) {
  try {
    if (!checkFactoryAdmin(req, res)) return;
    const companyId = resolveActiveCompanyId(req);
    if (!companyId) return sendNoCompanySelected(res);
    const dryRun = req.body?.confirm !== true;

    // 1. Load only non-deleted raw-stock whose container is also not deleted.
    const allRawStock = await db
      .select({
        id: factoryRawStock.id,
        containerId: factoryRawStock.containerId,
        usedKg: factoryRawStock.usedKg,
        receivedKg: factoryRawStock.receivedKg,
        containerNumber: factoryContainers.containerNumber,
        supplierId: factoryContainers.supplierId,
        supplierName: factorySuppliers.name,
      })
      .from(factoryRawStock)
      .innerJoin(factoryContainers, eq(factoryContainers.id, factoryRawStock.containerId))
      .leftJoin(factorySuppliers, eq(factorySuppliers.id, factoryContainers.supplierId))
      .where(
        and(
          eq(factoryRawStock.companyId, companyId),
          isNull(factoryRawStock.deletedAt),
          isNull(factoryContainers.deletedAt),
          ne(factoryContainers.status, "DELETED")
        )
      );

    if (allRawStock.length === 0) return res.json({ updated: 0, dryRun, changes: [] });

    const containerIds = allRawStock.map((r) => r.containerId as number);

    // 2. Sum used kg only from VALID (non-deleted) mix batch sources.
    const sourceSums = await db
      .select({
        containerId: factoryMixBatchSources.containerId,
        totalUsedKg: sql<string>`COALESCE(SUM(${factoryMixBatchSources.weightKg}), 0)`,
        validSourceCount: sql<string>`COUNT(*)`,
      })
      .from(factoryMixBatchSources)
      .innerJoin(factoryMixBatches, eq(factoryMixBatchSources.mixBatchId, factoryMixBatches.id))
      .where(
        and(
          eq(factoryMixBatches.companyId, companyId),
          isNull(factoryMixBatches.deletedAt),
          ne(factoryMixBatches.status, "DELETED"),
          inArray(factoryMixBatchSources.containerId, containerIds)
        )
      )
      .groupBy(factoryMixBatchSources.containerId);

    // 3. Separately tally excluded (deleted-batch) source rows for transparency.
    const excludedSums = await db
      .select({
        containerId: factoryMixBatchSources.containerId,
        excludedWeight: sql<string>`COALESCE(SUM(${factoryMixBatchSources.weightKg}), 0)`,
        excludedCount: sql<string>`COUNT(*)`,
      })
      .from(factoryMixBatchSources)
      .innerJoin(factoryMixBatches, eq(factoryMixBatchSources.mixBatchId, factoryMixBatches.id))
      .where(
        and(
          inArray(factoryMixBatchSources.containerId, containerIds),
          or(sql`${factoryMixBatches.deletedAt} IS NOT NULL`, eq(factoryMixBatches.status, "DELETED"))
        )
      )
      .groupBy(factoryMixBatchSources.containerId);
    const validByContainer = new Map<number, { used: number; count: number }>();
    for (const row of sourceSums) {
      if (row.containerId != null) {
        const buildSetInput = () => ({
          used: toMoney(row.totalUsedKg).toNumber(),
          count: parseInt(row.validSourceCount || "0"),
        });
        validByContainer.set(row.containerId, buildSetInput());
      }
    }
    const excludedByContainer = new Map<number, { weight: number; count: number }>();
    excludeContainerAmounts(excludedSums, excludedByContainer);

    // 4. Build the change list with full per-row detail.
    type RecalcChange = {
      rawStockId: number;
      containerId: number | null;
      containerNumber: string | null;
      supplierId: number | null;
      supplierName: string | null;
      receivedKg: string;
      oldUsedKg: string;
      correctedUsedKg: string;
      differenceKg: string;
      validSourceCount: number;
      validSourceWeightKg: string;
      excludedDeletedSourceCount: number;
      excludedDeletedSourceWeightKg: string;
    };
    const changes: RecalcChange[] = [];
    let totalOldUsed = new Decimal(0);
    let totalNewUsed = new Decimal(0);
    let totalReceived = new Decimal(0);
    let totalValidSourceWeight = new Decimal(0);
    let totalExcludedWeight = new Decimal(0);

    for (const rs of allRawStock) {
      const valid = validByContainer.get(rs.containerId) || { used: 0, count: 0 };
      const excluded = excludedByContainer.get(rs.containerId) || { weight: 0, count: 0 };
      const resolveRsUsedKg = () => rs.usedKg || "0";
      const oldUsedKg = new Decimal(resolveRsUsedKg()).toDecimalPlaces(3);
      const newUsedKg = new Decimal(valid.used).toDecimalPlaces(3);
      totalOldUsed = totalOldUsed.plus(oldUsedKg);
      totalNewUsed = totalNewUsed.plus(newUsedKg);
      totalReceived = totalReceived.plus(new Decimal(rs.receivedKg || "0"));
      totalValidSourceWeight = totalValidSourceWeight.plus(new Decimal(valid.used));
      totalExcludedWeight = totalExcludedWeight.plus(new Decimal(excluded.weight));
      if (!oldUsedKg.equals(newUsedKg)) {
        const buildChangesEntry = () => ({
          rawStockId: rs.id,
          containerId: rs.containerId,
          containerNumber: rs.containerNumber,
          supplierId: rs.supplierId ?? null,
          supplierName: rs.supplierName ?? null,
          receivedKg: new Decimal(rs.receivedKg || "0").toDecimalPlaces(3).toFixed(3),
          oldUsedKg: oldUsedKg.toFixed(3),
          correctedUsedKg: newUsedKg.toFixed(3),
          differenceKg: newUsedKg.minus(oldUsedKg).toFixed(3),
          validSourceCount: valid.count,
          validSourceWeightKg: new Decimal(valid.used).toFixed(3),
          excludedDeletedSourceCount: excluded.count,
          excludedDeletedSourceWeightKg: new Decimal(excluded.weight).toFixed(3),
        });
        changes.push(buildChangesEntry());
      }
    }

    const summary = {
      totalReceivedKg: totalReceived.toFixed(3),
      currentTotalUsedKg: totalOldUsed.toFixed(3),
      correctedTotalUsedKg: totalNewUsed.toFixed(3),
      totalDifferenceKg: totalNewUsed.minus(totalOldUsed).toFixed(3),
      validSourceWeightKg: totalValidSourceWeight.toFixed(3),
      excludedDeletedSourceWeightKg: totalExcludedWeight.toFixed(3),
    };

    if (dryRun) {
      return res.json({
        dryRun: true,
        wouldUpdate: changes.length,
        summary,
        changes,
        message: `Dry run: ${changes.length} of ${allRawStock.length} raw stock record(s) would change. Re-submit with { confirm: true } to apply.`,
      });
    }

    // 5. Apply inside a single transaction — lock each row FOR UPDATE, compare with Decimal.js.
    let updated = 0;
    const appliedChanges: RecalcChange[] = [];

    await db.transaction(async (tx) => {
      for (const c of changes) {
        const [locked] = await tx
          .select({ id: factoryRawStock.id, usedKg: factoryRawStock.usedKg })
          .from(factoryRawStock)
          .where(eq(factoryRawStock.id, c.rawStockId))
          .for("update");

        if (!locked) continue;

        // Re-compare inside the lock in case of concurrent writes
        const currentUsedKg = new Decimal(locked.usedKg || "0").toDecimalPlaces(3);
        const correctedUsedKg = new Decimal(c.correctedUsedKg).toDecimalPlaces(3);
        if (currentUsedKg.equals(correctedUsedKg)) continue;

        await setFactoryRawStockUsedKg(tx, { companyId, rawStockIds: [c.rawStockId] }, correctedUsedKg.toFixed(3));

        appliedChanges.push(c);
        updated++;
      }

      // Single audit record for the whole batch, on the batch's transaction
      // (Phase 21 B: it was written on the pool, outside it).
      await logAudit(
        {
          userId: requireSessionUserId(req),
          username: req.session.username || requireSessionUserId(req),
          companyId,
          action: "update",
          tableName: "factory_raw_stock",
          recordIdentifier: "bulk recalculate-used",
          changes: {
            updated: { new: updated },
            summary: { new: summary },
            rows: { new: appliedChanges },
          },
        },
        tx
      );
    });

    res.json({
      dryRun: false,
      updated,
      summary,
      changes: appliedChanges,
      message: `Recalculated used KG for ${updated} raw stock records.`,
    });
  } catch (error: unknown) {
    logger.error("Error recalculating raw stock used:", { error: error });
    sendHttpError(res, error);
  }
}

function excludeContainerAmounts(
  excludedSums: { containerId: number | null; excludedWeight: string; excludedCount: string }[],
  excludedByContainer: Map<number, { weight: number; count: number }>
) {
  for (const row of excludedSums) {
    if (row.containerId != null) {
      excludedByContainer.set(row.containerId, {
        weight: toMoney(row.excludedWeight).toNumber(),
        count: parseInt(row.excludedCount || "0"),
      });
    }
  }
}
