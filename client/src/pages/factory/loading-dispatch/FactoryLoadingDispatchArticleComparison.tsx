import { codeLabel } from "@/components/CodeLabel";
import type { ReactNode } from "react";
// Extracted from ./FactoryLoadingDispatchReport.tsx
import { kg, qty } from "./useFactoryLoadingDispatchReportState";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { dispatchArticleColumns, dispatchReportScope, type DispatchArticleRow } from "./dispatchReportTableColumns";
import {
  FactoryDispatchReportColumnLabel,
  FactoryDispatchReportFilterStatus,
  FactoryDispatchReportPrintRows,
} from "./FactoryDispatchReportTableFilters";
import type { Report } from "@/pages/factory/loading-dispatch/useFactoryLoadingDispatchReportStateTypes";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import { TableTotals } from "@/components/ui/table-totals";
import { sumRows } from "@/lib/sumRows";

interface FactoryLoadingDispatchArticleComparisonProps {
  report: Report;
  routeScope: string;
}

type ArticleColumn = "article" | "expected" | "verified" | "missing" | "extra" | "kg" | "result";

function ArticleHeadings({ headers }: { headers: { render: (id: ArticleColumn, surface: "desktop") => ReactNode } }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const columns: { id: ArticleColumn; label: string; numeric: boolean }[] = [
    { id: "article", label: t("factory-loading.articleProduct"), numeric: false },
    { id: "expected", label: t("factory-loading.expected2"), numeric: true },
    { id: "verified", label: t("factory-loading.verified"), numeric: true },
    { id: "missing", label: t("factory-loading.missing"), numeric: true },
    { id: "extra", label: t("factory-loading.extra"), numeric: true },
    { id: "kg", label: "KG", numeric: true },
    { id: "result", label: t("factory-loading.result"), numeric: false },
  ];
  return (
    <thead className="bg-muted">
      <tr>
        {columns.map(({ id, label, numeric }) => (
          <th key={id} className={numeric ? "px-2 py-2 text-end" : "px-2 py-2"}>
            <FactoryDispatchReportColumnLabel control={headers.render(id, "desktop")} label={label} />
          </th>
        ))}
      </tr>
    </thead>
  );
}

export function FactoryLoadingDispatchArticleComparison({
  report,
  routeScope,
}: FactoryLoadingDispatchArticleComparisonProps) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const rows = report.comparison.articles;
  const headers = useLoadedTableColumnMenus(
    rows,
    dispatchArticleColumns,
    dispatchReportScope(report, routeScope),
    "dispatch-article-filter"
  );

  const separatePrintRows = headers.active && rows.length > 0;
  return (
    <section className="dispatch-print-section space-y-2">
      <h2 className="text-sm font-bold">{t("factory-loading.articleComparison")}</h2>
      {headers.active && (
        <FactoryDispatchReportFilterStatus
          shown={headers.filteredRows.length}
          total={rows.length}
          clear={headers.clear}
        />
      )}
      <div className="dispatch-print-table overflow-x-auto rounded-lg border dark:border-slate-700">
        <MobileCardsTable className="w-full min-w-[750px] text-start text-xs">
          <ArticleHeadings headers={headers} />
          <tbody className={separatePrintRows ? "dispatch-print-hide" : undefined}>
            {headers.filteredRows.map((row) => (
              <ArticleRow key={row.articleCode} row={row} />
            ))}
            {headers.filteredRows.length === 0 && (
              <tr>
                <td colSpan={7} className="p-4 text-center text-muted-foreground">
                  {rows.length ? t("factory-loading.noArticlesMatchThe") : t("factory-loading.noArticlesRecorded")}
                </td>
              </tr>
            )}
          </tbody>
          {separatePrintRows && (
            <FactoryDispatchReportPrintRows
              rows={rows.map((row) => (
                <ArticleRow key={row.articleCode} row={row} />
              ))}
            />
          )}
          {/* A filtered screen prints every article, so the printed total covers them all too. */}
          {headers.filteredRows.length > 0 && (
            <ArticleTotals
              rows={headers.filteredRows}
              className={separatePrintRows ? "dispatch-print-hide" : undefined}
            />
          )}
          {separatePrintRows && <ArticleTotals rows={rows} className="dispatch-print-only" />}
        </MobileCardsTable>
      </div>
    </section>
  );
}

function ArticleTotals({ rows, className }: { rows: readonly DispatchArticleRow[]; className?: string }) {
  return (
    <TableTotals
      className={className}
      labelSpan={1}
      totals={[
        qty(sumRows(rows, (row) => row.expectedQty)),
        qty(sumRows(rows, (row) => row.scannedQty)),
        qty(sumRows(rows, (row) => row.missingQty)),
        qty(sumRows(rows, (row) => row.extraQty)),
        kg(sumRows(rows, (row) => row.scannedWeightKg)),
      ]}
      trailing={1}
      cellClassName="px-2 py-2"
    />
  );
}

function ArticleRow({ row: a }: { row: DispatchArticleRow }) {
  return (
    <tr className="border-t dark:border-slate-700">
      <td className="px-2 py-2">
        <p className="font-mono font-semibold">{a.articleCode}</p>
        <p className="text-muted-foreground">{a.productName}</p>
      </td>
      <td className="px-2 py-2 text-end font-mono">{qty(a.expectedQty)}</td>
      <td className="px-2 py-2 text-end font-mono">{qty(a.scannedQty)}</td>
      <td className="px-2 py-2 text-end font-mono">{qty(a.missingQty)}</td>
      <td className="px-2 py-2 text-end font-mono">{qty(a.extraQty)}</td>
      <td className="px-2 py-2 text-end font-mono">{kg(a.scannedWeightKg)}</td>
      <td className="px-2 py-2">{codeLabel(a.status)}</td>
    </tr>
  );
}
