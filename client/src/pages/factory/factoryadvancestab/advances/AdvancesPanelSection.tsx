// Extracted from ./AdvancesPanel.tsx to keep that module under the source-size cap.
import { Banknote, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErrorState } from "@/components/ui/page-state";
import { Skeleton } from "@/components/ui/skeleton";
import type { AdvanceRecord } from "../types";
import { ViewUsd } from "@/components/ViewUsd";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useAdvancesPanelState } from "./useAdvancesPanelState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { TableTotals } from "@/components/ui/table-totals";
import { sumRows } from "@/lib/sumRows";

export function AdvancesPanelSection({
  canChangeExistingRecords,
  onRepay,
  filterStatus,
  filterWorker,
  filtered,
  formatDate,
  isLoading,
  advancesFailed,
  refetchAdvances,
  selectedIds,
  setDeleteTarget,
  setReverseTarget,
  setSelectedIds,
}: Pick<
  ReturnType<typeof useAdvancesPanelState>,
  | "canChangeExistingRecords"
  | "filterStatus"
  | "filterWorker"
  | "filtered"
  | "formatDate"
  | "isLoading"
  | "advancesFailed"
  | "refetchAdvances"
  | "selectedIds"
  | "setDeleteTarget"
  | "setReverseTarget"
  | "setSelectedIds"
> & { onRepay: (advance: AdvanceRecord) => void }) {
  const { t: mt } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="border rounded-xl overflow-x-auto">
      <Table mobileLayout="cards">
        <AdvancesTableHeader filtered={filtered} selectedIds={selectedIds} setSelectedIds={setSelectedIds} />
        <TableBody>
          {isLoading ? (
            <AdvanceSkeletonRows />
          ) : filtered.length === 0 ? (
            <TableRow>
              <TableCell colSpan={9}>
                {advancesFailed ? (
                  <ErrorState onAction={() => void refetchAdvances()} actionLabel={mt("factory-payroll.tryAgain")} />
                ) : (
                  <NoAdvances isFiltered={filterWorker !== "all" || filterStatus !== "all"} />
                )}
              </TableCell>
            </TableRow>
          ) : (
            filtered.map((adv) => (
              <TableRow
                key={adv.id}
                className={`hover:bg-muted/40 ${selectedIds.has(adv.id) ? "bg-muted/30" : ""}`}
                data-testid={`row-advance-${adv.id}`}
              >
                <TableCell className="py-3">
                  <Checkbox
                    checked={selectedIds.has(adv.id)}
                    onCheckedChange={(checked) => {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (checked) next.add(adv.id);
                        else next.delete(adv.id);
                        return next;
                      });
                    }}
                    data-testid={`checkbox-advance-${adv.id}`}
                    aria-label={mt("factory-payroll.selectAdvanceFor", { workerName: String(adv.workerName) })}
                  />
                </TableCell>
                <TableCell className="font-medium py-3" data-testid={`text-advance-worker-${adv.id}`}>
                  {adv.workerName}
                </TableCell>
                <TableCell className="py-3 text-sm text-muted-foreground" data-testid={`text-advance-date-${adv.id}`}>
                  {formatDate(adv.advanceDate)}
                </TableCell>
                <TableCell className="py-3 text-end font-mono text-sm" data-testid={`text-advance-amount-${adv.id}`}>
                  <ViewUsd value={adv.amount} />
                </TableCell>
                <TableCell className="py-3 text-end font-mono text-sm" data-testid={`text-advance-remaining-${adv.id}`}>
                  <ViewUsd value={adv.remainingBalance} />
                </TableCell>
                <TableCell className="py-3">
                  <Badge
                    variant="secondary"
                    className={`text-xs no-default-active-elevate ${
                      adv.repaymentType === "manual_repayment"
                        ? "border-transparent bg-info-soft text-info-soft-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                    data-testid={`badge-advance-type-${adv.id}`}
                  >
                    {adv.repaymentType === "manual_repayment"
                      ? mt("factory-payroll.loan")
                      : mt("factory-payroll.salaryDed")}
                  </Badge>
                </TableCell>
                <TableCell className="py-3">
                  <PaidSection adv={adv} />
                </TableCell>
                <TableCell className="py-3 text-sm text-muted-foreground max-w-[200px] truncate">
                  {adv.notes || "\u2014"}
                </TableCell>
                <TableCell className="py-3">
                  {canChangeExistingRecords && (
                    <div className="flex items-center gap-1">
                      {!adv.fullyPaid && Number(adv.remainingBalance) > 0 && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onRepay(adv)}
                          data-testid={`button-receive-repayment-${adv.id}`}
                        >
                          {mt("factory-payroll.receiveRepayment")}
                        </Button>
                      )}
                      {adv.fullyPaid ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setReverseTarget(adv)}
                          title={mt("factory-payroll.reverseThisAdvance")}
                          data-testid={`button-reverse-advance-${adv.id}`}
                        >
                          <RotateCcw className="h-4 w-4 text-warning-soft-foreground" />
                        </Button>
                      ) : (
                        <Button
                          aria-label={mt("factory-payroll.delete")}
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget(adv)}
                          data-testid={`button-delete-advance-${adv.id}`}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
        <AdvanceTotals advances={filtered} />
      </Table>
    </div>
  );
}

function AdvanceSkeletonRows() {
  return [...Array(5)].map((_, i) => (
    <TableRow key={i}>
      <TableCell>
        <Skeleton className="h-4 w-4" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-28" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-20" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-16 ms-auto" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-16 ms-auto" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-5 w-20 rounded-full" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-5 w-20 rounded-full" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-24" />
      </TableCell>
      <TableCell></TableCell>
    </TableRow>
  ));
}

function AdvanceTotals({ advances }: { advances: readonly AdvanceRecord[] }) {
  if (advances.length === 0) return null;
  return (
    <TableTotals
      labelSpan={3}
      totals={[
        <ViewUsd key="amount" value={sumRows(advances, (advance) => advance.amount)} />,
        <ViewUsd key="remaining" value={sumRows(advances, (advance) => advance.remainingBalance)} />,
      ]}
      trailing={4}
    />
  );
}

function AdvancesTableHeader({
  filtered,
  selectedIds,
  setSelectedIds,
}: Pick<ReturnType<typeof useAdvancesPanelState>, "filtered" | "selectedIds" | "setSelectedIds">) {
  const { t: mt } = useModuleTranslation(factoryPayrollCatalog);
  const { t } = useApplicationLanguage();
  return (
    <TableHeader>
      <TableRow className="bg-muted/40 hover:bg-muted/40">
        <TableHead className="w-10 h-9">
          <Checkbox
            checked={filtered.length > 0 && filtered.every((a) => selectedIds.has(a.id))}
            onCheckedChange={(checked) => {
              if (checked) {
                setSelectedIds(new Set(filtered.map((a) => a.id)));
              } else {
                setSelectedIds(new Set());
              }
            }}
            data-testid="checkbox-select-all"
            aria-label={mt("factory-payroll.selectAll2")}
          />
        </TableHead>
        <TableHead className="text-xs h-9 font-semibold">{mt("factory-payroll.worker")}</TableHead>
        <TableHead className="text-xs h-9 font-semibold">{mt("factory-payroll.date")}</TableHead>
        <TableHead className="text-xs h-9 font-semibold text-end">{mt("factory-payroll.amount")}</TableHead>
        <TableHead className="text-xs h-9 font-semibold text-end">{mt("factory-payroll.remaining2")}</TableHead>
        <TableHead className="text-xs h-9 font-semibold">{mt("factory-payroll.type")}</TableHead>
        <TableHead className="text-xs h-9 font-semibold">{mt("factory-payroll.status")}</TableHead>
        <TableHead className="text-xs h-9 font-semibold">{mt("factory-payroll.notes")}</TableHead>
        <TableHead className="text-xs h-9 w-12">
          <span className="sr-only">{t("common.actions")}</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

function NoAdvances({ isFiltered }: { isFiltered: boolean }) {
  const { t: mt } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
        <Banknote className="h-5 w-5 text-muted-foreground" />
      </div>
      <p className="text-sm font-medium">{mt("factory-payroll.noAdvancesFound")}</p>
      <p className="text-xs text-muted-foreground">
        {isFiltered ? mt("factory-payroll.tryAdjustingYourFilters") : mt("factory-payroll.recordAnAdvanceTo")}
      </p>
    </div>
  );
}

function PaidSection({ adv }: { adv: AdvanceRecord }) {
  const { t: mt } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Badge
      variant="secondary"
      className={`text-xs no-default-active-elevate ${
        adv.fullyPaid ? "bg-success-soft text-success-soft-foreground" : "bg-warning-soft text-warning-soft-foreground"
      }`}
      data-testid={`badge-advance-status-${adv.id}`}
    >
      {adv.fullyPaid ? mt("factory-payroll.paid2") : mt("factory-payroll.outstanding")}
    </Badge>
  );
}
