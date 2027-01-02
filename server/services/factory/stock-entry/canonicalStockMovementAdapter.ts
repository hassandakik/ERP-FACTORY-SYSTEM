// Extracted from ./stockEntryRoutes.ts to keep that module under the source-size cap.
import { createDatabaseStockMovementAdapter } from "../../inventory/databaseStockMovementAdapter";

export const canonicalStockMovementAdapter = createDatabaseStockMovementAdapter();
