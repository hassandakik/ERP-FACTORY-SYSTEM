import React from "react";
import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface QueryOptionsSeen {
  queryKey?: readonly unknown[];
  enabled?: boolean;
}

const harness = vi.hoisted(() => ({
  queryOptions: [] as QueryOptionsSeen[],
}));

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQuery: (options: QueryOptionsSeen) => {
    harness.queryOptions.push(options);
    return { data: [], isFetched: true, isLoading: false };
  },
}));

vi.mock("@/lib/queryKeys", () => ({
  stockItemKeys: {
    identity: (companyId?: number) => ["/api/stock-items/light", companyId],
  },
}));

import { queryClient } from "@/lib/queryClient";
import { useVoucherQueries } from "@/pages/vouchers/useVoucherQueries";

const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

function HookHarness({ activeTab }: { activeTab: string }) {
  useVoucherQueries({
    selectedCompany: { id: 4, companyType: "trading" },
    isFactoryCompany: false,
    isPropertiesCompany: false,
    voucherIdToEdit: 90,
    accountPickersNeeded: true,
    activeTab,
    isPOS: false,
  });
  return null;
}

function optionFor(firstKey: string) {
  return harness.queryOptions.find((options) => options.queryKey?.[0] === firstKey);
}

describe("voucher stock-transfer query behavior", () => {
  beforeEach(() => {
    harness.queryOptions.length = 0;
    invalidateQueries.mockReset();
    invalidateQueries.mockResolvedValue(undefined);
  });

  it("keeps Normal Stock Transfer lightweight and refreshes the exact saved transfer state", async () => {
    render(<HookHarness activeTab="transfer" />);

    expect(optionFor("/api/bank-accounts")?.enabled).toBe(false);
    expect(optionFor("/api/ledger-accounts?profile=voucher-picker&includeHidden=true&companyId=4")?.enabled).toBe(
      false
    );
    expect(optionFor("/api/suppliers")?.enabled).toBe(false);
    expect(optionFor("/api/customers")?.enabled).toBe(false);
    expect(optionFor("/api/employees")?.enabled).toBe(false);
    expect(optionFor("/api/fixed-assets")?.enabled).toBe(false);
    expect(optionFor("/api/accounts/voucher-sidebar")?.enabled).toBe(false);
    expect(optionFor("/api/stock-items/light")?.enabled).toBe(false);
    expect(optionFor("/api/locations")?.enabled).toBe(false);
    expect(optionFor("/api/vouchers")?.enabled).toBe(false);

    await waitFor(() => {
      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: ["/api/stock-transfers", 90],
        exact: true,
        refetchType: "active",
      });
      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: ["/api/vouchers", 90],
        exact: true,
        refetchType: "active",
      });
    });
  });

  it("refreshes again when switching between Transfer Order and Normal View", async () => {
    const { rerender } = render(<HookHarness activeTab="transferorder" />);

    await waitFor(() => expect(invalidateQueries).toHaveBeenCalledTimes(2));
    invalidateQueries.mockClear();

    rerender(<HookHarness activeTab="transfer" />);

    await waitFor(() => expect(invalidateQueries).toHaveBeenCalledTimes(2));
  });
});
