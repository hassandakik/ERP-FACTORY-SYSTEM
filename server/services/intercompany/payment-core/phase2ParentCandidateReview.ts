/** Phase 2: per-PO original-parent journal candidates. Read-only evidence, never posting authority. */
import type { Documents, Entry, Marker, Po, Voucher } from "./phase2ReviewTypes";
import {
  amount,
  booked,
  cents,
  exactContainerToken,
  legacyParentNumberMatches,
  live,
  signed,
} from "./phase2ReviewMath";

type Container = Documents["physical"][number];
export type ParentJournalCandidate = {
  voucherId: number;
  receivableAccountId: number;
  entryIds: number[];
  recorded: boolean;
  containerEvidence: boolean;
};
export type ParentReviewContext = {
  d: Documents;
  formerParentId: number;
  asOf: string;
  reversed: Set<number>;
  journals: Voucher[];
  entries: Map<number, Entry[]>;
  vouchers: Map<number, Voucher>;
  physical: Map<number, Container>;
};
type PoCostBasis = { gross: bigint; freight: bigint; freightId: number | null };
type JournalSearch = {
  po: Po;
  local: Voucher;
  container: Container;
  key: string;
  markers: Marker[];
  basis: PoCostBasis;
};
type JournalIdentity = { recorded: boolean; containerEvidence: boolean; manualNumber: boolean; legs: Entry[] };
type SignedLeg = { e: Entry; s: bigint };

function resolvedChildDocument(ctx: ParentReviewContext, po: Po, local?: Voucher, container?: Container) {
  if (
    !container ||
    container.companyId !== po.companyId ||
    !local ||
    local.companyId !== po.companyId ||
    local.voucherType !== "Purchase" ||
    !live(local, ctx.asOf, ctx.reversed) ||
    po.currency !== "USD" ||
    local.currency !== "USD"
  )
    return null;
  return { local, container };
}

function poGross(po: Po) {
  return (
    cents(po.itemsTotal) +
    cents(po.freight) +
    cents(po.surcharge) +
    cents(po.fumigation) +
    cents(po.documentCharges) +
    cents(po.otherCharges) -
    cents(po.discount)
  );
}

function unsupportedPoCosts(po: Po, basis: PoCostBasis) {
  const { gross, freight, freightId } = basis;
  return (
    gross <= 0n ||
    freight < 0n ||
    freight >= gross ||
    po.freightOwnAccountId ||
    !["supplier", "parent"].includes(po.freightPaidBy ?? "") ||
    (freight > 0n && !freightId) ||
    (freight === 0n && po.freightParentAccountId !== null)
  );
}

function supportedPoCosts(po: Po, gross: bigint): PoCostBasis {
  const freight = po.freightPaidBy === "parent" ? cents(po.freight) : 0n;
  const freightId = freight > 0n ? po.freightParentAccountId : null;
  if (unsupportedPoCosts(po, { gross, freight, freightId })) throw new Error("Unsupported PO costs");
  return { gross, freight, freightId };
}

function isRecordedParentJournal(ctx: ParentReviewContext, search: JournalSearch, v: Voucher) {
  const { markers, key } = search;
  return (
    markers.length === 1 &&
    markers[0].companyId === ctx.formerParentId &&
    markers[0].voucherId === v.id &&
    markers[0].sourceType === "po-import" &&
    markers[0].idempotencyKey === "infra:po-import:" + key
  );
}

function isManualJournalNumber(d: Documents, v: Voucher, container: Container) {
  return (
    /^JOURNAL-\d+$/.test(v.voucherNumber) &&
    container.status === "OTW" &&
    !container.deleted &&
    !container.offloadDate &&
    d.physical.filter((c) => c.containerNumber.trim().toUpperCase() === container.containerNumber.trim().toUpperCase())
      .length === 1
  );
}

/** Null when the journal cannot belong to this PO; otherwise whether a marker records it. */
function journalRecordedState(ctx: ParentReviewContext, search: JournalSearch, v: Voucher) {
  if (booked(v) !== booked(search.local) || cents(v.totalAmount) !== search.basis.gross) return null;
  const recorded = isRecordedParentJournal(ctx, search, v);
  if (search.markers.length && !recorded) return null;
  if (ctx.d.parentMarkers.some((m) => m.voucherId === v.id && m.sourceId !== search.key)) return null;
  return recorded;
}

function hasContainerEvidence(v: Voucher, legs: Entry[], container: Container) {
  return (
    exactContainerToken(v.description, container.containerNumber) ||
    legs.some((e) => exactContainerToken(e.narration, container.containerNumber))
  );
}

function journalIdentity(ctx: ParentReviewContext, search: JournalSearch, v: Voucher): JournalIdentity | null {
  const recorded = journalRecordedState(ctx, search, v);
  if (recorded === null) return null;
  const { po, container } = search;
  const legs = ctx.entries.get(v.id) ?? [];
  const containerEvidence = hasContainerEvidence(v, legs, container);
  const manualNumber = isManualJournalNumber(ctx.d, v, container);
  if (
    !recorded &&
    (!containerEvidence || (!legacyParentNumberMatches(v.voucherNumber, po.companyId, po.poNumber) && !manualNumber))
  )
    return null;
  if (legs.length !== (search.basis.freightId === null ? 2 : 3) || legs.some((e) => e.companyId !== ctx.formerParentId))
    return null;
  return { recorded, containerEvidence, manualNumber, legs };
}

