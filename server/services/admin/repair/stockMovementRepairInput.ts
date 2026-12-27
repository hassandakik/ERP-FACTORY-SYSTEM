import { emptyBody, emptyQuery, stringIdParams, type RequestSchemas } from "../../../lib/validateRequest";
import { createDatabaseStockMovementAdapter } from "../../inventory/databaseStockMovementAdapter";

export const canonicalStockMovementAdapter = createDatabaseStockMovementAdapter();

// The terminal finalize handler (the FX wallet and stock transfer layers run first and pass
// other vouchers on). It reads only the id, and keeps its own "Invalid voucher ID" check.
export const finalizeVoucherInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;
export const devSeedInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;
