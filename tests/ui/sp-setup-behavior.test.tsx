/**
 * Supplier Partner Setup, exercised: only Admin and Developer reach it (others
 * land on SP Reports), the confirmation produces the CHANGE SP SETUP payload
 * whose idempotency key doubles as the client request id, and Setup posts that
 * payload to /api/sp/setup and reports repaired supplier voucher links.
 */
import React from "react";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  toast: vi.fn(),
  apiRequest: vi.fn(async () => ({ json: async () => ({ created: [], repairedSupplierVoucherLinks: 2 }) })),
  promptText: vi.fn(async (): Promise<string | null> => "Monthly SP repair"),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));
vi.mock("@/components/ConfirmHost", () => ({ promptText: mocks.promptText }));
vi.mock("@/pages/sp/SpSetupPanel", () => ({ default: () => <div data-testid="sp-setup-panel" /> }));

import SpSetup from "@/pages/sp/SpSetup";
import { requestSetupConfirmation } from "@/pages/sp/SpSetupPanelParts";
import { useSpSetupPanelState } from "@/pages/sp/useSpSetupPanelState";

function client(seed: Array<[unknown[], unknown]> = []) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, queryFn: () => new Promise(() => undefined) } },
  });
  for (const [key, value] of seed) queryClient.setQueryData(key, value);
  return queryClient;
}

function mountSetup(role: string) {
  const memory = memoryLocation({ path: "/sp/setup", record: true });
  render(
    <QueryClientProvider client={client([[["/api/auth/me"], { id: "u1", role, currentRole: role }]])}>
      <Router hook={memory.hook}>
        <SpSetup />
      </Router>
    </QueryClientProvider>
  );
  return memory;
}

describe("Supplier Partner Setup", () => {
  it("opens for Admin and Developer and sends other roles to SP Reports", () => {
    for (const role of ["Admin", "Developer"]) {
      const memory = mountSetup(role);
      expect(screen.getByTestId("sp-setup-panel")).toBeInTheDocument();
      expect(memory.history).toEqual(["/sp/setup"]);
      document.body.innerHTML = "";
    }
    const memory = mountSetup("Manager");
    expect(screen.queryByTestId("sp-setup-panel")).not.toBeInTheDocument();
    expect(memory.history.at(-1)).toBe("/sp/reports");
  });

  it("builds the confirmation payload with the idempotency key as the client request id", async () => {
    const payload = await requestSetupConfirmation("Run Supplier Partner setup");
    expect(payload).toMatchObject({ confirmation: "CHANGE SP SETUP", reason: "Monthly SP repair" });
    expect(payload?.idempotencyKey).toBeTruthy();
    expect(payload?.clientRequestId).toBe(payload?.idempotencyKey);

    expect(mocks.promptText).toHaveBeenCalledTimes(1);
    mocks.promptText.mockResolvedValueOnce("    ");
    expect(await requestSetupConfirmation("Run Supplier Partner setup")).toBeNull();
    mocks.promptText.mockResolvedValueOnce(null);
    expect(await requestSetupConfirmation("Run Supplier Partner setup")).toBeNull();
  });

  it("posts the confirmed payload to /api/sp/setup and reports repaired supplier voucher links", async () => {
    const queryClient = client([
      [["/api/sp/setup/status"], { isConfigured: true }],
      [["/api/sp/setup/golden-coast/status"], {}],
    ]);
    const { result } = renderHook(() => useSpSetupPanelState(), {
      wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
    });
    const payload = {
      confirmation: "CHANGE SP SETUP" as const,
      reason: "Monthly SP repair",
      idempotencyKey: "sp-setup-1",
      clientRequestId: "sp-setup-1",
    };
    act(() => result.current.setupMutation.mutate(payload));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
    expect(mocks.apiRequest).toHaveBeenCalledWith("POST", "/api/sp/setup", payload);
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining("Repaired 2 Goods-OTW voucher supplier links.") })
    );
  });
});
