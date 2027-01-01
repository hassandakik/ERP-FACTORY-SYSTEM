// Extracted from ./AdvancesTab.tsx
import { SettledBadge } from "./SettledBadge";
import type { ClientErrorLike } from "@/lib/clientError";
import { confirmAction } from "@/components/ConfirmHost";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Pencil, Trash2, ArrowDownCircle } from "lucide-react";
import { type SalaryAdvance } from "./payrollSchemas";
import type { useAdvancesTabState } from "./useAdvancesTabState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { UseMutationResult } from "@tanstack/react-query";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog, payrollText } from "@/i18n/catalog/payroll";
import { sumRows } from "@/lib/sumRows";

export interface AdvanceTableContext {
  formatDisplayDate: (date: Date | string) => string;
  formatAmount: ReturnType<typeof useAdvancesTabState>["formatAmount"];
  canReassignAdvance: boolean;
  setReassignTarget: Dispatch<SetStateAction<SalaryAdvance | null>>;
  recordChanges: ExistingRecordChangeAccess;
  setSelectedAdvance: Dispatch<SetStateAction<SalaryAdvance | null>>;
  deductionForm: ReturnType<typeof useAdvancesTabState>["deductionForm"];
  setDeductionDialogOpen: Dispatch<SetStateAction<boolean>>;
  deleteAdvanceMutation: UseMutationResult<Response, ClientErrorLike, number, unknown>;
}

/** Columns shared by the outstanding and the fully paid advances. */
export function advanceTableColumns(ctx: AdvanceTableContext): DataTableColumn<SalaryAdvance>[] {
  const { formatAmount, formatDisplayDate } = ctx;
  return [
    {
      id: "worker",
      header: payrollText("payroll.worker"),
      phone: "title",
      cell: (advance) => <span className="font-medium">{advance.employeeName}</span>,
    },
    { id: "date", header: payrollText("payroll.date"), cell: (advance) => formatDisplayDate(advance.advanceDate) },
    {
      id: "amount",
      header: payrollText("payroll.amount"),
      numeric: true,
      className: "font-mono",
      cell: (advance) => formatAmount(parseFloat(advance.amount)),
      total: (rows) => formatAmount(sumRows(rows, (advance) => advance.amount)),
    },
    {
      id: "remaining",
      header: payrollText("payroll.remaining"),
      numeric: true,
      className: "font-mono font-bold text-warning-soft-foreground",
      cell: (advance) => formatAmount(parseFloat(advance.remainingBalance)),
      total: (rows) => formatAmount(sumRows(rows, (advance) => advance.remainingBalance)),
    },
    {
      id: "type",
      header: payrollText("payroll.type"),
      cell: (advance) => (
        <Badge variant="outline" className="text-[11px]">
          {advance.isOpeningBalance ? payrollText("payroll.openingBalance") : payrollText("payroll.advanceLabel")}
        </Badge>
      ),
    },
    {
      id: "status",
      header: payrollText("payroll.status"),
      cell: (advance) => (
        <SettledBadge
          settled={Boolean(advance.fullyPaid)}
          done={payrollText("payroll.fullyPaid")}
          open={payrollText("payroll.outstanding")}
        />
      ),
    },
    {
      id: "notes",
      header: payrollText("payroll.notes"),
      className: "text-sm text-muted-foreground max-w-[180px] truncate",
      cell: (advance) => advance.notes || "—",
    },
    {
      id: "actions",
      header: payrollText("payroll.actions"),
      align: "end",
      phone: "actions",
      cell: (advance) => <AdvanceActions advance={advance} ctx={ctx} />,
    },
  ];
}

function AdvanceActions({ advance, ctx }: { advance: SalaryAdvance; ctx: AdvanceTableContext }) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { canReassignAdvance, setReassignTarget, recordChanges, setSelectedAdvance } = ctx;
  const { deductionForm, setDeductionDialogOpen, deleteAdvanceMutation } = ctx;
  return (
    <div className="flex justify-end gap-1">
      {canReassignAdvance && <ChangeWorkerForThisButton setReassignTarget={setReassignTarget} advance={advance} />}
      {recordChanges.allowed && !advance.fullyPaid && (
        <Button
          size="icon"
          variant="ghost"
          onClick={() => {
            setSelectedAdvance(advance);
            deductionForm.setValue("deductionAmount", advance.remainingBalance);
            setDeductionDialogOpen(true);
          }}
          title={t("payroll.recordRepayment")}
          data-testid={`button-repay-advance-${advance.id}`}
        >
          <ArrowDownCircle className="h-4 w-4 text-success-soft-foreground" />
        </Button>
      )}
      {recordChanges.allowed && (
        <Button
          aria-label={t("payroll.delete")}
          size="icon"
          variant="ghost"
          className="text-destructive"
          onClick={voidAsync(async () => {
            if (await confirmAction({ title: t("payroll.areYouSureYou2"), tone: "destructive" })) {
              deleteAdvanceMutation.mutate(advance.id);
            }
          })}
          disabled={deleteAdvanceMutation.isPending}
          data-testid={`button-delete-advance-${advance.id}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

function ChangeWorkerForThisButton({
  setReassignTarget,
  advance,
}: {
  setReassignTarget: Dispatch<SetStateAction<SalaryAdvance | null>>;
  advance: SalaryAdvance;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <Button
      size="icon"
      variant="ghost"
      onClick={() => {
        setReassignTarget(advance);
      }}
      title={t("payroll.changeWorkerForThis")}
      aria-label={t("payroll.changeWorkerAdvance", { id: String(advance.id) })}
      data-testid={`button-reassign-advance-${advance.id}`}
    >
      <Pencil className="h-4 w-4 text-brand-soft-foreground" />
    </Button>
  );
}
