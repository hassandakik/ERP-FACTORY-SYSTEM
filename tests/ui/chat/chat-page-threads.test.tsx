/** Messages page: the conversation list, reading a thread and live events from the other side. */
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { respond } from "../pageHarness";
import {
  amina,
  chatMessage,
  chatUser,
  CONVERSATION,
  openConversation,
  receive,
  renderMessages,
  type WireMessage,
} from "./chatPageHarness";

// Local clock, so "today" and "yesterday" do not depend on the runner's time zone.
const now = new Date(2026, 2, 10, 12, 0, 0);
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();

beforeEach(() => {
  vi.setSystemTime(now);
});

describe("conversation list", () => {
  it("lists people already spoken to with their presence and unread count", async () => {
    renderMessages([
      amina,
      chatUser({ id: "b", username: "bakari", unreadCount: 3, hasMessages: false, lastSeen: ago(0.2) }),
      chatUser({ id: "c", username: "chipo", lastSeen: ago(25) }),
      chatUser({ id: "d", username: "daudi", lastSeen: ago(180) }),
      chatUser({ id: "e", username: "esther", lastSeen: ago(20 * 60) }),
      chatUser({ id: "f", username: "farida", lastSeen: ago(47 * 60) }),
      chatUser({ id: "g", username: "gomez", lastSeen: ago(24 * 60 * 5) }),
      chatUser({ id: "h", username: "hassan" }),
      chatUser({ id: "i", username: "never-spoken", hasMessages: false }),
    ]);
    const row = async (name: string) => screen.findByRole("button", { name: new RegExp(name) });
    expect(await row("amina")).toHaveTextContent("Online");
    expect(await row("bakari")).toHaveTextContent("3Last seen just now");
    expect(await row("chipo")).toHaveTextContent("Last seen 25m ago");
    expect(await row("daudi")).toHaveTextContent(/Last seen today at 0?9:00/);
    expect(await row("esther")).toHaveTextContent(/Last seen yesterday at/);
    // 47 hours before noon is the day before yesterday, not yesterday.
    expect(await row("farida")).toHaveTextContent("Last seen 8 Mar");
    expect(await row("gomez")).toHaveTextContent("Last seen 5 Mar");
    expect(await row("hassan")).toHaveTextContent("Offline");
    expect(screen.queryByText("never-spoken")).toBeNull();
    expect(screen.getByText("Select a conversation")).toBeInTheDocument();
  });

  it("offers a retry when the people cannot be loaded", async () => {
    let broken = true;
    const page = renderMessages([amina], [], {
      api: (api) => {
        api.get("/api/chat/users", () => (broken ? respond(500, { message: "boom" }) : [amina]));
      },
    });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 10_000 });
    broken = false;
    await page.user.click(retry);
    expect(await screen.findByRole("button", { name: /amina/ })).toBeInTheDocument();
  });

  it("starts a chat with someone new, found by name", async () => {
    const page = renderMessages([
      chatUser({ id: "b", username: "bakari", hasMessages: false }),
      chatUser({ id: "c", username: "chipo", hasMessages: false, unreadCount: 0 }),
    ]);
    expect(await screen.findByText("No conversations yet.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "New Message" }));
    const dialog = await screen.findByRole("dialog", { name: "New Message" });
    const search = within(dialog).getByPlaceholderText("Search users...");
    await page.user.type(search, "zzz");
    expect(within(dialog).getByText("No users found")).toBeInTheDocument();
    await page.user.clear(search);
    await page.user.type(search, "CHI");
    expect(within(dialog).queryByText("bakari")).toBeNull();
    await page.user.click(within(dialog).getByRole("button", { name: /chipo/ }));

    expect(await screen.findByText("No messages yet. Say hello!")).toBeInTheDocument();
    expect(page.api.callsTo("GET", CONVERSATION).map((call) => call.params.userId)).toEqual(["c"]);
    expect(screen.getByTestId("button-chat-user-c")).toBeInTheDocument();
    expect(screen.queryByTestId("button-chat-user-b")).toBeNull();
    expect(screen.getByTitle("Clear conversation")).toBeDisabled();
  });
});

