import { eq } from "drizzle-orm";
import {
  intercompanyAuditEvents,
  intercompanyImportBatches,
  intercompanyImportBatchContainers,
  intercompanyTrades,
  intercompanyTradeSourcePos,
  intercompanyTradeLineLinks,
} from "@shared/schema";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { auditDigest, exactAmount } from "./cutoverAuditCore";
import { loadTradeTx } from "../tradeSyncLoadTradeTx";
import { assertPhase5MirroredLines } from "../linkedLineGuard";
import { HISTORICAL_OTW_EVENT, historicalOtwKey } from "./historicalOtwProvenance";
import { sourceStockIds } from "./applyHistoricalOtwStockMetadata";
import {
  assertBaselineOtwPoTx,
  assertCompleteOtwRow,
  assertOtwPartnerSupplierTx,
  lockOtwPolicyTx,
  originalOtwVouchers,
  otwJournals,
  otwRowPairs,
  type OtwClearingPair,
  type OtwConversionContext,
  type OtwOriginal,
  type OtwPolicyAccounts,
  type OtwRow,
} from "./historicalOtwRowChecks";
import {
  copyOtwSourcePoTx,
  moveOtwContainerTx,
  otwManifest,
  postOtwVouchersTx,
  preserveOtwDestinationPoTx,
  type OtwVouchers,
} from "./historicalOtwRowWrites";

export type { OtwConversionContext };
type Manifest = ReturnType<typeof otwManifest>;

async function insertOtwAuditEventTx(
  ctx: OtwConversionContext,
  row: OtwRow,
  event: { policyId: number; tradeId: number; manifestDigest: string; manifest: Manifest; vouchers: OtwVouchers }
) {
  await ctx.tx.insert(intercompanyAuditEvents).values({
    eventKey: historicalOtwKey(row.containerId),
    eventType: HISTORICAL_OTW_EVENT,
    sourceCompanyId: ctx.properties,
    relationshipId: event.policyId,
    actorUserId: ctx.actor.userId,
    sourceReference: String(event.tradeId),
    payload: {
      manifestDigest: event.manifestDigest,
      manifest: event.manifest,
      tradeId: event.tradeId,
      technicalProfitNetting: true,
      sourcePurchaseVoucherId: event.vouchers.originalVoucher,
      sourceSaleVoucherId: event.vouchers.sale,
      sourceCostVoucherId: event.vouchers.costVoucher,
      destinationVoucherId: event.vouchers.destinationVoucher,
      originalReleaseVoucherId: event.vouchers.release,
      noNewExternalLiability: true,
      rehearsalOnly: ctx.rehearsalOnly,
    },
  });
}

async function recordOtwTradeTx(
  ctx: OtwConversionContext,
  row: OtwRow,
  old: OtwOriginal,
  record: {
    policyId: number;
    manifest: Manifest;
    vouchers: OtwVouchers;
    evidence: { cost: string; chargeEvidence: string };
  }
) {
  const { tx, properties, actor } = ctx;
  const { manifest, vouchers } = record;
  const destination = row.destinationCompanyId;
  const manifestDigest = auditDigest(manifest);
  const [batch] = await tx
    .insert(intercompanyImportBatches)
    .values({
      sourceCompanyId: properties,
      originKind: "historical-po",
      fileName: "historical-po-" + row.containerId + ".json",
      fileSha256: manifestDigest,
      requestFingerprint: ctx.planDigest,
      state: "confirmed",
      createdBy: actor.userId,
      confirmedAt: new Date(),
    })
    .returning();
  const [trade] = await tx
    .insert(intercompanyTrades)
    .values({
      relationshipId: record.policyId,
      physicalContainerId: row.containerId,
      sourceCompanyId: properties,
      destinationCompanyId: destination,
      originalSupplierPoId: manifest.sourcePoId,
      destinationPoId: manifest.destinationPoId,
      state: "pending",
    })
    .returning();
  await tx
    .insert(intercompanyTradeSourcePos)
    .values({ tradeId: trade.id, sourcePoId: manifest.sourcePoId, originalPoNumber: old.po.poNumber });
  await tx
    .insert(intercompanyTradeLineLinks)
    .values(manifest.lineLinks.map((link) => ({ ...link, tradeId: trade.id, originalExcelRow: null })));
  await tx.insert(intercompanyImportBatchContainers).values({
    batchId: batch.id,
    containerNumber: old.physical.containerNumber,
    destinationCompanyId: destination,
    physicalContainerId: row.containerId,
    tradeId: trade.id,
    confirmedLandedCost: record.evidence.cost,
    chargesConfirmed: true,
    chargeEvidenceReference: record.evidence.chargeEvidence,
  });
  await insertOtwAuditEventTx(ctx, row, {
    policyId: record.policyId,
    tradeId: trade.id,
    manifestDigest,
    manifest,
    vouchers,
  });
  await tx.update(intercompanyTrades).set({ state: "active" }).where(eq(intercompanyTrades.id, trade.id));
  return { tradeId: trade.id, manifestDigest };
}

