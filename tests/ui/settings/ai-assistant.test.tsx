/** Settings, AI assistant: the main switch and who may connect. */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { signInDestination } from "@/lib/signInDestination";
import AiAssistantSection from "@/pages/settings/aiassistant/AiAssistantSection";
import { renderPage, respond } from "../pageHarness";

const URL = "/api/admin/ai-connector";
const overview = {
  status: "ready",
  enabled: true,
  changedAt: null,
  address: "https://erp.example.invalid/mcp",
  clientIds: ["claude"],
  toolCount: 53,
  people: [
    { id: "p1", username: "amal", role: "Manager", enabled: false },
    { id: "p2", username: "bilal", role: "Admin", enabled: true },
  ],
};

describe("AI assistant settings", () => {
  it("shows how to connect and turns a person on after the password", async () => {
    let confirmed = false;
    const page = renderPage(<AiAssistantSection />, {
      api: (api) => {
        api.get(URL, () => overview);
        api.post("/api/auth/confirm-password", () => {
          confirmed = true;
          return { ok: true };
        });
        api.post(URL + "/access", () =>
          confirmed
            ? { ok: true }
            : respond(403, { code: "SESSION_PASSWORD_CONFIRMATION_REQUIRED", message: "Confirm" })
        );
      },
    });
    expect(await screen.findByText(overview.address)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("switch-ai-access-p1"));
    await page.user.type(await screen.findByTestId("input-confirm-password"), "secret-pass");
    await page.user.click(screen.getByTestId("button-submit-confirm-password"));
    expect(await screen.findByText("Access turned on")).toBeInTheDocument();
    expect(page.sent("POST", URL + "/access").at(-1)).toEqual({ employeeId: "p1", enabled: true });
  });

  it("switches everything off, and says why a change was refused", async () => {
    const page = renderPage(<AiAssistantSection />, {
      api: (api) => {
        api.get(URL, () => overview);
        api.post(URL + "/switch", { enabled: false });
        api.post(
          URL + "/access",
          respond(403, { code: "AI_CONNECTOR_NOT_YOUR_COMPANIES", message: "Another company" })
        );
      },
    });
    await page.user.click(await screen.findByTestId("switch-ai-connector"));
    expect(await screen.findByText("AI connection switched off")).toBeInTheDocument();
    expect(page.sent("POST", URL + "/switch")).toEqual([{ enabled: false }]);
    await page.user.click(screen.getByTestId("switch-ai-access-p2"));
    expect(await screen.findByText("Not changed")).toBeInTheDocument();
  });

  it("finds a person by name and offers nobody a switch for their own access", async () => {
    const page = renderPage(<AiAssistantSection />, {
      api: (api) => {
        api.get(URL, () => ({
          ...overview,
          people: [...overview.people, { ...overview.people[0], id: "test-user", username: "me" }],
        }));
      },
    });
    expect(await screen.findByText(/Another administrator must turn on your own access/)).toBeInTheDocument();
    expect(screen.queryByTestId("switch-ai-access-test-user")).not.toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-search-ai-people"), "bil");
    await waitFor(() => expect(screen.queryByTestId("switch-ai-access-p1")).not.toBeInTheDocument());
    expect(screen.getByTestId("switch-ai-access-p2")).toBeInTheDocument();
  });

  it("offers no switch where the connection does not run", async () => {
    renderPage(<AiAssistantSection />, {
      api: (api) => api.get(URL, () => ({ ...overview, status: "stopped", address: null, clientIds: [] })),
    });
    expect(await screen.findByText("The AI connection is not running on this server.")).toBeInTheDocument();
    expect(screen.queryByTestId("switch-ai-connector")).not.toBeInTheDocument();
    expect(screen.getByTestId("switch-ai-access-p1")).toBeDisabled();
  });
});

describe("signInDestination", () => {
  it("returns to the permission page and to no other address", () => {
    const consent = "/oauth/authorize?client_id=claude&state=a%20b";
    expect(signInDestination("?next=" + encodeURIComponent(consent))).toBe(consent);
    for (const next of [
      "https://attacker.invalid",
      "//attacker.invalid/oauth/authorize?",
      "/oauth/authorize",
      "/settings",
      "",
    ])
      expect(signInDestination("?next=" + encodeURIComponent(next))).toBe("/");
    expect(signInDestination("")).toBe("/");
  });
});
