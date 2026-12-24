/** AI chatbot settings: provider, GitHub connection, who may use it, conversations and applied patches. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import ChatbotSettings from "@/pages/chatbot-settings/ChatbotSettings";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const status = {
  enabled: true,
  hasApiKey: true,
  providerName: "Gemini",
  selectedProvider: "gemini",
  isAdminOrOwner: true,
  canChangeProvider: true,
};
const GITHUB = "/api/chatbot/github-settings";

function open(options: RenderPageOptions = {}) {
  return renderPage(<ChatbotSettings />, {
    role: "Admin",
    confirmHost: true,
    ...options,
    api: (api) => {
      api.get("/api/chatbot/status", status);
      api.get(GITHUB, { repoUrl: "https://github.com/acme/erp.git", hasToken: true, configured: true });
      api.get("/api/users/chatbot-status", [
        { id: "u1", username: "maya", chatbotEnabled: false, active: true },
        { id: "u2", username: "omar", chatbotEnabled: true, active: false },
      ]);
      api.get("/api/chatbot/my-sessions", [
        { sessionId: "s1", messageCount: 2, preview: "Stock of bolts?", lastMessageTime: "2026-05-01T08:00:00Z" },
      ]);
      api.get("/api/chatbot/history/s1", [
        { id: 1, role: "user", message: "Stock of bolts?", createdAt: "2026-05-01T08:00:00Z" },
        { id: 2, role: "assistant", message: "Forty.", createdAt: "2026-05-01T08:01:00Z" },
      ]);
      options.api?.(api);
    },
  });
}

describe("chatbot settings", () => {
  it("turns access on for a user and reports a refusal", async () => {
    let answer: unknown = respond(403, { message: "Owners only" });
    const page = open({ api: (api) => api.patch("/api/users/u1/chatbot", () => answer ?? {}) });
    const access = await screen.findByRole("switch", { name: "Chatbot Access: maya" });
    await page.user.click(access);
    expect(await screen.findByText(/Owners only/)).toBeInTheDocument();
    answer = {};
    await page.user.click(access);
    expect(await screen.findByText("Chatbot enabled")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/users/u1/chatbot")).toEqual([{ enabled: true }, { enabled: true }]);
  });

  it("retries the user list, and says when it is empty", async () => {
    let answer: unknown = respond(500, { message: "Down" });
    const page = open({ api: (api) => api.get("/api/users/chatbot-status", () => answer ?? []) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    answer = [];
    await page.user.click(retry);
    expect(await screen.findByText("No users found.")).toBeInTheDocument();
  });

  it.each([
    ["ChatGPT (OpenAI)", "chatgpt"],
    ["Grok (xAI)", "grok"],
  ])("switches to %s", async (name, provider) => {
    const page = open({ api: (api) => api.patch("/api/chatbot/provider", {}) });
    await page.user.click(await screen.findByLabelText("AI Provider"));
    await page.user.click(await screen.findByRole("option", { name }));
    expect(await screen.findByText(`Switched to ${name}.`)).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/chatbot/provider")).toEqual([{ provider }]);
  });

  it("shows a tenant admin the provider without letting them change it", async () => {
    const page = open({
      api: (api) => api.get("/api/chatbot/status", { ...status, canChangeProvider: false }),
    });
    expect(await screen.findByText(/Only a Developer can change it/)).toBeInTheDocument();
    expect(screen.getByLabelText("AI Provider")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("reports a provider that was not changed", async () => {
    const page = open({ api: (api) => api.patch("/api/chatbot/provider", respond(400, { message: "No key" })) });
    await page.user.click(await screen.findByLabelText("AI Provider"));
    await page.user.click(await screen.findByRole("option", { name: "Grok (xAI)" }));
    expect(await screen.findByText(/No key/)).toBeInTheDocument();
  });

  it.each([
    ["chatgpt", "OPENAI_API_KEY"],
    ["grok", "XAI_API_KEY"],
    ["gemini", "GEMINI_API_KEY"],
  ])("names the missing %s key, but not before the status is known", async (selectedProvider, key) => {
    open({ api: (api) => api.get("/api/chatbot/status", { ...status, hasApiKey: false, selectedProvider }) });
    expect(screen.queryByText("API Key Missing:")).toBeNull();
    expect(await screen.findByText(new RegExp(key))).toBeInTheDocument();
  });

  it("replaces only the GitHub detail that was typed", async () => {
    const answers: object[] = [respond(400, { message: "Token rejected" }), {}];
    const page = open({ api: (api) => api.patch(GITHUB, () => answers.shift() ?? {}) });
    expect(await screen.findByText("Token configured")).toBeInTheDocument();
    const token = screen.getByLabelText(/^Personal Access Token/);
    expect(screen.getByTestId("button-save-github")).toBeDisabled();
    await page.user.type(token, "ghp_1");
    await page.user.click(screen.getByRole("button", { name: "Show password" }));
    expect(token).toHaveAttribute("type", "text");
    await page.user.click(screen.getByTestId("button-save-github"));
    expect(await screen.findByText(/Token rejected/)).toBeInTheDocument();
    expect(token).toHaveValue("ghp_1");
    await page.user.click(screen.getByTestId("button-save-github"));
    expect(await screen.findByText("GitHub settings saved")).toBeInTheDocument();
    expect(token).toHaveValue("");
    expect(page.sent("PATCH", GITHUB)).toEqual([{ token: "ghp_1" }, { token: "ghp_1" }]);
  });
});

describe("chatbot conversations", () => {
  it("opens and deletes one of my conversations", async () => {
    let answer: object = respond(500, { message: "Down" });
    const page = open({ api: (api) => api.delete("/api/chatbot/session/s1", () => answer) });
    await page.user.click(await screen.findByTestId("tab-history"));
    expect(screen.getByText("Select a conversation to read it")).toBeInTheDocument();
    await page.user.click(await screen.findByTestId("button-session-s1"));
    expect(await screen.findByText("Forty.")).toBeInTheDocument();
    const remove = async (testId: string) => {
      await page.user.click(screen.getByTestId(testId));
      await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    };
    await remove("button-delete-selected-session");
    expect(await screen.findByText(/Down/)).toBeInTheDocument();
    expect(screen.getByText("Forty.")).toBeInTheDocument();
    answer = {};
    await remove("button-delete-session-s1");
    expect(await screen.findByText("The conversation has been deleted.")).toBeInTheDocument();
    expect(screen.getByText("Select a conversation to read it")).toBeInTheDocument();
  });

  it("groups everyone's messages into conversations, newest first", async () => {
    const message = { userId: 1, role: "user", message: "Hi" };
    const page = open({
      api: (api) =>
        api.get("/api/chatbot/all-history", [
          { ...message, id: 1, sessionId: "a", username: "maya", createdAt: "2026-05-01T08:00:00Z" },
          { ...message, id: 2, sessionId: "b", createdAt: "2026-05-02T08:00:00Z" },
          { ...message, id: 3, sessionId: "a", username: "maya", createdAt: "2026-05-03T08:00:00Z" },
        ]),
    });
    await page.user.click(await screen.findByTestId("tab-history"));
    await page.user.click(await screen.findByTestId("button-all-chats"));
    const rows = await screen.findAllByTestId(/^button-session-/);
    expect(rows.map((row) => row.dataset.testid)).toEqual(["button-session-a", "button-session-b"]);
    expect(rows[0]).toHaveTextContent("maya2");
    expect(rows[1]).toHaveTextContent("Unknown1");
    await page.user.click(screen.getByTestId("button-my-chats"));
    expect(screen.getByText("My Conversations")).toBeInTheDocument();
  });
});

describe("applied patches", () => {
  const PATCHES = "/api/chatbot/patch-history";
  it("reverts a patch and reports when it cannot", async () => {
    const entry = {
      companyId: 1,
      appliedByUserId: null,
      appliedAt: "2026-05-01T08:00:00Z",
      description: null,
      commitHash: null,
      revertedAt: null,
    };
    let answer: object = respond(409, { message: "File changed since" });
    const page = open({
      api: (api) => {
        api.get(PATCHES, [
          { ...entry, id: 1, filePath: "client/src/App.tsx", commitHash: "abcdef123456", description: "Fix title" },
          { ...entry, id: 2, filePath: "server/index.ts", revertedAt: "2026-05-02T08:00:00Z" },
        ]);
        api.post("/api/chatbot/revert-patch/1", () => answer);
      },
    });
    await page.user.click(await screen.findByTestId("tab-patches"));
    expect(await screen.findByText("abcdef1")).toBeInTheDocument();
    expect(screen.queryByTestId("button-revert-2")).toBeNull();
    await page.user.click(screen.getByTestId("button-revert-1"));
    expect(await screen.findByText(/File changed since/)).toBeInTheDocument();
    answer = { filePath: "client/src/App.tsx" };
    await page.user.click(screen.getByTestId("button-revert-1"));
    expect(
      await screen.findByText("client/src/App.tsx has been restored to its previous content.")
    ).toBeInTheDocument();
  });

  it("retries a failed list and says when there are none", async () => {
    let answer: object = respond(500, {});
    const page = open({ api: (api) => api.get(PATCHES, () => answer) });
    await page.user.click(await screen.findByTestId("tab-patches"));
    const retry = await screen.findByRole("button", { name: "Try again" });
    answer = [];
    await page.user.click(retry);
    await waitFor(() => expect(screen.getByText("No patches applied yet.")).toBeInTheDocument());
  });
});
