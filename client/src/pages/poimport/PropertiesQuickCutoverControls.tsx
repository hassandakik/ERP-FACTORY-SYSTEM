import { ErrorText } from "@/components/error-help/ErrorText";
// Controls of the Properties quick cutover review: draft toolbar, baseline summary,
// group/supplier review and the attestation step.
import type { Dispatch, SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { voidAsync } from "@/lib/voidAsync";
import {
  fresh,
  parseQuickCutoverDraft,
  saveJson,
  type Baseline,
  type Company,
  type Draft,
  type QuickCutoverProps as Props,
  type Supplier,
} from "./propertiesQuickCutoverModel";
import type { PartnerProposal } from "./propertiesQuickCutoverPreview";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog, poimportText } from "@/i18n/catalog/poimport";

export interface QuickCutoverToolbarProps {
  props: Props;
  asOf: string;
  setAsOf: (value: string) => void;
  busy: boolean;
  capturePending: boolean;
  onCapture: () => void;
  draft: Draft;
  setDraft: Dispatch<SetStateAction<Draft>>;
  setBaseline: (value: Baseline | null) => void;
  setExtra: Dispatch<SetStateAction<string[]>>;
  setError: (value: string) => void;
  invalidate: () => void;
}

export function QuickCutoverToolbar({
  props,
  asOf,
  setAsOf,
  busy,
  capturePending,
  onCapture,
  draft,
  setDraft,
  setBaseline,
  setExtra,
  setError,
  invalidate,
}: QuickCutoverToolbarProps) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-sm">
        {t("poimport.auditDate")}
        <input
          type="date"
          className="block rounded border bg-background p-2"
          value={asOf}
          disabled={busy}
          onChange={(e) => {
            setAsOf(e.target.value);
            setBaseline(null);
            invalidate();
          }}
        />
      </label>
      <Button type="button" disabled={busy || !asOf} onClick={onCapture}>
        {capturePending ? t("poimport.capturingFullEvidence") : t("poimport.t1CaptureFreshReview")}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={() => saveJson("properties-review-draft.json", draft)}
      >
        {t("poimport.saveDraftFile")}
      </Button>
      <DraftFileInput props={props} busy={busy} setDraft={setDraft} setError={setError} invalidate={invalidate} />
      <Button
        type="button"
        variant="ghost"
        disabled={busy}
        onClick={() => {
          invalidate();
          setDraft(fresh(props));
          setExtra([]);
        }}
      >
        {t("poimport.clearDraft")}
      </Button>
    </div>
  );
}

function DraftFileInput({
  props,
  busy,
  setDraft,
  setError,
  invalidate,
}: Pick<QuickCutoverToolbarProps, "props" | "busy" | "setDraft" | "setError" | "invalidate">) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <label className="text-sm">
      {t("poimport.loadDraftFile")}
      <input
        aria-label={t("poimport.loadSavedCutoverDraft")}
        type="file"
        accept=".json,application/json"
        className="block max-w-64 text-xs"
        disabled={busy}
        onChange={voidAsync(async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            if (file.size > 1000000) throw new Error(poimportText("poimport.savedDraftIsToo"));
            const restored = parseQuickCutoverDraft(JSON.parse(await file.text()), props);
            invalidate();
            setDraft(restored);
          } catch (err) {
            setError(err instanceof Error ? err.message : t("poimport.invalidDraft"));
          }
        })}
      />
    </label>
  );
}

export function QuickCutoverBaselineSummary({
  data,
  suppliers,
  retained,
}: {
  data: Baseline["data"];
  suppliers: Supplier[];
  retained: PartnerProposal[];
}) {
  const { tNode, t } = useModuleTranslation(poimportCatalog);
  return (
    <div className="grid gap-2 rounded border p-3 text-sm sm:grid-cols-2">
      <p>{tNode("poimport.unreceivedOtwContainers", { containers: <strong>{data.summary.containers}</strong> })}</p>
      <p>
        {tNode("poimport.atCost", {
          landedTotal: <strong>USD {data.summary.landedTotal ?? t("poimport.unresolved")}</strong>,
        })}
      </p>
      <p>
        {tNode("poimport.separateSupplierCreates", {
          count: <strong>{suppliers.filter((s) => s.proposedAction === "create").length}</strong>,
        })}
      </p>
      <p>{tNode("poimport.separatePartnerSupplierExclusi", { count: <strong>{retained.length}</strong> })}</p>
      <p>{tNode("poimport.historicalPoReferencesProtecte", { historicalPos: data.summary.historicalPos })}</p>
      <p>{tNode("poimport.baselineBalanceFxIssues", { issueCount: data.summary.issueCount })}</p>
    </div>
  );
}

