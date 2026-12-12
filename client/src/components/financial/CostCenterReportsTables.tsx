// Extracted from ./CostCenterReports.tsx
import { Badge } from "@/components/ui/badge";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { CostCenterReportsSection, fmt } from "./useCostCenterReportsState";
import type { Summary } from "@/components/financial/useCostCenterReportsStateHelpers";
import type { Activity } from "@/components/financial/useCostCenterReportsStateHelpers";

export function CostCenterReportsTables({
  view,
  summary,
  consolidated,
  activity,
  activityError,
  activityLoading,
  navigateTo,
}: {
  view: "accounts" | "activity" | "centers" | "departments" | "months";
  summary: Summary;
  consolidated: boolean;
  activity: { activity: Activity[] } | undefined;
  activityError: Error | null;
  activityLoading: boolean;
  navigateTo: (row: Activity) => void;
}) {
  return (
    <div className="max-w-full">
      {view === "centers" && (
        <DataTable
          minimumWidth="700px"
          columns={[
            {
              id: "center",
              header: "Company / Center",
              cell: (x) => (
                <>
                  <span className="font-medium">
                    {x.code} — {x.name}
                  </span>
                  <span className="text-xs text-muted-foreground block">{x.companyName}</span>
                  {!x.active && <Badge variant="secondary">Archived</Badge>}
                </>
              ),
            },
            usdColumn<Summary["centers"][number]>("expense", "Expense USD", (x) => x.expense),
            usdColumn<Summary["centers"][number]>("budget", "Budget USD", (x) => x.budget),
            usdColumn<Summary["centers"][number]>("variance", "Variance USD", (x) => x.variance),
            usdColumn<Summary["centers"][number]>("inventory", "Inventory USD", (x) => x.inventoryCost),
            { id: "entries", header: "Entries", numeric: true, value: (x) => x.entries },
          ]}
          rows={summary.centers}
          rowKey={(x) => x.companyId + ":" + x.costCenterId}
        />
      )}
      {view === "departments" && (
        <DataTable
          minimumWidth="640px"
          columns={[
            {
              id: "department",
              header: "Department / Parent Center",
              cell: (x) => (
                <>
                  {x.code} — {x.name}
                  <span className="text-xs text-muted-foreground block">{x.companyName}</span>
                </>
              ),
            },
            { id: "members", header: "Members", numeric: true, value: (x) => x.members },
            usdColumn<Summary["departments"][number]>("expense", "Expense USD", (x) => x.expense),
            usdColumn<Summary["departments"][number]>("budget", "Budget USD", (x) => x.budget),
            usdColumn<Summary["departments"][number]>("variance", "Variance USD", (x) => x.variance),
            usdColumn<Summary["departments"][number]>("inventory", "Inventory USD", (x) => x.inventoryCost),
          ]}
          rows={summary.departments}
          rowKey={(x) => x.companyId + ":" + x.costCenterId}
        />
      )}
      {view === "months" && (
        <DataTable
          minimumWidth="640px"
          columns={[
            { id: "month", header: "Month", value: (x) => x.month },
            usdColumn<Summary["months"][number]>("expense", "Allocated expense", (x) => x.expense),
            usdColumn<Summary["months"][number]>("unallocated", "Unallocated", (x) => x.unallocated),
            usdColumn<Summary["months"][number]>("budget", "Budget", (x) => x.budget),
            usdColumn<Summary["months"][number]>("variance", "Variance", (x) => x.variance),
            usdColumn<Summary["months"][number]>("inventory", "Inventory costs", (x) => x.inventoryCost),
          ]}
          rows={summary.months}
          rowKey={(x) => x.month}
        />
      )}
      {view === "accounts" && (
        <DataTable
          minimumWidth="500px"
          columns={[
            {
              id: "account",
              header: "Account",
              cell: (x) => (
                <>
                  {x.accountName}{" "}
                  {consolidated && <span className="text-xs text-muted-foreground">({x.companyId})</span>}
                </>
              ),
            },
            usdColumn<Summary["accounts"][number]>("expense", "Expense USD", (x) => x.expense),
            usdColumn<Summary["accounts"][number]>("inventory", "Inventory USD", (x) => x.inventoryCost),
            { id: "entries", header: "Entries", numeric: true, value: (x) => x.entries },
          ]}
          rows={summary.accounts}
          rowKey={(x) => x.companyId + ":" + (x.accountId ?? "factory")}
        />
      )}
      {view === "activity" && (
        <CostCenterReportsSection
          activity={activity}
          activityError={activityError}
          activityLoading={activityLoading}
          navigateTo={navigateTo}
        />
      )}
    </div>
  );
}

type Amount = string | number | null | undefined;
function usdColumn<Row>(id: string, header: string, read: (row: Row) => Amount): DataTableColumn<Row> {
  return { id, header, numeric: true, className: "font-mono", value: read, format: (value) => fmt(value as Amount) };
}
