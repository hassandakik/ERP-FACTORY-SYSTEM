/**
 * Authenticated request gating, exercised by rendering the App: protected
 * providers (language, company) and the workspace mount only after
 * /api/auth/me returned a user; a confirmed 401 redirects to the login screen,
 * a transient failure stays on "Reconnecting" instead of logging out; the
 * login screen never runs the authenticated root, and the language provider
 * does not probe the protected preference endpoint there. Presence staying
 * off while disabled is covered in tests/ui/presence-behavior.test.ts.
 */
import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  auth: { user: undefined as unknown, isLoading: true, error: null as unknown, handleLogout: vi.fn() },
  authCalls: 0,
  workspaceProps: [] as Array<Record<string, unknown>>,
}));
vi.mock("@/app/useAuthenticatedUser", () => ({
  useAuthenticatedUser: () => {
    h.authCalls += 1;
    return h.auth;
  },
}));
vi.mock("@/contexts/CompanyContext", () => ({
  CompanyProvider: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="company-provider">{children}</div>
  ),
}));
vi.mock("@/AppHelpers", () => ({
  CompanyWorkspaceBoundary: (props: Record<string, unknown>) => {
    h.workspaceProps.push(props);
    return <div data-testid="workspace" />;
  },
}));
vi.mock("@/pages/Login", () => ({ default: () => <div data-testid="login-page" /> }));
vi.mock("@/components/OfflineColdStartGate", () => ({
  ColdStartReadOnlyBanner: () => null,
  ColdStartUnlockRoute: () => null,
  useColdStartTicketAvailable: () => false,
}));
vi.mock("@/hooks/use-server-restart", () => ({ useServerRestart: () => undefined }));
vi.mock("@/components/ConfirmHost", () => ({ ConfirmHost: () => null }));
const requested = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/queryClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/queryClient")>();
  const { QueryClient: Client } = await import("@tanstack/react-query");
  return {
    ...actual,
    queryClient: new Client({
      defaultOptions: {
        queries: {
          retry: false,
          queryFn: async ({ queryKey }) => {
            requested.push(String(queryKey[0]));
            return null;
          },
        },
      },
    }),
  };
});

import App from "@/App";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { authenticatedUserQueryOptions, fetchAuthenticatedUser } from "@/contracts/sessionQueryContracts";
import { isExpectedUnauthenticatedProbe } from "@/lib/clientObservability";

