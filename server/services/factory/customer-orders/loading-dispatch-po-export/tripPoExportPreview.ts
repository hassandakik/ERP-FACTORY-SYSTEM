import { requireFactoryTabAccess } from "../../../../lib/factoryAccessControl";
import type {
  PostedTripPoSource,
  TripPoExportResult,
  TripPoExportChoice,
} from "../loading-dispatch-po-export-model/loadingDispatchPoExportModel";
import { fail } from "../../../../routes/factory/customer-orders/loading-dispatch-po-export/loadingDispatchPoExportRoutesHelpers";

export const base = "/api/factory/customer-orders/:id/loading-dispatches/:dispatchId";
export const access = requireFactoryTabAccess("factory/invoicing", "hide_invoicing_loadings_tab");
export const sha64 = /^[0-9a-f]{64}$/;
export function choiceFrom(value: unknown): TripPoExportChoice {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail("PO_CHOICE_INVALID", "The PO export must include reviewed ERP rates and charges");
  }
  const row = value as Record<string, unknown>;
  if (!Array.isArray(row.rates) || !row.charges || typeof row.charges !== "object" || Array.isArray(row.charges)) {
    fail("PO_CHOICE_INVALID", "Enter an ERP purchase rate per article and review all PO charges");
  }
  return {
    supplierCode: row.supplierCode as string,
    rates: row.rates as TripPoExportChoice["rates"],
    charges: row.charges as TripPoExportChoice["charges"],
  };
}

export function tripExportPreview(source: PostedTripPoSource, exact: TripPoExportResult) {
  return {
    format: "ERP-PO-IMPORT-v1",
    version: 1,
    financialId: source.financialId,
    sourceFingerprint: source.sourceFingerprint,
    revision: source.revision,
    rates: exact.rates,
    charges: exact.charges,
    supplierCode: exact.supplierCode,
    poNumber: exact.poNumber,
    containerNumber: exact.containerNumber,
    goodsTotal: exact.erpGoodsTotal,
    chargesTotal: exact.erpChargesTotal,
    supplierInvoiceTotal: exact.erpSupplierInvoiceTotal,
    factoryCustomerTotal: exact.frozenFactoryCustomerTotal,
    articleCount: exact.articles.length,
    rowCount: exact.rows.length,
    status: "FILE_GENERATED_NOT_ERP_IMPORTED",
  };
}
