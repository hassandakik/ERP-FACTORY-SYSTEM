/** Opens Containers OTW on a small fleet, with replies shaped like GET /api/git/containers?profile=compact. */
import { screen } from "@testing-library/react";
import GITContainers from "@/pages/git-containers/GITContainers";
import type { EnrichedContainerRow } from "@/pages/git-containers/gitContainerTypes";
import { renderPage, type RenderPageOptions } from "../pageHarness";

export const LIST = "/api/git/containers";

export const row = (id: number, fields: Partial<EnrichedContainerRow> = {}): EnrichedContainerRow => ({
  id,
  containerNumber: `CONT${id}`,
  companyId: 1,
  companyName: "Company One",
  shopName: "Shop 1",
  supplierName: "Fripes SA",
  supplierCode: "FRI",
  status: "In Transit",
  eta: "2026-03-20",
  grandTotal: "10000.50",
  numberPlate: "T100ABC",
  trackingLocation: "Kasumbalesa",
  borderDate: "2026-03-01",
  transporter: "FARHAT",
  transportFee: "300",
  agent: "NAHLI",
  dutyFee: "500",
  docReceived: true,
  trackingDescription: "Call first",
  blDocs: "BL77",
  docsSentDate: "2026-02-20",
  freightStatus: null,
  poFreight: "1200",
  trackingLink: null,
  maxOffloadDate: "2026-03-12",
  daysDelayed: null,
  docsReadyNotSent: false,
  isOverdue: false,
  ...fields,
});

export const list = (containers: EnrichedContainerRow[], fields: Record<string, unknown> = {}) => ({
  mode: "single",
  companyId: 1,
  companyName: "Company One",
  containers,
  total: containers.length,
  limit: 50,
  hasMore: false,
  nextCursor: null,
  asOf: "2026-03-05T00:00:00.000Z",
  ...fields,
});

export function openOtw(
  rows: EnrichedContainerRow[] = [row(1)],
  options: RenderPageOptions & { embedded?: boolean } = {}
) {
  const { embedded, api: extra, ...rest } = options;
  return renderPage(<GITContainers embedded={embedded} />, {
    ...rest,
    api: (api) => {
      api.get(LIST, ({ query }) =>
        query.get("allCompanies") ? list(rows, { mode: "all", companyId: undefined }) : list(rows)
      );
      api.get(`${LIST}/:id`, ({ params }) => rows.find((each) => each.id === Number(params.id)) ?? row(1));
      extra?.(api);
    },
  });
}

export const openedRow = (id: number) => screen.findByTestId(`row-container-${id}`);
