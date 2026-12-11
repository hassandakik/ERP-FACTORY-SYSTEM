/**
 * Global application language, exercised: the language provider wraps both
 * the login page and the signed-in workspace, the top bar places the workspace
 * controls (with the account menu) ahead of the company switcher, and both the
 * desktop account menu and the phone workspace sheet offer English, Arabic and
 * French and switch the application language.
 */
import React from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const language = vi.hoisted(() => ({
  current: "en" as "en" | "ar" | "fr",
  setLanguage: vi.fn(async () => undefined),
}));

vi.mock("@/components/NotificationsCenter", () => ({ NotificationsCenter: () => null }));
vi.mock("@/components/PendingSyncIndicator", () => ({ PendingSyncIndicator: () => null }));
vi.mock("@/components/CurrencyToggle", () => ({ CurrencyToggle: () => null }));
vi.mock("@/components/ThemeToggle", () => ({ ThemeToggle: () => null }));
vi.mock("@/components/CompanySelector", () => ({
  CompanySelector: () => <button data-testid="button-company-selector">Company</button>,
}));

import { AppTopBar } from "@/components/AppTopBar";
import { SidebarProvider } from "@/components/ui/sidebar";
import * as languageContext from "@/contexts/ApplicationLanguageContext";

function useMockedLanguage() {
  const t = (key: string) =>
    ({ "language.english": "English", "language.arabic": "العربية", "language.french": "Français" })[key] ?? key;
  vi.spyOn(languageContext, "useApplicationLanguage").mockImplementation(
    () =>
      ({
        language: language.current,
        direction: language.current === "ar" ? "rtl" : "ltr",
        setLanguage: language.setLanguage,
        isSaving: false,
        t,
      }) as unknown as ReturnType<typeof languageContext.useApplicationLanguage>
  );
  vi.spyOn(languageContext, "useApplicationDirection").mockImplementation(() =>
    language.current === "ar" ? "rtl" : "ltr"
  );
}

function mountTopBar() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <SidebarProvider>
        <AppTopBar accentColor="#0a7" user={{ username: "Rania", role: "Admin" }} onLogout={vi.fn()} />
      </SidebarProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  language.current = "en";
  language.setLanguage.mockClear();
  useMockedLanguage();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("workspace language controls", () => {
  it("places the account menu ahead of the company switcher in the top bar actions", async () => {
    mountTopBar();
    const userMenu = await screen.findByTestId("button-user-menu");
    const company = screen.getByTestId("button-company-selector");
    const actions = userMenu.closest('[data-slot="app-top-bar-actions"]') as HTMLElement;
    expect(actions).toContainElement(company);
    expect(userMenu.compareDocumentPosition(company) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Phones reach the same controls from the workspace sheet.
    expect(await within(actions).findByTestId("button-mobile-controls")).toBeInTheDocument();
  });

  it("switches the language from the account menu", async () => {
    const user = userEvent.setup();
    mountTopBar();
    await user.click(await screen.findByTestId("button-user-menu"));
    const options = ["en", "ar", "fr"].map((code) => screen.getByTestId(`application-language-${code}`));
    expect(options.map((option) => option.getAttribute("role"))).toEqual([
      "menuitemradio",
      "menuitemradio",
      "menuitemradio",
    ]);
    expect(options[0]).toHaveAttribute("aria-checked", "true");
    await user.click(options[1]);
    expect(language.setLanguage).toHaveBeenCalledWith("ar");
  });

  it("switches the language from the phone workspace sheet", async () => {
    const user = userEvent.setup();
    language.current = "fr";
    mountTopBar();
    await user.click(await screen.findByTestId("button-mobile-controls"));
    const sheet = await screen.findByRole("dialog");
    const french = within(sheet).getByTestId("application-language-fr");
    expect(french).toHaveAttribute("aria-pressed", "true");
    await user.click(within(sheet).getByTestId("application-language-ar"));
    expect(language.setLanguage).toHaveBeenCalledWith("ar");
  });
});

describe("application language provider mounts", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("serves the login page and the signed-in workspace", async () => {
    vi.resetModules();
    // After resetModules the app loads a fresh context module, so the probes import it too.
    vi.doMock("@/pages/Login", async () => {
      const context = await import("@/contexts/ApplicationLanguageContext");
      return {
        default: function LoginProbe() {
          return <p data-testid="login-language">{context.useApplicationLanguage().language}</p>;
        },
      };
    });
    vi.doMock("@/app/useAuthenticatedUser", () => ({
      useAuthenticatedUser: () => ({
        user: { id: "u1", username: "rania", role: "Admin" },
        isLoading: false,
        error: null,
        handleLogout: vi.fn(),
      }),
    }));
    vi.doMock("@/contexts/CompanyContext", async (importOriginal) => ({
      ...(await importOriginal<typeof import("@/contexts/CompanyContext")>()),
      CompanyProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    }));
    vi.doMock("@/AppHelpers", async () => {
      const context = await import("@/contexts/ApplicationLanguageContext");
      return {
        CompanyWorkspaceBoundary: function WorkspaceProbe() {
          return <p data-testid="workspace-language">{context.useApplicationLanguage().language}</p>;
        },
      };
    });
    vi.doMock("@/hooks/use-server-restart", () => ({ useServerRestart: () => undefined }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ language: "fr" }), { status: 200 }))
    );
    window.localStorage.setItem("erp.application-language", "ar");
    try {
      const { default: App } = await import("@/App");
      window.history.replaceState(null, "", "/login");
      const login = render(<App />);
      expect(await screen.findByTestId("login-language")).toHaveTextContent("ar");
      await waitFor(() => expect(document.documentElement.dir).toBe("rtl"));
      login.unmount();

      window.history.replaceState(null, "", "/daybook");
      await act(async () => {
        render(<App />);
      });
      expect(await screen.findByTestId("workspace-language")).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
      window.localStorage.removeItem("erp.application-language");
      window.history.replaceState(null, "", "/");
      vi.doUnmock("@/pages/Login");
      vi.doUnmock("@/app/useAuthenticatedUser");
      vi.doUnmock("@/contexts/CompanyContext");
      vi.doUnmock("@/AppHelpers");
      vi.doUnmock("@/hooks/use-server-restart");
    }
  });
});
