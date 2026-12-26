import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { Button } from "@/components/ui/button";
import type { HistoricalOtwCandidate } from "./HistoricalOtwPreviewTypes";
import { saveJson, signed, type CutoverBaseline, type CutoverPreview } from "./PropertiesCutoverAuditTypes";
import type { PropertiesCutoverAuditState } from "./usePropertiesCutoverAudit";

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
  const { documents, analysis } = baseline.data;
  return (
    <>
      <p className="break-all text-xs text-muted-foreground">SHA-256: {baseline.digest}</p>
      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <p>
          Suppliers: {supplierCount} · PO records: {documents.pos.length}
        </p>
        <p>
          Original vouchers: {documents.voucherRows.length} · Entries: {documents.entries.length}
        </p>
        <p>
          OTW review: {analysis.containers.filter((c) => c.scope === "otw-review").length} · History-only:{" "}
          {analysis.containers.filter((c) => c.scope === "history-only").length}
        </p>
        <p>
          Balance / FX issues: {analysis.issues.length} · Duplicate identity candidates:{" "}
          {analysis.duplicateIdentityCandidates.length}
        </p>
        <p>
          Recorded old parent journals: {analysis.parentLinks.filter((p) => p.status === "recorded").length} · Future
          vouchers: {analysis.futureVoucherIds.length}
        </p>
        <p>
          Missing supplier masters: {analysis.missingSupplierIds.length} · Closed companies:{" "}
          {analysis.closedCompanyIds.length}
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
  const review = baseline.data.phase2Review;
  return (
    <div className="space-y-2 rounded-md border p-3">
      <p className="font-medium">Phase 2 — evidence-based review proposals</p>
      <p className="text-sm">
        Separate create: {review.supplierReview.filter((r) => r.proposedAction === "create").length} · Hold:{" "}
        {review.supplierReview.filter((r) => r.proposedAction === "hold").length} · Original parent matches:{" "}
        {review.parentReview.filter((r) => r.status !== "held").length} / {review.parentReview.length}
      </p>
      <Button type="button" variant="outline" disabled={busy} onClick={onLoad}>
        Load review proposals
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() =>
          saveJson(`properties-phase2-evidence-${erpCompanyId}.json`, { baselineDigest: baseline.digest, ...review })
        }
      >
        Download parent, supplier and credit evidence
      </Button>
      <details>
        <summary className="cursor-pointer text-sm">Former credit pairs</summary>
        {review.creditReview.map((r) => (
          <p key={r.companyId} className="text-sm">
            Company #{r.companyId}: child #{r.childCreditAccountId ?? "—"} ↔ Hadi #
            {r.originalParentReceivableAccountId ?? "—"}{" "}
            {r.reciprocalSamePair
              ? "(reciprocal links retained)"
              : r.missingDurableLink
                ? "(missing durable link)"
                : ""}{" "}
            {r.heldReasons.join("; ")}
          </p>
        ))}
      </details>
      <details>
        <summary className="cursor-pointer text-sm">OTW historical parent evidence</summary>
        {review.parentReview
          .filter((r) => r.otw)
          .map((r) => (
            <p key={r.poId} className="text-sm">
              PO #{r.poId} · {r.containerNumber}: {r.status}, original voucher #{r.parentVoucherId ?? "—"}, receivable #
              {r.parentReceivableAccountId ?? "—"}{" "}
              {r.localCorrectionReviewRequired ? "(correction chain review required)" : ""} {r.heldReasons.join("; ")}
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
  const { busy, reviewAttested, frozenReview } = audit;
  return (
    <div className="space-y-2 rounded-md border p-3">
      <p className="font-medium">
        Projected external supplier total: {signed(preview.data.projection.before)} →{" "}
        {signed(preview.data.projection.after)}
      </p>
      <p>
        Difference: {preview.data.projection.difference} · Unreviewed: {preview.data.unresolvedSourceSupplierIds.length}{" "}
        · Held: {preview.data.heldSourceSupplierIds.length}
      </p>
      <p className="break-all text-xs">Mapping SHA-256: {preview.digest}</p>
      <Button
        variant="outline"
        type="button"
        onClick={() => saveJson(`properties-cutover-mapping-${erpCompanyId}.json`, preview)}
      >
        Download verified mapping preview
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
            I reviewed all supplier decisions and the complete parent/credit evidence download; retain exact matches,
            hold unresolved history. This does not authorize posting or waive holds.
          </label>
          <Button type="button" disabled={busy || !reviewAttested} onClick={() => audit.freeze.mutate()}>
            Freeze and recheck Phase 2 review
          </Button>
        </div>
      )}
      {frozenReview && (
        <>
          <p className="break-all text-xs">Frozen review SHA-256: {frozenReview.digest} — no posting authority.</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => saveJson(`properties-phase2-frozen-${erpCompanyId}.json`, frozenReview)}
          >
            Download frozen review manifest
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
  return (
    <>
      <section className="space-y-2 rounded-md border p-4">
        <h3 className="font-semibold">Phase 3 — supplier history and balance transfer</h3>
        <p className="text-sm">
          Locked until Phase 2 mapping and balances have been verified. Complete the supplier decisions above and verify
          them to open this preview.
        </p>
        <Button type="button" disabled={verifyDisabled} onClick={() => audit.verify.mutate()}>
          {audit.verify.isPending ? "Rechecking evidence…" : "Verify mapping and balances"}
        </Button>
      </section>
      <section className="mt-3 space-y-2 rounded-md border p-4 scroll-mt-24" id="properties-cutover-phase4">
        <h3 className="font-semibold">Phase 4 — Transfer existing OTW containers at cost</h3>
        <p className="text-sm">Locked until the Phase 3 supplier transfer journals have been previewed.</p>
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
  const { page, busy, draft } = audit;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" type="button" disabled={page === 0 || busy} onClick={() => audit.setPage((p) => p - 1)}>
        Previous
      </Button>
      <Button
        variant="outline"
        type="button"
        disabled={(page + 1) * 50 >= rowCount || busy}
        onClick={() => audit.setPage((p) => p + 1)}
      >
        Next
      </Button>
      <span className="text-sm">
        {Object.keys(draft).length} / {rowCount} decisions
      </span>
      <Button type="button" disabled={verifyDisabled} onClick={() => audit.verify.mutate()}>
        {audit.verify.isPending ? "Rechecking evidence…" : "Verify mapping and balances"}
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
  const { asOf, busy, baseline, error } = audit;
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          Audit date
          <input
            className="block rounded-md border border-input bg-background px-3 py-2"
            type="date"
            value={asOf}
            disabled={busy}
            onChange={(e) => audit.changeAsOf(e.target.value)}
          />
        </label>
        <Button type="button" disabled={busy || !asOf} onClick={() => audit.capture.mutate()}>
          {audit.capture.isPending ? "Capturing evidence…" : "Capture accounting baseline"}
        </Button>
        {baseline && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => saveJson(`properties-cutover-${erpCompanyId}-${baseline.data.asOf}.json`, baseline)}
          >
            Download baseline JSON
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
    </>
  );
}
