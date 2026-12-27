import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import {
  PARENT_PROOF_KEYS,
  parentProofMaxLength,
  parentProofPlaceholder,
  type HistoricalOtwCandidate,
  type HistoricalOtwPreview,
} from "./HistoricalOtwPreviewTypes";
import type { HistoricalOtwPreviewState } from "./useHistoricalOtwPreview";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

type StateProps = { otw: HistoricalOtwPreviewState };

export function HistoricalOtwSelectionControls({ otw, candidateCount }: StateProps & { candidateCount: number }) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const { form, rows, run, commonEvidence } = otw;
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={run.isPending || !rows.length}
          onClick={() => otw.setChosen(rows.slice(0, 200).map((c) => c.containerId))}
        >
          {t("poimport.selectFirst200Otw")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={run.isPending || !form.chosen.length}
          onClick={() => otw.setChosen([])}
        >
          {t("poimport.clearSelection")}
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.fullGroup}
            disabled={run.isPending}
            onChange={(e) => otw.setFullGroup(e.target.checked)}
          />{" "}
          {t("poimport.requireFullGroupIncluding")}
        </label>
        <span className="text-sm">
          {tNode("poimport.selectedCandidatesExcludedOr", {
            count: form.chosen.length,
            count2: rows.length,
            value: candidateCount - rows.length,
          })}
        </span>
      </div>
      <div className="flex min-w-0 flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 basis-[14rem] text-sm font-medium">
          {t("poimport.commonCostEvidenceOnly")}
          <input
            className="mt-1 block h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base sm:text-sm"
            value={commonEvidence}
            maxLength={2000}
            onChange={(e) => otw.setCommonEvidence(e.target.value)}
            disabled={run.isPending}
          />
        </label>
        <Button
          variant="outline"
          type="button"
          disabled={run.isPending || !form.chosen.length || commonEvidence.trim().length < 8}
          onClick={otw.applyCommonEvidence}
        >
          {t("poimport.applyEvidenceToSelected")}
        </Button>
      </div>
      <label className="block text-sm">
        {t("poimport.explicitReviewOfExact")}
        <input
          className="mt-1 block h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base sm:text-sm"
          value={form.parentReview}
          maxLength={2000}
          disabled={run.isPending}
          onChange={(e) => otw.setParentReview(e.target.value)}
        />
      </label>
    </>
  );
}

export function ParentProofInputs({ otw, candidate }: StateProps & { candidate: HistoricalOtwCandidate }) {
  const { form, run } = otw;
  const id = candidate.containerId;
  return (
    <div className="w-full min-w-0 space-y-2 sm:min-w-40">
      {PARENT_PROOF_KEYS.map((key) => (
        <input
          key={key}
          aria-label={key + " for " + (candidate.containerNumber ?? id)}
          placeholder={parentProofPlaceholder(key)}
          value={form.parentProof[id]?.[key] ?? ""}
          disabled={run.isPending || !form.chosen.includes(id)}
          maxLength={parentProofMaxLength(key)}
          className="block h-11 w-full min-w-0 rounded-md border border-input bg-background px-2 text-base sm:text-sm"
          onChange={(e) => otw.updateParent(id, key, e.target.value)}
        />
      ))}
    </div>
  );
}

