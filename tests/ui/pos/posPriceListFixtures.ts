/** Fake API data for the POS price list (client/src/pages/pos/POSPriceList.tsx). */
import type { FakeApi } from "../fakeApi";

export const MAIN = { id: 11, code: "MN", name: "Main" };
export const BRANCH = { id: 12, code: "BR", name: "Branch" };

export function priceRow(stockItemId: number, name: string, overrides: Record<string, unknown> = {}) {
  return {
    stockItemId,
    code: `A${stockItemId}`,
    name,
    stockGroupName: "Clothes",
    sellingPrice: "20",
    baseSellingPrice: "18",
    hasCustomPrice: true,
    quantity: "5",
    costPrice: "10",
    offloadingCost: "2.5",
    highestPriceSold: "24",
    lowestPriceSold: "19",
    qtySold: "7",
    ...overrides,
  };
}

export const BLUE = priceRow(101, "Blue Shirt");
export const RED = priceRow(102, "Red Shirt", {
  sellingPrice: null,
  baseSellingPrice: null,
  hasCustomPrice: false,
  quantity: "3",
});

export const MASTERS = {
  masters: [
    { id: MAIN.id, name: MAIN.name },
    { id: BRANCH.id, name: BRANCH.name },
  ],
  items: [
    { ...BLUE, masterPrices: { [MAIN.id]: "20", [BRANCH.id]: "22" }, totalQuantity: "8" },
    { ...RED, masterPrices: {}, totalQuantity: "0" },
  ],
};

export function servePriceList(api: FakeApi, rows: unknown = [BLUE, RED]): void {
  api.get("/api/locations", [MAIN, BRANCH]);
  api.get("/api/my-locations", [MAIN]);
  api.get("/api/pos/price-list", rows as object);
  api.get("/api/pos/price-list-by-masters", MASTERS);
}

/** An .xlsx File laid out like the price-list template: Code, Item Name, Group, one column per location. */
export async function priceWorkbook(rows: Array<Record<string, string | number>>): Promise<File> {
  const { ExcelJS } = await import("@/lib/excelHelper");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Price List");
  const headers = Object.keys(rows[0] ?? { Code: "" });
  sheet.addRow(headers);
  for (const row of rows) sheet.addRow(headers.map((header) => row[header] ?? ""));
  const buffer = await workbook.xlsx.writeBuffer();
  return new File([buffer], "prices.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
