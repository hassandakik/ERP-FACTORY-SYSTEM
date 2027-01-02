import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { StockReportCheck, StockReportCompany } from "@shared/stockSummaryProfitability";
import { BLUE_HEAD_CLASS, SURFACE_CLASS } from "@/components/pageLook";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DataTable } from "@/components/ui/data-table";
import {
  stockSummaryProfitabilityCatalog,
  type StockSummaryProfitabilityMessageKey,
} from "@/i18n/catalog/stock-summary-profitability";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { formatCount, formatNumber } from "@/lib/format";

type Status = StockReportCheck["status"];

export const STATUS_LABELS: Record<Status, StockSummaryProfitabilityMessageKey> = {
  verified: "stock-summary-profitability.status.verified",
  discrepancy: "stock-summary-profitability.status.discrepancy",
  incomplete: "stock-summary-profitability.status.incomplete",
  "not-applicable": "stock-summary-profitability.status.notApplicable",
  information: "stock-summary-profitability.status.information",
};
const STATUS_TONES = {
  verified: "success",
  discrepancy: "warning",
  incomplete: "warning",
  "not-applicable": "muted",
  information: "muted",
} as const;

export function StatusBadge({ status }: { status: Status }) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  return <Badge variant={STATUS_TONES[status]}>{t(STATUS_LABELS[status])}</Badge>;
}

/** Quantities and amounts of a check, as they are; no unit is given because checks compare either. */
export const checkFigure = (value: string | null) =>
  value === null ? "—" : formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function CheckTable({ company }: { company: StockReportCompany }) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  const figure = (id: "expected" | "actual" | "difference", header: string) => ({
    ...{ id, header, numeric: true },
    cell: (check: StockReportCheck) => checkFigure(check[id]),
  });
  return (
    <DataTable
      rows={company.checks}
      rowKey={(check) => check.key}
      rowProps={(check) => ({ "data-testid": `check-${company.companyId}-${check.key}` })}
      density="compact"
      scrollLabel={company.name}
      columns={[
        {
          id: "check",
          header: t("stock-summary-profitability.check"),
          cell: (check) => t(`stock-summary-profitability.checks.${check.key}`),
        },
        {
          id: "result",
          header: t("stock-summary-profitability.result"),
          cell: (check) => <StatusBadge status={check.status} />,
        },
        figure("expected", t("stock-summary-profitability.reportFigure")),
        figure("actual", t("stock-summary-profitability.comparedWith")),
        figure("difference", t("stock-summary-profitability.difference")),
        {
          id: "count",
          header: t("stock-summary-profitability.rowsConcerned"),
          numeric: true,
          cell: (check) => formatCount(check.count),
        },
      ]}
    />
  );
}

function CompanyVerification({ company }: { company: StockReportCompany }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="border-t first:border-t-0">
      <CollapsibleTrigger
        className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-start text-sm font-medium hover-elevate"
        data-testid={`button-verification-${company.companyId}`}
      >
        <ChevronDown className={`h-4 w-4 shrink-0 ${open ? "" : "-rotate-90 rtl:rotate-90"}`} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{company.name}</span>
        <StatusBadge status={company.status} />
      </CollapsibleTrigger>
      <CollapsibleContent className="px-3 pb-3">
        <CheckTable company={company} />
      </CollapsibleContent>
    </Collapsible>
  );
}

export function StockSummaryVerification({ companies }: { companies: readonly StockReportCompany[] }) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  const checked = companies.filter((company) => company.available);
  if (!checked.length) return null;
  return (
    <section className={`${SURFACE_CLASS} ${BLUE_HEAD_CLASS}`} aria-labelledby="stock-summary-verification">
      <div className="space-y-1 border-b px-4 py-3">
        <h2 id="stock-summary-verification" className="text-sm font-semibold">
          {t("stock-summary-profitability.verification")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("stock-summary-profitability.verificationHint")}</p>
      </div>
      {checked.map((company) => (
        <CompanyVerification key={company.companyId} company={company} />
      ))}
    </section>
  );
}
