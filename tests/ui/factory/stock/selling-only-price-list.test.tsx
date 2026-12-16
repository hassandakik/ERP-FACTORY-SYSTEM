import { screen, waitFor } from "@testing-library/react";
import FactoryPriceList from "@/pages/factory/price-list/FactoryPriceList";
import { renderPage } from "../../pageHarness";

const products = [
  { id: 1, code: "A1", articleCode: "A1", name: "Alpha", active: true, sellingPrice: "40", productionPrice: "30" },
  { id: 2, code: "B2", articleCode: "B2", name: "Beta", active: true, sellingPrice: "55", productionPrice: "45" },
];

it("offers only selling prices and advances to the next selling-price cell", async () => {
  const page = renderPage(<FactoryPriceList />, {
    appMode: "factory",
    route: "/factory/price-list",
    api: (api) => {
      api.get("/api/factory/bale-products", products);
      api.get("/api/factory/categories", []);
      api.patch("/api/factory/bale-products/:id", { ok: true });
    },
  });
  await page.user.click(await screen.findByTestId("cell-selling-price-1"));
  expect(screen.queryByTestId("cell-production-price-1")).toBeNull();
  const input = screen.getByTestId("input-selling-price-1");
  await page.user.clear(input);
  await page.user.type(input, "42");
  await page.user.keyboard("{Enter}");
  await waitFor(() => expect(page.sent("PATCH", "/api/factory/bale-products/1")).toEqual([{ sellingPrice: "42.00" }]));
  expect(await screen.findByTestId("input-selling-price-2")).toHaveFocus();
});

it("uploads selling prices without modifying production costs from an older workbook", async () => {
  const page = renderPage(<FactoryPriceList />, {
    appMode: "factory",
    route: "/factory/price-list",
    api: (api) => {
      api.get("/api/factory/bale-products", products);
      api.get("/api/factory/categories", []);
      api.post("/api/factory/bale-products/bulk-update-prices", { updated: 1 });
    },
  });
  const { ExcelJS } = await import("@/lib/excelHelper");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Price List");
  sheet.addRow(["ID (do not edit)", "Article Code", "Bale Name", "Selling Price ($/bale)", "Production Cost ($/bale)"]);
  sheet.addRow([1, "A1", "Alpha", 45, 999]);
  const buffer = await workbook.xlsx.writeBuffer();
  await page.user.upload(
    screen.getByTestId("input-price-upload-file"),
    new File([buffer as ArrayBuffer], "old-price-list.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })
  );
  await waitFor(() =>
    expect(page.sent("POST", "/api/factory/bale-products/bulk-update-prices")).toEqual([
      { prices: [{ id: 1, sellingPrice: "45" }] },
    ])
  );
});
