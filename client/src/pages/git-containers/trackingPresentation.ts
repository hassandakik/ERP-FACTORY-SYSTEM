import type { useContainerSummaryStats } from "./containerHelpers";
import type { EnrichedContainerRow, GitContainersResponse } from "./gitContainerTypes";

export function trackingDisplayTotals(
  summary: GitContainersResponse["summary"],
  localSummary: ReturnType<typeof useContainerSummaryStats>,
  formatDisplayUsd: (value: number, digits: number) => string
) {
  const total = (key: keyof NonNullable<typeof summary>, fallback: number) => summary?.[key] ?? fallback;
  return {
    atSea: total("atSea", localSummary.atSea),
    atPort: total("atPort", localSummary.atPort),
    leftDar: total("leftDar", localSummary.leftDar),
    inTransit: total("inTransit", localSummary.inTransit),
    arrived: total("arrived", localSummary.arrived),
    delayed: total("delayed", localSummary.delayed),
    offloadOverdue: total("overdue", localSummary.offloadOverdue),
    totalCost: formatDisplayUsd(total("totalCost", localSummary.totalCostUsd), 0),
    totalTransport: formatDisplayUsd(total("totalTransport", localSummary.totalTransportUsd), 0),
    totalDuty: formatDisplayUsd(total("totalDuty", localSummary.totalDutyUsd), 0),
  };
}

export function trackingFilterOptions(facets: GitContainersResponse["facets"], allContainers: EnrichedContainerRow[]) {
  return {
    companies: facets?.companies ?? [...new Set(allContainers.map((c) => c.companyName))].sort(),
    containerNumbers: facets?.containerNumbers ?? [...new Set(allContainers.map((c) => c.containerNumber))].sort(),
    suppliers:
      facets?.suppliers ?? ([...new Set(allContainers.map((c) => c.supplierCode).filter(Boolean))].sort() as string[]),
    transporters:
      facets?.transporters ??
      ([...new Set(allContainers.map((c) => c.transporter).filter(Boolean))].sort() as string[]),
    agents: facets?.agents ?? ([...new Set(allContainers.map((c) => c.agent).filter(Boolean))].sort() as string[]),
    trucks:
      facets?.trucks ?? ([...new Set(allContainers.map((c) => c.numberPlate).filter(Boolean))].sort() as string[]),
    locations:
      facets?.locations ??
      ([...new Set(allContainers.map((c) => c.trackingLocation).filter(Boolean))].sort() as string[]),
    allEtaDates: facets?.etaDates ?? ([...new Set(allContainers.map((c) => c.eta).filter(Boolean))].sort() as string[]),
    hasContainersWithNoEta: facets?.hasContainersWithNoEta ?? allContainers.some((c) => !c.eta),
  };
}
