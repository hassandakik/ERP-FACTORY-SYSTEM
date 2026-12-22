import { factoryText } from "@/i18n/catalog/factory";
import type { AttendanceMappingInput, AttendanceMappingRow } from "@shared/factoryAttendanceDeviceContract";

export const ATTENDANCE_MAPPING_HEADER = "device_user_id,kind,person_id";
export function parseAttendanceMappingCsv(text: string): AttendanceMappingInput[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim());
  if (lines.shift()?.trim() !== ATTENDANCE_MAPPING_HEADER || lines.length < 1 || lines.length > 500) {
    throw new Error(factoryText("factory.attendanceDevices.csvHeaderRequired", { header: ATTENDANCE_MAPPING_HEADER }));
  }
  const pins = new Set<string>();
  return lines.map((line, index) => {
    const fields = line.split(",").map((part) => part.trim().replace(/^"([^"]*)"$/, "$1"));
    const [deviceUserId, kind, rawId] = fields;
    const personId = Number(rawId);
    if (
      fields.length !== 3 ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(deviceUserId) ||
      (kind !== "worker" && kind !== "employee") ||
      !/^[1-9]\d*$/.test(rawId) ||
      !Number.isSafeInteger(personId) ||
      pins.has(deviceUserId)
    ) {
      throw new Error(factoryText("factory.attendanceDevices.csvInvalidRow", { row: index + 2 }));
    }
    pins.add(deviceUserId);
    return { deviceUserId, kind, personId };
  });
}

export function attendanceMappingCsv(mappings: readonly AttendanceMappingRow[]): string {
  const lines = mappings
    .filter((row) => row.active)
    .map((row) => {
      const person = row.workerId !== null ? "worker," + row.workerId : "employee," + row.employeeId;
      return '"' + row.deviceUserId + '",' + person;
    });
  return [ATTENDANCE_MAPPING_HEADER, ...lines].join("\r\n");
}
