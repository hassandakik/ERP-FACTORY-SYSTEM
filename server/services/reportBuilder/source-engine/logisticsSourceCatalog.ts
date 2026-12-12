// Extracted from ./sourceCatalog.ts
import { f, money, date, stamp, source, type RecordSource } from "./recordSourceFields";

// All expressions below are server-authored constants, never user input.
export const LOGISTICS_RECORD_SOURCES: readonly RecordSource[] = [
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
];
