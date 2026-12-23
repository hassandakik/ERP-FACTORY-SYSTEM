import { useState } from "react";
import type { ObservationInput } from "@shared/factoryIntelligence/requests";
import { SectionCard } from "@/components/SectionCard";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { ChoiceField } from "./ChoiceField";
import { NumberField } from "./NumberField";
import { DateField, NoteField } from "./TextFields";

type Props = { day: string; costs: boolean; busy: boolean; onAdd: (count: ObservationInput) => Promise<boolean> };

const FIRST_SUBJECT: ObservationInput["subject"] = "table_balance";
const emptyCount = (observedOn: string): ObservationInput => ({
  subject: FIRST_SUBJECT,
  observedOn,
  quantityKg: null,
  bales: null,
  value: null,
  note: null,
});

/** A physical count entered by an owner. It is compared with the system and never posted to stock or accounts. */
export function CountForm({ day, costs, busy, onAdd }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const empty = emptyCount(day);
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
        <ChoiceField
          label={t("factory.ownerIntelligence.whatWasCounted")}
          value={count.subject}
          options={subjects}
          onChange={(subject) => set({ subject, bales: null })}
          data-testid="select-count-subject"
        />
        <DateField
          label={t("factory.ownerIntelligence.balanceAtTheEndOf")}
          value={count.observedOn}
          onChange={(observedOn) => set({ observedOn })}
        />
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
        <NoteField
          label={t("factory.ownerIntelligence.note")}
          value={count.note ?? ""}
          onChange={(note) => set({ note })}
        />
        <Button type="button" disabled={!complete || busy} onClick={() => void add()} data-testid="button-add-count">
          {t("factory.ownerIntelligence.saveCount")}
        </Button>
      </div>
    </SectionCard>
  );
}
