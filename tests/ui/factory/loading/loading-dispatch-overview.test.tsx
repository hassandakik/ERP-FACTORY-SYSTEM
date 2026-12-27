/**
 * Loading Dispatch overview (/factory/sales/loading/dispatch/:orderId): the
 * loading's scan progress across its truck trips, the trip list and its
 * filters, and creating a new trip with the exact request.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import FactoryLoadingDispatch from "@/pages/factory/loading-dispatch/FactoryLoadingDispatch";
import { renderPage, respond } from "../../pageHarness";
import { LIST_URL, ORDER_URL, TRIP_URL, buildTrip, dispatchList, loadingOrder } from "./loadingDispatchFixtures";
import { openDispatch, waitForSent } from "./loadingDispatchPage";

function metric(label: string): string {
  const card = defined(screen.getByText(label).parentElement, "getByText(label).parentElement");
  return within(card).getByText(/\d/).textContent ?? "";
}

describe("Loading Dispatch overview", () => {
  it("shows the loading's bales, what the trucks scanned and what is left", async () => {
    openDispatch({ role: "Normal User" });
    expect(await screen.findByText("Trip #001")).toBeInTheDocument();
    expect(metric("Loading bales")).toBe("3");
    expect(metric("Scanned on trips")).toBe("2");
    expect(metric("Not yet scanned")).toBe("1");
    expect(metric("Open dispatches")).toBe("1");
    expect(screen.getByRole("progressbar", { name: "Overall scan progress" })).toHaveAttribute("aria-valuenow", "67");
    expect(screen.getByText("67%")).toBeInTheDocument();
    expect(screen.getByText(/2 scanned \/ 3 loading bales · 100 \/ 160.25 kg/)).toBeInTheDocument();
    expect(screen.getByText("MSCU1234567")).toBeInTheDocument();
    expect(screen.getByText("Loading #42")).toBeInTheDocument();
  });

  it("lists each trip with its truck, operator and scanned weight, and filters by status", async () => {
    const page = openDispatch({ role: "Normal User" });
    const table = await screen.findByTestId("dispatch-trips-table");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Trip #001");
    expect(rows[0]).toHaveTextContent("ABZ 1234");
    expect(rows[0]).toHaveTextContent("02/11/2026");
    expect(rows[0]).toHaveTextContent("loader");
    expect(rows[0]).toHaveTextContent("1(50.5 kg)");
    expect(rows[1]).toHaveTextContent("Trip #002");
    expect(rows[1]).toHaveTextContent("Second truck");
    expect(rows[1]).toHaveTextContent("Unknown operator");

    await page.user.click(screen.getByRole("tab", { name: "Open (1)" }));
    expect(within(screen.getByTestId("dispatch-trips-table")).getAllByRole("row")).toHaveLength(2);
    expect(screen.queryByText("Trip #002")).toBeNull();
    await page.user.click(screen.getByRole("tab", { name: "Finished (1)" }));
    expect(screen.queryByText("Trip #001")).toBeNull();
    expect(screen.getByText("Trip #002")).toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: "Open trip 2" }));
    expect(page.path()).toBe("/factory/sales/loading/dispatch/42/8");
  });

  it("filters the trips by column inside the status tab, keeping the tab counts and without operator facets", async () => {
    const page = openDispatch({ role: "Normal User" });
    await screen.findByTestId("dispatch-trips-table");
    expect(screen.queryByTestId("dispatch-trips-desktop-operator")).toBeNull();
    await page.user.click(screen.getByTestId("dispatch-trips-desktop-trip"));
    const picker = await screen.findByRole("dialog", { name: "Trip column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "Trip #002" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(screen.queryByText("Trip #001")).toBeNull();
    expect(screen.getByText("Trip #002")).toBeInTheDocument();
    expect(screen.getByTestId("dispatch-trips-filtered")).toHaveTextContent("Showing 1 of 2");
    expect(screen.getByRole("tab", { name: "All (2)" })).toBeInTheDocument();

    await page.user.click(screen.getByRole("tab", { name: "Open (1)" }));
    expect(screen.queryByTestId("dispatch-trips-filtered")).toBeNull();
    expect(screen.getByText("Trip #001")).toBeInTheDocument();
  });

  it("says when no trip matches the chosen filter", async () => {
    const page = openDispatch({
      role: "Normal User",
      api: (api) => api.get(LIST_URL, dispatchList([buildTrip({ status: "CLOSED" })])),
    });
    await screen.findByText("Trip #001");
    await page.user.click(screen.getByRole("tab", { name: "Open (0)" }));
    expect(screen.getByText("No dispatches match this filter")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Create first dispatch/ })).toBeNull();
  });

  it("invites the first trip when the loading has none", async () => {
    openDispatch({ api: (api) => api.get(LIST_URL, dispatchList([])) });
    expect(await screen.findByText("No dispatch trips yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Create first dispatch/ })).toBeEnabled();
    expect(screen.getByRole("progressbar", { name: "Overall scan progress" })).toHaveAttribute("aria-valuenow", "0");
  });

  it("creates a trip with the exact request and opens it", async () => {
    const page = openDispatch({
      api: (api) => api.post(LIST_URL, respond(201, buildTrip({ id: 9, dispatchNumber: 3 }))),
    });
    await page.user.click(await screen.findByTestId("button-new-dispatch"));
    const dialog = await screen.findByRole("dialog", { name: "New dispatch" });
    await page.user.type(within(dialog).getByLabelText("Trip number"), "3");
    await page.user.type(within(dialog).getByLabelText("Notes"), "Night shift");
    await page.user.click(within(dialog).getByRole("button", { name: "Create dispatch" }));

    expect(await waitForSent(page, "POST", LIST_URL)).toEqual({ tripNumber: 3, notes: "Night shift" });
    await waitFor(() => expect(page.path()).toBe("/factory/sales/loading/dispatch/42/9"));
    expect(await screen.findByText("Trip #3 is now open for verification.")).toBeInTheDocument();
  });

  it("keeps the dialog open and explains a refused trip", async () => {
    const page = openDispatch({
      api: (api) => api.post(LIST_URL, respond(409, { message: "Trip number 1 already exists" })),
    });
    await page.user.click(await screen.findByTestId("button-new-dispatch"));
    const dialog = await screen.findByRole("dialog", { name: "New dispatch" });
    await page.user.type(within(dialog).getByLabelText("Trip number"), "1");
    await page.user.click(within(dialog).getByRole("button", { name: "Create dispatch" }));
    expect(await screen.findByText("Trip number 1 already exists")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "New dispatch" })).toBeInTheDocument();
    expect(page.path()).toBe("/factory/sales/loading/dispatch/42");
  });

  it("does not let a read-only user or a finished loading create trips", async () => {
    const page = openDispatch({ role: "View Only" });
    await screen.findByText("Trip #001");
    expect(screen.queryByTestId("button-new-dispatch")).toBeNull();
    expect(screen.queryByTestId("dispatch-toggle-advanced")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("hides New Dispatch once the loading is no longer active", async () => {
    openDispatch({ api: (api) => api.get(ORDER_URL, { ...loadingOrder, status: "COMPLETED" }) });
    await screen.findByText("Trip #001");
    expect(screen.queryByTestId("button-new-dispatch")).toBeNull();
  });

  it("reports a failed load and retries both lists", async () => {
    const page = openDispatch({
      api: (api) => api.get(LIST_URL, respond(500, { message: "Dispatch list unavailable" })),
    });
    expect(await screen.findByText("Dispatch list unavailable")).toBeInTheDocument();
    page.api.get(LIST_URL, dispatchList());
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Trip #001")).toBeInTheDocument();
    expect(page.api.callsTo("GET", LIST_URL).length).toBeGreaterThanOrEqual(2);
  });

  it("refuses an API answer that is not JSON", async () => {
    openDispatch({
      api: (api) => api.get(ORDER_URL, respond(502, "<html>bad gateway</html>", { "Content-Type": "text/html" })),
    });
    expect(
      await screen.findByText(/Dispatch API returned text\/html instead of JSON \(HTTP 502\)/)
    ).toBeInTheDocument();
  });

  it("rejects an invalid loading id without asking the server", () => {
    const page = renderPage(<FactoryLoadingDispatch />, {
      appMode: "factory",
      route: "/factory/sales/loading/dispatch/abc",
      path: "/factory/sales/loading/dispatch/:orderId",
    });
    expect(screen.getByText("Invalid loading order or dispatch ID.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", /loading-dispatches/)).toEqual([]);
  });

  it.each([
    ["button-dispatch-reports", "/factory/sales/loading/dispatch/42/report"],
    ["dispatch-review-verification", "/factory/sales/loading/dispatch/42/compare"],
    ["button-compare-all-dispatches", "/factory/sales/loading/dispatch/42/compare"],
    ["button-return-to-loading", "/factory/sales/loading/new?orderId=42"],
  ])("%s leads to %s", async (testId, target) => {
    const page = openDispatch();
    await screen.findByText("Trip #001");
    await page.user.click(screen.getByTestId(testId));
    expect(page.path()).toBe(target);
    expect(page.api.callsTo("GET", TRIP_URL)).toEqual([]);
  });
});
