// Extracted from ./FactoryLoadingDispatchReport.tsx
import { kg, qty } from "./useFactoryLoadingDispatchReportState";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { dispatchArticleColumns, dispatchReportScope, type DispatchArticleRow } from "./dispatchReportTableColumns";
import {
  FactoryDispatchReportColumnLabel,
  FactoryDispatchReportFilterStatus,
  FactoryDispatchReportPrintRows,
} from "./FactoryDispatchReportTableFilters";
import type { Report } from "@/pages/factory/useFactoryLoadingDispatchReportStateTypes";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export function FactoryLoadingDispatchArticleComparison({
  report,
  routeScope,
}: {
  report: Report;
  routeScope: string;
}) {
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
      <h2 className="text-sm font-bold">Article comparison</h2>
      {headers.active && (
        <FactoryDispatchReportFilterStatus
          shown={headers.filteredRows.length}
          total={rows.length}
          clear={headers.clear}
        />
      )}
      <div className="dispatch-print-table overflow-x-auto rounded-lg border dark:border-slate-700">
        <MobileCardsTable className="w-full min-w-[750px] text-left text-xs">
          <thead className="bg-slate-100 dark:bg-slate-800">
            <tr>
              <th className="px-2 py-2">
                <FactoryDispatchReportColumnLabel
                  control={headers.render("article", "desktop")}
                  label="Article / Product"
                />
              </th>
              <th className="px-2 py-2 text-right">
                <FactoryDispatchReportColumnLabel control={headers.render("expected", "desktop")} label="Expected" />
              </th>
              <th className="px-2 py-2 text-right">
                <FactoryDispatchReportColumnLabel control={headers.render("verified", "desktop")} label="Verified" />
              </th>
              <th className="px-2 py-2 text-right">
                <FactoryDispatchReportColumnLabel control={headers.render("missing", "desktop")} label="Missing" />
              </th>
              <th className="px-2 py-2 text-right">
                <FactoryDispatchReportColumnLabel control={headers.render("extra", "desktop")} label="Extra" />
              </th>
              <th className="px-2 py-2 text-right">
                <FactoryDispatchReportColumnLabel control={headers.render("kg", "desktop")} label="KG" />
              </th>
              <th className="px-2 py-2">
                <FactoryDispatchReportColumnLabel control={headers.render("result", "desktop")} label="Result" />
              </th>
            </tr>
          </thead>
          <tbody className={separatePrintRows ? "dispatch-print-hide" : undefined}>
            {headers.filteredRows.map((row) => (
              <ArticleRow key={row.articleCode} row={row} />
            ))}
            {headers.filteredRows.length === 0 && (
              <tr>
                <td colSpan={7} className="p-4 text-center text-muted-foreground">
                  {rows.length ? "No articles match the column filters" : "No articles recorded"}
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
        </MobileCardsTable>
      </div>
    </section>
  );
}

function ArticleRow({ row: a }: { row: DispatchArticleRow }) {
  return (
    <tr className="border-t dark:border-slate-700">
      <td className="px-2 py-2">
        <p className="font-mono font-semibold">{a.articleCode}</p>
        <p className="text-muted-foreground">{a.productName}</p>
      </td>
      <td className="px-2 py-2 text-right font-mono">{qty(a.expectedQty)}</td>
      <td className="px-2 py-2 text-right font-mono">{qty(a.scannedQty)}</td>
      <td className="px-2 py-2 text-right font-mono">{qty(a.missingQty)}</td>
      <td className="px-2 py-2 text-right font-mono">{qty(a.extraQty)}</td>
      <td className="px-2 py-2 text-right font-mono">{kg(a.scannedWeightKg)}</td>
      <td className="px-2 py-2">{a.status}</td>
    </tr>
  );
}
