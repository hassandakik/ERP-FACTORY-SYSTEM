import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { TARGET_DIMENSIONS, TARGET_PERIODS, type TargetInput } from "@shared/factoryIntelligence/requests";
import { confirmAction } from "@/components/ConfirmHost";
import { SectionCard } from "@/components/SectionCard";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { NumberField } from "./NumberField";
import { OptionPicker, type PickerOption } from "./OptionPicker";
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
  const empty: TargetInput = {
    dimension: "factory",
    dimensionKey: "",
    period: "day",
    targetKg: null,
    targetBales: null,
    effectiveFrom: today,
    effectiveTo: null,
  };
  const [target, setTarget] = useState(empty);
  const set = (change: Partial<TargetInput>) => setTarget({ ...target, ...change });
  const complete =
    (target.targetKg !== null || target.targetBales !== null) &&
    (target.dimension === "factory" || target.dimensionKey !== "") &&
    target.effectiveFrom !== "" &&
    (target.effectiveTo === null || target.effectiveTo >= target.effectiveFrom);
  const add = async () => {
    if (await onAdd(target)) setTarget({ ...target, dimensionKey: "", targetKg: null, targetBales: null });
  };
  return (
    <div className="grid items-end gap-3 rounded-md border p-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="space-y-1">
        <Label className="text-sm">{t("factory.ownerIntelligence.targetFor")}</Label>
        <Select
          value={target.dimension}
          onValueChange={(dimension) => set({ dimension: dimension as Dimension, dimensionKey: "" })}
        >
          <SelectTrigger
            className="h-9"
            aria-label={t("factory.ownerIntelligence.targetFor")}
            data-testid="select-target-dimension"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TARGET_DIMENSIONS.map((dimension) => (
              <SelectItem key={dimension} value={dimension}>
                {dimensions[dimension]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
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
      <div className="space-y-1">
        <Label className="text-sm">{t("factory.ownerIntelligence.period")}</Label>
        <Select value={target.period} onValueChange={(period) => set({ period: period as TargetInput["period"] })}>
          <SelectTrigger className="h-9" aria-label={t("factory.ownerIntelligence.period")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TARGET_PERIODS.map((period) => (
              <SelectItem key={period} value={period}>
                {periods[period]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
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
      <Label className="space-y-1 text-sm">
        <span>{t("factory.ownerIntelligence.from")}</span>
        <Input
          type="date"
          className="h-9"
          value={target.effectiveFrom}
          onChange={(event) => set({ effectiveFrom: event.target.value })}
        />
      </Label>
      <Label className="space-y-1 text-sm">
        <span>{t("factory.ownerIntelligence.untilOptional")}</span>
        <Input
          type="date"
          className="h-9"
          value={target.effectiveTo ?? ""}
          onChange={(event) => set({ effectiveTo: event.target.value || null })}
        />
      </Label>
      <Button type="button" disabled={!complete || busy} onClick={() => void add()} data-testid="button-add-target">
        {t("factory.ownerIntelligence.addTarget")}
      </Button>
    </div>
  );
}

/** Targets used only by the intelligence pages. Existing pressing and worker targets are read, never changed. */
export function TargetsPanel({ today, onSaved }: { today: string; onSaved: () => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { dimensions, periods } = useTargetLabels();
  const { cell } = useCellFormat();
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
      <DataTable
        aria-label={t("factory.ownerIntelligence.analyticalTargets")}
        rows={targets}
        rowKey={(target) => target.id}
        loading={query.isPending}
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
          ...(privileged
            ? [
                {
                  id: "delete",
                  header: "",
                  phone: "actions" as const,
                  cell: (target: SavedTarget) => (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={busy}
                      aria-label={t("factory.ownerIntelligence.deleteThisTarget2")}
                      onClick={() => void remove(target)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  ),
                },
              ]
            : []),
        ]}
      />
    </SectionCard>
  );
}
