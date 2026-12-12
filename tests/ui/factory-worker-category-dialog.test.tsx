/**
 * The worker category dialog, rendered from the Workers page: an inactive
 * worker still recorded in a category is shown and can be unchecked, but an
 * inactive worker cannot be newly added, and saving sends the remaining
 * members.
 */
import React from "react";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "./helpers";
import { FACTORY_MY_ACCESS_URL, factoryFullAccess, pageState, resetPageState, stubFetchRoutes } from "./pageMocks";

const sent = vi.hoisted(() => ({ calls: [] as Array<{ method: string; url: string; body?: unknown }> }));

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);
vi.mock("@/lib/factoryApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/factoryApi")>()),
  factoryApiRequest: vi.fn(async (method: string, url: string, body?: unknown) => {
    sent.calls.push({ method, url, body });
    return new Response(JSON.stringify({ id: 5 }), { status: 200, headers: { "content-type": "application/json" } });
  }),
}));

const worker = (id: number, fullName: string, active: boolean) => ({ id, fullName, active, employeeCode: `W${id}` });

beforeEach(() => {
  resetPageState();
  pageState.appMode = "factory";
  pageState.companyType = "factory";
  sent.calls.length = 0;
  stubFetchRoutes({
    "/api/factory/workers": [
      worker(1, "Active Ali", true),
      worker(2, "Stale Bea", false),
      worker(3, "Gone Cara", false),
    ],
    "/api/factory/workers/amount-due": {},
    "/api/factory/worker-categories": [{ id: 5, name: "Pressing", workerIds: [1, 2] }],
  });
});
afterEach(() => cleanup());

describe("worker category dialog", () => {
  it("lets a stale inactive member be unchecked without allowing new inactive members", async () => {
    const user = userEvent.setup();
    const { default: FactoryWorkers } = await import("@/pages/factory/workers-hub/FactoryWorkers");
    renderWithProviders(<FactoryWorkers />, { seedQueries: [[[FACTORY_MY_ACCESS_URL, 1], factoryFullAccess()]] });

    await user.click(await screen.findByTestId("button-actions-menu"));
    await user.click(await screen.findByTestId("button-open-worker-categories"));
    await user.click(await screen.findByTestId("button-edit-cat-5"));
    const dialog = await screen.findByTestId("dialog-category-form");

    expect(within(dialog).getByTestId("checkbox-cat-worker-1")).toBeEnabled();
    // Bea is inactive but still recorded, so she is listed and can be removed.
    const stale = within(dialog).getByTestId("checkbox-cat-worker-2");
    expect(stale).toBeEnabled();
    expect(stale).toBeChecked();
    // Cara is inactive and not a member: she is not offered at all.
    expect(within(dialog).queryByTestId("checkbox-cat-worker-3")).not.toBeInTheDocument();

    await user.click(within(dialog).getByText("Stale Bea"));
    // Once unchecked she is no longer a member, so the inactive worker leaves the list.
    await waitFor(() => expect(within(dialog).queryByTestId("checkbox-cat-worker-2")).not.toBeInTheDocument());
    await user.click(within(dialog).getByTestId("button-save-cat"));
    await waitFor(() => expect(sent.calls.some((call) => call.method === "PATCH")).toBe(true));
    expect(sent.calls.find((call) => call.method === "PATCH")).toMatchObject({
      url: "/api/factory/worker-categories/5",
      body: expect.objectContaining({ name: "Pressing", workerIds: [1] }),
    });
  });
});
