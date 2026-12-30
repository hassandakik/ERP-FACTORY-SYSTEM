import { buildChargeEvidence } from "./trade-sync/chargeEvidence";
import { hasCommittedHistoricalLifecycleAuthority } from "./historical-receipt/committedHistoricalLifecycleAuthority";
import type Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import { containers, intercompanyImportBatchContainers, purchaseOrders } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { sumMoney } from "../../lib/money";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { cents, fullPoCost, signedPair } from "./payment-core/tradeRevisionMath";
import { isNettedIntercompanyTradeTx, rejectEdit, type TradeData } from "./tradeSyncLoadTradeTx";
import { defined } from "@shared/defined";

type CostDeltaTradeData = {
  trade: Pick<TradeData["trade"], "id" | "sourceCompanyId" | "destinationCompanyId">;
  policy: Pick<
    TradeData["policy"],
    | "destinationGitAccountId"
    | "destinationSupplierId"
    | "sourcePurchaseAccountId"
    | "sourceChargeAccrualAccountId"
    | "sourceCostAccountId"
    | "sourceReceivableAccountId"
    | "sourceSalesAccountId"
  >;
  source: TradeData["source"];
  destination: {
    po: Pick<
      TradeData["destination"]["po"],
      "id" | "itemsTotal" | "freight" | "surcharge" | "fumigation" | "documentCharges" | "discount" | "otherCharges"
    >;
  };
  imported: Pick<TradeData["imported"], "id" | "chargeEvidenceReference">;
  originKind: TradeData["originKind"];
  historicalReceiptBasis?: TradeData["historicalReceiptBasis"];
  physical: Pick<TradeData["physical"], "id" | "itemsTotal" | "chargesTotal">;
};

type CostDeltaInput = {
  revisionId: number;
  postingDate: string;
  reason: string;
  actorUserId: string;
  /** Invoice evidence recorded on the import row when a charge change confirms its charges. */
  chargeEvidenceReference?: string | null;
  historicalAdjustmentEvidence?: string;
  /** Explicit external carrier account; legacy shared invoices retain their existing payer. */
  freightCreditorAccountId?: number | null;
  poDeltas: {
    poId: number;
    goods: Decimal;
    charge: Decimal;
    supplierCorrection?: boolean;
    chargeField?: "freight" | "surcharge" | "fumigation" | "documentCharges" | "otherCharges";
  }[];
};
type PoDelta = CostDeltaInput["poDeltas"][number];

type SourcePo = CostDeltaTradeData["source"][number]["po"];

function sourcePoUpdate(po: SourcePo, change: PoDelta) {
  const update: Partial<typeof purchaseOrders.$inferInsert> = {};
  if (!change.goods.isZero()) {
    const goods = cents(po.itemsTotal ?? "0").plus(change.goods);
    if (goods.lt(0)) rejectEdit("Original supplier PO items cannot become negative");
    update.itemsTotal = goods.toFixed(2);
  }
  if (!change.supplierCorrection && !change.charge.isZero()) {
    const field = change.chargeField;
    if (!field) rejectEdit("Confirmed charge has no mapped charge type");
    const value = cents(po[field] ?? "0").plus(change.charge);
    if (value.lt(0)) rejectEdit("Confirmed source PO charge cannot become negative");
    update[field] = value.toFixed(2);
    update.chargesEdited = true;
  }
  return update;
}

