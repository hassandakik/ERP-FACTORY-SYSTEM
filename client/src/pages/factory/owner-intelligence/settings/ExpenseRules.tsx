import { Trash2 } from "lucide-react";
import type { ExpenseKind, ExpenseRule } from "@shared/factoryIntelligence/config";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { NumberField } from "../NumberField";
import { OptionPicker } from "../OptionPicker";
import { ChoiceField } from "../ChoiceField";
import { type SectionProps } from "./fields";

function useRuleLabels() {
  const { t } = useModuleTranslation(factoryCatalog);
  const kinds: Record<ExpenseKind, string> = {
    electricity: t("factory.ownerIntelligence.electricity"),
    generator: t("factory.ownerIntelligence.generatorAndDiesel"),
    packaging: t("factory.ownerIntelligence.packaging"),
    other_direct: t("factory.ownerIntelligence.otherDirectCosts"),
    indirect: t("factory.ownerIntelligence.indirectExpenses"),
  };
  const behaviours: Record<ExpenseRule["behaviour"], string> = {
    fixed: t("factory.ownerIntelligence.fixed"),
    variable: t("factory.ownerIntelligence.variable"),
    mixed: t("factory.ownerIntelligence.mixed"),
  };
  return { kinds, behaviours };
}

/** Which ledger accounts count as production expense, and how each one behaves when output changes. */
export function ExpenseRules({ config, choices, onChange }: Pick<SectionProps, "config" | "choices" | "onChange">) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { rules } = config.expenses;
  const { kinds, behaviours } = useRuleLabels();
  const save = (next: ExpenseRule[]) => onChange("expenses", { rules: next });
  const set = (index: number, change: Partial<ExpenseRule>) =>
    save(rules.map((rule, at) => (at === index ? { ...rule, ...change } : rule)));
  const unused = choices.accounts.filter((account) => !rules.some((rule) => String(rule.accountId) === account.value));
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-medium">{t("factory.ownerIntelligence.expenseAccounts")}</h3>
        <p className="text-xs text-muted-foreground">
          {t("factory.ownerIntelligence.chooseTheAccountsThatBelongToProduction")}
        </p>
      </div>
      {rules.map((rule, index) => (
        <div key={rule.accountId} className="grid items-end gap-2 rounded-md border p-3 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 sm:col-span-2">
            <p className="min-w-0 text-sm font-medium wrap-break-word">
              {choices.accounts.find((account) => account.value === String(rule.accountId))?.label ??
                t("factory.ownerIntelligence.accountId", { id: rule.accountId })}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("factory.ownerIntelligence.removeThisAccount")}
              onClick={() => save(rules.filter((_rule, at) => at !== index))}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          <ChoiceField
            label={t("factory.ownerIntelligence.countsAs")}
            value={rule.kind}
            options={kinds}
            onChange={(kind) => set(index, { kind })}
          />
          <ChoiceField
            label={t("factory.ownerIntelligence.behaviour")}
            value={rule.behaviour}
            options={behaviours}
            onChange={(behaviour) => set(index, { behaviour })}
          />
          {rule.behaviour === "mixed" && (
            <NumberField
              label={t("factory.ownerIntelligence.partThatMovesWithKgPercent")}
              max={100}
              value={rule.variablePercent}
              onChange={(value) => set(index, { variablePercent: value ?? 0 })}
            />
          )}
        </div>
      ))}
      <OptionPicker
        label={t("factory.ownerIntelligence.addAnExpenseAccount")}
        placeholder={t("factory.ownerIntelligence.addAnExpenseAccount")}
        options={unused}
        selected={[]}
        onChange={([id]) =>
          id && save([...rules, { accountId: Number(id), kind: "indirect", behaviour: "fixed", variablePercent: 50 }])
        }
        className="h-9 w-full"
        data-testid="picker-expense-account"
      />
    </section>
  );
}
