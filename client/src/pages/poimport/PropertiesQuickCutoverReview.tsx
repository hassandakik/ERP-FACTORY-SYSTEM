import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { getAppDate } from "@/lib/queryClient";
import { PropertiesTestCutoverPanel } from "./PropertiesTestCutoverPanel";
import {
  loadDraft,
  storageKey,
  type Baseline,
  type Draft,
  type QuickCutoverProps as Props,
  type Result,
} from "./propertiesQuickCutoverModel";
import { runQuickCutoverPreview } from "./propertiesQuickCutoverPreview";
import {
  QuickCutoverEvidenceDetails,
  QuickCutoverExceptions,
  QuickCutoverPreviewSummary,
} from "./PropertiesQuickCutoverSections";
import {
  deriveQuickCutoverReview,
  fetchCutoverBaseline,
  previewConflictMessage,
  reviewReadyToVerify,
} from "./propertiesQuickCutoverReviewData";
import {
  QuickCutoverAttestation,
  QuickCutoverBaselineSummary,
  QuickCutoverGroupReview,
  QuickCutoverToolbar,
} from "./PropertiesQuickCutoverControls";

export { parseQuickCutoverDraft } from "./propertiesQuickCutoverModel";

export function PropertiesQuickCutoverReview(props: Props) {
  const [asOf, setAsOf] = useState(getAppDate());
  const [draft, setDraft] = useState<Draft>(() => loadDraft(props));
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [attested, setAttested] = useState(false);
  const [extra, setExtra] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [saveWarning, setSaveWarning] = useState(false);
  const draftStorageKey = storageKey(props);
  useEffect(() => {
    try {
      sessionStorage.setItem(draftStorageKey, JSON.stringify(draft));
      setSaveWarning(false);
    } catch {
      setSaveWarning(true);
    }
  }, [draft, draftStorageKey]);
  const invalidate = () => {
    setResult(null);
    setAttested(false);
    setError("");
  };
  const edit = (patch: Partial<Draft>) => {
    invalidate();
    setDraft((old) => ({ ...old, ...patch }));
  };
  const data = baseline?.data;
  const name = (id: number) => data?.topology.find((c) => c.id === id)?.name ?? "#" + id;
  const {
    children,
    purchasing,
    excluded,
    suppliers,
    partnerProposals,
    retained,
    unresolvedSupplierProposals,
    exceptionCandidates,
    visibleExceptions,
  } = deriveQuickCutoverReview({ data, props, draft, extra, result });
  const capture = useMutation({
    mutationFn: () => fetchCutoverBaseline(props, asOf),
    onMutate: () => {
      invalidate();
      setBaseline(null);
      setExtra([]);
    },
    onSuccess: setBaseline,
    onError: (e: Error) => setError(e.message),
  });
  const preview = useMutation({
    mutationFn: async (): Promise<Result> =>
      await runQuickCutoverPreview({
        erpCompanyId: props.erpCompanyId,
        baseline,
        data,
        attested,
        draft,
        suppliers,
        unresolvedSupplierProposals,
        retained,
        children,
        purchasing,
        name,
      }),
    onMutate: () => {
      setResult(null);
      setError("");
    },
    onSuccess: setResult,
    onError: (e: Error & { status?: number; code?: string }) => {
      if (e.status === 409 && e.code === "PROPERTIES_CUTOVER_BASELINE_STALE") {
        setBaseline(null);
        setAttested(false);
        setError(
          e.message +
            " Your entered notes and exceptions are still in the draft. Capture fresh evidence and re-attest before verifying again."
        );
      } else {
        setError(previewConflictMessage(e));
      }
    },
  });
  const busy = capture.isPending || preview.isPending;
  const v = result?.preview;
  const clear =
    !!v && !v.heldContainers.length && !v.groupHolds.length && !v.parentHolds.length && !v.heldSupplierIds.length;
  return (
    <section
      id="properties-quick-review"
      className="space-y-4 rounded-md border p-4 scroll-mt-24"
      data-testid="properties-quick-cutover"
    >
      <h3 className="font-semibold">Existing OTW transfer — quick review</h3>
      <p className="text-sm text-muted-foreground">
        One complete fresh baseline, one combined review, one explicit isolated-test transfer. Original accounting and
        received POs stay protected. Saved inputs are drafts, not approvals.
      </p>
      <QuickCutoverToolbar
        props={props}
        asOf={asOf}
        setAsOf={setAsOf}
        busy={busy}
        capturePending={capture.isPending}
        onCapture={() => capture.mutate()}
        draft={draft}
        setDraft={setDraft}
        setBaseline={setBaseline}
        setExtra={setExtra}
        setError={setError}
        invalidate={invalidate}
      />
      <p className="text-xs text-muted-foreground">
        {saveWarning
          ? "Browser draft storage is unavailable; use Save draft file."
          : "Draft inputs are saved in this browser tab. A reload requires a fresh capture and approval, but not retyping."}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
      {data && baseline && (
        <>
          <QuickCutoverBaselineSummary data={data} suppliers={suppliers} retained={retained} />
          <QuickCutoverGroupReview
            props={props}
            name={name}
            purchasing={purchasing}
            excluded={excluded}
            partnerProposals={partnerProposals}
            unresolvedSupplierProposals={unresolvedSupplierProposals}
            draft={draft}
            busy={busy}
            edit={edit}
          />
          <QuickCutoverEvidenceDetails baseline={baseline} data={data} suppliers={suppliers} name={name} />
          <QuickCutoverExceptions
            draft={draft}
            busy={busy}
            visibleExceptions={visibleExceptions}
            exceptionCandidates={exceptionCandidates}
            name={name}
            edit={edit}
            setExtra={setExtra}
          />
          <QuickCutoverAttestation
            draft={draft}
            busy={busy}
            edit={edit}
            attested={attested}
            onAttestedChange={(checked) => {
              setAttested(checked);
              setResult(null);
            }}
            canVerify={reviewReadyToVerify({ busy, attested, draft, data, unresolvedSupplierProposals })}
            previewPending={preview.isPending}
            onVerify={() => preview.mutate()}
          />
          {v && <QuickCutoverPreviewSummary v={v} clear={clear} />}
        </>
      )}
      <PropertiesTestCutoverPanel
        compactMode
        erpCompanyId={props.erpCompanyId}
        asOf={asOf}
        baselineDigest={baseline?.digest}
        otw={clear && result ? result.otw : null}
        parent={clear && result ? result.parent : null}
        phase2Frozen={!!v}
        mappingVerified={!!v}
      />
    </section>
  );
}
