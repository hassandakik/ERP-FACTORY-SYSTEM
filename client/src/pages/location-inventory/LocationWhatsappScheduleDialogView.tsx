// Extracted from ./LocationWhatsappScheduleDialog.tsx to keep that module under the source-size cap.
import { releaseDebtEnglish } from "@/i18n/finalCloseoutTranslations";
import { useMemo } from "react";
import { CalendarClock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { COMMON_TIMEZONES, DAYS, scheduleStatus, type LocationWhatsappScheduleDialogProps } from "./scheduleStatus";
import { LocationWhatsappScheduleDialogSection1 } from "./LocationWhatsappScheduleDialogSection1";
import { LocationWhatsappScheduleDialogSection2 } from "./LocationWhatsappScheduleDialogSection2";
import { LocationWhatsappScheduleDialogSection3 } from "./LocationWhatsappScheduleDialogSection3";
import { LocationWhatsappScheduleDialogSection4 } from "./LocationWhatsappScheduleDialogSection4";
import { LocationWhatsappScheduleDialogSection5 } from "./LocationWhatsappScheduleDialogSection5";
import { useLocationWhatsappScheduleDialogPart1 } from "./useLocationWhatsappScheduleDialogPart1";

export function LocationWhatsappScheduleDialog({
  location,
  companyId,
  canSendWithCost,
}: LocationWhatsappScheduleDialogProps) {
  const step1Result = useLocationWhatsappScheduleDialogPart1(location, companyId);
  const {
    recordChanges,
    open,
    setOpen,
    enabled,
    setEnabled,
    frequency,
    setFrequency,
    daysOfWeek,
    setDaysOfWeek,
    sendTime,
    setSendTime,
    timezone,
    setTimezone,
    includeCost,
    setIncludeCost,
    includeZeroStock,
    setIncludeZeroStock,
    includeNegativeStock,
    setIncludeNegativeStock,
    stockGroupId,
    setStockGroupId,
    categoryId,
    setCategoryId,
    whatsappReady,
    scheduleQuery,
    stockGroupsQuery,
    categoriesQuery,
    saveMutation,
  } = step1Result;

  const daySelectionValid = frequency === "daily" || daysOfWeek.length > 0;
  const saveDisabled =
    saveMutation.isPending ||
    scheduleQuery.isLoading ||
    !sendTime ||
    !timezone.trim() ||
    !daySelectionValid ||
    (enabled && !whatsappReady) ||
    (includeCost && !canSendWithCost);

  const activeGroupName = useMemo(
    () => stockGroupsQuery.data?.find((row) => String(row.id) === stockGroupId)?.name ?? null,
    [stockGroupsQuery.data, stockGroupId]
  );
  const activeCategoryName = useMemo(
    () => categoriesQuery.data?.find((row) => String(row.id) === categoryId)?.name ?? null,
    [categoriesQuery.data, categoryId]
  );

  const toggleDay = (day: number) => {
    setDaysOfWeek((current) =>
      current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort((a, b) => a - b)
    );
  };

  const operationalStatus = scheduleStatus(scheduleQuery.data?.lastStatus ?? null);
  const OperationalIcon = operationalStatus?.Icon;

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="gap-2"
        onClick={() => setOpen(true)}
        data-testid="button-location-stock-schedule"
      >
        <CalendarClock className="h-4 w-4" />
        <span>{releaseDebtEnglish("Schedule")}</span>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-[620px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5" /> Automatic WhatsApp Stock Report
            </DialogTitle>
            <DialogDescription>
              Schedule a fresh live-stock PDF for <strong>{location.name}</strong>
              <span>{releaseDebtEnglish("to its linked WhatsApp group.")}</span>
            </DialogDescription>
          </DialogHeader>

          {scheduleQuery.isLoading ? (
            <div className="py-10 flex items-center justify-center text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              <span>{releaseDebtEnglish("Loading schedule…")}</span>
            </div>
          ) : scheduleQuery.isError ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              <p>
                {scheduleQuery.error instanceof Error
                  ? scheduleQuery.error.message
                  : releaseDebtEnglish("Could not load this schedule.")}
              </p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => scheduleQuery.refetch()}>
                {releaseDebtEnglish("Retry loading")}
              </Button>
            </div>
          ) : (
            <div className="space-y-5 py-2">
              <div className="rounded-md border p-3 space-y-1">
                <p className="text-xs text-muted-foreground">{releaseDebtEnglish("WhatsApp destination")}</p>
                <p className="text-sm font-medium">
                  {location.whatsappGroupName ||
                    (location.whatsappGroupChatId ? "Linked WhatsApp group" : "No group linked")}
                </p>
                {!whatsappReady && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    Link and enable a WhatsApp group from the location WhatsApp settings before turning automatic
                    sending on.
                  </p>
                )}
              </div>

              <LocationWhatsappScheduleDialogSection1
                scheduleQuery={scheduleQuery}
                operationalStatus={operationalStatus}
                OperationalIcon={OperationalIcon}
              />

              {scheduleQuery.data?.lastError && (
                <div className="rounded-md border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive wrap-break-word">
                  <span className="font-medium">{releaseDebtEnglish("Last automatic send error" + ":")}</span>{" "}
                  {scheduleQuery.data.lastError}
                </div>
              )}

              <div className="flex items-center justify-between gap-4 rounded-md border p-3">
                <div>
                  <Label htmlFor="location-stock-auto-send">{releaseDebtEnglish("Automatic sending")}</Label>
                  <p className="text-xs text-muted-foreground">
                    {releaseDebtEnglish("Generate from live inventory when the scheduled time arrives.")}
                  </p>
                </div>
                <Switch
                  id="location-stock-auto-send"
                  checked={enabled}
                  onCheckedChange={setEnabled}
                  disabled={!whatsappReady}
                  data-testid="switch-location-stock-auto-send"
                />
              </div>

              <LocationWhatsappScheduleDialogSection2
                frequency={frequency}
                setFrequency={setFrequency}
                sendTime={sendTime}
                setSendTime={setSendTime}
              />

              {frequency === "selected_days" && (
                <div className="space-y-2">
                  <Label>{releaseDebtEnglish("Days")}</Label>
                  <div className="flex flex-wrap gap-2">
                    {DAYS.map((day) => (
                      <Button
                        key={day.value}
                        type="button"
                        variant={daysOfWeek.includes(day.value) ? "default" : "outline"}
                        size="sm"
                        className="h-8 min-w-12"
                        onClick={() => toggleDay(day.value)}
                        data-testid={`button-location-stock-day-${day.value}`}
                      >
                        {day.label}
                      </Button>
                    ))}
                  </div>
                  {!daysOfWeek.length && <p className="text-xs text-destructive">Select at least one day.</p>}
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="location-stock-timezone">{releaseDebtEnglish("Timezone")}</Label>
                <Input
                  id="location-stock-timezone"
                  value={timezone}
                  onChange={(event) => setTimezone(event.target.value)}
                  list="location-stock-timezones"
                  placeholder={releaseDebtEnglish("Africa/Lubumbashi")}
                  data-testid="input-location-stock-timezone"
                />
                <datalist id="location-stock-timezones">
                  {COMMON_TIMEZONES.map((value) => (
                    <option key={value} value={value} />
                  ))}
                </datalist>
                <p className="text-xs text-muted-foreground">
                  {releaseDebtEnglish("Use an IANA timezone such as Africa/Lubumbashi.")}
                </p>
              </div>

              <LocationWhatsappScheduleDialogSection3
                includeCost={includeCost}
                setIncludeCost={setIncludeCost}
                canSendWithCost={canSendWithCost}
              />

              <LocationWhatsappScheduleDialogSection4
                includeZeroStock={includeZeroStock}
                setIncludeZeroStock={setIncludeZeroStock}
                includeNegativeStock={includeNegativeStock}
                setIncludeNegativeStock={setIncludeNegativeStock}
              />

              <LocationWhatsappScheduleDialogSection5
                stockGroupId={stockGroupId}
                setStockGroupId={setStockGroupId}
                stockGroupsQuery={stockGroupsQuery}
                categoryId={categoryId}
                setCategoryId={setCategoryId}
                categoriesQuery={categoriesQuery}
              />

              <div className={cn("rounded-md border p-3 text-xs text-muted-foreground", enabled && "bg-muted/30")}>
                {enabled ? (
                  <>
                    <span className="font-medium text-foreground">{releaseDebtEnglish("Active schedule:")}</span>{" "}
                    {frequency === "daily"
                      ? "Every day"
                      : DAYS.filter((day) => daysOfWeek.includes(day.value))
                          .map((day) => day.label)
                          .join(", ")}
                    {` at ${sendTime || "--:--"} (${timezone || "timezone required"})`}. Report:{" "}
                    <span className="font-medium text-foreground">{includeCost ? "WITH COST" : "WITHOUT COST"}</span>.
                    {activeGroupName ? ` Group: ${activeGroupName}.` : " All stock groups."}
                    {activeCategoryName ? ` Category: ${activeCategoryName}.` : " All categories."}
                  </>
                ) : (
                  "Automatic sending is currently off. You can save the schedule settings now and enable it later."
                )}
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saveMutation.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => saveMutation.mutate()}
              disabled={saveDisabled || scheduleQuery.isError || !recordChanges.allowed}
              title={recordChanges.reason ?? undefined}
              data-testid="button-save-location-stock-schedule"
            >
              {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Schedule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
