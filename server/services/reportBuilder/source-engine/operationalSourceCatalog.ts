import type { f, money, date, stamp, source } from "./sourceCatalog";

type Builders = { f: typeof f; money: typeof money; date: typeof date; stamp: typeof stamp; source: typeof source };

/** Server-authored SQL expressions that differ between the ERP and SP logistics registers. */
interface LogisticsIdentity {
  kind: string;
  supplier: string;
  status: string;
  amount: string;
  basis: string;
  offload: string;
}

function logisticsTrackingFields({ f, money, date }: Builders, alias: string) {
  return [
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
}

function logisticsIdentityFields({ f, money, date, stamp }: Builders, identity: LogisticsIdentity) {
  return [
    f("sourceKind", "'" + identity.kind + "'", "text", false),
    f("companyName", "c.name", "text", false),
    f("containerNumber", "t.container_number"),
    f("supplierName", identity.supplier),
    f("status", identity.status, "text", false),
    money("storedAmount", identity.amount),
    f("amountBasis", "'" + identity.basis + "'", "text", false),
    f("feeCurrency", "'USD'", "text", false),
    date("offloadDate", identity.offload),
    stamp("createdAt", "t.created_at"),
  ];
}

function erpLogisticsSource(builders: Builders) {
  const { f, stamp, source } = builders;
  return source(
    "erp-logistics",
    "ERP container logistics (owner records)",
    "containers t JOIN companies c ON c.id = t.company_id LEFT JOIN suppliers s ON s.id = t.supplier_id AND s.company_id = t.company_id",
    [
      ...logisticsIdentityFields(builders, {
        kind: "erp",
        supplier: "s.legal_name",
        status: "t.status",
        amount: "t.grand_total",
        basis: "erp-stored-grand-total",
        offload: "t.offload_date",
      }),
      ...logisticsTrackingFields(builders, "t"),
      stamp("trackingCheckedAt", "t.tracking_last_checked_at"),
      f("trackingStatus", "t.tracking_last_status"),
      f("carrier", "t.tracking_detected_carrier"),
    ],
    {
      notes:
        "Current owner-only records. Stored grand total is not recomputed landed cost. Duty/transport fees are logistics USD estimates, not posted obligations.",
      predicate: "t.deleted_at IS NULL",
    }
  );
}

function spLogisticsSource(builders: Builders) {
  const { f, stamp, source } = builders;
  return source(
    "sp-logistics",
    "Supplier Partner container logistics (owner records)",
    "sp_containers t JOIN companies c ON c.id = t.company_id LEFT JOIN sp_container_git_tracking g ON g.container_id = t.id AND g.company_id = t.company_id LEFT JOIN LATERAL (SELECT MAX(o.offload_date) AS offload_date FROM sp_offloads o WHERE o.company_id = t.company_id AND o.container_id = t.id) offload ON true",
    [
      ...logisticsIdentityFields(builders, {
        kind: "sp",
        supplier: "t.supplier_name",
        status:
          "CASE WHEN t.status = 'offloaded' THEN 'OFFLOADED' WHEN t.status = 'open' THEN COALESCE(g.status, 'OTW') ELSE t.status END",
        amount: "t.invoice_total_usd",
        basis: "sp-invoice-total-usd",
        offload: "offload.offload_date",
      }),
      ...logisticsTrackingFields(builders, "g"),
      stamp("trackingCheckedAt", "NULL::timestamp"),
      f("trackingStatus", "g.status"),
      f("carrier", "NULL::text"),
    ],
    {
      notes:
        "Current noncancelled owner records. Latest recorded offload date; SP invoice amount not ERP landed cost. No external tracking refresh.",
      predicate: "t.status <> 'cancelled'",
    }
  );
}

function factoryTrackerSource({ f, money, date, stamp, source }: Builders) {
  return source(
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
    {
      notes:
        "Stored factory tracking only. AIS ETA is a vessel estimate, not a confirmed container ETA at a named port. Amounts retain original bases.",
      predicate: "t.deleted_at IS NULL",
    }
  );
}

function gitAgentAdjustmentsSource({ f, money, stamp, source }: Builders) {
  return source(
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
    { notes: "Raw adjustment register only. Not automatically included in FIFO settlement estimates." }
  );
}

/** Owner-company records only. Linked destination trade is not a second
 * physical container; do not copy a source into a destination scope. */
export function buildOperationalSources(builders: Builders) {
  return [
    erpLogisticsSource(builders),
    spLogisticsSource(builders),
    factoryTrackerSource(builders),
    gitAgentAdjustmentsSource(builders),
  ];
}
