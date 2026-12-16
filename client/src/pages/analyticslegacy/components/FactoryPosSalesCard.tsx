import { DataTable } from "@/components/ui/data-table";
// Extracted from ./SalesSectionPanelCards.tsx
import { Card } from "@/components/ui/card";
import { TableCell, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { useSalesSectionPanelState } from "./useSalesSectionPanelState";
import { EmptyState } from "@/components/ui/page-state";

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
  return (
    <Card className="p-6">
      <div className="mb-4">
        <h3 className="text-lg font-medium">Factory POS</h3>
        <p className="text-sm text-muted-foreground mt-1">Point-of-sale transactions, by customer</p>
      </div>
      {loadingFactoryPos ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : !factoryPosSummary || (factoryPosSummary.byCustomer ?? []).length === 0 ? (
        <EmptyState title="No factory POS sales data available" />
      ) : (
        <div className="table-responsive">
          <DataTable
            rows={factoryPosSummary.byCustomer ?? []}
            rowKey={(row, idx) => row.customerId ?? `${row.customerName}-${idx}`}
            onRowClick={(row) =>
              setSelectedPosCustomer({ customerId: row.customerId, customerName: row.customerName || "Walk-in / Cash" })
            }
            rowProps={(row, idx) => ({
              className: "cursor-pointer hover:bg-muted/50",
              "data-testid": `row-pos-customer-${row.customerId ?? idx}`,
            })}
            footerRows={
              factoryPosSummary.grand && (
                <TableRow className="font-semibold border-t-2">
                  <TableCell>Total</TableCell>
                  <TableCell className="text-end hidden sm:table-cell">{factoryPosSummary.grand.sales}</TableCell>
                  <TableCell className="text-end font-mono">
                    {formatAmount(parseFloat(factoryPosSummary.grand.totalAmount))}
                  </TableCell>
                  <TableCell className="text-end font-mono text-success-soft-foreground hidden sm:table-cell">
                    {formatAmount(parseFloat(factoryPosSummary.grand.cashSales))}
                  </TableCell>
                  <TableCell className="text-end font-mono text-blue-600 dark:text-blue-400 hidden sm:table-cell">
                    {formatAmount(parseFloat(factoryPosSummary.grand.creditSales))}
                  </TableCell>
                  <TableCell className="text-end font-mono hidden sm:table-cell">
                    {formatAmount(parseFloat(factoryPosSummary.grand.depositAmount))}
                  </TableCell>
                </TableRow>
              )
            }
            columns={[
              {
                id: "customer",
                header: "Customer",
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
                          customerName: row.customerName || "Walk-in / Cash",
                        });
                      }}
                      data-testid={`button-pos-customer-${row.customerId ?? idx}`}
                    >
                      {row.customerName || "Walk-in / Cash"}
                    </button>
                  </>
                ),
              },
              {
                id: "transactions",
                header: "Transactions",
                headerClassName: "text-end hidden sm:table-cell",
                className: "text-end hidden sm:table-cell",
                cell: (row) => <>{row.sales}</>,
              },
              {
                id: "total",
                header: "Total Sales",
                headerClassName: "text-end",
                className: "text-end font-mono",
                cell: (row) => <>{formatAmount(parseFloat(row.totalAmount))}</>,
              },
              {
                id: "cash",
                header: "Cash Sales",
                headerClassName: "text-end hidden sm:table-cell",
                className: "text-end font-mono text-success-soft-foreground hidden sm:table-cell",
                cell: (row) => <>{formatAmount(parseFloat(row.cashSales))}</>,
              },
              {
                id: "credit",
                header: "Credit Sales",
                headerClassName: "text-end hidden sm:table-cell",
                className: "text-end font-mono text-blue-600 dark:text-blue-400 hidden sm:table-cell",
                cell: (row) => <>{formatAmount(parseFloat(row.creditSales))}</>,
              },
              {
                id: "deposits",
                header: "Deposit Collected",
                headerClassName: "text-end hidden sm:table-cell",
                className: "text-end font-mono hidden sm:table-cell",
                cell: (row) => <>{formatAmount(parseFloat(row.depositAmount))}</>,
              },
            ]}
          />
        </div>
      )}
    </Card>
  );
}
