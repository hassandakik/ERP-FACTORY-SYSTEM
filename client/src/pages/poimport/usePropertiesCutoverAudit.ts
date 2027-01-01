import { useState } from "react";
import { apiRequest, getAppDate } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import type { TestOtwReview, TestParentReview } from "./PropertiesTestCutoverPanel";
import type { CutoverBaseline, CutoverMapping, CutoverPreview } from "./PropertiesCutoverAuditTypes";
import { poimportText } from "@/i18n/catalog/poimport";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";

type FrozenReview = { digest: string; data: unknown };

function phase2FreezeRequest(baseline: CutoverBaseline, draft: Record<number, CutoverMapping>, erpCompanyId: number) {
  const review = baseline.data.phase2Review;
  return {
    erpCompanyId,
    asOf: baseline.data.asOf,
    baselineDigest: baseline.digest,
    mappings: Object.values(draft),
    parentReviews: review.parentReview.map((p) => ({
      poId: p.poId,
      action: p.status === "held" ? "hold" : "retain-proof",
      voucherId: p.status === "held" ? null : p.parentVoucherId,
      receivableAccountId: p.status === "held" ? null : p.parentReceivableAccountId,
      evidence:
        p.status === "held"
          ? p.heldReasons.join("; ")
          : "Unique original journal evidence in baseline " + baseline.digest,
    })),
    creditReviews: review.creditReview.map((p) => ({
      companyId: p.companyId,
      action: p.heldReasons.length ? "hold" : "retain-pair",
      receivableAccountId: p.heldReasons.length ? null : p.originalParentReceivableAccountId,
      evidence: p.heldReasons.length
        ? p.heldReasons.join("; ")
        : "Original account links and journal evidence in baseline " + baseline.digest,
    })),
  };
}

function nextDraft(old: Record<number, CutoverMapping>, id: number, action: string) {
  const next = { ...old };
  if (!action) {
    delete next[id];
    return next;
  }
  next[id] = {
    sourceSupplierId: id,
    action: action === "create" || action === "hold" ? action : "merge",
    targetSupplierId: action.startsWith("merge:") ? Number(action.slice(6)) : null,
    evidence: old[id]?.evidence ?? "",
  };
  return next;
}

function proposalDraft(baseline: CutoverBaseline): Record<number, CutoverMapping> {
  return Object.fromEntries(
    baseline.data.phase2Review.supplierReview.map((r) => [
      r.sourceSupplierId,
      {
        sourceSupplierId: r.sourceSupplierId,
        action: r.proposedAction,
        targetSupplierId: null,
        evidence: [r.evidence, ...r.identityReviewReasons, ...r.financialHolds].join("; "),
      },
    ])
  );
}

async function captureCutoverBaseline(companyId: number, erpCompanyId: number, asOf: string) {
  const response = await apiRequest(
    "GET",
    `${API}/cutover-baseline?erpCompanyId=${erpCompanyId}&asOf=${encodeURIComponent(asOf)}`
  );
  const result = (await response.json()) as CutoverBaseline;
  if (
    result.data.propertiesCompanyId !== companyId ||
    result.data.erpCompanyId !== erpCompanyId ||
    result.data.asOf !== asOf
  ) {
    throw new Error(poimportText("poimport.companyOrAuditDate"));
  }
  return result;
}

async function verifyCutoverMapping(
  erpCompanyId: number,
  baseline: CutoverBaseline | null,
  draft: Record<number, CutoverMapping>
) {
  if (!baseline) throw new Error(poimportText("poimport.captureABaselineFirst"));
  const response = await apiRequest("POST", `${API}/cutover-mapping-preview`, {
    erpCompanyId,
    asOf: baseline.data.asOf,
    baselineDigest: baseline.digest,
    mappings: Object.values(draft),
  });
  const result = (await response.json()) as CutoverPreview;
  if (result.data.baselineDigest !== baseline.digest || result.data.postingAuthorized !== false)
    throw new Error(poimportText("poimport.unexpectedPreview"));
  return result;
}

