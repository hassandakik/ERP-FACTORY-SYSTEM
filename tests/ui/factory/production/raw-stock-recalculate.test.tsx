import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../fakeApi";
import { PREVIEW, cellsOf, openRecalc, recalcRow } from "./rawStockRecalculateFixtures";

describe("Raw stock cost recalculation", () => {
  it("lists only open containers whose cost changed and says what it left out", async () => {
    const page = openRecalc();
    const box = await screen.findByTestId("checkbox-row-11");
    expect(cellsOf(box.closest("tr") as Element)).toEqual([
      "",
      "MSCU-11",
      "OPEN",
      "Atlas Rags",
      "12,000",
      "7,500",
      "$0.850000",
      "$0.912500",
      "+7.35%",
    ]);
    expect(screen.queryByTestId("checkbox-row-12")).not.toBeInTheDocument();
    expect(screen.getByText(/1 CLOSED\/COMPLETED container\(s\) with mismatches are hidden/)).toBeInTheDocument();
    expect(
      screen.getByText("1 container(s) have an unresolved/unconfirmed exchange rate and were skipped.")
    ).toBeInTheDocument();
    expect(screen.getByText("TGHU-13 (EUR)")).toBeInTheDocument();
    expect(
      screen.getByText("1 container(s) have a mismatch — 1 other container(s) are already correct and hidden.")
    ).toBeInTheDocument();

    await page.user.click(screen.getByTestId("checkbox-include-historical"));
    expect(await screen.findByTestId("checkbox-row-12")).toBeInTheDocument();
    expect(cellsOf(screen.getByTestId("checkbox-row-12").closest("tr") as Element)[5]).toBe("fully used");
  });

  it("previews the mix batches a selected container would change", async () => {
    const page = openRecalc();
    await page.user.click(await screen.findByTestId("checkbox-row-11"));
    const batch = await screen.findByTestId("row-affected-batch-21");
    expect(page.sent("POST", "/api/factory/raw-stock/recalc/mix-batches-preview")).toEqual([
      { containerIds: [11], includeCompletedBatches: false },
    ]);
    expect(cellsOf(batch).slice(1)).toEqual([
      "MB-2026-021 — Morning blend",
      "—",
      "ACTIVE",
      "2,000",
      "1,500",
      "$0.850000",
      "$0.896875",
      "+$0.046875",
      "+$93.75",
      "+5.51%",
      "5",
    ]);
    await page.user.click(batch);
    expect(screen.getByText("↳ MSCU-11")).toBeInTheDocument();
    expect(screen.getByText("1,500 kg")).toBeInTheDocument();
  });

  it("applies the selected containers after a dry run, passing the confirmation token", async () => {
    const page = openRecalc({
      api: (api) =>
        api.post("/api/factory/raw-stock/recalc/apply", ({ body }) =>
          (body as { confirm?: boolean }).confirm
            ? {
                results: [
                  {
                    containerId: 11,
                    applied: true,
                    affectedBatches: 2,
                    affectedBales: 5,
                    completedBatchesRewritten: 0,
                  },
                ],
              }
            : { results: [], confirmationToken: "tok-1" }
        ),
    });
    await screen.findByTestId("checkbox-row-11");
    const apply = screen.getByRole("button", { name: "Apply Selected (0)" });
    expect(apply).toBeDisabled();
    await page.user.click(screen.getByTestId("checkbox-select-all"));
    await page.user.click(screen.getByRole("button", { name: "Apply Selected (1)" }));
    expect(
      await screen.findByText("Fixed 1 of 1 container(s). Updated 2 mix batch(es) and 5 bale(s).")
    ).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/raw-stock/recalc/apply")).toEqual([
      { containerIds: [11], includeCompletedBatches: false, includeHistoricalContainers: false },
      {
        containerIds: [11],
        includeCompletedBatches: false,
        includeHistoricalContainers: false,
        confirm: true,
        confirmationToken: "tok-1",
      },
    ]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Apply Selected (0)" })).toBeDisabled());
  });

  it("reports a refused dry run and applies nothing", async () => {
    const page = openRecalc({
      api: (api) => api.post("/api/factory/raw-stock/recalc/apply", respond(409, { message: "Preview is stale" })),
    });
    await page.user.click(await screen.findByTestId("checkbox-row-11"));
    await page.user.click(screen.getByTestId("checkbox-include-completed-batches"));
    expect(screen.getByText(/This will rewrite the cost of completed\/closed mix batches/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Apply Selected (1)" }));
    expect(await screen.findByText("Preview is stale")).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/raw-stock/recalc/apply")).toEqual([
      { containerIds: [11], includeCompletedBatches: true, includeHistoricalContainers: false },
    ]);
  });

  it("says when nothing needs fixing", async () => {
    openRecalc({ preview: [recalcRow(14, "TGHU-14", { changed: false })] });
    expect(
      await screen.findByText(/Nothing to fix — every container's cost\/kg already matches its stored charges\./)
    ).toHaveTextContent("(1 container(s) checked, all correct.)");
  });

  it("shows the preview error and retries", async () => {
    const page = openRecalc({ preview: respond(500, { message: "Preview crashed" }) });
    expect(await screen.findByText("Failed to load recalculation preview.")).toBeInTheDocument();
    expect(screen.getByText("Preview crashed")).toBeInTheDocument();
    page.api.get("/api/factory/raw-stock/recalc/preview", PREVIEW);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("checkbox-row-11")).toBeInTheDocument();
  });

  it("lists source cost mismatches on their own tab", async () => {
    const page = openRecalc({
      api: (api) =>
        api.get("/api/factory/raw-stock/recalc/source-cost-mismatches", [
          {
            sourceId: 31,
            batchId: 21,
            batchCode: "MB-2026-021",
            batchStatus: "ACTIVE",
            containerId: 11,
            containerNumber: "MSCU-11",
            supplierId: 3,
            supplierName: "Atlas Rags",
            weightKg: 1500,
            oldCostPerKgUsd: 0,
            newCostPerKgUsd: 0.9125,
            fixable: true,
            reason: "zero cost",
          },
        ]),
    });
    await screen.findByTestId("checkbox-row-11");
    await page.user.click(screen.getByRole("tab", { name: /Source Cost Mismatches/ }));
    const row = (await screen.findByText("Container MSCU-11")).closest("tr") as Element;
    expect(cellsOf(row).slice(1)).toEqual([
      "MB-2026-021",
      "Container MSCU-11",
      "1,500",
      "$0.000000",
      "0.912500",
      "Ready",
    ]);
    expect(within(screen.getByRole("tab", { name: /Source Cost Mismatches/ })).getByText("1")).toBeInTheDocument();
    expect(screen.getByText("1 fixable automatically · 0 need a manual rate.")).toBeInTheDocument();
  });
});
