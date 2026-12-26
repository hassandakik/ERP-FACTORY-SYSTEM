import type { ReactNode } from "react";
import { type defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import {
  FactoryDispatchReportColumnLabel,
  FactoryDispatchReportFilterStatus,
  FactoryDispatchReportPrintRows,
} from "./FactoryDispatchReportTableFilters";
import {
  discrepancyReason,
  discrepancySections,
  dispatchDiscrepancyColumns,
  dispatchReportScope,
  dispatchReportTripColumns,
  type DispatchBaleRow,
  type DispatchTripRow,
} from "./dispatchReportTableColumns";
import { kg, qty, tripNumber } from "./useFactoryLoadingDispatchReportState";
import type { Report } from "./useFactoryLoadingDispatchReportStateTypes";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

function FactoryDispatchReportSummaryTable<Row, Field extends string>({
  title,
  scope,
  section,
  rows,
  columns,
  alignRight,
  renderCells,
  rowKey,
  showCount,
}: {
  title: string;
  scope: string;
  section: string;
  rows: readonly Row[];
  columns: ReturnType<typeof defineLoadedTableColumns<Row, Field>>;
  alignRight: readonly Field[];
  renderCells: (row: Row) => ReactNode;
  rowKey: (row: Row, index: number) => string;
  showCount?: boolean;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const headers = useLoadedTableColumnMenus(rows, columns, scope, `dispatch-report-${section}`);
  const render = (items: readonly Row[]) =>
    items.map((row, index) => (
      <tr key={rowKey(row, index)} className="border-t dark:border-slate-700">
        {renderCells(row)}
      </tr>
    ));

  return (
    <section className="dispatch-print-section space-y-2" data-testid={`dispatch-report-table-${section}`}>
      <h2 className="text-sm font-bold">{showCount ? `${title} (${qty(rows.length)})` : title}</h2>
      {headers.active && (
        <FactoryDispatchReportFilterStatus
          shown={headers.filteredRows.length}
          total={rows.length}
          clear={headers.clear}
        />
      )}
      <div className="dispatch-print-table overflow-x-auto rounded-lg border dark:border-slate-700">
        <MobileCardsTable className="w-full min-w-[650px] text-start text-xs">
          <thead className="bg-muted">
            <tr>
              {columns.fields.map((field) => (
                <th scope="col" key={field} className={alignRight.includes(field) ? "px-2 py-2 text-end" : "px-2 py-2"}>
                  <FactoryDispatchReportColumnLabel
                    label={columns.labels[field]}
                    control={headers.render(field, "desktop")}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={headers.active ? "dispatch-print-hide" : undefined}>
            {render(headers.filteredRows)}
            {!headers.filteredRows.length && (
              <tr>
                <td colSpan={columns.fields.length} className="p-4 text-center text-muted-foreground">
                  {t("factory-loading.noRowsMatchThe")}
                </td>
              </tr>
            )}
          </tbody>
          {headers.active && <FactoryDispatchReportPrintRows rows={render(rows)} />}
        </MobileCardsTable>
      </div>
    </section>
  );
}

function optionalTrip(number?: number) {
  return number ? tripNumber(number) : "—";
}

const discrepancyCells = (b: DispatchBaleRow) => (
  <>
    <td className="px-2 py-1.5 font-mono">{b.baleReference}</td>
    <td className="px-2 py-1.5">{b.articleCode}</td>
    <td className="px-2 py-1.5">{discrepancyReason(b) || "—"}</td>
    <td className="px-2 py-1.5">{optionalTrip(b.dispatchNumber)}</td>
    <td className="px-2 py-1.5">{optionalTrip(b.expectedDispatchNumber)}</td>
    <td className="px-2 py-1.5 text-end font-mono">{kg(b.weightKg)}</td>
  </>
);

const tripCells = (row: DispatchTripRow) => (
  <>
    <td className="px-2 py-2">{tripNumber(row.dispatchNumber)}</td>
    <td className="px-2 py-2">{row.status}</td>
    <td className="px-2 py-2 text-end font-mono">{qty(row.scannedBales)}</td>
    <td className="px-2 py-2 text-end font-mono">{kg(row.scannedWeightKg)}</td>
  </>
);

export function FactoryDispatchReportDiscrepancies({ report, routeScope }: { report: Report; routeScope: string }) {
  const scope = dispatchReportScope(report, routeScope);
  return discrepancySections.map(([name, title]) => {
    const rows = report.comparison[name];
    return rows.length ? (
      <FactoryDispatchReportSummaryTable
        key={JSON.stringify([scope, name])}
        title={factoryLoadingText(title)}
        scope={scope}
        section={name}
        rows={rows}
        columns={dispatchDiscrepancyColumns}
        alignRight={["kg"]}
        renderCells={discrepancyCells}
        rowKey={(row, index) => `${row.baleId}:${index}`}
        showCount
      />
    ) : null;
  });
}

export function FactoryDispatchReportTripOverview({ report, routeScope }: { report: Report; routeScope: string }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const scope = dispatchReportScope(report, routeScope);
  return !report.trip && report.comparison.trips.length ? (
    <FactoryDispatchReportSummaryTable
      key={scope}
      title={t("factory-loading.truckTripOverview")}
      scope={scope}
      section="trips"
      rows={report.comparison.trips}
      columns={dispatchReportTripColumns}
      alignRight={["bales", "kg"]}
      renderCells={tripCells}
      rowKey={(row) => row.id}
    />
  ) : null;
}
