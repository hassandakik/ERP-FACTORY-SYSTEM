/**
 * ERP unification, exercised: importing the shared `@/erp-core` barrel never
 * evaluates React Hook Form or the ERP data layer (pages that need them import
 * them directly), the barrel exposes the shared form actions, every ERP screen
 * that reads page grants keys them by the selected company, and Stock Query
 * pages through the server instead of truncating to a fixed 200 rows.
 * (The provisional label on financial statement exports is covered by
 * client/src/erp-core/erpReportExports.test.ts.)
 */
import React from "react";
import { cleanup, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/lib/queryClient";
import { renderPage } from "./pageHarness";

const evaluated = vi.hoisted(() => ({ form: false, erpData: false }));
vi.mock("@/components/ui/form", async (importOriginal) => {
  evaluated.form = true;
  return importOriginal();
});
vi.mock("@/erp-core/erpData", async (importOriginal) => {
  evaluated.erpData = true;
  return importOriginal();
});

const COMPANY = 77;
const AXE = {
  disableRules: ["region", "landmark-one-main", "page-has-heading-one"],
  reason: "screens render outside the app shell",
};

afterEach(() => cleanup());

describe("ERP core barrel", () => {
  it("loads without React Hook Form or the ERP data layer and exposes the shared form actions", async () => {
    const core = await import("@/erp-core");
    expect(evaluated).toEqual({ form: false, erpData: false });
    expect(core.ErpFormActions).toBeDefined();
    expect(core.ErpPendingButton).toBeDefined();

    // A page that needs them imports them itself.
    await import("@/pages/parties-hub/Customers");
    expect(evaluated).toEqual({ form: true, erpData: true });
  });
});

describe("ERP page grants are keyed by the selected company", () => {
  it.each([
    ["Daybook", () => import("@/pages/daybook/Daybook")],
    ["Vouchers", () => import("@/pages/Vouchers")],
    ["StockItems", () => import("@/pages/stock-hub/StockItems")],
    ["Containers", () => import("@/pages/containers-page/Containers")],
    ["TransactionJournal", () => import("@/pages/transactionjournal/TransactionJournal")],
    ["AnalyticsLegacy", () => import("@/pages/analytics/AnalyticsLegacy")],
    ["AccountsLegacy", () => import("@/pages/accounts/AccountsLegacy")],
  ] as const)("%s", async (_name, load) => {
    const { default: Screen } = await (load as () => Promise<{ default: React.ComponentType }>)();
    renderPage(<Screen />, { company: { id: COMPANY }, axe: AXE });
    const grantKeys = () =>
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.queryKey)
        .filter((key) => key[0] === "/api/my-erp-pages");
    await waitFor(() => expect(grantKeys()).not.toHaveLength(0));
    for (const key of grantKeys()) expect(key[1], JSON.stringify(key)).toBe(COMPANY);
  });
});

describe("Stock Query", () => {
  it("pages through the server instead of loading a fixed 200 rows", async () => {
    const { default: StockQuery } = await import("@/pages/StockQuery");
    const page = renderPage(<StockQuery />, {
      company: { id: COMPANY },
      axe: AXE,
      api: (api) =>
        api.get("/api/stock-query/directory", { data: [], total: 0, totalPages: 0, page: 1, pageSize: 100 }),
    });
    await waitFor(() => expect(page.api.callsTo("GET", "/api/stock-query/directory")).not.toHaveLength(0));
    const query = page.api.callsTo("GET", "/api/stock-query/directory")[0].query;
    expect(query.get("page")).toBe("1");
    expect(query.get("pageSize")).toBe("100");
  });
});
