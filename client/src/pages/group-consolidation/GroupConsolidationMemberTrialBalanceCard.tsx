import { EmptyState } from "@/components/ui/page-state";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";

// Extracted from ./GroupConsolidationAccounting.tsx to keep that module under the source-size cap.
import { SearchField } from "@/components/ui/search-field";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useGroupConsolidationAccountingState } from "./useGroupConsolidationAccountingState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { groupConsolidationCatalog, groupConsolidationText } from "@/i18n/catalog/group-consolidation";

type TrialRow = ReturnType<typeof useGroupConsolidationAccountingState>["financialRows"][number];

/**
 * Member trial balance rules over the complete consolidation report rows.
 * Booked, movement, elimination and adjusted USD are amounts and are never
 * filter options.
 */
export const memberTrialBalanceColumns = defineLoadedTableColumns(
  ["company", "account", "financialClass"] as const,
  {
    get company() {
      return groupConsolidationText("group-consolidation.company");
    },
    get account() {
      return groupConsolidationText("group-consolidation.account");
    },
    get financialClass() {
      return groupConsolidationText("group-consolidation.class");
    },
  },
  { company: "text", account: "text", financialClass: "text" },
  {
    company: (r: TrialRow) => r.companyName || null,
    account: (r: TrialRow) => `${r.code ?? r.accountKind}: ${r.name}`,
    financialClass: (r: TrialRow) => r.financialClass || null,
  }
);

function trialBalanceColumns(): DataTableColumn<TrialRow>[] {
  return [
    {
      id: "company",
      header: groupConsolidationText("group-consolidation.company"),
      headerClassName: "p-2",
      className: "p-2",
      cell: (r) => r.companyName,
    },
    {
      id: "account",
      header: groupConsolidationText("group-consolidation.account"),
      headerClassName: "p-2",
      className: "p-2",
      cell: (r) => (
        <>
          {r.code ?? r.accountKind}: {r.name}
          {r.openingSideAssumed && (
            <div className="text-xs text-muted-foreground">
              {groupConsolidationText("group-consolidation.openingBalanceSideWas")}
            </div>
          )}
        </>
      ),
    },
    {
      id: "class",
      header: groupConsolidationText("group-consolidation.class"),
      headerClassName: "p-2",
      className: "p-2",
      cell: (r) => r.financialClass,
    },
    {
      id: "bookedUsd",
      header: groupConsolidationText("group-consolidation.bookedUsd"),
      numeric: true,
      headerClassName: "p-2",
      className: "p-2",
      cell: (r) => r.bookedUsd,
    },
    {
      id: "periodMovement",
      header: groupConsolidationText("group-consolidation.periodMovement"),
      numeric: true,
      headerClassName: "p-2",
      className: "p-2",
      cell: (r) => r.periodMovementUsd,
    },
    {
      id: "elimination",
      header: groupConsolidationText("group-consolidation.elimination"),
      numeric: true,
      headerClassName: "p-2",
      className: "p-2",
      cell: (r) => r.eliminationUsd,
    },
    {
      id: "adjustedUsd",
      header: groupConsolidationText("group-consolidation.adjustedUsd"),
      numeric: true,
      headerClassName: "p-2",
      className: "p-2",
      cell: (r) => r.adjustedUsd,
    },
  ];
}

function MemberTrialBalanceTable({ rows }: { rows: TrialRow[] }) {
  return (
    <div className="max-h-[650px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
      <DataTable
        columns={trialBalanceColumns()}
        rows={rows}
        rowKey={(r, i) => r.companyId + ":" + r.accountKind + ":" + r.accountId + ":" + i}
        rowProps={(r) => ({
          className: "border-b align-top",
          "data-testid": "row-consolidation-trial-" + r.companyId + "-" + r.accountKind + "-" + r.accountId,
        })}
      />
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
  const { t } = useModuleTranslation(groupConsolidationCatalog);
  const rules = useToolbarColumnRules(
    financialRows,
    memberTrialBalanceColumns,
    scope,
    "consolidation-trial",
    t("group-consolidation.memberTrialBalanceColumn")
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("group-consolidation.memberGlTrialBalance")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-3 items-center">
          <SearchField
            wrapperClassName="w-full sm:max-w-xs"
            placeholder={t("group-consolidation.searchCompanyAccountCode")}
            value={filter}
            onValueChange={setFilter}
          />
          <label className="flex gap-2 items-center text-sm">
            <input type="checkbox" checked={includeZero} onChange={(e) => setIncludeZero(e.target.checked)} />{" "}
            {t("group-consolidation.showZeroBalanceLines")}
          </label>
        </div>
        {rules.controls}
        <MemberTrialBalanceTable rows={rules.filteredRows} />
        {(financialRows.length === 0 || rules.noMatches) && (
          <EmptyState title={t("group-consolidation.noMatchingAccountBalances")} />
        )}
      </CardContent>
    </Card>
  );
}
