import { FiscalPeriodAccessSection } from "./FiscalPeriodAccessSection";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { fiscalPeriodCatalog } from "@/i18n/catalog/fiscal-period";

export function FiscalPeriodTab(props: FiscalPeriodTabProps) {
  const { t } = useModuleTranslation(fiscalPeriodCatalog);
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
    return <div className="p-6 text-center text-muted-foreground">{t("fiscal-period.pleaseSelectCompany")}</div>;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-2">
        <CalendarRange className="h-5 w-5" />
        <SectionHeading>{t("fiscal-period.fiscalPeriodClosing")}</SectionHeading>
      </div>

      {/* Authorization Warning */}
      <FiscalPeriodAccessSection isAuthorized={isAuthorized} companyId={currentCompanyId} canReopen={canReopen} />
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
        <h3 className="text-lg font-semibold mb-4">{t("fiscal-period.fiscalPeriodClosure")}</h3>
        {isLoadingClosures ? (
          <LoadingState title={t("fiscal-period.loadingClosures")} className="py-8" />
        ) : isClosuresError && closures.length === 0 ? (
          <ErrorState
            onAction={() => void refetchClosures()}
            actionLabel={t("fiscal-period.tryAgain")}
            className="py-8"
          />
        ) : closures.length === 0 ? (
          <EmptyState title={t("fiscal-period.noFiscalPeriods")} className="py-8" />
        ) : (
          <DataTable
            rows={closures}
            rowKey={(closure) => closure.id}
            rowProps={(closure) => ({ "data-testid": `row-closure-${closure.id}` })}
            columns={[
              {
                id: "period",
                header: t("fiscal-period.period2"),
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
                header: t("fiscal-period.closedDate"),
                headerProps: { "data-testid": "header-closed-date" },
                cellProps: (closure) => ({ "data-testid": `text-closed-date-${closure.id}` }),
                cell: (closure) => formatDisplayDate(closure.createdAt),
              },
              {
                id: "income",
                header: t("fiscal-period.totalIncome"),
                headerProps: { "data-testid": "header-total-income" },
                cellProps: (closure) => ({ "data-testid": `text-total-income-${closure.id}` }),
                cell: (closure) => `$${closureAmount(closure.totalIncome)}`,
              },
              {
                id: "expense",
                header: t("fiscal-period.totalExpense"),
                headerProps: { "data-testid": "header-total-expense" },
                cellProps: (closure) => ({ "data-testid": `text-total-expense-${closure.id}` }),
                cell: (closure) => `$${closureAmount(closure.totalExpense)}`,
              },
              {
                id: "net",
                header: t("fiscal-period.netIncome"),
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
                header: t("fiscal-period.status"),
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
                header: t("fiscal-period.notes2"),
                headerProps: { "data-testid": "header-notes" },
                cellProps: (closure) => ({ "data-testid": `text-notes-${closure.id}` }),
                cell: (closure) => closure.notes || "-",
              },
              canReopen && {
                id: "actions",
                header: t("fiscal-period.actions"),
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
                      {t("fiscal-period.reopen")}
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
            <AlertDialogTitle>{t("fiscal-period.reopenFiscalPeriod")}</AlertDialogTitle>
            <AlertDialogDescription className="text-start">
              {t("fiscal-period.reopeningRemoves")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={reopenReason}
            onChange={(event) => setReopenReason(event.target.value)}
            placeholder={t("fiscal-period.reason")}
            data-testid="input-reopen-reason"
          />
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-reopen">{t("fiscal-period.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                if (reopenTarget) reopenPeriodMutation.mutate({ closureId: reopenTarget.id, reason: reopenReason });
              }}
              disabled={!reopenReason.trim() || reopenPeriodMutation.isPending}
              data-testid="button-confirm-reopen"
            >
              {reopenPeriodMutation.isPending ? t("fiscal-period.reopening") : t("fiscal-period.reopenPeriod")}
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
              {t("fiscal-period.confirmFiscalPeriod")}
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-3 text-start">
              <p>{t("fiscal-period.actionCloseFiscal")}</p>
              <p>{t("fiscal-period.afterClosingBooks")}</p>
              {pendingFormData && (
                <ClosingFigures
                  formatDisplayDate={formatDisplayDate}
                  pendingFormData={pendingFormData}
                  selectedAccount={selectedAccount}
                />
              )}
              <p className="text-destructive font-medium">{t("fiscal-period.sureWantProceed")}</p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={closePeriodMutation.isPending} data-testid="button-cancel-close">
              {t("fiscal-period.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmClose}
              disabled={closePeriodMutation.isPending}
              className="bg-destructive hover:bg-destructive/90"
              data-testid="button-confirm-close"
            >
              {closePeriodMutation.isPending ? t("fiscal-period.closing") : t("fiscal-period.yesClosePeriod")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ClosingFigures({
  formatDisplayDate,
  pendingFormData,
  selectedAccount,
}: {
  formatDisplayDate: (date: Date | string) => string;
  pendingFormData: {
    periodStartDate: string;
    periodEndDate: string;
    retainedEarningsAccountId: string;
    notes?: string | undefined;
  };
  selectedAccount: { name: string; code: string } | undefined;
}) {
  const { t, tNode } = useModuleTranslation(fiscalPeriodCatalog);
  return (
    <div className="bg-muted p-4 rounded-lg space-y-2 text-sm">
      <div>
        <span className="font-medium">{t("fiscal-period.period")}</span>{" "}
        {tNode("fiscal-period.to", {
          periodStartDate: formatDisplayDate(pendingFormData.periodStartDate),
          periodEndDate: formatDisplayDate(pendingFormData.periodEndDate),
        })}
      </div>
      <div>
        <span className="font-medium">{t("fiscal-period.retainedEarnings")}</span> {selectedAccount?.name} (
        {selectedAccount?.code})
      </div>
      {pendingFormData.notes && (
        <div>
          <span className="font-medium">{t("fiscal-period.notes")}</span> {pendingFormData.notes}
        </div>
      )}
    </div>
  );
}

function closureAmount(value: string | null | undefined) {
  return formatNumber(parseFloat(value || "0"), { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
