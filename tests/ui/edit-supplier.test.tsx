import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import EditSupplier from "@/pages/EditSupplier";
import { renderWithProviders } from "./helpers";

const { apiRequest } = vi.hoisted(() => ({
  apiRequest: vi.fn(
    async () => new Response(JSON.stringify({ legalName: "Updated Supplier" })),
  ),
}));

vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest,
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { id: 1, companyType: "erp" } }),
}));
vi.mock("wouter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wouter")>()),
  useParams: () => ({ id: "58" }),
}));

describe("Edit Supplier", () => {
  it("renames without sending hidden supplier details or unchanged financial fields", async () => {
    renderWithProviders(<EditSupplier />, {
      seedQueries: [
        [
          ["/api/suppliers/58"],
          {
            code: "PCT-SUP-13",
            legalName: "Original Supplier",
            email: "",
            phone: "123",
            address: "Saved address",
            taxId: "TAX-1",
            paymentTerms: "Net 30",
            openingBalance: "515098.65",
            stockGroupId: null,
            active: true,
          },
        ],
        [["/api/stock-groups", 1], []],
      ],
    });
    const name = await screen.findByDisplayValue("Original Supplier");
    fireEvent.change(name, { target: { value: "Updated Supplier" } });
    fireEvent.click(screen.getByTestId("button-save"));
    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith("PATCH", "/api/suppliers/58", {
        legalName: "Updated Supplier",
      }),
    );
    for (const field of [
      "email",
      "phone",
      "address",
      "taxId",
      "paymentTerms",
    ]) {
      expect(screen.queryByTestId("input-" + field)).not.toBeInTheDocument();
    }
  });
});
