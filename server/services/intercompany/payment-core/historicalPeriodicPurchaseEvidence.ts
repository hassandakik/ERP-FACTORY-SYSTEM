import type { Line } from "./historicalPurchaseEvidenceTypes";
import { defined } from "@shared/defined";
import type {
  Evidence,
  HistoricalParentProof,
  Phase2ParentCandidate,
  Po,
  SubsidiaryEvidence,
} from "./historicalPurchaseEvidenceTypes";
import { cents, matchesLegacyNumber, money, originalVoucher, signed } from "./historicalPurchaseEvidenceMath";
import {
  verifyCorrectedSubsidiaryLocal,
  verifySingleSubsidiaryTransfer,
} from "./historicalPurchaseSubsidiaryCorrections";
import {
  assertOriginalChildLegs,
  assertReviewedSingleParentJournal,
  assertSubsidiaryPurchaseScope,
  childPurchaseAccounts,
  linkedCreditPairs,
  originalParentFreight,
  originalParentReceivableId,
  originalParentVoucherId,
  reviewedPhase2ParentCandidate,
} from "./historicalSubsidiaryPurchaseParentEvidence";

export type { HistoricalParentProof };
/** Exact, read-only proof of the original periodic purchase. Not a posting plan. */
export function verifyLegacyPeriodicPurchase(d: Evidence, po: Po & { poNumber: string }, landed: string, asOf: string) {
  validateCutover(d, po);
  const gross = cents(landed);
  const original = d.voucherRows.filter((v) => v.id === po.voucherId);
  const v = original[0];
  function invalidPurchaseBasis() {
    return (
      gross <= 0n ||
      original.length !== 1 ||
      !v ||
      v.companyId !== po.companyId ||
      v.voucherType !== "Purchase" ||
      v.currency !== "USD" ||
      v.optional ||
      v.deletedAt ||
      v.reversalOfVoucherId
    );
  }

  if (
    invalidPurchaseBasis() ||
    (v.effectiveDate ?? v.voucherDate) > asOf ||
    cents(v.totalAmount) !== gross ||
    d.pos.filter((p) => p.voucherId === v.id).length !== 1 ||
    d.voucherRows.some((r) => r.reversalOfVoucherId === v.id && !r.deletedAt && !r.optional)
  )
    throw new Error("Original periodic purchase voucher is missing, shared, reversed or mismatched");
  const purchases = d.ledgerMasters.filter(
    (a) => a.companyId === po.companyId && a.code === "PURCHASES" && a.active && !a.deletedAt
  );
  if (purchases.length !== 1) throw new Error("Unique original Purchases account required");
  const purchaseId = purchases[0].id;
  const { freight, freightId } = purchaseFreight(d, po, gross, purchaseId);
  const lines = d.entries.filter((e) => e.voucherId === v.id);
  checkCompanyScope(lines, po, freightId);
  const amounts = lines.map((line) => ({ line, amount: signed(line) }));
  const supplierCredit = gross - freight;
  if (
    !amounts.some(({ line, amount }) => line.ledgerAccountId === purchaseId && amount === gross) ||
    !amounts.some(({ line, amount }) => line.supplierId === po.supplierId && amount === -supplierCredit) ||
    (freightId !== null &&
      !amounts.some(({ line, amount }) => line.ledgerAccountId === freightId && amount === -freight))
  )
    throw new Error("Original periodic purchase and credit split do not reconcile");
  return {
    mode: "legacy-periodic" as const,
    purchaseVoucherId: v.id,
    purchaseAccountId: purchaseId,
    gross: money(gross),
    supplierCredit: money(supplierCredit),
    freightCredit: money(freight),
    freightAccountId: freightId,
    postingAuthorized: false as const,
  };
}

/** A subsidiary PO is not the source supplier's payable. Verify both original
 * journals separately, using recorded posting identity or an exact legacy
 * number with explicit reviewed IDs. Keep both legacy credit accounts intact.
 */
