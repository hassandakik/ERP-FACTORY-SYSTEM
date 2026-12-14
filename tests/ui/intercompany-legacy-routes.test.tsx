/**
 * Retired intercompany screens, routed: the old Properties trading URLs only
 * redirect (to the container, keeping a verified physical id, or to Vouchers)
 * and only for users who may trade, while the destination ERP keeps its
 * permission-gated receiving and linked-PO routes and its old payment page
 * redirects to Vouchers. Pages are stubs; the route tables are real.
 */
import React, { Suspense } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lazyPages", () => {
  const cache = new Map<string, React.ComponentType>();
  return new Proxy(
    {},
    {
      get(_target, key) {
        if (typeof key !== "string" || key === "then" || key === "__esModule") return undefined;
        if (!cache.has(key)) {
          const Stub = () => <div data-testid={`page-${key}`}>{key}</div>;
          Stub.displayName = key;
          cache.set(key, Stub);
        }
        return cache.get(key);
      },
      has: () => true,
    }
  );
});
vi.mock("@/pages/not-found", () => ({ default: () => <div data-testid="page-NotFound" /> }));
vi.mock("@/pages/intercompany/LinkedTradesEditor", () => ({
  default: () => <div data-testid="page-LinkedTradesEditor" />,
}));
vi.mock("@/pages/intercompany/IntercompanyLifecycle", () => ({
  default: () => <div data-testid="page-IntercompanyLifecycle" />,
}));
const companyState = vi.hoisted(() => ({
  current: { selectedCompany: { id: 9, companyType: "properties", role: "Owner" } as Record<string, unknown> },
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ ...companyState.current, isLoading: false }),
  useOptionalCompany: () => companyState.current,
}));

import { PropertiesRoutes } from "@/app/PropertiesRoutes";
import { ErpRoutes } from "@/routes/ErpRoutes";
import { INTERCOMPANY_CANONICAL_DESTINATIONS } from "@/pages/intercompany/intercompanyLegacyNavigation";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

function mountAt(path: string, ui: React.ReactElement, erpPages?: { fullAccess: boolean; pageKeys: string[] }) {
  const [pathname, search = ""] = path.split("?");
  // The legacy redirects read the browser's query string.
  window.history.replaceState(null, "", path);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, queryFn: () => new Promise(() => undefined) } },
  });
  if (erpPages) client.setQueryData(["/api/my-erp-pages", 7], erpPages);
  const memory = memoryLocation({ path: pathname + (search ? `?${search}` : ""), record: true });
  render(
    <QueryClientProvider client={client}>
      <Router hook={memory.hook}>
        <Suspense fallback={<div data-testid="suspense-fallback" />}>{ui}</Suspense>
      </Router>
    </QueryClientProvider>
  );
  return memory;
}

const lastPath = (memory: ReturnType<typeof memoryLocation>) => memory.history.at(-1)?.split("?")[0];

describe("retired Properties trading URLs", () => {
  const asProperties = (role: string) => {
    companyState.current = { selectedCompany: { id: 9, companyType: "properties", role } };
    return <PropertiesRoutes user={{ role } as never} />;
  };

  it("redirect a trading user to the container, keeping a verified physical id", async () => {
    for (const legacy of ["/properties/linked-trades", "/properties/intercompany-lifecycle"]) {
      const withId = mountAt(`${legacy}?containerId=432`, asProperties("Owner"));
      await waitFor(() => expect(lastPath(withId), legacy).toBe("/properties/containers/432"));
      expect(await screen.findByTestId("page-ContainerDetailPage")).toBeInTheDocument();
      cleanup();

      const guessed = mountAt(`${legacy}?containerId=32&physicalContainerId=33`, asProperties("Owner"));
      await waitFor(() => expect(lastPath(guessed), legacy).toBe("/properties/containers"));
      cleanup();
    }
  });

  it("send old payment and trading screens to Vouchers and PO Import", async () => {
    const payments = mountAt("/properties/intercompany-payments", asProperties("Owner"));
    await waitFor(() =>
      expect(lastPath(payments)).toBe(INTERCOMPANY_CANONICAL_DESTINATIONS.propertiesVouchers.split("?")[0])
    );
    cleanup();
    const trading = mountAt("/properties/container-trading", asProperties("Owner"));
    await waitFor(() => expect(lastPath(trading)).toBe("/properties/po-import"));
  });

  it("are not a way in for a user who may not trade", async () => {
    const memory = mountAt("/properties/linked-trades?containerId=432", asProperties("View Only"));
    await waitFor(() => expect(screen.queryByTestId("suspense-fallback")).not.toBeInTheDocument());
    expect(lastPath(memory)).not.toBe("/properties/containers/432");
    expect(screen.queryByTestId("page-ContainerDetailPage")).not.toBeInTheDocument();
  });
});

describe("destination ERP intercompany routes", () => {
  const asErp = (role: string) => {
    companyState.current = { selectedCompany: { id: 7, companyType: "erp", role } };
    return <ErpRoutes user={{ role }} />;
  };
  const full = { fullAccess: true, pageKeys: [] };

  it("keep receiving and linked POs for a user with container access", async () => {
    mountAt("/intercompany/lifecycle", asErp("Admin"), full);
    expect(await screen.findByTestId("page-IntercompanyLifecycle")).toBeInTheDocument();
    cleanup();
    mountAt("/intercompany/linked-trades", asErp("Admin"), full);
    expect(await screen.findByTestId("page-LinkedTradesEditor")).toBeInTheDocument();
  });

  it("redirect the old payment page to Vouchers", async () => {
    const memory = mountAt("/intercompany/payments", asErp("Admin"), full);
    await waitFor(() => expect(lastPath(memory)).toBe(INTERCOMPANY_CANONICAL_DESTINATIONS.erpVouchers.split("?")[0]));
  });

  it("send View Only and users without container access to Tracking", async () => {
    const viewer = mountAt("/intercompany/lifecycle", asErp("View Only"), full);
    await waitFor(() => expect(lastPath(viewer)).toBe("/tracking"));
    expect(screen.queryByTestId("page-IntercompanyLifecycle")).not.toBeInTheDocument();
    cleanup();
    const noContainers = mountAt("/intercompany/linked-trades", asErp("Admin"), {
      fullAccess: false,
      pageKeys: ["vouchers"],
    });
    await waitFor(() => expect(lastPath(noContainers)).toBe("/tracking"));
    cleanup();
    const noVouchers = mountAt("/intercompany/payments", asErp("Admin"), {
      fullAccess: false,
      pageKeys: ["containers"],
    });
    await waitFor(() => expect(lastPath(noVouchers)).toBe("/tracking"));
  });
});
