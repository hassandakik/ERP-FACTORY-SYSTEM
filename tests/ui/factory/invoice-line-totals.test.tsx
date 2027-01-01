/**
 * Factory invoice lines: the column menus sit in the table header (in a toolbar
 * on phones), and the total row follows the lines the filters leave on screen.
 */
import { screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { phoneViewport } from "../phoneViewport";
import type { RenderedPage } from "../pageHarness";
import { invoice, openDetail } from "./invoices/invoiceDetailPage";

const layout = phoneViewport();
const COLUMNS = ["article", "name", "quantity", "weightPerBale", "weight"];

const line = (code: string, qty: number, totalWeight: number, totalPrice: number) => ({
  articleCode: code,
  baleName: `Bale ${code}`,
  qty,
  weightPerBale: totalWeight / qty,
  totalWeight,
  pricePerBale: totalPrice / qty,
  totalPrice,
});
const order = invoice({ lines: [line("A", 1, 20, 55), line("B", 5, 95, 500)] });

/** The filled totals of the lines on screen: a table row, or a labelled card on phones. */
async function totals() {
  await screen.findAllByText("Bale A");
  const lines = screen.queryByTestId("invoice-filtered-lines") ?? document.body;
  return [...lines.querySelectorAll("tfoot td, [data-data-table-totals] dd")]
    .map((cell) => cell.textContent)
    .filter(Boolean);
}

/** Shows only the lines with these article codes. */
async function keepArticles(page: RenderedPage, surface: "desktop" | "mobile", codes: string[]) {
  await page.user.click(await screen.findByTestId(`factory-invoice-lines-${surface}-article`));
  const filter = await screen.findByRole("dialog", { name: /column filter/ });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  for (const code of codes) await page.user.click(within(filter).getByRole("checkbox", { name: code }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
}

it("puts all five menus in the desktop header and sums the invoice lines", async () => {
  openDetail({ order });

  expect(await totals()).toEqual(["Total", "6", "115", "555"]);
  for (const column of COLUMNS) {
    expect(screen.getByTestId(`factory-invoice-lines-desktop-${column}`).closest("thead")).not.toBeNull();
  }
  expect(screen.queryByTestId("factory-invoice-lines-filters")).toBeNull();
});

it("totals only the matching lines, and shows zeros when none match", async () => {
  const page = openDetail({ order });

  await keepArticles(page, "desktop", ["A"]);
  expect(await totals()).toEqual(["Total", "1", "20", "55"]);

  await keepArticles(page, "desktop", []);
  expect(await totals()).toEqual(["Total", "0", "0", "0"]);
  expect(page.writes()).toEqual([]);
});

it("keeps the menus available on phones and hides prices from users without full access", async () => {
  layout.phone = true;
  const page = openDetail({
    order,
    factoryAccess: {
      fullAccess: false,
      hasFactoryAccess: true,
      hiddenCostFields: [],
      hideAllCosts: false,
      companyId: 1,
      pageKeys: [],
    },
  });

  const toolbar = await screen.findByTestId("factory-invoice-lines-filters");
  for (const column of COLUMNS) {
    expect(within(toolbar).getByTestId(`factory-invoice-lines-mobile-${column}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`factory-invoice-lines-desktop-${column}`)).toBeNull();
  }
  await keepArticles(page, "mobile", ["A"]);
  expect(await totals()).toEqual(["1", "20"]);
});
