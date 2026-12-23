/** The screens shown instead of the app: Factory access refused, and an order that belongs to another company. */
import type { ReactElement } from "react";
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FactoryAccessRecovery } from "@/app/FactoryAccessRecovery";
import { RetailOrderCompanySwitch } from "@/app/RetailOrderCompanySwitch";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { renderPage } from "./pageHarness";
import { buildSession } from "./pageHarnessSession";

const company = (over: Partial<Company>): Company => ({ ...buildSession().company, ...over });

function open(ui: ReactElement, companies: Company[], selectCompany: () => Promise<boolean>) {
  return renderPage(
    <CompanyContext.Provider
      value={{
        selectedCompany: companies[0],
        companies,
        isLoading: false,
        isCheckingCompanySession: false,
        error: null,
        selectCompany,
      }}
    >
      {ui}
    </CompanyContext.Provider>,
    { route: "/orders" }
  );
}

describe("Factory access refused", () => {
  it("checks again, reports a failure, switches company and signs out", async () => {
    const onRetry = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error("down")).mockResolvedValue();
    const onLogout = vi.fn<() => Promise<void>>().mockResolvedValue();
    const selectCompany = vi.fn<() => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValue(true);
    const page = open(
      <FactoryAccessRecovery onRetry={onRetry} onLogout={onLogout} />,
      [
        company({ id: 1, name: "HMD Factory" }),
        company({ id: 2, name: "Second Co" }),
        company({ id: 3, name: "Closed", active: false }),
      ],
      selectCompany
    );
    expect(screen.getByText("HMD Factory")).toBeInTheDocument();
    expect(screen.queryByText("Closed")).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Check access again" }));
    expect(await screen.findByText(/The action could not be completed/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Check access again" }));
    await waitFor(() => expect(screen.queryByText(/The action could not be completed/)).not.toBeInTheDocument());
    await page.user.click(screen.getByRole("button", { name: "Second Co" }));
    expect(await screen.findByText(/Could not switch company/)).toBeInTheDocument();
    expect(page.path()).toBe("/orders");
    await page.user.click(screen.getByRole("button", { name: "Second Co" }));
    await waitFor(() => expect(page.path()).toBe("/"));
    await page.user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });
});

describe("Order from another company", () => {
  const shop = company({ id: 4, name: "Shop", companyType: "retail", role: "Owner" });
  const order = <RetailOrderCompanySwitch order={{ id: "o-1", companyId: 4 }} />;

  it("asks before switching to the order's company", async () => {
    const selectCompany = vi
      .fn<() => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue(true);
    const page = open(order, [company({ id: 1 }), shop], selectCompany);
    for (let attempt = 0; attempt < 2; attempt++) {
      await page.user.click(screen.getByRole("button", { name: "Open order" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Could not switch workspace");
    }
    await page.user.click(screen.getByRole("button", { name: "Open order" }));
    await waitFor(() => expect(page.path()).toContain("o-1"));
  });

  it("does not offer a company where the user cannot review orders", async () => {
    const page = open(order, [company({ id: 1 }), { ...shop, role: "Viewer" }], async () => true);
    expect(screen.getByRole("alert")).toHaveTextContent("You do not have access");
    await page.user.click(screen.getByRole("button", { name: "Back to ERP" }));
    expect(page.path()).toBe("/");
  });
});
