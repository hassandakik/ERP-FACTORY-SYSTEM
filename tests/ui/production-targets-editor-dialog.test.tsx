/**
 * The day-specific Edit Targets dialog, rendered: a changed category or target
 * is saved as a day override, setting it back to the Daily Default clears the
 * override, untouched rows keep their previous override state, and a worker
 * is not moved to another category group while the edit is unsaved.
 */
import { defined } from "@shared/defined";
import React from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

type SavedRecord = Record<string, unknown> & { personId: number };
type SentBody = { records: SavedRecord[] } & Record<string, unknown>;
const sent = vi.hoisted(() => ({ calls: [] as Array<{ path: string; body: SentBody }> }));
const linkControl = vi.hoisted(() => ({
  Real: null as
    | null
    | (typeof import("@/pages/factory/productiontargets/ProductionWorkerLinkControl"))["ProductionWorkerLinkControl"],
}));
vi.mock("@/lib/factoryApi", () => ({
  factoryApiRequest: vi.fn(async (method: string, path: string, body?: unknown) => {
    if (method !== "GET") sent.calls.push({ path, body: body as SentBody });
    const payload = path.startsWith("/api/factory/staff-tracking/production-target-defaults?")
      ? {
          asOf: "2026-01-07",
          targets: [
            { workerId: 1, category: "Pressing", targetBales: 10 },
            { workerId: 2, category: "Pressing", targetBales: 10 },
          ],
        }
      : { success: true };
    return { ok: true, status: 200, json: async () => payload };
  }),
}));
vi.mock("@/contexts/CompanyContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/CompanyContext")>()),
  useCompany: () => ({ selectedCompany: { id: 7 } }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
  useOptionalApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
}));
// The editors' link control is exercised directly below.
vi.mock("@/pages/factory/productiontargets/ProductionWorkerLinkControl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/pages/factory/productiontargets/ProductionWorkerLinkControl")>();
  linkControl.Real = actual.ProductionWorkerLinkControl;
  return { ProductionWorkerLinkControl: () => null };
});

import { ProductionTargetsEditorDialog } from "@/pages/factory/productiontargets/ProductionTargetsEditorDialog";
import { ProductionTargetDefaultsDialog } from "@/pages/factory/productiontargets/ProductionTargetDefaultsDialog";

const row = (personId: number, name: string, extra: Record<string, unknown>) => ({
  personType: "worker" as const,
  personId,
  name,
  code: null,
  category: "Pressing",
  defaultCategory: "Pressing",
  categoryOverridden: false,
  targetBales: 10,
  defaultTargetBales: 10,
  targetBalesOverridden: false,
  producedBales: 0,
  status: "Present" as const,
  notes: "",
  active: true,
  ...extra,
});

afterEach(() => {
  cleanup();
  sent.calls.length = 0;
});

