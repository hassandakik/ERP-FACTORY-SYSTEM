/** Preparing a company for offline use: everything or nothing, for exactly the user and company that asked. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activateCompanyCacheScope } from "@/lib/companyCacheScope";
import {
  getScopedOfflineReadiness,
  runScopedOfflinePrep,
  selectOfflinePrepPacks,
} from "@/lib/offline/scopedOfflinePrep";
import { installOfflineBackgroundTransport } from "@/lib/offline/offlineBackgroundTransport";
import { getVerifiedOfflineReadScope, revokeOfflineReadScope } from "@/lib/offline/saveVerifiedOfflineReadBatch";
import { loadOfflinePreparationSelections } from "@/lib/offline/offlinePreparationSelections";
import { startSyntheticPreviewAutoPreparation } from "@/lib/offline/syntheticPreviewAutoPreparation";
import * as assets from "@/lib/offline/prepareSavedWorkspaceAssets";
import * as daybook from "@/lib/offline/prepareSelectedDaybookPages";
import * as inventory from "@/lib/offline/prepareSelectedInventoryPages";
import * as sales from "@/lib/offline/prepareSelectedSalesDetailPages";
import * as captures from "@/lib/offline/prepareSelectedSingleCaptures";
import * as stock from "@/lib/offline/prepareSelectedStockItemPages";
import { installMemoryOfflineDb } from "./offline/memoryOfflineDb";
import { verifiedBrowserActor } from "./offline/verifiedBrowserActor";

const actor = { companyId: 7, userId: "u-1" };
const PASSPHRASE = "verified-browser-actor-passphrase";
const answers = new Map<string, unknown>();
const refused = new Map<string, number>();
const marker = {
  syntheticOnly: true,
  businessDate: "2026-12-05",
  locationId: 4,
  stockItemId: 9,
  accountId: 55,
  supplierId: 3,
  companyCodes: ["AA", "BB"],
};

const transport = vi.fn<typeof fetch>(async (input) => {
  const url = String(input);
  const body = answers.has(url) ? answers.get(url) : [{ id: 1 }];
  return new Response(JSON.stringify(body), {
    status: refused.get(url) ?? 200,
    headers: { "Content-Type": "application/json", "X-ERP-Offline-Core-Scope": "7:u-1" },
  });
});
const prepare = (type: Parameters<typeof runScopedOfflinePrep>[2] = "properties", signal?: AbortSignal) =>
  runScopedOfflinePrep(7, () => undefined, type, PASSPHRASE, signal);

beforeEach(async () => {
  localStorage.clear();
  answers.clear();
  refused.clear();
  answers.set("/api/auth/me", { id: "u-1", currentRole: "Admin", active: true });
  answers.set("/api/auth/session-company", { companyId: 7 });
  answers.set("/api/user/companies", [{ companyId: 7, role: "Admin", companyActive: true }]);
  answers.set("/api/phone-preview/version", marker);
  await verifiedBrowserActor(actor, "Admin");
  installOfflineBackgroundTransport(transport);
  vi.stubGlobal("fetch", transport);
});
afterEach(() => {
  revokeOfflineReadScope();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("preparing a company", () => {
  it("chooses the data by company type", () => {
    expect(selectOfflinePrepPacks("erp")).toEqual(["shared", "erp"]);
    expect(selectOfflinePrepPacks("factory_v2")).toEqual(["shared", "erp", "factory"]);
    expect(selectOfflinePrepPacks("retail")).toEqual(["shared", "pos"]);
  });

  it("saves the complete set and reports it ready", async () => {
    const done = await prepare();
    expect(done).toMatchObject({ phase: "done", percent: 100, failedDatasets: 0, errors: [] });
    expect(await getScopedOfflineReadiness(actor)).toMatchObject({ ready: true, totalDatasets: done.totalDatasets });
    expect(await getScopedOfflineReadiness({ companyId: 8, userId: "u-1" })).toMatchObject({ ready: false });
  });

  it("leaves out what the user may not see, but not shared data", async () => {
    refused.set("/api/suppliers", 403);
    const partial = await prepare("erp");
    expect(partial.results.filter((entry) => entry.skipped)).toEqual([
      expect.objectContaining({ error: "Not authorized for this account" }),
    ]);
    expect(partial.phase).toBe("done");
    refused.set("/api/exchange-rates", 500);
    const failed = await prepare("erp");
    expect(failed).toMatchObject({ phase: "error", currentLabel: "OFFLINE_PREP_INCOMPLETE", failedDatasets: 1 });
    expect(failed.errors).toEqual(["exchangeRates: OFFLINE_PREP_HTTP_500"]);
  });

  it("wipes an earlier copy when access to part of it was withdrawn", async () => {
    await prepare();
    refused.set("/api/exchange-rates", 403);
    expect((await prepare()).errors).toEqual(["OFFLINE_PREP_ACCESS_CHANGED"]);
    expect(await getScopedOfflineReadiness(actor)).toMatchObject({ ready: false });
  });

  it("stops when cancelled, already running, unsupported or moved to another company", async () => {
    const stopped = new AbortController();
    stopped.abort();
    expect(await prepare("properties", stopped.signal)).toMatchObject({ phase: "cancelled" });
    const running = prepare();
    await expect(prepare()).rejects.toThrow("OFFLINE_PREP_ALREADY_RUNNING");
    activateCompanyCacheScope(9);
    expect((await running).phase).toBe("error");
  });
});

describe("the isolated preview phone prepares itself", () => {
  const spies = () => {
    const done = { state: "complete" as const, pages: 1, revision: "r" };
    vi.spyOn(daybook, "prepareSelectedDaybookPages").mockResolvedValue(done);
    vi.spyOn(inventory, "prepareSelectedInventoryPages").mockResolvedValue(done);
    vi.spyOn(sales, "prepareSelectedSalesDetailPages").mockResolvedValue(done);
    vi.spyOn(stock, "prepareSelectedStockItemPages").mockResolvedValue(done);
    vi.spyOn(captures, "prepareSelectedSingleCaptures").mockResolvedValue({ state: "complete", ready: [] });
    return vi.spyOn(assets, "prepareSavedWorkspaceAssets").mockResolvedValue(undefined);
  };

  it("chooses the marked data, prepares once and only reopens afterwards", async () => {
    // This phone has no copy sealed with another passphrase yet.
    installMemoryOfflineDb();
    const saved = spies();
    const ready = vi.fn();
    window.addEventListener("erp:synthetic-preview-ready", ready);
    const first = startSyntheticPreviewAutoPreparation(actor, "properties");
    expect(startSyntheticPreviewAutoPreparation(actor, "properties")).toBe(first);
    expect(await first).toBe(true);
    expect(loadOfflinePreparationSelections(actor)).toMatchObject({
      daybook: { enabled: true, startDate: "2026-12-05" },
      singleCapture: { ledgerPeriod: { accountId: 55, year: 2026, month: 12 } },
    });
    expect(getVerifiedOfflineReadScope()).toMatchObject(actor);
    expect(await startSyntheticPreviewAutoPreparation(actor, "properties")).toBe(true);
    expect(saved).toHaveBeenCalledTimes(1);
    expect(ready).toHaveBeenCalledTimes(2);
    window.removeEventListener("erp:synthetic-preview-ready", ready);
  });

  it("never starts on a real server", async () => {
    const saved = spies();
    for (const answer of [{}, { ...marker, syntheticOnly: false }, { ...marker, companyCodes: ["aa", "BB"] }, null]) {
      answers.set("/api/phone-preview/version", answer);
      expect(await startSyntheticPreviewAutoPreparation(actor, "properties")).toBe(false);
    }
    refused.set("/api/phone-preview/version", 404);
    expect(await startSyntheticPreviewAutoPreparation(actor, "properties")).toBe(false);
    expect(saved).not.toHaveBeenCalled();
  });
});
