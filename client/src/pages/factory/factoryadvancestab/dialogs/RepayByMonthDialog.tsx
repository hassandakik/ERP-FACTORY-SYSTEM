import { formatNamedDate } from "@/lib/format/namedDates";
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
import type { AdvanceRecord } from "../types";
import { ViewUsdText } from "@/components/ViewUsd";
import { activationProps } from "@/lib/keyboardActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormAccountField } from "@/components/form-dialog/FormAccountField";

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
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const months = outstandingByMonth(advances);
  const form = useLinkedDialogForm(repayByMonthForm);
  return (
    <FormDialog
      open={repayByMonthOpen}
      onOpenChange={(open) => {
        if (!open) {
          setRepayByMonthExpanded(new Set());
          setRepayingMonth(null);
        }
        setRepayByMonthOpen(open);
      }}
      form={form}
      title={t("factory-payroll.repayByMonth")}
      description={t("factory-payroll.bulkRepayAllOutstanding")}
      onSubmit={() => undefined}
      submit={{ hidden: true }}
      cancel={{ label: t("factory-payroll.close"), testId: "button-rbm-close" }}
      contentClassName="max-w-2xl max-h-[90vh] overflow-y-auto"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
        <FormTextField
          control={form.control}
          name="repaymentDate"
          label={t("factory-payroll.repaymentDate")}
          onValueChange={(repaymentDate) => setRepayByMonthForm((p) => ({ ...p, repaymentDate }))}
          inputProps={{ type: "date" }}
          testId="input-rbm-repayment-date"
        />
        <FormAccountField
          control={form.control}
          name="cashAccountId"
          label={t("factory-payroll.cashAccount")}
          required
          options={(cashAccounts || []).map((account) => ({ value: String(account.id), name: account.name }))}
          onValueChange={(cashAccountId) => setRepayByMonthForm((p) => ({ ...p, cashAccountId }))}
          placeholder={t("factory-payroll.selectCashAccount2")}
          testId="select-rbm-cash-account"
        />
      </div>

      {/* Month groups derived from advances data */}
      {months.size === 0 ? (
        <div className="py-8 text-center text-muted-foreground text-sm">
          {t("factory-payroll.noOutstandingAdvancesTo")}
        </div>
      ) : (
        <div className="space-y-3">
          {[...months.keys()]
            .sort()
            .reverse()
            .map((monthKey) => (
              <RepayMonth
                key={monthKey}
                monthKey={monthKey}
                items={months.get(monthKey) ?? []}
                isExpanded={repayByMonthExpanded.has(monthKey)}
                onToggle={() => setRepayByMonthExpanded((prev) => toggled(prev, monthKey))}
                isPending={repayingMonth === monthKey && repayByMonthMutation.isPending}
                blocked={
                  !repayByMonthForm.cashAccountId || !repayByMonthForm.repaymentDate || repayByMonthMutation.isPending
                }
                onRepay={setConfirmRepay}
              />
            ))}
        </div>
      )}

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
    </FormDialog>
  );
}

/** Unpaid advances under the month they were given (YYYY-MM). */
function outstandingByMonth(advances: AdvancesModel["advances"]) {
  const groups = new Map<string, AdvanceRecord[]>();
  for (const a of (advances || []).filter((advance) => !advance.fullyPaid)) {
    const key = (a.advanceDate || "").substring(0, 7);
    if (key) groups.set(key, [...(groups.get(key) || []), a]);
  }
  return groups;
}

function toggled(prev: Set<string>, monthKey: string) {
  const next = new Set(prev);
  if (next.has(monthKey)) next.delete(monthKey);
  else next.add(monthKey);
  return next;
}

function RepayMonth({
  monthKey,
  items,
  isExpanded,
  onToggle,
  isPending,
  blocked,
  onRepay,
}: {
  monthKey: string;
  items: AdvanceRecord[];
  isExpanded: boolean;
  onToggle: () => void;
  isPending: boolean;
  blocked: boolean;
  onRepay: AdvancesModel["setConfirmRepay"];
}) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const total = items.reduce((s, a) => s + parseFloat(a.remainingBalance || "0"), 0);
  const monthLabel = formatNamedDate(`${monthKey}-01`, "monthYear");
  return (
    <div className="border rounded-md overflow-hidden">
      {/* Month header row */}
      <div
        className="flex items-center justify-between px-4 py-3 bg-muted/40 cursor-pointer hover-elevate"
        {...activationProps(onToggle, { role: null })}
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
            type="button"
            size="sm"
            disabled={blocked}
            onClick={(e) => {
              e.stopPropagation();
              onRepay({ monthKey, monthLabel, items, total });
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
                  value: formatNamedDate(`${monthKey}-01`, "month"),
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
