/**
 * Individual Access card in Settings → Users: an administrator sees what the
 * role gives and what applies now, stages Allow / Deny per permission and
 * saves the exact list; POS, Admin/Developer and the administrator's own
 * account are explained instead of edited, and keys that can never be granted
 * have Allow disabled. The server side is covered by
 * tests/user-feature-overrides-http.test.ts.
 */
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiRequest = vi.fn();
vi.mock("@/lib/queryClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/queryClient")>();
  return { ...actual, apiRequest: (...args: unknown[]) => apiRequest(...args) };
});
let language = "en";
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language }),
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { id: 7, name: "Test Co", role: "Admin" } }),
}));

import { IndividualAccessCard } from "@/pages/settings/users/IndividualAccessCard";

function response(overrides: Record<string, unknown> = {}) {
  return {
    userId: "u1",
    companyId: 7,
    role: "Manager",
    eligible: true,
    ineligibleReason: null,
    self: false,
    overrides: [{ featureKey: "tab_workers_payroll", enabled: true, applied: true, reason: null }],
    roleAllowed: { tab_workers_payroll: false, page_analytics: true, page_settings: true },
    effectiveAllowed: { tab_workers_payroll: true, page_analytics: true, page_settings: true },
    ...overrides,
  };
}

let current: Record<string, unknown> | null = response();

beforeEach(() => {
  language = "en";
  current = response();
  apiRequest.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      current === null
        ? new Response("{}", { status: 404 })
        : new Response(JSON.stringify(current), { status: 200, headers: { "Content-Type": "application/json" } })
    )
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderCard(userId = "u1") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <IndividualAccessCard userId={userId} />
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByTestId("button-toggle-individual-access"));
}

describe("Individual Access card", () => {
  it("shows the saved override and what the role gives", async () => {
    renderCard();
    const row = await screen.findByTestId("individual-access-row-tab_workers_payroll");
    expect(row).toHaveTextContent("Role: Denied");
    expect(row).toHaveTextContent("Now: Allowed");
    expect(screen.getByTestId("individual-access-allow-tab_workers_payroll")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/1 active/)).toBeInTheDocument();
  });

  it("stages a Deny and saves the complete list with the reason", async () => {
    apiRequest.mockResolvedValue({
      json: async () =>
        response({
          overrides: [
            { featureKey: "tab_workers_payroll", enabled: true, applied: true, reason: null },
            { featureKey: "page_analytics", enabled: false, applied: true, reason: "Temp" },
          ],
        }),
    });
    renderCard();
    fireEvent.click(await screen.findByTestId("individual-access-deny-page_analytics"));
    expect(screen.getByTestId("individual-access-row-page_analytics")).toHaveTextContent("Now: Denied");
    expect(screen.getByText(/1 unsaved changes/)).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("input-individual-access-reason"), { target: { value: "Temp" } });
    fireEvent.click(screen.getByTestId("button-save-individual-access"));

    await waitFor(() => expect(apiRequest).toHaveBeenCalledTimes(1));
    expect(apiRequest).toHaveBeenCalledWith("PUT", "/api/user-feature-overrides/u1", {
      overrides: [
        { featureKey: "tab_workers_payroll", enabled: true },
        { featureKey: "page_analytics", enabled: false },
      ],
      reason: "Temp",
    });
  });

  it("discards staged changes and resets everything to the role default", async () => {
    renderCard();
    fireEvent.click(await screen.findByTestId("individual-access-deny-page_analytics"));
    fireEvent.click(screen.getByTestId("button-discard-individual-access"));
    expect(screen.queryByText(/unsaved changes/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("button-clear-individual-access"));
    expect(screen.getByTestId("individual-access-inherit-tab_workers_payroll")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("individual-access-row-tab_workers_payroll")).toHaveTextContent("Now: Denied");
  });

  it("never offers Allow for Settings", async () => {
    renderCard();
    expect(await screen.findByTestId("individual-access-allow-page_settings")).toBeDisabled();
    expect(screen.getByTestId("individual-access-deny-page_settings")).not.toBeDisabled();
  });

  it("filters by search text and by changed rows", async () => {
    renderCard();
    await screen.findByTestId("individual-access-row-page_analytics");
    fireEvent.click(screen.getByTestId("checkbox-individual-access-only-changed"));
    expect(screen.queryByTestId("individual-access-row-page_analytics")).not.toBeInTheDocument();
    expect(screen.getByTestId("individual-access-row-tab_workers_payroll")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("checkbox-individual-access-only-changed"));
    fireEvent.change(screen.getByTestId("input-individual-access-search"), { target: { value: "zzzz-nothing" } });
    expect(screen.getByText("No permissions match.")).toBeInTheDocument();
  });

  it("explains POS and system roles instead of offering an editor", async () => {
    current = response({ role: "POS", eligible: false, ineligibleReason: "pos_role", overrides: [] });
    renderCard();
    expect(await screen.findByTestId("individual-access-ineligible")).toHaveTextContent(
      /POS users keep their POS access/
    );
    expect(screen.queryByTestId("individual-access-rows")).not.toBeInTheDocument();
    cleanup();

    current = response({ role: "Admin", eligible: false, ineligibleReason: "system_role", overrides: [] });
    renderCard();
    expect(await screen.findByTestId("individual-access-ineligible")).toHaveTextContent(/always have full access/);
  });

  it("shows the administrator's own access read-only", async () => {
    current = response({ self: true });
    renderCard();
    expect(await screen.findByTestId("individual-access-self")).toBeInTheDocument();
    expect(screen.getByTestId("individual-access-deny-page_analytics")).toBeDisabled();
    expect(screen.queryByTestId("button-save-individual-access")).not.toBeInTheDocument();
  });

  it("shows the card in Arabic and French", async () => {
    language = "ar";
    renderCard();
    expect(await screen.findByText("الصلاحيات الفردية")).toBeInTheDocument();
    expect(await screen.findByTestId("individual-access-deny-page_analytics")).toHaveTextContent("منع");
    cleanup();
    language = "fr";
    renderCard();
    expect(await screen.findByTestId("individual-access-allow-page_analytics")).toHaveTextContent("Autoriser");
  });

  it("explains when the user has no role in the current company", async () => {
    current = null;
    renderCard();
    expect(await screen.findByText(/no role in the current company/)).toBeInTheDocument();
  });
});
