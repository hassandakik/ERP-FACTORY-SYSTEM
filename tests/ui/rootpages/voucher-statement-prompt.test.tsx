/** After a voucher is saved: the offer to send the account's monthly statement by WhatsApp. */
import { useState } from "react";
import { screen, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import type { AppMode } from "@/lib/factoryApi";
import type { WhatsAppPromptState } from "@/lib/whatsapp-prompt";
import { VoucherWhatsAppPromptDialog } from "@/pages/vouchers/VoucherWhatsAppPromptDialog";
import { renderPage, respond } from "../pageHarness";
import { answer } from "../pageControls";

function Prompt({ mode }: { mode: AppMode }) {
  const [prompt, setPrompt] = useState<WhatsAppPromptState>({
    accountId: 7,
    accountType: "customer",
    month: "2026-11",
  });
  return <VoucherWhatsAppPromptDialog prompt={prompt} setPrompt={setPrompt} appMode={mode} />;
}
const closed = () => waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

it.each<[AppMode, string]>([
  ["erp", "/api/accounts/7/send-statement-whatsapp"],
  ["factory", "/api/factory/accounts/7/send-statement-whatsapp"],
])("sends the month's statement once from %s", async (mode, url) => {
  const page = renderPage(<Prompt mode={mode} />, { appMode: mode });
  page.api.post(url, { success: true });
  expect(screen.getByRole("alertdialog")).toHaveTextContent("send the 2026-11 statement now");
  await answer(page, "Send Now");
  expect(await screen.findByText("Statement sent to WhatsApp")).toBeInTheDocument();
  expect(page.sent("POST", url)).toEqual([{ month: "2026-11", accountType: "customer" }]);
  await closed();
});

it("reports a refusal, and sends nothing when skipped", async () => {
  const page = renderPage(<Prompt mode="erp" />);
  page.api.post("/api/accounts/7/send-statement-whatsapp", respond(422, { message: "No chat configured" }));
  await answer(page, "Send Now");
  expect(await screen.findByText("No chat configured")).toBeInTheDocument();
  page.unmount();
  const skipped = renderPage(<Prompt mode="erp" />);
  await answer(skipped, "Skip for Now");
  await closed();
  expect(skipped.writes()).toEqual([]);
});
