// Extracted from ./UnifiedRentalAccounting.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { Detail } from "./useUnifiedRentalAccountingStateTypes";

type Period = Detail["periods"][number];

function accrualLabel(p: Period): string {
  if (p.accrualVoucherId) return "Voucher #" + p.accrualVoucherId;
  return p.accrualStale ? "Stale accrual link" : "Not accrued";
}

/**
 * Monthly rent rules over the complete contract schedule (contract start to the
 * as-of date). Expected, Paid and Outstanding are amounts and are never filter
 * options; the contract totals above keep the full schedule.
 */
export const rentalPeriodColumns = defineLoadedTableColumns(
  ["due", "accrual", "status"] as const,
  { due: "Due", accrual: "Accrual evidence", status: "Status" },
  { due: "date", accrual: "text", status: "text" },
  {
    due: (p: Period) => p.dueDate?.slice(0, 10) || null,
    accrual: (p: Period) => accrualLabel(p),
    status: (p: Period) => p.status || null,
  }
);

function AccrualCell({ p, voucherLink }: { p: Period; voucherLink: (id: number) => string }) {
  return (
    <>
      {p.accrualVoucherId ? (
        <a className="underline" href={voucherLink(p.accrualVoucherId)}>
          Voucher #{p.accrualVoucherId}
        </a>
      ) : (
        accrualLabel(p)
      )}
      {(p.usedPrepaidAccount || p.usedAdvanceAccount) && (
        <div className="text-xs text-muted-foreground">Advance/prepaid recognition</div>
      )}
    </>
  );
}

function StatusCell({ p }: { p: Period }) {
  const differs = p.cacheDifference !== null && p.cacheDifference !== "0.00";
  return (
    <>
      {p.status}
      {differs && <div className="text-xs text-destructive">Cached paid differs by {p.cacheDifference}</div>}
    </>
  );
}

type PeriodColumn = DataTableColumnInput<Period>;
type VoucherLink = (id: number) => string;

function periodTableColumns(voucherLink: VoucherLink): PeriodColumn[] {
  return [
    { id: "due", header: "Due", phone: "title", cell: (p) => p.dueDate },
    { id: "expected", header: "Expected", numeric: true, cell: (p) => p.expected },
    { id: "paid", header: "Paid", numeric: true, cell: (p) => p.paid },
    { id: "outstanding", header: "Outstanding", numeric: true, cell: (p) => p.outstanding },
    { id: "accrual", header: "Accrual evidence", cell: (p) => <AccrualCell p={p} voucherLink={voucherLink} /> },
    { id: "status", header: "Status", cell: (p) => <StatusCell p={p} /> },
  ];
}

export function UnifiedRentalPeriodsCard({
  periods,
  scope,
  voucherLink,
}: {
  periods: Period[];
  /** Module, contract and as-of date; a change starts with no rules. */
  scope: string;
  voucherLink: (id: number) => string;
}) {
  const rules = useToolbarColumnRules(
    periods,
    rentalPeriodColumns,
    scope,
    "rental-accounting-periods",
    "Monthly rent column filters"
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Monthly rent / accrual / arrears</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {rules.controls}
        <DataTable
          maxHeight="var(--workspace-table-max-height)"
          emptyMessage={rules.noMatches ? "No months match these filters." : "No contractual month is due yet."}
          rows={rules.filteredRows}
          rowKey={(p) => p.year + "-" + p.month}
          rowProps={(p) => ({ className: "align-top", "data-testid": `row-rental-period-${p.year}-${p.month}` })}
          columns={periodTableColumns(voucherLink)}
        />
      </CardContent>
    </Card>
  );
}
