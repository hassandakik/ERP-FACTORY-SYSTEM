/** Opens the assistant the way a user does: load status, open the panel, ask something, get `reply` back. */
import { screen, waitFor } from "@testing-library/react";
import { expect } from "vitest";
import { ChatWidget } from "@/components/ChatWidget";
import type { AlertDigest, ChatMessage, ChatResponse } from "@/components/chat-widget/chatWidgetTypes";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

export const MESSAGE = "/api/chatbot/message";
export const HISTORY = "/api/chatbot/history/:sessionId";

const noAlerts: AlertDigest = { lowStock: [], openPOs: [], overdueCustomers: [], pendingPayrolls: [] };
const status = { enabled: true, hasApiKey: true, isAdminOrOwner: true };

/** The server sends every optional field, null when absent (server/routes/chatbot/messages.ts). */
export function buildReply(fields: Partial<ChatResponse> = {}): ChatResponse {
  return {
    response: "Done.",
    suggestions: [],
    voucherDraft: null,
    stockAdjustmentDraft: null,
    stockTransferDraft: null,
    stockTransferDrafts: null,
    voucherSearchResults: null,
    stockItemDraft: null,
    priceUpdateDraft: null,
    accountQueryResult: null,
    verifyContainerDraft: null,
    dataQueryResult: null,
    filePatchDrafts: null,
    readFiles: null,
    ...fields,
  };
}

export interface ChatOptions extends RenderPageOptions {
  history?: ChatMessage[] | (() => ChatMessage[]);
  alerts?: AlertDigest;
  /** Replies to successive messages; the last one repeats. */
  replies?: Array<ChatResponse | ReturnType<typeof respond>>;
}

export function renderChat({ history = [], alerts = noAlerts, replies = [], ...options }: ChatOptions = {}) {
  let answered = 0;
  const page = renderPage(<ChatWidget />, {
    confirmHost: true,
    ...options,
    api: (api) => {
      api.get("/api/chatbot/status", status);
      api.get(HISTORY, () => (typeof history === "function" ? history() : history));
      api.get("/api/chatbot/alerts", alerts);
      api.post(MESSAGE, () => {
        const reply = replies[Math.min(answered, replies.length - 1)] ?? buildReply();
        answered += 1;
        return reply;
      });
      options.api?.(api);
    },
  });
  const messages = () => page.sent("POST", MESSAGE).map((body) => (body as { message: string }).message);
  return { page, messages };
}

export async function openChat(options: ChatOptions = {}) {
  localStorage.removeItem("erp_chat_session");
  const chat = renderChat(options);
  await chat.page.user.click(await screen.findByTestId("button-open-chat"));
  const input = await screen.findByTestId("input-chat-message");
  const ask = async (text: string) => {
    const before = chat.messages().length;
    await chat.page.user.type(input, `${text}{Enter}`);
    await waitFor(() => expect(chat.messages()).toHaveLength(before + 1));
    await waitFor(() => expect(screen.queryByText("Thinking...")).not.toBeInTheDocument());
  };
  return { ...chat, input, ask };
}

/** The assistant answers the first question with these fields; later messages get a plain reply. */
export async function chatWithReply(fields: Partial<ChatResponse>, options: ChatOptions = {}) {
  const chat = await openChat({ replies: [buildReply(fields), buildReply()], ...options });
  await chat.ask("please");
  /** Writes other than chat messages: what confirming a card actually posted. */
  const posted = () => chat.page.writes().filter((write) => write.path !== MESSAGE);
  return { ...chat, posted };
}
