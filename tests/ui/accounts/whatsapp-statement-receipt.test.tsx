/**
 * After a statement goes to WhatsApp the page follows its delivery receipt and
 * says how it ended. Following a receipt must never send the statement again.
 */
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Accounts from "@/pages/accounts/AccountsLegacy";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { CUSTOMER_STATEMENT, accountsApi } from "./accountsFixtures";

const SEND = "/api/accounts/7/send-statement-whatsapp";
const DEEP_LINK = "/accounts?accountId=7&accountType=customer";
const RECEIPT = { messageId: "m-1", senderInstanceId: "i-9" };

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", DEEP_LINK);
});
afterEach(() => vi.useRealTimers());

/** Sends the statement, then answers each receipt check with the next status (the last one repeats). */
async function sendAndFollow(...statuses: Array<string | null>) {
  let checks = 0;
  const api: RenderPageOptions["api"] = (a) => {
    accountsApi(a);
    a.get("/api/accounts/customer/7/transactions", CUSTOMER_STATEMENT);
    a.get("/api/accounts/:id/whatsapp-rule", { enabled: true, whatsappChatId: "chat-1", sendOnPayment: true });
    a.post(SEND, ({ body }) => {
      if (!(body as { receipt?: unknown }).receipt) return { success: true, deliveryStatus: "accepted", ...RECEIPT };
      const status = statuses[Math.min(checks++, statuses.length - 1)];
      return status === null ? respond(400, { message: "Gateway busy" }) : { deliveryStatus: status };
    });
  };
  const page = renderPage(<Accounts />, { route: DEEP_LINK, role: "Admin", api });
  const button = await screen.findByTestId("button-wa-send");
  vi.useFakeTimers({ shouldAdvanceTime: true });
  fireEvent.click(button);
  await screen.findByText("Statement queued by WhatsApp");
  const sent = () => page.sent("POST", SEND);
  const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  return { sent, pass };
}
const isCheck = (body: unknown) => typeof body === "object" && body !== null && "receipt" in body;

it("says the statement is sent, then that it was delivered, and stops asking", async () => {
  const { sent, pass } = await sendAndFollow("sent", "read");
  await pass(5_100);
  expect(await screen.findByText("Delivery to the recipient is not confirmed yet.")).toBeInTheDocument();
  await pass(20_100);
  expect(await screen.findByText("WhatsApp statement delivered")).toBeInTheDocument();
  await pass(60_000);
  expect(sent().filter(isCheck)).toEqual([
    { accountType: "customer", receipt: RECEIPT },
    { accountType: "customer", receipt: RECEIPT },
  ]);
  expect(sent().filter((body) => !isCheck(body))).toHaveLength(1);
});

it.each(["failed", "yellowCard"])("reports a delivery that ended as %s", async (status) => {
  const { sent, pass } = await sendAndFollow(status);
  await pass(5_100);
  expect(await screen.findByText("WhatsApp delivery failed or paused")).toBeInTheDocument();
  expect(screen.getByText(/Message ID: m-1$/)).toBeInTheDocument();
  await pass(60_000);
  expect(sent().filter(isCheck)).toHaveLength(1);
});

it("gives up after six unanswered checks without sending again", async () => {
  const { sent, pass } = await sendAndFollow(null);
  await pass(5_100);
  for (let check = 2; check <= 6; check++) await pass(20_100);
  expect(await screen.findByText("WhatsApp delivery not yet confirmed")).toBeInTheDocument();
  expect(screen.getByText("Check GREEN API before resending. Message ID: m-1")).toBeInTheDocument();
  await pass(60_000);
  expect(sent().filter(isCheck)).toHaveLength(6);
  expect(sent().filter((body) => !isCheck(body))).toHaveLength(1);
});