describe("Edit Targets dialog", () => {
  it("saves changed values as day overrides and clears overrides set back to the default", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ProductionTargetsEditorDialog
          open
          onOpenChange={vi.fn()}
          periodType="daily"
          periodStart="2026-01-07"
          periodEnd="2026-01-07"
          finalized={false}
          rows={[
            row(1, "Ali", {}),
            row(2, "Bea", { targetBales: 12, targetBalesOverridden: true }),
            row(3, "Cara", { category: "Sorting", categoryOverridden: true }),
            row(4, "Dina", { targetBales: 8, targetBalesOverridden: true }),
          ]}
        />
      </QueryClientProvider>
    );
    const dialog = screen.getByTestId("dialog-production-targets-editor");
    const order = () =>
      within(dialog)
        .getAllByTestId(/^input-production-target-/)
        .map((input) => input.getAttribute("data-testid"));
    const before = order();

    await user.clear(within(dialog).getByTestId("input-production-target-1"));
    await user.type(within(dialog).getByTestId("input-production-target-1"), "14");
    await user.clear(within(dialog).getByTestId("input-production-category-1"));
    await user.type(within(dialog).getByTestId("input-production-category-1"), "Sorting");
    // Bea goes back to the Daily Default target.
    await user.clear(within(dialog).getByTestId("input-production-target-2"));
    await user.type(within(dialog).getByTestId("input-production-target-2"), "10");
    // Cara goes back to the Daily Default category.
    await user.clear(within(dialog).getByTestId("input-production-category-3"));
    await user.type(within(dialog).getByTestId("input-production-category-3"), "Pressing");
    // Ali's category changed, but he stays in his saved group until the save is refreshed.
    expect(order()).toEqual(before);

    await user.click(within(dialog).getByTestId("button-save-production-editor"));
    await waitFor(() => expect(sent.calls).toHaveLength(1));
    const { path, body } = sent.calls[0];
    expect(path).toBe("/api/factory/staff-tracking/bulk");
    expect(body).toMatchObject({ page: "production", periodType: "daily", periodStart: "2026-01-07", finalize: false });
    const records = Object.fromEntries(body.records.map((record) => [record.personId, record]));
    expect(records[1]).toMatchObject({
      category: "Sorting",
      categoryOverridden: true,
      targetBales: 14,
      targetBalesOverridden: true,
    });
    expect(records[2]).toMatchObject({ targetBales: 10, targetBalesOverridden: false });
    expect(records[3]).toMatchObject({ category: "Pressing", categoryOverridden: false });
    // Untouched: Dina keeps her existing day override.
    expect(records[4]).toMatchObject({ targetBales: 8, targetBalesOverridden: true, categoryOverridden: false });
  });
});

describe("Daily Defaults dialog", () => {
  it("saves only the changed repeating defaults from the selected effective date", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ProductionTargetDefaultsDialog
          open
          onOpenChange={vi.fn()}
          effectiveFrom="2026-01-07"
          rows={[row(1, "Ali", {}), row(2, "Bea", {})]}
        />
      </QueryClientProvider>
    );
    const dialog = screen.getByTestId("dialog-production-target-defaults");
    const target = await within(dialog).findByTestId("input-production-default-target-1");
    await waitFor(() => expect(target).toHaveValue("10"));
    await user.clear(target);
    await user.type(target, "12");
    await user.clear(within(dialog).getByTestId("input-production-default-category-1"));
    await user.type(within(dialog).getByTestId("input-production-default-category-1"), " Sorting ");
    await user.click(within(dialog).getByTestId("button-save-production-defaults"));

    await waitFor(() => expect(sent.calls).toHaveLength(1));
    expect(sent.calls[0]).toEqual({
      path: "/api/factory/staff-tracking/production-target-defaults",
      body: { effectiveFrom: "2026-01-07", records: [{ workerId: 1, category: "Sorting", targetBales: 12 }] },
    });
  });
});

describe("worker link control", () => {
  it("links the chosen partner from the effective date and caps a team at ten workers", async () => {
    const user = userEvent.setup();
    const Link = defined(linkControl.Real, "linkControl.Real");
    const rows = [row(1, "Ali", {}), row(2, "Bea", {})];
    const teamIds = Array.from({ length: 10 }, (_, index) => 20 + index);
    const team = teamIds.map((id) => row(id, `Member ${id}`, { linkGroupId: 9, linkedWorkerIds: teamIds }));
    const all = [...rows, ...team];
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Link row={rows[0]} rows={all} effectiveFrom="2026-01-07" />
        <Link row={team[0]} rows={all} effectiveFrom="2026-01-07" />
      </QueryClientProvider>
    );
    // A full team of ten cannot take another partner.
    expect(screen.getByTestId("button-link-worker-20")).toBeDisabled();

    await user.click(screen.getByTestId("button-link-worker-1"));
    await user.click(screen.getByTestId("select-link-partner-1"));
    await user.click(await screen.findByRole("option", { name: "Bea" }));
    await user.click(screen.getByTestId("button-save-worker-links-1"));
    await waitFor(() => expect(sent.calls).toHaveLength(1));
    expect(sent.calls[0]).toEqual({
      path: "/api/factory/staff-tracking/production-worker-links",
      body: { effectiveFrom: "2026-01-07", workerIds: [1, 2] },
    });
  });
});
