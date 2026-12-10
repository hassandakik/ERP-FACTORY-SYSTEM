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
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2 mb-4">
        <div className="rounded-md border p-3">
          <div className="text-xs text-muted-foreground">Orders</div>
          <div className="font-semibold">{formatNumber(factoryCustomerOrderAnalytics.summary.totalOrders)}</div>
        </div>
        <div className="rounded-md border p-3">
          <div className="text-xs text-muted-foreground">Customers</div>
          <div className="font-semibold">{formatNumber(factoryCustomerOrderAnalytics.summary.uniqueCustomers)}</div>
        </div>
        <div className="rounded-md border p-3">
          <div className="text-xs text-muted-foreground">Bales Sold</div>
          <div className="font-semibold">{formatNumber(factoryCustomerOrderAnalytics.summary.totalBales)}</div>
        </div>
        <div className="rounded-md border p-3">
          <div className="text-xs text-muted-foreground">Total Weight</div>
          <div className="font-semibold font-mono">
            {factoryCustomerOrderAnalytics.summary.totalWeightKg.toLocaleString(undefined, {
              maximumFractionDigits: 2,
            })}{" "}
            kg
          </div>
        </div>
        <div className="rounded-md border p-3">
          <div className="text-xs text-muted-foreground">
            {factoryOrderIncludeCharges ? "Invoice Total (With Charges)" : "Invoice Total (No Charges)"}
          </div>
          <div className="font-semibold font-mono">
            {formatAmount(factoryCustomerOrderAnalytics.summary.totalInvoiceAmount)}
          </div>
        </div>
      </div>

      {factoryCustomerOrderAnalytics.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">No customer invoices for this period</p>
      ) : (
        <div className="table-responsive">
          <Table mobileLayout="cards">
            <TableHeader className="sticky top-0 z-30 bg-background">
              <TableRow>
                <TableHead>Customer / Container</TableHead>
                <TableHead>Destination</TableHead>
                <TableHead className="text-right">Total Weight</TableHead>
                <TableHead className="text-right">
                  {factoryOrderIncludeCharges ? "Total Cost (With Charges)" : "Total Cost (No Charges)"}
                </TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Date</TableHead>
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
                          className="flex w-full items-center gap-2 text-left"
                          onClick={() => toggleOrderCustomer(customerKey)}
                          aria-expanded={expanded}
                          data-testid={`button-expand-customer-${customerRow.customerId ?? customerIndex}`}
                        >
                          <ChevronRight
                            className={`h-4 w-4 shrink-0 transition-transform ${expanded ? "rotate-90" : ""}`}
                          />
                          <div>
                            <div className="font-semibold">{customerRow.customerName || "Unknown customer"}</div>
                            <div className="text-xs text-muted-foreground">
                              {formatNumber(customerRow.invoiceCount)}{" "}
                              {customerRow.invoiceCount === 1 ? "invoice" : "invoices"} ·{" "}
                              {formatNumber(customerRow.totalBales)} bales
                            </div>
                          </div>
                        </button>
                      </TableCell>
                      <TableCell className="text-sm">
                        {destinations.length === 0
                          ? "—"
                          : destinations.length === 1
                            ? destinations[0]
                            : "Multiple destinations"}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {customerRow.totalWeightKg.toLocaleString(undefined, {
                          maximumFractionDigits: 2,
                        })}{" "}
                        kg
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold">
                        {formatAmount(customerRow.invoiceTotal)}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatNumber(customerRow.invoiceCount)} total
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {formatDisplayDate(customerRow.latestOrderDate)}
                      </TableCell>
                    </TableRow>

                    {expanded &&
                      customerRow.orders.map((order) => {
                        const identifier = order.containerNumber || order.invoiceNumber || `Order #${order.orderId}`;
                        const statusLabel =
                          order.status === "FINALIZED"
                            ? "Finalized"
                            : order.status === "VERIFIED"
                              ? "Verified"
                              : "Loading";
                        return (
                          <TableRow key={order.orderId} className="bg-background">
                            <TableCell>
                              <div className="pl-6">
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
                                    Invoice {order.invoiceNumber}
                                  </div>
                                )}
                                {!order.containerNumber && (
                                  <div className="text-xs text-muted-foreground mt-0.5">Invoice</div>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-sm">{order.destination?.trim() || "—"}</TableCell>
                            <TableCell className="text-right font-mono">
                              {order.totalWeightKg.toLocaleString(undefined, {
                                maximumFractionDigits: 2,
                              })}{" "}
                              kg
                            </TableCell>
                            <TableCell className="text-right font-mono font-semibold">
                              {formatAmount(order.invoiceTotal)}
                            </TableCell>
                            <TableCell>{statusLabel}</TableCell>
                            <TableCell className="text-right whitespace-nowrap">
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
        <div className="flex items-center justify-between gap-3 pt-4">
          <div className="text-sm text-muted-foreground">
            Page {factoryCustomerOrderAnalytics.pagination.page} of{" "}
            {factoryCustomerOrderAnalytics.pagination.totalPages}
            {" · "}
            {formatNumber(factoryCustomerOrderAnalytics.pagination.totalRows)} customers
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={factoryCustomerOrderAnalytics.pagination.page <= 1}
              onClick={() => setFactoryOrderPage(Math.max(1, factoryOrderPage - 1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={
                factoryCustomerOrderAnalytics.pagination.page >= factoryCustomerOrderAnalytics.pagination.totalPages
              }
              onClick={() => setFactoryOrderPage(factoryOrderPage + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
