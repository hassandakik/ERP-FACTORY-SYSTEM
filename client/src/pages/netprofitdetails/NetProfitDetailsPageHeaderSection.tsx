// Extracted from ./NetProfitDetails.tsx to keep that module under the source-size cap.
import { exportFileName } from "@/lib/exportFile";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { PeriodFilter } from "@/components/ui/period-filter";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { MessageSquare, RefreshCw } from "lucide-react";
import { useNetProfitDetailsState } from "./useNetProfitDetailsState";

import { toIsoLocalDate } from "@/lib/format/dates";
export function NetProfitDetailsPageHeaderSection({
  downloadExcel,
  fromDate,
  refetch,
  sendWhatsApp,
  toDate,
}: Pick<
  ReturnType<typeof useNetProfitDetailsState>,
  "downloadExcel" | "fromDate" | "refetch" | "sendWhatsApp" | "toDate"
>) {
  return (
    <PageHeader
      title="Net Position Details"
      backTarget="/settings"
      backButtonTestId="button-back-settings"
      meta={
        <span>
          {fromDate && toDate
            ? `${fromDate} — ${toDate} (change during period)`
            : toDate
              ? `Balances as of ${toDate}`
              : fromDate
                ? `From ${fromDate} — today (change during period)`
                : "Current balances"}
        </span>
      }
    >
      <ReportExportMenu
        data-testid="button-actions-menu"
        options={[
          {
            id: "full",
            kind: "excel",
            label: "Export Excel (Full)",
            testId: "button-export-excel",
            onSelect: () => {
              const params = new URLSearchParams();
              if (fromDate) params.set("fromDate", fromDate);
              const end = toDate || (fromDate ? toIsoLocalDate(new Date()) : "");
              if (end) params.set("toDate", end);
              const url = "/api/stats/net-position-excel" + (params.size ? "?" + params : "");
              return downloadExcel(url, exportFileName("net position", "xlsx", fromDate && end ? { from: fromDate, to: end } : end ? { date: end } : {}));
            },
          },
          {
            id: "monthly",
            kind: "excel",
            label: "Export Excel (Monthly)",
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
      <Button
        variant="outline"
        data-testid="button-send-whatsapp"
        disabled={sendWhatsApp.isPending}
        onClick={() => sendWhatsApp.mutate()}
      >
        <MessageSquare className="h-4 w-4 text-success-soft-foreground" aria-hidden="true" />
        {sendWhatsApp.isPending ? "Sending…" : "Send to WhatsApp"}
      </Button>
      <Button variant="outline" data-testid="button-refresh" onClick={() => void refetch()}>
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        Refresh
      </Button>
    </PageHeader>
  );
}

export function NetProfitDetailsSection({
  clearDates,
  isFiltered,
  period,
  setPeriod,
}: Pick<ReturnType<typeof useNetProfitDetailsState>, "clearDates" | "isFiltered" | "period" | "setPeriod">) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <PeriodFilter value={period} onChange={setPeriod} allTimeLabel="Current balances" maxDate={new Date()} />
      {isFiltered && (
        <Button variant="ghost" onClick={clearDates} data-testid="button-clear-date">
          Clear filters
        </Button>
      )}
    </div>
  );
}
