import type { OrderDetail } from "@/pages/factory/factoryinvoicedetail/types";
import { Button } from "@/components/ui/button";
import { FactoryDocumentCompareButton } from "../document-price-comparison/FactoryDocumentPriceComparison";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, Truck, ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { FactoryInvoiceDetailDialog3 } from "../factoryinvoicedetail/components/FactoryInvoiceDetailDialog3";
import { FactoryInvoiceDetailDialog4 } from "../factoryinvoicedetail/components/FactoryInvoiceDetailDialog4";
import { FactoryInvoiceDetailDialog5 } from "../factoryinvoicedetail/components/FactoryInvoiceDetailDialog5";
import { FactoryInvoiceDetailFinalizeDialog } from "../factoryinvoicedetail/components/FactoryInvoiceDetailFinalizeDialog";
import { FactoryInvoiceAdminTotals } from "../factoryinvoicedetail/components/FactoryInvoiceAdminTotals";
import { useFactoryInvoiceDetailPageModel, deriveFactoryInvoiceView } from "./FactoryInvoiceDetailPageModel";
import { FactoryInvoiceChargesCard } from "./FactoryInvoiceChargesCard";
import { FactoryInvoiceLinesTable } from "./FactoryInvoiceLinesTable";
import { FactoryInvoiceDetailHeader } from "./FactoryInvoiceDetailHeader";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export default function FactoryInvoiceDetail() {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const m = useFactoryInvoiceDetailPageModel();
  const { order } = m;

  if (m.isLoading) {
    return (
      <div className="flex flex-col h-full p-6 space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-6">
        <p className="text-muted-foreground" data-testid="text-not-found">
          {t("factory-sales.invoiceNotFound")}
        </p>
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => m.navigate(m.backTarget)}
          data-testid="button-back-to-list"
        >
          <ArrowLeft className="me-2 h-4 w-4 rtl:-scale-x-100" />
          {t("factory-sales.backToInvoices")}
        </Button>
      </div>
    );
  }
  const v = deriveFactoryInvoiceView(order);

  return (
    <div className="flex flex-col h-full p-6 overflow-y-auto">
      <OrderPageHeader order={order} m={m} />

      <FactoryInvoiceDetailHeader order={order} m={m} v={v} />

      {/* ── Dispatch Batch Info Card (Developer only) ───────────────────── */}
      {m.isDeveloper && order.dispatchBatchId && (
        <Card className="mb-4 border-blue-200 dark:border-blue-800">
          <CardContent className="pt-4 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-muted-foreground" />
                <span className="text-sm font-semibold">{t("factory-sales.dispatchBatch")}</span>
                {m.dispatchBatch?.batch && (
                  <span className="font-mono font-bold">{m.dispatchBatch.batch.batchNumber}</span>
                )}
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => m.navigate(`/factory/dispatch-batches/${order.dispatchBatchId}`)}
                data-testid="button-view-dispatch-batch"
              >
                <ExternalLink className="w-3.5 h-3.5 me-1.5" />
                {t("factory-sales.viewBatch")}
              </Button>
            </div>
            {m.dispatchBatch ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-2 text-sm">
                {m.dispatchBatch.proforma && (
                  <div>
                    <p className="text-xs text-muted-foreground">{t("factory-sales.proforma")}</p>
                    <p>{m.dispatchBatch.proforma.name}</p>
                  </div>
                )}
                {m.dispatchBatch.customerName && (
                  <div>
                    <p className="text-xs text-muted-foreground">{t("factory-sales.customer")}</p>
                    <p>{m.dispatchBatch.customerName}</p>
                  </div>
                )}
                {m.dispatchBatch.totals && (
                  <>
                    <div>
                      <p className="text-xs text-muted-foreground">{t("factory-sales.totalBales")}</p>
                      <p className="font-mono font-medium">{m.dispatchBatch.totals.totalBales}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">{t("factory-sales.rides")}</p>
                      <p>
                        {tNode("factory-sales.trucks", {
                          count: m.dispatchBatch.rides?.length,
                          count2: m.dispatchBatch.rides?.length || 0,
                        })}
                      </p>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t("factory-sales.loadingBatchInfo")}</p>
            )}
          </CardContent>
        </Card>
      )}

      <FactoryInvoiceLinesTable m={m} v={v} order={order} />

      <FactoryInvoiceChargesCard m={m} v={v} />

      <Card className="p-4">
        <div className="space-y-2">
          {m.isAdmin && (
            <FactoryInvoiceAdminTotals
              viewWithoutCharges={m.viewWithoutCharges}
              subtotal={v.subtotal}
              totalCharges={v.totalCharges}
              grandTotal={v.grandTotal}
            />
          )}
          <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>{t("factory-sales.totalBalesQty")}</span>
            <span data-testid="text-total-bales-qty">{v.totalBalesQty}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>{t("factory-sales.totalWeight")}</span>
            <span className="font-mono" data-testid="text-total-weight-kg">
              {tNode("factory-sales.kg7", {
                totalWeightKg: formatNumber(v.totalWeightKg, { minimumFractionDigits: 0, maximumFractionDigits: 2 }),
              })}
            </span>
          </div>
        </div>
      </Card>

      <FactoryInvoiceDetailDialog3 model={m.model} />

      {/* Bale References Dialog */}
      <FactoryInvoiceDetailFinalizeDialog model={m.model} isFinalized={v.isFinalized} />

      {/* Remove Bale Confirm Dialog */}
      <FactoryInvoiceDetailDialog4 model={m.model} />

      {/* Exchange Bale Dialog */}
      <FactoryInvoiceDetailDialog5 model={m.model} />
    </div>
  );
}

function OrderPageHeader({ order, m }: { order: OrderDetail; m: ReturnType<typeof useFactoryInvoiceDetailPageModel> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <PageHeader
      title={
        <span data-testid="text-invoice-number">
          {order.invoiceNumber || t("factory-sales.order", { id: String(order.id) })}
        </span>
      }
      backTarget={m.backTarget}
      meta={
        <>
          {m.getStatusBadge(order.status)}
          <span data-testid="text-order-date">{order.orderDate ? m.formatDisplayDate(order.orderDate) : "-"}</span>
        </>
      }
    >
      <FactoryDocumentCompareButton kind="invoice" id={order.id} />
    </PageHeader>
  );
}
