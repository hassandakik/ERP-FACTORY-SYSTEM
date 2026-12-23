import { and, eq, isNull } from "drizzle-orm";
import { customerOrders, customers, factoryDaybookEntries, supplierProformas, suppliers } from "@shared/schema";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent, type AuditChanges } from "../audit";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { openPeriodRevision } from "./accountingMutationSupport";
import { writeDaybookEntry } from "../factory/factoryDaybookWriter";
import { toMoney } from "../../lib/money";
const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const text = { type: "string", minLength: 1, maxLength: 200 } as const;
export const orderSchemas = {
  create: closedObject({ supplierId: id, reference: text, notes: text }),
  edit: closedObject({ supplierId: id, proformaId: id, notes: text }),
  approve: closedObject({ orderId: id }),
};
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function loadProformaSupplier(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: "create" | "edit",
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { supplierId, reference, notes, proformaId } = input as {
    supplierId: number;
    reference: string;
    notes: string;
    proformaId: number;
  };
  const [supplier] = await tx
    .select({ name: suppliers.legalName, code: suppliers.code })
    .from(suppliers)
    .where(
      and(
        eq(suppliers.id, supplierId),
        eq(suppliers.companyId, companyId),
        eq(suppliers.active, true),
        isNull(suppliers.deletedAt)
      )
    )
    .for("update");
  if (!supplier || !notes.trim() || (action === "create" && !reference.trim())) reject();
  const p = supplierProformas;
  const scope = and(eq(p.companyId, companyId), eq(p.supplierId, supplierId));
  return { companyId, action, tx, actor, supplierId, reference, notes, proformaId, supplier, p, scope };
}
export async function proformaPlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: "create" | "edit",
  input: Json
) {
  const proformaSupplierState = await loadProformaSupplier(db, userId, companyId, action, input);
  const { tx, actor, supplierId, reference, notes, proformaId, supplier, p, scope } = proformaSupplierState;
  const [before] = await tx
    .select()
    .from(p)
    .where(and(scope, action === "create" ? eq(p.reference, reference) : eq(p.id, proformaId)))
    .for("update");
  if (
    action === "create"
      ? !!before
      : !before || before.isStarred || before.destinationCompanyId !== companyId || notes === before.notes
  )
    reject();
  const summary = {
    supplier,
    reference: before?.reference ?? reference,
    previousNotes: before?.notes ?? null,
    destinationCompanyId: companyId,
  };
  async function apply() {
    const [saved] =
      action === "create"
        ? await tx
            .insert(p)
            .values({ companyId, supplierId, destinationCompanyId: companyId, reference, notes })
            .returning()
        : await tx
            .update(p)
            .set({ notes, updatedAt: new Date() })
            .where(and(scope, eq(p.id, proformaId)))
            .returning();
    if (
      !saved ||
      saved.notes !== notes ||
      saved.reference !== summary.reference ||
      saved.destinationCompanyId !== companyId
    )
      reject();
    const changes: AuditChanges = { notes: { old: summary.previousNotes, new: notes } };
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: action === "create" ? "create" : "update",
        tableName: "supplier_proformas",
        recordId: saved.id,
        recordIdentifier: saved.reference,
        changes,
      },
      tx
    );
    return "proforma-" + action + "-" + companyId + "-" + saved.id;
  }
  return { summary, revision: JSON.stringify(before ?? null), apply };
}
async function loadVerificationOrder(db: PoolClient, userId: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { orderId } = input as { orderId: number };
  const o = customerOrders;
  const scope = and(
    eq(o.companyId, companyId),
    eq(o.id, orderId),
    eq(o.status, "PENDING_VERIFICATION"),
    eq(o.isHidden, false),
    isNull(o.deletedAt)
  );
  const [order] = await tx.select().from(o).where(scope).for("update");
  if (!order || order.locationId || !order.invoiceNumber) reject();
  const [customer] = await tx
    .select({ name: customers.legalName })
    .from(customers)
    .where(
      and(
        eq(customers.companyId, companyId),
        eq(customers.id, order.customerId),
        isNull(customers.deletedAt),
        eq(customers.active, true)
      )
    )
    .for("share");
  if (!customer) reject();
  return { userId, companyId, tx, actor, orderId, o, scope, order, customer };
}
export async function verifyPlan(db: PoolClient, userId: string, companyId: number, input: Json) {
  const verificationOrderState = await loadVerificationOrder(db, userId, companyId, input);
  const { tx, actor, orderId, o, scope, order, customer } = verificationOrderState;
  const day = await companyBusinessDate(companyId, tx);
  await openPeriodRevision(tx, companyId, day);
  const value = toMoney(order.grandTotal).toNumber();
  if (!Number.isFinite(value) || !toMoney(String(value)).eq(order.grandTotal)) reject();
  const existing = await tx
    .select({ id: factoryDaybookEntries.id })
    .from(factoryDaybookEntries)
    .where(
      and(
        eq(factoryDaybookEntries.companyId, companyId),
        eq(factoryDaybookEntries.txType, "ORDER_VERIFIED"),
        eq(factoryDaybookEntries.referenceId, orderId)
      )
    )
    .limit(1);
  if (existing.length) reject();
  const summary = {
    invoice: order.invoiceNumber,
    customer: customer.name,
    total: order.grandTotal,
    bales: order.totalQtyBales,
    day,
  };
  async function apply() {
    const [saved] = await tx
      .update(o)
      .set({ status: "VERIFIED", verifiedAt: new Date(), updatedAt: new Date() })
      .where(scope)
      .returning();
    if (!saved || saved.status !== "VERIFIED" || saved.grandTotal !== order.grandTotal) reject();
    const record = await writeDaybookEntry(tx, {
      companyId,
      txDate: day,
      txType: "ORDER_VERIFIED",
      referenceId: orderId,
      referenceTable: "customer_orders",
      description: customer.name,
      amountCurrency: value,
      amountUsd: value,
      createdBy: userId,
    });
    if (!record.id) reject();
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "update",
        tableName: "customer_orders",
        recordId: orderId,
        recordIdentifier: saved.invoiceNumber ?? String(orderId),
        changes: { status: { old: order.status, new: saved.status } },
      },
      tx
    );
    return "verify-" + companyId + "-" + orderId;
  }
  return { summary, revision: JSON.stringify(order), apply };
}
export const dateSchema = closedObject({ orderId: id, date: { type: "string", minLength: 10, maxLength: 10 } });
export async function orderDatePlan(db: PoolClient, userId: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { orderId, date } = input as { orderId: number; date: string };
  const o = customerOrders;
  const scope = and(
    eq(o.companyId, companyId),
    eq(o.id, orderId),
    eq(o.status, "DRAFT"),
    eq(o.isHidden, false),
    isNull(o.deletedAt)
  );
  const [order] = await tx.select().from(o).where(scope).for("update");
  if (!order || order.locationId || date === order.orderDate || !/^\d{4}-\d{2}-\d{2}$/.test(date)) reject();
  await openPeriodRevision(tx, companyId, date);
  await openPeriodRevision(tx, companyId, order.orderDate);
  const summary = { invoice: order.invoiceNumber, previousDate: order.orderDate, date };
  async function apply() {
    const [saved] = await tx.update(o).set({ orderDate: date, updatedAt: new Date() }).where(scope).returning();
    if (!saved || saved.orderDate !== date) reject();
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "update",
        tableName: "factory_customer_orders",
        recordId: orderId,
        recordIdentifier: saved.invoiceNumber ?? String(orderId),
        changes: { orderDate: { old: order.orderDate, new: date } },
      },
      tx
    );
    return "order-date-" + companyId + "-" + orderId;
  }
  return { summary, revision: JSON.stringify(order), apply };
}
