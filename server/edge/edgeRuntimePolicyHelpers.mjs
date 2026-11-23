// Extracted from ./edgeRuntimePolicy.mjs

export const PHASE9_PRESSING_CONFIRM_ROUTE = "POST /api/factory/pressing-machines/confirm";

export const PHASE9_STOCK_ADJUST_ROUTE = "POST /api/inventory/quick-adjust";

export const PHASE9_POS_SALE_ROUTE = "POST /api/pos/sales";

export const PHASE9_ATTACHMENT_UPLOAD_ROUTE = "POST /api/files/upload";

export const PHASE9_PAYMENT_RECEIPT_ROUTE = "POST /api/vouchers/payment-receipt";

export const PHASE9_STOCK_TRANSFER_ROUTE = "POST /api/stock-transfers";

// Stock-item master edits (owner policy 2026-11-02): bulk edits and update-by-code imports.
export const PHASE9_STOCK_ITEM_EDIT_STATIC_ROUTES = Object.freeze([
  "POST /api/stock-items/bulk-update-prices",
  "POST /api/stock-items/bulk-assign-category",
  "POST /api/stock-items/bulk-rename",
  "POST /api/stock-items/bulk-update-uom",
  "POST /api/stock-items/update-categories",
  "POST /api/stock-items/update-names-by-code",
  "POST /api/stock-items/import-barcodes",
  "POST /api/stock-items/import-opening-balances",
]);

export const PHASE9_STOCK_ITEM_CREATE_ROUTE = "POST /api/stock-items";

// Plan batch 3: changes to existing stock transfers (edit, finalize/approve,
// revision, revision approve/reject). Each handler records the change for the
// cloud; the voucher finalize route refuses non-transfer vouchers on the LAN.
const PHASE9_TRANSFER_ID_PATH = /^\/api\/stock-transfers\/(?:[1-9][0-9]{0,9}|:id)$/;

const PHASE9_TRANSFER_APPROVE_PATH = /^\/api\/stock-transfers\/(?:[1-9][0-9]{0,9}|:id)\/approve$/;

const PHASE9_TRANSFER_REVISIONS_PATH = /^\/api\/stock-transfers\/(?:[1-9][0-9]{0,9}|:transferId)\/revisions$/;

const PHASE9_REVISION_REVIEW_PATH = /^\/api\/stock-transfer-revisions\/(?:[1-9][0-9]{0,9}|:id)\/(approve|reject)$/;

const PHASE9_TRANSFER_IMPORT_ROUTES = new Set(
  ["parse", "validate", "import", "parse-multi-source", "validate-multi-source", "import-multi-source"].map(
    (step) => `/api/stock-transfer-import/${step}`
  )
);

const PHASE9_LOCATION_IMPORT_PATH = /^\/api\/locations\/(?:[1-9][0-9]{0,9}|:locationId)\/import-inventory$/;

const PHASE9_FILE_PATH = /^\/api\/files\/(?:[1-9][0-9]{0,9}|:id)$/;

const PHASE9_PAYMENT_EDIT_PATH = /^\/api\/vouchers\/(?:[1-9][0-9]{0,9}|:id)\/payment-receipt$/;

const PHASE9_VOUCHER_FINALIZE_PATH = /^\/api\/vouchers\/(?:[1-9][0-9]{0,9}|:id)\/finalize$/;

export const PHASE9_STOCK_ITEM_PATH = /^\/api\/stock-items\/(?:[1-9][0-9]{0,9}|:id)$/;

export const PHASE9_STOCK_ITEM_LOCATION_PRICES_PATH = /^\/api\/stock-items\/(?:[1-9][0-9]{0,9}|:id)\/location-prices$/;

// A numeric container id, or the manifest template ":id" (which the route itself rejects as invalid).
// POS sale edits (returns/corrections): PUT is canonical, PATCH the alias.
export const PHASE9_POS_SALE_EDIT_PATH = /^\/api\/vouchers\/(?:[1-9][0-9]{0,9}|:id)\/sales$/;

// POS sale cancellation: the voucher delete route (sales only, checked in the route).
export const PHASE9_VOUCHER_DELETE_PATH = /^\/api\/vouchers\/(?:[1-9][0-9]{0,9}|:id)$/;

export const PHASE9_RECEIVING_OFFLOAD_PATH = /^\/api\/containers\/(?:[1-9][0-9]{0,9}|:id)\/offload$/;

