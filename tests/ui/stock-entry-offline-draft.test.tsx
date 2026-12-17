/**
 * Saving a Stock Entry cart as an offline review draft, in a build with Offline
 * mode switched on. The flag is read when its module loads, so the test stubs
 * the build variable and loads a fresh copy of the hook, the providers it reads
 * and the confirm host and toaster. Until this device has prepared the signed-in
 * user for offline use, the save is refused with a visible message and the
 * cart stays exactly as entered.
 */
import type { ReactNode } from "react";
import { act, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import type { FactoryBaleProduct } from "@shared/schema";
import type { Company } from "@/contexts/CompanyContext";
import type { CartItem } from "@/pages/factory/bale-stock-entry/useStockEntryTabFormState";
import { installFakeApi } from "./fakeApi";

const company: Company = { id: 4, name: "Factory", code: "F4", active: true, companyType: "factory" };

function line(): CartItem {
  const product: Pick<FactoryBaleProduct, "id" | "name" | "articleCode"> = {
    id: 1,
    name: "PRODUCT 1",
    articleCode: "A1",
  };
  return {
    productId: 1,
    product: product as FactoryBaleProduct,
    qty: 3,
    weightPerBaleKg: 25,
    finalizedBy: null,
    overrideLogoId: null,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("refuses to save an offline draft before the device is prepared and keeps the cart", async () => {
  vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1");
  installFakeApi();
  const [
    { useStockEntryTabFormState },
    { CompanyContext },
    { ApplicationLanguageProvider },
    { ConfirmHost },
    { Toaster },
  ] = await Promise.all([
    import("@/pages/factory/bale-stock-entry/useStockEntryTabFormState"),
    import("@/contexts/CompanyContext"),
    import("@/contexts/ApplicationLanguageContext"),
    import("@/components/ConfirmHost"),
    import("@/components/ui/toaster"),
  ]);
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        queryFn: async ({ queryKey }) => (await fetch(String(queryKey[0]), { credentials: "include" })).json(),
      },
    },
  });
  function Providers({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <ApplicationLanguageProvider>
          <CompanyContext.Provider
            value={{
              selectedCompany: company,
              companies: [company],
              isLoading: false,
              isCheckingCompanySession: false,
              error: null,
              selectCompany: async () => true,
            }}
          >
            {children}
            <ConfirmHost />
            <Toaster />
          </CompanyContext.Provider>
        </ApplicationLanguageProvider>
      </QueryClientProvider>
    );
  }
  const { result } = renderHook(() => useStockEntryTabFormState(), { wrapper: Providers });

  expect(result.current.reviewDraft.available).toBe(true);
  expect(result.current.reviewDraft.canSave).toBe(false);
  act(() => {
    result.current.setCart([line()]);
    result.current.setSelectedLocationId("9");
  });
  expect(result.current.reviewDraft.canSave).toBe(true);

  act(() => result.current.reviewDraft.save());
  const prompt = await screen.findByTestId("dialog-confirm-action");
  await userEvent.click(within(prompt).getByRole("button", { name: "Confirm" }));

  expect(await screen.findByText("Draft not changed")).toBeInTheDocument();
  await waitFor(() => expect(result.current.reviewDraft.busy).toBe(false));
  expect(result.current.reviewDraft.currentDraft()).toBeNull();
  expect(result.current.cart.map((item) => [item.productId, item.qty])).toEqual([[1, 3]]);
  expect(result.current.selectedLocationId).toBe("9");
});
