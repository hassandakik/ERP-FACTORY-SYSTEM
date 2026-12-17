import type {
  Evidence,
  HistoricalParentProof,
  Phase2ParentCandidate,
  Po,
  SubsidiaryEvidence,
} from "./historicalPurchaseEvidenceTypes";
import { cents, matchesLegacyNumber, signed } from "./historicalPurchaseEvidenceMath";
import { exactVoucherToken, reviewedCurrentContainer } from "./historicalPurchaseSubsidiaryCorrections";

type SubsidiaryPo = Po & { poNumber: string };
type Voucher = Evidence["voucherRows"][number];
type ParentMarker = SubsidiaryEvidence["parentMarkers"][number];
type ParentCandidate = Phase2ParentCandidate["candidates"][number];

/** The single Phase 2 parent journal candidate reviewed for exactly this PO, if any. */
export function reviewedPhase2ParentCandidate(
  po: SubsidiaryPo,
  originalParentCompanyId: number,
  phase2Candidate?: Phase2ParentCandidate
) {
  return phase2Candidate &&
    phase2Candidate.poId === po.id &&
    phase2Candidate.companyId === po.companyId &&
    phase2Candidate.originalParentCompanyId === originalParentCompanyId &&
    phase2Candidate.status !== "held" &&
    phase2Candidate.candidates.length === 1 &&
    phase2Candidate.candidates[0].voucherId === phase2Candidate.parentVoucherId &&
    phase2Candidate.candidates[0].receivableAccountId === phase2Candidate.parentReceivableAccountId &&
    phase2Candidate.candidates[0].containerEvidence
    ? phase2Candidate.candidates[0]
    : null;
}

export type ParentIdentityContext = {
  d: SubsidiaryEvidence;
  key: string;
  originalParentCompanyId: number;
  markers: ParentMarker[];
  numberCandidates: Voucher[];
};

function markerConflicts(ctx: ParentIdentityContext, marker: ParentMarker) {
  return (
    ctx.markers.length !== 1 ||
    marker.companyId !== ctx.originalParentCompanyId ||
    marker.sourceType !== "po-import" ||
    marker.idempotencyKey !== "infra:po-import:" + ctx.key
  );
}

function reviewedParentVoucherId(ctx: ParentIdentityContext, reviewedCandidate: ParentCandidate) {
  const { d, key, markers } = ctx;
  if (
    markers.length &&
    (!reviewedCandidate.recorded ||
      markerConflicts(ctx, markers[0]) ||
      markers[0].voucherId !== reviewedCandidate.voucherId)
  )
    throw new Error("Conflicting durable original parent identity");
  if (d.parentMarkers.some((m) => m.voucherId === reviewedCandidate.voucherId && m.sourceId !== key))
    throw new Error("Parent journal belongs to another recorded PO");
  return reviewedCandidate.voucherId;
}

function recordedParentVoucherId(ctx: ParentIdentityContext) {
  const { d, key, markers, numberCandidates } = ctx;
  if (
    markerConflicts(ctx, markers[0]) ||
    d.parentMarkers.some((m) => m.voucherId === markers[0].voucherId && m.sourceId !== key) ||
    numberCandidates.some((v) => v.id !== markers[0].voucherId)
  )
    throw new Error("Conflicting original parent posting identity");
  return markers[0].voucherId;
}

/** A marker, if present, is authoritative. Never fall back from conflicting
 * marker evidence to a narration or amount match. */
export function originalParentVoucherId(ctx: ParentIdentityContext, reviewedCandidate: ParentCandidate | null) {
  if (reviewedCandidate) return reviewedParentVoucherId(ctx, reviewedCandidate);
  if (ctx.markers.length) return recordedParentVoucherId(ctx);
  if (ctx.numberCandidates.length !== 1)
    throw new Error("Unique original parent journal number or durable posting identity required");
  const parentVoucherId = ctx.numberCandidates[0].id;
  if (ctx.d.parentMarkers.some((m) => m.voucherId === parentVoucherId))
    throw new Error("Parent journal belongs to another recorded PO");
  return parentVoucherId;
}

