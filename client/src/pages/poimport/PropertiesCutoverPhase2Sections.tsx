import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import type { HistoricalOtwCandidate } from "./HistoricalOtwPreviewTypes";
import { saveJson, signed, type CutoverBaseline, type CutoverPreview } from "./PropertiesCutoverAuditTypes";
import type { PropertiesCutoverAuditState } from "./usePropertiesCutoverAudit";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

export function historicalOtwCandidates(baseline: CutoverBaseline): HistoricalOtwCandidate[] {
  return baseline.data.analysis.historicalOtwGroupPreflight.rows.map((c) => ({
    containerId: c.containerId,
    containerNumber: c.containerNumber,
    companyId: c.companyId,
    scope: c.historyOnly
      ? "history-only"
      : c.alreadyLinked
        ? "already-linked"
        : c.mixedOrMultiplePos
          ? "mixed-or-closed-po"
          : "otw-review",
    cost: baseline.data.documents.physical.find((p) => p.id === c.containerId)?.grandTotal ?? null,
  }));
}

export function CutoverBaselineSummary({
  baseline,
  supplierCount,
}: {
  baseline: CutoverBaseline;
  supplierCount: number;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const { documents, analysis } = baseline.data;
  return (
    <>
      <p className="break-all text-xs text-muted-foreground">{tNode("poimport.sha256", { digest: baseline.digest })}</p>
      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <p>{tNode("poimport.suppliersPoRecords", { supplierCount, count: documents.pos.length })}</p>
        <p>
          {tNode("poimport.originalVouchersEntries", {
            count: documents.voucherRows.length,
            count2: documents.entries.length,
          })}
        </p>
        <p>
          {t("poimport.otwReview")} {analysis.containers.filter((c) => c.scope === "otw-review").length}{" "}
          {t("poimport.historyOnly")} {analysis.containers.filter((c) => c.scope === "history-only").length}
        </p>
        <p>
          {tNode("poimport.balanceFxIssuesDuplicate", {
            count: analysis.issues.length,
            count2: analysis.duplicateIdentityCandidates.length,
          })}
        </p>
        <p>
          {t("poimport.recordedOldParentJournals")} {analysis.parentLinks.filter((p) => p.status === "recorded").length}{" "}
          {tNode("poimport.futureVouchers", { count: analysis.futureVoucherIds.length })}
        </p>
        <p>
          {tNode("poimport.missingSupplierMastersClosed", {
            count: analysis.missingSupplierIds.length,
            count2: analysis.closedCompanyIds.length,
          })}
        </p>
      </div>
    </>
  );
}

export function Phase2ReviewProposals({
  baseline,
  busy,
  erpCompanyId,
  onLoad,
}: {
  baseline: CutoverBaseline;
  busy: boolean;
  erpCompanyId: number;
  onLoad: () => void;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const review = baseline.data.phase2Review;
  return (
    <div className="space-y-2 rounded-md border p-3">
      <p className="font-medium">{t("poimport.phase2EvidenceBased")}</p>
      <p className="text-sm">
        {t("poimport.separateCreate")} {review.supplierReview.filter((r) => r.proposedAction === "create").length}{" "}
        {t("poimport.hold2")} {review.supplierReview.filter((r) => r.proposedAction === "hold").length}{" "}
        {t("poimport.originalParentMatches")} {review.parentReview.filter((r) => r.status !== "held").length} /{" "}
        {review.parentReview.length}
      </p>
      <Button type="button" variant="outline" disabled={busy} onClick={onLoad}>
        {t("poimport.loadReviewProposals")}
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() =>
          saveJson(`properties-phase2-evidence-${erpCompanyId}.json`, { baselineDigest: baseline.digest, ...review })
        }
      >
        {t("poimport.downloadParentSupplierAnd")}
      </Button>
      <details>
        <summary className="cursor-pointer text-sm">{t("poimport.formerCreditPairs")}</summary>
        {review.creditReview.map((r) => (
          <p key={r.companyId} className="text-sm">
            {tNode("poimport.companyChildHadi", {
              companyId: r.companyId,
              childCreditAccountId: r.childCreditAccountId ?? "—",
              originalParentReceivableAccountId: r.originalParentReceivableAccountId ?? "—",
              value: r.reciprocalSamePair
                ? t("poimport.reciprocalLinksRetained")
                : r.missingDurableLink
                  ? t("poimport.missingDurableLink")
                  : "",
              heldReasons: r.heldReasons.join("; "),
            })}
          </p>
        ))}
      </details>
      <details>
        <summary className="cursor-pointer text-sm">{t("poimport.otwHistoricalParentEvidence")}</summary>
        {review.parentReview
          .filter((r) => r.otw)
          .map((r) => (
            <p key={r.poId} className="text-sm">
              {tNode("poimport.poOriginalVoucherReceivable", {
                poId: r.poId,
                containerNumber: r.containerNumber,
                status: r.status,
                parentVoucherId: r.parentVoucherId ?? "—",
                parentReceivableAccountId: r.parentReceivableAccountId ?? "—",
                value: r.localCorrectionReviewRequired ? t("poimport.correctionChainReviewRequired") : "",
                heldReasons: r.heldReasons.join("; "),
              })}
            </p>
          ))}
      </details>
    </div>
  );
}

export function CutoverMappingPreview({
  audit,
  preview,
  baseline,
  erpCompanyId,
}: {
  audit: PropertiesCutoverAuditState;
  preview: CutoverPreview;
  baseline: CutoverBaseline;
  erpCompanyId: number;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const { busy, reviewAttested, frozenReview } = audit;
  return (
    <div className="space-y-2 rounded-md border p-3">
      <p className="font-medium">
        {tNode("poimport.projectedExternalSupplierTotal", {
          signed: signed(preview.data.projection.before),
          signed2: signed(preview.data.projection.after),
        })}
      </p>
      <p>
        {tNode("poimport.differenceUnreviewedHeld", {
          difference: preview.data.projection.difference,
          count: preview.data.unresolvedSourceSupplierIds.length,
          count2: preview.data.heldSourceSupplierIds.length,
        })}
      </p>
      <p className="break-all text-xs">{tNode("poimport.mappingSha256", { digest: preview.digest })}</p>
      <Button
        variant="outline"
        type="button"
        onClick={() => saveJson(`properties-cutover-mapping-${erpCompanyId}.json`, preview)}
      >
        {t("poimport.downloadVerifiedMappingPreview")}
      </Button>
      {baseline.data.phase2Review && !preview.data.unresolvedSourceSupplierIds.length && (
        <div className="space-y-2">
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={reviewAttested}
              disabled={busy}
              onChange={(e) => audit.attestReview(e.target.checked)}
            />
            {t("poimport.iReviewedAllSupplier")}
          </label>
          <Button type="button" disabled={busy || !reviewAttested} onClick={() => audit.freeze.mutate()}>
            {t("poimport.freezeAndRecheckPhase")}
          </Button>
        </div>
      )}
      {frozenReview && (
        <>
          <p className="break-all text-xs">{tNode("poimport.frozenReviewSha256", { digest: frozenReview.digest })}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => saveJson(`properties-phase2-frozen-${erpCompanyId}.json`, frozenReview)}
          >
            {t("poimport.downloadFrozenReviewManifest")}
          </Button>
        </>
      )}
    </div>
  );
}

export function CutoverPhase3Locked({
  audit,
  verifyDisabled,
}: {
  audit: PropertiesCutoverAuditState;
  verifyDisabled: boolean;
}) {
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <>
      <section className="space-y-2 rounded-md border p-4">
        <h3 className="font-semibold">{t("poimport.phase3SupplierHistory")}</h3>
        <p className="text-sm">{t("poimport.lockedUntilPhase2")}</p>
        <Button type="button" disabled={verifyDisabled} onClick={() => audit.verify.mutate()}>
          {audit.verify.isPending ? t("poimport.recheckingEvidence") : t("poimport.verifyMappingAndBalances")}
        </Button>
      </section>
      <section className="mt-3 space-y-2 rounded-md border p-4 scroll-mt-24" id="properties-cutover-phase4">
        <h3 className="font-semibold">{t("poimport.phase4TransferExisting")}</h3>
        <p className="text-sm">{t("poimport.lockedUntilThePhase")}</p>
      </section>
    </>
  );
}

