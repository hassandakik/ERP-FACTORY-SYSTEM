import type { GitContainersResponse } from "./gitContainerTypes";
import { EnrichedContainerRow } from "./gitContainerTypes";

export function shouldFetchNextPage(isFetching: boolean, isError: boolean, data: GitContainersResponse | undefined) {
  return !isFetching && !isError && !!data && !data.hasMore && data.containers.length === data.total;
}

export function readTransportFacets(data: GitContainersResponse | undefined, allContainers: EnrichedContainerRow[]) {
  const agents =
    data?.facets?.agents ?? ([...new Set(allContainers.map((c) => c.agent).filter(Boolean))].sort() as string[]);
  const trucks =
    data?.facets?.trucks ?? ([...new Set(allContainers.map((c) => c.numberPlate).filter(Boolean))].sort() as string[]);
  const locations =
    data?.facets?.locations ??
    ([...new Set(allContainers.map((c) => c.trackingLocation).filter(Boolean))].sort() as string[]);
  const allEtaDates =
    data?.facets?.etaDates ?? ([...new Set(allContainers.map((c) => c.eta).filter(Boolean))].sort() as string[]);
  return { agents, trucks, locations, allEtaDates };
}

export function readCompanyFacets(data: GitContainersResponse | undefined, allContainers: EnrichedContainerRow[]) {
  const companies = data?.facets?.companies ?? [...new Set(allContainers.map((c) => c.companyName))].sort();
  const containerNumbers =
    data?.facets?.containerNumbers ?? [...new Set(allContainers.map((c) => c.containerNumber))].sort();
  const suppliers =
    data?.facets?.suppliers ??
    ([...new Set(allContainers.map((c) => c.supplierCode).filter(Boolean))].sort() as string[]);
  const transporters =
    data?.facets?.transporters ??
    ([...new Set(allContainers.map((c) => c.transporter).filter(Boolean))].sort() as string[]);
  return { companies, containerNumbers, suppliers, transporters };
}
