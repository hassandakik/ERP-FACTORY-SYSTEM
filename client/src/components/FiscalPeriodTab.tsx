import { ManagementPeriodLockCard } from "./ManagementPeriodLockCard";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DataTable } from "@/components/ui/data-table";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CalendarRange, AlertTriangle, CheckCircle } from "lucide-react";
import {
  FiscalPeriodTabCardSection,
  useFiscalPeriodTabState,
  type FiscalPeriodTabProps,
} from "./useFiscalPeriodTabState";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { formatNumber } from "@/lib/format/numbers";
import { SectionHeading } from "@/components/ui/section-heading";

export function FiscalPeriodTab(props: FiscalPeriodTabProps) {
  const {
    refetchClosures,
    isClosuresError,
    canReopen,
    closePeriodMutation,
    closures,
    currentCompanyId,
    equityAccounts,
    form,
    formatDisplayDate,
    handleConfirmClose,
    handleFormSubmit,
    isAuthorized,
    isConfirmDialogOpen,
    isLoadingAccounts,
    isLoadingClosures,
    pendingFormData,
    reopenPeriodMutation,
    reopenReason,
    reopenTarget,
    selectedAccount,
    setIsConfirmDialogOpen,
    setReopenReason,
    setReopenTarget,
  } = useFiscalPeriodTabState(props);

  if (!currentCompanyId) {
    return (
      <div className="p-6 text-center text-muted-foreground">Please select a company to manage fiscal periods.</div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-2">
        <CalendarRange className="h-5 w-5" />
        <SectionHeading>Fiscal Period Closing</SectionHeading>
      </div>

      {/* Authorization Warning */}
      {!isAuthorized && (
        <Card className="p-4 border-warning-soft-border bg-warning-soft">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-warning-soft-foreground mt-0.5" />
            <div>
              <p className="font-medium text-warning-soft-foreground">Read-Only Access</p>
              <p className="text-sm text-warning-soft-foreground">
                Only Admins and Owners can close fiscal periods. You can view the closure history below.
              </p>
            </div>
          </div>
        </Card>
      )}

      {isAuthorized && (
        <ManagementPeriodLockCard key={currentCompanyId} companyId={currentCompanyId} canReopen={canReopen} />
      )}
      {/* Close Period Form */}
      <FiscalPeriodTabCardSection
        closePeriodMutation={closePeriodMutation}
        equityAccounts={equityAccounts}
        form={form}
        handleFormSubmit={handleFormSubmit}
        isAuthorized={isAuthorized}
        isLoadingAccounts={isLoadingAccounts}
      />

      {/* Closure History */}
      <Card className="p-6">
        <h3 className="text-lg font-semibold mb-4">Fiscal Period Closure History</h3>
        {isLoadingClosures ? (
          <LoadingState title="Loading closures..." className="py-8" />
        ) : isClosuresError && closures.length === 0 ? (
          <ErrorState onAction={() => void refetchClosures()} actionLabel="Try again" className="py-8" />
        ) : closures.length === 0 ? (
          <EmptyState title="No fiscal periods have been closed yet." className="py-8" />
        ) : (
          <DataTable
            rows={closures}
            rowKey={(closure) => closure.id}
            rowProps={(closure) => ({ "data-testid": `row-closure-${closure.id}` })}
            columns={[
              {
                id: "period",
                header: "Period",
                phone: "title",
                headerProps: { "data-testid": "header-period" },
                cellProps: (closure) => ({ "data-testid": `text-period-${closure.id}` }),
                cell: (closure) => (
                  <>
                    {formatDisplayDate(closure.periodStartDate)} - {formatDisplayDate(closure.periodEndDate)}
                  </>
                ),
              },
              {
                id: "closed",
                header: "Closed Date",
                headerProps: { "data-testid": "header-closed-date" },
                cellProps: (closure) => ({ "data-testid": `text-closed-date-${closure.id}` }),
                cell: (closure) => formatDisplayDate(closure.createdAt),
              },
              {
                id: "income",
                header: "Total Income",
                headerProps: { "data-testid": "header-total-income" },
                cellProps: (closure) => ({ "data-testid": `text-total-income-${closure.id}` }),
                cell: (closure) => `$${closureAmount(closure.totalIncome)}`,
              },
              {
                id: "expense",
                header: "Total Expense",
                headerProps: { "data-testid": "header-total-expense" },
                cellProps: (closure) => ({ "data-testid": `text-total-expense-${closure.id}` }),
                cell: (closure) => `$${closureAmount(closure.totalExpense)}`,
              },
              {
                id: "net",
                header: "Net Income",
                headerProps: { "data-testid": "header-net-income" },
                cellProps: (closure) => ({ "data-testid": `text-net-income-${closure.id}` }),
                className: (closure) =>
                  parseFloat(closure.netIncome || "0") > 0
                    ? "text-success-soft-foreground"
                    : "text-destructive-soft-foreground",
                cell: (closure) =>
                  `${parseFloat(closure.netIncome || "0") > 0 ? "+" : ""}$${closureAmount(closure.netIncome)}`,
              },
              {
                id: "status",
                header: "Status",
                headerProps: { "data-testid": "header-status" },
                cellProps: (closure) => ({ "data-testid": `text-status-${closure.id}` }),
                cell: (closure) => (
                  <Badge
                    variant="outline"
                    className="bg-success-soft text-success-soft-foreground border-success-soft-border"
                  >
                    <CheckCircle className="h-3 w-3 me-1" />
                    {closure.status}
                  </Badge>
                ),
              },
              {
                id: "notes",
                header: "Notes",
                headerProps: { "data-testid": "header-notes" },
                cellProps: (closure) => ({ "data-testid": `text-notes-${closure.id}` }),
                cell: (closure) => closure.notes || "-",
              },
              canReopen && {
                id: "actions",
                header: "Actions",
                phone: "actions",
                headerProps: { "data-testid": "header-actions" },
                cell: (closure, index) =>
                  index === 0 ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setReopenTarget(closure)}
                      data-testid={`button-reopen-${closure.id}`}
                    >
                      Reopen
                    </Button>
                  ) : null,
              },
            ]}
          />
        )}
      </Card>

      <AlertDialog
        open={reopenTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setReopenTarget(null);
            setReopenReason("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reopen fiscal period</AlertDialogTitle>
            <AlertDialogDescription className="text-start">
              Reopening removes the closing journal, restores the income and expense opening balances, and unlocks the
              books for this period. Enter a reason; it is recorded in the audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={reopenReason}
            onChange={(event) => setReopenReason(event.target.value)}
            placeholder="Reason"
            data-testid="input-reopen-reason"
          />
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-reopen">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                if (reopenTarget) reopenPeriodMutation.mutate({ closureId: reopenTarget.id, reason: reopenReason });
              }}
              disabled={!reopenReason.trim() || reopenPeriodMutation.isPending}
              data-testid="button-confirm-reopen"
            >
              {reopenPeriodMutation.isPending ? "Reopening..." : "Reopen period"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirmation Dialog */}
      <AlertDialog open={isConfirmDialogOpen} onOpenChange={setIsConfirmDialogOpen}>
        <AlertDialogContent data-testid="dialog-confirm-close">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-warning-soft-foreground" />
              Confirm Fiscal Period Closing
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-3 text-start">
              <p>
                This action will close the fiscal period and create closing vouchers that transfer all Income and
                Expense account balances to Retained Earnings. This operation cannot be undone.
              </p>
              <p>
                After closing, the books are locked through the period end date: no voucher dated on or before it can be
                created, edited or deleted. Corrections must be posted in a later, open period.
              </p>
              {pendingFormData && (
                <div className="bg-muted p-4 rounded-lg space-y-2 text-sm">
                  <div>
                    <span className="font-medium">Period:</span> {formatDisplayDate(pendingFormData.periodStartDate)} to{" "}
                    {formatDisplayDate(pendingFormData.periodEndDate)}
                  </div>
                  <div>
                    <span className="font-medium">Retained Earnings Account:</span> {selectedAccount?.name} (
                    {selectedAccount?.code})
                  </div>
                  {pendingFormData.notes && (
                    <div>
                      <span className="font-medium">Notes:</span> {pendingFormData.notes}
                    </div>
                  )}
                </div>
              )}
              <p className="text-destructive font-medium">Are you sure you want to proceed?</p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={closePeriodMutation.isPending} data-testid="button-cancel-close">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmClose}
              disabled={closePeriodMutation.isPending}
              className="bg-destructive hover:bg-destructive/90"
              data-testid="button-confirm-close"
            >
              {closePeriodMutation.isPending ? "Closing..." : "Yes, Close Period"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function closureAmount(value: string | null | undefined) {
  return formatNumber(parseFloat(value || "0"), { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
