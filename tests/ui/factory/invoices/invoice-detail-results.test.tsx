/**
 * Factory invoice detail: what the user is told after a price action, a refusal by
 * the server, or a bale action that changes nothing.
 */
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { chooseAction, invoice, openDetail, ORDER_URL as ORDER } from "./invoiceDetailPage";

const LOCKED = respond(409, { code: "POSTED_DISPATCH_LOCK", message: "Posted trips" });
const withProforma = (api: FakeApi) =>
  api
    .get("/api/factory/customer-proformas", [{ id: 12, name: "PF-12", lineCount: 1 }])
    .get("/api/factory/customer-proformas/12", {
      id: 12,
      name: "PF-12",
      lineCount: 1,
      lines: [{ articleCode: "BAL-A", pricePerBale: "62" }],
    });

describe("Factory invoice detail results", () => {
  it.each([
    [{ repriced: 4 }, "Updated 4 bale(s) to current catalogue prices."],
    [{ repriced: 3, skippedPosted: 2 }, "3 bale(s) updated; 2 protected dispatch bale(s) skipped."],
  ])("says how many bales got catalogue prices (%j)", async (answer, message) => {
    const page = openDetail({ api: (api) => api.post(`${ORDER}/reprice`, answer) });
    await chooseAction(page, "button-apply-prices");
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it.each([
    [{ repriced: 0 }, "All bale prices already match the selected proforma — no updates needed."],
    [{ repriced: 1, skippedPosted: 4 }, "1 bale(s) updated; 4 protected dispatch bale(s) skipped."],
  ])("says what a proforma changed and closes the dialog (%j)", async (answer, message) => {
    const page = openDetail({ api: (api) => withProforma(api).post(`${ORDER}/apply-proforma-prices`, answer) });
    await chooseAction(page, "button-apply-proforma-prices");
    await page.user.click(await screen.findByTestId("select-proforma"));
    await page.user.click(await screen.findByRole("option", { name: /PF-12/ }));
    await page.user.click(screen.getByTestId("button-confirm-proforma"));
    expect(await screen.findByText(message)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the proforma dialog open when the prices are refused", async () => {
    const page = openDetail({
      api: (api) =>
        withProforma(api).post(`${ORDER}/apply-proforma-prices`, respond(400, { message: "Proforma is archived" })),
    });
    await chooseAction(page, "button-apply-proforma-prices");
    await page.user.click(await screen.findByTestId("select-proforma"));
    await page.user.click(await screen.findByRole("option", { name: /PF-12/ }));
    await page.user.click(screen.getByTestId("button-confirm-proforma"));
    expect(await screen.findByText("Proforma is archived")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Apply Proforma Prices" })).toBeInTheDocument();
  });

  it("reports protected bales after an article price edit, and closes the cell when posted trips block it", async () => {
    let answer: unknown = { repriced: 1, skippedPosted: 1 };
    const page = openDetail({ api: (api) => api.patch(`${ORDER}/bales/reprice-article`, () => answer) });
    await page.user.click(await screen.findByTestId("button-edit-price-0"));
    await page.user.type(screen.getByTestId("input-price-0"), "1{Enter}");
    expect(await screen.findByText("1 bale(s) updated; 1 protected dispatch bale(s) skipped.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("input-price-0")).toBeNull());

    answer = LOCKED;
    await page.user.click(screen.getByTestId("button-edit-price-0"));
    await page.user.type(screen.getByTestId("input-price-0"), "2{Enter}");
    expect(await screen.findByText("Trip accounting already posted")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("input-price-0")).toBeNull());
  });

  it("reverts a finalized invoice", async () => {
    const page = openDetail({ api: (api) => api.post(`${ORDER}/unfinalize`, { ok: true }) });
    await chooseAction(page, "button-unfinalize");
    await page.user.click(await screen.findByTestId("button-confirm-unfinalize"));
    expect(await screen.findByText("Invoice reverted successfully")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "POST", path: `${ORDER}/unfinalize`, body: undefined }]);
  });

  it("keeps a draft on screen when its deletion is refused", async () => {
    const page = openDetail({
      order: invoice({ status: "DRAFT", invoiceNumber: undefined }),
      api: (api) => api.delete(ORDER, respond(409, { message: "Bales are still reserved" })),
    });
    await chooseAction(page, "button-delete-invoice");
    await page.user.click(await screen.findByTestId("button-confirm-delete"));
    expect(await screen.findByText("Bales are still reserved")).toBeInTheDocument();
    expect(page.path()).toBe("/factory/sales/invoices/77");
  });

  it("explains a refused bale removal and forgets a cancelled exchange", async () => {
    const page = openDetail({
      api: (api) => api.delete(`${ORDER}/bales/:id`, respond(409, { message: "Trip already closed" })),
    });
    await page.user.click(await screen.findByTestId("button-bale-refs-0"));
    await page.user.click(await screen.findByTestId("button-remove-bale-502"));
    await page.user.click(await screen.findByTestId("button-confirm-remove-bale"));
    expect(await screen.findByText("Trip already closed")).toBeInTheDocument();
    const cancel = screen.queryByTestId("button-cancel-remove-bale");
    if (cancel) await page.user.click(cancel);

    await page.user.click(await screen.findByTestId("button-exchange-bale-501"));
    await page.user.type(await screen.findByTestId("input-exchange-bale-ref"), "R-400");
    await page.user.click(screen.getByTestId("button-cancel-exchange"));
    await page.user.click(await screen.findByTestId("button-exchange-bale-501"));
    expect(await screen.findByTestId("input-exchange-bale-ref")).toHaveValue("");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("input-exchange-bale-ref")).toBeNull());
    expect(page.sent("POST", `${ORDER}/bales/exchange`)).toEqual([]);
  });

  it.each([
    ["LOADING", "badge-status-loading", "Loading"],
    ["PENDING_VERIFICATION", "badge-status-verified", "Verified"],
    ["CANCELLED", "badge-status-cancelled", "Cancelled"],
    ["ARCHIVED", "badge-status-unknown", "ARCHIVED"],
  ])("names the %s status", async (status, badge, label) => {
    openDetail({ order: invoice({ status }) });
    expect((await screen.findAllByTestId(badge))[0]).toHaveTextContent(label);
  });

  it("warns when a charge was added without its ledger entry", async () => {
    const page = openDetail({
      api: (api) => api.post(`${ORDER}/charges`, { id: 20, warning: "No freight account is set" }),
    });
    await page.user.click(await screen.findByTestId("button-add-charge"));
    await page.user.type(await screen.findByTestId("input-new-charge-name"), "Port fee");
    await page.user.type(screen.getByTestId("input-new-charge-amount"), "12");
    await page.user.click(screen.getByTestId("select-new-charge-ledger"));
    await page.user.click(await screen.findByRole("option", { name: "Freight Expense" }));
    await page.user.click(screen.getByTestId("button-save-new-charge"));
    expect(await screen.findByText("No freight account is set")).toBeInTheDocument();
  });
});
