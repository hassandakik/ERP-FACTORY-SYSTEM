import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalActiveUsersCounter } from "@/components/GlobalActiveUsersCounter";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("global active users counter", () => {
  it("shows the unique user count and opens a simple name/company list", async () => {
    const fetchSummary = vi.fn(async () =>
      Response.json([
        { name: "Sam Haddad", companyName: "Beirut" },
        { name: null, companyName: "Kinshasa" },
      ])
    );
    vi.stubGlobal("fetch", fetchSummary);
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <GlobalActiveUsersCounter viewer="admin" role="Admin" />
      </QueryClientProvider>
    );

    const button = await screen.findByRole("button", { name: "2 active users" });
    // The counter loads through the shared apiRequest layer, which sends
    // credentials; no-store caching is enforced by the server (apiNoCache
    // middleware) rather than a client fetch option.
    expect(fetchSummary).toHaveBeenCalledWith(
      "/api/user-presence?view=global-summary",
      expect.objectContaining({ credentials: "include" })
    );
    await userEvent.setup().click(button);
    const list = await screen.findByTestId("global-active-users-list");
    expect(within(list).getByText("Sam Haddad")).toBeInTheDocument();
    expect(within(list).getByText("Beirut")).toBeInTheDocument();
    expect(within(list).getByText("Name not set")).toBeInTheDocument();
    expect(within(list).getByText("Kinshasa")).toBeInTheDocument();
    expect(within(list).getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(within(list).queryByText("Username")).not.toBeInTheDocument();
    expect(within(list).queryByText("Current Page")).not.toBeInTheDocument();
  });
});
