import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLocation, useSearch } from "wouter";
import { WorkspaceRouteBoundary } from "@/components/ui/workspace-route-boundary";
import { getWorkspaceHistoryEntryKey } from "@/lib/erp-navigation-history";
import { readViewField } from "@/lib/workspace-memory";
import { useAppNavigation } from "./useAppNavigation";
import { useHistoryViewState } from "@/hooks/use-history-view-state";
import { useWorkspaceNavigationHistory } from "./useWorkspaceNavigationHistory";
import { defined } from "@shared/defined";

const load = vi.fn(async () => "Loaded inventory");
const keys = vi.fn();
const activeEffects = new Map<string, number>();
let client: QueryClient;

function Inventory() {
  const [path] = useLocation();
  const search = useSearch();
  const [filter, setFilter] = useHistoryViewState("filter", "");
  const [page, setPage] = useHistoryViewState("page", 1);
  const [selected, setSelected] = useHistoryViewState("selected", false);
  const [expanded, setExpanded] = useHistoryViewState("expanded", false);
  const { data } = useQuery({ queryKey: ["inventory"], queryFn: load });
  useEffect(() => {
    activeEffects.set(path, (activeEffects.get(path) ?? 0) + 1);
    return () => {
      const remaining = (activeEffects.get(path) ?? 1) - 1;
      if (remaining > 0) activeEffects.set(path, remaining);
      else activeEffects.delete(path);
    };
  }, [path]);
  useEffect(() => {
    const handler = () => keys(path);
    window.addEventListener("keyup", handler);
    return () => window.removeEventListener("keyup", handler);
  }, [path]);
  return (
    <>
      <span>
        {path} {search}
      </span>
      <span>{data}</span>
      <input aria-label="Filter" value={filter} onChange={(event) => setFilter(event.target.value)} />
      <button onClick={() => setPage((current) => current + 1)}>Page {page}</button>
      <button aria-label="Toggle details" onClick={() => setExpanded((current) => !current)}>
        Toggle details
      </button>
      <div data-table-scroll-region="inventory" data-testid="grid">
        <input
          type="checkbox"
          aria-label="Select row"
          checked={selected}
          onChange={(event) => setSelected(event.target.checked)}
        />
        <details open={expanded}>
          <summary>Details</summary>Row
        </details>
      </div>
    </>
  );
}

function Workspace({ company = 7 }: { company?: number }) {
  const [path] = useLocation();
  useWorkspaceNavigationHistory(path, { id: 1, role: "Owner" }, { id: company });
  const { showLeaveConfirm, handleConfirmLeave } = useAppNavigation();
  return (
    <QueryClientProvider client={client}>
      {showLeaveConfirm && <button onClick={handleConfirmLeave}>Discard changes</button>}
      <main id="main-content" tabIndex={-1}>
        <WorkspaceRouteBoundary resetKey={path} loadingTitle="Loading" loadingDescription="Pending">
          <Inventory key={path} />
        </WorkspaceRouteBoundary>
      </main>
    </QueryClientProvider>
  );
}

function push(url: string) {
  act(() => history.pushState({}, "", url));
}

async function traverse(forward = false) {
  await act(async () => {
    const popped = new Promise<void>((resolve) => window.addEventListener("popstate", () => resolve(), { once: true }));
    if (forward) history.forward();
    else fireEvent.keyDown(document, { key: "Escape" });
    await popped;
  });
}

beforeEach(() => {
  history.replaceState({}, "", "/stock?group=EG");
  client = new QueryClient({ defaultOptions: { queries: { refetchOnMount: false } } });
  activeEffects.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete window.__escBackGuard;
  client.clear();
  vi.clearAllMocks();
});

