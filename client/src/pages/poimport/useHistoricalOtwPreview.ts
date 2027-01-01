import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { reviewedTestLandedTotal } from "./PropertiesTestCutoverPanel";
import {
  EMPTY_PARENT_PROOF,
  buildHistoricalOtwRequest,
  type HistoricalOtwForm,
  type HistoricalOtwPreview,
  type HistoricalOtwPreviewProps,
  type ParentProof,
  type ParentProofKey,
} from "./HistoricalOtwPreviewTypes";
import { poimportText } from "@/i18n/catalog/poimport";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";

/** Refuses a plan of other companies or other reviews, or one that claims to post. */
function assertPlanMatches({ data }: HistoricalOtwPreview, props: HistoricalOtwPreviewProps) {
  if (
    data.propertiesCompanyId !== props.companyId ||
    data.erpCompanyId !== props.erpCompanyId ||
    data.baselineDigest !== props.baselineDigest ||
    data.supplierPlanDigest !== props.supplierPlanDigest ||
    data.postingAuthorized !== false
  )
    throw new Error(poimportText("poimport.supplierOrContainerPlan"));
}

/** Selection, evidence and preview request state of the Phase 4 OTW transfer preview. */
export function useHistoricalOtwPreview(props: HistoricalOtwPreviewProps) {
  const [chosen, setChosen] = useState<number[]>([]);
  const [fullGroup, setFullGroup] = useState(false);
  const [retainedPartnerJson, setRetainedPartnerJson] = useState("[]");
  const [preservePo, setPreservePo] = useState(false);
  const [parentReview, setParentReview] = useState("");
  const [evidence, setEvidence] = useState<Record<number, string>>({});
  const [commonEvidence, setCommonEvidence] = useState("");
  const [parentProof, setParentProof] = useState<Record<number, ParentProof>>({});
  const [stockMappings, setStockMappings] = useState("[]");
  const [page, setPage] = useState(0);
  const [preview, setPreview] = useState<HistoricalOtwPreview | null>(null);
  const [error, setError] = useState("");
  const clearPreview = () => {
    setPreview(null);
    props.onTestReview?.(null);
  };
  /** Applies a state change that invalidates the reviewed preview. */
  const edit =
    <T>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      clearPreview();
    };
  const rows = props.candidates.filter((c) => c.scope === "otw-review" || c.scope === "mixed-or-closed-po");
  const form: HistoricalOtwForm = {
    chosen,
    fullGroup,
    retainedPartnerJson,
    preservePo,
    parentReview,
    evidence,
    parentProof,
    stockMappings,
  };
  const run = useSaveAction({
    mutationFn: async () => {
      const { request, costs } = buildHistoricalOtwRequest(props, rows, form);
      const res = await apiRequest("POST", API + "/historical-otw-preview", {
        erpCompanyId: props.erpCompanyId,
        asOf: props.asOf,
        ...request,
      });
      const result = (await res.json()) as HistoricalOtwPreview;
      assertPlanMatches(result, props);
      return {
        result,
        review: {
          baselineDigest: props.baselineDigest,
          digest: result.digest,
          request,
          fullGroup,
          containerIds: [...chosen],
          landedTotal: reviewedTestLandedTotal(costs),
        },
      };
    },
    onStart: () => {
      setError("");
      clearPreview();
    },
    onSaved: ({ result, review }) => {
      setPreview(result);
      props.onTestReview?.(review);
    },
    errorTitle: shownOnScreen,
    onFailed: (e) => setError(e.message ?? ""),
  });
  return {
    form,
    commonEvidence,
    setCommonEvidence,
    page,
    setPage,
    preview,
    error,
    rows,
    pageRows: rows.slice(page * 50, (page + 1) * 50),
    run,
    invalid: chosen.some(
      (id) => !rows.find((c) => c.containerId === id)?.cost || (evidence[id] ?? "").trim().length < 8
    ),
    setChosen: edit(setChosen),
    toggle: (id: number) => {
      clearPreview();
      setChosen((old) => (old.includes(id) ? old.filter((x) => x !== id) : old.length < 200 ? [...old, id] : old));
    },
    setFullGroup: edit(setFullGroup),
    setRetainedPartnerJson: edit(setRetainedPartnerJson),
    setPreservePo: edit(setPreservePo),
    setParentReview: edit(setParentReview),
    setStockMappings: edit(setStockMappings),
    applyCommonEvidence: () => {
      setEvidence((old) => ({ ...old, ...Object.fromEntries(chosen.map((id) => [id, commonEvidence.trim()])) }));
      clearPreview();
    },
    setContainerEvidence: (id: number, value: string) => {
      setEvidence((old) => ({ ...old, [id]: value }));
      clearPreview();
    },
    updateParent: (id: number, key: ParentProofKey, value: string) => {
      setParentProof((old) => ({ ...old, [id]: { ...(old[id] ?? EMPTY_PARENT_PROOF), [key]: value } }));
      clearPreview();
    },
  };
}

export type HistoricalOtwPreviewState = ReturnType<typeof useHistoricalOtwPreview>;
