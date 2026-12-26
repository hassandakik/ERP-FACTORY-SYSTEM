import { labelSet } from "@/i18n/labelSet";
// Extracted from ./FactoryBrokerVisualStatement.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { TrendingUp } from "lucide-react";
import { FactoryBrokerVisualStatementTableHeaderSection, fmt } from "./useFactoryBrokerVisualStatementState";
import { containerGrandTotal } from "./BrokerStatementExportMenu";
import type { useFactoryBrokerVisualStatementState } from "./useFactoryBrokerVisualStatementState";
import type { BrokerContainer } from "./useFactoryBrokerVisualStatementData";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, factorySuppliersText } from "@/i18n/catalog/factory-suppliers";

const brokerContainerColumns = defineLoadedTableColumns(
  ["supplier", "container", "date", "unitPrice", "weight"] as const,
  labelSet(
    {
      supplier: "factory-suppliers.supplier",
      container: "factory-suppliers.container",
      date: "factory-suppliers.date",
      unitPrice: "factory-suppliers.unitPrice",
      weight: "factory-suppliers.weightKg",
    },
    factorySuppliersText
  ),
  { supplier: "text", container: "text", date: "date", unitPrice: "number", weight: "number" },
  {
    supplier: (row: BrokerContainer) => row.supplierName || null,
    container: (row: BrokerContainer) => row.containerNumber || null,
    date: (row: BrokerContainer) => row.arrivalDate || null,
    unitPrice: (row: BrokerContainer) => String(row.ratePerKg),
    weight: (row: BrokerContainer) => String(row.weight),
  }
);

