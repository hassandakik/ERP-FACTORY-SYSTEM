/**
 * Individual Access card in Settings → Users: an administrator sees what the
 * role gives and what applies now, stages Allow / Deny per permission and
 * saves the exact list; POS, Admin/Developer and the administrator's own
 * account are explained instead of edited, and keys that can never be granted
 * have Allow disabled. The server side is covered by
 * tests/user-feature-overrides-http.test.ts.
 *
 * Runs through the real language provider, company context and request
 * helper; only the network (fetch) is faked.
 */
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { CompanyContext } from "@/contexts/CompanyContext";
import type { Company } from "@/contexts/useCompanySelectionState";
import { APPLICATION_LANGUAGE_STORAGE_KEY } from "@shared/applicationLanguageContract";
import { IndividualAccessCard } from "@/pages/settings/users/IndividualAccessCard";
import { installFakeApi, respond, type FakeApi } from "./fakeApi";

const ENDPOINT = "/api/user-feature-overrides/:userId";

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

const company: Company = { id: 7, code: "TST", name: "Test Co", active: true, companyType: "erp", role: "Admin" };
const companyContext: React.ContextType<typeof CompanyContext> = {
  selectedCompany: company,
  companies: [company],
  isLoading: false,
  isCheckingCompanySession: false,
  error: null,
  selectCompany: async () => true,
};

let api: FakeApi;

beforeEach(() => {
  window.localStorage.setItem(APPLICATION_LANGUAGE_STORAGE_KEY, "en");
  api = installFakeApi();
  api.get(ENDPOINT, response());
});

afterEach(() => {
  cleanup();
  window.localStorage.removeItem(APPLICATION_LANGUAGE_STORAGE_KEY);
});

function renderCard(userId = "u1") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApplicationLanguageProvider>
        <CompanyContext.Provider value={companyContext}>
          <IndividualAccessCard userId={userId} />
        </CompanyContext.Provider>
      </ApplicationLanguageProvider>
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
    api.put(
      ENDPOINT,
      response({
        overrides: [
          { featureKey: "tab_workers_payroll", enabled: true, applied: true, reason: null },
          { featureKey: "page_analytics", enabled: false, applied: true, reason: "Temp" },
        ],
      })
    );
    renderCard();
    fireEvent.click(await screen.findByTestId("individual-access-deny-page_analytics"));
    expect(screen.getByTestId("individual-access-row-page_analytics")).toHaveTextContent("Now: Denied");
    expect(screen.getByText(/1 unsaved changes/)).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("input-individual-access-reason"), { target: { value: "Temp" } });
    fireEvent.click(screen.getByTestId("button-save-individual-access"));

    await waitFor(() => expect(api.callsTo("PUT", ENDPOINT)).toHaveLength(1));
    const [save] = api.callsTo("PUT", ENDPOINT);
    expect(save.path).toBe("/api/user-feature-overrides/u1");
    expect(save.body).toEqual({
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
    api.get(ENDPOINT, response({ role: "POS", eligible: false, ineligibleReason: "pos_role", overrides: [] }));
    renderCard();
    expect(await screen.findByTestId("individual-access-ineligible")).toHaveTextContent(
      /POS users keep their POS access/
    );
    expect(screen.queryByTestId("individual-access-rows")).not.toBeInTheDocument();
    cleanup();

    api.get(ENDPOINT, response({ role: "Admin", eligible: false, ineligibleReason: "system_role", overrides: [] }));
    renderCard();
    expect(await screen.findByTestId("individual-access-ineligible")).toHaveTextContent(/always have full access/);
  });

  it("shows the administrator's own access read-only", async () => {
    api.get(ENDPOINT, response({ self: true }));
    renderCard();
    expect(await screen.findByTestId("individual-access-self")).toBeInTheDocument();
    expect(screen.getByTestId("individual-access-deny-page_analytics")).toBeDisabled();
    expect(screen.queryByTestId("button-save-individual-access")).not.toBeInTheDocument();
  });

  it("shows the card in Arabic and French", async () => {
    window.localStorage.setItem(APPLICATION_LANGUAGE_STORAGE_KEY, "ar");
    renderCard();
    expect(await screen.findByText("الصلاحيات الفردية")).toBeInTheDocument();
    expect(await screen.findByTestId("individual-access-deny-page_analytics")).toHaveTextContent("منع");
    cleanup();
    window.localStorage.setItem(APPLICATION_LANGUAGE_STORAGE_KEY, "fr");
    renderCard();
    expect(await screen.findByTestId("individual-access-allow-page_analytics")).toHaveTextContent("Autoriser");
  });

  it("explains when the user has no role in the current company", async () => {
    api.get(ENDPOINT, respond(404, { message: "User is not assigned to this company" }));
    renderCard();
    expect(await screen.findByText(/no role in the current company/)).toBeInTheDocument();
  });
});
