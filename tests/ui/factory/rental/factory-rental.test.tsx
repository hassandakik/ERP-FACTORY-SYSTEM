/** Factory rentals: the three sections, who may open them, and that they read the Factory's own rentals. */
import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import FactoryRentalPayments from "@/pages/factory/rental/FactoryRentalPayments";
import FactoryRentalShops from "@/pages/factory/rental/FactoryRentalShops";
import FactoryRentalWarehouses from "@/pages/factory/rental/FactoryRentalWarehouses";
import { renderPage, type RenderPageOptions } from "../../pageHarness";

const options = (role: string): RenderPageOptions => ({
  role,
  appMode: "factory",
  company: { companyType: "factory" },
  api: (api) => api.get("/api/auth/me", { id: 1, username: "someone", role }),
});
const tabs = () => screen.queryAllByRole("tab").map((tab) => tab.textContent);

describe("factory rentals", () => {
  it("moves a developer between all three sections", async () => {
    const page = renderPage(<FactoryRentalWarehouses />, options("Developer"));
    expect(await screen.findByTestId("page-factory-rental-warehouses")).toBeVisible();
    await page.user.click(await screen.findByRole("tab", { name: "Payments" }));
    expect(page.path()).toBe("/factory/rental/payments");
    expect(tabs()).toEqual(["Warehouses", "Shops", "Payments"]);
  });

  it("keeps warehouses from an administrator", async () => {
    renderPage(<FactoryRentalPayments />, options("Admin"));
    expect(await screen.findByTestId("page-factory-rental-payments-log")).toBeVisible();
    expect(await screen.findByRole("tab", { name: "Shops" })).toBeVisible();
    expect(tabs()).toEqual(["Shops", "Payments"]);
  });

  it("reads the factory's shops", async () => {
    const page = renderPage(<FactoryRentalShops />, options("Admin"));
    expect(await screen.findByTestId("page-factory-rental-shops")).toBeVisible();
    const reads = page.api.calls.map(({ path }) => path).filter((path) => path.includes("rental"));
    expect(reads).not.toHaveLength(0);
    expect(reads.filter((path) => !path.startsWith("/api/factory/rental"))).toEqual([]);
  });
});
