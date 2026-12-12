import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { MachineAttendanceReport, MachineScheduleInput } from "@shared/factoryMachineAttendanceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";

type Props = {
  data: MachineAttendanceReport;
  kind?: "worker" | "employee";
  disabled: boolean;
  submit: (action: MachineScheduleInput) => Promise<boolean>;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const toMinute = (value: string) => {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
};

export function MachineShiftEditor({ data, kind, disabled, submit }: Props) {
  const { t, tNode } = useModuleTranslation(factoryCatalog);

  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState(data.from);
  const [to, setTo] = useState(data.to);
  const [locationId, setLocationId] = useState("");
  const [timezone, setTimezone] = useState("Asia/Beirut");
  const [shiftName, setShiftName] = useState("Day");
  const [dayKind, setDayKind] = useState<MachineScheduleInput["dayKind"]>("work");
  const [start, setStart] = useState("08:00");
  const [end, setEnd] = useState("17:00");
  const [grace, setGrace] = useState("10");
  const [breakMinutes, setBreakMinutes] = useState("0");
  const [halfDay, setHalfDay] = useState("0");
  const [weekdays, setWeekdays] = useState([0, 1, 2, 3, 4, 5, 6]);
  const [replace, setReplace] = useState(false);
  const visible = data.people.filter(
    (person) =>
      (!kind || person.kind === kind) &&
      (person.name + " " + (person.code ?? "") + " " + person.personId).toLowerCase().includes(search.toLowerCase())
  );
  const selectClass = "block h-10 w-full rounded-md border bg-background px-3";
  return (
    <section className="space-y-3 rounded-lg border p-3">
      <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Close shift settings" : "Assign shifts / leave / holidays"}
      </Button>
      {open && (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const selected = data.people.filter((person) => people.includes(person.kind + ":" + person.personId));
            void submit({
              action: "schedule",
              companyId: data.companyId,
              people: selected.map(({ kind, personId }) => ({ kind, personId })),
              from,
              to,
              locationId: Number(locationId),
              timezone,
              shiftName,
              dayKind,
              weekdays,
              startMinute: toMinute(start),
              endMinute: toMinute(end),
              graceMinutes: Number(grace),
              breakMinutes: Number(breakMinutes),
              halfDayMinutes: Number(halfDay),
              replaceUnapproved: replace,
            });
          }}
        >
          <p className="text-sm text-muted-foreground">{t("factory.machineShiftEditor.assignUpTo100PeopleFor")}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Label className="space-y-1">
              {t("factory.machineShiftEditor.from")}
              <Input required type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Label>
            <Label className="space-y-1">
              {t("factory.machineShiftEditor.to")}
              <Input required type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Label>
            <Label className="space-y-1">
              {t("factory.machineShiftEditor.factoryLocation")}
              <select
                required
                className={selectClass}
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
              >
                <option value="">{t("factory.machineShiftEditor.selectLocation")}</option>
                {data.locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name}
                  </option>
                ))}
              </select>
            </Label>
            <Label className="space-y-1">
              {t("factory.machineShiftEditor.shiftName")}
              <Input required maxLength={50} value={shiftName} onChange={(e) => setShiftName(e.target.value)} />
            </Label>
            <Label className="space-y-1">
              {t("factory.machineShiftEditor.dayType")}
              <select
                className={selectClass}
                value={dayKind}
                onChange={(e) => {
                  const value = e.target.value;
                  if (value === "work" || value === "leave" || value === "rest" || value === "holiday")
                    setDayKind(value);
                }}
              >
                <option value="work">{t("factory.machineShiftEditor.workingDay")}</option>
                <option value="leave">{t("factory.machineShiftEditor.paidLeave")}</option>
                <option value="rest">{t("factory.machineShiftEditor.restDay")}</option>
                <option value="holiday">{t("factory.machineShiftEditor.holiday")}</option>
              </select>
            </Label>
            <Label className="space-y-1">
              {t("factory.machineShiftEditor.timezone")}
              <Input required maxLength={80} value={timezone} onChange={(e) => setTimezone(e.target.value)} />
            </Label>
            <Label className="space-y-1">
              {t("factory.machineShiftEditor.starts")}
              <Input required type="time" value={start} onChange={(e) => setStart(e.target.value)} />
            </Label>
            <Label className="space-y-1">
              {t("factory.machineShiftEditor.ends")}
              <Input required type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
            </Label>
            <Label className="space-y-1">
              {t("factory.machineShiftEditor.lateGraceMinutes")}
              <Input
                required
                type="number"
                min={0}
                max={180}
                value={grace}
                onChange={(e) => setGrace(e.target.value)}
              />
            </Label>
            <Label className="space-y-1">
              {t("factory.machineShiftEditor.minimumBreakMinutes")}
              <Input
                required
                type="number"
                min={0}
                max={720}
                value={breakMinutes}
                onChange={(e) => setBreakMinutes(e.target.value)}
              />
            </Label>
            <Label className="space-y-1">
              {t("factory.machineShiftEditor.halfDayThresholdMinutes0Disables")}
              <Input
                required
                type="number"
                min={0}
                max={1440}
                value={halfDay}
                onChange={(e) => setHalfDay(e.target.value)}
              />
            </Label>
          </div>
          <div className="flex flex-wrap gap-3">
            {WEEKDAYS.map((label, index) => (
              <label key={label} className="flex items-center gap-1 text-sm">
                <Checkbox
                  checked={weekdays.includes(index)}
                  onCheckedChange={(checked) =>
                    setWeekdays((old) => (checked === true ? [...old, index] : old.filter((day) => day !== index)))
                  }
                />
                {label}
              </label>
            ))}
          </div>
          <Label className="space-y-1">
            {t("factory.machineShiftEditor.searchPersonnel")}
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("factory.machineShiftEditor.nameCodeId")}
            />
          </Label>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              type="button"
              variant="outline"
              onClick={() =>
                setPeople((old) =>
                  [...new Set([...old, ...visible.map((person) => person.kind + ":" + person.personId)])].slice(0, 100)
                )
              }
            >
              {t("factory.machineShiftEditor.selectVisibleMax100")}
            </Button>
            <Button size="sm" type="button" variant="outline" onClick={() => setPeople([])}>
              {t("factory.machineShiftEditor.clear")}
            </Button>
            <span className="text-sm">{tNode("factory.machineShiftEditor.selected", { count: people.length })}</span>
          </div>
          <div className="max-h-48 overflow-y-auto rounded-md border p-2">
            {visible.map((person) => {
              const key = person.kind + ":" + person.personId;
              return (
                <label key={key} className="flex items-center gap-2 py-1 text-sm">
                  <Checkbox
                    checked={people.includes(key)}
                    disabled={!people.includes(key) && people.length >= 100}
                    onCheckedChange={(checked) =>
                      setPeople((old) => (checked === true ? [...old, key] : old.filter((item) => item !== key)))
                    }
                  />
                  {person.name} · {person.code ?? person.personId} · {person.kind}
                </label>
              );
            })}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={replace} onCheckedChange={(value) => setReplace(value === true)} />
            {t("factory.machineShiftEditor.replaceExistingUnapprovedSchedulesOnly")}
          </label>
          <Button type="submit" disabled={disabled || !people.length || !weekdays.length || !locationId || from > to}>
            {t("factory.machineShiftEditor.saveShiftAssignments")}
          </Button>
        </form>
      )}
    </section>
  );
}
