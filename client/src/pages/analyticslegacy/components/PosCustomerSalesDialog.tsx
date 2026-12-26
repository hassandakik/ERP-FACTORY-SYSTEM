import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DataTable } from "@/components/ui/data-table";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ChevronRight } from "lucide-react";
import { formatNumber } from "@/lib/formatNumber";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

interface PosAnalyticsSale {
  id: number;
  saleNumber: string;
  txDate: string;
  customerId?: number | null;
  customerName?: string | null;
  paymentType?: string | null;
  totalAmount: string;
  depositAmount?: string | null;
  currencyCode?: string | null;
  status: string;
}

interface PosAnalyticsSaleItem {
  id: number;
  productName: string;
  articleCode?: string | null;
  quantity: number;
  unitPrice: string;
  totalAmount: string;
  currencyCode?: string | null;
}

interface PosAnalyticsSaleDetail extends PosAnalyticsSale {
  items: PosAnalyticsSaleItem[];
  notes?: string | null;
}

export interface PosAnalyticsCustomer {
  customerId: number | null;
  customerName: string;
}

/**
 * Factory POS analytics drill-down: one customer's POS sales in the selected
 * date range, each expandable to its sale items.
 */
export function PosCustomerSalesDialog({
  customer,
  onClose,
  startDate,
  endDate,
  formatAmount,
  formatDisplayDate,
}: {
  customer: PosAnalyticsCustomer | null;
  onClose: () => void;
  startDate: string;
  endDate: string;
  formatAmount: (value: number) => string;
  formatDisplayDate: (value: string) => string;
}) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const [expandedPosSaleId, setExpandedPosSaleId] = useState<number | null>(null);

  const {
    data: posSalesData,
    isLoading: loadingPosSales,
    isError: posSalesError,
    refetch: refetchPosSales,
  } = useQuery<PosAnalyticsSale[]>({
    queryKey: ["/api/factory/pos/sales", "analytics-customer-detail"],
    queryFn: async () => {
      const res = await fetch("/api/factory/pos/sales", { credentials: "include" });
      if (!res.ok) throw new Error(t("analytics.failedToLoadPos"));
      return res.json();
    },
    enabled: !!customer,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const posSales = posSalesData ?? [];

  const { data: expandedPosSale, isLoading: loadingExpandedPosSale } = useQuery<PosAnalyticsSaleDetail>({
    queryKey: ["/api/factory/pos/sales", expandedPosSaleId, "analytics-detail"],
    queryFn: async () => {
      const res = await fetch(`/api/factory/pos/sales/${expandedPosSaleId}`, { credentials: "include" });
      if (!res.ok) throw new Error(t("analytics.failedToLoadPos2"));
      return res.json();
    },
    enabled: !!expandedPosSaleId,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const selectedPosSales = customer
    ? posSales.filter((sale) => {
        if (sale.status === "VOID") return false;
        if (startDate && sale.txDate < startDate) return false;
        if (endDate && sale.txDate > endDate) return false;

        if (customer.customerId !== null) {
          return sale.customerId === customer.customerId;
        }

        if (sale.customerId != null) return false;
        const saleName = (sale.customerName || t("analytics.walkInCash")).trim().toLowerCase();
        return saleName === customer.customerName.trim().toLowerCase();
      })
    : [];

  return (
    <Dialog
      open={customer !== null}
      onOpenChange={(open) => {
        if (!open) {
          setExpandedPosSaleId(null);
          onClose();
        }
      }}
    >
      <DialogContent className="w-[95vw] max-w-5xl max-h-[85vh] overflow-hidden flex flex-col">
        <SalesDetailsDialogHeader customer={customer} />

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loadingPosSales ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : posSalesError && !posSalesData ? (
            <ErrorState onAction={() => void refetchPosSales()} actionLabel={t("analytics.tryAgain")} />
          ) : selectedPosSales.length === 0 ? (
            <EmptyState title={t("analytics.noPosSalesFound")} />
          ) : (
            <DataTable
              rows={selectedPosSales}
              rowKey={(sale) => sale.id}
              onRowClick={(sale) => setExpandedPosSaleId(expandedPosSaleId === sale.id ? null : sale.id)}
              rowProps={(sale) => ({
                "data-testid": `row-pos-sale-${sale.id}`,
              })}
              renderRowDetail={(sale) =>
                expandedPosSaleId === sale.id ? (
                  <div className="p-4">
                    {loadingExpandedPosSale ? (
                      <div className="space-y-2">
                        <Skeleton className="h-10 w-full" />
                        <Skeleton className="h-10 w-full" />
                      </div>
                    ) : expandedPosSale?.id !== sale.id ? (
                      <p className="text-sm text-muted-foreground">{t("analytics.loadingSaleDetails")}</p>
                    ) : expandedPosSale.items?.length ? (
                      <DataTable
                        emptyMessage=""
                        rows={expandedPosSale.items}
                        rowKey={(item) => item.id}
                        columns={[
                          {
                            id: "item",
                            header: t("analytics.item"),
                            phone: "title",
                            className: "font-medium",
                            cell: (item) => item.productName,
                          },
                          {
                            id: "article",
                            header: t("analytics.article"),
                            className: "font-mono text-sm",
                            value: (item) => item.articleCode,
                          },
                          {
                            id: "qty",
                            header: t("analytics.qty"),
                            numeric: true,
                            className: "font-mono",
                            cell: (item) => formatNumber(Number(item.quantity || 0)),
                          },
                          {
                            id: "unit",
                            header: t("analytics.unitPrice"),
                            numeric: true,
                            className: "font-mono",
                            cell: (item) => formatAmount(parseFloat(item.unitPrice || "0")),
                          },
                          {
                            id: "total",
                            header: t("analytics.total2"),
                            numeric: true,
                            className: "font-mono font-semibold",
                            cell: (item) => formatAmount(parseFloat(item.totalAmount || "0")),
                          },
                        ]}
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground">{t("analytics.noSaleItemsFound")}</p>
                    )}

                    {expandedPosSale?.id === sale.id && expandedPosSale.notes && (
                      <div className="mt-3 text-sm">
                        <span className="text-muted-foreground">{t("analytics.notes")} </span>
                        {expandedPosSale.notes}
                      </div>
                    )}
                  </div>
                ) : null
              }
              columns={[
                {
                  id: "sale",
                  header: t("analytics.sale"),
                  phone: "title",
                  cell: (sale) => (
                    <div className="flex items-center gap-2">
                      <ChevronRight
                        className={`h-4 w-4 transition-transform ${expandedPosSaleId === sale.id ? "rotate-90" : ""}`}
                      />
                      <span className="font-mono font-semibold">{sale.saleNumber}</span>
                    </div>
                  ),
                },
                { id: "date", header: t("analytics.date"), cell: (sale) => formatDisplayDate(sale.txDate) },
                { id: "payment", header: t("analytics.payment"), cell: (sale) => sale.paymentType || "CASH" },
                {
                  id: "total",
                  header: t("analytics.total2"),
                  numeric: true,
                  className: "font-mono font-semibold",
                  cell: (sale) => formatAmount(parseFloat(sale.totalAmount || "0")),
                },
              ]}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SalesDetailsDialogHeader({ customer }: { customer: PosAnalyticsCustomer | null }) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  return (
    <DialogHeader>
      <DialogTitle>
        {tNode("analytics.salesDetails", { customerName: customer?.customerName || t("analytics.posCustomer") })}
      </DialogTitle>
    </DialogHeader>
  );
}
