import { readCompleteHistory } from "./readCompleteHistory";
import { API } from "./api/endpoints";

/** Complete authorized deduction history; no legacy 10,000-row ceiling.
 * The server holds a read-only snapshot for this finite transfer. */
export async function readCompleteWorkerDeductions<T extends { id: number }>(
  companyId: number,
  signal?: AbortSignal
): Promise<T[]> {
  const result = await readCompleteHistory<T & { companyId?: number }>(
    API.factory.workerDeductions.path + "?companyId=" + companyId,
    companyId,
    (row) => {
      if (!Number.isSafeInteger(row.id) || row.companyId !== companyId)
        throw new Error("Deduction company or identity mismatch");
      return String(row.id);
    },
    signal
  );
  return result.items;
}
