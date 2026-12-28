/**
 * The totals row of the Factory invoice lines: it sums every line, follows the
 * column filters, and leaves the price out for users who may not see prices.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import type { RenderedPage } from "../pageHarness";
import { emulateViewport } from "../viewport";
import { openDetail, type OpenDetailOptions } from "./invoices/invoiceDetailPage";

const FIELDS = ["article", "name", "quantity", "weightPerBale", "weight"];
const NO_PRICES: OpenDetailOptions = {
  factoryAccess: {
    fullAccess: false,
    hasFactoryAccess: true,
    hiddenCostFields: [],
    hideAllCosts: false,
    companyId: 1,
    pageKeys: [],
  },
};

const menu = (surface: string, field: string) => screen.queryByTestId(`factory-invoice-lines-${surface}-${field}`);
const linesTable = () => screen.getByTestId("text-qty-0").closest("table");
/** The filled cells of the totals row, label first. */
const totals = () =>
  Array.from(linesTable()?.querySelectorAll("tfoot td") ?? [], (cell) => cell.textContent).filter(Boolean);

async function openNameFilter(page: RenderedPage, surface: string) {
  const button = menu(surface, "name");
  if (!button) throw new Error(`No ${surface} filter for the bale name`);
  await page.user.click(button);
  return within(await screen.findByRole("dialog"));
}

async function keepOnly(page: RenderedPage, surface: string, name: string) {
  const filter = await openNameFilter(page, surface);
  await page.user.click(filter.getByRole("button", { name: "Deselect all" }));
  await page.user.click(await filter.findByRole("checkbox", { name }));
  await page.user.click(filter.getByRole("button", { name: "Apply" }));
  await screen.findByTestId("factory-invoice-lines-filtered");
}

it("puts all five filters in the desktop header and totals every line", async () => {
  openDetail();
  await screen.findByTestId("text-qty-0");
  for (const field of FIELDS) {
    expect(menu("desktop", field)?.closest("thead")).toBe(linesTable()?.tHead);
    expect(menu("mobile", field)).toBeNull();
  }
  expect(totals()).toEqual(["Total", "5", "235.5", "250"]);
});

it("totals only the lines a filter keeps", async () => {
  const page = openDetail();
  await screen.findByTestId("text-qty-0");
  await keepOnly(page, "desktop", "Alpha Bale");
  expect(totals()).toEqual(["Total", "2", "100.5", "120"]);

  await page.user.click(screen.getByRole("button", { name: /clear filters/i }));
  await waitFor(() => expect(totals()).toEqual(["Total", "5", "235.5", "250"]));
});

it("keeps the filters on a phone and leaves out prices the user may not see", async () => {
  emulateViewport(390);
  const page = openDetail(NO_PRICES);
  await screen.findByTestId("text-qty-0");
  for (const field of FIELDS) {
    expect(menu("mobile", field)).toBeInTheDocument();
    expect(menu("desktop", field)).toBeNull();
  }
  await keepOnly(page, "mobile", "Alpha Bale");
  expect(totals()).toEqual(["Total", "2", "100.5"]);
});

it("totals to zero when no line matches", async () => {
  const page = openDetail();
  await screen.findByTestId("text-qty-0");
  const filter = await openNameFilter(page, "desktop");
  await page.user.click(filter.getByText("Filter by condition"));
  await page.user.selectOptions(filter.getByLabelText("Condition operator"), "contains");
  await page.user.type(filter.getByLabelText("Condition value"), "Gamma");
  await page.user.click(filter.getByRole("button", { name: "Apply condition" }));
  await screen.findByTestId("factory-invoice-lines-filtered");
  expect(totals()).toEqual(["Total", "0", "0", "0"]);
});
