/** The protected preview shown before historical raw-material costs are replayed. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HistoricalReplayNetEffectPanel } from "@/components/HistoricalReplayNetEffectPanel";
import { HistoricalReplaySafetyPanel } from "@/components/HistoricalReplaySafetyPanel";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const REPLAY = "/api/factory/raw-stock/recalc/historical-replay";
const CLASSIFY = `${REPLAY}/adjustments/:id/valuation-basis`;
const EVIDENCE = "Supplier letter of 3 May 2026, page 2";

const IMPACT = {
  currentRawMaterialAsset: 1000,
  projectedRawMaterialAsset: 950.5,
  rawMaterialDifference: -49.5,
  currentNetPosition: 5000,
  projectedNetPosition: null,
  otherLedgerEffect: 0,
  completedBatchesAffected: 3,
  availableBalesAffected: 12,
  finalizedBalesExcluded: 4,
  supplierImpacts: [
    {
      supplierId: 1,
      supplierName: "Atlas",
      authoritativeRemainingKg: 100,
      replayRemainingKg: 100,
      currentStoredRate: 1.5,
      endingExpectedRate: 1.25,
      currentValue: 150,
      projectedValue: 125,
      valueDifference: -25,
    },
  ],
  allSafetyGatesPassed: false,
  safetyGateDetails: {
    unresolvedInventorySupplierSources: 0,
    unclassifiedValuedAdjustments: 1,
    unresolvedFx: 0,
    missingDates: 0,
    quantityTimelineMismatches: 0,
    ambiguousEventOrdering: 0,
    incompleteMixedBatchSupplierScopes: 0,
    missingSupplierTimelines: 1,
    blockedBatches: 1,
    scanCoverageError: true,
  },
};

const PREVIEW = {
  financialImpact: IMPACT,
  unclassifiedAdjustmentRows: [
    {
      adjustmentId: 8,
      supplierId: 1,
      supplierName: "Atlas",
      date: "2026-05-03",
      kg: 40,
      costPerKg: 1.2,
      currencyCode: "USD",
      reference: null,
      notes: null,
    },
  ],
  missingSupplierTimelineRows: [
    { supplierId: 2, supplierName: "Cedar", hasRawStock: true, hasAdjustment: false, hasOwnedSource: true },
  ],
  blockedBatches: [{ batchId: 5, batchCode: "MB-5", reasons: ["Unknown rate", "No date"] }],
};

function panel(api: NonNullable<RenderPageOptions["api"]>) {
  return renderPage(<HistoricalReplaySafetyPanel />, { appMode: "factory", role: "Developer", confirmHost: true, api });
}

describe("Historical replay preview", () => {
  it("shows the effect, what blocks it and the affected suppliers", async () => {
    panel((api) => api.get(REPLAY, PREVIEW));
    expect(await screen.findByText("Blocked — resolve issues first")).toBeInTheDocument();
    expect(screen.getByText("Scan coverage error").parentElement).toHaveTextContent("YES");
    expect(screen.getByText("Unclassified valued additions").parentElement).toHaveTextContent("1");
    expect(screen.getByText("Cedar").parentElement).toHaveTextContent("raw stock, owned source");
    expect(screen.getByText("MB-5").parentElement).toHaveTextContent("Unknown rate, No date");
    expect(screen.getByText("Projected net position").parentElement).toHaveTextContent("Unavailable");
    expect(screen.getByText("Raw-material change").parentElement).toHaveTextContent("-$49.50");
    const supplier = screen.getByRole("row", { name: /^Atlas 100\.000/ });
    expect(supplier).toHaveTextContent("$150.00");
    expect(supplier).toHaveTextContent("-$25.00");
  });

  it("classifies an addition only with evidence and a confirmation", async () => {
    let refuse = true;
    const page = panel((api) => {
      api.get(REPLAY, PREVIEW);
      api.patch(CLASSIFY, () => (refuse ? respond(409, { message: "Already classified" }) : { ok: true }));
    });
    const quantityOnly = await screen.findByRole("button", { name: "Quantity only" });
    const evidence = screen.getByRole("textbox", { name: "Evidence for adjustment 8" });
    await page.user.type(evidence, "too short");
    expect(quantityOnly).toBeDisabled();
    await page.user.clear(evidence);
    await page.user.type(evidence, `  ${EVIDENCE}  `);

    await page.user.click(quantityOnly);
    const question = await screen.findByRole("alertdialog", { name: "Classify adjustment #8 as quantity only?" });
    await page.user.click(within(question).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(question).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);

    await page.user.click(screen.getByRole("button", { name: "Opening balance" }));
    await page.user.click(await screen.findByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("Already classified")).toBeInTheDocument();
    expect(evidence).toHaveValue(`  ${EVIDENCE}  `);

    refuse = false;
    await page.user.click(screen.getByRole("button", { name: "Valued transfer" }));
    await page.user.click(await screen.findByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("Adjustment classified")).toBeInTheDocument();
    expect(evidence).toHaveValue("");
    expect(page.writes()).toEqual([
      {
        method: "PATCH",
        path: `${REPLAY}/adjustments/8/valuation-basis`,
        body: { valuationBasis: "OPENING_BALANCE", basisEvidence: EVIDENCE },
      },
      {
        method: "PATCH",
        path: `${REPLAY}/adjustments/8/valuation-basis`,
        body: { valuationBasis: "VALUED_TRANSFER", basisEvidence: EVIDENCE },
      },
    ]);
  });

  it("retries a failed preview, and says when no amounts are available", async () => {
    let reply: object = respond(500, { message: "Replay timed out" });
    const page = panel((api) => api.get(REPLAY, () => reply));
    expect(await screen.findByText("Replay timed out")).toBeInTheDocument();
    reply = {};
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/Financial impact is not available/)).toBeInTheDocument();
  });

  it("reports a clean preview", async () => {
    const page = panel((api) => api.get(REPLAY, { financialImpact: { ...IMPACT, allSafetyGatesPassed: true } }));
    expect(await screen.findByText("All safety gates passed")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(page.api.callsTo("GET", REPLAY)).toHaveLength(2));
  });
});

describe("Net position effect", () => {
  it("adds the balance-on-table change to the raw-material change", async () => {
    renderPage(<HistoricalReplayNetEffectPanel />, {
      api: (api) =>
        api.get(REPLAY, {
          financialImpact: {
            ...IMPACT,
            currentBalanceOnTableAsset: 200,
            projectedBalanceOnTableAsset: 180,
            balanceOnTableDifference: -20,
            otherNetPositionEffect: -20,
          },
        }),
    });
    expect((await screen.findByText("Total Net Position effect")).parentElement).toHaveTextContent("-$69.50");
    expect(screen.getByText("Balance on Table effect").parentElement).toHaveTextContent("$200.00 → $180.00");
  });
});
