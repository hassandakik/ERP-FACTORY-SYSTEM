/**
 * Saving a Factory Stock Entry cart as an encrypted offline review draft and
 * restoring it, through the real offline modules in a build with Offline mode
 * on. The flag is stubbed before any module loads. The user is verified for
 * offline work the way ./offline/verifiedBrowserActor does it, here for a
 * factory company assignment, and storage is the in-memory IndexedDB of
 * ./offline/memoryOfflineDb plus the review-draft table. Each save and restore
 * is confirmed in the real confirm dialog and reported in the real toaster.
 *
 * Restoring puts back the reviewed cart against the current catalogue, and it
 * refuses (changing nothing) when a saved product was renamed or removed or
 * the saved location is no longer loaded.
 */
import type { ReactNode } from "react";
import { act, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1");
});

import { db } from "@/lib/db";
import type { BrowserReviewDraft } from "@/lib/dbHelpers";
import {
  _testOnly_resetCompanyCacheScope,
  activateCompanyCacheScope,
  rememberVerifiedServerCompanyRevision,
} from "@/lib/companyCacheScope";
import { queryClient } from "@/lib/queryClient";
import { saveVerifiedOfflineReadBatch, verifyOfflineReadScope } from "@/lib/offline/saveVerifiedOfflineReadBatch";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { ConfirmHost } from "@/components/ConfirmHost";
import { Toaster } from "@/components/ui/toaster";
import { defined } from "@shared/defined";
import { useStockEntryTabFormState, type CartItem } from "@/pages/factory/bale-stock-entry/useStockEntryTabFormState";
import { installMemoryOfflineDb } from "./offline/memoryOfflineDb";
import { installFakeApi, type FakeApi, type FakeHandler } from "./fakeApi";

const COMPANY_ID = 4;
const USER_ID = "u-41";
const company: Company = { id: COMPANY_ID, name: "Factory", code: "F4", active: true, companyType: "factory" };
const shirts = { id: 1, name: "PRODUCT 1", articleCode: "A1", code: "P1", active: true };
const store = { id: 9, name: "Main Store", active: true, isFactoryStore: true };

const restoreTables: Array<() => void> = [];
afterEach(() => {
  for (let restore = restoreTables.pop(); restore; restore = restoreTables.pop()) restore();
  queryClient.clear();
});

/** The review-draft table, which ./offline/memoryOfflineDb does not provide. */
function installMemoryReviewDrafts() {
  const rows = new Map<string, BrowserReviewDraft>();
  const table = {
    get: async (id: string) => rows.get(id),
    put: async (row: BrowserReviewDraft) => {
      rows.set(row.id, row);
      return row.id;
    },
    delete: async (id: string) => {
      rows.delete(id);
    },
    where: () => ({
      equals: ([companyId, userId]: [number, string]) => ({
        count: async () =>
          [...rows.values()].filter((row) => row.companyId === companyId && row.userId === userId).length,
      }),
    }),
  };
  const previous = Object.getOwnPropertyDescriptor(db, "browserReviewDrafts");
  Object.defineProperty(db, "browserReviewDrafts", { configurable: true, writable: true, value: table });
  restoreTables.push(() => {
    if (previous) Object.defineProperty(db, "browserReviewDrafts", previous);
    else Reflect.deleteProperty(db, "browserReviewDrafts");
  });
  return rows;
}

/** Verifies an Admin of a factory company for offline work in this tab. */
async function prepareFactoryAdmin() {
  installMemoryOfflineDb();
  _testOnly_resetCompanyCacheScope();
  activateCompanyCacheScope(COMPANY_ID);
  // The server confirmed this company session, which company-owned local writes require.
  rememberVerifiedServerCompanyRevision(COMPANY_ID, "rev-1");
  const me = { id: USER_ID, currentRole: "Admin", active: true };
  const identity: Record<string, FakeHandler> = {
    "/api/auth/me": me,
    "/api/auth/session-company": { companyId: COMPANY_ID },
    "/api/user/companies": [{ companyId: COMPANY_ID, role: "Admin", companyActive: true, companyType: "factory" }],
  };
  const api = installFakeApi();
  for (const [path, body] of Object.entries(identity)) api.get(path, body);
  expect(await verifyOfflineReadScope(COMPANY_ID)).toMatchObject({ userId: USER_ID });
  await saveVerifiedOfflineReadBatch(
    {
      companyId: COMPANY_ID,
      userId: USER_ID,
      snapshots: [{ url: "/api/inventory", body: JSON.stringify({ data: [] }) }],
      total: 1,
    },
    "stock-entry-draft-passphrase"
  );
  queryClient.setQueryData(["/api/auth/me"], me);
  api.get("/api/factory/bale-products", [shirts]);
  api.get("/api/locations", [store]);
  return api;
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ApplicationLanguageProvider>
        <CompanyContext.Provider
          value={{
            selectedCompany: company,
            companies: [company],
            isLoading: false,
            isCheckingCompanySession: false,
            error: null,
            selectCompany: async () => true,
          }}
        >
          {children}
          <ConfirmHost />
          <Toaster />
        </CompanyContext.Provider>
      </ApplicationLanguageProvider>
    </QueryClientProvider>
  );
}

