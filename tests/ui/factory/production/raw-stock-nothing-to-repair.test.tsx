/**
 * Raw stock recalculation with nothing to do: a dry run that finds no safe
 * container stops there, a rate of zero is not taken as a repair price, and no
 * repair action asks for a password or writes anything while nothing is chosen.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { SourceMismatchRow } from "@/pages/factory/production-raw-stock/rawstockrecalculate/types";
import { useRawStockRecalculate } from "@/pages/factory/production-raw-stock/useRawStockRecalculate";
import { renderPage } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { openRecalc } from "./rawStockRecalculateFixtures";

const RECALC = "/api/factory/raw-stock/recalc";
const SAFE = `${RECALC}/apply-all-safe`;
const SOURCES = `${RECALC}/zero-cost-sources/apply`;

const summary = {
  totalContainersScanned: 9,
  containersCorrect: 8,
  containerCostMismatches: 1,
  activeRawStockMismatches: 0,
  fullyUsedContainersWithMismatches: 0,
  missingRawStockContainers: 0,
  zeroCostSources: 0,
  nonZeroSourceCostMismatches: 0,
  unresolvedFxContainers: 0,
  safeRepairsAvailable: 1,
};

function Repairs() {
  const state = useRawStockRecalculate();
  const actions = {
    "All safe": state.handleApplyAllSafe,
    Partial: state.handleFixPartialOffloads,
    "Restore all": state.handleRestoreAll,
    "Restore selected": state.handleRestoreSelected,
    "All sources": state.handleFixAllSources,
    "Selected sources": state.handleFixSourceMismatches,
  };
  return Object.entries(actions).map(([name, run]) => (
    <button key={name} onClick={run}>
      {name}
    </button>
  ));
}

describe("Raw stock repairs with nothing to do", () => {
  it("stops after a dry run that finds nothing safe to repair", async () => {
    const page = openRecalc({
      api: (api) =>
        api
          .get(`${RECALC}/full-audit`, { summary, rows: [] })
          .post(SAFE, { dryRun: true, safeCount: 0, confirmationToken: null }),
    });
    await page.user.click(await screen.findByRole("tab", { name: /Full Audit/ }));
    await page.user.click(await screen.findByRole("button", { name: "Apply All Safe" }));
    expect(await screen.findByText("Nothing to repair")).toBeInTheDocument();
    expect(page.sent("POST", SAFE)).toEqual([{ includeHistoricalContainers: false, includeCompletedBatches: false }]);
  });

  it("does not send a typed rate of zero", async () => {
    const source: SourceMismatchRow = {
      sourceId: 2,
      batchId: 21,
      batchCode: "MB-2",
      batchStatus: "ACTIVE",
      containerId: null,
      containerNumber: null,
      supplierId: 3,
      supplierName: "Atlas Rags",
      weightKg: 500,
      oldCostPerKgUsd: 0,
      newCostPerKgUsd: 0,
      fixable: false,
      reason: "",
    };
    const page = openRecalc({
      api: (api) =>
        api
          .get(`${RECALC}/source-cost-mismatches`, [source])
          .post(SOURCES, ({ body }) =>
            (body as { confirm?: boolean }).confirm
              ? { results: [{ applied: false, affectedBales: 0 }] }
              : { confirmationToken: "tok" }
          ),
    });
    await page.user.click(await screen.findByRole("tab", { name: /Source Cost Mismatches/ }));
    await page.user.click(await screen.findByRole("checkbox", { name: "Select MB-2" }));
    fireEvent.change(screen.getByLabelText("Enter $/kg USD MB-2"), { target: { value: "0" } });
    await page.user.click(screen.getByRole("button", { name: "Fix Selected (1)" }));
    expect(await screen.findByText("Repaired 0 source(s). Updated 0 bale(s).")).toBeInTheDocument();
    expect(page.sent("POST", SOURCES)[0]).toEqual({ sourceIds: [2], manualRates: {} });
  });

  it("writes nothing while nothing is chosen or found", async () => {
    const page = renderPage(<Repairs />, {
      appMode: "factory",
      axe: FACTORY_AXE,
      api: (api) =>
        api.get(`${RECALC}/preview`, []).post(SAFE, { dryRun: true, safeCount: 0, confirmationToken: null }),
    });
    for (const name of ["Partial", "Restore all", "Restore selected", "All sources", "Selected sources"]) {
      await page.user.click(screen.getByRole("button", { name }));
    }
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Repairing everything safe does not need a loaded audit: the server decides, and finds nothing.
    await page.user.click(screen.getByRole("button", { name: "All safe" }));
    await waitFor(() => expect(page.writes()).toHaveLength(1));
    expect(page.writes()[0]).toMatchObject({ method: "POST", path: SAFE });
    expect(await screen.findByText("Nothing to repair")).toBeInTheDocument();
  });
});
