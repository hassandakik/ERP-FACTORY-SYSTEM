/**
 * The global query error surface: a failed query whose screen renders nothing
 * about the failure shows one toast; queries that render their own error UI,
 * opt out with `meta.silent`, fail with 401, or fail in the background do not.
 */
import { QueryClientProvider, useQuery, type Query } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { Toaster } from "@/components/ui/toaster";
import { clearAllToasts } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { createQueryErrorSurface, type QueryErrorNotice } from "@/lib/queryErrorSurface";
import { installFakeApi, respond } from "./fakeApi";

function DataOnly({ url, silent = false }: { url: string; silent?: boolean }) {
  const { data } = useQuery<string[]>({ queryKey: [url], meta: silent ? { silent: true } : undefined });
  return <div>rows: {data?.length ?? 0}</div>;
}

function LoadingThenError({ url }: { url: string }) {
  const query = useQuery<string[]>({ queryKey: [url] });
  if (query.isLoading) return <div>loading</div>;
  if (query.error) return <div>local error: {query.error.message}</div>;
  return <div>rows: {query.data?.length ?? 0}</div>;
}

function renderWithToaster(node: React.ReactNode) {
  return render(
    <QueryClientProvider client={queryClient}>
      {node}
      <Toaster />
    </QueryClientProvider>
  );
}

afterEach(() => {
  queryClient.clear();
  clearAllToasts();
});

describe("global query error surface (real query client)", () => {
  it("toasts when a query that only reads data fails", async () => {
    const api = installFakeApi();
    api.get("/api/surface-a", respond(500, { message: "Supplier list unavailable" }));
    renderWithToaster(<DataOnly url="/api/surface-a" />);
    expect(await screen.findByText("Supplier list unavailable")).toBeInTheDocument();
    expect(screen.getByText("Some data could not be loaded")).toBeInTheDocument();
  });

  it("stays quiet when the screen renders its own error, even if it read loading state first", async () => {
    const api = installFakeApi();
    api.get("/api/surface-b", respond(500, { message: "Ledger unavailable" }));
    renderWithToaster(<LoadingThenError url="/api/surface-b" />);
    expect(await screen.findByText("local error: Ledger unavailable")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(screen.queryByText("Some data could not be loaded")).not.toBeInTheDocument();
  });

  it("respects meta.silent and ignores 401s", async () => {
    const api = installFakeApi();
    api.get("/api/surface-c", respond(500, { message: "Silent failure" }));
    api.get("/api/surface-d", respond(401, { message: "Not signed in" }));
    renderWithToaster(
      <>
        <DataOnly url="/api/surface-c" silent />
        <DataOnly url="/api/surface-d" />
      </>
    );
    await waitFor(() => expect(api.callsTo("GET", "/api/surface-d")).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(screen.queryByText("Some data could not be loaded")).not.toBeInTheDocument();
  });
});

describe("createQueryErrorSurface", () => {
  function fakeQuery(hash: string, error: Error, data?: unknown) {
    return {
      queryHash: hash,
      meta: undefined,
      observers: [{ options: {} }],
      state: { status: "error", error, data },
    } as unknown as Pick<Query, "meta" | "observers" | "state" | "queryHash">;
  }

  function harness() {
    const notices: QueryErrorNotice[] = [];
    const tasks: Array<() => void> = [];
    let clock = 0;
    const surface = createQueryErrorSurface({
      notify: (notice) => notices.push(notice),
      now: () => clock,
      isOnline: () => true,
      schedule: (fn) => tasks.push(fn),
    });
    const flush = () => tasks.splice(0).forEach((fn) => fn());
    return { surface, notices, flush, advance: (ms: number) => (clock += ms) };
  }

  it("coalesces failures in one tick and de-duplicates repeated messages", () => {
    const h = harness();
    const boom = new Error("boom");
    h.surface.report(boom, fakeQuery("a", boom));
    h.surface.report(boom, fakeQuery("b", boom));
    const other = new Error("other");
    h.surface.report(other, fakeQuery("c", other));
    h.flush();
    expect(h.notices).toEqual([{ title: "2 requests could not be loaded", description: "boom · other" }]);

    const again = new Error("boom");
    h.surface.report(again, fakeQuery("d", again));
    h.flush();
    expect(h.notices).toHaveLength(1);

    h.advance(20_000);
    const later = new Error("boom");
    h.surface.report(later, fakeQuery("e", later));
    h.flush();
    expect(h.notices).toHaveLength(2);
  });

  it("ignores aborted requests and background refetch failures", () => {
    const h = harness();
    const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
    h.surface.report(abort, fakeQuery("a", abort));
    const background = new Error("refetch failed");
    h.surface.report(background, fakeQuery("b", background, ["kept rows"]));
    h.flush();
    expect(h.notices).toEqual([]);
  });
});
