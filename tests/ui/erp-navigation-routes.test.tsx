/**
 * Every ERP sidebar destination is routable: mounting the real ERP route
 * table at each registered navigation URL, for a Developer with full page
 * access, renders a page (pages are stubbed) instead of the Not Found page a
 * missing route would fall through to.
 */
import React, { Suspense } from "react";
import { cleanup, render, screen } from "@testing-library/react";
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
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { id: 7, companyType: "erp", role: "Developer" }, isLoading: false }),
  useOptionalCompany: () => ({ selectedCompany: { id: 7, companyType: "erp", role: "Developer" } }),
}));

import { ErpRoutes } from "@/routes/ErpRoutes";
import { erpRegisteredNavigationUrls } from "@/app/erpPageRegistry";
import { isHiddenPage } from "@shared/hiddenPages";

afterEach(() => cleanup());

function mountAt(path: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, queryFn: () => new Promise(() => undefined) } },
  });
  client.setQueryData(["/api/my-erp-pages", 7], { fullAccess: true, pageKeys: [] });
  const memory = memoryLocation({ path, record: true });
  const { container } = render(
    <QueryClientProvider client={client}>
      <Router hook={memory.hook}>
        <Suspense fallback={<div data-testid="suspense-fallback" />}>
          <ErpRoutes user={{ role: "Developer" }} />
        </Suspense>
      </Router>
    </QueryClientProvider>
  );
  return { container, memory };
}

describe("ERP navigation routes", () => {
  const urls = erpRegisteredNavigationUrls().filter((url) => !isHiddenPage(url));

  it("registers a non-trivial set of destinations", () => {
    expect(urls.length).toBeGreaterThan(20);
  });

  it.each(urls)("routes %s to a page", (url) => {
    const { container, memory } = mountAt(url);
    expect(container.innerHTML, `nothing rendered for ${url}`).not.toBe("");
    expect(screen.queryByTestId("page-NotFound"), `no route for ${url}`).toBeNull();
    // A Developer with full access is never bounced to the fallback.
    if (url !== "/tracking") expect(memory.history.at(-1)).not.toBe("/tracking");
  });

  it("falls through to Not Found for a path no route claims, so the check above is meaningful", () => {
    mountAt("/no-such-erp-page");
    expect(screen.getByTestId("page-NotFound")).toBeInTheDocument();
  });
});
