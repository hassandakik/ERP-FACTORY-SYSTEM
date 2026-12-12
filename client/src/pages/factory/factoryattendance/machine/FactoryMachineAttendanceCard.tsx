import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { MACHINE_ATTENDANCE_PATH as PATH, machineAttendanceAction, machineDate, type MachineAttendanceAction,
  type MachineAttendanceReport, type MachineAttendanceRow } from "@shared/factoryMachineAttendanceContract";
import { attendanceToday, canSkipAttendanceApproval } from "../attendanceEditPolicy";
import { MachineShiftEditor } from "./MachineShiftEditor";
import { MachineAttendanceTable, machineStatus } from "./MachineAttendanceTable";

type Props = { date?: string; kind?: "worker" | "employee" };
export function FactoryMachineAttendanceCard({ date, kind }: Props) {
  const company = useOptionalCompany()?.selectedCompany;
  if (!company || !["factory", "factory_v2"].includes(company.companyType) ||
      !hasRolePermission(company.role, "company.privileged") || company.assignedLocationId != null) return null;
  return <CompanyMachineAttendance key={company.id + ":" + (date ?? "") + ":" + (kind ?? "all")}
    companyId={company.id} role={company.role} initialDate={date ?? attendanceToday()} kind={kind} />;
}

function CompanyMachineAttendance({ companyId, role, initialDate, kind }: {
  companyId: number; role?: string; initialDate: string; kind?: "worker" | "employee";
}) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(initialDate);
  const [to, setTo] = useState(initialDate);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [locationId, setLocationId] = useState("");
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [reconciled, setReconciled] = useState(false);
  const [absences, setAbsences] = useState(false);
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const validDates = machineDate.safeParse(from).success && machineDate.safeParse(to).success &&
    from <= to && Date.parse(to) - Date.parse(from) <= 30 * 86_400_000;
  const query = useQuery<MachineAttendanceReport>({
    queryKey: companyQueryKey(PATH, companyId, from, to),
    queryFn: async () => {
      const response = await factoryApiRequest("GET", PATH + "?" + new URLSearchParams({ companyId: String(companyId), from, to }));
      const data: MachineAttendanceReport = await response.json();
      if (data.companyId !== companyId || data.from !== from || data.to !== to) throw new Error("Attendance scope changed");
      return data;
    },
    enabled: open && validDates,
    refetchInterval: open ? 15000 : false,
    retry: false,
  });
  const data = query.data;
  const rows = (data?.rows ?? []).filter((row) => (!kind || row.kind === kind) &&
    (!status || machineStatus(row) === status) && (!locationId || row.locationId === Number(locationId)) &&
    (row.name + " " + (row.code ?? "")).toLowerCase().includes(search.toLowerCase()));
  const chosen = rows.filter((row) => selected[row.id] === row.fingerprint && row.canApprove);
  const count = Object.keys(selected).length;
  const stale = count !== chosen.length;
  const hasAbsences = chosen.some((row) => row.calculation.status === "Absent");
  const earlier = chosen.filter((row) => row.date < attendanceToday()).map((row) => row.date);
  const requiresAdmin = earlier.length > 0 && !canSkipAttendanceApproval(role, earlier);
  const disabled = busy || !data || query.isError || !validDates;
  const clear = () => { setSelected({}); setReconciled(false); setAbsences(false); setAdminUsername(""); setAdminPassword(""); };
  const select = (row: MachineAttendanceRow, checked: boolean) => {
    setReconciled(false);
    setAbsences(false);
    setSelected((old) => {
      const next = { ...old };
      if (checked && Object.keys(next).length < 100) next[row.id] = row.fingerprint;
      else if (!checked) delete next[row.id];
      return next;
    });
  };
  async function submit(action: MachineAttendanceAction): Promise<boolean> {
    if (busy) return false;
    const parsed = machineAttendanceAction.safeParse(action);
    if (!parsed.success) {
      setFailed(true); setMessage("Check required fields, dates and selection.");
      return false;
    }
    setBusy(true); setFailed(false); setMessage("");
    try {
      const response = await factoryApiRequest("POST", PATH, parsed.data);
      const result: { created?: number; replaced?: number; approved?: number; alreadyApproved?: number } = await response.json();
      setMessage(action.action === "schedule" ? String(result.created ?? 0) + " scheduled, " + String(result.replaced ?? 0) + " replaced."
        : String(result.approved ?? 0) + " approved; " + String(result.alreadyApproved ?? 0) + " already approved.");
      clear();
      await Promise.all([
        client.invalidateQueries({ queryKey: companyQueryKey(PATH, companyId) }),
        client.invalidateQueries({ queryKey: ["/api/factory/attendance"] }),
        client.invalidateQueries({ queryKey: ["/api/factory/employee-attendance"] }),
        client.invalidateQueries({ queryKey: ["/api/factory/payrolls"] }),
      ]);
      return true;
    } catch (error) {
      setFailed(true); setMessage(error instanceof Error ? error.message : "Attendance request failed. Refresh before retrying.");
      return false;
    } finally {
      setBusy(false); setAdminPassword("");
    }
  }
  return <Card data-testid="factory-machine-attendance">
    <CardHeader>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><CardTitle>Machine Attendance</CardTitle><CardDescription>Live face-scan attendance, shift schedules and payroll review.</CardDescription></div>
        <Button variant="outline" aria-expanded={open} disabled={busy} onClick={() => { setOpen(!open); clear(); }}>{open ? "Close" : "Open live attendance"}</Button>
      </div>
    </CardHeader>
    {open && <CardContent className="space-y-4">
      <p className="text-sm text-muted-foreground">Scans are provisional until approved. Existing manual attendance is preserved. Missing punches, device outages and unassigned scans require review; no automatic salary deduction.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Label className="space-y-1">From<Input type="date" value={from} disabled={busy} onChange={(e) => { setFrom(e.target.value); clear(); }} /></Label>
        <Label className="space-y-1">To<Input type="date" value={to} disabled={busy} onChange={(e) => { setTo(e.target.value); clear(); }} /></Label>
        <Label className="space-y-1">Search<Input value={search} onChange={(e) => { setSearch(e.target.value); clear(); }} /></Label>
        <Label className="space-y-1">Status<select className="block h-10 w-full rounded-md border bg-background px-3" value={status} onChange={(e) => { setStatus(e.target.value); clear(); }}>
          <option value="">All statuses</option>{["Present", "Late", "Half Day", "Absent", "Leave", "Rest", "Holiday", "Pending", "Missing punch", "Needs review", "Changed after approval"].map((value) => <option key={value}>{value}</option>)}
        </select></Label>
        <Label className="space-y-1">Location<select className="block h-10 w-full rounded-md border bg-background px-3" value={locationId} onChange={(e) => { setLocationId(e.target.value); clear(); }}>
          <option value="">All locations</option>{data?.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select></Label>
        <div className="flex items-end"><Button variant="outline" disabled={!validDates || query.isFetching} onClick={() => void query.refetch()}>Refresh scans</Button></div>
      </div>
      {!validDates && <p role="alert" className="text-destructive text-sm">Choose a valid period of up to 31 days.</p>}
      {query.isPending && validDates && <p className="text-sm">Loading attendance…</p>}
      {query.isError && <p role="alert" className="text-destructive text-sm">{query.error instanceof Error ? query.error.message : "Unable to load attendance."}</p>}
      {message && <p role={failed ? "alert" : "status"} className={failed ? "text-destructive text-sm" : "text-sm"}>{message}</p>}
      {data && validDates && <>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            ["Scheduled days", rows.length],
            ["Present / late", rows.filter((row) => ["Present", "Late", "Half Day"].includes(machineStatus(row))).length],
            ["Absent candidates", rows.filter((row) => machineStatus(row) === "Absent").length],
            ["Pending / review", rows.filter((row) => !row.approval && !row.canApprove || row.changedAfterApproval).length],
            ["Approved", rows.filter((row) => row.approval && !row.changedAfterApproval).length],
          ].map(([label, value]) => <div key={label} className="rounded-md border p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold tabular-nums">{value}</p></div>)}
        </div>
        <MachineShiftEditor key={from + ":" + to} data={data} kind={kind} disabled={disabled} submit={submit} />
        {data.unassignedCount > 0 && <details className="rounded-md border p-3">
          <summary className="cursor-pointer font-medium">{data.unassignedCount} unassigned scans — first 100</summary>
          <div className="max-h-48 overflow-y-auto text-sm">{data.unassignedScans.map((scan) => <p key={scan.id}>{scan.localAt} · Terminal {scan.deviceId} · PIN {scan.deviceUserId} · {scan.person ?? "Unmapped"}</p>)}</div>
        </details>}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={disabled} onClick={() => {
            setSelected(Object.fromEntries(rows.filter((row) => row.canApprove && row.calculation.status !== "Absent").slice(0, 100).map((row) => [row.id, row.fingerprint])));
            setReconciled(false); setAbsences(false);
          }}>Select ready (excluding absences)</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={clear}>Clear selection</Button>
          <span className="text-sm">{count} selected (max 100)</span>
        </div>
        <MachineAttendanceTable rows={rows} from={from} to={to} selected={selected} onSelect={select} disabled={disabled} />
        {count > 0 && <div className="space-y-2 rounded-lg border p-3">
          {stale && <p role="alert" className="text-destructive text-sm">Selected evidence or filters changed. Clear selection and review again.</p>}
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={reconciled} onCheckedChange={(v) => setReconciled(v === true)} />I checked terminal synchronization and all attendance evidence for these days.</label>
          {hasAbsences && <label className="flex items-center gap-2 text-sm"><Checkbox checked={absences} onCheckedChange={(v) => setAbsences(v === true)} />I independently verified each selected absence.</label>}
          {requiresAdmin && <div className="grid gap-2 sm:grid-cols-2">
            <Label className="space-y-1">Admin username<Input autoComplete="off" value={adminUsername} onChange={(e) => setAdminUsername(e.target.value)} /></Label>
            <Label className="space-y-1">Admin password<Input type="password" autoComplete="off" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} /></Label>
          </div>}
          <Button disabled={disabled || stale || !reconciled || (hasAbsences && !absences) || (requiresAdmin && (!adminUsername || !adminPassword))}
            onClick={() => void submit({ action: "approve", companyId, reviews: chosen.map((row) => ({ scheduleId: row.id, fingerprint: row.fingerprint })),
              confirmNoMissingUploads: true, approveAbsences: absences, ...(requiresAdmin ? { adminUsername, adminPassword } : {}) })}>
            {busy ? "Saving…" : "Approve attendance into official register"}
          </Button>
          <p className="text-xs text-muted-foreground">Approval saves attendance, never a financial voucher or salary payment.</p>
        </div>}
      </>}
    </CardContent>}
  </Card>;
}