function assertReviewedPreviousContainer(d: SubsidiaryEvidence, reviewed: HistoricalParentProof, current: string) {
  const previous = reviewed.previousContainerNumber?.trim().toUpperCase();
  if (
    reviewed.previousContainerNumber !== undefined &&
    (!previous ||
      !/^[A-Z]{4}\d{7}$/.test(previous) ||
      previous === current.trim().toUpperCase() ||
      (d.physical ?? []).some((c) => c.containerNumber.trim().toUpperCase() === previous))
  )
    throw new Error("Reviewed previous container number is invalid or belongs to another physical container");
  return previous;
}

/** Do not infer renumbering, or override conflicting durable/Phase 2 evidence. */
export function assertReviewedSingleParentJournal(
  ctx: ParentIdentityContext & { po: SubsidiaryPo; samePoKeyCount: number },
  parent: Voucher,
  reviewed: HistoricalParentProof,
  phase2Candidate?: Phase2ParentCandidate
) {
  const { d, po, markers, numberCandidates } = ctx;
  const current = reviewedCurrentContainer(d, po);
  const previous = assertReviewedPreviousContainer(d, reviewed, current.containerNumber);
  if (
    markers.length ||
    ctx.samePoKeyCount !== 1 ||
    !matchesLegacyNumber(parent.voucherNumber, po.companyId, po.poNumber, false, true) ||
    numberCandidates.length !== 1 ||
    numberCandidates[0].id !== parent.id ||
    phase2Candidate?.candidates.some((c) => c.voucherId !== parent.id) ||
    !exactVoucherToken(d, parent, previous ?? current.containerNumber) ||
    !exactVoucherToken(d, parent, po.poNumber)
  )
    throw new Error("Reviewed parent journal does not prove the original container and unique child PO");
}

export function originalParentReceivableId(
  d: SubsidiaryEvidence,
  parentLines: SubsidiaryEvidence["entries"],
  originalParentCompanyId: number,
  gross: bigint
) {
  const debits = parentLines.filter((e) => signed(e) > 0n);
  const receivableId = debits.length === 1 ? debits[0].ledgerAccountId : null;
  if (
    !receivableId ||
    signed(debits[0]) !== gross ||
    !d.ledgerMasters.some(
      (a) =>
        a.id === receivableId &&
        a.companyId === originalParentCompanyId &&
        a.active &&
        !a.deletedAt &&
        /asset/i.test(a.accountType)
    )
  )
    throw new Error("Exact original parent receivable debit required");
  return receivableId;
}

export type CreditPair = {
  childCompanyId: number;
  childCreditId: number;
  parentCompanyId: number;
  receivableId: number;
};

export function linkedCreditPairs(d: SubsidiaryEvidence, pair: CreditPair) {
  const { childCompanyId, childCreditId, parentCompanyId, receivableId } = pair;
  const pairLinks = d.links.filter(
    (l) =>
      l.active &&
      ((l.sourceCompanyId === childCompanyId && l.sourceLedgerAccountId === childCreditId) ||
        (l.destCompanyId === childCompanyId && l.destLedgerAccountId === childCreditId) ||
        (l.sourceCompanyId === parentCompanyId && l.sourceLedgerAccountId === receivableId) ||
        (l.destCompanyId === parentCompanyId && l.destLedgerAccountId === receivableId))
  );
  const matchesPair = (l: SubsidiaryEvidence["links"][number]) =>
    (l.sourceCompanyId === childCompanyId &&
      l.sourceLedgerAccountId === childCreditId &&
      l.destCompanyId === parentCompanyId &&
      l.destLedgerAccountId === receivableId) ||
    (l.destCompanyId === childCompanyId &&
      l.destLedgerAccountId === childCreditId &&
      l.sourceCompanyId === parentCompanyId &&
      l.sourceLedgerAccountId === receivableId);
  return { pairLinks, matchesPair };
}

type ParentFreightContext = { parentCompanyId: number; receivableId: number; gross: bigint };

function invalidParentFreight(
  d: SubsidiaryEvidence,
  po: SubsidiaryPo,
  ctx: ParentFreightContext & { freight: bigint; freightId: number | null }
) {
  const { freight, freightId } = ctx;
  return (
    freight <= 0n ||
    freight >= ctx.gross ||
    po.freightOwnAccountId ||
    !freightId ||
    freightId === ctx.receivableId ||
    !d.ledgerMasters.some((a) => a.id === freightId && a.companyId === ctx.parentCompanyId && a.active && !a.deletedAt)
  );
}

