// Extracted from ./useERPRunPayrollModel.ts
import type { PayrollRun } from "./types";
import type { useERPRunPayrollMutations } from "./useERPRunPayrollMutations";

interface TemplateRow {
  code: string;
  name: string;
  days: string[];
}

export function useERPRunPayrollTemplateRows({
  getWorkerCodeById,
}: Pick<ReturnType<typeof useERPRunPayrollMutations>, "getWorkerCodeById">) {
  function getRunTemplateRows(run: PayrollRun): TemplateRow[] {
    return (run.items || []).map((it) => ({
      code: getWorkerCodeById(it.employeeId),
      name: it.employeeName,
      days: Array<string>(10).fill(""),
    }));
  }
  return { getRunTemplateRows };
}
