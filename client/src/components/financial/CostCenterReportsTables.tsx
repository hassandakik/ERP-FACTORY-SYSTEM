// Extracted from ./CostCenterReports.tsx
import { Badge } from "@/components/ui/badge";
import { CostCenterReportsSection, fmt } from "./useCostCenterReportsState";
import type { Summary } from "@/components/financial/useCostCenterReportsStateHelpers";
import type { Activity } from "@/components/financial/useCostCenterReportsStateHelpers";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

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
    <div className="max-w-full overflow-x-auto rounded-md border">
      {view === "centers" && (
        <MobileCardsTable data-mobile-card-density="compact" className="w-full text-sm min-w-[700px]">
          <thead className="bg-muted/40">
            <tr className="text-left">
              <th className="p-2">Company / Center</th>
              <th className="p-2 text-right">Expense USD</th>
              <th className="p-2 text-right">Budget USD</th>
              <th className="p-2 text-right">Variance USD</th>
              <th className="p-2 text-right">Inventory USD</th>
              <th className="p-2 text-right">Entries</th>
            </tr>
          </thead>
          <tbody>
            {summary.centers.map((x) => (
              <tr key={x.companyId + ":" + x.costCenterId} className="border-t">
                <td className="p-2">
                  <span className="font-medium">
                    {x.code} — {x.name}
                  </span>
                  <span className="text-xs text-muted-foreground block">{x.companyName}</span>
                  {!x.active && <Badge variant="secondary">Archived</Badge>}
                </td>
                <td className="p-2 text-right font-mono">{fmt(x.expense)}</td>
                <td className="p-2 text-right font-mono">{fmt(x.budget)}</td>
                <td className="p-2 text-right font-mono">{fmt(x.variance)}</td>
                <td className="p-2 text-right font-mono">{fmt(x.inventoryCost)}</td>
                <td className="p-2 text-right">{x.entries}</td>
              </tr>
            ))}
          </tbody>
        </MobileCardsTable>
      )}
      {view === "departments" && (
        <MobileCardsTable data-mobile-card-density="compact" className="w-full text-sm min-w-[640px]">
          <thead className="bg-muted/40">
            <tr className="text-left">
              <th className="p-2">Department / Parent Center</th>
              <th className="p-2 text-right">Members</th>
              <th className="p-2 text-right">Expense USD</th>
              <th className="p-2 text-right">Budget USD</th>
              <th className="p-2 text-right">Variance USD</th>
              <th className="p-2 text-right">Inventory USD</th>
            </tr>
          </thead>
          <tbody>
            {summary.departments.map((x) => (
              <tr className="border-t" key={x.companyId + ":" + x.costCenterId}>
                <td className="p-2">
                  {x.code} — {x.name}
                  <span className="text-xs text-muted-foreground block">{x.companyName}</span>
                </td>
                <td className="p-2 text-right">{x.members}</td>
                <td className="p-2 text-right font-mono">{fmt(x.expense)}</td>
                <td className="p-2 text-right font-mono">{fmt(x.budget)}</td>
                <td className="p-2 text-right font-mono">{fmt(x.variance)}</td>
                <td className="p-2 text-right font-mono">{fmt(x.inventoryCost)}</td>
              </tr>
            ))}
          </tbody>
        </MobileCardsTable>
      )}
      {view === "months" && (
        <MobileCardsTable data-mobile-card-density="compact" className="w-full text-sm min-w-[640px]">
          <thead className="bg-muted/40">
            <tr className="text-left">
              <th className="p-2">Month</th>
              <th className="p-2 text-right">Allocated expense</th>
              <th className="p-2 text-right">Unallocated</th>
              <th className="p-2 text-right">Budget</th>
              <th className="p-2 text-right">Variance</th>
              <th className="p-2 text-right">Inventory costs</th>
            </tr>
          </thead>
          <tbody>
            {summary.months.map((x) => (
              <tr key={x.month} className="border-t">
                <td className="p-2">{x.month}</td>
                <td className="p-2 text-right font-mono">{fmt(x.expense)}</td>
                <td className="p-2 text-right font-mono">{fmt(x.unallocated)}</td>
                <td className="p-2 text-right font-mono">{fmt(x.budget)}</td>
                <td className="p-2 text-right font-mono">{fmt(x.variance)}</td>
                <td className="p-2 text-right font-mono">{fmt(x.inventoryCost)}</td>
              </tr>
            ))}
          </tbody>
        </MobileCardsTable>
      )}
      {view === "accounts" && (
        <MobileCardsTable data-mobile-card-density="compact" className="w-full text-sm min-w-[500px]">
          <thead className="bg-muted/40">
            <tr className="text-left">
              <th className="p-2">Account</th>
              <th className="p-2 text-right">Expense USD</th>
              <th className="p-2 text-right">Inventory USD</th>
              <th className="p-2 text-right">Entries</th>
            </tr>
          </thead>
          <tbody>
            {summary.accounts.map((x) => (
              <tr key={x.companyId + ":" + (x.accountId ?? "factory")} className="border-t">
                <td className="p-2">
                  {x.accountName}{" "}
                  {consolidated && <span className="text-xs text-muted-foreground">({x.companyId})</span>}
                </td>
                <td className="p-2 text-right font-mono">{fmt(x.expense)}</td>
                <td className="p-2 text-right font-mono">{fmt(x.inventoryCost)}</td>
                <td className="p-2 text-right">{x.entries}</td>
              </tr>
            ))}
          </tbody>
        </MobileCardsTable>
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
