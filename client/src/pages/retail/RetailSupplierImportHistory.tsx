import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, FileText, Printer, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchField } from "@/components/ui/search-field";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { getJson } from "./retailInventoryTypes";
import { appendReceiptFilters, EMPTY_RECEIPT_FILTERS, RetailReceiptFilterFields } from "./RetailReceiptFilterFields";
import {
  buildRetailSupplierReceiptLabelItems,
  type RetailSupplierReceiptLabelItem,
} from "./retailSupplierReceiptLabels";
import type { RetailSupplierPurchaseDetail, RetailSupplierHistoryPage } from "./RetailSupplierImportHistoryTypes";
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
  const { t, tNode } = useModuleTranslation(retailCatalog);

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
            <RefreshCw className="mr-2 h-4 w-4" />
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
                  cell: (entry) => formatMoneyDisplay(entry.purchaseTotal, { currency: entry.currency }),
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
          </p>
        )}
        {receipt && selectedId === receipt.operationId && (
          <div className="space-y-3 rounded-lg border p-3">
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                <h3 className="font-medium">
                  {receipt.sackCode ?? `Receipt #${receipt.operationId}`}
                  {receipt.sackReference ? ` · ${receipt.sackReference}` : ""}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {tNode("retail.retailSupplierImportHistory.base", {
                    invoiceDate: formatDisplayDate(receipt.invoiceDate),
                    supplierName: receipt.supplierName,
                    locationName: receipt.locationName,
                    purchaseTotal: formatMoneyDisplay(receipt.purchaseTotal, { currency: receipt.currency }),
                    baseTotal: receipt.baseTotal,
                  })}
                </p>
                {receipt.partialReceipt && (
                  <p className="text-xs">
                    {tNode("retail.retailSupplierImportHistory.partialDeliveryReference", {
                      deliveryReference: receipt.deliveryReference,
                    })}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {receipt.invoiceFile && (
                  <a
                    href={receipt.invoiceFile.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border px-3 py-2 text-sm hover:bg-muted"
                  >
                    <FileText className="h-4 w-4" />
                    {t("retail.retailSupplierImportHistory.invoiceAttachment")}
                  </a>
                )}
                <Button type="button" variant="outline" disabled={!receipt.reprintAllowed} onClick={handleReprint}>
                  <Printer className="mr-2 h-4 w-4" />
                  {receipt.sackCode ? "Print sack labels" : "Reprint received labels"}
                </Button>
              </div>
            </div>
            {!receipt.movementsMatch && (
              <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
                <AlertTriangle className="h-4 w-4" />
                {t("retail.retailSupplierImportHistory.stockMovementsDoNotReconcileWith")}
              </div>
            )}
            {!receipt.barcodesMatch && (
              <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
                <AlertTriangle className="h-4 w-4" />
                {t("retail.retailSupplierImportHistory.oneOrMoreVariantBarcodesHave")}
              </div>
            )}
            <DataTable
              className="text-xs"
              minimumWidth="790px"
              maxHeight="16rem"
              columns={[
                { id: "row", header: "Excel row", cell: (item) => item.rowNumber },
                {
                  id: "product",
                  header: "Product / Variant",
                  cell: (item) => (
                    <>
                      <strong>
                        {item.brand} · {item.name || `Variant #${item.variantId}`}
                      </strong>
                      <div>
                        {item.color} / {item.size}
                      </div>
                    </>
                  ),
                },
                { id: "barcode", header: "Barcode", className: "font-mono", cell: (item) => item.barcode },
                { id: "received", header: "Received", className: "tabular-nums", cell: (item) => item.quantity },
                {
                  id: "stock",
                  header: "Current variant stock",
                  className: "tabular-nums",
                  cell: (item) => item.currentStockUnits ?? "—",
                },
                {
                  id: "unitCost",
                  header: "Unit cost",
                  className: "tabular-nums",
                  cell: (item) => `${receipt.currency} ${item.unitCost ?? "—"}`,
                },
                {
                  id: "sellingPrice",
                  header: "Selling price",
                  className: "tabular-nums",
                  cell: (item) => item.sellingPrice ?? "—",
                },
              ]}
              rows={receipt.items}
              rowKey={(item) => item.rowNumber}
            />
            <p className="text-xs text-muted-foreground">
              {t("retail.retailSupplierImportHistory.receivedQuantitiesAreOriginalSackQuantities")}
            </p>
          </div>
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
