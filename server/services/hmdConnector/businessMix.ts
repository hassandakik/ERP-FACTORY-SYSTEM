import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { createMixTx } from "../../routes/factory/mix-batches/create";
import { mixMetadataPatch, updateMixMetadataTx } from "../../routes/factory/mix-batches/prepareMixBatchUpdate";
import { getStableSupplierCost } from "../factory/rawStockStableCost";
import { mixKilograms } from "../factory/mixLifecycle";
import { openPeriodRevision } from "./accountingMutationSupport";
import { factorySuppliers, factoryMixBatches } from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import { toMoney } from "../../lib/money";
const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const metadata = {
  name: { type: "string", minLength: 1, maxLength: 140 },
  notes: { type: "string", maxLength: 500 },
} as const;
export const mixSchemas = {
  edit: closedObject({ ...metadata, batchId: id }),
  create: closedObject({
    ...metadata,
    batchDate: { type: "string", minLength: 10, maxLength: 10 },
    supplierSources: {
      type: "array",
      minItems: 1,
      maxItems: 250,
      items: closedObject({ supplierId: id, weightKg: { type: "string", minLength: 1, maxLength: 14 } }),
    },
  }),
};
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function validateMixRequest(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof mixSchemas,
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { name, notes, batchId, batchDate, supplierSources } = input as {
    name: string;
    notes: string;
    batchId: number;
    batchDate: string;
    supplierSources: { supplierId: number; weightKg: string }[];
  };
  if (!name.trim() || name !== name.trim() || notes.trim() !== notes) reject();
  return { db, companyId, action, tx, actor, name, notes, batchId, batchDate, supplierSources };
}
async function editBatchDetails({
  companyId,
  tx,
  actor,
  name,
  notes,
  batchId,
}: Awaited<ReturnType<typeof validateMixRequest>>) {
  const [batch] = await tx
    .select()
    .from(factoryMixBatches)
    .where(
      and(
        eq(factoryMixBatches.companyId, companyId),
        eq(factoryMixBatches.id, batchId),
        isNull(factoryMixBatches.deletedAt)
      )
    )
    .for("update");
  if (!batch || (batch.name === name && (batch.notes ?? "") === notes)) reject();
  async function apply() {
    const saved = await updateMixMetadataTx(tx, batch, mixMetadataPatch(name, notes, undefined), actor);
    if (saved.name !== name || saved.totalCost !== batch.totalCost) reject();
    return "mix-edit-" + companyId + "-" + batchId;
  }
  return {
    summary: { code: batch.batchCode, previousName: batch.name, previousNotes: batch.notes },
    revision: JSON.stringify(batch),
    apply,
  };
}
export async function mixPlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof mixSchemas,
  input: Json
) {
  const mixRequestState = await validateMixRequest(db, userId, companyId, action, input);
  if (action === "edit") return editBatchDetails(mixRequestState);
  const { tx, actor, name, notes, batchDate, supplierSources } = mixRequestState;
  const invalidMixSources = () =>
    !/^\d{4}-\d\d-\d\d$/.test(batchDate) ||
    new Date(batchDate).toISOString().slice(0, 10) !== batchDate ||
    new Set(supplierSources.map((s) => s.supplierId)).size !== supplierSources.length;
  if (invalidMixSources()) reject();
  await openPeriodRevision(tx, companyId, batchDate);
  await db.query("select pg_advisory_xact_lock(hashtext('factory_mix_batch_sequence'),$1)", [companyId]);
  if (
    (
      await db.query(
        "select id from factory_mix_batches where company_id=$1 and batch_date=$2 and name=$3 and deleted_at is null",
        [companyId, batchDate, name]
      )
    ).rowCount
  )
    reject();
  const snapshot = [],
    rates = [];
  const weightOf = (source: { weightKg?: unknown }) => mixKilograms(source.weightKg, "Source kg");
  for (const source of [...supplierSources].sort((a, b) => a.supplierId - b.supplierId)) {
    const [supplier] = await tx
      .select()
      .from(factorySuppliers)
      .where(
        and(
          eq(factorySuppliers.id, source.supplierId),
          eq(factorySuppliers.companyId, companyId),
          eq(factorySuppliers.isActive, true)
        )
      )
      .for("update");
    if (!supplier || !supplier.currentRawMaterialCostPerKgUsd) reject();
    const { rows } = await getStableSupplierCost(tx, companyId, supplier.id, { forUpdate: true });
    const available = rows.reduce((sum, row) => sum.plus(row.receivedKg).minus(row.usedKg), toMoney(0));
    if (weightOf(source).gt(available) || rows.some((row) => row.costPerKgUsd === null)) reject();
    snapshot.push({ supplier, rows });
    rates.push({ supplierId: supplier.id, rate: supplier.currentRawMaterialCostPerKgUsd, kg: source.weightKg });
  }
  async function apply() {
    const saved = await createMixTx(
      tx,
      {
        done: false,
        companyId,
        supplierSources,
        onHandOnly: true,
        openingBatchId: null,
        name,
        notes,
        sources: [],
        batchSources: [],
        operatorUser: actor.username,
        batchDate,
        hasOpeningBatch: false,
        weightOf,
      },
      { ...actor, today: batchDate }
    );
    if (saved.unvalued || saved.companyId !== companyId) reject();
    return "mix-create-" + companyId + "-" + saved.id;
  }
  return { summary: { rates }, revision: JSON.stringify(snapshot), apply };
}