export async function applyCostDeltasTx(tx: DbTransaction, data: CostDeltaTradeData, input: CostDeltaInput) {
  const p = data.policy,
    original = new Map(data.source.map((g) => [g.po.id, g.po]));
  const goodsDelta = sumMoney(input.poDeltas.map((x) => x.goods));
  const { historical, totalDelta, chargesDelta } = calculateTradeDelta(input, goodsDelta, data, tx);
  const destinationCostBasis = () => {
    const destinationBasisId =
      historical && data.historicalReceiptBasis?.mode === "historical-periodic"
        ? data.historicalReceiptBasis.accountId
        : p.destinationGitAccountId;
    if (!destinationBasisId) rejectEdit("Destination accounting basis unavailable");
    const before = fullPoCost(data.destination.po);
    const after = before.plus(totalDelta);
    if (!after.gt(0)) rejectEdit("Confirmed landed cost must stay positive");
    return { destinationBasisId, after };
  };
  const { destinationBasisId, after } = destinationCostBasis();
  const chargeEvidence = buildChargeEvidence(chargesDelta, data, input);
  const netted = await isNettedIntercompanyTradeTx(tx, data.trade.id);
  const collectVouchers = async () => {
    const vouchers: number[] = [];
    for (const change of input.poDeltas) {
      if (change.goods.isZero() && change.charge.isZero()) continue;
      const po = original.get(change.poId);
      if (!po) rejectEdit("Source PO does not belong to the linked container");
      const lines = supplierVoucherLines({ p, po, change, netted, input });
      const voucher = await postErpVoucherTx(tx, {
        companyId: data.trade.sourceCompanyId,
        voucherType: "Journal",
        voucherDate: input.postingDate,
        sourceModule: "INTERCOMPANY_CONTAINER",
        description: "Original PO adjustment: " + po.poNumber,
        source: { type: "ic-phase3-source-adjustment", id: input.revisionId, revision: po.id },
        actor: { userId: input.actorUserId, reason: input.reason },
        lines,
      });
      if (historical && voucher.replayed) rejectEdit("Historical adjustment already posted without revision evidence");
      vouchers.push(voucher.voucher.id);
      const update = sourcePoUpdate(po, change);
      if (!Object.keys(update).length) continue;
      if (historical) await assertTransactionCompanyScope(tx, data.trade.sourceCompanyId);
      await tx.update(purchaseOrders).set(update).where(eq(purchaseOrders.id, po.id));
    }
    return vouchers;
  };
  const prepareVoucherSet = async () => {
    const vouchers = await collectVouchers();
    if (!totalDelta.isZero()) {
      for (const step of [
        {
          companyId: data.trade.sourceCompanyId,
          key: "source-sale",
          lines: signedPair(
            { ledgerAccountId: defined(p.sourceReceivableAccountId, "policy sourceReceivableAccountId") },
            { ledgerAccountId: defined(p.sourceSalesAccountId, "policy sourceSalesAccountId") },
            totalDelta,
            "At-cost intercompany resale adjustment"
          ),
        },
        {
          companyId: data.trade.sourceCompanyId,
          key: "source-cost",
          lines: signedPair(
            { ledgerAccountId: defined(p.sourceCostAccountId, "policy sourceCostAccountId") },
            { ledgerAccountId: defined(p.sourcePurchaseAccountId, "policy sourcePurchaseAccountId") },
            totalDelta,
            "Cost of goods sold reclassification"
          ).concat(
            netted
              ? signedPair(
                  { ledgerAccountId: defined(p.sourceSalesAccountId, "policy sourceSalesAccountId") },
                  { ledgerAccountId: defined(p.sourceCostAccountId, "policy sourceCostAccountId") },
                  totalDelta,
                  "Eliminate internal sales and COGS at cost"
                )
              : []
          ),
        },
        {
          companyId: data.trade.destinationCompanyId,
          key: "destination-git",
          lines: signedPair(
            { ledgerAccountId: destinationBasisId },
            { supplierId: defined(p.destinationSupplierId, "policy destinationSupplierId") },
            totalDelta,
            "Destination GIT / Hassan Properties supplier payable"
          ),
        },
      ]) {
        const posted = await postErpVoucherTx(tx, {
          companyId: step.companyId,
          voucherType: "Journal",
          voucherDate: input.postingDate,
          sourceModule: "INTERCOMPANY_CONTAINER",
          description: "Atomic linked cost adjustment",
          source: { type: "ic-phase3-" + step.key, id: input.revisionId },
          actor: { userId: input.actorUserId, reason: input.reason },
          lines: step.lines,
        });
        if (historical && posted.replayed)
          rejectEdit("Historical linked adjustment already posted without revision evidence");
        vouchers.push(posted.voucher.id);
      }
    }
    return vouchers;
  };
  const vouchers = await prepareVoucherSet();
  if (!goodsDelta.isZero() || !chargesDelta.isZero()) {
    const update = buildCostUpdate(goodsDelta, data, chargesDelta, input);
    if (historical) await assertTransactionCompanyScope(tx, data.trade.destinationCompanyId);
    if (Object.keys(update).length)
      await tx.update(purchaseOrders).set(update).where(eq(purchaseOrders.id, data.destination.po.id));
    if (historical) await assertTransactionCompanyScope(tx, data.trade.sourceCompanyId);
    await updateDestinationContainer(tx, goodsDelta, data, chargesDelta, after);
    await tx
      .update(intercompanyImportBatchContainers)
      .set({
        confirmedLandedCost: after.toFixed(2),
        ...(!chargesDelta.isZero() ? { chargesConfirmed: true, chargeEvidenceReference: chargeEvidence } : {}),
      })
      .where(eq(intercompanyImportBatchContainers.id, data.imported.id));
  }
  return { amountAfter: after.toFixed(2), vouchers };
}

