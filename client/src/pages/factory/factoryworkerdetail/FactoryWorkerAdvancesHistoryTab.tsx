import { labelSet } from "@/i18n/labelSet";
import type { DataTableColumn } from "@/components/ui/data-table";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./FactoryWorkerDetailTabs.tsx
import { Banknote } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";

import { Skeleton } from "@/components/ui/skeleton";
import type { useFactoryWorkerDetailViewTabs } from "./useFactoryWorkerDetailViewTabs";
import type { FactoryWorkerDetailModelProps } from "./FactoryWorkerDetailView";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText, FactoryStaffMessage } from "@/i18n/catalog/factory-staff";
import { sumRows } from "@/lib/sumRows";

type AdvanceRow = NonNullable<FactoryWorkerDetailModelProps["model"]["workerAdvances"]>[number];
const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);
const advanceColumns = defineLoadedTableColumns(
  ["date", "type", "status"] as const,
  labelSet(
    { date: "factory-staff.date2", type: "factory-staff.type", status: "factory-staff.status" },
    factoryStaffText
  ),
  { date: "date", type: "text", status: "text" },
  {
    date: (r: AdvanceRow) => day(r.advanceDate),
    type: (r: AdvanceRow) =>
      r.repaymentType === "manual_repayment"
        ? factoryStaffText("factory-staff.loan")
        : factoryStaffText("factory-staff.salaryDeduction"),
    status: (r: AdvanceRow) =>
      r.fullyPaid ? factoryStaffText("factory-staff.repaid") : factoryStaffText("factory-staff.outstanding"),
  }
);

const TYPE_TO_NOTES_COLUMNS: DataTableColumn<AdvanceRow>[] = [
  {
    id: "type",
    header: <FactoryStaffMessage k="factory-staff.type" />,
    cell: (adv) => (
      <Badge variant="secondary" className="text-xs">
        {adv.repaymentType === "manual_repayment" ? (
          <FactoryStaffMessage k="factory-staff.loan" />
        ) : (
          <FactoryStaffMessage k="factory-staff.salaryDeduction" />
        )}
      </Badge>
    ),
  },
  {
    id: "status",
    header: <FactoryStaffMessage k="factory-staff.status" />,
    cell: (adv) => (
      <Badge variant={adv.fullyPaid ? "outline" : "default"} className="text-xs">
        {adv.fullyPaid ? (
          <FactoryStaffMessage k="factory-staff.repaid" />
        ) : (
          <FactoryStaffMessage k="factory-staff.outstanding" />
        )}
      </Badge>
    ),
  },
  {
    id: "notes",
    header: <FactoryStaffMessage k="factory-staff.notes" />,
    className: "text-xs text-muted-foreground max-w-xs truncate",
    cell: (adv) => adv.notes || "—",
  },
];

function workerAdvancesHistoryTabColumns({
  model,
  fmtNum,
}: {
  model: {
    model: FactoryWorkerDetailModelProps["model"];
    tabs: ReturnType<typeof useFactoryWorkerDetailViewTabs>;
    infoRow: (label: string, value: string | number | null | undefined, testId?: string) => React.ReactNode;
    worker: NonNullable<FactoryWorkerDetailModelProps["model"]["worker"]>;
  }["model"];
  fmtNum: (
    amount: number | string | null | undefined,
    minimumFractionDigits?: number,
    maximumFractionDigits?: number
  ) => string;
}): DataTableColumn<AdvanceRow>[] {
  return [
    {
      id: "date",
      header: factoryStaffText("factory-staff.date2"),
      className: "text-xs text-muted-foreground whitespace-nowrap",
      cell: (adv) => model.formatDate(adv.advanceDate),
    },
    {
      id: "amount",
      header: factoryStaffText("factory-staff.amount"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (adv) => fmtNum(adv.amount),
      total: (rows) => fmtNum(sumRows(rows, (adv) => adv.amount)),
    },
    {
      id: "remaining",
      header: factoryStaffText("factory-staff.remaining2"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (adv) => fmtNum(adv.remainingBalance),
      total: (rows) => fmtNum(sumRows(rows, (adv) => adv.remainingBalance)),
    },
    ...TYPE_TO_NOTES_COLUMNS,
  ];
}

export function FactoryWorkerAdvancesHistoryTab({
  model,
}: {
  model: {
    model: FactoryWorkerDetailModelProps["model"];
    tabs: ReturnType<typeof useFactoryWorkerDetailViewTabs>;
    infoRow: (label: string, value: string | number | null | undefined, testId?: string) => React.ReactNode;
    worker: NonNullable<FactoryWorkerDetailModelProps["model"]["worker"]>;
  }["model"];
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const fmtNum = useDisplayUsdFormatter();
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    model.advancesLoading ? [] : (model.workerAdvances ?? []),
    advanceColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, model.workerId, model.advancesLoading]),
    "worker-advance-history",
    t("factory-staff.advanceHistoryFilters")
  );
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Banknote className="h-4 w-4" />
          {t("factory-staff.advancesGiven")}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {model.advancesLoading ? (
          <div className="p-4 space-y-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : !model.workerAdvances?.length ? (
          <div className="text-center py-8 text-muted-foreground">
            <p className="text-sm">{t("factory-staff.noAdvancesGiven")}</p>
          </div>
        ) : (
          <div className="table-responsive">
            <div className="p-3">{rules.controls}</div>
            {rules.noMatches && (
              <p className="p-3 text-sm text-muted-foreground">{t("factory-staff.noAdvancesMatchThe")}</p>
            )}
            <DataTable
              columns={workerAdvancesHistoryTabColumns({ model, fmtNum })}
              rows={rules.filteredRows}
              rowKey={(adv) => adv.id}
              rowProps={(adv) => ({ "data-testid": `row-statement-advance-${adv.id}` })}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
