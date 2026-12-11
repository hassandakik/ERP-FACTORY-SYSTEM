import type Decimal from "decimal.js";
import { toMoney } from "../../../lib/money";
import { loadWorkerPayInputs } from "../../../services/payroll/loadWorkerPayInputs";
import { computeWorkerPayAmounts } from "./workerPayAmounts";

interface PreviewPeriod {
  companyId: number;
  workerIds?: number[];
  periodStart: string;
  periodEnd: string;
  days: number;
  bonus: Decimal;
  transportOverrideFor: (id: number) => Decimal | null;
}

/** The overview shows only total net, calculated at cents per worker just as in the full preview. */
export async function summarizePayrollPreview(period: PreviewPeriod) {
  const workers = await loadWorkerPayInputs(period.companyId, period.periodEnd, period.periodStart, period.workerIds);
  let net = toMoney(0);
  for (const worker of workers) {
    const pay = computeWorkerPayAmounts({
      worker,
      days: period.days,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      attendance: worker.attendance,
      bonus: period.bonus,
      transportOverride: period.transportOverrideFor(worker.id),
      advanceBalance: toMoney(worker.advanceBalance),
      advanceOverride: null,
      pendingDeductions: toMoney(worker.pendingDeductions),
    });
    net = net.plus(pay.net);
  }
  return { net: net.toNumber() };
}
