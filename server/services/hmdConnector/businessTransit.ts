import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { applyTransportFields } from "../../routes/git/gitExcelRows";
import { logAudit } from "../../routes/helpers/_helpers";

const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const field = { type: "string", minLength: 1, maxLength: 80 } as const;
export const numberSchema = closedObject({ purchaseOrderId: id, poNumber: field });
export const trackingSchema = closedObject({
  containerId: id,
  containerNumber: field,
  trackingLocation: field,
  transporter: field,
});
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
export async function trackingPlan(db: PoolClient, u: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, u);
  const { containerId, containerNumber, trackingLocation, transporter } = input as {
    containerId: number;
    containerNumber: string;
    trackingLocation: string;
    transporter: string;
  };
  const row = (
    await db.query(
      "select * from containers where id=$1 and company_id=$2 and container_number=$3 and status='OTW' for update",
      [containerId, companyId, containerNumber]
    )
  ).rows[0];
  if (
    !row ||
    (await db.query("select 1 from intercompany_trades where physical_container_id=$1", [containerId])).rowCount
  )
    reject();
  const fields: Record<string, unknown> = {};
  applyTransportFields({ trackingLocation, transporter }, fields);
  const invalidTrackingFields = () =>
    !fields.trackingLocation ||
    !fields.transporter ||
    fields.trackingLocation !== trackingLocation ||
    fields.transporter !== transporter ||
    (row.tracking_location === trackingLocation && row.transporter === transporter);
  if (invalidTrackingFields()) reject();
  const changes = {
    trackingLocation: { old: row.tracking_location ?? null, new: trackingLocation },
    transporter: { old: row.transporter ?? null, new: transporter },
  };
  return {
    summary: { containerId, containerNumber, changes },
    revision: JSON.stringify(row),
    async apply() {
      if (
        (
          await db.query(
            "update containers set tracking_location=$3,transporter=$4 where id=$1 and company_id=$2 and status='OTW'",
            [containerId, companyId, trackingLocation, transporter]
          )
        ).rowCount !== 1
      )
        reject();
      await logAudit(
        {
          ...actor,
          companyId,
          action: "update",
          tableName: "containers",
          recordId: containerId,
          recordIdentifier: containerNumber,
          changes,
        },
        tx
      );
      return "tracking-" + companyId + "-" + containerId;
    },
  };
}
export async function numberPlan(db: PoolClient, u: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, u);
  const { purchaseOrderId, poNumber } = input as { purchaseOrderId: number; poNumber: string };
  if (!/^[A-Za-z0-9][A-Za-z0-9._/#-]*$/.test(poNumber)) reject();
  const row = (
    await db.query(
      `select p.*,c.container_number from purchase_orders p join containers c on c.id=p.container_id and c.company_id=p.company_id join suppliers s on s.id=p.supplier_id and s.company_id=p.company_id where p.id=$1 and p.company_id=$2 and p.voucher_id is null and p.status='Open' and c.status='OTW' and p.currency='USD' and coalesce(p.items_total,0)=0 and coalesce(p.freight,0)=0 and coalesce(p.surcharge,0)=0 and coalesce(p.fumigation,0)=0 and coalesce(p.document_charges,0)=0 and coalesce(p.discount,0)=0 and coalesce(p.other_charges,0)=0 and not exists(select 1 from po_line_items where po_id=p.id) for update`,
      [purchaseOrderId, companyId]
    )
  ).rows[0];
  if (
    !row ||
    (await db.query("select 1 from intercompany_trades where physical_container_id=$1", [row.container_id])).rowCount ||
    (
      await db.query("select 1 from purchase_orders where company_id=$1 and lower(po_number)=lower($2)", [
        companyId,
        poNumber,
      ])
    ).rowCount
  )
    reject();
  const changes = { poNumber: { old: String(row.po_number), new: poNumber } };
  return {
    summary: { purchaseOrderId, changes, containerNumber: String(row.container_number) },
    revision: JSON.stringify(row),
    async apply() {
      if (
        (
          await db.query(
            "update purchase_orders set po_number=$3 where id=$1 and company_id=$2 and voucher_id is null",
            [purchaseOrderId, companyId, poNumber]
          )
        ).rowCount !== 1
      )
        reject();
      await logAudit(
        {
          ...actor,
          companyId,
          action: "update",
          tableName: "purchase_orders",
          recordId: purchaseOrderId,
          recordIdentifier: poNumber,
          changes,
        },
        tx
      );
      return "po-number-" + companyId + "-" + purchaseOrderId;
    },
  };
}
