// Reads and uploads behind the stock transfer screens. Each answers with the parsed body and leaves
// the wording of a failure to the caller, which knows the screen's language.

import { STOCK_TRANSFER_PATHS } from "@/lib/api/stockTransferPaths";

async function bodyOrThrow(response: Response, failure: string) {
  if (!response.ok) throw new Error(failure);
  return response.json();
}

/** The stock of one location, or null when it could not be read. */
export async function readLocationInventory(locationId: number) {
  const response = await fetch(STOCK_TRANSFER_PATHS.locationInventory(locationId));
  return response.ok ? response.json() : null;
}

export async function loadTransfersOfVoucher(voucherId: number | string) {
  const response = await fetch(STOCK_TRANSFER_PATHS.ofVoucher(voucherId));
  return response.ok ? response.json() : null;
}

export async function loadTransferRevisions(transferId: number | null, failure: string) {
  return bodyOrThrow(await fetch(STOCK_TRANSFER_PATHS.revisions(transferId), { credentials: "include" }), failure);
}

/** Reads a multi-source Excel file on the server; nothing is saved yet. */
export async function parseTransferExcel(formData: FormData, failure: string) {
  const response = await fetch(STOCK_TRANSFER_PATHS.parseImport, { method: "POST", body: formData });
  if (!response.ok) {
    const refusal = await response.json();
    throw new Error(refusal.message || failure);
  }
  return response.json();
}

interface MovementScope {
  locationId: number;
  stockItemId: number;
  signal?: AbortSignal;
}

export async function loadMonthlyMovement(
  { locationId, stockItemId, signal }: MovementScope,
  period: { fromDate: string; toDate: string },
  failure: string
) {
  return bodyOrThrow(
    await fetch(
      `${STOCK_TRANSFER_PATHS.monthlySummary(locationId, stockItemId)}?startDate=${period.fromDate}&endDate=${period.toDate}`,
      { credentials: "include", signal }
    ),
    failure
  );
}

export async function loadMovementDetail(
  { locationId, stockItemId, signal }: MovementScope,
  { year, month }: { year: number; month: number },
  failure: string
) {
  return bodyOrThrow(
    await fetch(`${STOCK_TRANSFER_PATHS.monthlyDetail(locationId, stockItemId)}?year=${year}&month=${month}`, {
      credentials: "include",
      signal,
    }),
    failure
  );
}
