import { plusMoney } from "./money";
import type { BaleDetail } from "./workerBalesPdfGeneratorHelpers";

export interface WorkerBalesSummaryRow {
  worker: string;
  count: number;
  totalKg: number;
}

/** Groups bales by worker name; bales without a worker go under "Unassigned". */
export function groupBalesByWorker(allBales: BaleDetail[]): Map<string, BaleDetail[]> {
  const byWorker = new Map<string, BaleDetail[]>();
  for (const b of allBales) {
    const w = b.workerName || "Unassigned";
    let list = byWorker.get(w);
    if (!list) {
      list = [];
      byWorker.set(w, list);
    }
    list.push(b);
  }
  return byWorker;
}

/** One row per worker with bale count and total weight, most bales first. */
export function summarizeBalesByWorker(
  sortedWorkers: string[],
  byWorker: Map<string, BaleDetail[]>
): WorkerBalesSummaryRow[] {
  return sortedWorkers
    .map((w) => {
      const bales = byWorker.get(w) ?? [];
      return {
        worker: w,
        count: bales.length,
        totalKg: bales.reduce((s, b) => plusMoney(s, b.weightKg), 0),
      };
    })
    .sort((a, b) => b.count - a.count);
}