function receivableDebitAccount(ctx: ParentReviewContext, values: SignedLeg[], gross: bigint) {
  const debit = values.filter((e) => e.s > 0n);
  const ar = debit.length === 1 ? debit[0].e.ledgerAccountId : null;
  if (
    ar === null ||
    debit[0].s !== gross ||
    !ctx.d.ledgerMasters.some(
      (a) =>
        a.id === ar &&
        a.companyId === ctx.formerParentId &&
        a.active &&
        !a.deletedAt &&
        /asset|intercompany/i.test(a.accountType)
    )
  )
    return null;
  return ar;
}

function manualCreditLinked(ctx: ParentReviewContext, po: Po, ar: number) {
  const { d, formerParentId } = ctx;
  const childSettings = d.settings.filter((s) => s.companyId === po.companyId),
    credit = childSettings.length === 1 ? childSettings[0].parentCreditAccountId : null;
  return !(
    !credit ||
    !d.links.some(
      (l) =>
        l.active &&
        ((l.sourceCompanyId === formerParentId &&
          l.sourceLedgerAccountId === ar &&
          l.destCompanyId === po.companyId &&
          l.destLedgerAccountId === credit) ||
          (l.destCompanyId === formerParentId &&
            l.destLedgerAccountId === ar &&
            l.sourceCompanyId === po.companyId &&
            l.sourceLedgerAccountId === credit))
    )
  );
}

function creditSplitMatches(ctx: ParentReviewContext, po: Po, values: SignedLeg[], basis: PoCostBasis) {
  const { gross, freight, freightId } = basis;
  if (!values.some(({ e, s }) => e.supplierId === po.supplierId && s === -(gross - freight))) return false;
  return !(
    freightId !== null &&
    (!ctx.d.ledgerMasters.some(
      (a) => a.id === freightId && a.companyId === ctx.formerParentId && a.active && !a.deletedAt
    ) ||
      !values.some(({ e, s }) => e.ledgerAccountId === freightId && s === -freight))
  );
}

function provenParentJournal(
  ctx: ParentReviewContext,
  search: JournalSearch,
  v: Voucher,
  identity: JournalIdentity
): ParentJournalCandidate | null {
  const { recorded, containerEvidence, manualNumber, legs } = identity;
  const { po } = search;
  const values = legs.map((e) => ({ e, s: signed(e) }));
  const ar = receivableDebitAccount(ctx, values, search.basis.gross);
  if (ar === null) return null;
  if (manualNumber && !recorded && !manualCreditLinked(ctx, po, ar)) return null;
  if (!creditSplitMatches(ctx, po, values, search.basis)) return null;
  // A reused marker key is never definitive. Require the exact
  // container too, then hold any candidate shared across actual POs.
  if (
    recorded &&
    ctx.d.pos.filter((p) => p.companyId === po.companyId && p.poNumber === po.poNumber).length !== 1 &&
    !containerEvidence
  )
    return null;
  return {
    voucherId: v.id,
    receivableAccountId: ar,
    entryIds: legs.map((e) => e.id).sort((a, b) => a - b),
    recorded,
    containerEvidence,
  };
}

function collectParentJournalCandidates(
  ctx: ParentReviewContext,
  search: JournalSearch,
  candidates: ParentJournalCandidate[]
) {
  for (const v of ctx.journals) {
    const identity = journalIdentity(ctx, search, v);
    if (!identity) continue;
    try {
      const candidate = provenParentJournal(ctx, search, v, identity);
      if (candidate) candidates.push(candidate);
    } catch {
      continue;
    }
  }
}

/** Each exact journal candidate is bound to the original PO ID AND container,
 * supplier, date, debit account, and complete credit split. */
export function reviewChildPoParentJournal(ctx: ParentReviewContext, po: Po) {
  const local = po.voucherId === null ? undefined : ctx.vouchers.get(po.voucherId);
  const container = ctx.physical.get(po.containerId);
  const key = po.companyId + ":" + po.poNumber + ":parent-intercompany";
  const markers = ctx.d.parentMarkers.filter((m) => m.sourceId === key);
  const candidates: ParentJournalCandidate[] = [];
  let landed: string | null = null;
  const reasons: string[] = [];
  const child = resolvedChildDocument(ctx, po, local, container);
  if (!child) reasons.push("original-child-document-unresolved");
  else {
    try {
      const gross = poGross(po);
      landed = amount(gross);
      const basis = supportedPoCosts(po, gross);
      collectParentJournalCandidates(ctx, { po, key, markers, basis, ...child }, candidates);
    } catch {
      reasons.push("unresolved-parent-accounting-basis");
    }
  }
  if (candidates.length !== 1)
    reasons.push(candidates.length ? "ambiguous-parent-journal" : "missing-exact-parent-journal");
  return parentReviewRow({ po, container, local, landed, candidates, reasons });
}

function parentReviewRow(row: {
  po: Po;
  container?: Container;
  local?: Voucher;
  landed: string | null;
  candidates: ParentJournalCandidate[];
  reasons: string[];
}) {
  const { po, container, local } = row;
  return {
    poId: po.id,
    companyId: po.companyId,
    poNumber: po.poNumber,
    containerId: po.containerId,
    containerNumber: container?.containerNumber ?? null,
    otw: Boolean(container && container.status === "OTW" && !container.deleted && !container.offloadDate),
    localVoucherId: po.voucherId,
    localVoucherTotal: local?.totalAmount ?? null,
    landed: row.landed,
    candidates: row.candidates,
    heldReasons: row.reasons,
  };
}
