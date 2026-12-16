/**
 * What happens after an ERP POS sale is saved: the print dialog opens the
 * server-rendered receipt, the shop's WhatsApp group gets the invoice and stock
 * report, and New Sale clears the grid.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { openErpPos, pickItem, setCell, SHOP } from "./erpPosPage";

const WA_SHOP = { ...SHOP, whatsappGroupChatId: "1203@g.us" };

async function saveOneSale(page: ReturnType<typeof openErpPos>) {
  await pickItem(page, 0, "Rice");
  await setCell(page, "Qty, line 1", "1");
  await setCell(page, "Rate, line 1", "30");
  await page.user.click(screen.getByTestId("select-payment-account"));
  await page.user.click(await screen.findByRole("option", { name: "Shop Cash" }));
  await page.user.click(screen.getByTestId("button-save-sale"));
  return screen.findByRole("alertdialog", { name: "Print Invoice" });
}

const saved = (api: Parameters<NonNullable<Parameters<typeof openErpPos>[0]>["api"] & object>[0]) =>
  api.post("/api/pos/sales", { voucher: { id: 900, voucherNumber: "SALE-900" } });

describe("ERP POS after a sale", () => {
  afterEach(() => vi.useRealTimers());

  it("opens the server receipt PDF for printing", async () => {
    const replace = vi.fn();
    const receipt = { opener: {}, location: { replace: (url: string) => replace(url) } };
    vi.spyOn(window, "open").mockReturnValue(receipt as Window);
    const page = openErpPos({ api: saved });
    const dialog = await saveOneSale(page);
    await page.user.click(within(dialog).getByTestId("button-confirm-print"));
    expect(window.open).toHaveBeenCalledWith("", "_blank");
    expect(replace).toHaveBeenCalledWith("/api/pos/invoice/900/pdf");
    expect(receipt.opener).toBeNull();
  });

  it("explains a blocked pop-up", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    const page = openErpPos({ api: saved });
    const dialog = await saveOneSale(page);
    await page.user.click(within(dialog).getByTestId("button-confirm-print"));
    expect(await screen.findByText("Pop-up blocked")).toBeInTheDocument();
  });

  it("starts a clean sale from the dialog", async () => {
    const page = openErpPos({ api: saved });
    const dialog = await saveOneSale(page);
    expect(within(dialog).queryByTestId("button-send-whatsapp-invoice")).toBeNull();
    await page.user.click(within(dialog).getByTestId("button-new-sale-print"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByRole("combobox", { name: "Item, line 1" })).toHaveValue("");
    expect(screen.getByTestId("pos-cart-quantity")).toHaveTextContent("0");
  });

  it("sends the invoice, then the stock report, to the shop's WhatsApp group", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout", "clearTimeout"] });
    const page = openErpPos({
      location: WA_SHOP,
      api: (api) => {
        saved(api);
        api.post("/api/pos/send-invoice-pdf-backend", { ok: true });
        api.post("/api/pos/send-stock-pdf-backend", { ok: true });
      },
    });
    const dialog = await saveOneSale(page);
    expect(await within(dialog).findByTestId("button-invoice-wa-sent")).toHaveTextContent("Invoice Sent");
    expect(page.sent("POST", "/api/pos/send-invoice-pdf-backend")).toEqual([{ voucherId: 900, locationId: SHOP.id }]);
    expect(page.sent("POST", "/api/pos/send-stock-pdf-backend")).toEqual([]);

    // The stock report follows a few seconds later, once stock has settled.
    await vi.advanceTimersByTimeAsync(3000);
    expect(await screen.findByText("Stock report sent to WhatsApp group.")).toBeInTheDocument();
    expect(page.sent("POST", "/api/pos/send-stock-pdf-backend")).toEqual([{ locationId: SHOP.id }]);
  });

  it("lets the cashier retry a refused WhatsApp invoice", async () => {
    const page = openErpPos({
      location: WA_SHOP,
      api: (api) => {
        saved(api);
        api.post("/api/pos/send-invoice-pdf-backend", respond(400, { message: "Group not linked" }));
      },
    });
    const dialog = await saveOneSale(page);
    const retry = await within(dialog).findByTestId("button-send-whatsapp-invoice");
    expect(retry).toHaveTextContent("Retry Invoice");
    // A refusal is final: it is reported at once, not retried in the background.
    expect(page.sent("POST", "/api/pos/send-invoice-pdf-backend")).toHaveLength(1);
    expect(screen.getByText("Group not linked")).toBeInTheDocument();
    page.api.post("/api/pos/send-invoice-pdf-backend", { ok: true });
    await page.user.click(retry);
    expect(await screen.findByText("Invoice sent to WhatsApp group.")).toBeInTheDocument();
    expect(page.sent("POST", "/api/pos/send-invoice-pdf-backend")).toHaveLength(2);
  });
});
