/** The GIT workbook: the grouped and flat container report and the trucks by location. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import GITMockup from "@/pages/git-mockup/GITMockup";
import type { EnrichedContainerApi } from "@/pages/git-mockup/types";
import { choose, fill, optionsOf } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { emulateViewport } from "../viewport";
import { container, report } from "./agentDuty";

const FLEET = [
  container(1),
  container(2, {
    status: "At Port",
    docReceived: false,
    numberPlate: null,
    supplierName: "Bales Ltd",
    supplierCode: null,
  }),
  container(3, { shopName: null, numberPlate: "T200XYZ", isOverdue: true, status: "Arrived" }),
  container(4, {
    linkedDestinationCompanies: [{ id: 2, name: "Company Two" }],
    docsReadyNotSent: true,
    grandTotal: null,
    dutyFee: null,
  }),
  container(5, {
    linkedDestinationCompanies: [
      { id: 3, name: "Three" },
      { id: 2, name: "Company Two" },
    ],
    daysDelayed: 4,
  }),
];

// The open section is kept in the address bar.
beforeEach(() => window.history.replaceState({}, "", "/"));
const onTrucks = () => window.history.replaceState({}, "", "/git?tab=trucks");

function openWorkbook(rows: EnrichedContainerApi[] = FLEET, options: RenderPageOptions = {}) {
  return renderPage(<GITMockup />, {
    ...options,
    api: (api) => {
      api.get("/api/git/containers", ({ query }) =>
        query.get("allCompanies") ? report(rows, { mode: "all" }) : report(rows)
      );
      options.api?.(api);
    },
  });
}

const count = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe("the detail workbook", () => {
  it("groups by destination company, totals the money and finds a container", async () => {
    const page = openWorkbook();
    expect(await screen.findByText("TOTAL — ALL COMPANIES (5 containers)")).toBeInTheDocument();
    expect(screen.getByText("Multiple destinations — Company Two / Three")).toBeInTheDocument();
    expect(screen.getByText("3 OTW containers — $30,001.50")).toBeInTheDocument();
    expect(screen.getByText("Unassigned location")).toBeInTheDocument();
    expect(count("Total Containers")).toBe("5");
    expect(count("In Transit")).toBe("3");
    expect(count("At Port / Docs Missing")).toBe("1");
    expect(count("Docs Received")).toBe("4");
    fill(screen.getByTestId("input-git-detail-search"), "bales ltd");
    await waitFor(() => expect(count("Total Containers")).toBe("1"));
    await page.user.click(screen.getByRole("button", { name: "Flat Table" }));
    expect(screen.getByText("1 rows before column filters")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "CONT2" })).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Workbook" }));
    expect(screen.getByText("TOTAL — ALL COMPANIES (1 containers)")).toBeInTheDocument();
  });

  it("asks for every company only when chosen, and never for a viewer", async () => {
    const page = openWorkbook();
    await screen.findByText(/TOTAL — ALL COMPANIES/);
    await page.user.click(screen.getByRole("button", { name: "All Accessible Companies" }));
    await waitFor(() =>
      expect(page.api.callsTo("GET", "/api/git/containers").at(-1)?.query.get("allCompanies")).toBe("true")
    );
    expect(await screen.findByText(/TOTAL — ALL COMPANIES/)).toBeInTheDocument();
  });

  it("keeps a view-only role to its own company", async () => {
    openWorkbook(FLEET, { role: "View Only" });
    await screen.findByText(/TOTAL — ALL COMPANIES/);
    expect(screen.queryByRole("button", { name: "All Accessible Companies" })).toBeNull();
  });

  it("refuses an incomplete or another company's report", async () => {
    openWorkbook([], { api: (api) => api.get("/api/git/containers", report(FLEET, { companyId: 9 })) });
    expect(await screen.findByText(/did not return the complete selected report/)).toBeInTheDocument();
    expect(screen.queryByText("CONT1")).toBeNull();
  });

  it("says when nothing is on the way, and when it could not be loaded", async () => {
    const first = openWorkbook([]);
    expect(await screen.findByText("No active containers found")).toBeInTheDocument();
    first.unmount();
    openWorkbook([], { api: (api) => api.get("/api/git/containers", respond(403, { message: "Not allowed" })) });
    expect(await screen.findByText("Failed to load container data", {}, { timeout: 5000 })).toBeInTheDocument();
  });
});

describe("trucks by location", () => {
  const openTrucks = async (rows = FLEET, options: RenderPageOptions = {}) => {
    onTrucks();
    const page = openWorkbook(rows, options);
    await screen.findByTestId("git-trucks-view-with");
    return page;
  };

  it("splits trucks from containers without one and filters them", async () => {
    const page = await openTrucks();
    expect(screen.getByRole("button", { name: /With Truck\s*4/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("CONT2")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: /No Truck\s*1/ }));
    expect(screen.getByText("CONT2")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Filters" }));
    await page.user.click(screen.getByRole("button", { name: "All Containers" }));
    expect(screen.getByText("All containers · With and without trucks")).toBeInTheDocument();
    const status = screen.getByRole("combobox", { name: "Filter by status" });
    expect(await optionsOf(page, status)).toEqual(["All statuses", "Arrived", "At Port", "In Transit"]);
    await choose(page, status, "Arrived");
    await choose(page, screen.getByRole("combobox", { name: "Filter by shop" }), "Company One");
    expect(screen.getByTestId("git-truck-row-3")).toBeInTheDocument();
    expect(screen.queryByTestId("git-truck-row-1")).toBeNull();
    fill(screen.getByRole("searchbox", { name: "Search tracking containers" }), "nothing here");
    expect(await screen.findByText("No containers match the selected view or filters.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Reset" }));
    expect(await screen.findByTestId("git-truck-row-1")).toBeInTheDocument();
  });

  it("shows cards on a phone", async () => {
    emulateViewport(390);
    await openTrucks();
    expect(await screen.findByTestId("git-truck-card-1")).toHaveTextContent("Kasumbalesa");
  });

  it("shows dashes for what is not known yet, on the table and on cards", async () => {
    const unknown = {
      supplierName: null,
      supplierCode: null,
      trackingLocation: null,
      agent: null,
      transporter: null,
      shopName: null,
      eta: null,
      borderDate: null,
      status: "Held",
    };
    const page = await openTrucks([container(1, unknown), container(2)]);
    const cells = within(await screen.findByTestId("git-truck-row-1")).getAllByRole("cell");
    expect(cells.map((cell) => cell.textContent)).toEqual(["CONT1", "—", "T100ABC", "—", "—", "—", "Held"]);
    await page.user.click(screen.getByRole("tab", { name: "Detail" }));
    await page.user.click(await screen.findByRole("button", { name: "Flat Table" }));
    expect(within(screen.getByRole("row", { name: /CONT1/ })).getAllByText("—").length).toBeGreaterThan(3);
    page.unmount();
    emulateViewport(390);
    await openTrucks([container(1, unknown), container(2)]);
    expect(await screen.findByTestId("git-truck-card-1")).toHaveTextContent(/Location—.*Agent—/);
  });

  it("retries a failed load", async () => {
    onTrucks();
    const page = openWorkbook(FLEET, {
      api: (api) => api.get("/api/git/containers", respond(403, { message: "Not allowed" })),
    });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    page.api.get("/api/git/containers", report(FLEET));
    await page.user.click(retry);
    expect(await screen.findByTestId("git-truck-row-1")).toBeInTheDocument();
  });

  it("does not claim the report was sent when it could not be drawn", async () => {
    // jsdom cannot draw a canvas, so the capture fails as it does in a browser out of memory.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const page = await openTrucks();
    await page.user.click(screen.getByRole("button", { name: "Send full truck report to WhatsApp" }));
    expect(await screen.findByText("Failed to send", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    expect(within(document.body).queryByText("Sent")).toBeNull();
    vi.restoreAllMocks();
  });
});
