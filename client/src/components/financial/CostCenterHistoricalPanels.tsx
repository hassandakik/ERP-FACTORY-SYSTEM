// Extracted from ./CostCenterHistorical.tsx to keep that module under the source-size cap.
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { formatFixed } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ClipboardCheck, Plus, RefreshCw, Trash2 } from "lucide-react";
import { err } from "./CostCenterHistoricalTypes";
import { useCostCenterHistoricalState } from "./useCostCenterHistoricalState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog } from "@/i18n/catalog/financial";

export function CostCenterHistoricalReconciliation({
  reconError,
  reconErrorText,
  reconLoading,
  reconciliation,
  refreshRecon,
}: Pick<
  ReturnType<typeof useCostCenterHistoricalState>,
  "reconError" | "reconErrorText" | "reconLoading" | "reconciliation" | "refreshRecon"
>) {
  const { t, tNode } = useModuleTranslation(financialCatalog);
  return (
    <div className="rounded-md border p-3 space-y-2">
      <div className="flex gap-2 items-center justify-between">
        <h3 className="text-sm font-semibold">{t("financial.historicalExpense")}</h3>
        <Button variant="ghost" size="sm" onClick={() => void refreshRecon()}>
          <RefreshCw className="h-3 w-3 me-1" /> {t("financial.refresh")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("financial.controlTotalsCover")}</p>
      {reconLoading && <p className="text-sm text-muted-foreground">{t("financial.readingSourceControl")}</p>}
      {reconError && (
        <p role="alert" className="text-sm text-destructive">
          {err(reconErrorText)}
          <ErrorHelpButton />
        </p>
      )}
      {reconciliation && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <div>
            <p className="text-xs text-muted-foreground">{t("financial.eligibleSources")}</p>
            <p className="font-semibold">{reconciliation.sourceCount}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("financial.sourceBookValueUsd")}</p>
            <p className="font-mono font-semibold">{formatFixed(reconciliation.postedUsd)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("financial.allocatedUsd")}</p>
            <p className="font-mono font-semibold">{formatFixed(reconciliation.allocatedUsd)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("financial.unallocatedUsd")}</p>
            <p className="font-mono font-semibold">{formatFixed(reconciliation.unallocatedUsd)}</p>
          </div>
          {reconciliation.overallocatedSources > 0 && (
            <p role="alert" className="text-sm text-destructive col-span-full">
              {tNode("financial.sourceAllocations", { overallocatedSources: reconciliation.overallocatedSources })}
              <ErrorHelpButton />
            </p>
          )}
        </div>
      )}
      {reconciliation && reconciliation.nativeCurrencies.length > 0 && (
        <div className="overflow-x-auto border rounded-md">
          <p className="px-2 pt-2 text-xs font-semibold">{t("financial.originalCurrency")}</p>
          <MobileCardsTable className="text-xs w-full min-w-[480px]">
            <thead>
              <tr className="text-start">
                <th className="p-2">{t("financial.currency")}</th>
                <th className="p-2 text-end">{t("financial.source")}</th>
                <th className="p-2 text-end">{t("financial.assigned")}</th>
                <th className="p-2 text-end">{t("financial.unallocatedLabel")}</th>
              </tr>
            </thead>
            <tbody>
              {reconciliation.nativeCurrencies.map((row) => (
                <tr key={row.currency} className="border-t">
                  <td className="p-2">{row.currency}</td>
                  <td className="p-2 text-end font-mono">{formatFixed(row.sourceNative)}</td>
                  <td className="p-2 text-end font-mono">{formatFixed(row.allocatedNative)}</td>
                  <td className="p-2 text-end font-mono">
                    {formatFixed(row.unallocatedNative)}
                    {row.overallocatedSources > 0 && (
                      <span className="block text-destructive">
                        {tNode("financial.overallocated", { overallocatedSources: row.overallocatedSources })}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </MobileCardsTable>
        </div>
      )}
    </div>
  );
}

export function CostCenterHistoricalPanels({
  applyWrite,
  centers,
  changeSplit,
  invalidatePreview,
  pctTotal,
  previewWrite,
  reason,
  setReason,
  setSplits,
  splits,
  valid,
}: Pick<
  ReturnType<typeof useCostCenterHistoricalState>,
  | "applyWrite"
  | "centers"
  | "changeSplit"
  | "invalidatePreview"
  | "pctTotal"
  | "previewWrite"
  | "reason"
  | "setReason"
  | "setSplits"
  | "splits"
  | "valid"
>) {
  const { t, tNode } = useModuleTranslation(financialCatalog);
  return (
    <div className="rounded-md border p-3 space-y-3">
      <h3 className="text-sm font-semibold">{t("financial.manualBulkAllocation")}</h3>
      <p className="text-xs text-muted-foreground">{t("financial.appliesOnlyFully")}</p>
      {splits.map((split, index) => (
        <div key={index} className="flex flex-wrap gap-2 items-end">
          <div className="space-y-1 flex-1 min-w-[160px]">
            <Label htmlFor={"historical-cc-center-" + index}>{t("financial.costCenter")}</Label>
            <Select value={split.costCenterId} onValueChange={(v) => changeSplit(index, { costCenterId: v })}>
              <SelectTrigger id={"historical-cc-center-" + index} aria-label={t("financial.costCenter")}>
                <SelectValue placeholder={t("financial.chooseActiveCenter")} />
              </SelectTrigger>
              <SelectContent>
                {centers
                  .filter((c) => c.active)
                  .map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.code} — {c.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <SplitPercent index={index} value={split.percent} onChange={(percent) => changeSplit(index, { percent })} />
          <Button
            title={t("financial.removeSplit")}
            size="icon"
            variant="ghost"
            onClick={() => {
              invalidatePreview();
              setSplits((s) => s.filter((_, i) => i !== index));
            }}
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap justify-between items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={splits.length >= 10}
          onClick={() => {
            invalidatePreview();
            setSplits((s) => [...s, { costCenterId: "", percent: "" }]);
          }}
        >
          <Plus className="h-3 w-3 me-1" /> {t("financial.addSplitLabel")}
        </Button>
        <span className={"text-xs " + (pctTotal.gt(100) ? "text-destructive" : "text-muted-foreground")}>
          {tNode("financial.assignedRemaining", { pctTotal: pctTotal.toFixed(4) })}
        </span>
      </div>
      <div className="space-y-1">
        <Label htmlFor="historical-cc-reason">{t("financial.requiredAuditReason")}</Label>
        <Input
          id="historical-cc-reason"
          maxLength={500}
          value={reason}
          onChange={(e) => {
            invalidatePreview();
            setReason(e.target.value);
          }}
        />
      </div>
      <Button disabled={!valid || previewWrite.isPending || applyWrite.isPending} onClick={() => previewWrite.mutate()}>
        <ClipboardCheck className="h-4 w-4 me-2" />
        {previewWrite.isPending ? t("financial.preparing") : t("financial.previewHistorical")}
      </Button>
    </div>
  );
}

function SplitPercent(props: { index: number; value: string; onChange: (percent: string) => void }) {
  const { t } = useModuleTranslation(financialCatalog);
  const id = "historical-cc-percent-" + props.index;
  return (
    <div className="space-y-1 w-28">
      <Label htmlFor={id}>{t("financial.percent")}</Label>
      <Input id={id} inputMode="decimal" value={props.value} onChange={(e) => props.onChange(e.target.value)} />
    </div>
  );
}
