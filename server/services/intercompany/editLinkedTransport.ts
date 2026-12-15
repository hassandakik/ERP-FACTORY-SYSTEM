import { sql } from "drizzle-orm";
import { z } from "zod";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { db, type DbTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { toMoney } from "../../lib/money";
import { readVoucherAuditState } from "../../routes/helpers/voucherAuditTrail";
import { recordVoucherEditAuditTx } from "../accounting/voucherCorrectionHelpers";
import { expectedVoucherVersion, readVoucherEditVersion } from "../accounting/voucher/voucherEditVersion";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import type { ActiveCompanyPermissionContext } from "../security/activeCompanyPermissionContext";
import { exactDestinationReceiptPlan } from "./planLinkedTradeReceipt";
import { auditDigest } from "./cutoverAuditJson";
import { linkedReceiptStockEvidence } from "./linkedReceiptStockEvidence";
import { NormalVoucherMirrorError } from "./normalVoucherMatching";

const edit = z.object({
  voucherType: z.literal("Payment"),
  voucherDate: z.string(),
  effectiveDate: z.string().nullish(),
  optional: z.literal(false).optional(),
  currency: z.literal("USD").optional(),
  paymentAccountType: z.literal("ledger"),
  paymentAccountId: z.number().int().positive(),
  entries: z
    .array(
      z.object({
        accountType: z.literal("ledger"),
        accountId: z.number().int().positive(),
        amount: z
          .union([z.number(), z.string()])
          .transform(String)
          .pipe(z.string().regex(/^\d{1,13}(?:\.\d{1,2})?$/)),
      })
    )
    .length(1),
});
type Evidence = ReturnType<typeof linkedReceiptStockEvidence>;
type Receipt = {
  receiptId: number;
  tradeId: number;
  relationshipId: number;
  sourceCompanyId: number;
  locationId: number;
  position: number;
  previous: string;
  localChargeTotal: string;
  landedCost: string;
  goods: string;
  discount: string;
  lines: Parameters<typeof exactDestinationReceiptPlan>[0];
  stockEvidence: Evidence[];
  localCharges: { amount: string; kind: string; creditAccountId: number }[];
  canonicalContainerId: number;
  localChargeVoucherId: number;
};
function refuse(message: string): never {
  throw new NormalVoucherMirrorError("TRANSPORT_RECONCILIATION", message, 409);
}
async function loadReceipt(tx: DbTransaction, companyId: number, voucherId: number) {
  const rows = resultRows<Receipt>(
    await tx.execute(sql`
 SELECT r.id::float8 "receiptId",r.trade_id "tradeId",r.relationship_id "relationshipId",t.source_company_id "sourceCompanyId",
 r.location_id "locationId",c.position,c.amount::text previous,r.local_charge_total::text "localChargeTotal",
 r.landed_cost::text "landedCost",o.items_total::text goods,o.discount::text discount,
 t.physical_container_id "canonicalContainerId",r.local_charge_voucher_id "localChargeVoucherId",
 (SELECT jsonb_agg(jsonb_build_object('quantity',p.quantity::text,'lineTotal',p.line_total::text,
 'stockItemId',p.stock_item_id)) FROM po_line_items p WHERE p.po_id=o.id) lines,
 coalesce(last_edit.payload->'localCharges',a.payload->'localCharges') "localCharges",
 coalesce(last_edit.payload->'stockEvidence',replay.payload->'stockEvidence',a.payload->'stockEvidence') "stockEvidence"
 FROM intercompany_receipt_local_charge_vouchers c
 JOIN intercompany_receipt_local_charge_vouchers first_charge ON first_charge.trade_id=c.trade_id
   AND first_charge.receipt_generation=c.receipt_generation AND first_charge.position=0
 JOIN intercompany_destination_receipts r ON r.local_charge_voucher_id=first_charge.voucher_id AND r.trade_id=c.trade_id
 JOIN intercompany_trades t ON t.id=r.trade_id AND t.state='active'
 JOIN purchase_orders o ON o.id=t.destination_po_id AND o.company_id=r.destination_company_id
 JOIN intercompany_audit_events a ON a.event_key='ic-destination-stock-received:'||r.id
   AND a.source_company_id=t.source_company_id AND a.relationship_id=r.relationship_id
 LEFT JOIN intercompany_audit_events replay ON replay.event_key='ic-original-cost-replay:'||r.id
 LEFT JOIN LATERAL (SELECT e.payload FROM intercompany_audit_events e WHERE e.event_type='linked-transport-edit'
   AND e.source_reference=r.id::text AND e.relationship_id=r.relationship_id AND e.source_company_id=t.source_company_id
   ORDER BY e.id DESC LIMIT 1) last_edit ON true
 WHERE c.voucher_id=${voucherId} AND c.kind='transport' AND c.destination_company_id=${companyId}
   AND r.destination_company_id=${companyId} AND r.accounting_basis='historical-periodic'
   AND ic_linked_receipt_is_active(r.id)
 FOR UPDATE OF t,r,c`)
  );
  if (rows.length !== 1) refuse("Only an active periodic offload transport payment can be changed here.");
  return rows[0];
}
export function planTransportEdit(r: Receipt, companyId: number, amount: string, agent: number) {
  if (!Array.isArray(r.localCharges) || !Array.isArray(r.stockEvidence))
    refuse("Missing original receipt evidence.");
  const localCharges = r.localCharges.map((c) => ({ ...c }));
  const charge = localCharges[r.position];
  if (
    charge?.kind !== "transport" ||
    charge.creditAccountId !== agent ||
    !toMoney(charge.amount).eq(r.previous) ||
    !toMoney(amount).gt(0)
  )
    refuse("Keep the original transport agent and enter a positive fee.");
  charge.amount = amount;
  const localChargeTotal = toMoney(r.localChargeTotal).minus(r.previous).plus(amount).toFixed(2);
  const receivedLines = exactDestinationReceiptPlan(
    r.lines,
    r.goods,
    toMoney(r.landedCost).plus(localChargeTotal).toFixed(2),
    r.discount ?? "0"
  );
  const images = new Map(r.stockEvidence.map((e) => [e.stockItemId, e]));
  if (images.size !== receivedLines.length || images.size !== r.stockEvidence.length)
    refuse("Incomplete offload evidence.");
  const stockEvidence = receivedLines.map((row) => {
    const original = images.get(row.stockItemId);
    if (!original) refuse("Missing stock history for this offload.");
    const { digest, ...image } = original;
    if (
      auditDigest(image) !== digest ||
      image.companyId !== companyId ||
      image.receiptId !== r.receiptId ||
      image.locationId !== r.locationId ||
      image.receivedQuantity !== row.quantity ||
      toMoney(image.before.quantity).lt(0) ||
      !toMoney(image.settlement?.cogsVariance ?? 0).eq(0)
    )
      refuse("This receipt needs a separate shortage or stock history reconciliation.");
    const total = toMoney(image.before.totalValue).plus(row.value);
    const after = {
      ...image.after,
      totalValue: total.toFixed(2),
      costMemory: total.div(image.after.quantity).toFixed(7),
    };
    return linkedReceiptStockEvidence({
      ...image,
      receivedValue: row.value,
      settlement: image.settlement ? { grossValue: row.value, cogsVariance: "0.00" } : undefined,
      image: { before: image.before, after, existedBefore: image.existedBefore },
    });
  });
  return { localCharges, stockEvidence, receivedLines, localChargeTotal };
}
export async function editLinkedTransport(access: ActiveCompanyPermissionContext, voucherId: number, body: unknown) {
  const { companyId, userId } = access;
  if (!hasRolePermission(access.role, "system.admin"))
    throw new NormalVoucherMirrorError(
      "TRANSPORT_PERMISSION",
      "An administrator must edit posted transport costs.",
      403
    );
  const input = edit.parse(body);
  const amount = toMoney(input.entries[0].amount).toFixed(2);
  return db.transaction(
    async (tx) => {
      await assertTransactionCompanyScope(tx, companyId);
      const r = await loadReceipt(tx, companyId, voucherId);
      const before = await readVoucherAuditState(tx, voucherId);
      const v = before.voucher;
      if (
        !v ||
        v.companyId !== companyId ||
        v.voucherDate !== input.voucherDate ||
        v.effectiveDate !== (input.effectiveDate ?? null) ||
        (access.assignedLocationId != null && access.assignedLocationId !== r.locationId)
      )
        refuse("Keep the original location and dates when changing transport.");
      const version = expectedVoucherVersion(body);
      if (!version || version !== (await readVoucherEditVersion(tx, voucherId, companyId)))
        refuse("Reopen the latest payment before editing its transport fee.");
      const revision = planTransportEdit(r, companyId, amount, input.paymentAccountId);
      const payload = {
        ...revision,
        receiptId: r.receiptId,
        tradeId: r.tradeId,
        destinationCompanyId: companyId,
        canonicalContainerId: r.canonicalContainerId,
        localChargeVoucherId: r.localChargeVoucherId,
        voucherId,
        amount,
        previous: r.previous,
        agent: input.paymentAccountId,
        expense: input.entries[0].accountId,
      };
      await tx.execute(sql`INSERT INTO intercompany_audit_events
 (event_key,event_type,source_reference,actor_user_id,relationship_id,source_company_id,payload)
 VALUES ('ic-transport-edit:'||txid_current()::text,'linked-transport-edit',${String(r.receiptId)},${userId},
 ${r.relationshipId},${r.sourceCompanyId},${JSON.stringify(payload)}::jsonb)`);
      const result = await recordVoucherEditAuditTx(tx, {
        voucherId,
        before,
        actor: { companyId, userId, username: userId },
        reason: "Offload transport fee revaluation",
      });
      if (!result.voucher || !toMoney(result.voucher.totalAmount).eq(amount)) refuse("Transport update did not post.");
      return { ...result, transportRevalued: true };
    },
    { isolationLevel: "serializable" }
  );
}
