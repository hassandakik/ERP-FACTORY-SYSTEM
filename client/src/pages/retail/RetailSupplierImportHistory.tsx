import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, FileText, Printer, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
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
          <DialogTitle>Sacks & supplier stock receipts</DialogTitle>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            wrapperClassName="min-w-[240px] flex-1"
            value={query}
            placeholder="Find sack code, sack reference or invoice"
            onValueChange={(value) => {
              setQuery(value);
              setOffset(0);
              setSelectedId(null);
            }}
          />
          <Button type="button" variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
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
        {isLoading && <p className="text-sm text-muted-foreground">Loading supplier purchases…</p>}
        {isError && (
          <p role="alert" className="text-sm text-destructive">
            Import history could not be loaded. No purchase data was changed.
          </p>
        )}
        {data && (
          <div className="space-y-2">
            <div className="max-h-64 overflow-auto rounded-md border">
              <MobileCardsTable className="w-full min-w-[640px] text-left text-xs">
                <thead className="sticky top-0 bg-muted">
                  <tr>
                    {["Received", "Sack", "Supplier", "Location", "Units", "Payable", "Details"].map((name) => (
                      <th key={name} className="whitespace-nowrap p-2">
                        {name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((entry) => (
                    <tr key={entry.operationId} className="border-t">
                      <td className="whitespace-nowrap p-2">{formatDisplayDate(entry.invoiceDate)}</td>
                      <td className="p-2" data-mobile-cell="title">
                        <div className="font-semibold">{entry.sackCode ?? "Not recorded"}</div>
                        {entry.sackReference && <div>{entry.sackReference}</div>}
                      </td>
                      <td className="p-2 font-medium">{entry.supplierName}</td>
                      <td className="p-2">{entry.locationName}</td>
                      <td className="p-2 tabular-nums">{entry.unitsReceived.toLocaleString()}</td>
                      <td className="whitespace-nowrap p-2 tabular-nums">
                        {formatMoneyDisplay(entry.purchaseTotal, { currency: entry.currency })}
                      </td>
                      <td className="p-2">
                        <Button
                          type="button"
                          variant={selectedId === entry.operationId ? "secondary" : "outline"}
                          size="sm"
                          onClick={() => setSelectedId(entry.operationId)}
                        >
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {!data.rows.length && (
                    <tr>
                      <td colSpan={7} className="p-5 text-center text-muted-foreground">
                        No supplier imports match this search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </MobileCardsTable>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                Showing {data.rows.length ? offset + 1 : 0}–{offset + data.rows.length} of matching records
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
                  Previous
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
                  Next
                </Button>
              </div>
            </div>
          </div>
        )}

        {loadingReceipt && selectedId && <p className="text-sm text-muted-foreground">Loading receipt details…</p>}
        {detailError && (
          <p role="alert" className="text-sm text-destructive">
            Receipt details could not be loaded.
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
                  {formatDisplayDate(receipt.invoiceDate)} · {receipt.supplierName} · {receipt.locationName} ·{" "}
                  {formatMoneyDisplay(receipt.purchaseTotal, { currency: receipt.currency })} (base {receipt.baseTotal})
                </p>
                {receipt.partialReceipt && (
                  <p className="text-xs">Partial delivery reference: {receipt.deliveryReference}</p>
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
                    Invoice attachment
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
                Stock movements do not reconcile with this receipt; printing is blocked pending investigation.
              </div>
            )}
            {!receipt.barcodesMatch && (
              <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
                <AlertTriangle className="h-4 w-4" />
                One or more variant barcodes have changed since this receipt. Reprinting is blocked to prevent printing
                a different item identity.
              </div>
            )}
            <div className="max-h-64 overflow-auto rounded-md border">
              <MobileCardsTable className="w-full min-w-[790px] text-left text-xs">
                <thead className="bg-muted">
                  <tr>
                    {[
                      "Excel row",
                      "Product / Variant",
                      "Barcode",
                      "Received",
                      "Current variant stock",
                      "Unit cost",
                      "Selling price",
                    ].map((title) => (
                      <th key={title} className="p-2">
                        {title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {receipt.items.map((item) => (
                    <tr key={item.rowNumber} className="border-t">
                      <td className="p-2" data-mobile-cell="hidden">
                        {item.rowNumber}
                      </td>
                      <td className="p-2" data-mobile-cell="title" data-mobile-card-suffix={` · Row ${item.rowNumber}`}>
                        <strong>
                          {item.brand} · {item.name || `Variant #${item.variantId}`}
                        </strong>
                        <div>
                          {item.color} / {item.size}
                        </div>
                      </td>
                      <td className="p-2 font-mono">{item.barcode}</td>
                      <td className="p-2 tabular-nums">{item.quantity}</td>
                      <td className="p-2 tabular-nums">{item.currentStockUnits ?? "—"}</td>
                      <td className="p-2 tabular-nums">
                        {receipt.currency} {item.unitCost ?? "—"}
                      </td>
                      <td className="p-2 tabular-nums">{item.sellingPrice ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </MobileCardsTable>
            </div>
            <p className="text-xs text-muted-foreground">
              Received quantities are original sack quantities. Current variant stock includes all locations and other
              receipts of the same variant; it is not the number remaining from this sack. Reprints use the original
              received quantities and require matching barcodes.
            </p>
          </div>
        )}
        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close history
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
