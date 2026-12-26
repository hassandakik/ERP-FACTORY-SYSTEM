import { interfaceLocale } from "@/lib/format/formatSettings";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
/**
 * RepayByMonthDialog — extracted from AdvancesView.tsx during the Phase 4 split.
 *
 * Props are the parent-scope bindings the block referenced; they were
 * discovered from compiler errors rather than guessed.
 */
import type { useAdvancesModel } from "../advances/useAdvancesModel";

type AdvancesModel = ReturnType<typeof useAdvancesModel>;
import { Loader2, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type { AdvanceRecord } from "../types";
import { ViewUsdText } from "@/components/ViewUsd";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function RepayByMonthDialog({
  advances,
  cashAccounts,
  repayByMonthExpanded,
  repayByMonthForm,
  repayByMonthMutation,
  repayByMonthOpen,
  repayingMonth,
  setConfirmRepay,
  setRepayByMonthExpanded,
  setRepayByMonthForm,
  setRepayByMonthOpen,
  setRepayingMonth,
}: {
  advances: AdvancesModel["advances"];
  cashAccounts: AdvancesModel["cashAccounts"];
  repayByMonthExpanded: AdvancesModel["repayByMonthExpanded"];
  repayByMonthForm: AdvancesModel["repayByMonthForm"];
  repayByMonthMutation: AdvancesModel["repayByMonthMutation"];
  repayByMonthOpen: AdvancesModel["repayByMonthOpen"];
  repayingMonth: AdvancesModel["repayingMonth"];
  setConfirmRepay: AdvancesModel["setConfirmRepay"];
  setRepayByMonthExpanded: AdvancesModel["setRepayByMonthExpanded"];
  setRepayByMonthForm: AdvancesModel["setRepayByMonthForm"];
  setRepayByMonthOpen: AdvancesModel["setRepayByMonthOpen"];
  setRepayingMonth: AdvancesModel["setRepayingMonth"];
}) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Dialog
      open={repayByMonthOpen}
      onOpenChange={(open) => {
        if (!open) {
          setRepayByMonthExpanded(new Set());
          setRepayingMonth(null);
        }
        setRepayByMonthOpen(open);
      }}
    >
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <RepayByMonthHeader />

        {/* Shared repayment fields */}
        <RepaymentDateSection
          repayByMonthForm={repayByMonthForm}
          setRepayByMonthForm={setRepayByMonthForm}
          cashAccounts={cashAccounts}
        />

        {/* Month groups derived from advances data */}
        {(() => {
          const allOutstanding = (advances || []).filter((a) => !a.fullyPaid);

          if (allOutstanding.length === 0) {
            return (
              <div className="py-8 text-center text-muted-foreground text-sm">
                {t("factory-payroll.noOutstandingAdvancesTo")}
              </div>
            );
          }

          // Group by YYYY-MM
          const groups = new Map<string, AdvanceRecord[]>();
          for (const a of allOutstanding) {
            const key = (a.advanceDate || "").substring(0, 7);
            if (!key) continue;
            const list = groups.get(key) || [];
            list.push(a);
            groups.set(key, list);
          }

          const sortedKeys = [...groups.keys()].sort().reverse();

          return (
            <div className="space-y-3">
              {sortedKeys.map((monthKey) => {
                const items = groups.get(monthKey) ?? [];
                const total = items.reduce((s, a) => s + parseFloat(a.remainingBalance || "0"), 0);
                const [year, mon] = monthKey.split("-");
                const monthLabel = new Date(parseInt(year), parseInt(mon) - 1, 1).toLocaleString(interfaceLocale(), {
                  month: "long",
                  year: "numeric",
                });
                const isExpanded = repayByMonthExpanded.has(monthKey);
                const isPending = repayingMonth === monthKey && repayByMonthMutation.isPending;

                return (
                  <div key={monthKey} className="border rounded-md overflow-hidden">
                    {/* Month header row */}
                    <div
                      className="flex items-center justify-between px-4 py-3 bg-muted/40 cursor-pointer hover-elevate"
                      {...activationProps(
                        () =>
                          setRepayByMonthExpanded((prev) => {
                            const next = new Set(prev);
                            if (next.has(monthKey)) next.delete(monthKey);
                            else next.add(monthKey);
                            return next;
                          }),
                        { role: null }
                      )}
                      data-testid={`row-rbm-month-${monthKey}`}
                    >
                      <div className="flex items-center gap-2">
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />
                        )}
                        <span className="font-semibold">{monthLabel}</span>
                        <Badge variant="outline" className="text-xs">
                          {tNode("factory-payroll.advances2", { count: items.length })}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-3">
                        <ViewUsdText className="font-mono font-bold text-warning-soft-foreground" value={total} />
                        <Button
                          size="sm"
                          disabled={
                            !repayByMonthForm.cashAccountId ||
                            !repayByMonthForm.repaymentDate ||
                            isPending ||
                            repayByMonthMutation.isPending
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmRepay({ monthKey, monthLabel, items, total });
                          }}
                          data-testid={`button-rbm-repay-${monthKey}`}
                        >
                          {isPending ? (
                            <>
                              <Loader2 className="h-3 w-3 me-1 animate-spin" />
                              {t("factory-payroll.repaying")}
                            </>
                          ) : (
                            <>
                              {tNode("factory-payroll.repayAllIn", {
                                value: new Date(parseInt(year), parseInt(mon) - 1, 1).toLocaleString(
                                  interfaceLocale(),
                                  {
                                    month: "long",
                                  }
                                ),
                              })}
                            </>
                          )}
                        </Button>
                      </div>
                    </div>

                    {/* Expanded worker rows */}
                    {isExpanded && <RepayByMonthAdvanceRows items={items} total={total} />}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* Hint when date or account not set */}
        {(!repayByMonthForm.repaymentDate || !repayByMonthForm.cashAccountId) && (
          <p className="text-xs text-muted-foreground text-center pb-1">
            {!repayByMonthForm.repaymentDate && !repayByMonthForm.cashAccountId
              ? t("factory-payroll.setARepaymentDate")
              : !repayByMonthForm.repaymentDate
                ? t("factory-payroll.setARepaymentDate2")
                : t("factory-payroll.selectACashAccount2")}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => setRepayByMonthOpen(false)} data-testid="button-rbm-close">
            {t("factory-payroll.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RepaymentDateSection({
  repayByMonthForm,
  setRepayByMonthForm,
  cashAccounts,
}: {
  repayByMonthForm: AdvancesModel["repayByMonthForm"];
  setRepayByMonthForm: AdvancesModel["setRepayByMonthForm"];
  cashAccounts: AdvancesModel["cashAccounts"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
      <div className="space-y-2">
        <Label htmlFor="repay-by-month-date">{t("factory-payroll.repaymentDate")}</Label>
        <Input
          id="repay-by-month-date"
          type="date"
          value={repayByMonthForm.repaymentDate}
          onChange={(e) => setRepayByMonthForm((p) => ({ ...p, repaymentDate: e.target.value }))}
          data-testid="input-rbm-repayment-date"
        />
      </div>
      <div className="space-y-2">
        <Label>
          {t("factory-payroll.cashAccount")} <span className="text-destructive">*</span>
        </Label>
        <UnifiedAccountPicker
          options={(cashAccounts || []).map((account) => ({ value: String(account.id), name: account.name }))}
          value={repayByMonthForm.cashAccountId}
          onChange={(v) => setRepayByMonthForm((p) => ({ ...p, cashAccountId: v }))}
          placeholder={t("factory-payroll.selectCashAccount2")}
          testId={"select-rbm-cash-account"}
        />
      </div>
    </div>
  );
}

function RepayByMonthHeader() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{t("factory-payroll.repayByMonth")}</DialogTitle>
      <DialogDescription>{t("factory-payroll.bulkRepayAllOutstanding")}</DialogDescription>
    </DialogHeader>
  );
}

function RepayByMonthAdvanceRows({ items, total }: { items: AdvanceRecord[]; total: number }) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="divide-y">
      <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 px-4 py-1 text-xs font-medium text-muted-foreground bg-muted/20">
        <span>{t("factory-payroll.worker")}</span>
        <span className="text-end">{t("factory-payroll.original2")}</span>
        <span className="text-end">{t("factory-payroll.remaining2")}</span>
      </div>
      {items.map((adv) => (
        <div
          key={adv.id}
          className="grid grid-cols-[1fr_auto_auto] gap-x-4 px-4 py-2 text-sm"
          data-testid={`row-rbm-advance-${adv.id}`}
        >
          <span className="font-medium">{adv.workerName}</span>
          <ViewUsdText className="font-mono text-end text-muted-foreground" value={adv.amount} />
          <ViewUsdText
            className="font-mono text-end font-semibold text-warning-soft-foreground"
            value={adv.remainingBalance}
          />
        </div>
      ))}
      <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 px-4 py-2 text-sm bg-muted/20">
        <span className="font-semibold text-muted-foreground">{t("factory-payroll.total")}</span>
        <span></span>
        <ViewUsdText className="font-mono text-end font-bold" value={total} />
      </div>
    </div>
  );
}