function calculateTradeDelta(input: CostDeltaInput, goodsDelta: Decimal, data: CostDeltaTradeData, tx: DbTransaction) {
  const chargesDelta = sumMoney(input.poDeltas.map((x) => x.charge));
  const totalDelta = goodsDelta.plus(chargesDelta);
  const historical = data.originKind === "historical-po";
  if (
    historical &&
    ((process.env.NODE_ENV !== "test" &&
      !hasCommittedHistoricalLifecycleAuthority(tx, data.trade.id, "goods-adjustment")) ||
      !input.historicalAdjustmentEvidence ||
      input.historicalAdjustmentEvidence.trim().length < 8 ||
      !data.historicalReceiptBasis ||
      !chargesDelta.isZero() ||
      data.source.length !== 1)
  )
    rejectEdit("Historical cost change requires documented goods adjustment rehearsal; freight remains unchanged");
  return { historical, totalDelta, chargesDelta };
}

function buildCostUpdate(goodsDelta: Decimal, data: CostDeltaTradeData, chargesDelta: Decimal, input: CostDeltaInput) {
  const update: Partial<typeof purchaseOrders.$inferInsert> = {};
  if (!goodsDelta.isZero())
    update.itemsTotal = cents(data.destination.po.itemsTotal ?? "0")
      .plus(goodsDelta)
      .toFixed(2);
  if (!chargesDelta.isZero() && !input.poDeltas.some((d) => d.supplierCorrection)) {
    const fields = [...new Set(input.poDeltas.filter((x) => !x.charge.isZero()).map((x) => x.chargeField))];
    if (fields.length !== 1 || !fields[0]) rejectEdit("A confirmed revision must use one charge type");
    const field = fields[0],
      value = cents(data.destination.po[field] ?? "0").plus(chargesDelta);
    if (value.lt(0)) rejectEdit("Destination confirmed charge cannot become negative");
    update[field] = value.toFixed(2);
    update.chargesEdited = true;
  }
  return update;
}

function updateDestinationContainer(
  tx: DbTransaction,
  goodsDelta: Decimal,
  data: CostDeltaTradeData,
  chargesDelta: Decimal,
  after: Decimal
) {
  return tx
    .update(containers)
    .set({
      ...(!goodsDelta.isZero()
        ? {
            itemsTotal: cents(data.physical.itemsTotal ?? "0")
              .plus(goodsDelta)
              .toFixed(2),
          }
        : {}),
      ...(!chargesDelta.isZero()
        ? {
            chargesTotal: cents(data.physical.chargesTotal ?? "0")
              .plus(chargesDelta)
              .toFixed(2),
          }
        : {}),
      grandTotal: after.toFixed(2),
    })
    .where(eq(containers.id, data.physical.id));
}

function supplierVoucherLines({
  p,
  po,
  change,
  netted,
  input,
}: {
  p: CostDeltaTradeData["policy"];
  po: SourcePo;
  change: PoDelta;
  netted: boolean;
  input: CostDeltaInput;
}) {
  return [
    ...signedPair(
      { ledgerAccountId: defined(p.sourcePurchaseAccountId, "policy sourcePurchaseAccountId") },
      { supplierId: po.supplierId },
      change.goods,
      "External supplier price adjustment, PO " + po.poNumber
    ),
    ...signedPair(
      { ledgerAccountId: defined(p.sourcePurchaseAccountId, "policy sourcePurchaseAccountId") },
      input.freightCreditorAccountId != null
        ? { ledgerAccountId: input.freightCreditorAccountId }
        : netted
          ? { supplierId: po.supplierId }
          : { ledgerAccountId: defined(p.sourceChargeAccrualAccountId, "policy sourceChargeAccrualAccountId") },
      change.charge,
      "Confirmed charge accrual adjustment, PO " + po.poNumber
    ),
  ];
}