export function FactoryBrokerContainersCard({
  statement,
  from,
  to,
  allCurrencies,
  formatDisplayDate,
  containerTotals,
  filterScope,
}: {
  statement: NonNullable<ReturnType<typeof useFactoryBrokerVisualStatementState>["statement"]>;
  from: string;
  to: string;
  allCurrencies: string[];
  formatDisplayDate: (date: Date | string) => string;
  containerTotals: Record<string, { goods: number; freight: number; commission: number }>;
  filterScope: string;
}) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factorySuppliersCatalog);
  const headers = useLoadedTableColumnMenus(
    statement.containers ?? [],
    brokerContainerColumns,
    `factory-broker:${filterScope}:${from}:${to}`,
    "factory-broker-containers"
  );
  return (
    <Card>
      <ContainersCardHeader statement={statement} />
      <CardContent className="pt-0 overflow-x-auto">
        {headers.active && (
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>
              {mtNode("factory-suppliers.showingOfContainersCurrency2", {
                count: headers.filteredRows.length,
                count2: statement.containers.length,
              })}
            </span>
            <button type="button" className="underline" onClick={headers.clear}>
              {mt("factory-suppliers.clearColumnFilters")}
            </button>
          </div>
        )}
        <div
          className="mb-3 flex flex-wrap gap-1 md:hidden print:hidden"
          aria-label={mt("factory-suppliers.brokerStatementColumnFilters")}
        >
          {brokerContainerColumns.fields.map((field) => headers.render(field, "mobile"))}
        </div>
        {statement.containers?.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {mtNode("factory-suppliers.noContainersFoundFor2", {
              value: from || to ? ` ${mt("factory-suppliers.inTheSelectedDate")}` : "",
            })}
          </p>
        ) : (
          <Table mobileLayout="cards">
            <FactoryBrokerVisualStatementTableHeaderSection allCurrencies={allCurrencies} headers={headers} />
            <TableBody>
              {headers.filteredRows.map((c) => {
                const grandTotal = containerGrandTotal(c);
                return (
                  <TableRow key={c.id} className="text-xs" data-testid={`row-container-${c.id}`}>
                    <TableCell className="py-1.5 font-medium whitespace-nowrap">{c.supplierName}</TableCell>
                    <TableCell className="py-1.5 font-mono whitespace-nowrap">{c.containerNumber}</TableCell>
                    <TableCell className="py-1.5 whitespace-nowrap text-muted-foreground">
                      {c.arrivalDate ? formatDisplayDate(c.arrivalDate) : "—"}
                    </TableCell>
                    <TableCell className="py-1.5 text-end tabular-nums">
                      {c.ratePerKg > 0 ? c.ratePerKg : "—"}
                    </TableCell>
                    <TableCell className="py-1.5 text-end tabular-nums">{fmt(c.weight, 0)}</TableCell>
                    {/* Goods */}
                    {allCurrencies.map((cc) => (
                      <TableCell
                        key={`g-${cc}`}
                        className="py-1.5 text-end tabular-nums text-blue-700 dark:text-blue-400"
                      >
                        {c.goodsCurrency === cc && c.goodsAmount > 0 ? fmt(c.goodsAmount) : ""}
                      </TableCell>
                    ))}
                    {/* Freight */}
                    {allCurrencies.map((cc) => (
                      <TableCell key={`f-${cc}`} className="py-1.5 text-end tabular-nums text-warning-soft-foreground">
                        {c.freightCurrency === cc && c.freightAmount > 0 ? fmt(c.freightAmount) : ""}
                      </TableCell>
                    ))}
                    {/* Commission */}
                    {allCurrencies.map((cc) => (
                      <TableCell
                        key={`c-${cc}`}
                        className="py-1.5 text-end tabular-nums text-purple-700 dark:text-purple-400"
                      >
                        {c.commissionCurrency === cc && c.commissionAmount > 0 ? fmt(c.commissionAmount) : ""}
                      </TableCell>
                    ))}
                    {/* Grand Total */}
                    {allCurrencies.map((cc) => (
                      <TableCell key={`t-${cc}`} className="py-1.5 text-end tabular-nums font-semibold">
                        {grandTotal[cc] ? fmt(grandTotal[cc] ?? 0) : ""}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}

              {headers.filteredRows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={5 + allCurrencies.length * 4}
                    className="py-6 text-center text-sm text-muted-foreground"
                  >
                    {mt("factory-suppliers.noContainersMatchThese")}
                  </TableCell>
                </TableRow>
              )}

              {/* Totals row */}
              <TableRow className="bg-muted/60 font-semibold text-xs border-t-2">
                <TableCell className="py-2" colSpan={5}>
                  {mtNode("factory-suppliers.totalContainers2", { count: statement.containers?.length })}
                </TableCell>
                {/* Goods totals */}
                {allCurrencies.map((cc) => (
                  <TableCell key={`gt-g-${cc}`} className="py-2 text-end tabular-nums text-blue-700 dark:text-blue-400">
                    {containerTotals[cc]?.goods ? fmt(containerTotals[cc].goods) : ""}
                  </TableCell>
                ))}
                {/* Freight totals */}
                {allCurrencies.map((cc) => (
                  <TableCell key={`gt-f-${cc}`} className="py-2 text-end tabular-nums text-warning-soft-foreground">
                    {containerTotals[cc]?.freight ? fmt(containerTotals[cc].freight) : ""}
                  </TableCell>
                ))}
                {/* Commission totals */}
                {allCurrencies.map((cc) => (
                  <TableCell
                    key={`gt-c-${cc}`}
                    className="py-2 text-end tabular-nums text-purple-700 dark:text-purple-400"
                  >
                    {containerTotals[cc]?.commission ? fmt(containerTotals[cc].commission) : ""}
                  </TableCell>
                ))}
                {/* Grand totals */}
                {allCurrencies.map((cc) => {
                  const t = containerTotals[cc];
                  const grand = t ? t.goods + t.freight + t.commission : 0;
                  return (
                    <TableCell key={`gt-t-${cc}`} className="py-2 text-end tabular-nums font-bold">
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

function ContainersCardHeader({
  statement,
}: {
  statement: NonNullable<ReturnType<typeof useFactoryBrokerVisualStatementState>["statement"]>;
}) {
  const { tNode: mtNode } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <CardHeader className="pb-3">
      <CardTitle className="text-base flex items-center gap-2">
        <TrendingUp className="h-4 w-4" />
        {mtNode("factory-suppliers.containers5", { name: statement.broker?.name })}
        <Badge variant="secondary" className="ms-1">
          {statement.containers?.length ?? 0}
        </Badge>
      </CardTitle>
    </CardHeader>
  );
}
