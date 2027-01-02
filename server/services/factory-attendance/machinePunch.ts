import type { MachinePunch } from "@shared/factoryMachineAttendanceContract";
import type { ScanEvent } from "./machineAttendanceReportData";
export const toPunch = (event: ScanEvent): MachinePunch => ({
  id: String(event.id),
  deviceId: event.deviceId,
  localAt: event.localAt,
  occurredAt: event.occurredAt?.toISOString() ?? null,
  punchState: event.punchState,
  verifyMode: event.verifyMode,
});
