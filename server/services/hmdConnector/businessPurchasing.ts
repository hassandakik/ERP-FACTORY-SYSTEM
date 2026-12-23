import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent } from "../audit";
import { createErpContainerTx } from "../../routes/containers/registerContainerListCreateRoutes";
import { deleteContainerTx } from "../../storage/containers-store/container-delete";
import { deletePurchaseOrderTx } from "../../storage/containers-store/purchase-orders";
import { insertContainerSchema } from "@shared/schema";
import { assertLegacyContainerPurchasingAllowed } from "../intercompany/propertiesPurchasingPolicy";
import { openPeriodRevision } from "./accountingMutationSupport";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { toMoney } from "../../lib/money";
const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const text = (maxLength: number) => ({ type: "string", minLength: 1, maxLength }) as const;
export const purchasingSchemas = {
  create: closedObject({
    containerNumber: text(100),
    supplierId: id,
    importDate: text(10),
    itemName: text(120),
    ratePerKg: text(10),
    totalKg: text(14),
  }),
  remove: closedObject({ containerId: id }),
  po: closedObject({ purchaseOrderId: id }),
};
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function authorizePurchasing(
  db: PoolClient,
  userId: string,
  companyId: number,
  kind: keyof typeof purchasingSchemas,
  input: Json
) {
  if (isPhase9LanPrimary()) reject();
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  await assertLegacyContainerPurchasingAllowed(companyId, tx);
  return { db, companyId, kind, input, tx, actor };
}
async function preparePurchase({ db, companyId, input, tx, actor }: Awaited<ReturnType<typeof authorizePurchasing>>) {
  const { containerNumber, supplierId, importDate, itemName, ratePerKg, totalKg } = input as {
    containerNumber: string;
    supplierId: number;
    importDate: string;
    itemName: string;
    ratePerKg: string;
    totalKg: string;
  };
  if (
    !/^[A-Z0-9-]+$/.test(containerNumber) ||
    !itemName.trim() ||
    !/^\d{4}-\d\d-\d\d$/.test(importDate) ||
    new Date(importDate).toISOString().slice(0, 10) !== importDate ||
    !/^\d{1,8}(\.\d{1,2})?$/.test(ratePerKg) ||
    !/^\d{1,11}(\.\d{1,3})?$/.test(totalKg)
  )
    reject();
  await openPeriodRevision(tx, companyId, importDate);
  const total = toMoney(ratePerKg).times(totalKg).toFixed(2);
  if (!Number(total)) reject();
  const [supplier] = (
    await db.query(
      "select legal_name from suppliers where company_id=$1 and id=$2 and active and deleted_at is null for share",
      [companyId, supplierId]
    )
  ).rows;
  if (
    !supplier ||
    (
      await db.query("select id from containers where company_id=$1 and container_number=$2", [
        companyId,
        containerNumber,
      ])
    ).rowCount
  )
    reject();
  const data = insertContainerSchema.parse({
    companyId,
    containerNumber,
    supplierId,
    importDate,
    itemName,
    ratePerKg,
    totalKg,
  });
  async function apply() {
    const created = await createErpContainerTx(tx, data, data, actor);
    if (created.companyId !== companyId || created.containerNumber !== containerNumber) reject();
    return "container-create-" + companyId + "-" + created.id;
  }
  return { summary: { supplier: supplier.legal_name, totalUsd: total }, revision: JSON.stringify(data), apply };
}
async function lockPurchaseTarget({
  db,
  companyId,
  kind,
  input,
  tx,
  actor,
}: Awaited<ReturnType<typeof authorizePurchasing>>) {
  const { containerId, purchaseOrderId } = input as { containerId?: number; purchaseOrderId?: number };
  const po =
    kind === "po"
      ? (
          await db.query(
            "select * from purchase_orders where company_id=$1 and id=$2 and status='Open' and voucher_id is null for update",
            [companyId, purchaseOrderId]
          )
        ).rows[0]
      : null;
  if (
    kind === "po" &&
    (!po ||
      Number(po.items_total) !== 0 ||
      (await db.query("select id from po_line_items where po_id=$1", [purchaseOrderId])).rowCount)
  )
    reject();
  const target = po?.container_id ?? containerId;
  const [row] = (
    await db.query("select * from containers where company_id=$1 and id=$2 and status='OTW' for update", [
      companyId,
      target,
    ])
  ).rows;
  const notEmptyContainer = () =>
    !row ||
    row.offload_date ||
    Number(row.grand_total) ||
    Number(row.rate_per_kg) ||
    Number(row.total_kg) ||
    !/^[A-Z0-9-]+$/.test(row.container_number);
  if (notEmptyContainer()) reject();
  return { db, companyId, kind, tx, actor, po, target, row };
}
export async function purchasingPlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  kind: keyof typeof purchasingSchemas,
  input: Json
) {
  const purchasingState = await authorizePurchasing(db, userId, companyId, kind, input);
  if (kind === "create") return preparePurchase(purchasingState);
  const purchaseTargetState = await lockPurchaseTarget(purchasingState);
  const { tx, actor, po, target, row } = purchaseTargetState;
  await openPeriodRevision(tx, companyId, row.import_date);
  const orders = (
    await db.query("select * from purchase_orders where container_id=$1 order by id for update", [target])
  ).rows;
  if (
    orders.some(
      (o) =>
        o.company_id !== companyId ||
        o.voucher_id ||
        [o.items_total, o.freight, o.surcharge, o.fumigation, o.document_charges, o.discount, o.other_charges].some(
          Number
        )
    ) ||
    (po ? orders.length < 2 : orders.length !== 0)
  )
    reject();
  if (
    (
      await db.query(
        `select 1 from container_charges where container_id=$1 union all select 1 from container_offloads where container_id=$1
union all select 1 from container_documents where container_id=$1 union all select 1 from import_logs where container_id=$1
union all select 1 from supplier_container_loaded_items where container_id=$1 union all select 1 from container_freight where container_id=$1
union all select 1 from container_sales where container_id=$1 union all select 1 from vouchers where company_id=$2 and description like $3 limit 1`,
        [target, companyId, "% - Container " + row.container_number]
      )
    ).rowCount
  )
    reject();
  async function apply() {
    if (po) await deletePurchaseOrderTx(tx, po.id, actor);
    else await deleteContainerTx(tx, target, actor);
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "delete",
        tableName: po ? "purchase_orders" : "containers",
        recordId: po?.id ?? target,
        recordIdentifier: po?.po_number ?? row.container_number,
        changes: { status: { old: po?.status ?? row.status } },
      },
      tx
    );
    return "remove-" + kind + "-" + companyId + "-" + (po?.id ?? target);
  }
  return {
    summary: { container: row.container_number, po: po?.po_number ?? null },
    revision: JSON.stringify([row, orders]),
    apply,
  };
}
