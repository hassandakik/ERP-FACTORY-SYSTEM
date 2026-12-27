import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent } from "../audit";
import { customerOrders } from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import { cancelCustomerOrderTx } from "../factory/customer-orders/finalize-loading/cancelCustomerOrder";
import { revertFactoryInvoiceTx } from "../../routes/factory/customer-orders/finalize-loading/unfinalize";
import { openPeriodRevision } from "./accountingMutationSupport";
export const invoiceSchema = closedObject({
  orderId: { type: "integer", minimum: 1, maximum: 2147483647 },
  txDate: { type: "string", minLength: 10, maxLength: 10 },
});
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function loadInvoiceParties(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: "reverse" | "void",
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { orderId, txDate } = input as { orderId: number; txDate: string };
  if (!/^\d{4}-\d\d-\d\d$/.test(txDate) || new Date(txDate).toISOString().slice(0, 10) !== txDate) reject();
  const [order] = await tx
    .select()
    .from(customerOrders)
    .where(
      and(eq(customerOrders.companyId, companyId), eq(customerOrders.id, orderId), isNull(customerOrders.deletedAt))
    )
    .for("update");
  const invalidOrderState = () =>
    !order ||
    order.proformaIdUsed ||
    (action === "void" ? !["DRAFT", "LOADING"].includes(order.status) : order.status !== "FINALIZED");
  if (invalidOrderState()) reject();
  await openPeriodRevision(tx, companyId, txDate);
  await openPeriodRevision(tx, companyId, order.orderDate);
  const [customer] = (
    await db.query("select legal_name from customers where id=$1 and company_id=$2 for share", [
      order.customerId,
      companyId,
    ])
  ).rows;
  if (!customer || !order.invoiceNumber || !/^[A-Za-z0-9/-]+$/.test(order.invoiceNumber)) reject();
  if (
    (
      await db.query(
        `select 1 from customer_order_charges where order_id=$1 union all select 1 from factory_loading_dispatches where order_id=$1
union all select 1 from vouchers where company_id=$2 and source_module='FACTORY' and voucher_number like $3`,
        [orderId, companyId, "CHARGE-" + order.invoiceNumber + "-%"]
      )
    ).rowCount
  )
    reject();
  return { db, companyId, action, tx, actor, orderId, txDate, order, customer };
}
export async function invoicePlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: "reverse" | "void",
  input: Json
) {
  const invoicePartiesState = await loadInvoiceParties(db, userId, companyId, action, input);
  const { tx, actor, orderId, txDate, order, customer } = invoicePartiesState;
  const balances = (
    await db.query(
      "select * from customer_balances where company_id=$1 and reference_type='INVOICE' and reference_id=$2 order by id for update",
      [companyId, orderId]
    )
  ).rows;
  if (
    balances.some((b) => b.transaction_type !== "SALE" || b.customer_id !== order.customerId) ||
    (action === "void" && balances.length)
  )
    reject();
  const bales = (
    await db.query(
      "select l.*,b.company_id,b.status,b.deleted_at from customer_order_bales l join factory_bales b on b.id=l.bale_id where l.order_id=$1 order by l.id for update",
      [orderId]
    )
  ).rows;
  if (
    bales.some(
      (b) =>
        b.company_id !== companyId ||
        b.deleted_at ||
        (action === "reverse"
          ? b.status !== "SOLD"
          : !["RESERVED_FOR_ORDER", "RESERVED_FOR_DISPATCH"].includes(b.status))
    )
  )
    reject();
  async function apply() {
    if (action === "void") await cancelCustomerOrderTx(tx, order, txDate, actor);
    else {
      const status = await revertFactoryInvoiceTx(tx, companyId, orderId, txDate, actor);
      await writeAuditEvent(
        {
          ...actor,
          companyId,
          action: "update",
          tableName: "factory_customer_orders",
          recordId: orderId,
          recordIdentifier: order.invoiceNumber,
          changes: { status: { old: order.status, new: status } },
        },
        tx
      );
    }
    return "factory-invoice-" + action + "-" + companyId + "-" + orderId;
  }
  return {
    summary: {
      invoice: order.invoiceNumber,
      customer: customer.legal_name,
      total: order.grandTotal,
      bales: bales.length,
      from: order.status,
    },
    revision: JSON.stringify([order, bales, balances]),
    apply,
  };
}
