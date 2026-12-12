import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithTestUsdCurrency as render } from "./testCurrencyProvider";
import { ReceiveRepaymentDialog } from "@/pages/factory/factoryadvancestab/dialogs/ReceiveRepaymentDialog";
import type { AdvanceRecord } from "@/pages/factory/factoryadvancestab/types";

const { apiRequest, toast } = vi.hoisted(() => ({ apiRequest: vi.fn(), toast: vi.fn() }));
vi.mock("@/lib/queryClient", () => ({ apiRequest, queryClient: { invalidateQueries: vi.fn() } }));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: 21 } }) }));
vi.mock("@/hooks/useExistingRecordChangeAccess", () => ({ useExistingRecordChangeAccess: () => ({ allowed: true }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/hooks/use-admin-override", () => ({
  useAdminOverride: () => ({ wrapAdminAction: (action: () => void) => action(), AdminDialog: null }),
}));

test.each(["manual_repayment", "salary_deduction"])(
  "receives a partial cash repayment for a %s advance",
  async (repaymentType) => {
    const advance: AdvanceRecord = {
      id: 11,
      companyId: 21,
      workerId: 31,
      advanceDate: "2025-06-15",
      amount: "120.00",
      remainingBalance: "45.00",
      cashAccountId: null,
      notes: null,
      fullyPaid: false,
      repaymentType,
      createdAt: "2025-06-15",
      workerName: "Worker A",
    };
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(
      ["/api/factory/cash-accounts?advanceReceipt=true", 21],
      [{ id: 71, name: "Office Cash", code: "101" }]
    );
    apiRequest.mockResolvedValue(new Response(JSON.stringify({ voucherNumber: "RECEIPT-REPAY-88-1" })));
    const onClose = vi.fn();
    render(
      <QueryClientProvider client={client}>
        <ReceiveRepaymentDialog advance={advance} onClose={onClose} />
      </QueryClientProvider>
    );

    const submit = screen.getByRole("button", { name: "Post Receipt" });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Amount received (USD)"), { target: { value: "15.25" } });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByTestId("select-repay-cash-account"));
    fireEvent.click(await screen.findByText("Office Cash"));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2025-06-16" } });
    expect(submit).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Amount received (USD)"), { target: { value: "45.01" } });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Amount received (USD)"), { target: { value: "15.25" } });
    fireEvent.click(submit);
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(apiRequest).toHaveBeenLastCalledWith("POST", "/api/factory/advances/11/repayments", {
      amount: "15.25",
      cashAccountId: 71,
      repaymentDate: "2025-06-16",
      requireReceipt: true,
      notes: undefined,
    });
    expect(toast).toHaveBeenCalledWith({
      title: "Repayment recorded",
      description: "Receipt voucher RECEIPT-REPAY-88-1",
    });
  }
);
