// Extracted from ./SilentTransferDialog.tsx
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { formatNumber } from "@/lib/formatNumber";
import { getErrorDetails } from "@shared/errorUtils";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import type { SilentTransferErrorLine, SilentTransferItem, SilentTransferStep, SilentTransferWarnItem } from "./types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog, settingsDataToolsText } from "@/i18n/catalog/settings-data-tools";

const ERROR_COLUMNS: DataTableColumn<SilentTransferErrorLine>[] = [
  {
    id: "row",
    get header() {
      return settingsDataToolsText("settings-data-tools.row");
    },
    headerClassName: "text-xs py-2 w-14",
    className: "text-xs py-1.5 text-muted-foreground",
    cell: (errorLine) => errorLine.rowNum,
  },
  {
    id: "barcode",
    get header() {
      return settingsDataToolsText("settings-data-tools.barcode");
    },
    phone: "title",
    headerClassName: "text-xs py-2",
    className: "text-xs py-1.5 font-mono",
    cell: (errorLine) => errorLine.barcode || "—",
  },
  {
    id: "reason",
    get header() {
      return settingsDataToolsText("settings-data-tools.reason");
    },
    headerClassName: "text-xs py-2",
    className: "text-xs py-1.5 text-destructive",
    cell: (errorLine) => errorLine.reason,
  },
];

const WARN_COLUMNS: DataTableColumn<SilentTransferWarnItem>[] = [
  {
    id: "item",
    get header() {
      return settingsDataToolsText("settings-data-tools.item");
    },
    phone: "title",
    headerClassName: "text-xs py-2",
    className: "py-1.5",
    cell: (item) => (
      <>
        <div className="text-xs font-medium">{item.stockItemName}</div>
        <div className="text-xs text-muted-foreground font-mono">{item.barcode}</div>
      </>
    ),
  },
  {
    id: "qty",
    get header() {
      return settingsDataToolsText("settings-data-tools.qty3");
    },
    numeric: true,
    headerClassName: "text-xs py-2",
    className: "text-xs py-1.5",
    cell: (item) => formatNumber(item.quantity),
  },
  {
    id: "available",
    get header() {
      return settingsDataToolsText("settings-data-tools.available");
    },
    numeric: true,
    headerClassName: "text-xs py-2",
    className: "text-xs py-1.5 text-destructive font-medium",
    cell: (item) => formatNumber(item.currentStock),
  },
  {
    id: "issue",
    get header() {
      return settingsDataToolsText("settings-data-tools.issue");
    },
    headerClassName: "text-xs py-2",
    className: "text-xs py-1.5 text-warning-soft-foreground",
    cell: (item) => item.warnReason,
  },
];

const VALID_COLUMNS: DataTableColumn<SilentTransferItem>[] = [
  {
    id: "item",
    get header() {
      return settingsDataToolsText("settings-data-tools.item");
    },
    phone: "title",
    headerClassName: "text-xs py-2",
    className: "py-1.5",
    cell: (item) => (
      <>
        <div className="text-xs font-medium">{item.stockItemName}</div>
        <div className="text-xs text-muted-foreground font-mono">{item.barcode}</div>
      </>
    ),
  },
  {
    id: "qty",
    get header() {
      return settingsDataToolsText("settings-data-tools.qty3");
    },
    numeric: true,
    headerClassName: "text-xs py-2",
    className: "text-xs py-1.5",
    cell: (item) => formatNumber(item.quantity),
  },
  {
    id: "stock",
    get header() {
      return settingsDataToolsText("settings-data-tools.stock");
    },
    numeric: true,
    headerClassName: "text-xs py-2",
    className: "text-xs py-1.5",
    cell: (item) => formatNumber(item.currentStock),
  },
  {
    id: "after",
    get header() {
      return settingsDataToolsText("settings-data-tools.after");
    },
    numeric: true,
    headerClassName: "text-xs py-2",
    className: "text-xs py-1.5 text-success-soft-foreground font-medium",
    cell: (item) => formatNumber(item.afterTransfer),
  },
  {
    id: "rate",
    get header() {
      return settingsDataToolsText("settings-data-tools.rate");
    },
    numeric: true,
    headerClassName: "text-xs py-2",
    className: "text-xs py-1.5 text-muted-foreground",
    cell: (item) => formatNumber(item.averageRate, 2),
  },
];

/** Lines left out of the transfer and why. */
function TransferErrorLines({ silentErrorLines }: { silentErrorLines: SilentTransferErrorLine[] }) {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <div>
      <p className="text-xs font-semibold text-destructive mb-1">
        {t("settings-data-tools.errorsExcludedFromTransfer")}
      </p>
      <div className="rounded-md border border-destructive/30 overflow-hidden">
        <DataTable
          wrapperClassName="rounded-none border-0"
          emptyMessage=""
          rows={silentErrorLines}
          rowKey={(_line, index) => index}
          rowProps={() => ({ className: "bg-red-50/60 dark:bg-red-950/20" })}
          columns={ERROR_COLUMNS}
        />
      </div>
    </div>
  );
}

