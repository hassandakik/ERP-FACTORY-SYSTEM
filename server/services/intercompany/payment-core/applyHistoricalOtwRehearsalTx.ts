import { cutoverWriterIsRehearsal } from "../propertiesTestCutoverAuthority";

import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { auditDigest, exactAmount } from "./cutoverAuditCore";
import { clearingPair, applySupplierTransferRehearsalTx, type CutoverActor } from "./applySupplierTransferRehearsalTx";
import { prepareSupplierTransferPlan, type CutoverBaseline } from "./supplierTransferPlan";
import { prepareHistoricalOtwPlan, type HistoricalOtwRequest } from "./prepareHistoricalOtwPlan";
import { projectHistoricalGroupBridge, assertHistoricalPairBridge } from "./historicalGroupBridge";
import { previouslyTransferredSupplierIds } from "./supplierHistoryEvidence";
import { collectCutoverCompanyControls } from "./collectCutoverCompanyControls";
import { assertHistoricalOtwControls } from "./historicalOtwPostChecks";
import { assertOriginalVoucherEvidence } from "./assertOriginalVoucherEvidence";
import { captureProtectedContainerHistory, assertProtectedContainerHistory } from "./protectedContainerHistory";

import { defined } from "@shared/defined";
import { previouslyConvertedContainerIds } from "./historicalOtwContainerGuards";
import type { OtwClearingPair, OtwRow } from "./historicalOtwRowChecks";
import { convertHistoricalOtwRowTx, type OtwConversionContext } from "./historicalOtwRowConversion";

export { previouslyConvertedContainerIds };

type ResaleAccounts = Map<number, { receivable: number; payable: number }>;
type CompanyControls = Awaited<ReturnType<typeof collectCutoverCompanyControls>>;

function otwResaleAccounts(baseline: CutoverBaseline, rows: OtwRow[]): ResaleAccounts {
  const resaleAccounts: ResaleAccounts = new Map();
  for (const row of rows) {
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
  return resaleAccounts;
}

async function captureCutoverControlsTx(tx: DbTransaction, controlledCompanies: number[], asOf: string) {
  const controls = [];
  for (const companyId of controlledCompanies) {
    await assertTransactionCompanyScope(tx, companyId);
    controls.push(await collectCutoverCompanyControls(tx, companyId, asOf));
  }
  return controls;
}

function otwGroupBridge(input: {
  baseline: CutoverBaseline;
  after: CompanyControls[];
  projection: ReturnType<typeof projectHistoricalGroupBridge>;
  clearingPairs: Map<number, OtwClearingPair>;
  resaleAccounts: ResaleAccounts;
  properties: number;
}) {
  const { baseline, after, projection, clearingPairs, resaleAccounts, properties } = input;
  const balance = (companyId: number, kind: "ledger" | "supplier", id: number) => {
    const original = baseline.data.controls.find((c) => c.companyId === companyId),
      current = after.find((c) => c.companyId === companyId);
    if (!original || !current) throw new Error("Missing company bridge controls");
    return {
      before: original.ledger.find((l) => l.kind === kind && l.id === id)?.historicalBaseClosing ?? "0.00",
      after: current.ledger.find((l) => l.kind === kind && l.id === id)?.historicalBaseClosing ?? "0.00",
    };
  };
  return projection.pairs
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
}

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
  const clearingPairs = new Map<number, OtwClearingPair>();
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
  const resaleAccounts = otwResaleAccounts(baseline, plan.data.rows);
  const propertiesAccounts = [...clearingPairs.values()]
    .map((p) => p.targetId)
    .concat([...resaleAccounts.values()].map((p) => p.receivable));
  if (new Set(propertiesAccounts).size !== propertiesAccounts.length)
    throw new Error("Properties clearing and receivable accounts must be distinct per company pair");
  // Also compare the old parent even if only subsidiaries are selected.
  const before = await captureCutoverControlsTx(tx, controlledCompanies, asOf);
  const ctx: OtwConversionContext = {
    tx,
    baseline,
    request,
    actor,
    planDigest: plan.digest,
    properties,
    asOf,
    rehearsalOnly,
    clearingPairs,
    supplierMap,
    createdStock: { created: new Map(), groups: new Map(), aliases: new Map() },
  };
  const results: Awaited<ReturnType<typeof convertHistoricalOtwRowTx>>["result"][] = [];
  const expectedDeltas: Array<{ companyId: number; kind: "ledger" | "supplier"; id: number; amount: string }> = [];
  for (const row of plan.data.rows) {
    const converted = await convertHistoricalOtwRowTx(ctx, row);
    expectedDeltas.push(...converted.deltas);
    results.push(converted.result);
  }
  const after = await captureCutoverControlsTx(tx, controlledCompanies, asOf);
  assertHistoricalOtwControls(before, after, expectedDeltas);
  const groupBridge = otwGroupBridge({ baseline, after, projection, clearingPairs, resaleAccounts, properties });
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
