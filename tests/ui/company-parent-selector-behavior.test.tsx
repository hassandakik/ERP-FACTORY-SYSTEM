/**
 * Company parent selector, exercised on the Companies settings tab: every
 * company type except Properties must choose a parent or explicitly choose
 * Standalone, the edited company is never offered as its own parent, editing
 * preserves the saved parent, and Standalone saves parentCompanyId: null.
 */
import React from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(async () => ({ json: async () => ({}) })),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));
vi.mock("@/pages/settings/ParentCreditAccountSelect", () => ({ ParentCreditAccountSelect: () => null }));

import { CompaniesTab } from "@/pages/settings/CompaniesTabCompaniesTab";

const company = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  code: name.slice(0, 3).toUpperCase(),
  companyType: "erp",
  active: true,
  baseCurrency: "USD",
  displayCurrency: null,
  parentCompanyId: null,
  ...extra,
});

const companies = [
  company(1, "Hadi Holding"),
  company(2, "Golden Coast", { companyType: "supplier_partner", parentCompanyId: 1 }),
  company(3, "Rentals", { companyType: "properties" }),
  company(4, "Factory One", { companyType: "factory" }),
];

function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, queryFn: () => new Promise(() => undefined) } },
  });
  client.setQueryData(["/api/companies"], companies);
  render(
    <QueryClientProvider client={client}>
      <CompaniesTab />
    </QueryClientProvider>
  );
}

async function parentOptions(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByTestId("select-parent-company"));
  const options = (await screen.findAllByRole("option")).map((option) => option.textContent ?? "");
  return options;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Company parent selector", () => {
  it("requires an explicit parent choice and offers Standalone plus every non-Properties company", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByTestId("button-add-company"));
    await user.type(screen.getByTestId("input-company-name"), "New Branch");
    await user.type(screen.getByTestId("input-company-code"), "NBR");
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /create|save/i }));
    expect(await within(dialog).findByText(/explicitly select Standalone \/ No Parent/)).toBeInTheDocument();
    expect(mocks.apiRequest).not.toHaveBeenCalled();

    const options = await parentOptions(user);
    expect(options).toEqual([
      "Standalone / No Parent",
      "Hadi Holding (HAD)",
      "Golden Coast (GOL)",
      "Factory One (FAC)",
    ]);
    await user.click(screen.getByRole("option", { name: "Standalone / No Parent" }));
    await user.click(within(dialog).getByRole("button", { name: /create|save/i }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalled());
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      "POST",
      "/api/companies",
      expect.objectContaining({ name: "New Branch", code: "NBR", parentCompanyId: null })
    );
  });

  it("keeps the saved parent when editing and never offers the edited company as its own parent", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByTestId("button-edit-company-2"));
    expect(screen.getByTestId("select-parent-company")).toHaveTextContent("Hadi Holding (HAD)");
    const options = await parentOptions(user);
    expect(options).not.toContain("Golden Coast (GOL)");
    expect(options).not.toContain("Rentals (REN)");
    await user.keyboard("{Escape}");

    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /update|save/i }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalled());
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      "PATCH",
      "/api/companies/2",
      expect.objectContaining({ parentCompanyId: 1 })
    );
  });

  it("clears an existing parent when Standalone is chosen", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByTestId("button-edit-company-2"));
    await parentOptions(user);
    await user.click(screen.getByRole("option", { name: "Standalone / No Parent" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /update|save/i }));
    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalled());
    expect(mocks.apiRequest).toHaveBeenCalledWith(
      "PATCH",
      "/api/companies/2",
      expect.objectContaining({ parentCompanyId: null })
    );
  });

  it("hides the selector for Properties companies", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByTestId("button-edit-company-3"));
    expect(screen.getByTestId("input-company-name")).toHaveValue("Rentals");
    expect(screen.queryByTestId("select-parent-company")).not.toBeInTheDocument();
  });
});
