import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { REPORT_OUTPUT_LIMITS as L, type ReportPreviewPage } from "@shared/reportBuilder/generationCommands";
import { columnLabel } from "./EditorGrid";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";

type Navigate = (sheetIndex: number, row: number, column: number) => void;

function pageBounds(page: ReportPreviewPage) {
  const rowEnd = Math.min(page.row + L.previewRows - 1, Math.max(page.lastRow, page.row));
  const colEnd = Math.min(page.column + L.previewColumns - 1, Math.max(page.lastColumn, page.column));
  const columns = Array.from({ length: colEnd - page.column + 1 }, (_, i) => page.column + i);
  const rows = Array.from({ length: rowEnd - page.row + 1 }, (_, i) => page.row + i);
  return { rowEnd, colEnd, columns, rows };
}

function PageNavigation({ page, navigate }: { page: ReportPreviewPage; navigate: Navigate }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const { rowEnd, colEnd } = pageBounds(page);
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={page.row === 1}
        onClick={() => navigate(page.sheetIndex, Math.max(1, page.row - L.previewRows), page.column)}
      >
        {t("report-builder.previousRows")}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={rowEnd >= page.lastRow}
        onClick={() => navigate(page.sheetIndex, page.row + L.previewRows, page.column)}
      >
        {t("report-builder.nextRows")}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={page.column === 1}
        onClick={() => navigate(page.sheetIndex, page.row, Math.max(1, page.column - L.previewColumns))}
      >
        {t("report-builder.previousColumns")}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={colEnd >= page.lastColumn}
        onClick={() => navigate(page.sheetIndex, page.row, page.column + L.previewColumns)}
      >
        {t("report-builder.nextColumns")}
      </Button>
    </div>
  );
}

function PageGrid({ page }: { page: ReportPreviewPage }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const { columns, rows } = pageBounds(page);
  const cells = new Map(page.cells.map((c) => [c.row + ":" + c.column, c]));
  return (
    <div className="overflow-auto rounded border">
      <table className="border-collapse text-xs">
        <caption className="sr-only">{t("report-builder.generatedWorkbook")}</caption>
        <thead>
          <tr>
            <th className="border bg-muted p-2">{t("report-builder.row")}</th>
            {columns.map((c) => (
              <th className="border bg-muted p-2" key={c}>
                {columnLabel(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <th scope="row" className="border bg-muted p-2">
                {r}
              </th>
              {columns.map((c) => {
                const cell = cells.get(r + ":" + c);
                return (
                  <td className="min-w-24 max-w-72 break-words border p-2" key={c}>
                    {cell?.value == null ? "" : String(cell.value)}
                    {cell?.truncated ? "…" : ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PreviewPageView({ page, navigate }: { page: ReportPreviewPage; navigate: Navigate }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  return (
    <div className="space-y-2">
      <label>
        {t("report-builder.worksheet")}
        <select
          className="block w-full rounded border bg-background p-2"
          value={page.sheetIndex}
          onChange={(e) => navigate(Number(e.target.value), 1, 1)}
        >
          {page.sheetNames.map((s, i) => (
            <option key={i} value={i}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <PageNavigation page={page} navigate={navigate} />
      <PageGrid page={page} />
    </div>
  );
}

export function ReportingPeriodInputs({
  date,
  timezone,
  onDate,
  onTimezone,
}: {
  date: string;
  timezone: string;
  onDate: (value: string) => void;
  onTimezone: (value: string) => void;
}) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label>
        {t("report-builder.reportingDate")}
        <Input type="date" value={date} onChange={(e) => onDate(e.target.value)} />
      </label>
      <label>
        {t("report-builder.timeZone")}
        <Input value={timezone} maxLength={100} onChange={(e) => onTimezone(e.target.value)} />
      </label>
    </div>
  );
}
