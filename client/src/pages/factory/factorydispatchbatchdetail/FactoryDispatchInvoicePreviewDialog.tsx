import { formatNumber, formatCount } from "@/lib/format";
// Extracted from ./FactoryDispatchBatchDetail.tsx
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";

import { Skeleton } from "@/components/ui/skeleton";
import { FileText, AlertTriangle } from "lucide-react";

import type { useFactoryDispatchBatchDetailModel } from "./FactoryDispatchBatchDetailModel";
import type { deriveFactoryDispatchBatchDetailView } from "./FactoryDispatchBatchDetailModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";
import { sumRows } from "@/lib/sumRows";

type InvoiceArticleRow = {
  articleCode: string;
  productName: string;
  qty: number | string;
  totalWeightKg: string;
  totalAmount: string;
};

type ProformaArticleRow = {
  articleCode: string;
  productName: string;
  proformaQty: number;
  proformaPrice: string;
  scannedQty: number;
  remaining: number;
  totalAmount: string;
};

const INVOICE_ARTICLE_COLUMNS: DataTableColumn<InvoiceArticleRow>[] = [
  {
    id: "article",
    header: <FactoryLoadingMessage k="factory-loading.article" />,
    className: "font-mono text-sm",
    cell: (a) => a.articleCode,
  },
  {
    id: "product",
    header: <FactoryLoadingMessage k="factory-loading.product" />,
    className: "text-muted-foreground text-sm",
    cell: (a) => a.productName,
  },
  { id: "bales", header: <FactoryLoadingMessage k="factory-loading.bales3" />, align: "end", cell: (a) => a.qty },
  {
    id: "weightKg",
    header: <FactoryLoadingMessage k="factory-loading.weightKg" />,
    align: "end",
    cell: (a) => formatNumber(a.totalWeightKg),
  },
  {
    id: "amount",
    header: <FactoryLoadingMessage k="factory-loading.amount" />,
    align: "end",
    className: "font-medium",
    cell: (a) => formatNumber(a.totalAmount),
  },
];

const PROFORMA_ARTICLE_COLUMNS: DataTableColumn<ProformaArticleRow>[] = [
  {
    id: "article",
    header: <FactoryLoadingMessage k="factory-loading.article" />,
    className: "font-mono text-sm",
    cell: (p) => p.articleCode,
  },
  {
    id: "product",
    header: <FactoryLoadingMessage k="factory-loading.product" />,
    className: "text-muted-foreground text-sm",
    cell: (p) => p.productName,
  },
  {
    id: "target",
    header: <FactoryLoadingMessage k="factory-loading.target" />,
    align: "end",
    cell: (p) => p.proformaQty,
    total: (rows) => formatCount(sumRows(rows, (p) => p.proformaQty)),
  },
  {
    id: "scanned",
    header: <FactoryLoadingMessage k="factory-loading.scanned" />,
    align: "end",
    cell: (p) => (
      <span className={p.scannedQty > p.proformaQty ? "text-warning-soft-foreground font-medium" : ""}>
        {p.scannedQty}
      </span>
    ),
    total: (rows) => formatCount(sumRows(rows, (p) => p.scannedQty)),
  },
  {
    id: "remaining",
    header: <FactoryLoadingMessage k="factory-loading.remaining" />,
    align: "end",
    cell: (p) => (
      <span
        className={
          p.remaining < 0 ? "text-warning-soft-foreground" : p.remaining === 0 ? "text-success-soft-foreground" : ""
        }
      >
        {p.remaining}
      </span>
    ),
    total: (rows) => formatCount(sumRows(rows, (p) => p.remaining)),
  },
  {
    id: "amount",
    header: <FactoryLoadingMessage k="factory-loading.amount" />,
    align: "end",
    cell: (p) => formatNumber(p.totalAmount),
    total: (rows) => formatNumber(sumRows(rows, (p) => p.totalAmount)),
  },
];

export function FactoryDispatchInvoicePreviewDialog({
  bd,
  view,
}: {
  bd: ReturnType<typeof useFactoryDispatchBatchDetailModel>;
  view: ReturnType<typeof deriveFactoryDispatchBatchDetailView>;
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Dialog open={bd.previewOpen} onOpenChange={bd.setPreviewOpen}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tNode("factory-loading.invoicePreview", { batchNumber: view.batch.batchNumber })}</DialogTitle>
          <DialogDescription>{t("factory-loading.reviewAllDispatchedBales")}</DialogDescription>
        </DialogHeader>

        {bd.previewLoading ? (
          <div className="space-y-2 py-4">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        ) : bd.preview ? (
          <div className="space-y-4">
            {bd.preview.blockers.length > 0 && (
              <div className="rounded-md border border-warning-soft-border bg-warning-soft p-3 space-y-1">
                <p className="text-sm font-medium flex items-center gap-1.5 text-warning-soft-foreground">
                  <AlertTriangle className="w-4 h-4" /> {t("factory-loading.cannotGenerateInvoiceYet")}
                </p>
                {bd.preview.blockers.map((b, i) => (
                  <p key={i} className="text-sm text-warning-soft-foreground">
                    {b}
                  </p>
                ))}
              </div>
            )}

            {bd.preview.proformaProgress.length > 0 && (
              <div>
                <p className="text-sm font-medium mb-2">{t("factory-loading.proformaProgress")}</p>
                <DataTable
                  columns={PROFORMA_ARTICLE_COLUMNS}
                  rows={bd.preview.proformaProgress}
                  rowKey={(p) => p.articleCode}
                />
              </div>
            )}

            <div>
              <p className="text-sm font-medium mb-2">{t("factory-loading.articleBreakdown")}</p>
              <DataTable
                columns={INVOICE_ARTICLE_COLUMNS}
                rows={bd.preview.articleLines}
                rowKey={(a) => a.articleCode}
              />
            </div>

            <div className="flex justify-between items-center bg-muted/40 rounded-md px-4 py-3 text-sm">
              <span className="text-muted-foreground">
                {tNode("factory-loading.balesKg5", {
                  totalBales: bd.preview.totals?.totalBales || 0,
                  fmt: formatNumber(bd.preview.totals?.totalWeightKg || 0),
                })}
              </span>
              <span className="font-bold text-base">
                {view.batch.currency} {formatNumber(bd.preview.totals?.grandTotal || 0)}
              </span>
            </div>

            {bd.preview.canGenerate && (
              <div className="space-y-2">
                <Label>{t("factory-loading.invoiceDate")}</Label>
                <Input
                  type="date"
                  value={bd.invoiceDate}
                  onChange={(e) => bd.setInvoiceDate(e.target.value)}
                  data-testid="input-invoice-date"
                />
              </div>
            )}
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => bd.setPreviewOpen(false)}>
            {t("factory-loading.close")}
          </Button>
          {bd.recordChanges.allowed && bd.preview?.canGenerate && (
            <Button
              onClick={() => bd.setGenerateOpen(true)}
              disabled={!bd.preview.canGenerate}
              data-testid="button-generate-invoice-from-preview"
            >
              <FileText className="w-4 h-4 me-1.5" /> {t("factory-loading.generateInvoice")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
