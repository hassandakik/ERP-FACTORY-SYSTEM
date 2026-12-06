/**
 * The GIT report tabs (Detail, Truck/Location) render
 * fleet-wide counts and totals. /api/git/containers paginates at 50 rows, so a
 * request without all=true silently truncated those views — 58 containers on
 * the road showed up as 50.
 *
 * Source-text checks replaced (each tab used to be read as .tsx text):
 * - "%s builds its query through gitContainersUrl" (source contains
 *   `gitContainersUrl(`) -> each tab is rendered with fetch faked and the
 *   /api/git/containers request it actually sends must equal the URL
 *   gitContainersUrl builds, with all=true, in both company modes.
 * - "%s does not hardcode a queryUrl of /api/git/containers" -> the same
 *   recorded requests: every /api/git/containers call carries all=true and no
 *   request goes out without it.
 */
import { createElement } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { gitContainersUrl } from "@/pages/git-mockup/helpers";
import { parseGitPagination } from "../../server/routes/git/gitListingProfiles";
import { renderWithProviders } from "./helpers";
import { installFakeApi, type FakeApi } from "./fakeApi";
import { resetPageState } from "./pageMocks";

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);

interface ReportTab {
  name: string;
  load: () => Promise<Record<string, unknown>>;
  allCompaniesButton: string;
  includeOffloaded: boolean;
}

const REPORT_TABS: ReportTab[] = [
  {
    name: "TabDetail",
    load: () => import("@/pages/git-mockup/TabDetail"),
    allCompaniesButton: "button-detail-all-companies",
    includeOffloaded: false,
  },
  {
    name: "TabTruckLocation",
    load: () => import("@/pages/git-mockup/TabTruckLocation"),
    allCompaniesButton: "btn-truck-mode-all",
    includeOffloaded: true,
  },
];

const containerUrls = (api: FakeApi) => api.callsTo("GET", "/api/git/containers").map((call) => call.url);

describe("git report listing URLs", () => {
  it("always requests the full listing", () => {
    expect(gitContainersUrl()).toBe("/api/git/containers?all=true");
  });

  it("keeps company scope and offloaded flags alongside all=true", () => {
    const url = new URL(gitContainersUrl({ allCompanies: true, includeOffloaded: true }), "http://x");
    expect(url.pathname).toBe("/api/git/containers");
    expect(url.searchParams.get("all")).toBe("true");
    expect(url.searchParams.get("allCompanies")).toBe("true");
    expect(url.searchParams.get("includeOffloaded")).toBe("true");
  });

  it("omits scope flags that were not asked for", () => {
    const url = new URL(gitContainersUrl({ includeOffloaded: true }), "http://x");
    expect(url.searchParams.get("allCompanies")).toBeNull();
    expect(url.searchParams.get("includeOffloaded")).toBe("true");
  });

  it("paginates at 50 rows when all=true is missing — why the tabs must pass it", () => {
    expect(parseGitPagination({}).pageSize).toBe(50);
  });
});

describe.each(REPORT_TABS)(
  "$name requests the full GIT listing",
  ({ name, load, allCompaniesButton, includeOffloaded }) => {
    let api: FakeApi;

    beforeEach(() => {
      resetPageState();
      api = installFakeApi();
      api.get("/api/git/containers", { containers: [] });
    });

    const renderTab = async () => {
      const mod = await load();
      renderWithProviders(createElement(mod[name] as () => null));
    };

    it("sends the gitContainersUrl query for the session company", async () => {
      await renderTab();
      const expected = gitContainersUrl({ includeOffloaded });

      await waitFor(() => expect(containerUrls(api)).toContain(expected));
      for (const url of containerUrls(api)) {
        expect(new URL(url, "http://x").searchParams.get("all")).toBe("true");
      }
    });

    it("keeps all=true when switching to all accessible companies", async () => {
      await renderTab();
      await waitFor(() => expect(containerUrls(api).length).toBeGreaterThan(0));

      const expected = gitContainersUrl({ allCompanies: true, includeOffloaded });

      // The selector re-mounts once the first listing resolves (loading shell ->
      // report), so click whichever button is mounted until the new query is sent.
      await waitFor(() => {
        fireEvent.click(screen.getByTestId(allCompaniesButton));
        expect(containerUrls(api)).toContain(expected);
      });
      const urls = containerUrls(api);
      expect(urls.every((url) => new URL(url, "http://x").searchParams.get("all") === "true")).toBe(true);
      expect(urls.some((url) => url === "/api/git/containers")).toBe(false);
    });
  }
);
