import { formatDateTime } from "@/lib/format";
import { ErrorText } from "@/components/error-help/ErrorText";
import { labelSet } from "@/i18n/labelSet";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileDown, History, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import {
  buildProductionTargetBonusReport,
  isBonusReportDate,
  type ProductionTargetBonusReport,
} from "@shared/productionTargetBonusReporting";
import { addIsoDays } from "../factoryProductionTargetsModel";
import { factoryProductionToday } from "./productionWeeklyExcel";
import { exportProductionBonusHistoryExcel } from "./productionBonusHistoryExcel";
import {
  ProductionBonusHistoryAwards,
  ProductionBonusHistoryFilters,
  ProductionBonusHistorySummary,
  ProductionBonusHistoryWorkers,
} from "./ProductionBonusHistoryPanelParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

type Award = ProductionTargetBonusReport["rows"][number];
type WorkerStatement = ProductionTargetBonusReport["workers"][number];
const awardFilters = defineLoadedTableColumns(
  ["date", "worker", "target", "credited", "extra", "status", "currency"] as const,
  labelSet(
    {
      date: "factory-production.date",
      worker: "factory-production.worker",
      target: "factory-production.target",
      credited: "factory-production.credited",
      extra: "factory-production.extra",
      status: "factory-production.status",
      currency: "factory-production.currency",
    },
    factoryProductionText
  ),
  {
    date: "date",
    worker: "text",
    target: "number",
    credited: "number",
    extra: "number",
    status: "text",
    currency: "text",
  },
  {
    date: (r: Award) => r.productionDate,
    worker: (r: Award) => r.workerNameSnapshot,
    target: (r: Award) => String(r.targetBales),
    credited: (r: Award) => String(r.creditedBales),
    extra: (r: Award) => String(r.excessBales),
    status: (r: Award) => r.status,
    currency: (r: Award) => r.currency,
  }
);
const workerFilters = defineLoadedTableColumns(
  ["worker", "currency"] as const,
  labelSet(
    { worker: "factory-production.workerStatement", currency: "factory-production.currency" },
    factoryProductionText
  ),
  { worker: "text", currency: "text" },
  { worker: (r: WorkerStatement) => r.workerName, currency: (r: WorkerStatement) => r.currency }
);
const dateRangeValid = (start: string, end: string) =>
  isBonusReportDate(start) &&
  isBonusReportDate(end) &&
  start <= end &&
  (Date.parse(end + "T12:00:00Z") - Date.parse(start + "T12:00:00Z")) / 86400000 < 366;
/** The saved bonus ledger between two dates; nothing is asked while the dates are invalid. */
function useBonusHistoryReport(start: string, end: string, valid: boolean) {
  const { selectedCompany } = useCompany();
  return useQuery<ProductionTargetBonusReport>({
    queryKey: companyQueryKey(
      "/api/factory/production-target-bonuses/report",
      selectedCompany?.id,
      selectedCompany?.role,
      start,
      end
    ),
    enabled: valid && Boolean(selectedCompany?.id),
    placeholderData: () => undefined,
    queryFn: async () => {
      const params = new URLSearchParams({ start, end });
      const response = await factoryApiRequest(
        "GET",
        "/api/factory/production-target-bonuses/report?" + params.toString()
      );
      return response.json();
    },
  });
}

/**
 * Phase 7 standalone report component. Mount inside the privileged Production
 * Targets area during phase 8 after the authoritative bonus ledger/report
 * loader is registered. Do not show this panel to pressing workers.
 */
export function ProductionBonusHistoryPanel() {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const [start, setStart] = useState(() => addIsoDays(factoryProductionToday(), -29));
  const [end, setEnd] = useState(() => factoryProductionToday());
  const [worker, setWorker] = useState("all");
  const [status, setStatus] = useState("all");
  const [exporting, setExporting] = useState(false);
  const valid = dateRangeValid(start, end);

  const { data, isLoading, error, refetch } = useBonusHistoryReport(start, end, valid);

  const selected = useMemo(() => {
    if (!valid || !data) return null;
    const rows = data.rows.filter(
      (row) => (worker === "all" || String(row.workerId) === worker) && (status === "all" || row.status === status)
    );
    return buildProductionTargetBonusReport(start, end, rows, data.generatedAt);
  }, [data, start, end, status, worker, valid]);

  const filterScope = JSON.stringify([selectedCompany?.id, selectedCompany?.role, start, end, worker, status]);
  const awards = useToolbarColumnRules(
    !error && selected ? selected.rows : [],
    awardFilters,
    filterScope,
    "production-bonus-history-awards",
    t("factory-production.awardFilters")
  );
  const statements = useToolbarColumnRules(
    !error && selected ? selected.workers : [],
    workerFilters,
    filterScope,
    "production-bonus-history-workers",
    t("factory-production.workerStatementFilters")
  );

  const exportExcel = async () => {
    if (!selected || exporting) return;
    setExporting(true);
    try {
      await exportProductionBonusHistoryExcel(selected);
      toast({ title: t("factory-production.productionBonusHistoryExported") });
    } catch (e: unknown) {
      toast({
        title: t("factory-production.excelExportFailed"),
        description: e instanceof Error ? e.message : String(e),
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  const renderFileDown = () => (
    <div className="flex items-center gap-2">
      <Button variant="outline" onClick={() => void refetch()} disabled={!valid || isLoading}>
        {t("factory-production.refresh")}
      </Button>
      <Button onClick={() => void exportExcel()} disabled={!selected?.rows.length || exporting || isLoading}>
        {exporting ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <FileDown className="me-2 h-4 w-4" />}
        {t("factory-production.exportFormattedExcel")}
      </Button>
    </div>
  );
  return (
    <section className="space-y-4" data-testid="production-bonus-history">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <History className="h-5 w-5" /> {t("factory-production.productionBonusHistory")}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">{t("factory-production.workerStatementsProposedBonuse")}</p>
        </div>
        {renderFileDown()}
      </div>
      <ProductionBonusHistoryFilters
        {...{ start, end, worker, status, setStart, setEnd, setWorker, setStatus }}
        rows={data?.rows ?? []}
      />
      {!valid && <p className="text-sm text-destructive">{t("factory-production.selectValidDatesIn")}</p>}
      {isLoading && <p className="text-sm text-muted-foreground">{t("factory-production.loadingSavedBonusHistory")}</p>}
      {error && (
        <ErrorText className="text-sm text-destructive">
          {error instanceof Error ? error.message : t("factory-production.unableToLoadBonus")}
        </ErrorText>
      )}

      {selected && (
        <>
          <ProductionBonusHistorySummary currencies={selected.currencies} />
          {awards.controls}
          <ProductionBonusHistoryAwards rows={error ? selected.rows : awards.filteredRows} />
          {statements.controls}
          {statements.noMatches && (
            <p className="text-sm text-muted-foreground">{t("factory-production.noWorkersMatchThe")}</p>
          )}
          <ProductionBonusHistoryWorkers workers={error ? selected.workers : statements.filteredRows} />
          <p className="text-xs text-muted-foreground">
            {tNode("factory-production.totalsAreForBonuses", {
              value: data?.generatedAt ? formatDateTime(data.generatedAt) : t("factory-production.theLatestRefresh"),
            })}
          </p>
        </>
      )}
    </section>
  );
}
