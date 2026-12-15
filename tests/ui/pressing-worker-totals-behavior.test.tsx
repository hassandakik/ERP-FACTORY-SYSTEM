/**
 * The pressing worker scoreboard, rendered: one Beirut production day at a
 * time (never past the server's today), ranked by KG with the signed-in worker
 * marked, team totals in the footer, and no per-bale detail for colleagues.
 */
import { defined } from "@shared/defined";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/export/RowsExportMenu", () => ({ RowsExportMenu: () => null }));

import PressingWorkerTotals from "@/pages/factory/bale-stock-entry/PressingWorkerTotals";

const ENDPOINT = "/api/factory/pressing-machines/report/worker-totals";

function respond() {
  const fetchMock = vi.fn(async (url: string) => {
    const day = new URL(url, "http://local").searchParams.get("day") ?? "2026-11-10";
    return new Response(
      JSON.stringify({
        day,
        serverToday: "2026-11-10",
        workers: [
          { userId: "p1", name: "Ali", totalBales: 2, totalKg: "85.5" },
          { userId: "p2", name: "", totalBales: 1, totalKg: "40" },
          { userId: "p3", name: "Sami", totalBales: 3, totalKg: "120" },
        ],
      }),
      { status: 200 }
    );
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function mount(active = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PressingWorkerTotals active={active} companyId={7} userId="p1" />
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Pressing worker totals", () => {
  it("ranks the day's workers by KG, marks the signed-in worker and totals the team", async () => {
    const fetchMock = respond();
    mount();
    const leader = await screen.findByTestId("pressing-worker-row-p3");
    expect(fetchMock.mock.calls[0][0]).toBe(ENDPOINT);
    const rows = screen.getAllByTestId(/^pressing-worker-row-/).map((row) => row.getAttribute("data-testid"));
    expect(rows).toEqual(["pressing-worker-row-p3", "pressing-worker-row-p1", "pressing-worker-row-p2"]);
    expect(within(leader).getByText("Leading")).toBeInTheDocument();
    expect(within(screen.getByTestId("pressing-worker-row-p1")).getByText("(You)")).toBeInTheDocument();
    expect(within(screen.getByTestId("pressing-worker-row-p2")).getByText("Display name not set")).toBeInTheDocument();
    expect(within(screen.getByTestId("pressing-worker-row-p2")).getByText("Lowest")).toBeInTheDocument();
    const footer = defined(screen.getByText("Total").closest("tr"), "getByText('Total').closest('tr')");
    expect(footer).toHaveTextContent("6");
    expect(footer).toHaveTextContent("245.5");
    expect(screen.getByText(/Daily confirmed scans \(Beirut time\)/)).toBeInTheDocument();
  });

  it("switches to another Beirut day, never beyond the server's today", async () => {
    const fetchMock = respond();
    mount();
    const date = await screen.findByTestId("input-pressing-worker-date");
    await waitFor(() => expect(date).toHaveValue("2026-11-10"));
    expect(date).toHaveAttribute("max", "2026-11-10");
    fireEvent.change(date, { target: { value: "2026-11-08" } });
    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toBe(ENDPOINT + "?day=2026-11-08"));
    expect(date).toHaveValue("2026-11-08");
  });

  it("loads nothing while its tab is hidden", async () => {
    const fetchMock = respond();
    mount(false);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
