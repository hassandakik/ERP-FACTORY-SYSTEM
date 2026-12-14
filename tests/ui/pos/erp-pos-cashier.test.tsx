/**
 * ERP Point of Sale for a cashier (POS role): the screen works only from the
 * cashier's assigned shops. A cashier with no shop sees "No location assigned"
 * instead of the sale screen; a cashier with shops sells from the first one,
 * settles to that shop's cash account, and the save names the open shift.
 */
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import POS from "@/pages/pos/POS";
import { renderPage } from "../pageHarness";
import type { FakeApi } from "../fakeApi";
import { CASH_LEDGER, pickItem, RICE, setCell, SHOP, OTHER_SHOP, SUGAR } from "./erpPosPage";

const CASHIER = { id: "u9", username: "cashier", role: "POS", fullName: "Cashier One" };

function openCashierPos(assigned: unknown[], extra: (api: FakeApi) => void = () => undefined) {
  return renderPage(<POS posUser={CASHIER as never} />, {
    location: null,
    user: CASHIER,
    api: (api) => {
      api.get("/api/my-locations", assigned);
      api.get("/api/company-settings", { posExcelImportEnabled: false });
      api.get("/api/locations/:id/inventory", [RICE, SUGAR]);
      api.get("/api/ledger-accounts", [CASH_LEDGER]);
      api.get("/api/bank-accounts", []);
      api.get("/api/pos/drafts", []);
      api.get("/api/pos/last-sold-prices", {});
      api.get("/api/pos/shifts/current", { id: 55 });
      extra(api);
    },
  });
}

describe("ERP POS for a cashier", () => {
  it("shows No location assigned when the cashier has no shop", async () => {
    openCashierPos([]);
    expect(await screen.findByText("No location assigned")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Item, line 1" })).not.toBeInTheDocument();
  });

  it("sells from the cashier's first shop to its cash account, within the open shift", async () => {
    const page = openCashierPos([{ ...SHOP, cashAccountId: CASH_LEDGER.id }, OTHER_SHOP], (api) =>
      api.post("/api/pos/sales", { voucher: { id: 903, voucherNumber: "SALE-903" } })
    );
    await pickItem(page, 0, "Rice");
    await setCell(page, "Qty, line 1", "1");
    await setCell(page, "Rate, line 1", "30");
    expect(screen.getByTestId("select-pos-location-strip")).toHaveTextContent(SHOP.name);
    await waitFor(() => expect(page.api.callsTo("GET", "/api/pos/shifts/current").length).toBeGreaterThan(0));
    await page.user.click(screen.getByTestId("button-save-sale"));
    await waitFor(() => expect(page.sent("POST", "/api/pos/sales")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/sales")[0]).toMatchObject({
      locationId: SHOP.id,
      shiftId: 55,
      paymentAccountType: "cash",
      paymentAccountId: CASH_LEDGER.id,
    });
  });
});
