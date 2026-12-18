/**
 * Standalone browser offline mode (Phase 16): the laptop queue panel shows the
 * connection, counters and each record's status, and its controls call the
 * queue and delivery functions. Approval is offered only to Admin/Developer for
 * an overridable conflict; the cloud checks both again.
 *
 * The actor is verified through the real offline modules (./offline/
 * verifiedBrowserActor) and the records live in the real outbox store, kept in
 * memory. The connection, the sync engine and cloud delivery stay doubles.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserOperationRecord } from "@/lib/db";

const state = vi.hoisted(() => ({
  online: true,
  paused: false,
  calls: [] as string[],
}));

vi.mock("@/contexts/ConnectivityContext", () => ({
  useConnectivity: () => ({ isOnline: state.online, refreshCounts: async () => undefined }),
}));
vi.mock("@/lib/syncEngine", () => ({
  runSync: async () => {
    state.calls.push("sync");
  },
}));
vi.mock("@/lib/offline/browserSync", () => ({
  isBrowserSyncPaused: () => state.paused,
  setBrowserSyncPaused: (_actor: unknown, paused: boolean) => {
    state.paused = paused;
    state.calls.push(paused ? "pause" : "resume");
  },
  retryBrowserOperation: async (_a: unknown, id: string) => {
    state.calls.push(`retry:${id}`);
  },
  approveBrowserOperation: async (_a: unknown, id: string) => {
    state.calls.push(`approve:${id}`);
  },
  discardBrowserOperation: async (_a: unknown, id: string) => {
    state.calls.push(`discard:${id}`);
    return "discarded";
  },
}));

import { ConfirmHost } from "@/components/ConfirmHost";
import { OfflineModePanel } from "@/components/OfflineModePanel";
import { queryClient } from "@/lib/queryClient";
import { lockVerifiedOfflineReadVault } from "@/lib/offline/saveVerifiedOfflineReadBatch";
import type { MemoryOfflineDb } from "./offline/memoryOfflineDb";
import { verifiedBrowserActor } from "./offline/verifiedBrowserActor";

const actor = { companyId: 7, userId: "u-1" };
const SYNCED = "aaaaaaaa-0000-4000-8000-000000000002";
const CONFLICT = "aaaaaaaa-0000-4000-8000-000000000003";
let store: MemoryOfflineDb;
let localRef = 1_000_000_000;

function record(id: string, extra: Partial<BrowserOperationRecord>): BrowserOperationRecord {
  localRef += 1;
  return {
    id,
    companyId: actor.companyId,
    userId: actor.userId,
    deviceId: "device-1",
    kind: "stock.quick-adjust.v1",
    stream: "stock",
    localRef,
    capturedAt: "2026-11-09T08:00:00.000Z",
    label: "Add 4",
    inputHash: "hash",
    sealed: "sealed",
    iv: "iv",
    state: "saved",
    attempts: 0,
    nextAttemptAt: 0,
    lastError: null,
    conflictCode: null,
    conflictOverridable: false,
    overrideCode: null,
    cloudRef: null,
    outcome: null,
    createdAt: localRef,
    updatedAt: 1,
    syncedAt: null,
    ...extra,
  };
}

async function workspace(role: string) {
  store = await verifiedBrowserActor(actor, role);
  for (const row of [
    record("aaaaaaaa-0000-4000-8000-000000000001", { state: "saved" }),
    record(SYNCED, { state: "synced", cloudRef: 91, syncedAt: 1 }),
    record(CONFLICT, {
      state: "conflict",
      conflictCode: "PHASE9_STOCK_WOULD_GO_NEGATIVE",
      conflictOverridable: true,
    }),
    // Another user's record on the same laptop is never listed.
    record("aaaaaaaa-0000-4000-8000-000000000004", { userId: "u-2" }),
  ])
    store.browserOperations.rows.set(row.id, row);
}

/** The control of the conflicting record (the one that shows the conflict reason). */
function conflictControl(testId: string): HTMLElement {
  const row = screen
    .getAllByTestId("offline-mode-record")
    .find((element) => element.textContent?.includes("The cloud has less stock than this would take."));
  if (!row) throw new Error("the conflicting record is not listed");
  return within(row).getByTestId(testId);
}

/** Clicks a control of the conflicting record that asks first, then confirms in the app's dialog. */
async function clickAndConfirm(testId: string) {
  await act(async () => fireEvent.click(conflictControl(testId)));
  const confirm = await screen.findByTestId("button-confirm-confirm");
  await act(async () => fireEvent.click(confirm));
  await waitFor(() => expect(screen.queryByTestId("button-confirm-confirm")).toBeNull());
}

