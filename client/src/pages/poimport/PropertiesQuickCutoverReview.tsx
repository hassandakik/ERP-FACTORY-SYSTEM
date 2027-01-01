import { ErrorText } from "@/components/error-help/ErrorText";
import { useEffect, useState } from "react";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";
import type { ClientErrorLike } from "@/lib/clientError";

export { parseQuickCutoverDraft } from "./propertiesQuickCutoverModel";

/** The typed draft, kept in this browser tab. */
function useStoredDraft(props: Props) {
  const [draft, setDraft] = useState<Draft>(() => loadDraft(props));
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
  return { draft, setDraft, saveWarning };
}

export function PropertiesQuickCutoverReview(props: Props) {
  const { t } = useModuleTranslation(poimportCatalog);
  const [asOf, setAsOf] = useState(getAppDate());
  const { draft, setDraft, saveWarning } = useStoredDraft(props);
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [attested, setAttested] = useState(false);
  const [extra, setExtra] = useState<string[]>([]);
  const [error, setError] = useState("");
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
  const capture = useSaveAction({
    mutationFn: () => fetchCutoverBaseline(props, asOf),
    onStart: () => {
      invalidate();
      setBaseline(null);
      setExtra([]);
    },
    onSaved: (captured) => setBaseline(captured),
    errorTitle: shownOnScreen,
    onFailed: (e) => setError(e.message ?? ""),
  });
  const preview = useSaveAction({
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
    onStart: () => {
      setResult(null);
      setError("");
    },
    onSaved: (reviewed) => setResult(reviewed),
    errorTitle: shownOnScreen,
    onFailed: (e: ClientErrorLike & { status?: number }) => {
      if (e.status === 409 && e.code === "PROPERTIES_CUTOVER_BASELINE_STALE") {
        setBaseline(null);
        setAttested(false);
        setError(t("poimport.draftKeptCaptureAgain", { message: e.message ?? "" }));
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
      <h3 className="font-semibold">{t("poimport.existingOtwTransferQuick")}</h3>
      <p className="text-sm text-muted-foreground">{t("poimport.oneCompleteFreshBaseline")}</p>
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
        {saveWarning ? t("poimport.browserDraftStorageIs") : t("poimport.draftInputsAreSaved")}
      </p>
      {error && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {error}
        </ErrorText>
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