async function assertCanonicalOtwTradeTx(ctx: OtwConversionContext, tradeId: number, row: OtwRow, old: OtwOriginal) {
  const data = await loadTradeTx(ctx.tx, tradeId, false);
  assertPhase5MirroredLines(
    data.source.flatMap((g) => g.lines),
    data.destination.lines,
    data.links
  );
  if (data.physical.id !== row.containerId || data.destination.po.id !== old.po.id)
    throw new Error("Canonical identity not preserved");
}

function otwExpectedDeltas(
  scope: { destination: number; properties: number },
  clearing: OtwClearingPair,
  accounts: OtwPolicyAccounts,
  cost: string
) {
  const { destination, properties } = scope;
  return [
    { companyId: destination, kind: "ledger" as const, id: clearing.sourceId, amount: cost },
    {
      companyId: destination,
      kind: "supplier" as const,
      id: accounts.destinationSupplierId,
      amount: exactAmount(cost).negated().toFixed(2),
    },
    {
      companyId: properties,
      kind: "ledger" as const,
      id: clearing.targetId,
      amount: exactAmount(cost).negated().toFixed(2),
    },
    { companyId: properties, kind: "ledger" as const, id: accounts.sourceReceivableAccountId, amount: cost },
  ];
}

/** Converts one ready OTW row inside the caller's cutover transaction. */
export async function convertHistoricalOtwRowTx(ctx: OtwConversionContext, row: OtwRow) {
  const { tx, properties } = ctx;
  const complete = assertCompleteOtwRow(row);
  const { destination, clearing, mapped } = otwRowPairs(ctx, row, complete.originalSupplierId);
  const cost = complete.cost.landed;
  const { originalPurchaseVoucherId, originalGitVoucherId } = originalOtwVouchers(row);
  const old = await assertBaselineOtwPoTx(ctx, row, destination);
  const { policy, accounts } = await lockOtwPolicyTx(tx, complete.policyId, row, { properties, destination });
  await assertOtwPartnerSupplierTx(tx, accounts.destinationSupplierId, destination);
  const sourceStock = await sourceStockIds(tx, row.stock, properties, ctx.createdStock);
  const journals = otwJournals(cost, clearing, accounts, row);
  const vouchers = await postOtwVouchersTx(ctx, row, old, journals);
  const targetSupplierId = mapped.targetSupplierId;
  await moveOtwContainerTx(tx, row, old, { properties, targetSupplierId });
  const { sourcePo, links } = await copyOtwSourcePoTx(tx, row, old, {
    properties,
    targetSupplierId,
    voucherId: vouchers.originalVoucher,
    sourceStock,
  });
  const destinationPo = await preserveOtwDestinationPoTx(tx, old, destination, {
    supplierId: accounts.destinationSupplierId,
    voucherId: vouchers.destinationVoucher,
  });
  await assertTransactionCompanyScope(tx, properties);
  const manifest = otwManifest({
    ctx,
    row,
    old,
    policy,
    vouchers,
    evidence: { cost, confirmation: complete.confirmation, historyDigest: mapped.historyDigest },
    pos: { sourcePo, destinationPoId: destinationPo.id, links },
  });
  const { tradeId, manifestDigest } = await recordOtwTradeTx(ctx, row, old, {
    policyId: policy.id,
    manifest,
    vouchers,
    evidence: { cost, chargeEvidence: complete.confirmation.evidence },
  });
  await assertCanonicalOtwTradeTx(ctx, tradeId, row, old);
  return {
    deltas: otwExpectedDeltas({ destination, properties }, clearing, accounts, cost),
    result: {
      containerId: row.containerId,
      tradeId,
      sourcePoId: sourcePo.id,
      destinationPoId: destinationPo.id,
      cost,
      originalPurchaseVoucherId,
      originalGitVoucherId,
      postedVoucherIds: vouchers.postedVoucherIds,
      manifestDigest,
    },
  };
}
