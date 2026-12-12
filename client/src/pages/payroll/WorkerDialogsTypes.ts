import type { Employee } from "@shared/schema";
import type { WorkerGroup } from "./payrollTypes";
import type { WorkerGroupsController } from "./useWorkerGroups";
import type { WorkerRecordsController } from "./useWorkerRecords";

/** Worker create/edit/delete dialogs and the worker group dialogs. */
export interface WorkerDialogsProps {
  records: WorkerRecordsController;
  groups: WorkerGroupsController;
  allWorkerGroups: WorkerGroup[];
  allWorkers: Employee[];
}
