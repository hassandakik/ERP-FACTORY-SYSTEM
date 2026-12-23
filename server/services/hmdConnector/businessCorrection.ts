import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { sql } from "drizzle-orm";
import { anyBaleReferenceMaxSql } from "../../lib/factoryBaleReferenceMax";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { applyRelabelTx } from "../../routes/factory/docs-users/baleRelabelRoutes";
import { reverseOffloadForActor } from "../../routes/factory/raw-stock/createReverseOffload";
import {
  isReversibleStatus,
  findConsumingMixBatchCodes,
} from "../../routes/factory/raw-stock/findConsumingMixBatchCodes";
import { lockPriorityScanQueueTx } from "../../routes/factory/bales/baleStatusWriteGuards";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { openPeriodRevision } from "./accountingMutationSupport";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
export const relabelSchema = closedObject({
  references: { type: "array", minItems: 1, maxItems: 250, items: { type: "string", minLength: 1, maxLength: 60 } },
});
export const offloadSchema = closedObject({ containerId: { type: "integer", minimum: 1, maximum: 2147483647 } });
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
export async function relabelPlan(db: PoolClient, userId: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db);
  await administrator(tx, companyId, userId);
  const { references: refCodes } = input as { references: string[] };
  if (new Set(refCodes).size !== refCodes.length || refCodes.some((r) => r !== r.trim())) reject();
  await lockPriorityScanQueueTx(tx, companyId);
  const bales = (
    await db.query(
      "select id,reference_number,article_code,weight_kg,status,deleted_at from factory_bales where company_id=$1 and reference_number=any($2::text[]) order by id for update",
      [companyId, refCodes]
    )
  ).rows;
  if (
    bales.length !== refCodes.length ||
    new Set(bales.map((b) => b.reference_number)).size !== refCodes.length ||
    bales.some((b) => b.deleted_at || !["PRESSED", "LABEL_PRINTED", "IN_STOCK"].includes(b.status))
  )
    reject();
  if (
    (await db.query("select 1 from customer_order_bales where bale_id=any($1::int[])", [bales.map((b) => b.id)]))
      .rowCount
  )
    reject();
  const [seq] = (
    await db.query("select next_number from factory_bale_sequences where company_id=$1 for update", [companyId])
  ).rows;
  const [max] = (await tx.execute<{ n: string }>(sql`select ${anyBaleReferenceMaxSql(companyId, 0)} as n`)).rows;
  const start = Math.max(Number(seq?.next_number ?? 0), Number(max.n) + 1, 300000);
  if (!Number.isSafeInteger(start) || start + refCodes.length > 2147483647) reject();
  const labels = refCodes.map((oldRef, i) => ({ oldRef, newRef: "REF" + String(start + i).padStart(6, "0") }));
  async function apply() {
    const result = await applyRelabelTx(tx, { companyId, userId, refCodes, totalRows: refCodes.length });
    if (
      result.items.length !== labels.length ||
      result.items.some((r, i) => r.oldRef !== labels[i].oldRef || r.newRef !== labels[i].newRef)
    )
      reject();
    return "relabel-" + companyId + "-" + result.sessionId;
  }
  return { summary: { labels }, revision: JSON.stringify(bales), apply };
}
export async function offloadPlan(db: PoolClient, userId: string, companyId: number, input: Json) {
  if (isPhase9LanPrimary()) reject();
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  const { containerId } = input as { containerId: number };
  const [row] = (
    await db.query("select * from factory_containers where company_id=$1 and id=$2 and deleted_at is null for update", [
      companyId,
      containerId,
    ])
  ).rows;
  if (!row || !isReversibleStatus(row.status) || (await findConsumingMixBatchCodes(tx, companyId, containerId)).length)
    reject();
  const [stock] = (
    await db.query(
      "select * from factory_raw_stock where company_id=$1 and container_id=$2 and deleted_at is null for update",
      [companyId, containerId]
    )
  ).rows;
  if (!stock || Number(stock.used_kg) !== 0) reject();
  const today = await companyBusinessDate(companyId, tx);
  await openPeriodRevision(tx, companyId, today);
  if (row.arrival_date) await openPeriodRevision(tx, companyId, row.arrival_date);
  const charges = (
    await db.query(
      "select * from factory_offload_additional_charges where container_id=$1 and company_id=$2 order by id for update",
      [containerId, companyId]
    )
  ).rows;
  const linked = (
    await db.query(
      "select id,voucher_number,total_amount,voucher_date from vouchers where company_id=$1 and source_module='FACTORY' and voucher_number ilike any($2::text[]) and deleted_at is null order by id for update",
      [companyId, ["COMM", "FREIGHT", "DUTY", "OC"].map((k) => "FACTORY-" + k + "-" + containerId + "-%")]
    )
  ).rows;
  for (const v of linked) await openPeriodRevision(tx, companyId, v.voucher_date);
  const restored = row.pre_offload_status || "ARRIVED";
  async function apply() {
    const { reverseOffload } = reverseOffloadForActor({ companyId, containerId }, { ...actor, today }, actor);
    await reverseOffload(tx, "");
    const saved = await db.query("select status from factory_containers where company_id=$1 and id=$2", [
      companyId,
      containerId,
    ]);
    if (saved.rows[0]?.status !== restored) reject();
    return "factory-reverse-" + companyId + "-" + containerId;
  }
  return {
    summary: {
      container: row.container_number,
      restored,
      kg: stock.received_kg,
      chargeCount: charges.length,
      vouchers: linked.map((v) => String(v.voucher_number)),
    },
    revision: JSON.stringify([row, stock, charges, linked, today]),
    apply,
  };
}
