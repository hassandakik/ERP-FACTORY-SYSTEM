/**
 * Route guards, rendered.
 *
 * `tests/frontend-layout.test.ts` used to carry these as commented-out
 * `it.todo` entries ("needs jsdom"). They now run for real: the route tables
 * are mounted inside a wouter memory router, every lazy page is replaced by a
 * stub that names itself, and each case asserts where the user actually lands.
 *
 * What is protected:
 *  - an ERP user without page access is sent to /tracking, not shown the page
 *  - the ERP root is the containers board for Admin/Developer only
 *  - FactoryRoutes mounts the page for its path and follows its legacy redirects
 *  - Admin-only factory routes stay closed to other roles
 *  - the authenticated shell shows a loading state (not a page) while factory
 *    access is pending, and a recovery state when it failed to load
 */
import type { ReactNode } from "react";
import type { ShellUser } from "@/app/shellUser";
import type { AuthenticatedUser } from "@/contracts/sessionContracts";

/** Props of the stand-in components below that only render their children. */
type ChildrenProps = { children?: ReactNode };
/** The fields of the selected company the route gate reads. */
type CompanyStub = { id: number; name?: string; companyType: string; role?: string };
import React, { Suspense } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";

// Every export of lazyPages becomes a stub that renders its own name, so a
// route test can assert which page won without loading any real page.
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
vi.mock("@/pages/account-groups/AccountGroups", () => ({ default: () => <div data-testid="page-AccountGroups" /> }));
vi.mock("@/pages/factory/invoice-detail-bilingual/FactoryInvoiceDetailBilingual", () => ({
  default: () => <div data-testid="page-FactoryInvoiceDetailBilingual" />,
}));
vi.mock("@/pages/factory/WasteDispatchOptimized", () => ({ default: () => <div data-testid="page-WasteDispatch" /> }));
vi.mock("@/pages/factory/FactoryProductionBonuses", () => ({
  default: () => <div data-testid="page-FactoryProductionBonuses" />,
}));

function makeClient(seed: Array<[unknown[], unknown]> = []) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, queryFn: () => new Promise(() => undefined) } },
  });
  for (const [key, value] of seed) client.setQueryData(key, value);
  return client;
}

function mountAt(path: string, ui: React.ReactElement, seed: Array<[unknown[], unknown]> = []) {
  const memory = memoryLocation({ path, record: true });
  const utils = render(
    <QueryClientProvider client={makeClient(seed)}>
      <Router hook={memory.hook}>
        <Suspense fallback={<div data-testid="suspense-fallback" />}>{ui}</Suspense>
      </Router>
    </QueryClientProvider>
  );
  return { ...utils, memory };
}

