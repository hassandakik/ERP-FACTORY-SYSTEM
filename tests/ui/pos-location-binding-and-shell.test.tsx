/**
 * POS crash protection on the client: a cashier whose assigned locations have
 * not hydrated yet sees "No location assigned" instead of reading an unbound
 * list, a cashier with locations reaches the sale view with exactly those
 * locations, and the POS shell mounts the command palette only for Admin,
 * Owner and Developer users, in its POS-only mode. (Reference-data prefetch is
 * skipped for POS in tests/ui/company-context-selection-behavior.test.tsx; the
 * server side is in tests/pos-location-pool-safety.test.ts.)
 */
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  saleViewProps: [] as Array<Record<string, unknown>>,
  paletteProps: [] as Array<Record<string, unknown>>,
}));
vi.mock("@/pages/pos/POSUsePOSState", () => ({ usePOSState: () => h.state }));
vi.mock("@/pages/pos/POSSaleView", () => ({
  POSSaleView: (props: Record<string, unknown>) => {
    h.saleViewProps.push(props);
    return <div data-testid="pos-sale-view" />;
  },
}));
vi.mock("@/components/CommandPalette", () => ({
  CommandPalette: (props: Record<string, unknown>) => {
    h.paletteProps.push(props);
    return <div data-testid="command-palette" />;
  },
}));
vi.mock("@/routes/AppRoutes", () => ({ Router: () => <div data-testid="pos-routes" /> }));
vi.mock("@/components/AppTopBar", () => ({ AppTopBar: () => null }));
vi.mock("@/app/PosSidebar", () => ({ PosSidebar: () => null }));
vi.mock("@/components/DailyRateModal", () => ({ DailyRateModal: () => null }));
vi.mock("@/components/OfflineBanner", () => ({ OfflineBanner: () => null }));
vi.mock("@/hooks/useChristmasMode", () => ({
  useChristmasMode: () => ({ settingQuery: { data: undefined }, updatePersonalPreference: { isPending: false } }),
}));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: 7, name: "Shop" } }) }));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
  useOptionalApplicationLanguage: () => null,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import POS from "@/pages/pos/POS";
import { PosShell } from "@/app/PosShell";

const cashier = { id: "u9", username: "cashier", role: "POS" } as never;

function posState(overrides: Record<string, unknown>) {
  h.state = {
    activeLocation: null,
    allLocations: [],
    editVoucher: null,
    editVoucherId: undefined,
    inventoryError: null,
    posLocationsLoading: false,
    posUser: cashier,
    refetchInventory: vi.fn(),
    rows: [],
    setSelectedLocation: vi.fn(),
    toast: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  h.saleViewProps.length = 0;
  h.paletteProps.length = 0;
});

describe("POS assigned location binding", () => {
  it("shows No location assigned while the cashier's locations are still unbound", () => {
    posState({ posAssignedLocations: undefined });
    render(<POS posUser={cashier} />);
    expect(screen.getByText("No location assigned")).toBeInTheDocument();
    expect(screen.queryByTestId("pos-sale-view")).not.toBeInTheDocument();
  });

  it("hands the cashier's assigned locations to the sale view", () => {
    const yard = { id: 3, name: "Main Yard" };
    posState({ posAssignedLocations: [yard], activeLocation: yard });
    render(<POS posUser={cashier} />);
    expect(screen.getByTestId("pos-sale-view")).toBeInTheDocument();
    expect(h.saleViewProps.at(-1)?.assignedPosLocations).toEqual([yard]);
  });
});

describe("POS shell command palette", () => {
  const shell = (role: string) =>
    render(
      <PosShell
        user={{ id: "u1", username: role.toLowerCase(), role } as never}
        posImportEnabled={false}
        chatUnread={undefined}
        handleGoBack={vi.fn()}
        handleLogout={vi.fn()}
        leaveConfirmDialog={null}
      />
    );

  it("does not mount the ERP command palette for an ordinary POS user", () => {
    shell("POS");
    expect(screen.getByTestId("pos-routes")).toBeInTheDocument();
    expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument();
  });

  it("mounts the palette in POS-only mode for Admin, Owner and Developer", () => {
    for (const role of ["Admin", "Owner", "Developer"]) {
      shell(role);
      expect(h.paletteProps.at(-1), role).toMatchObject({ isPOS: true, open: false });
      cleanup();
    }
  });
});
