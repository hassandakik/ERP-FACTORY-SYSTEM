import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { receiptDisplayEquivalent } from "./retailReceiptViewingAmounts";
// The selected receipt in RetailSupplierImportHistory.
import { AlertTriangle, FileText, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import type { RetailSupplierPurchaseDetail } from "./RetailSupplierImportHistoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function RetailSupplierReceiptDetail({
  receipt,
  onReprint,
}: {
  receipt: RetailSupplierPurchaseDetail;
  onReprint: () => void;
}) {
  const equivalent = receiptDisplayEquivalent(receipt, useUsdReportProjection());
  const { t, tNode } = useModuleTranslation(retailCatalog);
  const { formatDisplayDate } = useDateFormat();
  return (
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
          {equivalent && (
            <p className="text-xs text-muted-foreground">{tNode("retail.receipt.displayEquivalent", { equivalent })}</p>
          )}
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
          <Button type="button" variant="outline" disabled={!receipt.reprintAllowed} onClick={onReprint}>
            <Printer className="me-2 h-4 w-4" />
            {receipt.sackCode ? "Print sack labels" : "Reprint received labels"}
          </Button>
        </div>
      </div>
      {!receipt.movementsMatch && (
        <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4" />
          {t("retail.retailSupplierImportHistory.stockMovementsDoNotReconcileWith")}
          <ErrorHelpButton />
        </div>
      )}
      {!receipt.barcodesMatch && (
        <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4" />
          {t("retail.retailSupplierImportHistory.oneOrMoreVariantBarcodesHave")}
          <ErrorHelpButton />
        </div>
      )}
      <RetailReceiptLines receipt={receipt} />
      <p className="text-xs text-muted-foreground">
        {t("retail.retailSupplierImportHistory.receivedQuantitiesAreOriginalSackQuantities")}
      </p>
    </div>
  );
}

function RetailReceiptLines({ receipt }: { receipt: RetailSupplierPurchaseDetail }) {
  const formatDisplayUsd = useDisplayUsdNumberFormatter(false);
  return (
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
          cell: (item) => (item.sellingPrice == null ? "—" : formatDisplayUsd(item.sellingPrice, 2)),
        },
      ]}
      rows={receipt.items}
      rowKey={(item) => item.rowNumber}
    />
  );
}
