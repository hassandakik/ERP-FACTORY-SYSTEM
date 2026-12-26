/**
 * The POS shell mounts the command palette only for Admin, Owner and Developer
 * users, in its POS-only mode. (A cashier without an assigned location is
 * covered on the real sale screen in tests/ui/pos/erp-pos-cashier.test.tsx;
 * reference-data prefetch is skipped for POS in
 * tests/ui/company-context-selection-behavior.test.tsx; the server side is in
 * tests/pos-location-pool-safety.test.ts.)
 */
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  paletteProps: [] as Array<Record<string, unknown>>,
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

import { PosShell } from "@/app/PosShell";

afterEach(() => {
  cleanup();
  h.paletteProps.length = 0;
});

describe("POS shell command palette", () => {
  const shell = (role: string) =>
    render(
      <PosShell
        user={{ id: "u1", username: role.toLowerCase(), role }}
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

  it("mounts the palette in POS-only mode for Admin, Owner and Developer", async () => {
    for (const role of ["Admin", "Owner", "Developer"]) {
      shell(role);
      // The palette loads beside the shell, so it appears a moment after the first paint.
      await screen.findByTestId("command-palette");
      expect(h.paletteProps.at(-1), role).toMatchObject({ isPOS: true, open: false });
      cleanup();
    }
  });
});
