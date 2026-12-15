import type { CutoverBaseline } from "../payment-core/supplierTransferPlan";
import { defined } from "@shared/defined";

export type LegacyCreditReview = { companyId: number; formerParentReceivableAccountId: number; evidence: string };
type Data = CutoverBaseline["data"];
type Docs = Data["documents"];
type Policy = Docs["policies"][number];
type Link = Docs["links"][number];

export type PairRowContext = {
  data: Data;
  properties: number;
  former: number;
  reviews: Map<number, LegacyCreditReview>;
};

function account(d: Docs, id: number | null | undefined, owner: number, type: RegExp) {
  return d.ledgerMasters.find(
    (a) => a.id === id && a.companyId === owner && a.active && !a.deletedAt && type.test(a.accountType)
  );
}

function controlBalance(data: Data, companyId: number, kind: "ledger" | "supplier", id: number | null) {
  return id === null
    ? null
    : (data.controls.find((c) => c.companyId === companyId)?.ledger.find((l) => l.kind === kind && l.id === id)
        ?.historicalBaseClosing ?? null);
}

function tradingPolicy(ctx: PairRowContext, companyId: number, reasons: string[]) {
  const { data, properties } = ctx;
  const d = data.documents;
  const source = defined(
    data.topology.find((c) => c.id === properties),
    "Properties company"
  );
  const matches = d.policies.filter(
    (p) =>
      p.sourceCompanyId === properties &&
      p.destinationCompanyId === companyId &&
      p.relationshipType === "container_trade" &&
      p.tradeEnabled &&
      p.baseCurrency === "USD"
  );
  const policy = matches.length === 1 ? matches[0] : null;
  const partner = policy
    ? d.supplierMasters.find(
        (s) => s.id === policy.destinationSupplierId && s.companyId === companyId && s.active && !s.deleted
      )
    : undefined;
  const normalized = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();
  if (!policy || !partner || normalized(partner.name) !== normalized(source.name))
    reasons.push("verified-properties-partner-policy-required");
  return { policy, partner };
}

function tradingLedgersUnverified(ctx: PairRowContext, companyId: number, policy: Policy | null) {
  const { properties } = ctx;
  const targets = policy
    ? ([
        [policy.sourceReceivableAccountId, properties, /asset/i],
        [policy.sourcePurchaseAccountId, properties, /expense|cost/i],
        [policy.sourceSalesAccountId, properties, /income|sales|revenue/i],
        [policy.sourceCostAccountId, properties, /expense|cost/i],
        [policy.sourceChargeAccrualAccountId, properties, /liability/i],
        [policy.destinationPayableAccountId, companyId, /liability/i],
        [policy.destinationGitAccountId, companyId, /asset/i],
      ] as const)
    : [];
  return (
    !policy ||
    targets.some(([id, owner, type]) => !account(ctx.data.documents, id, owner, type)) ||
    new Set(targets.map((t) => t[0])).size !== targets.length
  );
}

type LegacyPair = { companyId: number; oldCredit: number; oldReceivableId: number };

function originalCreditPairReasons(ctx: PairRowContext, pair: LegacyPair, reasons: string[]) {
  const { data, former } = ctx;
  const { companyId, oldCredit, oldReceivableId } = pair;
  const original = data.phase2Review.creditReview.find((r) => r.companyId === companyId);
  if (
    !original ||
    original.heldReasons.length ||
    original.childCreditAccountId !== oldCredit ||
    original.originalParentReceivableAccountId !== oldReceivableId
  )
    reasons.push("original-credit-pair-evidence-mismatch");
  const links = data.documents.links.filter(
    (l) =>
      l.active &&
      (l.sourceLedgerAccountId === oldCredit ||
        l.destLedgerAccountId === oldCredit ||
        l.sourceLedgerAccountId === oldReceivableId ||
        l.destLedgerAccountId === oldReceivableId)
  );
  const exactPair = (l: Link) =>
    (l.sourceCompanyId === former &&
      l.sourceLedgerAccountId === oldReceivableId &&
      l.destCompanyId === companyId &&
      l.destLedgerAccountId === oldCredit) ||
    (l.destCompanyId === former &&
      l.destLedgerAccountId === oldReceivableId &&
      l.sourceCompanyId === companyId &&
      l.sourceLedgerAccountId === oldCredit);
  if (links.some((l) => !exactPair(l))) reasons.push("conflicting-original-credit-pair");
}

