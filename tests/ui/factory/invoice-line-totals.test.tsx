/**
 * Factory invoice lines: filters live in the column headers on a desktop and in a
 * toolbar on a phone, and the totals row adds up only the lines that match.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { openDetail } from "./invoices/invoiceDetailPage";
import type { RenderedPage } from "../pageHarness";
import { emulateViewport } from "../viewport";

const FIELDS = ["article", "name", "quantity", "weightPerBale", "weight"];
const menuId = (surface: "desktop" | "mobile", field: string) => `factory-invoice-lines-${surface}-${field}`;

/** The filled cells of the totals row. */
function totals() {
  const cells = within(screen.getByTestId("invoice-line-totals")).getAllByRole("cell");
  return cells.map((cell) => cell.textContent).filter(Boolean);
}

/** Leave only `name` ticked in the bale name filter, or nothing at all. */
async function keepOnly(page: RenderedPage, surface: "desktop" | "mobile", name?: string) {
  await page.user.click(screen.getByTestId(menuId(surface, "name")));
  const picker = await screen.findByRole("dialog");
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  if (name) await page.user.click(await within(picker).findByRole("checkbox", { name }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
  await screen.findByTestId("factory-invoice-lines-filtered");
}

it("puts all five desktop menus in the header and sums invoice lines", async () => {
  openDetail({ user: { role: "Admin" } });
  const footer = await screen.findByTestId("invoice-line-totals");
  const header = footer.closest("table")?.querySelector("thead");
  for (const field of FIELDS) expect(header).toContainElement(screen.getByTestId(menuId("desktop", field)));
  expect(screen.queryByTestId("factory-invoice-lines-filters")).toBeNull();
  expect(totals()).toEqual(["Total", "5", "235.5", "250"]);
});

it("totals only matching lines and handles zero results", async () => {
  const page = openDetail({ user: { role: "Admin" } });
  await screen.findByTestId("invoice-line-totals");
  await keepOnly(page, "desktop", "Alpha Bale");
  await waitFor(() => expect(totals()).toEqual(["Total", "2", "100.5", "120"]));
  await keepOnly(page, "desktop");
  await waitFor(() => expect(totals()).toEqual(["Total", "0", "0", "0"]));
});

it("keeps phone controls available and hides restricted prices", async () => {
  emulateViewport(390);
  const page = openDetail({
    factoryAccess: {
      fullAccess: false,
      hasFactoryAccess: true,
      hiddenCostFields: [],
      hideAllCosts: false,
      companyId: 1,
      pageKeys: [],
    },
  });
  await screen.findByTestId("invoice-line-totals");
  for (const field of FIELDS) {
    expect(screen.getByTestId("factory-invoice-lines-filters")).toContainElement(
      screen.getByTestId(menuId("mobile", field))
    );
    expect(screen.queryByTestId(menuId("desktop", field))).toBeNull();
  }
  await keepOnly(page, "mobile", "Alpha Bale");
  await waitFor(() => expect(totals()).toEqual(["Total", "2", "100.5"]));
});
