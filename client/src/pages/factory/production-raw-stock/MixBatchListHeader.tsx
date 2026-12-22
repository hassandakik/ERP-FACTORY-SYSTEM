import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
// Extracted from ./MixBatchListMixBatchList.tsx
import { labelled } from "../shared/factoryA11yProps";
import { MixIntegrityAuditControls } from "./MixIntegrityAuditControls";
import { Button } from "@/components/ui/button";
import { CardHeader, CardTitle } from "@/components/ui/card";
import { FileSpreadsheet, Layers, Loader2, MessageCircle } from "lucide-react";
import { MixBatchWhatsAppPreview } from "./MixBatchWhatsAppPreview";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import type { MixBatchPrintRow } from "@/pages/factory/production-raw-stock/MixBatchListTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { MixBatchRow } from "@/pages/factory/production-raw-stock/MixBatchListTypes";
import type { useMixIntegrityAudits } from "./useMixIntegrityAudits";
import type { RefObject } from "react";
import type { MixBatchSupplierCategory } from "@/pages/factory/production-raw-stock/mixBatchCategoryTargets";
import type { MixBatchSupplierCategoryLink } from "@/pages/factory/production-raw-stock/mixBatchCategoryTargets";
import { voidAsync } from "@/lib/voidAsync";

export function MixBatchListHeader({
  mixBatchDate,
  setMixBatchDate,
  onSendWhatsApp,
  isSendingWhatsApp,
  reportLoading,
  reportAllocations,
  mixBatchesByDate,
  exportPeriod,
  setExportPeriod,
  exportMonth,
  setExportMonth,
  handleExportExcel,
  isLoading,
  isExportingExcel,
  mixBatches,
  audits,
  mixBatchPrintRef,
  reportCategories,
  reportSuppliers,
}: {
  mixBatchDate: string;
  setMixBatchDate: (date: string) => void;
  onSendWhatsApp: () => void;
  isSendingWhatsApp: boolean;
  reportLoading: boolean;
  reportAllocations: Record<string, number> | null;
  mixBatchesByDate: MixBatchPrintRow[];
  exportPeriod: "month" | "all-time";
  setExportPeriod: Dispatch<SetStateAction<"month" | "all-time">>;
  exportMonth: string;
  setExportMonth: Dispatch<SetStateAction<string>>;
  handleExportExcel: () => Promise<void>;
  isLoading: boolean;
  isExportingExcel: boolean;
  mixBatches: MixBatchRow[];
  audits: ReturnType<typeof useMixIntegrityAudits>;
  mixBatchPrintRef: RefObject<HTMLDivElement | null>;
  reportCategories: MixBatchSupplierCategory[];
  reportSuppliers: MixBatchSupplierCategoryLink[];
}) {
  return (
    <CardHeader className="flex flex-col gap-4 border-b border-border/50 bg-amber-50/55 p-4 dark:bg-amber-500/5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-5">
      <div className="min-w-0 space-y-1">
        <CardTitle className="flex items-center gap-2.5 text-lg font-bold tracking-tight sm:text-xl">
          <Layers className="h-5 w-5 shrink-0 text-warning-soft-foreground" />
          Recent Mix Batches
        </CardTitle>
        <p className="text-xs text-muted-foreground">Historical list of blends and their cost origins</p>
      </div>

      <div className="grid w-full grid-cols-1 gap-2 rounded-xl border border-border/70 bg-muted/30 p-2 shadow-sm min-[420px]:grid-cols-[minmax(0,1fr)_auto] sm:w-auto sm:p-1.5">
        <BrowseDateNavigation value={mixBatchDate} onChange={setMixBatchDate} scopeKey="mix-batch-report">
          <input
            type="date"
            value={mixBatchDate}
            onChange={(e) => setMixBatchDate(e.target.value)}
            className="min-h-11 min-w-0 w-full rounded-lg border border-input bg-background px-3 py-1 text-base font-semibold outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9 sm:w-auto sm:text-sm"
            {...labelled("Report date", "input-mix-batch-date")}
          />
        </BrowseDateNavigation>
        <Button
          variant="outline"
          size="sm"
          onClick={onSendWhatsApp}
          disabled={isSendingWhatsApp || reportLoading || reportAllocations === null || mixBatchesByDate.length === 0}
          data-testid="button-send-mix-batch-whatsapp"
          className="h-11 w-full gap-2 rounded-lg border-border/80 bg-card font-medium shadow-sm sm:h-9 sm:w-auto"
        >
          {isSendingWhatsApp ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <MessageCircle className="h-3.5 w-3.5" />
          )}
          Send WhatsApp
        </Button>
      </div>

      <div className="flex w-full flex-col gap-1.5 sm:w-auto">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select value={exportPeriod} onValueChange={(v) => setExportPeriod(v as "month" | "all-time")}>
            <SelectTrigger
              aria-label="Excel cost report period"
              className="h-10 min-w-0 rounded-xl text-sm font-semibold shadow-sm"
              data-testid="select-mix-batch-export-period"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="month">Selected Month</SelectItem>
              <SelectItem value="all-time">All Time</SelectItem>
            </SelectContent>
          </Select>
          {exportPeriod === "month" && (
            <BrowseDateNavigation
              value={exportMonth}
              onChange={setExportMonth}
              scopeKey="mix-batch-export"
              unit="month"
              primary={false}
            >
              <input
                type="month"
                value={exportMonth}
                onChange={(event) => setExportMonth(event.target.value)}
                aria-label="Excel dashboard month"
                className="h-10 min-w-0 rounded-xl border border-input bg-background px-3 text-sm font-semibold shadow-sm sm:w-40"
                data-testid="input-mix-batch-export-month"
              />
            </BrowseDateNavigation>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={voidAsync(handleExportExcel)}
            disabled={
              isLoading || isExportingExcel || mixBatches.length === 0 || (exportPeriod === "month" && !exportMonth)
            }
            className="h-10 gap-2 rounded-xl border-success-soft-border bg-success-soft font-bold text-success-soft-foreground shadow-sm hover:bg-success-soft"
            data-testid="button-export-mix-batch-cost-excel"
          >
            {isExportingExcel ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
            Export Cost Excel
          </Button>
        </div>
        <span className="text-[10px] text-muted-foreground">
          {exportPeriod === "all-time"
            ? "All-time dashboard · all suppliers and production dates"
            : "Selected month dashboard · full historical supplier detail included"}
        </span>
      </div>

      <MixIntegrityAuditControls audits={audits} />

      <MixBatchWhatsAppPreview
        reportRef={mixBatchPrintRef}
        date={mixBatchDate}
        batches={mixBatchesByDate}
        categories={reportCategories}
        suppliers={reportSuppliers}
        allocations={reportAllocations}
      />
    </CardHeader>
  );
}