async function mountAt(path: string) {
  window.history.replaceState({}, "", path);
  render(<App />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

afterEach(() => {
  cleanup();
  h.auth = { user: undefined, isLoading: true, error: null, handleLogout: vi.fn() };
  h.authCalls = 0;
  h.workspaceProps.length = 0;
  requested.length = 0;
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("authenticated root", () => {
  it("mounts no protected provider or workspace while /api/auth/me is loading or failing", async () => {
    await mountAt("/dashboard");
    expect(screen.queryByTestId("company-provider")).not.toBeInTheDocument();
    expect(screen.queryByTestId("workspace")).not.toBeInTheDocument();
    cleanup();

    // A transient failure keeps the session: it reconnects instead of logging out.
    h.auth = { user: undefined, isLoading: false, error: new Error("503"), handleLogout: vi.fn() };
    await mountAt("/dashboard");
    expect(screen.getByText("Reconnecting to your session")).toBeInTheDocument();
    expect(screen.queryByTestId("company-provider")).not.toBeInTheDocument();
    expect(window.location.pathname).toBe("/dashboard");
  });

  it("redirects to the login screen only after a confirmed sign-out", async () => {
    h.auth = { user: null, isLoading: false, error: null, handleLogout: vi.fn() };
    await mountAt("/dashboard");
    expect(window.location.pathname).toBe("/login");
    expect(await screen.findByTestId("login-page")).toBeInTheDocument();
    expect(screen.queryByTestId("company-provider")).not.toBeInTheDocument();
  });

  it("hands the verified user to the workspace inside the company provider", async () => {
    const user = { id: "u1", username: "owner", role: "Admin" };
    h.auth = { user, isLoading: false, error: null, handleLogout: vi.fn() };
    await mountAt("/dashboard");
    expect(screen.getByTestId("company-provider")).toContainElement(screen.getByTestId("workspace"));
    expect(h.workspaceProps.at(-1)).toMatchObject({ user, handleLogout: h.auth.handleLogout });
  });

  it("offers one refresh when the server reports a newer release", async () => {
    vi.stubEnv("DEV", false);
    let version = "3.1";
    const answer = vi.fn(async () => Response.json({ version, forceRefreshToken: "a" }));
    vi.stubGlobal("fetch", answer);
    h.auth = {
      user: { id: "u1", username: "owner", role: "Admin" },
      isLoading: false,
      error: null,
      handleLogout: vi.fn(),
    };
    const check = () => act(async () => void window.dispatchEvent(new Event("erp:check-build-info")));
    await mountAt("/dashboard");
    await check();
    expect(screen.queryByTestId("button-update-refresh")).not.toBeInTheDocument();
    answer.mockRejectedValueOnce(new Error("offline"));
    await check();
    version = "3.2";
    await check();
    await check();
    expect(await screen.findAllByTestId("button-update-refresh")).toHaveLength(1);
    sessionStorage.setItem("chunkReload:/dashboard", "1");
    sessionStorage.setItem("other", "1");
    // jsdom cannot reload; the notes about failed files are cleared before it tries.
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    screen.getByTestId("button-update-refresh").click();
    expect(Object.keys(sessionStorage)).toContain("other");
    expect(Object.keys(sessionStorage)).not.toContain("chunkReload:/dashboard");
    quiet.mockRestore();
    vi.unstubAllEnvs();
  });

  it("serves the login screen without running the authenticated root", async () => {
    await mountAt("/login");
    expect(await screen.findByTestId("login-page")).toBeInTheDocument();
    expect(h.authCalls).toBe(0);
    expect(requested).not.toContain("/api/language-preference");
  });
});

describe("language preference on the public login screen", () => {
  function renderLanguage(path: string) {
    window.history.replaceState({}, "", path);
    const keys: string[] = [];
    const client = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
          queryFn: async ({ queryKey }) => {
            keys.push(String(queryKey[0]));
            return null;
          },
        },
      },
    });
    render(
      <QueryClientProvider client={client}>
        <ApplicationLanguageProvider>
          <div />
        </ApplicationLanguageProvider>
      </QueryClientProvider>
    );
    return keys;
  }

  it("probes the account language preference only outside the login routes", async () => {
    for (const path of ["/login", "/login/reset"]) {
      const keys = renderLanguage(path);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(keys, path).not.toContain("/api/language-preference");
      cleanup();
    }
    const keys = renderLanguage("/dashboard");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(keys).toContain("/api/language-preference");
  });
});

describe("authenticated user contract", () => {
  it("keeps transient auth failures recoverable instead of treating them as logout", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 401 })));
    await expect(fetchAuthenticatedUser()).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 503 })));
    await expect(fetchAuthenticatedUser()).rejects.toThrow("Failed to load authenticated user (503)");

    const options = authenticatedUserQueryOptions();
    expect(options.retry).toBe(3);
    expect(options.refetchOnReconnect).toBe(true);
    const interval = options.refetchInterval;
    expect(typeof interval).toBe("function");
    if (typeof interval === "function") {
      type SessionQuery = Parameters<typeof interval>[0];
      expect(interval({ state: { status: "error" } } as SessionQuery)).toBe(5_000);
      expect(interval({ state: { status: "success" } } as SessionQuery)).toBe(false);
      expect(interval({ state: { status: "pending" } } as SessionQuery)).toBe(false);
    }
  });

  it("keeps the login entry path quiet without hiding real API failures", () => {
    for (const [path, enabled] of [
      ["/login", false],
      ["/login/reset", false],
      ["/dashboard", true],
    ] as const) {
      window.history.replaceState({}, "", path);
      expect(authenticatedUserQueryOptions().enabled, path).toBe(enabled);
    }
    expect(isExpectedUnauthenticatedProbe({ status: 401, url: "/api/auth/me", message: "Unauthorized" })).toBe(true);
    expect(isExpectedUnauthenticatedProbe({ status: 401, url: "/api/customers", message: "Unauthorized" })).toBe(false);
    expect(isExpectedUnauthenticatedProbe({ status: 503, url: "/api/auth/me", message: "Service unavailable" })).toBe(
      false
    );
  });
});
