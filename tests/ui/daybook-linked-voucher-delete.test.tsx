/**
 * Daybook voucher deletion, exercised through its mutation hook: ownership is
 * re-checked at delete time, an intercompany-linked voucher is deleted in both
 * companies through the linked endpoint (never individually), a failed link
 * lookup deletes nothing, and an ordinary voucher is deleted directly.
 */
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(async () => ({ json: async () => ({}) })),
}));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));

import { useDaybookDeleteMutation } from "@/pages/daybook/useDaybookIntercompany";

const toast = vi.fn();
const setDeleteDialogOpen = vi.fn();
let linkResponse: { ok: boolean; body: unknown };

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: linkResponse.ok, json: async () => linkResponse.body }))
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function deleteVoucher(id: number) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const { result } = renderHook(
    () =>
      useDaybookDeleteMutation({
        recordChanges: { allowed: true, isCreateOnly: false, reason: null, canCreate: () => true },
        voucherToDelete: {
          id,
          voucherType: "Journal",
          voucherNumber: `J-${id}`,
          voucherDate: "2026-11-01",
          description: null,
          totalAmount: "0",
          optional: false,
          createdAt: "2026-11-01T00:00:00Z",
        },
        companyId: 4,
        refreshBalances: vi.fn(),
        toast,
        setDeleteDialogOpen,
      }),
    { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }
  );
  act(() => result.current.mutate(id));
  return result;
}

describe("Daybook voucher deletion", () => {
  it("deletes an intercompany-linked voucher in both companies through the linked endpoint", async () => {
    linkResponse = { ok: true, body: { linked: { 77: { tradeId: 5, version: 3 } } } };
    deleteVoucher(77);
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/intercompany-container-trading/daybook-linked-vouchers?ids=77",
      expect.objectContaining({ credentials: "include" })
    );
    expect(mocks.apiRequest.mock.calls).toEqual([
      [
        "POST",
        "/api/intercompany-container-trading/daybook-voucher/77/delete-linked",
        { expectedVersion: 3, confirmDeleteBothCompanies: true },
      ],
    ]);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining("deleted in both companies") })
    );
  });

  it("deletes nothing when ownership cannot be verified", async () => {
    linkResponse = { ok: false, body: {} };
    deleteVoucher(78);
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(mocks.apiRequest).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Deletion refused",
        description: "Cannot verify whether this voucher belongs to another company",
      })
    );
  });

  it("deletes an ordinary voucher directly", async () => {
    linkResponse = { ok: true, body: { linked: {} } };
    deleteVoucher(79);
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(mocks.apiRequest.mock.calls).toEqual([["DELETE", "/api/vouchers/79"]]);
  });
});