describe("retained workspace visits", () => {
  it("restores the same controls, loaded data and nested offsets on consecutive Escape presses", async () => {
    render(<Workspace />);
    await screen.findByText("Loaded inventory");
    const main = screen.getByRole("main");
    const grid = screen.getByTestId("grid");
    fireEvent.change(screen.getByLabelText("Filter"), { target: { value: "cotton" } });
    fireEvent.click(screen.getByText("Page 1"));
    fireEvent.click(screen.getByLabelText("Select row"));
    fireEvent.click(screen.getByLabelText("Toggle details"));
    main.scrollTop = 742;
    main.scrollLeft = 31;
    grid.scrollTop = 88;
    grid.scrollLeft = 602;
    push("/stock/10");
    expect(grid.isConnected).toBe(false);
    expect(main.scrollTop).toBe(0);
    main.scrollTop = 510;
    push("/voucher/2");
    fireEvent.keyUp(window, { key: "a" });
    expect(keys.mock.calls).toEqual([["/voucher/2"]]);
    await traverse();
    expect(main.scrollTop).toBe(510);
    await traverse();
    expect(screen.getByTestId("grid")).toBe(grid);
    expect([main.scrollTop, main.scrollLeft, grid.scrollTop, grid.scrollLeft]).toEqual([742, 31, 88, 602]);
    expect(screen.getByDisplayValue("cotton")).toBeTruthy();
    expect(screen.getByText("Page 2")).toBeTruthy();
    expect(defined(grid.querySelector("details"), "details").open).toBe(true);
    expect(defined(grid.querySelector("input"), "input").checked).toBe(true);
    expect(screen.getByText("Loaded inventory")).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("restores the latest nested position on Forward after two Escape presses", async () => {
    render(<Workspace />);
    await screen.findByText("Loaded inventory");
    push("/stock/10");
    const grid = screen.getByTestId("grid");
    grid.scrollTop = 240;
    push("/voucher/2");
    await traverse();
    grid.scrollTop = 222;
    grid.scrollLeft = 77;
    await traverse();
    grid.scrollTop = 0;
    grid.scrollLeft = 0;
    await traverse(true);
    expect(screen.getByTestId("grid")).toBe(grid);
    expect([grid.scrollTop, grid.scrollLeft]).toEqual([222, 77]);
  });

  it("isolates identical URLs and query-only navigation and restores Forward", async () => {
    render(<Workspace />);
    await screen.findByText("Loaded inventory");
    const first = screen.getByTestId("grid");
    push("/stock?group=EG");
    const second = screen.getByTestId("grid");
    expect(second).not.toBe(first);
    push("/stock?group=MJS");
    expect(screen.getByText("/stock group=MJS")).toBeTruthy();
    await traverse();
    expect(screen.getByTestId("grid")).toBe(second);
    await traverse();
    expect(screen.getByTestId("grid")).toBe(first);
    await traverse(true);
    expect(screen.getByTestId("grid")).toBe(second);
  });

  it("does not recover an explicitly discarded form on Forward", async () => {
    render(<Workspace />);
    await screen.findByText("Loaded inventory");
    push("/edit/2");
    fireEvent.change(screen.getByLabelText("Filter"), { target: { value: "discarded" } });
    const grid = screen.getByTestId("grid");
    fireEvent.click(screen.getByLabelText("Select row"));
    window.__escBackGuard = () => true;
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByTestId("grid")).toBe(grid);
    await act(async () => {
      const popped = new Promise<void>((resolve) =>
        window.addEventListener("popstate", () => resolve(), { once: true })
      );
      fireEvent.click(screen.getByText("Discard changes"));
      await popped;
    });
    await traverse(true);
    expect(screen.getByTestId("grid")).not.toBe(grid);
    expect(screen.queryByDisplayValue("discarded")).toBeNull();
    expect(defined(screen.getByTestId("grid").querySelector("input"), "input").checked).toBe(false);
  });

  it("rebuilds an evicted page using the saved history fields", async () => {
    render(<Workspace />);
    await screen.findByText("Loaded inventory");
    const original = screen.getByTestId("grid");
    fireEvent.change(screen.getByLabelText("Filter"), { target: { value: "EG" } });
    const main = screen.getByRole("main");
    main.scrollTop = 314;
    fireEvent.click(screen.getByText("Page 1"));
    fireEvent.click(screen.getByLabelText("Select row"));
    fireEvent.click(screen.getByLabelText("Toggle details"));
    for (let i = 1; i <= 8; i++) push("/stock/" + i);
    for (let i = 1; i <= 8; i++) await traverse();
    expect(screen.getByTestId("grid")).not.toBe(original);
    expect(screen.getByDisplayValue("EG")).toBeTruthy();
    expect(screen.getByText("Page 2")).toBeTruthy();
    expect(defined(screen.getByTestId("grid").querySelector("input"), "input").checked).toBe(true);
    expect(defined(screen.getByTestId("grid").querySelector("details"), "details").open).toBe(true);
    await waitFor(() => expect(main.scrollTop).toBe(314));
  });

  it("pauses hidden page effects and resumes them when that visit becomes active again", async () => {
    render(<Workspace />);
    await screen.findByText("Loaded inventory");
    expect(activeEffects.get("/stock")).toBe(1);
    push("/stock/1");
    expect(activeEffects.has("/stock")).toBe(false);
    expect(activeEffects.get("/stock/1")).toBe(1);
    await traverse();
    expect(activeEffects.get("/stock")).toBe(1);
    expect(activeEffects.has("/stock/1")).toBe(false);
  });

  it("clears retained page fields and unmounts parked pages on logout", async () => {
    const view = render(<Workspace />);
    await screen.findByText("Loaded inventory");
    fireEvent.change(screen.getByLabelText("Filter"), { target: { value: "logout-only" } });
    const key = getWorkspaceHistoryEntryKey() + ":filter";
    expect(readViewField(key, null)).toBe("logout-only");
    push("/stock/1");
    const active = screen.getByTestId("grid");
    view.unmount();
    expect(readViewField(key, null)).toBeNull();
    expect(getWorkspaceHistoryEntryKey()).toBeNull();
    expect(active.isConnected).toBe(false);
    expect(activeEffects.size).toBe(0);
  });

  it("clears retained controls on a company change", async () => {
    const { rerender } = render(<Workspace />);
    await screen.findByText("Loaded inventory");
    const first = screen.getByTestId("grid");
    push("/stock/10");
    const key = getWorkspaceHistoryEntryKey() + ":filter";
    expect(readViewField(key, null)).toBe("");
    rerender(<Workspace company={8} />);
    expect(readViewField(key, null)).toBeNull();
    push("/stock?group=EG");
    expect(screen.getByTestId("grid")).not.toBe(first);
    expect(first.isConnected).toBe(false);
  });

  it("releases parked pages under pressure, preserving the active controls and fallback filter", async () => {
    render(<Workspace />);
    await screen.findByText("Loaded inventory");
    const old = screen.getByTestId("grid");
    fireEvent.change(screen.getByLabelText("Filter"), { target: { value: "retained" } });
    push("/stock/1");
    const active = screen.getByTestId("grid");
    fireEvent.click(screen.getByLabelText("Select row"));
    act(() => window.dispatchEvent(new Event("memorypressure")));
    expect(screen.getByTestId("grid")).toBe(active);
    expect(defined(active.querySelector("input"), "input").checked).toBe(true);
    await traverse();
    expect(screen.getByTestId("grid")).not.toBe(old);
    expect(screen.getByDisplayValue("retained")).toBeTruthy();
  });

  it("drops an oversized detached table when navigating away", async () => {
    render(<Workspace />);
    await screen.findByText("Loaded inventory");
    const old = screen.getByTestId("grid");
    const table = document.createElement("table");
    table.innerHTML = "<tr><td>item</td></tr>".repeat(5001);
    old.appendChild(table);
    Object.defineProperty(navigator, "deviceMemory", { value: 2, configurable: true });
    try {
      push("/stock/1");
    } finally {
      Reflect.deleteProperty(navigator, "deviceMemory");
    }
    await traverse();
    expect(screen.getByTestId("grid")).not.toBe(old);
  });

  it("keeps the most recent previous visit after five minutes in the background", async () => {
    render(<Workspace />);
    await screen.findByText("Loaded inventory");
    const first = screen.getByTestId("grid");
    push("/stock/1");
    const second = screen.getByTestId("grid");
    push("/stock/2");
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    act(() => vi.advanceTimersByTime(300000));
    vi.useRealTimers();
    await traverse();
    expect(screen.getByTestId("grid")).toBe(second);
    await traverse();
    expect(screen.getByTestId("grid")).not.toBe(first);
  });

  it("keeps only the active and immediately previous visit when the page freezes", async () => {
    render(<Workspace />);
    await screen.findByText("Loaded inventory");
    const first = screen.getByTestId("grid");
    push("/stock/1");
    const second = screen.getByTestId("grid");
    push("/stock/2");

    act(() => document.dispatchEvent(new Event("freeze")));

    await traverse();
    expect(screen.getByTestId("grid")).toBe(second);
    await traverse();
    expect(screen.getByTestId("grid")).not.toBe(first);
  });

  it("frees replaced forward history without dropping the page that opened the new branch", async () => {
    render(<Workspace />);
    await screen.findByText("Loaded inventory");
    const first = screen.getByTestId("grid");
    push("/stock/1");
    const key = getWorkspaceHistoryEntryKey() + ":filter";
    fireEvent.change(screen.getByLabelText("Filter"), { target: { value: "old branch" } });
    await traverse();
    expect(readViewField(key, null)).toBe("old branch");
    push("/stock/2");
    expect(readViewField(key, null)).toBeNull();
    await traverse();
    expect(screen.getByTestId("grid")).toBe(first);
  });
});