export function verifyLegacySubsidiaryPurchase(
  d: SubsidiaryEvidence,
  po: Po & { poNumber: string },
  originalParentCompanyId: number,
  landed: string,
  asOf: string,
  approved?: HistoricalParentProof,
  phase2Candidate?: Phase2ParentCandidate
) {
  assertSubsidiaryPurchaseScope(d, po, originalParentCompanyId);
  const gross = cents(landed);
  if (gross <= 0n) throw new Error("Positive exact original landed amount required");
  const { purchaseId, childCreditId } = childPurchaseAccounts(d, po);
  const { single, corrected } = findCorrection(d, po, approved, { gross, purchaseId, childCreditId, asOf });
  const local = corrected?.local ?? originalVoucher(d, po.voucherId, po.companyId, "Purchase", gross, asOf);
  if (d.pos.filter((p) => p.voucherId === local.id).length !== 1) throw new Error("Shared original purchase voucher");
  if (!corrected) assertOriginalChildLegs(d, po, local, { purchaseId, childCreditId, gross });
  const key = po.companyId + ":" + po.poNumber + ":parent-intercompany";
  const markers = d.parentMarkers.filter((m) => m.sourceId === key);
  const samePoKey = d.pos.filter((p) => p.companyId === po.companyId && p.poNumber === po.poNumber);
  const reviewedCandidate = reviewedPhase2ParentCandidate(po, originalParentCompanyId, phase2Candidate);
  if (samePoKey.length !== 1 && !reviewedCandidate) throw new Error("Ambiguous original subsidiary PO identity");
  const uniquePoNumber = d.pos.filter((p) => p.poNumber === po.poNumber).length === 1;
  const numberCandidates = d.voucherRows.filter(
    (v) =>
      v.companyId === originalParentCompanyId &&
      v.voucherType === "Journal" &&
      !v.deletedAt &&
      !v.optional &&
      matchesLegacyNumber(v.voucherNumber, po.companyId, po.poNumber, uniquePoNumber, Boolean(corrected && approved))
  );
  const identity = { d, key, originalParentCompanyId, markers, numberCandidates };
  const parentVoucherId = originalParentVoucherId(identity, reviewedCandidate);
  const parent = originalVoucher(d, parentVoucherId, originalParentCompanyId, "Journal", gross, asOf);
  if (single) {
    const reviewed = defined(approved, "approved single correction");
    assertReviewedSingleParentJournal(
      { ...identity, po, samePoKeyCount: samePoKey.length },
      parent,
      reviewed,
      phase2Candidate
    );
  }
  if ((parent.effectiveDate ?? parent.voucherDate) !== (local.effectiveDate ?? local.voucherDate))
    throw new Error("Original parent and child accounting dates differ");
  const parentLines = d.entries.filter((e) => e.voucherId === parent.id);
  if (parentLines.some((e) => e.companyId !== originalParentCompanyId))
    throw new Error("Foreign original parent journal entry");
  const receivableId = originalParentReceivableId(d, parentLines, originalParentCompanyId, gross);
  const { pairLinks, matchesPair } = linkedCreditPairs(d, {
    childCompanyId: po.companyId,
    childCreditId,
    parentCompanyId: originalParentCompanyId,
    receivableId,
  });
  checkPairLinks(pairLinks, matchesPair, single);
  const { freight, freightId } = originalParentFreight(d, po, {
    parentCompanyId: originalParentCompanyId,
    receivableId,
    gross,
  });
  validateParentLines(parentLines, freightId, po, gross, freight);
  function checkReviewedCandidate() {
    if (reviewedCandidate && reviewedCandidate.receivableAccountId !== receivableId)
      throw new Error("Phase 2 original account evidence changed");
    if (
      approved &&
      (approved.voucherId !== parent.id ||
        approved.receivableAccountId !== receivableId ||
        approved.evidence.trim().length < 8 ||
        approved.evidence.length > 2000)
    )
      throw new Error("Reviewed historical parent evidence differs from the original journals");
  }

  checkReviewedCandidate();
  const needsExplicitParentProof = needsParentProof(markers.length, pairLinks.length, samePoKey.length, approved);
  return {
    mode: "legacy-subsidiary-periodic" as const,
    purchaseVoucherId: local.id,
    purchaseAccountId: purchaseId,
    gross: money(gross),
    supplierCredit: money(gross - freight),
    freightCredit: money(freight),
    freightAccountId: freightId,
    originalParentCompanyId,
    parentVoucherId: parent.id,
    childCreditAccountId: childCreditId,
    parentReceivableAccountId: receivableId,
    parentProofKind: markers.length ? "recorded" : "legacy-number-candidate",
    needsExplicitParentProof,
    localCorrectionVoucherIds: corrected?.localCorrectionVoucherIds ?? [],
    postingAuthorized: false as const,
  };
}

function validateParentLines(
  parentLines: Line[],
  freightId: number | null,
  po: Po & { poNumber: string },
  gross: bigint,
  freight: bigint
) {
  if (
    parentLines.length !== (freightId === null ? 2 : 3) ||
    !parentLines.some((e) => e.supplierId === po.supplierId && signed(e) === -(gross - freight)) ||
    (freightId !== null && !parentLines.some((e) => e.ledgerAccountId === freightId && signed(e) === -freight))
  )
    throw new Error("Original parent supplier and freight credit split does not reconcile");
}

