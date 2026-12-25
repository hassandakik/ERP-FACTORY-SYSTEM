/** Which payroll runs can be corrected after their period closed, and what each correction changed. */
import { db } from "../../db";
import { readSourceRevisionsOf } from "../accounting/managementSourceRevisions";
import { companyClosedThroughTx } from "../accounting/voucherCorrection";
import { correctionStateOf, type PayrollCorrectionPayload } from "./closedPayrollCorrection";
import type { Item } from "./postPayrollCorrectionVoucherTx";

type EligibilityRun = { id: number; date: string; status: string };
export async function readPayrollCorrectionEligibility(
  companyId: number,
  runId: number,
  date: string,
  status: string,
  items: Item[]
) {
  const [eligibility] = await readPayrollCorrectionEligibilities(companyId, [{ id: runId, date, status }], () => items);
  return eligibility;
}
/** The correction state of each run, in the order given: the company's closing date and all revisions are read once. */
export async function readPayrollCorrectionEligibilities(
  companyId: number,
  runs: EligibilityRun[],
  itemsOf: (runId: number) => Item[]
) {
  const through = await companyClosedThroughTx(db, companyId);
  const runIds = runs.map((run) => run.id);
  const revisions = await readSourceRevisionsOf<PayrollCorrectionPayload>(db, companyId, "payroll", runIds);
  return runs.map(({ id, date, status }) => {
    const items = itemsOf(id);
    const locked = !!through && date <= through;
    return {
      locked,
      available: status === "PAID" && locked && !items.some((i) => i.nativeSalaryZmw != null),
      ...correctionStateOf(revisions.get(id) ?? [], items),
    };
  });
}