describe("ErpRoutes access guard", () => {
  it("sends a non-admin at the root to /tracking", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    const { memory } = mountAt("/", <ErpRoutes user={{ role: "Accountant" }} />);

    expect(await screen.findByTestId("page-TrackingHub")).toBeInTheDocument();
    expect(memory.history.at(-1)).toBe("/tracking");
    expect(screen.queryByTestId("page-ContainersOTW")).not.toBeInTheDocument();
  });

  it("sends ERP View Only from the home route to Tracking even with old dashboard permission", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    const { memory } = mountAt("/", <ErpRoutes user={{ role: "View Only" }} />, [
      [["/api/my-erp-pages", 7], { fullAccess: false, pageKeys: ["dashboard", "accounts"] }],
    ]);
    expect(await screen.findByTestId("page-TrackingHub")).toBeInTheDocument();
    expect(memory.history.at(-1)).toBe("/tracking");
    expect(screen.queryByTestId("page-Dashboard")).not.toBeInTheDocument();
  });

  it("rejects a direct dashboard URL for ERP View Only even with stale dashboard access", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    const { memory } = mountAt("/financial-overview", <ErpRoutes user={{ role: "View Only" }} />, [
      [["/api/my-erp-pages", 7], { fullAccess: false, pageKeys: ["dashboard", "accounts"] }],
    ]);
    expect(await screen.findByTestId("page-TrackingHub")).toBeInTheDocument();
    expect(memory.history.at(-1)).toBe("/tracking");
    expect(screen.queryByTestId("page-Dashboard")).not.toBeInTheDocument();
  });

  it("shows the containers board at the root to an Admin", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    const { memory } = mountAt("/", <ErpRoutes user={{ role: "Admin" }} />);

    expect(await screen.findByTestId("page-ContainersOTW")).toBeInTheDocument();
    expect(memory.history).toEqual(["/"]);
  });

  it("redirects /pos to /tracking when the user's page keys exclude pos", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    const { memory } = mountAt("/pos", <ErpRoutes user={{ role: "Accountant" }} />, [
      [["/api/my-erp-pages", 7], { fullAccess: false, pageKeys: ["stock_items"] }],
    ]);

    expect(await screen.findByTestId("page-TrackingHub")).toBeInTheDocument();
    expect(memory.history.at(-1)).toBe("/tracking");
    expect(screen.queryByTestId("page-POSPage")).not.toBeInTheDocument();
  });

  it("lands the /sp namespace URL on SP Reports", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    const { memory } = mountAt("/sp", <ErpRoutes user={{ role: "Admin" }} />);

    expect(await screen.findByTestId("page-SpReports")).toBeInTheDocument();
    expect(memory.history.at(-1)).toBe("/sp/reports");
  });

  it("admits an Owner to ERP Analytics when Analytics is granted", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    mountAt("/analytics", <ErpRoutes user={{ role: "Owner" }} />, [
      [["/api/my-erp-pages", 7], { fullAccess: false, pageKeys: ["analytics"] }],
    ]);

    expect(await screen.findByTestId("page-Analytics")).toBeInTheDocument();
  });

  it("admits the normal Net Profit page only when Analytics is granted", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    mountAt("/net-profit-report", <ErpRoutes user={{ role: "Owner" }} />, [
      [["/api/my-erp-pages", 7], { fullAccess: false, pageKeys: ["analytics"] }],
    ]);

    expect(await screen.findByTestId("page-NetProfitReport")).toBeInTheDocument();
  });

  it("rejects the normal Net Profit page without Analytics access", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    const { memory } = mountAt("/net-profit-report", <ErpRoutes user={{ role: "Owner" }} />, [
      [["/api/my-erp-pages", 7], { fullAccess: false, pageKeys: ["accounts"] }],
    ]);

    expect(await screen.findByTestId("page-TrackingHub")).toBeInTheDocument();
    expect(memory.history.at(-1)).toBe("/tracking");
    expect(screen.queryByTestId("page-NetProfitReport")).not.toBeInTheDocument();
  });

  it("admits an Owner to Properties Analytics", async () => {
    const { PropertiesRoutes } = await import("@/app/PropertiesRoutes");
    mountAt("/properties/analytics", <PropertiesRoutes user={{ role: "Owner" }} />);

    expect(await screen.findByTestId("page-PropertiesAnalytics")).toBeInTheDocument();
  });

  it("mounts Properties personal Settings for an Owner but not for ERP Tester", async () => {
    const { PropertiesRoutes } = await import("@/app/PropertiesRoutes");
    const previous = companyState.current;
    try {
      // Properties reads the role from the selected company.
      companyState.current = { selectedCompany: { id: 9, companyType: "properties", role: "Owner" }, isLoading: false };
      const owner = mountAt("/properties/my-settings", <PropertiesRoutes user={{ role: "Owner" }} />);
      expect(await screen.findByTestId("page-MySettings")).toBeInTheDocument();
      owner.unmount();

      companyState.current = {
        selectedCompany: { id: 9, companyType: "properties", role: "ERP Tester" },
        isLoading: false,
      };
      mountAt("/properties/my-settings", <PropertiesRoutes user={{ role: "ERP Tester" }} />);
      await waitFor(() => expect(screen.queryByTestId("suspense-fallback")).not.toBeInTheDocument());
      expect(screen.queryByTestId("page-MySettings")).not.toBeInTheDocument();
    } finally {
      companyState.current = previous;
    }
  });

  it("mounts the Properties Stock workspace, item detail and import for trading roles only", async () => {
    const { PropertiesRoutes } = await import("@/app/PropertiesRoutes");
    const previous = companyState.current;
    try {
      companyState.current = { selectedCompany: { id: 9, companyType: "properties", role: "Owner" }, isLoading: false };
      for (const [path, page] of [
        ["/properties/stock", "page-StockHub"],
        ["/properties/supplier-profit-check", "page-SupplierProfitCheck"],
        ["/properties/stock-query/123", "page-StockItemDetail"],
        ["/properties/import-stock-items", "page-ImportStockItems"],
      ] as const) {
        const mounted = mountAt(path, <PropertiesRoutes user={{ role: "Owner" }} />);
        expect(await screen.findByTestId(page), path).toBeInTheDocument();
        mounted.unmount();
      }

      companyState.current = { selectedCompany: { id: 9, companyType: "properties", role: "User" }, isLoading: false };
      const user = mountAt("/properties/stock", <PropertiesRoutes user={{ role: "Developer" }} />);
      await waitFor(() => expect(user.memory.history.at(-1)).toBe("/properties/daybook"));
      expect(screen.queryByTestId("page-StockHub")).not.toBeInTheDocument();
      user.unmount();
      const profit = mountAt("/properties/supplier-profit-check", <PropertiesRoutes user={{ role: "Developer" }} />);
      await waitFor(() => expect(profit.memory.history.at(-1)).toBe("/properties/daybook"));
      expect(screen.queryByTestId("page-SupplierProfitCheck")).not.toBeInTheDocument();
    } finally {
      companyState.current = previous;
    }
  });

  it("keeps Properties pages in the /properties namespace and sends unknown paths to the daybook", async () => {
    const { PropertiesRoutes } = await import("@/app/PropertiesRoutes");
    const previous = companyState.current;
    try {
      companyState.current = { selectedCompany: { id: 9, companyType: "properties", role: "Admin" }, isLoading: false };
      const repair = mountAt("/properties/balance-repair", <PropertiesRoutes user={{ role: "Admin" }} />);
      expect(await screen.findByTestId("page-BalanceRepair")).toBeInTheDocument();
      repair.unmount();

      for (const legacy of ["/my-settings", "/balance-repair", "/properties/no-such-page"]) {
        const { memory, unmount } = mountAt(legacy, <PropertiesRoutes user={{ role: "Admin" }} />);
        expect(await screen.findByTestId("page-PropertiesDaybook")).toBeInTheDocument();
        expect(memory.history.at(-1), legacy).toBe("/properties/daybook");
        unmount();
      }
    } finally {
      companyState.current = previous;
    }
  });

  it("admits /pos when the page keys include pos", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    mountAt("/pos", <ErpRoutes user={{ role: "Accountant" }} />, [
      [["/api/my-erp-pages", 7], { fullAccess: false, pageKeys: ["pos"] }],
    ]);

    expect(await screen.findByTestId("page-POSPage")).toBeInTheDocument();
  });

  it("admits a page-keyed route for full-access users regardless of keys", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    mountAt("/inventory", <ErpRoutes user={{ role: "Accountant" }} />, [
      [["/api/my-erp-pages", 7], { fullAccess: true, pageKeys: [] }],
    ]);

    expect(await screen.findByTestId("page-InventoryHub")).toBeInTheDocument();
  });

  it.each(["/tickets", "/tickets/new", "/cost-centers", "/accounting/toolbox", "/item-market-analysis"])(
    "sends even a Developer away from the hidden page %s",
    async (path) => {
      const { ErpRoutes } = await import("@/routes/ErpRoutes");
      const { WorkspacePermissionRouteGate } = await import("@/components/CustomRouteGate");
      const page = mountAt(
        path,
        <WorkspacePermissionRouteGate role="Developer">
          <ErpRoutes user={{ role: "Developer" }} />
        </WorkspacePermissionRouteGate>,
        [[["/api/my-erp-pages", 7], { fullAccess: true, pageKeys: [] }]]
      );
      expect(await screen.findByTestId("page-TrackingHub")).toBeInTheDocument();
      expect(page.memory.history.at(-1)).toBe("/tracking");
    }
  );

  it("keeps ERP Open Items Developer-only even for full-access roles", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    const grant: Array<[unknown[], unknown]> = [
      [["/api/my-erp-pages", 7], { fullAccess: true, pageKeys: ["accounts"] }],
    ];

    for (const role of ["Admin", "Owner", "Manager"]) {
      const denied = mountAt("/accounting/open-items", <ErpRoutes user={{ role }} />, grant);
      expect(await screen.findByTestId("page-TrackingHub")).toBeInTheDocument();
      expect(denied.memory.history.at(-1)).toBe("/tracking");
      expect(screen.queryByTestId("page-AccountingOpenItems")).not.toBeInTheDocument();
      denied.unmount();
    }

    const allowed = mountAt("/accounting/open-items", <ErpRoutes user={{ role: "Developer" }} />, grant);
    expect(await screen.findByTestId("page-AccountingOpenItems")).toBeInTheDocument();
    allowed.unmount();
  });

  it("allows an OTW-only inventory grant to open the Stock workspace", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    const { memory } = mountAt("/stock?tab=otw", <ErpRoutes user={{ role: "Admin" }} />, [
      [["/api/my-erp-pages", 7], { fullAccess: false, pageKeys: ["stock_otw"] }],
    ]);

    expect(await screen.findByTestId("page-StockHub")).toBeInTheDocument();
    expect(memory.history.at(-1)).toBe("/stock?tab=otw");
  });

  it("follows the legacy /stock-items alias to the stock hub items tab", async () => {
    const { ErpRoutes } = await import("@/routes/ErpRoutes");
    const { memory } = mountAt("/stock-items", <ErpRoutes user={{ role: "Admin" }} />);

    expect(await screen.findByTestId("page-StockHub")).toBeInTheDocument();
    expect(memory.history.at(-1)).toBe("/stock?tab=items");
  });
});