export function originalParentFreight(d: SubsidiaryEvidence, po: SubsidiaryPo, ctx: ParentFreightContext) {
  let freight = 0n,
    freightId: number | null = null;
  if (po.freightPaidBy === "parent") {
    freight = cents(po.freight);
    freightId = po.freightParentAccountId;
    if (invalidParentFreight(d, po, { ...ctx, freight, freightId }))
      throw new Error("Original parent freight credit requires exact parent-owned account proof");
  } else if (po.freightPaidBy !== "supplier" || po.freightOwnAccountId || po.freightParentAccountId) {
    throw new Error("Unsupported original subsidiary freight ownership");
  }
  return { freight, freightId };
}

/** Scope guards: the supplier belongs to the parent, USD only, both old books periodic, no GIT evidence. */
export function assertSubsidiaryPurchaseScope(
  d: SubsidiaryEvidence,
  po: SubsidiaryPo,
  originalParentCompanyId: number
) {
  if (
    originalParentCompanyId === po.companyId ||
    !d.supplierMasters.some((s) => s.id === po.supplierId && s.companyId === originalParentCompanyId) ||
    po.currency !== "USD" ||
    po.nativeLineCount !== null ||
    po.historicalExchangeRate !== null
  )
    throw new Error("Original supplier must belong to the verified historical parent");
  for (const companyId of [po.companyId, originalParentCompanyId]) {
    const cutovers = d.inventoryCutovers.filter((c) => c.companyId === companyId);
    if (cutovers.length !== 1 || cutovers[0].cutover !== null)
      throw new Error("Both old books need explicit periodic accounting evidence");
  }
  assertNoSubsidiaryGitEvidence(d, po);
}

function assertNoSubsidiaryGitEvidence(d: SubsidiaryEvidence, po: SubsidiaryPo) {
  if (
    d.voucherRows.some((v) => v.companyId === po.companyId && v.voucherNumber === "GIT-PO-" + po.id) ||
    d.postingMarkers.some(
      (m) => m.companyId === po.companyId && m.sourceType === "perpetual-po-git" && m.sourceId === String(po.id)
    )
  )
    throw new Error("Subsidiary GIT evidence requires separate review");
}

/** Without a reviewed correction the child voucher must be exactly Dr Purchases / Cr parent credit. */
export function assertOriginalChildLegs(
  d: SubsidiaryEvidence,
  po: SubsidiaryPo,
  local: Voucher,
  accounts: { purchaseId: number; childCreditId: number; gross: bigint }
) {
  const { purchaseId, childCreditId, gross } = accounts;
  const localLines = d.entries.filter((e) => e.voucherId === local.id);
  if (
    localLines.length !== 2 ||
    localLines.some((e) => e.companyId !== po.companyId) ||
    !localLines.some((e) => e.ledgerAccountId === purchaseId && signed(e) === gross) ||
    !localLines.some((e) => e.ledgerAccountId === childCreditId && signed(e) === -gross)
  )
    throw new Error(
      "Subsidiary original Purchases and parent-credit legs do not reconcile; review any existing correction journals"
    );
}

export function childPurchaseAccounts(d: SubsidiaryEvidence, po: SubsidiaryPo) {
  const purchase = d.ledgerMasters.filter(
    (a) => a.companyId === po.companyId && a.code === "PURCHASES" && a.active && !a.deletedAt
  );
  const settings = d.settings.filter((s) => s.companyId === po.companyId);
  const childCreditId = settings.length === 1 ? settings[0].parentCreditAccountId : null;
  if (
    purchase.length !== 1 ||
    !childCreditId ||
    childCreditId === purchase[0].id ||
    !d.ledgerMasters.some((a) => a.companyId === po.companyId && a.id === childCreditId && a.active && !a.deletedAt)
  )
    throw new Error("Original child Purchases and parent-credit account mapping required");
  return { purchaseId: purchase[0].id, childCreditId };
}
