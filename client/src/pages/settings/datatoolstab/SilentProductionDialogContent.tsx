// Extracted from ./SilentProductionDialog.tsx
import { Button } from "@/components/ui/button";
import { formatQuantity } from "@/lib/format";
import { FileDown, TrendingDown, TrendingUp } from "lucide-react";
import type { RefObject } from "react";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import type { SilentImportRow } from "./types";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog } from "@/i18n/catalog/settings-data-tools";

/** Preview step of the Excel import mode; the dialog and useSilentAdjustmentImport own the state. */
export interface SilentImportPreviewProps {
  exportSilentExcel: () => Promise<void>;
  exportSilentPDF: () => Promise<void>;
  setSilentImportPreview: (rows: SilentImportRow[]) => void;
  silentImportFileRef: RefObject<HTMLInputElement | null>;
  silentImportPreview: SilentImportRow[];
}

function SilentImportPreviewRow({ row }: { row: SilentImportRow }) {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <tr className={`border-t ${row.status === "not_found" ? "opacity-50" : ""}`}>
      <td className="p-2">
        <p className="font-medium truncate max-w-[220px]">{row.stockItemName}</p>
        {row.status === "not_found" && (
          <p className="text-xs text-destructive">{t("settings-data-tools.notFoundSkipped")}</p>
        )}
        {row.status === "to_zero" && (
          <p className="text-xs text-warning-soft-foreground">{t("settings-data-tools.willReach0")}</p>
        )}
      </td>
      <td className="p-2 text-end font-mono text-muted-foreground">{formatQuantity(row.currentQty, 0)}</td>
      <td
        className={`p-2 text-end font-mono font-semibold ${
          row.change > 0 ? "text-success-soft-foreground" : "text-destructive"
        }`}
      >
        <span className="inline-flex items-center gap-0.5 justify-end">
          {row.change > 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
          {row.change > 0 ? "+" : ""}
          {formatQuantity(row.change, 0)}
        </span>
      </td>
      <td className="p-2 text-end font-mono font-semibold">
        {row.status !== "not_found" ? formatQuantity(row.newQty, 0) : "—"}
      </td>
    </tr>
  );
}

/** Column headings of the imported lines. */
function SilentImportHeadings() {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <thead className="bg-muted sticky top-0">
      <tr>
        <th className="text-start p-2 font-medium">{t("settings-data-tools.item")}</th>
        <th className="text-end p-2 font-medium">{t("settings-data-tools.current")}</th>
        <th className="text-end p-2 font-medium">{t("settings-data-tools.change")}</th>
        <th className="text-end p-2 font-medium">{t("settings-data-tools.newQty")}</th>
      </tr>
    </thead>
  );
}

export function SilentProductionDialogContent({
  exportSilentExcel,
  exportSilentPDF,
  setSilentImportPreview,
  silentImportFileRef,
  silentImportPreview,
}: SilentImportPreviewProps) {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex gap-3 text-xs font-medium">
          <span className="text-success-soft-foreground">
            {silentImportPreview.filter((row) => row.change > 0 && row.status !== "not_found").length}{" "}
            {t("settings-data-tools.production")}
          </span>
          <span className="text-destructive">
            {silentImportPreview.filter((row) => row.change < 0 && row.status !== "not_found").length}{" "}
            {t("settings-data-tools.consumption")}
          </span>
          {silentImportPreview.filter((row) => row.status === "not_found").length > 0 && (
            <span className="text-muted-foreground">
              {silentImportPreview.filter((row) => row.status === "not_found").length}{" "}
              {t("settings-data-tools.unmatched")}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={voidAsync(exportSilentExcel)}
            data-testid="button-export-silent-excel"
          >
            <FileDown className="h-3 w-3 me-1" />
            {t("settings-data-tools.excel")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={voidAsync(exportSilentPDF)}
            data-testid="button-export-silent-pdf"
          >
            <FileDown className="h-3 w-3 me-1" />
            PDF
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSilentImportPreview([]);
              if (silentImportFileRef.current) silentImportFileRef.current.value = "";
            }}
            data-testid="button-clear-silent-import"
          >
            {t("settings-data-tools.clear")}
          </Button>
        </div>
      </div>

      <div className="border rounded-md overflow-hidden text-sm">
        <div className="max-h-[280px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
          <MobileCardsTable className="w-full">
            <SilentImportHeadings />
            <tbody>
              {silentImportPreview.map((row, index) => (
                <SilentImportPreviewRow key={index} row={row} />
              ))}
            </tbody>
          </MobileCardsTable>
        </div>
      </div>
    </div>
  );
}
