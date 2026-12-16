import type { CutoverBaseline, prepareSupplierTransferPlan } from "./supplierTransferPlan";
import { type HistoricalStockAssignment, type HistoricalStockOverride } from "./historicalOtwStockMapping";
import { verifyOriginalOtwCapitalization } from "./historicalOtwCapitalization";
import {
  verifyLegacyPeriodicPurchase,
  verifyLegacySubsidiaryPurchase,
  type HistoricalParentProof,
} from "./historicalPeriodicPurchaseEvidence";
import { exactHistoricalPoCost } from "./historicalOtwPoCostEvidence";

type Data = CutoverBaseline["data"];
type Docs = Data["documents"];
type Container = Docs["physical"][number];
type OriginalPo = Docs["pos"][number];
type Policy = Docs["policies"][number];
type Topology = Data["topology"][number];
type SupplierRow = ReturnType<typeof prepareSupplierTransferPlan>["data"]["rows"][number];
export type HistoricalOtwConfirmation = {
  containerId: number;
  cost: string;
  evidence: string;
  parentProof?: HistoricalParentProof;
};

export type HistoricalOtwReviewContext = {
  data: Data;
  d: Docs;
  erp: number;
  properties: number;
  postingDate: string;
  matchedParentReview: string | undefined;
  priorContainerIds: readonly number[];
  confirmations: Map<number, HistoricalOtwConfirmation>;
  stockOverrides: Map<number, HistoricalStockOverride>;
  preserveDistinctCodes: boolean;
  sourceNumbers: Map<number, string>;
  phase2Parents: Map<number, Data["phase2Review"]["parentReview"][number]>;
  supplierRows: Map<number, SupplierRow>;
};

type Destination = {
  destination: number;
  destinationTopology: Topology | undefined;
  child: boolean;
  authorizedDestination: boolean;
};
type ContainerScope = Destination & { containerId: number; c: Container | undefined; policy: Policy | null };
type PoScope = ContainerScope & { po: OriginalPo };
type CostState = {
  confirmation: HistoricalOtwConfirmation | undefined;
  parentProofProposal: HistoricalParentProof | null;
  cost: ReturnType<typeof exactHistoricalPoCost> | null;
  capitalization: ReturnType<typeof verifyOriginalOtwCapitalization> | null;
  periodicEvidence:
    ReturnType<typeof verifyLegacyPeriodicPurchase> | ReturnType<typeof verifyLegacySubsidiaryPurchase> | null;
  stock: HistoricalStockAssignment[];
};

export function historicalLedger(d: Docs, id: number | null | undefined, companyId: number, kind: RegExp) {
  return id
    ? d.ledgerMasters.find(
        (a) => a.id === id && a.companyId === companyId && a.active && !a.deletedAt && kind.test(a.accountType)
      )
    : undefined;
}

function otwDestination(ctx: HistoricalOtwReviewContext, c: Container | undefined): Destination {
  const { erp } = ctx;
  const destination = c?.companyId ?? erp;
  const destinationTopology = ctx.data.topology.find((t) => t.id === destination);
  const child = destination !== erp;
  const authorizedDestination =
    !!destinationTopology &&
    destinationTopology.active &&
    destinationTopology.companyType === "erp" &&
    destinationTopology.baseCurrency === "USD" &&
    (!child || destinationTopology.parentCompanyId === erp);
  return { destination, destinationTopology, child, authorizedDestination };
}

function containerTradePolicy(ctx: HistoricalOtwReviewContext, destination: number) {
  const pair = ctx.d.policies.filter(
    (p) =>
      p.sourceCompanyId === ctx.properties &&
      p.destinationCompanyId === destination &&
      p.relationshipType === "container_trade" &&
      p.tradeEnabled &&
      p.baseCurrency === "USD"
  );
  return pair.length === 1 ? pair[0] : null;
}

function containerOwnershipReasons(ctx: HistoricalOtwReviewContext, scope: ContainerScope, reasons: string[]) {
  const { d } = ctx;
  const { c, containerId, destination } = scope;
  if (!c || !scope.authorizedDestination || c.deleted || c.status !== "OTW" || c.offloadDate)
    reasons.push("not-owned-unreceived-otw");
  if (
    d.receipts.some((r) => r.containerId === containerId) ||
    d.sales.some((r) => r.containerId === containerId) ||
    d.voucherRows.some(
      (v) =>
        v.companyId === destination &&
        (v.voucherNumber === "STOCK-IN-" + containerId || v.voucherNumber.startsWith("STOCK-IN-" + containerId + "-"))
    )
  )
    reasons.push("historical-receipt-or-sale-evidence");
}

