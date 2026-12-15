/** Phase 2: read-only identity and original-parent evidence, never posting authority. */
import { type Entry, type Documents, type Balance } from "./phase2ReviewTypes";
import { norm, cents, live, booked, exactContainerToken, legacyParentNumberMatches } from "./phase2ReviewMath";

import { reviewChildPoParentJournal } from "./phase2ParentJournalCandidates";

export { exactContainerToken, legacyParentNumberMatches };

/** Each exact journal candidate is bound to the original PO ID AND container,
 * supplier, date, debit account, and complete credit split. Reused PO numbers
 * can be disambiguated for review; repeated or conflicting vouchers are held.
 * Historical correction chains are explicitly a later financial verification.
 */
export function buildPhase2ParentReview(d: Documents, formerParentId: number, asOf: string) {
  const owners = new Map(d.supplierMasters.map((s) => [s.id, s.companyId]));
  const vouchers = new Map(d.voucherRows.map((v) => [v.id, v]));
  const physical = new Map(d.physical.map((c) => [c.id, c]));
  const entries = new Map<number, Entry[]>();
  for (const e of d.entries) {
    const group = entries.get(e.voucherId) ?? [];
    group.push(e);
    entries.set(e.voucherId, group);
  }
  const reversed = new Set(
    d.voucherRows.flatMap((v) =>
      !v.optional && !v.deletedAt && booked(v) <= asOf && v.reversalOfVoucherId !== null ? [v.reversalOfVoucherId] : []
    )
  );
  const journals = d.voucherRows.filter(
    (v) =>
      v.companyId === formerParentId && v.voucherType === "Journal" && v.currency === "USD" && live(v, asOf, reversed)
  );
  const ctx = { d, formerParentId, asOf, reversed, journals, entries, vouchers, physical };
  const rows = d.pos
    .filter((p) => p.companyId !== formerParentId && owners.get(p.supplierId) === formerParentId)
    .map((po) => reviewChildPoParentJournal(ctx, po))
    .sort((a, b) => a.poId - b.poId);
  const counts = new Map<number, number>();
  for (const row of rows) for (const c of row.candidates) counts.set(c.voucherId, (counts.get(c.voucherId) ?? 0) + 1);
  return rows.map((row) => {
    if (row.candidates.some((c) => (counts.get(c.voucherId) ?? 0) > 1)) row.heldReasons.push("shared-parent-journal");
    const proof = row.heldReasons.length === 0 ? row.candidates[0] : null;
    return {
      ...row,
      status: proof ? (proof.recorded ? "matched-recorded" : "matched-legacy") : "held",
      originalParentCompanyId: proof ? formerParentId : null,
      parentVoucherId: proof?.voucherId ?? null,
      parentReceivableAccountId: proof?.receivableAccountId ?? null,
      localCorrectionReviewRequired:
        row.localVoucherTotal !== null &&
        row.landed !== null &&
        row.localVoucherTotal !== row.landed &&
        (() => {
          try {
            return cents(row.localVoucherTotal) !== cents(row.landed);
          } catch {
            return true;
          }
        })(),
      reviewOnly: true as const,
    };
  });
}

