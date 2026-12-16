/**
 * Every application shell (ERP, Factory, Properties, POS) starts with a skip
 * link in the user's language that moves keyboard focus to the shell's main
 * workspace landmark. The POS back control is the one directional icon that
 * mirrors in Arabic, and its station name is a business value. Navigation,
 * top bars and routes are stubbed; the shells, skip link and landmarks are real.
 */
import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const { SKIP_AR, stub } = vi.hoisted(() => ({
  SKIP_AR: "تخطي إلى المحتوى الرئيسي",
  stub: (testId: string) =>
    function Stub() {
      return <div data-testid={testId} />;
    },
}));
vi.mock("wouter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wouter")>()),
  useLocation: () => ["/workspace", vi.fn()],
}));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({
    language: "ar",
    t: (key: string) => (key === "accessibility.skipToMainContent" ? SKIP_AR : key),
  }),
  useOptionalApplicationLanguage: () => null,
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { id: 4, name: "Golden Coast", companyType: "erp" } }),
  useOptionalCompany: () => null,
}));
vi.mock("@/hooks/useChristmasMode", () => ({
  useChristmasMode: () => ({ settingQuery: { data: undefined }, updatePersonalPreference: { isPending: false } }),
}));
vi.mock("@/components/AppTopBar", () => ({
  AppTopBar: ({ leftContent }: { leftContent?: React.ReactNode }) => <header>{leftContent}</header>,
}));
vi.mock("@/components/AppSidebar", () => ({ AppSidebar: stub("sidebar") }));
vi.mock("@/components/FactorySidebar", () => ({ FactorySidebar: stub("sidebar") }));
vi.mock("@/components/PropertiesSidebar", () => ({ PropertiesSidebar: stub("sidebar") }));
vi.mock("@/app/PosSidebar", () => ({
  PosSidebar: ({ identity }: { identity: React.ReactNode }) => <nav>{identity}</nav>,
}));
vi.mock("@/components/DailyRateModal", () => ({ DailyRateModal: () => null, CompanyDailyRateModal: () => null }));
vi.mock("@/components/OfflineBanner", () => ({ OfflineBanner: () => null }));
vi.mock("@/components/CommandPalette", () => ({ CommandPalette: () => null }));
vi.mock("@/components/ErpMobileBottomNav", () => ({ ErpMobileBottomNav: () => null }));
vi.mock("@/app/ErpAccessBoundary", () => ({
  ErpAccessBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/routes/AppRoutes", () => ({ Router: stub("routes") }));
vi.mock("@/components/FactoryRoutes", () => ({ FactoryRoutes: stub("routes") }));
vi.mock("@/app/PropertiesRoutes", () => ({ PropertiesRoutes: stub("routes") }));
vi.mock("@/components/FactoryCatalogLanguageSwitch", () => ({ FactoryCatalogLanguageSwitch: () => null }));
vi.mock("@/components/FactoryMhdViewToggle", () => ({ FactoryMhdViewToggle: () => null }));
const stylesheets = vi.hoisted(() => new Set<string>());
vi.mock("@/styles/mobile/erp-mobile-operations.css", () => {
  stylesheets.add("erp-mobile-operations");
  return {};
});

import { ErpShell } from "@/app/ErpShell";
import { FactoryShell } from "@/app/FactoryShell";
import { PropertiesShell } from "@/app/PropertiesShell";
import { PosShell } from "@/app/PosShell";

const user = { id: "u1", username: "rania", role: "Admin", posStation: 2 };
const shells: Array<[string, React.ReactElement]> = [
  ["ERP", <ErpShell user={user} hasErpAccess handleLogout={vi.fn()} leaveConfirmDialog={null} />],
  [
    "Factory",
    <FactoryShell
      user={user}
      myAccess={undefined}
      factoryDefaultPage="/factory"
      handleLogout={vi.fn()}
      leaveConfirmDialog={null}
    />,
  ],
  [
    "Properties",
    <PropertiesShell user={user} currentLocation="/properties" handleLogout={vi.fn()} leaveConfirmDialog={null} />,
  ],
  [
    "POS",
    <PosShell
      user={user}
      posImportEnabled={false}
      chatUnread={undefined}
      handleGoBack={vi.fn()}
      handleLogout={vi.fn()}
      leaveConfirmDialog={null}
    />,
  ],
];

function mount(shell: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, queryFn: () => new Promise(() => undefined) } },
  });
  return render(<QueryClientProvider client={client}>{shell}</QueryClientProvider>);
}

afterEach(() => cleanup());

describe("application shell skip navigation", () => {
  it.each(shells)("%s shell skips to its main workspace with a translated link", async (_name, shell) => {
    mount(shell);
    const link = screen.getByRole("link", { name: SKIP_AR });
    expect(link).toHaveAttribute("href", "#main-content");
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main).toHaveAttribute("tabindex", "-1");
    expect(await screen.findByTestId("routes")).toBeInTheDocument();
    main.scrollIntoView = vi.fn();

    fireEvent.click(link);
    expect(main).toHaveFocus();
  });

  it("mirrors only the POS back control and isolates the station name", () => {
    mount(shells[3][1]);
    const back = screen.getByTestId("button-pos-back");
    expect(back.querySelector("svg")).toHaveAttribute("data-directional-icon", "true");
    expect(document.querySelectorAll('[data-directional-icon="true"]')).toHaveLength(1);
    const station = within(screen.getByRole("banner")).getByText("POS 2");
    expect(station).toHaveAttribute("data-business-value", "true");
    expect(station).toHaveAttribute("dir", "auto");
  });

  it("marks the ERP workspace with its route and loads the ERP phone stylesheet", () => {
    expect(stylesheets.has("erp-mobile-operations")).toBe(true);
    mount(shells[0][1]);
    expect(document.querySelector("[data-erp-route]")).toHaveAttribute("data-erp-route", "/workspace");
  });
});
