import { useState } from "react";
import { OBSERVATION_SUBJECTS, type ObservationInput } from "@shared/factoryIntelligence/requests";
import { SectionCard } from "@/components/SectionCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { NumberField } from "./NumberField";

type Props = { day: string; costs: boolean; busy: boolean; onAdd: (count: ObservationInput) => Promise<boolean> };

/** A physical count entered by an owner. It is compared with the system and never posted to stock or accounts. */
export function CountForm({ day, costs, busy, onAdd }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const empty: ObservationInput = {
    subject: "table_balance",
    observedOn: day,
    quantityKg: null,
    bales: null,
    value: null,
    note: null,
  };
  const [count, setCount] = useState(empty);
  const set = (change: Partial<ObservationInput>) => setCount({ ...count, ...change });
  const subjects: Record<ObservationInput["subject"], string> = {
    raw_material: t("factory.ownerIntelligence.rawMaterial"),
    table_balance: t("factory.ownerIntelligence.balanceOnTable"),
    finished_stock: t("factory.ownerIntelligence.finishedStock"),
  };
  const complete =
    count.observedOn !== "" && (count.quantityKg !== null || count.bales !== null || count.value !== null);
  const add = async () => {
    if (await onAdd({ ...count, note: count.note?.trim() || null }))
      setCount({ ...empty, subject: count.subject, observedOn: count.observedOn });
  };
  return (
    <SectionCard
      title={t("factory.ownerIntelligence.enterAPhysicalCount")}
      description={t("factory.ownerIntelligence.optionalACountIsTheIndependentProof")}
      className="print:hidden"
      data-testid="count-form"
    >
      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <Label className="text-sm">{t("factory.ownerIntelligence.whatWasCounted")}</Label>
          <Select
            value={count.subject}
            onValueChange={(subject) => set({ subject: subject as ObservationInput["subject"], bales: null })}
          >
            <SelectTrigger
              className="h-9"
              aria-label={t("factory.ownerIntelligence.whatWasCounted")}
              data-testid="select-count-subject"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OBSERVATION_SUBJECTS.map((subject) => (
                <SelectItem key={subject} value={subject}>
                  {subjects[subject]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Label className="space-y-1 text-sm">
          <span>{t("factory.ownerIntelligence.balanceAtTheEndOf")}</span>
          <Input
            type="date"
            className="h-9"
            value={count.observedOn}
            onChange={(event) => set({ observedOn: event.target.value })}
          />
        </Label>
        <NumberField
          label={t("factory.ownerIntelligence.countedWeight")}
          unit="KG"
          value={count.quantityKg}
          onChange={(quantityKg) => set({ quantityKg })}
          data-testid="input-count-kg"
        />
        {count.subject === "finished_stock" && (
          <NumberField
            whole
            label={t("factory.ownerIntelligence.countedBales")}
            value={count.bales}
            onChange={(bales) => set({ bales })}
          />
        )}
        {costs && (
          <NumberField
            label={t("factory.ownerIntelligence.countedValue")}
            unit="USD"
            value={count.value}
            onChange={(value) => set({ value })}
          />
        )}
        <Label className="space-y-1 text-sm">
          <span>{t("factory.ownerIntelligence.note")}</span>
          <Input
            className="h-9"
            maxLength={500}
            value={count.note ?? ""}
            onChange={(event) => set({ note: event.target.value })}
          />
        </Label>
        <Button type="button" disabled={!complete || busy} onClick={() => void add()} data-testid="button-add-count">
          {t("factory.ownerIntelligence.saveCount")}
        </Button>
      </div>
    </SectionCard>
  );
}
