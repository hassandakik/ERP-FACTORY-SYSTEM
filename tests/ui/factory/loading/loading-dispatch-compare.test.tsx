/**
 * Dispatch Comparison (/factory/sales/loading/dispatch/:orderId[/:dispatchId]/compare):
 * Pending Loading against every truck's verified scans, article by article,
 * the missing/unexpected bale findings, removing unshipped bales in one signed
 * request, and the supervisor's all-truck financial sign-off.
 */
import { screen, waitFor, within } from "@testing-library/react";
import FactoryLoadingDispatchCompare from "@/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchCompare";
import type { Comparison } from "@/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchComparePartsTypes";
import type { DispatchOrderReconciliation } from "@/pages/factory/loading-dispatch-compare/FactoryDispatchOrderFinancialReview";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { LIST_URL } from "./loadingDispatchFixtures";

const COMPARISON = `${LIST_URL}/comparison`;
const RECONCILIATION = `${LIST_URL}/order-reconciliation`;

const missing = {
  orderBaleId: 31,
  baleId: 103,
  baleReference: "BL-0003",
  articleCode: "JEANS",
  productName: "Denim",
  weightKg: 60.25,
  reason: "NOT_VERIFIED_ON_ANY_TRIP",
};

function buildComparison(overrides: Partial<Comparison> = {}): Comparison {
  return {
    scope: "overall",
    orderId: 42,
    containerNumber: "MSCU1234567",
    loadingStatus: "LOADING",
    generatedAt: "2026-11-03T10:00:00Z",
    dispatch: null,
    planSource: "loading",
    hasTripPlan: false,
    summary: {
      loadedBales: 3,
      loadedWeightKg: 160.25,
      expectedBales: 3,
      expectedWeightKg: 160.25,
      weightDifferenceKg: 60.25,
      verifiedBales: 2,
      verifiedWeightKg: 100,
      matchedBales: 2,
      missingBales: 1,
      unexpectedBales: 0,
      exactMissingBales: 1,
      crossTripMisplacedBales: 0,
      duplicateBales: 0,
      progressPercent: 67,
    },
    articles: [
      {
        articleCode: "SHIRT-A",
        productName: "Mixed shirts",
        expectedQty: 2,
        scannedQty: 2,
        matchedQty: 2,
        missingQty: 0,
        extraQty: 0,
        expectedWeightKg: 100,
        scannedWeightKg: 100,
        priorityRank: 1,
        status: "MATCH",
      },
      {
        articleCode: "JEANS",
        productName: "Denim",
        expectedQty: 1,
        scannedQty: 0,
        matchedQty: 0,
        missingQty: 1,
        extraQty: 0,
        expectedWeightKg: 60.25,
        scannedWeightKg: 0,
        priorityRank: null,
        status: "MISSING",
      },
    ],
    missingBales: [missing],
    unexpectedBales: [],
    crossTripBales: [],
    duplicateBales: [],
    trips: [
      { id: "7", dispatchNumber: 1, status: "CLOSED", truckPlate: "ABZ", scannedBales: 1, scannedWeightKg: 50.5 },
      { id: "8", dispatchNumber: 2, status: "CLOSED", truckPlate: null, scannedBales: 1, scannedWeightKg: 49.5 },
    ],
    ...overrides,
  };
}

function buildReconciliation(overrides: Partial<DispatchOrderReconciliation> = {}): DispatchOrderReconciliation {
  return {
    orderId: 42,
    loadingStatus: "LOADING",
    fingerprint: "order-fp",
    ready: true,
    blockingReasons: [],
    summary: {
      originalLoadedBales: 3,
      physicallyScannedBales: 2,
      signedFinancialBales: 2,
      unshippedBales: 1,
      unexpectedScans: 0,
      duplicateScans: 0,
      goodsSubtotal: "2500.00",
      billableChargesTotal: "300.00",
      discountTotal: "100.00",
      customerTotal: "2700.00",
      existingOrderChargeTotal: "0.00",
      tripCount: 2,
      postedTrips: 2,
      openTrips: 0,
    },
    trips: [],
    includedPostingIds: ["p1", "p2"],
    warnings: [],
    approval: null,
    approvalCurrent: false,
    canApprove: true,
    ...overrides,
  };
}

function openCompare(options: RenderPageOptions & { trip?: boolean } = {}) {
  const { trip, api, ...rest } = options;
  return renderPage(<FactoryLoadingDispatchCompare />, {
    appMode: "factory",
    route: `/factory/sales/loading/dispatch/42${trip ? "/7" : ""}/compare`,
    path: trip
      ? "/factory/sales/loading/dispatch/:orderId/:dispatchId/compare"
      : "/factory/sales/loading/dispatch/:orderId/compare",
    ...rest,
    api: (fake) => {
      fake.get(COMPARISON, buildComparison());
      fake.get(`${LIST_URL}/7/comparison`, buildComparison({ scope: "trip", missingBales: [] }));
      fake.get(RECONCILIATION, buildReconciliation());
      api?.(fake);
    },
  });
}