export function QuickCutoverGroupReview({
  props,
  name,
  purchasing,
  excluded,
  partnerProposals,
  unresolvedSupplierProposals,
  draft,
  busy,
  edit,
}: {
  props: Props;
  name: (id: number) => string;
  purchasing: Company[];
  excluded: Company[];
  partnerProposals: PartnerProposal[];
  unresolvedSupplierProposals: Supplier[];
  draft: Draft;
  busy: boolean;
  edit: (patch: Partial<Draft>) => void;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  return (
    <div className="space-y-1 text-sm">
      <p>
        <strong>{t("poimport.purchasingGroup")}</strong>{" "}
        {[name(props.erpCompanyId), ...purchasing.map((c) => c.name)].join(", ")} → {name(props.companyId)}
      </p>
      <p>
        <strong>{t("poimport.keepOriginalParent2")}</strong>{" "}
        {excluded.map((c) => c.name).join(", ") || t("poimport.none2")}
      </p>
      {partnerProposals.map((r) => (
        <label className="flex items-start gap-2" key={r.supplier.sourceSupplierId}>
          <input
            type="checkbox"
            disabled={busy}
            checked={draft.retained[String(r.supplier.sourceSupplierId)] !== false}
            onChange={(e) => edit({ retained: { ...draft.retained, [r.supplier.sourceSupplierId]: e.target.checked } })}
          />
          {tNode("poimport.keepWithBalance", {
            sourceName: r.supplier.sourceName,
            sourceSupplierId: r.supplier.sourceSupplierId,
            name: name(r.partnerId),
            signedClosing: r.supplier.signedClosing,
          })}
        </label>
      ))}
      {!!unresolvedSupplierProposals.length && (
        <ErrorText role="alert" className="text-destructive">
          {t("poimport.supplierDecisionsNeedDetailed")}{" "}
          {unresolvedSupplierProposals.map((s) => s.sourceName + " #" + s.sourceSupplierId).join(", ")}
        </ErrorText>
      )}
    </div>
  );
}

export function QuickCutoverAttestation({
  draft,
  busy,
  edit,
  attested,
  onAttestedChange,
  canVerify,
  previewPending,
  onVerify,
}: {
  draft: Draft;
  busy: boolean;
  edit: (patch: Partial<Draft>) => void;
  attested: boolean;
  onAttestedChange: (checked: boolean) => void;
  canVerify: boolean;
  previewPending: boolean;
  onVerify: () => void;
}) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <>
      <label className="block text-sm">
        {t("poimport.cutoverReason")}
        <input
          className="block w-full rounded border bg-background p-2"
          value={draft.reason}
          disabled={busy}
          maxLength={1000}
          onChange={(e) => edit({ reason: e.target.value })}
        />
      </label>
      <label className="block text-sm">
        {t("poimport.originalCostAndAccounting")}
        <input
          className="block w-full rounded border bg-background p-2"
          value={draft.reviewEvidence}
          disabled={busy}
          maxLength={1000}
          placeholder={t("poimport.yourVerifiedInvoiceAnd")}
          onChange={(e) => edit({ reviewEvidence: e.target.value })}
        />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={attested}
          disabled={busy}
          onChange={(e) => onAttestedChange(e.target.checked)}
        />
        {t("poimport.iReviewedTheComplete")}
      </label>
      <Button type="button" disabled={!canVerify} onClick={onVerify}>
        {previewPending ? t("poimport.checkingAllReviewsOn") : t("poimport.t2VerifyAllReviews")}
      </Button>
    </>
  );
}
