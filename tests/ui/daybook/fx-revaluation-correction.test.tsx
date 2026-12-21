/**
 * Daybook: correcting the business date of an FX revaluation voucher.
 * The dialog previews the corrected journal, lets an accountant override USD
 * adjustments per account, and only posts a preview that matches what is on screen.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { FxRevaluationCorrectionDialog } from "@/pages/daybook/FxRevaluationCorrectionDialog";
import type { Voucher } from "@/pages/daybook/types";

const VOUCHER = { id: 77, voucherNumber: "FXR-0012", voucherDate: "2026-11-30T00:00:00.000Z" } as Voucher;
const PREVIEW_URL = "/api/accounting/monetary-fx/revaluation/77/correction-preview";
const CORRECT_URL = "/api/accounting/monetary-fx/revaluation/77/correct";

const line = (over: Record<string, unknown> = {}) => ({
  accountKind: "bank",
  accountId: 5,
  accountName: "Ecobank CFA",
  currency: "CFA",
  adjustmentUsd: "-12.40",
  automaticAdjustmentUsd: "-12.40",
  manuallyOverridden: false,
  ...over,
});
const preview = (over: Record<string, unknown> = {}) => ({
  status: "ready",
  originalVoucherNumber: "FXR-0012",
  originalDate: "2026-11-30",
  targetDate: "2026-11-29",
  reversalDate: "2026-11-30",
  originalUsdTotal: "1,250.00",
  correctedUsdTotal: "1,237.60",
  netGainUsd: "-12.40",
  lines: [
    line(),
    line({
      accountKind: "customer",
      accountId: 9,
      accountName: "Diallo Trading",
      adjustmentUsd: "3.10",
      automaticAdjustmentUsd: "3.10",
    }),
  ],
  blockers: [],
  previewKey: "pk-1",
  ...over,
});

function open(api: RenderPageOptions["api"], sameDateByDefault = false) {
  const onOpenChange = vi.fn();
  const page = renderPage(
    <FxRevaluationCorrectionDialog
      open
      onOpenChange={onOpenChange}
      voucher={VOUCHER}
      sameDateByDefault={sameDateByDefault}
    />,
    {
      role: "Accountant",
      api,
    },
  );
  return { page, onOpenChange, dialog: screen.getByRole("dialog", { name: "Correct FX Revaluation" }) };
}

const confirmButton = () => screen.getByRole("button", { name: "Confirm correction" });

describe("FX revaluation correction dialog", () => {
  it("previews the day before the original and posts exactly the previewed correction", async () => {
    const { page, dialog } = open((api) => {
      api.get(PREVIEW_URL, preview());
      api.post(CORRECT_URL, { reversalVoucherNumber: "FXR-0013", correctedVoucherNumber: "FXR-0014" });
    });
    expect(within(dialog).getByLabelText("Correct accounting date")).toHaveValue("2026-11-29");
    expect(confirmButton()).toBeDisabled();

    await page.user.click(within(dialog).getByRole("button", { name: "Preview correction" }));
    expect(await within(dialog).findByText("$1,237.60")).toBeInTheDocument();
    expect(within(dialog).getByText("$1,250.00")).toBeInTheDocument();
    expect(within(dialog).getByText("$-12.40")).toBeInTheDocument();
    expect(page.api.callsTo("GET", PREVIEW_URL)[0].query.get("targetDate")).toBe("2026-11-29");
    expect(page.api.callsTo("GET", PREVIEW_URL)[0].query.has("overrides")).toBe(false);
    expect(within(dialog).getByLabelText("USD adjustment for Ecobank CFA")).toHaveValue("-12.40");

    await page.user.click(confirmButton());
    await waitFor(() =>
      expect(page.sent("POST", CORRECT_URL)).toEqual([
        {
          targetDate: "2026-11-29",
          previewKey: "pk-1",
          reason: "FX revaluation posted on the wrong business date",
          amountOverrides: [],
        },
      ]),
    );
    expect(await within(dialog).findByRole("status")).toHaveTextContent(
      "Posted FXR-0014 dated 2026-11-29. Reversal: FXR-0013.",
    );
    expect(screen.queryByRole("button", { name: "Confirm correction" })).toBeNull();
    expect(within(dialog).getByLabelText("Audit reason")).toBeDisabled();
  });

  it("defaults Zambia amount edits to the original date and requires a manual explanation", async () => {
    const cash = line({ accountName: "Zambia cash", currency: "ZMW" });
    const { page, dialog } = open((api) => {
      let calls = 0;
      api.get(PREVIEW_URL, () =>
        preview({
          targetDate: "2026-11-30",
          lines: [calls++ === 0 ? cash : { ...cash, adjustmentUsd: "10.25", manuallyOverridden: true }],
        }),
      );
      api.post(CORRECT_URL, { reversalVoucherNumber: "FXR-0013", correctedVoucherNumber: "FXR-0014" });
    }, true);
    expect(within(dialog).getByLabelText("Correct accounting date")).toHaveValue("2026-11-30");
    await page.user.click(within(dialog).getByRole("button", { name: "Preview correction" }));
    const amount = await within(dialog).findByLabelText("USD adjustment for Zambia cash");
    expect(confirmButton()).toBeDisabled();
    await page.user.clear(amount);
    await page.user.type(amount, "10.25");
    await page.user.click(within(dialog).getByRole("button", { name: "Recalculate edited amounts" }));
    await within(dialog).findByText(/Update Audit reason/);
    expect(confirmButton()).toBeDisabled();
    const note = within(dialog).getByLabelText("Audit reason");
    await page.user.clear(note);
    await page.user.type(note, "Correct USD amount using closing bank statement");
    await waitFor(() => expect(confirmButton()).toBeEnabled());
    await page.user.click(confirmButton());
    await waitFor(() =>
      expect(page.sent("POST", CORRECT_URL)).toEqual([
        {
          targetDate: "2026-11-30",
          previewKey: "pk-1",
          reason: "Correct USD amount using closing bank statement",
          amountOverrides: [{ accountKind: "bank", accountId: 5, adjustmentUsd: "10.25" }],
        },
      ]),
    );
  });

  it("shows blockers and refuses to post a blocked preview", async () => {
    const { page, dialog } = open((api) =>
      api.get(
        PREVIEW_URL,
        preview({ status: "blocked", previewKey: null, blockers: ["A later revaluation exists for Ecobank CFA."] }),
      ),
    );
    await page.user.click(within(dialog).getByRole("button", { name: "Preview correction" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("A later revaluation exists for Ecobank CFA.");
    expect(within(dialog).getByLabelText("USD adjustment for Ecobank CFA")).toBeDisabled();
    expect(confirmButton()).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("surfaces a preview error from the server and sends nothing", async () => {
    const { page, dialog } = open((api) =>
      api.get(PREVIEW_URL, respond(409, { message: "The period containing 2026-11-29 is locked." })),
    );
    await page.user.click(within(dialog).getByRole("button", { name: "Preview correction" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("The period containing 2026-11-29 is locked.");
    expect(confirmButton()).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("drops the preview when the date changes, so a stale preview cannot be confirmed", async () => {
    const { page, dialog } = open((api) => api.get(PREVIEW_URL, preview()));
    await page.user.click(within(dialog).getByRole("button", { name: "Preview correction" }));
    await within(dialog).findByText("$1,237.60");
    const date = within(dialog).getByLabelText("Correct accounting date");
    await page.user.clear(date);
    await page.user.type(date, "2026-11-27");
    expect(within(dialog).queryByText("$1,237.60")).toBeNull();
    expect(confirmButton()).toBeDisabled();
  });

  it("recalculates edited USD amounts and requires a documented reason before posting overrides", async () => {
    const overridden = preview({
      lines: [line({ adjustmentUsd: "-10.00", manuallyOverridden: true }), preview().lines[1]],
      netGainUsd: "-10.00",
      previewKey: "pk-2",
    });
    const { page, dialog } = open((api) => {
      let calls = 0;
      api.get(PREVIEW_URL, () => (calls++ === 0 ? preview() : overridden));
      api.post(CORRECT_URL, { reversalVoucherNumber: "FXR-0013", correctedVoucherNumber: "FXR-0014" });
    });
    await page.user.click(within(dialog).getByRole("button", { name: "Preview correction" }));
    const amount = await within(dialog).findByLabelText("USD adjustment for Ecobank CFA");
    await page.user.clear(amount);
    await page.user.type(amount, "-10.00");

    expect(within(dialog).getByRole("status")).toHaveTextContent(
      "Amounts changed. Click Recalculate edited amounts before confirming.",
    );
    expect(confirmButton()).toBeDisabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Recalculate edited amounts" }));

    await waitFor(() => expect(page.api.callsTo("GET", PREVIEW_URL)).toHaveLength(2));
    // Only the edited account is sent as an override; the untouched customer line keeps its calculated amount.
    expect(JSON.parse(page.api.callsTo("GET", PREVIEW_URL)[1].query.get("overrides") ?? "null")).toEqual([
      { accountKind: "bank", accountId: 5, adjustmentUsd: "-10.00" },
    ]);
    expect(
      await within(dialog).findByText(
        "Update Audit reason to explain why your manually entered USD amounts are correct.",
      ),
    ).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();

    const reason = within(dialog).getByLabelText("Audit reason");
    await page.user.clear(reason);
    await page.user.type(reason, "Too short");
    expect(confirmButton()).toBeDisabled();
    expect(page.writes()).toEqual([]);

    await page.user.clear(reason);
    await page.user.type(reason, "Bank confirmed the 29 Nov closing rate in writing");
    await page.user.click(confirmButton());
    await waitFor(() =>
      expect(page.sent("POST", CORRECT_URL)).toEqual([
        {
          targetDate: "2026-11-29",
          previewKey: "pk-2",
          reason: "Bank confirmed the 29 Nov closing rate in writing",
          amountOverrides: [{ accountKind: "bank", accountId: 5, adjustmentUsd: "-10.00" }],
        },
      ]),
    );
  });

  it("shows the server's refusal when posting fails and clears the preview", async () => {
    const { page, dialog } = open((api) => {
      api.get(PREVIEW_URL, preview());
      api.post(CORRECT_URL, respond(409, { message: "Preview expired; preview again." }));
    });
    await page.user.click(within(dialog).getByRole("button", { name: "Preview correction" }));
    await within(dialog).findByText("$1,237.60");
    await page.user.click(confirmButton());
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Preview expired; preview again.");
    expect(within(dialog).queryByText("$1,237.60")).toBeNull();
    expect(confirmButton()).toBeDisabled();
  });

  it("closes through the Close button", async () => {
    const { page, dialog, onOpenChange } = open(() => undefined);
    await page.user.click(within(dialog).getAllByRole("button", { name: "Close" })[0]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
