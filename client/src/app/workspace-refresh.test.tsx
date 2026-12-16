import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLocation } from "wouter";
import { WorkspaceRouteBoundary } from "@/components/ui/workspace-route-boundary";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { API } from "@/lib/api/endpoints";
import { notifyWorkspaceWrite } from "@/lib/workspace-write";
import { activateCompanyCacheScope, _testOnly_resetCompanyCacheScope } from "@/lib/companyCacheScope";
import { useWorkspaceNavigationHistory } from "./useWorkspaceNavigationHistory";

let amount = 500;
const rows = vi.fn(async () => [
  { id: 42, amount },
  { id: 43, amount: 20 },
]);
const total = vi.fn(async () => amount + 20);
const catalog = vi.fn(async () => "unchanged");
const disabled = vi.fn(async () => "disabled");
const ledgerKey = [API.reports.ledgerVouchers.path, 10];
const totalKey = [API.reports.ledgerMonthlySummary.path, 10];
let client: QueryClient;

function Ledger() {
  const list = useQuery({ queryKey: ledgerKey, queryFn: rows });
  const balance = useQuery({ queryKey: totalKey, queryFn: total });
  useQuery({ queryKey: [API.stockItems.light.path], queryFn: catalog });
  useQuery({ queryKey: [API.accounts.ledger.path, 11], queryFn: disabled, enabled: false });
  return (
    <>
      <input aria-label="Search" />
      <div data-table-scroll-region="ledger" data-testid="table">
        {list.data?.map((row) => (
          <div key={row.id} data-row-id={row.id}>
            Voucher {row.id} = {row.amount}
          </div>
        ))}
      </div>
      <span>Balance {balance.data}</span>
    </>
  );
}

function Workspace() {
  const [path] = useLocation();
  useWorkspaceNavigationHistory(path, { id: 1 }, { id: 7 });
  useEscapeBack(() => undefined, { priority: "app" });
  return (
    <main id="main-content" tabIndex={-1}>
      <WorkspaceRouteBoundary resetKey={path} loadingTitle="Loading" loadingDescription="Pending">
        {path === "/ledger" ? <Ledger /> : <div>Editor</div>}
      </WorkspaceRouteBoundary>
    </main>
  );
}

async function edit() {
  render(
    <QueryClientProvider client={client}>
      <Workspace />
    </QueryClientProvider>
  );
  await screen.findByText("Balance 520");
  const table = screen.getByTestId("table");
  table.scrollLeft = 81;
  table.scrollTop = 320;
  fireEvent.change(screen.getByLabelText("Search"), { target: { value: "invoice" } });
  act(() => history.pushState({}, "", "/edit/42"));
  expect(table.isConnected).toBe(false);
  amount = 700;
  return table;
}

async function back() {
  await act(async () => {
    const popped = new Promise<void>((resolve) => window.addEventListener("popstate", () => resolve(), { once: true }));
    fireEvent.keyDown(document, { key: "Escape" });
    await popped;
  });
}

beforeEach(() => {
  amount = 500;
  activateCompanyCacheScope(7);
  history.replaceState({}, "", "/ledger");
  client = new QueryClient({
    defaultOptions: { queries: { refetchOnMount: false, refetchOnReconnect: false, retry: false } },
  });
  client.setQueryData([API.accounts.ledger.path, 11], "cached");
});

afterEach(() => {
  cleanup();
  client.clear();
  vi.clearAllMocks();
  _testOnly_resetCompanyCacheScope();
});

