import type { PoolClient } from "pg";
import type { DbTransaction } from "../../db";
import { cancelTransferTradeTx } from "../intercompany/cancel";
import { IntercompanyEditError } from "../intercompany/tradeSync";
import { postErpVoucherTx, withAuthorizedPostingCompany } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { DraftError } from "./draftCatalog";
import type { ReverseCommand, ReversalLink } from "./orderHistory.mjs";
import { totals } from "./charges";

export async function withdrawPurchase(
  db: PoolClient,
  tx: DbTransaction,
  c: ReverseCommand,
  resold: boolean,
  actorRole: string,
): Promise<ReversalLink[]> {
  const mid = c.route.properties,
    dest = c.route.destination;
  const amount = totals(c.goodsValue, c.charges).landed;
  const {
    rows: [p],
  } = await db.query<{ id: number; container: number; partner: number; voucher: number | null }>(
    `
 SELECT p.id,p.container_id AS container,p.supplier_id AS partner,p.voucher_id AS voucher FROM sales_transfer_links l
 JOIN purchase_orders p ON p.id=l.po_id JOIN containers b ON b.id=p.container_id
 WHERE l.order_id=$1 AND l.stage='properties' AND p.company_id=$2 AND b.company_id=$2
 AND p.status='Open' AND b.status='OTW' AND b.offload_date IS NULL AND b.deleted_at IS NULL
 AND p.items_total=$3 AND b.grand_total=$4 AND p.po_number=$5 AND b.container_number=$5
 AND p.supplier_id=b.supplier_id AND NOT EXISTS(SELECT FROM container_offloads WHERE container_id=b.id)
 AND NOT EXISTS(SELECT FROM purchase_orders x WHERE x.container_id=b.id AND x.id<>p.id
 AND NOT EXISTS(SELECT FROM sales_transfer_links y WHERE y.order_id=$1 AND y.po_id=x.id))
 FOR UPDATE OF p,b`,
    [c.orderId, mid, c.goodsValue, amount, c.route.number],
  );
  if (!p) throw new DraftError("Check the original PO. Reverse any offload before returning stock.");
  const links: ReversalLink[] = [];
  if (!resold) {
    if (
      p.voucher ||
      (await db.query("SELECT FROM intercompany_trades WHERE physical_container_id=$1", [p.container])).rowCount
    )
      throw new DraftError("An external posting already exists for this order.");
    await db.query("UPDATE purchase_orders SET status='Canceled' WHERE id=$1 AND company_id=$2", [p.id, mid]);
  } else {
    const {
      rows: [trade],
    } = await db.query<{ id: number; purchase: number }>(
      `SELECT t.id,k.source_purchase_account_id AS purchase
 FROM sales_transfer_links l JOIN intercompany_trades t ON t.id=l.trade_id
 JOIN intercompany_relationship_policies k ON k.id=t.relationship_id
 JOIN vouchers v ON v.id=$6 AND v.company_id=$2 AND v.deleted_at IS NULL AND NOT v.optional AND v.total_amount=$7
 WHERE l.order_id=$1 AND t.source_company_id=$2 AND t.destination_company_id=$3 AND t.original_supplier_po_id=$4
 AND t.physical_container_id=$5 AND t.state='active' AND t.version=1
 AND EXISTS(SELECT FROM voucher_entries e WHERE e.voucher_id=v.id AND e.supplier_id=$8 AND e.credit_amount=$9)
 AND EXISTS(SELECT FROM voucher_entries e WHERE e.voucher_id=v.id AND e.ledger_account_id=k.source_receivable_account_id AND e.debit_amount=$7)
 AND EXISTS(SELECT FROM sales_transfer_links x WHERE x.order_id=$1 AND x.voucher_id=v.id AND x.stage='properties')
 FOR SHARE OF k`,
      [
        c.orderId,
        mid,
        dest,
        p.id,
        p.container,
        p.voucher,
        amount,
        p.partner,
        totals(
          c.goodsValue,
          c.charges.filter((x) => x.stage === "source"),
        ).landed,
      ],
    );
    if (!trade)
      throw new DraftError("The linked trade was changed or canceled. Reconcile its history before returning stock.");
    await withAuthorizedPostingCompany(mid, () =>
      withAuthorizedPostingCompany(dest, async () => {
        try {
          const canceled = await cancelTransferTradeTx(
            tx,
            {
              tradeId: trade.id,
              expectedVersion: 1,
              postingDate: c.effectiveDate,
              requestKey: c.requestKey,
              reason: c.reason,
              cancellationEvidence: c.evidence,
              sharedChargeDecision: "none",
              confirmGoodsNotReceived: true,
              confirmNoRealCashReversal: true,
            },
            { actorRole, initiatingCompanyId: mid, actorUserId: c.actorId },
          );
          if (canceled.replayed) throw new DraftError("Unexpected prior cancellation.");
        } catch (e) {
          if (e instanceof IntercompanyEditError) throw new DraftError(e.message);
          throw e;
        }
        await assertTransactionCompanyScope(tx, mid);
        const {
          rows: [audit],
        } = await db.query(
          `SELECT payload FROM intercompany_audit_events WHERE source_company_id=$1 AND event_type='intercompany-unreceived-trade-canceled' AND source_reference=$2`,
          [mid, "trade:" + trade.id],
        );
        if (!audit?.payload?.technicalNettingCancellationVoucherId)
          throw new DraftError("Missing linked cancellation evidence.");
        const a = audit.payload;
        for (const voucher_id of [
          a.sourceSaleVoucherId,
          a.sourceCostVoucherId,
          a.technicalNettingCancellationVoucherId,
        ])
          links.push({ stage: "properties", voucher_id });
        links.push({ stage: "destination", voucher_id: a.destinationVoucherId });
        // Normal trade cancellation retains the original purchase. A complete return also clears that purchase.
        const narration = "Return " + c.route.number + " · " + c.reason;
        const correction = await postErpVoucherTx(tx, {
          companyId: mid,
          voucherType: "Journal",
          voucherDate: c.effectiveDate,
          description: narration,
          source: { type: "sales-transfer-purchase-return", id: c.orderId },
          actor: { userId: c.actorId, reason: c.reason },
          lines: [
            {
              supplierId: p.partner,
              debit: totals(
                c.goodsValue,
                c.charges.filter((x) => x.stage === "source"),
              ).landed,
              narration,
            },
            ...c.charges
              .filter((x) => x.stage === "properties")
              .map((x) => ({ ledgerAccountId: x.account_id, debit: x.amount, narration: x.narration })),
            { ledgerAccountId: trade.purchase, credit: amount, narration },
          ],
        });
        if (correction.replayed) throw new DraftError("Unexpected prior purchase return.");
        links.push({ stage: "properties", voucher_id: correction.voucher.id });
      }),
    );
  }
  await db.query("UPDATE containers SET deleted_at=now() WHERE id=$1 AND company_id=$2", [p.container, mid]);
  return links;
}
