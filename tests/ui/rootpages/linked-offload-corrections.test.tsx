/** Linked offload: reversing it and moving its date, both sent once and tied to the version on screen. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LinkedReceiptCorrectionControls } from "@/pages/LinkedReceiptCorrectionControls";
import type { OffloadDetailData } from "@/pages/offload-detail/OffloadDetailChargeRow";
import { renderPage, respond } from "../pageHarness";
import { answer, fill } from "../pageControls";

const TOGGLE = "/api/offloads/12/toggle-optional";
const show = (overrides: Partial<OffloadDetailData>) =>
  renderPage(
    <LinkedReceiptCorrectionControls
      offload={
        {
          id: 12,
          containerId: 40,
          containerNumber: "MSKU1",
          totalBales: 55,
          offloadedAt: "2026-12-09",
          linkedReceiptLifecycleVersion: 1,
          optional: false,
          ...overrides,
        } as OffloadDetailData
      }
    />,
    { route: "/offloads/12", confirmHost: true }
  );

describe("linked offload corrections", () => {
  it("reverses only after confirmation, then opens the container to enter it again", async () => {
    const page = show({ linkedReceiptReverseAvailable: true });
    page.api.post(TOGGLE, { reversed: true });
    const reverse = () => page.user.click(screen.getByTestId("button-reverse-linked-offload"));
    await reverse();
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(/MSKU1.*55/);
    await answer(page, /Cancel/);
    expect(page.writes()).toEqual([]);
    await reverse();
    await answer(page, "Reverse Offload");
    expect(await screen.findByText("Offload reversed — enter the corrected charges")).toBeInTheDocument();
    expect(page.path()).toBe("/containers/40");
    expect(page.sent("POST", TOGGLE)).toEqual([
      {
        linkedReceipt: {
          action: "reverse",
          expectedVersion: 1,
          expectedPostingDate: "2026-12-09",
          confirmedErroneousCharges: true,
          reason: "Reverse mistaken offload to enter corrected charges",
        },
      },
    ]);
  });

  it.each([
    [/does not change stock, sales, or journal amounts/, { linkedReceiptGitDateOnlyAvailable: true }],
    [/Stock and sales will not be changed/, { linkedReceiptHoldAvailable: true, linkedReceiptPeriodic: true }],
    [/related journal postings to the selected date/, { linkedReceiptCorrectionAvailable: true }],
  ])("explains the date change (%s) and sends the new date", async (explanation, overrides) => {
    const page = show(overrides);
    page.api.post(TOGGLE, respond(409, { message: "The offload changed" }));
    await page.user.click(screen.getByRole("button", { name: "Edit Offload Date" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(explanation)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Confirm" })).toBeDisabled();
    fill(dialog.getByLabelText("New offload date"), "2026-12-05");
    await page.user.click(dialog.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("The offload changed")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    page.api.post(TOGGLE, { optional: false });
    await page.user.click(dialog.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("Linked offload updated")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.sent("POST", TOGGLE).at(-1)).toEqual({
      linkedReceipt: {
        action: "correct-date",
        expectedVersion: 1,
        expectedPostingDate: "2026-12-09",
        postingDate: "2026-12-05",
        reason: "Correct linked offload date from 2026-12-09 to 2026-12-05",
      },
    });
  });

  it("offers nothing when no correction is available", () => {
    show({});
    expect(screen.queryByRole("button", { name: /Offload|Suspend|Restore/ })).toBeNull();
  });
});
