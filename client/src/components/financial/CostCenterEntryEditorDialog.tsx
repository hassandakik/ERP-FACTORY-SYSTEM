// Extracted from ./VoucherCostCenters.tsx
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import Decimal from "decimal.js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Plus, Trash2 } from "lucide-react";
import type { CostCenterCatalog, SourceCostCenterAllocation, VoucherExpenseEntry } from "@/api/costCentersApi";
import type { UseMutationResult } from "@tanstack/react-query";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog, FinancialMessage } from "@/i18n/catalog/financial";

export type DraftSplit = { costCenterId: string; amountNative: string };

export function d(v: string | number | null | undefined): Decimal {
  try {
    return new Decimal(v || "0");
  } catch {
    return new Decimal(0);
  }
}

export function money(v: string | number, currency: string) {
  return currency + " " + d(v).toDecimalPlaces(2).toFixed(2);
}

export function apiError(e: unknown): string {
  return e instanceof Error ? e.message : "Unable to save cost-center allocation";
}

function emptySplit(): DraftSplit {
  return { costCenterId: "", amountNative: "" };
}

export function CostCenterEntryEditorDialog({
  save,
  onClose,
  entry,
  loadingSource,
  loadingCatalog,
  sourceError,
  nativeTotal,
  baseTotal,
  hasAutoSplits,
  draft,
  change,
  canEdit,
  catalog,
  setDirty,
  setDraft,
  usedNative,
  remainder,
  duplicated,
  includesArchived,
  reason,
  setReason,
  source,
  valid,
}: {
  save: UseMutationResult<unknown, Error, void, unknown>;
  onClose: () => void;
  entry: VoucherExpenseEntry;
  loadingSource: boolean;
  loadingCatalog: boolean;
  sourceError: Error | null;
  nativeTotal: Decimal;
  baseTotal: Decimal;
  hasAutoSplits: boolean;
  draft: DraftSplit[];
  change: (index: number, update: Partial<DraftSplit>) => void;
  canEdit: boolean;
  catalog: CostCenterCatalog | undefined;
  setDirty: Dispatch<SetStateAction<boolean>>;
  setDraft: Dispatch<SetStateAction<DraftSplit[]>>;
  usedNative: Decimal;
  remainder: Decimal;
  duplicated: boolean;
  includesArchived: boolean;
  reason: string;
  setReason: Dispatch<SetStateAction<string>>;
  source: SourceCostCenterAllocation | undefined;
  valid: boolean;
}) {
  const { t, tNode } = useModuleTranslation(financialCatalog);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
    >
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" data-testid="cost-center-split-dialog">
        <DialogHeader>
          <DialogTitle>{tNode("financial.costCenterLabel", { accountName: entry.accountName })}</DialogTitle>
          <AnalyticalAllocationDialog entry={entry} />
        </DialogHeader>
        {loadingSource || loadingCatalog ? (
          <p className="text-sm text-muted-foreground">{t("financial.loadingAllocation")}</p>
        ) : sourceError ? (
          <p role="alert" className="text-sm text-destructive">
            {apiError(sourceError)}
            <ErrorHelpButton />
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm rounded-md bg-muted/40 p-3">
              <div>
                <div className="text-muted-foreground">{t("financial.originalExpense")}</div>
                <div className="font-semibold">{money(nativeTotal.toString(), entry.currency)}</div>
              </div>
              <div>
                <div className="text-muted-foreground">{t("financial.historicalUsdAmount")}</div>
                <div className="font-semibold">{money(baseTotal.toString(), "USD")}</div>
              </div>
            </div>
            {hasAutoSplits && <p className="text-xs text-muted-foreground">{t("financial.theseSplitsAssigned")}</p>}
            {draft.map((split, index) => (
              <div key={index} className="flex flex-col sm:flex-row gap-2 items-end rounded-md border p-3">
                <div className="space-y-1.5 flex-1 w-full min-w-0">
                  <Label htmlFor={"cc-entry-" + index}>{t("financial.costCenter")}</Label>
                  <Select
                    value={split.costCenterId}
                    onValueChange={(value) => change(index, { costCenterId: value })}
                    disabled={!canEdit}
                  >
                    <SelectTrigger id={"cc-entry-" + index}>
                      <SelectValue placeholder={t("financial.chooseCostCenter")} />
                    </SelectTrigger>
                    <SelectContent>
                      {(catalog?.costCenters || [])
                        .filter((c) => c.active || String(c.id) === split.costCenterId)
                        .map((c) => (
                          <SelectItem key={c.id} value={String(c.id)} disabled={!c.active}>
                            {c.code} — {c.name}
                            {!c.active ? ` ${t("financial.archived")}` : ""}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 w-full sm:w-36">
                  <Label htmlFor={"cc-amount-" + index}>
                    {tNode("financial.amount", { currency: entry.currency })}
                  </Label>
                  <Input
                    id={"cc-amount-" + index}
                    inputMode="decimal"
                    value={split.amountNative}
                    onChange={(e) => change(index, { amountNative: e.target.value })}
                    disabled={!canEdit}
                    placeholder="0.00"
                  />
                </div>
                <div className="space-y-1.5 w-full sm:w-20">
                  <Label htmlFor={"cc-percent-" + index}>%</Label>
                  <Input
                    id={"cc-percent-" + index}
                    inputMode="decimal"
                    disabled={!canEdit}
                    value={
                      nativeTotal.gt(0)
                        ? d(split.amountNative).times(100).div(nativeTotal).toDecimalPlaces(2).toString()
                        : "0"
                    }
                    onChange={(e) =>
                      change(index, {
                        amountNative: d(e.target.value).times(nativeTotal).div(100).toDecimalPlaces(6).toString(),
                      })
                    }
                  />
                </div>
                {canEdit && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={t("financial.removeAllocation")}
                    onClick={() => {
                      setDirty(true);
                      setDraft((s) => s.filter((_, i) => i !== index));
                    }}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                )}
              </div>
            ))}
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setDirty(true);
                    setDraft((s) => [...s, emptySplit()]);
                  }}
                >
                  <Plus className="w-4 h-4 me-1" /> {t("financial.addSplitLabel")}
                </Button>
                {draft.length === 1 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => change(0, { amountNative: nativeTotal.toFixed(6) })}
                  >
                    {t("financial.assignFullAmount")}
                  </Button>
                )}
              </div>
            )}
            <div className="rounded-md border p-3 text-sm flex flex-wrap gap-4 justify-between">
              <span>
                {tNode("financial.allocated", {
                  money: <strong>{money(usedNative.toString(), entry.currency)}</strong>,
                })}
              </span>
              <span>
                {tNode("financial.unallocated", {
                  money: (
                    <strong className={remainder.lt(0) ? "text-destructive" : ""}>
                      {money(remainder.toString(), entry.currency)}
                    </strong>
                  ),
                })}
              </span>
            </div>
            {duplicated && (
              <p role="alert" className="text-sm text-destructive">
                {t("financial.selectEachCostCenter")}
                <ErrorHelpButton />
              </p>
            )}
            {includesArchived && (
              <p role="alert" className="text-sm text-destructive">
                {t("financial.archivedCenters")}
                <ErrorHelpButton />
              </p>
            )}
            {remainder.lt(0) && (
              <p role="alert" className="text-sm text-destructive">
                {t("financial.allocatedAmount")}
                <ErrorHelpButton />
              </p>
            )}
            {canEdit && (
              <div className="space-y-1.5">
                <Label htmlFor="cc-reason">{t("financial.reasonChange")}</Label>
                <Input
                  id="cc-reason"
                  value={reason}
                  maxLength={500}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={t("financial.accountingAllocation")}
                />
              </div>
            )}
          </div>
        )}
        {renderEditorActions({ onClose, save, canEdit, source, valid, loadingCatalog })}
      </DialogContent>
    </Dialog>
  );
}

