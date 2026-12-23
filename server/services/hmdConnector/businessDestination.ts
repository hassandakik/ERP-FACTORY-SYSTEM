import { authorizePosDraft } from "./posDraftAuthorization";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { connectorTransaction } from "./connectorTransaction";
import { approveImmutableStockTransferRevision } from "../immutable-stock-transfer-revision-lifecycle/approveImmutableStockTransferRevision";
import { logAudit } from "../../routes/helpers/_helpers";
import { openPeriodRevision } from "./accountingMutationSupport";
import { pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";

const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
export const destinationSchema = closedObject({ locationId: id, transferId: id, revisionId: id });
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function requireAssignedTerminal(db: PoolClient, u: string, companyId: number, input: Json) {
  const { locationId, transferId, revisionId } = input as {
    locationId: number;
    transferId: number;
    revisionId: number;
  };
  const tx = connectorTransaction(db);
  const actors = await db.query(
    `select p.username,g.id,g.chat_id,g.name from user_company_roles a join users p on p.id=a.user_id and p.active join companies c on c.id=a.company_id and c.company_type='erp' and c.active join user_locations l on l.user_id=p.id and l.company_id=c.id and l.location_id=$3 join pos_transfer_approval_settings s on s.user_id=p.id and s.company_id=c.id join stock_transfer_export_wa_groups g on g.id=s.group_id and g.company_id=c.id where a.user_id=$1 and a.company_id=$2 and a.role='POS' and not a.pos_view_only and a.assigned_location_id=$3 for share`,
    [u, companyId, locationId]
  );
  if (actors.rowCount !== 1 || pcLocalEntryMode()) reject();
  if (!(await authorizePosDraft(db, { employeeId: u }, companyId, locationId, "approve"))) reject();
  const actor = actors.rows[0];
  if (!actor.chat_id?.trim()) reject();
  return { db, u, companyId, locationId, transferId, revisionId, tx, actor };
}
export async function destinationPlan(db: PoolClient, u: string, companyId: number, input: Json) {
  const assignedTerminalState = await requireAssignedTerminal(db, u, companyId, input);
  const { locationId, transferId, revisionId, tx, actor } = assignedTerminalState;
  const records = await db.query(
    `select t.*,r.id as revision_id,r.revision_number,r.created_by,v.voucher_number,v.voucher_date::text as approved_date,d.name from stock_transfer_vouchers t join stock_transfer_revisions r on r.transfer_id=t.id and r.status='pending' join vouchers v on v.id=t.voucher_id join locations d on d.id=t.destination_location_id and d.company_id=v.company_id and d.deleted_at is null and d.active join locations src on src.id=t.source_location_id and src.company_id=v.company_id and src.deleted_at is null and src.active where t.id=$1 and d.id=$2 and v.company_id=$3 and v.deleted_at is null and v.voucher_type='Stock Transfer' for update`,
    [transferId, locationId, companyId]
  );
  const row = records.rows[0];
  const staleRevision = () =>
    records.rowCount !== 1 || row.revision_id !== revisionId || !row.created_by || row.created_by === u;
  if (staleRevision()) reject();
  await openPeriodRevision(tx, companyId, row.approved_date);
  const items = await revisionItems(db, companyId, revisionId, row.source_location_id);
  const summary = {
    locationId,
    transferId,
    revisionId,
    destination: String(row.name),
    number: String(row.voucher_number),
    delivery: "isolated approval only, no WhatsApp delivery",
    items: items.map((item) => ({
      stockItemId: Number(item.stock_item_id),
      from: String(item.original_quantity),
      to: String(item.new_quantity),
    })),
  };
  return {
    summary,
    revision: JSON.stringify([row, actor, items]),
    async apply() {
      const result = await approveImmutableStockTransferRevision(
        companyId,
        revisionId,
        u,
        async (auditTx, written) => {
          if (written.transition !== "approved" || written.transferId !== transferId) reject();
          await logAudit(
            {
              companyId,
              userId: u,
              username: actor.username,
              action: "approve",
              tableName: "stock_transfer_revisions",
              recordId: revisionId,
              recordIdentifier: "transfer-" + transferId + "-revision-" + written.revisionNumber,
              changes: {
                status: { old: "pending", new: "approved" },
                delegatedPosApproval: { new: true },
                delivery: { new: "isolated-no-send" },
              },
            },
            auditTx
          );
        },
        tx
      );
      if (result.transition !== "approved") reject();
      return "pos-approved-no-send-" + companyId + "-" + revisionId;
    },
  };
}

async function revisionItems(db: PoolClient, companyId: number, revisionId: number, sourceLocation: number) {
  const items = (
    await db.query("select * from stock_transfer_revision_items where revision_id=$1 order by id for update", [
      revisionId,
    ])
  ).rows;
  if (!items.length || items.length > 250) reject();
  for (const item of items)
    if (
      (item.source_location_id ?? sourceLocation) !== sourceLocation ||
      !(
        await db.query(
          "select id from stock_items where id=$1 and company_id=$2 and deleted_at is null and active for share",
          [item.stock_item_id, companyId]
        )
      ).rowCount
    )
      reject();
  return items;
}
