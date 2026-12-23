import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  type PriceChange,
  SIMULATOR_SCOPES,
  type SimulatorBaseline,
  type SimulatorInputs,
  type SimulatorScope,
  type SimulatorTotals,
  targetMargin,
} from "@shared/factoryIntelligence/breakEven";
import { SectionCard } from "@/components/SectionCard";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { NumberField } from "./NumberField";
import { OptionPicker, type PickerOption } from "./OptionPicker";
import { useCellFormat } from "./useCellFormat";

const NEW_CHANGE: PriceChange = { scope: "all", key: "", percent: 0, amount: 0, quantityPercent: 0 };

function keyOptions(baseline: SimulatorBaseline, scope: SimulatorScope): PickerOption[] {
  if (scope === "all") return [];
  const found = new Map(
    baseline.rows.map((row) => [row[scope], scope === "item" ? `${row.label} (${row.item})` : row[scope]])
  );
  return [...found].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
}

function ChangeRow({
  change,
  baseline,
  onChange,
  onRemove,
}: {
  change: PriceChange;
  baseline: SimulatorBaseline;
  onChange: (next: PriceChange) => void;
  onRemove: () => void;
}) {
  const { t } = useModuleTranslation(factoryCatalog);
  const scopes: Record<SimulatorScope, string> = {
    all: t("factory.ownerIntelligence.everything"),
    item: t("factory.ownerIntelligence.item"),
    category: t("factory.ownerIntelligence.category"),
    grade: t("factory.ownerIntelligence.grade"),
    destination: t("factory.ownerIntelligence.destination"),
  };
  return (
    <div className="grid items-end gap-2 rounded-md border p-3 sm:grid-cols-2 lg:grid-cols-[10rem_minmax(12rem,1fr)_7rem_8rem_8rem_auto]">
      <div className="space-y-1">
        <Label className="text-sm">{t("factory.ownerIntelligence.appliesTo")}</Label>
        <Select
          value={change.scope}
          onValueChange={(scope) => onChange({ ...change, scope: scope as SimulatorScope, key: "" })}
        >
          <SelectTrigger className="h-9" aria-label={t("factory.ownerIntelligence.appliesTo")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SIMULATOR_SCOPES.map((scope) => (
              <SelectItem key={scope} value={scope}>
                {scopes[scope]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <OptionPicker
        label={scopes[change.scope]}
        placeholder={
          change.scope === "all" ? t("factory.ownerIntelligence.allItems") : t("factory.ownerIntelligence.choose")
        }
        disabled={change.scope === "all"}
        options={keyOptions(baseline, change.scope)}
        selected={change.key ? [change.key] : []}
        onChange={([key]) => onChange({ ...change, key: key ?? "" })}
        className="h-9"
      />
      <NumberField
        label={t("factory.ownerIntelligence.pricePercent")}
        min={-100}
        max={1000}
        value={change.percent}
        onChange={(percent) => onChange({ ...change, percent: percent ?? 0 })}
        data-testid="input-price-percent"
      />
      <NumberField
        label={t("factory.ownerIntelligence.pricePerBale")}
        unit="USD"
        min={-1_000_000}
        max={1_000_000}
        value={change.amount}
        onChange={(amount) => onChange({ ...change, amount: amount ?? 0 })}
      />
      <NumberField
        label={t("factory.ownerIntelligence.quantityPercent")}
        min={-100}
        max={1000}
        value={change.quantityPercent}
        onChange={(quantityPercent) => onChange({ ...change, quantityPercent: quantityPercent ?? 0 })}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t("factory.ownerIntelligence.removeThisChange")}
        onClick={onRemove}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

function TargetMargin({ totals }: { totals: SimulatorTotals }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { cell } = useCellFormat();
  const [wanted, setWanted] = useState<number | null>(20);
  const result = wanted === null ? null : targetMargin(totals, wanted);
  return (
    <div className="flex flex-wrap items-end gap-4 border-t pt-4">
      <NumberField
        label={t("factory.ownerIntelligence.targetMarginPercent")}
        min={0}
        max={99.99}
        value={wanted}
        onChange={setWanted}
        className="w-40"
        data-testid="input-target-margin"
      />
      <p className="pb-2 text-sm" role="status" data-testid="text-target-margin">
        {result
          ? t("factory.ownerIntelligence.needsASellingValueOfValueA", {
              value: cell(result.value.toNumber(), "money"),
              percent: result.changePercent === null ? "—" : cell(result.changePercent.toNumber(), "percent"),
            })
          : t("factory.ownerIntelligence.thisNeedsAKnownProductionCostAnd")}
      </p>
    </div>
  );
}

type Props = {
  baseline: SimulatorBaseline;
  inputs: SimulatorInputs;
  totals: SimulatorTotals;
  onChange: (inputs: SimulatorInputs) => void;
};

export function SimulatorControls({ baseline, inputs, totals, onChange }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const set = (change: Partial<SimulatorInputs>) => onChange({ ...inputs, ...change });
  const setRow = (index: number, next: PriceChange | null) =>
    set({ changes: inputs.changes.flatMap((change, at) => (at !== index ? [change] : next ? [next] : [])) });
  return (
    <SectionCard
      title={t("factory.ownerIntelligence.whatIf")}
      description={t("factory.ownerIntelligence.changesApplyFromTopToBottomNothing")}
      data-testid="simulator-controls"
      actions={
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => set({ changes: [...inputs.changes, NEW_CHANGE] })}
          data-testid="button-add-change"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("factory.ownerIntelligence.addAPriceChange")}
        </Button>
      }
      contentClassName="space-y-4"
    >
      {inputs.changes.map((change, index) => (
        <ChangeRow
          key={index}
          change={change}
          baseline={baseline}
          onChange={(next) => setRow(index, next)}
          onRemove={() => setRow(index, null)}
        />
      ))}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <NumberField
          label={t("factory.ownerIntelligence.rawMaterialCostPercent")}
          min={-100}
          max={1000}
          value={inputs.materialPercent}
          onChange={(value) => set({ materialPercent: value ?? 0 })}
        />
        <NumberField
          label={t("factory.ownerIntelligence.laborCostPercent")}
          min={-100}
          max={1000}
          value={inputs.laborPercent}
          onChange={(value) => set({ laborPercent: value ?? 0 })}
        />
        <NumberField
          label={t("factory.ownerIntelligence.otherExpensesPercent")}
          min={-100}
          max={1000}
          value={inputs.expensePercent}
          onChange={(value) => set({ expensePercent: value ?? 0 })}
        />
        <NumberField
          label={t("factory.ownerIntelligence.exchangeRatePercent")}
          min={-100}
          max={1000}
          value={inputs.fxPercent}
          onChange={(value) => set({ fxPercent: value ?? 0 })}
          hint={t("factory.ownerIntelligence.theCustomersCurrencyAgainstUsdSavedRates")}
        />
      </div>
      <TargetMargin totals={totals} />
    </SectionCard>
  );
}
