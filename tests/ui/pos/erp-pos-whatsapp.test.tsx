/**
 * WhatsApp sends from the ERP POS receipt dialog: background retries, the manual
 * stock report, a shop without a group, and a dropped connection.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderPageOptions } from "../pageHarness";
import { openErpPos, pickItem, setCell, SHOP } from "./erpPosPage";

const INVOICE = "/api/pos/send-invoice-pdf-backend";
const STOCK = "/api/pos/send-stock-pdf-backend";
const WA_SHOP = { ...SHOP, whatsappGroupChatId: "1203@g.us" };

async function saveSale(options: RenderPageOptions) {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout", "clearTimeout"] });
  const page = openErpPos({
    ...options,
    api: (api) => {
      api.post("/api/pos/sales", { voucher: { id: 900, voucherNumber: "SALE-900" } });
      options.api?.(api);
    },
  });
  await pickItem(page, 0, "Rice");
  await setCell(page, "Qty, line 1", "1");
  await setCell(page, "Rate, line 1", "30");
  await page.user.click(screen.getByTestId("select-payment-account"));
  await page.user.click(await screen.findByRole("option", { name: "Shop Cash" }));
  await page.user.click(screen.getByTestId("button-save-sale"));
  const dialog = await screen.findByRole("alertdialog", { name: "Print Invoice" });
  return { page, dialog };
}

describe("ERP POS WhatsApp sends", () => {
  afterEach(() => vi.useRealTimers());

  it("retries both reports in the background while the server is busy", async () => {
    let invoice = 0;
    let stock = 0;
    const { page, dialog } = await saveSale({
      location: WA_SHOP,
      api: (api) => {
        api.post(INVOICE, () => (++invoice < 3 ? respond(503, { message: "Busy" }) : { ok: true }));
        api.post(STOCK, () => (++stock < 2 ? respond(503, { message: "Busy" }) : { ok: true }));
      },
    });
    await waitFor(() => expect(invoice).toBe(1));
    expect(within(dialog).getByTestId("button-invoice-wa-sending")).toBeDisabled();
    await vi.advanceTimersByTimeAsync(12_000);
    expect(await within(dialog).findByTestId("button-invoice-wa-sent")).toBeInTheDocument();
    expect(await within(dialog).findByTestId("button-stock-wa-sent")).toBeInTheDocument();
    expect(page.sent("POST", INVOICE)).toHaveLength(3);
    expect(page.sent("POST", STOCK)).toHaveLength(2);
  });

  it("lets the cashier send the stock report again after it failed", async () => {
    let answer: unknown = respond(400, { message: "Stock group not linked" });
    const { page, dialog } = await saveSale({
      location: WA_SHOP,
      api: (api) => {
        api.post(INVOICE, { ok: true });
        api.post(STOCK, () => answer as object);
      },
    });
    await vi.advanceTimersByTimeAsync(3000);
    const retry = await within(dialog).findByTestId("button-send-whatsapp-stock");
    expect(retry).toHaveTextContent("Retry Stock");
    await page.user.click(retry);
    await waitFor(() => expect(page.sent("POST", STOCK)).toHaveLength(2));
    await waitFor(() => expect(within(dialog).getByTestId("button-send-whatsapp-stock")).toBeEnabled());

    answer = { ok: true };
    await page.user.click(within(dialog).getByTestId("button-send-whatsapp-stock"));
    expect(await within(dialog).findByTestId("button-stock-wa-sent")).toHaveTextContent("Stock Sent");
    expect(page.sent("POST", STOCK)).toHaveLength(3);
  });

  it("gives up on the invoice after three failed attempts and says why", async () => {
    const { page, dialog } = await saveSale({
      location: WA_SHOP,
      api: (api) => {
        api.post(INVOICE, respond(503, { message: "WhatsApp is offline" }));
        api.post(STOCK, { ok: true });
      },
    });
    await vi.advanceTimersByTimeAsync(7000);
    const retry = await within(dialog).findByTestId("button-send-whatsapp-invoice");
    expect(page.sent("POST", INVOICE)).toHaveLength(3);
    await page.user.click(retry);
    await vi.advanceTimersByTimeAsync(7000);
    await waitFor(() => expect(page.sent("POST", INVOICE)).toHaveLength(6));
    expect(await within(dialog).findByTestId("button-send-whatsapp-invoice")).toHaveTextContent("Retry Invoice");
    expect(screen.getAllByText("WhatsApp is offline")).not.toHaveLength(0);
  });

  it("says when the shop has no WhatsApp group, and sends nothing", async () => {
    const { page, dialog } = await saveSale({});
    expect(within(dialog).getByTestId("button-stock-wa-none")).toHaveTextContent("No WhatsApp Group");
    await vi.advanceTimersByTimeAsync(4000);
    expect(page.sent("POST", STOCK)).toEqual([]);
    expect(page.sent("POST", INVOICE)).toEqual([]);
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByRole("combobox", { name: "Item, line 1" })).toHaveValue("");
  });
});