export function SupplierMappingPager({
  audit,
  rowCount,
  verifyDisabled,
}: {
  audit: PropertiesCutoverAuditState;
  rowCount: number;
  verifyDisabled: boolean;
}) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const { page, busy, draft } = audit;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" type="button" disabled={page === 0 || busy} onClick={() => audit.setPage((p) => p - 1)}>
        {t("poimport.previous")}
      </Button>
      <Button
        variant="outline"
        type="button"
        disabled={(page + 1) * 50 >= rowCount || busy}
        onClick={() => audit.setPage((p) => p + 1)}
      >
        {t("poimport.next")}
      </Button>
      <span className="text-sm">{tNode("poimport.decisions", { count: Object.keys(draft).length, rowCount })}</span>
      <Button type="button" disabled={verifyDisabled} onClick={() => audit.verify.mutate()}>
        {audit.verify.isPending ? t("poimport.recheckingEvidence") : t("poimport.verifyMappingAndBalances")}
      </Button>
    </div>
  );
}

export function CutoverCaptureControls({
  audit,
  erpCompanyId,
}: {
  audit: PropertiesCutoverAuditState;
  erpCompanyId: number;
}) {
  const { t } = useModuleTranslation(poimportCatalog);
  const { asOf, busy, baseline, error } = audit;
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          {t("poimport.auditDate")}
          <input
            className="block rounded-md border border-input bg-background px-3 py-2"
            type="date"
            value={asOf}
            disabled={busy}
            onChange={(e) => audit.changeAsOf(e.target.value)}
          />
        </label>
        <Button type="button" disabled={busy || !asOf} onClick={() => audit.capture.mutate()}>
          {audit.capture.isPending ? t("poimport.capturingEvidence") : t("poimport.captureAccountingBaseline")}
        </Button>
        {baseline && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => saveJson(`properties-cutover-${erpCompanyId}-${baseline.data.asOf}.json`, baseline)}
          >
            {t("poimport.downloadBaselineJson")}
          </Button>
        )}
      </div>
      {error && (
        <ErrorText role="alert" className="text-destructive">
          {error}
        </ErrorText>
      )}
    </>
  );
}