type LegacyCreditInput = {
  companyId: number;
  oldParentId: number | null;
  oldCredit: number | null;
  review: LegacyCreditReview | undefined;
};

/** The reviewed original parent receivable for a configured legacy child credit, if proven. */
function legacyParentReceivable(ctx: PairRowContext, input: LegacyCreditInput, reasons: string[]) {
  const d = ctx.data.documents;
  const { companyId, oldParentId, oldCredit, review } = input;
  if (oldParentId !== ctx.former || oldCredit === null) {
    if (oldCredit !== null || review) reasons.push("unexpected-legacy-credit-account-review");
    return null;
  }
  if (!account(d, oldCredit, companyId, /liability|intercompany/i))
    reasons.push("invalid-original-child-credit-account");
  if (!review || !account(d, review.formerParentReceivableAccountId, ctx.former, /asset|intercompany/i)) {
    reasons.push("review-original-parent-receivable-account");
    return null;
  }
  const oldReceivableId = review.formerParentReceivableAccountId;
  originalCreditPairReasons(ctx, { companyId, oldCredit, oldReceivableId }, reasons);
  return oldReceivableId;
}

function unconfiguredParentPosting(ctx: PairRowContext, input: LegacyCreditInput) {
  const d = ctx.data.documents;
  const { companyId } = input;
  return (
    input.oldParentId === ctx.former &&
    input.oldCredit === null &&
    d.pos.some(
      (p) =>
        p.companyId === companyId &&
        d.parentMarkers.some((m) => m.sourceId === companyId + ":" + p.poNumber + ":parent-intercompany")
    )
  );
}

/** Create a separate zero-opening legacy credit pair. Do not alias the
 * linked resale supplier balance to a second ledger liability. */
function newCreditPairCodes(ctx: PairRowContext, companyId: number, reasons: string[]) {
  const { properties } = ctx;
  const childCode = "PCUT-" + properties + "-PAY",
    parentCode = "PCUT-" + companyId + "-REC";
  if (
    ctx.data.documents.ledgerMasters.some(
      (a) =>
        (a.companyId === companyId && a.code === childCode) || (a.companyId === properties && a.code === parentCode)
    )
  )
    reasons.push("reserved-new-credit-code-already-exists");
  return { childCode, parentCode };
}

function tradingIdentity(policy: Policy | null, partner: Docs["supplierMasters"][number] | undefined) {
  return {
    relationshipId: policy?.id ?? null,
    relationshipVersion: policy?.version ?? null,
    resaleSupplierId: partner?.id ?? null,
    sourceReceivableAccountId: policy?.sourceReceivableAccountId ?? null,
  };
}

export function parentCutoverPairRow(ctx: PairRowContext, companyId: number, heldReasons: string[]) {
  const { data } = ctx;
  const reasons: string[] = [];
  const company = defined(
    data.topology.find((c) => c.id === companyId),
    `enrolled company ${companyId}`
  );
  const { policy, partner } = tradingPolicy(ctx, companyId, reasons);
  if (tradingLedgersUnverified(ctx, companyId, policy)) reasons.push("verified-distinct-trading-ledgers-required");
  const settings = data.documents.settings.filter((s) => s.companyId === companyId);
  if (settings.length > 1) reasons.push("ambiguous-company-settings");
  const oldCredit = settings[0]?.parentCreditAccountId ?? null;
  const oldParentId = company.parentCompanyId;
  const review = ctx.reviews.get(companyId);
  const legacy = { companyId, oldParentId, oldCredit, review };
  const oldReceivableId = legacyParentReceivable(ctx, legacy, reasons);
  if (unconfiguredParentPosting(ctx, legacy)) reasons.push("historical-parent-posting-without-configured-credit");
  const { childCode, parentCode } = newCreditPairCodes(ctx, companyId, reasons);
  for (const reason of reasons) heldReasons.push(companyId + ":" + reason);
  return {
    companyId,
    companyName: company.name,
    oldParentId,
    oldCreditAccountId: oldCredit,
    oldParentReceivableAccountId: oldReceivableId,
    oldCreditBalance: controlBalance(data, companyId, "ledger", oldCredit),
    oldParentReceivableBalance:
      oldParentId === null ? null : controlBalance(data, oldParentId, "ledger", oldReceivableId),
    legacyReview: review ?? null,
    ...tradingIdentity(policy, partner),
    newCreditPair: { childCode, parentCode, openingBalance: "0.00", distinctFromResale: true },
    heldReasons: reasons.sort(),
  };
}
