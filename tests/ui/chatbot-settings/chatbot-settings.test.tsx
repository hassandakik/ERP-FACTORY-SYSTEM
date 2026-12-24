/** Chatbot settings: provider, repository, who may use it, conversations and applied patches. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import ChatbotSettings from "@/pages/chatbot-settings/ChatbotSettings";
import { answer, choose, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const status = {
  enabled: true,
  hasApiKey: true,
  providerName: "Gemini",
  selectedProvider: "gemini",
  isAdminOrOwner: true,
};
const message = (id: number, over: object = {}) => ({
  id,
  userId: 3,
  sessionId: "s-1",
  role: "user",
  message: `Question ${id}`,
  createdAt: `2026-03-0${id}T10:00:00.000Z`,
  username: "mary",
  ...over,
});
const GITHUB = "/api/chatbot/github-settings";

async function openPage(api: RenderPageOptions["api"] = () => undefined) {
  const page = renderPage(<ChatbotSettings />, {
    route: "/settings/chatbot",
    role: "Admin",
    confirmHost: true,
    api: (fake) => {
      fake.get("/api/chatbot/status", status);
      fake.get(GITHUB, { repoUrl: "", hasToken: false, configured: false });
      fake.get("/api/users/chatbot-status", [
        { id: "3", username: "mary", chatbotEnabled: true, active: true },
        { id: "4", username: "john", chatbotEnabled: false, active: false },
      ]);
      fake.get("/api/chatbot/my-sessions", [
        { sessionId: "s-1", messageCount: 2, preview: "Stock of shirts", lastMessageTime: "2026-03-02T10:00:00.000Z" },
      ]);
      fake.get("/api/chatbot/all-history", [
        message(2),
        message(1),
        message(3),
        message(5, { sessionId: "s-9", username: undefined }),
      ]);
      fake.get("/api/chatbot/history/s-1", [message(1), message(2, { role: "assistant", message: "Twelve bales" })]);
      api(fake);
    },
  });
  await screen.findByRole("heading", { name: /AI Chatbot Settings/ });
  return page;
}

describe("the provider and repository", () => {
  it("lets a Developer switch provider and says when it was refused", async () => {
    const page = await openPage((api) => {
      api.get("/api/chatbot/status", { ...status, canChangeProvider: true });
      api.patch("/api/chatbot/provider", respond(403, { message: "Owners only" }));
    });
    const provider = await screen.findByRole("combobox", { name: "AI Provider" });
    expect(screen.getByText("API Key Configured")).toBeInTheDocument();
    await choose(page, provider, "Grok (xAI)");
    expect(await screen.findByText("Owners only")).toBeInTheDocument();
    for (const [name, told] of [
      ["ChatGPT (OpenAI)", "Switched to ChatGPT (OpenAI)."],
      ["Grok (xAI)", "Switched to Grok (xAI)."],
    ]) {
      page.api.patch("/api/chatbot/provider", { success: true });
      await waitFor(() => expect(provider).toBeEnabled());
      await choose(page, provider, name);
      expect(await screen.findByText(told)).toBeInTheDocument();
    }
    expect(page.sent("PATCH", "/api/chatbot/provider")).toMatchObject([
      { provider: "grok" },
      { provider: "chatgpt" },
      { provider: "grok" },
    ]);
  });

  it.each([
    ["gemini", "GEMINI_API_KEY"],
    ["chatgpt", "OPENAI_API_KEY"],
    ["grok", "XAI_API_KEY"],
  ])("names the missing key of %s once the status is known", async (selectedProvider, key) => {
    let reply: (body: object) => void = () => undefined;
    await openPage((api) => api.get("/api/chatbot/status", () => new Promise<object>((resolve) => (reply = resolve))));
    await screen.findByText("mary");
    expect(screen.queryByText("API Key Missing:")).toBeNull();
    reply({ ...status, selectedProvider, hasApiKey: false, isAdminOrOwner: false });
    expect((await screen.findByText("API Key Missing:")).parentElement).toHaveTextContent(key);
    // Provider and repository belong to administrators.
    expect(screen.queryByRole("combobox", { name: "AI Provider" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Save Settings" })).toBeNull();
  });

  it("saves only what was typed and never shows the stored token", async () => {
    const page = await openPage((api) => api.patch(GITHUB, respond(400, { message: "Not a repository" })));
    const url = await screen.findByRole("textbox", { name: "Repository URL" });
    const save = screen.getByRole("button", { name: "Save Settings" });
    expect(save).toBeDisabled();
    await fill(url, "https://git.example/r.git");
    await page.user.click(save);
    expect(await screen.findByText("Not a repository")).toBeInTheDocument();
    page.api.patch(GITHUB, { success: true });
    page.api.get(GITHUB, { repoUrl: "https://git.example/r.git", hasToken: true, configured: true });
    await page.user.click(save);
    expect(await screen.findByText("Token configured")).toBeInTheDocument();
    expect(page.sent("PATCH", GITHUB).at(-1)).toMatchObject({ repoUrl: "https://git.example/r.git" });
    expect(url).toHaveValue("");
    const token = screen.getByLabelText(/^Personal Access Token/);
    expect(token).toHaveValue("");
    expect(token).toHaveAttribute("type", "password");
    await fill(token, "test-token");
    await page.user.click(screen.getByRole("button", { name: "Show password" }));
    expect(token).toHaveAttribute("type", "text");
    await page.user.click(save);
    await waitFor(() => expect(page.sent("PATCH", GITHUB)).toHaveLength(3));
    expect(page.sent("PATCH", GITHUB).at(-1)).toMatchObject({ token: "test-token" });
    expect(page.sent("PATCH", GITHUB).at(-1)).not.toHaveProperty("repoUrl");
  });
});

describe("who may use it", () => {
  it("turns access on and off", async () => {
    const page = await openPage((api) => api.patch("/api/users/:id/chatbot", respond(403, { message: "Not allowed" })));
    await page.user.click(await screen.findByRole("switch", { name: "Chatbot Access: mary" }));
    expect(await screen.findByText("Not allowed")).toBeInTheDocument();
    page.api.patch("/api/users/:id/chatbot", { success: true });
    await waitFor(() => expect(screen.getByRole("switch", { name: "Chatbot Access: john" })).toBeEnabled());
    await page.user.click(screen.getByRole("switch", { name: "Chatbot Access: john" }));
    expect(await screen.findByText("User chatbot access has been enabled.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("switch", { name: "Chatbot Access: mary" })).toBeEnabled());
    await page.user.click(screen.getByRole("switch", { name: "Chatbot Access: mary" }));
    expect(await screen.findByText("User chatbot access has been disabled.")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/users/4/chatbot")).toMatchObject([{ enabled: true }]);
    expect(page.sent("PATCH", "/api/users/3/chatbot").at(-1)).toMatchObject({ enabled: false });
  });

  it("can be read again after a failure, and says when there is nobody", async () => {
    const page = await openPage((api) => api.get("/api/users/chatbot-status", respond(403)));
    const again = await screen.findByRole("button", { name: "Try again" }, { timeout: 8000 });
    page.api.get("/api/users/chatbot-status", []);
    await page.user.click(again);
    expect(await screen.findByText("No users found.")).toBeInTheDocument();
  }, 15000);
});

describe("conversations", () => {
  it("reads and deletes one's own", async () => {
    const page = await openPage((api) =>
      api.delete("/api/chatbot/session/s-1", respond(409, { message: "Still running" }))
    );
    await page.user.click(screen.getByRole("tab", { name: "Chat History" }));
    await page.user.click(await screen.findByTestId("button-session-s-1"));
    expect(await screen.findByText("Twelve bales")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Delete conversation" }));
    await answer(page, "Cancel");
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-delete-selected-session"));
    await answer(page, /Delete/);
    expect(await screen.findByText("Still running")).toBeInTheDocument();
    page.api.delete("/api/chatbot/session/s-1", { success: true });
    page.api.get("/api/chatbot/my-sessions", []);
    await page.user.click(screen.getByRole("button", { name: "Delete conversation" }));
    await answer(page, /Delete/);
    expect(await screen.findByText("No conversations yet.")).toBeInTheDocument();
    expect(screen.getByText("Select a conversation to read it")).toBeInTheDocument();
  });

  it("groups everyone's messages by conversation, latest first", async () => {
    const page = await openPage();
    await page.user.click(screen.getByRole("tab", { name: "Chat History" }));
    await page.user.click(await screen.findByRole("button", { name: "All Users" }));
    await screen.findByTestId("button-session-s-9");
    const shown = screen.getAllByTestId(/^button-session-/);
    expect(shown.map((button) => button.textContent)).toEqual([
      expect.stringMatching(/^Unknown1Mar 5/),
      expect.stringMatching(/^mary3Mar 3/),
    ]);
    await page.user.click(screen.getByRole("button", { name: "My Chats" }));
    expect(await screen.findByText("Stock of shirts")).toBeInTheDocument();
  });
});

describe("applied patches", () => {
  const patch = (id: number, over: object = {}) => ({
    id,
    companyId: 1,
    filePath: `client/src/file${id}.ts`,
    description: "Fix rounding",
    appliedByUserId: "3",
    appliedAt: "2026-03-05T10:00:00.000Z",
    commitHash: "abcdef1234",
    revertedAt: null,
    ...over,
  });

  it("puts a file back once", async () => {
    const page = await openPage((api) => {
      api.get("/api/chatbot/patch-history", [
        patch(1),
        patch(2, { description: null, commitHash: null, revertedAt: "2026-03-06" }),
      ]);
      api.post("/api/chatbot/revert-patch/1", respond(409, { message: "File changed since" }));
    });
    await page.user.click(screen.getByRole("tab", { name: "Patch History" }));
    const first = within(await screen.findByTestId("row-patch-1"));
    expect(first.getByText("abcdef1")).toBeInTheDocument();
    expect(within(screen.getByTestId("row-patch-2")).queryByRole("button", { name: "Revert" })).toBeNull();
    await page.user.click(first.getByRole("button", { name: "Revert" }));
    expect(await screen.findByText("File changed since")).toBeInTheDocument();
    page.api.post("/api/chatbot/revert-patch/1", { filePath: "client/src/file1.ts" });
    page.api.get("/api/chatbot/patch-history", [patch(1, { revertedAt: "2026-03-07" })]);
    await waitFor(() => expect(first.getByRole("button", { name: "Revert" })).toBeEnabled());
    await page.user.click(first.getByRole("button", { name: "Revert" }));
    expect(await screen.findByText(/^client\/src\/file1\.ts has been restored/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Revert" })).toBeNull());
  });

  it("can be read again after a failure", async () => {
    const page = await openPage((api) => api.get("/api/chatbot/patch-history", respond(403)));
    await page.user.click(screen.getByRole("tab", { name: "Patch History" }));
    const again = await screen.findByRole("button", { name: "Try again" }, { timeout: 8000 });
    page.api.get("/api/chatbot/patch-history", []);
    await page.user.click(again);
    expect(await screen.findByText("No patches applied yet.")).toBeInTheDocument();
  }, 15000);
});
