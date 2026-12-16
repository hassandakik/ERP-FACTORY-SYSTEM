import { describe, expect, it } from "vitest";
import { REQUIRED_PERMISSION_METADATA } from "../server/lib/permissionMiddleware";
import {
  OFFLINE_NET_POSITION_BASIS,
  parseOfflineNetPositionSummaryQuery,
  projectOfflineNetPositionSummary,
  registerStatsNetProfitRoutes,
} from "../server/routes/stats/statsNetProfitRoutes";
import { sanitizeOfflineSnapshotBody } from "../client/src/lib/offline/sanitizeOfflineSnapshot";

describe("offline Net Position summary contract", () => {
  it("requires auth, non-POS, analytics and dashboard-page permission", () => {
    const routes: Array<{ path: string; handlers: Array<{ name: string } & Record<string, unknown>> }> = [];
    const app = {
      get(path: string, ...handlers: Array<{ name: string } & Record<string, unknown>>) {
        routes.push({ path, handlers });
      },
    };
    registerStatsNetProfitRoutes(app as never);
    const route = routes.find((candidate) => candidate.path === "/api/offline-reports/net-position-summary");
    expect(route?.handlers.map((handler) => handler.name)).toEqual(["requireAuth", "requireNonPOS", "", "", ""]);
    expect(route?.handlers[2]?.[REQUIRED_PERMISSION_METADATA]).toBe("mod_analytics");
    expect(route?.handlers[3]?.[REQUIRED_PERMISSION_METADATA]).toBe("page_dashboard");
  });

  it("accepts only one exact USD as-of query", () => {
    expect(parseOfflineNetPositionSummaryQuery({ currency: "USD", toDate: "2026-12-11" })).toEqual({
      currency: "USD",
      toDate: "2026-12-11",
    });
    for (const query of [
      {},
      { currency: "ZMW" },
      { currency: "USD", toDate: "2026-02-30" },
      { currency: "USD", fromDate: "2026-01-01" },
    ])
      expect(parseOfflineNetPositionSummaryQuery(query)).toBeNull();
  });

  it("projects canonical totals and rejects an older persisted basis", () => {
    const projected = projectOfflineNetPositionSummary(
      {
        forUsTotal: 1500,
        onUsTotal: 400,
        netPosition: 1100,
        netPositionLabel: "Net Assets",
        forUs: [{ secret: true }],
      },
      { companyId: 7, asOf: "2026-12-11" },
      "2026-12-11T09:00:00.000Z"
    );
    expect(projected).toMatchObject({ basisVersion: OFFLINE_NET_POSITION_BASIS, companyId: 7, netPosition: 1100 });
    expect(
      JSON.parse(
        sanitizeOfflineSnapshotBody(
          "/api/offline-reports/net-position-summary?currency=USD&toDate=2026-12-11",
          JSON.stringify(projected),
          7
        )
      )
    ).not.toHaveProperty("forUs");
    for (const basisVersion of ["net-position-canonical-v2-3858", "legacy"])
      expect(() =>
        sanitizeOfflineSnapshotBody(
          "/api/offline-reports/net-position-summary?currency=USD",
          JSON.stringify({ ...projected, basisVersion }),
          7
        )
      ).toThrow("OFFLINE_NET_POSITION_STALE_BASIS");
  });
});
