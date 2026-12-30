// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ConfirmHost } from "@/components/ConfirmHost";
import { resetInterfaceLanguage, setInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import { confirmSourceShortage, readSourceShortage, withShortageConfirmed } from "@/lib/transferShortageConfirmation";

const SHORTAGE = {
  code: "TRANSFER_CONFIRM_SHORTAGE",
  confirmation: "token-1",
  shortages: [{ source: 4, item: 9, available: "2", required: "5", closing: "-3" }],
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

afterEach(() => {
  cleanup();
  resetInterfaceLanguage();
});

describe("posting a transfer that leaves a source below zero", () => {
  it("recognizes only the server's shortage question and leaves the reply readable", async () => {
    const asked = reply(409, SHORTAGE);
    expect(await readSourceShortage(asked)).toMatchObject({ confirmation: "token-1" });
    expect(await asked.json()).toEqual(SHORTAGE);
    expect(await readSourceShortage(reply(409, { code: "STALE" }))).toBeNull();
    expect(await readSourceShortage(new Response("busy", { status: 409 }))).toBeNull();
    expect(await readSourceShortage(reply(200, SHORTAGE))).toBeNull();
  });

  it("shows the quantities and continues only when accepted", async () => {
    render(<ConfirmHost />);
    const accepted = confirmSourceShortage(SHORTAGE);
    expect((await screen.findByTestId("confirm-action-details")).textContent).toContain("2 − 5 = -3");
    expect(screen.getByText("Location 4 · Item 9")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Post transfer" }));
    await expect(accepted).resolves.toBeUndefined();

    const refused = confirmSourceShortage(SHORTAGE);
    const outcome = expect(refused).rejects.toThrow("Transfer posting cancelled.");
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await outcome;
  });

  it("asks in the user's language the first time, before that language was ever loaded", async () => {
    setInterfaceLanguage("fr");
    render(<ConfirmHost />);
    const refused = expect(confirmSourceShortage(SHORTAGE)).rejects.toThrow("Comptabilisation du transfert annulée.");
    expect(await screen.findByText("Emplacement 4 · Article 9")).toBeTruthy();
    fireEvent.keyDown(screen.getByTestId("dialog-confirm-action"), { key: "Escape" });
    await refused;
  });

  it("sends the server's confirmation with the original request", () => {
    const confirmed = withShortageConfirmed({ method: "POST", headers: { "x-csrf-token": "c" } }, SHORTAGE);
    const headers = new Headers(confirmed.headers);
    expect(confirmed.method).toBe("POST");
    expect(headers.get("x-csrf-token")).toBe("c");
    expect(headers.get("X-Transfer-Confirmation")).toBe("token-1");
  });
});
