import { defined } from "@shared/defined";
import { exactContainerToken } from "./phase2ReviewEvidence";
import type { Evidence, HistoricalParentProof, Line, Po, SubsidiaryEvidence } from "./historicalPurchaseEvidenceTypes";
import { cents, originalVoucher, signed } from "./historicalPurchaseEvidenceMath";

type SubsidiaryPo = Po & { poNumber: string };
type CorrectionAccounts = { gross: bigint; purchaseId: number; childCreditId: number; asOf: string };
type Voucher = Evidence["voucherRows"][number];

function invalidCorrectionId(d: SubsidiaryEvidence, po: SubsidiaryPo, id: number) {
  return (
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    id === po.voucherId ||
    d.pos.some((p) => p.voucherId === id) ||
    d.parentMarkers.some((m) => m.voucherId === id)
  );
}

function reviewedCorrectionIds(d: SubsidiaryEvidence, po: SubsidiaryPo, gross: bigint, proof: HistoricalParentProof) {
  const freight = cents(po.freight),
    ids = proof.localCorrectionVoucherIds ?? [];
  if (
    po.freightPaidBy !== "parent" ||
    freight <= 0n ||
    freight >= gross ||
    ids.length !== 2 ||
    new Set(ids).size !== 2 ||
    ids.some((id) => invalidCorrectionId(d, po, id)) ||
    proof.evidence.trim().length < 8 ||
    proof.evidence.length > 2000
  )
    throw new Error("Two distinct, reviewed local correction journal IDs are required");
  return { freight, ids };
}

const sameLeg = (row: Line, account: number | null, supplier: number | null, amount: bigint) =>
  row.ledgerAccountId === account && row.supplierId === supplier && signed(row) === amount;

function assertDuplicateFreightShape(
  d: SubsidiaryEvidence,
  po: SubsidiaryPo,
  local: Voucher,
  accounts: CorrectionAccounts & { freight: bigint }
) {
  const { gross, purchaseId, childCreditId, freight } = accounts;
  const lines = d.entries.filter((e) => e.voucherId === local.id);
  // Four original legs: purchases/gross, supplier/gross, purchases/freight,
  // legacy parent credit/freight. Both later journals must be proven exactly.
  const targets = [
    { account: purchaseId, supplier: null, amount: gross },
    { account: null, supplier: po.supplierId, amount: -gross },
    { account: purchaseId, supplier: null, amount: freight },
    { account: childCreditId, supplier: null, amount: -freight },
  ];
  if (
    lines.length !== 4 ||
    lines.some((e) => e.companyId !== po.companyId) ||
    targets.some((t) => lines.filter((e) => sameLeg(e, t.account, t.supplier, t.amount)).length !== 1)
  )
    throw new Error("Original duplicate-freight voucher shape does not match the reviewed correction model");
}

type CorrectionProofContext = { d: SubsidiaryEvidence; po: SubsidiaryPo; ids: number[]; local: Voucher; asOf: string };

function correctionJournalProof(ctx: CorrectionProofContext, amount: bigint, creditAccount: number) {
  const { d, po, ids, local, asOf } = ctx;
  const matches = ids.filter((id) => {
    const v = defined(
      d.voucherRows.find((row) => row.id === id),
      "reviewed correction voucher"
    );
    if (cents(v.totalAmount) !== amount) return false;
    const e = d.entries.filter((row) => row.voucherId === id);
    return (
      e.length === 2 &&
      e.every((row) => row.companyId === po.companyId) &&
      e.some((row) => sameLeg(row, null, po.supplierId, amount)) &&
      e.some((row) => sameLeg(row, creditAccount, null, -amount))
    );
  });
  if (matches.length !== 1)
    throw new Error("Correction journals do not match the exact original supplier/credit and freight reversal legs");
  const v = originalVoucher(d, matches[0], po.companyId, "Journal", amount, asOf);
  // The transfer was booked with the original purchase. A subsequent
  // correction is allowed only on or after that date, and before the cutover.
  if ((v.effectiveDate ?? v.voucherDate) < (local.effectiveDate ?? local.voucherDate))
    throw new Error("Correction predates its original PO");
  return v;
}

/** Exact historical correction chain for a periodic child voucher where freight
 * was booked twice, then the supplier balance was cleared in two separate
 * posted journals. This validates existing evidence only, never repairs it.
 * The two explicitly reviewed journal IDs must be unique, belong to the child,
 * refer to this PO, be live USD journals, and match the exact historic legs.
 */