describe("FactoryRoutes with mocked user/access props", () => {
  const access = { fullAccess: true, pageKeys: [], hiddenCostFields: [] };

  it("mounts the page that owns the path", async () => {
    const { FactoryRoutes } = await import("@/components/FactoryRoutes");
    mountAt(
      "/factory/containers-hub",
      <FactoryRoutes user={{ role: "Admin" } as ShellUser} myAccess={access} factoryDefaultPage="/factory/dashboard" />
    );

    expect(await screen.findByTestId("page-FactoryContainersHub")).toBeInTheDocument();
  });

  it("mounts Factory personal Settings for an Admin but not for ERP Tester", async () => {
    const { FactoryRoutes } = await import("@/components/FactoryRoutes");
    const admin = mountAt(
      "/my-settings",
      <FactoryRoutes user={{ role: "Admin" } as ShellUser} myAccess={access} factoryDefaultPage="/factory/dashboard" />
    );
    expect(await screen.findByTestId("page-MySettings")).toBeInTheDocument();
    admin.unmount();

    mountAt(
      "/my-settings",
      <FactoryRoutes
        user={{ role: "ERP Tester" } as ShellUser}
        myAccess={access}
        factoryDefaultPage="/factory/dashboard"
      />
    );
    await waitFor(() => expect(screen.queryByTestId("suspense-fallback")).not.toBeInTheDocument());
    expect(screen.queryByTestId("page-MySettings")).not.toBeInTheDocument();
  });

  it("opens Production Bonuses only for Admin and Owner with the Production Targets tab visible", async () => {
    const { FactoryRoutes } = await import("@/components/FactoryRoutes");
    const at = (role: string, hiddenCostFields: string[] = []) =>
      mountAt(
        "/factory/production-bonuses",
        <FactoryRoutes
          user={{ role } as ShellUser}
          myAccess={{ ...access, hiddenCostFields }}
          factoryDefaultPage="/factory/dashboard"
        />
      );
    for (const role of ["Admin", "Owner"]) {
      const view = at(role);
      expect(await screen.findByTestId("page-FactoryProductionBonuses")).toBeInTheDocument();
      view.unmount();
    }
    for (const [role, hidden] of [
      ["Manager", []],
      ["Admin", ["hide_tab_stockentry_production_targets"]],
    ] as const) {
      const view = at(role, [...hidden]);
      await waitFor(() => expect(screen.queryByTestId("suspense-fallback")).not.toBeInTheDocument());
      expect(screen.queryByTestId("page-FactoryProductionBonuses")).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it("follows a legacy factory redirect", async () => {
    const { FactoryRoutes } = await import("@/components/FactoryRoutes");
    const { memory } = mountAt(
      "/factory/pressing",
      <FactoryRoutes user={{ role: "Admin" } as ShellUser} myAccess={access} factoryDefaultPage="/factory/dashboard" />
    );

    expect(await screen.findByTestId("page-BaleStockEntry")).toBeInTheDocument();
    expect(memory.history.at(-1)).toBe("/factory/stock-entry");
  });

  it("renders the workers hub for the payroll hub path", async () => {
    const { FactoryRoutes } = await import("@/components/FactoryRoutes");
    mountAt(
      "/factory/payroll-hub",
      <FactoryRoutes user={{ role: "Admin" } as ShellUser} myAccess={access} factoryDefaultPage="/factory/dashboard" />
    );

    expect(await screen.findByTestId("page-FactoryPayrollHub")).toBeInTheDocument();
  });

  it("opens Factory Daybook for Admin, Owner and Developer but Cost Centers only for Developer", async () => {
    const { FactoryRoutes } = await import("@/components/FactoryRoutes");
    for (const { path, pageName, allowedRoles, deniedRoles } of [
      {
        path: "/factory/daybook",
        pageName: "FactoryDaybook",
        allowedRoles: ["Admin", "Owner", "Developer"],
        deniedRoles: ["Manager"],
      },
      {
        path: "/factory/cost-centers",
        pageName: "CostCenters",
        allowedRoles: ["Developer"],
        deniedRoles: ["Admin", "Owner", "Manager"],
      },
    ]) {
      for (const role of allowedRoles) {
        const allowed = mountAt(
          path,
          <FactoryRoutes
            user={{ role } as ShellUser}
            myAccess={access}
            factoryDefaultPage="/factory/production-report"
          />
        );
        expect(await screen.findByTestId(`page-${pageName}`)).toBeInTheDocument();
        allowed.unmount();
      }

      for (const role of deniedRoles) {
        const denied = mountAt(
          path,
          <FactoryRoutes
            user={{ role } as ShellUser}
            myAccess={access}
            factoryDefaultPage="/factory/production-report"
          />
        );
        expect(await screen.findByTestId("page-DailyProductionReport")).toBeInTheDocument();
        expect(denied.memory.history.at(-1)).toBe("/factory/production-report");
        expect(screen.queryByTestId(`page-${pageName}`)).not.toBeInTheDocument();
        denied.unmount();
      }
    }
  });

  it("opens account groups to an Admin", async () => {
    const { FactoryRoutes } = await import("@/components/FactoryRoutes");
    mountAt(
      "/factory/account-groups",
      <FactoryRoutes user={{ role: "Admin" } as ShellUser} myAccess={access} factoryDefaultPage="/factory/dashboard" />
    );

    expect(await screen.findByTestId("page-AccountGroups")).toBeInTheDocument();
  });

  it("keeps account groups closed to a non-admin", async () => {
    const { FactoryRoutes } = await import("@/components/FactoryRoutes");
    mountAt(
      "/factory/account-groups",
      <FactoryRoutes
        user={{ role: "Accountant" } as ShellUser}
        myAccess={access}
        factoryDefaultPage="/factory/dashboard"
      />
    );

    // Let lazy routes settle before asserting absence.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByTestId("page-AccountGroups")).not.toBeInTheDocument();
  });
});

// ── Authenticated shell: loading and recovery while factory access resolves ──

const appData = vi.hoisted(() => ({
  current: {
    chatUnread: 0,
    posImportEnabled: false,
    myAccess: undefined as unknown,
    myAccessLoading: true,
    myAccessError: false,
    factorySettings: undefined as unknown,
  },
}));
const companyState = vi.hoisted(() => ({
  current: {
    selectedCompany: { id: 7, name: "Factory Co", companyType: "factory" } as CompanyStub | null,
    isLoading: false,
  },
}));

vi.mock("@/app/useAuthenticatedAppData", () => ({ useAuthenticatedAppData: () => appData.current }));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => companyState.current,
  CompanyProvider: ({ children }: ChildrenProps) => <>{children}</>,
}));
vi.mock("@/hooks/use-mobile-performance-lifecycle", () => ({ useMobilePerformanceLifecycle: () => undefined }));
vi.mock("@/hooks/use-ws-invalidation", () => ({ useWsInvalidation: () => undefined }));
vi.mock("@/app/useErpScrollRestoration", () => ({ useErpScrollRestoration: () => undefined }));
vi.mock("@/app/useAppNavigation", () => ({
  useAppNavigation: () => ({
    showLeaveConfirm: false,
    setShowLeaveConfirm: vi.fn(),
    handleGoBack: vi.fn(),
    handleConfirmLeave: vi.fn(),
  }),
}));
vi.mock("@/app/AuthenticatedAppOverlays", () => ({ AuthenticatedAppOverlays: () => null }));
vi.mock("@/app/FactoryShell", () => ({ FactoryShell: () => <div data-testid="shell-factory" /> }));
const shellMounts = vi.hoisted(() => ({ erp: 0 }));
vi.mock("@/app/ErpShell", () => ({
  ErpShell: () => {
    React.useEffect(() => {
      shellMounts.erp += 1;
    }, []);
    return <div data-testid="shell-erp" />;
  },
}));
vi.mock("@/app/PosShell", () => ({ PosShell: () => <div data-testid="shell-pos" /> }));
vi.mock("@/app/PropertiesShell", () => ({ PropertiesShell: () => <div data-testid="shell-properties" /> }));

