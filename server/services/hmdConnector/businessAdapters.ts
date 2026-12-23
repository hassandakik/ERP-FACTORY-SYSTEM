import { destinationPlan, destinationSchema } from "./businessDestination";
import { salePlan, importSalePlan, priceSchema, replaceSchema, importSchema } from "./businessSale";
import { closingPlan, closingSchema } from "./businessClosing";
import { trackingPlan, trackingSchema, numberPlan, numberSchema } from "./businessTransit";
import { contractPlan, contractSchema } from "./businessContract";
import { voidJournalPlan } from "./businessReverse";
import { retailSchema, retailPlan } from "./businessRetail";
import { offloadSchema, offloadPlan, relabelSchema, relabelPlan } from "./businessCorrection";
import { payrollSchemas, payrollPlan } from "./businessPayroll";
import { invoicePlan, invoiceSchema } from "./businessInvoice";
import { mixPlan, mixSchemas } from "./businessMix";
import { rawPlan, rawSchemas } from "./businessRaw";
import { purchasingPlan, purchasingSchemas } from "./businessPurchasing";
import { transferPlan, transferSchema, loadedPlan, loadedSchema } from "./businessInventory";
import { detailsPlan, detailsSchema, dutySchema, dutyPlan, containerSchemas, containerPlan } from "./businessContainer";
import { balePlan, baleSchemas, headerSchema, headerPlan } from "./businessBale";
import { linkPlan, linkSchema, closePlan, closeSchema } from "./businessTrip";
import { scanPlan, scanSchemas } from "./businessScan";
import { daybookPlan, daybookSchemas } from "./businessDaybook";
import { stockPlan, stockSchemas } from "./businessStock";
import { dispatchSchemas, dispatchPlan } from "./businessLoading";
import { workerSchemas, workerPlan } from "./businessWorker";
import { pressingSchema, pressingPlan, removeOrderPlan } from "./businessFactory";
import { dateSchema, orderDatePlan, orderSchemas, verifyPlan, proformaPlan } from "./businessOrder";
import { partyPlan, partySchemas } from "./businessParty";
import { rentalPlan, rentalSchemas } from "./businessRental";
import { createJournalPlan, journalSchema } from "./businessCreateJournal";
import { descriptionSchema, finalizePlan, finalizeSchema } from "./businessFinalize";
import { reversalPlan, reversalSchema } from "./businessReverse";
import type { Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { ledgerSchemas, ledgerPlan, type Change } from "./businessLedger";
import entries from "./business-writes.json";

export const prefix = "business.";
type Spec = (typeof entries)[number];
function adapter({ routeId, resource, action }: Spec) {
  if (resource === "pos.role-workspace" && action === "approve")
    return {
      action: "approve" as const,
      schema: destinationSchema,
      label: "approve assigned POS destination revision without WhatsApp delivery",
      plan: destinationPlan,
    };
  if (resource === "erp.sales.pos-import" && action === "import")
    return {
      action: "import" as const,
      schema: importSchema,
      label: "import USD POS sale at one location",
      plan: importSalePlan,
    };
  if (["erp.sales.pos-edit", "erp.sales.tools"].includes(resource) && action === "edit")
    return { action: "edit" as const, schema: priceSchema, label: "correct single-line USD POS price", plan: salePlan };
  if (resource === "erp.sales.item-replacement" && action === "edit")
    return {
      action: "edit" as const,
      schema: replaceSchema,
      label: "replace whole POS line and preserve sale amount",
      plan: salePlan,
    };
  if (resource === "erp.stock.closing-summary" && action === "edit")
    return {
      action: "edit" as const,
      schema: closingSchema,
      label: "replace opening stock from closing inventory before cutover",
      plan: closingPlan,
    };
  if (resource === "erp.containers.git" && action === "create")
    return {
      action: "create" as const,
      schema: trackingSchema,
      label: "import one own in-transit tracking row",
      plan: trackingPlan,
    };
  if (resource === "erp.purchase-orders.edit" && action === "edit")
    return {
      action: "edit" as const,
      schema: numberSchema,
      label: "renumber open unposted zero-value purchase order",
      plan: numberPlan,
    };
  if (resource === "properties.rentals" && action === "create")
    return {
      action: "create" as const,
      schema: contractSchema,
      label: "start independent USD lease without guarantee and create due rows",
      plan: contractPlan,
    };
  if (resource === "factory.daybook" && action === "void")
    return {
      action: "void" as const,
      schema: finalizeSchema,
      label: "void standalone Factory USD journal from daybook",
      plan: voidJournalPlan,
    };
  if (resource === "retail.products" && action === "create")
    return {
      action: "create" as const,
      schema: retailSchema,
      label: "create retail product with generated barcodes and zero stock",
      plan: retailPlan,
    };
  if (resource === "factory.bales.relabel" && action === "edit")
    return {
      action: "edit" as const,
      schema: relabelSchema,
      label: "replace selected bale references and record label history",
      plan: relabelPlan,
    };
  if (resource === "factory.containers" && action === "reverse")
    return {
      action: "reverse" as const,
      schema: offloadSchema,
      label: "reverse offload and restore pre-offload state",
      plan: offloadPlan,
    };
  if (resource === "factory.payroll" && (action === "create" || action === "edit")) {
    const change: "create" | "edit" = action;
    return {
      action: change,
      schema: payrollSchemas[change],
      label:
        change === "create"
          ? "generate and accrue new Factory payroll matching reviewed worker totals"
          : "change draft deductions and overtime with expected net salary",
      plan: (db: PoolClient, u: string, c: number, input: Json) => payrollPlan(db, u, c, change, input),
    };
  }
  if (resource === "factory.invoicing" && (action === "reverse" || action === "void")) {
    const change: "reverse" | "void" = action;
    return {
      action: change,
      schema: invoiceSchema,
      label: change === "reverse" ? "revert unpaid finalized Factory invoice" : "cancel draft or loading Factory order",
      plan: (db: PoolClient, u: string, c: number, input: Json) => invoicePlan(db, u, c, change, input),
    };
  }
  if (resource === "factory.mixing" && (action === "create" || action === "edit")) {
    const change: "create" | "edit" = action;
    return {
      action: change,
      schema: mixSchemas[change],
      label: change === "create" ? "mix on-hand supplier stock at locked rates" : "edit mix batch name and notes",
      plan: (db: PoolClient, u: string, c: number, input: Json) => mixPlan(db, u, c, change, input),
    };
  }
  if ((resource === "factory.import" || resource === "factory.inventory") && Object.hasOwn(rawSchemas, action)) {
    const change = action as keyof typeof rawSchemas;
    return {
      action: change,
      schema: rawSchemas[change],
      label:
        change === "import"
          ? "import new USD raw stock containers"
          : change === "create"
            ? "record USD opening stock and update supplier cost"
            : "delete unused opening stock",
      plan: (db: PoolClient, u: string, c: number, input: Json) => rawPlan(db, u, c, change, input),
    };
  }
  if (
    ["POST /api/containers#1", "DELETE /api/containers/:id#1", "DELETE /api/purchase-orders/:id#1"].includes(routeId)
  ) {
    const kind = resource === "erp.purchase-orders.edit" ? "po" : action === "create" ? "create" : "remove";
    return {
      action: kind === "create" ? ("create" as const) : ("delete" as const),
      schema: purchasingSchemas[kind],
      label:
        kind === "create"
          ? "post manual container purchase"
          : kind === "po"
            ? "remove empty purchase order"
            : "remove empty OTW container",
      plan: (db: PoolClient, u: string, c: number, input: Json) => purchasingPlan(db, u, c, kind, input),
    };
  }
  if (routeId === "POST /api/stock-transfers/:id/approve#1" && action === "approve")
    return {
      action: "approve" as const,
      schema: transferSchema,
      label: "finalize an optional stock transfer and move inventory",
      plan: transferPlan,
    };
  if (resource === "erp.containers.detail" && action === "create")
    return {
      action: "create" as const,
      schema: loadedSchema,
      label: "add a loaded item to an OTW container",
      plan: loadedPlan,
    };
  if (resource === "factory.containers" && action === "edit")
    return {
      action: "edit" as const,
      schema: detailsSchema,
      label: "set Factory container origin, destination and notes",
      plan: detailsPlan,
    };
  if (resource === "factory.containers" && action === "approve")
    return {
      action: "approve" as const,
      schema: dutySchema,
      label: "confirm pending duty and recalculate raw stock and open mix costs",
      plan: dutyPlan,
    };
  if (
    (resource === "factory.containers" || resource === "factory.containers.new") &&
    (action === "create" || action === "delete")
  ) {
    const change: "create" | "delete" = action;
    return {
      action: change,
      schema: containerSchemas[change],
      label:
        change === "create" ? "post goods-only Factory container import" : "delete unposted pending Factory container",
      plan: (db: PoolClient, u: string, c: number, input: Json) => containerPlan(db, u, c, change, input),
    };
  }
  if (resource === "factory.stock-allocation.proforma-edit" && action === "edit")
    return {
      action: "edit" as const,
      schema: headerSchema,
      label: "update customer proforma header and reservations",
      plan: headerPlan,
    };
  if (resource === "factory.bales" && (action === "edit" || action === "delete")) {
    const change: "edit" | "delete" = action;
    return {
      action: change,
      schema: baleSchemas[change],
      label: change === "edit" ? "correct pre-stock bale weight" : "remove pre-stock bale",
      plan: (db: PoolClient, u: string, c: number, input: Json) => balePlan(db, u, c, change, input),
    };
  }
  if (resource === "factory.stock-allocation" && action === "edit")
    return {
      action: "edit" as const,
      schema: linkSchema,
      label: "replace proforma link and clear expected lines (zero unlinks)",
      plan: linkPlan,
    };
  if (resource === "factory.loading" && action === "finalize")
    return {
      action: "finalize" as const,
      schema: closeSchema,
      label: "close scanned trip and freeze its manifest",
      plan: closePlan,
    };
  if ((resource === "erp.stock" || resource === "erp.stock.import") && Object.hasOwn(stockSchemas, action)) {
    const change = action as keyof typeof stockSchemas;
    return {
      action: change,
      schema: stockSchemas[change],
      label: change === "delete" ? "retire unused stock item" : change + " zero-opening stock items",
      plan: (db: PoolClient, u: string, c: number, input: Json) => stockPlan(db, u, c, change, input),
    };
  }
  if (resource === "factory.daybook" && (action === "edit" || action === "delete")) {
    const change: "edit" | "delete" = action;
    return {
      action: change,
      schema: daybookSchemas[change],
      label: change + " a nonfinancial container document daybook entry",
      plan: (db: PoolClient, u: string, c: number, input: Json) => daybookPlan(db, u, c, change, input),
    };
  }
  if (resource === "factory.loading.scan" && (action === "edit" || action === "create")) {
    const change: "edit" | "create" = action;
    return {
      action: change,
      schema: scanSchemas[change],
      label: change === "edit" ? "remove a dispatch scan with reason" : "record a verified bale barcode on a dispatch",
      plan: (db: PoolClient, u: string, c: number, input: Json) => scanPlan(db, u, c, change, input),
    };
  }
  if (resource === "factory.loading" && (action === "create" || action === "edit")) {
    const change: "create" | "edit" = action;
    return {
      action: change,
      schema: dispatchSchemas[change],
      label: change === "create" ? "create dispatch trip" : "set initial article targets on an open dispatch",
      plan: (db: PoolClient, u: string, c: number, input: Json) => dispatchPlan(db, u, c, change, input),
    };
  }
  if (resource === "factory.workers" && (action === "create" || action === "delete")) {
    const change: "create" | "delete" = action;
    return {
      action: change,
      schema: workerSchemas[change],
      label:
        change === "create" ? "create worker without pay rates" : "permanently delete unused same-day connector worker",
      plan: (db: PoolClient, u: string, c: number, input: Json) => workerPlan(db, u, c, change, input),
    };
  }
  if (resource === "factory.production.pressing" && action === "edit")
    return {
      action: "edit" as const,
      schema: pressingSchema,
      label: "set date-specific pressing target",
      plan: pressingPlan,
    };
  if (routeId === "DELETE /api/factory/customer-orders/:id#1" && action === "delete")
    return {
      action: "delete" as const,
      schema: orderSchemas.approve,
      label: "soft-delete empty draft order",
      plan: removeOrderPlan,
    };
  if (resource === "factory.invoicing" && action === "edit")
    return { action: "edit" as const, schema: dateSchema, label: "change draft order date", plan: orderDatePlan };
  if (action === "approve" && routeId === "POST /api/factory/customer-orders/:id/verify#1")
    return {
      action: "approve" as const,
      schema: orderSchemas.approve,
      label: "verify pending Factory order without a location",
      plan: verifyPlan,
    };
  if (resource === "erp.suppliers.proformas" && (action === "create" || action === "edit")) {
    const change: "create" | "edit" = action;
    return {
      action: change,
      schema: orderSchemas[change],
      label: change === "create" ? "create empty same-company proforma" : "edit proforma notes",
      plan: (db: PoolClient, u: string, c: number, input: Json) => proformaPlan(db, u, c, change, input),
    };
  }
  if ((resource === "erp.parties" || resource === "erp.suppliers.edit") && (action === "create" || action === "edit")) {
    const change: "create" | "edit" = action;
    return {
      action: change,
      schema: partySchemas[change],
      label: change === "create" ? "create customer and zero-opening ledger" : "update contact phone",
      plan: (db: PoolClient, u: string, c: number, input: Json) => partyPlan(db, u, c, resource, change, input),
    };
  }
  if (["erp.rentals", "factory.rentals"].includes(resource) && Object.hasOwn(rentalSchemas, action)) {
    const change = action as Change;
    return {
      action: change,
      schema: rentalSchemas[change],
      label:
        change === "create"
          ? "create rental unit"
          : change === "edit"
            ? "change rental unit notes"
            : "deactivate rental unit without an active contract",
      plan: (db: PoolClient, u: string, c: number, input: Json) => rentalPlan(db, u, c, resource, change, input),
    };
  }
  if (action === "create" && routeId === "POST /api/vouchers/with-entries#1")
    return {
      action: "create" as const,
      schema: journalSchema,
      label: "post USD ledger journal",
      plan: (db: PoolClient, u: string, c: number, input: Json) => createJournalPlan(db, u, c, resource, input),
    };
  if (action === "reverse" && routeId === "POST /api/vouchers/:voucherId/exact-reversal#1")
    return {
      action: "reverse" as const,
      schema: reversalSchema,
      label: "reverse Factory USD ledger journal",
      plan: reversalPlan,
    };
  if (
    (action === "edit" && routeId === "PATCH /api/vouchers/:id/journal#1") ||
    (action === "delete" && routeId === "DELETE /api/vouchers/:id#1") ||
    (action === "finalize" && routeId === "POST /api/vouchers/:id/finalize#1")
  ) {
    const verb: "edit" | "delete" | "finalize" = action;
    return {
      action: verb,
      schema: verb === "edit" ? descriptionSchema : finalizeSchema,
      label: (verb === "edit" ? "change description of" : verb) + " optional USD ledger journal",
      plan: (db: PoolClient, u: string, c: number, input: Json) => finalizePlan(db, u, c, resource, verb, input),
    };
  }
  if (
    !Object.hasOwn(ledgerSchemas, action) ||
    !["erp.accounts", "properties.accounts", "factory.accounting"].includes(resource)
  )
    throw Error("Invalid ledger operation");
  const change = action as Change;
  return {
    action: change,
    schema: ledgerSchemas[change],
    label: (change === "edit" ? "rename" : change) + " ledger account",
    plan: (db: PoolClient, u: string, c: number, input: Json) => ledgerPlan(db, u, c, change, input),
  };
}
function operation(b: Spec) {
  return { ...b, ...adapter(b), base: prefix + b.resource + "." + b.action };
}
export const operations = entries.map(operation);
