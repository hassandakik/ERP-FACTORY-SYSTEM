import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { DAYS } from "./scheduleStatus";
import { useLocationWhatsappScheduleState } from "./useLocationWhatsappScheduleState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

function renderDayOptions(daysOfWeek: number[], toggleDay: (day: number) => void) {
  return DAYS.map((day) => (
    <Button
      key={day.value}
      type="button"
      variant={daysOfWeek.includes(day.value) ? "default" : "outline"}
      size="sm"
      className="min-w-12"
      onClick={() => toggleDay(day.value)}
      data-testid={`button-location-stock-day-${day.value}`}
    >
      {day.label}
    </Button>
  ));
}

/** The weekdays a report goes out on; at least one is needed. */
export function SendDaysField({
  daysOfWeek,
  frequency,
  toggleDay,
}: Pick<ReturnType<typeof useLocationWhatsappScheduleState>, "daysOfWeek" | "frequency"> & {
  toggleDay: (day: number) => void;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  if (frequency !== "selected_days") return null;
  return (
    <div className="space-y-2">
      <Label>{t("location-inventory.days")}</Label>
      <div className="flex flex-wrap gap-2">{renderDayOptions(daysOfWeek, toggleDay)}</div>
      {!daysOfWeek.length && <p className="text-xs text-destructive">{t("location-inventory.selectAtLeastOne")}</p>}
    </div>
  );
}
