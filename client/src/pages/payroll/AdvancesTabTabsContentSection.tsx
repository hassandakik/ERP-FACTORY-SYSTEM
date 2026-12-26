import { useState } from "react";
// Extracted from ./AdvancesTabDialogSection.tsx
import { confirmAction } from "@/components/ConfirmHost";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TabsContent } from "@/components/ui/tabs";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { useAdvancesTabState } from "./useAdvancesTabState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

export function AdvancesTabTabsContentSection({
  deductionsLoading,
  deleteWorkerDeductionMutation,
  formatAmount,
  formatDisplayDate,
  recordChanges,
  setAddWorkerDeductionDialogOpen,
  workerDeductions,
}: Pick<
  ReturnType<typeof useAdvancesTabState>,
  | "deductionsLoading"
  | "deleteWorkerDeductionMutation"
  | "formatAmount"
  | "formatDisplayDate"
  | "recordChanges"
  | "setAddWorkerDeductionDialogOpen"
  | "workerDeductions"
>) {
  const { t } = useModuleTranslation(payrollCatalog);
  const [deductionPage, setDeductionPage] = useState(1);
  const deductionPages = Math.max(1, Math.ceil(workerDeductions.length / 100));
  const activeDeductionPage = Math.min(deductionPage, deductionPages);
  return (
    <TabsContent value="worker-deductions" className="pt-4 space-y-4">
      {recordChanges.allowed && (
        <div className="flex justify-end">
          <Button onClick={() => setAddWorkerDeductionDialogOpen(true)} data-testid="button-add-worker-deduction">
            <Plus className="me-2 h-4 w-4" />
            {t("payroll.addDeduction")}
          </Button>
        </div>
      )}
      {deductionsLoading ? (
        <div className="flex items-center justify-center p-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="border rounded-md">
          <Table mobileLayout="cards">
            <WorkerTableHeader />
            <TableBody>
              {workerDeductions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    {t("payroll.noWorkerDeductions")}
                  </TableCell>
                </TableRow>
              ) : (
                workerDeductions
                  .slice((activeDeductionPage - 1) * 100, activeDeductionPage * 100)
                  .map((d) => (
                    <WorkerDeductionRow
                      key={d.id}
                      d={d}
                      ctx={{ deleteWorkerDeductionMutation, formatAmount, formatDisplayDate, recordChanges }}
                    />
                  ))
              )}
            </TableBody>
          </Table>
        </div>
      )}
      {!deductionsLoading && (
        <DeductionPager
          total={workerDeductions.length}
          activeDeductionPage={activeDeductionPage}
          deductionPages={deductionPages}
          setDeductionPage={setDeductionPage}
        />
      )}
    </TabsContent>
  );
}

function WorkerTableHeader() {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <TableHeader>
      <TableRow>
        <TableHead>{t("payroll.worker")}</TableHead>
        <TableHead>{t("payroll.date")}</TableHead>
        <TableHead>{t("payroll.reason")}</TableHead>
        <TableHead className="text-end">{t("payroll.amount")}</TableHead>
        <TableHead>{t("payroll.status")}</TableHead>
        <TableHead className="text-end">{t("payroll.actions")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function DeductionPager({
  total,
  activeDeductionPage,
  deductionPages,
  setDeductionPage,
}: {
  total: number;
  activeDeductionPage: number;
  deductionPages: number;
  setDeductionPage: (page: number) => void;
}) {
  const { t, tNode } = useModuleTranslation(payrollCatalog);
  return (
    <div className="flex flex-wrap justify-between items-center gap-2 text-xs text-muted-foreground">
      <span>{tNode("payroll.deductionsPage", { total, activeDeductionPage, deductionPages })}</span>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={activeDeductionPage <= 1}
          onClick={() => setDeductionPage(activeDeductionPage - 1)}
        >
          {t("payroll.previous")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={activeDeductionPage >= deductionPages}
          onClick={() => setDeductionPage(activeDeductionPage + 1)}
        >
          {t("payroll.next")}
        </Button>
      </div>
    </div>
  );
}

type AdvancesState = ReturnType<typeof useAdvancesTabState>;
type DeductionRowContext = Pick<
  AdvancesState,
  "deleteWorkerDeductionMutation" | "formatAmount" | "formatDisplayDate" | "recordChanges"
>;

function WorkerDeductionRow({ d, ctx }: { d: AdvancesState["workerDeductions"][number]; ctx: DeductionRowContext }) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { deleteWorkerDeductionMutation, formatAmount, formatDisplayDate, recordChanges } = ctx;
  return (
    <TableRow>
      <TableCell>
        <span className="font-medium">
          {d.workerName || t("payroll.workerLabel", { workerId: String(d.workerId) })}
        </span>
      </TableCell>
      <TableCell className="text-muted-foreground text-sm">
        {d.deductionDate ? formatDisplayDate(d.deductionDate) : "—"}
      </TableCell>
      <TableCell className="text-sm text-muted-foreground max-w-[200px] truncate">{d.reason || "—"}</TableCell>
      <TableCell className="text-end font-mono font-bold text-destructive-soft-foreground">
        {formatAmount(parseFloat(d.amount || "0"))}
      </TableCell>
      <TableCell>
        {d.applied ? (
          <Badge variant="success">{t("payroll.paid")}</Badge>
        ) : (
          <Badge variant="outline" className="border-warning text-warning-soft-foreground">
            {t("payroll.pending")}
          </Badge>
        )}
      </TableCell>
      <TableCell className="text-end">
        {recordChanges.allowed && (
          <Button
            aria-label={t("payroll.delete")}
            size="icon"
            variant="ghost"
            className="text-destructive"
            disabled={deleteWorkerDeductionMutation.isPending}
            onClick={voidAsync(async () => {
              if (
                await confirmAction({
                  title: t("payroll.deleteThisDeductionOf", {
                    amount: String(formatAmount(parseFloat(d.amount || "0"))),
                    workerName: String(d.workerName || t("payroll.thisWorker")),
                  }),
                  tone: "destructive",
                })
              ) {
                deleteWorkerDeductionMutation.mutate({ workerId: d.workerId, deductionId: d.id });
              }
            })}
            data-testid={`button-delete-deduction-${d.id}`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}
