import { EmptyState } from "@/components/ui/page-state";
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table";
// Extracted from ./GroupConsolidationAccounting.tsx to keep that module under the source-size cap.
import { SearchField } from "@/components/ui/search-field";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useGroupConsolidationAccountingState } from "./useGroupConsolidationAccountingState";

export function GroupConsolidationMemberTrialBalanceCard({
  filter,
  financialRows,
  includeZero,
  setFilter,
  setIncludeZero,
}: Pick<
  ReturnType<typeof useGroupConsolidationAccountingState>,
  "filter" | "financialRows" | "includeZero" | "setFilter" | "setIncludeZero"
>) {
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
        <div className="max-h-[650px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
          <Table mobileLayout="cards" className="w-full text-sm">
            <TableHeader>
              <TableRow className="border-b text-left">
                <TableHead className="p-2">Company</TableHead>
                <TableHead className="p-2">Account</TableHead>
                <TableHead className="p-2">Class</TableHead>
                <TableHead className="p-2 text-right">Booked USD</TableHead>
                <TableHead className="p-2 text-right">Period movement</TableHead>
                <TableHead className="p-2 text-right">Elimination</TableHead>
                <TableHead className="p-2 text-right">Adjusted USD</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {financialRows.map((r, i) => (
                <TableRow
                  className="border-b align-top"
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
                  <TableCell className="p-2 text-right tabular-nums">{r.bookedUsd}</TableCell>
                  <TableCell className="p-2 text-right tabular-nums">{r.periodMovementUsd}</TableCell>
                  <TableCell className="p-2 text-right tabular-nums">{r.eliminationUsd}</TableCell>
                  <TableCell className="p-2 text-right tabular-nums">{r.adjustedUsd}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {financialRows.length === 0 && <EmptyState title="No matching account balances" />}
      </CardContent>
    </Card>
  );
}
