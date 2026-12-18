import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { downloadJson } from "@/lib/downloadBlob";
import type { HistoricalOtwPreview, HistoricalOtwPreviewProps } from "./HistoricalOtwPreviewTypes";
import { useHistoricalOtwPreview, type HistoricalOtwPreviewState } from "./useHistoricalOtwPreview";
import {
  HistoricalOtwPreviewSummary,
  HistoricalOtwReviewOptions,
  HistoricalOtwRunControls,
  HistoricalOtwSelectionControls,
  ParentProofInputs,
} from "./HistoricalOtwPreviewControls";

export type { HistoricalOtwCandidate } from "./HistoricalOtwPreviewTypes";

type Projection = NonNullable<HistoricalOtwPreview["data"]["groupBridgeProjection"]>;

function CandidateTable({ otw, props }: { otw: HistoricalOtwPreviewState; props: HistoricalOtwPreviewProps }) {
  const { form, run, pageRows } = otw;
  return (
    <Table mobileLayout="cards">
      <TableHeader>
        <TableRow>
          {[
            "Select",
            "Container",
            "Original company",
            "Scope",
            "Original landed USD",
            "Invoice/cost evidence",
            "Reviewed parent journal (if needed)",
          ].map((label) => (
            <TableHead key={label}>{label}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {pageRows.map((c) => (
          <TableRow key={c.containerId}>
            <TableCell data-mobile-cell="select">
              <input
                className="size-5 accent-primary"
                aria-label={"Select " + (c.containerNumber ?? c.containerId)}
                type="checkbox"
                checked={form.chosen.includes(c.containerId)}
                disabled={run.isPending || (!form.chosen.includes(c.containerId) && form.chosen.length >= 200)}
                onChange={() => otw.toggle(c.containerId)}
              />
            </TableCell>
            <TableCell data-mobile-cell="title" className="font-semibold [overflow-wrap:anywhere]">
              {c.containerNumber ?? "#" + c.containerId}
            </TableCell>
            <TableCell>{c.companyId ?? props.erpCompanyId}</TableCell>
            <TableCell>{c.scope}</TableCell>
            <TableCell>{c.cost ?? "Unresolved"}</TableCell>
            <TableCell data-mobile-cell="wide">
              <input
                aria-label={"Cost evidence for " + (c.containerNumber ?? c.containerId)}
                className="h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base sm:text-sm"
                disabled={run.isPending || !form.chosen.includes(c.containerId)}
                value={form.evidence[c.containerId] ?? ""}
                maxLength={2000}
                onChange={(e) => otw.setContainerEvidence(c.containerId, e.target.value)}
              />
            </TableCell>
            <TableCell data-mobile-cell="wide">
              {c.companyId !== undefined && c.companyId !== props.erpCompanyId ? (
                <ParentProofInputs otw={otw} candidate={c} />
              ) : (
                "—"
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function BridgeProjectionTable({ projection }: { projection: Projection }) {
  return (
    <Table mobileLayout="cards">
      <TableHeader>
        <TableRow>
          {[
            "ERP company",
            "Landed cost",
            "ERP clearing",
            "Properties clearing",
            "Properties receivable",
            "ERP payable",
          ].map((s) => (
            <TableHead key={s}>{s}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {projection.pairs.map((p) => (
          <TableRow key={p.companyId}>
            <TableCell>{p.companyId}</TableCell>
            <TableCell>{p.landed}</TableCell>
            <TableCell>{p.erpClearingDelta}</TableCell>
            <TableCell>{p.propertiesClearingDelta}</TableCell>
            <TableCell>{p.propertiesReceivableDelta}</TableCell>
            <TableCell>{p.erpPayableDelta}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function PreviewRowsTable({ preview }: { preview: HistoricalOtwPreview }) {
  return (
    <Table mobileLayout="cards">
      <TableHeader>
        <TableRow>
          {[
            "Container",
            "Original company",
            "Original PO IDs",
            "Original accounting",
            "Landed cost",
            "Stock mapping",
            "Review",
          ].map((s) => (
            <TableHead key={s}>{s}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {preview.data.rows.map((row) => (
          <TableRow key={row.containerId}>
            <TableCell>{row.containerNumber ?? row.containerId}</TableCell>
            <TableCell>{row.destinationCompanyId}</TableCell>
            <TableCell>
              {row.originalPoIds.join(", ")}
              <p className="text-xs">
                {row.originalPoNumber}
                {row.sourcePoNumber !== row.originalPoNumber ? " → " + row.sourcePoNumber : ""}
              </p>
            </TableCell>
            <TableCell data-mobile-cell="wide" className="whitespace-normal [overflow-wrap:anywhere]">
              {row.capitalization
                ? row.capitalization.mode + " / #" + row.capitalization.purchaseVoucherId
                : row.periodicEvidence
                  ? `Periodic voucher #${row.periodicEvidence.purchaseVoucherId}; supplier ${row.periodicEvidence.supplierCredit}; freight ${row.periodicEvidence.freightCredit} (periodic rehearsal)`
                  : "Unresolved"}
              {row.periodicEvidence?.parentVoucherId && (
                <p className="text-xs">
                  Parent voucher #{row.periodicEvidence.parentVoucherId}; receivable #
                  {row.periodicEvidence.parentReceivableAccountId}
                  {row.periodicEvidence.needsExplicitParentProof ? " — review required" : ""}
                  {row.periodicEvidence.localCorrectionVoucherIds?.length
                    ? "; existing corrections " + row.periodicEvidence.localCorrectionVoucherIds.join(", ")
                    : ""}
                </p>
              )}
              {row.parentProofProposal && (
                <p className="text-xs">
                  Evidence candidate #{row.parentProofProposal.voucherId} / account #
                  {row.parentProofProposal.receivableAccountId}
                  {row.parentProofProposal.localCorrectionVoucherIds?.length
                    ? "; corrections " + row.parentProofProposal.localCorrectionVoucherIds.join(", ")
                    : ""}
                </p>
              )}
            </TableCell>
            <TableCell>{row.cost?.landed ?? "—"}</TableCell>
            <TableCell>
              {row.stock.filter((s) => s.propertiesStockItemId === null).length} new / {row.stock.length} original lines
              · {row.stock.filter((s) => s.historicalNameDiffers).length} historical descriptions preserved
            </TableCell>
            <TableCell data-mobile-cell="wide" className="whitespace-normal [overflow-wrap:anywhere]">
              {row.heldReasons.length ? row.heldReasons.join("; ") : "Eligible for isolated rehearsal only"}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function HistoricalOtwPreviewPanel(props: HistoricalOtwPreviewProps) {
  const otw = useHistoricalOtwPreview(props);
  const { preview } = otw;
  return (
    <section
      className="min-w-0 space-y-4 rounded-xl border bg-card p-3 sm:p-4"
      data-testid="properties-historical-otw-preview"
    >
      <h3 className="text-lg font-semibold">Transfer existing OTW containers at cost</h3>
      <p className="text-sm text-muted-foreground">
        Select up to 200 canonical containers. Original cost is not editable. Offloaded and sold containers stay in the
        original company. This is a preview, not a posting action.
      </p>
      <HistoricalOtwSelectionControls otw={otw} candidateCount={props.candidates.length} />
      <div className="min-w-0 overflow-x-auto">
        <CandidateTable otw={otw} props={props} />
      </div>
      <HistoricalOtwReviewOptions otw={otw} />
      <HistoricalOtwRunControls otw={otw} />
      {preview && (
        <>
          <HistoricalOtwPreviewSummary preview={preview} />
          {preview.data.groupBridgeProjection && (
            <div className="min-w-0 space-y-2 rounded-lg border bg-muted/20 p-3">
              <p className="text-sm font-medium">Projected signed USD movements — eligible scope only, no postings</p>
              <p className="text-xs text-muted-foreground">
                Supplier transfer {preview.data.groupBridgeProjection.signedTransferTotal}; ERP clearing{" "}
                {preview.data.groupBridgeProjection.erpClearingDelta}; Properties clearing{" "}
                {preview.data.groupBridgeProjection.propertiesClearingDelta}. Nonzero balances require separate
                settlement review.
              </p>
              <div className="min-w-0 overflow-x-auto">
                <BridgeProjectionTable projection={preview.data.groupBridgeProjection} />
              </div>
            </div>
          )}
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">Plan SHA-256: {preview.digest}</p>
          <div className="min-w-0 overflow-x-auto">
            <PreviewRowsTable preview={preview} />
          </div>
          <Button
            variant="outline"
            type="button"
            onClick={() => downloadJson(preview, "historical-otw-preview-" + props.erpCompanyId + ".json")}
          >
            Download OTW transfer plan
          </Button>
        </>
      )}
    </section>
  );
}
