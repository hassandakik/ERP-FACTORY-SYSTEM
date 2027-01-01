// Extracted from ./SalesSectionPanelCardSection.tsx
import { PaginationBar, type ListPager } from "@/components/PaginationBar";
import { ChevronRight } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { useSalesSectionPanelState } from "./useSalesSectionPanelState";
import type { FactoryCustomerOrderAnalytics } from "@/pages/analyticslegacy/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";
import { DataTable } from "@/components/ui/data-table";

const formatWeight = (kg: number) => kg.toLocaleString(undefined, { maximumFractionDigits: 2 });

interface CustomerOrdersProps {
  factoryCustomerOrderAnalytics: FactoryCustomerOrderAnalytics;
  factoryOrderIncludeCharges: boolean;
  formatAmount: ReturnType<typeof useSalesSectionPanelState>["formatAmount"];
  expandedOrderCustomers: Set<string>;
  toggleOrderCustomer: (key: string) => void;
  formatDisplayDate: (date: Date | string) => string;
  navigate: ReturnType<typeof useSalesSectionPanelState>["navigate"];
}

export function CustomerOrderAnalyticsTable({
  factoryCustomerOrderAnalytics,
  factoryOrderIncludeCharges,
  formatAmount,
  expandedOrderCustomers,
  toggleOrderCustomer,
  formatDisplayDate,
  navigate,
  factoryOrderPager,
}: CustomerOrdersProps & { factoryOrderPager: ListPager }) {
  const { t } = useModuleTranslation(analyticsCatalog);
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
          <CustomerOrdersTable
            {...{
              factoryCustomerOrderAnalytics,
              factoryOrderIncludeCharges,
              formatAmount,
              expandedOrderCustomers,
              toggleOrderCustomer,
              formatDisplayDate,
              navigate,
            }}
          />
        </div>
      )}

      <PaginationBar
        {...factoryOrderPager}
        pageSize={factoryCustomerOrderAnalytics.pagination.pageSize}
        totalPages={factoryCustomerOrderAnalytics.pagination.totalPages}
        total={factoryCustomerOrderAnalytics.pagination.totalRows}
        noun={t("analytics.customers")}
      />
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

type CustomerRow = FactoryCustomerOrderAnalytics["rows"][number];
type CustomerOrder = CustomerRow["orders"][number];
type OrderLine =
  | { kind: "customer"; key: string; testId: string; customer: CustomerRow; expanded: boolean }
  | { kind: "order"; key: string; order: CustomerOrder };

function orderLines(rows: CustomerRow[], expandedCustomers: Set<string>): OrderLine[] {
  return rows.flatMap((customer, index): OrderLine[] => {
    const key = String(customer.customerId ?? `unknown-${index}`);
    const expanded = expandedCustomers.has(key);
    const testId = `button-expand-customer-${customer.customerId ?? index}`;
    const line: OrderLine = { kind: "customer", key, testId, customer, expanded };
    if (!expanded) return [line];
    return [
      line,
      ...customer.orders.map((order) => ({ kind: "order" as const, key: `order-${order.orderId}`, order })),
    ];
  });
}