function checkPairLinks(
  pairLinks: {
    sourceCompanyId: number;
    destCompanyId: number;
    sourceLedgerAccountId: number;
    destLedgerAccountId: number;
    active: boolean;
  }[],
  matchesPair: (l: SubsidiaryEvidence["links"][number]) => boolean,
  single: boolean
) {
  if (pairLinks.some((l) => !matchesPair(l)))
    throw new Error("Original credit account is linked to a different counterparty");
  if (single && !pairLinks.some(matchesPair))
    throw new Error("Verified linked credit pair required for reviewed single correction");
}

function resolveCorrectionVoucher(approved: HistoricalParentProof | undefined) {
  const single = approved?.localCorrectionVoucherIds?.length === 1;
  if (approved?.previousContainerNumber !== undefined && !single)
    throw new Error("Previous container number requires a reviewed single correction");
  return single;
}

function checkCompanyScope(lines: Line[], po: Po & { poNumber: string }, freightId: number | null) {
  if (lines.some((e) => e.companyId !== po.companyId) || lines.length !== (freightId === null ? 2 : 3))
    throw new Error("Original periodic voucher has unexpected counterpart lines");
}

function invalidFreightBasis(freight: bigint, gross: bigint, po: Po & { poNumber: string }) {
  return freight <= 0n || freight >= gross || po.freightOwnAccountId;
}

function validateCutover(d: Evidence, po: Po & { poNumber: string }) {
  const cutovers = d.inventoryCutovers.filter((c) => c.companyId === po.companyId);
  if (cutovers.length !== 1 || cutovers[0].cutover !== null)
    throw new Error("Explicit absence of inventory cutover required");
  if (
    d.voucherRows.some((v) => v.companyId === po.companyId && v.voucherNumber === "GIT-PO-" + po.id) ||
    d.postingMarkers.some(
      (m) => m.companyId === po.companyId && m.sourceType === "perpetual-po-git" && m.sourceId === String(po.id)
    )
  )
    throw new Error("Historical GIT evidence must not be treated as periodic");
  if (
    po.currency !== "USD" ||
    po.nativeLineCount !== null ||
    po.historicalExchangeRate !== null ||
    !d.supplierMasters.some((s) => s.id === po.supplierId && s.companyId === po.companyId) ||
    d.parentMarkers.some((m) => m.sourceId === po.companyId + ":" + po.poNumber + ":parent-intercompany")
  )
    throw new Error("Foreign supplier, FX or legacy parent journal requires separate review");
}

function purchaseFreight(d: Evidence, po: Po & { poNumber: string }, gross: bigint, purchaseId: number) {
  let freight = 0n;
  let freightId: number | null = null;
  if (po.freightPaidBy === "parent") {
    freight = cents(po.freight);
    freightId = po.freightParentAccountId;
    if (
      invalidFreightBasis(freight, gross, po) ||
      !freightId ||
      freightId === purchaseId ||
      !d.ledgerMasters.some((a) => a.id === freightId && a.companyId === po.companyId && a.active && !a.deletedAt)
    )
      throw new Error("Original parent freight credit requires exact same-company account proof");
  } else if (po.freightPaidBy !== "supplier" || po.freightOwnAccountId || po.freightParentAccountId) {
    throw new Error("Unsupported freight payer or account");
  }
  return { freight, freightId };
}

function findCorrection(
  d: SubsidiaryEvidence,
  po: Po & { poNumber: string },
  approved: HistoricalParentProof | undefined,
  context: { gross: bigint; purchaseId: number; childCreditId: number; asOf: string }
) {
  const { gross, purchaseId, childCreditId, asOf } = context;
  const single = resolveCorrectionVoucher(approved);
  const corrected =
    single && approved
      ? verifySingleSubsidiaryTransfer(d, po, gross, purchaseId, childCreditId, asOf, approved)
      : approved?.localCorrectionVoucherIds?.length
        ? verifyCorrectedSubsidiaryLocal(d, po, { gross, purchaseId, childCreditId, asOf }, approved)
        : null;
  return { single, corrected };
}

function needsParentProof(markerCount: number, pairCount: number, poCount: number, approved?: HistoricalParentProof) {
  return (!markerCount || !pairCount || poCount !== 1) && !approved;
}
