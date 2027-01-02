import { SURFACE_CLASS } from "@/components/pageLook";
import type { DataTableColumn } from "@/components/ui/data-table";
import { DataTable } from "@/components/ui/data-table";
// Extracted from ./SalesSectionPanelCards.tsx
import { Card } from "@/components/ui/card";
import { TableCell, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { useSalesSectionPanelState } from "./useSalesSectionPanelState";
import { EmptyState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog, AnalyticsMessage, analyticsText } from "@/i18n/catalog/analytics";

type SalesCardProps = Pick<
  ReturnType<typeof useSalesSectionPanelState>,
  "factoryPosSummary" | "formatAmount" | "loadingFactoryPos" | "setSelectedPosCustomer"
>;
export function FactoryPosSalesCard({
  factoryPosSummary,
  formatAmount,
  loadingFactoryPos,
  setSelectedPosCustomer,
}: SalesCardProps) {
  const { t } = useModuleTranslation(analyticsCatalog);
  return (
    <Card className={`${SURFACE_CLASS} border-0 p-6`}>
      <div className="mb-4">
        <h3 className="text-lg font-medium">{t("analytics.factoryPos")}</h3>
        <p className="text-sm text-muted-foreground mt-1">{t("analytics.pointSale")}</p>
      </div>
      {loadingFactoryPos ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : !factoryPosSummary || (factoryPosSummary.byCustomer ?? []).length === 0 ? (
        <EmptyState title={t("analytics.noFactoryPosSales")} />
      ) : (
        <div className="table-responsive">
          <DataTable
            rows={factoryPosSummary.byCustomer ?? []}
            rowKey={(row, idx) => row.customerId ?? `${row.customerName}-${idx}`}
            onRowClick={(row) =>
              setSelectedPosCustomer({
                customerId: row.customerId,
                customerName: row.customerName || t("analytics.walkInCash"),
              })
            }
            rowProps={(row, idx) => ({
              className: "cursor-pointer hover:bg-muted/50",
              "data-testid": `row-pos-customer-${row.customerId ?? `walk-in-${idx}`}`,
            })}
            footerRows={
              factoryPosSummary.grand && (
                <TableRow className="font-semibold border-t-2">
                  <TableCell>{t("analytics.totalLabel")}</TableCell>
                  <TableCell className="text-end hidden sm:table-cell">{factoryPosSummary.grand.sales}</TableCell>
                  <TableCell className="text-end font-mono">
                    {formatAmount(parseFloat(factoryPosSummary.grand.totalAmount))}
                  </TableCell>
                  <TableCell className="text-end font-mono text-success-soft-foreground hidden sm:table-cell">
                    {formatAmount(parseFloat(factoryPosSummary.grand.cashSales))}
                  </TableCell>
                  <TableCell className="text-end font-mono text-primary hidden sm:table-cell">
                    {formatAmount(parseFloat(factoryPosSummary.grand.creditSales))}
                  </TableCell>
                  <TableCell className="text-end font-mono hidden sm:table-cell">
                    {formatAmount(parseFloat(factoryPosSummary.grand.depositAmount))}
                  </TableCell>
                </TableRow>
              )
            }
            columns={customerColumns(setSelectedPosCustomer, formatAmount)}
          />
        </div>
      )}
    </Card>
  );
}
function customerColumns(
  setSelectedPosCustomer: SalesCardProps["setSelectedPosCustomer"],
  formatAmount: SalesCardProps["formatAmount"]
): DataTableColumn<NonNullable<NonNullable<SalesCardProps["factoryPosSummary"]>["byCustomer"]>[number]>[] {
  return [
    {
      id: "customer",
      header: analyticsText("analytics.customer"),
      className: "font-medium",
      cell: (row, idx) => (
        <>
          <button
            type="button"
            className="text-start text-primary underline underline-offset-4 hover:no-underline"
            onClick={(event) => {
              event.stopPropagation();
              setSelectedPosCustomer({
                customerId: row.customerId,
                customerName: row.customerName || analyticsText("analytics.walkInCash"),
              });
            }}
            data-testid={`button-pos-customer-${row.customerId ?? `walk-in-${idx}`}`}
          >
            {row.customerName || <AnalyticsMessage k="analytics.walkCash" />}
          </button>
        </>
      ),
    },
    {
      id: "transactions",
      header: analyticsText("analytics.transactions"),
      headerClassName: "text-end hidden sm:table-cell",
      className: "text-end hidden sm:table-cell",
      cell: (row) => <>{row.sales}</>,
    },
    {
      id: "total",
      header: analyticsText("analytics.totalSales"),
      headerClassName: "text-end",
      className: "text-end font-mono",
      cell: (row) => <>{formatAmount(parseFloat(row.totalAmount))}</>,
    },
    {
      id: "cash",
      header: analyticsText("analytics.cashSales"),
      headerClassName: "text-end hidden sm:table-cell",
      className: "text-end font-mono text-success-soft-foreground hidden sm:table-cell",
      cell: (row) => <>{formatAmount(parseFloat(row.cashSales))}</>,
    },
    {
      id: "credit",
      header: analyticsText("analytics.creditSales"),
      headerClassName: "text-end hidden sm:table-cell",
      className: "text-end font-mono text-primary hidden sm:table-cell",
      cell: (row) => <>{formatAmount(parseFloat(row.creditSales))}</>,
    },
    {
      id: "deposits",
      header: analyticsText("analytics.depositCollected"),
      headerClassName: "text-end hidden sm:table-cell",
      className: "text-end font-mono hidden sm:table-cell",
      cell: (row) => <>{formatAmount(parseFloat(row.depositAmount))}</>,
    },
  ];
}
