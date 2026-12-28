import { labelSet } from "@/i18n/labelSet";
import type { DataTableColumn } from "@/components/ui/data-table";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryWorkerDetailTabs.tsx
import { DollarSign, Wrench, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";

import { Skeleton } from "@/components/ui/skeleton";
import { PAYROLL_STATUS } from "./utils";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { useFactoryWorkerDetailViewTabs } from "./useFactoryWorkerDetailViewTabs";
import type { FactoryWorkerDetailModelProps } from "./FactoryWorkerDetailView";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText, FactoryStaffMessage } from "@/i18n/catalog/factory-staff";
import { sumRows } from "@/lib/sumRows";

type PayrollRow = NonNullable<FactoryWorkerDetailModelProps["model"]["payrolls"]>[number];
/** One payroll with the badge for its status. */
type PayrollLine = { p: PayrollRow; cfg: { label: string; className: string } };
const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);
const payrollColumns = defineLoadedTableColumns(
  ["period", "status", "paid"] as const,
  labelSet(
    { period: "factory-staff.period", status: "factory-staff.status", paid: "factory-staff.paidOn" },
    factoryStaffText
  ),
  { period: "text", status: "text", paid: "date" },
  {
    period: (r: PayrollRow) => [day(r.periodStart), day(r.periodEnd)].filter(Boolean).join(" – ") || null,
    status: (r: PayrollRow) => (PAYROLL_STATUS[r.status] || PAYROLL_STATUS.DRAFT).label,
    paid: (r: PayrollRow) => day(r.paidAt),
  }
);

const PERIOD_COLUMN: DataTableColumn<PayrollLine> = {
  id: "period",
  header: <FactoryStaffMessage k="factory-staff.period" />,
  className: "text-xs text-muted-foreground whitespace-nowrap",
  cell: ({ p }) => (
    <>
      {p.periodStart?.slice(0, 10)} – {p.periodEnd?.slice(0, 10)}
    </>
  ),
};

const STATUS_COLUMN: DataTableColumn<PayrollLine> = {
  id: "status",
  header: <FactoryStaffMessage k="factory-staff.status" />,
  cell: ({ cfg }) => (
    <Badge variant="outline" className={`text-xs ${cfg.className}`}>
      {cfg.label}
    </Badge>
  ),
};

function workerPayrollHistoryTabColumns({
  fmtNum,
  model,
}: {
  fmtNum: (
    amount: number | string | null | undefined,
    minimumFractionDigits?: number,
    maximumFractionDigits?: number
  ) => string;
  model: {
    model: FactoryWorkerDetailModelProps["model"];
    tabs: ReturnType<typeof useFactoryWorkerDetailViewTabs>;
    infoRow: (label: string, value: string | number | null | undefined, testId?: string) => React.ReactNode;
    worker: NonNullable<FactoryWorkerDetailModelProps["model"]["worker"]>;
  }["model"];
}): DataTableColumn<PayrollLine>[] {
  return [
    PERIOD_COLUMN,
    {
      id: "base",
      header: factoryStaffText("factory-staff.base"),
      numeric: true,
      className: "font-mono text-sm",
      cell: ({ p }) => fmtNum(p.baseSalary),
      total: (rows) => fmtNum(sumRows(rows, ({ p }) => p.baseSalary)),
    },
    {
      id: "transport",
      header: factoryStaffText("factory-staff.transport"),
      numeric: true,
      className: "font-mono text-sm",
      cell: ({ p }) => fmtNum(p.transport || "0"),
      total: (rows) => fmtNum(sumRows(rows, ({ p }) => p.transport)),
    },
    {
      id: "bonus",
      header: factoryStaffText("factory-staff.bonus"),
      numeric: true,
      className: "font-mono text-sm",
      cell: ({ p }) => fmtNum(p.bonuses),
      total: (rows) => fmtNum(sumRows(rows, ({ p }) => p.bonuses)),
    },
    {
      id: "advances",
      header: factoryStaffText("factory-staff.advances"),
      numeric: true,
      className: "font-mono text-sm",
      cell: ({ p }) => fmtNum(p.advances),
      total: (rows) => fmtNum(sumRows(rows, ({ p }) => p.advances)),
    },
    {
      id: "net",
      header: factoryStaffText("factory-staff.net"),
      numeric: true,
      className: "font-mono text-sm font-semibold",
      cell: ({ p }) => fmtNum(p.netSalary),
      total: (rows) => fmtNum(sumRows(rows, ({ p }) => p.netSalary)),
    },
    STATUS_COLUMN,
    {
      id: "paidOn",
      header: factoryStaffText("factory-staff.paidOn"),
      className: "text-xs text-muted-foreground",
      cell: ({ p }) => (p.paidAt ? model.formatDate(p.paidAt) : "—"),
    },
    {
      id: "actions",
      header: "",
      label: factoryStaffText("factory-staff.actions"),
      cell: ({ p }) => <WorkerPayrollActions payroll={p} model={model} />,
    },
  ];
}

