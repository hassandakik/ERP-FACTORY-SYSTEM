import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { LinkedReceiptCorrectionBlocked } from "./LinkedReceiptCorrectionBlocked";
import type { loadLinkedReceiptHoldStateTx } from "./holdLinkedReceiptTx";

type LockedReceipt = Awaited<ReturnType<typeof loadLinkedReceiptHoldStateTx>>;
type Request = {
  companyId: number;
  receiptId: number;
  expectedVersion: number;
  expectedPostingDate: string;
  postingDate: string;
  businessDay: string;
  actor: { userId: string; reason: string };
};
const deny = (reason: string): never => {
  throw new LinkedReceiptCorrectionBlocked("LINKED_RECEIPT_HOLD_STATE", reason);
};

/** Non-perpetual only. Change the operational offload day and the receipt's
 * own charge voucher dates together. The actual receipt and stock-movement
 * dates remain unchanged, including for as-of inventory and goods in transit. */
export async function redatePeriodicLinkedReceiptTx(tx: DbTransaction, x: Request, current: LockedReceipt) {
  validateReceiptVersion();
  const target = new Date(x.postingDate + "T00:00:00Z");
  if (
    !Number.isFinite(target.getTime()) ||
    target.toISOString().slice(0, 10) !== x.postingDate ||
    x.postingDate === x.expectedPostingDate ||
    x.postingDate > x.businessDay
  ) {
    deny("Select a different valid offload date that is not in the future.");
  }
  const eligible = await tx.execute<{ ok: boolean }>(sql`
    SELECT EXISTS(
      SELECT 1 FROM public.intercompany_destination_receipts r
      WHERE r.id=${x.receiptId} AND r.trade_id=${current.tradeId}
        AND r.destination_company_id=${x.companyId} AND r.receipt_voucher_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.gl_inventory_cutovers g WHERE g.company_id=${x.companyId})
    ) AS ok
  `);
  if (eligible.rows[0]?.ok !== true)
    deny("This receipt is not eligible for a date-only change under the current inventory accounting policy.");
  for (const day of [x.expectedPostingDate, x.postingDate].sort()) {
    await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${x.companyId},${day}::date)`);
  }
  const charges = (
    await tx.execute<{ id: number; valid: boolean }>(sql`
    SELECT v.id, (v.deleted_at IS NULL AND v.posted_by_engine AND v.reversal_of_voucher_id IS NULL
      AND v.voucher_type IN ('Journal','Payment')
      AND v.voucher_date=${x.expectedPostingDate}::date
      AND COALESCE(v.effective_date,v.voucher_date)=${x.expectedPostingDate}::date
      AND NOT EXISTS (SELECT 1 FROM public.vouchers rv WHERE rv.company_id=v.company_id AND rv.reversal_of_voucher_id=v.id)
      AND NOT EXISTS (SELECT 1 FROM public.accounting_posting_requests p WHERE p.company_id=v.company_id
        AND p.source_type='ic-linked-receipt-compensation' AND p.source_id LIKE v.id::text||':%')
    ) AS valid
    FROM public.vouchers v
    WHERE v.company_id=${x.companyId} AND (v.id=${current.localChargeVoucherId}
      OR EXISTS (SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c
        WHERE c.trade_id=${current.tradeId} AND c.destination_company_id=${x.companyId} AND c.voucher_id=v.id AND c.receipt_generation=${current.chargeGeneration}))
    ORDER BY v.id FOR UPDATE
  `)
  ).rows;
  const verified = await tx.execute<{ ok: boolean }>(sql`
    SELECT COUNT(v.id)=${charges.length} AND COALESCE(SUM(v.total_amount),0)=r.local_charge_total AS ok
    FROM public.intercompany_destination_receipts r
    LEFT JOIN public.vouchers v ON v.company_id=r.destination_company_id AND
      (v.id=r.local_charge_voucher_id OR EXISTS(SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c
        WHERE c.trade_id=r.trade_id AND c.destination_company_id=r.destination_company_id AND c.voucher_id=v.id AND c.receipt_generation=${current.chargeGeneration}))
    WHERE r.id=${x.receiptId} AND r.destination_company_id=${x.companyId}
    GROUP BY r.local_charge_total
  `);
  if (
    verified.rows[0]?.ok !== true ||
    charges.some((v) => !v.valid) ||
    (current.localChargeVoucherId !== null && !charges.some((v) => v.id === current.localChargeVoucherId))
  ) {
    deny("The linked charge vouchers no longer match this offload’s posted date or amount. Nothing was moved.");
  }
  const voucherIds = charges.map((v) => v.id);
  const version = current.version + 1;
  const transition = {
    action: "correct-date",
    mode: "hold",
    dateOnly: true,
    state: "active",
    version,
    receiptId: x.receiptId,
    tradeId: current.tradeId,
    destinationCompanyId: x.companyId,
    originalPostingDate: current.originalPostingDate,
    previousPostingDate: x.expectedPostingDate,
    postingDate: x.postingDate,
    voucherIds,
    reason: x.actor.reason,
  } as const;
  const audit = await tx.execute<{ id: number }>(sql`
    INSERT INTO public.intercompany_audit_events
      (event_key,relationship_id,source_company_id,actor_user_id,event_type,source_reference,payload)
    VALUES (${`ic-linked-receipt-lifecycle:${x.receiptId}:${version}`},${current.relationshipId},
      ${current.sourceCompanyId},${x.actor.userId},'intercompany-linked-receipt-lifecycle',
      ${String(current.containerId)},${JSON.stringify(transition)}::jsonb) RETURNING id
  `);
  if (audit.rows.length !== 1) throw new Error("Linked offload date was not audited");
  if (voucherIds.length) {
    await tx.execute(sql`SELECT set_config('app.linked_receipt_date_event_id',${String(audit.rows[0].id)},true)`);
    const updated = await tx.execute(sql`
      UPDATE public.vouchers SET voucher_date=${x.postingDate}::date,effective_date=${x.postingDate}::date
      WHERE company_id=${x.companyId} AND id IN (${sql.join(
        voucherIds.map((id) => sql`${id}`),
        sql`, `
      )})
      RETURNING id
    `);
    await tx.execute(sql`SELECT set_config('app.linked_receipt_date_event_id','',true)`);
    if (updated.rows.length !== voucherIds.length) throw new Error("Linked charge date update was incomplete");
  }
  return transition;

  function validateReceiptVersion() {
    if (
      current.basis !== "historical-periodic" ||
      current.state !== "active" ||
      (current.version !== 1 && !current.hold) ||
      current.version !== x.expectedVersion ||
      current.postingDate !== x.expectedPostingDate
    ) {
      deny("This linked offload changed or is not eligible for a date-only correction. Refresh before trying again.");
    }
  }
}