export function SilentTransferValidationIssues({
  silentValidItems,
  silentWarnItems,
  silentErrorLines,
  silentIncludeWarnings,
  setSilentIncludeWarnings,
  setSilentStep,
  isSilentApplying,
  applyItems,
  setIsSilentApplying,
  silentSrcId,
  silentDstId,
  setSilentAppliedCount,
  setSilentParseError,
}: {
  silentValidItems: SilentTransferItem[];
  silentWarnItems: SilentTransferWarnItem[];
  silentErrorLines: SilentTransferErrorLine[];
  silentIncludeWarnings: boolean;
  setSilentIncludeWarnings: Dispatch<SetStateAction<boolean>>;
  setSilentStep: Dispatch<SetStateAction<SilentTransferStep>>;
  isSilentApplying: boolean;
  applyItems: SilentTransferItem[];
  setIsSilentApplying: Dispatch<SetStateAction<boolean>>;
  silentSrcId: string;
  silentDstId: string;
  setSilentAppliedCount: Dispatch<SetStateAction<number>>;
  setSilentParseError: Dispatch<SetStateAction<string>>;
}) {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  const renderDataTable = () => (
    <div className="max-h-[380px] overflow-y-auto space-y-3 pe-1">
      {silentErrorLines.length > 0 && <TransferErrorLines silentErrorLines={silentErrorLines} />}

      {silentWarnItems.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs font-semibold text-warning-soft-foreground">
              {t("settings-data-tools.insufficientStockWillGo")}
            </p>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={silentIncludeWarnings}
                onChange={(event) => setSilentIncludeWarnings(event.target.checked)}
                data-testid="checkbox-include-warnings"
                className="h-3.5 w-3.5 rounded-sm"
              />
              <span className="text-xs text-muted-foreground">{t("settings-data-tools.includeAnyway")}</span>
            </label>
          </div>
          <div
            className={`rounded-md border overflow-hidden transition-opacity ${
              silentIncludeWarnings ? "border-warning-soft-border opacity-100" : "border-muted opacity-60"
            }`}
          >
            <DataTable
              wrapperClassName="rounded-none border-0"
              emptyMessage=""
              rows={silentWarnItems}
              rowKey={(_item, index) => index}
              rowProps={() => ({ className: silentIncludeWarnings ? "bg-yellow-50/60 dark:bg-yellow-950/20" : "" })}
              columns={WARN_COLUMNS}
            />
          </div>
        </div>
      )}

      {silentValidItems.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-success-soft-foreground mb-1">
            {t("settings-data-tools.validReadyToTransfer")}
          </p>
          <div className="rounded-md border border-success-soft-border overflow-hidden">
            <DataTable
              wrapperClassName="rounded-none border-0"
              emptyMessage=""
              rows={silentValidItems}
              rowKey={(_item, index) => index}
              rowProps={() => ({ className: "bg-green-50/40 dark:bg-green-950/10" })}
              columns={VALID_COLUMNS}
            />
          </div>
        </div>
      )}

      {silentValidItems.length === 0 && silentWarnItems.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-6">
          {t("settings-data-tools.noTransferableItemsFound")}
        </p>
      )}
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1 rounded-md bg-success-soft text-success-soft-foreground text-xs font-medium px-2 py-1">
          <CheckCircle2 className="h-3 w-3" />
          {tNode("settings-data-tools.valid", { count: silentValidItems.length })}
        </span>
        {silentWarnItems.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-warning-soft text-warning-soft-foreground text-xs font-medium px-2 py-1">
            <AlertTriangle className="h-3 w-3" />
            {tNode("settings-data-tools.insufficientStock", { count: silentWarnItems.length })}
          </span>
        )}
        {silentErrorLines.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-destructive-soft text-destructive-soft-foreground text-xs font-medium px-2 py-1">
            <AlertTriangle className="h-3 w-3" />
            {tNode("settings-data-tools.errorsExcluded", { count: silentErrorLines.length })}
          </span>
        )}
      </div>
      {renderDataTable()}

      <DialogFooter>
        <Button variant="outline" onClick={() => setSilentStep("setup")} disabled={isSilentApplying}>
          {t("settings-data-tools.back")}
        </Button>
        <Button
          onClick={voidAsync(async () => {
            if (applyItems.length === 0) return;
            setIsSilentApplying(true);
            try {
              const res = await apiRequest("POST", "/api/inventory/silent-transfer/apply", {
                sourceLocationId: parseInt(silentSrcId),
                destinationLocationId: parseInt(silentDstId),
                items: applyItems,
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.message);
              void queryClient.invalidateQueries({ queryKey: ["/api/inventory-by-location"] });
              void queryClient.invalidateQueries({ queryKey: ["/api/location-summary"] });
              setSilentAppliedCount(applyItems.length);
              setSilentStep("done");
            } catch (error) {
              setSilentParseError(getErrorDetails(error).message);
              setSilentStep("setup");
            } finally {
              setIsSilentApplying(false);
            }
          })}
          disabled={applyItems.length === 0 || isSilentApplying}
          data-testid="button-silent-transfer-apply"
        >
          {isSilentApplying ? (
            <>
              <Loader2 className="h-4 w-4 me-2 animate-spin" />
              {t("settings-data-tools.applying2")}
            </>
          ) : applyItems.length === 0 ? (
            settingsDataToolsText("settings-data-tools.noItemsToTransfer")
          ) : (
            settingsDataToolsText("settings-data-tools.applyTransferItems", { count: applyItems.length })
          )}
        </Button>
      </DialogFooter>
    </div>
  );
}
