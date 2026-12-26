import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FloatingWidgetsSettingsCard } from "@/pages/settings/FloatingWidgetsSettingsCard";
import { PreferencesTab } from "@/pages/settings/PreferencesTab";
import { queryClient } from "@/lib/queryClient";
import { sessionKeys } from "@/lib/queryKeys";
import { renderPage, respond } from "./pageHarness";

describe("Account settings after POS receipt retirement", () => {
  it("shows the supported preferences without requesting the retired receipt API", async () => {
    const page = renderPage(<PreferencesTab />, {
      route: "/settings?section=preferences",
      role: "Admin",
      api: (api) => api.get("/api/settings/pos-receipt", respond(404, { message: "API endpoint not found" })),
    });

    expect(await screen.findByText("Date Format")).toBeInTheDocument();
    expect(screen.getByText("Floating Widgets")).toBeInTheDocument();
    expect(screen.getAllByRole("switch")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(screen.queryByText("POS Receipt Settings")).not.toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/settings/pos-receipt")).toHaveLength(0);
  });

  it("saves date and widget edits together without sending the unchanged switch", async () => {
    let saved = { dateFormat: "DD/MM/YYYY", showChatWidget: true, showNotesPanel: true };
    const page = renderPage(<PreferencesTab />, {
      route: "/settings?section=preferences",
      role: "Admin",
      api: (api) => {
        api.get("/api/user-preferences", () => saved);
        api.put("/api/user-preferences", ({ body }) => {
          saved = { ...saved, ...(body as Partial<typeof saved>) };
          return saved;
        });
      },
    });

    const format = screen.getByTestId("select-date-format");
    await waitFor(() => expect(format).toHaveTextContent("DD/MM/YYYY"));
    await page.user.click(format);
    await page.user.click(await screen.findByRole("option", { name: "MM/DD/YYYY" }));
    await page.user.click(screen.getByRole("switch", { name: "My Notes" }));
    expect(page.sent("PUT", "/api/user-preferences")).toEqual([]);
    await page.user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(page.sent("PUT", "/api/user-preferences")).toEqual([
        { dateFormat: "MM/DD/YYYY", showNotesPanel: false },
      ]);
    });
  });

  it("saves both floating widgets via the authenticated user preferences API", async () => {
    let saved = { dateFormat: "DD/MM/YYYY", showChatWidget: true, showNotesPanel: true };
    const page = renderPage(<FloatingWidgetsSettingsCard />, {
      route: "/settings?section=floating-widgets",
      role: "Admin",
      api: (api) => {
        api.get("/api/user-preferences", () => saved);
        api.put("/api/user-preferences", ({ body }) => {
          saved = { ...saved, ...(body as Partial<typeof saved>) };
          return saved;
        });
      },
    });

    const chat = screen.getByRole("switch", { name: "AI Agent Chatbot" });
    const notes = screen.getByRole("switch", { name: "My Notes" });
    expect(chat).toBeChecked();
    expect(notes).toBeChecked();
    await page.user.click(chat);
    await page.user.click(notes);
    expect(page.sent("PUT", "/api/user-preferences")).toEqual([]);
    await page.user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(page.sent("PUT", "/api/user-preferences")).toEqual([
        { showChatWidget: false, showNotesPanel: false },
      ]);
      expect(queryClient.getQueryData(sessionKeys.userPreferences())).toMatchObject(saved);
      expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    });
    expect(chat).not.toBeChecked();
    expect(notes).not.toBeChecked();
    expect(page.api.callsTo("GET", "/api/settings/pos-receipt")).toHaveLength(0);
  });
});
