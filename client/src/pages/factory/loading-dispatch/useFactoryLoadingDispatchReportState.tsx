// Extracted from ./FactoryLoadingDispatchReport.tsx to keep that module under the source-size cap.
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { useLocation, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { downloadBlob } from "@/lib/downloadBlob";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { exportFileName } from "@/lib/exportFile";
import type { Report } from "./useFactoryLoadingDispatchReportStateTypes";
import { formatNumber } from "@/lib/format/numbers";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

const excelMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const qty = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : formatNumber(Number(n), { maximumFractionDigits: 0 });

export const kg = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : formatNumber(Number(n), { maximumFractionDigits: 3 });

export const tripNumber = (value: number) => "#" + String(value).padStart(3, "0");

async function getReport(url: string): Promise<Report> {
  const response = await fetch(url, { credentials: "include", cache: "no-store" });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw Error(data?.message || factoryLoadingText("factory-loading.unableToLoadThe"));
  }
  return response.json() as Promise<Report>;
}

export function useFactoryLoadingDispatchReportState() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { orderId: idText, dispatchId: dispatchText } = useParams<{ orderId: string; dispatchId?: string }>();
  const orderId = Number(idText);
  const dispatchId = dispatchText ? Number(dispatchText) : null;
  const valid =
    Number.isSafeInteger(orderId) &&
    orderId > 0 &&
    (dispatchId === null || (Number.isSafeInteger(dispatchId) && dispatchId > 0));
  const closureParam = new URLSearchParams(window.location.search).get("closureId");
  const closureValid =
    closureParam === null ||
    (/^[1-9]\d*$/.test(closureParam) && Number.isSafeInteger(Number(closureParam)) && dispatchId !== null);
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { formatDisplayDateTime } = useDateFormat();
  const [downloading, setDownloading] = useState(false);
  const { data: user } = useQuery<{ currentCompanyId?: number | null }>({ queryKey: [API.auth.me.path] });
  const companyId = user?.currentCompanyId;
  const prefix = "/api/factory/customer-orders/" + orderId + "/loading-dispatches";
  const reportPath =
    dispatchId === null ? prefix + "/reports/overall" : prefix + "/" + dispatchId + "/reports/manifest";
  const suffix = closureParam ? "?closureId=" + encodeURIComponent(closureParam) : "";
  const url = reportPath + suffix;
  const query = useQuery<Report>({
    queryKey: companyQueryKey(url, companyId),
    queryFn: () => getReport(url),
    enabled: valid && closureValid && Boolean(companyId),
    refetchInterval: closureParam
      ? false
      : (queryResultIsHistorical) => (queryResultIsHistorical.state.data?.source === "CLOSURE" ? false : 30_000),
  });
  const report = query.data;
  const summary = report?.comparison.summary;
  const recordLabel = report?.trip
    ? t("factory-loading.dispatch2", { tripNumber: String(tripNumber(report.trip.dispatchNumber)) })
    : t("factory-loading.allTruckTrips");
  const back = "/factory/sales/loading/dispatch/" + orderId + (dispatchId !== null ? "/" + dispatchId : "");
  const lines = useMemo(
    () => [
      [t("factory-loading.expected2"), qty(summary?.expectedBales)],
      [t("factory-loading.verified"), qty(summary?.verifiedBales)],
      [t("factory-loading.matched"), qty(summary?.matchedBales)],
      [t("factory-loading.missing"), qty(summary?.missingBales)],
      [t("factory-loading.unexpected"), qty(summary?.unexpectedBales)],
      [t("factory-loading.wrongTruck"), qty(summary?.crossTripMisplacedBales)],
      [t("factory-loading.duplicates"), qty(summary?.duplicateBales)],
      [t("factory-loading.verifiedKg"), kg(summary?.verifiedWeightKg)],
    ],
    [summary, t]
  );

  const downloadExcel = createDownloadExcel({
    report,
    downloading,
    setDownloading,
    reportPath,
    suffix,
    t,
    orderId,
    toast,
  });
  return {
    back,
    closureValid,
    dispatchId,
    downloadExcel,
    downloading,
    formatDisplayDateTime,
    lines,
    navigate,
    orderId,
    query,
    recordLabel,
    reportScope: JSON.stringify([companyId, url]),
    report,
    valid,
  };
}

