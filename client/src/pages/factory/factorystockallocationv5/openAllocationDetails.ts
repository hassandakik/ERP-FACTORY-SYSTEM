import type { ProformaDetail } from "./types";

// Keep historical containers in the API for proforma capacity and audit workflows.
// The allocation expansion is a loading worklist, not a shipment history.
export function openAllocationContainers(proforma: ProformaDetail) {
  return proforma.containers.filter((container) => container.status === "DRAFT" || container.status === "LOADING");
}

export function visibleAllocationProformas(proformas: ProformaDetail[], focusProformaId: number | null | undefined) {
  return proformas.filter(
    (proforma) => openAllocationContainers(proforma).length > 0 || proforma.proformaId === focusProformaId
  );
}

export function openAllocationQuantities(containers: ReturnType<typeof openAllocationContainers>) {
  return containers.reduce(
    (totals, container) => ({
      expected: totals.expected + container.expectedQty,
      remaining: totals.remaining + container.remainingQty,
    }),
    { expected: 0, remaining: 0 }
  );
}
