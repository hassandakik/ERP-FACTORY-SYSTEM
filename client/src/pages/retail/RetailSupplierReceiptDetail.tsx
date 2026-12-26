import { ErrorText } from "@/components/error-help/ErrorText";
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
            {receipt.sackCode ?? t("retail.receipt2", { operationId: receipt.operationId })}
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
            {receipt.sackCode ? t("retail.printSackLabels") : t("retail.reprintReceivedLabels")}
          </Button>
        </div>
      </div>
      {!receipt.movementsMatch && (
        <ErrorText role="alert" className="flex items-center gap-2 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4" />
          {t("retail.retailSupplierImportHistory.stockMovementsDoNotReconcileWith")}
        </ErrorText>
      )}
      {!receipt.barcodesMatch && (
        <ErrorText role="alert" className="flex items-center gap-2 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4" />
          {t("retail.retailSupplierImportHistory.oneOrMoreVariantBarcodesHave")}
        </ErrorText>
      )}
      <RetailReceiptLines receipt={receipt} />
      <p className="text-xs text-muted-foreground">
        {t("retail.retailSupplierImportHistory.receivedQuantitiesAreOriginalSackQuantities")}
      </p>
    </div>
  );
}

function RetailReceiptLines({ receipt }: { receipt: RetailSupplierPurchaseDetail }) {
  const { t } = useModuleTranslation(retailCatalog);
  const formatDisplayUsd = useDisplayUsdNumberFormatter(false);
  return (
    <DataTable
      className="text-xs"
      minimumWidth="790px"
      maxHeight="16rem"
      columns={[
        { id: "row", header: t("retail.excelRow"), cell: (item) => item.rowNumber },
        {
          id: "product",
          header: t("retail.productVariant"),
          cell: (item) => (
            <>
              <strong>
                {item.brand} · {item.name || t("retail.variant2", { variantId: item.variantId })}
              </strong>
              <div>
                {item.color} / {item.size}
              </div>
            </>
          ),
        },
        { id: "barcode", header: t("retail.barcode"), className: "font-mono", cell: (item) => item.barcode },
        { id: "received", header: t("retail.received"), className: "tabular-nums", cell: (item) => item.quantity },
        {
          id: "stock",
          header: t("retail.currentVariantStock"),
          className: "tabular-nums",
          cell: (item) => item.currentStockUnits ?? "—",
        },
        {
          id: "unitCost",
          header: t("retail.unitCost"),
          className: "tabular-nums",
          cell: (item) => `${receipt.currency} ${item.unitCost ?? "—"}`,
        },
        {
          id: "sellingPrice",
          header: t("retail.sellingPrice"),
          className: "tabular-nums",
          cell: (item) => (item.sellingPrice == null ? "—" : formatDisplayUsd(item.sellingPrice, 2)),
        },
      ]}
      rows={receipt.items}
      rowKey={(item) => item.rowNumber}
    />
  );
}
