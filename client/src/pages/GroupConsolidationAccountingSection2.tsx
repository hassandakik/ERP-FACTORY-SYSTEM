// Extracted from ./GroupConsolidationAccounting.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { UseQueryResult } from "@tanstack/react-query";
import type { CompanyList } from "@/pages/GroupConsolidationAccountingTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useGroupConsolidationAccountingState } from "./useGroupConsolidationAccountingState";
import type { Consolidation } from "@/pages/GroupConsolidationAccountingTypes";
import type { TransferReport } from "@/pages/GroupConsolidationAccountingTypes";

export function GroupConsolidationAccountingSection2({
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
  return (
    <Card>
      <CardHeader>
        <CardTitle>Group scope and dates</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {companies.isError && <p className="text-destructive text-sm">{(companies.error as Error).message}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setChosen(available.map((c) => c.id))}>
            Select all accessible
          </Button>
          <Button variant="outline" size="sm" onClick={() => setChosen([])}>
            Clear selection
          </Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-[220px] overflow-y-auto">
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
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label>Statement period from</Label>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <Label>Balance as of</Label>
            <Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button
              className="w-full"
              variant="outline"
              disabled={!ready}
              onClick={() => {
                report.refetch();
                if (tab === "transfers") transfers.refetch();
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