export function FactoryLoadingDispatchReportSection({
  back,
  dispatchId,
  downloadExcel,
  downloading,
  navigate,
  query,
  report,
}: Pick<
  ReturnType<typeof useFactoryLoadingDispatchReportState>,
  "back" | "dispatchId" | "downloadExcel" | "downloading" | "navigate" | "query" | "report"
>) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="dispatch-print-hide flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background p-3 dark:border-slate-700">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => navigate(back)}>
          <ArrowLeft className="me-1.5 h-4 w-4 rtl:-scale-x-100" />{" "}
          {tNode("factory-loading.backTo", {
            value: dispatchId === null ? t("factory-loading.dispatches") : t("factory-loading.trip4"),
          })}
        </Button>
        <Badge variant="outline">
          {report?.source === "CLOSURE" ? t("factory-loading.historicalFrozen") : t("factory-loading.liveReport")}
        </Badge>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching || !report}>
          <RefreshCw className="me-1.5 h-4 w-4" /> {t("factory-loading.refresh")}
        </Button>
        <ExportButton
          size="sm"
          disabled={!report}
          busy={downloading}
          onClick={() => void downloadExcel()}
          data-testid="button-export-dispatch-xlsx"
        />
        <ExportButton
          kind="print"
          size="sm"
          variant="default"
          disabled={!report || query.isFetching}
          onClick={() => window.print()}
          data-testid="button-print-dispatch-report"
        />
      </div>
    </div>
  );
}

export function FactoryLoadingDispatchReportPrintStyles() {
  return (
    <style>{`
        @page { size: A4 landscape; margin: 10mm; }
        @media screen { .dispatch-print-only { display: none !important; } }
        @media print {
          body, html { background: white !important; color: #111827 !important; }
          body * { visibility: hidden !important; }
          #factory-dispatch-paper, #factory-dispatch-paper * { visibility: visible !important; }
          #factory-dispatch-paper {
            position: absolute !important; top: 0 !important; left: 0 !important;
            width: 100% !important; max-width: none !important; margin: 0 !important;
            padding: 0 !important; background: white !important; color: #111827 !important;
            box-shadow: none !important; border: none !important;
          }
          #factory-dispatch-paper * { color: #111827 !important; background-color: white !important; box-shadow: none !important; }
          .dispatch-print-hide { display: none !important; }
          .dispatch-print-table { max-height: none !important; overflow: visible !important; }
          .dispatch-print-table table { width: 100% !important; border-collapse: collapse !important; }
          .dispatch-print-table th, .dispatch-print-table td {
            border: 1px solid #cbd5e1 !important; padding: 3px 6px !important;
            font-size: 9px !important; overflow-wrap: anywhere !important;
          }
          .dispatch-print-table tr { break-inside: avoid !important; }
          .dispatch-print-table thead { display: table-header-group !important; }
          .dispatch-print-block { break-inside: avoid-page !important; }
          .dispatch-print-section { break-before: auto; }
        }
      `}</style>
  );
}

function createDownloadExcel({
  report,
  downloading,
  setDownloading,
  reportPath,
  suffix,
  t,
  orderId,
  toast,
}: {
  report: Report | undefined;
  downloading: boolean;
  setDownloading: Dispatch<SetStateAction<boolean>>;
  reportPath: string;
  suffix: string;
  t: typeof factoryLoadingText;
  orderId: number;
  toast: ReturnType<typeof useToast>["toast"];
}) {
  return async () => {
    if (!report || downloading) return;
    setDownloading(true);
    try {
      const resource = reportPath + ".xlsx" + suffix;
      const response = await fetch(resource, { credentials: "include", cache: "no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw Error(data?.message || t("factory-loading.unableToExportDispatch"));
      }
      const blob = await response.blob();
      if (blob.size === 0) throw Error(t("factory-loading.excelExportReturnedAn"));
      const filename = exportFileName(
        [
          "factory dispatch",
          report.loading.containerNumber || "loading " + orderId,
          report.trip ? "trip " + report.trip.dispatchNumber : "all trips",
          report.closure ? "closure " + report.closure.revision : "live",
        ].join(" "),
        "xlsx"
      );
      downloadBlob(new Blob([blob], { type: excelMime }), filename);
      toast({
        title: t("factory-loading.dispatchReportExported"),
        description: t("factory-loading.excelWorkbookIncludesManifests"),
      });
    } catch (error) {
      toast({
        title: t("factory-loading.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-loading.exportUnavailable"),
        variant: "destructive",
      });
    } finally {
      setDownloading(false);
    }
  };
}
