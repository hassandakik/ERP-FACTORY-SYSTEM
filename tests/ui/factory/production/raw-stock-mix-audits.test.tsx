/**
 * Developer-only mix integrity audits on Raw Production: the scheduled
 * monitor status, each read-only audit's on-screen summary, the CSV
 * downloads (only the file save mocked) and failures. Other roles never
 * see the panels.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import type { FakeRequest } from "../../fakeApi";
import { respond } from "../../pageHarness";
import { MIX_BATCHES, openRawStock } from "./rawStockFixtures";

const mocks = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: mocks.downloadBlob }));
beforeEach(() => mocks.downloadBlob.mockReset());

const MONITOR = {
  companyId: 1,
  initialized: false,
  lastSuccessAt: null,
  stale: true,
  summary: { critical: 2, warning: 5, review: 7, total: 14, suppressedCurrentRateDrift: true },
  unreadAlerts: 3,
  monitoringEnabled: false,
  nextCheck: "",
  legacyBaselinePolicy: "",
};

const issue = (code: string, severity = "error") => ({ code, severity, detail: code });

const PROFILES: Record<string, object> = {
  "integrity-monitor": MONITOR,
  "historical-audit": {
    generatedAt: "2026-12-03T05:00:00Z",
    readOnly: true,
    summary: {
      batches: 40,
      activeBatches: 38,
      deletedBatches: 2,
      sources: 120,
      headerMismatchBatches: 1,
      sourceLineMismatchBatches: 4,
      historicalZeroSourceBatches: 0,
      inventoryOwnerReviewBatches: 0,
      missingCurrentRateBatches: 0,
      currentRateEstimateDifferenceBatches: 6,
      overusedBatches: 0,
      arithmeticErrorBatches: 1,
      evidenceReviewBatches: 3,
    },
    batches: [
      {
        batchId: 21,
        batchCode: "MB-2026-021",
        deleted: false,
        classification: "ARITHMETIC_ERROR",
        issues: [issue("SOURCE_TOTAL"), issue("SOURCE_TOTAL"), issue("RATE_DRIFT", "informational")],
      },
      { batchId: 9, batchCode: "MB-OLD", deleted: true, classification: "EVIDENCE_REVIEW", issues: [issue("MISSING")] },
    ],
  },
  "raw-provenance-audit": {
    readOnly: true,
    generatedAt: "2026-12-03T06:00:00Z",
    summary: {
      rawStockRows: 10,
      rawStockOverdrawRows: 2,
      totalRawRowOverdrawKg: "1250.5",
      supplierOverdrawReviewCount: 1,
      unbackedShortageSupplierCount: 1,
      ownershipSourceExceptions: 3,
      ownershipAffectedBatches: 4,
      unclassifiedValuedAdds: 5,
      unclassifiedNonUsdAdds: 1,
      supplierOnlySourceRows: 0,
    },
    rawStockExceptions: [
      {
        rawStockId: 7,
        containerNumber: "MSKU7",
        excessUsedKg: "1000",
        supplierCoverage: "POTENTIALLY_ADJUSTMENT_BACKED",
      },
      { rawStockId: 8, containerNumber: null, excessUsedKg: "250.5", supplierCoverage: "SHORTAGE" },
    ],
    ownershipExceptions: [],
    adjustmentEvidence: [],
  },
  "downstream-audit": {
    readOnly: true,
    generatedAt: "2026-12-03T07:00:00Z",
    summary: {
      activeMixBatches: 38,
      consumedMixesWithoutLineage: 1,
      totalUsedMixKgWithoutLineage: "900",
      activeBaleRows: 500,
      unlinkedBaleRows: 1200,
      balesLinkedDirectlyToMix: 300,
      balesLinkedViaPressing: 150,
      soldBales: 2500,
      inStockBales: 80,
      finishedGoodsSavedValueUsd: "0",
      baleCostMismatchRows: 0,
      orderLinkedBales: 0,
      historicalBaleRecostRuns: 2,
      inventoryCutoverActive: true,
    },
    batches: [
      { batchId: 21, batchCode: "MB-2026-021", classification: "NO_RECORDED_PRODUCTION_LINEAGE", usedKg: "900" },
    ],
  },
  "lifecycle-audit": {
    generatedAt: "2026-12-03T08:00:00Z",
    readOnly: true,
    summary: {
      allBatches: 40,
      activeBatches: 38,
      completedWithRemainderBatches: 3,
      completedRemainderKg: "412.25",
      completedRemainderPotentialValueUsd: "0",
      overusedBatches: 1,
      overusedKg: "5",
      carryForwardBatches: 2,
      carryForwardExceptions: 0,
      batchesWithDailyUsage: 9,
    },
    batches: [
      {
        batchId: 22,
        batchCode: "MB-2026-022",
        status: "COMPLETED",
        deleted: false,
        totalKg: "1000",
        usedKg: "1005",
        remainingKg: "0",
        classification: "OVERUSED",
        issues: [issue("OVERUSED")],
      },
    ],
  },
};

type Page = ReturnType<typeof openRawStock>;

/** Every audit action lives in the "Audit tools" menu, which closes after each choice. */
async function chooseAudit(page: Page, testId: string) {
  await page.user.click(screen.getByTestId("mix-audit-menu"));
  await page.user.click(await screen.findByTestId(testId));
}

