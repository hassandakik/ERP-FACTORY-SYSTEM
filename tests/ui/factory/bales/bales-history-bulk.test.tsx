/**
 * Bales history selections and stock changes: bulk status change, removal of
 * in-stock bales with supervisor credentials, returning a sold bale to stock
 * (with its order's state), and the two workbook imports.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { choose } from "../invoices/factoryTestKit";
import { BALES, DRESS_GROUP, expandGroup, openHistory } from "./balesHistoryFixtures";

const REMOVE = "/api/factory/stock-entry/remove";

describe("Bales history selections", () => {
  it("applies a bulk status to the selected group", async () => {
    const page = openHistory({ api: (api) => api.patch(`${BALES}/bulk-status`, { ok: true }) });
    const group = await screen.findByTestId(`row-group-${DRESS_GROUP}`);
    await page.user.click(within(group).getByRole("checkbox", { name: "Select" }));
    expect(await screen.findByText("2 selected")).toBeInTheDocument();
    expect(screen.getByTestId("button-bulk-update")).toBeDisabled();
    await choose(page, screen.getByTestId("select-bulk-status"), "Finalized");
    await page.user.click(screen.getByTestId("button-bulk-update"));
    await waitFor(() =>
      expect(page.sent("PATCH", `${BALES}/bulk-status`)).toEqual([{ ids: [1, 2], status: "FINALIZED" }])
    );
    expect(await screen.findByText("Bulk status updated")).toBeInTheDocument();
    expect(screen.queryByText("2 selected")).not.toBeInTheDocument();
  });

  it("selects every listed bale and clears the selection", async () => {
    const page = openHistory();
    await page.user.click(await screen.findByRole("checkbox", { name: "Select all" }));
    expect(await screen.findByText("4 selected")).toBeInTheDocument();
    expect(screen.getByTestId("button-remove-bales")).toHaveTextContent("Remove (3)");
    await page.user.click(screen.getByRole("checkbox", { name: "Select all" }));
    expect(screen.queryByText("4 selected")).not.toBeInTheDocument();
    await expandGroup(page, DRESS_GROUP);
    await page.user.click(within(await screen.findByTestId("row-bale-2")).getByRole("checkbox", { name: "Select" }));
    expect(await screen.findByText("1 selected")).toBeInTheDocument();
    expect(screen.queryByTestId("button-remove-bales")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-clear-selection"));
    expect(screen.queryByText("1 selected")).not.toBeInTheDocument();
  });

  it("removes only the in-stock bales with supervisor credentials", async () => {
    let attempts = 0;
    const page = openHistory({
      api: (api) =>
        api.post(REMOVE, () => {
          attempts += 1;
          return attempts === 1 ? respond(401, { message: "Invalid supervisor credentials" }) : { removed: 1 };
        }),
    });
    const group = await screen.findByTestId(`row-group-${DRESS_GROUP}`);
    await page.user.click(within(group).getByRole("checkbox", { name: "Select" }));
    await page.user.click(await screen.findByTestId("button-remove-bales"));
    const dialog = await screen.findByRole("dialog", { name: "Supervisor Authorization Required" });
    expect(dialog).toHaveTextContent("Removing 1 IN STOCK bale(s) requires supervisor credentials.");
    const confirm = within(dialog).getByTestId("button-confirm-remove");
    expect(confirm).toBeDisabled();
    await page.user.type(within(dialog).getByPlaceholderText("Enter supervisor username..."), "sup");
    await page.user.type(within(dialog).getByPlaceholderText("Enter supervisor password..."), "pw");
    expect(within(dialog).queryByPlaceholderText("Entered by mistake, damaged, etc...")).toBeNull();
    await page.user.click(confirm);
    expect(await within(dialog).findByText("Invalid supervisor credentials")).toBeInTheDocument();
    await page.user.type(within(dialog).getByPlaceholderText("Enter supervisor password..."), "2");
    expect(within(dialog).queryByText("Invalid supervisor credentials")).not.toBeInTheDocument();
    await page.user.click(confirm);
    await waitFor(() =>
      expect(page.sent("POST", REMOVE)).toEqual([
        {
          baleIds: [1],
          supervisorUsername: "sup",
          supervisorPassword: "pw",
          reason: "Selected in-stock bale removal confirmed by the supervisor",
        },
        {
          baleIds: [1],
          supervisorUsername: "sup",
          supervisorPassword: "pw2",
          reason: "Selected in-stock bale removal confirmed by the supervisor",
        },
      ])
    );
    expect(await screen.findByText("1 bale(s) removed from stock")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("returns a sold bale on a finalized order to stock", async () => {
    const page = openHistory({
      api: (api) =>
        api
          .get(`${BALES}/:id/order-info`, {
            status: "FINALIZED",
            invoiceNumber: "INV-77",
            customerName: "Acme Imports",
            grandTotal: "1234.5",
            totalBalesInOrder: 3,
          })
          .post(`${BALES}/:id/return-to-stock`, { invoiceNumber: "INV-77", newGrandTotal: "1189" }),
    });
    await expandGroup(page, DRESS_GROUP);
    await page.user.click(within(await screen.findByTestId("row-bale-2")).getByTitle("Return bale to stock"));
    const dialog = await screen.findByRole("dialog", { name: "Return Bale to Stock" });
    expect(dialog).toHaveTextContent("Bale REF-2 — LADY DRESS (44.5 kg)");
    expect(await within(dialog).findAllByText("INV-77")).toHaveLength(2);
    expect(within(dialog).getByText("Acme Imports")).toBeInTheDocument();
    expect(within(dialog).getByText("$1,234.50")).toBeInTheDocument();
    expect(within(dialog).getByText(/This order is/)).toHaveTextContent("This order is finalized.");
    await page.user.click(within(dialog).getByTestId("button-confirm-return-to-stock"));
    await waitFor(() => expect(page.sent("POST", `${BALES}/2/return-to-stock`)).toEqual([{}]));
    expect(
      await screen.findByText("Bale removed from order. Invoice INV-77 updated to $1,189.00.")
    ).toBeInTheDocument();
  });

  it("will not return the last bale of an order", async () => {
    const page = openHistory({
      api: (api) => api.get(`${BALES}/:id/order-info`, { status: "LOADING", grandTotal: "50", totalBalesInOrder: 1 }),
    });
    await expandGroup(page, DRESS_GROUP);
    await page.user.click(within(await screen.findByTestId("row-bale-2")).getByTitle("Return bale to stock"));
    const dialog = await screen.findByRole("dialog", { name: "Return Bale to Stock" });
    expect(
      await within(dialog).findByText("This is the last bale in the order. You must cancel the entire order instead.")
    ).toBeInTheDocument();
    expect(within(dialog).getByTestId("button-confirm-return-to-stock")).toBeDisabled();
    await page.user.click(within(dialog).getByTestId("button-cancel-return-to-stock"));
    expect(page.writes()).toEqual([]);
  });

  it("returns an unlinked bale to stock and reports a failure", async () => {
    const page = openHistory({
      api: (api) =>
        api
          .get(`${BALES}/:id/order-info`, respond(404, { message: "none" }))
          .post(`${BALES}/:id/return-to-stock`, respond(409, { message: "Bale already in stock" })),
    });
    await expandGroup(page, DRESS_GROUP);
    await page.user.click(within(await screen.findByTestId("row-bale-2")).getByTitle("Return bale to stock"));
    const dialog = await screen.findByRole("dialog", { name: "Return Bale to Stock" });
    expect(
      await within(dialog).findByText("No order linked to this bale — it will simply be returned to stock.")
    ).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("button-confirm-return-to-stock"));
    expect(await screen.findByText("Remove failed")).toBeInTheDocument();
  });

  it("uploads a names workbook and a reimport workbook", async () => {
    const page = openHistory({
      api: (api) =>
        api
          .post(`${BALES}/bulk-update-names`, { updated: 3, skipped: 1 })
          .post(`${BALES}/reimport`, { imported: 2, totalWeight: "91.25" }),
    });
    await screen.findByTestId(`row-group-${DRESS_GROUP}`);
    const workbook = new File(["PK"], "names.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    await page.user.upload(screen.getByLabelText("Import Names"), workbook);
    expect(await screen.findByText("Updated 3 bales, skipped 1.")).toBeInTheDocument();
    expect(page.sent("POST", `${BALES}/bulk-update-names`)[0]).toBeInstanceOf(FormData);
    expect((page.sent("POST", `${BALES}/bulk-update-names`)[0] as FormData).get("file")).toBe(workbook);
    await page.user.upload(screen.getByLabelText("Reimport Bales"), workbook);
    expect(await screen.findByText("Successfully reimported 2 bale(s) (91.3 kg).")).toBeInTheDocument();
  });

  it("reports a rejected names workbook", async () => {
    const page = openHistory({
      api: (api) => api.post(`${BALES}/bulk-update-names`, respond(400, { message: "Missing Reference column" })),
    });
    await screen.findByTestId(`row-group-${DRESS_GROUP}`);
    await page.user.upload(screen.getByLabelText("Import Names"), new File(["x"], "bad.xlsx"));
    expect(await screen.findByText("Import failed")).toBeInTheDocument();
    expect(screen.getAllByText("Missing Reference column").length).toBeGreaterThan(0);
  });
});