beforeEach(() => {
  state.online = true;
  state.paused = false;
  state.calls = [];
  Object.defineProperty(globalThis.navigator, "storage", {
    configurable: true,
    value: { estimate: async () => ({ usage: 2 * 1024 * 1024, quota: 100 * 1024 * 1024 }) },
  });
});

afterEach(() => {
  queryClient.clear();
});

describe("Offline mode panel", () => {
  it("shows the connection, counters, statuses and the reason for a conflict", async () => {
    await workspace("Admin");
    render(<OfflineModePanel />);
    await waitFor(() => expect(screen.getAllByTestId("offline-mode-record")).toHaveLength(3));
    expect(screen.getByTestId("offline-mode-connection").textContent).toContain("Online");
    expect(screen.getByTestId("offline-mode-count-saved-locally").textContent).toBe("1");
    expect(screen.getByTestId("offline-mode-count-synced").textContent).toBe("1");
    expect(screen.getByTestId("offline-mode-count-failed").textContent).toBe("1");
    expect(screen.getByText("The cloud has less stock than this would take.")).toBeTruthy();
    expect(screen.getByTestId("offline-mode-storage").textContent).toContain("2.0 MB");
    expect(screen.getByTestId("offline-mode-supported").textContent).toContain("POS sale");
    expect(screen.getByTestId("offline-mode-unavailable").textContent).toContain("Pressing scans");
  });

  it("syncs, pauses, approves, discards and clears through the queue functions", async () => {
    await workspace("Admin");
    render(
      <>
        <ConfirmHost />
        <OfflineModePanel />
      </>
    );
    await waitFor(() => expect(screen.getAllByTestId("offline-mode-record")).toHaveLength(3));
    await act(async () => fireEvent.click(screen.getByTestId("offline-mode-sync-now")));
    await act(async () => fireEvent.click(screen.getByTestId("offline-mode-pause")));
    await clickAndConfirm("offline-mode-approve");
    await waitFor(() => expect(state.calls).toContain(`approve:${CONFLICT}`));
    await clickAndConfirm("offline-mode-discard");
    await waitFor(() => expect(state.calls).toContain(`discard:${CONFLICT}`));
    expect(state.calls).toEqual(["sync", "pause", `approve:${CONFLICT}`, `discard:${CONFLICT}`]);
    // Clearing removes only this user's finished record from the outbox.
    await act(async () => fireEvent.click(screen.getByTestId("offline-mode-clear-synced")));
    await waitFor(() => expect(screen.getAllByTestId("offline-mode-record")).toHaveLength(2));
    expect([...store.browserOperations.rows.keys()]).not.toContain(SYNCED);
    expect(store.browserOperations.rows.size).toBe(3);
  });

  it("runs nothing when the confirmation is cancelled", async () => {
    await workspace("Admin");
    render(
      <>
        <ConfirmHost />
        <OfflineModePanel />
      </>
    );
    await waitFor(() => expect(screen.getAllByTestId("offline-mode-record")).toHaveLength(3));
    await act(async () => fireEvent.click(conflictControl("offline-mode-discard")));
    await act(async () => fireEvent.click(await screen.findByTestId("button-confirm-cancel")));
    await waitFor(() => expect(screen.queryByTestId("button-confirm-cancel")).toBeNull());
    expect(state.calls).toEqual([]);
  });

  it("closes the offline approval dialog on Escape without approving or leaving the queue", async () => {
    await workspace("Admin");
    render(
      <>
        <ConfirmHost />
        <OfflineModePanel />
      </>
    );
    await waitFor(() => expect(screen.getAllByTestId("offline-mode-record")).toHaveLength(3));
    fireEvent.click(conflictControl("offline-mode-approve"));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.keyDown(dialog, { key: "Escape", code: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(state.calls).toEqual([]);
    expect(screen.getByTestId("offline-mode-approve")).toBeInTheDocument();
  });

  it("refuses a confirmed approval if the vault locked after render", async () => {
    await workspace("Admin");
    render(
      <>
        <ConfirmHost />
        <OfflineModePanel />
      </>
    );
    await waitFor(() => expect(screen.getAllByTestId("offline-mode-record")).toHaveLength(3));
    await act(async () => fireEvent.click(conflictControl("offline-mode-approve")));
    const confirm = await screen.findByTestId("button-confirm-confirm");
    lockVerifiedOfflineReadVault();
    await act(async () => fireEvent.click(confirm));
    expect(state.calls).toEqual([]);
  });

  it("offers approval only to Admin/Developer, and no sync while offline", async () => {
    state.online = false;
    await workspace("Manager");
    render(<OfflineModePanel />);
    await waitFor(() => expect(screen.getAllByTestId("offline-mode-record")).toHaveLength(3));
    expect(screen.queryByTestId("offline-mode-approve")).toBeNull();
    expect((screen.getByTestId("offline-mode-sync-now") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("offline-mode-connection").textContent).toContain("Offline");
  });
});
