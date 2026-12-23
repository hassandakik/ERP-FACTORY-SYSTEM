import { useState } from "react";
import { X } from "lucide-react";
import { formatMinute } from "@shared/factoryIntelligence/calendar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { NumberField } from "../NumberField";
import { useCellFormat } from "../useCellFormat";
import { Fields, type SectionProps } from "./fields";

function minuteOf(text: string): number | null {
  const [hours, minutes] = text.split(":").map(Number);
  return Number.isInteger(hours) && Number.isInteger(minutes) ? hours * 60 + minutes : null;
}

function TimeField({ label, minute, onChange }: { label: string; minute: number; onChange: (minute: number) => void }) {
  return (
    <Label className="space-y-1 text-sm">
      <span>{label}</span>
      <Input
        type="time"
        className="h-9"
        value={formatMinute(minute)}
        onChange={(event) => {
          const next = minuteOf(event.target.value);
          if (next !== null) onChange(next);
        }}
      />
    </Label>
  );
}

function Holidays({ days, onChange }: { days: string[]; onChange: (days: string[]) => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { cell } = useCellFormat();
  const [holiday, setHoliday] = useState("");
  return (
    <div className="space-y-2 sm:col-span-2">
      <Label className="text-sm">{t("factory.ownerIntelligence.holidays")}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="date"
          className="h-9 w-44"
          value={holiday}
          aria-label={t("factory.ownerIntelligence.holidayDate")}
          onChange={(event) => setHoliday(event.target.value)}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!holiday || days.includes(holiday)}
          onClick={() => {
            onChange([...days, holiday].sort());
            setHoliday("");
          }}
        >
          {t("factory.ownerIntelligence.addHoliday")}
        </Button>
      </div>
      <ul className="flex flex-wrap gap-2">
        {days.map((day) => (
          <li key={day} className="flex items-center gap-1 rounded-md border ps-2 text-sm">
            {cell(day, "date")}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={t("factory.ownerIntelligence.removeDate", { date: cell(day, "date") })}
              onClick={() => onChange(days.filter((entry) => entry !== day))}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ScheduleSection({ config, onChange }: SectionProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { schedule } = config;
  const names = [
    t("factory.ownerIntelligence.sunday"),
    t("factory.ownerIntelligence.monday"),
    t("factory.ownerIntelligence.tuesday"),
    t("factory.ownerIntelligence.wednesday"),
    t("factory.ownerIntelligence.thursday"),
    t("factory.ownerIntelligence.friday"),
    t("factory.ownerIntelligence.saturday"),
  ];
  const setDay = (day: number, on: boolean) => {
    const workdays = on ? [...schedule.workdays, day].sort() : schedule.workdays.filter((entry) => entry !== day);
    if (workdays.length > 0) onChange("schedule", { workdays });
  };
  return (
    <Fields
      title={t("factory.ownerIntelligence.productionSchedule")}
      hint={t("factory.ownerIntelligence.usedForPaceTimeAdjustedTargetsAnd")}
    >
      <TimeField
        label={t("factory.ownerIntelligence.startsAt")}
        minute={schedule.startMinute}
        onChange={(startMinute) => onChange("schedule", { startMinute })}
      />
      <TimeField
        label={t("factory.ownerIntelligence.endsAt")}
        minute={schedule.endMinute}
        onChange={(endMinute) => onChange("schedule", { endMinute })}
      />
      <NumberField
        whole
        label={t("factory.ownerIntelligence.breaks")}
        unit={t("factory.ownerIntelligence.minutes")}
        max={720}
        value={schedule.breakMinutes}
        onChange={(value) => onChange("schedule", { breakMinutes: value ?? 0 })}
      />
      <NumberField
        whole
        label={t("factory.ownerIntelligence.workingDaysPerMonth")}
        min={1}
        max={31}
        value={schedule.monthlyOperatingDays}
        onChange={(value) => onChange("schedule", { monthlyOperatingDays: value ?? 26 })}
      />
      <fieldset className="space-y-2 sm:col-span-2">
        <legend className="text-sm font-medium">{t("factory.ownerIntelligence.workingDays")}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {names.map((name, day) => (
            <label key={day} className="flex items-center gap-2 text-sm">
              <Checkbox checked={schedule.workdays.includes(day)} onCheckedChange={(on) => setDay(day, on === true)} />
              {name}
            </label>
          ))}
        </div>
      </fieldset>
      <Holidays days={schedule.holidays} onChange={(holidays) => onChange("schedule", { holidays })} />
    </Fields>
  );
}
