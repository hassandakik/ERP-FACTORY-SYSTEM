/**
 * Receiving rent with browser offline mode built in. Without a connection only
 * an ordinary dollar warehouse lease, paid today into the rent cashbox, may be
 * saved on this device; everything else says it needs a connection, and a live
 * payment that got no answer is never followed by a second, offline one.
 *
 * The build flag comes from the environment, so the real modules are imported
 * again with it set; the device capture is spied on its own module.
 */
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Company } from "@/contexts/CompanyContext";
import type { Contract } from "@/pages/properties/property-rental/types";
import { installFakeApi, respond } from "../fakeApi";
import { fill } from "../pageControls";
import { PROPERTIES, contract, today } from "./rentalPage";

const PAYMENTS = `${PROPERTIES}/payments`;
const PENDING = "Save a pending rent receipt. The ledger and cashbox will update only after live verification.";
const LIVE_ONLY = "This rental payment needs a live connection.";
const accounts = [
  { id: 71, name: "Main cash", code: "1001", accountType: "Cash" },
  { id: 72, name: "Rent cashbox", code: "PROP-RENT-CASH", accountType: "Cash" },
];
const lease = (fields: Partial<Contract> = {}) => contract(1, { offlineReceiptFingerprint: "fp-1", ...fields });

async function openPayment(fields: Partial<Contract> = {}) {
  vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", "1");
  vi.resetModules();
  const [connectivity, capture, { queryClient }, { QueryClientProvider }, { CompanyContext }] = await Promise.all([
    import("@/lib/offline/connectivityState"),
    import("@/lib/offline/browserCapture"),
    import("@/lib/queryClient"),
    import("@tanstack/react-query"),
    import("@/contexts/CompanyContext"),
  ]);
  const { ConnectivityProvider } = await import("@/contexts/ConnectivityContext");
  const { Toaster } = await import("@/components/ui/toaster");
  const { PaymentForm } = await import("@/pages/properties/property-rental/components/PaymentForm");
  let alive = true;
  const api = installFakeApi();
  api.get("/api/health", () => (alive ? { ok: true } : respond(503)));
  api.get(`${PROPERTIES}/cash-accounts`, accounts);
  const save = vi
    .spyOn(capture, "captureOfflineWriteForSignedInUser")
    .mockRejectedValue(Object.assign(new Error("OFFLINE_SAVED_ON_DEVICE"), { name: "OfflineQueued" }));
  const company: Company = {
    id: 1,
    code: "P",
    name: "Properties",
    active: true,
    role: "Admin",
    companyType: "properties",
  };
  queryClient.clear();
  queryClient.setQueryData(["/api/auth/me"], { id: "u1" });
  const Providers = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <CompanyContext.Provider
        value={{
          selectedCompany: company,
          companies: [company],
          isLoading: false,
          isCheckingCompanySession: false,
          error: null,
          selectCompany: async () => true,
        }}
      >
        <ConnectivityProvider>{children}</ConnectivityProvider>
        <Toaster />
      </CompanyContext.Provider>
    </QueryClientProvider>
  );
  render(<PaymentForm contract={lease(fields)} cashAccounts={accounts} testIdPrefix="rent" unitId={1} />, {
    wrapper: Providers,
  });
  await waitFor(() =>
    expect(screen.getByLabelText("Received into (Properties account)")).toHaveTextContent("Rent cashbox")
  );
  const disconnect = async () => {
    alive = false;
    act(() => void window.dispatchEvent(new Event("offline")));
    await screen.findByRole("status");
    expect(connectivity.isKnownOffline()).toBe(true);
  };
  return { api, save, disconnect, user: userEvent.setup({ delay: null }) };
}

const amount = () => screen.getByLabelText(/^Amount Received/);

afterEach(async () => {
  const connectivity = await import("@/lib/offline/connectivityState");
  connectivity.setKnownOffline(false);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("rent received without a connection", () => {
  it("saves a pending receipt on this device for an ordinary warehouse lease", async () => {
    const { api, save, disconnect, user } = await openPayment();
    await disconnect();
    expect(screen.getByText(PENDING)).toBeInTheDocument();
    fill(amount(), "200");
    fill(screen.getByLabelText("Notes"), "Cash in hand");
    await user.click(screen.getByRole("button", { name: "Save pending receipt" }));
    await waitFor(() => expect(amount()).toHaveValue(""));
    expect(save).toHaveBeenCalledTimes(1);
    const [actor, method, path, body] = save.mock.calls[0];
    expect([actor, method, path]).toEqual([{ id: "u1" }, "POST", "/api/offline/queue/properties-rent-receipt"]);
    expect(body).toEqual({
      companyId: 1,
      contractId: 1,
      unitId: 1,
      cashAccountId: 72,
      amount: "200",
      paymentDate: today(),
      currency: "USD",
      notes: "Cash in hand",
      contractFingerprint: "fp-1",
      clientRequestId: expect.any(String),
    });
    expect(api.callsTo("POST", PAYMENTS)).toHaveLength(0);
    expect(screen.queryByText("Payment recorded")).not.toBeInTheDocument();
  });

  it.each<[string, Partial<Contract>]>([
    ["an internal lease", { isInternal: true }],
    ["a lease linked to another company", { linkedCompanyId: 8 }],
    ["an ended lease", { status: "ENDED" }],
    ["a lease in another currency", { currency: "EUR" }],
    ["a lease that was not prepared while connected", { offlineReceiptFingerprint: undefined }],
    ["another company's lease", { companyId: 2 }],
  ])("needs a connection for %s", async (_case, fields) => {
    const { save, disconnect } = await openPayment(fields);
    await disconnect();
    expect(screen.getByText(LIVE_ONLY)).toBeInTheDocument();
    fill(amount(), "200");
    expect(screen.getByRole("button", { name: "Save pending receipt" })).toBeDisabled();
    expect(save).not.toHaveBeenCalled();
  });

  it("needs a connection to schedule a later payment", async () => {
    const { disconnect, user } = await openPayment();
    await disconnect();
    fill(amount(), "200");
    fill(screen.getByLabelText("Payment Date"), "2999-01-05");
    expect(screen.getByText(PENDING)).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: /Schedule future payment/ }));
    expect(screen.getByText(LIVE_ONLY)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save pending receipt" })).toBeDisabled();
  });

  it("does not save an offline copy of a live payment that got no answer", async () => {
    const { api, save, disconnect, user } = await openPayment();
    api.post(PAYMENTS, respond(500, { message: "Connection lost" }));
    fill(amount(), "200");
    await user.click(screen.getByRole("button", { name: "Confirm Payment" }));
    expect(await screen.findByText("Connection lost")).toBeInTheDocument();
    await disconnect();
    await user.click(screen.getByRole("button", { name: "Save pending receipt" }));
    expect(await screen.findByText(/A live payment was already attempted\. Reconnect and confirm/)).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    expect(api.callsTo("POST", PAYMENTS)).toHaveLength(1);
    expect(amount()).toHaveValue("200");
  });
});
