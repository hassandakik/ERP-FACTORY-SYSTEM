import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { resetCsrfToken } from "@/lib/queryClient";
import { DepotHistoricalRentReview } from "@/pages/erp/DepotHistoricalRentReview";

function mockDepotResponses(...responses: unknown[]) {
  const requests = vi.fn(async (_url: string, _options: RequestInit) => {
    if (responses.length === 0) throw new Error("Unexpected Depot request");
    return Response.json(responses.shift());
  });
  vi.stubGlobal("fetch", (url: string, options: RequestInit) =>
    url === "/api/csrf-token" ? Promise.resolve(Response.json({ csrfToken: "synthetic-csrf" })) : requests(url, options)
  );
  return requests;
}

afterEach(() => {
  vi.unstubAllGlobals();
  resetCsrfToken();
});

it.each([
  { layout: "phone", width: 360 },
  { layout: "desktop", width: 1280 },
])("reviews the exact source entries and requires explicit approval on $layout", async ({ layout, width }) => {
  const batch = { contractId: 27 };
  const requests = mockDepotResponses(
    {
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
            entries: [{ id: 3, ledgerAccountId: 9, debitAmount: "10.00", creditAmount: "0.00", narration: "Original" }],
          },
          allocations: [{ year: 2026, month: 2, cfa: "6000", bookUsd: "10.00" }],
        },
      ],
    },
    { payments: [{}], cashMovementUsd: "0.00", newVouchers: 0 }
  );
  vi.stubGlobal("innerWidth", width);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DepotHistoricalRentReview />
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByText("Depot 1: link original payments"));
  fireEvent.change(screen.getByLabelText("Reviewed batch JSON"), { target: { value: JSON.stringify(batch) } });
  fireEvent.click(screen.getByRole("button", { name: "Preview original and proposed entries" }));
  const confirm = (await screen.findByRole("button", { name: "Convert reviewed batch" })) as HTMLButtonElement;
  expect(confirm).toBeDisabled();
  expect(requests).toHaveBeenCalledOnce();
  const voucherSummary = screen.getByText(/Synthetic source/);
  fireEvent.click(voucherSummary);
  if (layout === "phone") {
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("list", { name: "Entry" })).toBeVisible();
    expect(screen.getByText("Prepaid Rent (#23)").closest("dl")).toHaveTextContent("Proposed account");
    expect(screen.getByText("Original").closest("dd")?.parentElement).toHaveClass("col-span-2");
  } else {
    expect(screen.getByRole("table")).toBeVisible();
    expect(screen.getByRole("columnheader", { name: "Proposed account" })).toBeVisible();
  }
  expect(screen.getByText(/Owner-attested rate for 2026-01-28/)).toHaveTextContent(
    "Later corroboration only: 2026-01-30, 570 CFA/USD."
  );
  expect(screen.getByText(/rounding residual: CFA 10\.000000000000/)).toBeTruthy();
  fireEvent.click(
    screen.getByRole("checkbox", { name: "I approve converting these four exact original payment entries." })
  );
  fireEvent.click(confirm);
  expect(await screen.findByRole("status")).toHaveTextContent("Cash change: USD 0.00. New vouchers: 0.");
  expect(requests).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/apply$/),
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ batch, confirm: true, approvedHash: "approved-preview" }),
    })
  );
});

it("saves a review-only contract draft and offers no activation action", async () => {
  const requests = mockDepotResponses({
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
  expect(requests).toHaveBeenCalledOnce();
  expect(requests).toHaveBeenLastCalledWith(
    "/api/erp/rental/admin/mali-depot-1-contract-draft",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        tenantName: "Fixture lease party",
        unitId: 12,
        prepaidAccountId: 13,
        expenseAccountId: 14,
      }),
    })
  );
});
