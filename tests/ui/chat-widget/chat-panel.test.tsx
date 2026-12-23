/** The assistant panel itself: availability, opening, sending, history, minimising, clearing and alerts. */
import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChatWidget } from "@/components/ChatWidget";
import type { ChatMessage } from "@/components/chat-widget/chatWidgetTypes";
import { renderPage, respond } from "../pageHarness";
import { buildReply, chatWithReply, HISTORY, MESSAGE, openChat, renderChat } from "./chatPage";

const question: ChatMessage = { id: 1, role: "user", message: "Who owes me?", createdAt: "2026-12-01T08:15:00Z" };
const answer: ChatMessage = { id: 2, role: "assistant", message: "**Amina** owes most", createdAt: "" };

describe("Assistant availability", () => {
  it.each([
    ["the assistant is off", { enabled: false }],
    ["no API key is configured", { enabled: true, hasApiKey: false }],
  ])("shows nothing when %s", async (_reason, status) => {
    const page = renderPage(<ChatWidget />, { api: (api) => api.get("/api/chatbot/status", status) });
    await waitFor(() => expect(page.api.callsTo("GET", "/api/chatbot/status")).toHaveLength(1));
    expect(screen.queryByTestId("chat-widget-container")).not.toBeInTheDocument();
  });

  it("reads the history only once the panel is opened, under one remembered session", async () => {
    const { page } = await openChat({ history: [question, answer] });
    expect(await screen.findByText("Amina")).toBeInTheDocument();
    expect(screen.getByTestId("chat-message-1")).toHaveTextContent("Who owes me?");
    const session = localStorage.getItem("erp_chat_session");
    expect(page.api.callsTo("GET", HISTORY).map((call) => call.params.sessionId)).toEqual([session]);
    expect(screen.queryByText("Try asking:")).not.toBeInTheDocument();
  });

  it.each([
    ["/factory/stock", "Factory"],
    ["/pos", "POS"],
    ["/properties/units", "Properties"],
    ["/inventory", "Inventory"],
    ["/accounts", "Accounts"],
    ["/reports/x", "Reports"],
    ["/customers/4", "Customers"],
    ["/suppliers", "Suppliers"],
    ["/vouchers", "Vouchers"],
    ["/", "Dashboard"],
  ])("tells the user which screen it is looking at on %s", async (route, context) => {
    await openChat({ route });
    expect(screen.getByText(`Context: ${context}`)).toBeInTheDocument();
  });
});

