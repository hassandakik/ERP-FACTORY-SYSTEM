import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import type { TargetInput } from "@shared/factoryIntelligence/requests";
import { confirmAction } from "@/components/ConfirmHost";
import { SectionCard } from "@/components/SectionCard";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { ChoiceField } from "./ChoiceField";
import { NumberField } from "./NumberField";
import { OptionPicker, type PickerOption } from "./OptionPicker";
import { DateField } from "./TextFields";
import { useCellFormat } from "./useCellFormat";
import { errorText, suiteUrl, useSuiteCompany } from "./useReport";
import { useSharedWrite } from "./useSharedWrite";

type Dimension = TargetInput["dimension"];
interface SavedTarget {
  id: number;
  dimension: Dimension;
  dimensionKey: string;
  period: TargetInput["period"];
  targetKg: string | null;
  targetBales: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
}
type TargetData = { targets: SavedTarget[]; options: Partial<Record<Dimension, PickerOption[] | null>> };

function useTargetLabels() {
  const { t } = useModuleTranslation(factoryCatalog);
  const dimensions: Record<Dimension, string> = {
    factory: t("factory.ownerIntelligence.wholeFactory"),
    item: t("factory.ownerIntelligence.item"),
    category: t("factory.ownerIntelligence.category"),
    grade: t("factory.ownerIntelligence.grade"),
    worker: t("factory.ownerIntelligence.worker"),
    machine: t("factory.ownerIntelligence.pressingMachine"),
    department: t("factory.ownerIntelligence.department"),
    mix_batch: t("factory.ownerIntelligence.mixBatch"),
  };
  const periods: Record<TargetInput["period"], string> = {
    hour: t("factory.ownerIntelligence.perHour"),
    day: t("factory.ownerIntelligence.perWorkingDay"),
    week: t("factory.ownerIntelligence.perWeek"),
    month: t("factory.ownerIntelligence.perMonth"),
  };
  return { dimensions, periods };
}

const emptyTarget = (effectiveFrom: string): TargetInput => ({
  dimension: "factory",
  dimensionKey: "",
  period: "day",
  targetKg: null,
  targetBales: null,
  effectiveFrom,
  effectiveTo: null,
});

const isComplete = (target: TargetInput) =>
  (target.targetKg !== null || target.targetBales !== null) &&
  (target.dimension === "factory" || target.dimensionKey !== "") &&
  target.effectiveFrom !== "" &&
  (target.effectiveTo === null || target.effectiveTo >= target.effectiveFrom);

function TargetForm({
  options,
  today,
  busy,
  onAdd,
}: {
  options: TargetData["options"];
  today: string;
  busy: boolean;
  onAdd: (target: TargetInput) => Promise<boolean>;
}) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { dimensions, periods } = useTargetLabels();
  const [target, setTarget] = useState(() => emptyTarget(today));
  const set = (change: Partial<TargetInput>) => setTarget({ ...target, ...change });
  const complete = isComplete(target);
  const add = async () => {
    if (await onAdd(target)) setTarget({ ...target, dimensionKey: "", targetKg: null, targetBales: null });
  };
  return (
    <div className="grid items-end gap-3 rounded-md border p-3 sm:grid-cols-2 lg:grid-cols-4">
      <ChoiceField
        label={t("factory.ownerIntelligence.targetFor")}
        value={target.dimension}
        options={dimensions}
        onChange={(dimension) => set({ dimension, dimensionKey: "" })}
        data-testid="select-target-dimension"
      />
      {target.dimension !== "factory" && (
        <OptionPicker
          label={dimensions[target.dimension]}
          placeholder={t("factory.ownerIntelligence.choose")}
          options={options[target.dimension] ?? []}
          selected={target.dimensionKey ? [target.dimensionKey] : []}
          onChange={([key]) => set({ dimensionKey: key ?? "" })}
          className="h-9 w-full"
          data-testid="picker-target-key"
        />
      )}
      <ChoiceField
        label={t("factory.ownerIntelligence.period")}
        value={target.period}
        options={periods}
        onChange={(period) => set({ period })}
      />
      <NumberField
        label={t("factory.ownerIntelligence.targetWeight")}
        unit="KG"
        value={target.targetKg}
        onChange={(targetKg) => set({ targetKg })}
        data-testid="input-target-kg"
      />
      <NumberField
        label={t("factory.ownerIntelligence.targetBales")}
        value={target.targetBales}
        onChange={(targetBales) => set({ targetBales })}
      />
      <DateField
        label={t("factory.ownerIntelligence.from")}
        value={target.effectiveFrom}
        onChange={(effectiveFrom) => set({ effectiveFrom })}
      />
      <DateField
        label={t("factory.ownerIntelligence.untilOptional")}
        value={target.effectiveTo ?? ""}
        onChange={(effectiveTo) => set({ effectiveTo: effectiveTo || null })}
      />
      <Button type="button" disabled={!complete || busy} onClick={() => void add()} data-testid="button-add-target">
        {t("factory.ownerIntelligence.addTarget")}
      </Button>
    </div>
  );
}

