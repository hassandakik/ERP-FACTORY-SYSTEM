// Extracted from ./SilentTransferDialog.tsx
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";
import { formatNumber } from "@/lib/formatNumber";
import { getErrorDetails } from "@shared/errorUtils";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import type { SilentTransferItem } from "@/pages/settings/datatoolstab/useDataToolsCostPriceImport";
import type { SilentTransferWarnItem } from "@/pages/settings/datatoolstab/useDataToolsCostPriceImport";
import type { SilentTransferErrorLine } from "@/pages/settings/datatoolstab/useDataToolsCostPriceImport";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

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
  setSilentStep: Dispatch<SetStateAction<"setup" | "validation" | "done">>;
  isSilentApplying: boolean;
  applyItems: SilentTransferItem[];
  setIsSilentApplying: Dispatch<SetStateAction<boolean>>;
  silentSrcId: string;
  silentDstId: string;
  setSilentAppliedCount: Dispatch<SetStateAction<number>>;
  setSilentParseError: Dispatch<SetStateAction<string>>;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1 rounded-md bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300 text-xs font-medium px-2 py-1">
          <CheckCircle2 className="h-3 w-3" />
          {silentValidItems.length} valid
        </span>
        {silentWarnItems.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300 text-xs font-medium px-2 py-1">
            <AlertTriangle className="h-3 w-3" />
            {silentWarnItems.length} insufficient stock
          </span>
        )}
        {silentErrorLines.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-300 text-xs font-medium px-2 py-1">
            <AlertTriangle className="h-3 w-3" />
            {silentErrorLines.length} error{silentErrorLines.length !== 1 ? "s" : ""} (excluded)
          </span>
        )}
      </div>

      <div className="max-h-[380px] overflow-y-auto space-y-3 pe-1">
        {silentErrorLines.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-destructive mb-1">Errors — excluded from transfer</p>
            <div className="rounded-md border border-destructive/30 overflow-hidden">
              <DataTable
                wrapperClassName="rounded-none border-0"
                emptyMessage=""
                rows={silentErrorLines}
                rowKey={(_line, index) => index}
                rowProps={() => ({ className: "bg-red-50/60 dark:bg-red-950/20" })}
                columns={[
                  {
                    id: "row",
                    header: "Row",
                    headerClassName: "text-xs py-2 w-14",
                    className: "text-xs py-1.5 text-muted-foreground",
                    cell: (errorLine) => errorLine.rowNum,
                  },
                  {
                    id: "barcode",
                    header: "Barcode",
                    phone: "title",
                    headerClassName: "text-xs py-2",
                    className: "text-xs py-1.5 font-mono",
                    cell: (errorLine) => errorLine.barcode || "—",
                  },
                  {
                    id: "reason",
                    header: "Reason",
                    headerClassName: "text-xs py-2",
                    className: "text-xs py-1.5 text-destructive",
                    cell: (errorLine) => errorLine.reason,
                  },
                ]}
              />
            </div>
          </div>
        )}

        {silentWarnItems.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs font-semibold text-yellow-700 dark:text-yellow-400">
                Insufficient Stock — will go negative
              </p>
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={silentIncludeWarnings}
                  onChange={(event) => setSilentIncludeWarnings(event.target.checked)}
                  data-testid="checkbox-include-warnings"
                  className="h-3.5 w-3.5 rounded-sm"
                />
                <span className="text-xs text-muted-foreground">Include anyway</span>
              </label>
            </div>
            <div
              className={`rounded-md border overflow-hidden transition-opacity ${
                silentIncludeWarnings
                  ? "border-yellow-300 dark:border-yellow-700/50 opacity-100"
                  : "border-muted opacity-60"
              }`}
            >
              <DataTable
                wrapperClassName="rounded-none border-0"
                emptyMessage=""
                rows={silentWarnItems}
                rowKey={(_item, index) => index}
                rowProps={() => ({ className: silentIncludeWarnings ? "bg-yellow-50/60 dark:bg-yellow-950/20" : "" })}
                columns={[
                  {
                    id: "item",
                    header: "Item",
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
                    header: "Qty",
                    numeric: true,
                    headerClassName: "text-xs py-2",
                    className: "text-xs py-1.5",
                    cell: (item) => formatNumber(item.quantity),
                  },
                  {
                    id: "available",
                    header: "Available",
                    numeric: true,
                    headerClassName: "text-xs py-2",
                    className: "text-xs py-1.5 text-destructive font-medium",
                    cell: (item) => formatNumber(item.currentStock),
                  },
                  {
                    id: "issue",
                    header: "Issue",
                    headerClassName: "text-xs py-2",
                    className: "text-xs py-1.5 text-yellow-700 dark:text-yellow-400",
                    cell: (item) => item.warnReason,
                  },
                ]}
              />
            </div>
          </div>
        )}

        {silentValidItems.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-green-700 dark:text-green-400 mb-1">Valid — ready to transfer</p>
            <div className="rounded-md border border-green-200 dark:border-green-800/40 overflow-hidden">
              <DataTable
                wrapperClassName="rounded-none border-0"
                emptyMessage=""
                rows={silentValidItems}
                rowKey={(_item, index) => index}
                rowProps={() => ({ className: "bg-green-50/40 dark:bg-green-950/10" })}
                columns={[
                  {
                    id: "item",
                    header: "Item",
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
                    header: "Qty",
                    numeric: true,
                    headerClassName: "text-xs py-2",
                    className: "text-xs py-1.5",
                    cell: (item) => formatNumber(item.quantity),
                  },
                  {
                    id: "stock",
                    header: "Stock",
                    numeric: true,
                    headerClassName: "text-xs py-2",
                    className: "text-xs py-1.5",
                    cell: (item) => formatNumber(item.currentStock),
                  },
                  {
                    id: "after",
                    header: "After",
                    numeric: true,
                    headerClassName: "text-xs py-2",
                    className: "text-xs py-1.5 text-green-700 dark:text-green-400 font-medium",
                    cell: (item) => formatNumber(item.afterTransfer),
                  },
                  {
                    id: "rate",
                    header: "Rate",
                    numeric: true,
                    headerClassName: "text-xs py-2",
                    className: "text-xs py-1.5 text-muted-foreground",
                    cell: (item) => formatNumber(item.averageRate, 2),
                  },
                ]}
              />
            </div>
          </div>
        )}

        {silentValidItems.length === 0 && silentWarnItems.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-6">No transferable items found in the file.</p>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={() => setSilentStep("setup")} disabled={isSilentApplying}>
          Back
        </Button>
        <Button
          onClick={async () => {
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
              queryClient.invalidateQueries({ queryKey: ["/api/inventory-by-location"] });
              queryClient.invalidateQueries({ queryKey: ["/api/location-summary"] });
              setSilentAppliedCount(applyItems.length);
              setSilentStep("done");
            } catch (error) {
              setSilentParseError(getErrorDetails(error).message);
              setSilentStep("setup");
            } finally {
              setIsSilentApplying(false);
            }
          }}
          disabled={applyItems.length === 0 || isSilentApplying}
          data-testid="button-silent-transfer-apply"
        >
          {isSilentApplying ? (
            <>
              <Loader2 className="h-4 w-4 me-2 animate-spin" />
              Applying...
            </>
          ) : applyItems.length === 0 ? (
            "No items to transfer"
          ) : (
            `Apply Transfer (${applyItems.length} item${applyItems.length !== 1 ? "s" : ""})`
          )}
        </Button>
      </DialogFooter>
    </div>
  );
}
