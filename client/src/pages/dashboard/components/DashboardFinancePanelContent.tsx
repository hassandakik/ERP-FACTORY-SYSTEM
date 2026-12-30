import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";
import { cn } from "@/lib/utils";
import type { ProfitData } from "../types";
import type { useDashboard } from "../useDashboard";

type Amount = { name: string; value: number };
type FormatAmount = ReturnType<typeof useDashboard>["formatAmount"];

/** What we have, owe and spent, side by side; each amount is drawn against the largest in its list. */
export function DashboardFinancePanelContent({
  formatAmount,
  isFactoryMode,
  profitData,
}: {
  formatAmount: FormatAmount;
  isFactoryMode: boolean;
  profitData: ProfitData;
}) {
  const { t } = useModuleTranslation(dashboardCatalog);
  return (
    <div className={cn("grid gap-x-10 gap-y-8 md:grid-cols-2", !isFactoryMode && "xl:grid-cols-3")}>
      <AmountList
        title={t("dashboard.whatWe")}
        totalLabel={t("dashboard.totalAssets")}
        total={formatAmount(profitData.forUsTotal ?? 0)}
        items={profitData.forUs?.breakdown ?? []}
        bar="bg-success/60"
        formatAmount={formatAmount}
      />
      <AmountList
        title={t("dashboard.whatWeOwe")}
        totalLabel={t("dashboard.totalLiabilities")}
        total={formatAmount(profitData.onUsTotal ?? 0)}
        items={profitData.onUs?.breakdown ?? []}
        bar="bg-destructive/50 dark:bg-destructive-soft-foreground/50"
        formatAmount={formatAmount}
      />
      {!isFactoryMode && (
        <AmountList
          title={t("dashboard.whatWeSpent")}
          totalLabel={t("dashboard.totalExpenses")}
          total={formatAmount(profitData.expensesTotal ?? 0)}
          items={profitData.expenses?.breakdown ?? []}
          bar="bg-warning/60"
          formatAmount={formatAmount}
        />
      )}
    </div>
  );
}

function AmountList(props: {
  title: string;
  totalLabel: string;
  total: string;
  items: Amount[];
  bar: string;
  formatAmount: FormatAmount;
}) {
  const largest = Math.max(0, ...props.items.map((item) => Math.abs(item.value)));
  return (
    <div className="min-w-0">
      <h4 className="text-sm font-semibold">{props.title}</h4>
      <ul className="mt-4 space-y-3.5">
        {props.items.map((item, index) => (
          <li key={index} className="text-sm">
            <div className="flex justify-between gap-3">
              <span className="truncate text-muted-foreground">{item.name}</span>
              <span className="shrink-0 font-medium tabular-nums">{props.formatAmount(item.value)}</span>
            </div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-border/60" aria-hidden="true">
              <div
                className={cn("h-full rounded-full", props.bar)}
                style={{ width: `${largest > 0 ? (Math.abs(item.value) / largest) * 100 : 0}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-between gap-3 border-t border-border/60 pt-3 text-sm font-semibold">
        <span>{props.totalLabel}</span>
        <span className="tabular-nums">{props.total}</span>
      </div>
    </div>
  );
}
