/**
 * Managing pressing scans, rendered: X deletes a scan from the totals and
 * Return brings a voided one back, each with one click and no typed reason;
 * a voided bale that already has an active replacement offers no Return; the
 * permanent audit lists Original and Replacement records; afterwards the
 * history, voided, active and option queries refresh; read-only roles see the
 * buttons disabled.
 */
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  role: "Admin",
  apiRequest: vi.fn(async () => ({ ok: true, json: async () => ({ confirmationId: 9, referenceNumber: "B-1" }) })),
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useOptionalCompany: () => ({ selectedCompany: { id: 7, role: h.role } }),
  useCompany: () => ({ selectedCompany: { id: 7, role: h.role } }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: h.apiRequest,
}));

import PressingCorrectionReview from "@/pages/factory/bale-stock-entry/PressingCorrectionReview";
import { queryClient } from "@/lib/queryClient";

const ROOT = "/api/factory/pressing-machines";
const row = (id: number, ref: string, extra: Record<string, unknown> = {}) => ({
  id,
  referenceNumber: ref,
  articleCode: "ART",
  productName: "Shirts",
  weightKg: "40",
  machineId: 1,
  machineName: "Pressing Scan",
  operatorUserId: "p1",
  operatorName: "Ali",
  shiftId: null,
  productionDate: "2026-11-10",
  confirmedAt: "2026-11-10T07:00:00Z",
  deviceCapturedAt: null,
  voidedAt: null,
  timezoneName: "Asia/Beirut",
  canReturn: false,
  secondsSincePrevious: null,
  ...extra,
});

function server() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input, "http://local");
      if (url.pathname.endsWith("/corrections")) {
        return new Response(
          JSON.stringify([
            {
              id: 1,
              action: "RECONFIRM",
              confirmationId: 5,
              replacementConfirmationId: 9,
              createdAt: "2026-11-10T09:00:00Z",
              supervisorDisplayName: "Hassan",
              reason: "Returned to active pressing scans by supervisor",
            },
          ]),
          { status: 200 }
        );
      }
      const status = url.searchParams.get("status");
      const rows =
        status === "voided"
          ? [
              row(5, "B-VOID", { voidedAt: "2026-11-10T08:00:00Z", canReturn: true }),
              row(6, "B-REPLACED", { voidedAt: "2026-11-10T08:10:00Z", canReturn: false }),
            ]
          : [row(3, "B-ACTIVE")];
      return new Response(JSON.stringify({ rows, total: rows.length, summary: {}, page: 1, limit: 100 }), {
        status: 200,
      });
    })
  );
}

function mount() {
  return render(
    <QueryClientProvider client={queryClient}>
      <PressingCorrectionReview companyId={7} userId="admin" rows={[]} />
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  h.role = "Admin";
});

describe("Manage pressing scans", () => {
  it("deletes an active scan with one click and refreshes the pressing queries", async () => {
    server();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Delete pressing scan B-ACTIVE" }));
    await waitFor(() => expect(h.apiRequest).toHaveBeenCalledWith("POST", `${ROOT}/confirmations/3/void`, {}));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: [ROOT, "data", 7, "admin"] }));
    for (const key of ["voided", "active", "options"]) {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: [ROOT, key, 7, "admin"] });
    }
    expect(screen.queryByLabelText(/explanation|reason/i)).not.toBeInTheDocument();
  });

  it("returns a voided bale, but offers no Return once it has an active replacement", async () => {
    server();
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Voided bales" }));
    fireEvent.click(await screen.findByRole("button", { name: "Return voided bale B-VOID" }));
    await waitFor(() => expect(h.apiRequest).toHaveBeenCalledWith("POST", `${ROOT}/confirmations/5/restore`, {}));
    expect(screen.queryByText("B-REPLACED")).not.toBeInTheDocument();
  });

  it("lists the permanent audit with its original and replacement records", async () => {
    server();
    mount();
    fireEvent.click(screen.getByRole("button", { name: /Show audit/ }));
    expect(await screen.findByText(/Original #5/)).toHaveTextContent("Original #5 → Replacement #9");
    expect(screen.getByText(/Supervisor Hassan/)).toBeInTheDocument();
  });

  it("disables both actions for read-only roles", async () => {
    h.role = "View Only";
    server();
    mount();
    expect(await screen.findByRole("button", { name: "Delete pressing scan B-ACTIVE" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Voided bales" }));
    expect(await screen.findByRole("button", { name: "Return voided bale B-VOID" })).toBeDisabled();
  });
});