export function FactoryWorkerPayrollHistoryTab({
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
    model.payrollsLoading ? [] : (model.payrolls ?? []),
    payrollColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, model.workerId, model.payrollsLoading]),
    "worker-payroll-history",
    t("factory-staff.payrollHistoryFilters")
  );
  return (
    <Card>
      <CardContent className="p-0">
        {model.payrollsLoading ? (
          <div className="p-4 space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : !model.payrolls?.length ? (
          <div className="text-center py-12 text-muted-foreground">
            <DollarSign className="mx-auto h-8 w-8 mb-3 opacity-30" />
            <p className="font-medium">{t("factory-staff.noPayrollRecords")}</p>
          </div>
        ) : (
          <div className="table-responsive">
            <div className="p-3">{rules.controls}</div>
            {rules.noMatches && (
              <p className="p-3 text-sm text-muted-foreground">{t("factory-staff.noPayrollRecordsMatch")}</p>
            )}
            <DataTable
              columns={workerPayrollHistoryTabColumns({ fmtNum, model })}
              rows={rules.filteredRows.map((p) => {
                const cfg = PAYROLL_STATUS[p.status] || PAYROLL_STATUS.DRAFT;
                return { p, cfg };
              })}
              rowKey={({ p }) => p.id}
              rowProps={({ p }) => ({ "data-testid": `row-payroll-${p.id}` })}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function WorkerPayrollActions({
  payroll: p,
  model,
}: {
  payroll: PayrollRow;
  model: FactoryWorkerDetailModelProps["model"];
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex items-center gap-1">
      <Button
        size="icon"
        variant="ghost"
        onClick={() => model.setDetailPayrollId(p.id)}
        data-testid={`button-detail-payroll-${p.id}`}
        title={t("factory-staff.viewDetails")}
      >
        <Eye className="h-4 w-4 text-muted-foreground" />
      </Button>
      {model.canChangeExistingRecords && p.status !== "PAID" && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            model.setPayTargetId(p.id);
            model.setPayCashAccountId("");
            model.setPayOpen(true);
          }}
          data-testid={`button-pay-payroll-${p.id}`}
        >
          {t("factory-staff.pay")}
        </Button>
      )}
      {model.canChangeExistingRecords &&
        model.isDeveloper &&
        (p.status === "PAID" || p.status === "APPROVED") &&
        !p.cashAccountId && (
          <Button
            size="icon"
            variant="ghost"
            onClick={() => {
              model.setFixAcctTargetId(p.id);
              model.setFixAcctCashId("");
              model.setFixAcctOpen(true);
            }}
            data-testid={`button-fix-acct-${p.id}`}
            title={t("factory-staff.generateMissingAccountingEntry")}
          >
            <Wrench className="h-4 w-4 text-warning-soft-foreground" />
          </Button>
        )}
    </div>
  );
}