export function buildPhase2SupplierReview(
  d: Documents,
  balances: readonly Balance[],
  sourceId: number,
  targetId: number,
  companyTypes: ReadonlyMap<number, string>,
  internalSupplierIds: readonly number[],
  companyNames: ReadonlyMap<number, string> = new Map()
) {
  const source = d.supplierMasters.filter((s) => s.companyId === sourceId).sort((a, b) => a.id - b.id);
  const target = d.supplierMasters.filter((s) => s.companyId === targetId);
  const byId = new Map(balances.map((b) => [b.supplierId, b]));
  const internal = new Set(internalSupplierIds);
  return source.map((s) => {
    const b = byId.get(s.id);
    const reasons: string[] = [];
    const relatedPos = d.pos.filter((p) => p.supplierId === s.id);
    const partnerCompanyIds = [
      ...new Set(
        relatedPos.filter((p) => companyTypes.get(p.companyId) === "supplier_partner").map((p) => p.companyId)
      ),
    ].sort((a, b) => a - b);
    // A settled legacy partner sales ledger may have no PO. Flag only where
    // the immutable voucher text explicitly identifies a configured partner
    // and the supplier has the same code/name token, not by name alone.
    const partnerJournalCompanyIds = [...companyTypes]
      .filter(([, type]) => type === "supplier_partner")
      .flatMap(([id]) => {
        const name = companyNames.get(id) ?? "";
        const tokens = name.split(/[^A-Za-z0-9]+/).filter((t) => t.length >= 2);
        const token = tokens[0] ?? "";
        if (!token || !exactContainerToken(s.code + " " + s.name, token)) return [];
        return d.entries.some((e) => e.supplierId === s.id && exactContainerToken(e.narration, token)) ? [id] : [];
      })
      .sort((a, b) => a - b);
    if (!s.active || s.deleted) reasons.push("inactive-or-deleted-master");
    if (internal.has(s.id)) reasons.push("configured-internal-trade-supplier");
    if (partnerCompanyIds.length || partnerJournalCompanyIds.length) reasons.push("supplier-partner-history-review");
    if (!b) reasons.push("missing-signed-balance");
    if (target.some((t) => norm(t.code) === norm(s.code) || norm(t.name) === norm(s.name)) || b?.matchCandidates.length)
      reasons.push("target-identity-review");
    if (source.some((t) => t.id !== s.id && (norm(t.code) === norm(s.code) || norm(t.name) === norm(s.name))))
      reasons.push("source-identity-collision");
    const financialHolds: string[] = [];
    if (b?.balanceByPostingCompany.some((r) => r.companyId !== sourceId && cents(r.canonical) !== 0n))
      financialHolds.push("foreign-company-balance");
    if (
      b?.balanceByPostingCompany.some((r) =>
        r.byCurrency.some(
          (c) =>
            c.currency !== "USD" &&
            (() => {
              try {
                return cents(c.debit) !== cents(c.credit);
              } catch {
                return true;
              }
            })()
        )
      )
    )
      financialHolds.push("native-exposure");
    const proposedAction = reasons.length ? ("hold" as const) : ("create" as const);
    return {
      sourceSupplierId: s.id,
      sourceCode: s.code,
      sourceName: s.name,
      active: s.active,
      deleted: s.deleted,
      signedClosing: b?.total ?? null,
      relatedPoCount: relatedPos.length,
      partnerCompanyIds,
      partnerJournalCompanyIds,
      targetCandidateIds: b?.matchCandidates.map((c) => c.supplierId) ?? [],
      proposedAction,
      proposedTargetSupplierId: null,
      identityReviewReasons: reasons,
      financialHolds,
      evidence:
        "Preserve original supplier ID #" +
        s.id +
        " / company #" +
        sourceId +
        "; no automatic source-source merge. Destination master inventory checked.",
      approvalRequired: true as const,
    };
  });
}
export function buildPhase2CreditReview(
  d: Documents,
  formerParentId: number,
  childIds: readonly number[],
  parents: ReturnType<typeof buildPhase2ParentReview>
) {
  return [...new Set(childIds)]
    .sort((a, b) => a - b)
    .map((companyId) => {
      const settings = d.settings.filter((s) => s.companyId === companyId);
      const childCreditAccountId = settings.length === 1 ? settings[0].parentCreditAccountId : null;
      const touching = d.links.filter(
        (l) =>
          l.active &&
          childCreditAccountId !== null &&
          ((l.sourceCompanyId === companyId && l.sourceLedgerAccountId === childCreditAccountId) ||
            (l.destCompanyId === companyId && l.destLedgerAccountId === childCreditAccountId))
      );
      const oldLinks = touching.filter(
        (l) => l.sourceCompanyId === formerParentId || l.destCompanyId === formerParentId
      );
      const linkAccounts = [
        ...new Set(
          oldLinks.map((l) => (l.sourceCompanyId === formerParentId ? l.sourceLedgerAccountId : l.destLedgerAccountId))
        ),
      ];
      const journalAccounts = [
        ...new Set(
          parents.flatMap((p) =>
            p.companyId === companyId && p.parentReceivableAccountId !== null ? [p.parentReceivableAccountId] : []
          )
        ),
      ];
      const ids = [...new Set([...linkAccounts, ...journalAccounts])].sort((a, b) => a - b);
      const reasons: string[] = [];
      if (childCreditAccountId === null) reasons.push("missing-child-credit-setting");
      if (touching.length !== oldLinks.length) reasons.push("different-counterparty-link");
      if (ids.length !== 1) reasons.push("ambiguous-or-missing-parent-receivable");
      const originalParentReceivableAccountId = ids.length === 1 ? ids[0] : null;
      if (
        originalParentReceivableAccountId !== null &&
        !d.ledgerMasters.some(
          (a) =>
            a.id === originalParentReceivableAccountId &&
            a.companyId === formerParentId &&
            a.active &&
            !a.deletedAt &&
            /asset|intercompany/i.test(a.accountType)
        )
      )
        reasons.push("parent-account-unavailable");
      return {
        companyId,
        childCreditAccountId,
        originalParentReceivableAccountId,
        linkIds: oldLinks.map((l) => l.id).sort((a, b) => a - b),
        journalAccountIds: journalAccounts,
        reciprocalSamePair: oldLinks.length > 1 && linkAccounts.length === 1,
        missingDurableLink: oldLinks.length === 0,
        heldReasons: reasons,
        approvalRequired: true as const,
      };
    });
}
