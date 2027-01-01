// Extracted from ./NetProfitReport.tsx
import { DollarSign, Receipt, TrendingDown, TrendingUp } from "lucide-react";
import { filledToneStyles } from "@/components/statCardFill";
import { StatCard } from "@/components/StatCard";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netProfitReportCatalog } from "@/i18n/catalog/net-profit-report";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { NetProfitBreakdown } from "./NetProfitBreakdown";
import { formatAmount, type useNetProfitReportState } from "./useNetProfitReportState";

type ReportFigures = Pick<
  ReturnType<typeof useNetProfitReportState>,
  | "closingStock"
  | "directExpTotal"
  | "directIncTotal"
  | "indirectExpTotal"
  | "indirectIncTotal"
  | "lp"
  | "netProfit"
  | "openingStock"
  | "purchasesTotal"
  | "rp"
  | "salesTotal"
  | "totalExpenses"
  | "totalIncome"
>;

export function NetProfitReportContent(props: ReportFigures) {
  const { t } = useModuleTranslation(netProfitReportCatalog);
  const { lp, rp } = props;
  return (
    <>
      <ProfitTotals
        revenue={props.salesTotal + props.directIncTotal + props.indirectIncTotal}
        expenses={props.purchasesTotal + props.directExpTotal + props.indirectExpTotal}
        netProfit={props.netProfit}
      />
      <div className="grid items-start gap-4 md:grid-cols-2">
        <ProfitSide
          tone="income"
          title={t("net-profit-report.income")}
          total={props.totalIncome}
          lines={[
            [t("net-profit-report.salesRevenue"), props.salesTotal],
            [t("net-profit-report.closingStock"), props.closingStock],
            [t("net-profit-report.directIncomes"), props.directIncTotal],
            [t("net-profit-report.indirectIncomes"), props.indirectIncTotal],
          ]}
        />
        <ProfitSide
          tone="expense"
          title={t("net-profit-report.expenses")}
          total={props.totalExpenses}
          lines={[
            [t("net-profit-report.openingStock"), props.openingStock],
            [t("net-profit-report.purchases"), props.purchasesTotal],
            [t("net-profit-report.directExpenses"), props.directExpTotal],
            [t("net-profit-report.indirectExpenses"), props.indirectExpTotal],
          ]}
        />
      </div>
      <NetProfitBand netProfit={props.netProfit} />
      <NetProfitBreakdown
        sections={[
          {
            id: "sales",
            title: t("net-profit-report.sales"),
            accounts: rp?.salesAccounts?.accounts,
            total: props.salesTotal,
            kind: "income",
            tone: "blue",
          },
          {
            id: "purchases",
            title: t("net-profit-report.purchases"),
            accounts: lp?.purchaseAccounts?.accounts,
            total: props.purchasesTotal,
            kind: "expense",
            tone: "red",
          },
          {
            id: "direct-incomes",
            title: t("net-profit-report.directIncomes"),
            accounts: rp?.directIncomes?.accounts,
            total: props.directIncTotal,
            kind: "income",
            tone: "emerald",
          },
          {
            id: "direct-expenses",
            title: t("net-profit-report.directExpenses"),
            accounts: lp?.directExpenses?.accounts,
            total: props.directExpTotal,
            kind: "expense",
            tone: "amber",
          },
          {
            id: "indirect-incomes",
            title: t("net-profit-report.indirectIncomes"),
            accounts: rp?.indirectIncomes?.accounts,
            total: props.indirectIncTotal,
            kind: "income",
            tone: "cyan",
          },
          {
            id: "indirect-expenses",
            title: t("net-profit-report.indirectExpenses"),
            accounts: lp?.indirectExpenses?.accounts,
            total: props.indirectExpTotal,
            kind: "expense",
            tone: "purple",
          },
        ]}
      />
    </>
  );
}

function signed(value: number, text: string) {
  return value < 0 ? `-${text}` : text;
}

function ProfitTotals({ revenue, expenses, netProfit }: { revenue: number; expenses: number; netProfit: number }) {
  const { t } = useModuleTranslation(netProfitReportCatalog);
  const displayAmount = useDisplayUsdFormatter();
  const amount = (value: number) => signed(value, displayAmount(Math.abs(value), 0));
  const loss = netProfit < 0;
  const share = revenue > 0 ? formatPercent((netProfit / revenue) * 100, { maximumFractionDigits: 1 }) : null;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <StatCard
        filled
        title={t("net-profit-report.totalRevenue")}
        value={amount(revenue)}
        icon={DollarSign}
        tone="primary"
      />
      <StatCard
        filled
        title={t("net-profit-report.totalExpenses")}
        value={amount(expenses)}
        hint={t("net-profit-report.purchasesDirectAndIndirect")}
        icon={Receipt}
        tone="destructive"
      />
      <StatCard
        filled
        title={loss ? t("net-profit-report.netLoss") : t("net-profit-report.netProfit")}
        value={amount(netProfit)}
        hint={share === null ? undefined : t("net-profit-report.shareOfRevenue", { share })}
        icon={loss ? TrendingDown : TrendingUp}
        tone={loss ? "warning" : "success"}
      />
    </div>
  );
}

const SIDE_TEXT_CLASS = { income: "text-success-soft-foreground", expense: "text-destructive-soft-foreground" };
const SIDE_HEAD_CLASS = { income: "bg-success-soft", expense: "bg-destructive-soft" };
const SIDE_BORDER_CLASS = { income: "border-success/25", expense: "border-destructive/25" };

/** Income or expenses: the coloured total on top, what it is made of below. */
function ProfitSide({
  tone,
  title,
  total,
  lines,
}: {
  tone: keyof typeof SIDE_TEXT_CLASS;
  title: string;
  total: number;
  lines: readonly (readonly [string, number])[];
}) {
  return (
    <section className={cn("overflow-hidden rounded-2xl border bg-card", SIDE_BORDER_CLASS[tone])}>
      <div
        className={cn(
          "flex items-center justify-between gap-3 px-4 py-3",
          SIDE_HEAD_CLASS[tone],
          SIDE_TEXT_CLASS[tone]
        )}
      >
        <h2 className="font-semibold">{title}</h2>
        <span className="text-lg font-bold tabular-nums">{formatAmount(total)}</span>
      </div>
      <dl className="divide-y text-sm">
        {lines.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 px-4 py-2.5">
            <dt>{label}</dt>
            <dd className="tabular-nums">{formatAmount(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function NetProfitBand({ netProfit }: { netProfit: number }) {
  const { t } = useModuleTranslation(netProfitReportCatalog);
  const tone = netProfit < 0 ? "destructive" : "success";
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-2xl border px-4 py-3",
        filledToneStyles[tone].card,
        SIDE_TEXT_CLASS[netProfit < 0 ? "expense" : "income"]
      )}
    >
      <span className="font-semibold">
        {netProfit < 0 ? t("net-profit-report.netLoss") : t("net-profit-report.netProfit")}
      </span>
      <span className="text-xl font-bold tabular-nums">{signed(netProfit, formatAmount(netProfit))}</span>
    </div>
  );
}