function openAudits(handler?: (request: FakeRequest) => object) {
  return openRawStock({
    role: "Developer",
    api: (api) => {
      api.get("/api/factory/mix-batches", (request) => {
        if (handler) return handler(request);
        const profile = request.query.get("profile");
        if (request.query.get("format") === "csv") return respond(200, "batch,cost\n", { "Content-Type": "text/csv" });
        return profile ? PROFILES[profile] : MIX_BATCHES;
      });
    },
  });
}

describe("Mix integrity audits", () => {
  it("are not offered to other roles", async () => {
    openRawStock({ role: "Admin" });
    await screen.findByTestId("row-mix-batch-21");
    expect(screen.queryByTestId("mix-audit-menu")).toBeNull();
    expect(screen.queryByTestId("mix-phase7-monitor-status")).toBeNull();
  });

  it("shows the scheduled monitor status with a stale-scan warning", async () => {
    openAudits();
    const monitor = await screen.findByTestId("mix-phase7-monitor-status");
    expect(await within(monitor).findByRole("alert")).toHaveTextContent("Last successful scan is over 48 hours old.");
    expect(monitor).toHaveTextContent("Automatic checking disabled in server settings");
    expect(monitor).toHaveTextContent("Awaiting the first successful scan");
    expect(monitor).toHaveTextContent("Critical findings2Warnings5Evidence reviews7Unread monitor alerts3");
  });

  it("replaces the monitor status on refresh, and keeps the last one when the refresh fails", async () => {
    let reply: object = MONITOR;
    const page = openAudits((request) => (request.query.get("profile") === "integrity-monitor" ? reply : MIX_BATCHES));
    const monitor = await screen.findByTestId("mix-phase7-monitor-status");
    await within(monitor).findByText("Critical findings");
    reply = { ...MONITOR, summary: { ...MONITOR.summary, critical: 0 } };
    await page.user.click(screen.getByTestId("button-refresh-mix-integrity-status"));
    await waitFor(() => expect(monitor).toHaveTextContent("Critical findings0"));
    reply = respond(503, { message: "Busy" });
    await page.user.click(screen.getByTestId("button-refresh-mix-integrity-status"));
    expect(await within(monitor).findByText("Could not retrieve Factory mix monitor status.")).toBeInTheDocument();
    expect(monitor).toHaveTextContent("Critical findings0");
  });

  it("does not ask again while a scheduled status check is still running, nor after leaving", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      let answer: (value: object) => void = () => undefined;
      const statusCalls: string[] = [];
      const page = openAudits((request) => {
        if (request.query.get("profile") !== "integrity-monitor") return MIX_BATCHES;
        statusCalls.push(request.url);
        return new Promise<object>((resolve) => (answer = resolve));
      });
      await waitFor(() => expect(statusCalls).toHaveLength(1));
      vi.advanceTimersByTime(300_000);
      expect(statusCalls).toHaveLength(1);
      page.unmount();
      answer(MONITOR);
      vi.advanceTimersByTime(600_000);
      expect(statusCalls).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses a monitor refresh that answers for another company", async () => {
    let calls = 0;
    const page = openAudits((request) => {
      if (request.query.get("profile") !== "integrity-monitor") return MIX_BATCHES;
      calls += 1;
      return calls === 1 ? MONITOR : { ...MONITOR, companyId: 99 };
    });
    await screen.findByText("Critical findings");
    await page.user.click(screen.getByTestId("button-refresh-mix-integrity-status"));
    expect(await screen.findAllByText("Company changed during monitor refresh.")).not.toHaveLength(0);
  });

  it("runs each read-only audit and summarises its findings", async () => {
    const page = openAudits();
    await screen.findByTestId("row-mix-batch-21");
    await chooseAudit(page, "button-run-mix-historical-audit");
    const historical = await screen.findByTestId("mix-historical-audit-results");
    expect(historical).toHaveTextContent("38 active · 2 deleted · 120 saved sources");
    expect(historical).toHaveTextContent(
      "Header discrepancies1Cost arithmetic flags4Source evidence review3Current-rate differences6"
    );
    expect(within(historical).getByText("MB-2026-021").parentElement).toHaveTextContent("MB-2026-021 · SOURCE_TOTAL");
    expect(within(historical).queryByText("MB-OLD")).toBeNull();

    await chooseAudit(page, "button-audit-mix-raw-provenance");
    const provenance = await screen.findByTestId("mix-phase4-audit-results");
    expect(provenance).toHaveTextContent(
      "Receipt-row overdraws2Overdrawn kg1,250.5Source ownership reviews3Unclassified valued ADDs5"
    );
    expect(provenance).toHaveTextContent("MSKU7 · Excess 1,000 kg · Potentially ADD-backed");
    expect(provenance).toHaveTextContent("Raw stock #8 · Excess 250.5 kg · Supplier shortage review");
    expect(provenance).toHaveTextContent("1 valued ADD requires non-USD FX evidence.");

    await chooseAudit(page, "button-audit-mix-bale-gl");
    const downstream = await screen.findByTestId("mix-phase5-audit-results");
    expect(downstream).toHaveTextContent("Bales without mix link1,200Bales marked sold2,500Historical recost runs2");
    expect(downstream).toHaveTextContent("MB-2026-021 · 900 kg used · no linked output");
    expect(downstream).toHaveTextContent("A perpetual-inventory cutover is active");

    await chooseAudit(page, "button-audit-mix-lifecycle");
    const lifecycle = await screen.findByTestId("mix-phase6-audit-results");
    expect(lifecycle).toHaveTextContent("Completed with remaining kg3Total remaining kg412.25");
    expect(lifecycle).toHaveTextContent("MB-2026-022 · total 1,000 kg · used 1,005 kg · OVERUSED");
    expect(page.writes()).toEqual([]);
  });

  it("reports each audit that fails to load", async () => {
    const page = openAudits((request) => (request.query.get("profile") ? respond(500, {}) : MIX_BATCHES));
    expect(await screen.findByText("Monitor status unavailable.")).toBeInTheDocument();
    for (const [button, message] of [
      ["button-run-mix-historical-audit", "Could not load the historical audit."],
      ["button-audit-mix-raw-provenance", "Unable to load the raw-material provenance report."],
      ["button-audit-mix-bale-gl", "Could not load production/bale/GL reconciliation."],
      ["button-audit-mix-lifecycle", "Cannot load the used-kg and carry-forward reconciliation."],
    ]) {
      await chooseAudit(page, button);
      expect(await screen.findByText(message)).toBeInTheDocument();
    }
  });

  it("downloads every audit CSV", async () => {
    const page = openAudits();
    await screen.findByTestId("row-mix-batch-21");
    const buttons = [
      "button-download-mix-batch-audit",
      "button-download-mix-source-audit",
      "button-export-mix-bale-gl-audit",
      "button-export-mix-lifecycle-audit",
      "button-export-mix-stock-audit",
      "button-export-mix-ownership-audit",
      "button-export-mix-adjustments-audit",
    ];
    for (const [index, button] of buttons.entries()) {
      await chooseAudit(page, button);
      await waitFor(() => expect(mocks.downloadBlob).toHaveBeenCalledTimes(index + 1));
    }
    const csvQueries = page.api
      .callsTo("GET", "/api/factory/mix-batches")
      .filter((call) => call.query.get("format") === "csv")
      .map((call) => call.url.split("?")[1]);
    expect(csvQueries).toEqual([
      "profile=historical-audit&format=csv&level=batches",
      "profile=historical-audit&format=csv&level=sources",
      "profile=downstream-audit&format=csv",
      "profile=lifecycle-audit&format=csv",
      "profile=raw-provenance-audit&format=csv&section=stock",
      "profile=raw-provenance-audit&format=csv&section=ownership",
      "profile=raw-provenance-audit&format=csv&section=adjustments",
    ]);
    expect(mocks.downloadBlob.mock.calls.map(([, name]) => name)).toEqual(
      buttons.map(() => expect.stringMatching(/\.csv$/))
    );
  });

  it("reports a failed CSV download", async () => {
    const page = openAudits((request) =>
      request.query.get("format")
        ? respond(500, { message: "CSV failed" })
        : request.query.get("profile")
          ? MONITOR
          : MIX_BATCHES
    );
    await screen.findByTestId("row-mix-batch-21");
    for (const button of [
      "button-download-mix-batch-audit",
      "button-export-mix-bale-gl-audit",
      "button-export-mix-lifecycle-audit",
      "button-export-mix-stock-audit",
    ]) {
      await chooseAudit(page, button);
      await waitFor(() => expect(screen.getAllByText("CSV failed").length).toBeGreaterThan(0));
    }
    expect(mocks.downloadBlob).not.toHaveBeenCalled();
  });
});
