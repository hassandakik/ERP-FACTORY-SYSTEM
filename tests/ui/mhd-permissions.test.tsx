import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { it, expect, afterEach, vi } from "vitest";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { MhdToolbar } from "@/pages/location-inventory/mhd/MhdToolbar";
import { DraftCell } from "@/pages/location-inventory/mhd/MhdDraftEditor";

const row = { stockItemId: 7, stockItemCode: "EG7", stockItemName: "Joggers 40KG" };
afterEach(() => localStorage.clear());
function mount(role: string, visible = true) {
  const active: Company = { id: 1, code: "LSHI", active: true, companyType: "erp", name: "Lubumbashi", role };
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        queryFn: async ({ queryKey }) => {
          const url = String(queryKey[0]);
          if (url === "/api/my-permissions") return [{ featureKey: "exp_excel", enabled: false }];
          if (url.includes("bale-products"))
            return [{ articleCode: "A7", code: "F7", companyId: 12, name: "Joggers", active: true }];
          if (url.includes("customers")) return [];
          return { sourceCompanyId: 1, items: { 7: { 1: 7 } }, sourceCodes: visible ? { 7: ["A7"] } : {} };
        },
      },
    },
  });
  render(
    <QueryClientProvider client={client}>
      <CompanyContext.Provider
        value={{
          companies: [active],
          selectedCompany: active,
          isLoading: false,
          isCheckingCompanySession: false,
          error: null,
          selectCompany: vi.fn(),
        }}
      >
        <MhdToolbar userId="abc" active={active} companies={[active]} rows={[row]}>
          <table>
            <tbody>
              <tr>
                <DraftCell row={row} />
              </tr>
            </tbody>
          </table>
        </MhdToolbar>
      </CompanyContext.Provider>
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByText("MHD View"));
}
it("keeps the comparison read-only for a view-only role", async () => {
  mount("View Only");
  await screen.findByText("1 / 1 matched");
  expect(screen.queryByLabelText("Draft name")).toBeNull();
  expect(screen.queryByLabelText(/Proforma quantity/)).toBeNull();
});
it.each([
  ["Manager", true, false],
  ["Admin", false, false],
  ["Admin", true, true],
] as const)("checks Excel and stock access for %s with visibility %s", async (role, visible, allowed) => {
  mount(role, visible);
  fireEvent.change(screen.getByLabelText(/Proforma quantity/), { target: { value: "5" } });
  fireEvent.click(screen.getByText("Review proforma"));
  const article = await screen.findByLabelText("Item code EG7");
  fireEvent.change(article, { target: { value: "A7" } });
  await screen.findByText("Joggers", { selector: "td" });
  expect(screen.getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["Item code", "Item name", "Qty"]);
  expect(screen.queryByLabelText(/price|customer|destination/i)).toBeNull();
  expect(screen.queryByText(/Enter price|USD/i)).toBeNull();
  if (role === "Manager") await screen.findByText("Excel export permission required");
  if (!visible) await screen.findByText(/verify access/);
  await waitFor(() => expect((screen.getByText("Export Excel") as HTMLButtonElement).disabled).toBe(!allowed));
});