type TableProps = {
  targets: SavedTarget[];
  nameOf: (target: SavedTarget) => string;
  loading: boolean;
  busy: boolean;
  /** Null when this person may only look. */
  onDelete: ((target: SavedTarget) => void) | null;
};

function TargetTable({ targets, nameOf, loading, busy, onDelete }: TableProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { dimensions, periods } = useTargetLabels();
  const { cell } = useCellFormat();
  return (
    <DataTable
      aria-label={t("factory.ownerIntelligence.analyticalTargets")}
      rows={targets}
      rowKey={(target) => target.id}
      loading={loading}
      emptyMessage={t("factory.ownerIntelligence.noAnalyticalTargetsYet")}
      columns={[
        {
          id: "for",
          header: t("factory.ownerIntelligence.targetFor"),
          phone: "title",
          cell: (target) => [dimensions[target.dimension], nameOf(target)].filter(Boolean).join(": "),
        },
        { id: "period", header: t("factory.ownerIntelligence.period"), cell: (target) => periods[target.period] },
        {
          id: "kg",
          header: "KG",
          numeric: true,
          cell: (target) => cell(target.targetKg === null ? null : Number(target.targetKg), "kg"),
        },
        {
          id: "bales",
          header: t("factory.ownerIntelligence.bales"),
          numeric: true,
          cell: (target) => cell(target.targetBales === null ? null : Number(target.targetBales), "bales"),
        },
        {
          id: "from",
          header: t("factory.ownerIntelligence.from"),
          cell: (target) => cell(target.effectiveFrom, "date"),
        },
        {
          id: "to",
          header: t("factory.ownerIntelligence.until"),
          cell: (target) => cell(target.effectiveTo, "date"),
        },
        ...(onDelete
          ? [
              {
                id: "delete",
                header: "",
                label: t("factory.ownerIntelligence.delete"),
                phone: "actions" as const,
                cell: (target: SavedTarget) => (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={busy}
                    aria-label={t("factory.ownerIntelligence.deleteThisTarget2")}
                    onClick={() => onDelete(target)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ),
              },
            ]
          : []),
      ]}
    />
  );
}

/** Targets used only by the intelligence pages. Existing pressing and worker targets are read, never changed. */
export function TargetsPanel({ today, onSaved }: { today: string; onSaved: () => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { dimensions, periods } = useTargetLabels();
  const { companyId, privileged } = useSuiteCompany();
  const client = useQueryClient();
  const queryKey = companyQueryKey(suiteUrl("expected-actual", "targets"), companyId);
  const query = useQuery<TargetData>({ queryKey, enabled: !!companyId, retry: false, refetchOnWindowFocus: false });
  const { busy, send } = useSharedWrite("expected-actual", () => {
    void client.invalidateQueries({ queryKey });
    onSaved();
  });
  const { targets = [], options = {} } = query.data ?? {};
  const nameOf = (target: SavedTarget) =>
    target.dimension === "factory"
      ? ""
      : (options[target.dimension]?.find((option) => option.value === target.dimensionKey)?.label ??
        target.dimensionKey);
  const remove = async (target: SavedTarget) => {
    const sure = await confirmAction({
      title: t("factory.ownerIntelligence.deleteThisTarget"),
      details: [{ label: dimensions[target.dimension], value: nameOf(target) || periods[target.period] }],
      confirmText: t("factory.ownerIntelligence.delete"),
      tone: "destructive",
    });
    if (sure) await send("DELETE", `targets/${target.id}`);
  };
  return (
    <SectionCard
      title={t("factory.ownerIntelligence.analyticalTargets")}
      description={t("factory.ownerIntelligence.usedOnThesePagesOnlyPressingAnd")}
      className="print:hidden"
      contentClassName="space-y-4"
      data-testid="targets-panel"
    >
      {privileged && (
        <TargetForm options={options} today={today} busy={busy} onAdd={(target) => send("POST", "targets", target)} />
      )}
      {query.isError && <p className="text-sm text-destructive">{errorText(query.error)}</p>}
      <TargetTable
        targets={targets}
        nameOf={nameOf}
        loading={query.isPending}
        busy={busy}
        onDelete={privileged ? (target) => void remove(target) : null}
      />
    </SectionCard>
  );
}
