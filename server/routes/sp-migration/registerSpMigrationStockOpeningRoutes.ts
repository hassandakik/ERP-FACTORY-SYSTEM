// Extracted from ./spMigrationStockRoutes.ts
import type { Express, Request, Response } from "express";
import { logger } from "../../lib/logger";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { inventoryCutoverRefusal } from "../../services/accounting/perpetualInventory/cutoverRefusal";
import { insertInventoryBalanceIfAbsent } from "../../services/inventory/inventory-balance-writes/inventoryRowWrites";
import { requireAuth, requireRole } from "../../auth";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  pn,
  getCompanyRow,
  logRun,
  trackRow,
  requireCompletedMigrationAction,
  ensureTargetStockItems,
  ensureTargetLocation,
} from "../../services/sp-migration/_helpers";
import { validateRequest, type RequestSchemas } from "../../lib/validateRequest";

// Requires { sourceCompanyId, targetCompanyId, companyNameConfirm, confirmation: "MIGRATE" };
// the handler keeps its own checks and messages for each, so they are optional here.
const gcStockOpeningInput = {
  body: z.strictObject({
    sourceCompanyId: z.union([z.number(), z.string()]).nullable().optional(),
    targetCompanyId: z.union([z.number(), z.string()]).nullable().optional(),
    companyNameConfirm: z.string().optional(),
    confirmation: z.string().optional(),
  }),
} satisfies RequestSchemas;

function mappedLocationId(locMap: Map<number, number>, locationId: unknown): number | undefined {
  return locationId ? locMap.get(pn(locationId)) : undefined;
}

function locationReconEntry(input: {
  sourceLocs: Array<{ id: number; name: string }>;
  srcLocId: number;
  srcQty: unknown;
  tgtQty: unknown;
}): { location: string; sourceQty: number; targetQty: number } {
  const locNameRow = input.sourceLocs.find((l) => pn(l.id) === input.srcLocId);
  return {
    location: locNameRow?.name ?? `location #${input.srcLocId}`,
    sourceQty: Math.round(pn(input.srcQty) * 1000) / 1000,
    targetQty: Math.round(pn(input.tgtQty) * 1000) / 1000,
  };
}

/** The target's location for stock whose source has none, created the first time it is needed. */
async function unassignedLocationId(runId: string, targetId: number) {
  const unassigned = (
    await db.execute(sql`
              SELECT id FROM locations WHERE company_id = ${targetId} AND code = 'UNASSIGNED' AND deleted_at IS NULL LIMIT 1
            `)
  ).rows[0];
  if (unassigned) return pn(unassigned.id);

  const [locRow] = (
    await db.execute(sql`
                INSERT INTO locations (company_id, code, name, active)
                VALUES (${targetId}, 'UNASSIGNED', 'Unassigned (migrated)', true)
                RETURNING id
              `)
  ).rows;
  const createdId = pn(locRow.id);
  await trackRow(runId, "locations", createdId);
  return createdId;
}

