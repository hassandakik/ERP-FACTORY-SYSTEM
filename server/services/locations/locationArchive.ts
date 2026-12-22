// Location delete (a soft archive). Moved from server/routes/location/locationDeleteRoutes.ts;
// the route now only parses the request and answers.
import { sql } from "drizzle-orm";
import { db, pool } from "../../db";
import { storage } from "../../storage";
import { writeAuditEvent } from "../audit";
import { LocationServiceError, type LocationActor } from "./locationServiceError";

/** Rows that still hold stock at the location: inventory with a quantity or value, and bales in stock. */
async function countLocationStock(locationId: number, companyId: number) {
  const [inventoryResult, factoryBalesResult, retailInventoryResult, pendingSacksResult] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS count
         FROM inventory
        WHERE location_id = $1
          AND company_id = $2
          AND (ABS(COALESCE(NULLIF(quantity::text, '')::numeric, 0)) > 0
               OR ABS(COALESCE(total_value, 0)) > 0)`,
      [locationId, companyId]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS count
         FROM factory_bales
        WHERE erp_location_id = $1
          AND company_id = $2
          AND status = 'IN_STOCK'`,
      [locationId, companyId]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS count
         FROM retail_variant_inventory
        WHERE location_id = $1
          AND company_id = $2
          AND quantity <> 0`,
      [locationId, companyId]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS count
         FROM retail_stock_operations
        WHERE company_id = $2
          AND operation_type = 'pending_sack'
          AND metadata->>'locationId' = $1::text
          AND metadata->>'status' IN ('pending', 'awaiting_receipt')`,
      [locationId, companyId]
    ),
  ]);
  return {
    inventoryRows: Number(inventoryResult.rows[0]?.count ?? 0),
    inStockBales: Number(factoryBalesResult.rows[0]?.count ?? 0),
    retailInventoryRows: Number(retailInventoryResult.rows[0]?.count ?? 0),
    pendingSacks: Number(pendingSacksResult.rows[0]?.count ?? 0),
  };
}

/**
 * Archives (soft-deletes) an empty location of the session company. Refuses a
 * location that still has stock (409 with the counts). Returns the archived
 * location's id and name.
 */
export async function archiveCompanyLocation(input: {
  companyId: number | undefined;
  locationIdParam: string;
  actor: LocationActor;
}) {
  const { companyId, actor } = input;
  if (!companyId) throw new LocationServiceError(400, "No company selected");

  const locationId = Number.parseInt(input.locationIdParam, 10);
  if (!Number.isInteger(locationId) || locationId <= 0) {
    throw LocationServiceError.withCode(400, "INVALID_LOCATION_ID");
  }

  const location = await storage.getLocationById(locationId);
  if (!location || location.deletedAt) throw new LocationServiceError(404, "Location not found");
  if (location.companyId !== companyId) throw new LocationServiceError(403, "Access denied");
  const stock = await countLocationStock(locationId, companyId);
  const matchesStockInventoryRowsStock = () => stock.inventoryRows > 0 || stock.inStockBales > 0 || stock.retailInventoryRows > 0 || stock.pendingSacks > 0;
  if (matchesStockInventoryRowsStock()) {
    throw new LocationServiceError(
      409,
      "This location still has stock. Move or remove all stock before deleting the location.",
      stock
    );
  }

  // Phase 21 (B): the archive and its audit row commit together (the audit
  // ran after commit and its failure was swallowed).
  const archived = await db.transaction(async (tx) => {
    const result = await tx.execute<{ id: number; name: string; deleted_at: Date | string | null }>(sql`
      UPDATE locations
         SET active = FALSE,
             deleted_at = NOW()
       WHERE id = ${locationId}
         AND company_id = ${companyId}
         AND deleted_at IS NULL
         -- Wave 11: re-checked in the same statement, so stock that arrives
         -- between the check above and this update still blocks the delete.
         AND NOT EXISTS (
           SELECT 1 FROM inventory
            WHERE location_id = ${locationId}
              AND (ABS(COALESCE(quantity, 0)) > 0 OR ABS(COALESCE(total_value, 0)) > 0)
         )
         AND NOT EXISTS (
           SELECT 1 FROM retail_variant_inventory
            WHERE location_id = ${locationId}
              AND company_id = ${companyId}
              AND quantity <> 0
         )
         AND NOT EXISTS (
           SELECT 1 FROM factory_bales
            WHERE erp_location_id = ${locationId}
              AND company_id = ${companyId}
              AND status = 'IN_STOCK'
         )
         AND NOT EXISTS (
           SELECT 1 FROM retail_stock_operations
            WHERE company_id = ${companyId}
              AND operation_type = 'pending_sack'
              AND metadata->>'locationId' = ${String(locationId)}
              AND metadata->>'status' IN ('pending', 'awaiting_receipt')
         )
      RETURNING id, name, code, active, deleted_at
    `);
    const row = result.rows[0];
    if (!row) return null;
    await writeAuditEvent(
      {
        userId: actor.userId,
        username: actor.username,
        companyId,
        action: "delete",
        tableName: "locations",
        recordId: locationId,
        recordIdentifier: location.name,
        changes: {
          active: { old: location.active, new: false },
          deletedAt: { old: location.deletedAt ?? null, new: row.deleted_at },
        },
      },
      tx
    );
    return row;
  });

  if (!archived) {
    const remaining = await countLocationStock(locationId, companyId);
    if (remaining.inventoryRows > 0 || remaining.inStockBales > 0 || remaining.retailInventoryRows > 0 || remaining.pendingSacks > 0) {
      throw new LocationServiceError(
        409,
        "This location still has stock. Move or remove all stock before deleting the location.",
        remaining
      );
    }
    throw new LocationServiceError(404, "Location not found");
  }
  return { id: locationId, name: location.name };
}
