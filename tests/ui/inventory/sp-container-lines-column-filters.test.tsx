/**
 * Supplier Partner container detail lines: Item Name and Qty rules hide lines
 * only. The invoice header keeps the full total and Rate/Total have no picker.
 */
import { screen, within } from "@testing-library/react";
import type { SpContainerDetail } from "@/pages/containers/types";
import { SpContainerDetailItemsTable } from "@/pages/container-detail-page/SpContainerDetailItemsTable";
import { renderPage } from "../pageHarness";

const line = (id: number, description: string, qty: string) => ({
  id,
  description,
  articleCode: `A${id}`,
  qty,
  unitRateUsd: "10",
});
const spc = {
  id: 21,
  invoiceNumber: "IN-55",
  lines: [line(1, "Cotton", "5"), line(2, "Wool", "12"), line(3, "Linen", "20")],
} as unknown as SpContainerDetail;

it("filters lines by quantity and keeps the invoice total", async () => {
  const page = renderPage(<SpContainerDetailItemsTable spc={spc} baseCostAfterDiscount={370} discountFactor={1} />, {
    route: "/containers/sp-21",
    company: { id: 4, name: "SP Co", companyType: "supplier_partner" },
  });
  expect(screen.queryByTestId("sp-container-lines-desktop-rate")).toBeNull();
  expect(screen.getByText(/370\.00/)).toBeInTheDocument();

  await page.user.click(screen.getByTestId("sp-container-lines-desktop-qty"));
  const filter = await screen.findByRole("dialog", { name: "Qty column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: "12" }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

  expect(screen.getByTestId("row-sp-line-2")).toBeInTheDocument();
  expect(screen.queryByTestId("row-sp-line-1")).toBeNull();
  expect(screen.queryByTestId("row-sp-line-3")).toBeNull();
  expect(screen.getByText(/370\.00/)).toBeInTheDocument();
});
