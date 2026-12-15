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
  exactVoucherToken,
  reviewedCurrentContainer,
  verifyCorrectedSubsidiaryLocal,
  verifySingleSubsidiaryTransfer,
} from "./historicalPurchaseSubsidiaryCorrections";

export type { HistoricalParentProof };
/** Exact, read-only proof of the original periodic purchase. Not a posting plan. */
export function verifyLegacyPeriodicPurchase(d: Evidence, po: Po & { poNumber: string }, landed: string, asOf: string) {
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
  const gross = cents(landed);
  const original = d.voucherRows.filter((v) => v.id === po.voucherId);
  const v = original[0];
  if (
    gross <= 0n ||
    original.length !== 1 ||
    !v ||
    v.companyId !== po.companyId ||
    v.voucherType !== "Purchase" ||
    v.currency !== "USD" ||
    v.optional ||
    v.deletedAt ||
    v.reversalOfVoucherId ||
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
  let freight = 0n;
  let freightId: number | null = null;
  if (po.freightPaidBy === "parent") {
    freight = cents(po.freight);
    freightId = po.freightParentAccountId;
    if (
      freight <= 0n ||
      freight >= gross ||
      po.freightOwnAccountId ||
      !freightId ||
      freightId === purchaseId ||
      !d.ledgerMasters.some((a) => a.id === freightId && a.companyId === po.companyId && a.active && !a.deletedAt)
    )
      throw new Error("Original parent freight credit requires exact same-company account proof");
  } else if (po.freightPaidBy !== "supplier" || po.freightOwnAccountId || po.freightParentAccountId) {
    throw new Error("Unsupported freight payer or account");
  }
  const lines = d.entries.filter((e) => e.voucherId === v.id);
  if (lines.some((e) => e.companyId !== po.companyId) || lines.length !== (freightId === null ? 2 : 3))
    throw new Error("Original periodic voucher has unexpected counterpart lines");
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
  if (
    d.voucherRows.some((v) => v.companyId === po.companyId && v.voucherNumber === "GIT-PO-" + po.id) ||
    d.postingMarkers.some(
      (m) => m.companyId === po.companyId && m.sourceType === "perpetual-po-git" && m.sourceId === String(po.id)
    )
  )
    throw new Error("Subsidiary GIT evidence requires separate review");
  const gross = cents(landed);
  if (gross <= 0n) throw new Error("Positive exact original landed amount required");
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
  const single = approved?.localCorrectionVoucherIds?.length === 1;
  if (approved?.previousContainerNumber !== undefined && !single)
    throw new Error("Previous container number requires a reviewed single correction");
  const corrected =
    single && approved
      ? verifySingleSubsidiaryTransfer(d, po, gross, purchase[0].id, childCreditId, asOf, approved)
      : approved?.localCorrectionVoucherIds?.length
        ? verifyCorrectedSubsidiaryLocal(d, po, gross, purchase[0].id, childCreditId, asOf, approved)
        : null;
  const local = corrected?.local ?? originalVoucher(d, po.voucherId, po.companyId, "Purchase", gross, asOf);
  if (d.pos.filter((p) => p.voucherId === local.id).length !== 1) throw new Error("Shared original purchase voucher");
  const localLines = d.entries.filter((e) => e.voucherId === local.id);
  if (
    !corrected &&
    (localLines.length !== 2 ||
      localLines.some((e) => e.companyId !== po.companyId) ||
      !localLines.some((e) => e.ledgerAccountId === purchase[0].id && signed(e) === gross) ||
      !localLines.some((e) => e.ledgerAccountId === childCreditId && signed(e) === -gross))
  )
    throw new Error(
      "Subsidiary original Purchases and parent-credit legs do not reconcile; review any existing correction journals"
    );
  // A marker, if present, is authoritative. Never fall back from conflicting
  // marker evidence to a narration or amount match.
  const key = po.companyId + ":" + po.poNumber + ":parent-intercompany";
  const markers = d.parentMarkers.filter((m) => m.sourceId === key);
  const samePoKey = d.pos.filter((p) => p.companyId === po.companyId && p.poNumber === po.poNumber);
  const reviewedCandidate =
    phase2Candidate &&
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
  let parentVoucherId: number;
  if (reviewedCandidate) {
    if (
      markers.length &&
      (!reviewedCandidate.recorded ||
        markers.length !== 1 ||
        markers[0].voucherId !== reviewedCandidate.voucherId ||
        markers[0].companyId !== originalParentCompanyId ||
        markers[0].sourceType !== "po-import" ||
        markers[0].idempotencyKey !== "infra:po-import:" + key)
    )
      throw new Error("Conflicting durable original parent identity");
    if (d.parentMarkers.some((m) => m.voucherId === reviewedCandidate.voucherId && m.sourceId !== key))
      throw new Error("Parent journal belongs to another recorded PO");
    parentVoucherId = reviewedCandidate.voucherId;
  } else if (markers.length) {
    if (
      markers.length !== 1 ||
      markers[0].companyId !== originalParentCompanyId ||
      markers[0].sourceType !== "po-import" ||
      markers[0].idempotencyKey !== "infra:po-import:" + key ||
      d.parentMarkers.some((m) => m.voucherId === markers[0].voucherId && m.sourceId !== key) ||
      numberCandidates.some((v) => v.id !== markers[0].voucherId)
    )
      throw new Error("Conflicting original parent posting identity");
    parentVoucherId = markers[0].voucherId;
  } else {
    if (numberCandidates.length !== 1)
      throw new Error("Unique original parent journal number or durable posting identity required");
    parentVoucherId = numberCandidates[0].id;
    if (d.parentMarkers.some((m) => m.voucherId === parentVoucherId))
      throw new Error("Parent journal belongs to another recorded PO");
  }
  const parent = originalVoucher(d, parentVoucherId, originalParentCompanyId, "Journal", gross, asOf);
  if (single) {
    const reviewed = defined(approved, "approved single correction");
    const current = reviewedCurrentContainer(d, po),
      previous = reviewed.previousContainerNumber?.trim().toUpperCase();
    if (
      reviewed.previousContainerNumber !== undefined &&
      (!previous ||
        !/^[A-Z]{4}\d{7}$/.test(previous) ||
        previous === current.containerNumber.trim().toUpperCase() ||
        (d.physical ?? []).some((c) => c.containerNumber.trim().toUpperCase() === previous))
    )
      throw new Error("Reviewed previous container number is invalid or belongs to another physical container");
    // Do not infer renumbering, or override conflicting durable/Phase 2 evidence.
    if (
      markers.length ||
      samePoKey.length !== 1 ||
      !matchesLegacyNumber(parent.voucherNumber, po.companyId, po.poNumber, false, true) ||
      numberCandidates.length !== 1 ||
      numberCandidates[0].id !== parent.id ||
      phase2Candidate?.candidates.some((c) => c.voucherId !== parent.id) ||
      !exactVoucherToken(d, parent, previous ?? current.containerNumber) ||
      !exactVoucherToken(d, parent, po.poNumber)
    )
      throw new Error("Reviewed parent journal does not prove the original container and unique child PO");
  }
  if ((parent.effectiveDate ?? parent.voucherDate) !== (local.effectiveDate ?? local.voucherDate))
    throw new Error("Original parent and child accounting dates differ");
  const parentLines = d.entries.filter((e) => e.voucherId === parent.id);
  if (parentLines.some((e) => e.companyId !== originalParentCompanyId))
    throw new Error("Foreign original parent journal entry");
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
  const pairLinks = d.links.filter(
    (l) =>
      l.active &&
      ((l.sourceCompanyId === po.companyId && l.sourceLedgerAccountId === childCreditId) ||
        (l.destCompanyId === po.companyId && l.destLedgerAccountId === childCreditId) ||
        (l.sourceCompanyId === originalParentCompanyId && l.sourceLedgerAccountId === receivableId) ||
        (l.destCompanyId === originalParentCompanyId && l.destLedgerAccountId === receivableId))
  );
  const matchesPair = (l: SubsidiaryEvidence["links"][number]) =>
    (l.sourceCompanyId === po.companyId &&
      l.sourceLedgerAccountId === childCreditId &&
      l.destCompanyId === originalParentCompanyId &&
      l.destLedgerAccountId === receivableId) ||
    (l.destCompanyId === po.companyId &&
      l.destLedgerAccountId === childCreditId &&
      l.sourceCompanyId === originalParentCompanyId &&
      l.sourceLedgerAccountId === receivableId);
  if (pairLinks.some((l) => !matchesPair(l)))
    throw new Error("Original credit account is linked to a different counterparty");
  if (single && !pairLinks.some(matchesPair))
    throw new Error("Verified linked credit pair required for reviewed single correction");
  let freight = 0n,
    freightId: number | null = null;
  if (po.freightPaidBy === "parent") {
    freight = cents(po.freight);
    freightId = po.freightParentAccountId;
    if (
      freight <= 0n ||
      freight >= gross ||
      po.freightOwnAccountId ||
      !freightId ||
      freightId === receivableId ||
      !d.ledgerMasters.some(
        (a) => a.id === freightId && a.companyId === originalParentCompanyId && a.active && !a.deletedAt
      )
    )
      throw new Error("Original parent freight credit requires exact parent-owned account proof");
  } else if (po.freightPaidBy !== "supplier" || po.freightOwnAccountId || po.freightParentAccountId) {
    throw new Error("Unsupported original subsidiary freight ownership");
  }
  if (
    parentLines.length !== (freightId === null ? 2 : 3) ||
    !parentLines.some((e) => e.supplierId === po.supplierId && signed(e) === -(gross - freight)) ||
    (freightId !== null && !parentLines.some((e) => e.ledgerAccountId === freightId && signed(e) === -freight))
  )
    throw new Error("Original parent supplier and freight credit split does not reconcile");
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
  const needsExplicitParentProof = (!markers.length || !pairLinks.length || samePoKey.length !== 1) && !approved;
  return {
    mode: "legacy-subsidiary-periodic" as const,
    purchaseVoucherId: local.id,
    purchaseAccountId: purchase[0].id,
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