export function registerSpMigrationStockOpeningRoutes(app: Express) {
  // POST /api/sp/migration/gc-stock-opening
  // Requires: { sourceCompanyId, targetCompanyId, companyNameConfirm, confirmation: "MIGRATE" }
  app.post(
    "/api/sp/migration/gc-stock-opening",
    requireAuth,
    requireRole("Developer"),
    validateRequest(gcStockOpeningInput),
    async (req: Request, res: Response) => {
      const { sourceCompanyId, targetCompanyId, companyNameConfirm, confirmation } = req.body ?? {};
      if (confirmation !== "MIGRATE") {
        return res.status(400).json({ message: 'Requires confirmation = "MIGRATE"' });
      }
      const sourceId = parseInt(String(sourceCompanyId ?? ""), 10);
      const targetId = parseInt(String(targetCompanyId ?? ""), 10);
      if (!sourceId || !targetId)
        return res.status(400).json({ message: "sourceCompanyId and targetCompanyId required" });

      const sourceComp = await getCompanyRow(sourceId);
      const targetComp = await getCompanyRow(targetId);
      if (!sourceComp) return res.status(404).json({ message: "Source company not found" });
      if (!targetComp) return res.status(404).json({ message: "Target company not found" });
      const checkSourceCompany = async () => {
        if (sourceComp.company_type !== "erp")
          return { value: res.status(400).json({ message: "Source company must be type 'erp'" }) };
        if (targetComp.company_type !== "supplier_partner")
          return { value: res.status(400).json({ message: "Target company must be type 'supplier_partner'" }) };
        if (!companyNameConfirm || companyNameConfirm.trim() !== sourceComp.name) {
          return {
            value: res
              .status(400)
              .json({ message: `Company name confirmation must match exactly: "${sourceComp.name}"` }),
          };
        }
        const depError = await requireCompletedMigrationAction(sourceId, targetId, "gc_stock_opening");
        if (depError) return { value: res.status(409).json({ message: depError }) };
        // Wave 11: writing opening stock with no journal is refused once the
        // target company has its perpetual-inventory cut-over applied.
        const inventoryRefusal = await inventoryCutoverRefusal(db, targetId, "sp-migration-stock-opening");
        if (inventoryRefusal) return { value: res.status(inventoryRefusal.status).json(inventoryRefusal.body) };
        return null;
      };
      const checkSourceCompanyResult = await checkSourceCompany();
      if (checkSourceCompanyResult) return checkSourceCompanyResult.value;

      const runId = await logRun(
        sourceId,
        targetId,
        "gc_stock_opening",
        "running",
        0,
        null,
        `User: ${req.session?.userId ?? "unknown"} | Source: ${sourceComp.name} | Target: ${targetComp.name}`
      );

      let rowsCreated = 0;
      const summary: string[] = [];
      try {
        const { map: stockItemMap } = await ensureTargetStockItems(sourceId, targetId, runId);

        const sourceLocs = (
          await db.execute<{ id: number; code: string; name: string }>(sql`
          SELECT id, code, name FROM locations WHERE company_id = ${sourceId} AND deleted_at IS NULL
        `)
        ).rows;
        const locMap = new Map<number, number>();
        for (const l of sourceLocs) await ensureTargetLocation(l, targetId, runId, locMap);

        // Per-location inventory in source (location_id may be null for legacy rows — group those into an "Unassigned" bucket)
        const invRows = (
          await db.execute(sql`
          SELECT inv.stock_item_id, inv.location_id, si.code, si.name AS item_name, inv.quantity, inv.average_rate
          FROM inventory inv
          JOIN stock_items si ON si.id = inv.stock_item_id
          WHERE inv.company_id = ${sourceId} AND inv.quantity > 0
        `)
        ).rows;

        let movementsCreated = 0,
          skipped = 0,
          mismatchedItems = 0;
        const perLocationRecon: Array<{ location: string; sourceQty: number; targetQty: number }> = [];

        const mapInventory = async () => {
          for (const row of invRows) {
            const srcStockItemId = pn(row.stock_item_id);
            const targetStockItemId = stockItemMap.get(srcStockItemId);
            if (!targetStockItemId) {
              mismatchedItems++;
              continue;
            }
            const qty = pn(row.quantity);
            const avgRate = pn(row.average_rate);

            let targetLocId: number;
            const mappedLocId = mappedLocationId(locMap, row.location_id);
            if (mappedLocId !== undefined) {
              targetLocId = mappedLocId;
            } else {
              targetLocId = await unassignedLocationId(runId, targetId);
            }

            // Idempotency: skip only if a movement from THIS specific GC migration source type already
            // exists for this exact (item, location) pair in the target — checking a narrow source_type
            // (instead of the generic 'opening_stock') avoids false-blocking on manually entered opening
            // stock and false-matching on unrelated migrations.
            const already = (
              await db.execute(sql`
            SELECT id FROM sp_stock_movements
            WHERE company_id = ${targetId} AND stock_item_id = ${targetStockItemId} AND location_id = ${targetLocId}
              AND source_type = 'migration_opening_stock' LIMIT 1
          `)
            ).rows[0];
            if (already) {
              skipped++;
              continue;
            }

            // Guard: if the target already has non-migration stock for this exact item/location
            // (e.g. manually entered), block this row instead of silently stacking quantities.
            const existingInv = (
              await db.execute(sql`
            SELECT id, quantity FROM inventory
            WHERE company_id = ${targetId} AND stock_item_id = ${targetStockItemId} AND location_id = ${targetLocId}
            LIMIT 1
          `)
            ).rows[0];
            if (existingInv && pn(existingInv.quantity) > 0) {
              mismatchedItems++;
              summary.push(
                `Blocked ${row.code} @ target location — target already has stock (qty ${pn(existingInv.quantity)}) for this item/location. Resolve or rollback before migration.`
              );
              continue;
            }

            const [movRow] = (
              await db.execute(sql`
            INSERT INTO sp_stock_movements
              (company_id, article_code, description, stock_item_id, location_id,
               qty_in, qty_remaining, base_unit_cost_usd, landed_unit_cost_usd, final_unit_cost_usd, source_type)
            VALUES
              (${targetId}, ${row.code}, ${"GC Migration opening stock (per-location) from " + sourceComp.name},
               ${targetStockItemId}, ${targetLocId}, ${qty}, ${qty},
               ${avgRate.toFixed(6)}, ${avgRate.toFixed(6)}, ${avgRate.toFixed(6)}, 'migration_opening_stock')
            RETURNING id
          `)
            ).rows;
            await trackRow(runId, "sp_stock_movements", pn(movRow.id));
            movementsCreated++;
            rowsCreated++;

            const totalVal = (qty * avgRate).toFixed(2);
            const inventoryId = await insertInventoryBalanceIfAbsent(
              db,
              { companyId: targetId, locationId: targetLocId, stockItemId: targetStockItemId },
              { quantity: qty.toFixed(3), averageRate: avgRate.toFixed(2), totalValue: totalVal }
            );
            if (inventoryId !== undefined) {
              await trackRow(runId, "inventory", pn(inventoryId));
              rowsCreated++;
            }
          }
        };
        await mapInventory();

        // Reconciliation: compare per-location totals source vs target
        const transferLocations = async () => {
          for (const [srcLocId, tgtLocId] of Array.from(locMap.entries())) {
            const srcTotal = (
              await db.execute(sql`
            SELECT COALESCE(SUM(quantity), 0) AS q FROM inventory WHERE company_id = ${sourceId} AND location_id = ${srcLocId}
          `)
            ).rows[0];
            const tgtTotal = (
              await db.execute(sql`
            SELECT COALESCE(SUM(quantity), 0) AS q FROM inventory WHERE company_id = ${targetId} AND location_id = ${tgtLocId}
          `)
            ).rows[0];
            perLocationRecon.push(locationReconEntry({ sourceLocs, srcLocId, srcQty: srcTotal.q, tgtQty: tgtTotal.q }));
          }

          summary.push(`Opening stock movements created: ${movementsCreated}, skipped (already existed): ${skipped}`);
          if (mismatchedItems) summary.push(`${mismatchedItems} row(s) had no target stock item mapping — skipped`);
        };
        await transferLocations();

        await db.execute(sql`
          UPDATE sp_migration_rehearsal_runs
          SET status = 'completed', rows_created = ${rowsCreated}, completed_at = now()
          WHERE id = ${runId}
        `);

        return res.json({
          success: true,
          runId,
          rowsCreated,
          summary,
          perLocationRecon,
          warnings: mismatchedItems
            ? ["Some inventory rows referenced stock items not migrated by the stock-master step — run it first."]
            : [],
        });
      } catch (err: unknown) {
        await db
          .execute(
            sql`UPDATE sp_migration_rehearsal_runs SET status = 'failed', error_message = ${getErrorMessage(err)}, completed_at = now() WHERE id = ${runId}`
          )
          .catch(() => undefined); // Best-effort; the original error is logged and returned below.
        logger.error("[SP Migration] gc-stock-opening error:", {
          sourceCompanyId: sourceId,
          targetCompanyId: targetId,
          runId,
          error: getErrorMessage(err),
        });
        return res.status(500).json({
          message: `Stock opening migration failed: ${getErrorMessage(err) || "Unknown error"}`,
          runId,
        });
      }
    }
  );
}
