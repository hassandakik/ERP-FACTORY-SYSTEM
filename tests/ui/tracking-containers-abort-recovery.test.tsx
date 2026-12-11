/**
 * The Containers OTW boundary drops another company's container queries before
 * it mounts, and turns a request that ended in an AbortError back into a fresh
 * query (once per query) instead of leaving the tab on an error screen.
 */
import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const company = vi.hoisted(() => ({ current: { id: 7 } as { id: number } | null }));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: company.current }) }));
vi.mock("@/pages/git-containers/GITContainers", () => ({ default: () => <div data-testid="git-containers" /> }));

import TrackingContainersTab from "@/pages/tracking/TrackingContainersTab";

function abortError() {
  const error = new Error("The operation was aborted.");
  error.name = "AbortError";
  return error;
}

describe("tracking containers boundary", () => {
  it("drops another company's container queries before mounting the active company", async () => {
    const client = new QueryClient();
    client.setQueryData(["/api/git/containers", 3], ["company 3 rows"]);
    client.setQueryData(["/api/git/containers", 7], ["company 7 rows"]);
    client.setQueryData(["/api/git/containers/all", "user-1"], ["all companies"]);
    company.current = { id: 7 };

    render(
      <QueryClientProvider client={client}>
        <TrackingContainersTab />
      </QueryClientProvider>
    );
    expect(await screen.findByTestId("git-containers")).toBeInTheDocument();
    expect(client.getQueryData(["/api/git/containers", 3])).toBeUndefined();
    expect(client.getQueryData(["/api/git/containers", 7])).toEqual(["company 7 rows"]);
    expect(client.getQueryData(["/api/git/containers/all", "user-1"])).toEqual(["all companies"]);
  });

  it("resets an aborted container query once instead of leaving it in error", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    company.current = { id: 7 };
    render(
      <QueryClientProvider client={client}>
        <TrackingContainersTab />
      </QueryClientProvider>
    );
    await screen.findByTestId("git-containers");

    const queryFn = vi.fn(async () => {
      throw abortError();
    });
    await act(async () => {
      await client.fetchQuery({ queryKey: ["/api/git/containers", 7], queryFn }).catch(() => undefined);
    });
    await waitFor(() => expect(client.getQueryState(["/api/git/containers", 7])?.status).toBe("pending"));

    // A second abort of the same query is left alone, so a failing request cannot spin.
    await act(async () => {
      await client.fetchQuery({ queryKey: ["/api/git/containers", 7], queryFn }).catch(() => undefined);
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(client.getQueryState(["/api/git/containers", 7])?.status).toBe("error");

    // An ordinary failure is a real error and stays visible.
    await act(async () => {
      await client
        .fetchQuery({
          queryKey: ["/api/git/containers", 7, "other"],
          queryFn: async () => {
            throw new Error("500");
          },
        })
        .catch(() => undefined);
    });
    expect(client.getQueryState(["/api/git/containers", 7, "other"])?.status).toBe("error");
  });
});
