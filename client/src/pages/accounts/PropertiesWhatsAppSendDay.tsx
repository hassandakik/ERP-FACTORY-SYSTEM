// Which day an automatic WhatsApp statement goes out.
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type PropertiesWaSettings } from "./usePropertiesWhatsAppStatementState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export type SetSettingsField = <K extends keyof PropertiesWaSettings>(key: K, value: PropertiesWaSettings[K]) => void;

export function WeekdayField({ draft, setField }: { draft: PropertiesWaSettings; setField: SetSettingsField }) {
  const { t } = useModuleTranslation(accountsCatalog);
  if (draft.frequency !== "weekly") return null;
  return (
    <div className="space-y-1.5">
      <Label htmlFor="properties-wa-day-of-week">{t("accounts.dayWeek")}</Label>
      <Select value={String(draft.dayOfWeek)} onValueChange={(value) => setField("dayOfWeek", Number(value))}>
        <SelectTrigger id="properties-wa-day-of-week">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {days.map((day, index) => (
            <SelectItem key={day} value={String(index)}>
              {day}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function MonthDayField({ draft, setField }: { draft: PropertiesWaSettings; setField: SetSettingsField }) {
  const { t } = useModuleTranslation(accountsCatalog);
  if (draft.frequency !== "monthly") return null;
  return (
    <div className="space-y-1.5">
      <Label htmlFor="properties-wa-day-of-month">{t("accounts.dayMonth")}</Label>
      <Select value={String(draft.dayOfMonth)} onValueChange={(value) => setField("dayOfMonth", Number(value))}>
        <SelectTrigger id="properties-wa-day-of-month">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
            <SelectItem key={day} value={String(day)}>
              {day}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
