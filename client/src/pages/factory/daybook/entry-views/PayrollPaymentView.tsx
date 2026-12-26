/**
 * PAYROLL_PAYMENT detail view: earnings breakdown, deductions and net pay.
 *
 * Extracted from ViewEntryModal, where it was an early-return branch. The
 * branch declared no hooks, so this is a straight move behind a props
 * boundary rather than a behavioural change.
 */
import { DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import type { BadgeVariant, DaybookEntry, DisplayDate, PayrollSummary } from "./types";
import { apiNumber } from "./types";
import { PayrollEarningsTable } from "./PayrollEarningsTable";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function PayrollPaymentView({
  entry,
  payrollSummary,
  formatDisplayDate,
  badgeVariant,
  badgeClass,
}: {
  entry: DaybookEntry;
  payrollSummary: PayrollSummary | null | undefined;
  formatDisplayDate: DisplayDate;
  badgeVariant: BadgeVariant;
  badgeClass: string | undefined;
}) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  const p = payrollSummary;
  const n = apiNumber;

  const periodLabel = p ? `${p.periodStart} – ${p.periodEnd}` : "—";

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("factory-books.payrollPayment")}</DialogTitle>
        <DialogDescription>{formatDisplayDate(entry.txDate + "T00:00:00")}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        {!p ? (
          <p className="text-sm text-muted-foreground">{t("factory-books.loadingPayrollDetails")}</p>
        ) : (
          <>
            {/* Worker + period card */}
            <div className="rounded-md border p-4">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <p className="font-semibold text-base">
                    {p.workerName || t("factory-books.worker", { workerId: String(p.workerId) })}
                  </p>
                  {p.workerPosition && <p className="text-xs text-muted-foreground">{p.workerPosition}</p>}
                  {p.workerCode && (
                    <p className="text-xs text-muted-foreground">
                      {tNode("factory-books.id", { workerCode: p.workerCode })}
                    </p>
                  )}
                </div>
                <Badge variant={badgeVariant} className={badgeClass}>
                  {p.status}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground mt-2">{tNode("factory-books.period", { periodLabel })}</p>
            </div>

            {/* Account flow: From → To */}
            <div className="rounded-md border overflow-x-auto">
              <MobileCardsTable className="w-full text-sm">
                <PaymentAccountsSection />
                <tbody>
                  <tr className="border-b">
                    <td className="px-3 py-2 text-muted-foreground w-1/3">{t("factory-books.paidFrom")}</td>
                    <td className="px-3 py-2 font-medium">{p.cashAccountName || t("factory-books.cash")}</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 text-muted-foreground">{t("factory-books.paidTo")}</td>
                    <td className="px-3 py-2 font-medium">
                      {p.workerName || t("factory-books.worker", { workerId: String(p.workerId) })}
                    </td>
                  </tr>
                </tbody>
              </MobileCardsTable>
            </div>

            <PayrollEarningsTable payroll={p} />

            {/* Attendance summary */}
            {(n(p.presentDays) > 0 || n(p.absentDays) > 0) && (
              <div className="flex gap-4 text-sm">
                <div className="flex-1 rounded-md border px-3 py-2 text-center">
                  <p className="text-xs text-muted-foreground">{t("factory-books.daysPresent")}</p>
                  <p className="font-semibold">{p.presentDays}</p>
                </div>
                <div className="flex-1 rounded-md border px-3 py-2 text-center">
                  <p className="text-xs text-muted-foreground">{t("factory-books.daysAbsent")}</p>
                  <p className="font-semibold">{p.absentDays}</p>
                </div>
                {apiNumber(p.totalWorkingDays) > 0 && (
                  <div className="flex-1 rounded-md border px-3 py-2 text-center">
                    <p className="text-xs text-muted-foreground">{t("factory-books.workingDays")}</p>
                    <p className="font-semibold">{p.totalWorkingDays}</p>
                  </div>
                )}
              </div>
            )}

            {p.notes && <div className="rounded-md bg-muted/40 px-3 py-2 text-sm text-muted-foreground">{p.notes}</div>}
          </>
        )}
      </div>
    </>
  );
}

function PaymentAccountsSection() {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <thead>
      <tr className="bg-muted/40 border-b">
        <th
          className="text-start px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide"
          colSpan={2}
        >
          {t("factory-books.paymentAccounts")}
        </th>
      </tr>
    </thead>
  );
}
