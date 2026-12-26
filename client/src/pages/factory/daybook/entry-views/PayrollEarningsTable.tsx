import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { ViewUsd } from "@/components/ViewUsd";
import { formatNumber } from "@/lib/formatNumber";
import { apiNumber as n, type PayrollSummary } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog, factoryBooksText } from "@/i18n/catalog/factory-books";

type Earning = { label: string; amount: number; detail?: string };

function payrollEarnings(p: PayrollSummary): Earning[] {
  return [
    { label: factoryBooksText("factory-books.baseSalary"), amount: n(p.baseSalary) },
    {
      label: factoryBooksText("factory-books.baleEarnings"),
      amount: n(p.baleEarnings),
      detail:
        n(p.balesCount) > 0 ? factoryBooksText("factory-books.bales", { count: String(p.balesCount) }) : undefined,
    },
    {
      label: factoryBooksText("factory-books.kgEarnings"),
      amount: n(p.kgEarnings),
      detail:
        n(p.kgProcessed) > 0
          ? factoryBooksText("factory-books.kg8", { kg: formatNumber(n(p.kgProcessed)) })
          : undefined,
    },
    {
      label: factoryBooksText("factory-books.overtime"),
      amount: n(p.overtimePay),
      detail:
        n(p.overtimeHours) > 0
          ? factoryBooksText("factory-books.hrs", { hours: formatNumber(n(p.overtimeHours)) })
          : undefined,
    },
    { label: factoryBooksText("factory-books.bonuses"), amount: n(p.bonuses) },
    { label: factoryBooksText("factory-books.transport"), amount: n(p.transport) },
  ];
}

function EarningRow({ earning }: { earning: Earning }) {
  return (
    <tr className="border-b">
      <td className="px-3 py-2">
        {earning.label}
        {earning.detail && <span className="text-xs text-muted-foreground ms-1">({earning.detail})</span>}
      </td>
      <td className="px-3 py-2 text-end font-mono">
        <ViewUsd value={earning.amount} precision={[0, 2]} />
      </td>
    </tr>
  );
}

function DeductionRow({ label, amount }: { label: string; amount: number }) {
  if (!(amount > 0)) return null;
  return (
    <tr className="border-b">
      <td className="px-3 py-2 text-destructive">{label}</td>
      <td className="px-3 py-2 text-end font-mono text-destructive">
        −<ViewUsd value={amount} precision={[0, 2]} />
      </td>
    </tr>
  );
}

export function PayrollEarningsTable({ payroll: p }: { payroll: PayrollSummary }) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const earnings = payrollEarnings(p);
  const gross = earnings.reduce((sum, earning) => sum + earning.amount, 0);
  return (
    <div className="rounded-md border overflow-x-auto">
      <MobileCardsTable className="w-full text-sm">
        <thead>
          <tr className="bg-muted/40 border-b">
            <th className="text-start px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {t("factory-books.earningsBreakdown")}
            </th>
            <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {t("factory-books.amount2")}
            </th>
          </tr>
        </thead>
        <tbody>
          {earnings
            .filter((earning) => earning.amount > 0)
            .map((earning) => (
              <EarningRow key={earning.label} earning={earning} />
            ))}
          <tr className="border-b bg-muted/20">
            <td className="px-3 py-2 font-medium">{t("factory-books.grossEarnings")}</td>
            <td className="px-3 py-2 text-end font-mono font-medium">
              <ViewUsd value={gross} precision={[0, 2]} />
            </td>
          </tr>
          <DeductionRow label={t("factory-books.deductions")} amount={n(p.deductions)} />
          <DeductionRow label={t("factory-books.advanceRecovery")} amount={n(p.advances)} />
        </tbody>
        <tfoot>
          <tr className="bg-muted/50 font-bold border-t">
            <td className="px-3 py-2">{t("factory-books.netPay")}</td>
            <td className="px-3 py-2 text-end font-mono">
              <ViewUsd value={n(p.netSalary)} precision={[0, 2]} />
            </td>
          </tr>
        </tfoot>
      </MobileCardsTable>
    </div>
  );
}
