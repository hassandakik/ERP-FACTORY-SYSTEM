/**
 * POS container tracking filters: each toolbar filter, the column headers, the
 * remembered columns, and refusing a list that is not this shop's.
 */
import { screen, waitFor, within } from "@testing-library/react";
import POSContainerTracking from "@/pages/pos/POSContainerTracking";
import { renderPage, respond } from "../pageHarness";

const COLUMNS_KEY = "pos-container-tracking-visible-columns-v3";

function container(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    containerNumber: `MSKU${id}`,
    supplierName: "Coast Supplies",
    supplierCode: "CS",
    status: "On Water",
    eta: "2026-12-20",
    portDepartureDate: null,
    numberPlate: null,
    trackingLocation: null,
    agent: "Ali",
    transporter: "FastTruck",
    docReceived: false,
    docsSentDate: null,
    ...overrides,
  };
}

const LIST = {
  assignedLocation: { id: 7, name: "Market Shop", code: "SH" },
  total: 3,
  containers: [
    container(1, { docReceived: true, numberPlate: "ABZ 123", trackingLocation: "Nakonde" }),
    container(2, {
      supplierCode: "NB",
      status: "At Border",
      docReceived: true,
      docsSentDate: "2026-05-30",
      transporter: "SlowTruck",
      agent: "Bwalya",
      portDepartureDate: "2026-06-10",
    }),
    container(3, { supplierCode: null, supplierName: "Delta Freight", eta: null, status: "", transporter: null }),
  ],
};

/** `saved` is this browser's stored column choice from an earlier visit. */
function openTracking(list: unknown = LIST, posUser?: object, saved?: { key: string; value: string }) {
  return renderPage(<POSContainerTracking posUser={{ currentCompanyId: 1, assignedLocationId: 7, ...posUser }} />, {
    role: "POS",
    api: (api) => {
      api.get("/api/pos/containers-otw", list as object);
      if (saved) localStorage.setItem(saved.key, saved.value);
    },
  });
}

const shown = () =>
  screen.queryAllByTestId(/^row-pos-container-\d+$/).map((row) => row.dataset.testid?.split("-").pop());

async function choose(page: ReturnType<typeof openTracking>, testId: string, option: string) {
  await page.user.click(screen.getByTestId(testId));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

describe("POS container filters", () => {
  it.each([
    ["select-pos-container-supplier", "Delta Freight", ["3"]],
    ["select-pos-container-status", "At Border", ["2"]],
    ["select-pos-container-transporter", "FastTruck", ["1"]],
    ["select-pos-container-agent", "Bwalya", ["2"]],
    ["select-pos-container-docs", "Docs received", ["1", "2"]],
    ["select-pos-container-docs", "Docs not received", ["3"]],
    ["select-pos-container-docs", "Docs sent", ["2"]],
    ["select-pos-container-docs", "Received, not sent", ["1"]],
  ])("%s %s keeps only the matching containers", async (testId, option, ids) => {
    const page = openTracking();
    await screen.findByTestId("row-pos-container-1");
    await choose(page, testId, option);
    expect(shown()).toEqual(ids);
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(shown()).toEqual(["1", "2", "3"]);
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
  });

  it("filters and sorts from the column headers", async () => {
    const page = openTracking();
    await screen.findByTestId("row-pos-container-1");
    const status = screen.getByTestId("pos-tracking-header-desktop-status");
    await page.user.click(status);
    const menu = await screen.findByRole("dialog", { name: /column filter/ });
    await page.user.click(await within(menu).findByRole("checkbox", { name: "At Border" }));
    await page.user.click(within(menu).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(shown()).toEqual(["1", "3"]));
    expect(status).toHaveTextContent("(filtered)");

    await page.user.click(status);
    const again = await screen.findByRole("dialog", { name: /column filter/ });
    await page.user.click(within(again).getByRole("button", { name: "Clear filter" }));
    await waitFor(() => expect(shown()).toEqual(["1", "2", "3"]));

    await page.user.click(screen.getByTestId("pos-tracking-header-desktop-container"));
    const container = await screen.findByRole("dialog", { name: /column filter/ });
    await page.user.click(within(container).getByRole("button", { name: /descending|Z.*A|desc/i }));
    await waitFor(() => expect(shown()).toEqual(["3", "2", "1"]));
  });

  it("drops a hidden column's filter and remembers which columns to show", async () => {
    const page = openTracking();
    await screen.findByTestId("row-pos-container-1");
    await page.user.click(screen.getByTestId("pos-tracking-header-desktop-agent"));
    const menu = await screen.findByRole("dialog", { name: /column filter/ });
    await page.user.click(await within(menu).findByRole("checkbox", { name: "Ali" }));
    await page.user.click(within(menu).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(shown()).toEqual(["2"]));

    await page.user.click(screen.getByTestId("button-pos-container-columns"));
    const agent = await screen.findByRole("menuitemcheckbox", { name: "Agent" });
    await page.user.click(agent);
    expect(shown()).toEqual(["1", "2", "3"]);
    expect(screen.queryByTestId("pos-tracking-header-desktop-agent")).toBeNull();
    expect(JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? "[]")).not.toContain("agent");
    await page.user.click(agent);
    expect(JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? "[]")).toContain("agent");
  });

  it("shows the columns chosen on an earlier visit, with the ones added since", async () => {
    openTracking(
      LIST,
      { assignedLocationId: undefined, currentLocationId: 7 },
      { key: "pos-container-tracking-visible-columns-v2", value: JSON.stringify(["status", "gone"]) }
    );
    await screen.findByTestId("row-pos-container-1");
    const headers = screen.getAllByTestId(/^pos-tracking-header-desktop-/).map((el) => el.dataset.testid);
    expect(headers).toEqual(
      ["container", "status", "portDeparture", "daysSinceDeparture"].map((key) => `pos-tracking-header-desktop-${key}`)
    );
  });

  it("starts with every column when the saved choice is unreadable", async () => {
    openTracking(LIST, {}, { key: COLUMNS_KEY, value: "{broken" });
    await screen.findByTestId("row-pos-container-1");
    expect(screen.getAllByTestId(/^pos-tracking-header-desktop-/)).toHaveLength(12);
  });
});

describe("POS container list checks", () => {
  it("refuses another shop's containers", async () => {
    openTracking({ ...LIST, assignedLocation: { id: 8, name: "Other", code: "O" } });
    expect(await screen.findAllByText("Container results do not match your assigned location")).not.toHaveLength(0);
    expect(shown()).toEqual([]);
  });

  it("refuses an incomplete list", async () => {
    openTracking({ ...LIST, total: 9 });
    expect(await screen.findAllByText("Could not load the complete container list")).not.toHaveLength(0);
  });

  it("names the failure when the server gives no reason", async () => {
    openTracking(respond(500, {}));
    expect(await screen.findAllByText("Failed to load containers")).not.toHaveLength(0);
  });
});
