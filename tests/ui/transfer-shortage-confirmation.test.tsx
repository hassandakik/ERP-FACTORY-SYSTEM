/**
 * A stock transfer refused for too little source stock is sent again, with the
 * server's confirmation, only after the user agrees in the app's own dialog.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmHost } from "@/components/ConfirmHost";
import { apiRequest } from "@/lib/queryClient";

const shortage = {
  code: "TRANSFER_CONFIRM_SHORTAGE",
  message: "Confirm negative source stock before posting this transfer.",
  confirmation: "token-1",
  shortages: [{ source: 3, item: 5, available: "1", required: "4", closing: "-3" }],
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let sent: Headers[];

beforeEach(() => {
  sent = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url).includes("csrf-token")) return reply(200, { csrfToken: "csrf" });
      const headers = new Headers(init?.headers);
      sent.push(headers);
      return headers.get("X-Transfer-Confirmation") === "token-1"
        ? reply(200, { success: true })
        : reply(409, shortage);
    })
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("confirming a transfer that leaves its source short", () => {
  it("shows the shortage and sends the transfer again once the user agrees", async () => {
    render(<ConfirmHost />);
    const answer = apiRequest("POST", "/api/stock-transfers", { items: [] });
    const details = await screen.findByTestId("confirm-action-details");
    expect(details).toHaveTextContent("Location 3, item 5");
    expect(details).toHaveTextContent("1 − 4 = -3");
    expect(sent).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect((await answer).status).toBe(200);
    expect(sent).toHaveLength(2);
  });

  it("sends nothing more when the user cancels", async () => {
    render(<ConfirmHost />);
    const answer = apiRequest("POST", "/api/stock-transfers", { items: [] });
    const refused = expect(answer).rejects.toThrow("Transfer posting cancelled.");
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await refused;
    await waitFor(() => expect(screen.queryByTestId("confirm-action-details")).toBeNull());
    expect(sent).toHaveLength(1);
  });
});
