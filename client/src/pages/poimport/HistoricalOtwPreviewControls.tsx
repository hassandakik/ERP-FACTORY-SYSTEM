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
      <div className="flex flex-wrap gap-2 items-end">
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
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex-1 text-sm">
          Common cost evidence (only when it covers every selected container)
          <input
            className="block w-full rounded-md border border-input bg-background p-2"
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
          className="block w-full rounded border bg-background p-2"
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
    <div className="space-y-1 min-w-40">
      {PARENT_PROOF_KEYS.map((key) => (
        <input
          key={key}
          aria-label={key + " for " + (candidate.containerNumber ?? id)}
          placeholder={parentProofPlaceholder(key)}
          value={form.parentProof[id]?.[key] ?? ""}
          disabled={run.isPending || !form.chosen.includes(id)}
          maxLength={parentProofMaxLength(key)}
          className="block w-full rounded border bg-background p-1 text-xs"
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
      <div className="space-y-2 rounded border p-2 text-sm">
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
        <details className="rounded border p-2">
          <summary className="font-medium text-sm">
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
      <details className="rounded border p-2">
        <summary className="text-sm font-medium">Reviewed article mappings (optional)</summary>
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
      <div className="flex gap-2 flex-wrap items-center">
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
        <p role="alert" className="text-destructive text-sm">
          {otw.error}
        </p>
      )}
    </>
  );
}

export function HistoricalOtwPreviewSummary({ preview }: { preview: HistoricalOtwPreview }) {
  const { data } = preview;
  return (
    <>
      <p className="text-sm">
        Eligible for rehearsal: {data.readyContainerIds.length} · Held:{" "}
        {data.rows.length - data.readyContainerIds.length} · Total landed cost USD {data.landedTotal} · Markup 0
      </p>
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
