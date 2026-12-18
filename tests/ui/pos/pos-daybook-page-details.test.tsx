/**
 * POS Daybook sale details dialog: line totals, cost/profit visibility, resend,
 * edit and "make optional" actions, and who may use them.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { openDaybook, saleDetails } from "./posDaybookFixtures";

async function openSale(page: ReturnType<typeof openDaybook>, number = "SV-101") {
  await page.user.click(await screen.findByRole("button", { name: `View ${number}` }));
  return screen.findByRole("dialog", { name: `POS Sale Details - ${number}` });
}

describe("POS daybook sale details", () => {
  it("shows each line's quantity × price, the sale total, and cost and profit for an admin", async () => {
    const page = openDaybook();
    const dialog = await openSale(page);
    const rice = defined(
      (await within(dialog).findByText("Rice 25kg")).closest("tr"),
      "...indByText('Rice 25kg')).closest('tr')"
    );
    expect(rice).toHaveTextContent(/2.*30.*60.*22.*16/);
    expect(within(dialog).getByRole("columnheader", { name: "Profit" })).toBeInTheDocument();
    expect(within(dialog).getByText(/^Total:/)).toHaveTextContent("100");
    expect(page.api.callsTo("GET", "/api/vouchers/101")).toHaveLength(1);
  });

  it("keeps cost and profit from cashiers", async () => {
    const page = openDaybook({ role: "POS" });
    const dialog = await openSale(page);
    await within(dialog).findByText("Rice 25kg");
    expect(within(dialog).queryByRole("columnheader", { name: "Profit" })).toBeNull();
    expect(within(dialog).queryByRole("columnheader", { name: "Cost" })).toBeNull();
  });

  it("shows the customer of a credit sale", async () => {
    const page = openDaybook({
      api: (api) => api.get("/api/vouchers/:id", saleDetails({ isCreditSale: true, customerName: "Ahmed Traders" })),
    });
    const dialog = await openSale(page);
    expect(await within(dialog).findByText("Credit sale")).toBeInTheDocument();
    expect(within(dialog).getByText(/Ahmed Traders/)).toBeInTheDocument();
  });

  it("says when details cannot be loaded", async () => {
    const page = openDaybook({ api: (api) => api.get("/api/vouchers/:id", respond(500, { message: "down" })) });
    const dialog = await openSale(page);
    expect(await within(dialog).findByText("Sale details could not be loaded.")).toBeInTheDocument();
  });

  it("opens the full editor for an admin", async () => {
    const page = openDaybook();
    const dialog = await openSale(page);
    await within(dialog).findByText("Rice 25kg");
    await page.user.click(within(dialog).getByTestId("pos-daybook-edit-sale"));
    expect(page.path()).toBe("/pos/edit/101");
  });

  it("makes a sale optional after confirmation, with the exact request", async () => {
    const page = openDaybook({ api: (api) => api.patch("/api/vouchers/:id/optional", { ok: true }) });
    const dialog = await openSale(page);
    await within(dialog).findByText("Rice 25kg");
    await page.user.click(within(dialog).getByTestId("pos-daybook-make-optional"));
    const confirm = await screen.findByRole("alertdialog", { name: "Make POS SV-101 optional?" });
    await page.user.click(within(confirm).getByRole("button", { name: "Make POS Optional" }));
    await waitFor(() => expect(page.sent("PATCH", "/api/vouchers/101/optional")).toEqual([{ optional: true }]));
    expect(await screen.findByText("POS sale made optional")).toBeInTheDocument();
  });

  it("sends nothing when the optional change is cancelled", async () => {
    const page = openDaybook();
    const dialog = await openSale(page);
    await within(dialog).findByText("Rice 25kg");
    await page.user.click(within(dialog).getByTestId("pos-daybook-make-optional"));
    const confirm = await screen.findByRole("alertdialog");
    await page.user.click(within(confirm).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
  });

  it("resends the receipt on WhatsApp", async () => {
    const page = openDaybook({ api: (api) => api.post("/api/pos/send-invoice-pdf-backend", { ok: true }) });
    const dialog = await openSale(page);
    await within(dialog).findByText("Rice 25kg");
    await page.user.click(within(dialog).getByRole("button", { name: "Resend WhatsApp" }));
    await waitFor(() =>
      expect(page.sent("POST", "/api/pos/send-invoice-pdf-backend")).toEqual([{ voucherId: 101, locationId: 7 }])
    );
    expect(await screen.findByText("Receipt SV-101 was resent successfully.")).toBeInTheDocument();
  });

  it("reports a refused resend", async () => {
    const page = openDaybook({
      api: (api) => api.post("/api/pos/send-invoice-pdf-backend", respond(400, { message: "No WhatsApp group" })),
    });
    const dialog = await openSale(page);
    await within(dialog).findByText("Rice 25kg");
    await page.user.click(within(dialog).getByRole("button", { name: "Resend WhatsApp" }));
    expect(await screen.findByText("WhatsApp send failed")).toBeInTheDocument();
    expect(screen.getByText("No WhatsApp group")).toBeInTheDocument();
  });

  it("gives a View Only user no way to change the sale", async () => {
    const page = openDaybook({ role: "View Only" });
    const dialog = await openSale(page);
    await within(dialog).findByText("Rice 25kg");
    expect(within(dialog).queryByTestId("pos-daybook-make-optional")).toBeNull();
    expect(within(dialog).queryByTestId("pos-daybook-edit-sale")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Resend WhatsApp" })).toBeNull();
  });

  it("locks editing for a cashier outside the edit window", async () => {
    const page = openDaybook({
      role: "POS",
      api: (api) =>
        api.get("/api/pos/daybook-edit-status", {
          role: "POS",
          daybookEditDays: 1,
          posViewOnly: false,
          businessDate: "2026-11-25",
        }),
    });
    const dialog = await openSale(page);
    await within(dialog).findByText("Rice 25kg");
    await waitFor(() => expect(page.api.callsTo("GET", "/api/pos/daybook-edit-status")).toHaveLength(1));
    expect(within(dialog).getByTestId("pos-daybook-edit-sale")).toBeDisabled();
    expect(within(dialog).queryByTestId("pos-daybook-make-optional")).toBeNull();
    await page.user.click(within(dialog).getByTestId("pos-daybook-edit-sale"));
    expect(page.path()).toBe("/");
  });

  it("lets a cashier edit a sale inside the edit window", async () => {
    const page = openDaybook({
      role: "POS",
      api: (api) =>
        api.get("/api/pos/daybook-edit-status", {
          role: "POS",
          daybookEditDays: 3,
          posViewOnly: false,
          businessDate: "2026-11-21",
        }),
    });
    const dialog = await openSale(page);
    await waitFor(() => expect(within(dialog).getByTestId("pos-daybook-edit-sale")).toBeEnabled());
    await page.user.click(within(dialog).getByTestId("pos-daybook-edit-sale"));
    expect(page.path()).toBe("/pos/edit/101");
  });
});
