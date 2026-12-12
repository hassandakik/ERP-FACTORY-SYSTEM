/**
 * Ending, reopening and editing a truck trip: End Dispatch shows the server's
 * close preview and sends its fingerprint; discrepancies need a supervisor's
 * reason; reopening needs one too; closure history and saved comparisons stay
 * readable.
 */
import { screen, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { TRIP_URL, buildTrip, closePreview, closure, emptyLifecycle } from "./loadingDispatchFixtures";
import { openTrip7, openTripOptions, waitForSent } from "./loadingDispatchPage";

const issues = [
  { code: "UNEXPECTED", label: "Unexpected bales scanned", count: 2 },
  { code: "CROSS_TRIP", label: "Bale scanned on another trip" },
];

describe("Ending a truck trip", () => {
  it("ends a clean trip with the preview fingerprint", async () => {
    const page = openTrip7({
      role: "Normal User",
      api: (api) => {
        api.get(`${TRIP_URL}/close-preview`, closePreview());
        api.post(`${TRIP_URL}/close`, { revision: 1, status: "CLOSED", approvedWithDiscrepancies: false });
      },
    });
    await page.user.click(await screen.findByTestId("button-end-dispatch"));
    const dialog = await screen.findByRole("dialog", { name: "End Dispatch" });
    expect(await within(dialog).findByText(/No scan anomalies found/)).toBeInTheDocument();
    expect(within(dialog).getByText("Scanned KG").nextSibling).toHaveTextContent("50.5");
    const confirm = within(dialog).getByTestId("button-confirm-end-dispatch");
    expect(confirm).toBeDisabled();
    await page.user.click(within(dialog).getByTestId("checkbox-confirm-end-dispatch"));
    expect(confirm).toHaveTextContent("End & Lock Dispatch");
    await page.user.click(confirm);
    expect(await waitForSent(page, "POST", `${TRIP_URL}/close`)).toEqual({ confirm: true, fingerprint: "fp-close-1" });
    expect(await screen.findByText(/Closure #1 saved/)).toBeInTheDocument();
  });

  it("requires a supervisor reason of 10+ characters to approve discrepancies", async () => {
    const page = openTrip7({
      role: "Admin",
      api: (api) => {
        api.get(`${TRIP_URL}/close-preview`, closePreview({ issues, needsApproval: true, canCloseClean: false }));
        api.post(`${TRIP_URL}/close`, { revision: 2, status: "CLOSED", approvedWithDiscrepancies: true });
      },
    });
    await page.user.click(await screen.findByTestId("button-end-dispatch"));
    const dialog = await screen.findByRole("dialog", { name: "End Dispatch" });
    expect(await within(dialog).findByText("2 discrepancy check(s) need approval")).toBeInTheDocument();
    expect(within(dialog).getByText("Unexpected bales scanned (2)")).toBeInTheDocument();
    expect(within(dialog).getByText("Bale scanned on another trip")).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("checkbox-confirm-end-dispatch"));
    const confirm = within(dialog).getByRole("button", { name: "Approve & End" });
    await page.user.type(within(dialog).getByTestId("input-dispatch-closure-reason"), "too short");
    expect(confirm).toBeDisabled();
    await page.user.type(within(dialog).getByTestId("input-dispatch-closure-reason"), " - customer agreed");
    await page.user.click(confirm);
    expect(await waitForSent(page, "POST", `${TRIP_URL}/close`)).toEqual({
      confirm: true,
      fingerprint: "fp-close-1",
      discrepancyReason: "too short - customer agreed",
    });
  });

  it("does not let an operator approve discrepancies, and links to the differences", async () => {
    const page = openTrip7({
      role: "Normal User",
      api: (api) => api.get(`${TRIP_URL}/close-preview`, closePreview({ issues, needsApproval: true })),
    });
    await page.user.click(await screen.findByTestId("button-end-dispatch"));
    const dialog = await screen.findByRole("dialog", { name: "End Dispatch" });
    expect(await within(dialog).findByText(/Only Admin, Owner or Developer can approve/)).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("checkbox-confirm-end-dispatch"));
    expect(within(dialog).getByTestId("button-confirm-end-dispatch")).toBeDisabled();
    await page.user.click(within(dialog).getByTestId("button-review-dispatch-close-differences"));
    expect(page.path()).toBe("/factory/sales/loading/dispatch/42/7/compare");
    expect(page.writes()).toEqual([]);
  });

  it("will not end a trip with no verified bale", async () => {
    const page = openTrip7({
      role: "Normal User",
      api: (api) => api.get(`${TRIP_URL}/close-preview`, closePreview({ hasAnyScans: false })),
    });
    await page.user.click(await screen.findByTestId("button-end-dispatch"));
    const dialog = await screen.findByRole("dialog", { name: "End Dispatch" });
    expect(await within(dialog).findByText(/You must physically verify at least one bale/)).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("checkbox-confirm-end-dispatch"));
    expect(within(dialog).getByTestId("button-confirm-end-dispatch")).toBeDisabled();
  });

  it("shows a refused close and a failed preview with retry", async () => {
    const page = openTrip7({
      role: "Normal User",
      api: (api) => {
        api.get(`${TRIP_URL}/close-preview`, respond(500, { message: "Preview unavailable" }));
        api.post(`${TRIP_URL}/close`, respond(409, { message: "Scans changed since preview" }));
      },
    });
    await page.user.click(await screen.findByTestId("button-end-dispatch"));
    const dialog = await screen.findByRole("dialog", { name: "End Dispatch" });
    expect(await within(dialog).findByText("Preview unavailable")).toBeInTheDocument();
    page.api.get(`${TRIP_URL}/close-preview`, closePreview());
    await page.user.click(within(dialog).getByRole("button", { name: "Retry" }));
    await page.user.click(await within(dialog).findByTestId("checkbox-confirm-end-dispatch"));
    await page.user.click(within(dialog).getByTestId("button-confirm-end-dispatch"));
    expect(await screen.findByText("Scans changed since preview")).toBeInTheDocument();
  });

  it("offers no End Dispatch to a View Only user", async () => {
    openTrip7({ role: "View Only" });
    await screen.findByTestId("dispatch-scan-501");
    expect(screen.queryByTestId("button-end-dispatch")).toBeNull();
  });
});

