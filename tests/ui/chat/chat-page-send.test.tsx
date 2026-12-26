/** Messages page: writing, sending, attaching a file and clearing a conversation. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { respond } from "../pageHarness";
import {
  amina,
  chatMessage,
  chatUser,
  CONVERSATION,
  MESSAGES,
  openConversation,
  renderMessages,
} from "./chatPageHarness";

const composer = () => screen.getByPlaceholderText<HTMLInputElement>(/Type a message|Add a caption/);

function attach(page: ReturnType<typeof renderMessages>, file: File) {
  return page.user.upload(screen.getByTestId("input-file-upload"), file);
}

describe("sending a message", () => {
  it("sends the trimmed text on Enter, empties the box and reloads the thread", async () => {
    const stored = [chatMessage({ id: 1, message: "Morning" })];
    const page = renderMessages([amina], () => [...stored], {
      api: (api) => {
        api.post(MESSAGES, ({ body }) => {
          const { message } = body as { message: string };
          const row = chatMessage({ id: 2, senderId: "me", receiverId: "amina", message });
          stored.push(row);
          return row;
        });
      },
    });
    await openConversation(page, "amina");
    await screen.findByText("Morning");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();

    await page.user.type(composer(), "  Container arrived  {Enter}");
    expect(await screen.findByText("Container arrived")).toBeInTheDocument();
    expect(page.sent("POST", MESSAGES)).toEqual([{ receiverId: "amina", message: "Container arrived" }]);
    expect(composer()).toHaveValue("");
    // One start and one stop for the whole burst.
    expect(page.sent("POST", "/api/chat/typing")).toEqual([
      { receiverId: "amina", isTyping: true },
      { receiverId: "amina", isTyping: false },
    ]);
  });

  it("does not send blank text", async () => {
    const page = renderMessages();
    await openConversation(page, "amina");
    await page.user.type(composer(), "   {Enter}");
    expect(page.sent("POST", MESSAGES)).toEqual([]);
  });

  it("keeps the text and shows the reason when the server refuses the message", async () => {
    const page = renderMessages([amina], [], {
      api: (api) => {
        api.post(MESSAGES, respond(400, { message: "Receiver is no longer active" }));
      },
    });
    await openConversation(page, "amina");
    await page.user.type(composer(), "Hello");
    await page.user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Message failed to send")).toBeInTheDocument();
    expect(screen.getByText(/Receiver is no longer active/)).toBeInTheDocument();
    expect(composer()).toHaveValue("Hello");
  });

  it("tells the other person typing stopped when the page is left mid-sentence", async () => {
    const page = renderMessages();
    await openConversation(page, "amina");
    await page.user.type(composer(), "H");
    page.unmount();
    expect(page.sent("POST", "/api/chat/typing")).toEqual([
      { receiverId: "amina", isTyping: true },
      { receiverId: "amina", isTyping: false },
    ]);
  });
});

describe("attachments", () => {
  const createObjectURL = vi.fn(() => "blob:photo");
  const revokeObjectURL = vi.fn();
  const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  beforeEach(() => {
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
  });
  afterEach(() => {
    Object.assign(URL, { createObjectURL: original.create, revokeObjectURL: original.revoke });
  });

  it("uploads the file and sends it with its caption", async () => {
    const uploaded = {
      fileUrl: "/uploads/chat/1-a.pdf",
      fileName: "invoice.pdf",
      fileType: "application/pdf",
      fileSize: 2048,
    };
    const page = renderMessages([amina], [], {
      api: (api) => {
        api.post("/api/chat/upload", uploaded);
        api.post(MESSAGES, chatMessage({ id: 5, senderId: "me", receiverId: "amina", ...uploaded }));
      },
    });
    await openConversation(page, "amina");
    const file = new File([new Uint8Array(2048)], "invoice.pdf", { type: "application/pdf" });
    await attach(page, file);
    const preview = screen.getByTestId("pending-file-preview");
    expect(within(preview).getByText("invoice.pdf")).toBeInTheDocument();
    expect(within(preview).getByText("2.0 KB")).toBeInTheDocument();
    expect(createObjectURL).not.toHaveBeenCalled();

    await page.user.type(composer(), "July invoice");
    await page.user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(page.sent("POST", MESSAGES)).toEqual([{ receiverId: "amina", message: "July invoice", ...uploaded }])
    );
    const [upload] = page.sent("POST", "/api/chat/upload");
    expect(upload instanceof FormData && upload.get("file")).toMatchObject({ name: "invoice.pdf", size: 2048 });
    await waitFor(() => expect(screen.queryByTestId("pending-file-preview")).toBeNull());
  });

  it("previews a photo, which can be taken off again before sending", async () => {
    const page = renderMessages();
    await openConversation(page, "amina");
    await attach(page, new File(["x"], "photo.png", { type: "image/png" }));
    expect(screen.getByRole("img", { name: "preview" })).toHaveAttribute("src", "blob:photo");
    expect(screen.getByText("1 B")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Remove" }));
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:photo");
    expect(screen.queryByTestId("pending-file-preview")).toBeNull();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("sends nothing and keeps the file when the upload fails", async () => {
    const page = renderMessages([amina], [], {
      api: (api) => {
        api.post("/api/chat/upload", respond(500, { message: "disk full" }));
      },
    });
    await openConversation(page, "amina");
    await attach(page, new File(["abc"], "notes.txt", { type: "text/plain" }));
    await page.user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("File upload failed")).toBeInTheDocument();
    expect(page.sent("POST", MESSAGES)).toEqual([]);
    expect(screen.getByText("notes.txt")).toBeInTheDocument();
  });

  it("opens the file chooser from the clip button and ignores a cancelled choice", async () => {
    const page = renderMessages();
    await openConversation(page, "amina");
    const input = screen.getByTestId("input-file-upload");
    const opened = vi.fn();
    input.addEventListener("click", opened);
    await page.user.click(screen.getByTitle("Attach file"));
    expect(opened).toHaveBeenCalledTimes(1);
    fireEvent.change(input, { target: { files: [] } });
    expect(screen.queryByTestId("pending-file-preview")).toBeNull();
  });
});

describe("clearing a conversation", () => {
  async function askToClear(page: ReturnType<typeof renderMessages>) {
    await openConversation(page, "amina");
    await screen.findByText("Old talk");
    await page.user.click(screen.getByTitle("Clear conversation"));
    return screen.findByRole("dialog", { name: "Clear Conversation" });
  }

  it("deletes the messages only after confirmation", async () => {
    const page = renderMessages([amina], [chatMessage({ id: 1, message: "Old talk" })], {
      api: (api) => {
        api.delete("/api/chat/messages/:userId", { success: true });
      },
    });
    const dialog = await askToClear(page);
    expect(dialog).toHaveTextContent("removes your messages with amina from your chat. amina keeps their copy");
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.api.callsTo("DELETE", "/api/chat/messages/:userId")).toEqual([]);

    await page.user.click(screen.getByTitle("Clear conversation"));
    await page.user.click(await screen.findByRole("button", { name: "Clear Messages" }));
    expect(await screen.findByText("Conversation cleared")).toBeInTheDocument();
    expect(page.api.callsTo("DELETE", "/api/chat/messages/:userId")[0].params).toEqual({ userId: "amina" });
    expect(screen.queryByText("Old talk")).toBeNull();
    expect(screen.getByText("No messages yet. Say hello!")).toBeInTheDocument();
  });

  it("keeps the messages when the server refuses", async () => {
    const page = renderMessages([amina], [chatMessage({ id: 1, message: "Old talk" })], {
      api: (api) => {
        api.delete("/api/chat/messages/:userId", respond(500, { message: "boom" }));
      },
    });
    await askToClear(page);
    await page.user.click(screen.getByRole("button", { name: "Clear Messages" }));
    expect(await screen.findByText("Failed to clear messages")).toBeInTheDocument();
    expect(screen.getByText("Old talk")).toBeInTheDocument();
  });
});

describe("conversation that cannot be loaded", () => {
  it("says so instead of claiming there are no messages, and loads on retry", async () => {
    let broken = true;
    const page = renderMessages([amina, chatUser({ id: "bakari", username: "bakari" })], [], {
      api: (api) => {
        api.get(CONVERSATION, () =>
          broken ? respond(500, { message: "boom" }) : [chatMessage({ id: 1, message: "Back again" })]
        );
      },
    });
    await openConversation(page, "amina");
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 10_000 });
    expect(screen.queryByText("No messages yet. Say hello!")).toBeNull();
    broken = false;
    await page.user.click(retry);
    expect(await screen.findByText("Back again")).toBeInTheDocument();
  });
});
