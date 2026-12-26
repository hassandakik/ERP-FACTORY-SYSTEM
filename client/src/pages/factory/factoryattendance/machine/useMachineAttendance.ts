import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { API } from "@/lib/api/endpoints";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import {
  MACHINE_ATTENDANCE_PATH as PATH,
  machineAttendanceAction,
  machineDate,
  type MachineAttendanceAction,
  type MachineAttendanceReport,
  type MachineAttendanceRow,
} from "@shared/factoryMachineAttendanceContract";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { machineStatus } from "./machineAttendanceExport";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export type MachineAttendanceFilters = { from: string; to: string; search: string; status: string; locationId: string };
type ActionResult = { created?: number; replaced?: number; approved?: number; alreadyApproved?: number };

const MAX_SELECTED = 100;

function isValidPeriod(from: string, to: string): boolean {
  return (
    machineDate.safeParse(from).success &&
    machineDate.safeParse(to).success &&
    from <= to &&
    Date.parse(to) - Date.parse(from) <= 30 * 86_400_000
  );
}

/** The live report of the chosen period, refreshed every 30 seconds while the card is open. */
export function useMachineAttendanceReport(companyId: number, open: boolean, from: string, to: string) {
  const { t: mt } = useModuleTranslation(factoryStaffCatalog);
  const validDates = isValidPeriod(from, to);
  const query = useQuery<MachineAttendanceReport>({
    queryKey: companyQueryKey(PATH, companyId, from, to),
    queryFn: async () => {
      const response = await factoryApiRequest(
        "GET",
        PATH + "?" + new URLSearchParams({ companyId: String(companyId), from, to })
      );
      const data: MachineAttendanceReport = await response.json();
      if (data.companyId !== companyId || data.from !== from || data.to !== to)
        throw new Error(mt("factory-staff.attendanceScopeChanged"));
      return data;
    },
    enabled: open && validDates,
    refetchInterval: open ? 30_000 : false,
    retry: false,
  });
  return { query, validDates };
}

export function filterMachineRows(
  rows: readonly MachineAttendanceRow[],
  { search, status, locationId }: MachineAttendanceFilters,
  kind?: MachineAttendanceRow["kind"]
): MachineAttendanceRow[] {
  return rows.filter(
    (row) =>
      (!kind || row.kind === kind) &&
      (!status || machineStatus(row) === status) &&
      (!locationId || row.locationId === Number(locationId)) &&
      (row.name + " " + (row.code ?? "")).toLowerCase().includes(search.toLowerCase())
  );
}

const NO_CONFIRMATION = { reconciled: false, absences: false, adminUsername: "", adminPassword: "" };
export type ApprovalConfirmation = typeof NO_CONFIRMATION;

/** Selected days with the evidence fingerprint seen when they were ticked, and the reviewer's confirmations. */
export function useMachineSelection() {
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [confirmation, setConfirmation] = useState<ApprovalConfirmation>(NO_CONFIRMATION);
  const confirm = (patch: Partial<ApprovalConfirmation>) => setConfirmation((old) => ({ ...old, ...patch }));
  // A changed selection has to be confirmed again.
  const unconfirm = () => confirm({ reconciled: false, absences: false });
  return {
    selected,
    confirmation,
    confirm,
    clear: () => {
      setSelected({});
      setConfirmation(NO_CONFIRMATION);
    },
    select: (row: MachineAttendanceRow, checked: boolean) => {
      unconfirm();
      setSelected((old) => {
        const next = { ...old };
        if (checked && Object.keys(next).length < MAX_SELECTED) next[row.id] = row.fingerprint;
        else if (!checked) delete next[row.id];
        return next;
      });
    },
    selectReady: (rows: readonly MachineAttendanceRow[]) => {
      unconfirm();
      const ready = rows.filter((row) => row.canApprove && row.calculation.status !== "Absent");
      setSelected(Object.fromEntries(ready.slice(0, MAX_SELECTED).map((row) => [row.id, row.fingerprint])));
    },
  };
}
export type MachineSelection = ReturnType<typeof useMachineSelection>;

/** Saves a schedule or an approval and refreshes every attendance and payroll list that shows it. */
export function useMachineAttendanceSubmit(companyId: number, selection: MachineSelection) {
  const { t } = useModuleTranslation(factoryCatalog);
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState({ message: "", failed: false });

  async function submit(action: MachineAttendanceAction): Promise<boolean> {
    if (busy) return false;
    const parsed = machineAttendanceAction.safeParse(action);
    if (!parsed.success) {
      setNotice({ message: t("factory.machineAttendance.checkRequiredFields"), failed: true });
      return false;
    }
    setBusy(true);
    setNotice({ message: "", failed: false });
    try {
      const response = await factoryApiRequest("POST", PATH, parsed.data);
      const { created = 0, replaced = 0, approved = 0, alreadyApproved = 0 }: ActionResult = await response.json();
      const message =
        action.action === "schedule"
          ? t("factory.machineAttendance.scheduleSaved", { created, replaced })
          : t("factory.machineAttendance.approvalSaved", { approved, alreadyApproved });
      setNotice({ message, failed: false });
      selection.clear();
      await Promise.all([
        client.invalidateQueries({ queryKey: companyQueryKey(PATH, companyId) }),
        client.invalidateQueries({ queryKey: [API.factory.attendance.path] }),
        client.invalidateQueries({ queryKey: [API.factory.employeeAttendance.path] }),
        client.invalidateQueries({ queryKey: [API.factory.payrolls.path] }),
      ]);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : t("factory.machineAttendance.requestFailed");
      setNotice({ message, failed: true });
      return false;
    } finally {
      setBusy(false);
      selection.confirm({ adminPassword: "" });
    }
  }
  return { submit, busy, notice };
}
