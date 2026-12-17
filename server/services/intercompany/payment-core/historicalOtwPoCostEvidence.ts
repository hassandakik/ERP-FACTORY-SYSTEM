import { exactAmount } from "./cutoverAuditCore";
import { type CutoverBaseline } from "./supplierTransferPlan";
import { verifyLegacySubsidiaryPurchase, type HistoricalParentProof } from "./historicalPeriodicPurchaseEvidence";
import { exactContainerToken } from "./phase2ReviewEvidence";

const chargeKeys = ["freight", "surcharge", "fumigation", "documentCharges", "discount", "otherCharges"] as const;
type Docs = CutoverBaseline["data"]["documents"];
type Phase2Parent = CutoverBaseline["data"]["phase2Review"]["parentReview"][number];

export function exactHistoricalPoCost(po: Pick<Docs["pos"][number], "itemsTotal" | (typeof chargeKeys)[number]>) {
  const goods = exactAmount(po.itemsTotal ?? "0");
  let charges = exactAmount("0");
  for (const key of chargeKeys) {
    const amount = exactAmount(po[key] ?? "0");
    if (amount.lt(0) || !amount.eq(amount.toDecimalPlaces(2))) throw new Error("Unsupported signed PO charge");
    charges = key === "discount" ? charges.minus(amount) : charges.plus(amount);
  }
  const total = goods.plus(charges);
  if (!goods.gt(0) || !total.gt(0) || !goods.eq(goods.toDecimalPlaces(2)) || !total.eq(total.toDecimalPlaces(2)))
    throw new Error("Invalid original landed cost");
  return { goods: goods.toFixed(2), charges: charges.toFixed(2), landed: total.toFixed(2) };
}

/** Candidate selection only; the accounting verifier still independently
 * checks the exact original purchase, parent journal and correction legs.
 * A reused PO reference is not an identity without the actual container. */
export function historicalParentProofProposal(
  d: Docs,
  po: Docs["pos"][number],
  row: Phase2Parent | undefined,
  former: number,
  landed: string,
  asOf: string,
  review: string
): HistoricalParentProof | null {
  if (
    !row ||
    row.status === "held" ||
    row.poId !== po.id ||
    row.companyId !== po.companyId ||
    row.originalParentCompanyId !== former ||
    row.parentVoucherId === null ||
    row.parentReceivableAccountId === null ||
    row.candidates.length !== 1 ||
    !row.candidates[0].containerEvidence ||
    row.landed !== landed
  )
    return null;
  const base = { voucherId: row.parentVoucherId, receivableAccountId: row.parentReceivableAccountId, evidence: review };
  if (!row.localCorrectionReviewRequired) {
    try {
      verifyLegacySubsidiaryPurchase(d, po, former, landed, asOf, base, row);
      return base;
    } catch {
      return null;
    }
  }
  if (!row.containerNumber) return null;
  const token = row.containerNumber;
  const journals = d.voucherRows.filter(
    (v) =>
      v.companyId === po.companyId &&
      v.voucherType === "Journal" &&
      v.currency === "USD" &&
      !v.deletedAt &&
      !v.optional &&
      (v.effectiveDate ?? v.voucherDate) <= asOf &&
      (exactContainerToken(v.description, token) ||
        d.entries.some(
          (e) => e.voucherId === v.id && e.companyId === po.companyId && exactContainerToken(e.narration, token)
        ))
  );
  if (journals.length > 40) return null;
  const valid: HistoricalParentProof[] = [];
  for (let i = 0; i < journals.length; i++)
    for (let j = i + 1; j < journals.length; j++) {
      const candidate = { ...base, localCorrectionVoucherIds: [journals[i].id, journals[j].id] };
      try {
        const proof = verifyLegacySubsidiaryPurchase(d, po, former, landed, asOf, candidate, row);
        valid.push({ ...candidate, localCorrectionVoucherIds: proof.localCorrectionVoucherIds });
      } catch {
        continue;
      }
    }
  return valid.length === 1 ? valid[0] : null;
}
