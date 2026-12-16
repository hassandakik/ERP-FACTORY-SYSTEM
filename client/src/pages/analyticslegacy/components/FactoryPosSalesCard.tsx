// Extracted from ./SalesSectionPanelCards.tsx
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { useSalesSectionPanelState } from "./useSalesSectionPanelState";
import { EmptyState } from "@/components/ui/page-state";

export function FactoryPosSalesCard({
  factoryPosSummary,
  formatAmount,
  loadingFactoryPos,
  setSelectedPosCustomer,
}: Pick<
  ReturnType<typeof useSalesSectionPanelState>,
  "factoryPosSummary" | "formatAmount" | "loadingFactoryPos" | "setSelectedPosCustomer"
>) {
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
          <Table mobileLayout="cards" data-mobile-card-density="compact">
            <TableHeader className="sticky top-0 z-30 bg-background">
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead className="text-end hidden sm:table-cell">Transactions</TableHead>
                <TableHead className="text-end">Total Sales</TableHead>
                <TableHead className="text-end hidden sm:table-cell">Cash Sales</TableHead>
                <TableHead className="text-end hidden sm:table-cell">Credit Sales</TableHead>
                <TableHead className="text-end hidden sm:table-cell">Deposit Collected</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(factoryPosSummary.byCustomer ?? []).map((row, idx: number) => (
                <TableRow
                  key={row.customerId ?? `${row.customerName}-${idx}`}
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() => {
                    setSelectedPosCustomer({
                      customerId: row.customerId,
                      customerName: row.customerName || "Walk-in / Cash",
                    });
                  }}
                  data-testid={`row-pos-customer-${row.customerId ?? idx}`}
                >
                  <TableCell className="font-medium">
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
                  </TableCell>
                  <TableCell className="text-end hidden sm:table-cell">{row.sales}</TableCell>
                  <TableCell className="text-end font-mono">{formatAmount(parseFloat(row.totalAmount))}</TableCell>
                  <TableCell className="text-end font-mono text-success-soft-foreground hidden sm:table-cell">
                    {formatAmount(parseFloat(row.cashSales))}
                  </TableCell>
                  <TableCell className="text-end font-mono text-blue-600 dark:text-blue-400 hidden sm:table-cell">
                    {formatAmount(parseFloat(row.creditSales))}
                  </TableCell>
                  <TableCell className="text-end font-mono hidden sm:table-cell">
                    {formatAmount(parseFloat(row.depositAmount))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            {factoryPosSummary.grand && (
              <TableBody className="font-semibold border-t-2">
                <TableRow>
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
              </TableBody>
            )}
          </Table>
        </div>
      )}
    </Card>
  );
}
