import { PaidPayrollRunActions } from "./PaidPayrollRunActions";
// Extracted from ./ERPRunPayrollView.tsx to keep that module under the source-size cap.
import { DollarSign, FileSpreadsheet, History, Printer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TabsContent } from "@/components/ui/tabs";
import { useERPRunPayrollViewState } from "./ERPRunPayrollViewSection";
import { EmptyState } from "@/components/ui/page-state";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";
export { ERPRunPayrollViewDialogSection } from "./ERPRunPayrollViewDialogSection";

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
  const { t, tNode } = useModuleTranslation(payrollCatalog);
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
          <div className="border rounded-md overflow-x-auto">
            <Table mobileLayout="cards">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("payroll.date")}</TableHead>
                  <TableHead>{t("payroll.notes")}</TableHead>
                  <TableHead className="text-end">{t("payroll.workers")}</TableHead>
                  <TableHead className="text-end">{t("payroll.totalBaseLabel")}</TableHead>
                  <TableHead className="text-end">{t("payroll.netPayableLabel")}</TableHead>
                  <TableHead>{t("payroll.status")}</TableHead>
                  <TableHead className="text-end">{t("payroll.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payrollRuns.map((run) => (
                  <TableRow key={run.id} data-testid={`row-run-${run.id}`}>
                    <TableCell className="font-medium text-sm">{run.date}</TableCell>
                    <TableCell className="text-sm text-muted-foreground max-w-48 truncate">
                      {run.notes || "—"}
                    </TableCell>
                    <TableCell className="text-end text-sm">{run.itemCount}</TableCell>
                    <TableCell className="text-end text-sm">{formatAmount(parseFloat(run.totalBase))}</TableCell>
                    <TableCell className="text-end font-semibold text-sm">
                      {formatAmount(parseFloat(run.totalNet))}
                    </TableCell>
                    <TableCell>
                      {run.status === "PAID" ? (
                        <Badge variant="success" className="no-default-active-elevate">
                          {tNode("payroll.paidLabel", {
                            value: run.managementCorrection?.revision ? ` ${t("payroll.corrected")}` : "",
                          })}
                        </Badge>
                      ) : (
                        <Badge variant="warning" className="no-default-active-elevate">
                          {t("payroll.draftText")}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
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
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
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
