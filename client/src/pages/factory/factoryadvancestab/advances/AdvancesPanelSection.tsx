// Extracted from ./AdvancesPanel.tsx to keep that module under the source-size cap.
import { Banknote, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ErrorState } from "@/components/ui/page-state";
import type { AdvanceRecord } from "../types";
import { ViewUsd } from "@/components/ViewUsd";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useAdvancesPanelState } from "./useAdvancesPanelState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";
import { sumRows } from "@/lib/sumRows";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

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
  const { t } = useApplicationLanguage();
  return (
    <DataTable
      columns={[
        selectColumn({ mt, filtered, selectedIds, setSelectedIds }),
        ...advanceColumns(mt, formatDate),
        ...detailColumns(mt),
        {
          id: "actions",
          header: "",
          label: t("common.actions"),
          width: "3rem",
          phone: "actions",
          className: "py-3",
          cell: (adv) => {
            if (!canChangeExistingRecords) return null;
            return (
              <AdvanceActions
                adv={adv}
                onRepay={onRepay}
                setReverseTarget={setReverseTarget}
                setDeleteTarget={setDeleteTarget}
              />
            );
          },
        },
      ]}
      rows={filtered}
      rowKey={(adv) => adv.id}
      rowProps={(adv) => ({
        className: `hover:bg-muted/40 ${selectedIds.has(adv.id) ? "bg-muted/30" : ""}`,
        "data-testid": `row-advance-${adv.id}`,
      })}
      loading={isLoading}
      loadingMessage={mt("factory-payroll.loading")}
      emptyMessage={
        advancesFailed ? (
          <ErrorState onAction={() => void refetchAdvances()} actionLabel={mt("factory-payroll.tryAgain")} />
        ) : (
          <NoAdvances isFiltered={filterWorker !== "all" || filterStatus !== "all"} />
        )
      }
    />
  );
}

type Translate = typeof factoryPayrollText;

function selectColumn({
  mt,
  filtered,
  selectedIds,
  setSelectedIds,
}: { mt: Translate } & Pick<
  ReturnType<typeof useAdvancesPanelState>,
  "filtered" | "selectedIds" | "setSelectedIds"
>): DataTableColumn<AdvanceRecord> {
  return {
    id: "select",
    header: (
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
    ),
    width: "2.5rem",
    phone: "actions",
    className: "py-3",
    cell: (adv) => (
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
    ),
  };
}

function advanceColumns(
  mt: Translate,
  formatDate: ReturnType<typeof useAdvancesPanelState>["formatDate"]
): DataTableColumn<AdvanceRecord>[] {
  return [
    {
      id: "worker",
      header: mt("factory-payroll.worker"),
      phone: "title",
      className: "py-3 font-medium",
      cellProps: (adv) => ({ "data-testid": `text-advance-worker-${adv.id}` }),
      cell: (adv) => adv.workerName,
    },
    {
      id: "date",
      header: mt("factory-payroll.date"),
      className: "py-3 text-sm text-muted-foreground",
      cellProps: (adv) => ({ "data-testid": `text-advance-date-${adv.id}` }),
      cell: (adv) => formatDate(adv.advanceDate),
    },
    {
      id: "amount",
      header: mt("factory-payroll.amount"),
      numeric: true,
      className: "py-3 font-mono text-sm",
      cellProps: (adv) => ({ "data-testid": `text-advance-amount-${adv.id}` }),
      cell: (adv) => <ViewUsd value={adv.amount} />,
      total: (advances) => <ViewUsd value={sumRows(advances, (advance) => advance.amount)} />,
    },
    {
      id: "remaining",
      header: mt("factory-payroll.remaining2"),
      numeric: true,
      className: "py-3 font-mono text-sm",
      cellProps: (adv) => ({ "data-testid": `text-advance-remaining-${adv.id}` }),
      cell: (adv) => <ViewUsd value={adv.remainingBalance} />,
      total: (advances) => <ViewUsd value={sumRows(advances, (advance) => advance.remainingBalance)} />,
    },
  ];
}

function detailColumns(mt: Translate): DataTableColumn<AdvanceRecord>[] {
  return [
    {
      id: "type",
      header: mt("factory-payroll.type"),
      className: "py-3",
      cell: (adv) => (
        <Badge
          variant="secondary"
          className={`text-xs no-default-active-elevate ${
            adv.repaymentType === "manual_repayment"
              ? "border-transparent bg-info-soft text-info-soft-foreground"
              : "bg-muted text-muted-foreground"
          }`}
          data-testid={`badge-advance-type-${adv.id}`}
        >
          {adv.repaymentType === "manual_repayment" ? mt("factory-payroll.loan") : mt("factory-payroll.salaryDed")}
        </Badge>
      ),
    },
    {
      id: "status",
      header: mt("factory-payroll.status"),
      className: "py-3",
      cell: (adv) => <PaidSection adv={adv} />,
    },
    {
      id: "notes",
      header: mt("factory-payroll.notes"),
      className: "max-w-[200px] truncate py-3 text-sm text-muted-foreground",
      cell: (adv) => adv.notes || "—",
    },
  ];
}

function AdvanceActions({
  adv,
  onRepay,
  setReverseTarget,
  setDeleteTarget,
}: {
  adv: AdvanceRecord;
  onRepay: (advance: AdvanceRecord) => void;
} & Pick<ReturnType<typeof useAdvancesPanelState>, "setReverseTarget" | "setDeleteTarget">) {
  const { t: mt } = useModuleTranslation(factoryPayrollCatalog);
  return (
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
