/** Posting a transfer the server refuses for negative source stock: the ERP's own question, then one confirmed resend. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmHost } from "@/components/ConfirmHost";
import { setInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import { resendReviewedShortage } from "@/lib/transferShortageConfirmation";

const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status });
const refusal = () =>
  json(
    {
      code: "TRANSFER_CONFIRM_SHORTAGE",
      confirmation: "token-1",
      shortages: [{ source: 5, item: 12, available: "3", required: "7", closing: "-4" }],
    },
    409
  );
const request = {
  url: "/api/vouchers/9/finalize",
  init: { method: "POST", body: "{}", headers: { "X-CSRF-Token": "csrf" } },
};
const network = vi.fn<typeof fetch>();

describe("negative source stock on a transfer", () => {
  beforeEach(() => {
    network.mockReset().mockImplementation(async () => json({ success: true }, 200));
    vi.stubGlobal("fetch", network);
    render(<ConfirmHost />);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setInterfaceLanguage("en");
  });

  it("shows the shortage and repeats the same request with the confirmation once accepted", async () => {
    const answer = resendReviewedShortage(refusal(), request, null);
    expect(await screen.findByText("Post this transfer with negative source stock?")).toBeTruthy();
    expect(screen.getByText(/Location 5, item 12/)).toBeTruthy();
    expect(screen.getByText(/3 − 7 = -4/)).toBeTruthy();
    expect(network).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Post transfer" }));
    expect((await answer).status).toBe(200);
    expect(network).toHaveBeenCalledTimes(1);
    const [url, init] = network.mock.calls[0];
    expect([url, init?.method, init?.body]).toEqual([request.url, "POST", "{}"]);
    const headers = new Headers(init?.headers);
    expect([headers.get("X-CSRF-Token"), headers.get("X-Transfer-Confirmation")]).toEqual(["csrf", "token-1"]);
  });

  it("posts nothing when the user cancels", async () => {
    const answer = resendReviewedShortage(refusal(), request, null);
    const refused = expect(answer).rejects.toThrow("Transfer posting cancelled.");
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await refused;
    expect(network).not.toHaveBeenCalled();
  });

  it("asks in the user's language", async () => {
    setInterfaceLanguage("fr");
    const answer = resendReviewedShortage(refusal(), request, null);
    fireEvent.click(await screen.findByRole("button", { name: "Valider le transfert" }));
    await answer;
  });

  it("leaves every other answer alone", async () => {
    for (const response of [
      json({ ok: true }, 200),
      json({ code: "OTHER" }, 409),
      new Response("busy", { status: 409 }),
    ])
      expect(await resendReviewedShortage(response, request, null)).toBe(response);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(network).not.toHaveBeenCalled();
  });
});
