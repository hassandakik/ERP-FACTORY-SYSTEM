// Extracted from ./useERPRunPayrollModel.ts
import type { PayrollRun } from "./types";
import type { useERPRunPayrollModelPart1 } from "./useERPRunPayrollModelPart1";

interface TemplateRow {
  code: string;
  name: string;
  days: string[];
}

export function useERPRunPayrollModelPart2({
  getWorkerCodeById,
}: Pick<ReturnType<typeof useERPRunPayrollModelPart1>, "getWorkerCodeById">) {
  function getRunTemplateRows(run: PayrollRun): TemplateRow[] {
    return (run.items || []).map((it) => ({
      code: getWorkerCodeById(it.employeeId),
      name: it.employeeName,
      days: Array<string>(10).fill(""),
    }));
  }
  return { getRunTemplateRows };
}
