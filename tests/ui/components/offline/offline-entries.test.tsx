/**
 * Entries saved on this device while offline: reviewing and correcting one before it is
 * sent, with the real encrypted queue on in-memory storage.
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OfflineModePanel } from "@/components/OfflineModePanel";
import { listBrowserOperations, openBrowserOperation, saveBrowserOperation } from "@/lib/offline/browserOutbox";
import {
  lockVerifiedOfflineReadVault,
  saveVerifiedOfflineReadBatch,
  verifyOfflineReadScope,
} from "@/lib/offline/saveVerifiedOfflineReadBatch";
import { renderPage, type RenderPageOptions } from "../../pageHarness";
import { installMemoryOfflineDb, type MemoryOfflineDb } from "../../offline/memoryOfflineDb";

vi.hoisted(() => vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1"));

const ADJUST = { stockItemId: 5, locationId: 3, quantity: "4", type: "add" };
let store: MemoryOfflineDb;

beforeEach(() => {
  store = installMemoryOfflineDb();
});

/** The panel for a signed-in, prepared and unlocked device. */
async function panel(options: RenderPageOptions = {}) {
  const page = renderPage(<OfflineModePanel />, {
    role: "Admin",
    confirmHost: true,
    ...options,
    api: (api) => {
      api.get("/api/auth/session-company", { companyId: 1 });
      options.api?.(api);
    },
  });
  const actor = { companyId: page.session.company.id, userId: page.session.user.id };
  await act(async () => {
    if (!(await verifyOfflineReadScope(actor.companyId))) throw new Error("not verified");
    await saveVerifiedOfflineReadBatch(
      { ...actor, snapshots: [{ url: "/api/inventory", body: "[]" }], total: 1 },
      "offline-entries-passphrase"
    );
  });
  return { ...page, actor };
}

async function save(page: Awaited<ReturnType<typeof panel>>, kind: string, input: object) {
  await act(async () => {
    await saveBrowserOperation(page.actor, kind, input);
    window.dispatchEvent(new Event("erp:browser-sync-changed"));
  });
}

describe("Reviewing an entry before it is sent", () => {
  it("shows the values and saves a corrected quantity", async () => {
    const page = await panel();
    await save(page, "stock.quick-adjust.v1", ADJUST);
    await page.user.click(await screen.findByTestId("offline-review"));
    const details = await screen.findByTestId("offline-review-details");
    expect(details).toHaveTextContent("Item #5");
    const quantity = within(details).getByLabelText("Quantity");
    const saveButton = within(details).getByRole("button", { name: "Save for sync" });
    expect(saveButton).toBeDisabled();

    await page.user.clear(quantity);
    await page.user.type(quantity, "many");
    await page.user.click(saveButton);
    expect(await within(details).findByRole("alert")).toHaveTextContent("Check the values and decimal places.");

    await page.user.clear(quantity);
    await page.user.type(quantity, "6");
    await page.user.click(saveButton);
    await waitFor(() => expect(screen.queryByTestId("offline-review-details")).not.toBeInTheDocument());
    const [record] = await listBrowserOperations(page.actor);
    expect(await openBrowserOperation(page.actor, record)).toMatchObject({ ...ADJUST, quantity: "6" });
    expect(page.writes()).toEqual([]);
  });

  it("hides the values as soon as the device is locked", async () => {
    const page = await panel();
    await save(page, "stock.quick-adjust.v1", ADJUST);
    await page.user.click(await screen.findByTestId("offline-review"));
    await screen.findByTestId("offline-review-details");
    act(() => {
      lockVerifiedOfflineReadVault();
      window.dispatchEvent(new Event("erp:offline-vault-state-changed"));
    });
    await waitFor(() => expect(screen.queryByTestId("offline-review-details")).not.toBeInTheDocument());
  });

  it("asks to unlock when the device is locked", async () => {
    const page = await panel();
    await save(page, "stock.quick-adjust.v1", ADJUST);
    act(() => lockVerifiedOfflineReadVault());
    await page.user.click(await screen.findByTestId("offline-review"));
    expect(await screen.findByText(/Unlock this company and check access/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Close details" }));
    expect(screen.queryByText(/Unlock this company/)).not.toBeInTheDocument();
  });

  it("closes when the company or the sign-in changes in another tab", async () => {
    const page = await panel();
    await save(page, "stock.quick-adjust.v1", ADJUST);
    await page.user.click(await screen.findByTestId("offline-review"));
    await screen.findByTestId("offline-review-details");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "selectedCompanyId" }));
    });
    expect(screen.queryByTestId("offline-review-details")).not.toBeInTheDocument();
  });

  it("discards an unsent entry only after confirmation", async () => {
    const page = await panel();
    await save(page, "stock.quick-adjust.v1", ADJUST);
    await page.user.click(await screen.findByTestId("offline-mode-discard"));
    const question = await screen.findByRole("alertdialog");
    await page.user.click(within(question).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(question).not.toBeInTheDocument());
    expect([...store.browserOperations.rows.values()]).toHaveLength(1);
    expect((await listBrowserOperations(page.actor))[0].state).toBe("saved");

    await page.user.click(screen.getByTestId("offline-mode-discard"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirm" }));
    await waitFor(async () =>
      expect((await listBrowserOperations(page.actor))[0]?.state ?? "discarded").toBe("discarded")
    );
    expect(page.writes()).toEqual([]);
  });
});
