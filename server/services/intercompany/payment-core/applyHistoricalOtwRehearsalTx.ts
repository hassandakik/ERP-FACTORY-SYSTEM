import { sourceStockIds, type HistoricalStockWriteCache } from "./applyHistoricalOtwStockMetadata";
import { cutoverWriterIsRehearsal } from "../propertiesTestCutoverAuthority";
import { and, eq } from "drizzle-orm";
import {
  containers,
  intercompanyAuditEvents,
  intercompanyImportBatches,
  intercompanyImportBatchContainers,
  intercompanyTrades,
  intercompanyTradeSourcePos,
  intercompanyTradeLineLinks,
  intercompanyRelationshipPolicies,
  poLineItems,
  purchaseOrders,
} from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../../db";
import { postErpVoucherTx, type ErpVoucherLine } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { auditDigest, exactAmount } from "./cutoverAuditCore";
import { clearingPair, applySupplierTransferRehearsalTx, type CutoverActor } from "./applySupplierTransferRehearsalTx";
import { prepareSupplierTransferPlan, type CutoverBaseline } from "./supplierTransferPlan";
import { prepareHistoricalOtwPlan, type HistoricalOtwRequest } from "./prepareHistoricalOtwPlan";
import { projectHistoricalGroupBridge, assertHistoricalPairBridge } from "./historicalGroupBridge";
import { historicalOtwJournalPlan } from "./historicalOtwJournalPlan";
import { previouslyTransferredSupplierIds } from "./supplierHistoryEvidence";
import { loadTradeTx } from "../tradeSyncLoadTradeTx";
import { assertPhase5MirroredLines } from "../linkedLineGuard";
import { collectCutoverCompanyControls } from "./collectCutoverCompanyControls";
import { assertHistoricalOtwControls } from "./historicalOtwPostChecks";
import { historicalPolicySnapshot } from "./historicalLifecyclePolicy";
import { assertOriginalVoucherEvidence } from "./assertOriginalVoucherEvidence";
import { captureProtectedContainerHistory, assertProtectedContainerHistory } from "./protectedContainerHistory";

import { HISTORICAL_OTW_EVENT, historicalOtwKey } from "./historicalOtwProvenance";
import { defined } from "@shared/defined";
import { previouslyConvertedContainerIds, assertStillUnreceived } from "./historicalOtwContainerGuards";

export { previouslyConvertedContainerIds };

