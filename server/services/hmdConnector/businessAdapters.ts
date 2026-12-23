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
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { ledgerSchemas, ledgerPlan, type Change } from "./businessLedger";
import entries from "./business-writes.json";

export const prefix = "business.";
type Spec = (typeof entries)[number];
function posAdapter({ resource, action }: Spec) {
  if (resource === "pos.role-workspace" && action === "approve")
    return {
      action: "approve" as const,
      schema: destinationSchema,
      toolPurpose: "approve assigned POS destination revision without WhatsApp delivery",
      plan: destinationPlan,
    };
  if (resource === "erp.sales.pos-import" && action === "import")
    return {
      action: "import" as const,
      schema: importSchema,
      toolPurpose: "import POS sale with dated USD, ZMW, CFA or CDF pricing",
      plan: importSalePlan,
    };
  if (["erp.sales.pos-edit", "erp.sales.tools"].includes(resource) && action === "edit")
    return {
      action: "edit" as const,
      schema: priceSchema,
      toolPurpose: "correct a POS line in USD and preserve payment account and historical currency",
      plan: salePlan,
    };
  if (resource === "erp.sales.item-replacement" && action === "edit")
    return {
      action: "edit" as const,
      schema: replaceSchema,
      toolPurpose: "replace whole POS line and preserve sale amount",
      plan: salePlan,
    };
}
function transitAdapter({ resource, action }: Spec) {
  if (resource === "erp.stock.closing-summary" && action === "edit")
    return {
      action: "edit" as const,
      schema: closingSchema,
      toolPurpose: "replace opening stock from closing inventory before cutover",
      plan: closingPlan,
    };
  if (resource === "erp.containers.git" && action === "create")
    return {
      action: "create" as const,
      schema: trackingSchema,
      toolPurpose: "import in-transit transport, dates, documents and fees",
      plan: trackingPlan,
    };
  if (resource === "erp.purchase-orders.edit" && action === "edit")
    return {
      action: "edit" as const,
      schema: numberSchema,
      toolPurpose: "edit open purchase order number and supplier-paid USD charges",
      plan: numberPlan,
    };
  if (resource === "properties.rentals" && action === "create")
    return {
      action: "create" as const,
      schema: contractSchema,
      toolPurpose: "start independent USD lease with optional guarantee terms and create due rows",
      plan: contractPlan,
    };
}
function catalogAdapter({ resource, action }: Spec) {
  if (resource === "factory.daybook" && action === "void")
    return {
      action: "void" as const,
      schema: finalizeSchema,
      toolPurpose: "void standalone Factory USD journal from daybook",
      plan: voidJournalPlan,
    };
  if (resource === "retail.products" && action === "create")
    return {
      action: "create" as const,
      schema: retailSchema,
      toolPurpose: "create retail product with variants, barcodes and opening inventory",
      plan: retailPlan,
    };
  if (resource === "factory.bales.relabel" && action === "edit")
    return {
      action: "edit" as const,
      schema: relabelSchema,
      toolPurpose: "replace selected bale references and record label history",
      plan: relabelPlan,
    };
  if (resource === "factory.containers" && action === "reverse")
    return {
      action: "reverse" as const,
      schema: offloadSchema,
      toolPurpose: "reverse offload and restore pre-offload state",
      plan: offloadPlan,
    };
}
function laborAdapter({ resource, action }: Spec) {
  if (resource === "factory.payroll" && (action === "create" || action === "edit")) {
    const change: "create" | "edit" = action;
    return {
      action: change,
      schema: payrollSchemas[change],
      toolPurpose:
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
      toolPurpose:
        change === "reverse" ? "revert unpaid finalized Factory invoice" : "cancel draft or loading Factory order",
      plan: (db: PoolClient, u: string, c: number, input: Json) => invoicePlan(db, u, c, change, input),
    };
  }
}
function materialAdapter({ resource, action }: Spec) {
  if (resource === "factory.mixing" && (action === "create" || action === "edit")) {
    const change: "create" | "edit" = action;
    return {
      action: change,
      schema: mixSchemas[change],
      toolPurpose: change === "create" ? "mix on-hand supplier stock at locked rates" : "edit mix batch name and notes",
      plan: (db: PoolClient, u: string, c: number, input: Json) => mixPlan(db, u, c, change, input),
    };
  }
  if ((resource === "factory.import" || resource === "factory.inventory") && Object.hasOwn(rawSchemas, action)) {
    const change = action as keyof typeof rawSchemas;
    return {
      action: change,
      schema: rawSchemas[change],
      toolPurpose:
        change === "import"
          ? "import new USD raw stock containers"
          : change === "create"
            ? "record USD opening stock and update supplier cost"
            : "delete unused opening stock",
      plan: (db: PoolClient, u: string, c: number, input: Json) => rawPlan(db, u, c, change, input),
    };
  }
}
function purchasingAdapter({ resource, action, routeId }: Spec) {
  if (
    ["POST /api/containers#1", "DELETE /api/containers/:id#1", "DELETE /api/purchase-orders/:id#1"].includes(routeId)
  ) {
    const kind = resource === "erp.purchase-orders.edit" ? "po" : action === "create" ? "create" : "remove";
    return {
      action: kind === "create" ? ("create" as const) : ("delete" as const),
      schema: purchasingSchemas[kind],
      toolPurpose:
        kind === "create"
          ? "post manual container purchase"
          : kind === "po"
            ? "remove empty purchase order"
            : "remove empty OTW container",
      plan: (db: PoolClient, u: string, c: number, input: Json) => purchasingPlan(db, u, c, kind, input),
    };
  }
}
function shippingAdapter({ resource, action, routeId }: Spec) {
  if (routeId === "POST /api/stock-transfers/:id/approve#1" && action === "approve")
    return {
      action: "approve" as const,
      schema: transferSchema,
      toolPurpose: "finalize an optional stock transfer and move inventory",
      plan: transferPlan,
    };
  if (resource === "erp.containers.detail" && action === "create")
    return {
      action: "create" as const,
      schema: loadedSchema,
      toolPurpose: "add a loaded item to an OTW container",
      plan: loadedPlan,
    };
  if (resource === "factory.containers" && action === "edit")
    return {
      action: "edit" as const,
      schema: detailsSchema,
      toolPurpose: "set Factory container origin, destination and notes",
      plan: detailsPlan,
    };
  if (resource === "factory.containers" && action === "approve")
    return {
      action: "approve" as const,
      schema: dutySchema,
      toolPurpose: "confirm pending duty and recalculate raw stock and open mix costs",
      plan: dutyPlan,
    };
}
function factoryContainersAdapter({ resource, action }: Spec) {
  if (
    (resource === "factory.containers" || resource === "factory.containers.new") &&
    (action === "create" || action === "delete")
  ) {
    const change: "create" | "delete" = action;
    return {
      action: change,
      schema: containerSchemas[change],
      toolPurpose:
        change === "create" ? "post goods-only Factory container import" : "delete unposted pending Factory container",
      plan: (db: PoolClient, u: string, c: number, input: Json) => containerPlan(db, u, c, change, input),
    };
  }
}
function allocationAdapter({ resource, action }: Spec) {
  if (resource === "factory.stock-allocation.proforma-edit" && action === "edit")
    return {
      action: "edit" as const,
      schema: headerSchema,
      toolPurpose: "update customer proforma header and reservations",
      plan: headerPlan,
    };
  if (resource === "factory.bales" && (action === "edit" || action === "delete")) {
    const change: "edit" | "delete" = action;
    return {
      action: change,
      schema: baleSchemas[change],
      toolPurpose: change === "edit" ? "correct pre-stock bale weight" : "remove pre-stock bale",
      plan: (db: PoolClient, u: string, c: number, input: Json) => balePlan(db, u, c, change, input),
    };
  }
  if (resource === "factory.stock-allocation" && action === "edit")
    return {
      action: "edit" as const,
      schema: linkSchema,
      toolPurpose: "replace proforma link and clear expected lines (zero unlinks)",
      plan: linkPlan,
    };
}
function stockAdapter({ resource, action }: Spec) {
  if (resource === "factory.loading" && action === "finalize")
    return {
      action: "finalize" as const,
      schema: closeSchema,
      toolPurpose: "close scanned trip and freeze its manifest",
      plan: closePlan,
    };
  if ((resource === "erp.stock" || resource === "erp.stock.import") && Object.hasOwn(stockSchemas, action)) {
    const change = action as keyof typeof stockSchemas;
    return {
      action: change,
      schema: stockSchemas[change],
      toolPurpose: change === "delete" ? "retire unused stock item" : change + " zero-opening stock items",
      plan: (db: PoolClient, u: string, c: number, input: Json) => stockPlan(db, u, c, change, input),
    };
  }
  if (resource === "factory.daybook" && (action === "edit" || action === "delete")) {
    const change: "edit" | "delete" = action;
    return {
      action: change,
      schema: daybookSchemas[change],
      toolPurpose: change + " a nonfinancial container document daybook entry",
      plan: (db: PoolClient, u: string, c: number, input: Json) => daybookPlan(db, u, c, change, input),
    };
  }
}
function dispatchAdapter({ resource, action }: Spec) {
  if (resource === "factory.loading.scan" && (action === "edit" || action === "create")) {
    const change: "edit" | "create" = action;
    return {
      action: change,
      schema: scanSchemas[change],
      toolPurpose:
        change === "edit" ? "remove a dispatch scan with reason" : "record a verified bale barcode on a dispatch",
      plan: (db: PoolClient, u: string, c: number, input: Json) => scanPlan(db, u, c, change, input),
    };
  }
  if (resource === "factory.loading" && (action === "create" || action === "edit")) {
    const change: "create" | "edit" = action;
    return {
      action: change,
      schema: dispatchSchemas[change],
      toolPurpose: change === "create" ? "create dispatch trip" : "set initial article targets on an open dispatch",
      plan: (db: PoolClient, u: string, c: number, input: Json) => dispatchPlan(db, u, c, change, input),
    };
  }
}
function workersAdapter({ resource, action }: Spec) {
  if (resource === "factory.workers" && (action === "create" || action === "delete")) {
    const change: "create" | "delete" = action;
    return {
      action: change,
      schema: workerSchemas[change],
      toolPurpose:
        change === "create" ? "create worker without pay rates" : "permanently delete unused same-day connector worker",
      plan: (db: PoolClient, u: string, c: number, input: Json) => workerPlan(db, u, c, change, input),
    };
  }
  if (resource === "factory.production.pressing" && action === "edit")
    return {
      action: "edit" as const,
      schema: pressingSchema,
      toolPurpose: "set date-specific pressing target",
      plan: pressingPlan,
    };
}
function orderAdapter({ resource, action, routeId }: Spec) {
  if (routeId === "DELETE /api/factory/customer-orders/:id#1" && action === "delete")
    return {
      action: "delete" as const,
      schema: orderSchemas.approve,
      toolPurpose: "soft-delete empty draft order",
      plan: (db: PoolClient, u: string, c: number, input: Json) => removeOrderPlan(db, u, c, input, resource),
    };
  if (resource === "factory.invoicing" && action === "edit")
    return { action: "edit" as const, schema: dateSchema, toolPurpose: "change draft order date", plan: orderDatePlan };
  if (action === "approve" && routeId === "POST /api/factory/customer-orders/:id/verify#1")
    return {
      action: "approve" as const,
      schema: orderSchemas.approve,
      toolPurpose: "verify pending Factory order without a location",
      plan: verifyPlan,
    };
}
function partyAdapter({ resource, action }: Spec) {
  if (resource === "erp.suppliers.proformas" && (action === "create" || action === "edit")) {
    const change: "create" | "edit" = action;
    return {
      action: change,
      schema: orderSchemas[change],
      toolPurpose: change === "create" ? "create empty same-company proforma" : "edit proforma notes",
      plan: (db: PoolClient, u: string, c: number, input: Json) => proformaPlan(db, u, c, change, input),
    };
  }
  if ((resource === "erp.parties" || resource === "erp.suppliers.edit") && (action === "create" || action === "edit")) {
    const change: "create" | "edit" = action;
    return {
      action: change,
      schema: partySchemas[change],
      toolPurpose: change === "create" ? "create customer and zero-opening ledger" : "update contact phone",
      plan: (db: PoolClient, u: string, c: number, input: Json) =>
        partyPlan(db, u, c, { resource, action: change }, input),
    };
  }
}
function rentalAdapter({ resource, action }: Spec) {
  if (["erp.rentals", "factory.rentals"].includes(resource) && Object.hasOwn(rentalSchemas, action)) {
    const change = action as Change;
    return {
      action: change,
      schema: rentalSchemas[change],
      toolPurpose:
        change === "create"
          ? "create rental unit"
          : change === "edit"
            ? "change rental unit notes"
            : "deactivate rental unit without an active contract",
      plan: (db: PoolClient, u: string, c: number, input: Json) =>
        rentalPlan(db, u, c, { resource, action: change }, input),
    };
  }
}
function journalsAdapter({ resource, action, routeId }: Spec) {
  if (action === "create" && routeId === "POST /api/vouchers/with-entries#1")
    return {
      action: "create" as const,
      schema: journalSchema,
      toolPurpose: "post USD ledger journal",
      plan: (db: PoolClient, u: string, c: number, input: Json) => createJournalPlan(db, u, c, resource, input),
    };
  if (action === "reverse" && routeId === "POST /api/vouchers/:voucherId/exact-reversal#1")
    return {
      action: "reverse" as const,
      schema: reversalSchema,
      toolPurpose: "reverse Factory USD ledger journal",
      plan: reversalPlan,
    };
}
function optionalAdapter({ resource, action, routeId }: Spec) {
  if (
    (action === "edit" && routeId === "PATCH /api/vouchers/:id/journal#1") ||
    (action === "delete" && routeId === "DELETE /api/vouchers/:id#1") ||
    (action === "finalize" && routeId === "POST /api/vouchers/:id/finalize#1")
  ) {
    const verb: "edit" | "delete" | "finalize" = action;
    return {
      action: verb,
      schema: verb === "edit" ? descriptionSchema : finalizeSchema,
      toolPurpose: (verb === "edit" ? "change description of" : verb) + " optional USD ledger journal",
      plan: (db: PoolClient, u: string, c: number, input: Json) =>
        finalizePlan(db, u, c, { resource, action: verb }, input),
    };
  }
}
function ledgerAdapter({ resource, action }: Spec) {
  if (
    !Object.hasOwn(ledgerSchemas, action) ||
    !["erp.accounts", "properties.accounts", "factory.accounting"].includes(resource)
  )
    throw new SecurityFault("access_denied");
  const change = action as Change;
  return {
    action: change,
    schema: ledgerSchemas[change],
    toolPurpose: (change === "edit" ? "rename" : change) + " ledger account",
    plan: (db: PoolClient, u: string, c: number, input: Json) => ledgerPlan(db, u, c, change, input),
  };
}
const adapters = [
  posAdapter,
  transitAdapter,
  catalogAdapter,
  laborAdapter,
  materialAdapter,
  purchasingAdapter,
  shippingAdapter,
  factoryContainersAdapter,
  allocationAdapter,
  stockAdapter,
  dispatchAdapter,
  workersAdapter,
  orderAdapter,
  partyAdapter,
  rentalAdapter,
  journalsAdapter,
  optionalAdapter,
  ledgerAdapter,
];
function adapter(spec: Spec) {
  for (const resolve of adapters) {
    const match = resolve(spec);
    if (match) return match;
  }
  throw new SecurityFault("access_denied");
}
function operation(b: Spec) {
  return { ...b, ...adapter(b), base: prefix + b.resource + "." + b.action };
}
export const operations = entries.map(operation);
