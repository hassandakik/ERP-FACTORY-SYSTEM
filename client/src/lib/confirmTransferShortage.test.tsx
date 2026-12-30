import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ConfirmHost } from "@/components/ConfirmHost";
import { confirmTransferShortage } from "./confirmTransferShortage";

const refusal = () =>
  new Response(
    JSON.stringify({
      code: "TRANSFER_CONFIRM_SHORTAGE",
      confirmation: "token-1",
      shortages: [{ source: 7, item: 12, available: "3", required: "5", closing: "-2" }],
    }),
    { status: 409 }
  );

describe("confirmTransferShortage", () => {
  afterEach(cleanup);

  it("shows the shortage and returns the server's code once confirmed", async () => {
    render(createElement(ConfirmHost));
    const answer = confirmTransferShortage(refusal());
    expect((await screen.findByTestId("confirm-action-details")).textContent).toContain("3 − 5 = -2");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Confirm" })));
    await expect(answer).resolves.toBe("token-1");
  });

  it("stops the posting when it is declined", async () => {
    render(createElement(ConfirmHost));
    const answer = expect(confirmTransferShortage(refusal())).rejects.toThrow("Transfer posting cancelled.");
    await screen.findByTestId("confirm-action-details");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })));
    await answer;
  });

  it("leaves every other reply alone, still readable", async () => {
    const other = new Response(JSON.stringify({ message: "Changed" }), { status: 409 });
    await expect(confirmTransferShortage(other)).resolves.toBeNull();
    await expect(other.json()).resolves.toEqual({ message: "Changed" });
    await expect(confirmTransferShortage(new Response("{}", { status: 200 }))).resolves.toBeNull();
  });
});
