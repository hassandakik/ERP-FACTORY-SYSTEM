import { formatCount, formatNumber } from "@/lib/format";
import { labelSet } from "@/i18n/labelSet";
// Extracted from ./FactoryBrokerVisualStatement.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { TrendingUp } from "lucide-react";
import { ccySymbol, type useFactoryBrokerVisualStatementState } from "./useFactoryBrokerVisualStatementState";
import { containerGrandTotal } from "./BrokerStatementExportMenu";
import type { BrokerContainer } from "./useFactoryBrokerVisualStatementData";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, factorySuppliersText } from "@/i18n/catalog/factory-suppliers";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { type ReactNode } from "react";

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

type ContainerTotals = Record<string, { goods: number; freight: number; commission: number }>;
type ColumnMenus = {
  render: (field: (typeof brokerContainerColumns.fields)[number], surface: "desktop" | "mobile") => ReactNode;
};

/** Currency symbol shown in an amount heading. */
const headingSymbol = (cc: string) => (cc === "USD" ? "$" : ccySymbol(cc));

const AMOUNT_COLUMNS = {
  goods: {
    heading: "factory-suppliers.goods2",
    tone: "text-brand-soft-foreground",
    read: (c: BrokerContainer) => ({ currency: c.goodsCurrency, amount: c.goodsAmount }),
  },
  freight: {
    heading: "factory-suppliers.freight2",
    tone: "text-warning-soft-foreground",
    read: (c: BrokerContainer) => ({ currency: c.freightCurrency, amount: c.freightAmount }),
  },
  commission: {
    heading: "factory-suppliers.comm2",
    tone: "text-brand-soft-foreground",
    read: (c: BrokerContainer) => ({ currency: c.commissionCurrency, amount: c.commissionAmount }),
  },
} as const;

function containerColumns(
  headers: ColumnMenus,
  formatDisplayDate: (date: Date | string) => string,
  count: number | undefined
): DataTableColumn<BrokerContainer>[] {
  const heading = (field: (typeof brokerContainerColumns.fields)[number]) => ({
    id: field,
    header: brokerContainerColumns.labels[field],
    headerMenu: headers.render(field, "desktop"),
  });
  return [
    {
      ...heading("supplier"),
      className: "font-medium whitespace-nowrap",
      cell: (c) => c.supplierName,
      footer: factorySuppliersText("factory-suppliers.totalContainers2", { count: String(count) }),
      footerClassName: "whitespace-nowrap",
    },
    { ...heading("container"), className: "font-mono whitespace-nowrap", cell: (c) => c.containerNumber },
    {
      ...heading("date"),
      className: "whitespace-nowrap text-muted-foreground",
      cell: (c) => (c.arrivalDate ? formatDisplayDate(c.arrivalDate) : "—"),
    },
    { ...heading("unitPrice"), numeric: true, cell: (c) => (c.ratePerKg > 0 ? c.ratePerKg : "—") },
    { ...heading("weight"), numeric: true, cell: (c) => formatCount(c.weight, { zero: "" }) },
  ];
}

/** Goods, freight or commission in one currency. */
function amountColumn(
  cc: string,
  kind: keyof typeof AMOUNT_COLUMNS,
  totals: ContainerTotals
): DataTableColumn<BrokerContainer> {
  const { heading, tone, read } = AMOUNT_COLUMNS[kind];
  const total = totals[cc]?.[kind];
  return {
    id: `${kind}-${cc}`,
    header: factorySuppliersText(heading, { value: headingSymbol(cc) }),
    numeric: true,
    headerClassName: tone,
    className: tone,
    footerClassName: tone,
    cell: (c) => {
      const { currency, amount } = read(c);
      return currency === cc && amount > 0 ? formatNumber(amount) : "";
    },
    footer: total ? formatNumber(Math.abs(total)) : undefined,
  };
}

function grandTotalColumn(cc: string, totals: ContainerTotals): DataTableColumn<BrokerContainer> {
  const t = totals[cc];
  const grand = t ? t.goods + t.freight + t.commission : 0;
  return {
    id: `total-${cc}`,
    header: factorySuppliersText("factory-suppliers.total3", { value: headingSymbol(cc) }),
    numeric: true,
    headerClassName: "font-bold",
    className: "font-semibold",
    footerClassName: "font-bold",
    cell: (c) => {
      const amount = containerGrandTotal(c)[cc];
      return amount ? formatNumber(Math.abs(amount)) : "";
    },
    footer: grand > 0 ? formatNumber(grand) : undefined,
  };
}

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
  containerTotals: ContainerTotals;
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
        <PhoneFilterRow
          className="mb-3 md:hidden print:hidden"
          aria-label={mt("factory-suppliers.brokerStatementColumnFilters")}
        >
          {brokerContainerColumns.fields.map((field) => headers.render(field, "mobile"))}
        </PhoneFilterRow>
        {statement.containers?.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {mtNode("factory-suppliers.noContainersFoundFor2", {
              value: from || to ? ` ${mt("factory-suppliers.inTheSelectedDate")}` : "",
            })}
          </p>
        ) : (
          <DataTable
            columns={[
              ...containerColumns(headers, formatDisplayDate, statement.containers?.length),
              ...allCurrencies.map((cc) => amountColumn(cc, "goods", containerTotals)),
              ...allCurrencies.map((cc) => amountColumn(cc, "freight", containerTotals)),
              ...allCurrencies.map((cc) => amountColumn(cc, "commission", containerTotals)),
              ...allCurrencies.map((cc) => grandTotalColumn(cc, containerTotals)),
            ]}
            rows={headers.filteredRows}
            rowKey={(c) => c.id}
            rowProps={(c) => ({ "data-testid": `row-container-${c.id}` })}
            emptyMessage={mt("factory-suppliers.noContainersMatchThese")}
            footerWhenEmpty
          />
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
