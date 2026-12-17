import { sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import type { DbTransaction } from "../../../db";
import { postErpVoucherTx, type ErpVoucherLine } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { cents, signedPair } from "../payment-core/tradeRevisionMath";
import type { readHistoricalFreightContext } from "../historicalFreightAccount";
import type { TradeData, EditIdentity } from "../tradeSyncLoadTradeTx";
import type { prepareFreightReallocationTx } from "../historicalFreightReallocation";

type FreightContext = Awaited<ReturnType<typeof readHistoricalFreightContext>>;
type FreightLegs = Awaited<ReturnType<typeof prepareFreightReallocationTx>>["freightLegs"];
export type HistoricalPostingPlan = {
  freight: FreightContext;
  evidence: { version: 3; freightLegs: FreightLegs } | { version: 2 };
};
export type HistoricalPostingInput = {
  revisionId: number;
  postingDate: string;
  reason: string;
  actor: EditIdentity;
};
export type HistoricalVoucherPoster = (companyId: number, key: string, lines: ErpVoucherLine[]) => Promise<void>;

export function historicalPostingTargets(data: TradeData) {
  const p = data.policy;
  const purchase = p.sourcePurchaseAccountId,
    receivable = p.sourceReceivableAccountId,
    sales = p.sourceSalesAccountId,
    cost = p.sourceCostAccountId;
  const basis =
    data.historicalReceiptBasis?.mode === "historical-periodic"
      ? data.historicalReceiptBasis.accountId
      : p.destinationGitAccountId;
  if (!basis || !purchase || !receivable || !sales || !cost || !p.destinationSupplierId)
    throw new Error("Verified historical posting targets required");
  return { purchase, receivable, sales, cost, basis, destinationSupplierId: p.destinationSupplierId };
}

export function historicalVoucherPoster(
  tx: DbTransaction,
  data: TradeData,
  prepared: HistoricalPostingPlan,
  input: HistoricalPostingInput,
  vouchers: number[]
): HistoricalVoucherPoster {
  return async (companyId, key, lines) => {
    if (!lines.length) return;
    const v = await postErpVoucherTx(tx, {
      companyId,
      voucherType: "Journal",
      voucherDate: input.postingDate,
      currency: "USD",
      sourceModule: "INTERCOMPANY_CONTAINER",
      description: "Linked PO adjustment " + data.physical.containerNumber + " — " + key,
      source: { type: "ic-historical-cost-v" + prepared.evidence.version + "-" + key, id: input.revisionId },
      actor: { userId: input.actor.actorUserId, reason: input.reason },
      lines,
    });
    if (v.replayed) throw new Error("Historical revision posting already exists without its completed revision");
    vouchers.push(v.voucher.id);
  };
}

export async function postHistoricalFreightTx(
  tx: DbTransaction,
  data: TradeData,
  prepared: HistoricalPostingPlan,
  post: HistoricalVoucherPoster,
  amounts: { purchase: number; freightDelta: Decimal }
) {
  const { freight } = prepared,
    { purchase, freightDelta } = amounts,
    sourceId = data.trade.sourceCompanyId;
  if (prepared.evidence.version === 3) {
    for (const leg of prepared.evidence.freightLegs)
      await post(
        sourceId,
        "freight-" + leg.accountId,
        signedPair(
          { ledgerAccountId: purchase },
          { ledgerAccountId: leg.accountId },
          cents(leg.amount),
          "Reviewed Properties freight creditor adjustment"
        )
      );
  } else if (!freightDelta.isZero()) {
    if (!freight.successorAccountId || !freight.handoverEventId)
      throw new Error("Verified migrated freight creditor required");
    const verified = await tx.execute<{ ok: boolean }>(
      sql`SELECT public.properties_freight_handover_ok(${freight.handoverEventId},${data.trade.id},${freight.successorAccountId}) AS ok`
    );
    if (verified.rows[0]?.ok !== true) throw new Error("Freight creditor mapping changed");
    await post(
      sourceId,
      "freight",
      signedPair(
        { ledgerAccountId: purchase },
        { ledgerAccountId: freight.successorAccountId },
        freightDelta,
        "Migrated Properties freight creditor adjustment"
      )
    );
  }
}

export async function postHistoricalResaleTx(
  data: TradeData,
  post: HistoricalVoucherPoster,
  targets: ReturnType<typeof historicalPostingTargets>,
  total: Decimal
) {
  const { purchase, receivable, sales, cost, basis } = targets,
    sourceId = data.trade.sourceCompanyId,
    destId = data.trade.destinationCompanyId;
  if (!total.isZero()) {
    await post(
      sourceId,
      "resale",
      signedPair({ ledgerAccountId: receivable }, { ledgerAccountId: sales }, total, "At-cost linked resale adjustment")
    );
    await post(sourceId, "net-cost", [
      ...signedPair({ ledgerAccountId: cost }, { ledgerAccountId: purchase }, total, "Release revised cost"),
      ...signedPair({ ledgerAccountId: sales }, { ledgerAccountId: cost }, total, "Net internal profit at cost"),
    ]);
    await post(
      destId,
      "destination",
      signedPair(
        { ledgerAccountId: basis },
        { supplierId: targets.destinationSupplierId },
        total,
        "Mirrored destination purchase adjustment"
      )
    );
  }
}
