/** The guarantee tab: posting, moving to cash, applying as rent and undoing. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { answer, choose, fill } from "../pageControls";
import { respond, type RenderPageOptions } from "../pageHarness";
import { ERP, PROPERTIES, contract, openRentals, openUnit, payment, unit } from "./rentalPage";

type Fields = Parameters<typeof contract>[1];
async function openGuarantee(fields: Fields, options: Parameters<typeof openRentals>[0] = {}) {
  const { page } = openRentals({ units: [unit(1, "A1", { contract: contract(1, fields) })], ...options });
  return { page, dialog: await openUnit(page, "A1", "Guarantee") };
}
const refused = (path: string): RenderPageOptions => ({
  api: (api) => api.post(path, respond(409, { message: "Period is closed" })),
});

describe("a Properties guarantee", () => {
  it("posts the received guarantee to the rent cashbox", async () => {
    const { page, dialog } = await openGuarantee({});
    expect(dialog.getByText("Not Posted")).toBeInTheDocument();
    expect(await dialog.findByLabelText("Account (where deposit is held)")).toHaveTextContent("Rent cashbox");
    const section = within(screen.getByText("Post Guarantee to Statement").parentElement ?? document.body);
    fill(section.getByLabelText("Amount ($)"), "550");
    fill(section.getByLabelText("Date"), "2026-01-06");
    fill(section.getByLabelText("Notes"), "Paid in cash");
    await page.user.click(dialog.getByRole("button", { name: "Post to Statement" }));
    expect(await screen.findByText("Guarantee posted to statement")).toBeInTheDocument();
    expect(page.sent("POST", `${PROPERTIES}/contracts/1/guarantee-to-statement`)).toEqual([
      expect.objectContaining({
        amount: "550",
        cashAccountId: 72,
        paymentDate: "2026-01-06",
        notes: "Paid in cash",
      }),
    ]);
  });

  it("moves what is left to a chosen cash account", async () => {
    const { page, dialog } = await openGuarantee({ guaranteePostedAmount: "150.00", guaranteePostedToStatement: true });
    expect(dialog.getByText("Active")).toBeInTheDocument();
    expect(dialog.getByText("Remaining to post").nextElementSibling).toHaveTextContent("$450");
    const section = within(screen.getByText("Move Guarantee to Cash").parentElement ?? document.body);
    expect(section.getByLabelText("Amount ($)")).toHaveValue("450.00");
    await choose(page, section.getByLabelText("Target Cash Account"), "Main cash");
    fill(section.getByLabelText("Date"), "2026-01-07");
    fill(section.getByLabelText("Notes"), "Safe");
    await page.user.click(section.getByRole("button", { name: "Move to Cash" }));
    expect(await screen.findByText("Guarantee moved to cash successfully")).toBeInTheDocument();
    expect(page.sent("POST", `${PROPERTIES}/contracts/1/guarantee-to-cash`)).toEqual([
      expect.objectContaining({ amount: "450.00", cashAccountId: 71, paymentDate: "2026-01-07", notes: "Safe" }),
    ]);
  });

  it("applies the guarantee as rent, up to what remains", async () => {
    const { page, dialog } = await openGuarantee({});
    const section = within(screen.getByText("Apply Guarantee as Rent").closest(".border") as HTMLElement);
    const amount = section.getByLabelText("Amount");
    const apply = section.getByRole("button", { name: "Apply as Rent" });
    expect(amount).toHaveValue("200.00");
    fill(amount, "700");
    expect(section.getByText("Exceeds remaining balance of $600")).toBeInTheDocument();
    expect(apply).toBeDisabled();
    await page.user.click(section.getByRole("button", { name: "Use all remaining" }));
    fill(section.getByLabelText("Apply from date"), "2026-05-01");
    fill(section.getByLabelText("Notes (optional)"), "Arrears");
    await page.user.click(apply);
    expect(await screen.findByText("Guarantee applied to rent")).toBeInTheDocument();
    expect(page.sent("POST", `${PROPERTIES}/contracts/1/guarantee-to-rent`)).toEqual([
      expect.objectContaining({ amount: "600.00", paymentDate: "2026-05-01", notes: "Arrears" }),
    ]);
    expect(dialog.queryByText(/The guarantee was applied toward rent/)).toBeNull();
  });

  it("reverses an applied guarantee only after a second confirmation", async () => {
    const replies = [respond(409, { message: "Month is closed" }), { reversed: 2 }];
    const { page, dialog } = await openGuarantee(
      {},
      {
        detail: {
          postedPayments: [
            payment(1, { amount: "300.00", notes: "[Guarantee applied] March" }),
            payment(2, { amount: "300.00", notes: "[Guarantee applied] April" }),
            payment(3, { notes: "Cash" }),
          ],
        },
        api: (api) => api.post(`${PROPERTIES}/contracts/1/undo-guarantee-as-rent`, () => replies.shift()),
      }
    );
    expect(dialog.getByText(/fully applied as rent — nothing left to apply/)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Apply as Rent" })).toBeDisabled();
    const undo = () => page.user.click(dialog.getByRole("button", { name: "Undo Guarantee as Rent" }));
    await undo();
    expect(dialog.getByText(/This will reverse 2 payment\(s\) totalling \$600/)).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    await undo();
    await page.user.click(dialog.getByRole("button", { name: "Yes, Reverse" }));
    expect(await screen.findByText("Month is closed")).toBeInTheDocument();
    await undo();
    await page.user.click(dialog.getByRole("button", { name: "Yes, Reverse" }));
    expect(await screen.findByText(/2 payment\(s\) removed/)).toBeInTheDocument();
    expect(page.sent("POST", `${PROPERTIES}/contracts/1/undo-guarantee-as-rent`)).toHaveLength(2);
  });

  it("offers one month's rent from what is left, and nothing without an amount", async () => {
    const { page, dialog } = await openGuarantee(
      { guaranteePostedAmount: null },
      { detail: { postedPayments: [payment(1, { amount: "450.00", notes: "[Guarantee applied] March" })] } }
    );
    expect(dialog.getByText("1 payment — $450.00")).toBeInTheDocument();
    expect(dialog.getByText(/applied toward rent on 1 month\. Clicking/)).toBeInTheDocument();
    const section = within(screen.getByText("Apply Guarantee as Rent").closest(".border") as HTMLElement);
    expect(section.getByLabelText("Amount")).toHaveValue("150.00");
    fill(section.getByLabelText("Amount"), "");
    expect(section.getByRole("button", { name: "Apply as Rent" })).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("has nothing to apply or move on a contract without a guarantee", async () => {
    const { page, dialog } = await openGuarantee({
      guaranteeAmount: "",
      guaranteePostedAmount: null,
      rentalAmount: "",
    });
    expect(dialog.getByRole("button", { name: "Apply as Rent" })).toBeDisabled();
    const move = within(screen.getByText("Move Guarantee to Cash").parentElement ?? document.body);
    expect(move.getByLabelText("Amount ($)")).toHaveValue("0.00");
    expect(page.writes()).toEqual([]);
  });

  it("resets the posted status after confirmation", async () => {
    const { page, dialog } = await openGuarantee(
      { guaranteePostedToStatement: true },
      { confirmHost: true, api: (api) => api.delete(`${PROPERTIES}/contracts/1/guarantee-to-statement`, { ok: true }) }
    );
    await page.user.click(dialog.getByRole("button", { name: "Reset Status" }));
    await answer(page, /Reset/);
    expect(await screen.findByText("Guarantee status reset")).toBeInTheDocument();
    expect(page.sent("DELETE", `${PROPERTIES}/contracts/1/guarantee-to-statement`)).toHaveLength(1);
  });

  it.each([
    ["Post to Statement", "guarantee-to-statement"],
    ["Move to Cash", "guarantee-to-cash"],
    ["Apply as Rent", "guarantee-to-rent"],
  ])("says why '%s' was refused", async (name, path) => {
    const { page, dialog } = await openGuarantee({}, refused(`${PROPERTIES}/contracts/1/${path}`));
    const button = dialog.getByRole("button", { name });
    await waitFor(() => expect(button).toBeEnabled());
    await page.user.click(button);
    expect(await screen.findByText("Period is closed")).toBeInTheDocument();
  });
});

describe("a guarantee the company pays for its own shop", () => {
  it("uses the tenant's wording and needs a cash account to recover it", async () => {
    const { page, dialog } = await openGuarantee({}, { module: "ERP" });
    expect(dialog.getByText("Post Guarantee Paid")).toBeInTheDocument();
    const recover = dialog.getByRole("button", { name: "Recover to Cash" });
    expect(recover).toBeDisabled();
    // Without an account only the status is recorded.
    await page.user.click(dialog.getByRole("button", { name: "Post to Statement" }));
    await waitFor(() =>
      expect(page.sent("POST", `${ERP}/contracts/1/guarantee-to-statement`)).toEqual([
        expect.objectContaining({ amount: "600.00", cashAccountId: null }),
      ])
    );
    await choose(page, dialog.getByLabelText("Cash account (received into)"), "Rent cashbox");
    await page.user.click(recover);
    await waitFor(() =>
      expect(page.sent("POST", `${ERP}/contracts/1/guarantee-to-cash`)).toEqual([
        expect.objectContaining({ amount: "600.00", cashAccountId: 72 }),
      ])
    );
  });
});
