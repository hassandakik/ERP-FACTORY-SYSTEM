import { CheckCircle2, Clock3, ReceiptText, Wallet } from "lucide-react";
import { DaybookKpiStrip, type DaybookKpi } from "@/components/daybook/DaybookKpiStrip";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

export interface DaybookOverviewStats {
  vouchers: number;
  value: number | string;
  active: number;
  optional: number;
  scope: string;
}

interface DaybookOverviewProps {
  stats: DaybookOverviewStats;
  hideAmounts: boolean;
  formatAmount: (value: number | string) => string;
}

export function DaybookOverview({ stats, hideAmounts, formatAmount }: DaybookOverviewProps) {
  const { tNode, t } = useModuleTranslation(daybookCatalog);
  const items: DaybookKpi[] = [
    ...(hideAmounts
      ? []
      : [
          {
            id: "value",
            label: t("daybook.voucherValue"),
            value: formatAmount(stats.value),
            caption: <>{tNode("daybook.notAccountBalance", { scope: stats.scope })}</>,
            icon: Wallet,
            tone: "value" as const,
            testId: "daybook-kpi-value",
          },
        ]),
    {
      id: "count",
      label: t("daybook.matchingVouchers"),
      value: stats.vouchers.toLocaleString(),
      caption: t("daybook.selectedPeriod"),
      icon: ReceiptText,
      tone: "count",
      testId: "daybook-kpi-count",
    },
    {
      id: "active",
      label: t("daybook.activeVouchers"),
      value: stats.active.toLocaleString(),
      caption: stats.scope,
      icon: CheckCircle2,
      tone: "active",
      testId: "daybook-kpi-active",
    },
    {
      id: "optional",
      label: t("daybook.optionalVouchers"),
      value: stats.optional.toLocaleString(),
      caption: stats.scope,
      icon: Clock3,
      tone: "optional",
      testId: "daybook-kpi-optional",
    },
  ];
  return <DaybookKpiStrip items={items} />;
}
