import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import type { FullAuditResult, UndoLogRow } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import { respond } from "../../fakeApi";
import { cellsOf, openRecalc } from "./rawStockRecalculateFixtures";

const AUDIT: FullAuditResult = {
  summary: {
    totalContainersScanned: 9,
    containersCorrect: 6,
    containerCostMismatches: 2,
    activeRawStockMismatches: 1,
    fullyUsedContainersWithMismatches: 0,
    missingRawStockContainers: 0,
    zeroCostSources: 3,
    nonZeroSourceCostMismatches: 4,
    unresolvedFxContainers: 1,
    safeRepairsAvailable: 2,
  },
  rows: [
    {
      containerId: 11,
      containerNumber: "MSCU-11",
      containerStatus: "OPEN",
      codes: ["COST_MISMATCH"],
      safeToRepair: true,
      fxUnresolved: false,
      fullyUsed: false,
    },
    {
      containerId: 13,
      containerNumber: "TGHU-13",
      containerStatus: "OPEN",
      codes: ["MANUAL_REVIEW_REQUIRED"],
      safeToRepair: false,
      fxUnresolved: true,
      fullyUsed: false,
    },
    {
      containerId: 14,
      containerNumber: "TGHU-14",
      containerStatus: "OPEN",
      codes: ["CORRECT"],
      safeToRepair: false,
      fxUnresolved: false,
      fullyUsed: false,
    },
  ],
};

const UNDO_LOG: UndoLogRow[] = [
  {
    id: 41,
    companyId: 1,
    userId: 2,
    username: "lydia",
    description: "Recalc 2 containers",
    containerCount: 2,
    containerNumbers: ["MSCU-11", "MSCU-12"],
    appliedAt: "2026-12-01T10:00:00Z",
    undoneAt: null,
    undoneByUserId: null,
    undoneByUsername: null,
  },
  {
    id: 40,
    companyId: 1,
    userId: null,
    username: null,
    description: "Recalc 7 containers",
    containerCount: 7,
    containerNumbers: ["A1", "A2", "A3", "A4", "A5", "A6", "A7"],
    appliedAt: "2026-11-20T10:00:00Z",
    undoneAt: "2026-11-21T10:00:00Z",
    undoneByUserId: 2,
    undoneByUsername: "lydia",
  },
];

async function openTab(name: RegExp, api: Parameters<typeof openRecalc>[0] = {}) {
  const page = openRecalc(api);
  await screen.findByTestId("checkbox-row-11");
  await page.user.click(screen.getByRole("tab", { name }));
  return page;
}

describe("Raw stock recalculation audit and history", () => {
  it("summarises the full audit and lists only the containers that need attention", async () => {
    await openTab(/Full Audit/, { api: (api) => api.get("/api/factory/raw-stock/recalc/full-audit", AUDIT) });
    expect(
      await screen.findByText("2 container(s) can be automatically repaired.", { exact: false })
    ).toBeInTheDocument();
    const card = (label: string) => screen.getByText(label).previousSibling?.textContent;
    expect(["Scanned", "Correct", "Safe repairs", "Unresolved FX", "Zero-cost sources"].map(card)).toEqual([
      "9",
      "6",
      "2",
      "1",
      "3",
    ]);
    const rows = [...document.querySelectorAll("tbody tr")].map((row) => cellsOf(row)[0]);
    expect(rows).toEqual(["MSCU-11", "TGHU-13"]);
    expect(within(screen.getByRole("tab", { name: /Full Audit/ })).getByText("2")).toBeInTheDocument();
  });

  it("repairs every safe container after a dry run", async () => {
    const page = await openTab(/Full Audit/, {
      api: (api) =>
        api
          .get("/api/factory/raw-stock/recalc/full-audit", AUDIT)
          .post("/api/factory/raw-stock/recalc/apply-all-safe", ({ body }) =>
            (body as { confirm?: boolean }).confirm
              ? { results: [{ containerId: 11, applied: true, affectedBatches: 1, affectedBales: 4 }] }
              : { results: [], confirmationToken: "safe-1" }
          ),
    });
    await page.user.click(await screen.findByRole("button", { name: "Apply All Safe" }));
    expect(await screen.findByText("Fixed 1 container(s). Updated 1 mix batch(es) and 4 bale(s).")).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/raw-stock/recalc/apply-all-safe")).toEqual([
      { includeHistoricalContainers: false, includeCompletedBatches: false },
      {
        includeHistoricalContainers: false,
        includeCompletedBatches: false,
        confirm: true,
        confirmationToken: "safe-1",
      },
    ]);
  });

  it("applies the FX table rate to a container held for manual review", async () => {
    const page = await openTab(/Full Audit/, {
      api: (api) =>
        api.get("/api/factory/raw-stock/recalc/full-audit", AUDIT).post("/api/factory/raw-stock/recalc/auto-apply-fx", {
          applied: 1,
          results: [{ containerNumber: "TGHU-13", rate: 1.08, applied: true }],
        }),
    });
    await page.user.click(await screen.findByRole("button", { name: "Apply rate from FX table" }));
    expect(await screen.findByText("FX applied to 1 container(s)")).toBeInTheDocument();
    expect(screen.getByText("TGHU-13: applied 1.08")).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/raw-stock/recalc/auto-apply-fx")).toEqual([{ containerIds: [13] }]);
  });

  it("lists recalculation history and undoes an applied run", async () => {
    const page = await openTab(/History & Rates/, {
      api: (api) =>
        api
          .get("/api/factory/raw-stock/recalc/undo-log", UNDO_LOG)
          .get("/api/factory/raw-stock/supplier-rate/recompute-audit", [])
          .post("/api/factory/raw-stock/recalc/undo", {
            containersRestored: 2,
            mixBatchesRestored: 3,
            balesRestored: 9,
          }),
    });
    const applied = (await screen.findByText("Recalc 2 containers")).closest("tr") as HTMLTableRowElement;
    expect(cellsOf(applied)[1]).toBe("lydia");
    expect(applied).toHaveTextContent("MSCU-11, MSCU-12");
    const undone = screen.getByText("Recalc 7 containers").closest("tr") as HTMLTableRowElement;
    expect(cellsOf(undone)[1]).toBe("User #?");
    expect(undone).toHaveTextContent("A1, A2, A3, A4, A5, A6 +1 more");
    expect(within(undone).queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(screen.getByText(/No "Recompute Supplier Rates" events found/)).toBeInTheDocument();

    await page.user.click(within(applied).getByRole("button", { name: "Undo" }));
    expect(
      await screen.findByText("Restored 2 container(s), 3 mix batch(es), 9 bale(s) to their previous values.")
    ).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/raw-stock/recalc/undo")).toEqual([{ undoLogId: 41 }]);
  });

  it("reports a refused undo", async () => {
    const page = await openTab(/History & Rates/, {
      api: (api) =>
        api
          .get("/api/factory/raw-stock/recalc/undo-log", UNDO_LOG)
          .get("/api/factory/raw-stock/supplier-rate/recompute-audit", [])
          .post("/api/factory/raw-stock/recalc/undo", respond(409, { message: "Containers changed since" })),
    });
    await page.user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Containers changed since")).toBeInTheDocument();
  });
});
