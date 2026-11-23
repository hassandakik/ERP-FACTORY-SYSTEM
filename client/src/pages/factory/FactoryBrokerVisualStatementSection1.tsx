// Extracted from ./FactoryBrokerVisualStatement.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { TrendingUp } from "lucide-react";
import { FactoryBrokerVisualStatementTableHeaderSection, fmt } from "./useFactoryBrokerVisualStatementState";
import { containerGrandTotal } from "./BrokerStatementExportMenu";
import type { useFactoryBrokerVisualStatementState } from "./useFactoryBrokerVisualStatementState";

export function FactoryBrokerVisualStatementSection1({
  statement,
  from,
  to,
  allCurrencies,
  formatDisplayDate,
  containerTotals,
}: {
  statement: NonNullable<ReturnType<typeof useFactoryBrokerVisualStatementState>["statement"]>;
  from: string;
  to: string;
  allCurrencies: string[];
  formatDisplayDate: (date: Date | string) => string;
  containerTotals: Record<string, { goods: number; freight: number; commission: number }>;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <TrendingUp className="h-4 w-4" />
          Containers — {statement.broker?.name}
          <Badge variant="secondary" className="ml-1">
            {statement.containers?.length ?? 0}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0 overflow-x-auto">
        {statement.containers?.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No containers found for this broker{from || to ? " in the selected date range" : ""}.
          </p>
        ) : (
          <Table mobileLayout="cards">
            <FactoryBrokerVisualStatementTableHeaderSection allCurrencies={allCurrencies} />
            <TableBody>
              {statement.containers.map((c) => {
                const grandTotal = containerGrandTotal(c);
                return (
                  <TableRow key={c.id} className="text-xs" data-testid={`row-container-${c.id}`}>
                    <TableCell className="py-1.5 font-medium whitespace-nowrap">{c.supplierName}</TableCell>
                    <TableCell className="py-1.5 font-mono whitespace-nowrap">{c.containerNumber}</TableCell>
                    <TableCell className="py-1.5 whitespace-nowrap text-muted-foreground">
                      {c.arrivalDate ? formatDisplayDate(c.arrivalDate) : "—"}
                    </TableCell>
                    <TableCell className="py-1.5 text-right tabular-nums">
                      {c.ratePerKg > 0 ? c.ratePerKg : "—"}
                    </TableCell>
                    <TableCell className="py-1.5 text-right tabular-nums">{fmt(c.weight, 0)}</TableCell>
                    {/* Goods */}
                    {allCurrencies.map((cc) => (
                      <TableCell
                        key={`g-${cc}`}
                        className="py-1.5 text-right tabular-nums text-blue-700 dark:text-blue-400"
                      >
                        {c.goodsCurrency === cc && c.goodsAmount > 0 ? fmt(c.goodsAmount) : ""}
                      </TableCell>
                    ))}
                    {/* Freight */}
                    {allCurrencies.map((cc) => (
                      <TableCell
                        key={`f-${cc}`}
                        className="py-1.5 text-right tabular-nums text-orange-700 dark:text-orange-400"
                      >
                        {c.freightCurrency === cc && c.freightAmount > 0 ? fmt(c.freightAmount) : ""}
                      </TableCell>
                    ))}
                    {/* Commission */}
                    {allCurrencies.map((cc) => (
                      <TableCell
                        key={`c-${cc}`}
                        className="py-1.5 text-right tabular-nums text-purple-700 dark:text-purple-400"
                      >
                        {c.commissionCurrency === cc && c.commissionAmount > 0 ? fmt(c.commissionAmount) : ""}
                      </TableCell>
                    ))}
                    {/* Grand Total */}
                    {allCurrencies.map((cc) => (
                      <TableCell key={`t-${cc}`} className="py-1.5 text-right tabular-nums font-semibold">
                        {grandTotal[cc] ? fmt(grandTotal[cc]!) : ""}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}

              {/* Totals row */}
              <TableRow className="bg-muted/60 font-semibold text-xs border-t-2">
                <TableCell className="py-2" colSpan={5}>
                  TOTAL — {statement.containers?.length} containers
                </TableCell>
                {/* Goods totals */}
                {allCurrencies.map((cc) => (
                  <TableCell
                    key={`gt-g-${cc}`}
                    className="py-2 text-right tabular-nums text-blue-700 dark:text-blue-400"
                  >
                    {containerTotals[cc]?.goods ? fmt(containerTotals[cc].goods) : ""}
                  </TableCell>
                ))}
                {/* Freight totals */}
                {allCurrencies.map((cc) => (
                  <TableCell
                    key={`gt-f-${cc}`}
                    className="py-2 text-right tabular-nums text-orange-700 dark:text-orange-400"
                  >
                    {containerTotals[cc]?.freight ? fmt(containerTotals[cc].freight) : ""}
                  </TableCell>
                ))}
                {/* Commission totals */}
                {allCurrencies.map((cc) => (
                  <TableCell
                    key={`gt-c-${cc}`}
                    className="py-2 text-right tabular-nums text-purple-700 dark:text-purple-400"
                  >
                    {containerTotals[cc]?.commission ? fmt(containerTotals[cc].commission) : ""}
                  </TableCell>
                ))}
                {/* Grand totals */}
                {allCurrencies.map((cc) => {
                  const t = containerTotals[cc];
                  const grand = t ? t.goods + t.freight + t.commission : 0;
                  return (
                    <TableCell key={`gt-t-${cc}`} className="py-2 text-right tabular-nums font-bold">
                      {grand > 0 ? fmt(grand) : ""}
                    </TableCell>
                  );
                })}
              </TableRow>
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
