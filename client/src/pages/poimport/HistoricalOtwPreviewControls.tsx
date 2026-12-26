import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { Button } from "@/components/ui/button";
import {
  PARENT_PROOF_KEYS,
  parentProofMaxLength,
  parentProofPlaceholder,
  type HistoricalOtwCandidate,
  type HistoricalOtwPreview,
} from "./HistoricalOtwPreviewTypes";
import type { HistoricalOtwPreviewState } from "./useHistoricalOtwPreview";

type StateProps = { otw: HistoricalOtwPreviewState };

export function HistoricalOtwSelectionControls({ otw, candidateCount }: StateProps & { candidateCount: number }) {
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
          Select first 200 OTW candidates
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={run.isPending || !form.chosen.length}
          onClick={() => otw.setChosen([])}
        >
          Clear selection
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.fullGroup}
            disabled={run.isPending}
            onChange={(e) => otw.setFullGroup(e.target.checked)}
          />{" "}
          Require full group, including suppliers without OTW POs
        </label>
        <span className="text-sm">
          {form.chosen.length} selected / {rows.length} candidates · {candidateCount - rows.length} excluded or held
        </span>
      </div>
      <div className="flex min-w-0 flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 basis-[14rem] text-sm font-medium">
          Common cost evidence (only when it covers every selected container)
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
          Apply evidence to selected
        </Button>
      </div>
      <label className="block text-sm">
        Explicit review of exact original parent evidence (optional; only after reviewing the Phase 2 journal download
        and the proposed matches below)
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
  const { form, run } = otw;
  return (
    <>
      <div className="min-w-0 space-y-2 rounded-lg border bg-muted/20 p-3 text-sm">
        <p>
          Keep original stock codes, aliases and groups. Conflicting Properties items require review; destination items
          are not renamed.
        </p>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={form.preservePo}
            disabled={run.isPending}
            onChange={(e) => otw.setPreservePo(e.target.checked)}
          />{" "}
          Allocate distinct Properties-only references for reused PO numbers; keep original ERP numbers and invoice
          references.
        </label>
      </div>
      {form.fullGroup && (
        <details className="min-w-0 space-y-2 rounded-lg border p-3">
          <summary className="min-h-11 cursor-pointer text-sm font-medium">
            Explicitly retain separate settled supplier-partner history (optional)
          </summary>
          <p className="text-xs text-muted-foreground">
            Only use for a reviewed zero-balance supplier with no outstanding PO, whose separate partner company remains
            under the original parent. Keep its mapping on Hold. Default is no exclusions. JSON rows: sourceSupplierId,
            partnerCompanyId, evidence.
          </p>
          <textarea
            aria-label="Retained partner supplier decisions"
            className="w-full rounded border bg-background p-2 font-mono text-xs"
            rows={3}
            disabled={run.isPending}
            value={form.retainedPartnerJson}
            onChange={(e) => otw.setRetainedPartnerJson(e.target.value)}
          />
        </details>
      )}
      <details className="min-w-0 space-y-2 rounded-lg border p-3">
        <summary className="min-h-11 cursor-pointer text-sm font-medium">Reviewed article mappings (optional)</summary>
        <p className="text-xs text-muted-foreground">
          Use the downloaded plan to identify conflicting original stock IDs. Supply documentary evidence for each
          reviewed mapping. Units cannot change. Leave [] to keep automatic exact-identity matching only.
        </p>
        <label className="block text-sm">
          Reviewed mappings JSON
          <textarea
            className="block w-full rounded border bg-background p-2 font-mono text-xs"
            rows={5}
            value={form.stockMappings}
            disabled={run.isPending}
            maxLength={5000000}
            onChange={(e) => otw.setStockMappings(e.target.value)}
          />
        </label>
        <p className="break-all text-xs">
          Existing: sourceStockItemId, action=existing, targetStockItemId, evidence. New: sourceStockItemId,
          action=create, original code, name, evidence.
        </p>
      </details>
    </>
  );
}

export function HistoricalOtwRunControls({ otw }: StateProps) {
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
          Previous
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={run.isPending || (page + 1) * 50 >= rows.length}
          onClick={() => otw.setPage((p) => p + 1)}
        >
          Next
        </Button>
        <Button
          type="button"
          disabled={
            run.isPending || !form.chosen.length || otw.invalid || (parentReview.length > 0 && parentReview.length < 8)
          }
          onClick={() => run.mutate()}
        >
          {run.isPending ? "Verifying original POs…" : "Preview OTW resale"}
        </Button>
      </div>
      {otw.error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive [overflow-wrap:anywhere]"
        >
          {otw.error}
          <ErrorHelpButton />
        </p>
      )}
    </>
  );
}

export function HistoricalOtwPreviewSummary({ preview }: { preview: HistoricalOtwPreview }) {
  const { data } = preview;
  return (
    <>
      <dl className="grid min-w-0 grid-cols-2 gap-2 rounded-xl border bg-muted/20 p-3 lg:grid-cols-4">
        {[
          ["Eligible for rehearsal", data.readyContainerIds.length],
          ["Held", data.rows.length - data.readyContainerIds.length],
          ["Total landed cost USD", data.landedTotal],
          ["Markup", 0],
        ].map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-lg bg-card p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 break-words text-lg font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {!!data.retainedPartnerSuppliers?.length && (
        <p className="text-sm">
          Reviewed separate zero-balance supplier identities retained:{" "}
          {data.retainedPartnerSuppliers
            .map((r) => "#" + r.sourceSupplierId + " / partner #" + r.partnerCompanyId)
            .join(", ")}
          . No journal or identity transfer.
        </p>
      )}
      {data.groupHeldReasons.length > 0 && (
        <p className="text-sm text-destructive">
          Full-group hold: {data.groupHeldReasons.join("; ")}. Supplier IDs: {data.heldSupplierIds.join(", ")}
        </p>
      )}
    </>
  );
}
