/**
 * Typed session reads and the company selector, exercised: the shared session
 * queries treat a confirmed 401 as signed out, refuse non-JSON or malformed
 * payloads instead of passing them on, and do not probe the session on the login
 * page; the company selector shows an explicit unavailable state when the
 * company contract fails, and switches through the company context (online or
 * queued offline) rather than reloading the page.
 */
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  company: {} as Record<string, unknown>,
  online: true,
  toast: vi.fn(),
  enqueue: vi.fn(),
}));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => h.company }));
vi.mock("@/contexts/ConnectivityContext", () => ({ useConnectivity: () => ({ isOnline: h.online }) }));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (key: string) => key }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock("@/lib/offlineQueue", () => ({ enqueueRequest: h.enqueue }));

import {
  authenticatedUserQueryOptions,
  fetchAuthenticatedUser,
  fetchSessionCompany,
  fetchUserCompanies,
} from "@/contracts/sessionQueryContracts";
import { CompanySelector } from "@/components/CompanySelector";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("typed session queries", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns the parsed user, null for a confirmed 401, and fails on anything else", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    fetchMock.mockResolvedValueOnce(json({ id: "u1", username: "rania", currentRole: "Admin", extra: 1 }));
    expect(await fetchAuthenticatedUser()).toMatchObject({ id: "u1", username: "rania", extra: 1 });
    expect(fetchMock).toHaveBeenLastCalledWith("/api/auth/me", expect.objectContaining({ credentials: "include" }));

    fetchMock.mockResolvedValueOnce(json({ message: "no" }, 401));
    expect(await fetchAuthenticatedUser()).toBeNull();

    fetchMock.mockResolvedValueOnce(json({ message: "down" }, 503));
    await expect(fetchAuthenticatedUser()).rejects.toThrow("Failed to load authenticated user (503)");

    fetchMock.mockResolvedValueOnce(new Response("<html>proxy</html>", { status: 200 }));
    await expect(fetchAuthenticatedUser()).rejects.toThrow("<html>proxy</html>");

    fetchMock.mockResolvedValueOnce(json({ id: "u1" }));
    await expect(fetchAuthenticatedUser()).rejects.toThrow();
  });

  it("parses the company list and the session company, refusing malformed rows", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValueOnce(json({ companyId: "7" }));
    expect(await fetchSessionCompany()).toMatchObject({ companyId: 7 });

    fetchMock.mockResolvedValueOnce(json([{ companyId: 7, role: "Admin", company: { id: 7 } }]));
    await expect(fetchUserCompanies()).rejects.toThrow();
    fetchMock.mockResolvedValueOnce(json({ message: "x" }, 500));
    await expect(fetchUserCompanies()).rejects.toThrow("Failed to load user companies (500)");
  });

  it("does not probe the session on the login page", () => {
    window.history.replaceState(null, "", "/login");
    expect(authenticatedUserQueryOptions().enabled).toBe(false);
    window.history.replaceState(null, "", "/daybook");
    expect(authenticatedUserQueryOptions().enabled).toBe(true);
    window.history.replaceState(null, "", "/");
  });
});

describe("company selector", () => {
  const acme = { id: 1, name: "Acme", companyType: "erp" };
  const coast = { id: 2, name: "Golden Coast", companyType: "supplier_partner" };

  beforeEach(() => {
    h.online = true;
    h.toast.mockClear();
    h.enqueue.mockClear();
  });
  afterEach(() => cleanup());

  it("shows an explicit unavailable state when the company contract fails", () => {
    h.company = { selectedCompany: null, companies: [], isLoading: false, error: new Error("bad company payload") };
    render(<CompanySelector />);
    const button = screen.getByTestId("button-company-selector-error");
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleName("Company data unavailable");
    expect(button).toHaveAttribute("title", "bad company payload");
  });

  it("switches through the company context and keeps the company when the server refuses", async () => {
    const user = userEvent.setup();
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload } as Location);
    const selectCompany = vi.fn(async () => true);
    h.company = { selectedCompany: acme, companies: [acme, coast], isLoading: false, error: null, selectCompany };
    render(<CompanySelector />);

    await user.click(screen.getByTestId("button-company-selector"));
    await user.click(await screen.findByTestId("company-option-2"));
    await waitFor(() => expect(selectCompany).toHaveBeenCalledWith(coast, undefined));
    expect(h.toast).toHaveBeenCalledWith({ title: "Switched to Golden Coast" });

    selectCompany.mockResolvedValueOnce(false);
    await user.click(screen.getByTestId("button-company-selector"));
    await user.click(await screen.findByTestId("company-option-2"));
    await waitFor(() =>
      expect(h.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Failed to switch company" }))
    );
    expect(reload).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("switches locally while offline and queues the server switch", async () => {
    const user = userEvent.setup();
    h.online = false;
    const selectCompany = vi.fn(async () => true);
    h.company = { selectedCompany: acme, companies: [acme, coast], isLoading: false, error: null, selectCompany };
    render(<CompanySelector />);

    await user.click(screen.getByTestId("button-company-selector"));
    await user.click(await screen.findByTestId("company-option-2"));
    await waitFor(() => expect(selectCompany).toHaveBeenCalledWith(coast, { offline: true }));
    expect(h.enqueue).toHaveBeenCalledWith(
      "/api/auth/set-company",
      "POST",
      JSON.stringify({ companyId: 2 }),
      "Switch to Golden Coast"
    );
  });
});
