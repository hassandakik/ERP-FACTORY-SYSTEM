import { screen, within } from "@testing-library/react";
import { openOverview } from "./productionOverviewFixtures";

it("recalculates category totals and narrows products independently", async () => {
  const page = openOverview();
  await screen.findByTestId("text-production-value");
  const card = await screen.findByTestId("card-category-breakdown");
  await page.user.click(within(card).getByText("Production by Category"));
  await page.user.click(within(card).getByTestId("production-categories-desktop-category"));
  await page.user.click(await screen.findByRole("checkbox", { name: "Wipers & Garbage" }));
  await page.user.click(screen.getByRole("button", { name: "Apply" }));
  expect(await within(card).findByTestId("production-categories-filtered")).toBeInTheDocument();
  expect(card).toHaveTextContent("Totals302,700 kg$3,900");
  const summer = within(card).getByTestId("section-category-summer");
  await page.user.click(within(summer).getByRole("button", { name: /Summer/ }));
  await page.user.click(within(card).getByTestId("production-category-products-desktop-article"));
  await page.user.click(await screen.findByRole("checkbox", { name: "SUM-A" }));
  await page.user.click(screen.getByRole("button", { name: "Apply" }));
  expect(await within(card).findByTestId("production-category-products-filtered")).toBeInTheDocument();
  expect(within(card).queryByTestId("row-product-SUM-A")).toBeNull();
});