export function HistoricalOtwReviewOptions({ otw }: StateProps) {
  const { t } = useModuleTranslation(poimportCatalog);
  const { form, run } = otw;
  return (
    <>
      <div className="min-w-0 space-y-2 rounded-lg border bg-muted/20 p-3 text-sm">
        <p>{t("poimport.keepOriginalStockCodes")}</p>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={form.preservePo}
            disabled={run.isPending}
            onChange={(e) => otw.setPreservePo(e.target.checked)}
          />{" "}
          {t("poimport.allocateDistinctPropertiesOnly")}
        </label>
      </div>
      {form.fullGroup && (
        <details className="min-w-0 space-y-2 rounded-lg border p-3">
          <summary className="min-h-11 cursor-pointer text-sm font-medium">
            {t("poimport.explicitlyRetainSeparateSettle")}
          </summary>
          <p className="text-xs text-muted-foreground">{t("poimport.onlyUseForA")}</p>
          <textarea
            aria-label={t("poimport.retainedPartnerSupplierDecisio")}
            className="w-full rounded border bg-background p-2 font-mono text-xs"
            rows={3}
            disabled={run.isPending}
            value={form.retainedPartnerJson}
            onChange={(e) => otw.setRetainedPartnerJson(e.target.value)}
          />
        </details>
      )}
      <details className="min-w-0 space-y-2 rounded-lg border p-3">
        <summary className="min-h-11 cursor-pointer text-sm font-medium">
          {t("poimport.reviewedArticleMappingsOptiona")}
        </summary>
        <p className="text-xs text-muted-foreground">{t("poimport.useTheDownloadedPlan")}</p>
        <label className="block text-sm">
          {t("poimport.reviewedMappingsJson")}
          <textarea
            className="block w-full rounded border bg-background p-2 font-mono text-xs"
            rows={5}
            value={form.stockMappings}
            disabled={run.isPending}
            maxLength={5000000}
            onChange={(e) => otw.setStockMappings(e.target.value)}
          />
        </label>
        <p className="break-all text-xs">{t("poimport.existingSourcestockitemidActio")}</p>
      </details>
    </>
  );
}

export function HistoricalOtwRunControls({ otw }: StateProps) {
  const { t } = useModuleTranslation(poimportCatalog);
  const { form, run, page, rows } = otw;
  const parentReview = form.parentReview.trim();
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={run.isPending || page === 0}
          onClick={() => otw.setPage((p) => p - 1)}
        >
          {t("poimport.previous")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={run.isPending || (page + 1) * 50 >= rows.length}
          onClick={() => otw.setPage((p) => p + 1)}
        >
          {t("poimport.next")}
        </Button>
        <Button
          type="button"
          disabled={
            run.isPending || !form.chosen.length || otw.invalid || (parentReview.length > 0 && parentReview.length < 8)
          }
          onClick={() => run.mutate()}
        >
          {run.isPending ? t("poimport.verifyingOriginalPos") : t("poimport.previewOtwResale")}
        </Button>
      </div>
      {otw.error && (
        <ErrorText
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive [overflow-wrap:anywhere]"
        >
          {otw.error}
        </ErrorText>
      )}
    </>
  );
}

export function HistoricalOtwPreviewSummary({ preview }: { preview: HistoricalOtwPreview }) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const { data } = preview;
  return (
    <>
      <dl className="grid min-w-0 grid-cols-2 gap-2 rounded-xl border bg-muted/20 p-3 lg:grid-cols-4">
        {[
          [t("poimport.eligibleForRehearsal"), data.readyContainerIds.length],
          [t("poimport.heldContainers"), data.rows.length - data.readyContainerIds.length],
          [t("poimport.totalLandedCostUsd"), data.landedTotal],
          [t("poimport.markup2"), 0],
        ].map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-lg bg-card p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 break-words text-lg font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {!!data.retainedPartnerSuppliers?.length && (
        <p className="text-sm">
          {t("poimport.reviewedSeparateZeroBalance")}{" "}
          {data.retainedPartnerSuppliers
            .map((r) =>
              t("poimport.supplierPartner", { supplierId: r.sourceSupplierId, partnerId: r.partnerCompanyId })
            )
            .join(", ")}
          {t("poimport.noJournalOrIdentity")}
        </p>
      )}
      {data.groupHeldReasons.length > 0 && (
        <p className="text-sm text-destructive">
          {tNode("poimport.fullGroupHoldSupplier", {
            groupHeldReasons: data.groupHeldReasons.join("; "),
            heldSupplierIds: data.heldSupplierIds.join(", "),
          })}
        </p>
      )}
    </>
  );
}
