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
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>(from || asOf ? "custom" : "all_time");
  return (
    <Card>
      <CardHeader>
        <CardTitle>Group scope and dates</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {companies.isPending && <LoadingState title="Loading accessible companies" />}
        {companies.isError && (
          <ErrorState
            title="Could not load accessible companies"
            description={companies.error.message}
            actionLabel="Retry"
            onAction={() => void companies.refetch()}
          />
        )}
        {companies.isSuccess && available.length === 0 && <EmptyState title="No accessible companies" />}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setChosen(available.map((c) => c.id))}>
            Select all accessible
          </Button>
          <Button variant="outline" size="sm" onClick={() => setChosen([])}>
            Clear selection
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
                  {c.code} · {c.companyType} · {c.baseCurrency} · parent {c.parentCompanyId ?? "none"}
                </span>
              </span>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-3 items-end">
          <ReportPeriodFilter
            scopeKey={JSON.stringify([chosen, tab])}
            allTimeLabel="Default period"
            value={{ fromDate: from, toDate: asOf, preset: periodPreset }}
            onChange={(value) => {
              setPeriodPreset(value.preset);
              setFrom(value.fromDate);
              setAsOf(value.toDate);
            }}
          />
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
              Refresh financial workpaper
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          The statement starts January 1 of the selected as-of year by default. Companies are never added beyond your
          authorized selection. This report includes selected company types; existing Group Net Position may exclude
          some.
        </p>
      </CardContent>
    </Card>
  );
}
