import { PageHeader } from "@/components/PageHeader";
import { CheckCircle2, Download, PackageMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFactorySupplierReturnsState } from "./useFactorySupplierReturnsState";
import { FactorySupplierReturnsSection } from "./FactorySupplierReturnsSection";
import { FactorySupplierReturnsEntryForm } from "./FactorySupplierReturnsEntryForm";
import { FactorySupplierReturnsContent } from "./FactorySupplierReturnsContent";

interface ReturnsPageProps {
  /** Rendered as a tab of the Factory "Others" hub, whose PageHeader already titles the page. */
  embedded?: boolean;
}

export default function FactorySupplierReturns({ embedded = false }: ReturnsPageProps) {
  const state = useFactorySupplierReturnsState();
  const {
    addAllocation,
    busy,
    changeAllocation,
    combined,
    confirm,
    copy,
    detailRows,
    downloadTemplate,
    exportPostedBatch,
    exportPreview,
    exporting,
    exportingBatch,
    history,
    openBatch,
    post,
    preview,
    previewSupplierId,
    ready,
    receipt,
    removeAllocation,
    selectedBatch,
    setConfirm,
    supplierId,
    totalBales,
  } = state;
  return (
    <div className="space-y-5 max-w-full" data-testid="factory-supplier-returns">
      <ReturnsHeader copy={copy} embedded={embedded} onTemplate={() => void downloadTemplate()} />
      <FactorySupplierReturnsEntryForm state={state} />
      {preview.length > 0 && (
        <div className="rounded-lg border overflow-hidden">
          <div className="px-4 py-3 border-b flex flex-wrap gap-3 justify-between">
            <strong>
              {copy.mapping}: {combined.entries.filter((entry) => entry.valid).length}/{preview.length} {copy.validRows}
            </strong>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm">
                {copy.totalRequested}: <strong>{totalBales}</strong>
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void exportPreview()}
                disabled={busy || exporting || previewSupplierId !== supplierId}
              >
                <Download className="h-4 w-4 me-1" />
                {exporting ? copy.exporting : copy.exportPreview}
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <FactorySupplierReturnsContent
              addAllocation={addAllocation}
              busy={busy}
              changeAllocation={changeAllocation}
              combined={combined}
              copy={copy}
              preview={preview}
              receipt={receipt}
              removeAllocation={removeAllocation}
            />
          </div>
        </div>
      )}
      {preview.length > 0 && (
        <div className="rounded-lg border p-4 flex flex-wrap gap-4 items-center justify-between">
          <label className="flex gap-2 items-start text-sm">
            <input
              type="checkbox"
              checked={confirm}
              onChange={(e) => setConfirm(e.target.checked)}
              disabled={!ready || !!receipt}
              className="mt-1"
            />
            {copy.confirmation}
          </label>
          <Button disabled={!ready || !confirm || busy || !!receipt} onClick={() => void post()}>
            {busy ? copy.processing : copy.confirmButton}
          </Button>
        </div>
      )}
      {receipt && (
        <div className="border rounded-lg p-4 text-success-soft-foreground">
          <CheckCircle2 className="h-4 w-4 inline me-2" />
          {copy.batch} #{receipt.id}: {copy.successBody}
        </div>
      )}
      <FactorySupplierReturnsSection
        busy={busy}
        copy={copy}
        detailRows={detailRows}
        exportPostedBatch={exportPostedBatch}
        exportingBatch={exportingBatch}
        history={history}
        openBatch={openBatch}
        selectedBatch={selectedBatch}
      />
    </div>
  );
}

function ReturnsTitle({ copy }: { copy: ReturnType<typeof useFactorySupplierReturnsState>["copy"] }) {
  return (
    <div>
      <h2 className="text-xl font-semibold flex items-center gap-2">
        <PackageMinus className="h-5 w-5" />
        {copy.header}
      </h2>
      <p className="text-sm text-muted-foreground mt-1">{copy.intro}</p>
    </div>
  );
}

function ReturnsHeader({
  copy,
  embedded,
  onTemplate,
}: {
  copy: ReturnType<typeof useFactorySupplierReturnsState>["copy"];
  embedded: boolean;
  onTemplate: () => void;
}) {
  const templateButton = (
    <Button variant="outline" onClick={onTemplate}>
      <Download className="h-4 w-4 me-2" />
      {copy.template}
    </Button>
  );
  if (!embedded)
    return (
      <PageHeader title={copy.header} subtitle={copy.intro} icon={<PackageMinus className="h-5 w-5" />}>
        {templateButton}
      </PageHeader>
    );
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <ReturnsTitle copy={copy} />
      {templateButton}
    </div>
  );
}