describe("Dispatch comparison", () => {
  it("compares Pending Loading with the trucks article by article", async () => {
    const page = openCompare({ role: "Normal User" });
    const jeans = await screen.findByTestId("compare-article-JEANS");
    expect(screen.getByTestId("compare-pending-loading")).toHaveTextContent("3");
    expect(screen.getByTestId("compare-verified")).toHaveTextContent("2");
    expect(screen.getByTestId("compare-missing")).toHaveTextContent("1");
    expect(
      within(jeans)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["JEANSDenim", "1", "0", "1", "0", "60.25", "0", "60.25", "Missing"]);
    expect(screen.getByTestId("compare-article-SHIRT-A")).toHaveTextContent("Priority 1");

    await page.user.click(screen.getByRole("tab", { name: "Missing" }));
    expect(screen.queryByTestId("compare-article-SHIRT-A")).toBeNull();
    await page.user.click(screen.getByRole("tab", { name: "Match" }));
    expect(screen.queryByTestId("compare-article-JEANS")).toBeNull();
    await page.user.click(screen.getByRole("tab", { name: "Extra" }));
    expect(screen.getByText("No articles match this filter.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("tab", { name: "All" }));
    await page.user.type(screen.getByTestId("input-compare-article-search"), "denim");
    expect(screen.getByText("1 articles")).toBeInTheDocument();
  });

  it("filters the complete article comparison without changing reconciliation totals or selections", async () => {
    const page = openCompare({ role: "Normal User" });
    await screen.findByTestId("compare-article-JEANS");
    await page.user.click(await screen.findByTestId("dispatch-compare-articles-desktop-result"));
    const picker = await screen.findByRole("dialog", { name: "Result column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "Match" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(screen.queryByTestId("compare-article-JEANS")).toBeNull();
    expect(screen.getByTestId("compare-article-SHIRT-A")).toBeInTheDocument();
    expect(screen.getByTestId("compare-missing")).toHaveTextContent("1");
    expect(screen.getByTestId("dispatch-compare-articles-filtered")).toHaveTextContent("Showing 1 of 2");
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByRole("tab", { name: "Missing" }));
    expect(screen.getByTestId("compare-article-JEANS")).toBeInTheDocument();
    await page.user.click(screen.getByRole("tab", { name: "All" }));
    expect(screen.getByTestId("compare-article-JEANS")).toBeInTheDocument();
    expect(screen.getByTestId("compare-article-SHIRT-A")).toBeInTheDocument();
  });

  it("lists a trip's missing and unexpected references and links the truck that scanned them", async () => {
    const page = openCompare({
      trip: true,
      role: "Normal User",
      api: (api) =>
        api.get(
          `${LIST_URL}/7/comparison`,
          buildComparison({
            scope: "trip",
            unexpectedBales: [
              {
                ...missing,
                baleReference: "BL-0009",
                reason: "NO_LONGER_IN_LOADING",
                dispatchId: "8",
                dispatchNumber: 2,
                scannedBy: "amy",
              },
            ],
          })
        ),
    });
    expect(await screen.findByText("In main loading, not verified on any truck")).toBeInTheDocument();
    expect(screen.getByText("Verified on a truck, but no longer in main loading")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Scanned on Dispatch #002 by amy" }));
    expect(page.path()).toBe("/factory/sales/loading/dispatch/42/8");
  });

  it("switches to another truck's comparison", async () => {
    const page = openCompare({ role: "Normal User" });
    await page.user.click(await screen.findByTestId("compare-trip-8"));
    expect(page.path()).toMatch(/^\/factory\/sales\/loading\/dispatch\/42\/8/);
  });

  it("returns unshipped bales to stock only on Confirm without typing or checking a box", async () => {
    const page = openCompare({
      role: "Admin",
      api: (api) => api.post(`${RECONCILIATION}/remove-unshipped`, { removed: 1, remainingUnshipped: 0 }),
    });
    const section = await screen.findByTestId("pending-loading-final-reconciliation");
    await waitFor(() => expect(within(section).getByTestId("button-select-all-missing-bales")).toBeEnabled());
    await page.user.click(within(section).getByRole("checkbox", { name: "Select missing bale BL-0003" }));
    await page.user.click(within(section).getByTestId("button-remove-selected-missing-bales"));
    const dialog = await screen.findByRole("dialog", { name: "Confirm missing-bale removal" });
    expect(dialog).toHaveTextContent("Remove 1 unscanned bale(s), totalling 60.25 kg");
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(page.sent("POST", `${RECONCILIATION}/remove-unshipped`)).toHaveLength(0);

    await page.user.click(within(section).getByTestId("button-remove-selected-missing-bales"));
    const reopened = await screen.findByRole("dialog", { name: "Confirm missing-bale removal" });
    await page.user.click(within(reopened).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(page.sent("POST", `${RECONCILIATION}/remove-unshipped`)).toHaveLength(1));
    expect(page.sent("POST", `${RECONCILIATION}/remove-unshipped`)[0]).toEqual({
      confirm: true,
      orderBaleIds: [31],
      expectedFingerprint: "order-fp",
      reason: "Unscanned bales returned to stock via dispatch reconciliation.",
    });
    expect(
      await screen.findByText(/1 bale\(s\) returned to stock in one transaction\. 0 still unshipped\./)
    ).toBeInTheDocument();
  });

  it("signs the all-truck reconciliation with the order fingerprint", async () => {
    const page = openCompare({
      role: "Admin",
      api: (api) => api.post(`${RECONCILIATION}/approve`, { approved: true, replayed: false }),
    });
    const card = await screen.findByTestId("all-truck-financial-reconciliation");
    expect(await within(card).findByText("Combined posted customer receivable")).toBeInTheDocument();
    expect(within(card).getByText("Combined posted customer receivable").nextSibling).toHaveTextContent("$ 2,700.00");
    await page.user.click(within(card).getByTestId("button-sign-dispatch-order-reconciliation"));
    const dialog = await screen.findByRole("dialog", { name: "Approve all truck trips as one order?" });
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(page.sent("POST", `${RECONCILIATION}/approve`)).toHaveLength(0);
    await page.user.click(within(card).getByTestId("button-sign-dispatch-order-reconciliation"));
    const reopened = await screen.findByRole("dialog", { name: "Approve all truck trips as one order?" });
    await page.user.click(within(reopened).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(page.sent("POST", `${RECONCILIATION}/approve`)).toHaveLength(1));
    expect(page.sent("POST", `${RECONCILIATION}/approve`)[0]).toEqual({
      expectedFingerprint: "order-fp",
      reason: "Order-wide reconciliation confirmed by supervisor.",
      confirm: true,
    });
  });

  it("does not offer removal or sign-off to an operator", async () => {
    const page = openCompare({ role: "Normal User" });
    await screen.findByTestId("compare-article-JEANS");
    expect(screen.getByTestId("button-remove-selected-missing-bales")).toBeDisabled();
    expect(screen.getByTestId("button-select-all-missing-bales")).toBeDisabled();
    expect(await screen.findByText("Admin, Owner or Developer approval is required.")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("shows one trip's scans without the order-wide reconciliation", async () => {
    const page = openCompare({ trip: true, role: "Admin" });
    expect(await screen.findByText(/No targets are set per truck/)).toBeInTheDocument();
    expect(page.api.callsTo("GET", RECONCILIATION)).toEqual([]);
  });

  it("shows a failed comparison and retries", async () => {
    const page = openCompare({ api: (api) => api.get(COMPARISON, respond(500, { message: "Comparison timed out" })) });
    expect(await screen.findByText("Comparison timed out")).toBeInTheDocument();
    page.api.get(COMPARISON, buildComparison());
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("compare-article-JEANS")).toBeInTheDocument();
  });

  it("shows every truck's posting, the separate charges and what blocks signing", async () => {
    const trip = {
      dispatchId: 7,
      dispatchNumber: 1,
      financialStatus: "POSTED",
      physicallyScannedBales: 1,
      postedBales: 1,
      customerTotal: "1200.00",
      physicalStatus: "CLOSED",
      postingId: "55",
      erpPoFileStatus: "GENERATED_NOT_CONFIRMED_IMPORTED",
    };
    const base = buildReconciliation();
    const page = openCompare({
      role: "Normal User",
      api: (api) =>
        api.get(RECONCILIATION, {
          ...base,
          summary: { ...base.summary, existingOrderChargeTotal: "40.00" },
          trips: [trip, { ...trip, dispatchId: 8, dispatchNumber: 2, postingId: null, erpPoFileStatus: "NONE" }],
          warnings: ["Truck 2 has no plate"],
        }),
    });
    expect(await screen.findByTestId("order-reconciliation-trip-7")).toHaveTextContent(/Post #55 .*Excel generated/);
    expect(screen.getByTestId("order-reconciliation-trip-8")).toHaveTextContent(/Not posted .*Not yet exported/);
    expect(screen.getByText(/Separate original loading charges: \$ 40/)).toBeInTheDocument();
    expect(screen.getByText("Truck 2 has no plate")).toBeInTheDocument();
    expect(screen.getByText("Admin, Owner or Developer approval is required.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(page.api.callsTo("GET", COMPARISON).length).toBeGreaterThan(1));
    await page.user.click(screen.getByTestId("button-compare-dispatch-report"));
    expect(page.path()).toBe("/factory/sales/loading/dispatch/42/report");
  });

  it("rejects an invalid loading id", () => {
    renderPage(<FactoryLoadingDispatchCompare />, {
      appMode: "factory",
      route: "/factory/sales/loading/dispatch/0/compare",
      path: "/factory/sales/loading/dispatch/:orderId/compare",
    });
    expect(screen.getByText("Invalid loading or dispatch number.")).toBeInTheDocument();
  });
});
