// Extracted from ./NetProfitDetails.tsx to keep that module under the source-size cap.
import { exportFileName } from "@/lib/exportFile";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Label } from "@/components/ui/label";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { Calendar, MessageSquare, RefreshCw, X } from "lucide-react";
import { useNetProfitDetailsState } from "./useNetProfitDetailsState";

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
                : "Current balances — all time"}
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
              const url = toDate ? `/api/stats/net-position-excel?toDate=${toDate}` : "/api/stats/net-position-excel";
              return downloadExcel(url, exportFileName("net position", "xlsx", toDate ? { date: toDate } : {}));
            },
          },
          {
            id: "monthly",
            kind: "excel",
            label: "Export Excel (Monthly)",
            testId: "button-export-monthly-excel",
            onSelect: () => {
              const today = new Date().toLocaleDateString("en-CA");
              const start =
                fromDate ||
                (() => {
                  const d = new Date();
                  d.setFullYear(d.getFullYear() - 1);
                  return d.toLocaleDateString("en-CA");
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
        <MessageSquare className="h-4 w-4 text-green-600" aria-hidden="true" />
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
  fromDate,
  isFiltered,
  parseLocalDate,
  selectFrom,
  selectTo,
  toDate,
}: Pick<
  ReturnType<typeof useNetProfitDetailsState>,
  "clearDates" | "fromDate" | "isFiltered" | "parseLocalDate" | "selectFrom" | "selectTo" | "toDate"
>) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
      <Label className="text-sm text-muted-foreground">From:</Label>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" className="w-40 justify-between font-normal" data-testid="input-from-date">
            {fromDate ? parseLocalDate(fromDate)!.toLocaleDateString("en-US") : "Select date"}
            <Calendar className="h-4 w-4 opacity-70" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <CalendarPicker
            mode="single"
            selected={parseLocalDate(fromDate)}
            onSelect={selectFrom}
            disabled={(date) => date > new Date()}
            initialFocus
          />
        </PopoverContent>
      </Popover>
      <Label className="text-sm text-muted-foreground">To:</Label>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" className="w-40 justify-between font-normal" data-testid="input-to-date">
            {toDate ? parseLocalDate(toDate)!.toLocaleDateString("en-US") : "Select date"}
            <Calendar className="h-4 w-4 opacity-70" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <CalendarPicker
            mode="single"
            selected={parseLocalDate(toDate)}
            onSelect={selectTo}
            disabled={(date) => date > new Date()}
            initialFocus
          />
        </PopoverContent>
      </Popover>
      {isFiltered && (
        <Button
          variant="ghost"
          size="icon"
          onClick={clearDates}
          data-testid="button-clear-date"
          title="Clear date filter"
        >
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
