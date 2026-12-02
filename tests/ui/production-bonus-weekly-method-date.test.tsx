/**
 * The weekly bonus method editor, rendered: the typed week date is kept
 * exactly as typed (a partial US date is not replaced by another date), the
 * calendar can still pick a date, and saving any valid day of the week sends
 * that week's Monday.
 */
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ posts: [] as unknown[] }));
vi.mock("@/lib/factoryApi", () => ({
  factoryApiRequest: vi.fn(async (method: string, _path: string, body?: unknown) => {
    if (method === "POST") api.posts.push(body);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        currency: "USD",
        weekStart: "2026-10-26",
        effective: { id: null, method: "per_extra_bale", flatBonusUsd: "0.00", effectiveWeek: null },
        history: [],
        historyTruncated: false,
        configuredForPayments: false,
      }),
    };
  }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/hooks/useExistingRecordChangeAccess", () => ({
  useExistingRecordChangeAccess: () => ({ allowed: true, reason: null }),
}));

import { ProductionBonusWeeklyMethodPanel } from "@/pages/factory/productiontargets/ProductionBonusWeeklyMethodPanel";

afterEach(() => cleanup());

describe("weekly bonus method week date", () => {
  it("keeps typed text as entered and saves the Monday of the typed week", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ProductionBonusWeeklyMethodPanel initialDate="2026-10-28" />
      </QueryClientProvider>
    );
    await user.click(await screen.findByRole("button", { name: /Set method \/ flat fee/ }));
    const typed = screen.getByLabelText("Type bonus week date");
    const save = screen.getByRole("button", { name: /Save week setting/ });

    await user.clear(typed);
    await user.type(typed, "10/");
    // A partial entry stays as typed and cannot be saved.
    expect(typed).toHaveValue("10/");
    expect(save).toBeDisabled();
    await user.type(typed, "30/2026");
    expect(typed).toHaveValue("10/30/2026");
    expect(save).toBeEnabled();

    await user.click(save);
    await waitFor(() => expect(api.posts).toHaveLength(1));
    expect(api.posts[0]).toMatchObject({ effectiveWeek: "2026-10-26", method: "per_extra_bale" });
  });
});
