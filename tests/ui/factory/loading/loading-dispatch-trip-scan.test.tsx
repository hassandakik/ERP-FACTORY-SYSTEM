/**
 * Scanning bales onto a truck trip (/factory/sales/loading/dispatch/42/7): the
 * operator types a bale reference and presses Enter; the server's answer is
 * shown for accepted, duplicate, unknown and refused bales, the verified list
 * and totals come from the server, and read-only trips take no scans.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { TRIP_URL, buildScan, buildTrip, scanHistory } from "./loadingDispatchFixtures";
import { feedbackText, openTrip7, scan, scanInput, waitForSent } from "./loadingDispatchPage";

const SCANS = `${TRIP_URL}/scans`;

describe("Truck trip scanning", () => {
  it("shows the trip, its verified bales and the totals the server confirmed", async () => {
    openTrip7({ role: "Normal User" });
    expect(await screen.findByRole("heading", { name: "Dispatch #001" })).toBeInTheDocument();
    expect(await screen.findByTestId("dispatch-scan-501")).toHaveTextContent("BL-0001");
    expect(screen.getByTestId("dispatch-scan-501")).toHaveTextContent("SHIRT-A");
    expect(screen.getByTestId("dispatch-scan-501")).toHaveTextContent("50.5");
    expect(screen.getByTestId("badge-dispatch-scanned-count")).toHaveTextContent("1 bales");
    expect(screen.getByText("MSCU1234567", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Trip open")).toBeInTheDocument();
    expect(screen.getByText("50.5 kg", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText("2 / 3 loading bales scanned across trips")).toBeInTheDocument();
    expect(screen.getByText("100 / 160.25 kg")).toBeInTheDocument();
  });

  it("verifies a typed bale with the exact request and confirms it", async () => {
    const page = openTrip7({
      role: "Normal User",
      api: (api) =>
        api.post(SCANS, { baleReference: "BL-0002", articleCode: "SHIRT-B", weightKg: "49.5", status: "VERIFIED" }),
    });
    await scan(page, "  BL-0002 ");
    expect(await waitForSent(page, "POST", SCANS)).toEqual({ scanCode: "BL-0002" });
    expect(await feedbackText()).toBe("BL-0002Verified for this truck · SHIRT-B · 49.5 kg");
    expect(await scanInput()).toHaveValue("");
  });

  it("passes on the server's review warning for a bale that needs a second look", async () => {
    const page = openTrip7({
      role: "Normal User",
      api: (api) =>
        api.post(SCANS, { baleReference: "BL-0003", status: "REVIEW_REQUIRED", warningMessage: "Weight differs" }),
    });
    await page.user.type(await scanInput(), "BL-0003");
    await page.user.click(screen.getByTestId("button-submit-dispatch-scan"));
    expect(await feedbackText()).toBe("BL-0003Weight differs");
  });

  it("names the trip and scanner that already verified a duplicate bale", async () => {
    const page = openTrip7({
      role: "Normal User",
      api: (api) =>
        api.post(
          SCANS,
          respond(409, {
            code: "DISPATCH_DUPLICATE",
            message: "Already verified",
            previous: { dispatchNumber: 2, scannedByUsername: "amy" },
          })
        ),
    });
    await scan(page, "BL-0001");
    expect(await feedbackText()).toBe("BL-0001Trip #2 · amy");
    expect(screen.queryByText("Bale not verified")).toBeNull();
  });

  it("warns about a bale that is not on this loading", async () => {
    const page = openTrip7({
      role: "Normal User",
      api: (api) =>
        api.post(SCANS, respond(404, { code: "DISPATCH_NOT_IN_LOADING", message: "BL-9999 is not in this loading" })),
    });
    await scan(page, "BL-9999");
    expect(await feedbackText()).toBe("BL-9999BL-9999 is not in this loading");
    expect(await screen.findByText("Bale not verified")).toBeInTheDocument();
  });

  it("stops scanning when the server says the trip was closed", async () => {
    const page = openTrip7({
      role: "Normal User",
      api: (api) => api.post(SCANS, respond(409, { code: "DISPATCH_NOT_OPEN", message: "Dispatch is closed" })),
    });
    await scan(page, "BL-0002");
    expect(await feedbackText()).toBe("BL-0002Dispatch is closed");
  });

  it("refuses an over-long barcode without sending it, and ignores an empty Enter", async () => {
    const page = openTrip7({ role: "Normal User" });
    await scan(page, "{Enter}");
    expect(screen.queryByTestId("dispatch-scan-feedback")).toBeNull();
    const input = await scanInput();
    await page.user.click(input);
    await page.user.paste("X".repeat(121));
    await page.user.keyboard("{Enter}");
    expect(await feedbackText()).toContain("Bale barcode exceeds 120 characters");
    expect(page.writes()).toEqual([]);
  });

  it("searches the verified bales and pages through long lists", async () => {
    const many = Array.from({ length: 101 }, (_, index) =>
      buildScan({
        id: 600 + index,
        baleReference: "BL-" + (1000 + index),
        articleCode: index === 0 ? "JEANS" : "SHIRT",
      })
    );
    const page = openTrip7({ role: "Normal User", api: (api) => api.get(SCANS, scanHistory(many)) });
    expect(await screen.findByRole("button", { name: "Show next 1 scans (1 remaining)" })).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Show next 1 scans/ }));
    expect(screen.getByTestId("dispatch-scan-700")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-search-dispatch-scans"), "jeans");
    expect(screen.getByTestId("dispatch-scan-600")).toBeInTheDocument();
    expect(screen.queryByTestId("dispatch-scan-601")).toBeNull();
    await page.user.clear(screen.getByTestId("input-search-dispatch-scans"));
    await page.user.type(screen.getByTestId("input-search-dispatch-scans"), "nothing-like-this");
    expect(screen.getByText("No scans match your search.")).toBeInTheDocument();
  });

  it("corrects a scan with a reason and keeps the earlier correction in history", async () => {
    const removed = buildScan({
      id: 502,
      baleReference: "BL-OLD",
      removedAt: "2026-11-02T10:00:00.000Z",
      removalReason: "Scanned on the wrong truck",
    });
    const page = openTrip7({
      role: "Admin",
      api: (api) => {
        api.get(SCANS, scanHistory([buildScan(), removed]));
        api.post(`${SCANS}/501/remove`, { success: true });
      },
    });
    await page.user.click(await screen.findByTestId("button-dispatch-correction-history"));
    expect(screen.getByText("Scanned on the wrong truck")).toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: "Correct scan BL-0001" }));
    const dialog = await screen.findByRole("dialog", { name: "Correct dispatch verification" });
    const confirm = within(dialog).getByTestId("button-confirm-dispatch-correction");
    await page.user.type(within(dialog).getByTestId("input-dispatch-correction-reason"), "no");
    expect(confirm).toBeDisabled();
    await page.user.type(within(dialog).getByTestId("input-dispatch-correction-reason"), "t on truck");
    await page.user.click(confirm);
    expect(await waitForSent(page, "POST", `${SCANS}/501/remove`)).toEqual({ reason: "not on truck" });
    expect(await screen.findByText("Dispatch scan corrected")).toBeInTheDocument();
  });

  it("explains a refused correction", async () => {
    const page = openTrip7({
      role: "Admin",
      api: (api) => api.post(`${SCANS}/501/remove`, respond(409, { message: "Trip is locked" })),
    });
    await page.user.click(await screen.findByRole("button", { name: "Correct scan BL-0001" }));
    const dialog = await screen.findByRole("dialog", { name: "Correct dispatch verification" });
    await page.user.type(within(dialog).getByTestId("input-dispatch-correction-reason"), "wrong bale");
    await page.user.click(within(dialog).getByTestId("button-confirm-dispatch-correction"));
    expect(await screen.findByText("Trip is locked")).toBeInTheDocument();
  });

  it("gives a View Only user the record but no scanner or corrections", async () => {
    const page = openTrip7({ role: "View Only" });
    expect(await screen.findByTestId("dispatch-scan-501")).toBeInTheDocument();
    expect(screen.queryByTestId("input-dispatch-scan")).toBeNull();
    expect(screen.getByText(/This trip cannot accept further scans/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Correct scan BL-0001" })).toBeNull();
    expect(screen.queryByTestId("dispatch-toggle-trip-options")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("shows a closed trip as read-only", async () => {
    openTrip7({ api: (api) => api.get(TRIP_URL, buildTrip({ status: "CLOSED" })) });
    expect(await screen.findByText("Trip read-only")).toBeInTheDocument();
    expect(screen.queryByTestId("input-dispatch-scan")).toBeNull();
  });

  it("says when nothing is verified yet, and when the scan list cannot load", async () => {
    const page = openTrip7({ role: "Normal User", api: (api) => api.get(SCANS, scanHistory([])) });
    expect(await screen.findByText(/No verified bales yet/)).toBeInTheDocument();
    page.api.get(SCANS, respond(500, { message: "Scan history offline" }));
    await page.user.click(screen.getByTestId("button-refresh-trip-detail"));
    expect(await screen.findByText("Scan history offline")).toBeInTheDocument();
  });

  it("reports a trip that cannot load", async () => {
    openTrip7({ api: (api) => api.get(TRIP_URL, respond(404, { message: "Dispatch not found" })) });
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Dispatch not found"));
  });
});
