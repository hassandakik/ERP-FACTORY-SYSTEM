// Extracted from ./NetProfitDetails.tsx to keep that module under the source-size cap.
import { exportFileName } from "@/lib/exportFile";
import { PageHeader } from "@/components/PageHeader";
import { QUIET_HEADER_CLASS } from "@/components/pageLook";
import { Button } from "@/components/ui/button";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { RefreshCw } from "lucide-react";
import { useNetProfitDetailsState } from "./useNetProfitDetailsState";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netprofitdetailsCatalog } from "@/i18n/catalog/netprofitdetails";

export function NetProfitDetailsPageHeaderSection({
  downloadExcel,
  fromDate,
  refetch,
  toDate,
}: Pick<ReturnType<typeof useNetProfitDetailsState>, "downloadExcel" | "fromDate" | "refetch" | "toDate">) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <div className={QUIET_HEADER_CLASS}>
      <PageHeader
        title={t("netprofitdetails.netPositionDetails")}
        backTarget="/settings"
        backButtonTestId="button-back-settings"
        meta={<PeriodLabel fromDate={fromDate} toDate={toDate} />}
      >
        <ReportExportMenu
          data-testid="button-actions-menu"
          options={[
            {
              id: "full",
              kind: "excel",
              label: t("netprofitdetails.exportExcelFull"),
              testId: "button-export-excel",
              onSelect: () => {
                const params = new URLSearchParams();
                if (fromDate) params.set("fromDate", fromDate);
                const end = toDate || (fromDate ? toIsoLocalDate(new Date()) : "");
                if (end) params.set("toDate", end);
                const url = "/api/stats/net-position-excel" + (params.size ? "?" + params : "");
                return downloadExcel(
                  url,
                  exportFileName(
                    "net position",
                    "xlsx",
                    fromDate && end ? { from: fromDate, to: end } : end ? { date: end } : {}
                  )
                );
              },
            },
            {
              id: "monthly",
              kind: "excel",
              label: t("netprofitdetails.exportExcelMonthly"),
              testId: "button-export-monthly-excel",
              onSelect: () => {
                const today = toIsoLocalDate(new Date());
                const start =
                  fromDate ||
                  (() => {
                    const d = new Date();
                    d.setFullYear(d.getFullYear() - 1);
                    return toIsoLocalDate(d);
                  })();
                const end = toDate || today;
                return downloadExcel(
                  `/api/reports/net-position-monthly-excel?startDate=${start}&endDate=${end}`,
                  exportFileName("net position monthly", "xlsx", { from: start, to: end })
                );
              },
            },
          ]}
        />
        <Button variant="outline" data-testid="button-refresh" onClick={() => void refetch()}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {t("netprofitdetails.refresh")}
        </Button>
      </PageHeader>
    </div>
  );
}

function PeriodLabel({ fromDate, toDate }: { fromDate: string; toDate: string }) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <span>
      {fromDate && toDate
        ? t("netprofitdetails.changeDuringPeriod", { fromDate, toDate })
        : toDate
          ? t("netprofitdetails.balancesAsOf", { toDate })
          : fromDate
            ? t("netprofitdetails.fromTodayChangeDuring", { fromDate })
            : t("netprofitdetails.currentBalances")}
    </span>
  );
}

export function NetProfitDetailsSection({
  clearDates,
  isFiltered,
  period,
  setPeriod,
}: Pick<ReturnType<typeof useNetProfitDetailsState>, "clearDates" | "isFiltered" | "period" | "setPeriod">) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ReportPeriodFilter
        value={period}
        onChange={setPeriod}
        allTimeLabel={t("netprofitdetails.currentBalances")}
        maxDate={new Date()}
      />
      {isFiltered && (
        <Button variant="ghost" onClick={clearDates} data-testid="button-clear-date">
          {t("netprofitdetails.clearFilters")}
        </Button>
      )}
    </div>
  );
}
