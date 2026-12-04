import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileDown, History, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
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

const dateRangeValid = (start: string, end: string) =>
  isBonusReportDate(start) &&
  isBonusReportDate(end) &&
  start <= end &&
  (Date.parse(end + "T12:00:00Z") - Date.parse(start + "T12:00:00Z")) / 86400000 < 366;
/**
 * Phase 7 standalone report component. Mount inside the privileged Production
 * Targets area during phase 8 after the authoritative bonus ledger/report
 * loader is registered. Do not show this panel to pressing workers.
 */
export function ProductionBonusHistoryPanel() {
  const { toast } = useToast();
  const [start, setStart] = useState(() => addIsoDays(factoryProductionToday(), -29));
  const [end, setEnd] = useState(() => factoryProductionToday());
  const [worker, setWorker] = useState("all");
  const [status, setStatus] = useState("all");
  const [exporting, setExporting] = useState(false);
  const valid = dateRangeValid(start, end);

  const { data, isLoading, error, refetch } = useQuery<ProductionTargetBonusReport>({
    queryKey: ["/api/factory/production-target-bonuses/report", start, end],
    enabled: valid,
    queryFn: async () => {
      const params = new URLSearchParams({ start, end });
      const response = await factoryApiRequest(
        "GET",
        "/api/factory/production-target-bonuses/report?" + params.toString()
      );
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || "Unable to load bonus history");
      }
      return response.json();
    },
  });

  const selected = useMemo(() => {
    if (!valid || !data) return null;
    const rows = data.rows.filter(
      (row) => (worker === "all" || String(row.workerId) === worker) && (status === "all" || row.status === status)
    );
    return buildProductionTargetBonusReport(start, end, rows, data.generatedAt);
  }, [data, start, end, status, worker, valid]);

  const exportExcel = async () => {
    if (!selected || exporting) return;
    setExporting(true);
    try {
      await exportProductionBonusHistoryExcel(selected);
      toast({ title: "Production bonus history exported" });
    } catch (e: unknown) {
      toast({
        title: "Excel export failed",
        description: e instanceof Error ? e.message : String(e),
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="space-y-4" data-testid="production-bonus-history">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <History className="h-5 w-5" /> Production Bonus History
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Worker statements, proposed bonuses, approved unpaid amounts and posted payments.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => void refetch()} disabled={!valid || isLoading}>
            Refresh
          </Button>
          <Button onClick={() => void exportExcel()} disabled={!selected?.rows.length || exporting || isLoading}>
            {exporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}
            Export formatted Excel
          </Button>
        </div>
      </div>

      <ProductionBonusHistoryFilters
        {...{ start, end, worker, status, setStart, setEnd, setWorker, setStatus }}
        rows={data?.rows ?? []}
      />
      {!valid && <p className="text-sm text-destructive">Select valid dates in order, up to 366 days.</p>}
      {isLoading && <p className="text-sm text-muted-foreground">Loading saved bonus history…</p>}
      {error && (
        <p className="text-sm text-destructive">
          {error instanceof Error ? error.message : "Unable to load bonus history"}
        </p>
      )}

      {selected && (
        <>
          <ProductionBonusHistorySummary currencies={selected.currencies} />
          <ProductionBonusHistoryAwards rows={selected.rows} />
          <ProductionBonusHistoryWorkers workers={selected.workers} />
          <p className="text-xs text-muted-foreground">
            Totals are for bonuses earned in this date range, with payment status as of{" "}
            {data?.generatedAt ? new Date(data.generatedAt).toLocaleString() : "the latest refresh"}. Pending proposals
            are not payable. A posted bonus is counted as paid only when its Deposit Expense voucher and payment account
            are recorded. Historical rates are not recalculated.
          </p>
        </>
      )}
    </section>
  );
}
