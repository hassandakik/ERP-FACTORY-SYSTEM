import { defined } from "@shared/defined";
import React from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { RetailSackOffloadDialog } from "../../client/src/pages/retail/RetailSackOffloadDialog";
import { activateCompanyCacheScope } from "../../client/src/lib/companyCacheScope";
import { queryClient } from "../../client/src/lib/queryClient";

const mocks = vi.hoisted(() => ({ read: vi.fn(), confirm: vi.fn(), post: vi.fn() }));
vi.mock("../../client/src/pages/retail/useSackOperatorAccess", () => ({
  useSackOperatorAccess: () => ({ intake: true, offload: true }),
}));
vi.mock("../../client/src/pages/retail/retailInventoryTypes", () => ({ getJson: mocks.read }));
vi.mock("@/components/ConfirmHost", () => ({ confirmAction: mocks.confirm }));
vi.mock("@/lib/queryClient", async (load) => ({
  ...(await load<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.post,
}));
it("preserves destination and partial quantities entered during a preview refresh and posts them after review", async () => {
  activateCompanyCacheScope(7);
  queryClient.clear();
  const onClose = vi.fn();
  const variant = {
    variantId: 11,
    rowNumber: 2,
    barcode: "shirt",
    name: "Browser shirt",
    category: "Clothing",
    color: "Blue",
    size: "M",
    quantity: 150,
    value: "150.00",
  };
  const sack = {
    sackId: 5,
    sackReference: "SACK-5",
    version: 6,
    sourceLocationId: 1,
    destinationLocationId: null,
    originalQuantity: 150,
    originalValue: "150.00",
    remainingQuantity: 150,
    remainingValue: "150.00",
    priorQuantity: 0,
    priorValue: "0.00",
    variants: [variant],
  };
  const preview = {
    offloadAvailable: true,
    sacks: [sack],
    destinations: [
      { id: 2, name: "Shop A" },
      { id: 3, name: "Shop B" },
    ],
  };
  let finishRead: (() => void) | undefined;
  let reads = 0;
  mocks.read.mockImplementation((url: string) => {
    if (!url.includes("/preview?")) return Promise.resolve({ rows: [], nextOffset: null });
    if (++reads === 1) return Promise.resolve(preview);
    return new Promise((resolve) => {
      finishRead = () => resolve(structuredClone(preview));
    });
  });
  mocks.confirm.mockResolvedValue(true);
  mocks.post.mockResolvedValue({
    json: async () => ({
      operationId: 9,
      toLocationId: 3,
      movedQuantity: 80,
      movedValue: "80.00",
      sacks: [],
      replayed: false,
    }),
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RetailSackOffloadDialog companyId={7} sackIds={[5]} locations={[]} onClose={onClose} />
    </QueryClientProvider>
  );
  fireEvent.click(await screen.findByRole("button", { name: "Partial" }));
  const quantity = screen.getByRole("textbox", { name: "Move quantity for Browser shirt" });
  let refetch!: Promise<void>;
  act(() => {
    refetch = queryClient.invalidateQueries({ queryKey: ["retail-sack-offload-preview", 7] });
  });
  await waitFor(() => expect(finishRead).toBeDefined());
  const destination = screen.getByRole("combobox", { name: "Main destination" });
  expect(quantity).toBeEnabled();
  expect(destination).toBeEnabled();
  fireEvent.change(destination, { target: { value: "3" } });
  fireEvent.change(quantity, { target: { value: "80" } });
  const submit = screen.getByRole("button", { name: "Offload 80 pieces" });
  expect(submit).toBeDisabled();
  await act(async () => {
    defined(finishRead, "finishRead")();
    await refetch;
  });
  await waitFor(() => expect(submit).toBeEnabled());
  expect(destination).toHaveValue("3");
  expect(quantity).toHaveValue("80");
  fireEvent.click(submit);
  await waitFor(() =>
    expect(mocks.post).toHaveBeenCalledWith(
      "POST",
      "/api/retail/sack-offload",
      expect.objectContaining({
        companyId: 7,
        toLocationId: 3,
        sacks: [{ sackId: 5, expectedVersion: 6, mode: "partial", lines: [{ variantId: 11, quantity: 80 }] }],
      })
    )
  );
  expect(mocks.confirm).toHaveBeenCalledWith(
    expect.objectContaining({ description: expect.stringContaining("Move 80 pieces to Shop B.") })
  );
  const done = await screen.findByRole("button", { name: "Done" });
  await waitFor(() => expect(reads).toBe(3));
  fireEvent.click(done);
  expect(onClose).toHaveBeenCalledOnce();
  expect(mocks.post).toHaveBeenCalledOnce();
  await act(async () => defined(finishRead, "finishRead")());
});
