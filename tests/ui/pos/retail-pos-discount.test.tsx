/**
 * Retail POS discounts: the whole-sale discount, per-line discounts and price
 * overrides, and the manager approval the server demands above the company
 * limit (20% in these fixtures).
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { completedSale, JEANS, SHIRT, STORE } from "./retailPosFixtures";
import { addToSale, chooseTender, openPos, saveSale, scanFieldFocused } from "./retailPosPage";

const plainLine = (variantId: number, quantity: number) => ({
  variantId,
  quantity,
  priceOverride: null,
  discountType: "none",
  discountValue: 0,
  discountReason: null,
});

async function openOrderDiscount(page: ReturnType<typeof openPos>, type: "Percent" | "Fixed amount") {
  await page.user.click(screen.getByTestId("retail-order-discount-toggle"));
  await page.user.click(screen.getByRole("combobox", { name: "Order discount type" }));
  await page.user.click(await screen.findByRole("option", { name: type }));
}

describe("Retail POS discounts", () => {
  it("applies a whole-sale percent discount to the total and sends it with the sale", async () => {
    const page = openPos({
      api: (api) => api.post("/api/pos/retail/sales", { replayed: false, sale: completedSale() }),
    });
    await addToSale(page, /Add Linen Shirt/, 2);
    await addToSale(page, /Add Slim Jeans/);
    await openOrderDiscount(page, "Percent");
    await page.user.type(screen.getByRole("textbox", { name: "Order discount value" }), "10");
    await page.user.type(screen.getByRole("textbox", { name: "Order discount reason" }), "Loyal customer");

    // 2 × 25 + 40 = 90, less 10% = 81.
    await waitFor(() => expect(screen.getByTestId("cart-total")).toHaveTextContent("81.00"));
    expect(screen.getByTestId("retail-order-discount-toggle")).toHaveTextContent("10%");
    expect(screen.queryByTestId("retail-approval-hint")).toBeNull();

    await chooseTender(page, "Till Cash");
    await saveSale(page);
    await waitFor(() => expect(page.sent("POST", "/api/pos/retail/sales")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/retail/sales")[0]).toMatchObject({
      payments: [{ method: "cash", amount: 81, tenderedAmount: 81, ledgerAccountId: 31 }],
      items: [plainLine(SHIRT.variantId, 2), plainLine(JEANS.variantId, 1)],
      orderDiscount: { type: "percent", value: 10, reason: "Loyal customer" },
    });
  });

  it("will not complete a discounted sale without a reason", async () => {
    const page = openPos();
    await addToSale(page, /Add Linen Shirt/);
    await chooseTender(page, "Till Cash");
    await openOrderDiscount(page, "Fixed amount");
    await page.user.type(screen.getByRole("textbox", { name: "Order discount value" }), "5");

    expect(screen.getByText("Enter a valid discount amount and reason to complete the sale.")).toBeInTheDocument();
    expect(screen.getByTestId("button-save-sale")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-save-sale"));
    expect(page.sent("POST", "/api/pos/retail/sales")).toEqual([]);
  });

  it("records a per-unit line discount with its reason", async () => {
    const page = openPos({
      api: (api) => api.post("/api/pos/retail/sales", { replayed: false, sale: completedSale() }),
    });
    await addToSale(page, /Add Linen Shirt/, 2);
    await page.user.click(screen.getByRole("button", { name: "Line discount or price override" }));
    const dialog = await screen.findByRole("dialog", { name: "Line discount / price override" });
    await page.user.click(within(dialog).getByRole("button", { name: "Discount per unit" }));
    await page.user.type(within(dialog).getByTestId("retail-line-adjust-value"), "2.5");
    expect(within(dialog).getByTestId("retail-line-adjust-apply")).toBeDisabled();
    await page.user.type(within(dialog).getByTestId("retail-line-adjust-reason"), "Loose button");
    await page.user.click(within(dialog).getByTestId("retail-line-adjust-apply"));
    await scanFieldFocused();

    // (25 − 2.50) × 2 = 45.
    await waitFor(() => expect(screen.getByTestId("cart-total")).toHaveTextContent("45.00"));
    await chooseTender(page, "Till Cash");
    await saveSale(page);
    await waitFor(() => expect(page.sent("POST", "/api/pos/retail/sales")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/retail/sales")[0]).toMatchObject({
      items: [
        {
          variantId: SHIRT.variantId,
          quantity: 2,
          priceOverride: null,
          discountType: "fixed",
          discountValue: 2.5,
          discountReason: "Loose button",
        },
      ],
    });
  });

  it("asks a manager to approve a discount above the limit, then completes with the approval token", async () => {
    const page = openPos({
      api: (api) => {
        api.post("/api/pos/retail/sales", ({ body }) =>
          (body as { approvalToken?: string }).approvalToken
            ? { replayed: false, sale: completedSale({ approvedByName: "Maya" }) }
            : respond(428, { code: "DISCOUNT_APPROVAL_REQUIRED", message: "Discount above 20% needs approval" })
        );
        api.post("/api/pos/retail/discount-approvals", { approvalToken: "tok-1", managerName: "Maya" });
      },
    });
    await addToSale(page, /Add Linen Shirt/);
    await openOrderDiscount(page, "Percent");
    await page.user.type(screen.getByRole("textbox", { name: "Order discount value" }), "30");
    await page.user.type(screen.getByRole("textbox", { name: "Order discount reason" }), "Damaged");
    await waitFor(() => expect(screen.getByTestId("cart-total")).toHaveTextContent("17.50"));
    expect(screen.getByTestId("retail-approval-hint")).toBeInTheDocument();

    await chooseTender(page, "Till Cash");
    await saveSale(page);
    const dialog = await screen.findByRole("dialog", { name: "Manager approval required" });
    await page.user.type(within(dialog).getByLabelText("Manager username"), "maya");
    await page.user.type(within(dialog).getByLabelText("Manager password"), "s3cret");
    await page.user.click(within(dialog).getByTestId("retail-approval-submit"));

    await waitFor(() => expect(page.sent("POST", "/api/pos/retail/sales")).toHaveLength(2));
    expect(page.sent("POST", "/api/pos/retail/discount-approvals")).toEqual([
      {
        managerUsername: "maya",
        managerPassword: "s3cret",
        reason: "Damaged",
        items: [plainLine(SHIRT.variantId, 1)],
        orderDiscount: { type: "percent", value: 30, reason: "Damaged" },
      },
    ]);
    const [first, retry] = page.sent("POST", "/api/pos/retail/sales") as Array<Record<string, unknown>>;
    expect(first.approvalToken).toBeUndefined();
    expect(retry).toMatchObject({ approvalToken: "tok-1", locationId: STORE.id, idempotencyKey: first.idempotencyKey });
    expect(await screen.findByText("Sale completed")).toBeInTheDocument();
  });

  it("keeps the approval dialog open with the reason a manager login failed", async () => {
    const page = openPos({
      api: (api) => {
        api.post(
          "/api/pos/retail/sales",
          respond(428, { code: "DISCOUNT_APPROVAL_REQUIRED", message: "Needs approval" })
        );
        api.post("/api/pos/retail/discount-approvals", respond(403, { message: "Invalid manager credentials" }));
      },
    });
    await addToSale(page, /Add Linen Shirt/);
    await chooseTender(page, "Till Cash");
    await saveSale(page);
    const dialog = await screen.findByRole("dialog", { name: "Manager approval required" });
    await page.user.type(within(dialog).getByLabelText("Manager username"), "maya");
    await page.user.type(within(dialog).getByLabelText("Manager password"), "wrong");
    await page.user.click(within(dialog).getByTestId("retail-approval-submit"));
    expect(await within(dialog).findByText("Invalid manager credentials")).toBeInTheDocument();
    expect(page.sent("POST", "/api/pos/retail/sales")).toHaveLength(1);
    // A mistake can be corrected without typing everything again.
    expect(within(dialog).getByLabelText("Manager username")).toHaveValue("maya");

    // The next person at the till gets empty fields.
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByTestId("retail-approval-dialog")).toBeNull());
    await saveSale(page);
    const reopened = await screen.findByRole("dialog", { name: "Manager approval required" });
    expect(within(reopened).getByLabelText("Manager username")).toHaveValue("");
    expect(within(reopened).getByLabelText("Manager password")).toHaveValue("");
  });
});
