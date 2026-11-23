// Extracted from ./handleGetFactorySuppliersWithBalancesStep2.ts
import type { computeStatsStep1 } from "./computeStatsStep1";

export function computeStatsStep2({
  supplierContainers,
}: Pick<ReturnType<typeof computeStatsStep1>, "supplierContainers">) {
  const pendingConts = supplierContainers.filter((c) => c.status === "PENDING" || c.status === "IN_TRANSIT");
  const pendingContainers = pendingConts.length;
  const otwByCurrency: Record<string, number> = {};
  for (const c of pendingConts) {
    const cc = (c.currencyCode || "USD").toUpperCase();
    otwByCurrency[cc] = (otwByCurrency[cc] || 0) + 1;
  }
  const receivedContainers = supplierContainers.filter(
    (c) => c.status === "RECEIVED" || c.status === "PARTIALLY_RECEIVED" || c.status === "OFFLOADED"
  ).length;
  const lastContainerDate =
    supplierContainers.length > 0
      ? supplierContainers.reduce((latest: string | null, c) => {
          const d = c.arrivalDate || c.createdAt.toISOString();
          if (!latest) return d;
          return new Date(d) > new Date(latest) ? d : latest;
        }, null)
      : null;
  return { pendingContainers, otwByCurrency, receivedContainers, lastContainerDate };
}
