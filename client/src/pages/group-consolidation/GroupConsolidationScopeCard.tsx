// Extracted from ./GroupConsolidationAccounting.tsx
import { Button } from "@/components/ui/button";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { type PeriodPreset } from "@/components/ui/period-filter";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { UseQueryResult } from "@tanstack/react-query";
import type { CompanyList } from "@/pages/group-consolidation/GroupConsolidationAccountingTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useGroupConsolidationAccountingState } from "./useGroupConsolidationAccountingState";
import type { Consolidation } from "@/pages/group-consolidation/GroupConsolidationAccountingTypes";
import type { TransferReport } from "@/pages/group-consolidation/GroupConsolidationAccountingTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { groupConsolidationCatalog } from "@/i18n/catalog/group-consolidation";

export function GroupConsolidationScopeCard({
  companies,
  setChosen,
  available,
  chosen,
  from,
  setFrom,
  asOf,
  setAsOf,
  ready,
  report,
  tab,
  transfers,
}: {
  companies: UseQueryResult<CompanyList, Error>;
  setChosen: Dispatch<SetStateAction<number[]>>;
  available: ReturnType<typeof useGroupConsolidationAccountingState>["available"];
  chosen: number[];
  from: string;
  setFrom: Dispatch<SetStateAction<string>>;
  asOf: string;
  setAsOf: Dispatch<SetStateAction<string>>;
  ready: boolean;
  report: UseQueryResult<Consolidation, Error>;
  tab: "pairs" | "trial" | "transfers" | "workpaper";
  transfers: UseQueryResult<TransferReport, Error>;
}) {
  const { t, tNode } = useModuleTranslation(groupConsolidationCatalog);
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>(from || asOf ? "custom" : "all_time");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("group-consolidation.groupScopeAndDates")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {companies.isPending && <LoadingState title={t("group-consolidation.loadingAccessibleCompanies")} />}
        {companies.isError && (
          <ErrorState
            title={t("group-consolidation.couldNotLoadAccessible")}
            description={companies.error.message}
            actionLabel={t("group-consolidation.retry")}
            onAction={() => void companies.refetch()}
          />
        )}
        {companies.isSuccess && available.length === 0 && (
          <EmptyState title={t("group-consolidation.noAccessibleCompanies")} />
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setChosen(available.map((c) => c.id))}>
            {t("group-consolidation.selectAllAccessible")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setChosen([])}>
            {t("group-consolidation.clearSelection")}
          </Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-[220px] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
          {available.map((c) => (
            <label key={c.id} className="flex gap-2 items-start text-sm rounded border p-2">
              <input
                type="checkbox"
                checked={chosen.includes(c.id)}
                onChange={(e) =>
                  setChosen((old) =>
                    e.target.checked ? [...old.filter((v) => v !== c.id), c.id] : old.filter((v) => v !== c.id)
                  )
                }
              />
              <span>
                {c.name}
                <span className="text-xs block text-muted-foreground">
                  {tNode("group-consolidation.parent", {
                    code: c.code,
                    companyType: c.companyType,
                    baseCurrency: c.baseCurrency,
                    parentCompanyId: c.parentCompanyId ?? t("group-consolidation.none"),
                  })}
                </span>
              </span>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-3 items-end">
          <ReportPeriodFilter
            scopeKey={JSON.stringify([chosen, tab])}
            allTimeLabel={t("group-consolidation.defaultPeriod")}
            value={{ fromDate: from, toDate: asOf, preset: periodPreset }}
            onChange={(value) => {
              setPeriodPreset(value.preset);
              setFrom(value.fromDate);
              setAsOf(value.toDate);
            }}
          />
          <RefreshFinancialWorkpaperSection ready={ready} report={report} tab={tab} transfers={transfers} />
        </div>
        <p className="text-xs text-muted-foreground">{t("group-consolidation.theStatementStartsJanuary")}</p>
      </CardContent>
    </Card>
  );
}

function RefreshFinancialWorkpaperSection({
  ready,
  report,
  tab,
  transfers,
}: {
  ready: boolean;
  report: UseQueryResult<Consolidation, Error>;
  tab: string;
  transfers: UseQueryResult<TransferReport, Error>;
}) {
  const { t } = useModuleTranslation(groupConsolidationCatalog);
  return (
    <div className="flex min-w-0 items-end max-sm:w-full">
      <Button
        className="w-full min-w-0 max-sm:h-auto max-sm:min-h-11 max-sm:whitespace-normal"
        variant="outline"
        disabled={!ready}
        onClick={() => {
          void report.refetch();
          if (tab === "transfers") void transfers.refetch();
        }}
      >
        {t("group-consolidation.refreshFinancialWorkpaper")}
      </Button>
    </div>
  );
}