describe("Talking to the assistant", () => {
  it("sends the typed question with the current screen and clears the box", async () => {
    const { page, input, ask } = await openChat({ route: "/customers" });
    expect(screen.getByTestId("button-send-message")).toBeDisabled();
    await ask("  Who owes me?  ");
    expect(page.sent("POST", MESSAGE)).toEqual([
      {
        message: "Who owes me?",
        sessionId: localStorage.getItem("erp_chat_session"),
        pageContext: { currentRoute: "/customers" },
      },
    ]);
    expect(input).toHaveValue("");
    await waitFor(() => expect(page.api.callsTo("GET", HISTORY).length).toBeGreaterThan(1));
  });

  it("does not send a blank message or a Shift+Enter", async () => {
    const { page, input } = await openChat();
    await page.user.type(input, "   {Enter}");
    await page.user.type(input, "hello{Shift>}{Enter}{/Shift}");
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-send-message"));
    await waitFor(() => expect(page.sent("POST", MESSAGE)).toHaveLength(1));
  });

  it("asks a suggested question in one click and then offers the assistant's own suggestions", async () => {
    const { page, messages } = await openChat({ replies: [buildReply({ suggestions: ["Show overdue customers"] })] });
    await page.user.click(screen.getByText("What items are low on stock?"));
    expect(await screen.findByText("Show overdue customers")).toBeInTheDocument();
    expect(messages()).toEqual(["What items are low on stock?"]);
    expect(screen.queryByText("Give me a business summary")).not.toBeInTheDocument();
  });

  it("says so when the message could not be sent", async () => {
    const { ask } = await openChat({ replies: [respond(500, { message: "Chat error" })] });
    await ask("hello");
    expect(await screen.findByTestId("text-chat-error")).toHaveTextContent("Failed to send message");
  });

  it("takes one rating per answer and names the AI that wrote the last one", async () => {
    const { page, ask } = await openChat({
      history: [answer, question, { ...answer, id: 3, message: "Again" }],
      replies: [buildReply({ provider: "chatgpt" }), buildReply({ provider: "newai" })],
    });
    await ask("go");
    expect(await screen.findByTestId("provider-badge-3")).toHaveTextContent("ChatGPT");
    expect(screen.queryByTestId("provider-badge-2")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("feedback-positive-2"));
    expect(screen.getByTestId("feedback-negative-2")).toBeDisabled();
    await page.user.click(screen.getByTestId("feedback-negative-3"));
    expect(screen.getByTestId("feedback-positive-3")).toBeDisabled();
    await ask("again");
    expect(await screen.findByText("newai")).toBeInTheDocument();
  });

  it("lists the source files it has read, sends them with the next question and can forget them", async () => {
    const { page, ask } = await openChat({
      replies: [
        buildReply({ readFiles: ["server/db.ts"] }),
        buildReply({ readFiles: ["server/db.ts", "shared/a.ts"] }),
      ],
    });
    await ask("one");
    await ask("two");
    expect(page.sent("POST", MESSAGE)[1]).toMatchObject({ sessionReadFiles: ["server/db.ts"] });
    await page.user.click(await screen.findByRole("button", { name: /2 files read this session/ }));
    expect(screen.getByText("db.ts")).toBeInTheDocument();
    expect(screen.getByText("a.ts")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "clear" }));
    expect(screen.queryByText(/read this session/)).not.toBeInTheDocument();
    await ask("three");
    expect(page.sent("POST", MESSAGE)[2]).not.toHaveProperty("sessionReadFiles");
  });
});

