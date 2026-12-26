import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  FINANCIAL_FIELDS,
  FINANCIAL_LABELS,
  type FinancialConfig,
  type FinancialField,
} from "@shared/reportBuilder/financialAnalysis";
import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { newEditorKey } from "./editorModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";

type Groups = FinancialConfig["groups"];
type Columns = FinancialConfig["columns"];
type Presentation = FinancialConfig["presentation"];
type BalanceSign = "debit-positive" | "credit-positive";

function FinancialGroupList({ groups, setGroups }: { groups: Groups; setGroups: (groups: Groups) => void }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  return (
    <>
      {groups.map((g) => (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm" key={g.key}>
          <span>
            {g.label} · {g.bindingKey} · {g.sign}
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setGroups(groups.filter((v) => v.key !== g.key))}
          >
            {t("report-builder.remove")}
          </Button>
        </div>
      ))}
    </>
  );
}
interface GroupProps {
  definition: TemplateDefinition;
  groups: Groups;
  setGroups: (groups: Groups) => void;
}
export function FinancialGroupBuilder({ definition, groups, setGroups }: GroupProps) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const [binding, setBinding] = useState(""),
    [label, setLabel] = useState(""),
    [sign, setSign] = useState<BalanceSign>("debit-positive");
  const balances = definition.bindings.filter((b) => b.source === "account-balances");
  const addGroup = () => {
    setGroups([
      ...groups,
      {
        key: newEditorKey(
          "group",
          groups.map((g) => g.key)
        ),
        label: label.trim(),
        bindingKey: binding,
        sign,
      },
    ]);
    setLabel("");
    setBinding("");
  };
  return (
    <>
      <FinancialGroupList groups={groups} setGroups={setGroups} />
      <select
        aria-label={t("report-builder.accountGroupBinding")}
        className="w-full rounded border bg-background p-2"
        value={binding}
        onChange={(e) => setBinding(e.target.value)}
      >
        <option value="">{t("report-builder.selectAccountBalance")}</option>
        {balances.map((b) => (
          <option key={b.key}>{b.key}</option>
        ))}
      </select>
      <Input
        aria-label={t("report-builder.analysisGroupLabel")}
        maxLength={200}
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <select
        aria-label={t("report-builder.balanceSign")}
        className="w-full rounded border bg-background p-2"
        value={sign}
        onChange={(e) => setSign(e.target.value === "credit-positive" ? "credit-positive" : "debit-positive")}
      >
        <option value="debit-positive">{t("report-builder.debitPositive")}</option>
        <option value="credit-positive">{t("report-builder.creditPositive")}</option>
      </select>
      <Button
        type="button"
        variant="outline"
        disabled={
          !balances.some((b) => b.key === binding) || !label.trim() || groups.some((g) => g.bindingKey === binding)
        }
        onClick={addGroup}
      >
        {t("report-builder.addGroup")}
      </Button>
    </>
  );
}

function isPresentation(v: string): v is Presentation {
  return v === "combined" || v === "detailed" || v === "both" || v === "by-company";
}
export function PresentationSelect({ value, onChange }: { value: Presentation; onChange: (v: Presentation) => void }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  return (
    <label className="block">
      {t("report-builder.presentation")}
      <select
        className="block w-full rounded border bg-background p-2"
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          if (isPresentation(v)) onChange(v);
        }}
      >
        <option value="combined">{t("report-builder.combined")}</option>
        <option value="detailed">{t("report-builder.detailed")}</option>
        <option value="both">{t("report-builder.combinedDetail")}</option>
        <option value="by-company">{t("report-builder.byCompany")}</option>
      </select>
    </label>
  );
}

function columnHeader(field: FinancialField): string {
  return field in FINANCIAL_LABELS ? FINANCIAL_LABELS[field as keyof typeof FINANCIAL_LABELS] : field;
}
export function toggledFinancialColumns(columns: Columns, field: FinancialField): Columns {
  return columns.some((c) => c.field === field)
    ? columns.filter((c) => c.field !== field)
    : [...columns, { field, header: columnHeader(field) }];
}
export function FinancialColumnToggles({
  columns,
  setColumns,
}: {
  columns: Columns;
  setColumns: (c: Columns) => void;
}) {
  function toggle(field: FinancialField) {
    if (field === "label") return;
    setColumns(toggledFinancialColumns(columns, field));
  }
  return (
    <div className="grid grid-cols-2 gap-2 text-sm">
      {FINANCIAL_FIELDS.map((f) => (
        <label key={f}>
          <input
            type="checkbox"
            disabled={f === "label"}
            checked={columns.some((c) => c.field === f)}
            onChange={() => toggle(f)}
          />{" "}
          {f}
        </label>
      ))}
    </div>
  );
}

interface TotalProps {
  definition: TemplateDefinition;
  grandTotal: boolean;
  setGrandTotal: (value: boolean) => void;
  assumed: boolean;
  setAssumed: (value: boolean) => void;
  elimination: string;
  setElimination: (value: string) => void;
}
export function FinancialTotalOptions({
  definition,
  grandTotal,
  setGrandTotal,
  assumed,
  setAssumed,
  elimination,
  setElimination,
}: TotalProps) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  return (
    <>
      <label className="block">
        <input
          type="checkbox"
          checked={grandTotal}
          onChange={(e) => {
            setGrandTotal(e.target.checked);
            if (!e.target.checked) setElimination("");
          }}
        />{" "}
        {t("report-builder.grandTotal")}
      </label>
      <label className="block">
        <input type="checkbox" checked={assumed} onChange={(e) => setAssumed(e.target.checked)} />{" "}
        {t("report-builder.explicitlyAllow")}
      </label>
      {grandTotal && (
        <label className="block">
          {t("report-builder.eliminationBinding")}
          <select
            className="block w-full rounded border bg-background p-2"
            value={elimination}
            onChange={(e) => setElimination(e.target.value)}
          >
            <option value="">{t("report-builder.noElimination")}</option>
            {definition.bindings
              .filter((b) => b.source === "intercompany-links")
              .map((b) => (
                <option key={b.key}>{b.key}</option>
              ))}
          </select>
        </label>
      )}
    </>
  );
}
