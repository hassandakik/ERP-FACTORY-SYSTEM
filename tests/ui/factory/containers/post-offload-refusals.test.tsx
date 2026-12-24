/**
 * Post-offload charges: the choices a user makes on a charge (currency, account,
 * description), what is sent for them, and what happens when the server refuses.
 */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { pick } from "./containerFixtures";
import { BASE, openCharges, PREVIEW, RESULT, setDate } from "./postOffloadFixtures";

describe("Post-offload charge choices and refusals", () => {
  it("sends the chosen currency and account, and leaves out rows without an amount", async () => {
    const { page, dialog } = await openCharges((api) => {
      api.post(`${BASE}/preview`, PREVIEW);
      api.post(BASE, respond(409, { message: "The period is closed" }));
    });
    setDate(within(dialog).getByTestId("input-post-offload-date"), "2026-12-04");
    await page.user.click(within(dialog).getByRole("button", { name: "Add Row" }));
    expect(within(dialog).queryByRole("button", { name: "Save Charges" })).toBeNull();
    await page.user.type(within(dialog).getByTestId("input-poc-amount-0"), "75.5");
    await pick(page, within(dialog).getByTestId("select-poc-currency-0"), "GBP");
    await pick(page, within(dialog).getByTestId("select-poc-account-0"), "Port Charges");
    await page.user.click(within(dialog).getByRole("button", { name: "Add Row" }));
    await page.user.type(within(dialog).getByTestId("input-poc-description-1"), "No amount yet");

    await page.user.click(within(dialog).getByRole("button", { name: "Save Charges" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Review post-offload cost impact" });
    await page.user.click(within(confirm).getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("The period is closed")).toBeInTheDocument();
    expect(page.sent("POST", `${BASE}/preview`)).toEqual([
      {
        charges: [
          {
            description: "Post-offload charge",
            amount: "75.5",
            currencyCode: "GBP",
            ledgerAccountId: 502,
            supplierId: null,
          },
        ],
        txDate: "2026-12-04",
      },
    ]);
    // The refused charge stays on screen to be corrected.
    expect(within(dialog).getByTestId("input-poc-amount-0")).toHaveValue("75.5");
  });

  it("edits the description, currency and account, and shows why an edit was refused", async () => {
    let attempts = 0;
    const { page, dialog } = await openCharges((api) =>
      api.patch(`${BASE}/:id`, () => {
        attempts += 1;
        return attempts === 1 ? respond(409, { message: "Charge was changed by someone else" }) : RESULT;
      })
    );
    await page.user.click(within(dialog).getAllByRole("button", { name: "Edit charge" })[0]);
    const edit = await screen.findByRole("dialog", { name: "Edit Post-Offload Charge" });
    expect(within(edit).getByText("$0.60000000")).toBeInTheDocument();
    expect(within(edit).getByText("4,000 kg")).toBeInTheDocument();
    await page.user.clear(within(edit).getByPlaceholderText("e.g. Port duty"));
    await pick(page, within(edit).getByRole("combobox", { name: "Currency" }), "USD");
    await pick(page, within(edit).getByRole("combobox", { name: "Select account (optional)" }), "None");
    setDate(within(edit).getByLabelText("Date"), "2026-12-05");
    await page.user.click(within(edit).getByRole("button", { name: "Save Edit" }));
    expect(await screen.findByText("Charge was changed by someone else")).toBeInTheDocument();
    expect(page.sent("PATCH", `${BASE}/21`)).toEqual([
      {
        description: "Post-offload charge",
        amount: "100.00",
        currencyCode: "USD",
        ledgerAccountId: null,
        txDate: "2026-12-05",
        expectedVersion: 3,
      },
    ]);
    await page.user.click(within(edit).getByRole("button", { name: "Save Edit" }));
    expect(await within(edit).findByText("1 charge applied")).toBeInTheDocument();
    await page.user.click(within(edit).getAllByRole("button", { name: "Close" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("cannot save an edit without a positive amount and can be abandoned", async () => {
    const { page, dialog } = await openCharges();
    await page.user.click(within(dialog).getAllByRole("button", { name: "Edit charge" })[0]);
    const edit = await screen.findByRole("dialog", { name: "Edit Post-Offload Charge" });
    const amount = within(edit).getByPlaceholderText("0.00");
    await page.user.clear(amount);
    expect(within(edit).getByRole("button", { name: "Save Edit" })).toBeDisabled();
    await page.user.type(amount, "0");
    expect(within(edit).getByRole("button", { name: "Save Edit" })).toBeDisabled();
    await page.user.click(within(edit).getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("dialog", { name: "Post-Offload Charges" })).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("edits a legacy charge with its baseline rate, and refuses a rebuild at rate zero", async () => {
    const { page, dialog } = await openCharges((api) => {
      api.patch(`${BASE}/:id`, RESULT);
      api.patch(`${BASE}/:id/legacy-rebuild`, respond(422, { message: "Rate is out of range" }));
    });
    await page.user.click(within(dialog).getAllByRole("button", { name: "Edit charge" })[1]);
    const edit = await screen.findByRole("dialog", { name: "Edit Post-Offload Charge" });
    const rate = within(edit).getByPlaceholderText("e.g. 0.607861");
    expect(within(edit).queryByRole("button", { name: "Rebuild Rate Only" })).toBeNull();
    await page.user.type(rate, "0");
    await page.user.click(within(edit).getByRole("button", { name: "Rebuild Rate Only" }));
    expect(await screen.findByText("Enter supplier rate")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);

    await page.user.clear(rate);
    await page.user.type(rate, "0.6");
    await page.user.click(within(edit).getByRole("button", { name: "Rebuild Rate Only" }));
    expect(await screen.findByText("Rate is out of range")).toBeInTheDocument();
    await page.user.click(within(edit).getByRole("button", { name: "Save Edit" }));
    expect(await within(edit).findByText("1 charge applied")).toBeInTheDocument();
    expect(page.sent("PATCH", `${BASE}/22`)).toEqual([
      expect.objectContaining({ description: "Handling", legacyBaselineRate: 0.6, expectedVersion: 1 }),
    ]);
  });

  it("keeps the undo dialog open when the server refuses, and can be abandoned", async () => {
    const { page, dialog } = await openCharges((api) =>
      api.delete(`${BASE}/:id`, respond(409, { message: "Stock was already sold" }))
    );
    await page.user.click(within(dialog).getAllByRole("button", { name: "Undo charge" })[0]);
    const undo = await screen.findByRole("dialog", { name: "Undo Post-Offload Charge" });
    await page.user.click(within(undo).getByRole("button", { name: "Confirm Undo" }));
    expect(await screen.findByText("Stock was already sold")).toBeInTheDocument();
    await waitFor(() => expect(within(undo).getByRole("button", { name: "Confirm Undo" })).toBeEnabled());
    await page.user.click(within(undo).getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("dialog", { name: "Post-Offload Charges" })).toBeInTheDocument();
  });

  it("goes back to the charges after an undo whose rates and batches did not change", async () => {
    const { page, dialog } = await openCharges((api) =>
      api.delete(`${BASE}/:id`, {
        ...RESULT,
        message: "Charge reversed",
        supplierLockedRateBefore: null,
        supplierLockedRateAfter: null,
        supplierLockedRateOldExact: "0.62",
        supplierLockedRateNewExact: null,
        remainingFraction: 1,
        rawStockRowsUpdated: undefined,
        affectedBatches: [{ ...RESULT.affectedBatches[0], wasCompleted: false }],
      })
    );
    await page.user.click(within(dialog).getAllByRole("button", { name: "Undo charge" })[0]);
    const undo = await screen.findByRole("dialog", { name: "Undo Post-Offload Charge" });
    await page.user.click(within(undo).getByRole("button", { name: "Confirm Undo" }));
    const done = await screen.findByRole("dialog", { name: "Charge Undone" });
    expect(within(done).getByText("$0.62000000")).toBeInTheDocument();
    expect(within(done).queryByText(/of this container remains in inventory/)).toBeNull();
    expect(within(done).getByText("MIX-9")).not.toHaveTextContent("Completed");
    await page.user.click(within(done).getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("dialog", { name: "Post-Offload Charges" })).toBeInTheDocument();
  });

  it.each([
    ["Edit charge", "Edit Post-Offload Charge"],
    ["Undo charge", "Undo Post-Offload Charge"],
  ])("closes everything with Escape from %s", async (button, title) => {
    const { page, dialog } = await openCharges();
    await page.user.click(within(dialog).getAllByRole("button", { name: button })[0]);
    await screen.findByRole("dialog", { name: title });
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });
});
