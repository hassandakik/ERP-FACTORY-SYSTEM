import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { Summary } from "./useCostCenterReportsStateHelpers";

type CenterRow = Summary["centers"][number];
type DepartmentRow = Summary["departments"][number];
type AccountRow = Summary["accounts"][number];
type MonthRow = Summary["months"][number];

const centerLabel = (r: { code: string; name: string }) => `${r.code} — ${r.name}`;
const count = (value: number | undefined) => (value === undefined ? null : String(value));

/**
 * Cost-center summary report rules over the complete company-scoped summary
 * (one row per center, department, account or month; no paging). Expense,
 * budget, variance, inventory and unallocated USD are amounts and are never
 * filter options; the report totals keep the full summary.
 */
export const costCenterCenterColumns = defineLoadedTableColumns(
  ["company", "center", "status", "entries"] as const,
  { company: "Company", center: "Center", status: "Status", entries: "Entries" },
  { company: "text", center: "text", status: "text", entries: "number" },
  {
    company: (r: CenterRow) => r.companyName || null,
    center: (r: CenterRow) => centerLabel(r),
    status: (r: CenterRow) => (r.active ? "Active" : "Archived"),
    entries: (r: CenterRow) => count(r.entries),
  }
);

export const costCenterDepartmentColumns = defineLoadedTableColumns(
  ["company", "department", "members"] as const,
  { company: "Company", department: "Department", members: "Members" },
  { company: "text", department: "text", members: "number" },
  {
    company: (r: DepartmentRow) => r.companyName || null,
    department: (r: DepartmentRow) => centerLabel(r),
    members: (r: DepartmentRow) => count(r.members),
  }
);

export const costCenterMonthColumns = defineLoadedTableColumns(
  ["month"] as const,
  { month: "Month" },
  { month: "text" },
  { month: (r: MonthRow) => r.month || null }
);

export const costCenterAccountColumns = defineLoadedTableColumns(
  ["account", "entries"] as const,
  { account: "Account", entries: "Entries" },
  { account: "text", entries: "number" },
  {
    account: (r: AccountRow) => r.accountName || null,
    entries: (r: AccountRow) => count(r.entries),
  }
);

/** Summary scope, companies and period; a change starts every view with no rules. */
export function costCenterRuleScope(summary: Summary): string {
  return [summary.scope, summary.companyIds.join(","), summary.period.from, summary.period.to].join("|");
}
