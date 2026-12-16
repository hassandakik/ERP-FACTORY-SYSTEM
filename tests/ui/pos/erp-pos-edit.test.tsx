/**
 * Editing a saved sale on the ERP Point of Sale (`editVoucherId`): the original
 * receipt loads into the grid, and Update sends the changed lines to the voucher
 * sales editor.
 */
import { defined } from "@shared/defined";
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../pageHarness";
import { CASH_LEDGER, openErpPos, setCell, SHOP } from "./erpPosPage";

function savedSale(overrides: Record<string, unknown> = {}) {
  return {
    id: 19,
    currency: "USD",
    exchangeRate: null,
    locationId: SHOP.id,
    voucherDate: "2026-11-18",
    voucherNumber: "SV-19",
    description: "Original sale",
    isCreditSale: false,
    salesItems: [
      {
        id: 71,
        stockItemId: 1,
        stockItemName: "Rice 25kg",
        stockItemCode: "C1",
        quantity: "2",
        sellingPrice: "30.000000",
      },
    ],
    // The settlement account is read back from the sale's debit entry.
    entries: [{ ledgerAccountId: CASH_LEDGER.id, debitAmount: "60.00", creditAmount: "0", narration: "Cash Sale" }],
    ...overrides,
  };
}

function openEdit(overrides: Record<string, unknown> = {}, extra: Parameters<typeof openErpPos>[0] = {}) {
  return openErpPos({
    editVoucherId: "19",
    ...extra,
    api: (api) => {
      api.get("/api/vouchers/19", savedSale(overrides));
      extra.api?.(api);
    },
  });
}

describe("ERP POS edit", () => {
  it("loads the original receipt lines, price and total", async () => {
    openEdit();
    const quantity = await screen.findByRole("spinbutton", { name: "Qty, line 1" });
    await waitFor(() => expect(quantity).toHaveValue(2));
    expect(screen.getByRole("combobox", { name: "Item, line 1" })).toHaveValue("Rice 25kg");
    expect(screen.getByRole("spinbutton", { name: "Rate, line 1" })).toHaveValue(30);
    expect(screen.getByRole("textbox", { name: "Amt, line 1" })).toHaveValue("$ 60");
  });

  it("sends the changed quantity to the voucher sales editor", async () => {
    const page = openEdit(
      {},
      { api: (api) => api.put("/api/vouchers/:id/sales", { voucher: { id: 19, voucherNumber: "SV-19" } }) }
    );
    await waitFor(() => expect(screen.getByRole("spinbutton", { name: "Qty, line 1" })).toHaveValue(2));
    await setCell(page, "Qty, line 1", "3");
    expect(screen.getByRole("textbox", { name: "Amt, line 1" })).toHaveValue("$ 90");
    await waitFor(() => expect(screen.getByTestId("button-save-sale")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-save-sale"));

    await waitFor(() => expect(page.sent("PUT", "/api/vouchers/19/sales")).toHaveLength(1));
    const [body] = page.sent("PUT", "/api/vouchers/19/sales") as Array<Record<string, unknown>>;
    expect(body.items).toEqual([{ id: 71, stockItemId: 1, quantity: "3", sellingPrice: "30.000000" }]);
    expect(page.sent("POST", "/api/pos/sales")).toEqual([]);
    expect(await screen.findByText("Sale Updated")).toBeInTheDocument();
  });

  it("reports a refused update", async () => {
    const page = openEdit(
      {},
      { api: (api) => api.put("/api/vouchers/:id/sales", respond(409, { message: "Sale was reversed" })) }
    );
    await waitFor(() => expect(screen.getByRole("spinbutton", { name: "Qty, line 1" })).toHaveValue(2));
    await waitFor(() => expect(screen.getByTestId("button-save-sale")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-save-sale"));
    expect(await screen.findByText("Sale was reversed")).toBeInTheDocument();
  });
});

describe("ERP POS edit export", () => {
  const { createObjectURL, revokeObjectURL } = URL;
  afterEach(() => {
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
  });

  async function captureDownload(page: ReturnType<typeof openErpPos>) {
    const blobs: Blob[] = [];
    const names: string[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return "blob:export";
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    await page.user.click(screen.getByTestId("button-export-transaction"));
    await waitFor(() => expect(blobs).toHaveLength(1));
    return { blob: blobs[0], name: names[0] };
  }

  it("lets an admin download the transaction with line and total amounts", async () => {
    const page = openEdit();
    await waitFor(() => expect(screen.getByRole("spinbutton", { name: "Qty, line 1" })).toHaveValue(2));
    const { blob, name } = await captureDownload(page);
    expect(name).toBe("transaction-sv-19_2026-11-18.xlsx");
    const { default: ExcelJS } = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const sheet = defined(workbook.getWorksheet("Transaction"), "workbook.getWorksheet('Transaction')");
    expect((sheet.getRow(1).values as unknown[]).slice(1, 7)).toEqual([
      "#",
      "Item",
      "Code",
      "Qty",
      "Rate (USD)",
      "Amt (USD)",
    ]);
    expect((sheet.getRow(2).values as unknown[]).slice(1, 7)).toEqual([1, "Rice 25kg", "C1", 2, 30, 60]);
    expect((sheet.getRow(3).values as unknown[]).slice(1, 7)).toEqual(["", "TOTAL", "", 2, "", 60]);
  });

  it("does not offer the export to a non-admin", async () => {
    openEdit({}, { role: "Accountant" });
    await waitFor(() => expect(screen.getByRole("spinbutton", { name: "Qty, line 1" })).toHaveValue(2));
    expect(screen.queryByTestId("button-export-transaction")).toBeNull();
  });
});
