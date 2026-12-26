// Extracted from ./LocationWhatsappScheduleDialogView.tsx
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type ScheduleFrequency } from "./scheduleStatus";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function LocationWhatsappScheduleTiming({
  frequency,
  setFrequency,
  sendTime,
  setSendTime,
}: {
  frequency: ScheduleFrequency;
  setFrequency: Dispatch<SetStateAction<ScheduleFrequency>>;
  sendTime: string;
  setSendTime: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label>{t("location-inventory.frequency")}</Label>
        <Select value={frequency} onValueChange={(value) => setFrequency(value as ScheduleFrequency)}>
          <SelectTrigger aria-label={t("location-inventory.frequency")} data-testid="select-location-stock-frequency">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="daily">{t("location-inventory.everyDay")}</SelectItem>
            <SelectItem value="selected_days">{t("location-inventory.selectedDays")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="location-stock-send-time">{t("location-inventory.sendTime")}</Label>
        <Input
          id="location-stock-send-time"
          type="time"
          value={sendTime}
          onChange={(event) => setSendTime(event.target.value)}
          data-testid="input-location-stock-send-time"
        />
      </div>
    </div>
  );
}
