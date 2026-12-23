import { lockPurchasePosting, applyPurchasePosting } from "./businessPurchasePosting";
import { updateContainerTotalsTx } from "../containers/refreshPurchaseOrderContainerTx";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { openPeriodRevision } from "./accountingMutationSupport";
import { purchaseOrderGitVoucherNumber } from "../accounting/perpetualInventory/stockReceiptsSyncPurchaseOrderGitTx";
import { purchaseFreightAmounts } from "../../routes/containers/purchaseFreightAmounts";
import { syncContainerCharges, storedCents } from "../../routes/containers/containerChargeSync";
import { administrator, companyActor } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { containers, purchaseOrders, poLineItems, containerCharges, suppliers } from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";
import {
  applyDocumentReceipt,
  applyFreightStatus,
  readCharges,
  applyTransportFields,
} from "../../routes/git/gitExcelRows";
import { logAudit } from "../../routes/helpers/_helpers";

const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const field = { type: "string", minLength: 1, maxLength: 80 } as const;

const transportFields = {
  containerId: id,
  containerNumber: field,
  trackingLocation: field,
  transporter: field,
  numberPlate: { ...field, maxLength: 50 },
  agent: field,
  trackingDescription: { ...field, maxLength: 500 },
  shopName: field,
  eta: field,
  borderDate: field,
  docsSentDate: field,
  docReceived: { type: "boolean" },
  freightStatus: field,
  transportFee: field,
  dutyFee: field,
} as const;
const required = ["containerId", "containerNumber"];
const transportRow = closedObject(transportFields, required);
export const trackingSchema = closedObject(
  { ...transportFields, rows: { type: "array", items: transportRow, minItems: 1, maxItems: 100 } },
  []
);
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
type Row = { containerId: number; containerNumber: string; [key: string]: string | number | boolean };
function trackingInput(input: Json) {
  const rows = (input as { rows?: Row[] }).rows;
  if (rows && Object.keys(input as object).length !== 1) reject();
  const data = rows ?? [input as Row];
  if (new Set(data.map((r) => r.containerId)).size !== data.length) reject();
  return [...data].sort((a, b) => a.containerId - b.containerId);
}
function validateCells(cells: Record<string, string | number | boolean>) {
  for (const name of ["eta", "borderDate", "docsSentDate"]) {
    if (!(name in cells)) continue;
    const date = String(cells[name]);
    if (
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      reject();
  }
  for (const name of ["transportFee", "dutyFee"])
    if (name in cells && !/^\d{1,13}(\.\d{1,2})?$/.test(String(cells[name]))) reject();
}
function transportChanges(row: typeof containers.$inferSelect, cells: Record<string, string | number | boolean>) {
  validateCells(cells);
  const values: Record<string, unknown> = {};
  applyTransportFields(cells, values);
  if (readCharges(cells, values)) reject();
  if (cells.docReceived !== undefined) applyDocumentReceipt(String(cells.docReceived), values);
  if (cells.freightStatus !== undefined) applyFreightStatus(String(cells.freightStatus), values);
  if (Object.keys(cells).some((key) => !Object.hasOwn(values, key))) reject();
  if (values.eta) values.etaSource = "manual";
  const changes: Record<string, { old: string | boolean | null; new: string | boolean }> = {};
  for (const [key, value] of Object.entries(values)) {
    const old = row[key as keyof typeof row];
    if (old !== value) changes[key] = { old: old as string | boolean | null, new: value as string | boolean };
  }
  if (!Object.keys(changes).length) reject();
  return { changes, values };
}
async function lockTracking(db: PoolClient, companyId: number, { containerId, containerNumber, ...cells }: Row) {
  if (!containerId || !containerNumber) reject();
  const tx = connectorTransaction(db);
  const scope = and(
    eq(containers.id, containerId),
    eq(containers.companyId, companyId),
    eq(containers.containerNumber, containerNumber),
    eq(containers.status, "OTW")
  );
  const [row] = await tx.select().from(containers).where(scope).for("update");
  if (
    !row ||
    (await db.query("select 1 from intercompany_trades where physical_container_id=$1", [containerId])).rowCount
  )
    reject();
  const { changes, values } = transportChanges(row, cells);
  return { scope, values, row, summary: { containerId, containerNumber, changes } };
}
export async function trackingPlan(db: PoolClient, u: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, u);
  const plans: Awaited<ReturnType<typeof lockTracking>>[] = [];
  for (const row of trackingInput(input)) plans.push(await lockTracking(db, companyId, row));
  return {
    summary: { rows: plans.map((p) => p.summary) },
    revision: JSON.stringify(plans.map((p) => p.row)),
    async apply() {
      for (const { scope, values, summary } of plans) {
        const updated = await tx.update(containers).set(values).where(scope).returning({ id: containers.id });
        if (updated.length !== 1 || updated[0].id !== summary.containerId) reject();
        await logAudit(
          {
            ...actor,
            companyId,
            action: "update",
            tableName: "containers",
            recordId: summary.containerId,
            recordIdentifier: summary.containerNumber,
            changes: summary.changes,
          },
          tx
        );
      }
      return "tracking-" + companyId + "-" + plans[0].row.id + "-" + plans.length;
    },
  };
}
const charge = { type: "string", minLength: 1, maxLength: 15 } as const;
const chargeFields = {
  freight: charge,
  surcharge: charge,
  fumigation: charge,
  documentCharges: charge,
  discount: charge,
  otherCharges: charge,
};
export const numberSchema = closedObject({ purchaseOrderId: id, poNumber: field, ...chargeFields }, [
  "purchaseOrderId",
]);
type Changes = Partial<Record<keyof typeof chargeFields, string>>;
type Edit = { purchaseOrderId: number; poNumber?: string } & Changes;
async function loadOrder(db: PoolClient, companyId: number, purchaseOrderId: number) {
  const tx = connectorTransaction(db);
  const scope = and(
    eq(purchaseOrders.id, purchaseOrderId),
    eq(purchaseOrders.companyId, companyId),
    eq(purchaseOrders.status, "Open")
  );
  const [info] = await tx.select({ containerId: purchaseOrders.containerId }).from(purchaseOrders).where(scope);
  if (!info) reject();
  const [container] = await tx
    .select()
    .from(containers)
    .where(
      and(
        eq(containers.companyId, companyId),
        eq(containers.id, info.containerId),
        inArray(containers.status, ["OTW", "OFFLOADED"])
      )
    )
    .for("update");
  if (!container) reject();
  const [order] = await tx
    .select()
    .from(purchaseOrders)
    .where(and(scope, eq(purchaseOrders.containerId, container.id)))
    .for("update");
  if (!order) reject();
  const [supplier] = await tx
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(and(eq(suppliers.id, order.supplierId), eq(suppliers.companyId, companyId)))
    .for("share");
  if (!supplier) reject();
  return { tx, scope, order, container };
}
async function checkPurchaseLinks(
  db: PoolClient,
  companyId: number,
  { container, order }: Awaited<ReturnType<typeof loadOrder>>
) {
  const linked = await db.query(
    "select 1 from intercompany_trades where physical_container_id=$1 union all select 1 from vouchers where company_id=$2 and voucher_number=$3 union all select 1 from properties_cutover_po_history where po_id=$4 union all select 1 from purchase_orders where voucher_id=$5 and id<>$4",
    [container.id, companyId, purchaseOrderGitVoucherNumber(order.id), order.id, order.voucherId]
  );
  if (linked.rowCount) reject();
  const receipts = await db.query(
    "select o.*,l.company_id from container_offloads o join locations l on l.id=o.location_id where o.container_id=$1 and not o.optional order by o.id for share of o,l",
    [container.id]
  );
  if (container.status === "OTW") {
    if (receipts.rowCount) reject();
    return null;
  }
  if (receipts.rowCount !== 1 || receipts.rows[0].company_id !== companyId) reject();
  return receipts.rows[0];
}
async function validateOrderNumber(db: PoolClient, companyId: number, id: number, poNumber: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._/#-]*$/.test(poNumber)) reject();
  await db.query("select pg_advisory_xact_lock($1,hashtext(lower($2)))", [companyId, poNumber]);
  if (
    (
      await db.query("select 1 from purchase_orders where company_id=$1 and lower(po_number)=lower($2) and id<>$3", [
        companyId,
        poNumber,
        id,
      ])
    ).rowCount
  )
    reject();
}
function chargeChanges(order: typeof purchaseOrders.$inferSelect, charges: Changes, poNumber: string) {
  const changes: Record<string, { old: string | null; new: string }> = {};
  if (order.poNumber !== poNumber) changes.poNumber = { old: order.poNumber, new: poNumber };
  for (const k of Object.keys(charges) as (keyof Changes)[]) {
    const value = charges[k];
    if (!value || !/^\d{1,12}(\.\d{1,2})?$/.test(value)) reject();
    if (!storedCents(order[k]).eq(value)) changes[k] = { old: order[k], new: value };
  }
  if (!Object.keys(changes).length) reject();
  return changes;
}
function supplierPaid(order: typeof purchaseOrders.$inferSelect) {
  return order.currency === "USD" && order.historicalExchangeRate === null && order.freightPaidBy === "supplier";
}
async function lockOrderTerms(db: PoolClient, companyId: number, input: Edit) {
  const { purchaseOrderId, poNumber: requested, ...charges } = input;
  const state = await loadOrder(db, companyId, purchaseOrderId);
  const { order, container, tx } = state;
  const receipt = await checkPurchaseLinks(db, companyId, state);
  const poNumber = requested ?? order.poNumber;
  if (requested !== undefined) await validateOrderNumber(db, companyId, purchaseOrderId, poNumber);
  const financial = Object.keys(charges).length > 0;
  if (financial && (receipt || !supplierPaid(order))) reject();
  if (financial) await openPeriodRevision(tx, companyId, container.importDate);
  const changes = chargeChanges(order, charges, poNumber);
  const amounts = purchaseFreightAmounts({ body: charges }, order);
  if (amounts.newGrandTotal.isNegative()) reject();
  const lines = await tx
    .select()
    .from(poLineItems)
    .where(eq(poLineItems.poId, purchaseOrderId))
    .orderBy(poLineItems.id)
    .for("update");
  const existing = await tx
    .select()
    .from(containerCharges)
    .where(eq(containerCharges.containerId, container.id))
    .orderBy(containerCharges.id)
    .for("update");
  if (financial && new Set(existing.map((e) => e.chargeType)).size !== existing.length) reject();
  return { ...state, receipt, lines, existing, changes, amounts, poNumber, financial, charges };
}
export async function numberPlan(db: PoolClient, u: string, companyId: number, input: Json) {
  const actor = await companyActor(connectorTransaction(db), companyId, u, ["Admin", "Owner", "Developer"]);
  const { tx, scope, order, container, receipt, lines, existing, changes, amounts, poNumber, financial, charges } =
    await lockOrderTerms(db, companyId, input as Edit);
  const posting = await lockPurchasePosting(tx, order, amounts);
  const summary = {
    offloadId: receipt?.id ?? null,
    voucher: posting?.voucher.voucherNumber ?? null,
    purchaseOrderId: order.id,
    changes,
    containerNumber: container.containerNumber,
    currency: order.currency,
    lineCount: lines.length,
    itemsTotal: order.itemsTotal,
    total: amounts.newGrandTotal.toFixed(2),
  };
  return {
    summary,
    revision: JSON.stringify([order, container, lines, existing, posting, receipt]),
    async apply() {
      const update = financial ? { poNumber, ...charges, chargesEdited: true } : { poNumber };
      const [saved] = await tx.update(purchaseOrders).set(update).where(scope).returning();
      if (!saved || saved.poNumber !== poNumber) reject();
      if (receipt && posting) {
        const description = "Purchase Order " + poNumber + " - Container " + container.containerNumber + " (Offloaded)";
        const changed = await db.query(
          "update vouchers set description=$1 where id=$2 and company_id=$3 and description=$4",
          [
            description,
            posting.voucher.id,
            companyId,
            "Purchase Order " + order.poNumber + " - Container " + container.containerNumber + " (Offloaded)",
          ]
        );
        if (changed.rowCount !== 1) reject();
      }
      if (financial) {
        await applyPurchasePosting(tx, order, amounts, actor);
        await syncContainerCharges(tx, container.id, amounts.poChargeRows);
        await updateContainerTotalsTx(tx, { ...amounts, id: order.id, existingPO: order });
      }
      await logAudit(
        {
          ...actor,
          companyId,
          action: "update",
          tableName: "purchase_orders",
          recordId: order.id,
          recordIdentifier: poNumber,
          changes,
        },
        tx
      );
      return "po-edit-" + companyId + "-" + order.id;
    },
  };
}
