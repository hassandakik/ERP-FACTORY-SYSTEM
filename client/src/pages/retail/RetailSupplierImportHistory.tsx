import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { RetailReceiptViewingAmount } from "./RetailReceiptViewingAmount";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchField } from "@/components/ui/search-field";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { getJson } from "./retailInventoryTypes";
import { appendReceiptFilters, EMPTY_RECEIPT_FILTERS, RetailReceiptFilterFields } from "./RetailReceiptFilterFields";
import {
  buildRetailSupplierReceiptLabelItems,
  type RetailSupplierReceiptLabelItem,
} from "./retailSupplierReceiptLabels";
import type { RetailSupplierPurchaseDetail, RetailSupplierHistoryPage } from "./RetailSupplierImportHistoryTypes";
import { RetailSupplierReceiptDetail } from "./RetailSupplierReceiptDetail";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
export type {
  RetailSupplierPurchaseHistoryEntry,
  RetailSupplierPurchaseDetail,
} from "./RetailSupplierImportHistoryTypes";

export function RetailSupplierImportHistory({
  open,
  onOpenChange,
  companyId,
  onReprint,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: number;
  onReprint: (items: RetailSupplierReceiptLabelItem[]) => void;
}) {
  const projection = useUsdReportProjection();
  const { t } = useModuleTranslation(retailCatalog);

  const { formatDisplayDate } = useDateFormat();
  const [query, setQuery] = useState("");
  const [receiptFilters, setReceiptFilters] = useState(EMPTY_RECEIPT_FILTERS);
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const limit = 25;
  const { data, isLoading, isError, refetch, isFetching } = useQuery<RetailSupplierHistoryPage>({
    queryKey: ["retail-supplier-import-history", companyId, query, offset, receiptFilters],
    queryFn: () =>
      getJson(
        `/api/retail/supplier-import/history?${appendReceiptFilters(new URLSearchParams({ limit: String(limit), offset: String(offset), query: query.trim() }), receiptFilters)}`
      ),
    enabled: open && companyId > 0,
    retry: false,
  });
  const {
    data: receipt,
    isLoading: loadingReceipt,
    isError: detailError,
  } = useQuery<RetailSupplierPurchaseDetail>({
    queryKey: ["retail-supplier-import-detail", companyId, selectedId],
    queryFn: () => getJson(`/api/retail/supplier-import/history/${selectedId}`),
    enabled: open && companyId > 0 && selectedId !== null,
    retry: false,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const handleReprint = () => {
    if (!receipt || receipt.operationId !== selectedId || !receipt.reprintAllowed) return;
    const lines = buildRetailSupplierReceiptLabelItems(
      receipt.items,
      receipt.items.map((item) => ({
        rowNumber: item.rowNumber,
        name: item.name ?? item.barcode,
        brand: item.brand ?? "Other / No Brand",
        color: item.color ?? "Default",
        size: item.size ?? "One Size",
      }))
    );
    onReprint(lines);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("retail.retailSupplierImportHistory.sacksSupplierStockReceipts")}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            wrapperClassName="min-w-[240px] flex-1"
            value={query}
            placeholder={t("retail.retailSupplierImportHistory.findSackCodeSackReferenceOr")}
            onValueChange={(value) => {
              setQuery(value);
              setOffset(0);
              setSelectedId(null);
            }}
          />
          <Button type="button" variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
            <RefreshCw className="me-2 h-4 w-4" />
            {t("retail.retailSupplierImportHistory.refresh")}
          </Button>
        </div>
        <RetailReceiptFilterFields
          value={receiptFilters}
          onChange={(value) => {
            setReceiptFilters(value);
            setOffset(0);
            setSelectedId(null);
          }}
        />
        {isLoading && (
          <p className="text-sm text-muted-foreground">
            {t("retail.retailSupplierImportHistory.loadingSupplierPurchases")}
          </p>
        )}
        {isError && (
          <p role="alert" className="text-sm text-destructive">
            {t("retail.retailSupplierImportHistory.importHistoryCouldNotBeLoaded")}
            <ErrorHelpButton />
          </p>
        )}
        {data && (
          <div className="space-y-2">
            <DataTable
              className="text-xs"
              minimumWidth="640px"
              maxHeight="16rem"
              columns={[
                {
                  id: "received",
                  header: "Received",
                  className: "whitespace-nowrap",
                  cell: (entry) => formatDisplayDate(entry.invoiceDate),
                },
                {
                  id: "sack",
                  header: "Sack",
                  cell: (entry) => (
                    <>
                      <div className="font-semibold">{entry.sackCode ?? "Not recorded"}</div>
                      {entry.sackReference && <div>{entry.sackReference}</div>}
                    </>
                  ),
                },
                { id: "supplier", header: "Supplier", className: "font-medium", cell: (entry) => entry.supplierName },
                { id: "location", header: "Location", cell: (entry) => entry.locationName },
                {
                  id: "units",
                  header: "Units",
                  className: "tabular-nums",
                  cell: (entry) => entry.unitsReceived.toLocaleString(),
                },
                {
                  id: "payable",
                  header: "Payable",
                  className: "whitespace-nowrap tabular-nums",
                  cell: (entry) => <RetailReceiptViewingAmount receipt={entry} projection={projection} />,
                },
                {
                  id: "details",
                  header: "Details",
                  phone: "actions",
                  cell: (entry) => (
                    <Button
                      type="button"
                      variant={selectedId === entry.operationId ? "secondary" : "outline"}
                      size="sm"
                      onClick={() => setSelectedId(entry.operationId)}
                    >
                      {t("retail.retailSupplierImportHistory.view")}
                    </Button>
                  ),
                },
              ]}
              rows={data.rows}
              rowKey={(entry) => entry.operationId}
              emptyMessage="No supplier imports match this search."
            />
            <ReceiptHistoryPagination {...{ data, offset, limit, setOffset, setSelectedId }} />
          </div>
        )}

        {loadingReceipt && selectedId && (
          <p className="text-sm text-muted-foreground">
            {t("retail.retailSupplierImportHistory.loadingReceiptDetails")}
          </p>
        )}
        {detailError && (
          <p role="alert" className="text-sm text-destructive">
            {t("retail.retailSupplierImportHistory.receiptDetailsCouldNotBeLoaded")}
            <ErrorHelpButton />
          </p>
        )}
        {receipt && selectedId === receipt.operationId && (
          <RetailSupplierReceiptDetail receipt={receipt} onReprint={handleReprint} />
        )}
        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("retail.retailSupplierImportHistory.closeHistory")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ReceiptHistoryPagination({
  data,
  offset,
  limit,
  setOffset,
  setSelectedId,
}: {
  data: RetailSupplierHistoryPage;
  offset: number;
  limit: number;
  setOffset: (offset: number) => void;
  setSelectedId: (id: number | null) => void;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-muted-foreground">
        {t("retail.retailSupplierImportHistory.showing")} {data.rows.length ? offset + 1 : 0}
        {tNode("retail.retailSupplierImportHistory.ofMatchingRecords", { value: offset + data.rows.length })}
        {data.nextOffset !== null ? " (more available)" : ""}
      </span>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={offset === 0}
          onClick={() => {
            setOffset(Math.max(0, offset - limit));
            setSelectedId(null);
          }}
        >
          {t("retail.retailSupplierImportHistory.previous")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={data.nextOffset === null}
          onClick={() => {
            setOffset(data.nextOffset ?? offset);
            setSelectedId(null);
          }}
        >
          {t("retail.retailSupplierImportHistory.next")}
        </Button>
      </div>
    </div>
  );
}
