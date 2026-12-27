/**
 * The Production Targets page, rendered: targets are edited in dialogs (no
 * Excel template/import), Daily Defaults and day-specific Edit Targets are
 * separate editors, the KPI cards show the target, the absent target, the
 * expected target (target - absent), production and produced - expected,
 * bonus managers get a launcher into Production Bonuses for the selected day,
 * and End Production finalizes the day through the staff-tracking save only:
 * it never sends the WhatsApp report image.
 */
import { defined } from "@shared/defined";
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const DAY = "2026-01-07";
const h = vi.hoisted(() => ({
  role: "Admin",
  navigate: vi.fn(),
  calls: [] as Array<{ method: string; path: string; body?: unknown }>,
}));

vi.mock("wouter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wouter")>()),
  useLocation: () => ["/factory/stock-entry", h.navigate],
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { id: 7, role: h.role } }),
  useOptionalCompany: () => ({ selectedCompany: { id: 7, role: h.role } }),
}));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
  useOptionalApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/factoryApi", () => ({
  factoryApiRequest: vi.fn(async (method: string, path: string, body?: unknown) => {
    h.calls.push({ method, path, body });
    return { ok: true, status: 200, json: async () => ({ success: true }) };
  }),
}));
vi.mock("@/pages/factory/factoryProductionTargetsModel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/pages/factory/factoryProductionTargetsModel")>()),
  localDateStr: () => DAY,
  fetchProduction: vi.fn(async (periodType: string, start: string, end: string) => ({
    page: "production",
    periodType,
    periodStart: start,
    periodEnd: end,
    finalized: false,
    rows: [
      {
        personType: "worker",
        personId: 1,
        name: "Ali",
        code: null,
        category: "Pressing",
        targetBales: 10,
        producedBales: 12,
        status: "Present",
        notes: "",
        active: true,
      },
      {
        personType: "worker",
        personId: 2,
        name: "Bea",
        code: null,
        category: "Pressing",
        targetBales: 6,
        producedBales: 0,
        status: "Absent",
        notes: "",
        active: true,
      },
    ],
  })),
}));
// The editors have their own tests; here only their opening matters.
vi.mock("@/pages/factory/productiontargets/ProductionTargetsEditorDialog", () => ({
  ProductionTargetsEditorDialog: ({ open }: { open: boolean }) =>
    open ? <div data-testid="dialog-production-targets-editor" /> : null,
}));
vi.mock("@/pages/factory/productiontargets/ProductionTargetDefaultsDialog", () => ({
  ProductionTargetDefaultsDialog: ({ open }: { open: boolean }) =>
    open ? <div data-testid="dialog-production-target-defaults" /> : null,
}));

import FactoryProductionTargets from "@/pages/factory/bale-stock-entry/FactoryProductionTargets";

function mount(role = "Admin") {
  h.role = role;
  h.calls.length = 0;
  h.navigate.mockClear();
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        queryFn: async ({ queryKey }) => {
          const key = String(queryKey[0]);
          if (key === "/api/auth/me") return { id: "u1", role, currentRole: role };
          if (key.startsWith("/api/factory/my-access")) return { companyId: 7, hasFactoryAccess: true };
          return null;
        },
      },
    },
  });
  render(
    <QueryClientProvider client={client}>
      <FactoryProductionTargets />
    </QueryClientProvider>
  );
}

const kpi = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

afterEach(() => cleanup());

describe("Production Targets page", () => {
  it("summarizes target, absent target, expected and produced-minus-expected", async () => {
    mount();
    await waitFor(() => expect(kpi("Total Target")).toBe("16"));
    expect(kpi("Total Expected")).toBe("10");
    expect(kpi("Total Produced")).toBe("12");
    expect(kpi("Diff")).toBe("+2");
    expect(kpi("Total Workers")).toBe("2");
  });

  it("edits targets in dialogs, keeping daily defaults separate, with no Excel import", async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByTestId("button-edit-production-targets");
    expect(screen.queryByTestId("button-production-excel-template")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-import-production-excel")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("button-edit-production-default-targets"));
    expect(screen.getByTestId("dialog-production-target-defaults")).toBeInTheDocument();
    expect(screen.queryByTestId("dialog-production-targets-editor")).not.toBeInTheDocument();
  });

  it("opens Production Bonuses for the selected day only for bonus managers", async () => {
    const user = userEvent.setup();
    mount("Admin");
    await user.click(await screen.findByTestId("button-open-production-bonuses"));
    expect(h.navigate).toHaveBeenCalledWith(`/factory/production-bonuses?date=${DAY}`);
    cleanup();

    mount("Manager");
    await screen.findByTestId("button-edit-production-targets");
    expect(screen.queryByTestId("production-bonuses-launcher")).not.toBeInTheDocument();
  });

  it("ends production by finalizing the day without sending the WhatsApp image", async () => {
    const user = userEvent.setup();
    mount();
    await waitFor(() => expect(kpi("Total Target")).toBe("16"));
    await user.click(screen.getByTestId("button-end-production"));
    const confirm = screen.queryByRole("button", { name: /confirm|end production/i });
    if (confirm && confirm !== screen.getByTestId("button-end-production")) await user.click(confirm);

    await waitFor(() => expect(h.calls.some((call) => call.path === "/api/factory/staff-tracking/bulk")).toBe(true));
    const save = defined(
      h.calls.find((call) => call.path === "/api/factory/staff-tracking/bulk"),
      "...= '/api/factory/staff-tracking/bulk')"
    );
    expect(save.body).toMatchObject({ page: "production", periodStart: DAY, periodEnd: DAY, finalize: true });
    expect((save.body as { records: unknown[] }).records).toHaveLength(2);
    expect(h.calls.some((call) => call.path.includes("whatsapp"))).toBe(false);
  });
});
