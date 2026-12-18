import { and, eq } from "drizzle-orm";
import { intercompanyRelationshipPolicies } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../../db";
import { auditDigest } from "./cutoverAuditCore";
import type { applySupplierTransferRehearsalTx, clearingPair, CutoverActor } from "./applySupplierTransferRehearsalTx";
import type { CutoverBaseline } from "./supplierTransferPlan";
import type { prepareHistoricalOtwPlan, HistoricalOtwRequest } from "./prepareHistoricalOtwPlan";
import { historicalOtwJournalPlan } from "./historicalOtwJournalPlan";
import type { HistoricalStockWriteCache } from "./applyHistoricalOtwStockMetadata";
import { assertStillUnreceived } from "./historicalOtwContainerGuards";
import { defined } from "@shared/defined";

export type OtwRow = ReturnType<typeof prepareHistoricalOtwPlan>["data"]["rows"][number];
export type OtwClearingPair = Awaited<ReturnType<typeof clearingPair>>;
type SupplierResult = Awaited<ReturnType<typeof applySupplierTransferRehearsalTx>>["results"][number];
type Policy = typeof intercompanyRelationshipPolicies.$inferSelect;
export type OtwOriginal = Awaited<ReturnType<typeof assertStillUnreceived>>;
export type OtwConversionContext = {
  tx: DbTransaction;
  baseline: CutoverBaseline;
  request: HistoricalOtwRequest;
  actor: CutoverActor;
  planDigest: string;
  properties: number;
  asOf: string;
  rehearsalOnly: boolean;
  clearingPairs: Map<number, OtwClearingPair>;
  supplierMap: Map<number, SupplierResult>;
  createdStock: HistoricalStockWriteCache;
};

export function assertCompleteOtwRow(row: OtwRow) {
  const { cost, originalSupplierId, policyId, confirmation } = row;
  if (
    !cost ||
    (!row.capitalization && !row.periodicEvidence) ||
    row.originalPoIds.length !== 1 ||
    !originalSupplierId ||
    !policyId ||
    !confirmation
  )
    throw new Error("Incomplete OTW plan");
  return { cost, originalSupplierId, policyId, confirmation };
}

export function otwRowPairs(ctx: OtwConversionContext, row: OtwRow, originalSupplierId: number) {
  const destination = row.destinationCompanyId;
  const clearing = ctx.clearingPairs.get(destination);
  if (!clearing) throw new Error("Destination clearing pair missing");
  const mapped = ctx.supplierMap.get(originalSupplierId);
  if (!mapped) throw new Error("Supplier history was not transferred in this transaction");
  return { destination, clearing, mapped };
}

export function originalOtwVouchers(row: OtwRow) {
  if (row.capitalization && row.periodicEvidence) throw new Error("Conflicting original accounting basis");
  const originalPurchaseVoucherId =
    row.capitalization?.purchaseVoucherId ??
    defined(row.periodicEvidence, "periodic purchase evidence").purchaseVoucherId;
  const originalGitVoucherId = row.capitalization?.gitVoucherId ?? null;
  return { originalPurchaseVoucherId, originalGitVoucherId };
}

export async function assertBaselineOtwPoTx(ctx: OtwConversionContext, row: OtwRow, destination: number) {
  const { tx, baseline } = ctx;
  const old = await assertStillUnreceived(tx, row.containerId, destination, row.originalPoIds[0]);
  const baselinePo = baseline.data.documents.pos.find((p) => p.id === old.po.id);
  const baselineLines = baseline.data.documents.lines.filter((l) => l.line.poId === old.po.id).map((l) => l.line);
  if (auditDigest(old.po) !== auditDigest(baselinePo) || auditDigest(old.originalLines) !== auditDigest(baselineLines))
    throw new Error("Original PO or lines changed since baseline");
  return old;
}

function policyMoved(policy: Policy, row: OtwRow, scope: { properties: number; destination: number }) {
  return (
    policy.version !== row.policyVersion ||
    !policy.tradeEnabled ||
    policy.sourceCompanyId !== scope.properties ||
    policy.destinationCompanyId !== scope.destination ||
    policy.baseCurrency !== "USD"
  );
}

function policyAccounts(policy: Policy) {
  const {
    destinationSupplierId,
    destinationGitAccountId,
    sourceReceivableAccountId,
    sourcePurchaseAccountId,
    sourceSalesAccountId,
    sourceCostAccountId,
  } = policy;
  if (
    !destinationSupplierId ||
    !destinationGitAccountId ||
    !sourceReceivableAccountId ||
    !sourcePurchaseAccountId ||
    !sourceSalesAccountId ||
    !sourceCostAccountId
  )
    return null;
  return {
    destinationSupplierId,
    destinationGitAccountId,
    sourceReceivableAccountId,
    sourcePurchaseAccountId,
    sourceSalesAccountId,
    sourceCostAccountId,
  };
}
export type OtwPolicyAccounts = NonNullable<ReturnType<typeof policyAccounts>>;

export async function lockOtwPolicyTx(
  tx: DbTransaction,
  policyId: number,
  row: OtwRow,
  scope: { properties: number; destination: number }
) {
  const [policy] = await tx
    .select()
    .from(intercompanyRelationshipPolicies)
    .where(eq(intercompanyRelationshipPolicies.id, policyId))
    .for("update");
  const accounts = policy && !policyMoved(policy, row, scope) ? policyAccounts(policy) : null;
  if (!policy || !accounts) throw new Error("Trading policy changed");
  return { policy, accounts };
}

export async function assertOtwPartnerSupplierTx(tx: DbTransaction, supplierId: number, destination: number) {
  const [partner] = await tx
    .select()
    .from(companyScopedSuppliers)
    .where(and(eq(companyScopedSuppliers.id, supplierId), eq(companyScopedSuppliers.companyId, destination)));
  if (!partner?.active || partner.deletedAt) throw new Error("Properties partner supplier unavailable");
}

export function otwJournals(cost: string, clearing: OtwClearingPair, accounts: OtwPolicyAccounts, row: OtwRow) {
  return historicalOtwJournalPlan({
    cost,
    erpClearingId: clearing.sourceId,
    propertiesClearingId: clearing.targetId,
    gitId: accounts.destinationGitAccountId,
    propertiesSupplierId: accounts.destinationSupplierId,
    purchaseId: accounts.sourcePurchaseAccountId,
    receivableId: accounts.sourceReceivableAccountId,
    salesId: accounts.sourceSalesAccountId,
    cogsId: accounts.sourceCostAccountId,
    ...(row.periodicEvidence ? { destinationPeriodicPurchaseId: row.periodicEvidence.purchaseAccountId } : {}),
  });
}
