/**
 * Scheduled Containers, exercised: the editable schedule lists only active
 * rows with no archive controls, it is not polled or refetched on focus or
 * reconnect while someone types, it reloads after a successful add, edit or
 * delete, and a failed load offers a manual retry.
 */
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider, focusManager, onlineManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/contexts/CompanyContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/CompanyContext")>()),
  useCompany: () => ({ selectedCompany: { id: 7 } }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { queryClient } from "@/lib/queryClient";
import { ScheduledContainersTable } from "@/pages/factory/factoryshippingcontainers/components/ScheduledContainersTable";

const URL = "/api/factory/scheduled-containers";
const rows = [
  {
    id: 1,
    date: "2026-12-10",
    shippingCompany: "Maersk",
    scheduledContainers: 3,
    note: null,
    details: null,
    isArchived: false,
    archivedAt: null,
  },
  {
    id: 2,
    date: "2026-11-01",
    shippingCompany: "Old Line",
    scheduledContainers: 1,
    note: null,
    details: null,
    isArchived: true,
    archivedAt: "2026-11-02",
  },
];
const state = { failLoad: false };
const calls: string[] = [];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  calls.length = 0;
  state.failLoad = false;
  queryClient.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      const url = String(input);
      calls.push(`${method} ${url}`);
      if (method === "GET" && url.startsWith(URL)) return state.failLoad ? json({ message: "down" }, 500) : json(rows);
      return json({ ok: true });
    })
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  queryClient.clear();
});

const loads = () => calls.filter((call) => call === `GET ${URL}`).length;

function mount() {
  render(
    <QueryClientProvider client={queryClient}>
      <ScheduledContainersTable />
    </QueryClientProvider>
  );
}

describe("Scheduled containers table", () => {
  it("lists only active rows and offers no archive controls", async () => {
    mount();
    expect(await screen.findByTestId("row-scheduled-1")).toHaveTextContent("Maersk");
    expect(screen.queryByTestId("row-scheduled-2")).not.toBeInTheDocument();
    expect(screen.getByTestId("button-toggle-scheduled")).toHaveTextContent("(1)");
    expect(screen.getByTestId("button-add-scheduled")).toBeInTheDocument();
    expect(screen.getByTestId("button-scheduled-delete-1")).toBeInTheDocument();
    expect(screen.queryByText(/Archived Scheduled Containers/)).not.toBeInTheDocument();
    expect(document.querySelector('[data-testid^="button-scheduled-archive-"]')).toBeNull();
    expect(screen.queryByTestId("button-toggle-archived-scheduled")).not.toBeInTheDocument();
  });

  it("is not polled or refetched on focus or reconnect", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mount();
    await screen.findByTestId("row-scheduled-1");
    expect(loads()).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(loads()).toBe(1);
    focusManager.setFocused(undefined);
  });

  it("reloads after a successful edit and delete", async () => {
    mount();
    fireEvent.click(await screen.findByTestId("row-scheduled-1"));
    fireEvent.change(screen.getByTestId("input-scheduled-company-1"), { target: { value: "MSC" } });
    fireEvent.click(screen.getByTestId("button-scheduled-save-1"));
    await waitFor(() => expect(calls).toContain(`PATCH ${URL}/1`));
    await waitFor(() => expect(loads()).toBe(2));

    fireEvent.click(await screen.findByTestId("button-scheduled-delete-1"));
    await waitFor(() => expect(calls).toContain(`DELETE ${URL}/1`));
    await waitFor(() => expect(loads()).toBe(3));
  });

  it("reloads after a successful add", async () => {
    mount();
    fireEvent.click(await screen.findByTestId("button-add-scheduled"));
    const company = await screen.findByPlaceholderText("e.g. Maersk");
    fireEvent.change(company, { target: { value: "CMA" } });
    fireEvent.keyDown(company, { key: "Enter" });
    await waitFor(() => expect(calls).toContain(`POST ${URL}`));
    await waitFor(() => expect(loads()).toBe(2));
  });

  it("offers a manual retry when the schedule cannot be loaded", async () => {
    state.failLoad = true;
    mount();
    expect(await screen.findByText("Could not load scheduled containers.")).toBeInTheDocument();
    state.failLoad = false;
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByTestId("row-scheduled-1")).toBeInTheDocument();
  });
});
