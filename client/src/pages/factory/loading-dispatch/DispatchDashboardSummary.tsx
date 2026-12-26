// Extracted from ./FactoryDispatchOrderDashboard.tsx
import { FileText, Package, Truck, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { fmtAmount, fmtCount, type Overview } from "./FactoryDispatchOrderDashboardTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export function DispatchDashboardSummary({ value, label }: { value: Overview; label: (status: string) => string }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <>
      <div className="flex flex-wrap gap-2 text-xs">
        {value.order.customerName && <Badge variant="outline">{value.order.customerName}</Badge>}
        <Badge variant="outline">{value.order.containerNumber ?? t("factory-loading.noContainerNumber")}</Badge>
        <Badge variant="secondary">{label(value.order.status)}</Badge>
        {value.summary.signed && <Badge variant="outline">{t("factory-loading.signedReconciliation")}</Badge>}
        {value.summary.finalized && (
          <Badge variant="outline">
            {tNode("factory-loading.invoice", {
              invoiceNumber: value.invoice?.invoiceNumber ?? value.order.invoiceNumber,
            })}
          </Badge>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        {(
          [
            [
              t("factory-loading.trucksClosed"),
              fmtCount(value.summary.closedTrips) + " / " + fmtCount(value.summary.tripCount),
              Truck,
            ],
            [
              t("factory-loading.physicallyScanned"),
              t("factory-loading.bales", { fmtCount: String(fmtCount(value.summary.uniqueScannedBales)) }),
              Package,
            ],
            [
              t("factory-loading.postedTripReceivable"),
              value.schemaReady ? "$ " + fmtAmount(value.summary.tripCustomerTotal) : t("factory-loading.notInstalled"),
              Wallet,
            ],
            [
              t("factory-loading.oneFinalInvoice"),
              value.summary.finalized
                ? "$ " + fmtAmount(value.summary.invoiceTotal)
                : t("factory-loading.notFinalized"),
              FileText,
            ],
          ] as const
        ).map(([heading, number, Icon]) => (
          <div key={heading} className="flex min-w-0 gap-2 rounded-xl border border-border bg-muted/30 p-3">
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-300" />
            <div className="min-w-0">
              <p className="text-[11px] text-muted-foreground">{heading}</p>
              <p className="mt-1 break-words font-mono text-sm font-semibold">{number}</p>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
