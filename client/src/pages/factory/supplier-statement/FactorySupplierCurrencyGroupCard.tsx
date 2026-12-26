import { labelSet } from "@/i18n/labelSet";
// Extracted from ./FactorySupplierStatement.tsx
import type { DataTableColumn } from "@/components/ui/data-table";
import { Info } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { CurrencyGroup } from "../factory-suppliers/factorySupplierTypes";
import { DataTable } from "@/components/ui/data-table";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatNumber } from "@/lib/formatNumber";
import {
  getRowTotalOwed,
  rowCommissionDisplay,
  rowUsesCanonical,
  type StatementRow,
} from "./useFactorySupplierStatementState";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  factorySuppliersCatalog,
  factorySuppliersText,
  FactorySuppliersMessage,
} from "@/i18n/catalog/factory-suppliers";

type SupplierCurrencyGroupRow = {
  c: StatementRow;
  rowTotal: number;
  isCanonical: boolean;
  commAmt: number;
  commCcy: string;
};

const containerColumns = defineLoadedTableColumns(
  ["container", "date", "origin", "status", "kg", "rate", "goodsValue"] as const,
  labelSet(
    {
      container: "factory-suppliers.container",
      date: "factory-suppliers.date",
      origin: "factory-suppliers.origin",
      status: "factory-suppliers.status",
      kg: "factory-suppliers.kg2",
      rate: "factory-suppliers.rate",
      goodsValue: "factory-suppliers.goodsValue",
    },
    factorySuppliersText
  ),
  {
    container: "text",
    date: "date",
    origin: "text",
    status: "text",
    kg: "number",
    rate: "number",
    goodsValue: "number",
  },
  {
    container: (row: StatementRow) => row.containerNumber ?? null,
    date: (row: StatementRow) => row.date ?? null,
    origin: (row: StatementRow) => row.origin ?? null,
    status: (row: StatementRow) => row.status ?? null,
    kg: (row: StatementRow) => row.actualReceivedKg || row.totalKg || null,
    rate: (row: StatementRow) => row.ratePerKg || null,
    goodsValue: (row: StatementRow) => row.value ?? null,
  }
);

const OWED_ALL_IN_COST_COLUMN: DataTableColumn<SupplierCurrencyGroupRow> = {
  id: "owedAllInCost",
  header: (
    <>
      <FactorySuppliersMessage k="factory-suppliers.totalOwed" />
      <span className="block text-xs font-normal text-muted-foreground">
        <FactorySuppliersMessage k="factory-suppliers.allInCost" />
      </span>
    </>
  ),
  numeric: true,
  className: "font-mono font-medium",
  cellProps: ({ c }) => ({ "data-testid": `text-row-total-${c.id}` }),
  cell: ({ rowTotal, isCanonical }) => (
    <>
      {formatNumber(rowTotal)}
      {isCanonical ? (
        <span className="block text-xs text-muted-foreground font-normal">
          <FactorySuppliersMessage k="factory-suppliers.allIn" />
        </span>
      ) : (
        <span className="block text-xs text-muted-foreground font-normal">
          <FactorySuppliersMessage k="factory-suppliers.est" />
        </span>
      )}
    </>
  ),
};