async function confirmPrompt() {
  const prompt = await screen.findByTestId("dialog-confirm-action");
  await userEvent.click(within(prompt).getByRole("button", { name: "Confirm" }));
  await waitFor(() => expect(screen.queryByTestId("dialog-confirm-action")).toBeNull());
}

async function mountWithSavedDraft() {
  const api = await prepareFactoryAdmin();
  const drafts = installMemoryReviewDrafts();
  const view = renderHook(() => useStockEntryTabFormState(), { wrapper: Providers });
  await waitFor(() => expect(view.result.current.baleProducts).toHaveLength(1));
  await waitFor(() => expect(view.result.current.locations).toHaveLength(1));
  const product = defined(view.result.current.baleProducts?.[0], "the loaded catalogue product");
  const line: CartItem = {
    productId: 1,
    product,
    qty: 4,
    weightPerBaleKg: 25,
    finalizedBy: null,
    overrideLogoId: null,
  };
  act(() => {
    view.result.current.setCart([line]);
    view.result.current.setSelectedLocationId("9");
    view.result.current.setSelectedCustomerId("none");
  });
  act(() => view.result.current.reviewDraft.save());
  await confirmPrompt();
  expect(await screen.findByText("Draft saved on device")).toBeInTheDocument();
  await waitFor(() => expect(view.result.current.reviewDraft.busy).toBe(false));
  expect(drafts.size).toBe(1);
  // The stored row is sealed: the cart is not readable from the device table.
  expect(JSON.stringify([...drafts.values()])).not.toContain("PRODUCT 1");

  act(() => {
    view.result.current.setCart([]);
    view.result.current.setSelectedLocationId("");
    view.result.current.setEntryDate("2026-06-01");
  });
  return { view, api };
}

/** The server now answers `path` with `body`; the loaded list is refetched. */
async function serverNowReturns(api: FakeApi, path: string, body: unknown[]) {
  api.get(path, body);
  await act(() => queryClient.refetchQueries({ predicate: (query) => String(query.queryKey[0]).startsWith(path) }));
}

async function restoreDraft(view: Awaited<ReturnType<typeof mountWithSavedDraft>>["view"]) {
  act(() => view.result.current.reviewDraft.restore());
  await confirmPrompt();
  await waitFor(() => expect(view.result.current.reviewDraft.busy).toBe(false));
}

describe("Factory Stock Entry offline review draft", () => {
  it("restores the saved cart, location and date against the current catalogue", async () => {
    const { view } = await mountWithSavedDraft();
    await restoreDraft(view);

    expect(await screen.findByText("Draft restored")).toBeInTheDocument();
    const { cart, selectedLocationId, entryDate, selectedCustomerId, productionPositionByProduct } =
      view.result.current;
    expect(cart.map((item) => [item.productId, item.product.name, item.qty, item.weightPerBaleKg])).toEqual([
      [1, "PRODUCT 1", 4, 25],
    ]);
    expect(selectedLocationId).toBe("9");
    expect(entryDate).toBe("2026-06-15");
    expect(selectedCustomerId).toBe("none");
    expect(productionPositionByProduct).toEqual({ 1: null });
    expect(view.result.current.reviewDraft.currentDraft()).not.toBeNull();
  });

  it.each([
    ["renamed", [{ ...shirts, name: "PRODUCT ONE" }]],
    ["removed", []],
  ])("refuses to restore when a saved product was %s", async (_change, catalogue) => {
    const { view, api } = await mountWithSavedDraft();
    await serverNowReturns(api, "/api/factory/bale-products", catalogue);
    await waitFor(() => expect(view.result.current.baleProducts).toEqual(catalogue));
    await restoreDraft(view);

    expect(await screen.findByText("Draft not changed")).toBeInTheDocument();
    expect(
      screen.getByText("A saved product is unavailable or renamed. Review the catalogue before restoring.")
    ).toBeInTheDocument();
    expect(view.result.current.cart).toEqual([]);
    expect(view.result.current.entryDate).toBe("2026-06-01");
  });

  it("refuses to restore when the saved location is not loaded", async () => {
    const { view, api } = await mountWithSavedDraft();
    await serverNowReturns(api, "/api/locations", [{ ...store, id: 10 }]);
    await waitFor(() => expect(view.result.current.locations?.map((location) => location.id)).toEqual([10]));
    await restoreDraft(view);

    expect(
      await screen.findByText("The saved location is unavailable. Load the company locations before restoring.")
    ).toBeInTheDocument();
    expect(view.result.current.cart).toEqual([]);
    expect(view.result.current.selectedLocationId).toBe("");
  });
});
