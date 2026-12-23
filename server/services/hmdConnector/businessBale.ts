import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator, preStockRemovalActor } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent } from "../audit";
import { factoryBales, customerProformas } from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import {
  deletePreStockBalesAsActorTx,
  lockPriorityScanQueueTx,
} from "../../routes/factory/bales/baleStatusWriteGuards";
import { correctBaleWeightTx } from "../../routes/factory/bales/registerBaleWorkerAndWeightRoutes";
import { isValueNeutralBaleDelete } from "../factory/baleStatusPolicy";
import { saveProformaTx } from "../../routes/factory/customer-proformas/proformas";
import { normalizeProformaDestination } from "../../routes/factory/customer-proformas/destination";
import { lineAmount } from "../../lib/money";
const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
export const baleSchemas = {
  edit: closedObject({ baleId: id, weightKg: { type: "number", minimum: 0.001, maximum: 999999 } }),
  delete: closedObject({ baleId: id, reason: { type: "string", minLength: 1, maxLength: 300 } }),
};
export const headerSchema = closedObject({
  proformaId: id,
  name: { type: "string", minLength: 1, maxLength: 200 },
  destination: { type: "string", minLength: 1, maxLength: 120 },
  isActive: { type: "boolean" },
});
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
export async function balePlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof baleSchemas,
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await (action === "delete" ? preStockRemovalActor : administrator)(tx, companyId, userId);
  const { baleId, weightKg, reason } = input as { baleId: number; weightKg: number; reason: string };
  await lockPriorityScanQueueTx(tx, companyId);
  const [row] = await tx
    .select()
    .from(factoryBales)
    .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.id, baleId), isNull(factoryBales.deletedAt)))
    .for("update");
  if (!row || !isValueNeutralBaleDelete(row.status, row.deletedAt)) reject();
  if (
    action === "delete" ? !reason.trim() : Number(weightKg.toFixed(3)) !== weightKg || Number(row.weightKg) === weightKg
  )
    reject();
  const summary = {
    reference: row.referenceNumber,
    status: row.status,
    weightKg: row.weightKg,
    newCost: action === "edit" ? lineAmount(weightKg.toFixed(3), row.costPerKg).toFixed(2) : null,
  };
  async function apply() {
    if (action === "delete") {
      const removed = await deletePreStockBalesAsActorTx(tx, companyId, [baleId], reason, {
        userId: actor.userId,
        actorName: actor.username,
      });
      if (removed.length !== 1) reject();
    } else {
      const result = await correctBaleWeightTx(tx, companyId, baleId, weightKg, actor);
      if (
        result.updatedLoadBales ||
        result.updatedInvoiceBales ||
        result.updatedOrderBales ||
        Number(result.bale.weightKg) !== weightKg
      )
        reject();
    }
    return "bale-" + action + "-" + companyId + "-" + baleId;
  }
  return { summary, revision: JSON.stringify(row), apply };
}
export async function headerPlan(db: PoolClient, userId: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const {
    proformaId: id,
    name,
    isActive,
    destination: raw,
  } = input as { proformaId: number; name: string; isActive: boolean; destination: string };
  const destination = normalizeProformaDestination(raw);
  if (!destination || !name.trim() || name !== name.trim()) reject();
  const [row] = await tx
    .select()
    .from(customerProformas)
    .where(
      and(eq(customerProformas.companyId, companyId), eq(customerProformas.id, id), isNull(customerProformas.deletedAt))
    )
    .for("update");
  if (!row || (row.name === name && row.isActive === isActive && row.destination === destination)) reject();
  if (
    name !== row.name &&
    (
      await db.query("select 1 from customer_proformas where company_id=$1 and customer_id=$2 and name=$3", [
        companyId,
        row.customerId,
        name,
      ])
    ).rowCount
  )
    reject();
  const changes = {
    name: { old: row.name, new: name },
    destination: { old: row.destination, new: destination },
    isActive: { old: row.isActive, new: isActive },
  };
  async function apply() {
    const { updated } = await saveProformaTx(tx, { id, companyId }, { name, destination, isActive }, undefined);
    if (updated.name !== name || updated.destination !== destination || updated.isActive !== isActive) reject();
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "update",
        tableName: "customer_proformas",
        recordId: id,
        recordIdentifier: name,
        changes,
      },
      tx
    );
    return "header-" + companyId + "-" + id;
  }
  return { summary: { customerId: row.customerId, changes }, revision: JSON.stringify(row), apply };
}
