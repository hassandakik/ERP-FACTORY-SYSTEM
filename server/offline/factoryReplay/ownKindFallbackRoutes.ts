/**
 * Full offline mode: changes a PC normally records as an entry of its own kind
 * (localReadOnlyGuard.ts). When that entry cannot carry what was asked, the
 * request is recorded instead (recordAsRequest.ts).
 */
import { route, type FactoryOfflineRoute } from "./factoryOfflineRoute";

export const OWN_KIND_FALLBACK_ROUTES: readonly FactoryOfflineRoute[] = Object.freeze([
  route("G2", "POST", "/api/vouchers/:id/finalize"),
  route("G2", "POST", "/api/ledger-accounts"),
  route("G2", "PUT", "/api/ledger-accounts/:id"),
  route("G2", "POST", "/api/suppliers"),
  route("G2", "PATCH", "/api/suppliers/:id"),
  route("G2", "DELETE", "/api/suppliers/:id"),
  route("G2", "POST", "/api/customers"),
  route("G2", "PUT", "/api/customers/:id"),
  route("G2", "DELETE", "/api/customers/:id"),
  route("G2", "POST", "/api/stock-items/update-names-by-code"),
  route("G2", "POST", "/api/stock-items/bulk-assign-category"),
  route("G2", "POST", "/api/stock-items/bulk-update-prices"),
  route("G2", "POST", "/api/stock-items/import-opening-balances"),
  route("G2", "POST", "/api/stock-items/bulk-update-uom"),
  route("G2", "POST", "/api/stock-items/bulk-rename"),
  route("G2", "POST", "/api/stock-items/:id/location-prices"),
  route("G2", "POST", "/api/stock-items/import-barcodes"),
  route("G2", "POST", "/api/stock-items/update-categories"),
  route("G2", "PATCH", "/api/stock-items/:id"),
  route("G2", "DELETE", "/api/stock-items/:id"),
  route("G2", "POST", "/api/containers/:id/offload"),
  route("G2", "PATCH", "/api/containers/:id/offload"),
  route("G2", "PUT", "/api/stock-transfers/:id"),
  route("G2", "POST", "/api/stock-transfers/:id/approve"),
  route("G2", "POST", "/api/stock-transfers/:transferId/revisions"),
  route("G2", "POST", "/api/stock-transfer-revisions/:id/approve"),
  route("G2", "POST", "/api/stock-transfer-revisions/:id/reject"),
  route("G2", "POST", "/api/vouchers/with-entries"),
  route("G2", "PATCH", "/api/vouchers/:id/payment-receipt"),
  route("G2", "DELETE", "/api/vouchers/:id"),
  route("G2", "POST", "/api/vouchers/:voucherId/exact-reversal"),
  route("G2", "POST", "/api/vouchers/:id/reverse"),
  route("G2", "PATCH", "/api/vouchers/:id/journal"),
  route("G2", "PATCH", "/api/vouchers/:id/sales"),
  route("G2", "PUT", "/api/vouchers/:id/sales"),
  route("G2", "PATCH", "/api/vouchers/:id/purchase"),
  route("G2", "PATCH", "/api/files/:id"),
  route("G2", "POST", "/api/credit-notes"),
  route("G2", "PATCH", "/api/credit-notes/:id"),
]);
