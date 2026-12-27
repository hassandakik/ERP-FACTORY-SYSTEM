import type { useFactoryPayrollState } from "./useFactoryPayrollState";

type PayrollRunState = Pick<
  ReturnType<typeof useFactoryPayrollState>,
  "runForm" | "advanceOverrides" | "transportOverrides" | "previewRows"
>;

function toNumericOverrides(overrides: Record<number, string>): Record<string, number> {
  const numeric: Record<string, number> = {};
  for (const [wid, amt] of Object.entries(overrides)) {
    numeric[wid] = parseFloat(amt) || 0;
  }
  return numeric;
}

/**
 * The request that generates a payroll run. A run paid from approved machine
 * hours sends the evidence of its preview, and is refused with
 * `machinePreviewNeeded` when the preview does not cover every worker.
 */
export function generatePayrollBody(
  { runForm, advanceOverrides, transportOverrides, previewRows }: PayrollRunState,
  machinePreviewNeeded: string
): Record<string, unknown> {
  // Convert advanceOverrides to numeric values keyed by workerId string
  const numericOverrides = toNumericOverrides(advanceOverrides);
  const numericTransportOverrides = toNumericOverrides(transportOverrides);
  const body: Record<string, unknown> = {
    periodStart: runForm.periodStart,
    periodEnd: runForm.periodEnd,
    bonusPerWorker: runForm.bonusPerWorker,
    notes: runForm.notes,
    cashAccountId: runForm.cashAccountId || undefined,
    advanceOverrides: numericOverrides,
    transportOverrides: numericTransportOverrides,
  };
  if (!runForm.targetAll) body.workerIds = runForm.pickedWorkerIds;
  if (runForm.daysCount) body.daysCount = runForm.daysCount;
  const machineRows = previewRows.filter((row) => row.machineAttendanceFingerprint);
  if (runForm.useApprovedMachineHours || machineRows.length) {
    if (!runForm.useApprovedMachineHours || machineRows.length !== previewRows.length || !machineRows.length) {
      throw new Error(machinePreviewNeeded);
    }
    body.useApprovedMachineHours = true;
    body.workerIds = machineRows.map((row) => row.id);
    body.machineEvidence = Object.fromEntries(
      machineRows.map((row) => [String(row.id), row.machineAttendanceFingerprint])
    );
  }
  return body;
}
