// Extracted from ./AdvancesTab.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { confirmAction } from "@/components/ConfirmHost";
import { TableCell, TableRow } from "@/components/ui/table";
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
import { payrollCatalog } from "@/i18n/catalog/payroll";

export function AdvanceTableRow({
  advance,
  formatDisplayDate,
  formatAmount,
  canReassignAdvance,
  setReassignTarget,
  recordChanges,
  setSelectedAdvance,
  deductionForm,
  setDeductionDialogOpen,
  deleteAdvanceMutation,
}: {
  advance: SalaryAdvance;
  formatDisplayDate: (date: Date | string) => string;
  formatAmount: ReturnType<typeof useAdvancesTabState>["formatAmount"];
  canReassignAdvance: boolean;
  setReassignTarget: Dispatch<SetStateAction<SalaryAdvance | null>>;
  recordChanges: ExistingRecordChangeAccess;
  setSelectedAdvance: Dispatch<SetStateAction<SalaryAdvance | null>>;
  deductionForm: ReturnType<typeof useAdvancesTabState>["deductionForm"];
  setDeductionDialogOpen: Dispatch<SetStateAction<boolean>>;
  deleteAdvanceMutation: UseMutationResult<Response, ClientErrorLike, number, unknown>;
}) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <TableRow>
      <TableCell>
        <span className="font-medium">{advance.employeeName}</span>
      </TableCell>
      <TableCell>{formatDisplayDate(advance.advanceDate)}</TableCell>
      <TableCell className="text-end font-mono">{formatAmount(parseFloat(advance.amount))}</TableCell>
      <TableCell className="text-end font-mono font-bold text-warning-soft-foreground">
        {formatAmount(parseFloat(advance.remainingBalance))}
      </TableCell>
      <TableCell>
        <Badge variant="outline" className="text-[11px]">
          {advance.isOpeningBalance ? t("payroll.openingBalance") : t("payroll.advanceLabel")}
        </Badge>
      </TableCell>
      <TableCell>
        {advance.fullyPaid ? (
          <Badge variant="success">{t("payroll.fullyPaid")}</Badge>
        ) : (
          <Badge variant="outline" className="border-warning text-warning-soft-foreground">
            {t("payroll.outstanding")}
          </Badge>
        )}
      </TableCell>
      <TableCell className="text-sm text-muted-foreground max-w-[180px] truncate">{advance.notes || "—"}</TableCell>
      <TableCell className="text-end">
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
      </TableCell>
    </TableRow>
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
      <Pencil className="h-4 w-4 text-blue-500" />
    </Button>
  );
}