export async function applyHistoricalOtwRehearsalTx(
  tx: DbTransaction,
  baseline: CutoverBaseline,
  request: HistoricalOtwRequest,
  expectedPlanDigest: string,
  actor: CutoverActor
) {
  const rehearsalOnly = cutoverWriterIsRehearsal(tx, actor);
  const { erpCompanyId: erp, propertiesCompanyId: properties, asOf } = baseline.data;
  const prior = await previouslyTransferredSupplierIds(
    tx,
    baseline.data.documents.supplierMasters.filter((s) => s.companyId === erp).map((s) => s.id)
  );
  const previousContainers = await previouslyConvertedContainerIds(tx, request.containerIds);
  const plan = prepareHistoricalOtwPlan(baseline, request, prior, previousContainers);
  if (
    plan.digest !== expectedPlanDigest ||
    plan.data.groupHeldReasons.length ||
    plan.data.readyContainerIds.length !== request.containerIds.length
  )
    throw new Error("Historical OTW plan is stale or contains held containers");
  const supplierPlan = prepareSupplierTransferPlan(baseline, request, prior);
  if (supplierPlan.digest !== plan.data.supplierPlanDigest) throw new Error("Supplier plan changed");
  const supplierIds = plan.data.supplierIdsToTransfer;
  const destinations = [...new Set(plan.data.rows.map((row) => row.destinationCompanyId))].sort((a, b) => a - b);
  const controlledCompanies = [...new Set([erp, properties, ...destinations])].sort((a, b) => a - b);
  // Include excluded supplier partners and foreign historical posting owners.
  const protectedCompanies = [
    ...new Set([
      ...controlledCompanies,
      ...baseline.data.documents.physical.map((c) => c.companyId),
      ...baseline.data.documents.pos.map((p) => p.companyId),
      ...baseline.data.topology.filter((c) => c.parentCompanyId === erp).map((c) => c.id),
    ]),
  ].sort((a, b) => a - b);
  const protectedBefore = await captureProtectedContainerHistory(tx, protectedCompanies, request.containerIds);
  await assertOriginalVoucherEvidence(tx, baseline, controlledCompanies);
  await assertTransactionCompanyScope(tx, erp);
  // Use the SAME original baseline and transaction for supplier balances and
  // PO conversion. A failure anywhere rolls back BOTH, never half a cutover.
  const supplierResults = await applySupplierTransferRehearsalTx(
    tx,
    baseline,
    request,
    supplierPlan.digest,
    supplierIds,
    actor
  );
  const supplierMap = new Map(supplierResults.results.map((row) => [row.sourceSupplierId, row]));
  const clearingPairs = new Map<number, Awaited<ReturnType<typeof clearingPair>>>();
  const pairCompanies = [
    ...new Set([
      ...destinations,
      ...(supplierResults.results.some((r) => !exactAmount(r.signedBalance).isZero()) ? [erp] : []),
    ]),
  ];
  for (const destination of pairCompanies)
    clearingPairs.set(destination, await clearingPair(tx, destination, properties));
  const projection = projectHistoricalGroupBridge(
    erp,
    supplierResults.signedTransferTotal,
    plan.data.rows.map((r) => ({
      containerId: r.containerId,
      destinationCompanyId: r.destinationCompanyId,
      landed: defined(r.cost, "OTW row cost").landed,
    }))
  );
  if (auditDigest(projection) !== auditDigest(plan.data.groupBridgeProjection))
    throw new Error("Group clearing projection changed");
  const resaleAccounts = new Map<number, { receivable: number; payable: number }>();
  for (const row of plan.data.rows) {
    const p = baseline.data.documents.policies.find((p) => p.id === row.policyId);
    if (!p?.sourceReceivableAccountId || !p.destinationSupplierId)
      throw new Error("Resale account evidence unavailable");
    const prior = resaleAccounts.get(row.destinationCompanyId);
    if (prior && (prior.receivable !== p.sourceReceivableAccountId || prior.payable !== p.destinationSupplierId))
      throw new Error("Conflicting resale pair accounts");
    resaleAccounts.set(row.destinationCompanyId, {
      receivable: p.sourceReceivableAccountId,
      payable: p.destinationSupplierId,
    });
  }
  const propertiesAccounts = [...clearingPairs.values()]
    .map((p) => p.targetId)
    .concat([...resaleAccounts.values()].map((p) => p.receivable));
  if (new Set(propertiesAccounts).size !== propertiesAccounts.length)
    throw new Error("Properties clearing and receivable accounts must be distinct per company pair");
  // Also compare the old parent even if only subsidiaries are selected.
  const captureControls = async () => {
    const controls = [];
    for (const companyId of controlledCompanies) {
      await assertTransactionCompanyScope(tx, companyId);
      controls.push(await collectCutoverCompanyControls(tx, companyId, asOf));
    }
    return controls;
  };
  const before = await captureControls();
  const createdStock: HistoricalStockWriteCache = { created: new Map(), groups: new Map(), aliases: new Map() };
  const results: Array<{
    containerId: number;
    tradeId: number;
    sourcePoId: number;
    destinationPoId: number;
    cost: string;
    originalPurchaseVoucherId: number;
    originalGitVoucherId: number | null;
    postedVoucherIds: number[];
    manifestDigest: string;
  }> = [];
  const expectedDeltas: Array<{ companyId: number; kind: "ledger" | "supplier"; id: number; amount: string }> = [];
  for (const row of plan.data.rows) {
    if (
      !row.cost ||
      (!row.capitalization && !row.periodicEvidence) ||
      row.originalPoIds.length !== 1 ||
      !row.originalSupplierId ||
      !row.policyId ||
      !row.confirmation
    )
      throw new Error("Incomplete OTW plan");
    const destination = row.destinationCompanyId;
    const clearing = clearingPairs.get(destination);
    if (!clearing) throw new Error("Destination clearing pair missing");
    const mapped = supplierMap.get(row.originalSupplierId);
    if (!mapped) throw new Error("Supplier history was not transferred in this transaction");
    const cost = row.cost.landed;
    if (row.capitalization && row.periodicEvidence) throw new Error("Conflicting original accounting basis");
    const originalPurchaseVoucherId =
      row.capitalization?.purchaseVoucherId ??
      defined(row.periodicEvidence, "periodic purchase evidence").purchaseVoucherId;
    const originalGitVoucherId = row.capitalization?.gitVoucherId ?? null;
    const old = await assertStillUnreceived(tx, row.containerId, destination, row.originalPoIds[0]);
    const baselinePo = baseline.data.documents.pos.find((p) => p.id === old.po.id);
    const baselineLines = baseline.data.documents.lines.filter((l) => l.line.poId === old.po.id).map((l) => l.line);
    if (
      auditDigest(old.po) !== auditDigest(baselinePo) ||
      auditDigest(old.originalLines) !== auditDigest(baselineLines)
    )
      throw new Error("Original PO or lines changed since baseline");
    const [policy] = await tx
      .select()
      .from(intercompanyRelationshipPolicies)
      .where(eq(intercompanyRelationshipPolicies.id, row.policyId))
      .for("update");
    if (
      !policy ||
      policy.version !== row.policyVersion ||
      !policy.tradeEnabled ||
      policy.sourceCompanyId !== properties ||
      policy.destinationCompanyId !== destination ||
      policy.baseCurrency !== "USD" ||
      !policy.destinationSupplierId ||
      !policy.destinationGitAccountId ||
      !policy.sourceReceivableAccountId ||
      !policy.sourcePurchaseAccountId ||
      !policy.sourceSalesAccountId ||
      !policy.sourceCostAccountId
    )
      throw new Error("Trading policy changed");
    const [partner] = await tx
      .select()
      .from(companyScopedSuppliers)
      .where(
        and(
          eq(companyScopedSuppliers.id, policy.destinationSupplierId),
          eq(companyScopedSuppliers.companyId, destination)
        )
      );
    if (!partner?.active || partner.deletedAt) throw new Error("Properties partner supplier unavailable");
    const sourceStock = await sourceStockIds(tx, row.stock, properties, createdStock);
    const journals = historicalOtwJournalPlan({
      cost,
      erpClearingId: clearing.sourceId,
      propertiesClearingId: clearing.targetId,
      gitId: policy.destinationGitAccountId,
      propertiesSupplierId: policy.destinationSupplierId,
      purchaseId: policy.sourcePurchaseAccountId,
      receivableId: policy.sourceReceivableAccountId,
      salesId: policy.sourceSalesAccountId,
      cogsId: policy.sourceCostAccountId,
      ...(row.periodicEvidence ? { destinationPeriodicPurchaseId: row.periodicEvidence.purchaseAccountId } : {}),
    });
    const post = async (companyId: number, type: string, key: string, lines: ErpVoucherLine[]) => {
      const result = await postErpVoucherTx(tx, {
        companyId,
        voucherType: type,
        voucherDate: asOf,
        currency: "USD",
        description: "Historical at-cost OTW " + old.physical.containerNumber + " — " + key,
        source: { type: "properties-historical-otw-" + key, id: row.containerId },
        actor: { userId: actor.userId, username: actor.username, reason: request.reason },
        lines,
      });
      if (result.replayed) throw new Error("Historical OTW posting identity already exists");
      return result.voucher.id;
    };
    const release = await post(
      destination,
      "Journal",
      row.periodicEvidence ? "release-old-purchases" : "release-old-git",
      journals.erpRelease
    );
    const destinationVoucher = await post(destination, "Purchase", "destination", journals.destinationPurchase);
    const originalVoucher = await post(properties, "Purchase", "source-po", journals.sourcePurchase);
    const sale = await post(properties, "Sales", "sale", journals.sourceSale);
    const costVoucher = await post(properties, "Journal", "cost", journals.sourceCost);
    const postedVoucherIds = [release, destinationVoucher, originalVoucher, sale, costVoucher];
    // The same canonical container ID is moved, not duplicated. The supplier
    // tracking-default trigger may replace three display fields: restore the
    // original values and verify the full remaining record byte-for-byte.
    await assertTransactionCompanyScope(tx, properties);
    await tx
      .update(containers)
      .set({ companyId: properties, supplierId: mapped.targetSupplierId })
      .where(eq(containers.id, row.containerId));
    await tx
      .update(containers)
      .set({ shopName: old.physical.shopName, agent: old.physical.agent, dutyFee: old.physical.dutyFee })
      .where(eq(containers.id, row.containerId));
    const [moved] = await tx.select().from(containers).where(eq(containers.id, row.containerId));
    const unchangedPhysical = (p: typeof old.physical) => {
      const { companyId: _company, supplierId: _supplier, ...rest } = p;
      return rest;
    };
    if (
      !moved ||
      moved.companyId !== properties ||
      moved.supplierId !== mapped.targetSupplierId ||
      auditDigest(unchangedPhysical(old.physical)) !== auditDigest(unchangedPhysical(moved))
    )
      throw new Error("Container tracking or original operational evidence changed");
    const { id: _poId, createdAt: _created, ...fields } = old.po;
    // Historical freight was credited in its original owner's voucher. Keep
    // that immutable evidence in the manifest; the linked resale has no new
    // separate freight payment and must not carry another tenant's account ID.
    const resaleFreight = { freightPaidBy: "supplier", freightOwnAccountId: null, freightParentAccountId: null };
    const [sourcePo] = await tx
      .insert(purchaseOrders)
      .values({
        ...fields,
        ...resaleFreight,
        poNumber: defined(row.sourcePoNumber, "source PO number"),
        companyId: properties,
        supplierId: mapped.targetSupplierId,
        voucherId: originalVoucher,
      })
      .returning();
    const links: Array<{ sourceLineId: number; destinationLineId: number; originalPoLineId: number }> = [];
    for (const line of old.originalLines) {
      const { id, createdAt: _createdLine, ...lineFields } = line;
      const stockItemId = sourceStock.get(id);
      if (!stockItemId) throw new Error("Original stock line is unmapped");
      const [inserted] = await tx
        .insert(poLineItems)
        .values({ ...lineFields, poId: sourcePo.id, stockItemId })
        .returning({ id: poLineItems.id });
      links.push({ sourceLineId: inserted.id, destinationLineId: id, originalPoLineId: id });
    }
    await assertTransactionCompanyScope(tx, destination);
    const [destinationPo] = await tx
      .update(purchaseOrders)
      .set({ ...resaleFreight, supplierId: policy.destinationSupplierId, voucherId: destinationVoucher })
      .where(and(eq(purchaseOrders.id, old.po.id), eq(purchaseOrders.companyId, destination)))
      .returning();
    if (!destinationPo) throw new Error("Original ERP destination PO could not be preserved");
    await assertTransactionCompanyScope(tx, properties);
    const manifest = {
      version: "historical-po-source-manifest-v2",
      accountingPolicy: historicalPolicySnapshot(policy),
      destinationPurchaseVoucherId: destinationVoucher,
      sourcePurchaseVoucherId: originalVoucher,
      sourceSaleVoucherId: sale,
      sourceCostVoucherId: costVoucher,
      originalReleaseVoucherId: release,
      baselineDigest: baseline.digest,
      planDigest: plan.digest,
      container: old.physical,
      originalPo: old.po,
      originalLines: old.originalLines,
      capitalization: row.capitalization,
      periodicEvidence: row.periodicEvidence,
      stockMapping: row.stock,
      confirmedLandedCost: cost,
      chargeEvidence: row.confirmation.evidence,
      parentProof: row.confirmation.parentProof ?? null,
      supplierHistoryDigest: mapped.historyDigest,
      sourcePoId: sourcePo.id,
      sourcePoNumber: sourcePo.poNumber,
      destinationPoId: destinationPo.id,
      lineLinks: links,
      postedVoucherIds,
    };
    const manifestDigest = auditDigest(manifest);
    const [batch] = await tx
      .insert(intercompanyImportBatches)
      .values({
        sourceCompanyId: properties,
        originKind: "historical-po",
        fileName: "historical-po-" + row.containerId + ".json",
        fileSha256: manifestDigest,
        requestFingerprint: plan.digest,
        state: "confirmed",
        createdBy: actor.userId,
        confirmedAt: new Date(),
      })
      .returning();
    const [trade] = await tx
      .insert(intercompanyTrades)
      .values({
        relationshipId: policy.id,
        physicalContainerId: row.containerId,
        sourceCompanyId: properties,
        destinationCompanyId: destination,
        originalSupplierPoId: sourcePo.id,
        destinationPoId: destinationPo.id,
        state: "pending",
      })
      .returning();
    await tx
      .insert(intercompanyTradeSourcePos)
      .values({ tradeId: trade.id, sourcePoId: sourcePo.id, originalPoNumber: old.po.poNumber });
    await tx
      .insert(intercompanyTradeLineLinks)
      .values(links.map((link) => ({ ...link, tradeId: trade.id, originalExcelRow: null })));
    await tx.insert(intercompanyImportBatchContainers).values({
      batchId: batch.id,
      containerNumber: old.physical.containerNumber,
      destinationCompanyId: destination,
      physicalContainerId: row.containerId,
      tradeId: trade.id,
      confirmedLandedCost: cost,
      chargesConfirmed: true,
      chargeEvidenceReference: row.confirmation.evidence,
    });
    await tx.insert(intercompanyAuditEvents).values({
      eventKey: historicalOtwKey(row.containerId),
      eventType: HISTORICAL_OTW_EVENT,
      sourceCompanyId: properties,
      relationshipId: policy.id,
      actorUserId: actor.userId,
      sourceReference: String(trade.id),
      payload: {
        manifestDigest,
        manifest,
        tradeId: trade.id,
        technicalProfitNetting: true,
        sourcePurchaseVoucherId: originalVoucher,
        sourceSaleVoucherId: sale,
        sourceCostVoucherId: costVoucher,
        destinationVoucherId: destinationVoucher,
        originalReleaseVoucherId: release,
        noNewExternalLiability: true,
        rehearsalOnly,
      },
    });
    await tx.update(intercompanyTrades).set({ state: "active" }).where(eq(intercompanyTrades.id, trade.id));
    const data = await loadTradeTx(tx, trade.id, false);
    assertPhase5MirroredLines(
      data.source.flatMap((g) => g.lines),
      data.destination.lines,
      data.links
    );
    if (data.physical.id !== row.containerId || data.destination.po.id !== old.po.id)
      throw new Error("Canonical identity not preserved");
    expectedDeltas.push(
      { companyId: destination, kind: "ledger", id: clearing.sourceId, amount: cost },
      {
        companyId: destination,
        kind: "supplier",
        id: policy.destinationSupplierId,
        amount: exactAmount(cost).negated().toFixed(2),
      },
      { companyId: properties, kind: "ledger", id: clearing.targetId, amount: exactAmount(cost).negated().toFixed(2) },
      { companyId: properties, kind: "ledger", id: policy.sourceReceivableAccountId, amount: cost }
    );
    results.push({
      containerId: row.containerId,
      tradeId: trade.id,
      sourcePoId: sourcePo.id,
      destinationPoId: destinationPo.id,
      cost,
      originalPurchaseVoucherId,
      originalGitVoucherId,
      postedVoucherIds,
      manifestDigest,
    });
  }
  const after = await captureControls();
  assertHistoricalOtwControls(before, after, expectedDeltas);
  const balance = (companyId: number, kind: "ledger" | "supplier", id: number) => {
    const original = baseline.data.controls.find((c) => c.companyId === companyId),
      current = after.find((c) => c.companyId === companyId);
    if (!original || !current) throw new Error("Missing company bridge controls");
    return {
      before: original.ledger.find((l) => l.kind === kind && l.id === id)?.historicalBaseClosing ?? "0.00",
      after: current.ledger.find((l) => l.kind === kind && l.id === id)?.historicalBaseClosing ?? "0.00",
    };
  };
  const groupBridge = projection.pairs
    .filter((p) => clearingPairs.has(p.companyId))
    .map((p) => {
      const ids = defined(clearingPairs.get(p.companyId), "clearing pair"),
        resale = resaleAccounts.get(p.companyId);
      return {
        ...assertHistoricalPairBridge(
          p,
          balance(p.companyId, "ledger", ids.sourceId),
          balance(properties, "ledger", ids.targetId),
          resale
            ? {
                receivable: balance(properties, "ledger", resale.receivable),
                payable: balance(p.companyId, "supplier", resale.payable),
              }
            : undefined
        ),
        erpClearingAccountId: ids.sourceId,
        propertiesClearingAccountId: ids.targetId,
        propertiesReceivableAccountId: resale?.receivable ?? null,
        destinationSupplierId: resale?.payable ?? null,
      };
    });
  await assertOriginalVoucherEvidence(tx, baseline, controlledCompanies);
  const protectedAfter = await captureProtectedContainerHistory(tx, protectedCompanies, request.containerIds);
  const protectedHistory = assertProtectedContainerHistory(protectedBefore, protectedAfter);
  await assertTransactionCompanyScope(tx, properties);
  return {
    groupBridge,
    planDigest: plan.digest,
    results,
    supplierResults,
    protectedHistory,
    landedTotal: plan.data.landedTotal,
    markup: "0.00",
    noInventoryOrCashMovement: true,
    noOpeningBalanceEdit: true,
    legacyLifecycleHeld: true,
    rehearsalOnly,
  };
}
