import { addFacePresenceRows } from "./facePresenceRows";
import { BEIRUT_FACTORY_ID } from "./facePresence";
import type { DatabaseOrTransaction } from "../../db";
import type { MachineAttendanceReport, MachineAttendanceRow } from "@shared/factoryMachineAttendanceContract";
import { AttendanceDeviceError } from "./deviceManagement";
import { loadMachineReportData, type MachineReportData, type ScanEvent } from "./machineAttendanceReportData";
import {
  buildAttendanceRow,
  indexReportData,
  isUnlinkedScan,
  personEvidence,
  type MachineReportIndex,
} from "./machineAttendanceRow";
import { enumerateDates } from "./machineDayCalculation";

export { fingerprintDay } from "./machineAttendanceRow";

type ReportOptions = { includePickers?: boolean; workerIds?: readonly number[] };

/** Rows of the period, plus the ids of every scan a scheduled day claimed. */
function buildRows(index: MachineReportIndex, from: string, to: string, workerIds?: readonly number[]) {
  const now = Date.now();
  const rows: MachineAttendanceRow[] = [];
  const assigned = new Set<string>();
  const personFilter = workerIds ? new Set(workerIds) : null;
  for (const [key, personDays] of index.schedulesByPerson) {
    const person = personEvidence(key, personDays, index.eventsByPerson.get(key) ?? []);
    for (const day of personDays) {
      const selected = person.scansOf(day);
      for (const event of selected) assigned.add(String(event.id));
      const inPeriod = day.workDate >= from && day.workDate <= to;
      const wanted = !personFilter || (day.workerId !== null && personFilter.has(day.workerId));
      if (inPeriod && wanted) rows.push(buildAttendanceRow(day, person, selected, index, now));
    }
  }
  return { rows, assigned };
}

function scanOwner(event: ScanEvent, index: MachineReportIndex): string | null {
  if (isUnlinkedScan(event)) return null;
  if (event.workerId !== null) return index.workersById.get(event.workerId)?.name ?? null;
  if (event.employeeId !== null) return index.employeesById.get(event.employeeId)?.code ?? null;
  return null;
}

function pickerOptions(data: MachineReportData): Pick<MachineAttendanceReport, "locations" | "people"> {
  return {
    locations: data.locationRows.filter((row) => row.active).map(({ id, name }) => ({ id, name })),
    people: [
      ...data.workerRows
        .filter((row) => row.active)
        .map((row) => ({ kind: "worker" as const, personId: row.id, name: row.name, code: row.code })),
      ...data.employeeRows
        .filter((row) => row.active && !row.deletedAt)
        .map((row) => ({
          kind: "employee" as const,
          personId: row.id,
          name: row.firstName + " " + row.lastName,
          code: row.code,
        })),
    ],
  };
}

export async function loadMachineAttendanceReport(
  db: DatabaseOrTransaction,
  companyId: number,
  from: string,
  to: string,
  options: ReportOptions = {}
): Promise<MachineAttendanceReport> {
  try {
    enumerateDates(from, to);
  } catch (error) {
    throw new AttendanceDeviceError(error instanceof Error ? error.message : "Invalid date range");
  }
  const data = await loadMachineReportData(db, companyId, from, to);
  const index = indexReportData(data);
  const { rows, assigned } = buildRows(index, from, to, options.workerIds);
  if (companyId === BEIRUT_FACTORY_ID && options.includePickers !== false && !options.workerIds)
    addFacePresenceRows(index, from, to, rows, assigned);
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  const unassigned = data.eventRows.filter(
    (event) => event.localAt.slice(0, 10) >= from && event.localAt.slice(0, 10) <= to && !assigned.has(String(event.id))
  );
  const pickers = options.includePickers === false ? { locations: [], people: [] } : pickerOptions(data);
  return {
    companyId,
    from,
    to,
    rows,
    ...pickers,
    peopleTruncated: false,
    unassignedCount: unassigned.length,
    unassignedScans: unassigned.slice(0, 100).map((event) => ({
      id: String(event.id),
      deviceId: event.deviceId,
      deviceUserId: event.deviceUserId,
      localAt: event.localAt,
      person: scanOwner(event, index),
    })),
  };
}
