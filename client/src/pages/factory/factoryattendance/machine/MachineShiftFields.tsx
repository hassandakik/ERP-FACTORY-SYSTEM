import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { MachineAttendanceReport } from "@shared/factoryMachineAttendanceContract";
import type { FactoryMessageKey } from "@/i18n/catalog/factory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import type { ShiftDraft } from "./machineShiftDraft";

const SELECT_CLASS = "block h-10 w-full rounded-md border bg-background px-3";
/** Sunday first: the index is the weekday number the server expects. */
const WEEKDAYS = [
  "factory.machineAttendance.sun",
  "factory.machineAttendance.mon",
  "factory.machineAttendance.tue",
  "factory.machineAttendance.wed",
  "factory.machineAttendance.thu",
  "factory.machineAttendance.fri",
  "factory.machineAttendance.sat",
] as const satisfies readonly FactoryMessageKey[];
const DAY_KINDS = [
  ["work", "factory.machineShiftEditor.workingDay"],
  ["leave", "factory.machineShiftEditor.paidLeave"],
  ["rest", "factory.machineShiftEditor.restDay"],
  ["holiday", "factory.machineShiftEditor.holiday"],
] as const;
const MINUTE_FIELDS = [
  ["grace", "factory.machineShiftEditor.lateGraceMinutes", 180],
  ["breakMinutes", "factory.machineShiftEditor.minimumBreakMinutes", 720],
  ["halfDay", "factory.machineShiftEditor.halfDayThresholdMinutes0Disables", 1440],
] as const;

type Props = {
  draft: ShiftDraft;
  onChange: (patch: Partial<ShiftDraft>) => void;
  locations: MachineAttendanceReport["locations"];
};

export function MachineShiftFields({ draft, onChange, locations }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Label className="space-y-1">
        {t("factory.machineShiftEditor.from")}
        <Input required type="date" value={draft.from} onChange={(e) => onChange({ from: e.target.value })} />
      </Label>
      <Label className="space-y-1">
        {t("factory.machineShiftEditor.to")}
        <Input required type="date" value={draft.to} onChange={(e) => onChange({ to: e.target.value })} />
      </Label>
      <Label className="space-y-1">
        {t("factory.machineShiftEditor.factoryLocation")}
        <select
          required
          className={SELECT_CLASS}
          value={draft.locationId}
          onChange={(e) => onChange({ locationId: e.target.value })}
        >
          <option value="">{t("factory.machineShiftEditor.selectLocation")}</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.name}
            </option>
          ))}
        </select>
      </Label>
      <Label className="space-y-1">
        {t("factory.machineShiftEditor.shiftName")}
        <Input
          required
          maxLength={50}
          value={draft.shiftName}
          onChange={(e) => onChange({ shiftName: e.target.value })}
        />
      </Label>
      <Label className="space-y-1">
        {t("factory.machineShiftEditor.dayType")}
        <select
          className={SELECT_CLASS}
          value={draft.dayKind}
          onChange={(e) => {
            const dayKind = DAY_KINDS.find(([value]) => value === e.target.value)?.[0];
            if (dayKind) onChange({ dayKind });
          }}
        >
          {DAY_KINDS.map(([value, label]) => (
            <option key={value} value={value}>
              {t(label)}
            </option>
          ))}
        </select>
      </Label>
      <Label className="space-y-1">
        {t("factory.machineShiftEditor.timezone")}
        <Input
          required
          maxLength={80}
          value={draft.timezone}
          onChange={(e) => onChange({ timezone: e.target.value })}
        />
      </Label>
      <Label className="space-y-1">
        {t("factory.machineShiftEditor.starts")}
        <Input required type="time" value={draft.start} onChange={(e) => onChange({ start: e.target.value })} />
      </Label>
      <Label className="space-y-1">
        {t("factory.machineShiftEditor.ends")}
        <Input required type="time" value={draft.end} onChange={(e) => onChange({ end: e.target.value })} />
      </Label>
      {MINUTE_FIELDS.map(([field, label, max]) => (
        <Label key={field} className="space-y-1">
          {t(label)}
          <Input
            required
            type="number"
            min={0}
            max={max}
            value={draft[field]}
            onChange={(e) => onChange({ [field]: e.target.value })}
          />
        </Label>
      ))}
    </div>
  );
}

export function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (weekdays: number[]) => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <div className="flex flex-wrap gap-3">
      {WEEKDAYS.map((label, index) => (
        <label key={label} className="flex items-center gap-1 text-sm">
          <Checkbox
            checked={value.includes(index)}
            onCheckedChange={(checked) =>
              onChange(checked === true ? [...value, index] : value.filter((day) => day !== index))
            }
          />
          {t(label)}
        </label>
      ))}
    </div>
  );
}