async function freezePhase2Review(
  erpCompanyId: number,
  baseline: CutoverBaseline | null,
  draft: Record<number, CutoverMapping>,
  reviewAttested: boolean,
  preview: CutoverPreview | null
) {
  if (!baseline || !reviewAttested || !preview || preview.data.unresolvedSourceSupplierIds.length)
    throw new Error(poimportText("poimport.reviewEveryDispositionBefore"));
  const response = await apiRequest(
    "POST",
    `${API}/phase2-review-freeze`,
    phase2FreezeRequest(baseline, draft, erpCompanyId)
  );
  const result = await response.json();
  if (
    result.data?.baselineDigest !== baseline.digest ||
    result.data?.financialPostingAuthorized !== false ||
    result.data?.productionActivationAuthorized !== false
  )
    throw new Error(poimportText("poimport.unexpectedFrozenReview"));
  return result as FrozenReview;
}

/** State and evidence requests of the detailed Phase 2 cutover audit. */
export function usePropertiesCutoverAudit(companyId: number, erpCompanyId: number) {
  const [asOf, setAsOf] = useState(getAppDate());
  const [baseline, setBaseline] = useState<CutoverBaseline | null>(null);
  const [draft, setDraft] = useState<Record<number, CutoverMapping>>({});
  const [preview, setPreview] = useState<CutoverPreview | null>(null);
  const [error, setError] = useState("");
  const [reviewAttested, setReviewAttested] = useState(false);
  const [frozenReview, setFrozenReview] = useState<FrozenReview | null>(null);
  const [otwReview, setOtwReview] = useState<TestOtwReview | null>(null);
  const [parentReview, setParentReview] = useState<TestParentReview | null>(null);
  const clearReviewed = () => {
    setPreview(null);
    setOtwReview(null);
    setFrozenReview(null);
    setReviewAttested(false);
  };
  const resetForBaseline = () => {
    setBaseline(null);
    setDraft({});
    setPreview(null);
    setOtwReview(null);
    setParentReview(null);
    setFrozenReview(null);
    setReviewAttested(false);
  };
  const capture = useSaveAction({
    mutationFn: () => captureCutoverBaseline(companyId, erpCompanyId, asOf),
    onStart: () => {
      setError("");
      resetForBaseline();
    },
    onSaved: (captured) => setBaseline(captured),
    errorTitle: shownOnScreen,
    onFailed: (e) => setError(e.message ?? ""),
  });
  const verify = useSaveAction({
    mutationFn: () => verifyCutoverMapping(erpCompanyId, baseline, draft),
    onStart: () => {
      setError("");
      setPreview(null);
      setOtwReview(null);
      setFrozenReview(null);
    },
    onSaved: (verified) => setPreview(verified),
    errorTitle: shownOnScreen,
    onFailed: (e) => setError(e.message ?? ""),
  });
  const freeze = useSaveAction({
    mutationFn: () => freezePhase2Review(erpCompanyId, baseline, draft, reviewAttested, preview),
    onStart: () => {
      setError("");
      setFrozenReview(null);
    },
    onSaved: (frozen) => setFrozenReview(frozen),
    errorTitle: shownOnScreen,
    onFailed: (e) => setError(e.message ?? ""),
  });
  return {
    asOf,
    changeAsOf: (value: string) => {
      setAsOf(value);
      resetForBaseline();
    },
    baseline,
    draft,
    preview,
    error,
    reviewAttested,
    attestReview: (checked: boolean) => {
      setReviewAttested(checked);
      setFrozenReview(null);
    },
    frozenReview,
    otwReview,
    setOtwReview,
    parentReview,
    setParentReview,
    capture,
    verify,
    freeze,
    busy: capture.isPending || verify.isPending || freeze.isPending,
    setMapping: (id: number, action: string) => {
      clearReviewed();
      setDraft((old) => nextDraft(old, id, action));
    },
    setEvidence: (id: number, evidence: string) => {
      clearReviewed();
      setDraft((old) => ({ ...old, [id]: { ...old[id], evidence } }));
    },
    loadProposals: (value: CutoverBaseline) => {
      setDraft(proposalDraft(value));
      clearReviewed();
    },
  };
}

export type PropertiesCutoverAuditState = ReturnType<typeof usePropertiesCutoverAudit>;
