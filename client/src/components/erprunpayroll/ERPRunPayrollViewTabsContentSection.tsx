import type { PayrollRun } from "@/components/erprunpayroll/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { PaidPayrollRunActions } from "./PaidPayrollRunActions";
// Extracted from ./ERPRunPayrollView.tsx to keep that module under the source-size cap.
import { DollarSign, FileSpreadsheet, History, Printer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/data-table";

import { TabsContent } from "@/components/ui/tabs";
import { useERPRunPayrollViewState } from "./ERPRunPayrollViewSection";
import { EmptyState } from "@/components/ui/page-state";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog, PayrollMessage } from "@/i18n/catalog/payroll";
import { sumRows } from "@/lib/sumRows";
export { ERPRunPayrollViewDialogSection } from "./ERPRunPayrollViewDialogSection";

const DATE_TO_WORKERS_COLUMNS: DataTableColumn<PayrollRun>[] = [
  {
    id: "date",
    header: <PayrollMessage k="payroll.date" />,
    className: "font-medium text-sm",
    cell: (run) => run.date,
  },
  {
    id: "notes",
    header: <PayrollMessage k="payroll.notes" />,
    className: "text-sm text-muted-foreground max-w-48 truncate",
    cell: (run) => run.notes || "—",
  },
  {
    id: "workers",
    header: <PayrollMessage k="payroll.workers" />,
    align: "end",
    className: "text-sm",
    cell: (run) => run.itemCount,
  },
];

const STATUS_COLUMN: DataTableColumn<PayrollRun> = {
  id: "status",
  header: <PayrollMessage k="payroll.status" />,
  cell: (run) =>
    run.status === "PAID" ? (
      <Badge variant="success" className="no-default-active-elevate">
        <PayrollMessage
          k="payroll.paidLabel"
          params={{
            value: run.managementCorrection?.revision ? (
              <>
                {" "}
                <PayrollMessage k="payroll.corrected" />
              </>
            ) : (
              ""
            ),
          }}
        />
      </Badge>
    ) : (
      <Badge variant="warning" className="no-default-active-elevate">
        <PayrollMessage k="payroll.draftText" />
      </Badge>
    ),
};

type FormatAmount = (value: number) => string;

const amountColumns = (formatAmount: FormatAmount): DataTableColumn<PayrollRun>[] => [
  {
    id: "totalBase",
    header: <PayrollMessage k="payroll.totalBaseLabel" />,
    align: "end",
    className: "text-sm",
    cell: (run) => formatAmount(parseFloat(run.totalBase)),
    total: (rows) => formatAmount(sumRows(rows, (run) => run.totalBase)),
  },
  {
    id: "netPayable",
    header: <PayrollMessage k="payroll.netPayableLabel" />,
    align: "end",
    className: "font-semibold text-sm",
    cell: (run) => formatAmount(parseFloat(run.totalNet)),
    total: (rows) => formatAmount(sumRows(rows, (run) => run.totalNet)),
  },
];

export function ERPRunPayrollViewTabsContentSection({
  canChangeExistingRecords,
  cashAccounts,
  exportRunExcel,
  formatAmount,
  payrollRuns,
  printRun,
  runsLoading,
  setDeleteRunId,
  setPayAccountId,
  setPayDialogRun,
  setUndoRunId,
}: Pick<
  ReturnType<typeof useERPRunPayrollViewState>,
  | "canChangeExistingRecords"
  | "cashAccounts"
  | "exportRunExcel"
  | "formatAmount"
  | "payrollRuns"
  | "printRun"
  | "runsLoading"
  | "setDeleteRunId"
  | "setPayAccountId"
  | "setPayDialogRun"
  | "setUndoRunId"
>) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <TabsContent value="history" className="mt-4">
      {runsLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-md" />
          ))}
        </div>
      ) : payrollRuns.length === 0 ? (
        <NoPayrollRunsYetSection />
      ) : (
        <>
          <DataTable
            columns={[
              ...DATE_TO_WORKERS_COLUMNS,
              ...amountColumns(formatAmount),
              STATUS_COLUMN,
              {
                id: "actions",
                header: t("payroll.actions"),
                headerClassName: "text-end",
                phone: "actions",
                cell: (run) => (
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => printRun(run)}
                      title={t("payroll.printPdf")}
                      data-testid={`button-print-run-${run.id}`}
                    >
                      <Printer className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={voidAsync(() => exportRunExcel(run))}
                      title={t("payroll.exportExcel")}
                      data-testid={`button-excel-run-${run.id}`}
                    >
                      <FileSpreadsheet className="h-4 w-4" />
                    </Button>
                    {canChangeExistingRecords && run.status === "DRAFT" && (
                      <>
                        <Button
                          size="sm"
                          onClick={() => {
                            setPayDialogRun(run);
                            setPayAccountId("");
                          }}
                          data-testid={`button-pay-run-${run.id}`}
                        >
                          <DollarSign className="h-3.5 w-3.5 me-1" />
                          {t("payroll.pay")}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeleteRunId(run.id)}
                          className="text-destructive"
                          title={t("payroll.deleteDraftLabel")}
                          data-testid={`button-delete-run-${run.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                    <PaidPayrollRunActions
                      run={run}
                      canChangeExistingRecords={canChangeExistingRecords}
                      cashAccounts={cashAccounts}
                      setUndoRunId={setUndoRunId}
                    />
                  </div>
                ),
              },
            ]}
            rows={payrollRuns}
            rowKey={(run) => run.id}
            rowProps={(run) => ({ "data-testid": `row-run-${run.id}` })}
          />
        </>
      )}
    </TabsContent>
  );
}

function NoPayrollRunsYetSection() {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <EmptyState
      icon={History}
      title={t("payroll.noPayrollRunsYet")}
      description={t("payroll.selectWorkersRun")}
      className="py-20"
    />
  );
}
