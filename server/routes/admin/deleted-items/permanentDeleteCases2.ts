// Extracted from ./permanent-delete.ts: per-type delete handlers.
import { db } from "../../../db";
import {
  customerOrders,
  customerOrderLines,
  customerOrderBales,
  customerOrderCharges,
  factoryRawMaterialAdjustments,
} from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { snapshotRow } from "../../../services/admin/deleted-items/permanent-delete-helpers";
import type { permanentDeleteStep } from "./permanentDeleteStep";
import type { Request, Response } from "express";

import { purgeFactoryContainer } from "../../../services/admin/deleted-items/purgeFactoryContainer";
import { purgeCustomerProforma } from "../../../services/admin/deleted-items/purgeCustomerProforma";
import { purgeOrphanedPosSale } from "../../../services/admin/deleted-items/purgeOrphanedPosSale";

type PermanentDeleteStepResult = Awaited<ReturnType<typeof permanentDeleteStep>>;

export async function permanentDeleteCustomerOrder({
  pd1,
}: {
  pd1: { pd1: Extract<PermanentDeleteStepResult, { done: false }>; req: Request; res: Response }["pd1"];
}) {
  const { itemId, companyId, audit } = pd1;
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT 1 FROM ${customerOrders} t WHERE t.id = ${itemId} FOR UPDATE`);
    const row = await snapshotRow(tx, customerOrders, itemId);
    const bales = await tx.delete(customerOrderBales).where(eq(customerOrderBales.orderId, itemId)).returning();
    const lines = await tx.delete(customerOrderLines).where(eq(customerOrderLines.orderId, itemId)).returning();
    const charges = await tx.delete(customerOrderCharges).where(eq(customerOrderCharges.orderId, itemId)).returning();
    await tx.delete(customerOrders).where(and(eq(customerOrders.id, itemId), eq(customerOrders.companyId, companyId)));
    await audit(tx, "customer_orders", row, { bales, lines, charges });
  });
}

export async function permanentDeleteCustomerProforma({
  pd1,
}: {
  pd1: { pd1: Extract<PermanentDeleteStepResult, { done: false }>; req: Request; res: Response }["pd1"];
}) {
  const { itemId, companyId, audit } = pd1;
  await purgeCustomerProforma({ itemId, companyId, audit });
}

export async function permanentDeleteFactoryRawMaterialAdjustment({
  pd1,
}: {
  pd1: { pd1: Extract<PermanentDeleteStepResult, { done: false }>; req: Request; res: Response }["pd1"];
}) {
  const { removeOne, itemId, companyId } = pd1;
  await removeOne(factoryRawMaterialAdjustments, "factory_raw_material_adjustments", (tx) =>
    tx
      .delete(factoryRawMaterialAdjustments)
      .where(and(eq(factoryRawMaterialAdjustments.id, itemId), eq(factoryRawMaterialAdjustments.companyId, companyId)))
  );
}

export async function permanentDeleteFactoryContainer({
  pd1,
}: {
  pd1: { pd1: Extract<PermanentDeleteStepResult, { done: false }>; req: Request; res: Response }["pd1"];
}) {
  const { itemId, companyId, audit } = pd1;
  // Delete child rows in FK dependency order before the parent.
  // RESTRICT tables must be cleared manually; CASCADE tables
  // (factory_offload_additional_charges, factory_container_other_charges,
  //  factory_container_profit_snapshots) are handled automatically.
  await purgeFactoryContainer({ itemId, companyId, audit });
}

export async function permanentDeleteOrphanedPosSale({
  pd1,
  req,
}: {
  pd1: { pd1: Extract<PermanentDeleteStepResult, { done: false }>; req: Request; res: Response }["pd1"];
  req: Request;
}) {
  const { itemId, companyId } = pd1;
  // Wave 12: refused when posted (ledger or stock lines); otherwise the
  // empty voucher goes in one transaction, audited.
  await purgeOrphanedPosSale({
    itemId,
    companyId,
    sessionUserId: req.session.userId,
    sessionUsername: req.session.username,
  });
}