describe("reading a thread", () => {
  it("shows both sides, read marks, times, photos and files", async () => {
    const page = renderMessages(
      [amina],
      [
        chatMessage({ id: 1, message: "Hello", createdAt: new Date(2026, 1, 3, 8, 5).toISOString() }),
        chatMessage({ id: 2, senderId: "me", receiverId: "amina", message: "Seen one", readAt: ago(5) }),
        chatMessage({ id: 3, senderId: "me", receiverId: "amina", message: "Unseen one", createdAt: ago(1) }),
        chatMessage({
          id: 4,
          fileUrl: "/uploads/chat/p.png",
          fileName: "truck.png",
          fileType: "image/png",
          fileSize: 900,
        }),
        chatMessage({
          id: 5,
          fileUrl: "/uploads/chat/a.zip",
          fileName: "archive.zip",
          fileType: "application/zip",
          fileSize: 3 * 1024 * 1024,
        }),
        chatMessage({ id: 6, senderId: "me", receiverId: "amina", fileUrl: "/uploads/chat/unnamed" }),
      ]
    );
    await openConversation(page, "amina");
    expect(await screen.findByTestId("message-1")).toHaveTextContent(/Hello3 Feb, 0?8:05/);
    expect(within(screen.getByTestId("message-1")).queryByTitle("Delivered")).toBeNull();
    expect(within(screen.getByTestId("message-2")).getByTitle("Read")).toBeInTheDocument();
    expect(within(screen.getByTestId("message-3")).getByTitle("Delivered")).toBeInTheDocument();
    expect(screen.getByTestId("message-3")).toHaveTextContent(/Unseen one11:59/);
    expect(screen.getByRole("img", { name: "truck.png" })).toHaveAttribute("src", "/uploads/chat/p.png");
    const file = screen.getByRole("link", { name: /archive\.zip/ });
    expect(file).toHaveAttribute("download", "archive.zip");
    expect(file).toHaveTextContent("3.0 MB");
    expect(screen.getByTestId("msg-file-6")).toHaveAttribute("download", "file");
    await waitFor(() => expect(page.api.callsTo("POST", "/api/chat/mark-read/amina")).not.toHaveLength(0));
  });
});

describe("live events", () => {
  function live(messages: () => WireMessage[]) {
    return renderMessages([amina, chatUser({ id: "b", username: "bakari" })], messages);
  }
  const incoming = (id: number, message: string, senderId = "amina") => ({
    ...chatMessage({ id, message, senderId }),
    readAt: null,
    createdAt: now,
  });

  it("adds an incoming message once, and leaves other people's messages out", async () => {
    const page = live(() => []);
    await openConversation(page, "amina");
    await screen.findByText("No messages yet. Say hello!");
    receive({ type: "message:new", message: incoming(7, "Truck is here") });
    receive({ type: "message:new", message: incoming(7, "Truck is here") });
    receive({ type: "message:new", message: incoming(8, "For another thread", "b") });
    expect(await screen.findAllByText("Truck is here")).toHaveLength(1);
    expect(screen.queryByText("For another thread")).toBeNull();
  });

  it("shows who is typing until they stop or the signal runs out", async () => {
    const page = live(() => []);
    await openConversation(page, "amina");
    await screen.findByText("No messages yet. Say hello!");
    const typing = (senderId: string, isTyping: boolean, until: number | null) =>
      receive({ type: "typing:update", senderId, receiverId: "me", isTyping, until });
    typing("b", true, now.getTime() + 5000);
    expect(screen.queryByText("typing...")).toBeNull();
    typing("amina", true, now.getTime() + 60_000);
    expect(screen.getByText("typing...")).toBeInTheDocument();
    expect(screen.getByTestId("typing-indicator")).toBeInTheDocument();
    typing("amina", false, null);
    expect(screen.queryByText("typing...")).toBeNull();
    typing("amina", true, Date.now() + 40);
    expect(screen.getByText("typing...")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("typing...")).toBeNull());
  });

  it("turns a sent message to read when the other side opens it", async () => {
    let readAt: string | null = null;
    const page = live(() => [chatMessage({ id: 1, senderId: "me", receiverId: "amina", message: "Price?", readAt })]);
    await openConversation(page, "amina");
    expect(await screen.findByTitle("Delivered")).toBeInTheDocument();
    readAt = ago(0);
    receive({ type: "message:read", readerId: "amina", senderId: "me" });
    expect(await screen.findByTitle("Read")).toBeInTheDocument();
  });

  it("empties the thread when the other side clears it", async () => {
    const page = live(() => [chatMessage({ id: 1, message: "Old talk" })]);
    await openConversation(page, "amina");
    await screen.findByText("Old talk");
    receive({ type: "conversation:cleared", userIds: ["me", "b"] });
    expect(screen.getByText("Old talk")).toBeInTheDocument();
    receive({ type: "conversation:cleared", userIds: ["me", "amina"] });
    expect(await screen.findByText("No messages yet. Say hello!")).toBeInTheDocument();
  });
});