describe("Window controls", () => {
  it("goes fullscreen and back, and closes", async () => {
    const { page } = await openChat();
    await page.user.click(screen.getByTitle("Fullscreen"));
    expect(screen.getByTestId("chat-widget-container")).toHaveClass("inset-0");
    await page.user.click(screen.getByTitle("Exit fullscreen"));
    expect(screen.getByTestId("chat-widget-container")).not.toHaveClass("inset-0");
    await page.user.click(screen.getByTestId("button-close-chat"));
    expect(screen.getByTestId("button-open-chat")).toBeInTheDocument();
  });

  it("flags an answer that arrived while minimised, and clears the flag on reopening", async () => {
    let history: ChatMessage[] = [question];
    const { page, input } = await openChat({
      history: () => history,
      api: (api) =>
        api.post(MESSAGE, async () => {
          await new Promise((resolve) => setTimeout(resolve, 60));
          history = [question, answer];
          return buildReply();
        }),
    });
    await screen.findByText("Who owes me?");
    await page.user.type(input, "go{Enter}");
    await page.user.click(screen.getByTestId("button-minimize-chat"));
    expect(screen.getByText("Online")).toBeInTheDocument();
    expect(await screen.findByText("New response")).toBeInTheDocument();
    expect(screen.getByTestId("indicator-unread-chat")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-restore-chat"));
    expect(await screen.findByText("Amina")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-minimize-chat"));
    expect(screen.queryByTestId("indicator-unread-chat")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-close-minimized-chat"));
    expect(screen.getByTestId("button-open-chat")).toBeInTheDocument();
  });

  it("opens with a question filled in when another screen asks for it", async () => {
    renderChat();
    await screen.findByTestId("button-open-chat");
    act(() => {
      window.dispatchEvent(new CustomEvent("openAIChat", { detail: { prefill: "Explain this voucher" } }));
    });
    const input = await screen.findByTestId("input-chat-message");
    expect(input).toHaveValue("Explain this voucher");
    await waitFor(() => expect(input).toHaveFocus());
  });
});

describe("Clearing the chat", () => {
  it("starts a new session straight away when nothing is waiting", async () => {
    const { page, ask } = await openChat();
    const before = localStorage.getItem("erp_chat_session");
    await page.user.click(screen.getByTestId("button-clear-chat"));
    const after = localStorage.getItem("erp_chat_session");
    expect(after).not.toBe(before);
    await ask("fresh");
    expect(page.sent("POST", MESSAGE)[0]).toMatchObject({ sessionId: after });
  });

  it("asks before throwing away an unconfirmed draft", async () => {
    const { page, posted } = await chatWithReply({
      stockItemDraft: {
        name: "Rope",
        code: "ROPE",
        uom: "PCS",
        stockGroupId: 1,
        stockGroupName: "Hardware",
        groupCandidates: [],
      },
    });
    const before = localStorage.getItem("erp_chat_session");
    await page.user.click(screen.getByTestId("button-clear-chat"));
    let dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("pending action that hasn't been confirmed");
    await page.user.click(within(dialog).getByRole("button", { name: /cancel/i }));
    expect(screen.getByTestId("stock-item-confirm-card")).toBeInTheDocument();
    expect(localStorage.getItem("erp_chat_session")).toBe(before);
    await page.user.click(screen.getByTestId("button-clear-chat"));
    dialog = await screen.findByRole("alertdialog");
    await page.user.click(within(dialog).getByRole("button", { name: /confirm|continue|clear/i }));
    await waitFor(() => expect(screen.queryByTestId("stock-item-confirm-card")).not.toBeInTheDocument());
    expect(posted()).toEqual([]);
  });
});

describe("Alerts digest", () => {
  const alerts = {
    lowStock: [1, 2, 3, 4, 5].map((id) => ({ id, name: `Item ${id}`, code: `C${id}`, qty: id, reorderLevel: 10 })),
    openPOs: [1, 2, 3, 4].map((id) => ({ id, poNumber: `PO-${id}` })),
    overdueCustomers: [1, 2, 3, 4].map((id) => ({ customerId: id, name: `Cust ${id}`, balance: 1234.56 * id })),
    pendingPayrolls: [{ id: 9, periodStart: "2026-11-01", periodEnd: "2026-11-30", status: "DRAFT" }],
  };

  it("counts what needs attention and turns each alert into a question", async () => {
    const { page, input } = await openChat({ alerts });
    const toggle = await screen.findByRole("button", { name: /14 items need attention/ });
    await page.user.click(toggle);
    expect(screen.getByText("Low Stock (5)")).toBeInTheDocument();
    expect(screen.queryByText("Item 5")).not.toBeInTheDocument();
    expect(screen.getAllByText("+1 more")).toHaveLength(3);
    expect(screen.getByText("$1,235")).toBeInTheDocument();
    for (const [button, text] of [
      ["alert-action-stock-adj-2", 'Record stock adjustment for "Item 2" (code: C2)'],
      ["alert-action-po-1", "Show details for purchase order PO-1"],
      ["alert-action-customer-3", 'Record a payment receipt from customer "Cust 3"'],
      ["alert-action-payroll-9", "Show payroll summary for 2026-11-01 to 2026-11-30"],
    ]) {
      await page.user.click(screen.getByTestId(button));
      expect(input).toHaveValue(text);
    }
    expect(page.writes()).toEqual([]);
    await page.user.click(toggle);
    expect(screen.queryByText("Low Stock (5)")).not.toBeInTheDocument();
  });

  it("can be dismissed, and comes back with a cleared chat", async () => {
    const { page } = await openChat({ alerts: { ...alerts, openPOs: [], overdueCustomers: [], lowStock: [] } });
    expect(await screen.findByText("1 item need attention")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-dismiss-alerts"));
    expect(screen.queryByTestId("alerts-digest")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-clear-chat"));
    expect(await screen.findByTestId("alerts-digest")).toBeInTheDocument();
  });
});
