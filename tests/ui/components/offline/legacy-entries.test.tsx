/** Entries left behind by the old offline queue: re-entered or discarded, never sent by themselves. */
import Dexie from "dexie";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LegacyQueueRecoveryPanel } from "@/components/LegacyQueueRecoveryPanel";
import { db, type LegacyRecoveryEntry, type LegacyRecoveryKey } from "@/lib/db";
import { migrateLegacyQueues } from "@/lib/offline/legacyQueueRecovery";
import { renderPage, respond, type HarnessRole, type RenderPageOptions } from "../../pageHarness";

vi.hoisted(() => vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1"));

const DECISIONS = "/api/offline/legacy-queue/decisions";
let entries: Map<string, LegacyRecoveryEntry>;

beforeEach(async () => {
  entries = new Map();
  const keys = new Map<string, LegacyRecoveryKey>();
  const done = <T,>(value: T) => Dexie.Promise.resolve(value);
  vi.spyOn(db.legacyRecoveryKeys, "get").mockImplementation((id: unknown) => done(keys.get(String(id))));
  vi.spyOn(db.legacyRecoveryKeys, "put").mockImplementation((row) => done(String(keys.set(row.id, row) && row.id)));
  vi.spyOn(db.legacyRecoveryEntries, "toArray").mockImplementation(() => done([...entries.values()]));
  vi.spyOn(db.legacyRecoveryEntries, "bulkGet").mockImplementation((ids: string[]) =>
    done(ids.map((id) => entries.get(id)))
  );
  vi.spyOn(db.legacyRecoveryEntries, "bulkPut").mockImplementation((rows: readonly LegacyRecoveryEntry[]) => {
    rows.forEach((row) => entries.set(row.id, row));
    return done(rows[0]?.id ?? "");
  });
  vi.spyOn(db.legacyRecoveryEntries, "bulkDelete").mockImplementation((ids: string[]) => {
    ids.forEach((id) => entries.delete(id));
    return done(undefined);
  });
  vi.spyOn(db.legacyRecoveryEntries, "update").mockImplementation((id: unknown, changes: object) => {
    const row = entries.get(String(id));
    if (row) entries.set(row.id, { ...row, ...changes });
    return done(1);
  });
  vi.spyOn(db.syncQueue, "toArray").mockImplementation(() => done([]));
  localStorage.setItem(
    "erp_offline_queue",
    JSON.stringify([
      {
        id: "a1",
        url: "/api/vouchers",
        method: "POST",
        body: JSON.stringify({ companyId: 1, amount: "42.5", notes: "Fuel" }),
        description: "Payment",
        timestamp: Date.parse("2026-06-01T09:00:00Z"),
      },
    ])
  );
  await migrateLegacyQueues();
});

afterEach(() => vi.restoreAllMocks());

function panel(role: HarnessRole, api?: RenderPageOptions["api"]) {
  return renderPage(<LegacyQueueRecoveryPanel />, { role, api });
}

describe("Old offline entries", () => {
  it("shows an entry for re-entering and records the choice before removing it", async () => {
    let refuse = true;
    const page = panel("Admin", (api) =>
      api.post(DECISIONS, () => (refuse ? respond(500, { message: "down" }) : { ok: true }))
    );
    const row = await screen.findByTestId("row-legacy-entry-ls:a1");
    expect(row).toHaveTextContent("Payment");
    expect(row).toHaveTextContent("42.50");
    await page.user.click(within(row).getByRole("button", { name: "Re-enter" }));
    expect(await within(row).findByText(/"notes": "Fuel"/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);

    const mark = within(row).getAllByRole("button").at(-1);
    if (!mark) throw new Error("no button to mark the entry as re-entered");
    await page.user.click(mark);
    expect(await screen.findByTestId("text-legacy-queue-failed")).toBeInTheDocument();
    expect(row).toBeInTheDocument();

    refuse = false;
    await page.user.click(mark);
    await waitFor(() => expect(screen.queryByTestId("dialog-legacy-queue")).not.toBeInTheDocument());
    expect(page.sent("POST", DECISIONS)).toHaveLength(2);
    expect(page.sent("POST", DECISIONS)[1]).toMatchObject({
      entryId: "ls:a1",
      decision: "re-entered",
      kind: "Payment",
    });
  });

  it("records a discarded entry", async () => {
    const page = panel("Developer", (api) => api.post(DECISIONS, { ok: true }));
    const row = await screen.findByTestId("row-legacy-entry-ls:a1");
    await page.user.click(within(row).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(row).not.toBeInTheDocument());
    expect(page.sent("POST", DECISIONS)).toEqual([
      expect.objectContaining({ entryId: "ls:a1", decision: "discarded" }),
    ]);
  });

  it("is not shown to other roles", async () => {
    panel("Accountant");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByTestId("dialog-legacy-queue")).not.toBeInTheDocument();
  });
});
