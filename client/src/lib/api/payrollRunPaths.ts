import { API } from "@/lib/api/endpoints";

/** One payroll run: pay, delete, or refresh the advances of a saved draft. */
export const payrollRunPath = (runId: number) => `${API.payroll.runs.path}/${runId}`;
