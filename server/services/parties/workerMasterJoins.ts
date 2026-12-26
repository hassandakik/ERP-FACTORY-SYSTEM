/**
 * Worker lookups through the one worker master (worker_masters, migration 0113;
 * docs/engineering/single-masters.md).
 *
 * A deduction names an ERP employee (`employee_id`) or a Factory worker
 * (`worker_id`), never both. Each reader joins the master through the link
 * column of its own fork.
 */
import { and, eq } from "drizzle-orm";
import { factoryWorkerDeductions, workerMasters } from "@shared/schema";

/** The master of a deduction's ERP employee, within the company. */
export const erpEmployeeMasterOfDeduction = (companyId: number) =>
  and(eq(workerMasters.erpEmployeeId, factoryWorkerDeductions.employeeId), eq(workerMasters.companyId, companyId));

/** The master of a deduction's Factory worker, within the company. */
export const factoryWorkerMasterOfDeduction = (companyId: number) =>
  and(eq(workerMasters.factoryWorkerId, factoryWorkerDeductions.workerId), eq(workerMasters.companyId, companyId));
