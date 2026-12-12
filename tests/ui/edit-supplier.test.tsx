import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Route, Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import EditSupplier from "@/pages/edit-supplier/EditSupplier";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { installFakeApi } from "./fakeApi";
import { renderWithProviders } from "./helpers";

const company = {
  selectedCompany: { id: 1, companyType: "erp" } as Company,
  companies: [],
  isLoading: false,
  isCheckingCompanySession: false,
  error: null,
  selectCompany: async () => true,
};

describe("Edit Supplier", () => {
  it("renames without sending hidden supplier details or unchanged financial fields", async () => {
    const api = installFakeApi();
    api.patch("/api/suppliers/:id", { legalName: "Updated Supplier" });
    renderWithProviders(
      <CompanyContext.Provider value={company}>
        <Router hook={memoryLocation({ path: "/suppliers/58/edit" }).hook}>
          <Route path="/suppliers/:id/edit">
            <EditSupplier />
          </Route>
        </Router>
      </CompanyContext.Provider>,
      {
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
      }
    );
    const name = await screen.findByDisplayValue("Original Supplier");
    fireEvent.change(name, { target: { value: "Updated Supplier" } });
    fireEvent.click(screen.getByTestId("button-save"));
    await waitFor(() => expect(api.callsTo("PATCH", "/api/suppliers/58")).toHaveLength(1));
    expect(api.callsTo("PATCH", "/api/suppliers/58")[0].body).toEqual({ legalName: "Updated Supplier" });
    expect(api.callsTo("PATCH", "/api/suppliers/:id")).toHaveLength(1);
    for (const field of ["email", "phone", "address", "taxId", "paymentTerms"]) {
      expect(screen.queryByTestId("input-" + field)).not.toBeInTheDocument();
    }
  });
});
