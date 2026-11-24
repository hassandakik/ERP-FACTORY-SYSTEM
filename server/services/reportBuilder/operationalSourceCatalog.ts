import type { f, money, date, stamp, source } from "./sourceCatalog";

type Builders = { f: typeof f; money: typeof money; date: typeof date; stamp: typeof stamp; source: typeof source };

/** Owner-company records only. Linked destination trade is not a second
 * physical container; do not copy a source into a destination scope. */
export function buildOperationalSources({ f, money, date, stamp, source }: Builders) {
  const common = (alias: string) => [
    date("eta", alias + ".eta"),
    date("borderDate", alias + ".border_date"),
    f("shopName", alias + ".shop_name"),
    f("transporter", alias + ".transporter"),
    f("numberPlate", alias + ".number_plate"),
    f("location", alias + ".tracking_location"),
    f("agent", alias + ".agent"),
    money("transportFee", alias + ".transport_fee"),
    money("dutyFee", alias + ".duty_fee"),
    f("documentsReceived", alias + ".doc_received", "boolean"),
    date("documentsSentDate", alias + ".docs_sent_date"),
    f("billOfLadingStatus", alias + ".bl_docs"),
    f("freightStatus", alias + ".freight_status"),
    f("trackingLink", alias + ".tracking_link"),
  ];
  const prefix = (kind: string, supplier: string, status: string, amount: string, basis: string, offload: string) => [
    f("sourceKind", "'" + kind + "'", "text", false),
    f("companyName", "c.name", "text", false),
    f("containerNumber", "t.container_number"),
    f("supplierName", supplier),
    f("status", status, "text", false),
    money("storedAmount", amount),
    f("amountBasis", "'" + basis + "'", "text", false),
    f("feeCurrency", "'USD'", "text", false),
    date("offloadDate", offload),
    stamp("createdAt", "t.created_at"),
  ];
  return [
    source(
      "erp-logistics",
      "ERP container logistics (owner records)",
      "containers t JOIN companies c ON c.id = t.company_id LEFT JOIN suppliers s ON s.id = t.supplier_id AND s.company_id = t.company_id",
      [
        ...prefix("erp", "s.legal_name", "t.status", "t.grand_total", "erp-stored-grand-total", "t.offload_date"),
        ...common("t"),
        stamp("trackingCheckedAt", "t.tracking_last_checked_at"),
        f("trackingStatus", "t.tracking_last_status"),
        f("carrier", "t.tracking_detected_carrier"),
      ],
      "Current owner-only records. Stored grand total is not recomputed landed cost. Duty/transport fees are logistics USD estimates, not posted obligations.",
      { predicate: "t.deleted_at IS NULL" }
    ),
    source(
      "sp-logistics",
      "Supplier Partner container logistics (owner records)",
      "sp_containers t JOIN companies c ON c.id = t.company_id LEFT JOIN sp_container_git_tracking g ON g.container_id = t.id AND g.company_id = t.company_id LEFT JOIN LATERAL (SELECT MAX(o.offload_date) AS offload_date FROM sp_offloads o WHERE o.company_id = t.company_id AND o.container_id = t.id) offload ON true",
      [
        ...prefix(
          "sp",
          "t.supplier_name",
          "CASE WHEN t.status = 'offloaded' THEN 'OFFLOADED' WHEN t.status = 'open' THEN COALESCE(g.status, 'OTW') ELSE t.status END",
          "t.invoice_total_usd",
          "sp-invoice-total-usd",
          "offload.offload_date"
        ),
        ...common("g"),
        stamp("trackingCheckedAt", "NULL::timestamp"),
        f("trackingStatus", "g.status"),
        f("carrier", "NULL::text"),
      ],
      "Current noncancelled owner records. Latest recorded offload date; SP invoice amount not ERP landed cost. No external tracking refresh.",
      { predicate: "t.status <> 'cancelled'" }
    ),
    source(
      "factory-tracker",
      "Factory container and stored vessel tracking",
      "factory_containers t JOIN companies c ON c.id = t.company_id LEFT JOIN factory_suppliers s ON s.id = t.supplier_id AND s.company_id = t.company_id LEFT JOIN LATERAL (SELECT v.* FROM factory_container_vessel_tracking v WHERE v.company_id = t.company_id AND v.container_id = t.id ORDER BY v.updated_at DESC NULLS LAST, v.id DESC LIMIT 1) vessel ON true",
      [
        f("companyName", "c.name", "text", false),
        f("containerNumber", "t.container_number"),
        f("supplierName", "s.name"),
        f("status", "t.status"),
        f("origin", "t.origin"),
        f("destination", "t.destination"),
        date("arrivalDate", "t.arrival_date"),
        f("arrivalYear", "EXTRACT(YEAR FROM t.arrival_date)::integer", "integer"),
        f("arrivalMonth", "EXTRACT(MONTH FROM t.arrival_date)::integer", "integer"),
        f("vessel", "vessel.vessel_name"),
        f("voyage", "vessel.voyage_number"),
        f("carrier", "vessel.carrier"),
        f("aisDestination", "vessel.ais_destination"),
        stamp("aisEta", "vessel.ais_eta"),
        stamp("aisUpdatedAt", "vessel.last_ais_update_at"),
        f("trackingStatus", "t.tracking_last_status"),
        f("location", "t.tracking_last_location"),
        stamp("trackingCheckedAt", "t.tracking_last_checked_at"),
        f("currency", "t.currency_code"),
        money("finalPayableOriginal", "t.final_payable_amount"),
        money("finalPayableUsd", "t.final_payable_amount_usd"),
        money("freight", "t.freight"),
        f("freightCurrency", "t.freight_currency_code"),
        money("dutyAmount", "t.duty_amount"),
        f("dutyStatus", "t.duty_status"),
        f("documentsReceived", "t.otw_docs_received", "boolean"),
      ],
      "Stored factory tracking only. AIS ETA is a vessel estimate, not a confirmed container ETA at a named port. Amounts retain original bases.",
      { predicate: "t.deleted_at IS NULL" }
    ),
    source(
      "git-agent-adjustments",
      "Stored GIT agent adjustments",
      "git_agent_adjustments t",
      [
        f("agentName", "t.agent_name"),
        f("adjustmentType", "t.type"),
        money("amount", "t.amount"),
        f("description", "t.description"),
        stamp("createdAt", "t.created_at"),
      ],
      "Raw adjustment register only. Not automatically included in FIFO settlement estimates."
    ),
  ];
}
