import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { MachineAttendanceReport, MachineScheduleInput } from "@shared/factoryMachineAttendanceContract";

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
  const visible = data.people.filter((person) => (!kind || person.kind === kind) &&
    (person.name + " " + (person.code ?? "") + " " + person.personId).toLowerCase().includes(search.toLowerCase()));
  const selectClass = "block h-10 w-full rounded-md border bg-background px-3";
  return (
    <section className="space-y-3 rounded-lg border p-3">
      <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close shift settings" : "Assign shifts / leave / holidays"}</Button>
      {open && (
        <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          const selected = data.people.filter((person) => people.includes(person.kind + ":" + person.personId));
          void submit({
            action: "schedule", companyId: data.companyId,
            people: selected.map(({ kind, personId }) => ({ kind, personId })),
            from, to, locationId: Number(locationId), timezone, shiftName, dayKind, weekdays,
            startMinute: toMinute(start), endMinute: toMinute(end), graceMinutes: Number(grace),
            breakMinutes: Number(breakMinutes), halfDayMinutes: Number(halfDay), replaceUnapproved: replace,
          });
        }}>
          <p className="text-sm text-muted-foreground">
            Assign up to 100 people for a maximum of 31 days at a time. End time before start means overnight.
            Schedule rest days and holidays explicitly. Leave is treated as paid Leave by existing attendance rules.
            No preset shown here is saved until you submit it.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Label className="space-y-1">From<Input required type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Label>
            <Label className="space-y-1">To<Input required type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Label>
            <Label className="space-y-1">Factory location
              <select required className={selectClass} value={locationId} onChange={(e) => setLocationId(e.target.value)}>
                <option value="">Select location</option>
                {data.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
              </select>
            </Label>
            <Label className="space-y-1">Shift name<Input required maxLength={50} value={shiftName} onChange={(e) => setShiftName(e.target.value)} /></Label>
            <Label className="space-y-1">Day type
              <select className={selectClass} value={dayKind} onChange={(e) => {
                const value = e.target.value;
                if (value === "work" || value === "leave" || value === "rest" || value === "holiday") setDayKind(value);
              }}>
                <option value="work">Working day</option><option value="leave">Paid leave</option>
                <option value="rest">Rest day</option><option value="holiday">Holiday</option>
              </select>
            </Label>
            <Label className="space-y-1">Timezone<Input required maxLength={80} value={timezone} onChange={(e) => setTimezone(e.target.value)} /></Label>
            <Label className="space-y-1">Starts<Input required type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Label>
            <Label className="space-y-1">Ends<Input required type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></Label>
            <Label className="space-y-1">Late grace (minutes)<Input required type="number" min={0} max={180} value={grace} onChange={(e) => setGrace(e.target.value)} /></Label>
            <Label className="space-y-1">Minimum break (minutes)<Input required type="number" min={0} max={720} value={breakMinutes} onChange={(e) => setBreakMinutes(e.target.value)} /></Label>
            <Label className="space-y-1">Half-day threshold (minutes; 0 disables)<Input required type="number" min={0} max={1440} value={halfDay} onChange={(e) => setHalfDay(e.target.value)} /></Label>
          </div>
          <div className="flex flex-wrap gap-3">
            {WEEKDAYS.map((label, index) => <label key={label} className="flex items-center gap-1 text-sm">
              <Checkbox checked={weekdays.includes(index)} onCheckedChange={(checked) => setWeekdays((old) =>
                checked === true ? [...old, index] : old.filter((day) => day !== index))} />{label}
            </label>)}
          </div>
          <Label className="space-y-1">Search personnel<Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name / code / ID" /></Label>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" type="button" variant="outline" onClick={() => setPeople((old) =>
              [...new Set([...old, ...visible.map((person) => person.kind + ":" + person.personId)])].slice(0, 100)
            )}>Select visible (max 100)</Button>
            <Button size="sm" type="button" variant="outline" onClick={() => setPeople([])}>Clear</Button>
            <span className="text-sm">{people.length} selected</span>
          </div>
          <div className="max-h-48 overflow-y-auto rounded-md border p-2">
            {visible.map((person) => {
              const key = person.kind + ":" + person.personId;
              return <label key={key} className="flex items-center gap-2 py-1 text-sm">
                <Checkbox checked={people.includes(key)} disabled={!people.includes(key) && people.length >= 100}
                  onCheckedChange={(checked) => setPeople((old) => checked === true ? [...old, key] : old.filter((item) => item !== key))} />
                {person.name} · {person.code ?? person.personId} · {person.kind}
              </label>;
            })}
          </div>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={replace} onCheckedChange={(value) => setReplace(value === true)} />Replace existing unapproved schedules only</label>
          <Button type="submit" disabled={disabled || !people.length || !weekdays.length || !locationId || from > to}>Save shift assignments</Button>
        </form>
      )}
    </section>
  );
}
