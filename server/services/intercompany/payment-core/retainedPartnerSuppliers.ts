import { supplierCents } from "../supplierTransferReconciliation";
export type RetainedPartnerDecision = { sourceSupplierId: number; partnerCompanyId: number; evidence: string };
type Candidate = {
  sourceSupplierId: number;
  companyId: number;
  active: boolean;
  deleted: boolean;
  signedBalance: string;
  balances: readonly {
    canonical: string;
    recomputed: string;
    byCurrency: readonly { currency: string; debit: string; credit: string }[];
  }[];
  verifiedPartnerCompanyIds: readonly number[];
  outstandingPoIds: readonly number[];
  mappingAction: string;
  heldReasons: readonly string[];
};
type Company = { id: number; active: boolean; companyType: string; parentCompanyId: number | null };
/** Retention is not a waiver of a financial hold. It is an explicit
 * exception for a settled, separately operating supplier partner's history.
 * Default remains transfer all external identities. */
export function reviewRetainedPartnerSuppliers(input: {
  ownerCompanyId: number;
  fullGroup: boolean;
  decisions: readonly RetainedPartnerDecision[];
  candidates: readonly Candidate[];
  companies: readonly Company[];
}) {
  if (input.decisions.length && !input.fullGroup)
    throw new Error("Partner retention requires the full reviewed group scope");
  const seen = new Set<number>();
  return [...input.decisions]
    .sort((a, b) => a.sourceSupplierId - b.sourceSupplierId)
    .map((d) => {
      validateSourceSupplier(d, seen);
      const row = input.candidates.find((c) => c.sourceSupplierId === d.sourceSupplierId),
        partner = input.companies.find((c) => c.id === d.partnerCompanyId);
      if (
        !row ||
        row.companyId !== input.ownerCompanyId ||
        !row.active ||
        row.deleted ||
        !partner ||
        !partner.active ||
        partner.companyType !== "supplier_partner" ||
        partner.parentCompanyId !== input.ownerCompanyId ||
        !row.verifiedPartnerCompanyIds.includes(partner.id) ||
        row.mappingAction !== "hold" ||
        row.outstandingPoIds.length ||
        row.heldReasons.some((r) => r !== "operator-hold") ||
        supplierCents(row.signedBalance) !== 0n ||
        !row.balances.length ||
        row.balances.some(
          (b) =>
            supplierCents(b.canonical) !== 0n ||
            supplierCents(b.recomputed) !== 0n ||
            b.byCurrency.some((c) => c.currency !== "USD" && supplierCents(c.debit) !== supplierCents(c.credit))
        )
      )
        throw new Error(
          "Partner retention requires zero reconciled balances in every company, no outstanding PO, and verified separate partner history: " +
            d.sourceSupplierId
        );
      return { ...d, evidence: d.evidence.trim(), signedBalance: "0.00", financialPostingRequired: false as const };
    });
}

function validateSourceSupplier(d: RetainedPartnerDecision, seen: Set<number>) {
  if (
    !Number.isSafeInteger(d.sourceSupplierId) ||
    d.sourceSupplierId <= 0 ||
    seen.has(d.sourceSupplierId) ||
    typeof d.evidence !== "string" ||
    d.evidence.trim().length < 8 ||
    d.evidence.length > 2000
  )
    throw new Error("Invalid or repeated partner supplier retention decision");
  seen.add(d.sourceSupplierId);
}
