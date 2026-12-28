import { formatDateTime, formatCount, formatQuantity } from "@/lib/format";
import { ErrorText } from "@/components/error-help/ErrorText";
import { Link } from "wouter";
import { ExternalLink, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CustomerLoadingProduct, HistoryResponse } from "./customerLoadingTypes";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { TableTotals } from "@/components/ui/table-totals";
import { sumRows } from "@/lib/sumRows";

interface CustomerLoadingHistoryDialogProps {
  product: CustomerLoadingProduct | null;
  onClose: () => void;
  customerName?: string;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  data?: HistoryResponse;
}

export function CustomerLoadingHistoryDialog({
  product,
  onClose,
  customerName,
  isLoading,
  isError,
  error,
  data,
}: CustomerLoadingHistoryDialogProps) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <Dialog
      open={Boolean(product)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[85vh] max-w-4xl overflow-hidden p-0">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>{tNode("factory-stock.loadingHistory", { name: product?.name })}</DialogTitle>
          <DialogDescription>{tNode("factory-stock.sourceLoadingSessionsFor", { customerName })}</DialogDescription>
        </DialogHeader>
        <div className="overflow-auto p-6">
          {isLoading ? (
            <div className="flex min-h-[180px] items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : isError ? (
            <ErrorText className="text-sm text-destructive">{error?.message}</ErrorText>
          ) : data?.history.length ? (
            <MobileCardsTable className="w-full min-w-[760px] text-sm">
              <DateSection />
              <tbody>
                {data.history.map((row) => (
                  <tr key={`${row.sessionId}-${row.invoiceId}`} className="border-b">
                    <td className="px-3 py-2 whitespace-nowrap">
                      {formatDateTime(row.lastScanAt || row.completedAt || row.startedAt, { placeholder: "—" })}
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        href={`/factory/sales/invoices/${row.invoiceId}`}
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                      >
                        {tNode("factory-stock.invoice2", { invoiceId: row.invoiceId })}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      <div>{row.truckNo || "—"}</div>
                      <div className="text-xs text-muted-foreground">{row.driverName || ""}</div>
                    </td>
                    <td className="px-3 py-2 text-end font-medium tabular-nums">{formatCount(row.balesLoaded)}</td>
                    <td className="px-3 py-2 text-end tabular-nums">{formatQuantity(row.kgLoaded, 1)}</td>
                    <td className="px-3 py-2">
                      <Badge variant="outline">{row.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
              <LoadingHistoryTotals history={data.history} />
            </MobileCardsTable>
          ) : (
            <div className="py-10 text-center text-sm text-muted-foreground">
              {t("factory-stock.noNonCancelledLoading")}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DateSection() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <thead className="bg-muted">
      <tr>
        <th className="px-3 py-2 text-start">{t("factory-stock.date")}</th>
        <th className="px-3 py-2 text-start">{t("factory-stock.invoice")}</th>
        <th className="px-3 py-2 text-start">{t("factory-stock.truckDriver")}</th>
        <th className="px-3 py-2 text-end">{t("factory-stock.bales2")}</th>
        <th className="px-3 py-2 text-end">KG</th>
        <th className="px-3 py-2 text-start">{t("factory-stock.status")}</th>
      </tr>
    </thead>
  );
}

function LoadingHistoryTotals({ history }: Pick<HistoryResponse, "history">) {
  return (
    <TableTotals
      labelSpan={3}
      totals={[
        formatCount(sumRows(history, (row) => row.balesLoaded)),
        formatQuantity(
          sumRows(history, (row) => row.kgLoaded),
          1
        ),
      ]}
      trailing={1}
    />
  );
}
