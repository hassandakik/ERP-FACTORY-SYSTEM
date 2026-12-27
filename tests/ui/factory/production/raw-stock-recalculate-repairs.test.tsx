/** Applying raw-material cost repairs: containers, mix-batch sources, supplier rates, the replay and partial offloads. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../fakeApi";
import { openRecalc, PREVIEW, recalcRow } from "./rawStockRecalculateFixtures";

const RECALC = "/api/factory/raw-stock/recalc";
const RATES = "/api/factory/raw-stock/supplier-rate";
const REPLAY = `${RECALC}/historical-replay`;
type Options = Parameters<typeof openRecalc>[0];

const twoStep =
  (done: object, token = "tok") =>
  ({ body }: { body?: unknown }) =>
    (body as { confirm?: boolean }).confirm ? done : { confirmationToken: token };

async function openTab(name: RegExp, options: Options = {}) {
  const page = openRecalc(options);
  await page.user.click(await screen.findByRole("tab", { name }));
  return page;
}

describe("applying container costs", () => {
  it("rewrites the chosen containers with both warnings accepted, and says what was skipped", async () => {
    let answer: object = respond(409, { message: "Period closed" });
    const page = openRecalc({
      api: (api) =>
        api.post(
          `${RECALC}/apply`,
          (request) => (("status" in answer && answer) || twoStep(answer)(request)) as object
        ),
    });
    await page.user.click(await screen.findByTestId("checkbox-row-11"));
    await page.user.click(await screen.findByTestId("row-affected-batch-21"));
    expect(screen.getByText("↳ MSCU-11")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("checkbox-include-completed-batches"));
    await page.user.click(screen.getByTestId("checkbox-include-historical"));
    await page.user.click(screen.getByTestId("checkbox-row-12"));
    await page.user.click(screen.getByRole("button", { name: "Apply Selected (2)" }));
    expect(await screen.findByText("Period closed")).toBeInTheDocument();
    answer = {
      results: [
        { containerId: 11, applied: true, affectedBatches: 1, affectedBales: 5, completedBatchesRewritten: 1 },
        { containerId: 12, applied: false, affectedBatches: 0, affectedBales: 0, skippedReason: "FX unresolved" },
      ],
    };
    await page.user.click(screen.getByRole("button", { name: "Apply Selected (2)" }));
    expect(
      await screen.findByText(
        "Fixed 1 of 2 container(s). Updated 1 mix batch(es) and 5 bale(s). (1 were completed/closed batches.) (1 skipped: FX unresolved)"
      )
    ).toBeInTheDocument();
    expect(page.sent("POST", `${RECALC}/apply`).at(-1)).toMatchObject({
      containerIds: [11, 12],
      includeCompletedBatches: true,
      includeHistoricalContainers: true,
      confirmationToken: "tok",
    });
  });

  it("fixes every partly received container, and says when affected batches cannot be read", async () => {
    let fail = true;
    const page = openRecalc({
      preview: [
        ...PREVIEW,
        recalcRow(15, "PART-15", { wasPartialReceipt: true, containerStatus: "PARTIALLY_RECEIVED" }),
      ],
      api: (api) =>
        api
          .post(`${RECALC}/mix-batches-preview`, () => (fail ? respond(500, { message: "Batches unavailable" }) : []))
          .post(`${RECALC}/apply`, twoStep({ results: [] })),
    });
    await page.user.click(await screen.findByTestId("checkbox-row-15"));
    await screen.findByText("Batches unavailable");
    fail = false;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByText("Batches unavailable")).toBeNull());
    await page.user.click(screen.getByRole("button", { name: "Fix All Partial Offloads (1)" }));
    await waitFor(() => expect(page.sent("POST", `${RECALC}/apply`)).toHaveLength(2));
    expect(page.sent("POST", `${RECALC}/apply`)[0]).toEqual({
      containerIds: [15],
      includeHistoricalContainers: true,
      includeCompletedBatches: true,
    });
  });
});

describe("mix-batch source costs", () => {
  const source = (sourceId: number, extra: object = {}) => ({
    sourceId,
    batchId: 21,
    batchCode: `MB-${sourceId}`,
    batchStatus: "ACTIVE",
    containerId: 11,
    containerNumber: "MSCU-11",
    supplierId: 3,
    supplierName: "Atlas Rags",
    weightKg: 500,
    oldCostPerKgUsd: 0,
    newCostPerKgUsd: 0.9,
    fixable: true,
    reason: "",
    ...extra,
  });
  const SOURCES = [
    source(1),
    source(2, { containerId: null, containerNumber: null, fixable: false }),
    source(3, { fixable: false, containerNumber: null, supplierName: null }),
  ];
  const APPLY = `${RECALC}/zero-cost-sources/apply`;

  it("repairs selected sources with a typed rate, or all that can be repaired", async () => {
    let refuse = true;
    const page = await openTab(/Source Cost Mismatches/, {
      api: (api) =>
        api
          .get(`${RECALC}/source-cost-mismatches`, SOURCES)
          .post(APPLY, (request) =>
            refuse
              ? respond(400, { message: "Rate missing" })
              : twoStep({ results: [{ applied: true, affectedBales: 7 }] })(request)
          ),
    });
    await screen.findByText("MB-1");
    expect(screen.getByRole("checkbox", { name: "Select MB-3" })).toBeDisabled();
    const all = screen.getByRole("checkbox", { name: "Select all" });
    await page.user.click(all);
    await page.user.click(all);
    await page.user.click(all);
    await page.user.click(screen.getByRole("checkbox", { name: "Select MB-2" }));
    fireEvent.change(screen.getByLabelText("Enter $/kg USD MB-2"), { target: { value: "0.75" } });
    await page.user.click(screen.getByRole("button", { name: "Fix Selected (2)" }));
    expect(await screen.findByText("Rate missing")).toBeInTheDocument();
    refuse = false;
    await page.user.click(screen.getByRole("button", { name: "Fix Selected (2)" }));
    expect(await screen.findByText("Repaired 1 source(s). Updated 7 bale(s).")).toBeInTheDocument();
    expect(page.sent("POST", APPLY).at(-1)).toMatchObject({ sourceIds: [1, 2], manualRates: { 2: 0.75 } });
    await page.user.click(screen.getByRole("button", { name: "Fix All (1)" }));
    await waitFor(() => expect(page.sent("POST", APPLY).at(-1)).toMatchObject({ sourceIds: [1], manualRates: {} }));
  });

  it.each([
    [/Source Cost Mismatches/, `${RECALC}/source-cost-mismatches`, /No source cost/],
    [/Full Audit/, `${RECALC}/full-audit`, /Loading audit/],
    [/History & Rates/, `${RECALC}/undo-log`, /No recalculation history/],
    [/Partial Offload Fix/, `${RECALC}/partial-offload-scan`, /Loading scan/],
  ])("says when %s could not be loaded instead of claiming there is nothing", async (tab, path, claim) => {
    await openTab(tab, {
      api: (api) =>
        api
          .get(`${RATES}/recompute-audit`, [])
          .get(`${RECALC}/undo-log`, [])
          .get(path, respond(500, { message: "Figures down" })),
    });
    expect(await screen.findByText("Figures down")).toBeInTheDocument();
    expect(screen.queryByText(claim)).toBeNull();
  });
});

describe("supplier rates", () => {
  const row = (supplierId: number, supplierName: string, canRestore: boolean) => ({
    supplierId,
    supplierName,
    oldRate: 0.8,
    recomputedRate: 0.9,
    currentRate: 0.9,
    overwroteAt: "2026-02-01T10:00:00Z",
    changedBy: canRestore ? "lydia" : null,
    canRestore,
  });

  it("restores chosen or all overwritten rates", async () => {
    let refuse = true;
    const page = await openTab(/History & Rates/, {
      api: (api) =>
        api
          .get(`${RECALC}/undo-log`, [])
          .get(`${RATES}/recompute-audit`, [row(3, "Atlas", true), row(4, "Lyon", true), row(5, "Berlin", false)])
          .post(`${RATES}/restore-from-audit`, () =>
            refuse ? respond(409, { message: "Changed since" }) : { restored: 1 }
          ),
    });
    await page.user.click(await screen.findByRole("checkbox", { name: "Select Atlas" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Select all" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Select all" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Select Atlas" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Select Lyon" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Select Atlas" }));
    await page.user.click(screen.getByRole("button", { name: "Restore Selected (1)" }));
    expect(await screen.findByText("Changed since")).toBeInTheDocument();
    refuse = false;
    await page.user.click(screen.getByRole("button", { name: "Restore All (2)" }));
    expect(await screen.findByText(/Restored 1 supplier rate/)).toBeInTheDocument();
    const sent = JSON.stringify(page.sent("POST", `${RATES}/restore-from-audit`));
    expect(sent.match(/"supplierId":4/g)).toHaveLength(2);
    expect(sent.match(/"supplierId":3/g)).toHaveLength(1);
    await page.user.click(screen.getAllByRole("button", { name: "Refresh" })[1]);
    await page.user.click(screen.getByRole("button", { name: "Source Cost Mismatches" }));
    expect(screen.getByRole("tab", { name: /Source Cost Mismatches/ })).toHaveAttribute("aria-selected", "true");
  });

  it("previews a recompute without offering to apply it", async () => {
    let answer: object = respond(400, { message: "No rates" });
    const page = openRecalc({ api: (api) => api.post(`${RATES}/recompute`, () => answer) });
    const recompute = await screen.findByRole("button", { name: "Recompute Supplier Rates" });
    await page.user.click(recompute);
    expect(await screen.findByText("No rates")).toBeInTheDocument();
    answer = { results: [{ supplierId: 1, supplierName: "Same", oldRate: 1, newRate: 1, skipped: "same" }] };
    await page.user.click(recompute);
    expect(await screen.findByText("No changes needed")).toBeInTheDocument();
    answer = {
      results: [
        { supplierId: 1, supplierName: "Same", oldRate: 1, newRate: 1, skipped: "same" },
        { supplierId: 2, supplierName: "Up", oldRate: 1, newRate: 1.25 },
        { supplierId: 3, supplierName: "Down", oldRate: 1, newRate: 0.5 },
      ],
    };
    await page.user.click(recompute);
    const dialog = within(await screen.findByRole("dialog", { name: /Recompute Supplier Rates/ }));
    expect(dialog.getByText("+0.250000")).toBeInTheDocument();
    expect(dialog.getByText("-0.500000")).toBeInTheDocument();
    await page.user.click(dialog.getAllByRole("button", { name: "Close" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("historical replay", () => {
  const supplier = (supplierId: number, supplierName: string, reasons: string[], rate: number) => ({
    supplierId,
    supplierName,
    endingExpectedRate: rate,
    currentStoredRate: 1,
    replayRemainingKg: 90,
    authoritativeRemainingKg: 100,
    safeToRepair: reasons.length === 0,
    reasons,
    affectedSourceCount: 1,
    affectedBatchCount: 1,
    affectedBaleCount: 1,
  });
  const preview = (supplierRows: object[], summary: object = {}) => ({
    summary: {
      containersScanned: 4,
      totalReceivedContainers: 5,
      suppliersScanned: 3,
      safeSuppliers: supplierRows.filter((s) => (s as { safeToRepair: boolean }).safeToRepair).length,
      manualReviewSuppliers: 1,
      sourceMismatches: 0,
      batchesToUpdate: 2,
      balesToUpdate: 6,
      unresolvedFx: 0,
      missingDates: 0,
      quantityTimelineMismatches: 0,
      scanCoverageError: false,
      ...summary,
    },
    supplierRows,
  });
  const ROWS = [
    supplier(3, "Atlas", [], 1.2),
    supplier(4, "Lyon", [], 0.9),
    supplier(5, "Gap Co", ["TIMELINE_QUANTITY_MISMATCH"], 1),
    supplier(6, "Dateless", ["MISSING_EVENT_DATE"], 1),
  ];
  const scope = {
    suppliers: 2,
    containers: 3,
    supplierSources: 4,
    batches: 5,
    availableBales: 6,
    finalizedBales: 0,
    blockedBatches: 1,
  };

  it("offers only suppliers the server will replay, and applies after the phrase is typed", async () => {
    let refuse = true;
    const page = await openTab(/Historical Replay/, {
      api: (api) =>
        api
          .get(
            REPLAY,
            preview(ROWS, {
              scanCoverageError: true,
              missingDates: 2,
              quantityTimelineMismatches: 1,
              unresolvedFx: 1,
              sourceMismatches: 3,
            })
          )
          .post(`${REPLAY}/apply`, ({ body }) => {
            if (refuse) return respond(409, { message: "Busy" });
            return (body as { dryRun: boolean }).dryRun
              ? { confirmationToken: "signed", safeSupplierIds: [3, 4], scope }
              : { suppliersApplied: 2, sourcesUpdated: 4, batchesUpdated: 5, balesUpdated: 6 };
          }),
    });
    expect(await screen.findByRole("checkbox", { name: "Select Gap Co" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Select Dateless" })).toBeDisabled();
    expect(screen.getByText("gap: 10.000 kg")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Select All" }));
    expect(screen.getByText("2/2 selected")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("Select at least one supplier above to enable Prepare.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("checkbox", { name: "Select Atlas" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Select Atlas" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Select Lyon" }));
    const prepare = screen.getByRole("button", { name: "Prepare Historical Replay (1 supplier(s))" });
    await page.user.click(prepare);
    expect(await screen.findByText("Busy")).toBeInTheDocument();
    refuse = false;
    await page.user.click(prepare);
    let dialog = within(await screen.findByRole("dialog"));
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await page.user.click(prepare);
    dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/1 batch\(es\) blocked from correction/)).toBeInTheDocument();
    const apply = dialog.getByRole("button", { name: "Apply Historical Replay" });
    expect(apply).toBeDisabled();
    await page.user.type(dialog.getByRole("textbox"), "APPLY HISTORICAL REPLAY");
    await page.user.click(apply);
    expect(await screen.findByText("Updated 2 supplier(s), 4 source(s), 5 batch(es), 6 bale(s).")).toBeInTheDocument();
    expect(page.sent("POST", `${REPLAY}/apply`).at(-1)).toEqual({
      dryRun: false,
      confirmationToken: "signed",
    });
  });

  it("explains a blocked replay instead of leaving a dead button", async () => {
    const page = await openTab(/Historical Replay/, {
      api: (api) =>
        api.get(REPLAY, preview([ROWS[0]])).post(`${REPLAY}/apply`, {
          confirmationToken: null,
          projectionError: "Later sales use these bales.",
          safeSupplierIds: [3],
        }),
    });
    await page.user.click(await screen.findByRole("checkbox", { name: "Select Atlas" }));
    await page.user.click(screen.getByRole("button", { name: /Prepare Historical Replay/ }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("alert")).toHaveTextContent("Later sales use these bales.");
    await page.user.type(dialog.getByRole("textbox"), "APPLY HISTORICAL REPLAY");
    expect(dialog.getByRole("button", { name: "Apply Historical Replay" })).toBeDisabled();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says when nothing can or needs to be replayed, and retries a failed preview", async () => {
    let answer: object = respond(500, { message: "Timed out" });
    const page = await openTab(/Historical Replay/, { api: (api) => api.get(REPLAY, () => answer) });
    // The replay summary above the tabs reads the same preview, so it reports the failure too.
    expect(await screen.findAllByText("Timed out")).toHaveLength(2);
    answer = preview([ROWS[2]]);
    const retries = screen.getAllByRole("button", { name: "Try again" });
    await page.user.click(retries[retries.length - 1]);
    expect(await screen.findByText(/No suppliers are safe to repair automatically/)).toBeInTheDocument();
    answer = preview([]);
    await page.user.click(screen.getAllByRole("button", { name: "Refresh" })[1]);
    expect(await screen.findByText(/Nothing to fix — all supplier timelines/)).toBeInTheDocument();
  });
});

describe("partial offloads", () => {
  const APPLY = `${RECALC}/partial-offload-scan/apply`;
  it("corrects every partly offloaded container, or says there was nothing left", async () => {
    let answer: object = respond(500, { message: "Locked" });
    const page = await openTab(/Partial Offload Fix/, {
      api: (api) =>
        api
          .get(`${RECALC}/partial-offload-scan`, {
            affected: [recalcRow(11, "MSCU-11"), recalcRow(12, "MSCU-12", { diffPct: -3 })],
            skippedFx: [recalcRow(13, "TGHU-13")],
            totalScanned: 9,
          })
          .post(APPLY, () => answer),
    });
    const fix = await screen.findByRole("button", { name: "Fix All (2)" });
    expect(screen.getByText("-3.0%")).toBeInTheDocument();
    await page.user.click(fix);
    expect(await screen.findByText("Locked")).toBeInTheDocument();
    answer = { applied: 0 };
    await page.user.click(fix);
    expect(await screen.findByText("Nothing to fix")).toBeInTheDocument();
    answer = { applied: 2, skipped: 1, confirmationToken: "t" };
    await page.user.click(fix);
    expect(await screen.findByText("Fixed 2 container(s). 1 skipped.")).toBeInTheDocument();
    expect(page.sent("POST", APPLY).at(-1)).toEqual({ confirm: true, confirmationToken: "t" });
    await page.user.click(screen.getByRole("button", { name: /Re-scan/ }));
  });

  it("says when every scanned container is already right", async () => {
    await openTab(/Partial Offload Fix/, {
      api: (api) =>
        api.get(`${RECALC}/partial-offload-scan`, {
          affected: [],
          skippedFx: [recalcRow(13, "TGHU-13")],
          totalScanned: 9,
        }),
    });
    expect(await screen.findByText(/No partial-offload cost errors found across 9/)).toBeInTheDocument();
    expect(screen.getByText(/1 container\(s\) skipped/)).toBeInTheDocument();
  });
});
