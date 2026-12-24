/** Opens the Messages page as user "me" with the replies the chat routes give (server/routes/factory/docs-users/chatRoutes.ts). */
import { act, screen } from "@testing-library/react";
import type { RealtimeChatEvent } from "@shared/realtimeChat";
import Chat from "@/pages/chat/Chat";
import type { ChatUser } from "@/pages/chat/ChatTypes";
import { dispatchChatEvent } from "@/hooks/use-ws-invalidationDispatch";
import { renderPage, type RenderPageOptions } from "../pageHarness";

export const CONVERSATION = "/api/chat/conversations/:userId";
export const MESSAGES = "/api/chat/messages";

/** A message as the server sends it: dates are ISO strings. */
export interface WireMessage {
  id: number;
  senderId: string;
  receiverId: string;
  message: string | null;
  fileUrl: string | null;
  fileName: string | null;
  fileType: string | null;
  fileSize: number | null;
  readAt: string | null;
  createdAt: string;
}

export function chatUser(fields: Partial<ChatUser> & { id: string; username: string }): ChatUser {
  return { active: true, unreadCount: 0, hasMessages: true, isOnline: false, lastSeen: null, ...fields };
}

export function chatMessage(fields: Partial<WireMessage> & { id: number }): WireMessage {
  return {
    senderId: "amina",
    receiverId: "me",
    message: null,
    fileUrl: null,
    fileName: null,
    fileType: null,
    fileSize: null,
    readAt: null,
    createdAt: "2026-03-10T09:15:00.000Z",
    ...fields,
  };
}

export const amina = chatUser({ id: "amina", username: "amina", isOnline: true });

export function renderMessages(
  users: ChatUser[] = [amina],
  messages: WireMessage[] | (() => WireMessage[]) = [],
  options: RenderPageOptions = {}
) {
  return renderPage(<Chat />, {
    ...options,
    user: { id: "me", username: "me" },
    api: (api) => {
      api.get("/api/chat/users", users);
      api.get(CONVERSATION, () => (typeof messages === "function" ? messages() : messages));
      api.post("/api/chat/mark-read/:userId", { success: true });
      api.post("/api/chat/typing", { success: true });
      options.api?.(api);
    },
  });
}

export async function openConversation(page: ReturnType<typeof renderMessages>, username: string) {
  await page.user.click(await screen.findByRole("button", { name: new RegExp(username) }));
}

/** An event as it reaches the page from the shared websocket. */
export function receive(event: RealtimeChatEvent) {
  act(() => dispatchChatEvent(event));
}
