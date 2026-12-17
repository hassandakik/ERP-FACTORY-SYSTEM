import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  queryClient: { invalidateQueries: vi.fn() },
}));
vi.mock("@/lib/queryClient", () => harness);

import { DepotHistoricalRentReview } from "@/pages/erp/DepotHistoricalRentReview";

it("requires an explicit review decision and sends back the exact plan digest and input", async () => {
  harness.apiRequest.mockReset();
  const batch = { contractId: 27 };
  harness.apiRequest
    .mockResolvedValueOnce({
      json: async () => ({
        planHash: "approved-preview",
        applyEnabled: true,
        accounts: { prepaid: { id: 23, name: "Prepaid Rent" } },
        payments: [
          {
            p: { historicalCfaPerUsd: "600", fxEvidence: "Verified original sample" },
            fx: {
              type: "OWNER_ATTESTATION",
              effectiveDate: "2026-01-28",
              corroboration: { effectiveDate: "2026-01-30", recordedRate: "570" },
            },
            pricing: { settlementCfa: "5990.00", roundingResidualCfa: "10.000000000000" },
            snapshot: {
              voucher: { voucherNumber: "Synthetic source", voucherDate: "2026-01-28", totalAmount: "10.00" },
              cash: "10.00",
              target: { id: 3 },
              entries: [
                { id: 3, ledgerAccountId: 9, debitAmount: "10.00", creditAmount: "0.00", narration: "Original" },
              ],
            },
            allocations: [{ year: 2026, month: 2, cfa: "6000", bookUsd: "10.00" }],
          },
        ],
      }),
    })
    .mockResolvedValueOnce({ json: async () => ({ payments: [{}], cashMovementUsd: "0.00", newVouchers: 0 }) });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DepotHistoricalRentReview />
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByText("Depot 1: link original payments"));
  fireEvent.change(screen.getByLabelText("Reviewed batch JSON"), { target: { value: JSON.stringify(batch) } });
  fireEvent.click(screen.getByRole("button", { name: "Preview original and proposed entries" }));
  const confirm = (await screen.findByRole("button", { name: "Convert reviewed batch" })) as HTMLButtonElement;
  expect(confirm.disabled).toBe(true);
  expect(await screen.findByText("Prepaid Rent (#23)")).toBeTruthy();
  expect(screen.getByText(/Owner-attested rate for 2026-01-28/)).toHaveTextContent(
    "Later corroboration only: 2026-01-30, 570 CFA/USD."
  );
  expect(screen.getByText(/rounding residual: CFA 10\.000000000000/)).toBeTruthy();
  fireEvent.click(
    screen.getByRole("checkbox", { name: "I approve converting these four exact original payment entries." })
  );
  fireEvent.click(confirm);
  expect(await screen.findByRole("status")).toHaveTextContent("Cash change: USD 0.00. New vouchers: 0.");
  expect(harness.apiRequest).toHaveBeenLastCalledWith("POST", expect.stringMatching(/\/apply$/), {
    batch,
    confirm: true,
    approvedHash: "approved-preview",
  });
});

it("saves a review-only contract draft and offers no activation action", async () => {
  harness.apiRequest.mockReset();
  harness.apiRequest.mockResolvedValueOnce({
    json: async () => ({
      draft: {
        status: "DRAFT",
        tenantName: "Fixture lease party",
        unitId: 12,
        prepaidAccountId: 13,
        expenseAccountId: 14,
        startDate: "2026-01-28",
        rentalAmount: "750000.00",
        openingAmount: "0.00",
        currency: "CFA",
        billingPolicy: "CALENDAR_MONTH",
      },
    }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DepotHistoricalRentReview />
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByText("Depot 1: link original payments"));
  fireEvent.change(screen.getByLabelText("Tenant name"), { target: { value: "Fixture lease party" } });
  fireEvent.change(screen.getByLabelText("Depot 1 unit ID"), { target: { value: "12" } });
  fireEvent.change(screen.getByLabelText("Prepaid asset account ID"), { target: { value: "13" } });
  fireEvent.change(screen.getByLabelText("Rental expense account ID"), { target: { value: "14" } });
  fireEvent.click(screen.getByRole("button", { name: "Save review draft" }));
  expect(await screen.findByRole("status")).toHaveTextContent("DRAFT");
  expect(screen.queryByRole("button", { name: /activate|start contract/i })).toBeNull();
  expect(harness.apiRequest).toHaveBeenCalledOnce();
  expect(harness.apiRequest).toHaveBeenLastCalledWith("POST", "/api/erp/rental/admin/mali-depot-1-contract-draft", {
    tenantName: "Fixture lease party",
    unitId: 12,
    prepaidAccountId: 13,
    expenseAccountId: 14,
  });
});