function AnalyticalAllocationDialog({ entry }: { entry: VoucherExpenseEntry }) {
  const { t, tNode } = useModuleTranslation(financialCatalog);
  return (
    <DialogDescription>
      {tNode("financial.analyticalAllocation", {
        value:
          entry.costTreatment === "INVENTORY_COST"
            ? t("financial.capitalizedInventory")
            : t("financial.recognizedExpense"),
        entryId: entry.entryId,
      })}
    </DialogDescription>
  );
}

function renderEditorActions({
  onClose,
  save,
  canEdit,
  source,
  valid,
  loadingCatalog,
}: Pick<
  Parameters<typeof CostCenterEntryEditorDialog>[0],
  "onClose" | "save" | "canEdit" | "source" | "valid" | "loadingCatalog"
>) {
  return (
    <DialogFooter className="gap-2">
      <Button variant="outline" onClick={onClose} disabled={save.isPending}>
        <FinancialMessage k="financial.close" />
      </Button>
      {canEdit && (
        <Button onClick={() => save.mutate()} disabled={!source || !valid || save.isPending || loadingCatalog}>
          {save.isPending ? (
            <FinancialMessage k="financial.saving" />
          ) : (
            <FinancialMessage k="financial.saveAllocation" />
          )}
        </Button>
      )}
    </DialogFooter>
  );
}
