import { SettledBadge } from "./SettledBadge";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
// Extracted from ./AdvancesTabDialogSection.tsx
import { confirmAction } from "@/components/ConfirmHost";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { TabsContent } from "@/components/ui/tabs";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { useAdvancesTabState } from "./useAdvancesTabState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog, payrollText } from "@/i18n/catalog/payroll";
import { sumRows } from "@/lib/sumRows";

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
  const paging = useClientTablePagination(workerDeductions.length, 100);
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
          <DataTable
            columns={workerDeductionColumns({
              deleteWorkerDeductionMutation,
              formatAmount,
              formatDisplayDate,
              recordChanges,
            })}
            rows={paging.paginate(workerDeductions)}
            totalRows={workerDeductions}
            rowKey={(deduction) => deduction.id}
            emptyMessage={t("payroll.noWorkerDeductions")}
          />
        </div>
      )}
      {!deductionsLoading && (
        <DeductionPager
          total={workerDeductions.length}
          activeDeductionPage={paging.page}
          deductionPages={paging.totalPages}
          setDeductionPage={paging.setPage}
        />
      )}
    </TabsContent>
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

type WorkerDeduction = AdvancesState["workerDeductions"][number];

function workerDeductionColumns(ctx: DeductionRowContext): DataTableColumn<WorkerDeduction>[] {
  const { formatAmount, formatDisplayDate } = ctx;
  return [
    {
      id: "worker",
      header: payrollText("payroll.worker"),
      className: "font-medium",
      cell: (d) => d.workerName || payrollText("payroll.workerLabel", { workerId: String(d.workerId) }),
    },
    {
      id: "date",
      header: payrollText("payroll.date"),
      className: "text-muted-foreground text-sm",
      cell: (d) => (d.deductionDate ? formatDisplayDate(d.deductionDate) : "—"),
    },
    {
      id: "reason",
      header: payrollText("payroll.reason"),
      className: "text-sm text-muted-foreground max-w-[200px] truncate",
      cell: (d) => d.reason || "—",
    },
    {
      id: "amount",
      header: payrollText("payroll.amount"),
      numeric: true,
      className: "font-mono font-bold text-destructive-soft-foreground",
      cell: (d) => formatAmount(parseFloat(d.amount || "0")),
      total: (rows) => formatAmount(sumRows(rows, (d) => d.amount)),
    },
    {
      id: "status",
      header: payrollText("payroll.status"),
      cell: (d) => (
        <SettledBadge
          settled={Boolean(d.applied)}
          done={payrollText("payroll.paid")}
          open={payrollText("payroll.pending")}
        />
      ),
    },
    {
      id: "actions",
      header: payrollText("payroll.actions"),
      align: "end",
      phone: "actions",
      cell: (d) => <DeleteDeductionButton d={d} ctx={ctx} />,
    },
  ];
}

function DeleteDeductionButton({ d, ctx }: { d: WorkerDeduction; ctx: DeductionRowContext }) {
  const { t } = useModuleTranslation(payrollCatalog);
  const { deleteWorkerDeductionMutation, formatAmount, recordChanges } = ctx;
  if (!recordChanges.allowed) return null;
  return (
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
  );
}