describe("returning to a changed workspace", () => {
  it("reconciles invalidated rows and totals once without resetting controls or fetching unrelated data", async () => {
    const table = await edit();
    await client.invalidateQueries({ queryKey: [API.accounts.ledger.path] });
    await client.invalidateQueries({ queryKey: ledgerKey });
    await client.invalidateQueries({ queryKey: totalKey });
    await client.invalidateQueries({ queryKey: totalKey });
    expect(rows).toHaveBeenCalledTimes(1);
    await back();
    await screen.findByText("Voucher 42 = 700");
    await screen.findByText("Balance 720");
    expect(screen.getByTestId("table")).toBe(table);
    expect([table.scrollTop, table.scrollLeft]).toEqual([320, 81]);
    expect(screen.getByDisplayValue("invoice")).toBeTruthy();
    expect(rows).toHaveBeenCalledTimes(2);
    expect(total).toHaveBeenCalledTimes(2);
    expect(catalog).toHaveBeenCalledTimes(1);
    expect(disabled).not.toHaveBeenCalled();
  });

  it("keeps cached ledger rows offline and reconciles the edit once on reconnect", async () => {
    const table = await edit();
    onlineManager.setOnline(false);
    try {
      notifyWorkspaceWrite(client, "PATCH", `${API.vouchers.root.path}/42`, new Response(null, { status: 204 }));
      await back();
      expect(screen.getByText("Voucher 42 = 500")).toBeTruthy();
      expect(screen.getByText("Balance 520")).toBeTruthy();
      expect(rows).toHaveBeenCalledTimes(1);
      expect(total).toHaveBeenCalledTimes(1);
      act(() => onlineManager.setOnline(true));
      await screen.findByText("Voucher 42 = 700");
      await screen.findByText("Balance 720");
      expect(rows).toHaveBeenCalledTimes(2);
      expect(total).toHaveBeenCalledTimes(2);
      expect(catalog).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("table")).toBe(table);
      expect([table.scrollTop, table.scrollLeft]).toEqual([320, 81]);
      expect(screen.getByDisplayValue("invoice")).toBeTruthy();
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("handles a successful voucher edit before any realtime echo", async () => {
    await edit();
    const path = `${API.vouchers.root.path}/42`;
    notifyWorkspaceWrite(client, "PATCH", path, new Response(null, { status: 204 }));
    expect(rows).toHaveBeenCalledTimes(1);
    await back();
    await screen.findByText("Voucher 42 = 700");
    await screen.findByText("Balance 720");
    expect(catalog).toHaveBeenCalledTimes(1);
  });

  it("prevents a read started before the save from overwriting the new balance", async () => {
    await edit();
    let finish!: (value: number) => void;
    total.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const pending = client.refetchQueries({ queryKey: totalKey });
    notifyWorkspaceWrite(client, "PATCH", `${API.vouchers.root.path}/42`, new Response());
    finish(520);
    await pending;
    await back();
    await screen.findByText("Balance 720");
    expect(total).toHaveBeenCalledTimes(3);
  });

  it("does not refresh for failed, pending or read-only requests", async () => {
    await edit();
    const path = `${API.vouchers.root.path}/42`;
    notifyWorkspaceWrite(client, "PUT", path, new Response(null, { status: 409 }));
    notifyWorkspaceWrite(client, "POST", path, new Response(null, { status: 202 }));
    notifyWorkspaceWrite(client, "GET", path, new Response());
    await back();
    expect(rows).toHaveBeenCalledTimes(1);
    expect(total).toHaveBeenCalledTimes(1);
  });

  it("keeps the old table visible until the response arrives", async () => {
    const table = await edit();
    let finish!: (data: Awaited<ReturnType<typeof rows>>) => void;
    rows.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    await client.invalidateQueries({ queryKey: ledgerKey });
    await back();
    await waitFor(() => expect(rows).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Voucher 42 = 500")).toBeTruthy();
    expect(screen.queryByText("Loading")).toBeNull();
    finish([{ id: 42, amount: 700 }]);
    await screen.findByText("Voucher 42 = 700");
    expect(screen.getByTestId("table")).toBe(table);
  });

  it("rejects deferred refresh work from an earlier company session", async () => {
    await edit();
    await client.invalidateQueries({ queryKey: ledgerKey });
    activateCompanyCacheScope(8);
    await back();
    expect(rows).toHaveBeenCalledTimes(1);
  });

  it("uses a directly patched response without a second request", async () => {
    await edit();
    client.setQueryData(ledgerKey, [{ id: 42, amount: 700 }]);
    client.setQueryData(totalKey, 720);
    await back();
    await screen.findByText("Balance 720");
    expect(screen.getByText("Voucher 42 = 700")).toBeTruthy();
    expect(rows).toHaveBeenCalledTimes(1);
    expect(total).toHaveBeenCalledTimes(1);
  });
});
