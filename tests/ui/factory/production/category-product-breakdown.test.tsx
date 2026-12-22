/**
 * Daily production report — bales by category: opening categories to their
 * products, column filters that re-total only what is shown, and hidden costs.
 */
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CategoryProductBreakdown } from "@/pages/factory/dailyproductionreport/components/CategoryProductBreakdown";
import { renderPage, type RenderedPage } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const product = (articleCode: string, productName: string, categoryName: string, qty: number) => ({
  articleCode,
  productName,
  categoryName,
  qty,
  totalWeightKg: qty * 50,
  costPricePerBale: 20,
  pricePerBale: 30,
  totalValue: qty * 30,
});
const products = [
  product("J1", "Blue Jeans", "Jeans", 4),
  product("J2", "Black Jeans", "Jeans", 2),
  product("S1", "Silk Blouse", "Blouse", 3),
];
const categories = [
  { categoryName: "Jeans", qty: 6, totalWeightKg: 300, totalValue: 180 },
  { categoryName: "Blouse", qty: 3, totalWeightKg: 150, totalValue: 90 },
];

function open(extra: Partial<React.ComponentProps<typeof CategoryProductBreakdown>> = {}) {
  return renderPage(
    <CategoryProductBreakdown
      categories={categories}
      products={products}
      totalBales={9}
      totalWeightKg={450}
      totalValue={270}
      {...extra}
    />,
    { appMode: "factory", axe: FACTORY_AXE }
  );
}

async function keepOnly(page: RenderedPage, testId: string, value: string) {
  await page.user.click(screen.getByTestId(testId));
  const picker = await screen.findByRole("dialog");
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(picker).getByRole("checkbox", { name: value }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
}
const totals = () => screen.getByText("Totals").parentElement;
const productRows = () => screen.queryAllByTestId(/^row-product-/).map((row) => row.dataset.testid);

describe("Production by category", () => {
  it("opens one category, then all, then collapses them", async () => {
    const page = open();
    expect(productRows()).toEqual([]);
    const jeans = within(screen.getByTestId("section-category-jeans")).getByRole("button");
    await page.user.click(jeans);
    expect(productRows()).toEqual(["row-product-J1", "row-product-J2"]);
    await page.user.click(jeans);
    expect(productRows()).toEqual([]);
    await page.user.click(screen.getByTestId("button-toggle-all-categories"));
    expect(productRows()).toHaveLength(3);
    await page.user.click(screen.getByRole("button", { name: "Collapse All" }));
    expect(productRows()).toEqual([]);
  });

  it("totals only the categories left by a column filter, and restores all of them", async () => {
    const page = open();
    expect(totals()).toHaveTextContent(/^Totals9/);
    await keepOnly(page, "production-categories-desktop-category", "Blouse");
    expect(screen.queryByTestId("section-category-jeans")).not.toBeInTheDocument();
    expect(totals()).toHaveTextContent(/^Totals3/);
    await page.user.click(within(screen.getByTestId("production-categories-filtered")).getByRole("button"));
    expect(totals()).toHaveTextContent(/^Totals9/);
  });

  it.each([
    ["quantity", "6"],
    ["weight", "300"],
    ["value", "180"],
  ])("filters categories by %s", async (field, value) => {
    const page = open();
    await keepOnly(page, `production-categories-desktop-${field}`, value);
    expect(screen.getByTestId("section-category-jeans")).toBeInTheDocument();
    expect(screen.queryByTestId("section-category-blouse")).not.toBeInTheDocument();
  });

  it.each([
    ["article", "J2"],
    ["product", "Black Jeans"],
    ["quantity", "2"],
    ["weight", "100"],
    ["value", "60"],
  ])("filters a category's products by %s", async (field, value) => {
    const page = open();
    await page.user.click(within(screen.getByTestId("section-category-jeans")).getByRole("button"));
    await keepOnly(page, `production-category-products-desktop-${field}`, value);
    expect(productRows()).toEqual(["row-product-J2"]);
  });

  it("leaves out every price when costs are hidden", async () => {
    const page = open({ hideCosts: true });
    await page.user.click(within(screen.getByTestId("section-category-jeans")).getByRole("button"));
    expect(screen.queryByTestId("production-categories-desktop-value")).not.toBeInTheDocument();
    expect(screen.queryByTestId("production-category-products-desktop-rate")).not.toBeInTheDocument();
    expect(totals()?.children).toHaveLength(3);
  });
});
