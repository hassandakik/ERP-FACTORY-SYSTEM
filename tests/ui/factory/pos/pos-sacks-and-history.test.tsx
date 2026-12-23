/** Factory POS: numbered sacks (REF SAC), the phone screens, changing a saved sale, and voiding. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { fakeCamera } from "../camera";
import { pickOption } from "../pickers";
import { jeans, LOOKUP, openPos, sack, sale, SALE, SALES, scan, STOCK } from "./posWorld";

describe("numbered sacks", () => {
  it("looks a sack up once and sells it as it is", async () => {
    const page = openPos({
      api: (api) => api.get(LOOKUP, sack("REFSAC-77")).post(SALE, respond(201, sale({ hasRefSacs: true }))),
    });
    await scan(page, "refsac 77");
    expect(await screen.findByText("REF SAC added")).toBeInTheDocument();
    expect(Object.fromEntries(page.api.callsTo("GET", LOOKUP)[0].query)).toEqual({
      expectedCompanyId: "1",
      locationId: "5",
      reference: "REFSAC-77",
    });
    expect(screen.getByTestId("input-quantity-0")).toHaveAttribute("readonly");
    await scan(page, "REFSAC-77");
    expect(await screen.findByText("REFSAC-77 is already in the cart.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-complete-sale"));
    await screen.findByRole("alertdialog");
    expect(page.sent("POST", SALE)[0]).toMatchObject({
      expectedCompanyId: 1,
      items: [
        { productId: 30, articleCode: "M-1 · REFSAC-77", quantity: 1, unitPrice: "120", refSacReference: "REFSAC-77" },
      ],
    });
  });

  it("refuses a sack it cannot sell here", async () => {
    const page = openPos({ api: (api) => api.get(LOOKUP, respond(404, { message: "Sack not found" })) });
    await screen.findByTestId("pos-empty-state");
    await page.user.type(screen.getByTestId("input-product-search"), "REFSAC-1{Enter}");
    expect(await screen.findByText("Select a factory location first.")).toBeInTheDocument();
    await page.user.clear(screen.getByTestId("input-product-search"));
    await scan(page, "REFSAC-0");
    expect(await screen.findByText("Invalid REF SAC reference.")).toBeInTheDocument();
    await scan(page, "REFSAC-1");
    expect(await screen.findByText("Sack not found")).toBeInTheDocument();
    page.api.get(LOOKUP, sack("REFSAC-1", { locationId: 6 }));
    await scan(page, "REFSAC-1");
    expect(await screen.findByText(/^The scanned sack does not match/)).toBeInTheDocument();
    page.api.get(LOOKUP, sack("REFSAC-1"));
    await scan(page, "REFSAC-1");
    await screen.findByText("REF SAC added");
    await pickOption(page, "select-currency", "EUR");
    await scan(page, "REFSAC-2");
    expect(await screen.findByText("Choose USD before scanning REF SACs.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-complete-sale"));
    expect(await screen.findByText("REF SACs require a new online USD sale.")).toBeInTheDocument();
    await pickOption(page, "select-currency", "USD");
    await pickOption(page, "select-location", "Depot");
    await page.user.click(screen.getByTestId("button-complete-sale"));
    expect(await screen.findByText(/^Remove and rescan REF SACs/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});

describe("camera", () => {
  it("adds what it reads on either screen, and says when a code is unknown", async () => {
    const codes = fakeCamera();
    const page = openPos({ api: (api) => api.get(LOOKUP, sack("REFSAC-5")) });
    await scan(page);
    await page.user.click(screen.getByTestId("button-mobile-camera-scan"));
    codes.push("NOPE");
    expect(await screen.findByText("Barcode not found", {}, { timeout: 4000 })).toBeInTheDocument();
    codes.push("J11");
    await waitFor(() => expect(screen.getByTestId("input-quantity-0")).toHaveValue(1), { timeout: 4000 });
    codes.push("REFSAC-5");
    expect(await screen.findByText("REF SAC added", {}, { timeout: 4000 })).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Close dialog" }));

    await page.user.click(screen.getByTestId("button-mobile-fab-add"));
    const sheet = within(await screen.findByRole("dialog"));
    await page.user.click(sheet.getByTestId("button-mobile-camera-scan"));
    codes.push("S12");
    expect(await screen.findByLabelText("Quantity (max ∞)", {}, { timeout: 4000 })).toHaveValue("1");
  });
});

describe("phone", () => {
  it("adds from the sheet within the stock, edits the line and saves from the bar", async () => {
    const page = openPos({ api: (api) => api.post(SALE, respond(201, sale())) });
    await page.user.click(await screen.findByTestId("mobile-add-item-card"));
    expect(within(await screen.findByRole("dialog")).getByText("Select a location first")).toBeVisible();
    await page.user.keyboard("{Escape}");
    await pickOption(page, "select-location", "Main shop");
    const add = async (typed: string) => {
      await page.user.click(screen.getByTestId("button-mobile-fab-add"));
      const sheet = within(await screen.findByRole("dialog"));
      const search = sheet.getByPlaceholderText("Scan barcode or search...");
      await page.user.clear(search);
      await sheet.findByText("Jeans A");
      await page.user.type(search, typed);
    };
    await add("zzz");
    expect(within(screen.getByRole("dialog")).getByText("No products in stock")).toBeVisible();
    await page.user.keyboard("{Escape}");
    await add("j{Backspace}");
    await page.user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Jeans A/ }));
    const quantity = await screen.findByLabelText("Quantity (max 2)");
    fireEvent.change(quantity, { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Unit Price (USD)"), { target: { value: "40" } });
    await page.user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByTestId("mobile-row-card-0")).toHaveTextContent("1.Jeans A");
    // The shop holds two, and both are in the cart.
    await add("ab123{Enter}");
    expect(await screen.findByText("Only 2 available")).toBeInTheDocument();
    expect(await screen.findByLabelText("Quantity (max 2)")).toHaveValue("2");
    await page.user.click(screen.getByRole("button", { name: "Done" }));
    await add("S12{Enter}");
    expect(await screen.findByRole("dialog")).toHaveTextContent("Shirts B");
    await page.user.click(screen.getByRole("button", { name: "Remove" }));
    await page.user.type(screen.getByTestId("input-notes-mobile"), "Hi");
    expect(screen.getByTestId("text-sticky-total")).toHaveTextContent("$80.00");
    await page.user.click(screen.getByTestId("button-mobile-sticky-save"));
    await screen.findByRole("alertdialog");
    expect(page.sent("POST", SALE)[0]).toMatchObject({
      notes: "Hi",
      items: [{ productId: 11, quantity: 2, unitPrice: "40" }],
    });
  });

  it("scans a sack, opens a line and deletes it", async () => {
    const page = openPos({ api: (api) => api.get(LOOKUP, sack("REFSAC-8")) });
    await screen.findByTestId("pos-empty-state");
    await pickOption(page, "select-location", "Main shop");
    await page.user.click(screen.getByTestId("button-mobile-fab-add"));
    await page.user.type(within(await screen.findByRole("dialog")).getByRole("textbox"), "REFSAC-8{Enter}");
    const card = await screen.findByTestId("mobile-row-card-0");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(card).toHaveTextContent("REFSAC-8 · 42.5 kg");
    await page.user.click(card);
    expect(await screen.findByLabelText("Quantity (max 1)")).toHaveAttribute("readonly");
    await page.user.keyboard("{Escape}");
    await page.user.click(screen.getByTestId("mobile-delete-row-0"));
    expect(screen.queryByTestId("mobile-row-card-0")).not.toBeInTheDocument();
  });
});

describe("saved sales", () => {
  const items = [
    { id: 1, saleId: 9, productId: 11, productName: "Jeans A", articleCode: "J-11", quantity: "2", unitPrice: "45.00" },
  ];

  it("opens a sale for changes and saves it", async () => {
    const expensesJson = JSON.stringify([{ accountId: 61, description: null, amount: "5" }]);
    const saved = { ...sale({ customerName: "Walk-in", notes: "Old", expensesJson }), items };
    const page = openPos({
      route: "/factory/pos?edit=9",
      api: (api) => api.get(`${SALES}/9`, saved).put(`${SALES}/9`, respond(409, { message: "The day is closed" })),
    });
    expect(await screen.findByText("Editing FPS-9")).toBeVisible();
    await waitFor(() => expect(screen.getByTestId("text-net-total")).toHaveTextContent("$85.00"));
    await page.user.click(screen.getByTestId("button-complete-sale"));
    expect(await screen.findByText("The day is closed")).toBeInTheDocument();
    page.api.put(`${SALES}/9`, sale());
    await page.user.click(screen.getByTestId("button-complete-sale"));
    expect(await screen.findByText("Sale updated")).toBeInTheDocument();
    expect(page.sent("PUT", `${SALES}/9`).at(-1)).toMatchObject({
      locationId: 5,
      customerName: "Walk-in",
      notes: "Old",
      items: [{ productId: 11, quantity: 2, unitPrice: "45" }],
      expenses: [{ accountId: "61", description: "", amount: "5" }],
    });
    expect(page.path()).toBe("/factory/daybook");
  });

  it("does not let a sale of sacks be changed", async () => {
    const line = { ...items[0], refSacReference: "REFSAC-3", refSacWeightKg: "40", quantity: "1" };
    const page = openPos({
      route: "/factory/pos?edit=9",
      api: (api) => api.get(`${SALES}/9`, { ...sale({ hasRefSacs: true, expensesJson: "{" }), items: [line] }),
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("This sale contains REF SACs.");
    expect(screen.getByTestId("button-complete-sale")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-new-sale"));
    expect(page.path()).toBe("/factory/pos");
  });

  it("voids a sale from the history and reads the stock again", async () => {
    const page = openPos({
      api: (api) =>
        api
          .get(SALES, {
            items: [sale(), sale({ id: 10, saleNumber: "FPS-10", currencyCode: "EUR", status: "VOIDED" })],
            hasMore: false,
          })
          .delete(`${SALES}/9`, respond(409, { message: "The day is closed" })),
    });
    await scan(page);
    await page.user.click(screen.getByTestId("button-toggle-history"));
    expect(await screen.findByTestId("row-sale-10")).toHaveTextContent("EUR 50.00");
    expect(screen.queryByTestId("button-void-10")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-void-9"));
    await page.user.click(await screen.findByRole("button", { name: "Cancel" }));
    await page.user.click(screen.getByTestId("button-void-9"));
    await page.user.click(await screen.findByRole("button", { name: "Void Sale" }));
    expect(await screen.findByText("The day is closed")).toBeInTheDocument();
    page.api.delete(`${SALES}/9`, { success: true }).get(STOCK, [{ ...jeans, quantity: 3 }]);
    await page.user.click(screen.getByRole("button", { name: "Void Sale" }));
    expect(await screen.findByText("Sale voided")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("card-product-11")).toHaveTextContent("Stock: 3"));
  });

  it("says when nothing was sold yet", async () => {
    const page = openPos({ api: (api) => api.get(SALES, { items: [], hasMore: false }) });
    await page.user.click(await screen.findByTestId("button-toggle-history"));
    expect(await screen.findByText("No sales yet")).toBeVisible();
  });
});
