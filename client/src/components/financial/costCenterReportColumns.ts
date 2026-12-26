import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { Summary } from "./useCostCenterReportsStateHelpers";
import { financialText } from "@/i18n/catalog/financial";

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
  {
    get company() {
      return financialText("financial.company");
    },
    get center() {
      return financialText("financial.center");
    },
    get status() {
      return financialText("financial.status");
    },
    get entries() {
      return financialText("financial.entries");
    },
  },
  { company: "text", center: "text", status: "text", entries: "number" },
  {
    company: (r: CenterRow) => r.companyName || null,
    center: (r: CenterRow) => centerLabel(r),
    status: (r: CenterRow) => (r.active ? financialText("financial.active") : financialText("financial.archived2")),
    entries: (r: CenterRow) => count(r.entries),
  }
);

export const costCenterDepartmentColumns = defineLoadedTableColumns(
  ["company", "department", "members"] as const,
  {
    get company() {
      return financialText("financial.company");
    },
    get department() {
      return financialText("financial.department");
    },
    get members() {
      return financialText("financial.members");
    },
  },
  { company: "text", department: "text", members: "number" },
  {
    company: (r: DepartmentRow) => r.companyName || null,
    department: (r: DepartmentRow) => centerLabel(r),
    members: (r: DepartmentRow) => count(r.members),
  }
);

export const costCenterMonthColumns = defineLoadedTableColumns(
  ["month"] as const,
  {
    get month() {
      return financialText("financial.month");
    },
  },
  { month: "text" },
  { month: (r: MonthRow) => r.month || null }
);

export const costCenterAccountColumns = defineLoadedTableColumns(
  ["account", "entries"] as const,
  {
    get account() {
      return financialText("financial.account");
    },
    get entries() {
      return financialText("financial.entries");
    },
  },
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
