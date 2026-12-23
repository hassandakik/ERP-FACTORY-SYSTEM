/** Container Tracking for ERP and Properties companies: list, filters, renaming, exports and the offline list. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { OfflineContainers } from "@/pages/containers/OfflineContainers";
import ContainersPage from "@/pages/containers-page/ContainersPage";
import { captureDownloads, EXCEL_APPEARANCE, workbookBytes } from "../downloads";
import { fill, menu } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { sheetText } from "../workbookSheet";

const ACTIVE = "/api/containers/active";

const container = (id: number, containerNumber: string, over: Record<string, unknown> = {}) => ({
  id,
  companyId: 1,
  containerNumber,
  supplierId: 4,
  status: "OTW",
  importDate: `2026-11-${String(10 + id)}`,
  offloadDate: null,
  itemsTotal: "1000",
  chargesTotal: "0",
  grandTotal: "1000",
  ...over,
});

const containers = [
  container(1, "MSKU10"),
  container(2, "MSKU9", { status: "OFFLOADED", offloadDate: "2026-12-01", offloadingCost: "50", supplierId: 5 }),
  container(3, "MSKU2", { status: "OFFLOADED", offloadDate: "2026-12-02" }),
  container(4, "TCLU1", { status: "ARRIVED", grandTotal: "0", itemsTotal: "300" }),
];

const open = (options: RenderPageOptions = {}) =>
  renderPage(<ContainersPage />, {
    role: "Admin",
    route: "/containers",
    ...options,
    api: (api) => {
      api.get(ACTIVE, containers);
      api.get("/api/suppliers", [
        { id: 4, legalName: "Atlas" },
        { id: 5, legalName: "Borea" },
      ]);
      api.get("/api/my-erp-pages", { hiddenErpCostFields: [] });
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      options.api?.(api);
    },
  });

const shown = () => screen.queryAllByTestId(/^row-container-/).map((row) => row.dataset.testid);

let files: ReturnType<typeof captureDownloads>;
beforeEach(() => {
  window.history.replaceState(null, "", "/containers");
  files = captureDownloads();
});
afterEach(() => files.restore());

describe("the list", () => {
  it("opens on the containers on the way, and sorts the offloaded ones by number", async () => {
    const page = open();
    await screen.findByTestId("row-container-1");
    expect(shown()).toEqual(["row-container-1"]);
    expect(screen.getByTestId("text-total-containers")).toHaveTextContent("4");
    await page.user.click(screen.getByTestId("button-status-offloaded"));
    expect(shown()).toEqual(["row-container-3", "row-container-2"]);
    expect(screen.getByTestId("text-container-cost-2")).toHaveTextContent("1,050");
    await page.user.click(screen.getByTestId("button-status-all"));
    expect(shown()).toHaveLength(4);
    expect(screen.getByTestId("text-container-cost-4")).toHaveTextContent("300");
  });

  it("narrows by supplier and number, and clears back to the start", async () => {
    const page = open();
    await screen.findByTestId("row-container-1");
    await page.user.click(screen.getByTestId("button-status-all"));
    await page.user.click(screen.getByTestId("select-supplier-filter"));
    await page.user.click(await screen.findByRole("menuitemcheckbox", { name: "Borea" }));
    expect(shown()).toEqual(["row-container-2"]);
    await page.user.click(screen.getByRole("menuitemcheckbox", { name: "Atlas" }));
    expect(shown()).toHaveLength(4);
    await page.user.click(screen.getByRole("menuitemcheckbox", { name: "Atlas" }));
    await page.user.keyboard("{Escape}");
    expect(screen.getByTestId("select-supplier-filter")).toHaveTextContent("Borea");
    fill("input-search-container", "nothing");
    expect(await screen.findByText("Try adjusting your search or filters")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-clear-filters"));
    await waitFor(() => expect(shown()).toEqual(["row-container-1"]));
    expect(screen.getByTestId("select-supplier-filter")).toHaveTextContent("All Suppliers");
  });

  it("offers a first import when there is nothing yet", async () => {
    open({ api: (api) => api.get(ACTIVE, []) });
    expect(await screen.findByText("Import your first purchase order to get started")).toBeInTheDocument();
  });

  it("shows why the list did not load, and tries again", async () => {
    const page = open({ api: (api) => api.get(ACTIVE, respond(500, { message: "Busy" })) });
    expect(await screen.findByText("Busy", {}, { timeout: 8000 })).toBeInTheDocument();
    page.api.get(ACTIVE, containers);
    await page.user.click(screen.getByRole("button", { name: "Retry loading containers" }));
    expect(await screen.findByTestId("row-container-1")).toBeInTheDocument();
  });
});

describe("a Properties company", () => {
  it("narrows by the company a container was imported for", async () => {
    const page = open({
      company: { companyType: "properties" },
      api: (api) =>
        api.get(ACTIVE, [
          container(1, "MSKU10", { linkedDestinationCompanyName: "North, South" }),
          container(2, "MSKU9", { linkedDestinationCompanyName: "East" }),
        ]),
    });
    expect(await screen.findByTestId("text-container-destination-1")).toHaveTextContent("North, South");
    await page.user.click(screen.getByTestId("select-destination-filter"));
    await page.user.click(await screen.findByTestId("option-destination-South"));
    expect(shown()).toEqual(["row-container-1"]);
    await page.user.click(screen.getByTestId("option-destination-East"));
    expect(shown()).toHaveLength(2);
    await page.user.click(screen.getByRole("menuitem", { name: "Clear selection" }));
    expect(screen.getByTestId("select-destination-filter")).toHaveTextContent("All Destinations");
  });
});

describe("renaming a container", () => {
  it("saves the new number in capitals, and keeps the field open when refused", async () => {
    const url = `/api/containers/1/number`;
    const page = open({ api: (api) => api.patch(url, respond(409, { message: "Number in use" })) });
    await page.user.click(await screen.findByTestId("button-edit-number-1"));
    fill("input-container-number-1", "msku11");
    await page.user.click(screen.getByTestId("button-save-number-1"));
    expect(await screen.findByText("Number in use")).toBeInTheDocument();
    page.api.patch(url, {});
    await page.user.type(screen.getByTestId("input-container-number-1"), "{Enter}");
    expect(await screen.findByText("Container number changed")).toBeInTheDocument();
    expect(page.sent("PATCH", url).at(-1)).toEqual({ containerNumber: "MSKU11" });
    await waitFor(() => expect(screen.queryByTestId("input-container-number-1")).toBeNull());
  });

  it("changes nothing on Escape or Cancel", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("button-edit-number-1"));
    await page.user.type(screen.getByTestId("input-container-number-1"), "X{Escape}");
    await page.user.click(screen.getByTestId("button-edit-number-1"));
    expect(screen.getByTestId("input-container-number-1")).toHaveValue("MSKU10");
    await page.user.click(screen.getByTestId("button-cancel-number-1"));
    expect(page.writes()).toEqual([]);
  });

  it("is not offered to someone who may only look", async () => {
    open({ role: "View Only" });
    await screen.findByTestId("row-container-1");
    expect(screen.queryByTestId("button-edit-number-1")).toBeNull();
  });
});

describe("exports", () => {
  it("writes the filtered list, and downloads the full one", async () => {
    const page = open({ api: (api) => api.get("/api/containers/export-all", workbookBytes()) });
    await screen.findByTestId("row-container-1");
    await menu(page, "button-export-dropdown", "button-export-excel");
    await waitFor(() => expect(files.files).toHaveLength(1), { timeout: 15_000 });
    const text = (await sheetText(files.files[0].blob, "Containers")).join("\n");
    expect(text).toMatch(/MSKU10 \| Atlas \| OTW \| 1,?000/);
    expect(text).not.toContain("MSKU9");
    await menu(page, "button-export-dropdown", "button-export-all-full");
    expect(await screen.findByText("All containers exported with full details")).toBeInTheDocument();
    page.api.get("/api/containers/export-all", respond(403, { message: "Not for you" }));
    await menu(page, "button-export-dropdown", "button-export-all-full");
    expect(await screen.findByText("Not for you")).toBeInTheDocument();
  }, 30_000);

  it("does not try the full export without a connection", async () => {
    const page = open();
    await screen.findByTestId("row-container-1");
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await menu(page, "button-export-dropdown", "button-export-all-full");
    expect(await screen.findByText("Exports require a connection")).toBeInTheDocument();
    online.mockRestore();
    expect(page.api.callsTo("GET", "/api/containers/export-all")).toEqual([]);
  });
});

describe("without a connection", () => {
  const read = (rows: unknown[]) => ({
    page: "/containers",
    label: ACTIVE,
    body: JSON.stringify(rows),
    variants: [],
    cachedAt: 1_000,
    expiresAt: 9_000,
  });

  it("shows the saved list, an empty one, or that none was saved", () => {
    const page = renderPage(
      <OfflineContainers
        companyId={1}
        now={2_000}
        reads={[read([{ id: 1, containerNumber: "MSKU10", status: "OTW", importDate: "2026-11-11" }])]}
      />
    );
    expect(within(screen.getByRole("table")).getByRole("row", { name: /MSKU10 OTW 2026-11-11/ })).toBeInTheDocument();
    page.rerender(<OfflineContainers companyId={1} now={2_000} reads={[read([])]} />);
    expect(screen.getByText("No active containers in this saved result.")).toBeInTheDocument();
    page.rerender(<OfflineContainers companyId={1} now={2_000} reads={[]} />);
    expect(screen.getByText(/wasn’t saved for this company/)).toBeInTheDocument();
  });
});
