// Extracted from ./useFactoryWorkerDetailModel.tsx to keep that module under the source-size cap.

export interface WorkerDetailTabSettings {
  workerDetailTabStatementEnabled?: boolean;
  workerDetailTabAdvancesEnabled?: boolean;
  workerDetailTabBalesEnabled?: boolean;
  workerDetailTabDocumentsEnabled?: boolean;
  workersTabAttendanceEnabled?: boolean;
}

export { isHandledGlobally } from "@/lib/saveErrorToast";

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
