import React, { useRef } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthenticatedApp } from "@/app/AuthenticatedApp";
import type { FactoryAccess } from "@/app/useAuthenticatedAppData";
import { useNotificationsCenterState } from "@/components/useNotificationsCenterState";
import { installFakeApi, type FakeApi } from "./fakeApi";

const session = vi.hoisted(() => ({
  companyType: "factory",
  toast: vi.fn(),
  access: undefined as FactoryAccess | undefined,
}));

vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({
    selectedCompany: { id: 7, name: "Company 7", companyType: session.companyType },
    isLoading: false,
    isCheckingCompanySession: false,
  }),
}));
vi.mock("@/app/useAuthenticatedAppData", () => ({
  useAuthenticatedAppData: () => ({
    chatUnread: 0,
    posImportEnabled: false,
    myAccess: session.access,
    myAccessLoading: !session.access,
    myAccessError: false,
  }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: session.toast }) }));
vi.mock("@/app/useOfflineReadScopeLifecycle", () => ({ useOfflineReadScopeLifecycle: () => undefined }));
vi.mock("@/hooks/use-mobile-performance-lifecycle", () => ({ useMobilePerformanceLifecycle: () => undefined }));
vi.mock("@/hooks/use-ws-invalidation", () => ({ useWsInvalidation: () => undefined }));
vi.mock("@/app/useErpScrollRestoration", () => ({ useErpScrollRestoration: () => undefined }));
vi.mock("@/app/useAppNavigation", () => ({
  useAppNavigation: () => ({ showLeaveConfirm: false }),
}));
vi.mock("@/app/AppLeaveConfirmDialog", () => ({ AppLeaveConfirmDialog: () => null }));
vi.mock("@/app/AuthenticatedAppOverlays", () => ({ AuthenticatedAppOverlays: () => null }));
vi.mock("@/app/FactoryShell", () => ({ FactoryShell: NotificationInboxProbe }));
vi.mock("@/app/ErpShell", () => ({ ErpShell: NotificationInboxProbe }));
vi.mock("@/app/PropertiesShell", () => ({ PropertiesShell: NotificationInboxProbe }));

// Keep the real browser router, bootstrap guard and inbox hook. Only the shell's
// presentation is replaced, so losing the query before the shell mounts fails.
function NotificationInboxProbe() {
  const incoming = useRef(new URLSearchParams(window.location.search));
  const inbox = useNotificationsCenterState();
  return (
    <output
      data-testid="inbox"
      data-open={inbox.open}
      data-history={inbox.history}
      data-notification={incoming.current.get("dakzoNotification")}
      data-company={incoming.current.get("dakzoCompany")}
    />
  );
}

let client: QueryClient;
let api: FakeApi;
const access: FactoryAccess = { fullAccess: true, pageKeys: [], hasErpAccess: false, hasFactoryAccess: true };

function app() {
  return (
    <QueryClientProvider client={client}>
      <AuthenticatedApp user={{ id: "u1", username: "owner", role: "Admin" }} handleLogout={vi.fn()} />
    </QueryClientProvider>
  );
}

function mountAt(path: string) {
  window.history.replaceState({}, "", path);
  return render(app());
}

beforeEach(() => {
  session.companyType = "factory";
  session.access = access;
  session.toast.mockReset();
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  api = installFakeApi({ onUnhandled: "error" });
  api.get("/api/notifications/unread-count", { count: 0 });
  api.get("/api/intercompany-requests/pending-count", { count: 0 });
  api.get("/api/notifications", []);
});

afterEach(() => {
  cleanup();
  client.clear();
  window.history.replaceState({}, "", "/");
});

describe("cold-start push handoff through authenticated redirects", () => {
  it("opens Factory history after access finishes loading and preserves the company hint", async () => {
    session.access = undefined;
    const view = mountAt("/?dakzoNotification=42&dakzoCompany=7");
    expect(screen.getByText("Loading Factory access")).toBeInTheDocument();
    expect(screen.queryByTestId("inbox")).not.toBeInTheDocument();

    session.access = access;
    view.rerender(app());

    const inbox = await screen.findByTestId("inbox");
    await waitFor(() => expect(inbox).toHaveAttribute("data-open", "true"));
    expect(inbox).toHaveAttribute("data-history", "true");
    expect(inbox).toHaveAttribute("data-notification", "42");
    expect(inbox).toHaveAttribute("data-company", "7");
    expect(window.location.pathname).toBe("/factory/production-report");
    expect(window.location.search).toBe("");
    expect(session.toast).not.toHaveBeenCalled();
    await waitFor(() => expect(api.callsTo("GET", "/api/notifications")).toHaveLength(1));
    expect(api.callsTo("GET", "/api/notifications")[0].query.get("unread")).toBe("false");
  });

  it("retains another company's hint and asks for a switch without opening the current inbox", async () => {
    mountAt("/?dakzoNotification=42&dakzoCompany=9");

    const inbox = await screen.findByTestId("inbox");
    await waitFor(() =>
      expect(session.toast).toHaveBeenCalledWith({
        title: "Notification from another company",
        description: "Switch to that company to view its notifications.",
      })
    );
    expect(inbox).toHaveAttribute("data-company", "9");
    expect(inbox).toHaveAttribute("data-open", "false");
    expect(api.callsTo("GET", "/api/notifications")).toHaveLength(0);
    expect(window.location.search).toBe("");
  });

  it("accepts the legacy service-worker link without a company hint", async () => {
    mountAt("/?dakzoNotification=42");
    await waitFor(() => expect(screen.getByTestId("inbox")).toHaveAttribute("data-open", "true"));
    expect(screen.getByTestId("inbox")).not.toHaveAttribute("data-company");
  });

  it.each([
    ["properties", "/properties/daybook"],
    ["retail", "/financial-overview"],
  ])("preserves the push when %s bootstrap redirects to %s", async (companyType, destination) => {
    session.companyType = companyType;
    mountAt("/?dakzoNotification=42&dakzoCompany=7");
    await waitFor(() => expect(screen.getByTestId("inbox")).toHaveAttribute("data-open", "true"));
    expect(window.location.pathname).toBe(destination);
  });

  it("retains the destination's own query while discarding unrelated incoming parameters", async () => {
    session.companyType = "retail";
    mountAt("/stock-transfer-order?dakzoNotification=42&dakzoCompany=7&tab=untrusted&unrelated=value");
    await waitFor(() => expect(screen.getByTestId("inbox")).toHaveAttribute("data-open", "true"));
    expect(window.location.pathname).toBe("/vouchers");
    expect(window.location.search).toBe("?tab=transfer");
  });

  it.each(["0", "-1", "1.2", "9007199254740992", "text", "1e2", "2&dakzoNotification=3"])(
    "does not forward an invalid or ambiguous notification ID: %s",
    async (id) => {
      mountAt(`/?dakzoNotification=${id}&dakzoCompany=7`);
      expect(await screen.findByTestId("inbox")).toHaveAttribute("data-open", "false");
      expect(window.location.search).toBe("");
      expect(api.callsTo("GET", "/api/notifications")).toHaveLength(0);
    }
  );
});
