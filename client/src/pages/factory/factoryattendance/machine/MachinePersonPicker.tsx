import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { personKindLabel } from "./machineAttendanceLabels";
import { MAX_PEOPLE, scheduleKey, type SchedulePerson } from "./machineShiftDraft";

type Props = {
  people: readonly SchedulePerson[];
  /** Keys from `scheduleKey`. */
  selected: string[];
  onChange: (selected: string[]) => void;
};

export function MachinePersonPicker({ people, selected, onChange }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const [search, setSearch] = useState("");
  const visible = people.filter((person) =>
    (person.name + " " + (person.code ?? "") + " " + person.personId).toLowerCase().includes(search.toLowerCase())
  );
  return (
    <>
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
          onClick={() => onChange([...new Set([...selected, ...visible.map(scheduleKey)])].slice(0, MAX_PEOPLE))}
        >
          {t("factory.machineShiftEditor.selectVisibleMax100")}
        </Button>
        <Button size="sm" type="button" variant="outline" onClick={() => onChange([])}>
          {t("factory.machineShiftEditor.clear")}
        </Button>
        <span className="text-sm">{t("factory.machineShiftEditor.selected", { count: selected.length })}</span>
      </div>
      <div className="max-h-48 overflow-y-auto rounded-md border p-2">
        {visible.map((person) => {
          const key = scheduleKey(person);
          const checked = selected.includes(key);
          return (
            <label key={key} className="flex items-center gap-2 py-1 text-sm">
              <Checkbox
                checked={checked}
                disabled={!checked && selected.length >= MAX_PEOPLE}
                onCheckedChange={(value) =>
                  onChange(value === true ? [...selected, key] : selected.filter((item) => item !== key))
                }
              />
              {person.name} · {person.code ?? person.personId} · {personKindLabel(person.kind, t)}
            </label>
          );
        })}
      </div>
    </>
  );
}
