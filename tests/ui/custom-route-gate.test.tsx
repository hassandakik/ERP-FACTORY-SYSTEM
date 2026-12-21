import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomRouteGate } from "@/components/CustomRouteGate";
import { sessionKeys } from "@/lib/queryKeys";

const context = vi.hoisted(() => ({ companyId: 7, path: "/sales-report/detail" }));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: context.companyId } }) }));
vi.mock("wouter", () => ({ useLocation: () => [context.path] }));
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
    const page = () => (
      <QueryClientProvider client={queryClient}>
        <CustomRouteGate role="Normal User">
          <p>Private sales content</p>
        </CustomRouteGate>
      </QueryClientProvider>
    );
    context.companyId = 7;
    const view = render(page());
    expect(screen.queryByText("Private sales content")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("does not allow");
    context.companyId = 8;
    view.rerender(page());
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
