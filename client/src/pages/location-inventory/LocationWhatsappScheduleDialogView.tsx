import { useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { SendDaysField } from "./LocationWhatsappSendDays";
// Extracted from ./LocationWhatsappScheduleDialog.tsx to keep that module under the source-size cap.
import { useMemo } from "react";
import { CalendarClock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { COMMON_TIMEZONES, DAYS, scheduleStatus, type LocationWhatsappScheduleDialogProps } from "./scheduleStatus";
import { LocationWhatsappScheduleStatus } from "./LocationWhatsappScheduleStatus";
import { LocationWhatsappScheduleTiming } from "./LocationWhatsappScheduleTiming";
import { LocationWhatsappReportTypeField } from "./LocationWhatsappReportTypeField";
import { LocationWhatsappStockToggles } from "./LocationWhatsappStockToggles";
import { LocationWhatsappStockFilters } from "./LocationWhatsappStockFilters";
import { useLocationWhatsappScheduleState } from "./useLocationWhatsappScheduleState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { FormDialog } from "@/components/form-dialog/FormDialog";

export function LocationWhatsappScheduleDialog({
  location,
  companyId,
  canSendWithCost,
}: LocationWhatsappScheduleDialogProps) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  const scheduleState = useLocationWhatsappScheduleState(location, companyId);
  const {
    recordChanges,
    open,
    setOpen,
    form,
    enabled,
    setEnabled,
    frequency,
    setFrequency,
    daysOfWeek,
    setDaysOfWeek,
    sendTime,
    setSendTime,
    timezone,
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
  } = scheduleState;

  const isSaveDisabled = () => {
    const daySelectionValid = frequency === "daily" || daysOfWeek.length > 0;
    const saveDisabled =
      saveMutation.isPending ||
      scheduleQuery.isLoading ||
      !sendTime ||
      !timezone.trim() ||
      !daySelectionValid ||
      (enabled && !whatsappReady) ||
      (includeCost && !canSendWithCost);
    return saveDisabled;
  };
  const saveDisabled = isSaveDisabled();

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

  const renderScheduleStatus = () =>
    enabled ? (
      <>
        <span className="font-medium text-foreground">{t("location-inventory.activeSchedule")}</span>{" "}
        {frequency === "daily"
          ? t("location-inventory.everyDay")
          : DAYS.filter((day) => daysOfWeek.includes(day.value))
              .map((day) => day.label)
              .join(", ")}
        {tNode("location-inventory.report", {
          value: ` ${t("location-inventory.at", { sendTime: sendTime || "--:--", timezone: timezone || t("location-inventory.timezoneRequired") })}`,
          value2: (
            <span className="font-medium text-foreground">
              {includeCost ? t("location-inventory.withCost") : t("location-inventory.withoutCost")}
            </span>
          ),
          value3: activeGroupName
            ? ` ${t("location-inventory.group2", { activeGroupName })}`
            : ` ${t("location-inventory.allStockGroups")}`,
          value4: activeCategoryName
            ? ` ${t("location-inventory.category2", { activeCategoryName })}`
            : ` ${t("location-inventory.allCategories2")}`,
        })}
      </>
    ) : (
      t("location-inventory.automaticSendingIsCurrently")
    );
  const renderReleaseDebtEnglish = () => (
    <div className="rounded-md border p-3 space-y-1">
      <p className="text-xs text-muted-foreground">{t("location-inventory.whatsappDestination")}</p>
      <p className="text-sm font-medium">
        {location.whatsappGroupName ||
          (location.whatsappGroupChatId
            ? t("location-inventory.linkedWhatsappGroup")
            : t("location-inventory.noGroupLinked"))}
      </p>
      {!whatsappReady && (
        <p className="text-xs text-warning-soft-foreground">{t("location-inventory.linkAndEnableA")}</p>
      )}
    </div>
  );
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
        <span>{t("location-inventory.schedule")}</span>
      </Button>

      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title={
          <span className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5" /> {t("location-inventory.automaticWhatsappStockReport")}
          </span>
        }
        description={tNode("location-inventory.scheduleLivePdf", { name: <strong>{location.name}</strong> })}
        contentClassName="w-[calc(100vw-1.5rem)] sm:max-w-[620px] max-h-[90vh] overflow-y-auto"
        form={form}
        resetValues={() => form.getValues()}
        onSubmit={() => saveMutation.mutateAsync()}
        submit={{
          label: <span title={recordChanges.reason ?? undefined}>{t("location-inventory.saveSchedule")}</span>,
          disabled: saveDisabled || scheduleQuery.isError || !recordChanges.allowed,
          testId: "button-save-location-stock-schedule",
        }}
        cancel={{ label: t("location-inventory.cancel") }}
        pending={saveMutation.isPending}
        otherErrors="caller"
      >
        {scheduleQuery.isLoading ? (
          <div className="py-10 flex items-center justify-center text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin me-2" />
            <span>{t("location-inventory.loadingSchedule")}</span>
          </div>
        ) : scheduleQuery.isError ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
            <p>
              {scheduleQuery.error instanceof Error
                ? scheduleQuery.error.message
                : t("location-inventory.couldNotLoadThis")}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={voidAsync(() => scheduleQuery.refetch())}
            >
              {t("location-inventory.retryLoading")}
            </Button>
          </div>
        ) : (
          <div className="space-y-5 py-2">
            {renderReleaseDebtEnglish()}
            <LocationWhatsappScheduleStatus
              scheduleQuery={scheduleQuery}
              operationalStatus={operationalStatus}
              OperationalIcon={OperationalIcon}
            />

            <LastSendError scheduleQuery={scheduleQuery} />

            <div className="flex items-center justify-between gap-4 rounded-md border p-3">
              <div>
                <Label htmlFor="location-stock-auto-send">{t("location-inventory.automaticSending")}</Label>
                <p className="text-xs text-muted-foreground">{t("location-inventory.generateFromLiveInventory")}</p>
              </div>
              <Switch
                id="location-stock-auto-send"
                checked={enabled}
                onCheckedChange={setEnabled}
                disabled={!whatsappReady}
                data-testid="switch-location-stock-auto-send"
              />
            </div>

            <LocationWhatsappScheduleTiming
              frequency={frequency}
              setFrequency={setFrequency}
              sendTime={sendTime}
              setSendTime={setSendTime}
            />

            <SendDaysField daysOfWeek={daysOfWeek} frequency={frequency} toggleDay={toggleDay} />

            <TimezoneField form={form} />

            <LocationWhatsappReportTypeField
              includeCost={includeCost}
              setIncludeCost={setIncludeCost}
              canSendWithCost={canSendWithCost}
            />

            <LocationWhatsappStockToggles
              includeZeroStock={includeZeroStock}
              setIncludeZeroStock={setIncludeZeroStock}
              includeNegativeStock={includeNegativeStock}
              setIncludeNegativeStock={setIncludeNegativeStock}
            />

            <LocationWhatsappStockFilters
              stockGroupId={stockGroupId}
              setStockGroupId={setStockGroupId}
              stockGroupsQuery={stockGroupsQuery}
              categoryId={categoryId}
              setCategoryId={setCategoryId}
              categoriesQuery={categoriesQuery}
            />

            <div className={cn("rounded-md border p-3 text-xs text-muted-foreground", enabled && "bg-muted/30")}>
              {renderScheduleStatus()}
            </div>
          </div>
        )}
      </FormDialog>
    </>
  );
}

function TimezoneField({ form }: Pick<ReturnType<typeof useLocationWhatsappScheduleState>, "form">) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const [timezone, setTimezone] = useFormDialogValue(form, "timezone");
  return (
    <div className="space-y-2">
      <Label htmlFor="location-stock-timezone">{t("location-inventory.timezone")}</Label>
      <Input
        id="location-stock-timezone"
        value={timezone}
        onChange={(event) => setTimezone(event.target.value)}
        list="location-stock-timezones"
        placeholder={"Africa/Lubumbashi"}
        data-testid="input-location-stock-timezone"
      />
      <datalist id="location-stock-timezones">
        {COMMON_TIMEZONES.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      <p className="text-xs text-muted-foreground">{t("location-inventory.useAnIanaTimezone")}</p>
    </div>
  );
}

function LastSendError({ scheduleQuery }: Pick<ReturnType<typeof useLocationWhatsappScheduleState>, "scheduleQuery">) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  if (!scheduleQuery.data?.lastError) return null;
  return (
    <div className="rounded-md border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive wrap-break-word">
      <span className="font-medium">{t("location-inventory.lastAutomaticSendError")}</span>{" "}
      {scheduleQuery.data.lastError}
    </div>
  );
}