export function verifyCorrectedSubsidiaryLocal(
  d: SubsidiaryEvidence,
  po: SubsidiaryPo,
  accounts: CorrectionAccounts,
  proof: HistoricalParentProof
) {
  const { gross, purchaseId, childCreditId, asOf } = accounts;
  const { freight, ids } = reviewedCorrectionIds(d, po, gross, proof);
  const local = originalVoucher(d, po.voucherId, po.companyId, "Purchase", gross + freight, asOf);
  assertDuplicateFreightShape(d, po, local, { ...accounts, freight });
  const candidates = ids.map((id) => d.voucherRows.find((v) => v.id === id));
  if (candidates.some((v) => !v)) throw new Error("Reviewed correction journal not captured in baseline");
  const ctx = { d, po, ids, local, asOf };
  const transfer = correctionJournalProof(ctx, gross - freight, childCreditId),
    correction = correctionJournalProof(ctx, freight, purchaseId);
  if (
    transfer.id === correction.id ||
    (transfer.effectiveDate ?? transfer.voucherDate) !== (local.effectiveDate ?? local.voucherDate) ||
    (correction.effectiveDate ?? correction.voucherDate) < (transfer.effectiveDate ?? transfer.voucherDate)
  )
    throw new Error("Original local correction chain dates or identities do not reconcile");
  // Net across all three live vouchers: Purchases Dr gross; old parent Cr
  // gross; original supplier zero. No cash, stock, opening or other legs.
  return { local, localCorrectionVoucherIds: [transfer.id, correction.id] };
}

export function exactVoucherToken(d: SubsidiaryEvidence, v: Evidence["voucherRows"][number], token: string) {
  return (
    exactContainerToken(v.description, token) ||
    d.entries.some(
      (e) => e.voucherId === v.id && e.companyId === v.companyId && exactContainerToken(e.narration, token)
    )
  );
}
export function reviewedCurrentContainer(d: SubsidiaryEvidence, po: Po) {
  const physical = d.physical ?? [];
  const current = physical.find((c) => c.id === po.containerId && c.companyId === po.companyId);
  if (
    !current ||
    !current.containerNumber.trim() ||
    physical.filter((c) => c.containerNumber.trim().toUpperCase() === current.containerNumber.trim().toUpperCase())
      .length !== 1
  )
    throw new Error("Unique original physical container required for reviewed correction");
  return current;
}
/** Existing single reclassification: original child Dr Purchases / Cr supplier,
 * then Dr that supplier / Cr the exact old parent account. No new correction.
 */
export function verifySingleSubsidiaryTransfer(
  d: SubsidiaryEvidence,
  po: Po & { poNumber: string },
  gross: bigint,
  purchaseId: number,
  creditId: number,
  asOf: string,
  proof: HistoricalParentProof
) {
  const current = reviewedCurrentContainer(d, po),
    ids = proof.localCorrectionVoucherIds ?? [];
  if (
    po.freightPaidBy !== "supplier" ||
    po.freightOwnAccountId ||
    po.freightParentAccountId ||
    ids.length !== 1 ||
    !Number.isSafeInteger(ids[0]) ||
    ids[0] <= 0 ||
    ids[0] === po.voucherId ||
    d.pos.some((p) => p.voucherId === ids[0]) ||
    d.parentMarkers.some((m) => m.voucherId === ids[0]) ||
    proof.evidence.trim().length < 8 ||
    proof.evidence.length > 2000
  )
    throw new Error("Reviewed single supplier-to-parent correction is invalid");
  const local = originalVoucher(d, po.voucherId, po.companyId, "Purchase", gross, asOf);
  const correction = originalVoucher(d, ids[0], po.companyId, "Journal", gross, asOf);
  const date = (v: Evidence["voucherRows"][number]) => v.effectiveDate ?? v.voucherDate;
  const identity = (v: Evidence["voucherRows"][number]) =>
    exactVoucherToken(d, v, current.containerNumber) && exactVoucherToken(d, v, po.poNumber);
  if (date(correction) !== date(local) || !identity(local) || !identity(correction))
    throw new Error("Original PO and single correction identity or date differs");
  const candidates = d.voucherRows.filter(
    (v) =>
      v.companyId === po.companyId &&
      v.voucherType === "Journal" &&
      v.currency === "USD" &&
      !v.optional &&
      !v.deletedAt &&
      !v.reversalOfVoucherId &&
      date(v) <= asOf &&
      identity(v) &&
      !d.voucherRows.some((r) => r.reversalOfVoucherId === v.id && !r.deletedAt && !r.optional) &&
      d.entries.some((e) => e.voucherId === v.id && (e.supplierId === po.supplierId || e.ledgerAccountId === creditId))
  );
  if (candidates.length !== 1 || candidates[0].id !== correction.id)
    throw new Error("Single local correction must be unique for original PO and container");
  const exact = (
    v: number,
    debitAccount: number | null,
    debitSupplier: number | null,
    creditAccount: number | null,
    creditSupplier: number | null
  ) => {
    const rows = d.entries.filter((e) => e.voucherId === v);
    return (
      rows.length === 2 &&
      rows.every((e) => e.companyId === po.companyId) &&
      rows.some((e) => e.ledgerAccountId === debitAccount && e.supplierId === debitSupplier && signed(e) === gross) &&
      rows.some((e) => e.ledgerAccountId === creditAccount && e.supplierId === creditSupplier && signed(e) === -gross)
    );
  };
  if (
    !exact(local.id, purchaseId, null, null, po.supplierId) ||
    !exact(correction.id, null, po.supplierId, creditId, null)
  )
    throw new Error("Single local correction does not exactly reclassify the original supplier liability");
  return { local, localCorrectionVoucherIds: [correction.id] };
}
