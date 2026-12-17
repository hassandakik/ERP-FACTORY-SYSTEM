import { Button } from "@/components/ui/button";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { todayStr, type NetProfitData } from "./NetProfitDetailsTypes";

const start = "2026-12-09";

interface Props {
  company?: { id: number; companyType?: string | null } | null;
  period: PeriodFilterValue;
  setPeriod: (value: PeriodFilterValue) => void;
  report?: Pick<NetProfitData, "periodOpeningNetPosition" | "periodClosingNetPosition" | "netPosition">;
  formatAmount: (amount: number) => React.ReactNode;
}

/** Use the report's normal dated snapshots and export range. Zero is the
 * management origin only. Never offset the ledger or add the opening twice. */
export function LubumbashiManagementOpening({ company, period, setPeriod, report, formatAmount }: Props) {
  if (company?.id !== 1 || company.companyType !== "erp" || todayStr() < start) return null;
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
        Management from Dec 9, 2026{end && ` through ${end}`}
      </Button>
    );
  }

  return <OpeningBalances report={report} formatAmount={formatAmount} end={end} />;
}

function OpeningBalances({ report, formatAmount, end }: Pick<Props, "report" | "formatAmount"> & { end: string }) {
  const opening = report?.periodOpeningNetPosition;
  const closing = report?.periodClosingNetPosition;
  if (!report || opening == null || closing == null || ![opening, closing, report.netPosition].every(Number.isFinite))
    return null;

  return (
    <section aria-label="Lubumbashi management position" className="rounded-md border p-3 space-y-1">
      <div className="flex flex-wrap justify-between gap-2 font-medium">
        <span>Management opening on Dec 9, 2026</span>
        <span className="tabular-nums">{formatAmount(0)}</span>
      </div>
      <div className="flex flex-wrap justify-between gap-2 font-semibold">
        <span>Management balance through {end || "today"}</span>
        <span className="tabular-nums">{formatAmount(report.netPosition)}</span>
      </div>
      <p className="text-sm text-muted-foreground">
        Accounting Net Position moved from {formatAmount(opening)} at the Dec 8 close to {formatAmount(closing)}.
      </p>
    </section>
  );
}