export function FactorySupplierCurrencyGroupCard({
  group,
  formatDisplayDate,
  groupTotalValue,
  groupCommission,
  groupNetToSupplier,
  groupPaid,
  groupOutstanding,
  filterScope,
}: {
  group: CurrencyGroup;
  formatDisplayDate: (date: Date | string) => string;
  groupTotalValue: number;
  groupCommission: number;
  groupNetToSupplier: number;
  groupPaid: number;
  groupOutstanding: number;
  filterScope: string;
}) {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  const headers = useLoadedTableColumnMenus(
    group.containers as StatementRow[],
    containerColumns,
    `factory-supplier:${filterScope}:${group.currencyCode}`,
    `factory-supplier-${group.currencyCode}`
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Badge variant="secondary" data-testid={`badge-currency-${group.currencyCode}`}>
            {group.currencyCode}
          </Badge>
          {t("factory-suppliers.containers2")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {headers.active && (
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>
              {tNode("factory-suppliers.showingOfContainersCurrency", {
                count: headers.filteredRows.length,
                count2: group.containers.length,
              })}
            </span>
            <button type="button" className="underline" onClick={headers.clear}>
              {t("factory-suppliers.clearColumnFilters")}
            </button>
          </div>
        )}
        <div
          className="mb-3 flex flex-wrap gap-1 md:hidden print:hidden"
          aria-label={t("factory-suppliers.supplierStatementColumnFilters")}
        >
          {containerColumns.fields.map((field) => headers.render(field, "mobile"))}
        </div>
        <div className="table-responsive">
          <DataTable
            columns={[
              {
                id: "container",
                header: headers.render("container", "desktop"),
                className: "font-mono font-medium",
                cell: ({ c }) => c.containerNumber,
              },
              {
                id: "date",
                header: headers.render("date", "desktop"),
                className: "text-muted-foreground text-sm",
                cell: ({ c }) => (c.date ? formatDisplayDate(c.date) : "—"),
              },
              { id: "origin", header: headers.render("origin", "desktop"), cell: ({ c }) => c.origin || "—" },
              {
                id: "status",
                header: headers.render("status", "desktop"),
                cell: ({ c }) => <Badge variant="outline">{c.status}</Badge>,
              },
              {
                id: "kg",
                header: headers.render("kg", "desktop"),
                numeric: true,
                className: "font-mono",
                cell: ({ c }) => formatNumber(parseFloat(c.actualReceivedKg || c.totalKg || "0")),
              },
              {
                id: "rate",
                header: headers.render("rate", "desktop"),
                numeric: true,
                className: "font-mono",
                cell: ({ c }) => formatNumber(parseFloat(c.ratePerKg || "0")),
              },
              {
                id: "goodsvalue",
                header: (
                  <>
                    {headers.render("goodsValue", "desktop")}
                    <span className="block text-xs font-normal text-muted-foreground">({group.currencyCode})</span>
                  </>
                ),
                numeric: true,
                className: "font-mono font-medium",
                cell: ({ c }) => formatNumber(parseFloat(c.value)),
              },
              {
                id: "supplierSNetPayment",
                header: (
                  <span className="flex items-center justify-end gap-1">
                    {t("factory-suppliers.commission")}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Info className="h-3 w-3 text-muted-foreground cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent side="left" className="max-w-48">
                        {t("factory-suppliers.commissionIsPaidTo")}
                      </TooltipContent>
                    </Tooltip>
                  </span>
                ),
                label: t("factory-suppliers.commission"),
                numeric: true,
                className: "font-mono",
                cell: ({ isCanonical, commAmt, commCcy }) =>
                  commAmt > 0 ? (
                    <span className="text-warning-soft-foreground">
                      {formatNumber(commAmt)}
                      {commCcy !== group.currencyCode && <span className="ms-1 text-xs">{commCcy}</span>}
                      <span className="block text-xs text-muted-foreground font-normal">
                        {isCanonical ? t("factory-suppliers.canonical") : t("factory-suppliers.est")}
                      </span>
                    </span>
                  ) : (
                    "—"
                  ),
              },
              OWED_ALL_IN_COST_COLUMN,
            ]}
            rows={headers.filteredRows.map((c: StatementRow) => {
              const rowTotal = getRowTotalOwed(c);
              const isCanonical = rowUsesCanonical(c);
              const { amount: commAmt, currency: commCcy } = rowCommissionDisplay(c);
              return { c, rowTotal, isCanonical, commAmt, commCcy };
            })}
            rowKey={({ c }) => c.id}
            emptyMessage={t("factory-suppliers.noContainersMatchThese")}
            rowProps={({ c }) => ({ "data-testid": `row-container-${c.id}` })}
          />
        </div>

        {/* ── Group footer ────────────────────────────────────── */}
        <div className="mt-4 flex justify-end">
          <div className="space-y-1 text-sm text-end min-w-56">
            <div className="flex justify-between gap-8">
              <span className="text-muted-foreground">{t("factory-suppliers.goodsValue")}</span>
              <span className="font-mono font-medium">
                {formatNumber(groupTotalValue)} {group.currencyCode}
              </span>
            </div>

            {groupCommission > 0 && (
              <div className="flex justify-between gap-8">
                <span className="flex items-center gap-1 text-warning-soft-foreground">
                  {t("factory-suppliers.lessCommission")}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Info className="h-3 w-3 cursor-help" />
                    </TooltipTrigger>
                    <TooltipContent side="left" className="max-w-48">
                      {t("factory-suppliers.paidToBrokerSeparately")}
                    </TooltipContent>
                  </Tooltip>
                </span>
                <span className="font-mono text-warning-soft-foreground">
                  −{formatNumber(groupCommission)} {group.currencyCode}
                </span>
              </div>
            )}

            <div className="flex justify-between gap-8 border-t pt-1">
              <span className="font-medium">{t("factory-suppliers.netOwedToSupplier")}</span>
              <span className="font-mono font-bold" data-testid={`text-group-net-supplier-${group.currencyCode}`}>
                {formatNumber(groupNetToSupplier)} {group.currencyCode}
              </span>
            </div>

            {groupPaid > 0 && (
              <div className="flex justify-between gap-8">
                <span className="text-muted-foreground">{t("factory-suppliers.lessPaid")}</span>
                <span className="font-mono text-success-soft-foreground">
                  −{formatNumber(groupPaid)} {group.currencyCode}
                </span>
              </div>
            )}

            <div className={`flex justify-between gap-8 ${groupPaid > 0 ? "border-t pt-1" : ""}`}>
              <span className="font-medium">{t("factory-suppliers.outstandingBalance")}</span>
              <span
                className={`font-mono font-bold ${groupOutstanding < 0 ? "text-success-soft-foreground" : ""}`}
                data-testid={`text-group-total-${group.currencyCode}`}
              >
                {formatNumber(Math.abs(groupOutstanding))} {group.currencyCode}
                {groupOutstanding < 0 && (
                  <span className="block text-xs font-normal text-success-soft-foreground">
                    {t("factory-suppliers.credit")}
                  </span>
                )}
              </span>
            </div>
          </div>
        </div>

        <RowTotalOwedNote />
      </CardContent>
    </Card>
  );
}

function RowTotalOwedNote() {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <p className="text-xs text-muted-foreground mt-3">
      <span className="font-medium">{t("factory-suppliers.rowTotalOwed")}</span>
      {tNode("factory-suppliers.postOffloadRowsShow", {
        span: <span className="ms-1 font-medium">{t("factory-suppliers.groupTotals")}</span>,
      })}
    </p>
  );
}
