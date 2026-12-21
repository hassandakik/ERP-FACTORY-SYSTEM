import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { CustomRouteGate } from "@/components/CustomRouteGate";
import { sessionKeys } from "@/lib/queryKeys";

import { CompanyContext } from "@/contexts/CompanyContext";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { buildSession } from "./pageHarnessSession";
afterEach(cleanup);

describe("independent custom routes", () => {
  it("does not mount an unauthorized page, and does not reuse another company's permission", () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
          queryFn: () =>
            new Promise(() => {
              /* Simulate an in-flight revalidation without returning permissions from another company. */
            }),
        },
      },
    });
    queryClient.setQueryData(sessionKeys.erpPages(7), {
      pageKeys: ["sales_report"],
      fullAccess: false,
      customRoutePaths: ["/sales-report"],
    });
    queryClient.setQueryData(sessionKeys.erpPages(8), {
      pageKeys: ["sales_report"],
      fullAccess: false,
      customRoutePaths: ["/sales-report/detail"],
    });
    const memory = memoryLocation({ path: "/sales-report/detail" });
    const page = (id: number) => {
      const company = buildSession({ company: { id }, role: "Normal User" }).company;
      return (
        <QueryClientProvider client={queryClient}>
          <CompanyContext.Provider
            value={{
              selectedCompany: company,
              companies: [company],
              isLoading: false,
              isCheckingCompanySession: false,
              error: null,
              selectCompany: async () => true,
            }}
          >
            <Router hook={memory.hook}>
              <CustomRouteGate role="Normal User">
                <p>Private sales content</p>
              </CustomRouteGate>
            </Router>
          </CompanyContext.Provider>
        </QueryClientProvider>
      );
    };
    const view = render(page(7));
    expect(screen.queryByText("Private sales content")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("does not allow");
    view.rerender(page(8));
    expect(screen.getByText("Private sales content")).toBeTruthy();
    queryClient.clear();
  });
  it("does not change an existing privileged role", () => {
    render(
      <CustomRouteGate role="Owner">
        <div>Owner content</div>
      </CustomRouteGate>
    );
    expect(screen.getByText("Owner content")).toBeTruthy();
  });
});