describe("Closed trip history and reopening", () => {
  const closed = (api: FakeApi) => {
    api.get(TRIP_URL, buildTrip({ status: "CLOSED" }));
    api.get(`${TRIP_URL}/lifecycle`, {
      ...emptyLifecycle,
      closures: [closure],
      events: [
        { id: 1, eventType: "DISPATCH_CLOSED", actorUsername: "supervisor", details: {}, createdAt: closure.closedAt },
      ],
    });
    api.get(`${TRIP_URL}/financial-preview`, respond(404, { message: "No financial preview" }));
    api.get(`${TRIP_URL}/financial-history`, { financial: null, postings: [], events: [] });
  };

  it("lists closures with their approvals and reopen reasons, and opens the saved comparison", async () => {
    const page = openTrip7({
      role: "Admin",
      api: (api) => {
        closed(api);
        api.get(`${TRIP_URL}/lifecycle/closures/91`, {
          ...closure,
          comparison: {
            articles: [{ articleCode: "SHIRT-A", expectedQty: 2, scannedQty: 1, missingQty: 1, extraQty: 0 }],
            missingBales: [{ baleReference: "BL-0002", articleCode: "SHIRT-A", reason: "missing" }],
            unexpectedBales: [],
            crossTripBales: [],
          },
        });
      },
    });
    await page.user.click(await screen.findByTestId("button-dispatch-audit-history"));
    expect(await screen.findByText("Closure #1 · supervisor")).toBeInTheDocument();
    expect(screen.getByText("Approved with discrepancies: One bale stayed at the dock")).toBeInTheDocument();
    expect(screen.getByText(/Reopened by admin on .* — Wrong truck plate/)).toBeInTheDocument();
    expect(screen.getByText("DISPATCH CLOSED")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("button-view-closure-91"));
    const dialog = await screen.findByRole("dialog", { name: "Saved closure comparison" });
    expect(await within(dialog).findByText("Missing exact references (1)")).toBeInTheDocument();
    expect(within(dialog).getByText("BL-0002 (SHIRT-A)")).toBeInTheDocument();
    expect(within(dialog).getByText("Verified 1")).toBeInTheDocument();
    expect(within(dialog).getByText("Scanned KG 50.5")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Close" }));

    await page.user.click(screen.getByTestId("button-print-closure-91"));
    expect(page.path()).toBe("/factory/sales/loading/dispatch/42/7/report?closureId=91");
  });

  it("reopens a closed trip only with a 10+ character reason", async () => {
    const page = openTrip7({
      role: "Admin",
      api: (api) => {
        closed(api);
        api.post(`${TRIP_URL}/reopen`, { status: "OPEN" });
      },
    });
    await page.user.click(await screen.findByTestId("button-reopen-dispatch"));
    const dialog = await screen.findByRole("dialog", { name: "Reopen Dispatch" });
    const confirm = within(dialog).getByTestId("button-confirm-reopen-dispatch");
    await page.user.type(within(dialog).getByTestId("input-reopen-dispatch-reason"), "short");
    expect(confirm).toBeDisabled();
    await page.user.type(within(dialog).getByTestId("input-reopen-dispatch-reason"), " but now long enough");
    await page.user.click(confirm);
    expect(await waitForSent(page, "POST", `${TRIP_URL}/reopen`)).toEqual({ reason: "short but now long enough" });
    expect(await screen.findByText("Dispatch reopened")).toBeInTheDocument();
  });

  it("does not offer reopening to an operator", async () => {
    openTrip7({ role: "Normal User", api: closed });
    await screen.findByText("Trip read-only");
    expect(screen.queryByTestId("button-reopen-dispatch")).toBeNull();
  });
});

describe("Editing trip details", () => {
  it("saves the edited trip number and notes", async () => {
    const page = openTrip7({ role: "Admin", api: (api) => api.patch(TRIP_URL, buildTrip({ dispatchNumber: 4 })) });
    await openTripOptions(page);
    await page.user.click(screen.getByTestId("button-edit-dispatch"));
    const dialog = await screen.findByRole("dialog", { name: "Edit dispatch details" });
    const number = within(dialog).getByLabelText("Trip number");
    expect(number).toHaveValue("1");
    await page.user.clear(number);
    await page.user.type(number, "4");
    await page.user.type(within(dialog).getByLabelText("Notes"), "Driver changed");
    await page.user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(await waitForSent(page, "PATCH", TRIP_URL)).toEqual({ tripNumber: 4, notes: "Driver changed" });
    expect(await screen.findByText("Dispatch details saved")).toBeInTheDocument();
  });

  it("explains a refused edit", async () => {
    const page = openTrip7({
      role: "Admin",
      api: (api) => api.patch(TRIP_URL, respond(409, { message: "Trip number already used" })),
    });
    await openTripOptions(page);
    await page.user.click(screen.getByTestId("button-edit-dispatch"));
    const dialog = await screen.findByRole("dialog", { name: "Edit dispatch details" });
    await page.user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Trip number already used")).toBeInTheDocument();
  });
});
