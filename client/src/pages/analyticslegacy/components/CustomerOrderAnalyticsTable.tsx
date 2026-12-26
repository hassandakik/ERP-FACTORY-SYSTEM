// Extracted from ./SalesSectionPanelCardSection.tsx
import { Fragment } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { ChevronRight } from "lucide-react";
import { formatNumber } from "@/lib/formatNumber";
import { useSalesSectionPanelState } from "./useSalesSectionPanelState";
import type { FactoryCustomerOrderAnalytics } from "@/pages/analyticslegacy/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

const formatWeight = (kg: number) => kg.toLocaleString(undefined, { maximumFractionDigits: 2 });

export function CustomerOrderAnalyticsTable({
  factoryCustomerOrderAnalytics,
  factoryOrderIncludeCharges,
  formatAmount,
  expandedOrderCustomers,
  toggleOrderCustomer,
  formatDisplayDate,
  navigate,
  setFactoryOrderPage,
  factoryOrderPage,
}: {
  factoryCustomerOrderAnalytics: FactoryCustomerOrderAnalytics;
  factoryOrderIncludeCharges: boolean;
  formatAmount: Pick<
    ReturnType<typeof useSalesSectionPanelState>,
    | "expandedOrderCustomers"
    | "factoryCustomerOrderAnalytics"
    | "factoryCustomerOrderAnalyticsError"
    | "factoryOrderDestination"
    | "factoryOrderIncludeCharges"
    | "factoryOrderPage"
    | "factoryOrderStatus"
    | "formatAmount"
    | "formatDisplayDate"
    | "loadingFactoryCustomerOrders"
    | "navigate"
    | "setFactoryOrderDestination"
    | "setFactoryOrderIncludeCharges"
    | "setFactoryOrderPage"
    | "setFactoryOrderStatus"
    | "toggleOrderCustomer"
  >["formatAmount"];
  expandedOrderCustomers: Set<string>;
  toggleOrderCustomer: (key: string) => void;
  formatDisplayDate: (date: Date | string) => string;
  navigate: Pick<
    ReturnType<typeof useSalesSectionPanelState>,
    | "expandedOrderCustomers"
    | "factoryCustomerOrderAnalytics"
    | "factoryCustomerOrderAnalyticsError"
    | "factoryOrderDestination"
    | "factoryOrderIncludeCharges"
    | "factoryOrderPage"
    | "factoryOrderStatus"
    | "formatAmount"
    | "formatDisplayDate"
    | "loadingFactoryCustomerOrders"
    | "navigate"
    | "setFactoryOrderDestination"
    | "setFactoryOrderIncludeCharges"
    | "setFactoryOrderPage"
    | "setFactoryOrderStatus"
    | "toggleOrderCustomer"
  >["navigate"];
  setFactoryOrderPage: Dispatch<SetStateAction<number>>;
  factoryOrderPage: number;
}) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2 mb-4">
        <div className="rounded-md border p-3">
          <div className="text-xs text-muted-foreground">{t("analytics.orders")}</div>
          <div className="font-semibold">{formatNumber(factoryCustomerOrderAnalytics.summary.totalOrders)}</div>
        </div>
        <div className="rounded-md border p-3">
          <div className="text-xs text-muted-foreground">{t("analytics.customers")}</div>
          <div className="font-semibold">{formatNumber(factoryCustomerOrderAnalytics.summary.uniqueCustomers)}</div>
        </div>
        <div className="rounded-md border p-3">
          <div className="text-xs text-muted-foreground">{t("analytics.balesSold")}</div>
          <div className="font-semibold">{formatNumber(factoryCustomerOrderAnalytics.summary.totalBales)}</div>
        </div>
        <TotalWeightSection factoryCustomerOrderAnalytics={factoryCustomerOrderAnalytics} />
        <div className="rounded-md border p-3">
          <div className="text-xs text-muted-foreground">
            {factoryOrderIncludeCharges ? t("analytics.invoiceTotalCharges") : t("analytics.invoiceTotalNo")}
          </div>
          <div className="font-semibold font-mono">
            {formatAmount(factoryCustomerOrderAnalytics.summary.totalInvoiceAmount)}
          </div>
        </div>
      </div>

      {factoryCustomerOrderAnalytics.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">{t("analytics.noCustomerInvoices")}</p>
      ) : (
        <div className="table-responsive">
          <Table mobileLayout="cards">
            <TableHeader className="sticky top-0 z-30 bg-background">
              <TableRow>
                <TableHead>{t("analytics.customerContainer")}</TableHead>
                <TableHead>{t("analytics.destination")}</TableHead>
                <TableHead className="text-end">{t("analytics.totalWeight")}</TableHead>
                <TableHead className="text-end">
                  {factoryOrderIncludeCharges ? t("analytics.totalCostCharges") : t("analytics.totalCostNoCharges")}
                </TableHead>
                <TableHead>{t("analytics.status")}</TableHead>
                <TableHead className="text-end">{t("analytics.date")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {factoryCustomerOrderAnalytics.rows.map((customerRow, customerIndex) => {
                const customerKey = String(customerRow.customerId ?? `unknown-${customerIndex}`);
                const expanded = expandedOrderCustomers.has(customerKey);
                const destinations = Array.from(
                  new Set(
                    customerRow.orders
                      .map((order) => order.destination?.trim())
                      .filter((value): value is string => !!value)
                  )
                );
                return (
                  <Fragment key={customerKey}>
                    <TableRow className="bg-muted/20">
                      <TableCell>
                        <button
                          type="button"
                          className="flex w-full items-center gap-2 text-start"
                          onClick={() => toggleOrderCustomer(customerKey)}
                          aria-expanded={expanded}
                          data-testid={`button-expand-customer-${customerRow.customerId ?? customerIndex}`}
                        >
                          <ChevronRight
                            className={`h-4 w-4 shrink-0 transition-transform ${expanded ? "rotate-90" : ""}`}
                          />
                          <div>
                            <div className="font-semibold">
                              {customerRow.customerName || t("analytics.unknownCustomer")}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {tNode("analytics.invoicesBales", {
                                count: Number(customerRow.invoiceCount),
                                invoiceCount: formatNumber(customerRow.invoiceCount),
                                totalBales: formatNumber(customerRow.totalBales),
                              })}
                            </div>
                          </div>
                        </button>
                      </TableCell>
                      <TableCell className="text-sm">
                        {destinations.length === 0
                          ? "—"
                          : destinations.length === 1
                            ? destinations[0]
                            : t("analytics.multipleDestinations")}
                      </TableCell>
                      <TableCell className="text-end font-mono">
                        {tNode("analytics.kg", { totalWeightKg: formatWeight(customerRow.totalWeightKg) })}
                      </TableCell>
                      <TableCell className="text-end font-mono font-semibold">
                        {formatAmount(customerRow.invoiceTotal)}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {tNode("analytics.total", { invoiceCount: formatNumber(customerRow.invoiceCount) })}
                      </TableCell>
                      <TableCell className="text-end whitespace-nowrap">
                        {formatDisplayDate(customerRow.latestOrderDate)}
                      </TableCell>
                    </TableRow>

                    {expanded &&
                      customerRow.orders.map((order) => {
                        const identifier = order.containerNumber || order.invoiceNumber || `Order #${order.orderId}`;
                        const statusLabel =
                          order.status === "FINALIZED"
                            ? t("analytics.finalized")
                            : order.status === "VERIFIED"
                              ? t("analytics.verified")
                              : t("analytics.loading2");
                        return (
                          <TableRow key={order.orderId} className="bg-background">
                            <TableCell>
                              <div className="ps-6">
                                <button
                                  type="button"
                                  className="font-mono font-semibold text-primary underline underline-offset-4 hover:no-underline"
                                  onClick={() =>
                                    navigate(
                                      factoryOrderIncludeCharges
                                        ? `/factory/sales/invoices/${order.orderId}?from=analytics`
                                        : `/factory/sales/invoices/${order.orderId}?view=no-charges&from=analytics`
                                    )
                                  }
                                  data-testid={`button-open-order-${order.orderId}`}
                                >
                                  {identifier}
                                </button>
                                {order.containerNumber && order.invoiceNumber && (
                                  <div className="text-xs text-muted-foreground mt-0.5">
                                    {tNode("analytics.invoice", { invoiceNumber: order.invoiceNumber })}
                                  </div>
                                )}
                                {!order.containerNumber && (
                                  <div className="text-xs text-muted-foreground mt-0.5">
                                    {t("analytics.invoiceLabel")}
                                  </div>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-sm">{order.destination?.trim() || "—"}</TableCell>
                            <TableCell className="text-end font-mono">
                              {tNode("analytics.kg", { totalWeightKg: formatWeight(order.totalWeightKg) })}
                            </TableCell>
                            <TableCell className="text-end font-mono font-semibold">
                              {formatAmount(order.invoiceTotal)}
                            </TableCell>
                            <TableCell>{statusLabel}</TableCell>
                            <TableCell className="text-end whitespace-nowrap">
                              {formatDisplayDate(order.orderDate)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {factoryCustomerOrderAnalytics.pagination.totalPages > 1 && (
        <PageCustomersSection
          factoryCustomerOrderAnalytics={factoryCustomerOrderAnalytics}
          setFactoryOrderPage={setFactoryOrderPage}
          factoryOrderPage={factoryOrderPage}
        />
      )}
    </>
  );
}

function TotalWeightSection({
  factoryCustomerOrderAnalytics,
}: {
  factoryCustomerOrderAnalytics: FactoryCustomerOrderAnalytics;
}) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  return (
    <div className="rounded-md border p-3">
      <div className="text-xs text-muted-foreground">{t("analytics.totalWeight")}</div>
      <div className="font-semibold font-mono">
        {tNode("analytics.kg", { totalWeightKg: formatWeight(factoryCustomerOrderAnalytics.summary.totalWeightKg) })}
      </div>
    </div>
  );
}

function PageCustomersSection({
  factoryCustomerOrderAnalytics,
  setFactoryOrderPage,
  factoryOrderPage,
}: {
  factoryCustomerOrderAnalytics: FactoryCustomerOrderAnalytics;
  setFactoryOrderPage: Dispatch<SetStateAction<number>>;
  factoryOrderPage: number;
}) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  return (
    <div className="flex items-center justify-between gap-3 pt-4">
      <div className="text-sm text-muted-foreground">
        {tNode("analytics.pageCustomers", {
          page: factoryCustomerOrderAnalytics.pagination.page,
          totalPages: factoryCustomerOrderAnalytics.pagination.totalPages,
          totalRows: formatNumber(factoryCustomerOrderAnalytics.pagination.totalRows),
        })}
      </div>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={factoryCustomerOrderAnalytics.pagination.page <= 1}
          onClick={() => setFactoryOrderPage(Math.max(1, factoryOrderPage - 1))}
        >
          {t("analytics.previous")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={
            factoryCustomerOrderAnalytics.pagination.page >= factoryCustomerOrderAnalytics.pagination.totalPages
          }
          onClick={() => setFactoryOrderPage(factoryOrderPage + 1)}
        >
          {t("analytics.next")}
        </Button>
      </div>
    </div>
  );
}
