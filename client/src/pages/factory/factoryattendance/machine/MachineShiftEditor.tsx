import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { MachineAttendanceReport, MachineScheduleInput } from "@shared/factoryMachineAttendanceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { initialShiftDraft, scheduleKey, toScheduleInput, type ShiftDraft } from "./machineShiftDraft";
import { MachinePersonPicker } from "./MachinePersonPicker";
import { MachineShiftFields, WeekdayPicker } from "./MachineShiftFields";

type Props = {
  data: MachineAttendanceReport;
  kind?: "worker" | "employee";
  disabled: boolean;
  submit: (action: MachineScheduleInput) => Promise<boolean>;
};

export function MachineShiftEditor({ data, kind, disabled, submit }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState<string[]>([]);
  const [draft, setDraft] = useState<ShiftDraft>(() => initialShiftDraft(data.from, data.to));
  const change = (patch: Partial<ShiftDraft>) => setDraft((old) => ({ ...old, ...patch }));
  const incomplete = !people.length || !draft.weekdays.length || !draft.locationId || draft.from > draft.to;
  return (
    <section className="space-y-3 rounded-lg border p-3">
      <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? t("factory.machineAttendance.closeShiftSettings") : t("factory.machineAttendance.assignShifts")}
      </Button>
      {open && (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const selected = data.people.filter((person) => people.includes(scheduleKey(person)));
            void submit(toScheduleInput(data.companyId, selected, draft));
          }}
        >
          <p className="text-sm text-muted-foreground">{t("factory.machineShiftEditor.assignUpTo100PeopleFor")}</p>
          <MachineShiftFields draft={draft} onChange={change} locations={data.locations} />
          <WeekdayPicker value={draft.weekdays} onChange={(weekdays) => change({ weekdays })} />
          <MachinePersonPicker
            people={data.people.filter((person) => !kind || person.kind === kind)}
            selected={people}
            onChange={setPeople}
          />
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={draft.replaceUnapproved}
              onCheckedChange={(value) => change({ replaceUnapproved: value === true })}
            />
            {t("factory.machineShiftEditor.replaceExistingUnapprovedSchedulesOnly")}
          </label>
          <Button type="submit" disabled={disabled || incomplete}>
            {t("factory.machineShiftEditor.saveShiftAssignments")}
          </Button>
        </form>
      )}
    </section>
  );
}
