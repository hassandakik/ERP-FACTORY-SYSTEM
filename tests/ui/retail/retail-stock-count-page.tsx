/**
 * Fixtures and mount helper for the Retail physical stock count tests
 * (retail-stock-count-*.test.tsx).
 */
import RetailStockCount from "@/pages/retail/RetailStockCount";
import type {
  RetailStockCountReport,
  RetailStockCountSession,
  RetailStockCountSessionLine,
  RetailStockCountVarianceReport,
} from "@/pages/pos/retailTypes";
import type { FakeApi } from "../fakeApi";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const BASE = "/api/pos/retail/stock-counts";
export const PAGE = `${BASE}/page`;
export const STORE = { id: 4, code: "STR", name: "Downtown Store", active: true };

function line(overrides: Partial<RetailStockCountSessionLine>): RetailStockCountSessionLine {
  return {
    id: 1,
    variantId: 50,
    expectedQuantity: 5,
    countedQuantity: 3,
    status: "variance",
    recountRequired: false,
    notes: null,
    varianceQuantity: -2,
    movementDelta: null,
    countedAt: null,
    name: "Linen Shirt",
    code: "LS-1",
    brand: "Zara",
    color: "Blue",
    size: "M",
    barcode: "ZR-0001",
    sku: null,
    ...overrides,
  };
}

/** Expected 5 → counted 3 (−2), expected 2 → counted 4 (+2), expected 1 not yet counted. */
export const LINES: RetailStockCountSessionLine[] = [
  line({}),
  line({
    id: 2,
    variantId: 51,
    name: "Denim Skirt",
    code: "DS-1",
    color: "Black",
    size: "S",
    barcode: "ZR-0002",
    expectedQuantity: 2,
    countedQuantity: 4,
    varianceQuantity: 2,
    notes: "Back shelf",
    recountRequired: true,
  }),
  line({
    id: 3,
    variantId: 52,
    name: "Silk Scarf",
    code: "SS-1",
    color: "Red",
    size: "One Size",
    barcode: "ZR-0003",
    expectedQuantity: 1,
    countedQuantity: null,
    status: "uncounted",
    varianceQuantity: null,
  }),
];

export function session(overrides: Partial<RetailStockCountSession> = {}): RetailStockCountSession {
  return {
    id: 77,
    code: "SC-0077",
    status: "counting",
    locationId: 4,
    locationName: "Downtown Store",
    notes: null,
    snapshotAt: "2026-12-01T08:00:00Z",
    finalizedAt: null,
    lineCount: 3,
    countedLineCount: 2,
    uncountedLineCount: 1,
    varianceLineCount: 2,
    unexpectedLineCount: 0,
    recountLineCount: 1,
    expectedQuantityTotal: 8,
    countedQuantityTotal: 7,
    varianceQuantityTotal: 0,
    varianceValueTotal: -12.5,
    createdAt: "2026-12-01T08:00:00Z",
    lines: LINES,
    ...overrides,
  };
}

export const REPORT: RetailStockCountReport = {
  summary: { sessionCount: 2, finalizedCount: 1, varianceQuantityTotal: -3, varianceValueTotal: -42.75 },
  sessions: [
    session({
      id: 70,
      code: "SC-0070",
      status: "finalized",
      finalizedAt: "2026-11-20T09:00:00Z",
      varianceQuantityTotal: -3,
      varianceValueTotal: -42.75,
    }),
    session({ locationName: null }),
  ],
};

export const VARIANCE: RetailStockCountVarianceReport = {
  session: session({ status: "finalized" }),
  lines: [
    { ...LINES[0], movement: { delta: -2, count: 1 }, movementDuringCount: -1, movementDelta: -1 },
    { ...LINES[1], movement: { delta: 2, count: 1 }, movementDuringCount: 0, movementDelta: 2 },
    { ...LINES[2], movement: { delta: 0, count: 0 }, movementDuringCount: null },
  ],
};

export function openStockCount(
  options: RenderPageOptions & { sessions?: RetailStockCountSession[]; detail?: RetailStockCountSession } = {}
): RenderedPage {
  const { sessions = [session()], detail = session(), ...rest } = options;
  return renderPage(<RetailStockCount />, {
    route: "/retail/stock-count",
    ...rest,
    company: { companyType: "retail", ...rest.company },
    api: (api: FakeApi) => {
      api.get("/api/locations", [{ id: 0, name: "All" }, STORE]);
      api.get(BASE, sessions);
      api.get(`${BASE}/:id`, detail);
      api.get(`${BASE}/:id/variance`, VARIANCE);
      // Registered after `:id` so it wins for /report (the last matching route answers).
      api.get(`${BASE}/report`, REPORT);
      api.get(PAGE, ({ query }) => {
        if (query.get("headerField")) return { values: ["SC-0070", "SC-0077"], nextOffset: null };
        const items = query.get("pageSize") === "25" ? REPORT.sessions : sessions;
        return {
          items,
          total: items.length,
          page: 1,
          pageSize: Number(query.get("pageSize") ?? 20),
          totalPages: 1,
          summary: REPORT.summary,
        };
      });
      rest.api?.(api);
    },
  });
}
