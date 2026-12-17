import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  handlers: new Map<string, RouteTestHandler>(),
  assignedLocations: [{ locationId: 17 }, { locationId: 18 }],
  poolQuery: vi.fn(),
  // hasLinkedOffloadReadSchema (0ad4ea33): non-POS pages without a cost-center
  // filter probe for the intercompany receipt tables before adding linked
  // destination offloads to the Daybook.
  linkedOffloadSchemaPresent: true,
}));

vi.mock("../server/auth", () => ({ requireAuth: (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock("../server/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: async () => harness.assignedLocations }) }),
    execute: async () => ({ rows: [{ present: harness.linkedOffloadSchemaPresent }] }),
  },
  pool: { query: harness.poolQuery },
}));
vi.mock("../server/services/security/activeCompanyPermissionContext", () => ({
  getActiveCompanyPermissionContext: vi.fn(async () => ({ companyId: 4, userId: "user-7", role: "Admin" })),
}));
vi.mock("../server/middleware/costCenterErpPageAccess", () => ({
  hasCostCenterErpPageAccess: vi.fn(async () => true),
}));

import { registerDaybookPaginationRoutes } from "../server/routes/voucher/daybookPaginationRoutes";
import { captureRouteHandlers, type RouteTestHandler } from "./helpers/fakeRouteApp";
import { defined } from "@shared/defined";

describe("ERP Daybook pagination route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    harness.handlers.clear();
    harness.poolQuery.mockResolvedValue({
      rows: [
        {
          total: 251,
          items: [
            { _type: "voucher", data: { id: 1, voucherType: "Receipt" } },
            { _type: "offload", data: { id: 2, containerNumber: "CNT-2" } },
          ],
          summary: { total: 249, active: 240, optional: 9, totalAmount: 12345.5 },
        },
      ],
    });
    for (const [key, handler] of captureRouteHandlers(registerDaybookPaginationRoutes)) {
      if (key.startsWith("GET ")) harness.handlers.set(key.slice("GET ".length), handler);
    }
  });

  it("returns a server-filtered POS page with scoped filters and stable pagination metadata", async () => {
    const req = {
      session: { currentCompanyId: 4, currentRole: "POS" },
      user: { id: "user-7" },
      query: {
        startDate: "2026-08-01",
        endDate: "2026-08-11",
        voucherType: "Receipt",
        statusFilter: "active",
        search: "riverside",
        minAmount: "10",
        maxAmount: "500",
        offset: "250",
        limit: "500",
        sortOrder: "asc",
      },
    };
    const headers = new Map<string, string>();
    const res = {
      status: vi.fn(),
      json: vi.fn(),
      setHeader: vi.fn().mockImplementation((name: string, value: string) => headers.set(name, value)),
    };
    res.status.mockReturnValue(res);

    await defined(harness.handlers.get("/api/daybook"), "/api/daybook handler")(req, res);

    expect(res.json).toHaveBeenCalledWith({
      items: [
        { _type: "voucher", data: { id: 1, voucherType: "Receipt" } },
        { _type: "offload", data: { id: 2, containerNumber: "CNT-2" } },
      ],
      total: 251,
      page: 2,
      limit: 250,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
      summary: { total: 249, active: 240, optional: 9, totalAmount: 12345.5 },
      // #2353: no routine-correction filtering outside the audited company.
      routineViewFiltered: false,
    });
    expect(headers.get("X-Total-Count")).toBe("251");
    expect(headers.get("X-Page")).toBe("2");
    expect(headers.get("X-Page-Size")).toBe("250");
    expect(headers.get("X-Total-Pages")).toBe("2");
    const [query, values] = harness.poolQuery.mock.calls[0];
    expect(query).not.toContain("linked_offload_rows");
    expect(query).toContain("v.voucher_type =");
    expect(query).toContain("v.optional = false");
    expect(query).toContain("v.location_id = ANY");
    expect(query).toContain("ORDER BY sort_date ASC");
    expect(values).toEqual(
      expect.arrayContaining([4, "2026-08-01", "2026-08-11", "Receipt", "%riverside%", 10, 500, [17, 18], true, 250])
    );
  });

  it("excludes historical transfer postings only when requested and before paging", async () => {
    const handler = defined(harness.handlers.get("/api/daybook"), "/api/daybook handler");
    for (const enabled of [false, true]) {
      const res = { status: vi.fn(), json: vi.fn(), setHeader: vi.fn() };
      res.status.mockReturnValue(res);
      const req = {
        session: { currentCompanyId: 13, currentRole: "Admin" },
        user: { id: "user-7" },
        query: { startDate: "2026-12-08", endDate: "2026-12-08", hideHistoricalOtw: enabled ? "1" : undefined },
      };
      await handler(req, res);
      const [sql] = defined(harness.poolQuery.mock.calls.at(-1), "harness.poolQuery.mock.calls.at(-1)");
      if (enabled) {
        expect(sql).toContain("otw.company_id = v.company_id AND otw.voucher_id = v.id");
        expect(sql).toContain("properties-historical-otw-release-old-git");
        expect(sql).toContain("properties-supplier-cutover-source");
        expect(sql).toContain("properties-supplier-cutover-target");
        expect(sql.indexOf("properties-historical-otw-destination")).toBeLessThan(sql.lastIndexOf("LIMIT"));
      } else {
        expect(sql).not.toContain("properties-historical-otw-destination");
      }
    }
  });

  it("returns deterministic keyset chunks and reuses the first-chunk total", async () => {
    process.env.CONTINUOUS_CURSOR_SECRET = "daybook-wave-two-secret-1234";
    harness.poolQuery.mockResolvedValueOnce({
      rows: [
        {
          total: 3,
          items: [
            { _type: "voucher", data: { id: 10, voucherType: "Sales" } },
            { _type: "voucher", data: { id: 11, voucherType: "Sales" } },
          ],
          has_more: true,
          last_cursor: { sortDate: "2026-08-11", typeRank: 2, sortId: 11 },
        },
      ],
    });
    const firstReq = {
      session: { currentCompanyId: 4, currentRole: "Admin" },
      user: { id: "user-7" },
      query: {
        startDate: "2026-08-01",
        endDate: "2026-08-11",
        continuous: "1",
        limit: "2",
        sortOrder: "asc",
      },
    };
    const firstRes = { status: vi.fn(), json: vi.fn(), setHeader: vi.fn() };
    firstRes.status.mockReturnValue(firstRes);

    await defined(harness.handlers.get("/api/daybook"), "/api/daybook handler")(firstReq, firstRes);

    const firstPayload = firstRes.json.mock.calls[0][0];
    expect(firstPayload).toMatchObject({ total: 3, limit: 2, hasMore: true });
    expect(firstPayload.nextCursor).toEqual(expect.any(String));
    const firstSql = String(harness.poolQuery.mock.calls[0][0]);
    expect(firstSql).toContain("chunk_rows AS");
    expect(firstSql).toContain("COUNT(*)::int FROM filtered");
    expect(firstSql).toContain("ORDER BY sort_date ASC, type_rank ASC, sort_id ASC");

    harness.poolQuery.mockResolvedValueOnce({
      rows: [{ total: 3, items: [{ _type: "offload", data: { id: 90 } }], has_more: false, last_cursor: null }],
    });
    const secondReq = {
      ...firstReq,
      query: { ...firstReq.query, cursor: firstPayload.nextCursor },
    };
    const secondRes = { status: vi.fn(), json: vi.fn(), setHeader: vi.fn() };
    secondRes.status.mockReturnValue(secondRes);

    await defined(harness.handlers.get("/api/daybook"), "/api/daybook handler")(secondReq, secondRes);

    const [secondSql, secondValues] = harness.poolQuery.mock.calls[1];
    expect(secondSql).toContain("sort_date >");
    expect(secondSql).toContain("type_rank >");
    expect(secondSql).toContain("sort_id >");
    expect(secondSql).not.toContain("COUNT(*)::int FROM filtered");
    expect(secondValues).toEqual(expect.arrayContaining(["2026-08-11", 2, 11, 3]));
    expect(secondRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ total: 3, hasMore: false, nextCursor: null })
    );
    delete process.env.CONTINUOUS_CURSOR_SECRET;
  });

  it("rejects an unscoped request before issuing SQL", async () => {
    const req = { session: {}, query: {} };
    const res = { status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);

    await defined(harness.handlers.get("/api/daybook"), "/api/daybook handler")(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: "No company selected" });
    expect(harness.poolQuery).not.toHaveBeenCalled();
  });

  it("returns every bounded offline page from one atomic query and minimizes stored rows", async () => {
    harness.poolQuery.mockResolvedValueOnce({
      rows: [
        {
          total: 2,
          summary: { total: 1, active: 1, optional: 0, totalAmount: "12.50" },
          items: [
            {
              _type: "voucher",
              data: {
                id: 7,
                voucherNumber: "R-7",
                voucherDate: "2026-12-11",
                voucherType: "Receipt",
                description: "Safe",
                optional: false,
                totalAmount: "12.50",
                currency: "USD",
                locationName: "Main",
                createdBy: "secret-user",
              },
            },
            {
              _type: "offload",
              data: {
                id: 8,
                containerNumber: "C-8",
                offloadedAt: "2026-12-11T10:00:00Z",
                locationName: "Main",
                suspended: false,
                supplierPhone: "secret",
              },
            },
          ],
        },
      ],
    });
    const req = {
      session: { currentCompanyId: 4, currentRole: "Admin" },
      user: { id: "user-7" },
      query: {
        profile: "offline-pages",
        pageSize: "100",
        startDate: "2026-12-11",
        endDate: "2026-12-11",
        sort: "desc",
        sortOrder: "desc",
        hideHistoricalOtw: "1",
      },
    };
    const res = { status: vi.fn(), json: vi.fn(), setHeader: vi.fn() };
    res.status.mockReturnValue(res);
    await defined(harness.handlers.get("/api/daybook"), "the /api/daybook handler")(req, res);
    const payload = res.json.mock.calls[0][0];
    expect(payload).toMatchObject({ basisVersion: "offline-daybook-pages-v1", companyId: 4, complete: true });
    expect(payload.revision).toMatch(/^[a-f0-9]{64}$/);
    expect(payload.pages).toHaveLength(1);
    expect(payload.pages[0]).toMatchObject({
      page: 1,
      limit: 100,
      total: 2,
      totalPages: 1,
      revision: payload.revision,
    });
    expect(payload.pages[0].items[0].data).not.toHaveProperty("createdBy");
    expect(payload.pages[0].items[1].data).not.toHaveProperty("supplierPhone");
    expect(String(harness.poolQuery.mock.calls[0][0])).toContain("bounded_rows AS");
    expect(harness.poolQuery).toHaveBeenCalledTimes(1);
  });

  it("refuses oversized and unsupported offline Daybook captures", async () => {
    harness.poolQuery.mockResolvedValueOnce({ rows: [{ total: 5001, summary: {}, items: [] }] });
    const base = { session: { currentCompanyId: 4, currentRole: "Admin" }, user: { id: "user-7" } };
    const oversized = { status: vi.fn(), json: vi.fn(), setHeader: vi.fn() };
    oversized.status.mockReturnValue(oversized);
    await defined(harness.handlers.get("/api/daybook"), "the /api/daybook handler")(
      {
        ...base,
        query: {
          profile: "offline-pages",
          pageSize: "100",
          startDate: "2026-12-01",
          endDate: "2026-12-11",
          sort: "desc",
          sortOrder: "desc",
        },
      },
      oversized
    );
    expect(oversized.status).toHaveBeenCalledWith(413);

    harness.poolQuery.mockClear();
    const unsupported = { status: vi.fn(), json: vi.fn(), setHeader: vi.fn() };
    unsupported.status.mockReturnValue(unsupported);
    await defined(harness.handlers.get("/api/daybook"), "the /api/daybook handler")(
      {
        ...base,
        query: {
          profile: "offline-pages",
          pageSize: "100",
          startDate: "2026-12-01",
          endDate: "2026-12-11",
          sort: "desc",
          sortOrder: "desc",
          search: "not-approved",
        },
      },
      unsupported
    );
    expect(unsupported.status).toHaveBeenCalledWith(400);
    expect(harness.poolQuery).not.toHaveBeenCalled();
  });

  it("applies mixed voucher/offload column rules before counting and paging", async () => {
    const req = {
      session: { currentCompanyId: 4, currentRole: "Admin" },
      user: { id: "user-7" },
      query: {
        startDate: "2026-08-01",
        endDate: "2026-08-11",
        headerFilters: JSON.stringify({
          filters: { type: { mode: "include", values: ["Receipt", "Offload"] } },
          conditions: {
            description: { operator: "contains", value: "Depot" },
            amount: { operator: "gte", value: "10.25" },
          },
          sort: { field: "amount", direction: "desc" },
        }),
        page: "3",
        limit: "100",
      },
    };
    const res = { status: vi.fn(), json: vi.fn(), setHeader: vi.fn() };
    res.status.mockReturnValue(res);
    await defined(harness.handlers.get("/api/daybook"), "/api/daybook handler")(req, res);
    const [sql, values] = harness.poolQuery.mock.calls[0];
    expect(sql).toContain("filtered AS (SELECT * FROM display_rows WHERE");
    expect(sql).toContain("payload->>'voucherType'");
    expect(sql).toContain("payload->>'containerNumber'");
    expect(sql).toContain("::numeric >=");
    expect(sql).toContain("NULLS LAST, sort_date DESC");
    expect(sql.match(/NULLS LAST, sort_date DESC/g)).toHaveLength(2);
    expect(sql).toContain("FROM combined WHERE row_type = 'voucher'");
    // Admin without a cost-center filter: linked destination offloads are in the
    // combined rows, so the column rules and paging apply to them too.
    expect(sql).toContain("'receiptJournalId', r.receipt_voucher_id");
    expect(sql).toContain("receipt_journal.payload->>'receiptJournalId'");
    expect(sql).toContain("receipt_journal.payload->>'companyId' = candidate.payload->>'companyId'");
    expect(sql).toContain("FROM combined WHERE row_type = 'voucher'");
    expect(sql).toContain("UNION ALL SELECT * FROM linked_offload_rows");
    expect(values).toEqual(expect.arrayContaining([["Receipt", "Offload"], "depot", "10.25", 100, 200]));
  });

  it("uses literal punctuation for facet search", async () => {
    harness.poolQuery.mockResolvedValueOnce({ rows: [{ values: ["50%_\\path"] }] });
    const req = {
      session: { currentCompanyId: 4, currentRole: "Admin" },
      user: { id: "user-7" },
      query: {
        startDate: "2026-08-01",
        endDate: "2026-08-11",
        headerFilters: '{"filters":{}}',
        headerField: "description",
        headerSearch: "50%_\\path",
        headerOffset: "0",
      },
    };
    const res = { status: vi.fn(), json: vi.fn(), setHeader: vi.fn() };
    res.status.mockReturnValue(res);
    await defined(harness.handlers.get("/api/daybook"), "/api/daybook handler")(req, res);
    const [sql, values] = harness.poolQuery.mock.calls[0];
    expect(sql).toContain("LIKE");
    expect(sql).toContain("ESCAPE '\\'");
    expect(values).toEqual(expect.arrayContaining(["%50\\%\\_\\\\path%"]));
  });

  it("loads a complete authorized facet while ignoring that field's own rule", async () => {
    harness.poolQuery.mockResolvedValueOnce({ rows: [{ values: ["Offload", "Receipt", null] }] });
    const req = {
      session: { currentCompanyId: 4, currentRole: "Admin" },
      user: { id: "user-7" },
      query: {
        startDate: "2026-08-01",
        endDate: "2026-08-11",
        headerFilters: JSON.stringify({ filters: { type: { mode: "include", values: ["Receipt"] } } }),
        headerField: "type",
        headerSearch: "",
        headerOffset: "0",
      },
    };
    const res = { status: vi.fn(), json: vi.fn(), setHeader: vi.fn() };
    res.status.mockReturnValue(res);
    await defined(harness.handlers.get("/api/daybook"), "/api/daybook handler")(req, res);
    const [sql, values] = harness.poolQuery.mock.calls[0];
    expect(sql).toContain("distinct_values AS");
    expect(sql).toContain("filtered AS (SELECT * FROM display_rows WHERE TRUE)");
    expect(values).not.toContainEqual(["Receipt"]);
    expect(res.json).toHaveBeenCalledWith({ values: ["Offload", "Receipt", null], nextOffset: null });
  });

  it("intersects cost-center membership with column rules before the page", async () => {
    const req = {
      session: { currentCompanyId: 4, currentRole: "Admin" },
      user: { id: "user-7" },
      query: {
        startDate: "2026-08-01",
        endDate: "2026-08-11",
        costCenterId: "27",
        headerFilters: '{"filters":{},"conditions":{"type":{"operator":"equals","value":"Receipt"}}}',
        page: "1",
        limit: "100",
      },
    };
    const res = { status: vi.fn(), json: vi.fn(), setHeader: vi.fn() };
    res.status.mockReturnValue(res);
    await defined(harness.handlers.get("/api/daybook"), "/api/daybook handler")(req, res);
    const [sql, values] = harness.poolQuery.mock.calls[0];
    expect(sql).toContain("cost_center_allocations");
    expect(sql).toContain("LOWER(COALESCE(CASE WHEN row_type = 'offload'");
    expect(values).toEqual(expect.arrayContaining([27, "receipt"]));
  });
});
