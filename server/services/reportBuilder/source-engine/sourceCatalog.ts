import { sql, type SQL } from "drizzle-orm";
import { buildOperationalSources } from "./operationalSourceCatalog";
import type { ReportSourceId } from "@shared/reportBuilder/dataSources";
import { f, money, date, stamp, source, type RecordSource } from "./recordSourceFields";
import { LOGISTICS_RECORD_SOURCES } from "./logisticsSourceCatalog";
export { f, money, date, stamp, source } from "./recordSourceFields";
export type { RecordSource, RecordSourceDetails } from "./recordSourceFields";

// All expressions below are server-authored constants, never user input.
export const RECORD_SOURCES = [
  ...buildOperationalSources({ f, money, date, stamp, source }),
  source(
    "posted-voucher-lines",
    "Posted voucher lines",
    "voucher_entries t JOIN vouchers v ON v.id = t.voucher_id AND v.company_id = t.company_id",
    [
      f("voucherId", "v.id", "integer", false),
      f("voucherNumber", "v.voucher_number"),
      date("bookedDate", "COALESCE(v.effective_date, v.voucher_date)"),
      date("voucherDate", "v.voucher_date"),
      f("voucherType", "v.voucher_type"),
      f("description", "v.description"),
      f("narration", "t.narration"),
      f("ledgerAccountId", "t.ledger_account_id", "integer"),
      f("bankAccountId", "t.bank_account_id", "integer"),
      f("customerId", "t.customer_id", "integer"),
      f("supplierId", "t.supplier_id", "integer"),
      f("employeeId", "t.employee_id", "integer"),
      f("factorySupplierId", "t.factory_supplier_id", "integer"),
      f("fixedAssetId", "t.fixed_asset_id", "integer"),
      money("debitUsd", "t.debit_amount"),
      money("creditUsd", "t.credit_amount"),
      money("historicalBaseDebit", "t.base_debit_amount"),
      money("historicalBaseCredit", "t.base_credit_amount"),
      f("originalCurrency", "t.transaction_currency"),
      money("originalDebit", "t.transaction_debit_amount"),
      money("originalCredit", "t.transaction_credit_amount"),
    ],
    {
      notes: "Raw posted lines, not a canonical party statement or running balance.",
      predicate: "v.deleted_at IS NULL AND v.optional = false",
      dateExpression: "COALESCE(v.effective_date, v.voucher_date)",
      basis: "recorded-transaction",
    }
  ),
  ...LOGISTICS_RECORD_SOURCES,
  source(
    "retail-completed-sales",
    "Retail completed sale records",
    "retail_pos_sales t",
    [
      f("locationId", "t.location_id", "integer"),
      f("status", "t.status"),
      money("subtotal", "t.subtotal"),
      money("discountTotal", "t.discount_total"),
      money("taxAmount", "t.tax_amount"),
      money("totalAmount", "t.total_amount"),
      f("accountingVoucherId", "t.accounting_voucher_id", "integer"),
      stamp("createdAt", "t.created_at"),
    ],
    {
      notes: "Gross completed sale records only; no net sales, returns, profit or currency conversion.",
      predicate: "t.status = 'completed' AND t.canceled_at IS NULL",
    }
  ),
  source(
    "property-contracts",
    "Property contract records",
    "property_contracts t",
    [
      f("unitId", "t.unit_id", "integer"),
      f("module", "t.module"),
      f("status", "t.status"),
      date("startDate", "t.start_date"),
      date("endDate", "t.end_date"),
      f("currency", "t.currency"),
      money("rentalAmount", "t.rental_amount"),
      money("guaranteeAmount", "t.guarantee_amount"),
      f("isInternal", "t.is_internal", "boolean"),
    ],
    { notes: "Current contract records; not recognized revenue." }
  ),
  source(
    "property-posted-payments",
    "Property posted payment records",
    "property_payments t",
    [
      f("contractId", "t.contract_id", "integer"),
      f("unitId", "t.unit_id", "integer"),
      f("voucherId", "t.voucher_id", "integer"),
      date("paymentDate", "t.payment_date"),
      money("amount", "t.amount"),
      f("currency", "t.currency"),
      money("exchangeRate", "t.exchange_rate"),
      f("forYear", "t.for_year", "integer"),
      f("forMonth", "t.for_month", "integer"),
    ],
    {
      notes: "Posted payment register; does not replace ledger reconciliation.",
      predicate: "t.posting_status = 'POSTED'",
      dateExpression: "t.payment_date",
      basis: "recorded-transaction",
    }
  ),
  source(
    "stock-item-master",
    "Stock item master records",
    "stock_items t",
    [
      f("code", "t.code"),
      f("name", "t.name"),
      f("unit", "t.uom"),
      f("active", "t.active", "boolean"),
      f("stockGroupId", "t.stock_group_id", "integer"),
      money("reorderLevel", "t.reorder_level"),
    ],
    { notes: "Master records only, not current stock quantities or valuation.", predicate: "t.deleted_at IS NULL" }
  ),
  source(
    "factory-bale-records",
    "Factory bale records",
    "factory_bales t",
    [
      f("baleCode", "t.bale_code"),
      f("category", "t.category"),
      f("status", "t.status"),
      money("weightKg", "t.weight_kg"),
      money("quantity", "t.quantity"),
      stamp("pressedAt", "t.pressed_at"),
      stamp("finalizedAt", "t.finalized_at"),
    ],
    {
      notes: "Current non-deleted bale records; not a certified production or stock report.",
      predicate: "t.deleted_at IS NULL",
    }
  ),
] as const;

export const RECORD_SOURCE_BY_ID = new Map<ReportSourceId, RecordSource>(
  RECORD_SOURCES.map((entry) => [entry.descriptor.id, entry])
);

export function sourceProjection(source: RecordSource): SQL {
  return sql.join(
    source.fields.map((field) => sql`${sql.raw(field.expression)} AS ${sql.identifier(field.key)}`),
    sql`, `
  );
}
