import { DataTable } from "@/components/ui/data-table";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

export type { HistoricalOtwCandidate } from "./HistoricalOtwPreviewTypes";

type Projection = NonNullable<HistoricalOtwPreview["data"]["groupBridgeProjection"]>;

function CandidateTable({ otw, props }: { otw: HistoricalOtwPreviewState; props: HistoricalOtwPreviewProps }) {
  const { t } = useModuleTranslation(poimportCatalog);
  const { form, run, pageRows } = otw;
  return (
    <Table mobileLayout="cards">
      <TableHeader>
        <TableRow>
          <TableHead>{t("poimport.select")}</TableHead>
          <TableHead>{t("poimport.containerHeading")}</TableHead>
          <TableHead>{t("poimport.originalCompany")}</TableHead>
          <TableHead>{t("poimport.scope")}</TableHead>
          <TableHead>{t("poimport.originalLandedUsd")}</TableHead>
          <TableHead>{t("poimport.invoiceCostEvidence")}</TableHead>
          <TableHead>{t("poimport.reviewedParentJournal")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {pageRows.map((c) => (
          <TableRow key={c.containerId}>
            <TableCell data-mobile-cell="select">
              <input
                className="size-5 accent-primary"
                aria-label={t("poimport.selectRow", { name: c.containerNumber ?? c.containerId })}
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
            <TableCell>{c.cost ?? t("poimport.unresolved")}</TableCell>
            <TableCell data-mobile-cell="wide">
              <input
                aria-label={t("poimport.costEvidenceFor", { name: c.containerNumber ?? c.containerId })}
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
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <DataTable
      columns={[
        { id: "company", header: t("poimport.erpCompanyHeading"), value: (row) => row.companyId },
        { id: "landed", header: t("poimport.landedCost"), value: (row) => row.landed },
        { id: "erpClearing", header: t("poimport.erpClearing"), value: (row) => row.erpClearingDelta },
        {
          id: "propertiesClearing",
          header: t("poimport.propertiesClearingHeading"),
          value: (row) => row.propertiesClearingDelta,
        },
        { id: "receivable", header: t("poimport.propertiesReceivable"), value: (row) => row.propertiesReceivableDelta },
        { id: "payable", header: t("poimport.erpPayable"), value: (row) => row.erpPayableDelta },
      ]}
      rows={projection.pairs}
      rowKey={(row) => row.companyId}
    />
  );
}

type PreviewRow = HistoricalOtwPreview["data"]["rows"][number];

/** How the container was booked originally, with the parent journal that may prove it. */
function OriginalAccounting({ row }: { row: PreviewRow }) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  return (
    <>
      {row.capitalization
        ? row.capitalization.mode + " / #" + row.capitalization.purchaseVoucherId
        : row.periodicEvidence
          ? t("poimport.periodicVoucherSupplierFreight", {
              purchaseVoucherId: String(row.periodicEvidence.purchaseVoucherId),
              supplierCredit: String(row.periodicEvidence.supplierCredit),
              freightCredit: String(row.periodicEvidence.freightCredit),
            })
          : t("poimport.unresolved")}
      {row.periodicEvidence?.parentVoucherId && (
        <p className="text-xs">
          {tNode("poimport.parentVoucherReceivable", {
            parentVoucherId: row.periodicEvidence.parentVoucherId,
            parentReceivableAccountId: row.periodicEvidence.parentReceivableAccountId,
            value: row.periodicEvidence.needsExplicitParentProof ? ` ${t("poimport.reviewRequired2")}` : "",
            value2: row.periodicEvidence.localCorrectionVoucherIds?.length
              ? t("poimport.existingCorrections", {
                  ids: row.periodicEvidence.localCorrectionVoucherIds.join(", "),
                })
              : "",
          })}
        </p>
      )}
      {row.parentProofProposal && (
        <p className="text-xs">
          {tNode("poimport.evidenceCandidateAccount", {
            voucherId: row.parentProofProposal.voucherId,
            receivableAccountId: row.parentProofProposal.receivableAccountId,
            value: row.parentProofProposal.localCorrectionVoucherIds?.length
              ? t("poimport.proposedCorrections", { ids: row.parentProofProposal.localCorrectionVoucherIds.join(", ") })
              : "",
          })}
        </p>
      )}
    </>
  );
}

function PreviewRowsTable({ preview }: { preview: HistoricalOtwPreview }) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  return (
    <DataTable
      columns={[
        {
          id: "container",
          header: t("poimport.containerHeading"),
          cell: (row) => row.containerNumber ?? row.containerId,
        },
        { id: "company", header: t("poimport.originalCompany"), value: (row) => row.destinationCompanyId },
        {
          id: "pos",
          header: t("poimport.originalPoIds"),
          cell: (row) => (
            <>
              {row.originalPoIds.join(", ")}
              <p className="text-xs">
                {row.originalPoNumber}
                {row.sourcePoNumber !== row.originalPoNumber ? " → " + row.sourcePoNumber : ""}
              </p>
            </>
          ),
        },
        {
          id: "accounting",
          header: t("poimport.originalAccounting"),
          cell: (row) => <OriginalAccounting row={row} />,
          phone: "wide",
          className: "whitespace-normal [overflow-wrap:anywhere]",
        },
        { id: "landed", header: t("poimport.landedCost"), cell: (row) => row.cost?.landed ?? "—" },
        {
          id: "stock",
          header: t("poimport.stockMapping"),
          cell: (row) => (
            <>
              {row.stock.filter((s) => s.propertiesStockItemId === null).length}{" "}
              {tNode("poimport.newOriginalLines", { count: row.stock.length })}{" "}
              {row.stock.filter((s) => s.historicalNameDiffers).length} {t("poimport.historicalDescriptionsPreserve")}
            </>
          ),
        },
        {
          id: "review",
          header: t("poimport.review"),
          cell: (row) => row.heldReasons.join("; ") || t("poimport.eligibleForIsolatedRehearsal"),
          phone: "wide",
          className: "whitespace-normal [overflow-wrap:anywhere]",
        },
      ]}
      rows={preview.data.rows}
      rowKey={(row) => row.containerId}
    />
  );
}

export function HistoricalOtwPreviewPanel(props: HistoricalOtwPreviewProps) {
  const { t, tNode } = useModuleTranslation(poimportCatalog);
  const otw = useHistoricalOtwPreview(props);
  const { preview } = otw;
  return (
    <section
      className="min-w-0 space-y-4 rounded-xl border bg-card p-3 sm:p-4"
      data-testid="properties-historical-otw-preview"
    >
      <h3 className="text-lg font-semibold">{t("poimport.transferExistingOtwContainers")}</h3>
      <p className="text-sm text-muted-foreground">{t("poimport.selectUpTo200")}</p>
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
              <p className="text-sm font-medium">{t("poimport.projectedSignedUsdMovements")}</p>
              <p className="text-xs text-muted-foreground">
                {tNode("poimport.supplierTransferErpClearing", {
                  signedTransferTotal: preview.data.groupBridgeProjection.signedTransferTotal,
                  erpClearingDelta: preview.data.groupBridgeProjection.erpClearingDelta,
                  propertiesClearingDelta: preview.data.groupBridgeProjection.propertiesClearingDelta,
                })}
              </p>
              <div className="min-w-0 overflow-x-auto">
                <BridgeProjectionTable projection={preview.data.groupBridgeProjection} />
              </div>
            </div>
          )}
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {tNode("poimport.planSha256", { digest: preview.digest })}
          </p>
          <div className="min-w-0 overflow-x-auto">
            <PreviewRowsTable preview={preview} />
          </div>
          <Button
            variant="outline"
            type="button"
            onClick={() => downloadJson(preview, "historical-otw-preview-" + props.erpCompanyId + ".json")}
          >
            {t("poimport.downloadOtwTransferPlan")}
          </Button>
        </>
      )}
    </section>
  );
}
