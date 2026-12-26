import type { CashAccount } from "@/pages/factory/factoryadvancestab/types";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
/**
 * PostAccountingPreviewDialog — extracted from AdvancesView.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { useAdvancesModel } from "../advances/useAdvancesModel";

type AdvancesModel = ReturnType<typeof useAdvancesModel>;
import { Fragment } from "react";
import { BookOpen, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";

export function PostAccountingPreviewDialog({
  cashAccounts,
  formatDate,
  postAccountingMutation,
  postAccountingOpen,
  postCashAccountId,
  setPostAccountingOpen,
  setPostCashAccountId,
  unvouchered,
  unvoucheredLoading,
  unvoucheredFailed,
  refetchUnvouchered,
}: {
  cashAccounts: AdvancesModel["cashAccounts"];
  formatDate: AdvancesModel["formatDate"];
  postAccountingMutation: AdvancesModel["postAccountingMutation"];
  postAccountingOpen: AdvancesModel["postAccountingOpen"];
  postCashAccountId: AdvancesModel["postCashAccountId"];
  setPostAccountingOpen: AdvancesModel["setPostAccountingOpen"];
  setPostCashAccountId: AdvancesModel["setPostCashAccountId"];
  unvouchered: AdvancesModel["unvouchered"];
  unvoucheredLoading: AdvancesModel["unvoucheredLoading"];
  unvoucheredFailed: AdvancesModel["unvoucheredFailed"];
  refetchUnvouchered: AdvancesModel["refetchUnvouchered"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const fmt = useDisplayUsdFormatter();
  return (
    <Dialog
      open={postAccountingOpen}
      onOpenChange={(open) => {
        setPostAccountingOpen(open);
        if (!open) setPostCashAccountId("");
      }}
    >
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("factory-payroll.postAccountingForOld")}</DialogTitle>
          <DialogDescription>{t("factory-payroll.createsAPaymentVoucher")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <CreditAccountField
            cashAccounts={cashAccounts}
            postCashAccountId={postCashAccountId}
            setPostCashAccountId={setPostCashAccountId}
          />

          {unvoucheredLoading ? (
            <LoadingState className="py-6" />
          ) : unvoucheredFailed ? (
            <ErrorState onAction={() => void refetchUnvouchered()} actionLabel={t("factory-payroll.tryAgain")} />
          ) : !unvouchered?.length ? (
            <EmptyState
              icon={BookOpen}
              title={t("factory-payroll.noUnvoucheredAdvancesFound")}
              description={t("factory-payroll.allAdvancesAlreadyHave")}
              className="py-8"
            />
          ) : (
            (() => {
              const selectedAcct = (cashAccounts || []).find((a) => String(a.id) === postCashAccountId);
              const grandTotal = unvouchered.reduce((sum, advance) => sum + parseFloat(advance.amount || "0"), 0);
              const grouped: Record<string, typeof unvouchered> = {};
              for (const adv of unvouchered) {
                const key = adv.workerName || factoryPayrollText("factory-payroll.worker3", { id: adv.workerId });
                if (!grouped[key]) grouped[key] = [];
                grouped[key].push(adv);
              }

              return (
                <div className="space-y-4">
                  <AdvancesToPostSection
                    unvouchered={unvouchered}
                    fmt={fmt}
                    grandTotal={grandTotal}
                    selectedAcct={selectedAcct}
                  />

                  <div className="border rounded-md overflow-hidden">
                    <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-4 px-4 py-2 text-xs font-medium text-muted-foreground bg-muted/20">
                      <span>{t("factory-payroll.workerDate")}</span>
                      <span className="text-end">{t("factory-payroll.type")}</span>
                      <span className="text-end text-blue-600 dark:text-blue-400">
                        {t("factory-payroll.drAdvances")}
                      </span>
                      <span className="text-end text-warning-soft-foreground">
                        CR {selectedAcct?.name ?? t("factory-payroll.cash")}
                      </span>
                    </div>
                    <div className="divide-y max-h-56 overflow-y-auto">
                      {Object.entries(grouped).map(([workerName, advs]) => (
                        <Fragment key={workerName}>
                          <div className="px-4 py-1.5 bg-muted/30 text-xs font-semibold text-muted-foreground flex justify-between">
                            <span>{workerName}</span>
                            <span className="font-mono">
                              {fmt(advs.reduce((sum, advance) => sum + parseFloat(advance.amount || "0"), 0))}
                            </span>
                          </div>
                          {advs.map((adv) => (
                            <div
                              key={adv.id}
                              className="grid grid-cols-[1fr_auto_auto_auto] gap-x-4 px-4 py-2 text-sm items-center"
                              data-testid={`row-unvouchered-${adv.id}`}
                            >
                              <span className="text-muted-foreground text-xs">{formatDate(adv.advanceDate)}</span>
                              <Badge variant="outline" className="text-xs">
                                {adv.repaymentType === "manual_repayment"
                                  ? t("factory-payroll.loan")
                                  : t("factory-payroll.salaryDed")}
                              </Badge>
                              <span className="font-mono text-end text-blue-700 dark:text-blue-400">
                                {fmt(adv.amount)}
                              </span>
                              <span className="font-mono text-end text-warning-soft-foreground">{fmt(adv.amount)}</span>
                            </div>
                          ))}
                        </Fragment>
                      ))}
                    </div>
                    <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-4 px-4 py-2 text-sm font-bold bg-muted/20 border-t">
                      <span>{t("factory-payroll.total")}</span>
                      <span></span>
                      <span className="font-mono text-end text-blue-700 dark:text-blue-400">{fmt(grandTotal)}</span>
                      <span className="font-mono text-end text-warning-soft-foreground">{fmt(grandTotal)}</span>
                    </div>
                  </div>

                  {!postCashAccountId && (
                    <p className="text-xs text-muted-foreground text-center">
                      {t("factory-payroll.selectACashAccount")}
                    </p>
                  )}
                </div>
              );
            })()
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              setPostAccountingOpen(false);
              setPostCashAccountId("");
            }}
            data-testid="button-cancel-post-accounting"
          >
            {t("factory-payroll.cancel")}
          </Button>
          <Button
            onClick={() => {
              if (!postCashAccountId || !unvouchered?.length) return;
              postAccountingMutation.mutate({ cashAccountId: parseInt(postCashAccountId) });
            }}
            disabled={!postCashAccountId || !unvouchered?.length || postAccountingMutation.isPending}
            data-testid="button-confirm-post-accounting"
          >
            {postAccountingMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
                {t("factory-payroll.posting")}
              </>
            ) : (
              confirmPostText(unvouchered ?? [], fmt)
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreditAccountField({
  cashAccounts,
  postCashAccountId,
  setPostCashAccountId,
}: Pick<
  Parameters<typeof PostAccountingPreviewDialog>[0],
  "cashAccounts" | "postCashAccountId" | "setPostCashAccountId"
>) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="space-y-2">
      <Label>
        {t("factory-payroll.cashAccountToCredit")} <span className="text-destructive">*</span>
      </Label>
      <UnifiedAccountPicker
        options={(cashAccounts || []).map((account) => ({ value: String(account.id), name: account.name }))}
        value={postCashAccountId}
        onChange={setPostCashAccountId}
        placeholder={t("factory-payroll.selectCashAccount2")}
        testId={"select-post-cash-account"}
      />
    </div>
  );
}

function AdvancesToPostSection({
  unvouchered,
  fmt,
  grandTotal,
  selectedAcct,
}: {
  unvouchered: NonNullable<AdvancesModel["unvouchered"]>;
  fmt: ReturnType<typeof useDisplayUsdFormatter>;
  grandTotal: number;
  selectedAcct: CashAccount | undefined;
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
      <div className="rounded-md bg-muted/40 px-3 py-2 text-center">
        <p className="text-xs text-muted-foreground mb-1">{t("factory-payroll.advancesToPost")}</p>
        <p className="font-bold">{unvouchered.length}</p>
      </div>
      <div className="rounded-md bg-blue-50 dark:bg-blue-900/20 px-3 py-2 text-center">
        <p className="text-xs text-muted-foreground mb-1">{t("factory-payroll.drFactoryAdvances")}</p>
        <p className="font-bold font-mono text-blue-700 dark:text-blue-400">{fmt(grandTotal)}</p>
      </div>
      <div className="rounded-md bg-warning-soft px-3 py-2 text-center">
        <p className="text-xs text-muted-foreground mb-1">
          CR {selectedAcct ? selectedAcct.name : t("factory-payroll.cashAccount")}
        </p>
        <p className="font-bold font-mono text-warning-soft-foreground">{fmt(grandTotal)}</p>
      </div>
    </div>
  );
}

function confirmPostText(entries: NonNullable<AdvancesModel["unvouchered"]>, formatAmount: (amount: number) => string) {
  const total = entries.reduce((sum, advance) => sum + parseFloat(advance.amount || "0"), 0);
  return factoryPayrollText("factory-payroll.confirmPostEntries", {
    total: formatAmount(total),
    count: entries.length,
  });
}
