// Derived review data for PropertiesQuickCutoverReview: company groups, supplier
// proposals and the exception containers shown for the captured baseline.
import type { ClientErrorLike } from "@/lib/clientError";
import { apiRequest } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import {
  keyFor,
  type Baseline,
  type Company,
  type Draft,
  type QuickCutoverProps,
  type Result,
  type Supplier,
} from "./propertiesQuickCutoverModel";
import type { PartnerProposal } from "./propertiesQuickCutoverPreview";
import { poimportText } from "@/i18n/catalog/poimport";

type BaselineData = Baseline["data"];

function isZeroPartnerHold(s: Supplier, ids: number[], excluded: Company[]) {
  return (
    s.proposedAction === "hold" &&
    s.active &&
    !s.deleted &&
    s.signedClosing !== null &&
    /^-?0(?:\.0+)?$/.test(s.signedClosing) &&
    !s.financialHolds.length &&
    ids.length === 1 &&
    excluded.some((c) => c.id === ids[0] && c.active && c.companyType === "supplier_partner")
  );
}

function partnerProposalsFor(suppliers: Supplier[], excluded: Company[]): PartnerProposal[] {
  return suppliers.flatMap((s) => {
    const ids = [...new Set([...s.partnerCompanyIds, ...s.partnerJournalCompanyIds])];
    return isZeroPartnerHold(s, ids, excluded) ? [{ supplier: s, partnerId: ids[0] }] : [];
  });
}

function companyGroups(data: BaselineData | undefined, props: QuickCutoverProps) {
  const children =
    data?.topology.filter((c) => c.parentCompanyId === props.erpCompanyId && c.id !== props.companyId) ?? [];
  const purchasing = children.filter((c) => c.active && c.companyType === "erp" && c.baseCurrency === "USD");
  const excluded = children.filter((c) => !purchasing.some((x) => x.id === c.id));
  return { children, purchasing, excluded };
}

function exceptionContainers({
  data,
  props,
  draft,
  extra,
  result,
}: {
  data: BaselineData | undefined;
  props: QuickCutoverProps;
  draft: Draft;
  extra: string[];
  result: Result | null;
}) {
  const exceptionCandidates = (data?.containers ?? []).filter((c) => c.companyId !== props.erpCompanyId);
  const heldParentIds = new Set(
    data?.phase2Review.parentReview.filter((p) => p.otw && p.status === "held").map((p) => p.containerId) ?? []
  );
  const visibleExceptions = exceptionCandidates.filter(
    (c) =>
      heldParentIds.has(c.containerId) ||
      extra.includes(keyFor(c)) ||
      !!draft.proofs[keyFor(c)] ||
      result?.preview.heldContainers.some((h) => h.containerId === c.containerId)
  );
  return { exceptionCandidates, visibleExceptions };
}

/** Everything the review shows that is computed from the captured baseline and the draft. */
export function deriveQuickCutoverReview(input: {
  data: BaselineData | undefined;
  props: QuickCutoverProps;
  draft: Draft;
  extra: string[];
  result: Result | null;
}) {
  const { data, props, draft } = input;
  const { children, purchasing, excluded } = companyGroups(data, props);
  const suppliers = data?.phase2Review.supplierReview ?? [];
  const partnerProposals = partnerProposalsFor(suppliers, excluded);
  const retained = partnerProposals.filter((p) => draft.retained[String(p.supplier.sourceSupplierId)] !== false);
  const unresolvedSupplierProposals = suppliers.filter(
    (s) =>
      s.proposedAction === "hold" &&
      !data?.internalSupplierIds.includes(s.sourceSupplierId) &&
      !s.deleted &&
      !retained.some((r) => r.supplier.sourceSupplierId === s.sourceSupplierId)
  );
  return {
    children,
    purchasing,
    excluded,
    suppliers,
    partnerProposals,
    retained,
    unresolvedSupplierProposals,
    ...exceptionContainers(input),
  };
}

/** Reads one compact baseline and refuses one for another company, date or a posting-authorized snapshot. */
export async function fetchCutoverBaseline(props: QuickCutoverProps, asOf: string): Promise<Baseline> {
  const response = await apiRequest(
    "GET",
    API + "/cutover-baseline?erpCompanyId=" + props.erpCompanyId + "&asOf=" + encodeURIComponent(asOf) + "&compact=1",
    undefined,
    false,
    180000
  );
  const b = (await response.json()) as Baseline;
  if (
    b.data.propertiesCompanyId !== props.companyId ||
    b.data.erpCompanyId !== props.erpCompanyId ||
    b.data.asOf !== asOf ||
    b.data.postingAuthorized !== false
  )
    throw new Error(poimportText("poimport.unexpectedCompanyOrAudit"));
  if (!b.data.summary.isFormerParent) throw new Error(poimportText("poimport.chooseTheCurrentGlobal"));
  return b;
}

export function previewConflictMessage(e: ClientErrorLike & { status?: number }) {
  const message = e.message ?? "";
  if (e.status !== 409) return message;
  return e.code ? `${e.code}: ${message}` : poimportText("poimport.reviewConflict", { message });
}

export function reviewReadyToVerify({
  busy,
  attested,
  draft,
  data,
  unresolvedSupplierProposals,
}: {
  busy: boolean;
  attested: boolean;
  draft: Draft;
  data: BaselineData;
  unresolvedSupplierProposals: Supplier[];
}) {
  return !(
    busy ||
    !attested ||
    draft.reviewEvidence.trim().length < 8 ||
    draft.reason.trim().length < 10 ||
    !data.containers.length ||
    !!unresolvedSupplierProposals.length
  );
}
