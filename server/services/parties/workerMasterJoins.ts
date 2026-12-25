/**
 * Worker lookups through the one worker master (worker_masters, migration 0113;
 * docs/engineering/single-masters.md).
 *
 * `factory_worker_deductions.worker_id` names an ERP employee or a Factory
 * worker, depending on the kind of company. The two ids can be equal, so each
 * reader joins the master through the link column of its own fork.
 */
import { and, eq } from "drizzle-orm";
import { factoryWorkerDeductions, workerMasters } from "@shared/schema";

/** The master of a deduction's ERP employee, within the company. */
export const erpEmployeeMasterOfDeduction = (companyId: number) =>
  and(eq(workerMasters.erpEmployeeId, factoryWorkerDeductions.workerId), eq(workerMasters.companyId, companyId));

/** The master of a deduction's Factory worker, within the company. */
export const factoryWorkerMasterOfDeduction = (companyId: number) =>
  and(eq(workerMasters.factoryWorkerId, factoryWorkerDeductions.workerId), eq(workerMasters.companyId, companyId));
