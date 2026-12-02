/**
 * ERP POS in a company that sells in CFA alongside its USD books: the grid
 * shows and accepts CFA prices at the company rate, and the sale is posted in
 * CFA with the USD rate derived from it.
 */
import { screen, waitFor } from "@testing-library/react";
import { openErpPos, pickItem, setCell } from "./erpPosPage";

const CFA = { base: "USD", display: "CFA", rate: 600, selected: "CFA" };

describe("ERP POS in CFA", () => {
  it("prices the line in CFA and posts the CFA sale with its rate", async () => {
    const page = openErpPos({
      currency: CFA,
      api: (api) => api.post("/api/pos/sales", { voucher: { id: 903, voucherNumber: "SALE-903" } }),
    });
    await pickItem(page, 0, "Rice");
    await setCell(page, "Qty, line 1", "2");
    await setCell(page, "Rate, line 1", "18000");
    expect(screen.getByRole("textbox", { name: "Amt, line 1" })).toHaveValue("CFA 36,000");

    await page.user.click(screen.getByTestId("select-payment-account"));
    await page.user.click(await screen.findByRole("option", { name: "Shop Cash" }));
    await page.user.click(screen.getByTestId("button-save-sale"));
    await waitFor(() => expect(page.sent("POST", "/api/pos/sales")).toHaveLength(1));
    const [body] = page.sent("POST", "/api/pos/sales") as Array<Record<string, unknown>>;
    expect(body).toMatchObject({ currency: "CFA", exchangeRate: "600" });
    expect(body.items).toEqual([expect.objectContaining({ stockItemId: 1, quantity: "2", rate: "30.000000" })]);
  });

  it("shows the last selling price converted to CFA when an item is picked", async () => {
    const page = openErpPos({ currency: CFA });
    await pickItem(page, 0, "Rice");
    // Rice last sold at USD 30, i.e. CFA 18,000 at 600.
    await waitFor(() => expect(screen.getByRole("spinbutton", { name: "Rate, line 1" })).toHaveValue(18000));
  });
});
