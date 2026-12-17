import { type AdvanceAllocationInput } from "./closedAdvanceDeductionCorrection";

export type CorrectionItemInput = {
  employeeId: number;
  baseSalary: unknown;
  payrollDeduction?: unknown;
  advanceDeduction?: unknown;
  advanceAllocations?: AdvanceAllocationInput[];
};
