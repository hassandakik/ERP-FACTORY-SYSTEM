import { statusLabel } from "../factoryattendance/machine/machineAttendanceLabels";
import { labelSet } from "@/i18n/labelSet";
import type { DataTableColumn } from "@/components/ui/data-table";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
/**
 * Read-only attendance history for one worker or employee, shown as a tab on
 * both detail pages, with the same Excel / PDF / Print export. Each page
 * passes its own existing per-person endpoint; marking attendance stays on
 * the hub's Attendance tab.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { getDefaultPeriodValue, type PeriodFilterValue } from "@/components/ui/period-filter";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { STATUS_COLORS, STATUS_OPTIONS } from "../factoryattendance/utils";
import { exportPeopleTableExcel, exportPeopleTablePdf, printPeopleTable, type PeopleExportSpec } from "./peopleExport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText, FactoryStaffMessage } from "@/i18n/catalog/factory-staff";

export interface PersonAttendanceRecord {
  id: number;
  attendanceDate: string;
  status: string;
  notes: string | null;
}

export interface PersonAttendancePanelProps {
  /** Existing per-person endpoint without query string, e.g. `/api/factory/attendance/worker/12`. */
  endpoint: string;
  personName: string;
  /** "worker" / "employee": used in the export title and file name. */
  kind: "worker" | "employee";
  formatDate: (value: string) => string;
}

const attendanceColumns = defineLoadedTableColumns(
  ["date", "status"] as const,
  labelSet({ date: "factory-staff.date2", status: "factory-staff.status" }, factoryStaffText),
  { date: "date", status: "text" },
  {
    date: (r: PersonAttendanceRecord) => r.attendanceDate?.slice(0, 10) || null,
    status: (r: PersonAttendanceRecord) => r.status,
  }
);

const STATUS_TO_NOTES_COLUMNS: DataTableColumn<PersonAttendanceRecord>[] = [
  {
    id: "status",
    header: <FactoryStaffMessage k="factory-staff.status" />,
    cell: (record) => (
      <Badge variant="outline" className={STATUS_COLORS[record.status] ?? ""}>
        {statusLabel(record.status)}
      </Badge>
    ),
  },
  {
    id: "notes",
    header: <FactoryStaffMessage k="factory-staff.notes" />,
    className: "text-sm text-muted-foreground",
    cell: (record) => record.notes || "—",
  },
];

