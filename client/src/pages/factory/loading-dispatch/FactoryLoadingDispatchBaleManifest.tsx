// Extracted from ./FactoryLoadingDispatchReport.tsx
import { kg, qty, tripNumber } from "./useFactoryLoadingDispatchReportState";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { dispatchBaleColumns, dispatchReportScope, type DispatchBaleRow } from "./dispatchReportTableColumns";
import {
  FactoryDispatchReportColumnLabel,
  FactoryDispatchReportFilterStatus,
  FactoryDispatchReportPrintRows,
} from "./FactoryDispatchReportTableFilters";
import type { Report } from "@/pages/factory/loading-dispatch/useFactoryLoadingDispatchReportStateTypes";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

interface FactoryLoadingDispatchBaleManifestProps {
  report: Report;
  routeScope: string;
  formatDisplayDateTime: (date: Date | string) => string;
}

export function FactoryLoadingDispatchBaleManifest({
  report,
  routeScope,
  formatDisplayDateTime,
}: FactoryLoadingDispatchBaleManifestProps) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const rows = report.manifestAvailable ? report.scans : [];
  const headers = useLoadedTableColumnMenus(
    rows,
    dispatchBaleColumns,
    dispatchReportScope(report, routeScope),
    "dispatch-bale-filter"
  );
  const showTrip = !report.trip;
  const renderRows = createRenderRows({ showTrip, formatDisplayDateTime });
  const separatePrintRows = headers.active && rows.length > 0;
  return (
    <section className="dispatch-print-section space-y-2">
      <h2 className="text-sm font-bold">
        {tNode("factory-loading.verifiedBaleManifest", {
          value: report.manifestAvailable ? qty(report.scans.length) : t("factory-loading.notArchived"),
        })}
      </h2>
      {report.manifestAvailable && headers.active && (
        <FactoryDispatchReportFilterStatus
          shown={headers.filteredRows.length}
          total={rows.length}
          clear={headers.clear}
        />
      )}
      {report.manifestAvailable ? (
        <div className="dispatch-print-table overflow-x-auto rounded-lg border dark:border-slate-700">
          <MobileCardsTable className="w-full min-w-[690px] text-start text-xs">
            <thead className="bg-muted">
              <tr>
                {!report.trip && (
                  <th className="px-2 py-2">
                    <FactoryDispatchReportColumnLabel
                      control={headers.render("trip", "desktop")}
                      label={t("factory-loading.trip")}
                    />
                  </th>
                )}
                <th className="px-2 py-2">
                  <FactoryDispatchReportColumnLabel
                    control={headers.render("reference", "desktop")}
                    label={t("factory-loading.baleReference")}
                  />
                </th>
                <th className="px-2 py-2">
                  <FactoryDispatchReportColumnLabel
                    control={headers.render("article", "desktop")}
                    label={t("factory-loading.article")}
                  />
                </th>
                <th className="px-2 py-2">
                  <FactoryDispatchReportColumnLabel
                    control={headers.render("product", "desktop")}
                    label={t("factory-loading.product")}
                  />
                </th>
                <th className="px-2 py-2 text-end">
                  <FactoryDispatchReportColumnLabel control={headers.render("kg", "desktop")} label="KG" />
                </th>
                <th className="px-2 py-2">
                  <FactoryDispatchReportColumnLabel
                    control={headers.render("scanner", "desktop")}
                    label={t("factory-loading.scannedBy")}
                  />
                </th>
                <th className="px-2 py-2">{t("factory-loading.scannedAt")}</th>
              </tr>
            </thead>
            <tbody className={separatePrintRows ? "dispatch-print-hide" : undefined}>
              {renderRows(headers.filteredRows)}
              {headers.filteredRows.length === 0 && (
                <tr>
                  <td colSpan={report.trip ? 6 : 7} className="p-4 text-center text-muted-foreground">
                    {rows.length ? t("factory-loading.noBalesMatchThe") : t("factory-loading.noActiveVerifiedBale")}
                  </td>
                </tr>
              )}
            </tbody>
            {separatePrintRows && <FactoryDispatchReportPrintRows rows={renderRows(rows)} />}
          </MobileCardsTable>
        </div>
      ) : (
        <p className="rounded-lg border p-3 text-xs">{t("factory-loading.exactHistoricalScanRecords")}</p>
      )}
    </section>
  );
}

function BaleRow({
  row: s,
  showTrip,
  formatDisplayDateTime,
}: {
  row: DispatchBaleRow;
  showTrip: boolean;
  formatDisplayDateTime: (date: Date | string) => string;
}) {
  return (
    <tr className="border-t dark:border-slate-700">
      {showTrip && <td className="px-2 py-1.5">{tripNumber(s.dispatchNumber || 0)}</td>}
      <td className="px-2 py-1.5 font-mono">{s.baleReference}</td>
      <td className="px-2 py-1.5">{s.articleCode}</td>
      <td className="px-2 py-1.5">{s.productName}</td>
      <td className="px-2 py-1.5 text-end font-mono">{kg(s.weightKg)}</td>
      <td className="px-2 py-1.5">{s.scannedBy || "—"}</td>
      <td className="px-2 py-1.5">{s.scannedAt ? formatDisplayDateTime(s.scannedAt) : "—"}</td>
    </tr>
  );
}

function createRenderRows({
  showTrip,
  formatDisplayDateTime,
}: {
  showTrip: boolean;
  formatDisplayDateTime: (date: Date | string) => string;
}) {
  return (scans: readonly DispatchBaleRow[]) =>
    scans.map((row, index) => (
      <BaleRow
        key={row.scanId || `untagged:${row.baleId}:${index}`}
        row={row}
        showTrip={showTrip}
        formatDisplayDateTime={formatDisplayDateTime}
      />
    ));
}
