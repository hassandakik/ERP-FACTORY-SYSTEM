import { EmptyState } from "@/components/ui/page-state";
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table";
// Extracted from ./GroupConsolidationAccounting.tsx to keep that module under the source-size cap.
import { SearchField } from "@/components/ui/search-field";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useGroupConsolidationAccountingState } from "./useGroupConsolidationAccountingState";

type TrialRow = ReturnType<typeof useGroupConsolidationAccountingState>["financialRows"][number];

/**
 * Member trial balance rules over the complete consolidation report rows.
 * Booked, movement, elimination and adjusted USD are amounts and are never
 * filter options.
 */
export const memberTrialBalanceColumns = defineLoadedTableColumns(
  ["company", "account", "financialClass"] as const,
  { company: "Company", account: "Account", financialClass: "Class" },
  { company: "text", account: "text", financialClass: "text" },
  {
    company: (r: TrialRow) => r.companyName || null,
    account: (r: TrialRow) => `${r.code ?? r.accountKind}: ${r.name}`,
    financialClass: (r: TrialRow) => r.financialClass || null,
  }
);

function MemberTrialBalanceTable({ rows }: { rows: TrialRow[] }) {
  return (
    <div className="max-h-[650px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
      <Table mobileLayout="cards" className="w-full text-sm">
        <TableHeader>
          <TableRow className="border-b text-start">
            <TableHead className="p-2">Company</TableHead>
            <TableHead className="p-2">Account</TableHead>
            <TableHead className="p-2">Class</TableHead>
            <TableHead className="p-2 text-end">Booked USD</TableHead>
            <TableHead className="p-2 text-end">Period movement</TableHead>
            <TableHead className="p-2 text-end">Elimination</TableHead>
            <TableHead className="p-2 text-end">Adjusted USD</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow
              className="border-b align-top"
              data-testid={"row-consolidation-trial-" + r.companyId + "-" + r.accountKind + "-" + r.accountId}
              key={r.companyId + ":" + r.accountKind + ":" + r.accountId + ":" + i}
            >
              <TableCell className="p-2">{r.companyName}</TableCell>
              <TableCell className="p-2">
                {r.code ?? r.accountKind}: {r.name}
                {r.openingSideAssumed && (
                  <div className="text-xs text-muted-foreground">Opening balance side was inferred</div>
                )}
              </TableCell>
              <TableCell className="p-2">{r.financialClass}</TableCell>
              <TableCell className="p-2 text-end tabular-nums">{r.bookedUsd}</TableCell>
              <TableCell className="p-2 text-end tabular-nums">{r.periodMovementUsd}</TableCell>
              <TableCell className="p-2 text-end tabular-nums">{r.eliminationUsd}</TableCell>
              <TableCell className="p-2 text-end tabular-nums">{r.adjustedUsd}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function GroupConsolidationMemberTrialBalanceCard({
  filter,
  financialRows,
  includeZero,
  setFilter,
  setIncludeZero,
  scope,
}: Pick<
  ReturnType<typeof useGroupConsolidationAccountingState>,
  "filter" | "financialRows" | "includeZero" | "setFilter" | "setIncludeZero"
> & {
  /** Changes with the chosen companies and period, so a new dataset starts with no rules. */
  scope: string;
}) {
  const rules = useToolbarColumnRules(
    financialRows,
    memberTrialBalanceColumns,
    scope,
    "consolidation-trial",
    "Member trial balance column filters"
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Member GL trial balance at historical USD</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-3 items-center">
          <SearchField
            wrapperClassName="w-full sm:max-w-xs"
            placeholder="Search company, account, code or class"
            value={filter}
            onValueChange={setFilter}
          />
          <label className="flex gap-2 items-center text-sm">
            <input type="checkbox" checked={includeZero} onChange={(e) => setIncludeZero(e.target.checked)} /> Show
            zero-balance lines
          </label>
        </div>
        {rules.controls}
        <MemberTrialBalanceTable rows={rules.filteredRows} />
        {(financialRows.length === 0 || rules.noMatches) && <EmptyState title="No matching account balances" />}
      </CardContent>
    </Card>
  );
}