function containerLinkReasons(ctx: HistoricalOtwReviewContext, containerId: number, reasons: string[]) {
  const { d } = ctx;
  if (d.trades.some((t) => t.physicalContainerId === containerId) || ctx.priorContainerIds.includes(containerId))
    reasons.push("already-linked-or-converted");
  if (d.attachedDocuments.some((doc) => doc.containerId === containerId))
    reasons.push("attached-documents-require-ownership-mapping");
  if (
    d.freight.some((f) => f.containerId === containerId) ||
    d.freightPayments.some((f) => f.containerId === containerId)
  )
    reasons.push("separate-freight-requires-reconciliation");
}

function tradingMappingUnavailable(ctx: HistoricalOtwReviewContext, policy: Policy | null, destination: number) {
  const { d, properties } = ctx;
  return (
    !policy ||
    !historicalLedger(d, policy.sourceReceivableAccountId, properties, /asset/i) ||
    !historicalLedger(d, policy.sourcePurchaseAccountId, properties, /expense|cost/i) ||
    !historicalLedger(d, policy.sourceSalesAccountId, properties, /income|sales|revenue/i) ||
    !historicalLedger(d, policy.sourceCostAccountId, properties, /expense|cost/i) ||
    !historicalLedger(d, policy.destinationGitAccountId, destination, /asset/i) ||
    !policy.destinationSupplierId ||
    !d.supplierMasters.some(
      (s) => s.id === policy.destinationSupplierId && s.companyId === destination && s.active && !s.deleted
    )
  );
}

export function postingScopeReasons(ctx: HistoricalOtwReviewContext, scope: ContainerScope, reasons: string[]) {
  const closed = ctx.data.analysis.closedCompanyIds;
  if (!scope.policy || tradingMappingUnavailable(ctx, scope.policy, scope.destination))
    reasons.push("trading-account-mapping-unavailable");
  if (closed.includes(ctx.erp) || closed.includes(scope.destination) || closed.includes(ctx.properties))
    reasons.push("closed-posting-period");
}

/** Container, destination, links and trading-policy hold reasons that apply before the PO is inspected. */
export function containerHoldReasons(ctx: HistoricalOtwReviewContext, scope: ContainerScope, reasons: string[]) {
  containerOwnershipReasons(ctx, scope, reasons);
  containerLinkReasons(ctx, scope.containerId, reasons);
}

export function containerScope(ctx: HistoricalOtwReviewContext, containerId: number): ContainerScope {
  const c = ctx.d.physical.find((x) => x.id === containerId);
  const destination = otwDestination(ctx, c);
  return { ...destination, containerId, c, policy: containerTradePolicy(ctx, destination.destination) };
}

function unsupportedOriginalPo(scope: PoScope) {
  const { po, c, destination } = scope;
  return (
    po.companyId !== destination ||
    po.status !== "Open" ||
    po.currency !== "USD" ||
    po.nativeLineCount !== null ||
    po.historicalExchangeRate !== null ||
    c?.supplierId !== po.supplierId
  );
}

function legacyParentPostingReview(ctx: HistoricalOtwReviewContext, scope: PoScope) {
  const { po } = scope;
  return (
    !scope.child &&
    (ctx.d.parentMarkers.some((m) => m.sourceId === po.companyId + ":" + po.poNumber + ":parent-intercompany") ||
      scope.destinationTopology?.parentCompanyId)
  );
}

export function originalPoReasons(ctx: HistoricalOtwReviewContext, scope: PoScope, reasons: string[]) {
  const { d, erp, properties } = ctx;
  const { po } = scope;
  if (unsupportedOriginalPo(scope)) reasons.push("unsupported-original-po-accounting");
  if (!d.supplierMasters.some((s) => s.id === po.supplierId && s.companyId === erp && s.active && !s.deleted))
    reasons.push("original-supplier-not-owned-by-reviewed-parent");
  if (legacyParentPostingReview(ctx, scope)) reasons.push("legacy-parent-posting-review");
  const supplier = ctx.supplierRows.get(po.supplierId);
  if (!supplier || supplier.heldReasons.length || supplier.mapping.action === "hold")
    reasons.push("supplier-centralization-not-ready");
  if (po.supplierId === scope.policy?.destinationSupplierId) reasons.push("already-intercompany-supplier");
  if (!ctx.sourceNumbers.has(po.id) && d.pos.some((p) => p.companyId === properties && p.poNumber === po.poNumber))
    reasons.push("original-po-number-collision");
}

export function emptyCostState(confirmation: HistoricalOtwConfirmation | undefined): CostState {
  return {
    confirmation,
    parentProofProposal: null,
    cost: null,
    capitalization: null,
    periodicEvidence: null,
    stock: [],
  };
}

export type { CostState, ContainerScope, PoScope };
