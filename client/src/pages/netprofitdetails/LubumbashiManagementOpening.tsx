import { hasCompanyRule, type CompanyRules } from "@shared/companyRules";
import { Button } from "@/components/ui/button";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { todayStr, type NetProfitData } from "./NetProfitDetailsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netprofitdetailsCatalog } from "@/i18n/catalog/netprofitdetails";

const start = "2026-12-09";

interface Props {
  company?: { companyType?: string | null; specialRules?: CompanyRules | null } | null;
  period: PeriodFilterValue;
  setPeriod: (value: PeriodFilterValue) => void;
  report?: Pick<NetProfitData, "periodOpeningNetPosition" | "periodClosingNetPosition" | "netPosition">;
  formatAmount: (amount: number) => React.ReactNode;
}

/** Use the report's normal dated snapshots and export range. Zero is the
 * management origin only. Never offset the ledger or add the opening twice. */
export function LubumbashiManagementOpening({ company, period, setPeriod, report, formatAmount }: Props) {
  const { t, tNode } = useModuleTranslation(netprofitdetailsCatalog);
  if (company?.companyType !== "erp" || !hasCompanyRule(company, "gc_lshi_position") || todayStr() < start) return null;
  const end = period.toDate || "";
  if (end && end < start) return null;
  if (period.fromDate !== start) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setPeriod({ preset: "custom", fromDate: start, toDate: end })}
      >
        {tNode("netprofitdetails.managementFromDec9", { end: end && ` ${t("netprofitdetails.through", { end })}` })}
      </Button>
    );
  }

  return <OpeningBalances report={report} formatAmount={formatAmount} end={end} />;
}

function OpeningBalances({ report, formatAmount, end }: Pick<Props, "report" | "formatAmount"> & { end: string }) {
  const { t, tNode } = useModuleTranslation(netprofitdetailsCatalog);
  const opening = report?.periodOpeningNetPosition;
  const closing = report?.periodClosingNetPosition;
  if (!report || opening == null || closing == null || ![opening, closing, report.netPosition].every(Number.isFinite))
    return null;

  return (
    <section
      aria-label={t("netprofitdetails.lubumbashiManagementPosition")}
      className="rounded-md border p-3 space-y-1"
    >
      <div className="flex flex-wrap justify-between gap-2 font-medium">
        <span>{t("netprofitdetails.managementOpeningOnDec")}</span>
        <span className="tabular-nums">{formatAmount(0)}</span>
      </div>
      <div className="flex flex-wrap justify-between gap-2 font-semibold">
        <span>{tNode("netprofitdetails.managementBalanceThrough", { end: end || t("netprofitdetails.today") })}</span>
        <span className="tabular-nums">{formatAmount(report.netPosition)}</span>
      </div>
      <p className="text-sm text-muted-foreground">
        {tNode("netprofitdetails.accountingNetPositionMoved", {
          opening: formatAmount(opening),
          closing: formatAmount(closing),
        })}
      </p>
    </section>
  );
}
