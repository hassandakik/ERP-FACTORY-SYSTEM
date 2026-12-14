import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { RetailSackContents } from "../../client/src/pages/retail/RetailSackContents";
import { activateCompanyCacheScope } from "../../client/src/lib/companyCacheScope";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: 7 } }) }));
vi.mock("@/lib/queryClient", async (load) => ({
  ...(await load<typeof import("@/lib/queryClient")>()),
  apiRequest: post,
}));
it("keeps the complete manual item name and quantities through refresh and saves the reviewed values once", async () => {
  activateCompanyCacheScope(7);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const record = { operationId: 5, status: "pending", totalCost: "200", currency: "USD", version: 3 };
  const form = (refreshing: boolean) => (
    <QueryClientProvider client={client}>
      <RetailSackContents
        companyId={7}
        disabled={false}
        refreshing={refreshing}
        record={record}
        onBusyChange={() => undefined}
      />
    </QueryClientProvider>
  );
  const ui = render(form(false));
  const name = screen.getByRole("textbox", { name: "Item name" });
  fireEvent.change(name, { target: { value: "Browser shir" } });
  ui.rerender(form(true));
  expect(name).toBeEnabled();
  fireEvent.change(name, { target: { value: "Browser shirt" } });
  fireEvent.change(screen.getByLabelText("Category"), { target: { value: "Clothing" } });
  fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "150" } });
  fireEvent.change(screen.getByLabelText("Selling price (USD)"), { target: { value: "5" } });
  const save = screen.getByRole("button", { name: "Add item" });
  expect(save).toBeDisabled();
  ui.rerender(form(false));
  expect(name).toHaveValue("Browser shirt");
  expect(save).toBeEnabled();
  post.mockResolvedValue({ json: async () => ({ version: 4 }) });
  fireEvent.click(save);
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  expect(post).toHaveBeenCalledWith(
    "POST",
    "/api/retail/sack-intake/5/contents",
    expect.objectContaining({
      expectedVersion: 3,
      source: "manual",
      lines: [expect.objectContaining({ name: "Browser shirt", quantity: 150, sellingPrice: 5 })],
    })
  );
});
