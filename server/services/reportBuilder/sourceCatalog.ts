import { sql, type SQL } from "drizzle-orm";
import { buildOperationalSources } from "./operationalSourceCatalog";
import type {
  ReportColumnType,
  ReportSourceColumn,
  ReportSourceDescriptor,
  ReportSourceId,
} from "@shared/reportBuilder/dataSources";

type Field = ReportSourceColumn & { expression: string };
export interface RecordSource {
  descriptor: ReportSourceDescriptor;
  fromSql: string;
  company: string;
  id: string;
  predicate?: string;
  dateExpression?: string;
  fields: readonly Field[];
}

// All expressions below are server-authored constants, never user input.
export const f = (key: string, expression: string, type: ReportColumnType = "text", nullable = true): Field => ({
  key,
  expression,
  type,
  nullable,
});
const idFields = [f("companyId", "t.company_id", "integer", false), f("recordId", "t.id", "integer", false)];
export const money = (key: string, expression: string) => f(key, expression + "::text", "decimal");
export const date = (key: string, expression: string) => f(key, expression + "::text", "date");
export const stamp = (key: string, expression: string) => f(key, expression + "::text", "timestamp");
export interface RecordSourceDetails {
  notes: string;
  predicate?: string;
  dateExpression?: string;
  basis?: ReportSourceDescriptor["basis"];
}
export function source(
  id: ReportSourceId,
  label: string,
  fromSql: string,
  fields: Field[],
  details: RecordSourceDetails
): RecordSource {
  const all = [...idFields, ...fields];
  return {
    descriptor: {
      id,
      label,
      basis: details.basis ?? "current-state",
      columns: all.map(({ key, type, nullable }) => ({ key, type, nullable })),
      notes: details.notes,
    },
    fromSql,
    company: "t.company_id",
    id: "t.id",
    fields: all,
    predicate: details.predicate,
    dateExpression: details.dateExpression,
  };
}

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
  source(
    "erp-containers",
    "ERP owned containers",
    "containers t",
    [
      f("containerNumber", "t.container_number"),
      f("supplierId", "t.supplier_id", "integer"),
      f("status", "t.status"),
      date("eta", "t.eta"),
      date("importDate", "t.import_date"),
      date("borderDate", "t.border_date"),
      date("offloadDate", "t.offload_date"),
      f("transporter", "t.transporter"),
      f("numberPlate", "t.number_plate"),
      f("location", "t.tracking_location"),
      f("agent", "t.agent"),
      money("storedGrandTotal", "t.grand_total"),
      money("storedItemsTotal", "t.items_total"),
      money("transportFee", "t.transport_fee"),
      money("dutyFee", "t.duty_fee"),
      f("documentsReceived", "t.doc_received", "boolean"),
      date("documentsSentDate", "t.docs_sent_date"),
      f("billOfLadingStatus", "t.bl_docs"),
      f("freightStatus", "t.freight_status"),
      f("trackingLink", "t.tracking_link"),
      f("carrier", "t.tracking_detected_carrier"),
      stamp("trackingCheckedAt", "t.tracking_last_checked_at"),
    ],
    {
      notes: "Owner-company records only; stored amounts are not recomputed landed costs or destination GIT totals.",
      predicate: "t.deleted_at IS NULL",
    }
  ),
  source(
    "factory-containers",
    "Factory owned containers",
    "factory_containers t",
    [
      f("containerNumber", "t.container_number"),
      f("supplierId", "t.supplier_id", "integer"),
      f("status", "t.status"),
      f("origin", "t.origin"),
      f("destination", "t.destination"),
      date("arrivalDate", "t.arrival_date"),
      money("declaredKg", "t.declared_kg"),
      money("actualReceivedKg", "t.actual_received_kg"),
      f("currency", "t.currency_code"),
      money("finalPayableOriginal", "t.final_payable_amount"),
      money("finalPayableUsd", "t.final_payable_amount_usd"),
      money("freight", "t.freight"),
      f("freightCurrency", "t.freight_currency_code"),
      money("dutyAmount", "t.duty_amount"),
      f("dutyStatus", "t.duty_status"),
      f("documentsReceived", "t.otw_docs_received", "boolean"),
      f("trackingStatus", "t.tracking_last_status"),
      f("location", "t.tracking_last_location"),
      stamp("trackingCheckedAt", "t.tracking_last_checked_at"),
    ],
    {
      notes: "Factory amounts retain their original meaning and currency; not equivalent to ERP grand total.",
      predicate: "t.deleted_at IS NULL",
    }
  ),
  source(
    "supplier-partner-containers",
    "Supplier-partner owned containers",
    "sp_containers t LEFT JOIN sp_container_git_tracking g ON g.container_id = t.id AND g.company_id = t.company_id",
    [
      f("containerNumber", "t.container_number"),
      f("supplierName", "t.supplier_name"),
      f("status", "t.status"),
      f("trackingStatus", "g.status"),
      date("invoiceDate", "t.invoice_date"),
      money("invoiceTotalUsd", "t.invoice_total_usd"),
      money("freightEstimateUsd", "t.freight_estimate_usd"),
      date("eta", "g.eta"),
      date("borderDate", "g.border_date"),
      f("transporter", "g.transporter"),
      f("numberPlate", "g.number_plate"),
      f("location", "g.tracking_location"),
      f("agent", "g.agent"),
      money("transportFee", "g.transport_fee"),
      money("dutyFee", "g.duty_fee"),
      f("documentsReceived", "g.doc_received", "boolean"),
      date("documentsSentDate", "g.docs_sent_date"),
      f("billOfLadingStatus", "g.bl_docs"),
      f("freightStatus", "g.freight_status"),
      f("trackingLink", "g.tracking_link"),
    ],
    { notes: "Separate source identity; tracking status is not lifecycle status." }
  ),
  source(
    "supplier-partner-prepayments",
    "Supplier-partner prepaid charges",
    "sp_prepaid_charges t",
    [
      f("containerId", "t.container_id", "integer"),
      date("prepaidDate", "t.prepaid_date"),
      f("chargeType", "t.charge_type"),
      f("agentName", "t.agent_name"),
      money("amountPaidUsd", "t.amount_paid_usd"),
      money("amountUsedUsd", "t.amount_used_usd"),
      f("voucherId", "t.voucher_id", "integer"),
    ],
    { notes: "Current prepaid register, not an independently reconciled duty settlement." }
  ),
  source(
    "supplier-partner-offloads",
    "Supplier-partner offloads",
    "sp_offloads t",
    [
      f("containerId", "t.container_id", "integer"),
      date("offloadDate", "t.offload_date"),
      money("totalQuantity", "t.total_qty"),
      money("totalBaseCostUsd", "t.total_base_cost_usd"),
      money("totalLandedCostUsd", "t.total_landed_cost_usd"),
      money("totalFinalCostUsd", "t.total_final_cost_usd"),
    ],
    {
      notes: "Recorded offload events, not distinct physical-container counts.",
      dateExpression: "t.offload_date",
      basis: "recorded-transaction",
    }
  ),
  source(
    "transporter-due-dates",
    "Transporter due-date overrides",
    "transporter_entry_due_dates t",
    [f("voucherEntryId", "t.voucher_entry_id", "integer"), date("dueDate", "t.due_date")],
    { notes: "Manual due-date overrides; computed payment terms are a later statement adapter." }
  ),
  source(
    "transporter-allocations",
    "Stored transporter allocations",
    "transporter_payment_allocations t",
    [
      f("debitEntryId", "t.debit_entry_id", "integer"),
      f("creditEntryId", "t.credit_entry_id", "integer"),
      money("allocatedAmount", "t.allocated_amount"),
    ],
    { notes: "Stored allocations only; never triggers reallocation or represents actual payment independently." }
  ),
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
