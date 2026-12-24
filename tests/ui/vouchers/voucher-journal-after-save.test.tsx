/** What the journal asks around saving: the Golden Coast template question and the WhatsApp statement. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { fill } from "../pageControls";
import { respond, type RenderPageOptions } from "../pageHarness";
import { CASH, RENT, openVouchers, pickAccount, setAmount, setType } from "./voucherJournalPage";

const POST = "/api/vouchers/journal";
const STATEMENT = "/api/accounts/12/send-statement-whatsapp";
const saved = { voucher: { id: 300 }, whatsapp: { prompt: true, accountId: 12, month: "2026-11" } };

async function save(api: NonNullable<RenderPageOptions["api"]>) {
  const page = openVouchers("journal", { confirmHost: true, api });
  await pickAccount(page, 0, RENT.name);
  await setAmount(page, 0, "10");
  fill("input-journal-narration-0", "Nov");
  fill("input-journal-effective-date", "2026-11-30");
  await page.user.click(screen.getByTestId("button-journal-add-row"));
  await setType(page, 1, "CR");
  await pickAccount(page, 1, CASH.name);
  await page.user.click(screen.getByTestId("button-save-journal-voucher"));
  return page;
}

describe("Golden Coast owner withdrawal", () => {
  const ask = () => respond(409, { code: "GC_OWNER_WITHDRAWAL_TEMPLATE_CONFIRM", message: "Looks like a withdrawal" });

  it.each([
    ["Use template", true],
    ["Post as entered", false],
  ])("%s posts the same journal with that answer", async (button, answer) => {
    let calls = 0;
    const page = await save((api) => api.post(POST, () => (calls++ === 0 ? ask() : { voucher: { id: 1 } })));
    expect(await screen.findByText("Looks like a withdrawal")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: button }));
    expect(await screen.findByText("Journal voucher created successfully")).toBeInTheDocument();
    const [first, second] = page.sent("POST", POST);
    expect(first).toMatchObject({ effectiveDate: "2026-11-30", entries: [{ narration: "Nov" }, { amount: "10" }] });
    expect(second).toMatchObject({ goldenCoastOwnerWithdrawalTemplate: answer, effectiveDate: "2026-11-30" });
  });
});

describe("WhatsApp statement after saving", () => {
  it("sends the month's statement when asked to", async () => {
    const page = await save((api) => {
      api.post(POST, saved);
      api.post(STATEMENT, { success: true });
    });
    expect(await screen.findByTestId("dialog-whatsapp-prompt")).toHaveTextContent("2026-11");
    await page.user.click(screen.getByTestId("button-whatsapp-send"));
    expect(await screen.findByText("Statement sent to WhatsApp")).toBeInTheDocument();
    expect(page.sent("POST", STATEMENT)).toEqual([expect.objectContaining({ month: "2026-11" })]);
  });

  it("says when WhatsApp refuses, and can be skipped", async () => {
    const page = await save((api) => {
      api.post(POST, saved);
      api.post(STATEMENT, respond(502, { message: "Instance is not authorised" }));
    });
    await page.user.click(await screen.findByTestId("button-whatsapp-send"));
    expect(await screen.findByText("WhatsApp send failed")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("dialog-whatsapp-prompt")).toBeNull());
  });

  it("sends nothing when skipped", async () => {
    const page = await save((api) => api.post(POST, saved));
    await page.user.click(await screen.findByTestId("button-whatsapp-skip"));
    await waitFor(() => expect(screen.queryByTestId("dialog-whatsapp-prompt")).toBeNull());
    expect(page.sent("POST", STATEMENT)).toEqual([]);
  });
});
