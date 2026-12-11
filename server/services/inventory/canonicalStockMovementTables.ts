/**
 * The canonical stock movement journal tables.
 *
 * There is exactly one Drizzle definition of each table, in
 * shared/schema/runtime/inventory.ts (it carries the indexes, foreign keys and
 * checks the database has). This module only re-exports it so existing
 * server imports keep working; do not declare these tables here again.
 */
export {
  canonicalStockMovementAudit,
  canonicalStockMovementRequests,
  canonicalStockMovements,
} from "@shared/schema/runtime/inventory";
