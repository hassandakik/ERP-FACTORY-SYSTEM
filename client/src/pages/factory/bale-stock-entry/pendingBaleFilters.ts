import { getAppDate } from "@/lib/queryClient";
import { formatDate } from "@/lib/format/dates";
import type { FactoryPendingBale } from "@shared/schema";

export type PendingBaleFilterRow = Pick<FactoryPendingBale, "details" | "createdAt">;
export type PendingBaleFilters = { from: string; to: string; item: string };

export const emptyPendingBaleFilters: PendingBaleFilters = { from: "", to: "", item: "" };

export function pendingBaleDate(row: PendingBaleFilterRow) {
  return row.details.productionDate || getAppDate(new Date(row.createdAt));
}

export function filterPendingBales<T extends PendingBaleFilterRow>(rows: readonly T[], filters: PendingBaleFilters) {
  const item = filters.item.trim().toLocaleLowerCase();
  return rows.filter((row) => {
    const date = pendingBaleDate(row);
    return (
      (!filters.from || date >= filters.from) &&
      (!filters.to || date <= filters.to) &&
      row.details.productName.toLocaleLowerCase().includes(item)
    );
  });
}

export function pendingDateRange(rows: readonly PendingBaleFilterRow[]) {
  const dates = rows.map(pendingBaleDate).sort();
  const first = dates[0];
  const last = dates[dates.length - 1];
  return first === last ? formatDate(first) : `${formatDate(first)} – ${formatDate(last)}`;
}