describe("AuthenticatedApp route gate", () => {
  const user = { id: "u1", username: "owner", role: "Admin" } as AuthenticatedUser;

  beforeEach(() => {
    companyState.current = {
      selectedCompany: { id: 7, name: "Factory Co", companyType: "factory" },
      isLoading: false,
    };
    appData.current = {
      chatUnread: 0,
      posImportEnabled: false,
      myAccess: undefined,
      myAccessLoading: true,
      myAccessError: false,
      factorySettings: undefined,
    };
  });

  it("shows the loading UI, not a shell, while factory access is pending", async () => {
    const { AuthenticatedApp } = await import("@/app/AuthenticatedApp");
    mountAt("/factory/daybook", <AuthenticatedApp user={user} handleLogout={vi.fn()} />);

    expect(screen.getByText("Loading Factory access")).toBeInTheDocument();
    expect(screen.queryByTestId("shell-factory")).not.toBeInTheDocument();
  });

  it("offers recovery when factory access failed to load", async () => {
    appData.current = { ...appData.current, myAccessLoading: false, myAccessError: true };
    const { AuthenticatedApp } = await import("@/app/AuthenticatedApp");
    mountAt("/factory/daybook", <AuthenticatedApp user={user} handleLogout={vi.fn()} />);

    expect(screen.getByText("Application data could not be loaded")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload application" })).toBeInTheDocument();
  });

  it("shows the loading UI while the company itself is loading", async () => {
    companyState.current = { selectedCompany: null, isLoading: true };
    const { AuthenticatedApp } = await import("@/app/AuthenticatedApp");
    mountAt("/", <AuthenticatedApp user={user} handleLogout={vi.fn()} />);

    expect(screen.getByText("Loading application")).toBeInTheDocument();
  });

  it("holds a hard-refreshed Factory URL on the loading UI while the company is still restoring", async () => {
    companyState.current = {
      selectedCompany: { id: 3, name: "ERP Co", companyType: "erp" },
      isLoading: true,
      isCheckingCompanySession: false,
    } as typeof companyState.current;
    appData.current = { ...appData.current, myAccessLoading: false };
    const { AuthenticatedApp } = await import("@/app/AuthenticatedApp");
    const { memory } = mountAt("/factory/daybook", <AuthenticatedApp user={user} handleLogout={vi.fn()} />);

    expect(screen.getByText("Loading application")).toBeInTheDocument();
    expect(screen.queryByTestId("shell-erp")).not.toBeInTheDocument();
    expect(memory.history.at(-1)).toBe("/factory/daybook");
  });

  it("redirects an ERP company away from a /factory route", async () => {
    companyState.current = { selectedCompany: { id: 3, name: "ERP Co", companyType: "erp" }, isLoading: false };
    appData.current = { ...appData.current, myAccessLoading: false };
    const { AuthenticatedApp } = await import("@/app/AuthenticatedApp");
    const { memory } = mountAt("/factory/daybook", <AuthenticatedApp user={user} handleLogout={vi.fn()} />);

    expect(await screen.findByTestId("shell-erp")).toBeInTheDocument();
    expect(memory.history.at(-1)).toBe("/");
  });

  it("remounts the workspace shell when the company identity changes", async () => {
    companyState.current = { selectedCompany: { id: 3, name: "ERP Co", companyType: "erp" }, isLoading: false };
    appData.current = { ...appData.current, myAccessLoading: false };
    shellMounts.erp = 0;
    const { AuthenticatedApp } = await import("@/app/AuthenticatedApp");
    const handleLogout = vi.fn();
    const app = () => <AuthenticatedApp user={user} handleLogout={handleLogout} />;
    const memory = memoryLocation({ path: "/", record: true });
    const client = makeClient([]);
    const { rerender } = render(app(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <Router hook={memory.hook}>{children}</Router>
        </QueryClientProvider>
      ),
    });
    expect(await screen.findByTestId("shell-erp")).toBeInTheDocument();
    expect(shellMounts.erp).toBe(1);

    // Same company: the shell and its state survive a re-render.
    rerender(app());
    expect(shellMounts.erp).toBe(1);

    // Another company: the whole shell (and every page state inside it) starts fresh.
    companyState.current = { selectedCompany: { id: 4, name: "ERP Two", companyType: "erp" }, isLoading: false };
    rerender(app());
    await waitFor(() => expect(shellMounts.erp).toBe(2));
  });

  it("mounts the factory shell once access has resolved", async () => {
    appData.current = {
      ...appData.current,
      myAccessLoading: false,
      myAccess: { hasErpAccess: false, hasFactoryAccess: true, fullAccess: true, pageKeys: [] },
    };
    const { AuthenticatedApp } = await import("@/app/AuthenticatedApp");
    mountAt("/factory/daybook", <AuthenticatedApp user={user} handleLogout={vi.fn()} />);

    expect(await screen.findByTestId("shell-factory")).toBeInTheDocument();
  });

  it("mounts the POS shell for a POS user", async () => {
    companyState.current = { selectedCompany: { id: 3, name: "ERP Co", companyType: "erp" }, isLoading: false };
    appData.current = { ...appData.current, myAccessLoading: false };
    const { AuthenticatedApp } = await import("@/app/AuthenticatedApp");
    mountAt("/pos", <AuthenticatedApp user={{ ...user, role: "POS" }} handleLogout={vi.fn()} />);

    expect(await screen.findByTestId("shell-pos")).toBeInTheDocument();
  });
});
