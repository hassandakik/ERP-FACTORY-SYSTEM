import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { MachineAttendanceReport } from "@shared/factoryMachineAttendanceContract";
import { attendanceToday } from "../attendanceEditPolicy";
import { MachineApprovalPanel } from "./MachineApprovalPanel";
import { MachineAttendanceFilters } from "./MachineAttendanceFilters";
import { MachineAttendanceSummary, UnassignedScans } from "./MachineAttendanceSummary";
import { MachineAttendanceTable } from "./MachineAttendanceTable";
import { MachineShiftEditor } from "./MachineShiftEditor";
import {
  filterMachineRows,
  useMachineAttendanceReport,
  useMachineAttendanceSubmit,
  useMachineSelection,
  type MachineAttendanceFilters as Filters,
  type MachineSelection,
} from "./useMachineAttendance";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";

type Props = { date?: string; kind?: "worker" | "employee" };
export function FactoryMachineAttendanceCard({ date, kind }: Props) {
  const company = useOptionalCompany()?.selectedCompany;
  if (
    !company ||
    !["factory", "factory_v2"].includes(company.companyType) ||
    !hasRolePermission(company.role, "company.privileged") ||
    company.assignedLocationId != null
  )
    return null;
  return (
    <CompanyMachineAttendance
      key={company.id + ":" + (date ?? "") + ":" + (kind ?? "all")}
      companyId={company.id}
      role={company.role}
      initialDate={date ?? attendanceToday()}
      kind={kind}
    />
  );
}

type CompanyProps = { companyId: number; role?: string; initialDate: string; kind?: "worker" | "employee" };

function CompanyMachineAttendance({ companyId, role, initialDate, kind }: CompanyProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState<Filters>({
    from: initialDate,
    to: initialDate,
    search: "",
    status: "",
    locationId: "",
  });
  const selection = useMachineSelection();
  const { query, validDates } = useMachineAttendanceReport(companyId, open, filters.from, filters.to);
  const request = useMachineAttendanceSubmit(companyId, selection);
  const { busy, notice } = request;
  return (
    <Card data-testid="factory-machine-attendance">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>{t("factory.factoryMachineAttendanceCard.machineAttendance")}</CardTitle>
            <CardDescription>
              {t("factory.factoryMachineAttendanceCard.liveFaceScanAttendanceShiftSchedules")}
            </CardDescription>
          </div>
          <Button
            variant="outline"
            aria-expanded={open}
            disabled={busy}
            onClick={() => {
              setOpen(!open);
              selection.clear();
            }}
          >
            {open ? t("factory.machineAttendanceTable.close") : t("factory.machineAttendance.openLiveAttendance")}
          </Button>
        </div>
      </CardHeader>
      {open && (
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {t("factory.factoryMachineAttendanceCard.scansAreProvisionalUntilApprovedExisting")}
          </p>
          <MachineAttendanceFilters
            filters={filters}
            onChange={(patch) => {
              setFilters((old) => ({ ...old, ...patch }));
              selection.clear();
            }}
            locations={query.data?.locations ?? []}
            busy={busy}
          >
            <Button variant="outline" disabled={!validDates || query.isFetching} onClick={() => void query.refetch()}>
              {t("factory.factoryMachineAttendanceCard.refreshScans")}
            </Button>
          </MachineAttendanceFilters>
          {!validDates && (
            <p role="alert" className="text-destructive text-sm">
              {t("factory.factoryMachineAttendanceCard.chooseAValidPeriodOfUp")}
              <ErrorHelpButton />
            </p>
          )}
          {query.isPending && validDates && (
            <p className="text-sm">{t("factory.factoryMachineAttendanceCard.loadingAttendance")}</p>
          )}
          {query.isError && (
            <p role="alert" className="text-destructive text-sm">
              {query.error instanceof Error ? query.error.message : t("factory.machineAttendance.unableToLoad")}
              <ErrorHelpButton />
            </p>
          )}
          {notice.message && (
            <p
              role={notice.failed ? "alert" : "status"}
              className={notice.failed ? "text-destructive text-sm" : "text-sm"}
            >
              {notice.message}
            </p>
          )}
          {query.data && validDates && (
            <MachineAttendanceReview
              data={query.data}
              filters={filters}
              kind={kind}
              role={role}
              selection={selection}
              request={request}
              disabled={busy || query.isError}
            />
          )}
        </CardContent>
      )}
    </Card>
  );
}

type ReviewProps = {
  data: MachineAttendanceReport;
  filters: Filters;
  kind?: "worker" | "employee";
  role?: string;
  selection: MachineSelection;
  request: ReturnType<typeof useMachineAttendanceSubmit>;
  disabled: boolean;
};

/** Everything that needs a loaded report: totals, shift editor, day table and approval. */
function MachineAttendanceReview({ data, filters, kind, role, selection, request, disabled }: ReviewProps) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { from, to } = filters;
  const { submit, busy } = request;
  const { selected } = selection;
  const rows = filterMachineRows(data.rows, filters, kind);
  const chosen = rows.filter((row) => selected[row.id] === row.fingerprint && row.canApprove);
  return (
    <>
      <MachineAttendanceSummary rows={rows} />
      <MachineShiftEditor key={from + ":" + to} data={data} kind={kind} disabled={disabled} submit={submit} />
      <UnassignedScans data={data} />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={disabled} onClick={() => selection.selectReady(rows)}>
          {t("factory.factoryMachineAttendanceCard.selectReadyExcludingAbsences")}
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={selection.clear}>
          {t("factory.factoryMachineAttendanceCard.clearSelection")}
        </Button>
        <span className="text-sm">
          {t("factory.factoryMachineAttendanceCard.selectedMax100", { count: Object.keys(selected).length })}
        </span>
      </div>
      <MachineAttendanceTable
        rows={rows}
        from={from}
        to={to}
        selected={selected}
        onSelect={selection.select}
        disabled={disabled}
      />
      <MachineApprovalPanel
        companyId={data.companyId}
        role={role}
        chosen={chosen}
        selection={selection}
        disabled={disabled}
        busy={busy}
        submit={submit}
      />
    </>
  );
}
