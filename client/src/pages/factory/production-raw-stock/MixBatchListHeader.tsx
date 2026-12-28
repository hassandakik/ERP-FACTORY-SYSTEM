import { MixBatchCostExport } from "./MixBatchCostExport";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
// Extracted from ./MixBatchListMixBatchList.tsx
import { labelled } from "../shared/factoryA11yProps";
import { MixIntegrityAuditControls } from "./MixIntegrityAuditControls";
import { Button } from "@/components/ui/button";
import { CardHeader, CardTitle } from "@/components/ui/card";
import { Layers, Loader2, MessageCircle } from "lucide-react";
import { MixBatchWhatsAppPreview } from "./MixBatchWhatsAppPreview";
import type { MixBatchPrintRow } from "@/pages/factory/production-raw-stock/MixBatchListTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { MixBatchRow } from "@/pages/factory/production-raw-stock/MixBatchListTypes";
import type { useMixIntegrityAudits } from "./useMixIntegrityAudits";
import type { RefObject } from "react";
import type { MixBatchSupplierCategory } from "@/pages/factory/production-raw-stock/mixBatchCategoryTargets";
import type { MixBatchSupplierCategoryLink } from "@/pages/factory/production-raw-stock/mixBatchCategoryTargets";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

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
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <CardHeader className="flex flex-col gap-4 border-b border-border/50 bg-amber-50/55 p-4 dark:bg-amber-500/5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-5">
      <MixBatchHeading />

      <div className="grid w-full grid-cols-1 gap-2 rounded-xl border border-border/70 bg-muted/30 p-2 shadow-sm min-[420px]:grid-cols-[minmax(0,1fr)_auto] sm:w-auto sm:p-1.5">
        <MixBatchDatePicker mixBatchDate={mixBatchDate} setMixBatchDate={setMixBatchDate} />
        <Button
          variant="outline"
          size="sm"
          onClick={onSendWhatsApp}
          disabled={isSendingWhatsApp || reportLoading || reportAllocations === null || mixBatchesByDate.length === 0}
          data-testid="button-send-mix-batch-whatsapp"
          className="w-full gap-2 sm:w-auto"
        >
          {isSendingWhatsApp ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <MessageCircle className="h-3.5 w-3.5" />
          )}
          {t("factory-raw.sendWhatsapp")}
        </Button>
      </div>

      <MixBatchCostExport
        exportPeriod={exportPeriod}
        setExportPeriod={setExportPeriod}
        exportMonth={exportMonth}
        setExportMonth={setExportMonth}
        handleExportExcel={handleExportExcel}
        isLoading={isLoading}
        isExportingExcel={isExportingExcel}
        mixBatches={mixBatches}
      />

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

function MixBatchHeading() {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="min-w-0 space-y-1">
      <CardTitle className="flex items-center gap-2.5 text-lg font-bold tracking-tight sm:text-xl">
        <Layers className="h-5 w-5 shrink-0 text-warning-soft-foreground" />
        {t("factory-raw.recentMixBatches")}
      </CardTitle>
      <p className="text-xs text-muted-foreground">{t("factory-raw.historicalListOfBlends")}</p>
    </div>
  );
}

function MixBatchDatePicker({
  mixBatchDate,
  setMixBatchDate,
}: {
  mixBatchDate: string;
  setMixBatchDate: (date: string) => void;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <BrowseDateNavigation value={mixBatchDate} onChange={setMixBatchDate} scopeKey="mix-batch-report">
      <input
        type="date"
        value={mixBatchDate}
        onChange={(e) => setMixBatchDate(e.target.value)}
        className="min-h-11 min-w-0 w-full rounded-lg border border-input bg-background px-3 py-1 text-base font-semibold outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9 sm:w-auto sm:text-sm"
        {...labelled(t("factory-raw.reportDate"), "input-mix-batch-date")}
      />
    </BrowseDateNavigation>
  );
}