export function PersonAttendancePanel({ endpoint, personName, kind, formatDate }: PersonAttendancePanelProps) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const [period, setPeriod] = useState<PeriodFilterValue>(() => getDefaultPeriodValue("this_month"));
  const [busy, setBusy] = useState(false);
  const from = period.fromDate;
  const to = period.toDate;
  const ready = Boolean(selectedCompany?.id && from && to);

  const { data, isLoading, isError, refetch } = useQuery<PersonAttendanceRecord[]>({
    queryKey: companyQueryKey(endpoint, selectedCompany?.id, from, to, selectedCompany?.role),
    placeholderData: () => undefined,
    enabled: ready,
    queryFn: async () => {
      const params = new URLSearchParams({ startDate: from, endDate: to });
      const res = await fetch(`${endpoint}?${params.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error(t("factory-staff.failedToLoadAttendance"));
      return res.json();
    },
  });
  const records = data ?? [];
  const rules = useToolbarColumnRules(
    ready && !isLoading && !isError ? records : [],
    attendanceColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, endpoint, from, to]),
    "person-attendance",
    t("factory-staff.attendanceColumnFilters")
  );
  const counts = STATUS_OPTIONS.map((status) => ({
    status,
    count: records.filter((record) => record.status === status).length,
  }));

  const title = kind === "worker" ? t("factory-staff.workerAttendance") : t("factory-staff.employeeAttendance");
  const spec = (): PeopleExportSpec<PersonAttendanceRecord> => ({
    title,
    fileStem: `${personName} attendance`,
    subtitle: personName,
    period: { from, to },
    columns: [
      { header: "#", type: "integer", width: 6, value: (_record, index) => index + 1 },
      { header: t("factory-staff.date2"), width: 16, value: (record) => formatDate(record.attendanceDate) },
      { header: t("factory-staff.status"), width: 14, value: (record) => statusLabel(record.status) },
      { header: t("factory-staff.notes"), width: 40, value: (record) => record.notes ?? "" },
    ],
    rows: records,
    footer: [null, "", counts.map(({ status, count }) => `${statusLabel(status)}: ${count}`).join(", "), ""],
  });

  const run = async (format: "excel" | "pdf") => {
    setBusy(true);
    try {
      if (format === "excel") await exportPeopleTableExcel(spec());
      else await exportPeopleTablePdf(spec());
    } catch (error) {
      toast({
        title: t("factory-staff.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-staff.pleaseTryAgain"),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };
  const print = () => {
    if (!printPeopleTable(spec())) {
      toast({
        title: t("factory-staff.printFailed"),
        description: t("factory-staff.allowPopUpsTo"),
        variant: "destructive",
      });
    }
  };
  const renderReportExportMenu = () => (
    <div className="space-y-4" data-testid="person-attendance-panel">
      <div className="flex flex-wrap items-center gap-3">
        <ReportPeriodFilter
          scopeKey={endpoint}
          value={period}
          onChange={setPeriod}
          data-testid="filter-person-attendance-period"
        />
        <div className="ms-auto">
          <ExcelSection busy={busy} records={records} run={run} print={print} />
        </div>
      </div>

      {ready && records.length > 0 && renderAttendanceCounts(counts)}

      <Card>
        <CardContent className="p-0">
          <div className="px-3">{rules.controls}</div>
          {rules.noMatches && (
            <p className="p-3 text-sm text-muted-foreground">{t("factory-staff.noAttendanceRowsMatch")}</p>
          )}
          {!ready ? (
            <EmptyState title={t("factory-staff.chooseAStartAnd")} className="border-0" />
          ) : isLoading ? (
            <LoadingState className="border-0" />
          ) : isError ? (
            <ErrorState
              onAction={() => void refetch()}
              actionLabel={t("factory-staff.tryAgain")}
              className="border-0"
            />
          ) : records.length === 0 ? (
            <EmptyState title={t("factory-staff.noAttendanceRecordedFor")} className="border-0" />
          ) : (
            <DataTable
              columns={[
                {
                  id: "date",
                  header: t("factory-staff.date2"),
                  className: "whitespace-nowrap text-sm",
                  cell: (record) => formatDate(record.attendanceDate),
                },
                ...STATUS_TO_NOTES_COLUMNS,
              ]}
              rows={rules.filteredRows}
              rowKey={(record) => record.id}
              rowProps={(record) => ({ "data-testid": `row-person-attendance-${record.id}` })}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
  return renderReportExportMenu();
}

function renderAttendanceCounts(counts: readonly { status: (typeof STATUS_OPTIONS)[number]; count: number }[]) {
  return (
    <div className="flex flex-wrap gap-2" data-testid="person-attendance-counts">
      {counts.map(({ status, count }) => (
        <Badge key={status} variant="outline" className={`gap-1 ${STATUS_COLORS[status] ?? ""}`}>
          {statusLabel(status)}
          <span className="font-semibold tabular-nums">{count}</span>
        </Badge>
      ))}
    </div>
  );
}

function ExcelSection({
  busy,
  records,
  run,
  print,
}: {
  busy: boolean;
  records: PersonAttendanceRecord[];
  run: (format: "excel" | "pdf") => Promise<void>;
  print: () => void;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <ReportExportMenu
      busy={busy}
      disabled={!records.length}
      data-testid="button-person-attendance-export"
      options={[
        { id: "excel", label: t("factory-staff.excel"), kind: "excel", onSelect: () => run("excel") },
        { id: "pdf", label: "PDF", kind: "pdf", onSelect: () => run("pdf") },
        { id: "print", label: t("factory-staff.print"), kind: "print", onSelect: print },
      ]}
    />
  );
}
