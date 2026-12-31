import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import {
  readFinalizedVarianceRows,
  varianceFields,
  varianceKinds,
  varianceLabels,
  varianceNumericFields,
  varianceValues,
  type RetailVarianceDisplayRow,
} from "./retailVarianceColumnModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

const columns = defineLoadedTableColumns(varianceFields, varianceLabels, varianceKinds, varianceValues);
const noRows: RetailVarianceDisplayRow[] = [];

export function RetailStockCountVarianceTable({
  companyId,
  session,
  report,
}: {
  companyId: number;
  session: { id: number; locationId: number; code: string };
  report: unknown;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const rows = useMemo(() => readFinalizedVarianceRows(report, session), [report, session]);
  const menus = useLoadedTableColumnMenus(
    rows ?? noRows,
    columns,
    `${companyId}:${session.id}:${session.locationId}`,
    "retail-variance-column"
  );
  const varianceHeader = (field: (typeof varianceFields)[number]) => (
    <>
      <span className="md:hidden phone-land:inline">{varianceLabels[field]}</span>
      <span className="hidden md:inline phone-land:hidden">{menus.render(field, "desktop")}</span>
    </>
  );
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">
          {tNode("retail.retailStockCountVarianceTable.varianceReport", { code: session.code })}
        </CardTitle>
        {rows && (
          <>
            <PhoneFilterRow
              className="md:hidden phone-land:flex"
              aria-label={t("retail.retailStockCountVarianceTable.varianceColumnFilters")}
            >
              {varianceFields.map((field) => (
                <span key={field}>{menus.render(field, "mobile")}</span>
              ))}
            </PhoneFilterRow>
            {menus.active && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  {tNode("retail.retailStockCountVarianceTable.showingOfCountLines", {
                    count: menus.filteredRows.length,
                    count2: rows.length,
                  })}
                </span>
                <Button type="button" size="sm" variant="outline" onClick={menus.clear}>
                  {t("retail.retailStockCountVarianceTable.clearColumnFilters")}
                </Button>
              </div>
            )}
          </>
        )}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {!rows ? (
          <p role="alert" className="text-sm text-muted-foreground">
            {t("retail.retailStockCountVarianceTable.couldNotVerifyTheCompleteVariance")}
          </p>
        ) : (
          <DataTable
            columns={[
              {
                id: "product",
                header: varianceHeader("product"),
                label: varianceLabels.product,
                headerProps: { "aria-label": varianceLabels.product },
                cell: (line) => (
                  <>
                    <div className="font-medium">{line.name || "—"}</div>
                    <div className="text-xs text-muted-foreground">
                      {line.color} · {line.size} · {line.barcode}
                    </div>
                  </>
                ),
              },
              ...varianceNumericFields.map((field): DataTableColumn<RetailVarianceDisplayRow> => ({
                id: field,
                header: varianceHeader(field),
                label: varianceLabels[field],
                headerProps: { "aria-label": varianceLabels[field] },
                align: "end",
                cell: (line) => line[field] ?? "—",
              })),
            ]}
            rows={menus.filteredRows}
            rowKey={(line) => line.id}
            rowProps={(line) => ({ "data-testid": `retail-variance-row-${line.id}`, "data-no-translate": "" })}
            emptyMessage={t("retail.noCountLinesMatch")}
          />
        )}
      </CardContent>
    </Card>
  );
}
