import { readContainerPatch } from "../../routes/factory/containers/containerPatchFields";
import { factoryContainers } from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import { planDutyTx, positiveRequestAmount } from "../../routes/factory/raw-stock/registerContainerDutyConfirmRoute";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent } from "../audit";
import { createFactoryContainerTx } from "../factory/containers/createFactoryContainer";
import { deleteFactoryContainerTx } from "../factory/containers/deleteFactoryContainer";
import { insertFactoryContainerSchema } from "@shared/schema";
import { factoryDocumentRate } from "../factory/factoryDocumentFxRate";
import { toMoney } from "../../lib/money";
const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const text = (maxLength: number) => ({ type: "string", minLength: 1, maxLength }) as const;
export const containerSchemas = {
  create: closedObject({
    containerNumber: text(100),
    arrivalDate: text(10),
    supplierId: id,
    totalKg: text(16),
    ratePerKg: text(16),
    currencyCode: text(3),
  }),
  delete: closedObject({ containerId: id }),
};
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function lockContainerActor(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof containerSchemas,
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  return { db, companyId, action, input, tx, actor };
}
async function deletePendingContainer({
  db,
  companyId,
  input,
  tx,
  actor,
}: Awaited<ReturnType<typeof lockContainerActor>>) {
  const { containerId: id } = input as { containerId: number };
  const [row] = (
    await db.query(
      "select * from factory_containers where company_id=$1 and id=$2 and deleted_at is null and status='PENDING' for update",
      [companyId, id]
    )
  ).rows;
  if (!row || row.actual_received_kg != null || row.commission_supplier_id || row.freight_account_id) reject();
  if (
    (
      await db.query(
        "select 1 from factory_raw_stock where container_id=$1 union all select 1 from factory_container_commissions where container_id=$1 union all select 1 from factory_container_other_charges where container_id=$1 limit 1",
        [id]
      )
    ).rowCount
  )
    reject();
  const vouchers = (
    await db.query(
      "select * from vouchers where company_id=$1 and source_module='FACTORY' and voucher_number ilike any($2::text[]) order by id for update",
      [companyId, ["IMPORT", "COMM", "FREIGHT", "OC"].map((k) => "FACTORY-" + k + "-" + id + "-%")]
    )
  ).rows;
  if (vouchers.length) reject();
  async function apply() {
    if ((await deleteFactoryContainerTx(tx, companyId, id, actor)) !== id) reject();
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "delete",
        tableName: "factory_containers",
        recordId: id,
        recordIdentifier: row.container_number,
        changes: { status: { old: row.status, new: "deleted" } },
      },
      tx
    );
    return "factory-container-delete-" + companyId + "-" + id;
  }
  return { summary: { container: row.container_number, status: row.status }, revision: JSON.stringify(row), apply };
}
async function resolveImportAccounts({
  db,
  companyId,
  input,
  tx,
  actor,
}: Awaited<ReturnType<typeof lockContainerActor>>) {
  const { containerNumber, arrivalDate, supplierId, totalKg, ratePerKg, currencyCode } = input as {
    containerNumber: string;
    arrivalDate: string;
    supplierId: number;
    totalKg: string;
    ratePerKg: string;
    currencyCode: string;
  };
  const invalidImportTerms = () =>
    !/^[A-Z0-9][A-Z0-9-]{0,99}$/.test(containerNumber) ||
    !/^\d{4}-\d\d-\d\d$/.test(arrivalDate) ||
    new Date(arrivalDate).toISOString().slice(0, 10) !== arrivalDate ||
    !/^\d{1,12}(\.\d{1,3})?$/.test(totalKg) ||
    !/^\d{1,12}(\.\d{1,6})?$/.test(ratePerKg) ||
    !Number(totalKg) ||
    !Number(ratePerKg) ||
    !/^[A-Z]{3}$/.test(currencyCode);
  if (invalidImportTerms()) reject();
  const [supplier] = (
    await db.query(
      "select id,name from factory_suppliers where company_id=$1 and id=$2 and is_active and parent_id is null for share",
      [companyId, supplierId]
    )
  ).rows;
  const [account] = (
    await db.query(
      "select id from ledger_accounts where company_id=$1 and code='FACTORY_IMPORT_COST' and account_type='Direct Expense' and active and deleted_at is null for share",
      [companyId]
    )
  ).rows;
  if (
    !account ||
    !supplier ||
    (
      await db.query("select 1 from factory_containers where company_id=$1 and upper(container_number)=$2", [
        companyId,
        containerNumber,
      ])
    ).rowCount
  )
    reject();
  return {
    companyId,
    tx,
    actor,
    containerNumber,
    arrivalDate,
    supplierId,
    totalKg,
    ratePerKg,
    currencyCode,
    supplier,
    account,
  };
}
export async function containerPlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof containerSchemas,
  input: Json
) {
  const containerActorState = await lockContainerActor(db, userId, companyId, action, input);
  if (action === "delete") return deletePendingContainer(containerActorState);
  const importAccountsState = await resolveImportAccounts(containerActorState);
  const { tx, actor, containerNumber, arrivalDate, supplierId, totalKg, ratePerKg, currencyCode, supplier, account } =
    importAccountsState;
  const { rate } = await factoryDocumentRate(tx, companyId, currencyCode, arrivalDate);
  const values = insertFactoryContainerSchema.parse({
    companyId,
    containerNumber,
    arrivalDate,
    supplierId,
    totalKg,
    ratePerKg,
    currencyCode,
    fxRateToUsd: rate,
    fxRateToUsdImport: rate,
    fxRateSource: "auto",
    fxRateDateImport: arrivalDate,
    ratePerKgUsd: toMoney(ratePerKg).times(rate).toFixed(),
    fxRateConfirmed: true,
  });
  const goods = toMoney(totalKg).times(ratePerKg).toFixed(2);
  if (!Number(goods)) reject();
  async function apply() {
    const row = await createFactoryContainerTx(tx, companyId, arrivalDate, values, account.id);
    if (row.companyId !== companyId || row.containerNumber !== containerNumber) reject();
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "create",
        tableName: "factory_containers",
        recordId: row.id,
        recordIdentifier: containerNumber,
        changes: { goods: { new: goods }, currency: { new: currencyCode } },
      },
      tx
    );
    return "factory-container-create-" + companyId + "-" + row.id;
  }
  return {
    summary: { supplier: supplier.name, goods, currencyCode, rate, importAccount: account.id },
    revision: JSON.stringify(values),
    apply,
  };
}
export const dutySchema = closedObject({
  containerId: id,
  dutyAmount: text(20),
  txDate: text(10),
  dutyNotes: text(300),
});
export async function dutyPlan(db: PoolClient, userId: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db);
  await administrator(tx, companyId, userId);
  const { containerId, dutyAmount, txDate, dutyNotes } = input as {
    containerId: number;
    dutyAmount: string;
    txDate: string;
    dutyNotes: string;
  };
  const amount = positiveRequestAmount(dutyAmount);
  if (
    !amount ||
    !/^\d{1,17}(\.\d{1,2})?$/.test(dutyAmount) ||
    !/^\d{4}-\d\d-\d\d$/.test(txDate) ||
    new Date(txDate).toISOString().slice(0, 10) !== txDate
  )
    reject();
  const plan = await planDutyTx(tx, companyId, containerId, {
    newDutyAmount: amount,
    dutyNotes,
    userId,
    today: txDate,
  });
  const { lockedContainer: row, additionalChargesRows, commissionRows, next } = plan;
  if (row.deletedAt) reject();
  async function apply() {
    await plan.apply();
    return "factory-duty-" + companyId + "-" + containerId;
  }
  return {
    summary: {
      container: row.containerNumber,
      currency: row.currencyCode,
      total: next.totalCost,
      usd: next.totalUsd,
      unitUsd: next.costPerKgUsd,
    },
    revision: JSON.stringify([row, additionalChargesRows, commissionRows]),
    apply,
  };
}
const field = { type: "string", maxLength: 200 } as const;
export const detailsSchema = closedObject({
  containerId: id,
  origin: field,
  destination: field,
  notes: { type: "string", maxLength: 500 },
});
export async function detailsPlan(db: PoolClient, userId: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { containerId, origin, destination, notes } = input as {
    containerId: number;
    origin: string;
    destination: string;
    notes: string;
  };
  const scope = and(
    eq(factoryContainers.companyId, companyId),
    eq(factoryContainers.id, containerId),
    isNull(factoryContainers.deletedAt)
  );
  const [row] = await tx.select().from(factoryContainers).where(scope).for("update");
  const patch = readContainerPatch({ origin, destination, notes });
  if (!row || (row.origin === patch.origin && row.destination === patch.destination && row.notes === patch.notes))
    reject();
  const changes = {
    origin: { old: row.origin, new: patch.origin ?? null },
    destination: { old: row.destination, new: patch.destination ?? null },
    notes: { old: row.notes, new: patch.notes ?? null },
  };
  async function apply() {
    const [updated] = await tx.update(factoryContainers).set(patch).where(scope).returning();
    if (
      !updated ||
      updated.origin !== patch.origin ||
      updated.destination !== patch.destination ||
      updated.notes !== patch.notes
    )
      reject();
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "update",
        tableName: "factory_containers",
        recordId: containerId,
        recordIdentifier: row.containerNumber,
        changes,
      },
      tx
    );
    return "factory-container-details-" + companyId + "-" + containerId;
  }
  return { summary: { container: row.containerNumber, changes }, revision: JSON.stringify(row), apply };
}
