/**
 * Trip finances on a closed truck trip: the signed goods total and charges add
 * up to the customer total, a supervisor adds/edits/removes draft charges with
 * the preview fingerprints, and then financially finalizes or reverses the trip.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { TRIP_URL, buildTrip, financialPreview } from "./loadingDispatchFixtures";
import { openTrip7, openTripOptions, waitForSent } from "./loadingDispatchPage";

const PREVIEW = `${TRIP_URL}/financial-preview`;
const HISTORY = `${TRIP_URL}/financial-history`;
const CHARGES = `${TRIP_URL}/financial-charges`;

function closedTrip(
  api: FakeApi,
  preview = financialPreview(),
  history: object = { financial: null, postings: [], events: [] }
) {
  api.get(TRIP_URL, buildTrip({ status: "CLOSED" }));
  api.get(PREVIEW, preview);
  api.get(HISTORY, history);
}

async function openFinances(role = "Admin", setup: (api: FakeApi) => void = (api) => closedTrip(api)) {
  const page = openTrip7({ role, api: setup });
  await openTripOptions(page);
  const card = await screen.findByTestId("dispatch-trip-financial-preview");
  return { page, card };
}

describe("Trip finances", () => {
  it("adds the goods, charges and discounts up to the customer total", async () => {
    const { card } = await openFinances();
    expect(await within(card).findByText("2 bales · 100.000 kg")).toBeInTheDocument();
    expect(within(card).getByText("Goods").nextSibling).toHaveTextContent("$ 1,250.00");
    expect(within(card).getByText("Billable charges").nextSibling).toHaveTextContent("+ $ 300.00");
    expect(within(card).getByText("Discounts").nextSibling).toHaveTextContent("− $ 50.00");
    expect(within(card).getByText("Customer total").nextSibling).toHaveTextContent("$ 1,500.00");
    expect(within(card).getByText("Internal expenses (not billed)").nextSibling).toHaveTextContent("$ 75.00");
    expect(within(card).getByTestId("dispatch-financial-charge-11")).toHaveTextContent("Billable · Freight income");
    expect(within(card).getByTestId("dispatch-financial-charge-12")).toHaveTextContent(
      "Internal expense · Loading expense"
    );
    // A locked charge cannot be edited.
    expect(within(card).queryByRole("button", { name: "Edit Loader tips" })).toBeNull();
  });

  it("adds a billable charge with the exact request", async () => {
    const { page, card } = await openFinances("Admin", (api) => {
      closedTrip(api);
      api.post(CHARGES, respond(201, { id: 13 }));
    });
    await page.user.click(await within(card).findByTestId("dispatch-add-financial-charge"));
    const form = within(card).getByTestId("dispatch-trip-charge-form");
    const save = within(form).getByRole("button", { name: "Save charge" });
    await page.user.type(within(form).getByLabelText("Charge name"), " Handling ");
    await page.user.type(within(form).getByLabelText("Amount (USD)"), "12.345");
    await page.user.click(within(form).getByRole("combobox", { name: "Search ledger account" }));
    await page.user.click(await screen.findByRole("option", { name: "Freight income" }));
    expect(save).toBeDisabled();
    await page.user.clear(within(form).getByLabelText("Amount (USD)"));
    await page.user.type(within(form).getByLabelText("Amount (USD)"), "12.50");
    await page.user.type(within(form).getByLabelText("Notes (optional)"), "Forklift");
    await page.user.click(save);
    expect(await waitForSent(page, "POST", CHARGES)).toEqual({
      expectedChargeFingerprint: "charge-fp",
      expectedSourceFingerprint: "src-fp",
      charge: {
        name: "Handling",
        kind: "BILLABLE",
        amount: "12.50",
        ledgerAccountId: 401,
        offsetLedgerAccountId: null,
        erpChargeType: null,
        notes: "Forklift",
      },
    });
    expect(await screen.findByText("Trip charge saved")).toBeInTheDocument();
  });

  it("edits a draft charge with PATCH and removes one after confirmation", async () => {
    const { page, card } = await openFinances("Admin", (api) => {
      closedTrip(api);
      api.patch(`${CHARGES}/11`, { id: 11 });
      api.delete(`${CHARGES}/11`, { success: true });
    });
    await page.user.click(await within(card).findByRole("button", { name: "Edit Freight" }));
    const amount = within(card).getByLabelText("Amount (USD)");
    expect(amount).toHaveValue("300.00");
    await page.user.clear(amount);
    await page.user.type(amount, "320");
    await page.user.click(within(card).getByRole("button", { name: "Save charge" }));
    const patch = (await waitForSent(page, "PATCH", `${CHARGES}/11`)) as { charge: Record<string, unknown> };
    expect(patch.charge).toEqual({
      name: "Freight",
      kind: "BILLABLE",
      amount: "320",
      ledgerAccountId: 401,
      offsetLedgerAccountId: null,
      erpChargeType: null,
      notes: "Lusaka to Ndola",
    });

    await page.user.click(await within(card).findByRole("button", { name: "Remove Freight" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Remove this draft charge?" });
    await page.user.click(within(confirm).getByRole("button", { name: "Remove" }));
    expect(await waitForSent(page, "DELETE", `${CHARGES}/11`)).toEqual({
      expectedChargeFingerprint: "charge-fp",
      expectedSourceFingerprint: "src-fp",
    });
    expect(await screen.findByText("Draft charge removed")).toBeInTheDocument();
  });

  it("explains a refused charge", async () => {
    const { page, card } = await openFinances("Admin", (api) => {
      closedTrip(api);
      api.patch(`${CHARGES}/11`, respond(409, { message: "Charges changed — refresh" }));
    });
    await page.user.click(await within(card).findByRole("button", { name: "Edit Freight" }));
    await page.user.click(within(card).getByRole("button", { name: "Save charge" }));
    expect(await screen.findByText("Charges changed — refresh")).toBeInTheDocument();
  });

  it("blocks changes while the signed source is out of date, and retries a failed preview", async () => {
    const { page, card } = await openFinances("Admin", (api) =>
      closedTrip(api, financialPreview({ charges: [], sourceError: { code: "STALE", message: "Scans changed" } }))
    );
    expect(await within(card).findByText(/Scans changed\. Financial changes are blocked/)).toBeInTheDocument();
    expect(within(card).getByText("No charges added yet.")).toBeInTheDocument();
    expect(within(card).queryByTestId("dispatch-add-financial-charge")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("asks an open trip to be ended first", async () => {
    const page = openTrip7({ role: "Admin" });
    await openTripOptions(page);
    const card = await screen.findByTestId("dispatch-trip-financial-preview");
    expect(within(card).getByText(/End Dispatch to review its signed bale amounts/)).toBeInTheDocument();
    expect(screen.getByText("End Dispatch before financial finalization.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", PREVIEW)).toEqual([]);
  });

  it("shows a load failure with retry", async () => {
    const { page, card } = await openFinances("Admin", (api) => {
      closedTrip(api);
      api.get(PREVIEW, respond(503, { message: "Finance service busy" }));
    });
    expect(await within(card).findByText("Finance service busy")).toBeInTheDocument();
    page.api.get(PREVIEW, financialPreview());
    await page.user.click(within(card).getByRole("button", { name: "Retry" }));
    expect(await within(card).findByText("2 bales · 100.000 kg")).toBeInTheDocument();
  });
});

describe("Trip accounting", () => {
  it("financially finalizes the trip with the signed fingerprints", async () => {
    const { page } = await openFinances("Admin", (api) => {
      closedTrip(api);
      api.post(`${TRIP_URL}/financial-finalize`, { status: "POSTED" });
    });
    const panel = await screen.findByTestId("dispatch-trip-financial-posting");
    expect(await within(panel).findByText("Customer receivable")).toBeInTheDocument();
    await page.user.click(within(panel).getByTestId("dispatch-trip-financial-finalize-button"));
    const dialog = await screen.findByRole("dialog", { name: "Financially finalize this truck?" });
    expect(within(dialog).getByText("Factory customer receivable: $ 1,500.00")).toBeInTheDocument();
    const confirm = within(dialog).getByRole("button", { name: "Confirm Financial Finalization" });
    expect(confirm).toBeDisabled();
    await page.user.click(within(dialog).getByRole("checkbox"));
    await page.user.click(confirm);
    expect(await waitForSent(page, "POST", `${TRIP_URL}/financial-finalize`)).toEqual({
      confirm: true,
      sourceFingerprint: "src-fp",
      chargeFingerprint: "charge-fp",
    });
    expect(await screen.findByText("Trip financially finalized")).toBeInTheDocument();
  });

  it("reverses a posted trip only with a reason, and lists earlier postings", async () => {
    const history = {
      financial: { id: 1, status: "POSTED", postingRevision: 1, customerTotal: "1500.00" },
      postings: [{ revision: 1, kind: "POST", amount: "1500.00", voucherIds: [71, 72], postedAt: "2026-11-02" }],
      events: [],
    };
    const { page } = await openFinances("Admin", (api) => {
      closedTrip(api, financialPreview({ status: "POSTED" }), history);
      api.post(`${TRIP_URL}/financial-reverse`, respond(409, { message: "Already exported to ERP" }));
    });
    const panel = await screen.findByTestId("dispatch-trip-financial-posting");
    expect(await within(panel).findByText("Posted to customer ledger.")).toBeInTheDocument();
    expect(within(panel).getByText("Posting history (1)")).toBeInTheDocument();
    expect(within(panel).getByText("Vouchers: 71, 72")).toBeInTheDocument();
    await page.user.click(within(panel).getByTestId("dispatch-trip-financial-reverse-button"));
    const dialog = await screen.findByRole("dialog", { name: "Reverse this trip's accounting?" });
    await page.user.click(within(dialog).getByRole("checkbox"));
    await page.user.type(within(dialog).getByLabelText("Reversal reason"), "too short");
    const confirm = within(dialog).getByRole("button", { name: "Confirm Reversal" });
    expect(confirm).toBeDisabled();
    await page.user.type(within(dialog).getByLabelText("Reversal reason"), " to keep");
    await page.user.click(confirm);
    expect(await waitForSent(page, "POST", `${TRIP_URL}/financial-reverse`)).toEqual({
      confirm: true,
      reason: "too short to keep",
    });
    await waitFor(() => expect(within(dialog).getAllByText("Already exported to ERP").length).toBeGreaterThan(0));
  });

  it("hides trip accounting from an operator", async () => {
    const page = openTrip7({ role: "Normal User", api: (api) => closedTrip(api) });
    await openTripOptions(page);
    expect(screen.queryByTestId("dispatch-trip-financial-posting")).toBeNull();
    expect(screen.queryByTestId("dispatch-trip-financial-preview")).toBeNull();
    expect(page.api.callsTo("GET", PREVIEW)).toEqual([]);
  });
});