/** Customers with their invoice totals; opening one lists its orders underneath. */
function CustomerOrdersTable({
  factoryCustomerOrderAnalytics,
  factoryOrderIncludeCharges,
  formatAmount,
  expandedOrderCustomers,
  toggleOrderCustomer,
  formatDisplayDate,
  navigate,
}: CustomerOrdersProps) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  const destinationOf = (customer: CustomerRow) => {
    const destinations = new Set(customer.orders.map((order) => order.destination?.trim()).filter(Boolean));
    if (destinations.size > 1) return t("analytics.multipleDestinations");
    return [...destinations][0] ?? "—";
  };
  const statusOf = (status: string) => {
    if (status === "FINALIZED") return t("analytics.finalized");
    return status === "VERIFIED" ? t("analytics.verified") : t("analytics.loading2");
  };
  return (
    <DataTable
      rows={orderLines(factoryCustomerOrderAnalytics.rows, expandedOrderCustomers)}
      rowKey={(line) => line.key}
      rowProps={(line) => ({ className: line.kind === "customer" ? "bg-muted/20" : "bg-background" })}
      columns={[
        {
          id: "customer",
          header: t("analytics.customerContainer"),
          cell: (line) =>
            line.kind === "customer" ? (
              <CustomerToggle line={line} onToggle={() => toggleOrderCustomer(line.key)} />
            ) : (
              <OrderLink
                order={line.order}
                onOpen={() =>
                  navigate(
                    factoryOrderIncludeCharges
                      ? `/factory/sales/invoices/${line.order.orderId}?from=analytics`
                      : `/factory/sales/invoices/${line.order.orderId}?view=no-charges&from=analytics`
                  )
                }
              />
            ),
        },
        {
          id: "destination",
          header: t("analytics.destination"),
          className: "text-sm",
          cell: (line) =>
            line.kind === "customer" ? destinationOf(line.customer) : line.order.destination?.trim() || "—",
        },
        {
          id: "weight",
          header: t("analytics.totalWeight"),
          numeric: true,
          className: "font-mono",
          cell: (line) =>
            tNode("analytics.kg", {
              totalWeightKg: formatWeight((line.kind === "customer" ? line.customer : line.order).totalWeightKg),
            }),
        },
        {
          id: "total",
          header: factoryOrderIncludeCharges ? t("analytics.totalCostCharges") : t("analytics.totalCostNoCharges"),
          numeric: true,
          className: "font-mono font-semibold",
          cell: (line) => formatAmount((line.kind === "customer" ? line.customer : line.order).invoiceTotal),
        },
        {
          id: "status",
          header: t("analytics.status"),
          className: (line) => (line.kind === "customer" ? "text-muted-foreground" : undefined),
          cell: (line) =>
            line.kind === "customer"
              ? tNode("analytics.total", { invoiceCount: formatNumber(line.customer.invoiceCount) })
              : statusOf(line.order.status),
        },
        {
          id: "date",
          header: t("analytics.date"),
          align: "end",
          className: "whitespace-nowrap",
          cell: (line) =>
            formatDisplayDate(line.kind === "customer" ? line.customer.latestOrderDate : line.order.orderDate),
        },
      ]}
    />
  );
}

function CustomerToggle({
  line: { customer: customerRow, expanded, testId },
  onToggle,
}: {
  line: Extract<OrderLine, { kind: "customer" }>;
  onToggle: () => void;
}) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  return (
    <button
      type="button"
      className="flex w-full items-center gap-2 text-start"
      onClick={onToggle}
      aria-expanded={expanded}
      data-testid={testId}
    >
      <ChevronRight className={`h-4 w-4 shrink-0 transition-transform ${expanded ? "rotate-90" : ""}`} />
      <div>
        <div className="font-semibold">{customerRow.customerName || t("analytics.unknownCustomer")}</div>
        <div className="text-xs text-muted-foreground">
          {tNode("analytics.invoicesBales", {
            count: Number(customerRow.invoiceCount),
            invoiceCount: formatNumber(customerRow.invoiceCount),
            totalBales: formatNumber(customerRow.totalBales),
          })}
        </div>
      </div>
    </button>
  );
}

function OrderLink({ order, onOpen }: { order: CustomerOrder; onOpen: () => void }) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  const identifier = order.containerNumber || order.invoiceNumber || `Order #${order.orderId}`;
  return (
    <div className="ps-6">
      <button
        type="button"
        className="font-mono font-semibold text-primary underline underline-offset-4 hover:no-underline"
        onClick={onOpen}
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
        <div className="text-xs text-muted-foreground mt-0.5">{t("analytics.invoiceLabel")}</div>
      )}
    </div>
  );
}
