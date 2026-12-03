// Extracted from ./LocationWhatsappScheduleDialogView.tsx
import { releaseDebtEnglish } from "@/i18n/finalCloseoutTranslations";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type ScheduleFrequency } from "./scheduleStatus";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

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
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label>{releaseDebtEnglish("Frequency")}</Label>
        <Select value={frequency} onValueChange={(value) => setFrequency(value as ScheduleFrequency)}>
          <SelectTrigger aria-label={releaseDebtEnglish("Frequency")} data-testid="select-location-stock-frequency">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="daily">{releaseDebtEnglish("Every day")}</SelectItem>
            <SelectItem value="selected_days">{releaseDebtEnglish("Selected days")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="location-stock-send-time">{releaseDebtEnglish("Send time")}</Label>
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
