// Extracted from ./UnifiedRentalAccounting.tsx
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { Detail } from "./useUnifiedRentalAccountingStateTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { unifiedRentalCatalog, unifiedRentalText } from "@/i18n/catalog/unified-rental";
import { formatFixed } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";

type Period = Detail["periods"][number];

export function accrualLabel(p: Period): string {
  if (p.accrualVoucherId) return unifiedRentalText("unified-rental.voucherNumberValue", { id: p.accrualVoucherId });
  return p.accrualStale
    ? unifiedRentalText("unified-rental.staleAccrualLink")
    : unifiedRentalText("unified-rental.notAccrued");
}

/**
 * Monthly rent rules over the complete contract schedule (contract start to the
 * as-of date). Expected, Paid and Outstanding are amounts and are never filter
 * options; the contract totals above keep the full schedule.
 */
export const rentalPeriodColumns = defineLoadedTableColumns(
  ["due", "accrual", "status"] as const,
  {
    get due() {
      return unifiedRentalText("unified-rental.due");
    },
    get accrual() {
      return unifiedRentalText("unified-rental.accrualEvidence");
    },
    get status() {
      return unifiedRentalText("unified-rental.status");
    },
  },
  { due: "date", accrual: "text", status: "text" },
  {
    due: (p: Period) => p.dueDate?.slice(0, 10) || null,
    accrual: (p: Period) => accrualLabel(p),
    status: (p: Period) => p.status || null,
  }
);

function AccrualCell({ p, voucherLink }: { p: Period; voucherLink: (id: number) => string }) {
  const { t, tNode } = useModuleTranslation(unifiedRentalCatalog);
  return (
    <>
      {p.accrualVoucherId ? (
        <a className="underline" href={voucherLink(p.accrualVoucherId)}>
          {tNode("unified-rental.voucher", { accrualVoucherId: p.accrualVoucherId })}
        </a>
      ) : (
        accrualLabel(p)
      )}
      {(p.usedPrepaidAccount || p.usedAdvanceAccount) && (
        <div className="text-xs text-muted-foreground">{t("unified-rental.advancePrepaidRecognition")}</div>
      )}
    </>
  );
}

function StatusCell({ p }: { p: Period }) {
  const { tNode } = useModuleTranslation(unifiedRentalCatalog);
  const differs = p.cacheDifference !== null && p.cacheDifference !== "0.00";
  return (
    <>
      {p.status}
      {differs && (
        <div className="text-xs text-destructive">
          {tNode("unified-rental.cachedPaidDiffersBy", { cacheDifference: p.cacheDifference })}
        </div>
      )}
    </>
  );
}

type PeriodColumn = DataTableColumnInput<Period>;
type VoucherLink = (id: number) => string;

function periodTableColumns(voucherLink: VoucherLink): PeriodColumn[] {
  return [
    { id: "due", header: unifiedRentalText("unified-rental.due"), phone: "title", cell: (p) => p.dueDate },
    {
      id: "expected",
      header: unifiedRentalText("unified-rental.expected"),
      numeric: true,
      cell: (p) => p.expected,
      total: (rows) => formatFixed(sumRows(rows, (p) => p.expected)),
    },
    {
      id: "paid",
      header: unifiedRentalText("unified-rental.paid"),
      numeric: true,
      cell: (p) => p.paid,
      total: (rows) => formatFixed(sumRows(rows, (p) => p.paid)),
    },
    {
      id: "outstanding",
      header: unifiedRentalText("unified-rental.outstanding"),
      numeric: true,
      cell: (p) => p.outstanding,
      total: (rows) => formatFixed(sumRows(rows, (p) => p.outstanding)),
    },
    {
      id: "accrual",
      header: unifiedRentalText("unified-rental.accrualEvidence"),
      cell: (p) => <AccrualCell p={p} voucherLink={voucherLink} />,
    },
    { id: "status", header: unifiedRentalText("unified-rental.status"), cell: (p) => <StatusCell p={p} /> },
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
  const { t } = useModuleTranslation(unifiedRentalCatalog);
  const rules = useToolbarColumnRules(
    periods,
    rentalPeriodColumns,
    scope,
    "rental-accounting-periods",
    t("unified-rental.monthlyRentColumnFilters")
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("unified-rental.monthlyRentAccrualArrears")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {rules.controls}
        <DataTable
          maxHeight="var(--workspace-table-max-height)"
          emptyMessage={
            rules.noMatches ? t("unified-rental.noMonthsMatchThese") : t("unified-rental.noContractualMonthIs")
          }
          rows={rules.filteredRows}
          rowKey={(p) => p.year + "-" + p.month}
          rowProps={(p) => ({ className: "align-top", "data-testid": `row-rental-period-${p.year}-${p.month}` })}
          columns={periodTableColumns(voucherLink)}
        />
      </CardContent>
    </Card>
  );
}
