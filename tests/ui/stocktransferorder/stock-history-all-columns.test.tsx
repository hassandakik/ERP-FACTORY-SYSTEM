/** Qualify each explicitly eligible field on the actual stock-history renderers.
 * Filters must not replace original financial totals or revision evidence. */
import { defined } from "@shared/defined";
import React from "react";
import { screen, within, waitFor, fireEvent } from "@testing-library/react";
import { renderPage, type RenderedPage } from "../pageHarness";
import { RevisionHistoryLines } from "@/pages/stock-transfer-order/RevisionHistoryLines";
import { YARD } from "./stoFixtures";
import { expandGroup, openOrder } from "./stoPage";

type Field = [id: string, label: string, value: string];
async function choose(page: RenderedPage, prefix: string, [id, label, value]: Field) {
  await page.user.click(await screen.findByTestId(prefix + "-desktop-" + id));
  const menu = await screen.findByRole("dialog", { name: label + " column filter" });
  await page.user.click(within(menu).getByRole("button", { name: "Deselect all" }));
  await page.user.click(await within(menu).findByRole("checkbox", { name: value }));
  await page.user.click(within(menu).getByRole("button", { name: "Apply" }));
  await waitFor(() => expect(menu).not.toBeInTheDocument());
}
async function clear(page: RenderedPage, owner: HTMLElement) {
  await page.user.click(within(owner).getByRole("button", { name: "Clear all column filters" }));
}
const jan = {
  month: 1,
  monthName: "January",
  openingQty: 0,
  openingRate: 0,
  openingValue: 0,
  inwardQty: 0,
  inwardRate: 0,
  inwardValue: 0,
  outwardQty: 0,
  outwardRate: 0,
  outwardValue: 0,
  closingQty: 0,
  closingRate: 0,
  closingValue: 0,
};
const feb = {
  month: 2,
  monthName: "February",
  openingQty: 10,
  openingRate: 20,
  openingValue: 200,
  inwardQty: 30,
  inwardRate: 25,
  inwardValue: 750,
  outwardQty: 8,
  outwardRate: 25,
  outwardValue: 200,
  closingQty: 32,
  closingRate: 23.4375,
  closingValue: 750,
};
const monthlyFields: Field[] = [
  ["month", "Month", "February"],
  ["openingQty", "Opening Qty", "10"],
  ["openingRate", "Opening Rate", "20"],
  ["openingValue", "Opening Value", "200"],
  ["inwardQty", "Stock In Qty", "30"],
  ["inwardRate", "Stock In Rate", "25"],
  ["inwardValue", "Stock In Value", "750"],
  ["outwardQty", "Stock Out Qty", "8"],
  ["outwardRate", "Stock Out Rate", "25"],
  ["outwardValue", "Stock Out Value", "200"],
  ["closingQty", "Closing Qty", "32"],
  ["closingRate", "Closing Rate", "23.4375"],
  ["closingValue", "Closing Value", "750"],
];
const transactions = [
  { type: "Transfer In", date: "2026-02-03", reference: "ST-9", qty: 20, rate: 25, value: 500 },
  { type: "Adjustment +", date: "2026-02-20", reference: "ADJ-2", qty: 10, rate: 21, value: 210 },
];
const outgoing = [
  {
    type: "Sale",
    date: "2026-02-04",
    reference: "INV-1",
    qty: 3,
    rate: 20,
    value: 60,
    sellingRate: 35,
    sellingValue: 105,
  },
  { type: "Transfer Out", date: "2026-02-09", reference: "ST-4", qty: 5, rate: 20, value: 100 },
];
const detailFields: Field[] = [
  ["type", "Type", "Transfer In"],
  ["date", "Date", "2026-02-03"],
  ["reference", "Reference", "ST-9"],
  ["qty", "Qty", "20"],
  ["rate", "Rate", "25"],
  ["value", "Value", "500"],
];
async function history(costVisible: boolean) {
  const redact = <T extends Record<string, unknown>>(row: T) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        !costVisible && /Rate$|Value$|^rate$|^value$/.test(key) ? 0 : value,
      ])
    );
  const page = openOrder({
    sources: [YARD.id],
    api: (api) =>
      api
        .get("/api/locations/:loc/stock-items/:item/monthly-summary", {
          costVisible,
          monthlyData: [redact(jan), redact(feb)],
          grandTotal: redact({ ...feb, month: 0, monthName: "Total" }),
        })
        .get("/api/locations/:loc/stock-items/:item/monthly-detail", {
          costVisible,
          inTransactions: transactions.map(redact),
          outTransactions: outgoing.map(redact),
        }),
  });
  await expandGroup(page, "Clothing");
  const grid = defined(screen.getByRole("table").parentElement, "getByRole('table').parentElement");
  fireEvent.keyDown(grid, { key: "ArrowDown" });
  fireEvent.keyDown(grid, { key: "ArrowDown" });
  fireEvent.keyDown(grid, { key: "Enter" });
  const dialog = await screen.findByRole("dialog", { name: "Stock Movement — Shirts" });
  await within(dialog).findByText("February");
  return { page, dialog };
}
it("qualifies all 13 monthly fields and all six incoming transaction fields without changing original totals", async () => {
  const { page, dialog } = await history(true);
  const total = defined(within(dialog).getByText("Total").closest("tr"), "...log).getByText('Total').closest('tr')");
  const originalTotal = total.textContent;
  for (const field of monthlyFields) {
    await choose(page, "transfer-movement-monthly", field);
    expect(within(dialog).queryByText("January")).toBeNull();
    expect(within(dialog).getByText("February")).toBeInTheDocument();
    expect(total.textContent).toBe(originalTotal);
    await clear(page, dialog);
    expect(within(dialog).getByText("January")).toBeInTheDocument();
  }
  const row = defined(within(dialog).getByText("February").closest("tr"), "...).getByText('February').closest('tr')");
  await page.user.click(within(row).getAllByRole("cell")[4]);
  const detail = await screen.findByRole("dialog", { name: /Stock In.*February/ });
  const footer = defined(
    (await within(detail).findByText(/2 transactions/)).closest("tr"),
    "...Text(/2 transactions/)).closest('tr')"
  );
  const originalDetail = footer.textContent;
  for (const field of detailFields) {
    await choose(page, "transfer-movement-detail", field);
    expect(within(detail).queryByText("ADJ-2")).toBeNull();
    expect(within(detail).getByText("ST-9")).toBeInTheDocument();
    expect(footer.textContent).toBe(originalDetail);
    await clear(page, detail);
    expect(within(detail).getByText("ADJ-2")).toBeInTheDocument();
  }
  expect(page.writes()).toEqual([]);
}, 60000);
it("qualifies all outgoing fields using sales selling values rather than purchase cost", async () => {
  const { page, dialog } = await history(true);
  const row = defined(within(dialog).getByText("February").closest("tr"), "...).getByText('February').closest('tr')");
  await page.user.click(within(row).getAllByRole("cell")[7]);
  const detail = await screen.findByRole("dialog", { name: /Stock Out.*February/ });
  const footer = defined(
    (await within(detail).findByText(/2 transactions/)).closest("tr"),
    "...Text(/2 transactions/)).closest('tr')"
  );
  const original = footer.textContent;
  expect(screen.queryByTestId("transfer-movement-detail-desktop-reference")).toBeNull();
  const fields: Field[] = [
    ["type", "Type", "Sale"],
    ["date", "Date", "2026-02-04"],
    ["qty", "Qty", "3"],
    ["rate", "Rate", "35"],
    ["value", "Value", "105"],
  ];
  for (const field of fields) {
    await choose(page, "transfer-movement-detail", field);
    expect(within(detail).queryByText("Transfer Out")).toBeNull();
    expect(within(detail).getByText("Sale")).toBeInTheDocument();
    expect(footer.textContent).toBe(original);
    await clear(page, detail);
  }
  expect(page.writes()).toEqual([]);
});
it("does not offer redacted cost facets in either stock-history dialog", async () => {
  const { page, dialog } = await history(false);
  for (const [id] of monthlyFields) {
    const control = screen.queryByTestId("transfer-movement-monthly-desktop-" + id);
    if (/Rate$|Value$/.test(id)) expect(control).toBeNull();
    else expect(control).toBeInTheDocument();
  }
  await choose(page, "transfer-movement-monthly", ["inwardQty", "Stock In Qty", "30"]);
  const row = defined(within(dialog).getByText("February").closest("tr"), "...).getByText('February').closest('tr')");
  await page.user.click(within(row).getAllByRole("cell")[4]);
  const detail = await screen.findByRole("dialog", { name: /Stock In.*February/ });
  await within(detail).findByText("ST-9");
  for (const [id] of detailFields) {
    const control = screen.queryByTestId("transfer-movement-detail-desktop-" + id);
    if (id === "rate" || id === "value") expect(control).toBeNull();
    else expect(control).toBeInTheDocument();
  }
  await choose(page, "transfer-movement-detail", ["qty", "Qty", "20"]);
  expect(within(detail).queryByText("ADJ-2")).toBeNull();
  expect(page.writes()).toEqual([]);
});
it("qualifies all five immutable revision fields, clears on scope change, and excludes pending editors", async () => {
  const rows = [
    { stockItemName: "Cotton", sourceLocationName: "Warehouse", originalQuantity: "10", delta: "-2", newQuantity: "8" },
    { stockItemName: "Denim", sourceLocationName: "Yard", originalQuantity: "20", delta: "3", newQuantity: "23" },
  ];
  const original = JSON.stringify(rows);
  function Harness() {
    const [scope, setScope] = React.useState("A");
    const [readOnly, setReadOnly] = React.useState(true);
    return (
      <div>
        <button onClick={() => setScope("B")}>Change revision</button>
        <button onClick={() => setReadOnly(false)}>Pending revision</button>
        <RevisionHistoryLines rows={rows} scope={scope} readOnly={readOnly} formatNumber={String} />
      </div>
    );
  }
  const page = renderPage(<Harness />);
  const fields: Field[] = [
    ["item", "Item", "Cotton"],
    ["from", "From", "Warehouse"],
    ["was", "Was", "10"],
    ["change", "Change", "-2"],
    ["now", "Now", "8"],
  ];
  for (const field of fields) {
    await choose(page, "transfer-revision-history", field);
    expect(screen.queryByText("Denim")).toBeNull();
    expect(screen.getByText("Cotton")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Clear all column filters" }));
    expect(screen.getByText("Denim")).toBeInTheDocument();
  }
  await choose(page, "transfer-revision-history", fields[0]);
  await page.user.click(screen.getByRole("button", { name: "Change revision" }));
  expect(screen.getByText("Denim")).toBeInTheDocument();
  await page.user.click(screen.getByRole("button", { name: "Pending revision" }));
  expect(screen.queryByTestId("transfer-revision-history-desktop-item")).toBeNull();
  expect(screen.getByText("Cotton")).toBeInTheDocument();
  expect(screen.getByText("Denim")).toBeInTheDocument();
  expect(JSON.stringify(rows)).toBe(original);
  expect(page.writes()).toEqual([]);
}, 60000);
