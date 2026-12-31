import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FailedLoadBanner } from "@/components/FailedLoadBanner";
import { globalQueryCache } from "@/lib/globalQueryCache";
import { installQueryErrorReadTracking } from "@/lib/queryErrorSurface";

installQueryErrorReadTracking();
const client = new QueryClient({ queryCache: globalQueryCache, defaultOptions: { queries: { retry: false } } });

function Rows({ load, ownError = false }: { load: () => Promise<string[]>; ownError?: boolean }) {
  const query = useQuery({ queryKey: ["rows"], queryFn: load });
  if (ownError && query.isError) return <p>Own message</p>;
  return <p>{query.data?.join(", ") ?? "No records"}</p>;
}

function show(load: () => Promise<string[]>, ownError = false) {
  return render(
    <QueryClientProvider client={client}>
      <FailedLoadBanner />
      <Rows load={load} ownError={ownError} />
    </QueryClientProvider>
  );
}

const failure = (status: number) => Object.assign(new Error("Failed"), { status });

describe("FailedLoadBanner", () => {
  afterEach(() => act(() => client.clear()));

  it("stays while a list could not be loaded and goes away once it is", async () => {
    let broken = true;
    show(async () => {
      if (broken) throw failure(500);
      return ["Bale 1"];
    });
    expect(await screen.findByTestId("failed-load-banner")).toHaveTextContent("could not be loaded");
    expect(screen.getByText("No records")).toBeInTheDocument();

    broken = false;
    fireEvent.click(screen.getByTestId("button-load-again"));
    expect(await screen.findByText("Bale 1")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("failed-load-banner")).toBeNull());
  });

  it("stops reporting and retrying a closed panel while its observer stays mounted", async () => {
    let calls = 0;
    function Panel({ open }: { open: boolean }) {
      const { data } = useQuery({
        queryKey: ["panel"],
        enabled: open,
        queryFn: async () => {
          calls++;
          throw failure(500);
        },
      });
      return <p>{String(data)}</p>;
    }
    const view = (open: boolean) => (
      <QueryClientProvider client={client}>
        <FailedLoadBanner />
        <Panel open={open} />
        <Rows load={async () => ["Ready"]} />
      </QueryClientProvider>
    );
    const page = render(view(true));
    await screen.findByTestId("failed-load-banner");
    page.rerender(view(false));
    await waitFor(() => expect(screen.queryByTestId("failed-load-banner")).toBeNull());
    expect(client.getQueryState(["panel"])?.status).toBe("error");
    expect(calls).toBe(1);
  });

  it("leaves a page that shows its own message, and a missing permission, alone", async () => {
    const own = show(async () => Promise.reject(failure(500)), true);
    expect(await screen.findByText("Own message")).toBeInTheDocument();
    expect(screen.queryByTestId("failed-load-banner")).toBeNull();
    own.unmount();
    act(() => client.clear());

    show(async () => Promise.reject(failure(403)));
    await waitFor(() => expect(globalQueryCache.getAll()[0]?.state.status).toBe("error"));
    expect(screen.queryByTestId("failed-load-banner")).toBeNull();
  });
});