// No module without atomic capture and validated replay is implicitly enabled
// by a one-time operator primary acknowledgement. Add routes only after
// end-to-end cloud acceptance tests, not when merely adding a UI queue.
const LAN_PRIMARY_CAPTURE_ALLOWLIST = new Set([
  "POST /api/vouchers/with-entries",
  // Phase 9: atomic pressing.confirmation.v1 capture -> signed stage ->
  // exactly-once cloud apply with conflict register -> verified LAN receipt.
  PHASE9_PRESSING_CONFIRM_ROUTE,
  // Phase 9 (owner policy 2026-11-01): atomic stock.quick-adjust.v1 capture,
  // replayed in the cloud as a quantity delta; below-zero results are held
  // for an Admin/Developer decision, never applied or dropped silently.
  PHASE9_STOCK_ADJUST_ROUTE,
  // Phase 9 (owner policy 2026-11-01): offline POS cash sales in USD with a
  // LAN invoice series, replayed through the sale service on clientSaleId.
  PHASE9_POS_SALE_ROUTE,
  // Phase 9 (owner policy 2026-11-01): files up to 10 MB; the record syncs
  // first, then the SHA-256-verified bytes.
  PHASE9_ATTACHMENT_UPLOAD_ROUTE,
  // Phase 9 (owner policy 2026-11-02): supplier, customer and bank payments
  // and receipts, replayed through the same posting code at the LAN rate.
  PHASE9_PAYMENT_RECEIPT_ROUTE,
  // Phase 9 (owner policy 2026-11-02): new stock transfers, replayed through
  // the same transfer code on the LAN request id; a cloud shortfall is held.
  PHASE9_STOCK_TRANSFER_ROUTE,
  // Phase 9 (owner policy 2026-11-02): stock-item master edits of existing
  // items, replayed field by field; a field the cloud changed is held.
  ...PHASE9_STOCK_ITEM_EDIT_STATIC_ROUTES,
]);

/** Approved parameterised captures: POST /api/containers/<id>/offload (quantity receipts). */
export function phase9ApprovedCaptureRoute(method, path) {
  const key = `${String(method).toUpperCase()} ${path}`;
  if (LAN_PRIMARY_CAPTURE_ALLOWLIST.has(key)) return key;
  const verb = String(method).toUpperCase();
  // Owner policy 2026-11-02: offline offload edits (PATCH) are recorded too.
  if ((verb === "POST" || verb === "PATCH") && PHASE9_RECEIVING_OFFLOAD_PATH.test(path)) {
    return `${verb} /api/containers/:id/offload`;
  }
  if ((verb === "PUT" || verb === "PATCH") && PHASE9_POS_SALE_EDIT_PATH.test(path)) {
    return `${verb} /api/vouchers/:id/sales`;
  }
  if (verb === "DELETE" && PHASE9_VOUCHER_DELETE_PATH.test(path)) return "DELETE /api/vouchers/:id";
  if (verb === "PATCH" && PHASE9_STOCK_ITEM_PATH.test(path)) return "PATCH /api/stock-items/:id";
  // Plan batch 2: new items and deletes of unused items, recorded for the cloud.
  if (verb === "DELETE" && PHASE9_STOCK_ITEM_PATH.test(path)) return "DELETE /api/stock-items/:id";
  if (key === PHASE9_STOCK_ITEM_CREATE_ROUTE) return key;
  if (verb === "PUT" && PHASE9_TRANSFER_ID_PATH.test(path)) return "PUT /api/stock-transfers/:id";
  if (verb === "POST" && PHASE9_TRANSFER_APPROVE_PATH.test(path)) return "POST /api/stock-transfers/:id/approve";
  if (verb === "POST" && PHASE9_TRANSFER_REVISIONS_PATH.test(path)) {
    return "POST /api/stock-transfers/:transferId/revisions";
  }
  if (verb === "POST" && PHASE9_VOUCHER_FINALIZE_PATH.test(path)) return "POST /api/vouchers/:id/finalize";
  // Plan batch 3: the Excel transfer import (parse and validate only read the
  // spreadsheet; import records an ordinary offline transfer).
  if (verb === "POST" && PHASE9_TRANSFER_IMPORT_ROUTES.has(path)) return key;
  // Plan batch 3: the inventory import, each row recorded as a quantity change.
  if (verb === "POST" && PHASE9_LOCATION_IMPORT_PATH.test(path)) {
    return "POST /api/locations/:locationId/import-inventory";
  }
  // Plan batch 4: Payment / Receipt edits (deletes ride DELETE /api/vouchers/:id, gated in its handler).
  if (verb === "PATCH" && PHASE9_PAYMENT_EDIT_PATH.test(path)) return "PATCH /api/vouchers/:id/payment-receipt";
  if (verb === "PATCH" && PHASE9_FILE_PATH.test(path)) return "PATCH /api/files/:id";
  const review = verb === "POST" ? PHASE9_REVISION_REVIEW_PATH.exec(path) : null;
  if (review) return `POST /api/stock-transfer-revisions/:id/${review[1]}`;
  if (verb === "POST" && PHASE9_STOCK_ITEM_LOCATION_PRICES_PATH.test(path)) {
    return "POST /api/stock-items/:id/location-prices";
  }
  return null;
}
